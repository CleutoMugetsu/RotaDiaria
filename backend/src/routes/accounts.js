const express = require('express');
const { db } = require('../db');

const router = express.Router();

const VALID_TYPES = new Set([
  'checking',
  'savings',
  'cash',
  'digital_wallet',
  'investment',
  'prepaid',
  'other',
]);
const VALID_STATUSES = new Set(['active', 'inactive']);

function getAccountsWithBalance(userId) {
  const rows = db
    .prepare(`
      SELECT
        a.*,
        (
          COALESCE((
            SELECT SUM(t.amount)
            FROM transactions t
            WHERE t.user_id = a.user_id
              AND t.status = 'paid'
              AND t.type = 'income'
              AND t.account_id = a.id
          ), 0)
          +
          COALESCE((
            SELECT SUM(t.amount)
            FROM transactions t
            WHERE t.user_id = a.user_id
              AND t.status = 'paid'
              AND t.type = 'transfer'
              AND t.transfer_account_id = a.id
          ), 0)
        ) AS paid_income,
        (
          COALESCE((
            SELECT SUM(t.amount)
            FROM transactions t
            WHERE t.user_id = a.user_id
              AND t.status = 'paid'
              AND t.type IN ('expense', 'transfer')
              AND t.account_id = a.id
          ), 0)
        ) AS paid_expense
      FROM accounts a
      WHERE a.user_id = ?
      ORDER BY a.id ASC
    `)
    .all(userId);

  return rows.map((row) => ({
    ...row,
    status: row.status || 'active',
    note: row.note || null,
    exclude_from_balance: Boolean(row.exclude_from_balance),
    paid_income: Number(row.paid_income) || 0,
    paid_expense: Number(row.paid_expense) || 0,
    current_balance:
      (Number(row.initial_balance) || 0) +
      (Number(row.paid_income) || 0) -
      (Number(row.paid_expense) || 0),
  }));
}

router.get('/', (req, res) => {
  return res.json(getAccountsWithBalance(req.userId));
});

router.post('/', (req, res) => {
  const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
  const type = req.body?.type ? String(req.body.type) : 'checking';
  const initialBalance =
    req.body?.initial_balance !== undefined && req.body?.initial_balance !== ''
      ? Number(req.body.initial_balance)
      : 0;
  const color = typeof req.body?.color === 'string' && req.body.color.trim()
    ? req.body.color.trim()
    : '#3b82f6';
  const excludeFromBalance = req.body?.exclude_from_balance ? 1 : 0;
  const status = req.body?.status ? String(req.body.status).trim() : 'active';
  const note =
    typeof req.body?.note === 'string' && req.body.note.trim()
      ? req.body.note.trim()
      : null;

  if (!name) {
    return res.status(400).json({ error: 'O nome da conta é obrigatório.' });
  }
  if (!VALID_TYPES.has(type)) {
    return res.status(400).json({ error: 'Tipo de conta inválido.' });
  }
  if (!VALID_STATUSES.has(status)) {
    return res.status(400).json({ error: 'Status inválido. Use active ou inactive.' });
  }
  if (!Number.isFinite(initialBalance)) {
    return res.status(400).json({ error: 'Saldo inicial inválido.' });
  }

  const result = db
    .prepare(
      'INSERT INTO accounts (user_id, name, type, initial_balance, color, exclude_from_balance, status, note) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
    )
    .run(req.userId, name, type, initialBalance, color, excludeFromBalance, status, note);

  const created = getAccountsWithBalance(req.userId).find(
    (a) => a.id === Number(result.lastInsertRowid)
  );
  return res.status(201).json(created);
});

router.put('/:id', (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ error: 'ID inválido.' });
  }

  const existing = db
    .prepare('SELECT * FROM accounts WHERE id = ? AND user_id = ?')
    .get(id, req.userId);
  if (!existing) {
    return res.status(404).json({ error: 'Conta não encontrada.' });
  }

  const name = req.body?.name !== undefined ? String(req.body.name).trim() : existing.name;
  if (!name) {
    return res.status(400).json({ error: 'O nome da conta não pode ficar vazio.' });
  }

  const type = req.body?.type !== undefined ? String(req.body.type) : existing.type;
  if (!VALID_TYPES.has(type)) {
    return res.status(400).json({ error: 'Tipo de conta inválido.' });
  }

  const status =
    req.body?.status !== undefined ? String(req.body.status).trim() : (existing.status || 'active');
  if (!VALID_STATUSES.has(status)) {
    return res.status(400).json({ error: 'Status inválido. Use active ou inactive.' });
  }

  const note =
    req.body?.note !== undefined
      ? (req.body.note !== null && String(req.body.note).trim() ? String(req.body.note).trim() : null)
      : (existing.note ?? null);

  const initialBalance =
    req.body?.initial_balance !== undefined && req.body?.initial_balance !== ''
      ? Number(req.body.initial_balance)
      : existing.initial_balance;
  if (!Number.isFinite(initialBalance)) {
    return res.status(400).json({ error: 'Saldo inicial inválido.' });
  }

  const color = req.body?.color !== undefined && String(req.body.color).trim()
    ? String(req.body.color).trim()
    : existing.color;
  const excludeFromBalance =
    req.body?.exclude_from_balance !== undefined
      ? (req.body.exclude_from_balance ? 1 : 0)
      : existing.exclude_from_balance;

  db.prepare(`
    UPDATE accounts
    SET name = ?, type = ?, initial_balance = ?, color = ?, exclude_from_balance = ?, status = ?, note = ?
    WHERE id = ? AND user_id = ?
  `).run(name, type, initialBalance, color, excludeFromBalance, status, note, id, req.userId);

  const updated = getAccountsWithBalance(req.userId).find((a) => a.id === id);
  return res.json(updated);
});

router.delete('/:id', (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ error: 'ID inválido.' });
  }

  const result = db
    .prepare('DELETE FROM accounts WHERE id = ? AND user_id = ?')
    .run(id, req.userId);

  if (result.changes === 0) {
    return res.status(404).json({ error: 'Conta não encontrada.' });
  }

  return res.json({ message: 'Conta excluída com sucesso.', id });
});

module.exports = router;
