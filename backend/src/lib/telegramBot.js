const { db } = require('../db');
const { getTelegramConfig } = require('./appConfig');
const { processMessage, resetSession, transcribeAudio } = require('./assistantEngine');

const MAX_TELEGRAM_AUDIO_BYTES = 10 * 1024 * 1024;

let pollingActive = false;
let pollAbortController = null;
let pollLoopPromise = null;
let activeToken = '';
let lastOffset = 0;

function resolveTargetUserId(configuredUserId) {
  if (configuredUserId) {
    const found = db.prepare('SELECT id FROM users WHERE id = ?').get(configuredUserId);
    if (found) return found.id;
  }
  const preferred = db
    .prepare("SELECT id FROM users WHERE role = 'user' ORDER BY id ASC LIMIT 1")
    .get();
  if (preferred) return preferred.id;

  const first = db.prepare('SELECT id FROM users ORDER BY id ASC LIMIT 1').get();
  return first ? first.id : null;
}

function escapeHtml(value) {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatForTelegramHtml(text) {
  const input = String(text || '');
  const mdLinkRegex = /\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/g;
  let result = '';
  let lastIndex = 0;

  for (const match of input.matchAll(mdLinkRegex)) {
    const start = match.index ?? 0;
    result += escapeHtml(input.slice(lastIndex, start));
    const label = escapeHtml(match[1]);
    const href = escapeHtml(match[2]);
    result += `<a href="${href}">${label}</a>`;
    lastIndex = start + match[0].length;
  }

  result += escapeHtml(input.slice(lastIndex));
  return result;
}

async function sendTelegramMessage(token, chatId, text) {
  const trimmed = String(text || '').slice(0, 4000);
  const endpoint = `https://api.telegram.org/bot${encodeURIComponent(token)}/sendMessage`;
  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        text: formatForTelegramHtml(trimmed),
        parse_mode: 'HTML',
        disable_web_page_preview: true,
      }),
    });

    if (!res.ok) {
      // Safe plain-text fallback if Telegram rejects HTML entities
      await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: chatId,
          text: trimmed,
        }),
      });
    }
  } catch (err) {
    console.warn('[TelegramBot] Erro ao enviar mensagem:', err.message);
  }
}

async function downloadTelegramFile(token, fileId) {
  const infoRes = await fetch(
    `https://api.telegram.org/bot${encodeURIComponent(token)}/getFile?file_id=${encodeURIComponent(fileId)}`
  );
  if (!infoRes.ok) {
    throw new Error(`Falha ao obter metadados do áudio (HTTP ${infoRes.status}).`);
  }
  const info = await infoRes.json();
  const filePath = info?.result?.file_path;
  if (!filePath) {
    throw new Error('Telegram não retornou o caminho do arquivo de áudio.');
  }
  if (info?.result?.file_size && info.result.file_size > MAX_TELEGRAM_AUDIO_BYTES) {
    throw new Error('Áudio muito grande (limite de 10 MB).');
  }

  const fileRes = await fetch(
    `https://api.telegram.org/file/bot${encodeURIComponent(token)}/${filePath}`
  );
  if (!fileRes.ok) {
    throw new Error(`Falha ao baixar áudio do Telegram (HTTP ${fileRes.status}).`);
  }
  const arrayBuf = await fileRes.arrayBuffer();
  const buffer = Buffer.from(arrayBuf);
  if (buffer.length > MAX_TELEGRAM_AUDIO_BYTES) {
    throw new Error('Áudio muito grande (limite de 10 MB).');
  }
  return buffer;
}

