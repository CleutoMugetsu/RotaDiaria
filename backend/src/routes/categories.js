const express = require('express');
const { db } = require('../db');

const router = express.Router();

router.get('/', (_req, res) => {
  const categories = db
    .prepare('SELECT * FROM categories ORDER BY is_default DESC, id ASC')
    .all();
  res.json(categories);
});

router.post('/', (req, res) => {
  const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
  const color = typeof req.body?.color === 'string' && req.body.color.trim()
    ? req.body.color.trim()
    : '#64748b';
  const icon = typeof req.body?.icon === 'string' && req.body.icon.trim()
    ? req.body.icon.trim()
    : 'Tag';

  if (!name) {
    return res.status(400).json({ error: 'O nome da categoria é obrigatório.' });
  }

  try {
    const result = db
      .prepare('INSERT INTO categories (name, color, icon, is_default) VALUES (?, ?, ?, 0)')
      .run(name, color, icon);

    const created = db
      .prepare('SELECT * FROM categories WHERE id = ?')
      .get(result.lastInsertRowid);

    return res.status(201).json(created);
  } catch (err) {
    if (err.code === 'SQLITE_CONSTRAINT_UNIQUE') {
      return res.status(409).json({ error: 'Já existe uma categoria com esse nome.' });
    }
    throw err;
  }
});

router.delete('/:id', (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ error: 'ID inválido.' });
  }

  const category = db.prepare('SELECT * FROM categories WHERE id = ?').get(id);
  if (!category) {
    return res.status(404).json({ error: 'Categoria não encontrada.' });
  }

  if (category.is_default) {
    return res.status(400).json({ error: 'Não é permitido excluir categorias padrão.' });
  }

  db.prepare('DELETE FROM categories WHERE id = ?').run(id);
  return res.json({ message: 'Categoria excluída com sucesso.', id });
});

module.exports = router;
