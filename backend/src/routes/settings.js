const crypto = require('crypto');
const express = require('express');
const { db } = require('../db');
const {
  DEFAULT_GEMINI_MODEL,
  readAppConfig,
  writeAppConfig,
  normalizePriceSearchDomains,
  getPriceSearchDomains,
} = require('../lib/appConfig');
const { reloadTelegramBot, getTelegramBotStatus } = require('../lib/telegramBot');
const { hashApiToken, requireAdmin } = require('../middleware/auth');

const router = express.Router();

const MASK_PREFIX = '••••';

function maskSecret(val) {
  if (!val || typeof val !== 'string') return '';
  const trimmed = val.trim();
  if (!trimmed) return '';
  if (trimmed.length <= 6) return `${MASK_PREFIX}${trimmed.slice(-2)}`;
  return `${MASK_PREFIX}${trimmed.slice(-4)}`;
}

function isMaskedValue(val) {
  return typeof val === 'string' && val.trim().startsWith(MASK_PREFIX);
}

/* ==================== API TOKENS (per user) ==================== */

// GET /api/settings/api-tokens
router.get('/api-tokens', (req, res) => {
  const rows = db
    .prepare(`
      SELECT id, name, token_prefix, last_used_at, last_used_ip, created_at, revoked_at
      FROM api_tokens
      WHERE user_id = ? AND revoked_at IS NULL
      ORDER BY created_at DESC, id DESC
    `)
    .all(req.userId);
  return res.json(rows);
});

// POST /api/settings/api-tokens
router.post('/api-tokens', (req, res) => {
  const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
  if (!name) {
    return res.status(400).json({ error: 'Informe um nome para identificar o token.' });
  }
  if (name.length > 80) {
    return res.status(400).json({ error: 'Nome muito longo (máximo 80 caracteres).' });
  }

  const rawToken = `rot_${crypto.randomBytes(24).toString('hex')}`;
  const tokenHash = hashApiToken(rawToken);
  const tokenPrefix = rawToken.slice(0, 12);

  const result = db
    .prepare(`
      INSERT INTO api_tokens (user_id, name, token_hash, token_prefix)
      VALUES (?, ?, ?, ?)
    `)
    .run(req.userId, name, tokenHash, tokenPrefix);

  const item = db
    .prepare(`
      SELECT id, name, token_prefix, last_used_at, last_used_ip, created_at, revoked_at
      FROM api_tokens
      WHERE id = ? AND user_id = ?
    `)
    .get(result.lastInsertRowid, req.userId);

  return res.status(201).json({
    token: rawToken,
    item,
  });
});

// DELETE /api/settings/api-tokens/:id
router.delete('/api-tokens/:id', (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ error: 'ID inválido.' });
  }

  const result = db
    .prepare(`
      UPDATE api_tokens
      SET revoked_at = datetime('now')
      WHERE id = ? AND user_id = ? AND revoked_at IS NULL
    `)
    .run(id, req.userId);

  if (result.changes === 0) {
    return res.status(404).json({ error: 'Token não encontrado ou já revogado.' });
  }

  return res.json({ message: 'Token revogado com sucesso.', id });
});

/* ==================== INTEGRATIONS (admin only, ./data/config.json) ==================== */

// GET /api/settings/integrations
router.get('/integrations', requireAdmin, (_req, res) => {
  const cfg = readAppConfig();
  const telegramBotToken = typeof cfg.telegramBotToken === 'string' ? cfg.telegramBotToken : '';
  const telegramAllowedChatId =
    typeof cfg.telegramAllowedChatId === 'string' ? cfg.telegramAllowedChatId : '';
  const telegramUserId =
    Number.isInteger(Number(cfg.telegramUserId)) && Number(cfg.telegramUserId) > 0
      ? Number(cfg.telegramUserId)
      : null;
  const geminiApiKey = typeof cfg.geminiApiKey === 'string' ? cfg.geminiApiKey : '';
  const geminiModel =
    typeof cfg.geminiModel === 'string' && cfg.geminiModel.trim()
      ? cfg.geminiModel.trim()
      : DEFAULT_GEMINI_MODEL;
  const searxngUrl =
    typeof cfg.searxngUrl === 'string' ? cfg.searxngUrl.trim().replace(/\/+$/, '') : '';
  const priceSearchDomains = getPriceSearchDomains();

  const users = db
    .prepare('SELECT id, name, email FROM users ORDER BY name ASC, id ASC')
    .all();

  return res.json({
    telegramBotToken: maskSecret(telegramBotToken),
    telegramAllowedChatId,
    telegramUserId,
    telegramBotRunning: getTelegramBotStatus().running,
    geminiApiKey: maskSecret(geminiApiKey),
    geminiModel,
    searxngUrl,
    priceSearchDomains,
    hasTelegramToken: Boolean(telegramBotToken.trim()),
    hasGeminiKey: Boolean(geminiApiKey.trim()),
    hasSearxngUrl: Boolean(searxngUrl),
    users,
  });
});

