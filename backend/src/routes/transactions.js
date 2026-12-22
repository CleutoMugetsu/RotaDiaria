const express = require('express');
const { db, getLocalDateString } = require('../db');
const { deriveCreditCardPeriod } = require('../lib/cardPeriod');

const router = express.Router();

const VALID_TYPES = new Set(['income', 'expense']);
const VALID_STATUSES = new Set(['paid', 'pending']);

const TRANSACTION_SELECT = `
  SELECT
    t.*,
    c.name AS category_name,
    c.color AS category_color,
    c.icon AS category_icon,
    a.name AS account_name,
    a.color AS account_color,
    cc.name AS credit_card_name,
    cc.color AS credit_card_color,
    tk.title AS task_title
  FROM transactions t
  LEFT JOIN categories c ON c.id = t.category_id AND c.user_id = t.user_id
  LEFT JOIN accounts a ON a.id = t.account_id AND a.user_id = t.user_id
  LEFT JOIN credit_cards cc ON cc.id = t.credit_card_id AND cc.user_id = t.user_id
  LEFT JOIN tasks tk ON tk.id = t.task_id AND tk.user_id = t.user_id
`;

function normalizeTransaction(row) {
  if (!row) return null;
  return {
    ...row,
    is_invoice_payment: Boolean(row.is_invoice_payment),
  };
}

function validateReferences(userId, { category_id, account_id, credit_card_id, task_id }) {
  const result = {
    category_id: null,
    account_id: null,
    credit_card_id: null,
    credit_card: null,
    task_id: null,
  };

  if (category_id !== undefined && category_id !== null && category_id !== '') {
    const cid = Number(category_id);
    const row = db
      .prepare('SELECT id FROM categories WHERE id = ? AND user_id = ?')
      .get(cid, userId);
    if (!row) return { error: 'Categoria inválida para este usuário.' };
    result.category_id = row.id;
  }

  if (account_id !== undefined && account_id !== null && account_id !== '') {
    const aid = Number(account_id);
    const row = db
      .prepare('SELECT id FROM accounts WHERE id = ? AND user_id = ?')
      .get(aid, userId);
    if (!row) return { error: 'Conta inválida para este usuário.' };
    result.account_id = row.id;
  }

  if (credit_card_id !== undefined && credit_card_id !== null && credit_card_id !== '') {
    const ccid = Number(credit_card_id);
    const row = db
      .prepare('SELECT id, closing_day, due_day FROM credit_cards WHERE id = ? AND user_id = ?')
      .get(ccid, userId);
    if (!row) return { error: 'Cartão de crédito inválido para este usuário.' };
    result.credit_card_id = row.id;
    result.credit_card = row;
  }

  if (task_id !== undefined && task_id !== null && task_id !== '') {
    const tid = Number(task_id);
    const row = db
      .prepare('SELECT id FROM tasks WHERE id = ? AND user_id = ?')
      .get(tid, userId);
    if (!row) return { error: 'Chamado inválido para este usuário.' };
    result.task_id = row.id;
  }

  return result;
}

router.get('/summary', (req, res) => {
  const month = req.query.month ? String(req.query.month) : getLocalDateString().slice(0, 7);
  if (!/^\d{4}-\d{2}$/.test(month)) {
    return res.status(400).json({ error: 'Formato de mês inválido. Use YYYY-MM.' });
  }

  const uid = req.userId;
  // Exclude internal invoice payment debits so expenses are never double-counted
  const totals = db
    .prepare(`
      SELECT
        COALESCE(SUM(CASE WHEN type = 'income' THEN amount ELSE 0 END), 0) AS income_total,
        COALESCE(SUM(CASE WHEN type = 'income' AND status = 'paid' THEN amount ELSE 0 END), 0) AS income_paid,
        COALESCE(SUM(CASE WHEN type = 'income' AND status = 'pending' THEN amount ELSE 0 END), 0) AS income_pending,
        COALESCE(SUM(CASE WHEN type = 'expense' THEN amount ELSE 0 END), 0) AS expense_total,
        COALESCE(SUM(CASE WHEN type = 'expense' AND status = 'paid' THEN amount ELSE 0 END), 0) AS expense_paid,
        COALESCE(SUM(CASE WHEN type = 'expense' AND status = 'pending' THEN amount ELSE 0 END), 0) AS expense_pending
      FROM transactions
      WHERE user_id = ?
        AND is_invoice_payment = 0
        AND substr(date, 1, 7) = ?
    `)
    .get(uid, month);

  // Include invoice payment debits in real account balances, but ignore accounts marked exclude_from_balance
  const accTotals = db
    .prepare(`
      SELECT
        COALESCE(SUM(a.initial_balance), 0) AS initial_sum,
        COALESCE((
          SELECT SUM(CASE WHEN t.type = 'income' THEN t.amount ELSE -t.amount END)
          FROM transactions t
          INNER JOIN accounts ta ON ta.id = t.account_id AND ta.user_id = t.user_id
          WHERE t.user_id = ?
            AND t.status = 'paid'
            AND ta.exclude_from_balance = 0
        ), 0) AS paid_net
      FROM accounts a
      WHERE a.user_id = ? AND a.exclude_from_balance = 0
    `)
    .get(uid, uid);

  const incomeTotal = Number(totals?.income_total) || 0;
  const incomePaid = Number(totals?.income_paid) || 0;
  const incomePending = Number(totals?.income_pending) || 0;
  const expenseTotal = Number(totals?.expense_total) || 0;
  const expensePaid = Number(totals?.expense_paid) || 0;
  const expensePending = Number(totals?.expense_pending) || 0;

  return res.json({
    month,
    income_total: incomeTotal,
    income_paid: incomePaid,
    income_pending: incomePending,
    expense_total: expenseTotal,
    expense_paid: expensePaid,
    expense_pending: expensePending,
    month_balance: incomePaid - expensePaid,
    projected_balance: incomeTotal - expenseTotal,
    accounts_total_balance: (Number(accTotals?.initial_sum) || 0) + (Number(accTotals?.paid_net) || 0),
  });
});

