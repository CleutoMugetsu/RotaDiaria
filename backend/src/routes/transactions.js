const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const express = require('express');
const { db, getLocalDateString } = require('../db');
const { deriveCreditCardPeriod } = require('../lib/cardPeriod');
const {
  generateInstallmentOccurrences,
  generateRecurrenceOccurrences,
} = require('../lib/recurrence');

const router = express.Router();

const VALID_TYPES = new Set(['income', 'expense', 'transfer']);
const VALID_STATUSES = new Set(['paid', 'pending']);
const VALID_CONDITIONS = new Set(['spot', 'installment', 'recurring']);
const VALID_FREQUENCIES = new Set(['daily', 'weekly', 'monthly', 'custom_days']);
const VALID_PAYMENT_METHODS = new Set([
  'credit_card',
  'pix',
  'bank_transfer',
  'debit',
  'cash',
  'boleto',
]);

const TRANSACTION_SELECT = `
  SELECT
    t.*,
    c.name AS category_name,
    c.color AS category_color,
    c.icon AS category_icon,
    a.name AS account_name,
    a.color AS account_color,
    ta.name AS transfer_account_name,
    ta.color AS transfer_account_color,
    cc.name AS credit_card_name,
    cc.color AS credit_card_color,
    tk.title AS task_title
  FROM transactions t
  LEFT JOIN categories c ON c.id = t.category_id AND c.user_id = t.user_id
  LEFT JOIN accounts a ON a.id = t.account_id AND a.user_id = t.user_id
  LEFT JOIN accounts ta ON ta.id = t.transfer_account_id AND ta.user_id = t.user_id
  LEFT JOIN credit_cards cc ON cc.id = t.credit_card_id AND cc.user_id = t.user_id
  LEFT JOIN tasks tk ON tk.id = t.task_id AND tk.user_id = t.user_id
`;

const PAYMENT_METHOD_LABELS = {
  credit_card: 'Cartão de Crédito',
  pix: 'Pix',
  bank_transfer: 'Transf. bancária',
  debit: 'Débito',
  cash: 'Dinheiro',
  boleto: 'Boleto',
};

const CONDITION_LABELS = {
  spot: 'À vista',
  installment: 'Parcelado',
  recurring: 'Recorrente',
};

const TYPE_LABELS = {
  income: 'Receita',
  expense: 'Despesa',
  transfer: 'Transferência',
};

function normalizeTransaction(row) {
  if (!row) return null;
  return {
    ...row,
    condition: row.condition || 'spot',
    is_invoice_payment: Boolean(row.is_invoice_payment),
  };
}

