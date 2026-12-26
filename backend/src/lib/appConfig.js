const fs = require('fs');
const path = require('path');
const { dbPath } = require('../db');

const CONFIG_PATH = path.join(path.dirname(dbPath), 'config.json');
const DEFAULT_GEMINI_MODEL = 'gemini-2.5-flash';

function readAppConfig() {
  try {
    if (!fs.existsSync(CONFIG_PATH)) return {};
    const raw = fs.readFileSync(CONFIG_PATH, 'utf8');
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeAppConfig(data) {
  const dir = path.dirname(CONFIG_PATH);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(CONFIG_PATH, JSON.stringify(data, null, 2), { mode: 0o600 });
}

function getGeminiConfig() {
  const cfg = readAppConfig();
  const apiKey = String(
    cfg.geminiApiKey ||
      cfg.googleGenerativeAiApiKey ||
      process.env.GEMINI_API_KEY ||
      process.env.GOOGLE_GENERATIVE_AI_API_KEY ||
      ''
  ).trim();

  const model = String(
    cfg.geminiModel || process.env.GEMINI_MODEL || DEFAULT_GEMINI_MODEL
  ).trim() || DEFAULT_GEMINI_MODEL;

  return { apiKey, model };
}

function getTelegramConfig() {
  const cfg = readAppConfig();
  const botToken = String(
    cfg.telegramBotToken || process.env.TELEGRAM_BOT_TOKEN || ''
  ).trim();

  const rawAllowed = String(
    cfg.telegramAllowedChatId ||
      process.env.ALLOWED_CHAT_ID ||
      process.env.TELEGRAM_ALLOWED_CHAT_ID ||
      ''
  );
  const allowedChatIds = rawAllowed
    .split(/[,;]/)
    .map((s) => s.trim())
    .filter(Boolean);

  const rawUserId = Number(cfg.telegramUserId);
  const userId = Number.isInteger(rawUserId) && rawUserId > 0 ? rawUserId : null;

  return { botToken, allowedChatIds, userId };
}

function getSearxngConfig() {
  const cfg = readAppConfig();
  const raw = String(cfg.searxngUrl || process.env.SEARXNG_URL || '').trim();
  const url = raw ? raw.replace(/\/+$/, '') : '';
  return { url };
}

module.exports = {
  CONFIG_PATH,
  DEFAULT_GEMINI_MODEL,
  readAppConfig,
  writeAppConfig,
  getGeminiConfig,
  getTelegramConfig,
  getSearxngConfig,
};
