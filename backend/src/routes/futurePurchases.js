const crypto = require('crypto');
const express = require('express');
const { db, getLocalDateString } = require('../db');
const { deriveCreditCardPeriod } = require('../lib/cardPeriod');
const { generateInstallmentOccurrences } = require('../lib/recurrence');

const router = express.Router();

const VALID_PRIORITIES = new Set(['low', 'medium', 'high']);
const VALID_STATUSES = new Set(['planned', 'purchased']);
const VALID_PAYMENT_METHODS = new Set([
  'credit_card',
  'pix',
  'bank_transfer',
  'debit',
  'cash',
  'boleto',
]);

const BASE_SELECT = `
  SELECT
    fp.*,
    COALESCE(NULLIF(TRIM(fp.category_label), ''), c.name) AS category_name,
    c.color AS category_color,
    c.icon AS category_icon,
    tr.date AS transaction_date,
    tr.amount AS transaction_amount,
    tr.status AS transaction_status
  FROM future_purchases fp
  LEFT JOIN categories c ON c.id = fp.category_id AND c.user_id = fp.user_id
  LEFT JOIN transactions tr ON tr.id = fp.transaction_id AND tr.user_id = fp.user_id
`;

function round2(value) {
  return Math.round((Number(value) || 0) * 100) / 100;
}

function normalizeUrl(raw, { allowDataImage = false } = {}) {
  if (raw === undefined) return { provided: false, value: null };
  if (raw === null || String(raw).trim() === '') return { provided: true, value: null };

  let value = String(raw).trim();
  if (value.startsWith('//')) {
    value = `https:${value}`;
  }

  if (allowDataImage && value.startsWith('data:image/')) {
    return { provided: true, value };
  }

  try {
    const parsed = new URL(value);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return { error: 'Use uma URL válida iniciando com http:// ou https://.' };
    }
    return { provided: true, value };
  } catch {
    return { error: allowDataImage ? 'URL de imagem inválida.' : 'Link do produto inválido.' };
  }
}

function validateUserCategory(userId, rawCategoryId) {
  if (rawCategoryId === undefined || rawCategoryId === null || rawCategoryId === '') {
    return { category_id: null };
  }
  const cid = Number(rawCategoryId);
  if (!Number.isInteger(cid) || cid <= 0) {
    return { error: 'Categoria inválida.' };
  }
  const row = db
    .prepare('SELECT id FROM categories WHERE id = ? AND user_id = ?')
    .get(cid, userId);
  if (!row) {
    return { notFound: true, error: 'Categoria não encontrada para este usuário.' };
  }
  return { category_id: row.id };
}

function computeSummary(userId) {
  const row = db
    .prepare(`
      SELECT
        COUNT(CASE WHEN status = 'planned' THEN 1 END) AS total_planned_count,
        COALESCE(SUM(CASE WHEN status = 'planned' THEN estimated_price ELSE 0 END), 0) AS total_planned_amount,
        COUNT(CASE WHEN status = 'purchased' THEN 1 END) AS total_purchased_count,
        COALESCE(SUM(CASE WHEN status = 'purchased' THEN estimated_price ELSE 0 END), 0) AS total_purchased_amount
      FROM future_purchases
      WHERE user_id = ?
    `)
    .get(userId);

  return {
    total_planned_count: Number(row?.total_planned_count) || 0,
    total_planned_amount: round2(row?.total_planned_amount),
    total_purchased_count: Number(row?.total_purchased_count) || 0,
    total_purchased_amount: round2(row?.total_purchased_amount),
  };
}

