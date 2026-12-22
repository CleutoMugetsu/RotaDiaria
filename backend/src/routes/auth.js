const express = require('express');
const bcrypt = require('bcryptjs');
const { db } = require('../db');
const { signToken, requireAuth } = require('../middleware/auth');

const router = express.Router();

router.post('/register', (_req, res) => {
  return res.status(403).json({
    error: 'Cadastro público desabilitado. Utilize as credenciais configuradas no .env.',
  });
});

router.post('/login', (req, res) => {
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  const password = typeof req.body?.password === 'string' ? req.body.password : '';

  if (!email || !password) {
    return res.status(400).json({ error: 'Informe e-mail e senha.' });
  }

  const row = db
    .prepare('SELECT id, name, email, role, password_hash, created_at FROM users WHERE email = ?')
    .get(email);

  if (!row || !bcrypt.compareSync(password, row.password_hash)) {
    return res.status(401).json({ error: 'E-mail ou senha inválidos.' });
  }

  const user = {
    id: row.id,
    name: row.name,
    email: row.email,
    role: row.role || 'user',
    created_at: row.created_at,
  };
  const token = signToken(user);

  return res.json({ token, user });
});

router.get('/me', requireAuth, (req, res) => {
  return res.json({ user: req.user });
});

module.exports = router;
