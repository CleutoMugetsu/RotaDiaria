const express = require('express');
const { db, getLocalDateString } = require('../db');

const router = express.Router();

const VALID_TIMES = new Set(['manhã', 'tarde', 'noite', 'qualquer']);

function isValidDateString(value) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);
}

function getRoutineSummaryForDate(userId, date) {
  const row = db
    .prepare(`
      SELECT
        COUNT(*) AS total,
        COALESCE(SUM(CASE WHEN rl.completed = 1 THEN 1 ELSE 0 END), 0) AS completed
      FROM daily_routines r
      LEFT JOIN routine_logs rl
        ON rl.routine_id = r.id AND rl.date = ? AND rl.user_id = ?
      WHERE r.user_id = ? AND r.active = 1
    `)
    .get(date, userId, userId);

  const total = row?.total || 0;
  const completed = row?.completed || 0;
  const percentage = total > 0 ? Math.round((completed / total) * 100) : 0;

  return { total, completed, percentage };
}

router.get('/', (req, res) => {
  const { active } = req.query;
  let sql = 'SELECT * FROM daily_routines WHERE user_id = ?';
  const params = [req.userId];

  if (active === 'true' || active === '1') {
    sql += ' AND active = 1';
  } else if (active === 'false' || active === '0') {
    sql += ' AND active = 0';
  }

  sql += `
    ORDER BY
      CASE time_of_day
        WHEN 'manhã' THEN 1
        WHEN 'tarde' THEN 2
        WHEN 'noite' THEN 3
        ELSE 4
      END ASC,
      id ASC
  `;

  const rows = db.prepare(sql).all(...params).map((r) => ({
    ...r,
    active: Boolean(r.active),
  }));

  return res.json(rows);
});

router.get('/today', (req, res) => {
  const date = req.query.date ? String(req.query.date) : getLocalDateString();
  if (!isValidDateString(date)) {
    return res.status(400).json({ error: 'Formato de data inválido. Use YYYY-MM-DD.' });
  }

  const routines = db
    .prepare(`
      SELECT
        r.id,
        r.title,
        r.category,
        r.time_of_day,
        r.active,
        r.created_at,
        COALESCE(rl.completed, 0) AS completed
      FROM daily_routines r
      LEFT JOIN routine_logs rl
        ON rl.routine_id = r.id AND rl.date = ? AND rl.user_id = ?
      WHERE r.user_id = ? AND r.active = 1
      ORDER BY
        CASE r.time_of_day
          WHEN 'manhã' THEN 1
          WHEN 'tarde' THEN 2
          WHEN 'noite' THEN 3
          ELSE 4
        END ASC,
        r.id ASC
    `)
    .all(date, req.userId, req.userId)
    .map((r) => ({
      ...r,
      active: Boolean(r.active),
      completed: Boolean(r.completed),
    }));

  const total = routines.length;
  const completed = routines.filter((r) => r.completed).length;
  const percentage = total > 0 ? Math.round((completed / total) * 100) : 0;

  return res.json({
    date,
    routines,
    summary: { total, completed, percentage },
  });
});

router.get('/history', (req, res) => {
  const rawDays = req.query.days !== undefined ? Number(req.query.days) : 7;
  const days = Number.isFinite(rawDays) ? Math.min(90, Math.max(1, Math.floor(rawDays))) : 7;

  const activeCountRow = db
    .prepare('SELECT COUNT(*) AS total FROM daily_routines WHERE user_id = ? AND active = 1')
    .get(req.userId);
  const activeTotal = activeCountRow?.total || 0;

  const history = [];
  const today = new Date();
  today.setHours(12, 0, 0, 0);

  const countCompletedStmt = db.prepare(`
    SELECT COUNT(*) AS completed
    FROM routine_logs rl
    INNER JOIN daily_routines r ON r.id = rl.routine_id
    WHERE rl.user_id = ? AND r.user_id = ? AND rl.date = ? AND rl.completed = 1 AND r.active = 1
  `);

  for (let i = days - 1; i >= 0; i -= 1) {
    const d = new Date(today);
    d.setDate(today.getDate() - i);
    const dateStr = getLocalDateString(d);
    const completed = countCompletedStmt.get(req.userId, req.userId, dateStr)?.completed || 0;
    const percentage = activeTotal > 0 ? Math.round((completed / activeTotal) * 100) : 0;

    history.push({
      date: dateStr,
      total: activeTotal,
      completed,
      percentage,
    });
  }

  return res.json(history);
});

