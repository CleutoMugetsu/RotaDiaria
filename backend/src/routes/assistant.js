const express = require('express');
const multer = require('multer');
const { db } = require('../db');
const { getGeminiConfig, getTelegramConfig } = require('../lib/appConfig');
const {
  getUsageSummary,
  normalizeAudioMimeType,
  processMessage,
  resetSession,
  transcribeAudio,
} = require('../lib/assistantEngine');

const router = express.Router();

const MAX_AUDIO_BYTES = 10 * 1024 * 1024;
const uploadAudio = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_AUDIO_BYTES },
});

function formatRow(row) {
  let meta = null;
  if (row.meta_json) {
    try {
      meta = JSON.parse(row.meta_json);
    } catch {
      meta = null;
    }
  }
  return {
    id: row.id,
    role: row.role,
    content: row.content,
    meta,
    created_at: row.created_at,
  };
}

function handleAudioUploadMiddleware(req, res, next) {
  const contentType = String(req.headers['content-type'] || '').toLowerCase();
  if (!contentType.includes('multipart/form-data')) {
    return next();
  }
  return uploadAudio.single('audio')(req, res, (err) => {
    if (!err) return next();
    if (err.code === 'LIMIT_FILE_SIZE') {
      return res.status(413).json({ error: 'Áudio muito grande (limite de 10 MB).' });
    }
    return res.status(400).json({ error: err.message || 'Falha ao receber arquivo de áudio.' });
  });
}

// GET /api/assistant/messages
router.get('/messages', (req, res) => {
  const rows = db
    .prepare(`
      SELECT id, role, content, meta_json, created_at
      FROM (
        SELECT id, role, content, meta_json, created_at
        FROM assistant_messages
        WHERE user_id = ?
        ORDER BY id DESC
        LIMIT 60
      )
      ORDER BY id ASC
    `)
    .all(req.userId);

  const gemini = getGeminiConfig();
  const telegram = getTelegramConfig();

  return res.json({
    messages: rows.map(formatRow),
    status: {
      hasGeminiKey: Boolean(gemini.apiKey),
      geminiModel: gemini.model,
      telegramConfigured: Boolean(telegram.botToken),
    },
  });
});

// GET /api/assistant/usage
router.get('/usage', (_req, res) => {
  return res.json(getUsageSummary());
});

// POST /api/assistant/message
router.post('/message', async (req, res) => {
  const text = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
  if (!text) {
    return res.status(400).json({ error: 'Digite uma mensagem.' });
  }
  if (text.length > 4000) {
    return res.status(400).json({ error: 'Mensagem muito longa (máximo 4000 caracteres).' });
  }

  const userInsert = db
    .prepare('INSERT INTO assistant_messages (user_id, role, content) VALUES (?, ?, ?)')
    .run(req.userId, 'user', text);

  const userRow = db
    .prepare('SELECT id, role, content, meta_json, created_at FROM assistant_messages WHERE id = ?')
    .get(userInsert.lastInsertRowid);

  let outcome;
  try {
    outcome = await processMessage({
      userId: req.userId,
      sessionKey: `web:${req.userId}`,
      text,
    });
  } catch (err) {
    outcome = {
      reply: `Não foi possível processar sua mensagem: ${err.message}`,
      created_type: null,
      created_id: null,
      action: 'error',
    };
  }

  const metaObj = {
    action: outcome.action || 'chat',
    created_type: outcome.created_type || null,
    created_id: outcome.created_id || null,
  };

  const assistantInsert = db
    .prepare(
      'INSERT INTO assistant_messages (user_id, role, content, meta_json) VALUES (?, ?, ?, ?)'
    )
    .run(req.userId, 'assistant', outcome.reply, JSON.stringify(metaObj));

  const assistantRow = db
    .prepare('SELECT id, role, content, meta_json, created_at FROM assistant_messages WHERE id = ?')
    .get(assistantInsert.lastInsertRowid);

  return res.status(201).json({
    userMessage: formatRow(userRow),
    assistantMessage: formatRow(assistantRow),
    created_type: metaObj.created_type,
    created_id: metaObj.created_id,
    action: metaObj.action,
    usage: getUsageSummary(),
  });
});

