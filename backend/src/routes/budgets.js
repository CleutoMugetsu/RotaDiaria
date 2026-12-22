const express = require('express');
const { db, getLocalDateString } = require('../db');
const { addMonthsDateStr } = require('../lib/recurrence');

const router = express.Router();

const MONTH_REGEX = /^\d{4}-\d{2}$/;

function round2(value) {
  return Math.round((Number(value) || 0) * 100) / 100;
}

function getSpentByCategory(userId, month) {
  const rows = db
    .prepare(`
      SELECT t.category_id, COALESCE(SUM(t.amount), 0) AS spent
      FROM transactions t
      LEFT JOIN accounts a ON a.id = t.account_id AND a.user_id = t.user_id
      WHERE t.user_id = ?
        AND t.type = 'expense'
        AND t.is_invoice_payment = 0
        AND (t.account_id IS NULL OR COALESCE(a.exclude_from_balance, 0) = 0)
        AND COALESCE(t.invoice_period, substr(t.date, 1, 7)) = ?
      GROUP BY t.category_id
    `)
    .all(userId, month);

  const map = new Map();
  for (const row of rows) {
    if (row.category_id !== null && row.category_id !== undefined) {
      map.set(Number(row.category_id), round2(row.spent));
    }
  }
  return map;
}

function enrichBudgetRow(row, spent) {
  const amount = round2(row.amount);
  const safeSpent = round2(spent);
  const remaining = round2(amount - safeSpent);
  const percentUsed =
    amount > 0
      ? Math.round((safeSpent / amount) * 1000) / 10
      : safeSpent > 0
      ? 100
      : 0;
  const status =
    percentUsed >= 100 ? 'exceeded' : percentUsed >= 80 ? 'warning' : 'ok';

  return {
    id: row.id,
    category_id: row.category_id,
    category_name: row.category_name,
    category_color: row.category_color || '#64748b',
    category_icon: row.category_icon || 'Tag',
    month: row.month,
    amount,
    spent: safeSpent,
    remaining,
    percent_used: percentUsed,
    status,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

function fetchBudgetsForMonth(userId, month) {
  const rows = db
    .prepare(`
      SELECT
        b.*,
        c.name AS category_name,
        c.color AS category_color,
        c.icon AS category_icon
      FROM budgets b
      INNER JOIN categories c ON c.id = b.category_id AND c.user_id = b.user_id
      WHERE b.user_id = ? AND b.month = ?
      ORDER BY c.name COLLATE NOCASE ASC
    `)
    .all(userId, month);

  const spentMap = getSpentByCategory(userId, month);
  const budgets = rows.map((row) =>
    enrichBudgetRow(row, spentMap.get(Number(row.category_id)) || 0)
  );

  const totalBudget = round2(budgets.reduce((acc, b) => acc + b.amount, 0));
  const totalSpent = round2(budgets.reduce((acc, b) => acc + b.spent, 0));
  const totalRemaining = round2(totalBudget - totalSpent);
  const totalPercent =
    totalBudget > 0 ? Math.round((totalSpent / totalBudget) * 1000) / 10 : 0;

  return {
    month,
    budgets,
    totals: {
      budget: totalBudget,
      spent: totalSpent,
      remaining: totalRemaining,
      percent_used: totalPercent,
      exceeded_count: budgets.filter((b) => b.status === 'exceeded').length,
      warning_count: budgets.filter((b) => b.status === 'warning').length,
    },
  };
}

// GET /api/budgets?month=YYYY-MM
router.get('/', (req, res) => {
  const month = req.query.month ? String(req.query.month).trim() : getLocalDateString().slice(0, 7);
  if (!MONTH_REGEX.test(month)) {
    return res.status(400).json({ error: 'Formato de mês inválido. Use YYYY-MM.' });
  }
  return res.json(fetchBudgetsForMonth(req.userId, month));
});

// POST /api/budgets (upsert by user_id + category_id + month)
router.post('/', (req, res) => {
  const categoryId = Number(req.body?.category_id);
  const month = req.body?.month ? String(req.body.month).trim() : getLocalDateString().slice(0, 7);
  const amount = Number(req.body?.amount);

  if (!Number.isInteger(categoryId) || categoryId <= 0) {
    return res.status(400).json({ error: 'Categoria inválida.' });
  }
  if (!MONTH_REGEX.test(month)) {
    return res.status(400).json({ error: 'Formato de mês inválido. Use YYYY-MM.' });
  }
  if (!Number.isFinite(amount) || amount < 0) {
    return res.status(400).json({ error: 'O valor do orçamento deve ser maior ou igual a zero.' });
  }

  const category = db
    .prepare('SELECT id, name, color, icon FROM categories WHERE id = ? AND user_id = ?')
    .get(categoryId, req.userId);
  if (!category) {
    return res.status(404).json({ error: 'Categoria não encontrada.' });
  }

  const existing = db
    .prepare('SELECT id FROM budgets WHERE user_id = ? AND category_id = ? AND month = ?')
    .get(req.userId, categoryId, month);

  let budgetId;
  let statusCode = 201;

  if (existing) {
    db.prepare(`
      UPDATE budgets
      SET amount = ?, updated_at = datetime('now')
      WHERE id = ? AND user_id = ?
    `).run(round2(amount), existing.id, req.userId);
    budgetId = existing.id;
    statusCode = 200;
  } else {
    const insertRes = db
      .prepare(`
        INSERT INTO budgets (user_id, category_id, month, amount)
        VALUES (?, ?, ?, ?)
      `)
      .run(req.userId, categoryId, month, round2(amount));
    budgetId = Number(insertRes.lastInsertRowid);
  }

  const row = db
    .prepare(`
      SELECT
        b.*,
        c.name AS category_name,
        c.color AS category_color,
        c.icon AS category_icon
      FROM budgets b
      INNER JOIN categories c ON c.id = b.category_id AND c.user_id = b.user_id
      WHERE b.id = ? AND b.user_id = ?
    `)
    .get(budgetId, req.userId);

  const spentMap = getSpentByCategory(req.userId, month);
  return res.status(statusCode).json(enrichBudgetRow(row, spentMap.get(categoryId) || 0));
});

// POST /api/budgets/copy-previous
router.post('/copy-previous', (req, res) => {
  const month = req.body?.month ? String(req.body.month).trim() : getLocalDateString().slice(0, 7);
  if (!MONTH_REGEX.test(month)) {
    return res.status(400).json({ error: 'Formato de mês inválido. Use YYYY-MM.' });
  }

  const sourceMonth = addMonthsDateStr(`${month}-01`, -1).slice(0, 7);
  const copyTx = db.transaction(() => {
    const resInsert = db
      .prepare(`
        INSERT OR IGNORE INTO budgets (user_id, category_id, month, amount)
        SELECT user_id, category_id, ?, amount
        FROM budgets
        WHERE user_id = ? AND month = ?
      `)
      .run(month, req.userId, sourceMonth);
    return Number(resInsert.changes) || 0;
  });

  const copiedCount = copyTx();
  return res.json({
    month,
    source_month: sourceMonth,
    copied_count: copiedCount,
  });
});

// DELETE /api/budgets/:id
router.delete('/:id', (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ error: 'ID inválido.' });
  }

  const result = db
    .prepare('DELETE FROM budgets WHERE id = ? AND user_id = ?')
    .run(id, req.userId);

  if (result.changes === 0) {
    return res.status(404).json({ error: 'Orçamento não encontrado.' });
  }

  return res.json({ message: 'Orçamento excluído com sucesso.', id });
});

module.exports = router;