function computeTotalsByCategory(userId, status) {
  const where = ['fp.user_id = ?'];
  const params = [userId];
  if (status && status !== 'all' && VALID_STATUSES.has(status)) {
    where.push('fp.status = ?');
    params.push(status);
  }

  const rows = db
    .prepare(`
      SELECT
        fp.category_id,
        COALESCE(NULLIF(TRIM(fp.category_label), ''), c.name, 'Sem categoria') AS category_name,
        COALESCE(c.color, '#6366f1') AS category_color,
        COALESCE(SUM(fp.estimated_price), 0) AS total,
        COUNT(*) AS count
      FROM future_purchases fp
      LEFT JOIN categories c ON c.id = fp.category_id AND c.user_id = fp.user_id
      WHERE ${where.join(' AND ')}
      GROUP BY COALESCE(NULLIF(TRIM(fp.category_label), ''), c.name, 'Sem categoria')
      ORDER BY total DESC, category_name ASC
    `)
    .all(...params);

  const totalGeral = rows.reduce((sum, r) => sum + (Number(r.total) || 0), 0);

  return rows.map((r) => {
    const total = round2(r.total);
    return {
      category_id: r.category_id ?? null,
      category_name: r.category_name,
      category_color: r.category_color,
      total,
      count: Number(r.count) || 0,
      percentage: totalGeral > 0 ? Math.round((total / totalGeral) * 100) : 0,
    };
  });
}

// GET /api/future-purchases
router.get('/', (req, res) => {
  const uid = req.userId;
  const status = req.query.status ? String(req.query.status).trim() : 'all';
  const sort = req.query.sort ? String(req.query.sort).trim() : 'recent';
  const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  const categoryIdRaw = req.query.category_id;

  const conditions = ['fp.user_id = ?'];
  const params = [uid];

  if (status && status !== 'all') {
    if (!VALID_STATUSES.has(status)) {
      return res.status(400).json({ error: 'Status inválido. Use planned, purchased ou all.' });
    }
    conditions.push('fp.status = ?');
    params.push(status);
  }

  if (categoryIdRaw !== undefined && categoryIdRaw !== '') {
    const cid = Number(categoryIdRaw);
    if (!Number.isInteger(cid) || cid <= 0) {
      return res.status(400).json({ error: 'category_id inválido.' });
    }
    conditions.push('fp.category_id = ?');
    params.push(cid);
  }

  if (q) {
    const pattern = `%${q}%`;
    conditions.push(
      '(fp.title LIKE ? COLLATE NOCASE OR fp.description LIKE ? COLLATE NOCASE OR fp.category_label LIKE ? COLLATE NOCASE OR c.name LIKE ? COLLATE NOCASE)'
    );
    params.push(pattern, pattern, pattern, pattern);
  }

  let orderBy = 'fp.created_at DESC, fp.id DESC';
  if (sort === 'oldest') {
    orderBy = 'fp.created_at ASC, fp.id ASC';
  } else if (sort === 'price_asc') {
    orderBy = 'fp.estimated_price ASC, fp.id DESC';
  } else if (sort === 'price_desc') {
    orderBy = 'fp.estimated_price DESC, fp.id DESC';
  } else if (sort === 'priority') {
    orderBy = `
      CASE fp.priority WHEN 'high' THEN 0 WHEN 'medium' THEN 1 ELSE 2 END ASC,
      fp.estimated_price DESC,
      fp.id DESC
    `;
  }

  const items = db
    .prepare(`${BASE_SELECT} WHERE ${conditions.join(' AND ')} ORDER BY ${orderBy}`)
    .all(...params);

  return res.json({
    items,
    summary: computeSummary(uid),
    totals_by_category: computeTotalsByCategory(uid, status),
  });
});

