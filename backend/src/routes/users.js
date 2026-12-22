const express = require('express');
const bcrypt = require('bcryptjs');
const { db, seedDefaultCategoriesForUser } = require('../db');

const router = express.Router();

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const VALID_ROLES = new Set(['admin', 'user']);

router.get('/', (_req, res) => {
  const users = db
    .prepare('SELECT id, name, email, role, created_at FROM users ORDER BY id ASC')
    .all();
  return res.json(users);
});

router.post('/', (req, res) => {
  const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  const role = req.body?.role ? String(req.body.role) : 'user';

  if (name.length < 2) {
    return res.status(400).json({ error: 'Informe um nome válido (mínimo 2 caracteres).' });
  }
  if (!EMAIL_REGEX.test(email)) {
    return res.status(400).json({ error: 'Informe um e-mail válido.' });
  }
  if (password.length < 6) {
    return res.status(400).json({ error: 'A senha deve ter pelo menos 6 caracteres.' });
  }
  if (!VALID_ROLES.has(role)) {
    return res.status(400).json({ error: 'Perfil inválido. Use admin ou user.' });
  }

  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
  if (existing) {
    return res.status(409).json({ error: 'Já existe um usuário com este e-mail.' });
  }

  const passwordHash = bcrypt.hashSync(password, 10);
  const createUserTx = db.transaction(() => {
    const result = db
      .prepare('INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)')
      .run(name, email, passwordHash, role);
    const newUserId = Number(result.lastInsertRowid);
    seedDefaultCategoriesForUser(newUserId);
    return db
      .prepare('SELECT id, name, email, role, created_at FROM users WHERE id = ?')
      .get(newUserId);
  });

  const created = createUserTx();
  return res.status(201).json(created);
});

router.put('/:id', (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ error: 'ID inválido.' });
  }

  const existing = db
    .prepare('SELECT id, name, email, role, password_hash FROM users WHERE id = ?')
    .get(id);
  if (!existing) {
    return res.status(404).json({ error: 'Usuário não encontrado.' });
  }

  const name = req.body?.name !== undefined ? String(req.body.name).trim() : existing.name;
  if (name.length < 2) {
    return res.status(400).json({ error: 'O nome deve ter pelo menos 2 caracteres.' });
  }

  const email = req.body?.email !== undefined
    ? String(req.body.email).trim().toLowerCase()
    : existing.email;
  if (!EMAIL_REGEX.test(email)) {
    return res.status(400).json({ error: 'Informe um e-mail válido.' });
  }

  const role = req.body?.role !== undefined ? String(req.body.role) : existing.role;
  if (!VALID_ROLES.has(role)) {
    return res.status(400).json({ error: 'Perfil inválido. Use admin ou user.' });
  }

  if (id === req.userId && role !== 'admin') {
    return res.status(400).json({
      error: 'Você não pode remover seu próprio perfil de administrador.',
    });
  }

  let passwordHash = existing.password_hash;
  if (typeof req.body?.password === 'string' && req.body.password.length > 0) {
    if (req.body.password.length < 6) {
      return res.status(400).json({ error: 'A nova senha deve ter pelo menos 6 caracteres.' });
    }
    passwordHash = bcrypt.hashSync(req.body.password, 10);
  }

  try {
    db.prepare('UPDATE users SET name = ?, email = ?, role = ?, password_hash = ? WHERE id = ?').run(
      name,
      email,
      role,
      passwordHash,
      id
    );
  } catch (err) {
    if (err.code === 'SQLITE_CONSTRAINT_UNIQUE') {
      return res.status(409).json({ error: 'Já existe outro usuário com este e-mail.' });
    }
    throw err;
  }

  const updated = db
    .prepare('SELECT id, name, email, role, created_at FROM users WHERE id = ?')
    .get(id);
  return res.json(updated);
});

router.delete('/:id', (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ error: 'ID inválido.' });
  }

  if (id === req.userId) {
    return res.status(400).json({ error: 'Você não pode excluir o próprio usuário logado.' });
  }

  const result = db.prepare('DELETE FROM users WHERE id = ?').run(id);
  if (result.changes === 0) {
    return res.status(404).json({ error: 'Usuário não encontrado.' });
  }

  return res.json({ message: 'Usuário excluído com sucesso.', id });
});

module.exports = router;