// PUT /api/settings/integrations
router.put('/integrations', requireAdmin, async (req, res) => {
  const current = readAppConfig();
  const next = { ...current };

  if (req.body?.telegramBotToken !== undefined) {
    const val = String(req.body.telegramBotToken ?? '').trim();
    if (!isMaskedValue(val)) {
      next.telegramBotToken = val;
    }
  }

  if (req.body?.telegramAllowedChatId !== undefined) {
    next.telegramAllowedChatId = String(req.body.telegramAllowedChatId ?? '').trim();
  }

  if (req.body?.telegramUserId !== undefined) {
    const rawId = req.body.telegramUserId;
    if (rawId === null || rawId === '') {
      next.telegramUserId = null;
    } else {
      const uid = Number(rawId);
      if (!Number.isInteger(uid) || uid <= 0) {
        return res.status(400).json({ error: 'Usuário vinculado ao Telegram inválido.' });
      }
      const exists = db.prepare('SELECT id FROM users WHERE id = ?').get(uid);
      if (!exists) {
        return res.status(404).json({ error: 'Usuário selecionado não encontrado.' });
      }
      next.telegramUserId = uid;
    }
  }

  if (req.body?.geminiApiKey !== undefined) {
    const val = String(req.body.geminiApiKey ?? '').trim();
    if (!isMaskedValue(val)) {
      next.geminiApiKey = val;
    }
  }

  if (req.body?.geminiModel !== undefined) {
    const model = String(req.body.geminiModel ?? '').trim();
    next.geminiModel = model || DEFAULT_GEMINI_MODEL;
  }

  if (req.body?.searxngUrl !== undefined) {
    const rawUrl = String(req.body.searxngUrl ?? '').trim().replace(/\/+$/, '');
    if (rawUrl) {
      try {
        const parsed = new URL(rawUrl);
        if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
          return res.status(400).json({ error: 'A URL do SearXNG deve iniciar com http:// ou https://.' });
        }
      } catch {
        return res.status(400).json({ error: 'URL do SearXNG inválida.' });
      }
    }
    next.searxngUrl = rawUrl;
  }

  if (req.body?.priceSearchDomains !== undefined) {
    next.priceSearchDomains = normalizePriceSearchDomains(req.body.priceSearchDomains);
  }

  try {
    writeAppConfig(next);
  } catch (err) {
    return res.status(500).json({ error: `Falha ao salvar config.json: ${err.message}` });
  }

  let telegramBotRunning = false;
  if (
    req.body?.telegramBotToken !== undefined ||
    req.body?.telegramAllowedChatId !== undefined ||
    req.body?.telegramUserId !== undefined
  ) {
    try {
      telegramBotRunning = await reloadTelegramBot();
    } catch {
      telegramBotRunning = false;
    }
  } else {
    telegramBotRunning = getTelegramBotStatus().running;
  }

  return res.json({
    message: 'Configurações de integração salvas em ./data/config.json.',
    telegramBotToken: maskSecret(next.telegramBotToken || ''),
    telegramAllowedChatId: next.telegramAllowedChatId || '',
    telegramUserId: next.telegramUserId ?? null,
    telegramBotRunning,
    geminiApiKey: maskSecret(next.geminiApiKey || ''),
    geminiModel: next.geminiModel || DEFAULT_GEMINI_MODEL,
    searxngUrl: next.searxngUrl || '',
    priceSearchDomains:
      next.priceSearchDomains !== undefined
        ? normalizePriceSearchDomains(next.priceSearchDomains)
        : getPriceSearchDomains(),
    hasTelegramToken: Boolean((next.telegramBotToken || '').trim()),
    hasGeminiKey: Boolean((next.geminiApiKey || '').trim()),
    hasSearxngUrl: Boolean((next.searxngUrl || '').trim()),
  });
});

module.exports = router;
