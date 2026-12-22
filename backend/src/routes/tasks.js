const express = require('express');
const { db } = require('../db');

const router = express.Router();

const VALID_TYPES = new Set(['ticket', 'event', 'payment']);
const VALID_STATUSES = new Set(['open', 'in_progress', 'waiting', 'done']);

function inferTypeFromCategory(category) {
  if (category === 'Pagamentos') return 'payment';
  if (category === 'Datas Importantes') return 'event';
  return 'ticket';
}

function normalizeTask(row) {
  if (!row) return null;
  return {
    ...row,
    is_paid: Boolean(row.is_paid),
  };
}

function isPaymentTask(task) {
  return task.type === 'payment' || task.category === 'Pagamentos';
}

router.get('/', (req, res) => {
  const { category, type, priority, status, month, date, search } = req.query;
  const conditions = [];
  const params = [];

  if (category) {
    conditions.push('category = ?');
    params.push(String(category));
  }

  if (type) {
    if (!VALID_TYPES.has(String(type))) {
      return res.status(400).json({ error: 'Tipo inválido.' });
    }
    conditions.push('type = ?');
    params.push(String(type));
  }

  if (priority !== undefined && priority !== '') {
    const prioNum = Number(priority);
    if (!Number.isInteger(prioNum) || prioNum < 1 || prioNum > 5) {
      return res.status(400).json({ error: 'Prioridade deve estar entre 1 e 5.' });
    }
    conditions.push('priority = ?');
    params.push(prioNum);
  }

  if (status) {
    if (!VALID_STATUSES.has(String(status))) {
      return res.status(400).json({ error: 'Status inválido.' });
    }
    conditions.push('status = ?');
    params.push(String(status));
  }

  if (month) {
    if (!/^\d{4}-\d{2}$/.test(String(month))) {
      return res.status(400).json({ error: 'Formato de mês inválido. Use YYYY-MM.' });
    }
    conditions.push('substr(due_date, 1, 7) = ?');
    params.push(String(month));
  }

  if (date) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date))) {
      return res.status(400).json({ error: 'Formato de data inválido. Use YYYY-MM-DD.' });
    }
    conditions.push('substr(due_date, 1, 10) = ?');
    params.push(String(date));
  }

  if (search && String(search).trim()) {
    const pattern = `%${String(search).trim()}%`;
    conditions.push('(title LIKE ? OR description LIKE ?)');
    params.push(pattern, pattern);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const sql = `
    SELECT * FROM tasks
    ${whereClause}
    ORDER BY
      priority DESC,
      CASE WHEN due_date IS NULL OR due_date = '' THEN 1 ELSE 0 END ASC,
      due_date ASC,
      created_at DESC
  `;

  const rows = db.prepare(sql).all(...params);
  return res.json(rows.map(normalizeTask));
});

router.get('/:id', (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ error: 'ID inválido.' });
  }

  const task = db.prepare('SELECT * FROM tasks WHERE id = ?').get(id);
  if (!task) {
    return res.status(404).json({ error: 'Registro não encontrado.' });
  }

  return res.json(normalizeTask(task));
});

router.post('/', (req, res) => {
  const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
  const description = typeof req.body?.description === 'string' ? req.body.description.trim() : '';
  const category = typeof req.body?.category === 'string' ? req.body.category.trim() : '';

  if (!title) {
    return res.status(400).json({ error: 'O título é obrigatório.' });
  }
  if (!category) {
    return res.status(400).json({ error: 'A categoria é obrigatória.' });
  }

  const type = req.body?.type ? String(req.body.type) : inferTypeFromCategory(category);
  if (!VALID_TYPES.has(type)) {
    return res.status(400).json({ error: 'Tipo inválido. Use ticket, event ou payment.' });
  }

  const priority = req.body?.priority !== undefined ? Number(req.body.priority) : 3;
  if (!Number.isInteger(priority) || priority < 1 || priority > 5) {
    return res.status(400).json({ error: 'Prioridade deve ser um inteiro entre 1 e 5.' });
  }

  const isPaid = Boolean(req.body?.is_paid);
  let status = req.body?.status ? String(req.body.status) : 'open';
  if (!VALID_STATUSES.has(status)) {
    return res.status(400).json({ error: 'Status inválido.' });
  }
  if (isPaid) {
    status = 'done';
  }

  const dueDate = req.body?.due_date ? String(req.body.due_date).trim() : null;
  let amount = null;
  if (req.body?.amount !== undefined && req.body?.amount !== null && req.body?.amount !== '') {
    const parsedAmount = Number(req.body.amount);
    if (!Number.isFinite(parsedAmount) || parsedAmount < 0) {
      return res.status(400).json({ error: 'Valor inválido.' });
    }
    amount = parsedAmount;
  }

  const result = db
    .prepare(`
      INSERT INTO tasks (title, description, category, type, priority, status, due_date, amount, is_paid)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `)
    .run(title, description, category, type, priority, status, dueDate || null, amount, isPaid ? 1 : 0);

  const created = db.prepare('SELECT * FROM tasks WHERE id = ?').get(result.lastInsertRowid);
  return res.status(201).json(normalizeTask(created));
});

