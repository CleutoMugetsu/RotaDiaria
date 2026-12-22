const express = require('express');
const { db, getLocalDateString } = require('../db');
const { addMonthsDateStr } = require('../lib/recurrence');

const router = express.Router();

const MONTH_REGEX = /^\d{4}-\d{2}$/;
const MONTH_SHORT_LABELS = [
  'Jan',
  'Fev',
  'Mar',
  'Abr',
  'Mai',
  'Jun',
  'Jul',
  'Ago',
  'Set',
  'Out',
  'Nov',
  'Dez',
];

function round2(value) {
  return Math.round((Number(value) || 0) * 100) / 100;
}

function formatMonthShortLabel(period) {
  const [y, m] = String(period).split('-').map(Number);
  const short = MONTH_SHORT_LABELS[(m || 1) - 1] || String(m);
  return `${short}/${String(y).slice(-2)}`;
}

function calcDeltaPercent(current, previous) {
  const curr = Number(current) || 0;
  const prev = Number(previous) || 0;
  if (prev === 0) {
    return curr === 0 ? 0 : null;
  }
  return Math.round(((curr - prev) / Math.abs(prev)) * 1000) / 10;
}

function getMonthTotals(userId, period) {
  const row = db
    .prepare(`
      SELECT
        COALESCE(SUM(CASE WHEN t.type = 'income' THEN t.amount ELSE 0 END), 0) AS income_total,
        COALESCE(SUM(CASE WHEN t.type = 'income' AND t.status = 'paid' THEN t.amount ELSE 0 END), 0) AS income_paid,
        COALESCE(SUM(CASE WHEN t.type = 'expense' THEN t.amount ELSE 0 END), 0) AS expense_total,
        COALESCE(SUM(CASE WHEN t.type = 'expense' AND t.status = 'paid' THEN t.amount ELSE 0 END), 0) AS expense_paid
      FROM transactions t
      LEFT JOIN accounts a ON a.id = t.account_id AND a.user_id = t.user_id
      WHERE t.user_id = ?
        AND t.type IN ('income', 'expense')
        AND t.is_invoice_payment = 0
        AND (t.account_id IS NULL OR COALESCE(a.exclude_from_balance, 0) = 0)
        AND COALESCE(t.invoice_period, substr(t.date, 1, 7)) = ?
    `)
    .get(userId, period);

  const incomeTotal = round2(row?.income_total);
  const incomePaid = round2(row?.income_paid);
  const expenseTotal = round2(row?.expense_total);
  const expensePaid = round2(row?.expense_paid);

  return {
    income_total: incomeTotal,
    income_paid: incomePaid,
    expense_total: expenseTotal,
    expense_paid: expensePaid,
    balance: round2(incomePaid - expensePaid),
    projected: round2(incomeTotal - expenseTotal),
  };
}

function getExpensesByCategoryMap(userId, period) {
  const rows = db
    .prepare(`
      SELECT
        t.category_id,
        COALESCE(c.name, 'Sem categoria') AS name,
        COALESCE(c.color, '#64748b') AS color,
        COALESCE(c.icon, 'Tag') AS icon,
        COALESCE(SUM(t.amount), 0) AS total
      FROM transactions t
      LEFT JOIN categories c ON c.id = t.category_id AND c.user_id = t.user_id
      LEFT JOIN accounts a ON a.id = t.account_id AND a.user_id = t.user_id
      WHERE t.user_id = ?
        AND t.type = 'expense'
        AND t.is_invoice_payment = 0
        AND (t.account_id IS NULL OR COALESCE(a.exclude_from_balance, 0) = 0)
        AND COALESCE(t.invoice_period, substr(t.date, 1, 7)) = ?
      GROUP BY t.category_id
      ORDER BY total DESC
    `)
    .all(userId, period);

  return rows.map((row) => ({
    category_id: row.category_id ?? null,
    name: row.name,
    color: row.color,
    icon: row.icon,
    total: round2(row.total),
  }));
}