// POST /api/future-purchases
router.post('/', (req, res) => {
  const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
  const description = typeof req.body?.description === 'string' ? req.body.description.trim() : '';
  const estimatedPrice =
    req.body?.estimated_price !== undefined && req.body?.estimated_price !== ''
      ? Number(req.body.estimated_price)
      : 0;
  const priority = req.body?.priority ? String(req.body.priority).trim() : 'medium';

  if (!title) {
    return res.status(400).json({ error: 'O título do item é obrigatório.' });
  }
  if (!Number.isFinite(estimatedPrice) || estimatedPrice < 0) {
    return res.status(400).json({ error: 'Preço estimado inválido.' });
  }
  if (!VALID_PRIORITIES.has(priority)) {
    return res.status(400).json({ error: 'Prioridade inválida. Use low, medium ou high.' });
  }

  const urlCheck = normalizeUrl(req.body?.url);
  if (urlCheck.error) return res.status(400).json({ error: urlCheck.error });

  const imgCheck = normalizeUrl(req.body?.image_url, { allowDataImage: true });
  if (imgCheck.error) return res.status(400).json({ error: imgCheck.error });

  const catCheck = validateUserCategory(req.userId, req.body?.category_id);
  if (catCheck.error) {
    return res.status(catCheck.notFound ? 404 : 400).json({ error: catCheck.error });
  }

  const categoryLabel =
    typeof req.body?.category_label === 'string' && req.body.category_label.trim()
      ? req.body.category_label.trim()
      : null;

  const insertRes = db
    .prepare(`
      INSERT INTO future_purchases (
        user_id, title, description, estimated_price, url, image_url,
        category_id, category_label, priority, status
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'planned')
    `)
    .run(
      req.userId,
      title,
      description,
      round2(estimatedPrice),
      urlCheck.value,
      imgCheck.value,
      catCheck.category_id,
      categoryLabel,
      priority
    );

  const created = db
    .prepare(`${BASE_SELECT} WHERE fp.id = ? AND fp.user_id = ?`)
    .get(insertRes.lastInsertRowid, req.userId);

  return res.status(201).json(created);
});

// PUT /api/future-purchases/:id
router.put('/:id', (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ error: 'ID inválido.' });
  }

  const existing = db
    .prepare('SELECT * FROM future_purchases WHERE id = ? AND user_id = ?')
    .get(id, req.userId);
  if (!existing) {
    return res.status(404).json({ error: 'Compra futura não encontrada.' });
  }

  const title =
    req.body?.title !== undefined ? String(req.body.title).trim() : existing.title;
  if (!title) {
    return res.status(400).json({ error: 'O título não pode ficar vazio.' });
  }

  const description =
    req.body?.description !== undefined
      ? String(req.body.description).trim()
      : existing.description;

  const estimatedPrice =
    req.body?.estimated_price !== undefined
      ? Number(req.body.estimated_price)
      : Number(existing.estimated_price);
  if (!Number.isFinite(estimatedPrice) || estimatedPrice < 0) {
    return res.status(400).json({ error: 'Preço estimado inválido.' });
  }

  const priority =
    req.body?.priority !== undefined ? String(req.body.priority).trim() : existing.priority;
  if (!VALID_PRIORITIES.has(priority)) {
    return res.status(400).json({ error: 'Prioridade inválida. Use low, medium ou high.' });
  }

  const status =
    req.body?.status !== undefined ? String(req.body.status).trim() : existing.status;
  if (!VALID_STATUSES.has(status)) {
    return res.status(400).json({ error: 'Status inválido. Use planned ou purchased.' });
  }

  let nextUrl = existing.url;
  if (req.body?.url !== undefined) {
    const urlCheck = normalizeUrl(req.body.url);
    if (urlCheck.error) return res.status(400).json({ error: urlCheck.error });
    nextUrl = urlCheck.value;
  }

  let nextImageUrl = existing.image_url;
  if (req.body?.image_url !== undefined) {
    const imgCheck = normalizeUrl(req.body.image_url, { allowDataImage: true });
    if (imgCheck.error) return res.status(400).json({ error: imgCheck.error });
    nextImageUrl = imgCheck.value;
  }

  let nextCategoryId = existing.category_id;
  if (req.body?.category_id !== undefined) {
    const catCheck = validateUserCategory(req.userId, req.body.category_id);
    if (catCheck.error) {
      return res.status(catCheck.notFound ? 404 : 400).json({ error: catCheck.error });
    }
    nextCategoryId = catCheck.category_id;
  }

  let nextCategoryLabel = existing.category_label ?? null;
  if (req.body?.category_label !== undefined) {
    nextCategoryLabel =
      req.body.category_label !== null && String(req.body.category_label).trim()
        ? String(req.body.category_label).trim()
        : null;
  }

  let purchasedAt = existing.purchased_at;
  if (status === 'purchased' && existing.status !== 'purchased') {
    purchasedAt = getLocalDateString();
  } else if (status === 'planned') {
    purchasedAt = null;
  }

  db.prepare(`
    UPDATE future_purchases
    SET title = ?,
        description = ?,
        estimated_price = ?,
        url = ?,
        image_url = ?,
        category_id = ?,
        category_label = ?,
        priority = ?,
        status = ?,
        purchased_at = ?,
        updated_at = datetime('now')
    WHERE id = ? AND user_id = ?
  `).run(
    title,
    description,
    round2(estimatedPrice),
    nextUrl,
    nextImageUrl,
    nextCategoryId,
    nextCategoryLabel,
    priority,
    status,
    purchasedAt,
    id,
    req.userId
  );

  const updated = db
    .prepare(`${BASE_SELECT} WHERE fp.id = ? AND fp.user_id = ?`)
    .get(id, req.userId);

  return res.json(updated);
});

