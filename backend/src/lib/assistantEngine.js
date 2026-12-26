const crypto = require('crypto');
const { db } = require('../db');
const {
  getGeminiConfig,
  getSearxngConfig,
  getPriceSearchDomains,
  normalizePriceSearchDomains,
  readAppConfig,
  DEFAULT_GEMINI_MODEL,
} = require('./appConfig');
const { deriveCreditCardPeriod } = require('./cardPeriod');
const {
  generateInstallmentOccurrences,
  generateRecurrenceOccurrences,
} = require('./recurrence');
const {
  scrapePricesWithPlaywright,
  PLAYWRIGHT_MAX_URLS,
  PLAYWRIGHT_TIMEOUT_MS,
} = require('./priceScraper');

const SESSION_TTL_MS = 15 * 60 * 1000;
const MAX_SESSION_TURNS = 12;

// sessionKey (e.g. 'web:3' or 'tg:123456') -> { history, updatedAt }
const sessions = new Map();

const VALID_PAYMENT_METHODS = new Set([
  'credit_card',
  'pix',
  'bank_transfer',
  'debit',
  'cash',
  'boleto',
]);

function round2(value) {
  return Math.round((Number(value) || 0) * 100) / 100;
}

function formatBRL(value) {
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  }).format(Number(value) || 0);
}

function formatDateBr(dateStr) {
  if (!dateStr || !/^\d{4}-\d{2}-\d{2}/.test(dateStr)) return dateStr || '';
  const [y, m, d] = dateStr.slice(0, 10).split('-');
  return `${d}/${m}/${y}`;
}

function getNowInSaoPaulo() {
  const now = new Date();
  const dateBr = now.toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' });
  const timeBr = now.toLocaleTimeString('pt-BR', {
    timeZone: 'America/Sao_Paulo',
    hour: '2-digit',
    minute: '2-digit',
  });
  const [d, m, y] = dateBr.split('/');
  const dateIso = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  return { dateBr, dateIso, timeBr };
}

function normalizeDateIso(raw, fallbackIso) {
  if (!raw || typeof raw !== 'string') return fallbackIso;
  const trimmed = raw.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
  if (/^\d{1,2}\/\d{1,2}\/\d{4}$/.test(trimmed)) {
    const [d, m, y] = trimmed.split('/');
    return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  }
  return fallbackIso;
}

function normalizePaymentMethod(raw, originType) {
  if (!raw) return originType === 'credit_card' ? 'credit_card' : 'pix';
  const s = String(raw).trim().toLowerCase();
  if (VALID_PAYMENT_METHODS.has(s)) return s;
  if (/cart|cr[eé]d/.test(s)) return 'credit_card';
  if (/pix/.test(s)) return 'pix';
  if (/transf|ted|doc/.test(s)) return 'bank_transfer';
  if (/d[eé]b/.test(s)) return 'debit';
  if (/dinh|esp[eé]c|cash/.test(s)) return 'cash';
  if (/bolet/.test(s)) return 'boleto';
  return originType === 'credit_card' ? 'credit_card' : 'pix';
}

function normalizeText(value) {
  return String(value || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

function findByName(rows, query) {
  if (!query || !rows.length) return null;
  const target = normalizeText(query);
  if (!target) return null;

  const exact = rows.find((r) => normalizeText(r.name) === target);
  if (exact) return exact;

  const partial = rows.find((r) => {
    const n = normalizeText(r.name);
    return n.includes(target) || target.includes(n);
  });
  return partial || null;
}

/* ==================== Session Memory (multi-turn) ==================== */

function getSession(sessionKey) {
  const entry = sessions.get(sessionKey);
  if (!entry) return [];
  if (Date.now() - entry.updatedAt > SESSION_TTL_MS) {
    sessions.delete(sessionKey);
    return [];
  }
  return entry.history;
}

function saveSession(sessionKey, history) {
  const trimmed = history.slice(-MAX_SESSION_TURNS * 2);
  sessions.set(sessionKey, {
    history: trimmed,
    updatedAt: Date.now(),
  });
}

function resetSession(sessionKey) {
  sessions.delete(sessionKey);
}

/* ==================== URL Metadata Scraping ==================== */

function extractMetaTag(html, propertyOrName) {
  if (!html) return undefined;
  const escaped = propertyOrName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const r1 = new RegExp(
    `<meta\\s+[^>]*(?:property|name)=["']${escaped}["'][^>]*content=["']([^"']+)["']`,
    'i'
  );
  const m1 = html.match(r1);
  if (m1?.[1]) return m1[1];

  const r2 = new RegExp(
    `<meta\\s+[^>]*content=["']([^"']+)["'][^>]*(?:property|name)=["']${escaped}["']`,
    'i'
  );
  const m2 = html.match(r2);
  if (m2?.[1]) return m2[1];
  return undefined;
}

function extractTitleTag(html) {
  if (!html) return undefined;
  const m = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  if (!m?.[1]) return undefined;
  return m[1]
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ')
    .trim();
}

function isBlockedTitle(title) {
  if (!title) return true;
  const lower = title.toLowerCase();
  return (
    lower.includes('não é possível acessar') ||
    lower.includes('access denied') ||
    lower.includes('blocked') ||
    lower.includes('attention required') ||
    lower.includes('just a moment') ||
    lower.includes('robô') ||
    lower.includes('captcha') ||
    lower.includes('403 forbidden') ||
    lower.includes('error 403')
  );
}

function extractTitleFromUrlSlug(urlStr) {
  try {
    const parsed = new URL(urlStr);
    const segments = parsed.pathname.split('/').filter(Boolean);
    const candidates = segments.filter(
      (s) => s.includes('-') && s.length > 5 && !/^[0-9a-f]{8,}$/i.test(s)
    );
    if (candidates.length > 0) {
      candidates.sort((a, b) => b.split('-').length - a.split('-').length);
      const words = candidates[0].split('-').filter(Boolean);
      if (words.length > 1) {
        const title = words.join(' ');
        return title.charAt(0).toUpperCase() + title.slice(1);
      }
    }
  } catch {
    // ignore invalid URL
  }
  return undefined;
}

function extractPriceFromHtml(html) {
  if (!html) return undefined;

  const metaPrice =
    extractMetaTag(html, 'product:price:amount') ||
    extractMetaTag(html, 'og:price:amount') ||
    extractMetaTag(html, 'itemprop:price') ||
    extractMetaTag(html, 'price');

  if (metaPrice) {
    const val = Number.parseFloat(metaPrice.replace(/[^\d.,]/g, '').replace(',', '.'));
    if (Number.isFinite(val) && val > 0) return val;
  }

  const itempropMatch =
    html.match(/itemprop=["']price["'][^>]*content=["']([^"']+)["']/i) ||
    html.match(/content=["']([^"']+)["'][^>]*itemprop=["']price["']/i);
  if (itempropMatch?.[1]) {
    const val = Number.parseFloat(itempropMatch[1].replace(/[^\d.,]/g, '').replace(',', '.'));
    if (Number.isFinite(val) && val > 0) return val;
  }

  const jsonLdMatches = html.matchAll(
    /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi
  );
  for (const match of jsonLdMatches) {
    const pMatch = match[1].match(/"(?:lowPrice|price)"\s*:\s*"?([\d]+(?:[.,]\d{1,2})?)"?/i);
    if (pMatch?.[1]) {
      const val = Number.parseFloat(pMatch[1].replace(',', '.'));
      if (Number.isFinite(val) && val > 0) return val;
    }
  }

  const twitterData1 = extractMetaTag(html, 'twitter:data1');
  if (twitterData1) {
    const m = twitterData1.match(/R\$\s*([\d.]+(?:,\d{2})?)/i);
    if (m?.[1]) {
      const val = Number.parseFloat(m[1].replace(/\./g, '').replace(',', '.'));
      if (Number.isFinite(val) && val > 0) return val;
    }
  }

  const brMatch = html.match(
    /(?:pre[çc]o|valor|price)[\s\S]{0,100}?R\$\s*([\d]{1,3}(?:\.[\d]{3})*,\d{2})/i
  );
  if (brMatch?.[1]) {
    const val = Number.parseFloat(brMatch[1].replace(/\./g, '').replace(',', '.'));
    if (Number.isFinite(val) && val > 0) return val;
  }

  return undefined;
}

async function extractUrlMetadata(url) {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6000);
    const response = await fetch(url, {
      signal: controller.signal,
      redirect: 'follow',
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
        Accept:
          'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
        'Accept-Language': 'pt-BR,pt;q=0.9,en-US;q=0.8,en;q=0.7',
      },
    });
    clearTimeout(timer);

    const html = response.ok ? await response.text() : '';
    let title =
      extractMetaTag(html, 'og:title') ||
      extractMetaTag(html, 'twitter:title') ||
      extractTitleTag(html);

    if (isBlockedTitle(title)) {
      title = extractTitleFromUrlSlug(url);
    }

    let image =
      extractMetaTag(html, 'og:image') || extractMetaTag(html, 'twitter:image');
    if (image?.startsWith('//')) {
      image = `https:${image}`;
    }

    const price = extractPriceFromHtml(html);

    return {
      url,
      title: title ? title.trim() : undefined,
      image: image ? image.trim() : undefined,
      price,
    };
  } catch {
    return {
      url,
      title: extractTitleFromUrlSlug(url),
    };
  }
}

/* ==================== Context & Prompt ==================== */

function loadUserContext(userId) {
  const accounts = db
    .prepare("SELECT id, name, type FROM accounts WHERE user_id = ? AND status = 'active' ORDER BY name")
    .all(userId);
  const cards = db
    .prepare(
      "SELECT id, name, closing_day, due_day FROM credit_cards WHERE user_id = ? AND status = 'active' ORDER BY name"
    )
    .all(userId);
  const categories = db
    .prepare('SELECT id, name, type FROM categories WHERE user_id = ? ORDER BY name')
    .all(userId);

  return { accounts, cards, categories };
}

function buildSystemInstruction(userId) {
  const { dateBr, dateIso, timeBr } = getNowInSaoPaulo();
  const { accounts, cards, categories } = loadUserContext(userId);

  const financeCats = categories
    .filter((c) => c.type === 'finance' || c.type === 'both')
    .map((c) => c.name);
  const taskCats = categories
    .filter((c) => c.type === 'task' || c.type === 'both')
    .map((c) => `${c.name} (id:${c.id})`);

  const accountNames = accounts.map((a) => a.name);
  const cardDesc = cards.map((c) => `${c.name} (fecha dia ${c.closing_day}, vence dia ${c.due_day})`);

  return `Você é o assistente do app Rotina. Retorne APENAS 1 objeto JSON válido (sem markdown).
Data SP: ${dateBr} ${timeBr} (ISO ${dateIso}).

Contexto:
- Contas: [${accountNames.join(', ') || 'Nenhuma'}]
- Cartões: [${cardDesc.join(', ') || 'Nenhum'}]
- Cat. financeiras: [${financeCats.join(', ') || 'Geral'}]
- Cat. chamados: [${taskCats.join(', ') || 'Trabalho'}]

Regras:
1) URL de loja/produto -> SEMPRE "create_future_purchase" (se faltar preço, "ask_clarification" perguntando só o valor; nunca pergunte conta/cartão).
2) "create_transaction": Pix/Débito/Transf./Dinheiro/Boleto -> origin_type:"account"; Crédito/Parcelado/Fatura -> "credit_card". Transferência -> type:"transfer" com origin_name e destination_account_name. Em "Nx de Y", installment_mode:"installment", amount:Y. Em "X em Nx", installment_mode:"total", amount:X. Se ambíguo (conta vs cartão) ou faltar valor/origem -> "ask_clarification".
3) "create_future_purchase": exige title e estimated_price>0; preserve url/image_url.
4) "create_ticket": chamados/tickets/tarefas. priority 1..5 (3 padrão), due_date YYYY-MM-DD ou null, category_id/category_name.
5) "web_search": fatos atuais, cotações, notícias, clima ou "/pesquisar"; preencha search_query (não use para links de compra futura).
6) "ask_clarification": falta dado crítico. 7) "chat": conversa geral.

JSON:
- {"action":"create_transaction","data":{"description":"","amount":0,"type":"expense|income|transfer","date":"${dateIso}","status":"paid|pending","origin_type":"account|credit_card","origin_name":"","destination_account_name":null,"payment_method":"pix","category_name":"","is_installment":false,"installments":null,"installment_mode":"total","is_recurring":false,"recurrence_frequency":null}}
- {"action":"create_future_purchase","data":{"title":"","estimated_price":0,"url":null,"image_url":null,"category_label":"Geral","priority":"medium"}}
- {"action":"create_ticket","data":{"title":"","description":"","priority":3,"due_date":null,"category_id":null,"category_name":"Trabalho"}}
- {"action":"web_search","search_query":""}
- {"action":"ask_clarification","message":""}
- {"action":"chat","message":""}`;
}

/* ==================== AI Usage Logging & Limits ==================== */

const DEFAULT_WEB_SEARCH_MODEL = 'gemini-2.5-flash-lite';
const DEFAULT_TRANSCRIBE_MODEL = 'gemini-transcribe-1';

function getWebSearchModel() {
  const cfg = readAppConfig();
  return (
    String(cfg?.geminiSearchModel || process.env.GEMINI_SEARCH_MODEL || DEFAULT_WEB_SEARCH_MODEL).trim() ||
    DEFAULT_WEB_SEARCH_MODEL
  );
}

function getTranscribeModel() {
  const cfg = readAppConfig();
  return (
    String(
      cfg?.geminiTranscribeModel || process.env.GEMINI_TRANSCRIBE_MODEL || DEFAULT_TRANSCRIBE_MODEL
    ).trim() || DEFAULT_TRANSCRIBE_MODEL
  );
}

function getStartOfDayUtcIso(timeZone = 'America/Los_Angeles', referenceDate = new Date()) {
  const dateParts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(referenceDate);

  const pick = (parts, type) => Number(parts.find((p) => p.type === type)?.value || 0);
  const year = pick(dateParts, 'year');
  const month = pick(dateParts, 'month');
  const day = pick(dateParts, 'day');

  const guessUtc = Date.UTC(year, month - 1, day, 0, 0, 0);
  const tzParts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(new Date(guessUtc));

  const tzAsUtc = Date.UTC(
    pick(tzParts, 'year'),
    pick(tzParts, 'month') - 1,
    pick(tzParts, 'day'),
    pick(tzParts, 'hour'),
    pick(tzParts, 'minute'),
    pick(tzParts, 'second')
  );
  const offsetMs = tzAsUtc - guessUtc;
  return new Date(guessUtc - offsetMs).toISOString();
}

const DEFAULT_MODEL_LIMITS = {
  'gemini-3.5-flash-lite': { rpm: 15, tpm: 250000, rpd: 500 },
  'gemini-transcribe-1': { rpm: 30, tpm: 100000, rpd: 300 },
  'gemini-2.5-flash-lite': { rpm: 10, tpm: 250000, rpd: 20 },
  'gemini-2.5-flash': { rpm: 10, tpm: 250000, rpd: 250 },
  'gemini-2.0-flash': { rpm: 15, tpm: 1000000, rpd: 1500 },
  'gemini-1.5-flash': { rpm: 15, tpm: 1000000, rpd: 1500 },
};

function getModelLimits(model) {
  const modelKey = String(model || DEFAULT_GEMINI_MODEL).trim();
  const normalized = modelKey.toLowerCase();

  let base = DEFAULT_MODEL_LIMITS[normalized];
  if (!base) {
    if (normalized.includes('pro')) {
      base = { rpm: 5, tpm: 250000, rpd: 100 };
    } else {
      base = { rpm: 15, tpm: 250000, rpd: 500 };
    }
  }

  const cfg = readAppConfig();
  const customRoot = cfg?.geminiLimits;
  if (!customRoot || typeof customRoot !== 'object') {
    return { ...base };
  }

  const perModel =
    customRoot[modelKey] && typeof customRoot[modelKey] === 'object'
      ? customRoot[modelKey]
      : customRoot[normalized] && typeof customRoot[normalized] === 'object'
        ? customRoot[normalized]
        : null;

  const override = perModel || customRoot;
  return {
    rpm: Number.isFinite(Number(override.rpm)) && Number(override.rpm) > 0 ? Number(override.rpm) : base.rpm,
    tpm: Number.isFinite(Number(override.tpm)) && Number(override.tpm) > 0 ? Number(override.tpm) : base.tpm,
    rpd: Number.isFinite(Number(override.rpd)) && Number(override.rpd) > 0 ? Number(override.rpd) : base.rpd,
  };
}

function logAiUsage({
  userId = null,
  channel = 'web',
  model,
  usageMetadata = null,
  status = 'ok',
  createdAt = null,
}) {
  try {
    const safeChannel = channel === 'telegram' ? 'telegram' : 'web';
    const safeStatus = ['ok', 'rate_limited', 'error'].includes(status) ? status : 'error';
    const safeModel = String(model || DEFAULT_GEMINI_MODEL).trim();
    const promptTokens = Math.max(0, Math.floor(Number(usageMetadata?.promptTokenCount) || 0));
    const candidatesTokens = Math.max(
      0,
      Math.floor(Number(usageMetadata?.candidatesTokenCount) || 0)
    );
    const totalTokens = Math.max(
      0,
      Math.floor(Number(usageMetadata?.totalTokenCount) || promptTokens + candidatesTokens)
    );
    const ts = createdAt ? new Date(createdAt).toISOString() : new Date().toISOString();

    db.prepare(`
      INSERT INTO ai_usage_logs (
        user_id, channel, model, prompt_tokens, candidates_tokens, total_tokens, status, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(userId, safeChannel, safeModel, promptTokens, candidatesTokens, totalTokens, safeStatus, ts);
  } catch (err) {
    console.warn('[AI Usage] Falha ao registrar uso:', err.message);
  }
}

function getUsageSummary(modelOverride) {
  const model = String(modelOverride || getGeminiConfig().model || DEFAULT_GEMINI_MODEL).trim();
  const limits = getModelLimits(model);

  const since60s = new Date(Date.now() - 60_000).toISOString();
  // Mirror Google AI Studio daily reset at midnight Pacific Time (America/Los_Angeles)
  const startOfTodayPacific = getStartOfDayUtcIso('America/Los_Angeles');

  // Official AI Studio TPM counts INPUT tokens only (prompt_tokens)
  const recentRow = db
    .prepare(`
      SELECT
        COUNT(*) AS rpm,
        COALESCE(SUM(prompt_tokens), 0) AS tpm
      FROM ai_usage_logs
      WHERE model = ? AND status = 'ok' AND created_at >= ?
    `)
    .get(model, since60s);

  const dailyRow = db
    .prepare(`
      SELECT COUNT(*) AS rpd
      FROM ai_usage_logs
      WHERE model = ? AND status = 'ok' AND created_at >= ?
    `)
    .get(model, startOfTodayPacific);

  return {
    model,
    rpm: Number(recentRow?.rpm) || 0,
    tpm: Number(recentRow?.tpm) || 0,
    rpd: Number(dailyRow?.rpd) || 0,
    limits,
  };
}

/* ==================== Gemini REST Client ==================== */

async function callGeminiRest({
  apiKey,
  model,
  systemInstruction,
  history,
  userId = null,
  channel = 'web',
}) {
  // Always use the configured primary model (avoids hitting zero-quota fallback models)
  const candidates = [model || DEFAULT_GEMINI_MODEL];

  let lastError = null;
  for (const modelName of candidates) {
    let logged = false;
    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
        modelName
      )}:generateContent?key=${encodeURIComponent(apiKey)}`;

      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemInstruction: {
            parts: [{ text: systemInstruction }],
          },
          contents: history,
          generationConfig: {
            responseMimeType: 'application/json',
            temperature: 0.1,
          },
        }),
      });

      const bodyText = await response.text();
      if (!response.ok) {
        logAiUsage({
          userId,
          channel,
          model: modelName,
          status: response.status === 429 ? 'rate_limited' : 'error',
        });
        logged = true;
        let msg = `Gemini HTTP ${response.status}`;
        try {
          const parsedErr = JSON.parse(bodyText);
          if (parsedErr?.error?.message) msg = parsedErr.error.message;
        } catch {
          // keep default msg
        }
        console.warn(`[Gemini][Classifier][${modelName}] HTTP ${response.status}: ${msg}`);
        throw new Error(msg);
      }

      const data = JSON.parse(bodyText);
      const text = data?.candidates?.[0]?.content?.parts
        ?.map((p) => p?.text || '')
        .join('')
        .trim();

      logAiUsage({
        userId,
        channel,
        model: modelName,
        usageMetadata: data?.usageMetadata || null,
        status: text ? 'ok' : 'error',
      });
      logged = true;

      if (text) return text;
      throw new Error(`Modelo ${modelName} retornou resposta vazia.`);
    } catch (err) {
      if (!logged) {
        logAiUsage({
          userId,
          channel,
          model: modelName,
          status: 'error',
        });
      }
      lastError = err;
    }
  }

  throw lastError || new Error('Não foi possível obter resposta do Google Gemini.');
}

