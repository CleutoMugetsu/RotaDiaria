const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const express = require('express');
const { db, dbPath } = require('../db');
const { hashApiToken, requireAdmin } = require('../middleware/auth');

const router = express.Router();

const CONFIG_PATH = path.join(path.dirname(dbPath), 'config.json');
const MASK_PREFIX = '••••';

function readConfigFile() {
  try {
    if (!fs.existsSync(CONFIG_PATH)) return {};
    const raw = fs.readFileSync(CONFIG_PATH, 'utf8');
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeConfigFile(data) {
  const dir = path.dirname(CONFIG_PATH);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(CONFIG_PATH, JSON.stringify(data, null, 2), { mode: 0o600 });
}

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
  const cfg = readConfigFile();
  const telegramBotToken = typeof cfg.telegramBotToken === 'string' ? cfg.telegramBotToken : '';
  const telegramAllowedChatId =
    typeof cfg.telegramAllowedChatId === 'string' ? cfg.telegramAllowedChatId : '';
  const geminiApiKey = typeof cfg.geminiApiKey === 'string' ? cfg.geminiApiKey : '';

  return res.json({
    telegramBotToken: maskSecret(telegramBotToken),
    telegramAllowedChatId,
    geminiApiKey: maskSecret(geminiApiKey),
    hasTelegramToken: Boolean(telegramBotToken.trim()),
    hasGeminiKey: Boolean(geminiApiKey.trim()),
  });
});

// PUT /api/settings/integrations
router.put('/integrations', requireAdmin, (req, res) => {
  const current = readConfigFile();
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

  if (req.body?.geminiApiKey !== undefined) {
    const val = String(req.body.geminiApiKey ?? '').trim();
    if (!isMaskedValue(val)) {
      next.geminiApiKey = val;
    }
  }

  try {
    writeConfigFile(next);
  } catch (err) {
    return res.status(500).json({ error: `Falha ao salvar config.json: ${err.message}` });
  }

  return res.json({
    message: 'Configurações de integração salvas em ./data/config.json.',
    telegramBotToken: maskSecret(next.telegramBotToken || ''),
    telegramAllowedChatId: next.telegramAllowedChatId || '',
    geminiApiKey: maskSecret(next.geminiApiKey || ''),
    hasTelegramToken: Boolean((next.telegramBotToken || '').trim()),
    hasGeminiKey: Boolean((next.geminiApiKey || '').trim()),
  });
});

module.exports = router;
