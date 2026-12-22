const express = require('express');
const { db, getLocalDateString } = require('../db');

const router = express.Router();

function getCardsWithMetrics(userId, month) {
  const rows = db
    .prepare(`
      SELECT
        c.*,
        COALESCE((
          SELECT SUM(t.amount)
          FROM transactions t
          WHERE t.credit_card_id = c.id
            AND t.user_id = c.user_id
            AND t.type = 'expense'
            AND substr(t.date, 1, 7) = ?
        ), 0) AS current_invoice,
        COALESCE((
          SELECT SUM(t.amount)
          FROM transactions t
          WHERE t.credit_card_id = c.id
            AND t.user_id = c.user_id
            AND t.type = 'expense'
            AND t.status = 'pending'
        ), 0) AS used_limit
      FROM credit_cards c
      WHERE c.user_id = ?
      ORDER BY c.id ASC
    `)
    .all(month, userId);

  return rows.map((row) => {
    const limitAmount = Number(row.limit_amount) || 0;
    const currentInvoice = Number(row.current_invoice) || 0;
    const usedLimit = Number(row.used_limit) || 0;
    return {
      ...row,
      limit_amount: limitAmount,
      current_invoice: currentInvoice,
      used_limit: usedLimit,
      available_limit: limitAmount - usedLimit,
      month,
    };
  });
}

router.get('/', (req, res) => {
  const month = req.query.month ? String(req.query.month) : getLocalDateString().slice(0, 7);
  if (!/^\d{4}-\d{2}$/.test(month)) {
    return res.status(400).json({ error: 'Formato de mês inválido. Use YYYY-MM.' });
  }
  return res.json(getCardsWithMetrics(req.userId, month));
});

router.post('/', (req, res) => {
  const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
  const limitAmount =
    req.body?.limit_amount !== undefined && req.body?.limit_amount !== ''
      ? Number(req.body.limit_amount)
      : 0;
  const closingDay = Number(req.body?.closing_day);
  const dueDay = Number(req.body?.due_day);
  const color = typeof req.body?.color === 'string' && req.body.color.trim()
    ? req.body.color.trim()
    : '#a855f7';

  if (!name) {
    return res.status(400).json({ error: 'O nome do cartão é obrigatório.' });
  }
  if (!Number.isFinite(limitAmount) || limitAmount < 0) {
    return res.status(400).json({ error: 'Limite inválido.' });
  }
  if (!Number.isInteger(closingDay) || closingDay < 1 || closingDay > 31) {
    return res.status(400).json({ error: 'Dia de fechamento deve estar entre 1 e 31.' });
  }
  if (!Number.isInteger(dueDay) || dueDay < 1 || dueDay > 31) {
    return res.status(400).json({ error: 'Dia de vencimento deve estar entre 1 e 31.' });
  }

  const result = db
    .prepare(`
      INSERT INTO credit_cards (user_id, name, limit_amount, closing_day, due_day, color)
      VALUES (?, ?, ?, ?, ?, ?)
    `)
    .run(req.userId, name, limitAmount, closingDay, dueDay, color);

  const month = getLocalDateString().slice(0, 7);
  const created = getCardsWithMetrics(req.userId, month).find(
    (c) => c.id === Number(result.lastInsertRowid)
  );
  return res.status(201).json(created);
});

router.put('/:id', (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ error: 'ID inválido.' });
  }

  const existing = db
    .prepare('SELECT * FROM credit_cards WHERE id = ? AND user_id = ?')
    .get(id, req.userId);
  if (!existing) {
    return res.status(404).json({ error: 'Cartão não encontrado.' });
  }

  const name = req.body?.name !== undefined ? String(req.body.name).trim() : existing.name;
  if (!name) {
    return res.status(400).json({ error: 'O nome do cartão não pode ficar vazio.' });
  }

  const limitAmount =
    req.body?.limit_amount !== undefined && req.body?.limit_amount !== ''
      ? Number(req.body.limit_amount)
      : existing.limit_amount;
  if (!Number.isFinite(limitAmount) || limitAmount < 0) {
    return res.status(400).json({ error: 'Limite inválido.' });
  }

  const closingDay =
    req.body?.closing_day !== undefined ? Number(req.body.closing_day) : existing.closing_day;
  if (!Number.isInteger(closingDay) || closingDay < 1 || closingDay > 31) {
    return res.status(400).json({ error: 'Dia de fechamento deve estar entre 1 e 31.' });
  }

  const dueDay = req.body?.due_day !== undefined ? Number(req.body.due_day) : existing.due_day;
  if (!Number.isInteger(dueDay) || dueDay < 1 || dueDay > 31) {
    return res.status(400).json({ error: 'Dia de vencimento deve estar entre 1 e 31.' });
  }

  const color = req.body?.color !== undefined && String(req.body.color).trim()
    ? String(req.body.color).trim()
    : existing.color;

  db.prepare(`
    UPDATE credit_cards
    SET name = ?, limit_amount = ?, closing_day = ?, due_day = ?, color = ?
    WHERE id = ? AND user_id = ?
  `).run(name, limitAmount, closingDay, dueDay, color, id, req.userId);

  const month = getLocalDateString().slice(0, 7);
  const updated = getCardsWithMetrics(req.userId, month).find((c) => c.id === id);
  return res.json(updated);
});

router.delete('/:id', (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ error: 'ID inválido.' });
  }

  const result = db
    .prepare('DELETE FROM credit_cards WHERE id = ? AND user_id = ?')
    .run(id, req.userId);

  if (result.changes === 0) {
    return res.status(404).json({ error: 'Cartão não encontrado.' });
  }

  return res.json({ message: 'Cartão excluído com sucesso.', id });
});

module.exports = router;
