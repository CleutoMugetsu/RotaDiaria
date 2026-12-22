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
  };
}

router.get('/', (req, res) => {
  const date = req.query.date ? String(req.query.date) : getLocalDateString();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return res.status(400).json({ error: 'Formato de data inválido. Use YYYY-MM-DD.' });
  }

  const endDate = addDays(date, 7);

  const urgentOpenCount = db
    .prepare("SELECT COUNT(*) AS count FROM tasks WHERE status != 'done' AND priority >= 4")
    .get().count;

  const totalOpenTickets = db
    .prepare("SELECT COUNT(*) AS count FROM tasks WHERE status != 'done' AND type = 'ticket'")
    .get().count;

  const routineRow = db
    .prepare(`
      SELECT
        COUNT(*) AS total,
        COALESCE(SUM(CASE WHEN rl.completed = 1 THEN 1 ELSE 0 END), 0) AS completed
      FROM daily_routines r
      LEFT JOIN routine_logs rl
        ON rl.routine_id = r.id AND rl.date = ?
      WHERE r.active = 1
    `)
    .get(date);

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
      WHERE (type = 'payment' OR category = 'Pagamentos')
        AND is_paid = 0
        AND status != 'done'
    `)
    .get();

  const weekEvents = db
    .prepare(`
      SELECT *
      FROM tasks
      WHERE status != 'done'
        AND due_date IS NOT NULL
        AND due_date != ''
        AND substr(due_date, 1, 10) BETWEEN ? AND ?
      ORDER BY due_date ASC, priority DESC
    `)
    .all(date, endDate)
    .map(normalizeTask);

  const priorityTasks = db
    .prepare(`
      SELECT *
      FROM tasks
      WHERE status != 'done'
      ORDER BY
        priority DESC,
        CASE WHEN due_date IS NULL OR due_date = '' THEN 1 ELSE 0 END ASC,
        due_date ASC,
        created_at DESC
      LIMIT 10
    `)
    .all()
    .map(normalizeTask);

  const upcomingPayments = db
    .prepare(`
      SELECT *
      FROM tasks
      WHERE (type = 'payment' OR category = 'Pagamentos')
        AND is_paid = 0
        AND status != 'done'
      ORDER BY
        CASE WHEN due_date IS NULL OR due_date = '' THEN 1 ELSE 0 END ASC,
        due_date ASC,
        priority DESC
      LIMIT 5
    `)
    .all()
    .map(normalizeTask);

  return res.json({
    date,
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
    priorityTasks,
    upcomingPayments,
    weekEvents,
  });
});

module.exports = router;