async function handleIncomingUpdate(token, update, allowedChatIds, configuredUserId) {
  const message = update?.message;
  const chatId = message?.chat?.id;
  if (!chatId) return;

  const text = typeof message?.text === 'string' ? message.text.trim() : '';
  const voice = message?.voice || null;
  const audio = message?.audio || null;
  if (!text && !voice && !audio) return;

  const chatIdStr = String(chatId);
  if (allowedChatIds.length > 0 && !allowedChatIds.includes(chatIdStr)) {
    await sendTelegramMessage(
      token,
      chatId,
      `Acesso negado. Este bot é privado do Rotina.\nSeu Chat ID: ${chatIdStr}`
    );
    return;
  }

  if (text && /^\/(start|ajuda|help)$/i.test(text)) {
    resetSession(`tg:${chatIdStr}`);
    await sendTelegramMessage(
      token,
      chatId,
      [
        'Olá! Sou o Assistente Inteligente do Rotina.',
        '',
        'O que você pode fazer por aqui:',
        '• Financeiro: "Gastei 45 no mercado no Pix" ou "Comprei tênis 300 em 3x no Nubank"',
        '• Compras Futuras: envie um link de produto ou "Quero comprar um fone de 250"',
        '• Chamados: "Abrir chamado: revisar backup amanhã"',
        '• Pesquisa na Web: "/pesquisar cotação do dólar hoje"',
        '• Áudio / Voz: envie uma nota de voz que eu transcrevo e executo!',
        '',
        `Seu Chat ID: ${chatIdStr}`,
        'Envie /cancelar para limpar a memória da conversa.',
      ].join('\n')
    );
    return;
  }

  const userId = resolveTargetUserId(configuredUserId);
  if (!userId) {
    await sendTelegramMessage(
      token,
      chatId,
      'Nenhum usuário cadastrado no Rotina para vincular este comando.'
    );
    return;
  }

  // Handle voice notes and audio files
  if (!text && (voice || audio)) {
    const fileId = voice?.file_id || audio?.file_id;
    const mimeType = voice ? voice.mime_type || 'audio/ogg' : audio?.mime_type || 'audio/mpeg';
    try {
      const buffer = await downloadTelegramFile(token, fileId);
      const transcript = await transcribeAudio(buffer, mimeType, userId, 'telegram');
      if (!transcript || !transcript.trim()) {
        await sendTelegramMessage(
          token,
          chatId,
          'Não consegui identificar fala clara neste áudio.'
        );
        return;
      }
      const result = await processMessage({
        userId,
        sessionKey: `tg:${chatIdStr}`,
        text: transcript,
      });
      await sendTelegramMessage(token, chatId, `🎙️ "${transcript}"\n\n${result.reply}`);
    } catch (err) {
      console.error('[TelegramBot] Erro ao processar áudio:', err.message);
      await sendTelegramMessage(
        token,
        chatId,
        `Não foi possível processar seu áudio agora: ${err.message}`
      );
    }
    return;
  }

  try {
    const result = await processMessage({
      userId,
      sessionKey: `tg:${chatIdStr}`,
      text,
    });
    await sendTelegramMessage(token, chatId, result.reply);
  } catch (err) {
    console.error('[TelegramBot] Erro ao processar mensagem:', err.message);
    await sendTelegramMessage(
      token,
      chatId,
      `Não foi possível processar sua mensagem agora: ${err.message}`
    );
  }
}

function delayWithAbort(ms, signal) {
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener(
      'abort',
      () => {
        clearTimeout(timer);
        resolve();
      },
      { once: true }
    );
  });
}

async function runPollLoop(token, allowedChatIds, configuredUserId, controller) {
  let backoffMs = 2000;
  console.log('[TelegramBot] Bot iniciado em modo long-polling.');

  while (pollingActive && !controller.signal.aborted) {
    try {
      const url = `https://api.telegram.org/bot${encodeURIComponent(
        token
      )}/getUpdates?timeout=25&offset=${lastOffset}&allowed_updates=["message"]`;

      const res = await fetch(url, { signal: controller.signal });
      if (!res.ok) {
        if (res.status === 401 || res.status === 404) {
          console.warn('[TelegramBot] Token inválido ou revogado. Pausando polling.');
          pollingActive = false;
          break;
        }
        throw new Error(`HTTP ${res.status}`);
      }

      const data = await res.json();
      backoffMs = 2000;

      if (Array.isArray(data?.result)) {
        for (const update of data.result) {
          lastOffset = Math.max(lastOffset, (Number(update.update_id) || 0) + 1);
          await handleIncomingUpdate(token, update, allowedChatIds, configuredUserId);
        }
      }
    } catch (err) {
      if (controller.signal.aborted || !pollingActive) break;
      console.warn(`[TelegramBot] Falha no polling (${err.message}). Tentando novamente em ${backoffMs}ms.`);
      await delayWithAbort(backoffMs, controller.signal);
      backoffMs = Math.min(backoffMs * 2, 30000);
    }
  }
}

function startTelegramBot() {
  if (process.env.NODE_ENV === 'test') return false;
  if (pollingActive) return true;

  const { botToken, allowedChatIds, userId } = getTelegramConfig();
  if (!botToken) {
    console.log('[TelegramBot] Token não configurado — bot inativo (Mensageiro Web segue disponível).');
    return false;
  }

  activeToken = botToken;
  pollingActive = true;
  pollAbortController = new AbortController();
  pollLoopPromise = runPollLoop(botToken, allowedChatIds, userId, pollAbortController);
  return true;
}

async function stopTelegramBot() {
  pollingActive = false;
  activeToken = '';
  if (pollAbortController) {
    pollAbortController.abort();
    pollAbortController = null;
  }
  if (pollLoopPromise) {
    try {
      await pollLoopPromise;
    } catch {
      // ignore abort errors
    }
    pollLoopPromise = null;
  }
}

async function reloadTelegramBot() {
  await stopTelegramBot();
  lastOffset = 0;
  return startTelegramBot();
}

function getTelegramBotStatus() {
  return {
    running: pollingActive && Boolean(activeToken),
  };
}

module.exports = {
  startTelegramBot,
  stopTelegramBot,
  reloadTelegramBot,
  getTelegramBotStatus,
  formatForTelegramHtml,
};
