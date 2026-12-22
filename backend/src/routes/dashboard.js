const express = require('express');
const { db, getLocalDateString } = require('../db');

const router = express.Router();

function addDays(dateStr, days) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, m - 1, d, 12, 0, 0, 0);
  dt.setDate(dt.getDate() + days);
  return getLocalDateString(dt);
}

function normalizeTask(row) {
  return {
    ...row,
    is_paid: Boolean(row.is_paid),
    is_recurring: Boolean(row.is_recurring),
    recurrence_generated: Boolean(row.recurrence_generated),
  };
}

router.get('/', (req, res) => {
  const date = req.query.date ? String(req.query.date) : getLocalDateString();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return res.status(400).json({ error: 'Formato de data inválido. Use YYYY-MM-DD.' });
  }

  const month = req.query.month ? String(req.query.month) : date.slice(0, 7);
  if (!/^\d{4}-\d{2}$/.test(month)) {
    return res.status(400).json({ error: 'Formato de mês inválido. Use YYYY-MM.' });
  }

  const endDate = addDays(date, 7);
  const uid = req.userId;

  const urgentOpenCount = db
    .prepare(
      "SELECT COUNT(*) AS count FROM tasks WHERE user_id = ? AND status != 'done' AND priority >= 4"
    )
    .get(uid).count;

  const totalOpenTickets = db
    .prepare(
      "SELECT COUNT(*) AS count FROM tasks WHERE user_id = ? AND status != 'done' AND type = 'ticket'"
    )
    .get(uid).count;

  const routineRow = db
    .prepare(`
      SELECT
        COUNT(*) AS total,
        COALESCE(SUM(CASE WHEN rl.completed = 1 THEN 1 ELSE 0 END), 0) AS completed
      FROM daily_routines r
      LEFT JOIN routine_logs rl
        ON rl.routine_id = r.id AND rl.date = ? AND rl.user_id = ?
      WHERE r.user_id = ? AND r.active = 1
    `)
    .get(date, uid, uid);

  const routineTotal = routineRow?.total || 0;
  const routineCompleted = routineRow?.completed || 0;
  const routinePercentage = routineTotal > 0
    ? Math.round((routineCompleted / routineTotal) * 100)
    : 0;

  const pendingPaymentsRow = db
    .prepare(`
      SELECT
        COUNT(*) AS count,
        COALESCE(SUM(COALESCE(amount, 0)), 0) AS total
      FROM tasks
      WHERE user_id = ?
        AND (type = 'payment' OR category = 'Pagamentos')
        AND is_paid = 0
        AND status != 'done'
    `)
    .get(uid);

  const weekEvents = db
    .prepare(`
      SELECT *
      FROM tasks
      WHERE user_id = ?
        AND status != 'done'
        AND due_date IS NOT NULL
        AND due_date != ''
        AND substr(due_date, 1, 10) BETWEEN ? AND ?
      ORDER BY due_date ASC, priority DESC
    `)
    .all(uid, date, endDate)
    .map(normalizeTask);

  const priorityTasks = db
    .prepare(`
      SELECT *
      FROM tasks
      WHERE user_id = ? AND status != 'done'
      ORDER BY
        priority DESC,
        CASE WHEN due_date IS NULL OR due_date = '' THEN 1 ELSE 0 END ASC,
        due_date ASC,
        created_at DESC
      LIMIT 10
    `)
    .all(uid)
    .map(normalizeTask);

  const upcomingPayments = db
    .prepare(`
      SELECT *
      FROM tasks
      WHERE user_id = ?
        AND (type = 'payment' OR category = 'Pagamentos')
        AND is_paid = 0
        AND status != 'done'
      ORDER BY
        CASE WHEN due_date IS NULL OR due_date = '' THEN 1 ELSE 0 END ASC,
        due_date ASC,
        priority DESC
      LIMIT 5
    `)
    .all(uid)
    .map(normalizeTask);

  // Unified Finance metrics (excludes internal invoice payment debits from income/expense)
  const monthFinance = db
    .prepare(`
      SELECT
        COALESCE(SUM(CASE WHEN type = 'income' THEN amount ELSE 0 END), 0) AS monthlyIncome,
        COALESCE(SUM(CASE WHEN type = 'expense' THEN amount ELSE 0 END), 0) AS monthlyExpense,
        COALESCE(SUM(CASE WHEN type = 'income' AND status = 'paid' THEN amount ELSE 0 END), 0) AS monthlyIncomePaid,
        COALESCE(SUM(CASE WHEN type = 'expense' AND status = 'paid' THEN amount ELSE 0 END), 0) AS monthlyExpensePaid,
        COUNT(CASE WHEN status = 'pending' THEN 1 END) AS pendingTransactionsCount,
        COALESCE(SUM(CASE WHEN status = 'pending' AND type = 'expense' THEN amount ELSE 0 END), 0) AS pendingTransactionsTotal
      FROM transactions
      WHERE user_id = ? AND is_invoice_payment = 0 AND substr(date, 1, 7) = ?
    `)
    .get(uid, month);

  const accountTotals = db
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

  const totalAccountsBalance = (accountTotals?.initial_sum || 0) + (accountTotals?.paid_net || 0);

  const upcomingTransactions = db
    .prepare(`
      SELECT
        t.*,
        c.name AS category_name,
        c.color AS category_color,
        c.icon AS category_icon
      FROM transactions t
      LEFT JOIN categories c ON c.id = t.category_id AND c.user_id = t.user_id
      WHERE t.user_id = ? AND t.status = 'pending' AND t.is_invoice_payment = 0
      ORDER BY t.date ASC, t.id ASC
      LIMIT 5
    `)
    .all(uid);

  return res.json({
    date,
    month,
    counters: {
      urgentOpenCount,
      totalOpenTickets,
      routineToday: {
        total: routineTotal,
        completed: routineCompleted,
        percentage: routinePercentage,
      },
      pendingPaymentsCount: pendingPaymentsRow?.count || 0,
      pendingPaymentsTotal: pendingPaymentsRow?.total || 0,
      weekEventsCount: weekEvents.length,
    },
    finance: {
      monthlyIncome: monthFinance?.monthlyIncome || 0,
      monthlyExpense: monthFinance?.monthlyExpense || 0,
      monthlyIncomePaid: monthFinance?.monthlyIncomePaid || 0,
      monthlyExpensePaid: monthFinance?.monthlyExpensePaid || 0,
      totalAccountsBalance,
      pendingTransactionsCount: monthFinance?.pendingTransactionsCount || 0,
      pendingTransactionsTotal: monthFinance?.pendingTransactionsTotal || 0,
    },
    priorityTasks,
    upcomingPayments,
    upcomingTransactions,
    weekEvents,
  });
});

module.exports = router;