router.get('/', (req, res) => {
  const {
    month,
    invoice_period,
    date,
    type,
    status,
    category_id,
    account_id,
    credit_card_id,
    task_id,
    search,
  } = req.query;
  const conditions = ['t.user_id = ?'];
  const params = [req.userId];

  if (invoice_period) {
    if (!/^\d{4}-\d{2}$/.test(String(invoice_period))) {
      return res.status(400).json({ error: 'Formato de período de fatura inválido. Use YYYY-MM.' });
    }
    conditions.push('COALESCE(t.invoice_period, substr(t.date, 1, 7)) = ?');
    params.push(String(invoice_period));
  }

  if (month) {
    if (!/^\d{4}-\d{2}$/.test(String(month))) {
      return res.status(400).json({ error: 'Formato de mês inválido. Use YYYY-MM.' });
    }
    if (credit_card_id) {
      conditions.push('COALESCE(t.invoice_period, substr(t.date, 1, 7)) = ?');
    } else {
      conditions.push('substr(t.date, 1, 7) = ?');
    }
    params.push(String(month));
  }

  if (date) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date))) {
      return res.status(400).json({ error: 'Formato de data inválido. Use YYYY-MM-DD.' });
    }
    conditions.push('substr(t.date, 1, 10) = ?');
    params.push(String(date));
  }

  if (type) {
    if (!VALID_TYPES.has(String(type))) {
      return res.status(400).json({ error: 'Tipo inválido. Use income ou expense.' });
    }
    conditions.push('t.type = ?');
    params.push(String(type));
  }

  if (status) {
    if (!VALID_STATUSES.has(String(status))) {
      return res.status(400).json({ error: 'Status inválido. Use paid ou pending.' });
    }
    conditions.push('t.status = ?');
    params.push(String(status));
  }

  if (category_id) {
    conditions.push('t.category_id = ?');
    params.push(Number(category_id));
  }

  if (account_id) {
    conditions.push('t.account_id = ?');
    params.push(Number(account_id));
  }

  if (credit_card_id) {
    conditions.push('t.credit_card_id = ?');
    params.push(Number(credit_card_id));
  }

  if (task_id) {
    conditions.push('t.task_id = ?');
    params.push(Number(task_id));
  }

  if (search && String(search).trim()) {
    conditions.push('t.description LIKE ?');
    params.push(`%${String(search).trim()}%`);
  }

  const sql = `
    ${TRANSACTION_SELECT}
    WHERE ${conditions.join(' AND ')}
    ORDER BY t.date DESC, t.id DESC
  `;

  const rows = db.prepare(sql).all(...params);
  return res.json(rows.map(normalizeTransaction));
});

router.post('/', (req, res) => {
  const description = typeof req.body?.description === 'string' ? req.body.description.trim() : '';
  const amount = Number(req.body?.amount);
  const type = req.body?.type ? String(req.body.type) : '';
  const date = req.body?.date ? String(req.body.date).trim() : getLocalDateString();
  const status = req.body?.status ? String(req.body.status) : 'pending';

  if (!description) {
    return res.status(400).json({ error: 'A descrição é obrigatória.' });
  }
  if (!Number.isFinite(amount) || amount < 0) {
    return res.status(400).json({ error: 'Valor inválido.' });
  }
  if (!VALID_TYPES.has(type)) {
    return res.status(400).json({ error: 'Tipo inválido. Use income ou expense.' });
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return res.status(400).json({ error: 'Data inválida. Use YYYY-MM-DD.' });
  }
  if (!VALID_STATUSES.has(status)) {
    return res.status(400).json({ error: 'Status inválido. Use paid ou pending.' });
  }

  const refs = validateReferences(req.userId, req.body || {});
  if (refs.error) {
    return res.status(400).json({ error: refs.error });
  }

  const invoicePeriod = refs.credit_card
    ? deriveCreditCardPeriod(date, refs.credit_card.closing_day, refs.credit_card.due_day)
    : null;

  const result = db
    .prepare(`
      INSERT INTO transactions (
        user_id, description, amount, type, category_id, date, status,
        account_id, credit_card_id, task_id, invoice_period, is_invoice_payment
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)
    `)
    .run(
      req.userId,
      description,
      amount,
      type,
      refs.category_id,
      date,
      status,
      refs.account_id,
      refs.credit_card_id,
      refs.task_id,
      invoicePeriod
    );

  const created = db
    .prepare(`${TRANSACTION_SELECT} WHERE t.id = ? AND t.user_id = ?`)
    .get(result.lastInsertRowid, req.userId);

  return res.status(201).json(normalizeTransaction(created));
});