function validateReferences(
  userId,
  { category_id, account_id, transfer_account_id, credit_card_id, task_id }
) {
  const result = {
    category_id: null,
    account_id: null,
    transfer_account_id: null,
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

  if (
    transfer_account_id !== undefined &&
    transfer_account_id !== null &&
    transfer_account_id !== ''
  ) {
    const taid = Number(transfer_account_id);
    const row = db
      .prepare('SELECT id FROM accounts WHERE id = ? AND user_id = ?')
      .get(taid, userId);
    if (!row) return { error: 'Conta de destino inválida para este usuário.' };
    result.transfer_account_id = row.id;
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

function buildTransactionFilters(userId, query) {
  const {
    month,
    invoice_period,
    date,
    type,
    status,
    condition,
    payment_method,
    category_id,
    account_id,
    credit_card_id,
    task_id,
    search,
  } = query;

  const conditions = ['t.user_id = ?'];
  const params = [userId];

  if (invoice_period) {
    if (!/^\d{4}-\d{2}$/.test(String(invoice_period))) {
      return { error: 'Formato de período de fatura inválido. Use YYYY-MM.' };
    }
    conditions.push('COALESCE(t.invoice_period, substr(t.date, 1, 7)) = ?');
    params.push(String(invoice_period));
  }

  if (month) {
    if (!/^\d{4}-\d{2}$/.test(String(month))) {
      return { error: 'Formato de mês inválido. Use YYYY-MM.' };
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
      return { error: 'Formato de data inválido. Use YYYY-MM-DD.' };
    }
    conditions.push('substr(t.date, 1, 10) = ?');
    params.push(String(date));
  }

  if (type) {
    if (!VALID_TYPES.has(String(type))) {
      return { error: 'Tipo inválido. Use income, expense ou transfer.' };
    }
    conditions.push('t.type = ?');
    params.push(String(type));
  }

  if (status) {
    if (!VALID_STATUSES.has(String(status))) {
      return { error: 'Status inválido. Use paid ou pending.' };
    }
    conditions.push('t.status = ?');
    params.push(String(status));
  }

  if (condition) {
    if (!VALID_CONDITIONS.has(String(condition))) {
      return { error: 'Condição inválida. Use spot, installment ou recurring.' };
    }
    conditions.push('t.condition = ?');
    params.push(String(condition));
  }

  if (payment_method) {
    if (!VALID_PAYMENT_METHODS.has(String(payment_method))) {
      return { error: 'Forma de pagamento inválida.' };
    }
    conditions.push('t.payment_method = ?');
    params.push(String(payment_method));
  }

  if (category_id) {
    conditions.push('t.category_id = ?');
    params.push(Number(category_id));
  }

  if (account_id) {
    conditions.push('(t.account_id = ? OR t.transfer_account_id = ?)');
    params.push(Number(account_id), Number(account_id));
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

  return { whereSql: conditions.join(' AND '), params };
}

function escapeCsvCell(value) {
  const str = String(value ?? '');
  if (str.includes(';') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function parseIdsArray(raw) {
  if (!Array.isArray(raw) || raw.length === 0) return null;
  const ids = [...new Set(raw.map(Number).filter((n) => Number.isInteger(n) && n > 0))];
  return ids.length > 0 ? ids : null;
}

// Summary (transfers & invoice payments excluded from income/expense totals)
router.get('/summary', (req, res) => {
  const month = req.query.month ? String(req.query.month) : getLocalDateString().slice(0, 7);
  if (!/^\d{4}-\d{2}$/.test(month)) {
    return res.status(400).json({ error: 'Formato de mês inválido. Use YYYY-MM.' });
  }

  const uid = req.userId;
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
        ), 0)
        +
        COALESCE((
          SELECT SUM(t.amount)
          FROM transactions t
          INNER JOIN accounts td ON td.id = t.transfer_account_id AND td.user_id = t.user_id
          WHERE t.user_id = ?
            AND t.status = 'paid'
            AND t.type = 'transfer'
            AND td.exclude_from_balance = 0
        ), 0) AS paid_net
      FROM accounts a
      WHERE a.user_id = ? AND a.exclude_from_balance = 0
    `)
    .get(uid, uid, uid);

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

// Export CSV (respects active filters and user_id)
router.get('/export-csv', (req, res) => {
  const filters = buildTransactionFilters(req.userId, req.query);
  if (filters.error) {
    return res.status(400).json({ error: filters.error });
  }

  const rows = db
    .prepare(`
      ${TRANSACTION_SELECT}
      WHERE ${filters.whereSql}
      ORDER BY t.date DESC, t.id DESC
    `)
    .all(...filters.params);

  const header = [
    'Data',
    'Descricao',
    'Tipo',
    'Valor',
    'Condicao',
    'Parcela',
    'FormaPagamento',
    'Categoria',
    'ContaCartao',
    'Status',
  ].join(';');

  const lines = rows.map((row) => {
    const installmentLabel =
      row.installment_number && row.installment_total
        ? `${row.installment_number} de ${row.installment_total}`
        : '';
    const sourceLabel =
      row.type === 'transfer'
        ? `${row.account_name || 'Origem'} -> ${row.transfer_account_name || 'Destino'}`
        : row.credit_card_name
        ? `Cartão: ${row.credit_card_name}`
        : row.account_name || '';
    const amountFormatted = Number(row.amount || 0).toFixed(2).replace('.', ',');

    return [
      row.date,
      row.description,
      TYPE_LABELS[row.type] || row.type,
      amountFormatted,
      CONDITION_LABELS[row.condition] || row.condition || 'À vista',
      installmentLabel,
      PAYMENT_METHOD_LABELS[row.payment_method] || row.payment_method || '',
      row.category_name || '',
      sourceLabel,
      row.status === 'paid' ? 'Pago' : 'Pendente',
    ]
      .map(escapeCsvCell)
      .join(';');
  });

  const csvContent = `\uFEFF${[header, ...lines].join('\r\n')}`;
  const suffix = req.query.month ? String(req.query.month) : 'todos';
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="rotina-lancamentos-${suffix}.csv"`);
  return res.send(csvContent);
});

// Batch status update
router.post('/batch-status', (req, res) => {
  const ids = parseIdsArray(req.body?.ids);
  const status = req.body?.status ? String(req.body.status) : '';

  if (!ids) {
    return res.status(400).json({ error: 'Selecione ao menos um lançamento.' });
  }
  if (!VALID_STATUSES.has(status)) {
    return res.status(400).json({ error: 'Status inválido. Use paid ou pending.' });
  }

  const updateStmt = db.prepare(`
    UPDATE transactions
    SET status = ?, updated_at = datetime('now')
    WHERE id = ? AND user_id = ?
  `);

  const batchTx = db.transaction(() => {
    let updated = 0;
    for (const id of ids) {
      updated += updateStmt.run(status, id, req.userId).changes;
    }
    return updated;
  });

  const updated = batchTx();
  return res.json({ updated, status });
});

// Batch delete
router.post('/batch-delete', (req, res) => {
  const ids = parseIdsArray(req.body?.ids);
  if (!ids) {
    return res.status(400).json({ error: 'Selecione ao menos um lançamento.' });
  }

  const deleteStmt = db.prepare('DELETE FROM transactions WHERE id = ? AND user_id = ?');
  const batchTx = db.transaction(() => {
    let deleted = 0;
    for (const id of ids) {
      deleted += deleteStmt.run(id, req.userId).changes;
    }
    return deleted;
  });

  const deleted = batchTx();
  return res.json({ deleted });
});

// List transactions
router.get('/', (req, res) => {
  const filters = buildTransactionFilters(req.userId, req.query);
  if (filters.error) {
    return res.status(400).json({ error: filters.error });
  }

  const sql = `
    ${TRANSACTION_SELECT}
    WHERE ${filters.whereSql}
    ORDER BY t.date DESC, t.id DESC
  `;

  const rows = db.prepare(sql).all(...filters.params);
  return res.json(rows.map(normalizeTransaction));
});

// Create transaction (spot, installment, recurring, or transfer)
router.post('/', (req, res) => {
  const description = typeof req.body?.description === 'string' ? req.body.description.trim() : '';
  const rawAmount = Number(req.body?.amount);
  const type = req.body?.type ? String(req.body.type) : '';
  const date = req.body?.date ? String(req.body.date).trim() : getLocalDateString();
  const status = req.body?.status ? String(req.body.status) : 'pending';
  const condition = req.body?.condition ? String(req.body.condition) : 'spot';
  const paymentMethod = req.body?.payment_method ? String(req.body.payment_method) : null;

  if (!description) {
    return res.status(400).json({ error: 'A descrição é obrigatória.' });
  }
  if (!Number.isFinite(rawAmount) || rawAmount < 0) {
    return res.status(400).json({ error: 'Valor inválido.' });
  }
  if (!VALID_TYPES.has(type)) {
    return res.status(400).json({ error: 'Tipo inválido. Use income, expense ou transfer.' });
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return res.status(400).json({ error: 'Data inválida. Use YYYY-MM-DD.' });
  }
  if (!VALID_STATUSES.has(status)) {
    return res.status(400).json({ error: 'Status inválido. Use paid ou pending.' });
  }
  if (!VALID_CONDITIONS.has(condition)) {
    return res.status(400).json({ error: 'Condição inválida. Use spot, installment ou recurring.' });
  }
  if (paymentMethod && !VALID_PAYMENT_METHODS.has(paymentMethod)) {
    return res.status(400).json({ error: 'Forma de pagamento inválida.' });
  }

  const refs = validateReferences(req.userId, req.body || {});
  if (refs.error) {
    return res.status(400).json({ error: refs.error });
  }

  if (type === 'transfer') {
    if (!refs.account_id || !refs.transfer_account_id) {
      return res.status(400).json({
        error: 'Selecione a conta de origem e a conta de destino para a transferência.',
      });
    }
    if (refs.account_id === refs.transfer_account_id) {
      return res.status(400).json({
        error: 'A conta de destino deve ser diferente da conta de origem.',
      });
    }
    if (refs.credit_card_id) {
      return res.status(400).json({
        error: 'Transferências não podem ser vinculadas a cartão de crédito.',
      });
    }
  }

  const effectivePaymentMethod =
    paymentMethod ||
    (refs.credit_card_id ? 'credit_card' : type === 'transfer' ? 'bank_transfer' : null);

  const insertStmt = db.prepare(`
    INSERT INTO transactions (
      user_id, description, amount, type, category_id, date, status,
      account_id, transfer_account_id, credit_card_id, task_id,
      invoice_period, is_invoice_payment, condition, payment_method,
      installment_group_id, installment_number, installment_total,
      recurrence_group_id, recurrence_frequency
    )
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?)
  `);

  // Case 1: Installment
  if (condition === 'installment') {
    const installmentTotal = Number(req.body?.installment_total);
    if (!Number.isInteger(installmentTotal) || installmentTotal < 2 || installmentTotal > 120) {
      return res.status(400).json({
        error: 'Número de parcelas deve estar entre 2 e 120.',
      });
    }

    const amountMode = req.body?.amount_mode === 'total' ? 'total' : 'installment';
    const perInstallment =
      amountMode === 'total'
        ? Math.round((rawAmount / installmentTotal) * 100) / 100
        : rawAmount;

    const groupId = crypto.randomUUID();
    const occurrences = generateInstallmentOccurrences({
      startDate: date,
      totalInstallments: installmentTotal,
      cardInfo: refs.credit_card,
    });

    const createInstallmentsTx = db.transaction(() => {
      let firstId = null;
      for (let i = 0; i < occurrences.length; i += 1) {
        const occ = occurrences[i];
        // Adjust rounding remainder on the last installment when dividing total amount
        let amountToSave = perInstallment;
        if (amountMode === 'total' && i === occurrences.length - 1) {
          const prevSum = perInstallment * (occurrences.length - 1);
          amountToSave = Math.max(0, Math.round((rawAmount - prevSum) * 100) / 100);
        }

        const rowStatus = i === 0 ? status : 'pending';
        const resInsert = insertStmt.run(
          req.userId,
          description,
          amountToSave,
          type,
          refs.category_id,
          occ.date,
          rowStatus,
          type === 'transfer' ? refs.account_id : refs.credit_card_id ? null : refs.account_id,
          type === 'transfer' ? refs.transfer_account_id : null,
          type === 'transfer' ? null : refs.credit_card_id,
          refs.task_id,
          occ.invoice_period,
          'installment',
          effectivePaymentMethod,
          groupId,
          occ.installment_number,
          occ.installment_total,
          null,
          null
        );
        if (i === 0) firstId = Number(resInsert.lastInsertRowid);
      }
      return firstId;
    });

    const firstId = createInstallmentsTx();
    const created = db
      .prepare(`${TRANSACTION_SELECT} WHERE t.id = ? AND t.user_id = ?`)
      .get(firstId, req.userId);

    return res.status(201).json({
      ...normalizeTransaction(created),
      created_count: occurrences.length,
    });
  }

  // Case 2: Recurring
  if (condition === 'recurring') {
    const frequency = req.body?.recurrence_frequency
      ? String(req.body.recurrence_frequency)
      : 'monthly';
    if (!VALID_FREQUENCIES.has(frequency)) {
      return res.status(400).json({
        error: 'Frequência inválida. Use daily, weekly, monthly ou custom_days.',
      });
    }

    const groupId = crypto.randomUUID();
    const occurrences = generateRecurrenceOccurrences({
      startDate: date,
      frequency,
      weekdays: req.body?.recurrence_weekdays,
      horizonMonths: req.body?.horizon_months ?? 3,
      count: req.body?.recurrence_count ?? null,
      cardInfo: refs.credit_card,
    });

    const createRecurringTx = db.transaction(() => {
      let firstId = null;
      for (let i = 0; i < occurrences.length; i += 1) {
        const occ = occurrences[i];
        const rowStatus = i === 0 ? status : 'pending';
        const resInsert = insertStmt.run(
          req.userId,
          description,
          rawAmount,
          type,
          refs.category_id,
          occ.date,
          rowStatus,
          type === 'transfer' ? refs.account_id : refs.credit_card_id ? null : refs.account_id,
          type === 'transfer' ? refs.transfer_account_id : null,
          type === 'transfer' ? null : refs.credit_card_id,
          refs.task_id,
          occ.invoice_period,
          'recurring',
          effectivePaymentMethod,
          null,
          null,
          null,
          groupId,
          frequency
        );
        if (i === 0) firstId = Number(resInsert.lastInsertRowid);
      }
      return firstId;
    });

    const firstId = createRecurringTx();
    const created = db
      .prepare(`${TRANSACTION_SELECT} WHERE t.id = ? AND t.user_id = ?`)
      .get(firstId, req.userId);

    return res.status(201).json({
      ...normalizeTransaction(created),
      created_count: occurrences.length,
    });
  }

  // Case 3: Spot (À vista / single transfer)
  const invoicePeriod =
    type !== 'transfer' && refs.credit_card
      ? deriveCreditCardPeriod(date, refs.credit_card.closing_day, refs.credit_card.due_day)
      : null;

  const result = insertStmt.run(
    req.userId,
    description,
    rawAmount,
    type,
    refs.category_id,
    date,
    status,
    type === 'transfer' ? refs.account_id : refs.credit_card_id ? null : refs.account_id,
    type === 'transfer' ? refs.transfer_account_id : null,
    type === 'transfer' ? null : refs.credit_card_id,
    refs.task_id,
    invoicePeriod,
    'spot',
    effectivePaymentMethod,
    null,
    null,
    null,
    null,
    null
  );

  const created = db
    .prepare(`${TRANSACTION_SELECT} WHERE t.id = ? AND t.user_id = ?`)
    .get(result.lastInsertRowid, req.userId);

  return res.status(201).json(normalizeTransaction(created));
});

// Update transaction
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
    return res.status(400).json({ error: 'Tipo inválido. Use income, expense ou transfer.' });
  }

  const date = req.body?.date !== undefined ? String(req.body.date).trim() : existing.date;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return res.status(400).json({ error: 'Data inválida. Use YYYY-MM-DD.' });
  }

  const status = req.body?.status !== undefined ? String(req.body.status) : existing.status;
  if (!VALID_STATUSES.has(status)) {
    return res.status(400).json({ error: 'Status inválido. Use paid ou pending.' });
  }

  const condition = req.body?.condition !== undefined ? String(req.body.condition) : existing.condition || 'spot';
  if (!VALID_CONDITIONS.has(condition)) {
    return res.status(400).json({ error: 'Condição inválida.' });
  }

  const paymentMethod =
    req.body?.payment_method !== undefined
      ? (req.body.payment_method ? String(req.body.payment_method) : null)
      : existing.payment_method;
  if (paymentMethod && !VALID_PAYMENT_METHODS.has(paymentMethod)) {
    return res.status(400).json({ error: 'Forma de pagamento inválida.' });
  }

  const refs = validateReferences(req.userId, {
    category_id: req.body?.category_id !== undefined ? req.body.category_id : existing.category_id,
    account_id: req.body?.account_id !== undefined ? req.body.account_id : existing.account_id,
    transfer_account_id:
      req.body?.transfer_account_id !== undefined
        ? req.body.transfer_account_id
        : existing.transfer_account_id,
    credit_card_id:
      req.body?.credit_card_id !== undefined ? req.body.credit_card_id : existing.credit_card_id,
    task_id: req.body?.task_id !== undefined ? req.body.task_id : existing.task_id,
  });
  if (refs.error) {
    return res.status(400).json({ error: refs.error });
  }

  if (type === 'transfer') {
    if (!refs.account_id || !refs.transfer_account_id) {
      return res.status(400).json({ error: 'Selecione conta de origem e destino.' });
    }
    if (refs.account_id === refs.transfer_account_id) {
      return res.status(400).json({ error: 'A conta de destino deve ser diferente da origem.' });
    }
  }

  const invoicePeriod = existing.is_invoice_payment
    ? existing.invoice_period
    : type !== 'transfer' && refs.credit_card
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
        transfer_account_id = ?,
        credit_card_id = ?,
        task_id = ?,
        invoice_period = ?,
        condition = ?,
        payment_method = ?,
        updated_at = datetime('now')
    WHERE id = ? AND user_id = ?
  `).run(
    description,
    amount,
    type,
    refs.category_id,
    date,
    status,
    type === 'transfer' ? refs.account_id : refs.credit_card_id ? null : refs.account_id,
    type === 'transfer' ? refs.transfer_account_id : null,
    type === 'transfer' ? null : refs.credit_card_id,
    refs.task_id,
    invoicePeriod,
    condition,
    paymentMethod,
    id,
    req.userId
  );

  const updated = db
    .prepare(`${TRANSACTION_SELECT} WHERE t.id = ? AND t.user_id = ?`)
    .get(id, req.userId);

  return res.json(normalizeTransaction(updated));
});

// Toggle status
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

// Clear ALL transactions of the logged-in user (requires password + "LIMPAR" confirmation)
router.delete('/clear', (req, res) => {
  const confirmation = typeof req.body?.confirmation === 'string' ? req.body.confirmation.trim() : '';
  const password = typeof req.body?.password === 'string' ? req.body.password : '';

  if (confirmation !== 'LIMPAR') {
    return res.status(400).json({ error: 'Digite exatamente LIMPAR para confirmar a exclusão.' });
  }

  if (!password) {
    return res.status(400).json({ error: 'Informe sua senha atual para confirmar.' });
  }

  const user = db
    .prepare('SELECT id, password_hash FROM users WHERE id = ?')
    .get(req.userId);

  if (!user || !user.password_hash || !bcrypt.compareSync(password, user.password_hash)) {
    return res.status(401).json({ error: 'Senha atual incorreta.' });
  }

  const runClear = db.transaction(() => {
    db.prepare(
      'UPDATE future_purchases SET transaction_id = NULL WHERE user_id = ? AND transaction_id IS NOT NULL'
    ).run(req.userId);
    db.prepare('DELETE FROM card_invoices WHERE user_id = ?').run(req.userId);
    return db.prepare('DELETE FROM transactions WHERE user_id = ?').run(req.userId);
  });

  const result = runClear();
  return res.json({
    message:
      result.changes === 0
        ? 'Nenhuma transação encontrada para remover.'
        : `${result.changes} transação(ões) removida(s) com sucesso.`,
    deleted_count: result.changes,
  });
});

// Delete transaction (supports ?scope=single|future|all for recurring/installment groups)
router.delete('/:id', (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ error: 'ID inválido.' });
  }

  const scope = req.query.scope ? String(req.query.scope) : 'single';
  const existing = db
    .prepare('SELECT * FROM transactions WHERE id = ? AND user_id = ?')
    .get(id, req.userId);
  if (!existing) {
    return res.status(404).json({ error: 'Lançamento não encontrado.' });
  }

  let deleted = 0;
  if (scope === 'future' && existing.recurrence_group_id) {
    deleted = db
      .prepare('DELETE FROM transactions WHERE user_id = ? AND recurrence_group_id = ? AND date >= ?')
      .run(req.userId, existing.recurrence_group_id, existing.date).changes;
  } else if (scope === 'future' && existing.installment_group_id) {
    deleted = db
      .prepare(
        'DELETE FROM transactions WHERE user_id = ? AND installment_group_id = ? AND date >= ?'
      )
      .run(req.userId, existing.installment_group_id, existing.date).changes;
  } else if (scope === 'all' && existing.recurrence_group_id) {
    deleted = db
      .prepare('DELETE FROM transactions WHERE user_id = ? AND recurrence_group_id = ?')
      .run(req.userId, existing.recurrence_group_id).changes;
  } else if (scope === 'all' && existing.installment_group_id) {
    deleted = db
      .prepare('DELETE FROM transactions WHERE user_id = ? AND installment_group_id = ?')
      .run(req.userId, existing.installment_group_id).changes;
  } else {
    deleted = db
      .prepare('DELETE FROM transactions WHERE id = ? AND user_id = ?')
      .run(id, req.userId).changes;
  }

  return res.json({ message: 'Lançamento(s) excluído(s) com sucesso.', id, deleted });
});

module.exports = router;