function parseJsonResponse(rawText) {
  const cleaned = String(rawText || '')
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```$/i, '')
    .trim();
  return JSON.parse(cleaned);
}

/* ==================== Audio Transcription (Gemini inlineData) ==================== */

const SUPPORTED_AUDIO_MIME_TYPES = new Set([
  'audio/webm',
  'audio/ogg',
  'audio/mp4',
  'audio/mpeg',
  'audio/mp3',
  'audio/wav',
  'audio/x-wav',
  'audio/x-m4a',
  'audio/m4a',
  'audio/aac',
  'audio/flac',
]);

function normalizeAudioMimeType(raw) {
  if (!raw || typeof raw !== 'string') return '';
  const base = raw.split(';')[0].trim().toLowerCase();
  if (!SUPPORTED_AUDIO_MIME_TYPES.has(base)) return '';
  if (base === 'audio/x-m4a' || base === 'audio/m4a') return 'audio/mp4';
  if (base === 'audio/x-wav') return 'audio/wav';
  if (base === 'audio/mp3') return 'audio/mpeg';
  return base;
}

async function transcribeAudio(buffer, mimeType, userId = null, channel = 'web', options = {}) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw new Error('Arquivo de áudio vazio ou inválido.');
  }
  const normalizedMime = normalizeAudioMimeType(mimeType);
  if (!normalizedMime) {
    throw new Error(
      `Formato de áudio não suportado (${mimeType || 'desconhecido'}). Use WebM, OGG, MP4, MP3 ou WAV.`
    );
  }

  const { apiKey, model } = getGeminiConfig();
  const safeChannel = channel === 'telegram' ? 'telegram' : 'web';
  // Prefer dedicated gemini-transcribe-1 (30 RPM / 100K TPM / 300 RPD), transparent fallback to primary model
  const candidates = Array.from(
    new Set([getTranscribeModel(), model || DEFAULT_GEMINI_MODEL])
  );

  if (options?.transcribeClient) {
    let lastMockError = null;
    for (const modelName of candidates) {
      let logged = false;
      try {
        const mockRes = await options.transcribeClient({
          buffer,
          mimeType: normalizedMime,
          apiKey,
          model: modelName,
          userId,
          channel: safeChannel,
        });
        const text =
          typeof mockRes === 'string'
            ? mockRes.trim()
            : String(mockRes?.text || '').trim();
        logAiUsage({
          userId,
          channel: safeChannel,
          model: mockRes?.model || modelName,
          usageMetadata: mockRes?.usageMetadata || null,
          status: text ? 'ok' : 'error',
        });
        logged = true;
        if (text) return text;
        throw new Error(`Modelo ${modelName} não retornou transcrição.`);
      } catch (err) {
        if (!logged) {
          logAiUsage({
            userId,
            channel: safeChannel,
            model: modelName,
            status: err?.status === 429 ? 'rate_limited' : 'error',
          });
        }
        lastMockError = err;
      }
    }
    throw lastMockError || new Error('Não foi possível transcrever o áudio.');
  }

  if (!apiKey) {
    throw new Error(
      'Chave da API do Google Gemini não configurada. Acesse Ajustes → Integrações (admin).'
    );
  }

  const base64Audio = buffer.toString('base64');

  let lastError = null;
  for (const modelName of candidates) {
    let logged = false;
    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
        modelName
      )}:generateContent?key=${encodeURIComponent(apiKey)}`;

      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [
            {
              role: 'user',
              parts: [
                {
                  text: 'Transcreva fielmente o áudio a seguir em português do Brasil. Retorne APENAS o texto transcrito, sem comentários, sem aspas e sem formatação markdown.',
                },
                {
                  inlineData: {
                    mimeType: normalizedMime,
                    data: base64Audio,
                  },
                },
              ],
            },
          ],
          generationConfig: {
            temperature: 0.0,
          },
        }),
      });

      const bodyText = await response.text();
      if (!response.ok) {
        logAiUsage({
          userId,
          channel: safeChannel,
          model: modelName,
          status: response.status === 429 ? 'rate_limited' : 'error',
        });
        logged = true;
        let msg = `Gemini HTTP ${response.status}`;
        try {
          const parsedErr = JSON.parse(bodyText);
          if (parsedErr?.error?.message) msg = parsedErr.error.message;
        } catch {
          // keep default msg
        }
        console.warn(`[Gemini][Audio][${modelName}] HTTP ${response.status}: ${msg}`);
        throw new Error(msg);
      }

      const data = JSON.parse(bodyText);
      const text = data?.candidates?.[0]?.content?.parts
        ?.map((p) => p?.text || '')
        .join('')
        .trim();

      logAiUsage({
        userId,
        channel: safeChannel,
        model: modelName,
        usageMetadata: data?.usageMetadata || null,
        status: text ? 'ok' : 'error',
      });
      logged = true;

      if (text) return text;
      throw new Error(`Modelo ${modelName} não retornou transcrição.`);
    } catch (err) {
      if (!logged) {
        logAiUsage({
          userId,
          channel: safeChannel,
          model: modelName,
          status: 'error',
        });
      }
      lastError = err;
    }
  }

  throw lastError || new Error('Não foi possível transcrever o áudio no Google Gemini.');
}

