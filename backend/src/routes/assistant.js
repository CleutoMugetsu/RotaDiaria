const express = require('express');
const { db } = require('../db');
const { getGeminiConfig, getTelegramConfig } = require('../lib/appConfig');
const { getUsageSummary, processMessage, resetSession } = require('../lib/assistantEngine');

const router = express.Router();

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