function getOpenInstallments(userId) {
  const rows = db
    .prepare(`
      SELECT
        t.installment_group_id,
        t.description,
        t.amount,
        t.date,
        t.status,
        t.installment_number,
        t.installment_total,
        c.name AS category_name,
        c.color AS category_color,
        cc.name AS credit_card_name,
        a.name AS account_name
      FROM transactions t
      LEFT JOIN categories c ON c.id = t.category_id AND c.user_id = t.user_id
      LEFT JOIN credit_cards cc ON cc.id = t.credit_card_id AND cc.user_id = t.user_id
      LEFT JOIN accounts a ON a.id = t.account_id AND a.user_id = t.user_id
      WHERE t.user_id = ?
        AND t.installment_group_id IS NOT NULL
        AND t.installment_group_id != ''
        AND t.installment_total > 1
        AND t.is_invoice_payment = 0
        AND t.type != 'transfer'
      ORDER BY t.installment_group_id ASC, t.installment_number ASC, t.date ASC
    `)
    .all(userId);

  const groups = new Map();
  for (const row of rows) {
    if (!groups.has(row.installment_group_id)) {
      groups.set(row.installment_group_id, []);
    }
    groups.get(row.installment_group_id).push(row);
  }

  const openInstallments = [];
  for (const [groupId, items] of groups.entries()) {
    const pendingItems = items.filter((item) => item.status === 'pending');
    if (pendingItems.length === 0) continue;

    const firstPending = pendingItems[0];
    const lastItem = items[items.length - 1];
    const maxTotal = Math.max(...items.map((item) => Number(item.installment_total) || 0));
    const remainingAmount = round2(pendingItems.reduce((sum, item) => sum + (Number(item.amount) || 0), 0));

    openInstallments.push({
      installment_group_id: groupId,
      description: firstPending.description,
      category_name: firstPending.category_name || 'Sem categoria',
      category_color: firstPending.category_color || '#64748b',
      card_or_account_name: firstPending.credit_card_name || firstPending.account_name || '—',
      current_installment: Number(firstPending.installment_number) || 1,
      total_installments: maxTotal || items.length,
      installment_amount: round2(firstPending.amount),
      remaining_count: pendingItems.length,
      remaining_amount: remainingAmount,
      last_due_date: lastItem.date,
    });
  }

  openInstallments.sort(
    (a, b) =>
      a.remaining_count - b.remaining_count ||
      String(a.last_due_date).localeCompare(String(b.last_due_date))
  );

  return openInstallments;
}

// GET /api/finance/analytics?month=YYYY-MM
router.get('/analytics', (req, res) => {
  const month = req.query.month ? String(req.query.month).trim() : getLocalDateString().slice(0, 7);
  if (!MONTH_REGEX.test(month)) {
    return res.status(400).json({ error: 'Formato de mês inválido. Use YYYY-MM.' });
  }

  const uid = req.userId;
  const previousMonth = addMonthsDateStr(`${month}-01`, -1).slice(0, 7);

  // 1. KPI comparison (current vs previous month)
  const currTotals = getMonthTotals(uid, month);
  const prevTotals = getMonthTotals(uid, previousMonth);

  const kpi_comparison = {
    income: {
      current: currTotals.income_total,
      previous: prevTotals.income_total,
      delta_percent: calcDeltaPercent(currTotals.income_total, prevTotals.income_total),
    },
    expense: {
      current: currTotals.expense_total,
      previous: prevTotals.expense_total,
      delta_percent: calcDeltaPercent(currTotals.expense_total, prevTotals.expense_total),
    },
    balance: {
      current: currTotals.balance,
      previous: prevTotals.balance,
      delta_percent: calcDeltaPercent(currTotals.balance, prevTotals.balance),
    },
    projected: {
      current: currTotals.projected,
      previous: prevTotals.projected,
      delta_percent: calcDeltaPercent(currTotals.projected, prevTotals.projected),
    },
  };

  // 2. Last 6 months evolution ending at selected month
  const monthly_evolution = [];
  for (let offset = -5; offset <= 0; offset += 1) {
    const period = addMonthsDateStr(`${month}-01`, offset).slice(0, 7);
    const totals = period === month ? currTotals : period === previousMonth ? prevTotals : getMonthTotals(uid, period);
    monthly_evolution.push({
      month: period,
      label: formatMonthShortLabel(period),
      income: totals.income_total,
      expense: totals.expense_total,
      balance: totals.projected,
    });
  }

  // 3. Expenses by category ranking (current vs previous month)
  const currCats = getExpensesByCategoryMap(uid, month);
  const prevCats = getExpensesByCategoryMap(uid, previousMonth);
  const prevCatMap = new Map(prevCats.map((c) => [c.category_id ?? 'uncat', c.total]));
  const totalExpensesCurr = currCats.reduce((sum, c) => sum + c.total, 0);

  const expenses_by_category = currCats.map((cat) => {
    const previousTotal = prevCatMap.get(cat.category_id ?? 'uncat') || 0;
    const percentOfTotal =
      totalExpensesCurr > 0 ? Math.round((cat.total / totalExpensesCurr) * 1000) / 10 : 0;
    return {
      ...cat,
      percent_of_total: percentOfTotal,
      previous_total: round2(previousTotal),
      delta_percent: calcDeltaPercent(cat.total, previousTotal),
    };
  });

  // 4. Open installments summary
  const open_installments = getOpenInstallments(uid);

  return res.json({
    month,
    previous_month: previousMonth,
    kpi_comparison,
    monthly_evolution,
    expenses_by_category,
    open_installments,
  });
});

module.exports = router;