// POST /api/assistant/audio (multipart/form-data field "audio" OR JSON { audio_base64, mime_type })
router.post('/audio', handleAudioUploadMiddleware, async (req, res) => {
  let audioBuffer = null;
  let rawMimeType = '';

  if (req.file?.buffer) {
    audioBuffer = req.file.buffer;
    rawMimeType = req.file.mimetype || req.body?.mime_type || '';
  } else if (typeof req.body?.audio_base64 === 'string' && req.body.audio_base64.trim()) {
    const cleanedB64 = req.body.audio_base64.replace(/^data:[^;]+;base64,/i, '').trim();
    audioBuffer = Buffer.from(cleanedB64, 'base64');
    rawMimeType = String(req.body?.mime_type || '').trim();
  }

  if (!audioBuffer || audioBuffer.length === 0) {
    return res.status(400).json({ error: 'Nenhum áudio válido foi enviado.' });
  }
  if (audioBuffer.length > MAX_AUDIO_BYTES) {
    return res.status(413).json({ error: 'Áudio muito grande (limite de 10 MB).' });
  }

  const mimeType = normalizeAudioMimeType(rawMimeType);
  if (!mimeType) {
    return res.status(400).json({
      error: `Formato de áudio não suportado (${rawMimeType || 'desconhecido'}). Use WebM, OGG, MP4, MP3 ou WAV.`,
    });
  }

  // Optional mock hooks only when NODE_ENV === 'test'
  const testMocks =
    process.env.NODE_ENV === 'test' ? req.app?.locals?.assistantAudioMocks : null;

  let transcript = '';
  try {
    transcript = await transcribeAudio(audioBuffer, mimeType, req.userId, 'web', {
      transcribeClient: testMocks?.transcribeClient || null,
    });
  } catch (err) {
    return res.status(502).json({
      error: `Não foi possível transcrever o áudio: ${err.message}`,
      usage: getUsageSummary(),
    });
  }

  if (!transcript || !transcript.trim()) {
    return res.status(422).json({
      error: 'Não foi possível identificar fala clara no áudio enviado.',
      usage: getUsageSummary(),
    });
  }

  const userMeta = { input_type: 'audio' };
  const userInsert = db
    .prepare(
      'INSERT INTO assistant_messages (user_id, role, content, meta_json) VALUES (?, ?, ?, ?)'
    )
    .run(req.userId, 'user', transcript, JSON.stringify(userMeta));

  const userRow = db
    .prepare('SELECT id, role, content, meta_json, created_at FROM assistant_messages WHERE id = ?')
    .get(userInsert.lastInsertRowid);

  let outcome;
  try {
    outcome = await processMessage({
      userId: req.userId,
      sessionKey: `web:${req.userId}`,
      text: transcript,
      geminiClient: testMocks?.geminiClient || null,
      webSearchClient: testMocks?.webSearchClient || null,
    });
  } catch (err) {
    outcome = {
      reply: `Não foi possível processar sua mensagem: ${err.message}`,
      created_type: null,
      created_id: null,
      action: 'error',
    };
  }

  const metaObj = {
    action: outcome.action || 'chat',
    created_type: outcome.created_type || null,
    created_id: outcome.created_id || null,
  };

  const assistantInsert = db
    .prepare(
      'INSERT INTO assistant_messages (user_id, role, content, meta_json) VALUES (?, ?, ?, ?)'
    )
    .run(req.userId, 'assistant', outcome.reply, JSON.stringify(metaObj));

  const assistantRow = db
    .prepare('SELECT id, role, content, meta_json, created_at FROM assistant_messages WHERE id = ?')
    .get(assistantInsert.lastInsertRowid);

  return res.status(201).json({
    userMessage: formatRow(userRow),
    assistantMessage: formatRow(assistantRow),
    transcript,
    created_type: metaObj.created_type,
    created_id: metaObj.created_id,
    action: metaObj.action,
    usage: getUsageSummary(),
  });
});

// DELETE /api/assistant/messages
router.delete('/messages', (req, res) => {
  const result = db
    .prepare('DELETE FROM assistant_messages WHERE user_id = ?')
    .run(req.userId);
  resetSession(`web:${req.userId}`);

  return res.json({
    message: 'Histórico do assistente limpo com sucesso.',
    deleted: result.changes,
  });
});

module.exports = router;