/* ==================== Real-time Web Search (DuckDuckGo + Wikipedia PT-BR) ==================== */

const INTERNAL_ACTION_REGEX =
  /\b(chamado|ticket|tarefa|compra\s+futura|wishlist|gastei|paguei|recebi|transferi|transfer[eê]ncia|parcela\w*|fatura|pix|cart[aã]o|boleto|d[eé]bito|cr[eé]dito|sal[aá]rio|receita|despesa)\b/i;

const WEB_SEARCH_USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

function detectDirectWebSearchQuery(text) {
  const raw = String(text || '').trim();
  if (!raw || raw.length < 6) return null;
  if (/https?:\/\//i.test(raw)) return null;
  if (INTERNAL_ACTION_REGEX.test(raw)) return null;

  // Strip brief leading greetings/politeness
  const stripped = raw
    .replace(/^(?:(?:opa|oi|ol[aá]|ei|hey|fala|bom\s+dia|boa\s+tarde|boa\s+noite|por\s+favor|pfv)[,!.\s]+)+/i, '')
    .trim();

  if (!stripped) return null;

  // Pattern 1: "pesquisa/pesquise/pesquisam/pesquisar (aí) (pra mim) ..."
  const p1 = stripped.match(
    /^pesquis\w*\s+(?:(?:a[ií]|ai|pra\s+mim|para\s+mim|aqui|por\s+favor|pfv|sobre|no\s+google|na\s+web|na\s+internet)[,\s]+)*(.+)$/i
  );
  if (p1?.[1]) {
    const q = p1[1].replace(/[?!.]+$/, '').trim();
    return q.length >= 2 ? q : null;
  }

  // Pattern 2: "busca(r)/procura(r) na web/internet/google ..."
  const p2 = stripped.match(
    /^(?:busca|busque|buscar|procura|procure|procurar)\s+(?:na\s+(?:web|internet)|no\s+google)\s+(?:(?:sobre|por|pra\s+mim|para\s+mim)[,\s]+)*(.+)$/i
  );
  if (p2?.[1]) {
    const q = p2[1].replace(/[?!.]+$/, '').trim();
    return q.length >= 2 ? q : null;
  }

  // Pattern 3: common real-time factual & price questions
  if (
    /^(?:qual\s+(?:[eé]\s+)?(?:a\s+|o\s+)?(?:cota[cç][aã]o|pre[cç]o\s+(?:d[eoa]|do|da)|valor\s+(?:d[eoa]|do|da)|selic|previs[aã]o\s+do\s+tempo|clima|temperatura)\b|quanto\s+(?:t[aá]|est[aá]|custa|[eé])(?=\s|$|[?!.,;:])|pre[cç]o\s+(?:d[eoa]|do|da)\b|(?:[uú]ltimas\s+)?not[ií]cias\s+(?:de|sobre|do|da)\b)/i.test(
      stripped
    )
  ) {
    return stripped.replace(/[.]+$/, '').trim();
  }

  return null;
}

const PRICE_INTENT_REGEX =
  /\b(?:pre[cç]os?|quanto\s+(?:custa|t[aá]|est[aá]|[eé])(?=\s|$|[?!.,;:])|valor(?:es)?|barat[oa]s?|em\s+conta|custos?|faixa\s+de\s+pre[cç]o)/i;

const BRL_PRICE_REGEX = /R\$\s*\d{1,3}(?:\.\d{3})*(?:,\d{1,2})?|R\$\s*\d+(?:[.,]\d{1,2})?/i;

function isPriceSearchQuery(text) {
  return PRICE_INTENT_REGEX.test(String(text || ''));
}

function hasBrlPriceInResults(results = []) {
  if (!Array.isArray(results)) return false;
  return results.some((r) => BRL_PRICE_REGEX.test(`${r?.title || ''} ${r?.snippet || ''}`));
}

function buildPriceSearchQuery(query) {
  const base = String(query || '').trim();
  if (!base) return '';
  if (/R\$/i.test(base)) return base;
  if (/pre[cç]o/i.test(base)) return `${base} R$`;
  return `${base} preço R$`;
}

const FINANCIAL_QUOTE_REGEX =
  /\b(d[oó]lar|euro|libra|bitcoin|btc|ethereum|eth|selic|ipca|igpm|ibovespa|cdi|cota[cç][aã]o|c[aâ]mbio|moeda)\b/i;

function isFinancialQuoteQuery(text) {
  return FINANCIAL_QUOTE_REGEX.test(String(text || ''));
}

function extractProductTermForPriceSearch(query) {
  let term = String(query || '')
    .replace(/[?!.,;:]+$/g, '')
    .replace(
      /\b(?:qual\s+(?:[eé]\s+)?(?:a\s+|o\s+)?(?:faixa\s+de\s+)?(?:pre[cç]o|valor)(?:\s+m[eé]dio)?|quanto\s+(?:custa|custam|t[aá]|est[aá]|[eé]|sai|sairia)|me\s+diz\s+(?:o\s+)?(?:pre[cç]o|valor)|pesquis\w*|faixa\s+de\s+pre[cç]o|pre[cç]os?|valores?|valor|mais\s+barat[oa]s?|barat[oa]s?|em\s+conta|custos?|hoje|atualmente|agora|no\s+brasil|em\s+reais|por\s+favor|pfv|pra\s+mim|para\s+mim|a[ií]|ai|r\$)(?=\s|$|[?!.,;:])/gi,
      ' '
    )
    .replace(/\s+/g, ' ')
    .trim();

  // Remove leading prepositions/articles left over after stripping filler words
  term = term.replace(/^(?:(?:de|do|da|dos|das|um|uma|uns|umas|o|a|os|as|em|no|na)\s+)+/i, '').trim();
  return term || String(query || '').trim();
}

function buildPriceDealsQuery(query) {
  const term = extractProductTermForPriceSearch(query);
  return `${term} preço R$ (site:promobit.com.br/oferta OR site:pelando.com.br OR site:zoom.com.br)`;
}

function buildPriceComparatorQuery(query) {
  const core = String(query || '')
    .replace(/\b(quanto\s+(?:custa|t[aá]|est[aá])|qual\s+(?:[eé]\s+)?(?:o\s+)?(?:pre[cç]o|valor)\s*(?:d[eoa]|do|da)?)\b/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
  return `${core || query} preço R$ (Zoom OR Buscapé OR Promobit OR Pelando)`;
}

const NEWS_INTENT_REGEX =
  /\b(not[ií]cias?|manchetes?|[uú]ltimas\s+not[ií]cias|o\s+que\s+aconteceu\s+hoje|aconteceu\s+hoje|notici[aá]rio)\b/i;

const IT_INTENT_REGEX =
  /\b(c[oó]digo|programa[cç][aã]o|javascript|typescript|node\.?js|react|python|docker|linux|sql|sqlite|postgres|api|rest|http|erro|bug|stack|github|git|npm|vite|tailwind|css|html|json|bash|powershell|servidor)\b/i;

function isNewsSearchQuery(text) {
  return NEWS_INTENT_REGEX.test(String(text || ''));
}

function isItSearchQuery(text) {
  return IT_INTENT_REGEX.test(String(text || ''));
}

const NON_PRODUCT_PATH_SEGMENTS = new Set([
  'busca',
  'search',
  'categoria',
  'categorias',
  'c',
  'lista',
  'b',
  'anuncios',
  'promocoes',
  'ofertas',
  'departamento',
  'departamentos',
]);

const PRODUCT_PATH_SEGMENTS = new Set([
  'produto',
  'produtos',
  'dp',
  'p',
  'oferta',
  'item',
  'pd',
]);

const NON_PRODUCT_QUERY_PARAMS = ['q', 'k', 'search', 's'];

function countBrlPriceResults(results = []) {
  if (!Array.isArray(results)) return 0;
  return results.filter((r) => BRL_PRICE_REGEX.test(`${r?.title || ''} ${r?.snippet || ''}`)).length;
}

const INTERNATIONAL_LISTING_REGEX =
  /\b(compra\s+internacional|envio\s+internacional|importado\s+da\s+china|impostos?\s+de\s+importa[cç][aã]o)\b/i;

function isInternationalListing(item) {
  return INTERNATIONAL_LISTING_REGEX.test(`${item?.title || ''} ${item?.snippet || ''}`);
}

function filterDomesticPriceResults(results = []) {
  if (!Array.isArray(results) || results.length === 0) return [];
  const domestic = results.filter((item) => !isInternationalListing(item));
  return domestic.length > 0 ? domestic : results;
}

function buildDomainPriceQuery(cleanProductTerm, domain) {
  const term = String(cleanProductTerm || '').trim();
  const cleanDomain = String(domain || '').trim().toLowerCase();
  return `${term} preço R$ site:${cleanDomain}`;
}

function balanceResultsByDomain(
  perDomainLists = [],
  extraResults = [],
  maxResults = 6,
  maxPerDomain = 2
) {
  const hasAnyDomestic =
    perDomainLists.some(
      (list) => Array.isArray(list) && list.some((r) => !isInternationalListing(r))
    ) ||
    (Array.isArray(extraResults) && extraResults.some((r) => !isInternationalListing(r)));

  const sanitize = (list) => {
    if (!Array.isArray(list) || list.length === 0) return [];
    const filtered = hasAnyDomestic ? list.filter((r) => !isInternationalListing(r)) : list;
    return rankPriceSearchResults(filtered);
  };

  const domainQueues = perDomainLists.map(sanitize);
  const cleanExtra = sanitize(extraResults);

  const selected = [];
  const seen = new Set();
  const domainPicked = domainQueues.map(() => 0);

  // Pass 1: round-robin up to maxPerDomain per store so no single marketplace monopolizes slots
  for (let round = 0; round < maxPerDomain && selected.length < maxResults; round += 1) {
    for (let d = 0; d < domainQueues.length && selected.length < maxResults; d += 1) {
      if (domainPicked[d] >= maxPerDomain) continue;
      const queue = domainQueues[d];
      while (queue.length > 0) {
        const candidate = queue.shift();
        if (!candidate?.url || seen.has(candidate.url)) continue;
        seen.add(candidate.url);
        selected.push(candidate);
        domainPicked[d] += 1;
        break;
      }
    }
  }

  // Pass 2: backfill remaining slots from extra results (open/inurl searches) first
  for (const candidate of cleanExtra) {
    if (selected.length >= maxResults) break;
    if (!candidate?.url || seen.has(candidate.url)) continue;
    seen.add(candidate.url);
    selected.push(candidate);
  }

  // Pass 3: backfill any remaining slots with leftover items from domain queues
  for (const queue of domainQueues) {
    if (selected.length >= maxResults) break;
    for (const candidate of queue) {
      if (selected.length >= maxResults) break;
      if (!candidate?.url || seen.has(candidate.url)) continue;
      seen.add(candidate.url);
      selected.push(candidate);
    }
  }

  return selected;
}

function buildPreferredDomainsQuery(query, domains = []) {
  const term = extractProductTermForPriceSearch(query);
  const siteFilter = domains.map((d) => `site:${d}`).join(' OR ');
  return `${term} preço R$ (${siteFilter})`;
}

function isLikelyProductUrl(rawUrl) {
  const input = String(rawUrl || '').trim();
  if (!input) return false;

  let parsed;
  try {
    parsed = new URL(input);
  } catch {
    return false;
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;

  const hostname = (parsed.hostname || '').toLowerCase();
  const pathname = (parsed.pathname || '/').toLowerCase();
  const pathAndSearch = `${pathname}${parsed.search || ''}`.toLowerCase();
  const segments = pathname.split('/').filter(Boolean);

  // Marketplace-specific rules (before generic heuristics)
  if (hostname.includes('mercadolivre.com.br') || hostname.includes('mercadolibre.com')) {
    if (hostname.startsWith('lista.')) return false;
    if (NON_PRODUCT_QUERY_PARAMS.some((p) => parsed.searchParams.has(p))) return false;
    if (hostname.startsWith('produto.')) return true;
    if (/\/mlb-\d+/i.test(pathname) || /\/p\/mlb\d+/i.test(pathname)) return true;
    return false;
  }

  if (hostname.includes('amazon.')) {
    if (/\/dp\/[a-z0-9]+/i.test(pathname) || /\/gp\/product\/[a-z0-9]+/i.test(pathname)) {
      return true;
    }
    return false;
  }

  if (hostname.includes('olx.com.br')) {
    if (NON_PRODUCT_QUERY_PARAMS.some((p) => parsed.searchParams.has(p))) return false;
    if (
      pathname.includes('/anuncios') ||
      pathname.includes('/estado-') ||
      pathname.includes('/regiao-') ||
      segments.some((seg) => NON_PRODUCT_PATH_SEGMENTS.has(seg))
    ) {
      return false;
    }
    return /(?:-|\/)\d{6,}\/?$/.test(pathname);
  }

  // Penalize search/listing/category query parameters
  for (const param of NON_PRODUCT_QUERY_PARAMS) {
    if (parsed.searchParams.has(param)) return false;
  }

  // Penalize generic listing/search/category paths
  if (pathAndSearch.includes('/s?')) return false;
  if (segments.length > 0 && segments[segments.length - 1] === 's') return false;
  if (segments.some((seg) => NON_PRODUCT_PATH_SEGMENTS.has(seg))) return false;

  // Prioritize explicit product/offer URL patterns
  if (pathname.includes('/gp/product/')) return true;
  if (/mlb-?\d{5,}/i.test(pathname)) return true;
  if (segments.some((seg) => PRODUCT_PATH_SEGMENTS.has(seg))) return true;

  // Prioritize deep product slugs
  const hasLongHyphenatedSlug = segments.some(
    (seg) => seg.length >= 20 && (seg.match(/-/g) || []).length >= 3
  );
  if (hasLongHyphenatedSlug) return true;

  const slugWithHyphenOrDigitCount = segments.filter((seg) => /[-0-9]/.test(seg)).length;
  if (slugWithHyphenOrDigitCount >= 2) return true;

  return false;
}

function rankPriceSearchResults(results = []) {
  if (!Array.isArray(results) || results.length === 0) return [];
  return results
    .map((item, idx) => {
      const isProduct = isLikelyProductUrl(item?.url);
      const hasPrice = BRL_PRICE_REGEX.test(`${item?.title || ''} ${item?.snippet || ''}`);
      const tier = isProduct ? (hasPrice ? 0 : 1) : hasPrice ? 2 : 3;
      return { item, idx, tier };
    })
    .sort((a, b) => a.tier - b.tier || a.idx - b.idx)
    .map((entry) => entry.item);
}

async function fetchSearxngOnce(baseUrl, queryText, plan, fetchImpl) {
  const params = new URLSearchParams({
    q: queryText,
    format: 'json',
    language: 'pt-BR',
    categories: plan.categories,
  });
  if (plan.time_range) {
    params.set('time_range', plan.time_range);
  }

  const endpoint = `${baseUrl}/search?${params.toString()}`;
  try {
    const res = await fetchImpl(
      endpoint,
      {
        headers: {
          'User-Agent': WEB_SEARCH_USER_AGENT,
          Accept: 'application/json',
        },
      },
      5000
    );

    if (!res.ok) {
      console.warn(`[WebSearch][SearXNG] HTTP ${res.status} em ${endpoint}`);
      return { ok: false, results: [], infobox: null };
    }

    const data = await res.json();
    const rawResults = Array.isArray(data?.results) ? data.results : [];
    const seen = new Set();
    const parsed = [];

    for (const item of rawResults) {
      const url = String(item?.url || '').trim();
      if (!url || !/^https?:\/\//i.test(url) || seen.has(url)) continue;
      seen.add(url);
      parsed.push({
        title: stripHtmlTags(item?.title || url) || url,
        snippet: stripHtmlTags(item?.content || item?.snippet || ''),
        url,
      });
    }

    const rawInfobox = Array.isArray(data?.infoboxes) ? data.infoboxes[0] : null;
    const infobox =
      rawInfobox && (rawInfobox.infobox || rawInfobox.content)
        ? {
            title: stripHtmlTags(rawInfobox.infobox || ''),
            content: stripHtmlTags(rawInfobox.content || ''),
            url: Array.isArray(rawInfobox.urls) && rawInfobox.urls[0]?.url
              ? String(rawInfobox.urls[0].url)
              : '',
          }
        : null;

    return { ok: true, results: parsed, infobox };
  } catch (err) {
    console.warn(`[WebSearch][SearXNG] Falha em ${endpoint}: ${err.message}`);
    return { ok: false, results: [], infobox: null };
  }
}

async function searchSearxng(query, maxResults = 6, options = {}) {
  const { url: baseUrl } = options?.baseUrl !== undefined
    ? { url: String(options.baseUrl || '').trim().replace(/\/+$/, '') }
    : getSearxngConfig();

  if (!baseUrl) {
    return { results: [], infobox: null };
  }

  const priceIntent = isPriceSearchQuery(query) && !isFinancialQuoteQuery(query);
  const cleanProductTerm = priceIntent ? extractProductTermForPriceSearch(query) : '';
  const effectiveQuery = priceIntent
    ? buildPriceSearchQuery(cleanProductTerm)
    : String(query || '').trim();
  const preferredDomains = priceIntent
    ? (options?.priceDomains !== undefined
        ? normalizePriceSearchDomains(options.priceDomains)
        : getPriceSearchDomains()
      ).slice(0, 5)
    : [];

  const isNews = !priceIntent && isNewsSearchQuery(query);

  const attemptPlans = isNews
    ? [
        { categories: 'news', time_range: 'day' },
        { categories: 'general', time_range: null },
      ]
    : [{ categories: 'general', time_range: null }];

  const fetchImpl = options?.fetchImpl || fetchWithTimeout;

  for (const plan of attemptPlans) {
    let perDomainLists = [];
    let extraResults = [];
    let merged = [];
    let infobox = null;

    if (priceIntent && preferredDomains.length > 0) {
      // Query each preferred domain in parallel for balanced store coverage (quota per domain)
      const settled = await Promise.allSettled(
        preferredDomains.map((domain) =>
          fetchSearxngOnce(
            baseUrl,
            buildDomainPriceQuery(cleanProductTerm, domain),
            plan,
            fetchImpl
          )
        )
      );

      const okResponses = settled
        .filter((entry) => entry.status === 'fulfilled' && entry.value?.ok)
        .map((entry) => entry.value);

      if (okResponses.length === 0) {
        return { results: [], infobox: null };
      }

      const seen = new Set();
      for (const resp of okResponses) {
        if (!infobox && resp.infobox) infobox = resp.infobox;
        perDomainLists.push(resp.results);
        for (const item of resp.results) {
          if (!seen.has(item.url)) {
            seen.add(item.url);
            merged.push(item);
          }
        }
      }

      const domesticPool = filterDomesticPriceResults(merged);

      // If preferred domains returned empty or fewer than 2 domestic results with R$,
      // complement with a clean open SearXNG search (no site:, inurl:, or quoted exclusions)
      if (merged.length === 0 || countBrlPriceResults(domesticPool) < 2) {
        const openRes = await fetchSearxngOnce(baseUrl, effectiveQuery, plan, fetchImpl);
        if (openRes.ok) {
          if (!infobox && openRes.infobox) infobox = openRes.infobox;
          extraResults.push(...openRes.results);
          for (const item of openRes.results) {
            if (!seen.has(item.url)) {
              seen.add(item.url);
              merged.push(item);
            }
          }
        }
      }

      if (merged.length === 0) {
        continue;
      }

      return {
        results: balanceResultsByDomain(perDomainLists, extraResults, maxResults, 2),
        infobox,
      };
    }

    const first = await fetchSearxngOnce(baseUrl, effectiveQuery, plan, fetchImpl);
    if (!first.ok) {
      return { results: [], infobox: null };
    }

    merged = [...first.results];
    infobox = first.infobox;

    if (merged.length === 0) {
      continue;
    }

    const finalResults = priceIntent
      ? rankPriceSearchResults(filterDomesticPriceResults(merged))
      : merged;

    return {
      results: finalResults.slice(0, maxResults),
      infobox,
    };
  }

  return { results: [], infobox: null };
}

function decodeHtmlEntities(input) {
  return String(input || '')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;|&#x27;/gi, "'")
    .replace(/&nbsp;/gi, ' ')
    .replace(/&#(\d+);/g, (_m, dec) => String.fromCharCode(Number(dec)))
    .replace(/&#x([0-9a-f]+);/gi, (_m, hex) => String.fromCharCode(parseInt(hex, 16)));
}

function stripHtmlTags(html) {
  return decodeHtmlEntities(String(html || '').replace(/<[^>]+>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();
}

function unwrapDuckDuckGoUrl(rawHref) {
  let href = decodeHtmlEntities(String(rawHref || '').trim());
  if (!href) return '';
  if (href.startsWith('//')) href = `https:${href}`;
  if (/^https?:\/\/(?:www\.|html\.|lite\.)?duckduckgo\.com\/l\/?\?/i.test(href)) {
    try {
      const parsed = new URL(href);
      const target = parsed.searchParams.get('uddg');
      if (target) href = target;
    } catch {
      // keep raw href
    }
  }
  if (!/^https?:\/\//i.test(href)) return '';
  if (/duckduckgo\.com\/y\.js/i.test(href)) return '';
  return href;
}

function parseDuckDuckGoHtml(html, maxResults = 5) {
  const source = String(html || '');
  if (!source) return [];

  const results = [];
  const seen = new Set();

  // Format 1: DuckDuckGo HTML (html.duckduckgo.com/html)
  const linkRegex = /<a[^>]*class=["'][^"']*result__a[^"']*["'][^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  const links = [...source.matchAll(linkRegex)];
  const snippetRegex = /<(?:a|div)[^>]*class=["'][^"']*result__snippet[^"']*["'][^>]*>([\s\S]*?)<\/(?:a|div)>/gi;
  const snippets = [...source.matchAll(snippetRegex)];

  for (let i = 0; i < links.length && results.length < maxResults; i += 1) {
    const url = unwrapDuckDuckGoUrl(links[i][1]);
    if (!url || seen.has(url)) continue;
    seen.add(url);
    const title = stripHtmlTags(links[i][2]) || url;
    const snippet = snippets[i]?.[1] ? stripHtmlTags(snippets[i][1]) : '';
    results.push({ title, snippet, url });
  }

  if (results.length > 0) return results;

  // Format 2: DuckDuckGo Lite (lite.duckduckgo.com/lite)
  const liteLinkRegex = /<a[^>]*href=["']([^"']+)["'][^>]*class=["'][^"']*result-link[^"']*["'][^>]*>([\s\S]*?)<\/a>/gi;
  const liteLinks = [...source.matchAll(liteLinkRegex)];
  const liteSnippetRegex = /<td[^>]*class=["'][^"']*result-snippet[^"']*["'][^>]*>([\s\S]*?)<\/td>/gi;
  const liteSnippets = [...source.matchAll(liteSnippetRegex)];

  for (let i = 0; i < liteLinks.length && results.length < maxResults; i += 1) {
    const url = unwrapDuckDuckGoUrl(liteLinks[i][1]);
    if (!url || seen.has(url)) continue;
    seen.add(url);
    const title = stripHtmlTags(liteLinks[i][2]) || url;
    const snippet = liteSnippets[i]?.[1] ? stripHtmlTags(liteSnippets[i][1]) : '';
    results.push({ title, snippet, url });
  }

  return results;
}

async function fetchWithTimeout(url, options = {}, timeoutMs = 5000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function searchDuckDuckGo(query, maxResults = 5) {
  const q = encodeURIComponent(String(query || '').trim());
  const headers = {
    'User-Agent': WEB_SEARCH_USER_AGENT,
    Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
    'Accept-Language': 'pt-BR,pt;q=0.9,en-US;q=0.8,en;q=0.7',
  };

  const endpoints = [
    `https://html.duckduckgo.com/html/?q=${q}&kl=br-pt`,
    `https://lite.duckduckgo.com/lite/?q=${q}&kl=br-pt`,
  ];

  for (const endpoint of endpoints) {
    try {
      const res = await fetchWithTimeout(endpoint, { headers }, 5000);
      if (!res.ok) {
        console.warn(`[WebSearch][DuckDuckGo] HTTP ${res.status} em ${endpoint}`);
        continue;
      }
      const html = await res.text();
      const parsed = parseDuckDuckGoHtml(html, maxResults);
      if (parsed.length > 0) return parsed;
    } catch (err) {
      console.warn(`[WebSearch][DuckDuckGo] Falha em ${endpoint}: ${err.message}`);
    }
  }
  return [];
}

async function searchWikipediaPt(query, maxResults = 3) {
  const q = encodeURIComponent(String(query || '').trim());
  const url = `https://pt.wikipedia.org/w/api.php?action=query&list=search&srsearch=${q}&format=json&utf8=1&srlimit=${maxResults}`;
  try {
    const res = await fetchWithTimeout(
      url,
      {
        headers: {
          'User-Agent': 'RotinaPersonalApp/2.2 (self-hosted assistant)',
          Accept: 'application/json',
        },
      },
      5000
    );
    if (!res.ok) {
      console.warn(`[WebSearch][Wikipedia] HTTP ${res.status}`);
      return [];
    }
    const data = await res.json();
    const items = data?.query?.search;
    if (!Array.isArray(items)) return [];

    return items.slice(0, maxResults).map((item) => ({
      title: String(item.title || '').trim(),
      snippet: stripHtmlTags(item.snippet || ''),
      url: `https://pt.wikipedia.org/wiki/${encodeURIComponent(
        String(item.title || '').trim().replace(/\s+/g, '_')
      )}`,
    }));
  } catch (err) {
    console.warn(`[WebSearch][Wikipedia] Falha: ${err.message}`);
    return [];
  }
}

async function fetchWebSearchBundle(query, maxResults = 6, options = {}) {
  const searxngSearcher = options?.searxngSearcher || searchSearxng;
  const ddgSearcher = options?.ddgSearcher || searchDuckDuckGo;
  const wikiSearcher = options?.wikiSearcher || searchWikipediaPt;
  const priceIntent = isPriceSearchQuery(query);
  const financialQuote = isFinancialQuoteQuery(query);

  // 1. Primary engine: SearXNG (self-hosted, when searxngUrl is configured)
  try {
    const sx = await searxngSearcher(query, maxResults, options);
    if (sx && Array.isArray(sx.results) && sx.results.length > 0) {
      return {
        results: sx.results.slice(0, maxResults),
        infobox: sx.infobox || null,
        engine: 'searxng',
      };
    }
  } catch (err) {
    console.warn(`[WebSearch][SearXNG] Erro no fluxo principal: ${err.message}`);
  }

  // 2. Automatic fallback: DuckDuckGo (deal sites first on product prices) + Wikipedia PT-BR
  if (priceIntent) {
    if (!financialQuote) {
      const preferredDomains = (
        options?.priceDomains !== undefined
          ? normalizePriceSearchDomains(options.priceDomains)
          : getPriceSearchDomains()
      ).slice(0, 5);

      const primaryDdgQuery =
        preferredDomains.length > 0
          ? buildPreferredDomainsQuery(query, preferredDomains)
          : buildPriceDealsQuery(query);
      const dealsResults = await ddgSearcher(primaryDdgQuery, maxResults);
      let combinedDeals = Array.isArray(dealsResults) ? [...dealsResults] : [];

      if (countBrlPriceResults(combinedDeals) < 2) {
        const genericPrice = await ddgSearcher(buildPriceSearchQuery(query), maxResults);
        if (Array.isArray(genericPrice) && genericPrice.length > 0) {
          const seen = new Set(combinedDeals.map((r) => r.url));
          for (const item of genericPrice) {
            if (item?.url && !seen.has(item.url)) {
              seen.add(item.url);
              combinedDeals.push(item);
            }
          }
        }
      }

      if (combinedDeals.length > 0) {
        return {
          results: rankPriceSearchResults(filterDomesticPriceResults(combinedDeals)).slice(
            0,
            maxResults
          ),
          infobox: null,
          engine: 'duckduckgo',
        };
      }

      const wikiFallback = await wikiSearcher(query, Math.min(3, maxResults));
      return {
        results: wikiFallback,
        infobox: null,
        engine: wikiFallback.length > 0 ? 'wikipedia' : 'none',
      };
    }

    // Macro / currency quotes stay on DuckDuckGo
    const primaryQuery = buildPriceSearchQuery(query);
    const first = await ddgSearcher(primaryQuery, maxResults);
    let combined = Array.isArray(first) ? [...first] : [];

    if (!hasBrlPriceInResults(combined)) {
      const comparatorQuery = buildPriceComparatorQuery(query);
      const second = await ddgSearcher(comparatorQuery, maxResults);
      if (Array.isArray(second) && second.length > 0) {
        const seen = new Set(combined.map((r) => r.url));
        for (const item of second) {
          if (item?.url && !seen.has(item.url)) {
            seen.add(item.url);
            combined.push(item);
          }
        }
      }
    }

    if (combined.length > 0) {
      const withPrice = [];
      const withoutPrice = [];
      for (const r of combined) {
        if (BRL_PRICE_REGEX.test(`${r?.title || ''} ${r?.snippet || ''}`)) {
          withPrice.push(r);
        } else {
          withoutPrice.push(r);
        }
      }
      return {
        results: [...withPrice, ...withoutPrice].slice(0, maxResults),
        infobox: null,
        engine: 'duckduckgo',
      };
    }

    const wikiFallback = await wikiSearcher(query, Math.min(3, maxResults));
    return {
      results: wikiFallback,
      infobox: null,
      engine: wikiFallback.length > 0 ? 'wikipedia' : 'none',
    };
  }

  const ddg = await ddgSearcher(query, maxResults);
  if (ddg.length > 0) {
    return { results: ddg, infobox: null, engine: 'duckduckgo' };
  }
  const wiki = await wikiSearcher(query, Math.min(3, maxResults));
  return {
    results: wiki,
    infobox: null,
    engine: wiki.length > 0 ? 'wikipedia' : 'none',
  };
}

function parseNumericPrice(raw) {
  if (typeof raw === 'number') {
    return Number.isFinite(raw) && raw > 0 ? round2(raw) : null;
  }
  if (typeof raw !== 'string') return null;
  const cleaned = raw.replace(/R\$/gi, '').replace(/[^\d.,]/g, '').trim();
  if (!cleaned) return null;

  let normalized = cleaned;
  const lastComma = cleaned.lastIndexOf(',');
  const lastDot = cleaned.lastIndexOf('.');

  if (lastComma !== -1 && lastDot !== -1) {
    if (lastComma > lastDot) {
      // BR format: 1.299,90
      normalized = cleaned.replace(/\./g, '').replace(',', '.');
    } else {
      // US format: 1,299.90
      normalized = cleaned.replace(/,/g, '');
    }
  } else if (lastComma !== -1) {
    const afterComma = cleaned.slice(lastComma + 1);
    if (/^\d{1,2}$/.test(afterComma)) {
      normalized = cleaned.replace(',', '.');
    } else {
      normalized = cleaned.replace(/,/g, '');
    }
  } else if (lastDot !== -1) {
    if (/^\d{1,3}(?:\.\d{3})+$/.test(cleaned)) {
      normalized = cleaned.replace(/\./g, '');
    }
  }

  const val = Number.parseFloat(normalized);
  return Number.isFinite(val) && val > 0 ? round2(val) : null;
}

function hasProductSchemaType(node) {
  const t = node?.['@type'];
  if (typeof t === 'string') return t.toLowerCase() === 'product' || t.toLowerCase().includes('product');
  if (Array.isArray(t)) return t.some((entry) => typeof entry === 'string' && entry.toLowerCase().includes('product'));
  return false;
}

function extractOfferPriceFromNode(offers) {
  const list = Array.isArray(offers) ? offers : offers ? [offers] : [];
  for (const offer of list) {
    if (!offer || typeof offer !== 'object') continue;
    const direct = parseNumericPrice(offer.price);
    if (direct) return direct;
    const low = parseNumericPrice(offer.lowPrice);
    if (low) return low;
    const specs = Array.isArray(offer.priceSpecification)
      ? offer.priceSpecification
      : offer.priceSpecification
        ? [offer.priceSpecification]
        : [];
    for (const spec of specs) {
      const specPrice = parseNumericPrice(spec?.price);
      if (specPrice) return specPrice;
    }
  }
  return null;
}

function findProductPriceInJsonLd(data) {
  if (!data) return null;
  if (Array.isArray(data)) {
    for (const entry of data) {
      const found = findProductPriceInJsonLd(entry);
      if (found) return found;
    }
    return null;
  }
  if (typeof data !== 'object') return null;

  if (hasProductSchemaType(data) && data.offers) {
    const offerPrice = extractOfferPriceFromNode(data.offers);
    if (offerPrice) return offerPrice;
  }

  if (Array.isArray(data['@graph'])) {
    const graphFound = findProductPriceInJsonLd(data['@graph']);
    if (graphFound) return graphFound;
  }

  return null;
}

function extractLivePriceFromHtml(html) {
  const source = String(html || '');
  if (!source) return null;

  // 1. JSON-LD @type: "Product" -> offers.price / offers.lowPrice
  const jsonLdMatches = source.matchAll(
    /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi
  );
  for (const match of jsonLdMatches) {
    const rawJson = String(match[1] || '').trim();
    if (!rawJson) continue;
    try {
      const parsed = JSON.parse(rawJson);
      const price = findProductPriceInJsonLd(parsed);
      if (price) return { price, source: 'json-ld' };
    } catch {
      // Ignore malformed JSON-LD blocks
    }
  }

  // 2. Meta tags: og:price:amount, product:price:amount, itemprop="price"
  const metaCandidate =
    extractMetaTag(source, 'product:price:amount') ||
    extractMetaTag(source, 'og:price:amount');
  if (metaCandidate) {
    const price = parseNumericPrice(metaCandidate);
    if (price) return { price, source: 'meta' };
  }

  const itempropMatch =
    source.match(/itemprop=["']price["'][^>]*content=["']([^"']+)["']/i) ||
    source.match(/content=["']([^"']+)["'][^>]*itemprop=["']price["']/i) ||
    source.match(/itemprop=["']price["'][^>]*>([^<]+)</i);
  if (itempropMatch?.[1]) {
    const price = parseNumericPrice(decodeHtmlEntities(itempropMatch[1]));
    if (price) return { price, source: 'meta' };
  }

  return null;
}

async function fetchLiveProductPrice(url, options = {}) {
  const target = String(url || '').trim();
  if (!target || !/^https?:\/\//i.test(target)) {
    return { price: null, priceSource: 'cached' };
  }

  const fetchImpl = options?.fetchImpl || fetchWithTimeout;
  const timeoutMs =
    Number.isFinite(Number(options?.timeoutMs)) && Number(options.timeoutMs) > 0
      ? Number(options.timeoutMs)
      : 2500;

  try {
    const res = await fetchImpl(
      target,
      {
        redirect: 'follow',
        headers: {
          'User-Agent': WEB_SEARCH_USER_AGENT,
          Accept:
            'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
          'Accept-Language': 'pt-BR,pt;q=0.9,en-US;q=0.8,en;q=0.7',
        },
      },
      timeoutMs
    );

    if (!res?.ok) {
      return { price: null, priceSource: 'cached' };
    }

    const html = await res.text();
    const extracted = extractLivePriceFromHtml(html);
    if (extracted?.price) {
      return { price: extracted.price, priceSource: 'live' };
    }
    return { price: null, priceSource: 'cached' };
  } catch {
    return { price: null, priceSource: 'cached' };
  }
}

async function enrichWithLivePrices(results = [], options = {}) {
  if (!Array.isArray(results) || results.length === 0) return [];
  const maxLiveChecks =
    Number.isFinite(Number(options?.maxLiveChecks)) && Number(options.maxLiveChecks) >= 0
      ? Number(options.maxLiveChecks)
      : 4;

  const targetIndices = [];
  for (let i = 0; i < results.length && targetIndices.length < maxLiveChecks; i += 1) {
    if (isLikelyProductUrl(results[i]?.url)) {
      targetIndices.push(i);
    }
  }

  const liveMap = new Map();
  if (targetIndices.length > 0) {
    const settled = await Promise.allSettled(
      targetIndices.map((idx) =>
        fetchLiveProductPrice(results[idx].url, {
          fetchImpl: options?.fetchImpl,
          timeoutMs: options?.timeoutMs,
        })
      )
    );
    settled.forEach((entry, pos) => {
      const idx = targetIndices[pos];
      if (entry.status === 'fulfilled' && entry.value?.priceSource === 'live' && entry.value?.price) {
        liveMap.set(idx, entry.value.price);
      }
    });
  }

  // Fallback: Playwright headless Chromium for blocked/JS-rendered product pages (up to 3 URLs)
  const shouldUsePlaywright = options?.enablePlaywright !== false;
  if (shouldUsePlaywright && targetIndices.length > 0) {
    const maxPlaywrightUrls =
      Number.isFinite(Number(options?.maxPlaywrightUrls)) && Number(options.maxPlaywrightUrls) >= 0
        ? Number(options.maxPlaywrightUrls)
        : PLAYWRIGHT_MAX_URLS;
    const failedIndices = targetIndices
      .filter((idx) => !liveMap.has(idx))
      .slice(0, maxPlaywrightUrls);

    if (failedIndices.length > 0) {
      const scraper = options?.playwrightScraper || scrapePricesWithPlaywright;
      const failedUrls = failedIndices.map((idx) => results[idx].url);
      try {
        const scrapedMap = await scraper(failedUrls, {
          maxUrls: maxPlaywrightUrls,
          timeoutMs: options?.playwrightTimeoutMs || PLAYWRIGHT_TIMEOUT_MS,
        });
        if (scrapedMap && typeof scrapedMap.get === 'function') {
          for (const idx of failedIndices) {
            const url = results[idx].url;
            const livePrice = scrapedMap.get(url);
            if (Number.isFinite(Number(livePrice)) && Number(livePrice) > 0) {
              liveMap.set(idx, round2(Number(livePrice)));
            }
          }
        }
      } catch (err) {
        console.warn(`[PriceScraper] Fallback Playwright falhou: ${err.message}`);
      }
    }
  }

  const enriched = results.map((item, idx) => {
    if (liveMap.has(idx)) {
      const livePrice = liveMap.get(idx);
      const formatted = formatBRL(livePrice);
      const updatedSnippet =
        typeof item?.snippet === 'string' && BRL_PRICE_REGEX.test(item.snippet)
          ? item.snippet.replace(new RegExp(BRL_PRICE_REGEX.source, 'gi'), formatted)
          : item?.snippet || '';
      return {
        ...item,
        price: livePrice,
        snippet: updatedSnippet,
        priceSource: 'live',
      };
    }
    return {
      ...item,
      priceSource: 'cached',
    };
  });

  // Prioritize items with live-verified prices while preserving relative order
  return enriched
    .map((item, idx) => ({ item, idx, tier: item.priceSource === 'live' ? 0 : 1 }))
    .sort((a, b) => a.tier - b.tier || a.idx - b.idx)
    .map((entry) => entry.item);
}

async function fetchWebSearchResults(query, maxResults = 6, options = {}) {
  const bundle = await fetchWebSearchBundle(query, maxResults, options);
  return bundle.results;
}

function extractGroundingSources(candidate, maxSources = 5) {
  const chunks = candidate?.groundingMetadata?.groundingChunks;
  if (!Array.isArray(chunks) || chunks.length === 0) return [];

  const seen = new Set();
  const sources = [];

  for (const chunk of chunks) {
    const uri = String(chunk?.web?.uri || '').trim();
    if (!uri || !/^https?:\/\//i.test(uri)) continue;
    if (seen.has(uri)) continue;
    seen.add(uri);

    let title = String(chunk?.web?.title || '').trim();
    if (!title) {
      try {
        title = new URL(uri).hostname.replace(/^www\./i, '');
      } catch {
        title = uri;
      }
    }

    sources.push({ title, uri });
    if (sources.length >= maxSources) break;
  }

  return sources;
}

function formatWebSearchReply(text, sources = []) {
  const baseText = String(text || '').trim();
  if (!Array.isArray(sources) || sources.length === 0) return baseText;

  const lines = sources.map((s) => {
    const rawUri = s.uri || s.url || '';
    const cleanTitle = String(s.title || rawUri)
      .replace(/[\r\n]+/g, ' ')
      .replace(/[\[\]]/g, '')
      .trim();
    return `• [${cleanTitle || rawUri}](${rawUri})`;
  });

  return `${baseText}\n\nFontes:\n${lines.join('\n')}`;
}

function buildWebSearchSynthesisPrompt({
  query,
  searchResults = [],
  infobox = null,
  priceIntent = false,
}) {
  const { dateBr, dateIso, timeBr } = getNowInSaoPaulo();

  const synthesisRules =
    searchResults.length > 0 || infobox
      ? priceIntent
        ? [
            'Baseie sua resposta nos resultados de pesquisa fornecidos.',
            'Como a pergunta envolve PREÇO/VALOR, siga rigorosamente estas regras:',
            '1) Descarte valores claramente fora da realidade do produto pesquisado (ex.: kits, pacotes múltiplos, versões empresariais/corporativas ou preços de outros itens na mesma página de categoria/vitrine).',
            '2) Sinalize anúncios de usados/classificados (ex.: OLX, Enjoei) adicionando "(usado/classificados)" ao lado do item. Calcule a faixa/preço principal priorizando os itens novos, MAS mesmo quando houver preço "AO VIVO" de lojas de produtos novos (ex.: Amazon, Mercado Livre), NÃO omita os resultados válidos da OLX: sempre liste abaixo (quando encontrados) até 2 anúncios individuais da OLX com seus links diretos, ignorando apenas lotes mistos quando houver anúncio de unidade avulsa.',
            '3) Destaque logo na primeira linha:',
            'se restar APENAS 1 valor válido em R$, escreva exatamente "Preço encontrado: R$ X" (NUNCA escreva "R$ X a R$ X");',
            'se houver 2 ou mais valores distintos válidos em R$, escreva "Faixa encontrada: R$ X a R$ Y", calculada estritamente a partir do menor e maior valor listados nos bullet points abaixo (nunca inclua na faixa um valor que não apareça na lista, nem misture usados quando houver itens novos suficientes).',
            '4) Em seguida, liste exemplos concretos com o link clicável direto do produto no formato "• [Nome do Produto](URL_EXATA) — Loja — R$ valor" (adicionando "(usado/classificados)" quando for OLX/Enjoei).',
            '5) Priorize itens marcados como "Tipo: produto"; se só houver link de "Tipo: busca/categoria", indique "(página de busca)" ao lado do item.',
            '6) Priorize anúncios nacionais no Brasil e ignore anúncios internacionais/importados (como "compra internacional", "envio internacional" ou "impostos de importação") sempre que houver opções nacionais.',
            '7) Priorize listar itens com "Status preço: AO VIVO" (preço confirmado na página). Para itens marcados como "Status preço: cache do buscador", sinalize discretamente "(preço de referência — confirmar no link)" ao lado do item.',
            '8) NUNCA invente, encurte ou altere URLs — use estritamente as URLs exatas fornecidas nos resultados abaixo.',
            'Evite resumos genéricos de promoções sem preço.',
            'Se os snippets não trouxerem valores suficientes em R$, informe isso de forma transparente e objetiva.',
            'Não liste uma seção separada de links/fontes no final (ela será anexada automaticamente).',
          ].join(' ')
        : 'Baseie sua resposta nos resultados de pesquisa fornecidos. Não liste links no final (eles serão anexados automaticamente).'
      : 'Responda com seu conhecimento geral de forma concisa.';

  const systemText = [
    'Você é o Assistente Inteligente do Rotina.',
    `Data e hora atual (America/Sao_Paulo): ${dateBr} às ${timeBr} (ISO: ${dateIso}).`,
    'Responda de forma objetiva, clara e natural em português do Brasil.',
    synthesisRules,
    'Não retorne JSON.',
  ].join(' ');

  const liveNumericPrices = searchResults
    .filter((r) => r?.priceSource === 'live')
    .map((r) => Number(r?.price))
    .filter((p) => Number.isFinite(p) && p > 0);
  const allNumericPrices = searchResults
    .map((r) => Number(r?.price))
    .filter((p) => Number.isFinite(p) && p > 0);
  const numericPrices = liveNumericPrices.length > 0 ? liveNumericPrices : allNumericPrices;
  const distinctPrices = Array.from(new Set(numericPrices.map((p) => Math.round(p * 100) / 100)));
  const rangeHint =
    distinctPrices.length === 1
      ? `Preço encontrado: ${formatBRL(distinctPrices[0])}`
      : distinctPrices.length >= 2
        ? `Faixa encontrada: ${formatBRL(Math.min(...distinctPrices))} a ${formatBRL(
            Math.max(...distinctPrices)
          )}`
        : null;

  const infoboxBlock =
    infobox && (infobox.title || infobox.content)
      ? [
          '',
          `Destaque (Infobox): ${infobox.title || 'Resumo'}`,
          ...(infobox.content ? [infobox.content] : []),
        ]
      : [];

  const userText =
    searchResults.length > 0 || infobox
      ? [
          `Pergunta: ${query}`,
          ...(rangeHint ? [rangeHint] : []),
          ...infoboxBlock,
          '',
          'Resultados da web:',
          ...searchResults.map((r, i) => {
            const priceLabel =
              Number.isFinite(Number(r?.price)) && Number(r.price) > 0
                ? ` | Preço: ${formatBRL(r.price)}`
                : '';
            const storeLabel = r?.store ? ` | Loja: ${r.store}` : '';
            const typeLabel = priceIntent
              ? ` | Tipo: ${isLikelyProductUrl(r?.url) ? 'produto' : 'busca/categoria'}`
              : '';
            const priceStatusLabel = priceIntent
              ? ` | Status preço: ${
                  r?.priceSource === 'live'
                    ? 'AO VIVO (confirmado na página)'
                    : 'cache do buscador (referência)'
                }`
              : '';
            return `[${i + 1}] ${r.title}${typeLabel}${priceStatusLabel}${storeLabel}${priceLabel} | ${r.url}\n${
              r.snippet || ''
            }`.trim();
          }),
        ].join('\n')
      : query;

  return { systemText, userText };
}

async function callGeminiWebSearch({
  apiKey,
  model,
  query,
  searchResults = [],
  infobox = null,
  priceIntent = false,
  userId = null,
  channel = 'web',
}) {
  const modelName = model || DEFAULT_GEMINI_MODEL;
  const { systemText, userText } = buildWebSearchSynthesisPrompt({
    query,
    searchResults,
    infobox,
    priceIntent,
  });

  let logged = false;
  try {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      modelName
    )}:generateContent?key=${encodeURIComponent(apiKey)}`;

    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: {
          parts: [{ text: systemText }],
        },
        contents: [
          {
            role: 'user',
            parts: [{ text: userText }],
          },
        ],
        generationConfig: {
          temperature: 0.2,
        },
      }),
    });

    const bodyText = await response.text();
    if (!response.ok) {
      logAiUsage({
        userId,
        channel,
        model: modelName,
        status: response.status === 429 ? 'rate_limited' : 'error',
      });
      logged = true;
      let msg = `Gemini HTTP ${response.status}`;
      try {
        const parsedErr = JSON.parse(bodyText);
        if (parsedErr?.error?.message) msg = parsedErr.error.message;
      } catch {
        // keep default msg
      }
      console.warn(`[Gemini][WebSearch][${modelName}] HTTP ${response.status}: ${msg}`);
      throw new Error(msg);
    }

    const data = JSON.parse(bodyText);
    const candidate = data?.candidates?.[0];
    const text = candidate?.content?.parts
      ?.map((p) => p?.text || '')
      .join('')
      .trim();

    logAiUsage({
      userId,
      channel,
      model: modelName,
      usageMetadata: data?.usageMetadata || null,
      status: text ? 'ok' : 'error',
    });
    logged = true;

    if (text) {
      return { text };
    }
    throw new Error(`Modelo ${modelName} retornou resposta vazia.`);
  } catch (err) {
    if (!logged) {
      logAiUsage({
        userId,
        channel,
        model: modelName,
        status: 'error',
      });
    }
    throw err;
  }
}

async function executeWebSearch({
  apiKey,
  model,
  query,
  webSearchClient = null,
  searchFetcher = null,
  livePriceFetchImpl = null,
  playwrightScraper = null,
  skipLivePriceCheck = false,
  userId = null,
  channel = 'web',
}) {
  const cleanQuery = String(query || '').trim();
  if (!cleanQuery) {
    return {
      reply: 'Qual termo ou pergunta você deseja pesquisar?',
      created_type: null,
      created_id: null,
      action: 'ask_clarification',
    };
  }

  const synthModel = model || DEFAULT_GEMINI_MODEL;
  const priceIntent = isPriceSearchQuery(cleanQuery);

  // Step 1: Fetch real web results via SearXNG (primary) or DuckDuckGo + Wikipedia PT-BR (fallback)
  let searchResults = [];
  let infobox = null;
  if (searchFetcher) {
    try {
      const fetched = await searchFetcher(cleanQuery, 6);
      if (Array.isArray(fetched)) {
        searchResults = fetched.filter((r) => r && r.url && /^https?:\/\//i.test(r.url)).slice(0, 6);
      } else if (fetched && typeof fetched === 'object') {
        const list = Array.isArray(fetched.results) ? fetched.results : [];
        searchResults = list.filter((r) => r && r.url && /^https?:\/\//i.test(r.url)).slice(0, 6);
        infobox = fetched.infobox || null;
      }
    } catch (err) {
      console.warn(`[WebSearch][Fetcher] Falha: ${err.message}`);
      searchResults = [];
      infobox = null;
    }
  } else if (!webSearchClient) {
    const bundle = await fetchWebSearchBundle(cleanQuery, 6);
    searchResults = bundle.results;
    infobox = bundle.infobox;
  }

  // Step 1.5: Validate real-time product prices directly on store pages (fetch + Playwright fallback)
  if (
    priceIntent &&
    !isFinancialQuoteQuery(cleanQuery) &&
    searchResults.length > 0 &&
    !skipLivePriceCheck
  ) {
    const enablePlaywright = playwrightScraper ? true : !livePriceFetchImpl;
    searchResults = await enrichWithLivePrices(searchResults, {
      fetchImpl: livePriceFetchImpl || undefined,
      playwrightScraper: playwrightScraper || undefined,
      enablePlaywright,
      maxLiveChecks: 4,
      maxPlaywrightUrls: PLAYWRIGHT_MAX_URLS,
      timeoutMs: 2500,
    });
  }

  const sources = searchResults.map((r) => ({ title: r.title || r.url, uri: r.url }));
  let text = '';
  let usedFallback = searchResults.length === 0 && !infobox;

  // Step 2: Synthesize concise PT-BR answer with primary Gemini model (gemini-3.5-flash-lite)
  if (webSearchClient) {
    try {
      const result = await webSearchClient({
        apiKey,
        model: synthModel,
        query: cleanQuery,
        searchResults,
        infobox,
        priceIntent,
        useSearchTool: false,
      });
      if (result?.candidates?.[0]) {
        const candidate = result.candidates[0];
        text =
          candidate?.content?.parts
            ?.map((p) => p?.text || '')
            .join('')
            .trim() || '';
        if (sources.length === 0) {
          const gSources = extractGroundingSources(candidate, 5);
          if (gSources.length > 0) {
            sources.push(...gSources);
            usedFallback = false;
          }
        }
      } else if (typeof result === 'string') {
        text = result.trim();
      } else if (result && typeof result === 'object') {
        text = String(result.text || '').trim();
        if (sources.length === 0 && Array.isArray(result.sources) && result.sources.length > 0) {
          sources.push(...result.sources.slice(0, 5));
          usedFallback = false;
        }
      }
    } catch (err) {
      return {
        reply: `Não foi possível realizar a pesquisa agora: ${err.message}`,
        created_type: null,
        created_id: null,
        action: 'web_search',
      };
    }
  } else {
    try {
      const result = await callGeminiWebSearch({
        apiKey,
        model: synthModel,
        query: cleanQuery,
        searchResults,
        infobox,
        priceIntent,
        userId,
        channel,
      });
      text = result.text;
    } catch (err) {
      return {
        reply: `Não foi possível realizar a pesquisa agora: ${err.message}`,
        created_type: null,
        created_id: null,
        action: 'web_search',
      };
    }
  }

  if (!text) {
    return {
      reply: 'Não encontrei uma resposta para essa pesquisa no momento.',
      created_type: null,
      created_id: null,
      action: 'web_search',
    };
  }

  let reply = formatWebSearchReply(text, sources);
  if (usedFallback) {
    reply = `${reply}\n\n(Pesquisa na web indisponível no momento — resposta gerada sem consulta externa.)`;
  }

  return {
    reply,
    created_type: null,
    created_id: null,
    action: 'web_search',
    sources,
    usedFallback,
  };
}

/* ==================== Action Executors ==================== */

function executeCreateTransaction(userId, rawData = {}) {
  const { accounts, cards, categories } = loadUserContext(userId);
  const { dateIso: todayIso } = getNowInSaoPaulo();

  const type = ['income', 'expense', 'transfer'].includes(rawData.type)
    ? rawData.type
    : 'expense';
  const description = String(rawData.description || '').trim() || 'Lançamento via Assistente';
  const amount = round2(rawData.amount);
  const date = normalizeDateIso(rawData.date, todayIso);

  if (!Number.isFinite(amount) || amount <= 0) {
    return {
      action: 'ask_clarification',
      created_type: null,
      created_id: null,
      reply: 'Qual foi o valor deste lançamento?',
      needsSessionKeep: true,
    };
  }

  const financeCategories = categories.filter((c) => c.type === 'finance' || c.type === 'both');
  const matchedCategory = findByName(financeCategories, rawData.category_name);
  const categoryId = matchedCategory ? matchedCategory.id : null;

  // Transfer between accounts
  if (type === 'transfer') {
    const srcAccount = findByName(accounts, rawData.origin_name) || accounts[0] || null;
    const dstAccount = findByName(accounts, rawData.destination_account_name);
    if (!srcAccount || !dstAccount || srcAccount.id === dstAccount.id) {
      return {
        action: 'ask_clarification',
        created_type: null,
        created_id: null,
        reply: 'Informe corretamente a conta de origem e a conta de destino da transferência.',
        needsSessionKeep: true,
      };
    }

    const res = db
      .prepare(`
        INSERT INTO transactions (
          user_id, description, amount, type, category_id, date, status,
          account_id, transfer_account_id, condition, payment_method
        ) VALUES (?, ?, ?, 'transfer', ?, ?, 'paid', ?, ?, 'spot', 'bank_transfer')
      `)
      .run(userId, description, amount, categoryId, date, srcAccount.id, dstAccount.id);

    return {
      action: 'create_transaction',
      created_type: 'transaction',
      created_id: Number(res.lastInsertRowid),
      reply: `✅ Transferência registrada!\n• ${description}\n• Valor: ${formatBRL(amount)}\n• De ${srcAccount.name} → ${dstAccount.name}\n• Data: ${formatDateBr(date)}`,
    };
  }

  const originType = rawData.origin_type === 'credit_card' ? 'credit_card' : 'account';
  let selectedCard = null;
  let selectedAccount = null;

  if (originType === 'credit_card') {
    selectedCard = findByName(cards, rawData.origin_name);
    if (!selectedCard) {
      const names = cards.map((c) => c.name).join(', ') || 'nenhum cartão cadastrado';
      return {
        action: 'ask_clarification',
        created_type: null,
        created_id: null,
        reply: `Não encontrei esse cartão. Qual cartão você usou? (${names})`,
        needsSessionKeep: true,
      };
    }
  } else {
    selectedAccount = findByName(accounts, rawData.origin_name);
    if (!selectedAccount) {
      const names = accounts.map((a) => a.name).join(', ') || 'nenhuma conta cadastrada';
      return {
        action: 'ask_clarification',
        created_type: null,
        created_id: null,
        reply: `Não encontrei essa conta. Em qual conta foi o lançamento? (${names})`,
        needsSessionKeep: true,
      };
    }
  }

  const paymentMethod = normalizePaymentMethod(rawData.payment_method, originType);
  const installmentsCount = Number(rawData.installments) || 0;
  const isInstallment = Boolean(rawData.is_installment) && installmentsCount >= 2;
  const isRecurring = Boolean(rawData.is_recurring) && !isInstallment;
  const status = selectedCard ? 'pending' : rawData.status === 'pending' ? 'pending' : 'paid';

  const insertStmt = db.prepare(`
    INSERT INTO transactions (
      user_id, description, amount, type, category_id, date, status,
      account_id, credit_card_id, invoice_period, condition, payment_method,
      installment_group_id, installment_number, installment_total,
      recurrence_group_id, recurrence_frequency
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  if (isInstallment) {
    const mode = rawData.installment_mode === 'installment' ? 'installment' : 'total';
    const occurrences = generateInstallmentOccurrences({
      startDate: date,
      totalInstallments: installmentsCount,
      cardInfo: selectedCard,
    });
    const groupId = crypto.randomUUID();
    const totalAmount =
      mode === 'installment' ? round2(amount * occurrences.length) : round2(amount);
    const basePart =
      mode === 'installment'
        ? round2(amount)
        : Math.floor((totalAmount / occurrences.length) * 100) / 100;
    const remainder = round2(totalAmount - basePart * occurrences.length);

    let firstId = null;
    const tx = db.transaction(() => {
      occurrences.forEach((occ, idx) => {
        const partAmount = idx === occurrences.length - 1 ? round2(basePart + remainder) : basePart;
        const r = insertStmt.run(
          userId,
          description,
          partAmount,
          type,
          categoryId,
          occ.date,
          selectedCard ? 'pending' : idx === 0 ? status : 'pending',
          selectedAccount ? selectedAccount.id : null,
          selectedCard ? selectedCard.id : null,
          occ.invoice_period,
          'installment',
          paymentMethod,
          groupId,
          occ.installment_number,
          occ.installment_total,
          null,
          null
        );
        if (idx === 0) firstId = Number(r.lastInsertRowid);
      });
    });
    tx();

    const originLabel = selectedCard ? `Cartão ${selectedCard.name}` : selectedAccount.name;
    const firstPeriod = occurrences[0]?.invoice_period;
    return {
      action: 'create_transaction',
      created_type: 'transaction',
      created_id: firstId,
      reply: `✅ Lançamento parcelado salvo!\n• ${description}\n• ${occurrences.length}x de ${formatBRL(basePart)} (Total: ${formatBRL(totalAmount)})\n• Origem: ${originLabel}${firstPeriod ? ` (1ª fatura: ${firstPeriod})` : ''}\n• Categoria: ${matchedCategory ? matchedCategory.name : 'Sem categoria'}\n• 1ª data: ${formatDateBr(date)}`,
    };
  }

  if (isRecurring) {
    const freq = ['daily', 'weekly', 'monthly', 'custom_days'].includes(rawData.recurrence_frequency)
      ? rawData.recurrence_frequency
      : 'monthly';
    const occurrences = generateRecurrenceOccurrences({
      startDate: date,
      frequency: freq,
      horizonMonths: 3,
      cardInfo: selectedCard,
    });
    const groupId = crypto.randomUUID();

    let firstId = null;
    const tx = db.transaction(() => {
      occurrences.forEach((occ, idx) => {
        const r = insertStmt.run(
          userId,
          description,
          amount,
          type,
          categoryId,
          occ.date,
          selectedCard ? 'pending' : idx === 0 ? status : 'pending',
          selectedAccount ? selectedAccount.id : null,
          selectedCard ? selectedCard.id : null,
          occ.invoice_period,
          'recurring',
          paymentMethod,
          null,
          null,
          null,
          groupId,
          freq
        );
        if (idx === 0) firstId = Number(r.lastInsertRowid);
      });
    });
    tx();

    const originLabel = selectedCard ? `Cartão ${selectedCard.name}` : selectedAccount.name;
    return {
      action: 'create_transaction',
      created_type: 'transaction',
      created_id: firstId,
      reply: `✅ Lançamento recorrente salvo!\n• ${description}\n• Valor: ${formatBRL(amount)} (${occurrences.length} ocorrências geradas)\n• Origem: ${originLabel}\n• Categoria: ${matchedCategory ? matchedCategory.name : 'Sem categoria'}\n• Início: ${formatDateBr(date)}`,
    };
  }

  const invoicePeriod = selectedCard
    ? deriveCreditCardPeriod(date, selectedCard.closing_day, selectedCard.due_day)
    : null;

  const res = insertStmt.run(
    userId,
    description,
    amount,
    type,
    categoryId,
    date,
    status,
    selectedAccount ? selectedAccount.id : null,
    selectedCard ? selectedCard.id : null,
    invoicePeriod,
    'spot',
    paymentMethod,
    null,
    null,
    null,
    null,
    null
  );

  const typeLabel = type === 'income' ? 'Receita salva' : 'Despesa salva';
  const originLabel = selectedCard ? `Cartão ${selectedCard.name}` : selectedAccount.name;
  return {
    action: 'create_transaction',
    created_type: 'transaction',
    created_id: Number(res.lastInsertRowid),
    reply: `✅ ${typeLabel}!\n• ${description}\n• Valor: ${formatBRL(amount)}\n• Origem: ${originLabel}${invoicePeriod ? ` (fatura ${invoicePeriod})` : ''}\n• Categoria: ${matchedCategory ? matchedCategory.name : 'Sem categoria'}\n• Data: ${formatDateBr(date)}`,
  };
}

function executeCreateFuturePurchase(userId, rawData = {}) {
  const title = String(rawData.title || '').trim();
  const estimatedPrice = round2(rawData.estimated_price);

  if (!title) {
    return {
      action: 'ask_clarification',
      created_type: null,
      created_id: null,
      reply: 'Qual é o nome do produto que você deseja salvar em Compras Futuras?',
      needsSessionKeep: true,
    };
  }
  if (!Number.isFinite(estimatedPrice) || estimatedPrice <= 0) {
    return {
      action: 'ask_clarification',
      created_type: null,
      created_id: null,
      reply: 'Qual é o valor estimado deste produto?',
      needsSessionKeep: true,
    };
  }

  const categories = db
    .prepare('SELECT id, name FROM categories WHERE user_id = ?')
    .all(userId);
  const categoryLabel = String(rawData.category_label || '').trim() || 'Geral';
  const matchedCat = findByName(categories, categoryLabel);
  const priority = ['low', 'medium', 'high'].includes(rawData.priority)
    ? rawData.priority
    : 'medium';
  const url = rawData.url ? String(rawData.url).trim() : null;
  const imageUrl = rawData.image_url ? String(rawData.image_url).trim() : null;

  const res = db
    .prepare(`
      INSERT INTO future_purchases (
        user_id, title, description, estimated_price, url, image_url,
        category_id, category_label, priority, status
      ) VALUES (?, ?, '', ?, ?, ?, ?, ?, ?, 'planned')
    `)
    .run(
      userId,
      title,
      estimatedPrice,
      url,
      imageUrl,
      matchedCat ? matchedCat.id : null,
      categoryLabel,
      priority
    );

  return {
    action: 'create_future_purchase',
    created_type: 'future_purchase',
    created_id: Number(res.lastInsertRowid),
    reply: `🛒 Compra futura salva!\n• ${title}\n• Preço estimado: ${formatBRL(estimatedPrice)}\n• Categoria: ${categoryLabel}${url ? '\n• Link salvo com sucesso' : ''}`,
  };
}

function executeCreateTicket(userId, rawData = {}) {
  const title = String(rawData.title || '').trim();
  if (!title) {
    return {
      action: 'ask_clarification',
      created_type: null,
      created_id: null,
      reply: 'Qual deve ser o título do chamado?',
      needsSessionKeep: true,
    };
  }

  const description = String(rawData.description || '').trim();
  const parsedPriority = Number(rawData.priority);
  const priority =
    Number.isInteger(parsedPriority) && parsedPriority >= 1 && parsedPriority <= 5
      ? parsedPriority
      : 3;
  const dueDate =
    rawData.due_date && /^\d{4}-\d{2}-\d{2}$/.test(String(rawData.due_date).trim())
      ? String(rawData.due_date).trim()
      : null;

  const taskCategories = db
    .prepare("SELECT id, name FROM categories WHERE user_id = ? AND type IN ('task', 'both') ORDER BY id")
    .all(userId);

  let categoryName = 'Trabalho';
  if (rawData.category_id) {
    const byId = taskCategories.find((c) => c.id === Number(rawData.category_id));
    if (byId) categoryName = byId.name;
  } else if (rawData.category_name) {
    const byName = findByName(taskCategories, rawData.category_name);
    if (byName) categoryName = byName.name;
  } else if (taskCategories.length > 0) {
    categoryName = taskCategories[0].name;
  }

  const res = db
    .prepare(`
      INSERT INTO tasks (
        user_id, title, description, category, type, priority, status, due_date
      ) VALUES (?, ?, ?, ?, 'ticket', ?, 'open', ?)
    `)
    .run(userId, title, description, categoryName, priority, dueDate);

  const priorityLabels = {
    1: 'Muito Baixa',
    2: 'Baixa',
    3: 'Média',
    4: 'Alta',
    5: 'Urgente',
  };

  return {
    action: 'create_ticket',
    created_type: 'ticket',
    created_id: Number(res.lastInsertRowid),
    reply: `🎫 Chamado criado!\n• ${title}\n• Categoria: ${categoryName}\n• Prioridade: ${priorityLabels[priority]}${dueDate ? `\n• Prazo: ${formatDateBr(dueDate)}` : ''}`,
  };
}

/* ==================== Main Unified Entry Point ==================== */

async function processMessage({
  userId,
  sessionKey,
  text,
  geminiClient = null,
  webSearchClient = null,
  searchFetcher = null,
}) {
  const cleanText = String(text || '').trim();
  if (!cleanText) {
    return {
      reply: 'Envie uma mensagem para que eu possa ajudar.',
      created_type: null,
      created_id: null,
      action: 'chat',
    };
  }

  // Quick reset commands (do not spend Gemini calls)
  if (/^\/(limpar|cancelar|cancel|reset)$/i.test(cleanText)) {
    resetSession(sessionKey);
    return {
      reply: '🔄 Conversa reiniciada. Memória temporária limpa.',
      created_type: null,
      created_id: null,
      action: 'chat',
    };
  }

  const { apiKey, model } = getGeminiConfig();
  if (!apiKey && !geminiClient && !webSearchClient) {
    return {
      reply:
        '⚠️ Chave da API do Google Gemini não configurada. Acesse Ajustes → Integrações (admin) ou defina GEMINI_API_KEY no .env.',
      created_type: null,
      created_id: null,
      action: 'chat',
    };
  }

  // Direct /pesquisar command skips JSON classifier
  const channel = String(sessionKey || '').startsWith('tg:') ? 'telegram' : 'web';
  const searchCmdMatch = cleanText.match(/^\/pesquisar(?:\s+([\s\S]+))?$/i);
  if (searchCmdMatch) {
    const query = String(searchCmdMatch[1] || '').trim();
    if (!query) {
      return {
        reply: 'Use /pesquisar <termo>. Exemplo: /pesquisar cotação do dólar hoje',
        created_type: null,
        created_id: null,
        action: 'ask_clarification',
      };
    }

    const history = [...getSession(sessionKey), { role: 'user', parts: [{ text: cleanText }] }];
    const outcome = await executeWebSearch({
      apiKey,
      model,
      query,
      webSearchClient,
      searchFetcher,
      userId,
      channel,
    });
    history.push({ role: 'model', parts: [{ text: outcome.reply }] });
    saveSession(sessionKey, history);
    return outcome;
  }

  // Fast-path: bypass JSON classifier & full financial context (~1.45K tokens) on direct web searches
  if (getSession(sessionKey).length === 0) {
    const directQuery = detectDirectWebSearchQuery(cleanText);
    if (directQuery) {
      const history = [{ role: 'user', parts: [{ text: cleanText }] }];
      const outcome = await executeWebSearch({
        apiKey,
        model,
        query: directQuery,
        webSearchClient,
        searchFetcher,
        userId,
        channel,
      });
      history.push({ role: 'model', parts: [{ text: outcome.reply }] });
      saveSession(sessionKey, history);
      return outcome;
    }
  }

  // Pre-process URL for automatic scraping
  let promptForAi = cleanText;
  const urlMatch = cleanText.match(/(https?:\/\/[^\s]+)/i);
  if (urlMatch && !geminiClient) {
    const meta = await extractUrlMetadata(urlMatch[0]);
    const priceLabel = meta.price ? `R$ ${meta.price.toFixed(2)}` : 'Não encontrado';
    promptForAi = `[SISTEMA: URL detectada -> use action "create_future_purchase". Metadados: URL=${meta.url}, Título=${meta.title || 'Não identificado'}, Imagem=${meta.image || 'Nenhuma'}, Preço=${priceLabel}]. Mensagem do usuário: ${cleanText}`;
  } else {
    const existingHistory = getSession(sessionKey);
    const lastTurn = existingHistory[existingHistory.length - 1];
    if (
      lastTurn?.role === 'model' &&
      lastTurn.parts?.[0]?.text?.includes('valor estimado deste produto')
    ) {
      promptForAi = `[SISTEMA: O usuário está respondendo o valor da compra futura em andamento. Mantenha action "create_future_purchase".]. Mensagem do usuário: ${cleanText}`;
    }
  }

  const systemInstruction = buildSystemInstruction(userId);
  const history = [...getSession(sessionKey), { role: 'user', parts: [{ text: promptForAi }] }];

  const rawReply = geminiClient
    ? await geminiClient({ apiKey, model, systemInstruction, history })
    : await callGeminiRest({ apiKey, model, systemInstruction, history, userId, channel });

  let parsed;
  try {
    parsed = parseJsonResponse(rawReply);
  } catch {
    const fallbackReply = String(rawReply || '').trim() || 'Não consegui interpretar a resposta da IA.';
    return {
      reply: fallbackReply,
      created_type: null,
      created_id: null,
      action: 'chat',
    };
  }

  const action = parsed?.action || 'chat';

  if (action === 'create_transaction') {
    const outcome = executeCreateTransaction(userId, parsed.data);
    if (outcome.needsSessionKeep) {
      history.push({ role: 'model', parts: [{ text: outcome.reply }] });
      saveSession(sessionKey, history);
    } else {
      resetSession(sessionKey);
    }
    return outcome;
  }

  if (action === 'create_future_purchase') {
    const outcome = executeCreateFuturePurchase(userId, parsed.data);
    if (outcome.needsSessionKeep) {
      history.push({ role: 'model', parts: [{ text: outcome.reply }] });
      saveSession(sessionKey, history);
    } else {
      resetSession(sessionKey);
    }
    return outcome;
  }

  if (action === 'create_ticket') {
    const outcome = executeCreateTicket(userId, parsed.data);
    if (outcome.needsSessionKeep) {
      history.push({ role: 'model', parts: [{ text: outcome.reply }] });
      saveSession(sessionKey, history);
    } else {
      resetSession(sessionKey);
    }
    return outcome;
  }

  if (action === 'web_search') {
    const searchQuery = String(parsed?.search_query || cleanText).trim();
    const outcome = await executeWebSearch({
      apiKey,
      model,
      query: searchQuery,
      webSearchClient,
      searchFetcher,
      userId,
      channel,
    });
    history.push({ role: 'model', parts: [{ text: outcome.reply }] });
    saveSession(sessionKey, history);
    return outcome;
  }

  const message =
    String(parsed?.message || '').trim() ||
    'Pode detalhar um pouco mais o que deseja registrar?';

  history.push({ role: 'model', parts: [{ text: message }] });
  saveSession(sessionKey, history);

  return {
    reply: message,
    created_type: null,
    created_id: null,
    action: action === 'ask_clarification' ? 'ask_clarification' : 'chat',
  };
}

module.exports = {
  SESSION_TTL_MS,
  DEFAULT_WEB_SEARCH_MODEL,
  DEFAULT_TRANSCRIBE_MODEL,
  getWebSearchModel,
  getTranscribeModel,
  getStartOfDayUtcIso,
  getSession,
  resetSession,
  extractUrlMetadata,
  extractGroundingSources,
  detectDirectWebSearchQuery,
  isPriceSearchQuery,
  isFinancialQuoteQuery,
  isNewsSearchQuery,
  isItSearchQuery,
  extractProductTermForPriceSearch,
  hasBrlPriceInResults,
  buildPriceSearchQuery,
  buildPriceDealsQuery,
  buildPriceComparatorQuery,
  buildPreferredDomainsQuery,
  isInternationalListing,
  filterDomesticPriceResults,
  buildDomainPriceQuery,
  balanceResultsByDomain,
  isLikelyProductUrl,
  rankPriceSearchResults,
  searchSearxng,
  parseDuckDuckGoHtml,
  searchDuckDuckGo,
  searchWikipediaPt,
  fetchWebSearchBundle,
  fetchWebSearchResults,
  parseNumericPrice,
  extractLivePriceFromHtml,
  fetchLiveProductPrice,
  enrichWithLivePrices,
  formatWebSearchReply,
  buildWebSearchSynthesisPrompt,
  executeWebSearch,
  normalizeAudioMimeType,
  transcribeAudio,
  logAiUsage,
  getModelLimits,
  getUsageSummary,
  buildSystemInstruction,
  processMessage,
};