router.post('/', (req, res) => {
  const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
  const category = typeof req.body?.category === 'string' ? req.body.category.trim() : '';
  const timeOfDay = req.body?.time_of_day ? String(req.body.time_of_day) : 'qualquer';
  const active = req.body?.active === undefined ? 1 : (req.body.active ? 1 : 0);

  if (!title) {
    return res.status(400).json({ error: 'O título da rotina é obrigatório.' });
  }
  if (!category) {
    return res.status(400).json({ error: 'A categoria é obrigatória.' });
  }
  if (!VALID_TIMES.has(timeOfDay)) {
    return res.status(400).json({ error: 'Período inválido. Use manhã, tarde, noite ou qualquer.' });
  }

  const result = db
    .prepare(
      'INSERT INTO daily_routines (user_id, title, category, time_of_day, active) VALUES (?, ?, ?, ?, ?)'
    )
    .run(req.userId, title, category, timeOfDay, active);

  const created = db
    .prepare('SELECT * FROM daily_routines WHERE id = ? AND user_id = ?')
    .get(result.lastInsertRowid, req.userId);

  return res.status(201).json({
    ...created,
    active: Boolean(created.active),
  });
});

router.put('/:id', (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ error: 'ID inválido.' });
  }

  const existing = db
    .prepare('SELECT * FROM daily_routines WHERE id = ? AND user_id = ?')
    .get(id, req.userId);
  if (!existing) {
    return res.status(404).json({ error: 'Rotina não encontrada.' });
  }

  const title = req.body?.title !== undefined ? String(req.body.title).trim() : existing.title;
  if (!title) {
    return res.status(400).json({ error: 'O título não pode ficar vazio.' });
  }

  const category = req.body?.category !== undefined
    ? String(req.body.category).trim()
    : existing.category;
  if (!category) {
    return res.status(400).json({ error: 'A categoria não pode ficar vazia.' });
  }

  const timeOfDay = req.body?.time_of_day !== undefined
    ? String(req.body.time_of_day)
    : existing.time_of_day;
  if (!VALID_TIMES.has(timeOfDay)) {
    return res.status(400).json({ error: 'Período inválido.' });
  }

  const active = req.body?.active !== undefined ? (req.body.active ? 1 : 0) : existing.active;

  db.prepare(`
    UPDATE daily_routines
    SET title = ?, category = ?, time_of_day = ?, active = ?
    WHERE id = ? AND user_id = ?
  `).run(title, category, timeOfDay, active, id, req.userId);

  const updated = db
    .prepare('SELECT * FROM daily_routines WHERE id = ? AND user_id = ?')
    .get(id, req.userId);

  return res.json({
    ...updated,
    active: Boolean(updated.active),
  });
});

router.delete('/:id', (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ error: 'ID inválido.' });
  }

  const result = db
    .prepare('DELETE FROM daily_routines WHERE id = ? AND user_id = ?')
    .run(id, req.userId);

  if (result.changes === 0) {
    return res.status(404).json({ error: 'Rotina não encontrada.' });
  }

  return res.json({ message: 'Rotina excluída com sucesso.', id });
});

router.post('/:id/toggle', (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ error: 'ID inválido.' });
  }

  const existingRoutine = db
    .prepare('SELECT * FROM daily_routines WHERE id = ? AND user_id = ?')
    .get(id, req.userId);
  if (!existingRoutine) {
    return res.status(404).json({ error: 'Rotina não encontrada.' });
  }

  const date = req.body?.date ? String(req.body.date) : getLocalDateString();
  if (!isValidDateString(date)) {
    return res.status(400).json({ error: 'Formato de data inválido. Use YYYY-MM-DD.' });
  }

  let completed;
  if (typeof req.body?.completed === 'boolean') {
    completed = req.body.completed ? 1 : 0;
  } else {
    const existingLog = db
      .prepare('SELECT completed FROM routine_logs WHERE routine_id = ? AND date = ? AND user_id = ?')
      .get(id, date, req.userId);
    completed = existingLog && existingLog.completed ? 0 : 1;
  }

  db.prepare(`
    INSERT INTO routine_logs (user_id, routine_id, date, completed)
    VALUES (?, ?, ?, ?)
    ON CONFLICT(routine_id, date) DO UPDATE SET completed = excluded.completed, user_id = excluded.user_id
  `).run(req.userId, id, date, completed);

  const summary = getRoutineSummaryForDate(req.userId, date);
  return res.json({
    routine_id: id,
    date,
    completed: Boolean(completed),
    summary,
  });
});

module.exports = router;
