const express = require('express');
const { db, getLocalDateString } = require('../db');

const router = express.Router();

const PERIOD_REGEX = /^\d{4}-\d{2}$/;
const VALID_CARD_STATUSES = new Set(['active', 'inactive']);

function validateUserAccount(userId, rawAccountId) {
  if (rawAccountId === undefined || rawAccountId === null || rawAccountId === '') {
    return { account_id: null };
  }
  const aid = Number(rawAccountId);
  if (!Number.isInteger(aid) || aid <= 0) {
    return { error: 'Conta vinculada inválida.' };
  }
  const acc = db.prepare('SELECT id FROM accounts WHERE id = ? AND user_id = ?').get(aid, userId);
  if (!acc) {
    return { notFound: true, error: 'Conta vinculada não encontrada.' };
  }
  return { account_id: acc.id };
}

function formatPeriodLabel(period) {
  const [y, m] = String(period).split('-');
  return `${m}/${y}`;
}

function getCardInvoiceTotal(userId, cardId, period) {
  const row = db
    .prepare(`
      SELECT
        COALESCE(SUM(CASE WHEN t.type = 'expense' THEN t.amount ELSE -t.amount END), 0) AS total
      FROM transactions t
      WHERE t.user_id = ?
        AND t.credit_card_id = ?
        AND t.is_invoice_payment = 0
        AND COALESCE(t.invoice_period, substr(t.date, 1, 7)) = ?
    `)
    .get(userId, cardId, period);
  return Number(row?.total) || 0;
}

function getCardsWithMetrics(userId, month) {
  const rows = db
    .prepare(`
      SELECT
        c.*,
        a.name AS account_name,
        ci.id AS invoice_id,
        COALESCE(ci.status, 'pending') AS invoice_status,
        ci.paid_account_id AS paid_account_id,
        ci.paid_at AS paid_at,
        COALESCE((
          SELECT SUM(CASE WHEN t.type = 'expense' THEN t.amount ELSE -t.amount END)
          FROM transactions t
          WHERE t.credit_card_id = c.id
            AND t.user_id = c.user_id
            AND t.is_invoice_payment = 0
            AND COALESCE(t.invoice_period, substr(t.date, 1, 7)) = ?
        ), 0) AS current_invoice,
        COALESCE((
          SELECT SUM(CASE WHEN t.type = 'expense' THEN t.amount ELSE -t.amount END)
          FROM transactions t
          LEFT JOIN card_invoices inv
            ON inv.user_id = t.user_id
            AND inv.credit_card_id = t.credit_card_id
            AND inv.period = COALESCE(t.invoice_period, substr(t.date, 1, 7))
          WHERE t.credit_card_id = c.id
            AND t.user_id = c.user_id
            AND t.is_invoice_payment = 0
            AND (inv.status IS NULL OR inv.status != 'paid')
        ), 0) AS used_limit
      FROM credit_cards c
      LEFT JOIN accounts a
        ON a.id = c.account_id AND a.user_id = c.user_id
      LEFT JOIN card_invoices ci
        ON ci.user_id = c.user_id AND ci.credit_card_id = c.id AND ci.period = ?
      WHERE c.user_id = ?
      ORDER BY c.id ASC
    `)
    .all(month, month, userId);

  return rows.map((row) => {
    const limitAmount = Number(row.limit_amount) || 0;
    const currentInvoice = Math.max(0, Number(row.current_invoice) || 0);
    const usedLimit = Math.max(0, Number(row.used_limit) || 0);
    return {
      ...row,
      status: row.status || 'active',
      brand: row.brand || 'Mastercard',
      note: row.note || null,
      account_id: row.account_id ?? null,
      account_name: row.account_name || null,
      limit_amount: limitAmount,
      current_invoice: currentInvoice,
      used_limit: usedLimit,
      available_limit: limitAmount - usedLimit,
      invoice_id: row.invoice_id ?? null,
      invoice_status: row.invoice_status || 'pending',
      paid_account_id: row.paid_account_id ?? null,
      paid_at: row.paid_at ?? null,
      month,
    };
  });
}

