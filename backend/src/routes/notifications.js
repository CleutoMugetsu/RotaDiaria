const express = require('express');
const { db, getLocalDateString } = require('../db');
const { addDaysDateStr, addMonthsDateStr } = require('../lib/recurrence');

const router = express.Router();

function buildClampedDate(period, day) {
  const [y, m] = String(period).split('-').map(Number);
  const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const safeDay = Math.min(Math.max(1, Number(day) || 1), daysInMonth);
  return `${y}-${String(m).padStart(2, '0')}-${String(safeDay).padStart(2, '0')}`;
}

function diffDaysUtc(targetDateStr, baseDateStr) {
  const [ty, tm, td] = String(targetDateStr).slice(0, 10).split('-').map(Number);
  const [by, bm, bd] = String(baseDateStr).slice(0, 10).split('-').map(Number);
  return Math.round((Date.UTC(ty, tm - 1, td) - Date.UTC(by, bm - 1, bd)) / 86400000);
}

router.get('/summary', (req, res) => {
  const rawDate = typeof req.query.date === 'string' ? req.query.date.trim() : '';
  const today = /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? rawDate : getLocalDateString();
  const tomorrow = addDaysDateStr(today, 1);
  const in3Days = addDaysDateStr(today, 3);
  const in5Days = addDaysDateStr(today, 5);
  const uid = req.userId;

  // 1. Open tasks: overdue, due today/tomorrow, or urgent (priority >= 5)
  const taskRows = db
    .prepare(`
      SELECT id, title, category, type, priority, status, due_date, amount
      FROM tasks
      WHERE user_id = ?
        AND status != 'done'
        AND (
          priority >= 5
          OR (due_date IS NOT NULL AND due_date != '' AND substr(due_date, 1, 10) <= ?)
        )
      ORDER BY
        CASE
          WHEN due_date IS NOT NULL AND due_date != '' AND substr(due_date, 1, 10) < ? THEN 0
          WHEN priority >= 5 THEN 1
          WHEN substr(due_date, 1, 10) = ? THEN 2
          ELSE 3
        END ASC,
        priority DESC,
        CASE WHEN due_date IS NULL OR due_date = '' THEN 1 ELSE 0 END ASC,
        due_date ASC
      LIMIT 30
    `)
    .all(uid, tomorrow, today, today);

  const tasks = taskRows.map((row) => {
    const duePart = row.due_date ? String(row.due_date).slice(0, 10) : null;
    let reason = 'urgent';
    let severity = 'warning';
    let days_diff = null;

    if (duePart) {
      days_diff = diffDaysUtc(duePart, today);
      if (days_diff < 0) {
        reason = 'overdue';
        severity = 'critical';
      } else if (days_diff === 0) {
        reason = 'due_today';
        severity = row.priority >= 4 ? 'critical' : 'warning';
      } else if (days_diff === 1) {
        reason = 'due_tomorrow';
        severity = row.priority >= 5 ? 'critical' : 'warning';
      }
    } else if (row.priority >= 5) {
      reason = 'urgent';
      severity = 'critical';
    }

    return {
      ...row,
      due_date: duePart,
      reason,
      severity,
      days_diff,
    };
  });

  // 2. Pending transactions (excluding invoice payments & credit card items) due <= today + 3 days
  const txRows = db
    .prepare(`
      SELECT
        t.id,
        t.description,
        t.amount,
        t.type,
        t.date,
        t.status,
        c.name AS category_name,
        c.color AS category_color,
        a.name AS account_name
      FROM transactions t
      LEFT JOIN categories c ON c.id = t.category_id AND c.user_id = t.user_id
      LEFT JOIN accounts a ON a.id = t.account_id AND a.user_id = t.user_id
      WHERE t.user_id = ?
        AND t.status = 'pending'
        AND t.is_invoice_payment = 0
        AND t.credit_card_id IS NULL
        AND substr(t.date, 1, 10) <= ?
      ORDER BY t.date ASC, t.id ASC
      LIMIT 30
    `)
    .all(uid, in3Days);

  const transactions = txRows.map((row) => {
    const datePart = String(row.date).slice(0, 10);
    const days_diff = diffDaysUtc(datePart, today);
    let reason = 'due_soon';
    let severity = 'info';

    if (days_diff < 0) {
      reason = 'overdue';
      severity = 'critical';
    } else if (days_diff === 0) {
      reason = 'due_today';
      severity = 'warning';
    } else {
      reason = 'due_soon';
      severity = 'info';
    }

    return {
      ...row,
      date: datePart,
      reason,
      severity,
      days_diff,
    };
  });

  // 3. Credit card invoices (unpaid, total > 0) for prev, current, and next month
  const currentMonth = today.slice(0, 7);
  const periods = [
    addMonthsDateStr(`${currentMonth}-01`, -1).slice(0, 7),
    currentMonth,
    addMonthsDateStr(`${currentMonth}-01`, 1).slice(0, 7),
  ];

  const cards = db
    .prepare('SELECT id, name, closing_day, due_day, color FROM credit_cards WHERE user_id = ? ORDER BY id ASC')
    .all(uid);

  const invoiceStatusStmt = db.prepare(`
    SELECT status FROM card_invoices
    WHERE user_id = ? AND credit_card_id = ? AND period = ?
  `);

  const invoiceTotalStmt = db.prepare(`
    SELECT COALESCE(SUM(CASE WHEN type = 'expense' THEN amount ELSE -amount END), 0) AS total
    FROM transactions
    WHERE user_id = ?
      AND credit_card_id = ?
      AND is_invoice_payment = 0
      AND COALESCE(invoice_period, substr(date, 1, 7)) = ?
  `);

  const card_invoices = [];
  for (const card of cards) {
    for (const period of periods) {
      const inv = invoiceStatusStmt.get(uid, card.id, period);
      if (inv?.status === 'paid') continue;

      const totalRow = invoiceTotalStmt.get(uid, card.id, period);
      const amount = Math.max(0, Number(totalRow?.total) || 0);
      if (amount <= 0) continue;

      const dueDate = buildClampedDate(period, card.due_day);
      const closingBasePeriod =
        card.due_day < card.closing_day
          ? addMonthsDateStr(`${period}-01`, -1).slice(0, 7)
          : period;
      const closingDate = buildClampedDate(closingBasePeriod, card.closing_day);

      const dueDiff = diffDaysUtc(dueDate, today);
      const closingDiff = diffDaysUtc(closingDate, today);

      let reason = null;
      let severity = null;
      let days_diff = dueDiff;

      if (dueDiff < 0) {
        reason = 'overdue';
        severity = 'critical';
      } else if (dueDiff === 0) {
        reason = 'due_today';
        severity = 'warning';
      } else if (dueDate <= in5Days) {
        reason = 'due_soon';
        severity = 'warning';
      } else if (closingDiff >= 0 && closingDate <= in3Days) {
        reason = 'closing_soon';
        severity = 'info';
        days_diff = closingDiff;
      }

      if (reason) {
        card_invoices.push({
          credit_card_id: card.id,
          card_name: card.name,
          color: card.color,
          period,
          amount,
          due_date: dueDate,
          closing_date: closingDate,
          reason,
          severity,
          days_diff,
        });
      }
    }
  }

  const severityRank = { critical: 0, warning: 1, info: 2 };
  card_invoices.sort(
    (a, b) =>
      (severityRank[a.severity] ?? 3) - (severityRank[b.severity] ?? 3) ||
      a.due_date.localeCompare(b.due_date)
  );

  const criticalCount =
    tasks.filter((t) => t.severity === 'critical').length +
    transactions.filter((t) => t.severity === 'critical').length +
    card_invoices.filter((i) => i.severity === 'critical').length;

  return res.json({
    date: today,
    counts: {
      total: tasks.length + transactions.length + card_invoices.length,
      critical: criticalCount,
      tasks: tasks.length,
      transactions: transactions.length,
      card_invoices: card_invoices.length,
    },
    tasks,
    transactions,
    card_invoices,
  });
});

module.exports = router;