router.put('/:id', (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ error: 'ID inválido.' });
  }

  const existing = db
    .prepare('SELECT * FROM transactions WHERE id = ? AND user_id = ?')
    .get(id, req.userId);
  if (!existing) {
    return res.status(404).json({ error: 'Lançamento não encontrado.' });
  }

  const description = req.body?.description !== undefined
    ? String(req.body.description).trim()
    : existing.description;
  if (!description) {
    return res.status(400).json({ error: 'A descrição não pode ficar vazia.' });
  }

  const amount = req.body?.amount !== undefined ? Number(req.body.amount) : existing.amount;
  if (!Number.isFinite(amount) || amount < 0) {
    return res.status(400).json({ error: 'Valor inválido.' });
  }

  const type = req.body?.type !== undefined ? String(req.body.type) : existing.type;
  if (!VALID_TYPES.has(type)) {
    return res.status(400).json({ error: 'Tipo inválido. Use income ou expense.' });
  }

  const date = req.body?.date !== undefined ? String(req.body.date).trim() : existing.date;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return res.status(400).json({ error: 'Data inválida. Use YYYY-MM-DD.' });
  }

  const status = req.body?.status !== undefined ? String(req.body.status) : existing.status;
  if (!VALID_STATUSES.has(status)) {
    return res.status(400).json({ error: 'Status inválido. Use paid ou pending.' });
  }

  const refs = validateReferences(req.userId, {
    category_id: req.body?.category_id !== undefined ? req.body.category_id : existing.category_id,
    account_id: req.body?.account_id !== undefined ? req.body.account_id : existing.account_id,
    credit_card_id:
      req.body?.credit_card_id !== undefined ? req.body.credit_card_id : existing.credit_card_id,
    task_id: req.body?.task_id !== undefined ? req.body.task_id : existing.task_id,
  });
  if (refs.error) {
    return res.status(400).json({ error: refs.error });
  }

  const invoicePeriod = existing.is_invoice_payment
    ? existing.invoice_period
    : refs.credit_card
    ? deriveCreditCardPeriod(date, refs.credit_card.closing_day, refs.credit_card.due_day)
    : null;

  db.prepare(`
    UPDATE transactions
    SET description = ?,
        amount = ?,
        type = ?,
        category_id = ?,
        date = ?,
        status = ?,
        account_id = ?,
        credit_card_id = ?,
        task_id = ?,
        invoice_period = ?,
        updated_at = datetime('now')
    WHERE id = ? AND user_id = ?
  `).run(
    description,
    amount,
    type,
    refs.category_id,
    date,
    status,
    refs.account_id,
    refs.credit_card_id,
    refs.task_id,
    invoicePeriod,
    id,
    req.userId
  );

  const updated = db
    .prepare(`${TRANSACTION_SELECT} WHERE t.id = ? AND t.user_id = ?`)
    .get(id, req.userId);

  return res.json(normalizeTransaction(updated));
});

router.patch('/:id/status', (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ error: 'ID inválido.' });
  }

  const existing = db
    .prepare('SELECT * FROM transactions WHERE id = ? AND user_id = ?')
    .get(id, req.userId);
  if (!existing) {
    return res.status(404).json({ error: 'Lançamento não encontrado.' });
  }

  let nextStatus;
  if (req.body?.status !== undefined) {
    nextStatus = String(req.body.status);
    if (!VALID_STATUSES.has(nextStatus)) {
      return res.status(400).json({ error: 'Status inválido. Use paid ou pending.' });
    }
  } else {
    nextStatus = existing.status === 'paid' ? 'pending' : 'paid';
  }

  db.prepare(`
    UPDATE transactions
    SET status = ?, updated_at = datetime('now')
    WHERE id = ? AND user_id = ?
  `).run(nextStatus, id, req.userId);

  const updated = db
    .prepare(`${TRANSACTION_SELECT} WHERE t.id = ? AND t.user_id = ?`)
    .get(id, req.userId);

  return res.json(normalizeTransaction(updated));
});

router.delete('/:id', (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ error: 'ID inválido.' });
  }

  const result = db
    .prepare('DELETE FROM transactions WHERE id = ? AND user_id = ?')
    .run(id, req.userId);

  if (result.changes === 0) {
    return res.status(404).json({ error: 'Lançamento não encontrado.' });
  }

  return res.json({ message: 'Lançamento excluído com sucesso.', id });
});

module.exports = router;