// POST /api/future-purchases/:id/convert
router.post('/:id/convert', (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ error: 'ID inválido.' });
  }

  const uid = req.userId;
  const existing = db
    .prepare('SELECT * FROM future_purchases WHERE id = ? AND user_id = ?')
    .get(id, uid);
  if (!existing) {
    return res.status(404).json({ error: 'Compra futura não encontrada.' });
  }

  const date = req.body?.date ? String(req.body.date).trim() : getLocalDateString();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return res.status(400).json({ error: 'Data inválida. Use YYYY-MM-DD.' });
  }

  const rawAmount =
    req.body?.amount !== undefined && req.body?.amount !== ''
      ? Number(req.body.amount)
      : Number(existing.estimated_price);
  if (!Number.isFinite(rawAmount) || rawAmount < 0) {
    return res.status(400).json({ error: 'Valor inválido.' });
  }

  const condition = req.body?.condition === 'installment' ? 'installment' : 'spot';
  const status = req.body?.status === 'paid' || req.body?.status === 'pending'
    ? req.body.status
    : null;
  const paymentMethod = req.body?.payment_method ? String(req.body.payment_method) : null;
  if (paymentMethod && !VALID_PAYMENT_METHODS.has(paymentMethod)) {
    return res.status(400).json({ error: 'Forma de pagamento inválida.' });
  }

  let accountId = null;
  let creditCard = null;
  if (req.body?.credit_card_id) {
    const ccid = Number(req.body.credit_card_id);
    creditCard = db
      .prepare('SELECT id, closing_day, due_day FROM credit_cards WHERE id = ? AND user_id = ?')
      .get(ccid, uid);
    if (!creditCard) {
      return res.status(404).json({ error: 'Cartão de crédito inválido para este usuário.' });
    }
  } else if (req.body?.account_id) {
    const aid = Number(req.body.account_id);
    const acc = db
      .prepare('SELECT id FROM accounts WHERE id = ? AND user_id = ?')
      .get(aid, uid);
    if (!acc) {
      return res.status(404).json({ error: 'Conta inválida para este usuário.' });
    }
    accountId = acc.id;
  }

  let categoryId = existing.category_id;
  if (req.body?.category_id !== undefined) {
    const catCheck = validateUserCategory(uid, req.body.category_id);
    if (catCheck.error) {
      return res.status(catCheck.notFound ? 404 : 400).json({ error: catCheck.error });
    }
    categoryId = catCheck.category_id;
  }

  const txDescription =
    typeof req.body?.description === 'string' && req.body.description.trim()
      ? req.body.description.trim()
      : existing.title;
  const effectivePaymentMethod =
    paymentMethod || (creditCard ? 'credit_card' : null);
  const firstStatus = status || (creditCard ? 'pending' : 'paid');

  if (condition === 'installment') {
    const installmentTotal = Number(req.body?.installment_total);
    if (!Number.isInteger(installmentTotal) || installmentTotal < 2 || installmentTotal > 120) {
      return res.status(400).json({ error: 'Número de parcelas deve estar entre 2 e 120.' });
    }
  }

  const convertTx = db.transaction(() => {
    const insertStmt = db.prepare(`
      INSERT INTO transactions (
        user_id, description, amount, type, category_id, date, status,
        account_id, transfer_account_id, credit_card_id, task_id,
        invoice_period, is_invoice_payment, condition, payment_method,
        installment_group_id, installment_number, installment_total
      )
      VALUES (?, ?, ?, 'expense', ?, ?, ?, ?, NULL, ?, NULL, ?, 0, ?, ?, ?, ?, ?)
    `);

    let primaryTxId = null;
    let createdCount = 1;

    if (condition === 'installment') {
      const installmentTotal = Number(req.body.installment_total);
      const amountMode = req.body?.amount_mode === 'installment' ? 'installment' : 'total';
      const perInstallment =
        amountMode === 'total'
          ? Math.round((rawAmount / installmentTotal) * 100) / 100
          : round2(rawAmount);
      const groupId = crypto.randomUUID();
      const occurrences = generateInstallmentOccurrences({
        startDate: date,
        totalInstallments: installmentTotal,
        cardInfo: creditCard,
      });

      createdCount = occurrences.length;
      for (let i = 0; i < occurrences.length; i += 1) {
        const occ = occurrences[i];
        let amountToSave = perInstallment;
        if (amountMode === 'total' && i === occurrences.length - 1) {
          const prevSum = perInstallment * (occurrences.length - 1);
          amountToSave = Math.max(0, Math.round((rawAmount - prevSum) * 100) / 100);
        }

        const r = insertStmt.run(
          uid,
          txDescription,
          amountToSave,
          categoryId,
          occ.date,
          i === 0 ? firstStatus : 'pending',
          creditCard ? null : accountId,
          creditCard ? creditCard.id : null,
          occ.invoice_period,
          'installment',
          effectivePaymentMethod,
          groupId,
          occ.installment_number,
          occ.installment_total
        );
        if (i === 0) primaryTxId = Number(r.lastInsertRowid);
      }
    } else {
      const invoicePeriod = creditCard
        ? deriveCreditCardPeriod(date, creditCard.closing_day, creditCard.due_day)
        : null;
      const r = insertStmt.run(
        uid,
        txDescription,
        round2(rawAmount),
        categoryId,
        date,
        firstStatus,
        creditCard ? null : accountId,
        creditCard ? creditCard.id : null,
        invoicePeriod,
        'spot',
        effectivePaymentMethod,
        null,
        null,
        null
      );
      primaryTxId = Number(r.lastInsertRowid);
    }

    db.prepare(`
      UPDATE future_purchases
      SET status = 'purchased',
          purchased_at = ?,
          transaction_id = ?,
          updated_at = datetime('now')
      WHERE id = ? AND user_id = ?
    `).run(date, primaryTxId, id, uid);

    return { primaryTxId, createdCount };
  });

  const { primaryTxId, createdCount } = convertTx();
  const updatedItem = db
    .prepare(`${BASE_SELECT} WHERE fp.id = ? AND fp.user_id = ?`)
    .get(id, uid);
  const createdTransaction = db
    .prepare('SELECT * FROM transactions WHERE id = ? AND user_id = ?')
    .get(primaryTxId, uid);

  return res.status(201).json({
    item: updatedItem,
    transaction: createdTransaction,
    created_count: createdCount,
  });
});

// DELETE /api/future-purchases/:id
router.delete('/:id', (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ error: 'ID inválido.' });
  }

  const result = db
    .prepare('DELETE FROM future_purchases WHERE id = ? AND user_id = ?')
    .run(id, req.userId);

  if (result.changes === 0) {
    return res.status(404).json({ error: 'Compra futura não encontrada.' });
  }

  return res.json({ message: 'Compra futura excluída com sucesso.', id });
});

module.exports = router;
