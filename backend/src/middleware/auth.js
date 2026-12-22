const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const jwt = require('jsonwebtoken');
const { db, dbPath } = require('../db');

function resolveJwtSecret() {
  if (process.env.JWT_SECRET && process.env.JWT_SECRET.trim()) {
    return process.env.JWT_SECRET.trim();
  }

  const secretPath = path.join(path.dirname(dbPath), '.jwt_secret');
  try {
    if (fs.existsSync(secretPath)) {
      const saved = fs.readFileSync(secretPath, 'utf8').trim();
      if (saved.length >= 32) return saved;
    }
    const generated = crypto.randomBytes(64).toString('hex');
    fs.writeFileSync(secretPath, generated, { mode: 0o600 });
    return generated;
  } catch {
    return crypto.randomBytes(64).toString('hex');
  }
}

const JWT_SECRET = resolveJwtSecret();

function signToken(user) {
  return jwt.sign({ sub: user.id, email: user.email }, JWT_SECRET, {
    expiresIn: '30d',
  });
}

function verifyToken(token) {
  return jwt.verify(token, JWT_SECRET);
}

function formatPublicUser(row) {
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    role: row.role || 'user',
    has_google_linked: Boolean(row.google_id),
    created_at: row.created_at,
  };
}

function hashApiToken(rawToken) {
  return crypto.createHash('sha256').update(String(rawToken)).digest('hex');
}

function extractToken(req) {
  const authHeader = req.headers.authorization || '';
  if (authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  if (typeof req.query?.token === 'string' && req.query.token.trim()) {
    return req.query.token.trim();
  }
  return null;
}

function requireAuth(req, res, next) {
  const token = extractToken(req);
  if (!token) {
    return res.status(401).json({ error: 'Autenticação necessária. Faça login para continuar.' });
  }

  // Personal API tokens (rot_...)
  if (token.startsWith('rot_')) {
    const tokenHash = hashApiToken(token);
    const row = db
      .prepare(`
        SELECT
          t.id AS api_token_id,
          u.id, u.name, u.email, u.role, u.google_id, u.created_at
        FROM api_tokens t
        JOIN users u ON u.id = t.user_id
        WHERE t.token_hash = ? AND t.revoked_at IS NULL
      `)
      .get(tokenHash);

    if (!row) {
      return res.status(401).json({ error: 'Token de API inválido ou revogado.' });
    }

    try {
      const ip = (req.headers['x-forwarded-for'] || req.ip || '').toString().split(',')[0].trim();
      db.prepare("UPDATE api_tokens SET last_used_at = datetime('now'), last_used_ip = ? WHERE id = ?").run(
        ip || null,
        row.api_token_id
      );
    } catch {
      // ignore metadata update failure
    }

    req.user = formatPublicUser(row);
    req.userId = row.id;
    req.authType = 'api_token';
    return next();
  }

  // Standard JWT session
  let payload;
  try {
    payload = verifyToken(token);
  } catch {
    return res.status(401).json({ error: 'Sessão expirada ou token inválido.' });
  }

  const user = db
    .prepare('SELECT id, name, email, role, google_id, created_at FROM users WHERE id = ?')
    .get(Number(payload.sub));

  if (!user) {
    return res.status(401).json({ error: 'Usuário não encontrado.' });
  }

  req.user = formatPublicUser(user);
  req.userId = user.id;
  req.authType = 'jwt';
  return next();
}

function requireAdmin(req, res, next) {
  if (req.user?.role !== 'admin') {
    return res.status(403).json({ error: 'Acesso restrito ao administrador.' });
  }
  return next();
}

module.exports = {
  signToken,
  verifyToken,
  hashApiToken,
  formatPublicUser,
  requireAuth,
  requireAdmin,
};