router.get('/', (req, res) => {
  const month = req.query.month ? String(req.query.month) : getLocalDateString().slice(0, 7);
  if (!PERIOD_REGEX.test(month)) {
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
  const status = req.body?.status ? String(req.body.status).trim() : 'active';
  const brand =
    typeof req.body?.brand === 'string' && req.body.brand.trim()
      ? req.body.brand.trim()
      : 'Mastercard';
  const note =
    typeof req.body?.note === 'string' && req.body.note.trim()
      ? req.body.note.trim()
      : null;

  if (!name) {
    return res.status(400).json({ error: 'O nome do cartão é obrigatório.' });
  }
  if (!VALID_CARD_STATUSES.has(status)) {
    return res.status(400).json({ error: 'Status inválido. Use active ou inactive.' });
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

  const accCheck = validateUserAccount(req.userId, req.body?.account_id);
  if (accCheck.error) {
    return res.status(accCheck.notFound ? 404 : 400).json({ error: accCheck.error });
  }

  const result = db
    .prepare(`
      INSERT INTO credit_cards (user_id, name, limit_amount, closing_day, due_day, color, status, brand, note, account_id)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `)
    .run(
      req.userId,
      name,
      limitAmount,
      closingDay,
      dueDay,
      color,
      status,
      brand,
      note,
      accCheck.account_id
    );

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
  const status =
    req.body?.status !== undefined ? String(req.body.status).trim() : (existing.status || 'active');
  if (!VALID_CARD_STATUSES.has(status)) {
    return res.status(400).json({ error: 'Status inválido. Use active ou inactive.' });
  }
  const brand =
    req.body?.brand !== undefined && String(req.body.brand).trim()
      ? String(req.body.brand).trim()
      : (existing.brand || 'Mastercard');
  const note =
    req.body?.note !== undefined
      ? (req.body.note !== null && String(req.body.note).trim() ? String(req.body.note).trim() : null)
      : (existing.note ?? null);

  let nextAccountId = existing.account_id ?? null;
  if (req.body?.account_id !== undefined) {
    const accCheck = validateUserAccount(req.userId, req.body.account_id);
    if (accCheck.error) {
      return res.status(accCheck.notFound ? 404 : 400).json({ error: accCheck.error });
    }
    nextAccountId = accCheck.account_id;
  }

  db.prepare(`
    UPDATE credit_cards
    SET name = ?, limit_amount = ?, closing_day = ?, due_day = ?, color = ?, status = ?, brand = ?, note = ?, account_id = ?
    WHERE id = ? AND user_id = ?
  `).run(name, limitAmount, closingDay, dueDay, color, status, brand, note, nextAccountId, id, req.userId);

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

// Get invoice details + transactions for a period
router.get('/:id/invoices/:period', (req, res) => {
  const cardId = Number(req.params.id);
  const period = String(req.params.period);

  if (!Number.isInteger(cardId) || cardId <= 0) {
    return res.status(400).json({ error: 'ID de cartão inválido.' });
  }
  if (!PERIOD_REGEX.test(period)) {
    return res.status(400).json({ error: 'Período inválido. Use YYYY-MM.' });
  }

  const card = db
    .prepare('SELECT * FROM credit_cards WHERE id = ? AND user_id = ?')
    .get(cardId, req.userId);
  if (!card) {
    return res.status(404).json({ error: 'Cartão não encontrado.' });
  }

  const invoice = db
    .prepare(`
      SELECT ci.*, a.name AS paid_account_name
      FROM card_invoices ci
      LEFT JOIN accounts a ON a.id = ci.paid_account_id AND a.user_id = ci.user_id
      WHERE ci.user_id = ? AND ci.credit_card_id = ? AND ci.period = ?
    `)
    .get(req.userId, cardId, period);

  const items = db
    .prepare(`
      SELECT
        t.*,
        c.name AS category_name,
        c.color AS category_color,
        c.icon AS category_icon
      FROM transactions t
      LEFT JOIN categories c ON c.id = t.category_id AND c.user_id = t.user_id
      WHERE t.user_id = ?
        AND t.credit_card_id = ?
        AND t.is_invoice_payment = 0
        AND COALESCE(t.invoice_period, substr(t.date, 1, 7)) = ?
      ORDER BY t.date DESC, t.id DESC
    `)
    .all(req.userId, cardId, period);

  const total = Math.max(0, getCardInvoiceTotal(req.userId, cardId, period));

  return res.json({
    card,
    period,
    total,
    invoice: invoice || {
      id: null,
      credit_card_id: cardId,
      period,
      status: 'pending',
      paid_account_id: null,
      paid_account_name: null,
      paid_at: null,
    },
    transactions: items,
  });
});

// Pay invoice (1-click debit from chosen account without double-counting expenses)
router.post('/:id/invoices/:period/pay', (req, res) => {
  const cardId = Number(req.params.id);
  const period = String(req.params.period);
  const accountId = Number(req.body?.account_id);
  const paidAt = req.body?.paid_at ? String(req.body.paid_at).trim() : getLocalDateString();

  if (!Number.isInteger(cardId) || cardId <= 0) {
    return res.status(400).json({ error: 'ID de cartão inválido.' });
  }
  if (!PERIOD_REGEX.test(period)) {
    return res.status(400).json({ error: 'Período inválido. Use YYYY-MM.' });
  }
  if (!Number.isInteger(accountId) || accountId <= 0) {
    return res.status(400).json({ error: 'Selecione a conta para debitar o pagamento da fatura.' });
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(paidAt)) {
    return res.status(400).json({ error: 'Data de pagamento inválida. Use YYYY-MM-DD.' });
  }

  const card = db
    .prepare('SELECT * FROM credit_cards WHERE id = ? AND user_id = ?')
    .get(cardId, req.userId);
  if (!card) {
    return res.status(404).json({ error: 'Cartão não encontrado.' });
  }

  const account = db
    .prepare('SELECT * FROM accounts WHERE id = ? AND user_id = ?')
    .get(accountId, req.userId);
  if (!account) {
    return res.status(400).json({ error: 'Conta inválida para este usuário.' });
  }

  const existingInvoice = db
    .prepare(
      'SELECT * FROM card_invoices WHERE user_id = ? AND credit_card_id = ? AND period = ?'
    )
    .get(req.userId, cardId, period);
  if (existingInvoice && existingInvoice.status === 'paid') {
    return res.status(400).json({ error: 'Esta fatura já está paga.' });
  }

  const invoiceTotal = getCardInvoiceTotal(req.userId, cardId, period);
  if (invoiceTotal <= 0) {
    return res.status(400).json({ error: 'Não há valor em aberto nesta fatura para pagar.' });
  }

  const payTx = db.transaction(() => {
    db.prepare(`
      INSERT INTO card_invoices (user_id, credit_card_id, period, status, paid_account_id, paid_at)
      VALUES (?, ?, ?, 'paid', ?, ?)
      ON CONFLICT(user_id, credit_card_id, period)
      DO UPDATE SET
        status = 'paid',
        paid_account_id = excluded.paid_account_id,
        paid_at = excluded.paid_at,
        updated_at = datetime('now')
    `).run(req.userId, cardId, period, accountId, paidAt);

    const invoice = db
      .prepare(
        'SELECT * FROM card_invoices WHERE user_id = ? AND credit_card_id = ? AND period = ?'
      )
      .get(req.userId, cardId, period);

    // Mark card transactions in this period as paid
    db.prepare(`
      UPDATE transactions
      SET status = 'paid', invoice_id = ?, updated_at = datetime('now')
      WHERE user_id = ?
        AND credit_card_id = ?
        AND is_invoice_payment = 0
        AND COALESCE(invoice_period, substr(date, 1, 7)) = ?
    `).run(invoice.id, req.userId, cardId, period);

    // Create internal debit transaction (excluded from expense summaries to prevent double counting)
    const txRes = db.prepare(`
      INSERT INTO transactions (
        user_id, description, amount, type, category_id, date, status,
        account_id, credit_card_id, task_id, invoice_period, is_invoice_payment, invoice_id
      )
      VALUES (?, ?, ?, 'expense', NULL, ?, 'paid', ?, NULL, NULL, ?, 1, ?)
    `).run(
      req.userId,
      `Pagamento fatura ${card.name} (${formatPeriodLabel(period)})`,
      invoiceTotal,
      paidAt,
      accountId,
      period,
      invoice.id
    );

    const paymentTransaction = db
      .prepare('SELECT * FROM transactions WHERE id = ? AND user_id = ?')
      .get(txRes.lastInsertRowid, req.userId);

    return { invoice, paymentTransaction };
  });

  const { invoice, paymentTransaction } = payTx();
  const updatedCard = getCardsWithMetrics(req.userId, period).find((c) => c.id === cardId);

  return res.json({
    card: updatedCard,
    invoice,
    payment_transaction: {
      ...paymentTransaction,
      is_invoice_payment: Boolean(paymentTransaction.is_invoice_payment),
    },
  });
});

// Reopen a paid invoice (undo debit and restore card limit)
router.post('/:id/invoices/:period/reopen', (req, res) => {
  const cardId = Number(req.params.id);
  const period = String(req.params.period);

  if (!Number.isInteger(cardId) || cardId <= 0) {
    return res.status(400).json({ error: 'ID de cartão inválido.' });
  }
  if (!PERIOD_REGEX.test(period)) {
    return res.status(400).json({ error: 'Período inválido. Use YYYY-MM.' });
  }

  const card = db
    .prepare('SELECT * FROM credit_cards WHERE id = ? AND user_id = ?')
    .get(cardId, req.userId);
  if (!card) {
    return res.status(404).json({ error: 'Cartão não encontrado.' });
  }

  const invoice = db
    .prepare(
      'SELECT * FROM card_invoices WHERE user_id = ? AND credit_card_id = ? AND period = ?'
    )
    .get(req.userId, cardId, period);
  if (!invoice || invoice.status !== 'paid') {
    return res.status(400).json({ error: 'Esta fatura não está marcada como paga.' });
  }

  const reopenTx = db.transaction(() => {
    db.prepare(`
      DELETE FROM transactions
      WHERE user_id = ? AND invoice_id = ? AND is_invoice_payment = 1
    `).run(req.userId, invoice.id);

    db.prepare(`
      UPDATE transactions
      SET status = 'pending', updated_at = datetime('now')
      WHERE user_id = ?
        AND credit_card_id = ?
        AND is_invoice_payment = 0
        AND COALESCE(invoice_period, substr(date, 1, 7)) = ?
    `).run(req.userId, cardId, period);

    db.prepare(`
      UPDATE card_invoices
      SET status = 'pending', paid_account_id = NULL, paid_at = NULL, updated_at = datetime('now')
      WHERE id = ? AND user_id = ?
    `).run(invoice.id, req.userId);

    return db
      .prepare('SELECT * FROM card_invoices WHERE id = ? AND user_id = ?')
      .get(invoice.id, req.userId);
  });

  const updatedInvoice = reopenTx();
  const updatedCard = getCardsWithMetrics(req.userId, period).find((c) => c.id === cardId);

  return res.json({
    card: updatedCard,
    invoice: updatedInvoice,
  });
});

module.exports = router;
