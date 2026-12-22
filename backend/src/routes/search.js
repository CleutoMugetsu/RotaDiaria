const express = require('express');
const { db } = require('../db');

const router = express.Router();

router.get('/', (req, res) => {
  const rawQuery = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  if (!rawQuery) {
    return res.json({
      query: '',
      tasks: [],
      routines: [],
      transactions: [],
      categories: [],
      future_purchases: [],
      total: 0,
    });
  }

  const parsedLimit = Number.parseInt(req.query.limit, 10);
  const limit = Number.isInteger(parsedLimit)
    ? Math.min(20, Math.max(1, parsedLimit))
    : 8;

  const uid = req.userId;
  const pattern = `%${rawQuery}%`;

  const tasks = db
    .prepare(`
      SELECT
        t.id,
        t.title,
        t.description,
        t.category,
        t.type,
        t.priority,
        t.status,
        t.due_date,
        t.amount,
        t.is_paid
      FROM tasks t
      WHERE t.user_id = ?
        AND (
          t.title LIKE ? COLLATE NOCASE
          OR t.description LIKE ? COLLATE NOCASE
          OR t.category LIKE ? COLLATE NOCASE
        )
      ORDER BY
        CASE WHEN t.status = 'done' THEN 1 ELSE 0 END ASC,
        t.priority DESC,
        CASE WHEN t.due_date IS NULL OR t.due_date = '' THEN 1 ELSE 0 END ASC,
        t.due_date ASC,
        t.id DESC
      LIMIT ?
    `)
    .all(uid, pattern, pattern, pattern, limit)
    .map((row) => ({ ...row, is_paid: Boolean(row.is_paid) }));

  const routines = db
    .prepare(`
      SELECT id, title, category, time_of_day, active
      FROM daily_routines
      WHERE user_id = ?
        AND (
          title LIKE ? COLLATE NOCASE
          OR category LIKE ? COLLATE NOCASE
        )
      ORDER BY active DESC, title ASC
      LIMIT ?
    `)
    .all(uid, pattern, pattern, limit)
    .map((row) => ({ ...row, active: Boolean(row.active) }));

  const transactions = db
    .prepare(`
      SELECT
        tr.id,
        tr.description,
        tr.amount,
        tr.type,
        tr.date,
        tr.status,
        tr.condition,
        tr.installment_number,
        tr.installment_total,
        c.name AS category_name,
        c.color AS category_color,
        c.icon AS category_icon,
        a.name AS account_name,
        ta.name AS transfer_account_name,
        cc.name AS credit_card_name
      FROM transactions tr
      LEFT JOIN categories c ON c.id = tr.category_id AND c.user_id = tr.user_id
      LEFT JOIN accounts a ON a.id = tr.account_id AND a.user_id = tr.user_id
      LEFT JOIN accounts ta ON ta.id = tr.transfer_account_id AND ta.user_id = tr.user_id
      LEFT JOIN credit_cards cc ON cc.id = tr.credit_card_id AND cc.user_id = tr.user_id
      WHERE tr.user_id = ?
        AND (
          tr.description LIKE ? COLLATE NOCASE
          OR c.name LIKE ? COLLATE NOCASE
        )
      ORDER BY tr.date DESC, tr.id DESC
      LIMIT ?
    `)
    .all(uid, pattern, pattern, limit);

  const categories = db
    .prepare(`
      SELECT id, name, color, icon, type
      FROM categories
      WHERE user_id = ? AND name LIKE ? COLLATE NOCASE
      ORDER BY name ASC
      LIMIT ?
    `)
    .all(uid, pattern, limit);

  const future_purchases = db
    .prepare(`
      SELECT
        fp.id,
        fp.title,
        fp.description,
        fp.estimated_price,
        fp.priority,
        fp.status,
        fp.url,
        c.name AS category_name,
        c.color AS category_color
      FROM future_purchases fp
      LEFT JOIN categories c ON c.id = fp.category_id AND c.user_id = fp.user_id
      WHERE fp.user_id = ?
        AND (
          fp.title LIKE ? COLLATE NOCASE
          OR fp.description LIKE ? COLLATE NOCASE
          OR c.name LIKE ? COLLATE NOCASE
        )
      ORDER BY
        CASE WHEN fp.status = 'planned' THEN 0 ELSE 1 END ASC,
        fp.id DESC
      LIMIT ?
    `)
    .all(uid, pattern, pattern, pattern, limit);

  const total =
    tasks.length +
    routines.length +
    transactions.length +
    categories.length +
    future_purchases.length;

  return res.json({
    query: rawQuery,
    tasks,
    routines,
    transactions,
    categories,
    future_purchases,
    total,
  });
});

module.exports = router;