router.put('/:id', (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ error: 'ID inválido.' });
  }

  const existing = db.prepare('SELECT * FROM tasks WHERE id = ?').get(id);
  if (!existing) {
    return res.status(404).json({ error: 'Registro não encontrado.' });
  }

  const title = req.body?.title !== undefined ? String(req.body.title).trim() : existing.title;
  if (!title) {
    return res.status(400).json({ error: 'O título não pode ficar vazio.' });
  }

  const description = req.body?.description !== undefined
    ? String(req.body.description).trim()
    : existing.description;

  const category = req.body?.category !== undefined
    ? String(req.body.category).trim()
    : existing.category;
  if (!category) {
    return res.status(400).json({ error: 'A categoria não pode ficar vazia.' });
  }

  const type = req.body?.type !== undefined ? String(req.body.type) : existing.type;
  if (!VALID_TYPES.has(type)) {
    return res.status(400).json({ error: 'Tipo inválido.' });
  }

  const priority = req.body?.priority !== undefined ? Number(req.body.priority) : existing.priority;
  if (!Number.isInteger(priority) || priority < 1 || priority > 5) {
    return res.status(400).json({ error: 'Prioridade deve ser um inteiro entre 1 e 5.' });
  }

  let status = req.body?.status !== undefined ? String(req.body.status) : existing.status;
  if (!VALID_STATUSES.has(status)) {
    return res.status(400).json({ error: 'Status inválido.' });
  }

  const dueDate = req.body?.due_date !== undefined
    ? (req.body.due_date ? String(req.body.due_date).trim() : null)
    : existing.due_date;

  let amount = existing.amount;
  if (req.body?.amount !== undefined) {
    if (req.body.amount === null || req.body.amount === '') {
      amount = null;
    } else {
      const parsedAmount = Number(req.body.amount);
      if (!Number.isFinite(parsedAmount) || parsedAmount < 0) {
        return res.status(400).json({ error: 'Valor inválido.' });
      }
      amount = parsedAmount;
    }
  }

  let isPaid = existing.is_paid;
  if (req.body?.is_paid !== undefined) {
    isPaid = req.body.is_paid ? 1 : 0;
  } else if (req.body?.status !== undefined && (type === 'payment' || category === 'Pagamentos')) {
    isPaid = status === 'done' ? 1 : 0;
  }

  db.prepare(`
    UPDATE tasks
    SET title = ?,
        description = ?,
        category = ?,
        type = ?,
        priority = ?,
        status = ?,
        due_date = ?,
        amount = ?,
        is_paid = ?,
        updated_at = datetime('now')
    WHERE id = ?
  `).run(title, description, category, type, priority, status, dueDate, amount, isPaid, id);

  const updated = db.prepare('SELECT * FROM tasks WHERE id = ?').get(id);
  return res.json(normalizeTask(updated));
});

router.patch('/:id/status', (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ error: 'ID inválido.' });
  }

  const existing = db.prepare('SELECT * FROM tasks WHERE id = ?').get(id);
  if (!existing) {
    return res.status(404).json({ error: 'Registro não encontrado.' });
  }

  const status = req.body?.status ? String(req.body.status) : '';
  if (!VALID_STATUSES.has(status)) {
    return res.status(400).json({ error: 'Status inválido. Use open, in_progress, waiting ou done.' });
  }

  const nextIsPaid = isPaymentTask(existing) ? (status === 'done' ? 1 : 0) : existing.is_paid;

  db.prepare(`
    UPDATE tasks
    SET status = ?, is_paid = ?, updated_at = datetime('now')
    WHERE id = ?
  `).run(status, nextIsPaid, id);

  const updated = db.prepare('SELECT * FROM tasks WHERE id = ?').get(id);
  return res.json(normalizeTask(updated));
});

router.patch('/:id/pay', (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ error: 'ID inválido.' });
  }

  const existing = db.prepare('SELECT * FROM tasks WHERE id = ?').get(id);
  if (!existing) {
    return res.status(404).json({ error: 'Registro não encontrado.' });
  }

  const nextPaid = typeof req.body?.is_paid === 'boolean'
    ? (req.body.is_paid ? 1 : 0)
    : (existing.is_paid ? 0 : 1);
  const nextStatus = nextPaid ? 'done' : 'open';

  db.prepare(`
    UPDATE tasks
    SET is_paid = ?, status = ?, updated_at = datetime('now')
    WHERE id = ?
  `).run(nextPaid, nextStatus, id);

  const updated = db.prepare('SELECT * FROM tasks WHERE id = ?').get(id);
  return res.json(normalizeTask(updated));
});

router.delete('/:id', (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ error: 'ID inválido.' });
  }

  const result = db.prepare('DELETE FROM tasks WHERE id = ?').run(id);
  if (result.changes === 0) {
    return res.status(404).json({ error: 'Registro não encontrado.' });
  }

  return res.json({ message: 'Registro excluído com sucesso.', id });
});

module.exports = router;
