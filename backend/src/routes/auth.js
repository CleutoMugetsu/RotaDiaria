const express = require('express');
const bcrypt = require('bcryptjs');
const { db, seedDefaultCategoriesForUser } = require('../db');
const { signToken, requireAuth } = require('../middleware/auth');

const router = express.Router();

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

router.post('/register', (req, res) => {
  const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  const password = typeof req.body?.password === 'string' ? req.body.password : '';

  if (!name || name.length < 2) {
    return res.status(400).json({ error: 'Informe um nome válido (mínimo 2 caracteres).' });
  }
  if (!EMAIL_REGEX.test(email)) {
    return res.status(400).json({ error: 'Informe um e-mail válido.' });
  }
  if (password.length < 6) {
    return res.status(400).json({ error: 'A senha deve ter pelo menos 6 caracteres.' });
  }

  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
  if (existing) {
    return res.status(409).json({ error: 'Já existe uma conta cadastrada com este e-mail.' });
  }

  const userCount = db.prepare('SELECT COUNT(*) AS count FROM users').get().count;
  const isFirstUser = userCount === 0;
  const passwordHash = bcrypt.hashSync(password, 10);

  const registerTx = db.transaction(() => {
    const result = db
      .prepare('INSERT INTO users (name, email, password_hash) VALUES (?, ?, ?)')
      .run(name, email, passwordHash);

    const newUserId = Number(result.lastInsertRowid);

    // Claim legacy v1 rows when the first user registers
    if (isFirstUser) {
      db.prepare('UPDATE tasks SET user_id = ? WHERE user_id IS NULL').run(newUserId);
      db.prepare('UPDATE daily_routines SET user_id = ? WHERE user_id IS NULL').run(newUserId);
      db.prepare('UPDATE routine_logs SET user_id = ? WHERE user_id IS NULL').run(newUserId);
      db.prepare('UPDATE task_comments SET user_id = ? WHERE user_id IS NULL').run(newUserId);
    }

    seedDefaultCategoriesForUser(newUserId);

    return db
      .prepare('SELECT id, name, email, created_at FROM users WHERE id = ?')
      .get(newUserId);
  });

  const user = registerTx();
  const token = signToken(user);

  return res.status(201).json({ token, user });
});

router.post('/login', (req, res) => {
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  const password = typeof req.body?.password === 'string' ? req.body.password : '';

  if (!email || !password) {
    return res.status(400).json({ error: 'Informe e-mail e senha.' });
  }

  const row = db
    .prepare('SELECT id, name, email, password_hash, created_at FROM users WHERE email = ?')
    .get(email);

  if (!row || !bcrypt.compareSync(password, row.password_hash)) {
    return res.status(401).json({ error: 'E-mail ou senha inválidos.' });
  }

  const user = {
    id: row.id,
    name: row.name,
    email: row.email,
    created_at: row.created_at,
  };
  const token = signToken(user);

  return res.json({ token, user });
});

router.get('/me', requireAuth, (req, res) => {
  return res.json({ user: req.user });
});

module.exports = router;
