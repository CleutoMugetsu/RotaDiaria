const express = require('express');
const { db } = require('../db');

const router = express.Router();

const VALID_TYPES = new Set(['task', 'finance', 'both']);

router.get('/', (req, res) => {
  const { type } = req.query;
  let sql = 'SELECT * FROM categories WHERE user_id = ?';
  const params = [req.userId];

  if (type) {
    const typeStr = String(type);
    if (!VALID_TYPES.has(typeStr)) {
      return res.status(400).json({ error: 'Tipo inválido. Use task, finance ou both.' });
    }
    if (typeStr === 'task') {
      sql += " AND type IN ('task', 'both')";
    } else if (typeStr === 'finance') {
      sql += " AND type IN ('finance', 'both')";
    } else {
      sql += " AND type = 'both'";
    }
  }

  sql += ' ORDER BY name ASC';
  const categories = db.prepare(sql).all(...params);
  return res.json(categories);
});

router.post('/', (req, res) => {
  const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
  const color = typeof req.body?.color === 'string' && req.body.color.trim()
    ? req.body.color.trim()
    : '#64748b';
  const icon = typeof req.body?.icon === 'string' && req.body.icon.trim()
    ? req.body.icon.trim()
    : 'Tag';
  const type = req.body?.type ? String(req.body.type) : 'both';

  if (!name) {
    return res.status(400).json({ error: 'O nome da categoria é obrigatório.' });
  }
  if (!VALID_TYPES.has(type)) {
    return res.status(400).json({ error: 'Tipo inválido. Use task, finance ou both.' });
  }

  try {
    const result = db
      .prepare('INSERT INTO categories (user_id, name, color, icon, type) VALUES (?, ?, ?, ?, ?)')
      .run(req.userId, name, color, icon, type);

    const created = db
      .prepare('SELECT * FROM categories WHERE id = ? AND user_id = ?')
      .get(result.lastInsertRowid, req.userId);

    return res.status(201).json(created);
  } catch (err) {
    if (err.code === 'SQLITE_CONSTRAINT_UNIQUE') {
      return res.status(409).json({ error: 'Você já possui uma categoria com esse nome.' });
    }
    throw err;
  }
});

router.put('/:id', (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ error: 'ID inválido.' });
  }

  const existing = db
    .prepare('SELECT * FROM categories WHERE id = ? AND user_id = ?')
    .get(id, req.userId);
  if (!existing) {
    return res.status(404).json({ error: 'Categoria não encontrada.' });
  }

  const name = req.body?.name !== undefined ? String(req.body.name).trim() : existing.name;
  if (!name) {
    return res.status(400).json({ error: 'O nome da categoria não pode ficar vazio.' });
  }

  const color = req.body?.color !== undefined && String(req.body.color).trim()
    ? String(req.body.color).trim()
    : existing.color;

  const icon = req.body?.icon !== undefined && String(req.body.icon).trim()
    ? String(req.body.icon).trim()
    : existing.icon;

  const type = req.body?.type !== undefined ? String(req.body.type) : existing.type;
  if (!VALID_TYPES.has(type)) {
    return res.status(400).json({ error: 'Tipo inválido. Use task, finance ou both.' });
  }

  try {
    db.prepare(`
      UPDATE categories
      SET name = ?, color = ?, icon = ?, type = ?
      WHERE id = ? AND user_id = ?
    `).run(name, color, icon, type, id, req.userId);

    const updated = db
      .prepare('SELECT * FROM categories WHERE id = ? AND user_id = ?')
      .get(id, req.userId);

    return res.json(updated);
  } catch (err) {
    if (err.code === 'SQLITE_CONSTRAINT_UNIQUE') {
      return res.status(409).json({ error: 'Você já possui uma categoria com esse nome.' });
    }
    throw err;
  }
});

router.delete('/:id', (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ error: 'ID inválido.' });
  }

  const result = db
    .prepare('DELETE FROM categories WHERE id = ? AND user_id = ?')
    .run(id, req.userId);

  if (result.changes === 0) {
    return res.status(404).json({ error: 'Categoria não encontrada.' });
  }

  return res.json({ message: 'Categoria excluída com sucesso.', id });
});

module.exports = router;
