const express = require('express');
const { db, getLocalDateString } = require('../db');
const {
  attachmentUpload,
  removeAttachmentFile,
  resolveStoredMimeType,
  sanitizeOriginalName,
} = require('../lib/uploads');

const router = express.Router();

const VALID_TYPES = new Set(['ticket', 'event', 'payment']);
const VALID_STATUSES = new Set(['open', 'in_progress', 'waiting', 'done']);

const TASK_SELECT_WITH_META = `
  SELECT
    tasks.*,
    (SELECT COUNT(*) FROM task_comments c WHERE c.task_id = tasks.id AND c.user_id = tasks.user_id) AS comments_count,
    (SELECT COUNT(*) FROM task_attachments att WHERE att.task_id = tasks.id AND att.user_id = tasks.user_id) AS attachments_count,
    (SELECT tr.id FROM transactions tr WHERE tr.task_id = tasks.id AND tr.user_id = tasks.user_id LIMIT 1) AS linked_transaction_id
  FROM tasks
`;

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
    is_recurring: Boolean(row.is_recurring),
    recurrence_generated: Boolean(row.recurrence_generated),
    recurrence_day: row.recurrence_day ?? null,
    comments_count: row.comments_count ?? 0,
    attachments_count: row.attachments_count ?? 0,
    linked_transaction_id: row.linked_transaction_id ?? null,
  };
}

function isPaymentTask(task) {
  return task.type === 'payment' || task.category === 'Pagamentos';
}

function parseRecurrenceDay(rawDay, dueDate, isRecurring) {
  if (!isRecurring) return null;
  if (rawDay !== undefined && rawDay !== null && rawDay !== '') {
    const dayNum = Number(rawDay);
    if (!Number.isInteger(dayNum) || dayNum < 1 || dayNum > 31) {
      return { error: 'O dia de recorrência deve estar entre 1 e 31.' };
    }
    return dayNum;
  }
  if (dueDate && /^\d{4}-\d{2}-\d{2}/.test(String(dueDate))) {
    const dayFromDue = Number(String(dueDate).slice(8, 10));
    if (Number.isInteger(dayFromDue) && dayFromDue >= 1 && dayFromDue <= 31) {
      return dayFromDue;
    }
  }
  return new Date().getDate();
}

function computeNextMonthDueDate(dueDate, recurrenceDay) {
  const baseDateStr =
    dueDate && /^\d{4}-\d{2}-\d{2}/.test(String(dueDate))
      ? String(dueDate).slice(0, 10)
      : getLocalDateString();

  const [year, month, day] = baseDateStr.split('-').map(Number);
  const nextMonthFirst = new Date(year, month, 1, 12, 0, 0, 0);
  const targetYear = nextMonthFirst.getFullYear();
  const targetMonthIndex = nextMonthFirst.getMonth();
  const daysInTargetMonth = new Date(targetYear, targetMonthIndex + 1, 0).getDate();
  const desiredDay =
    Number.isInteger(recurrenceDay) && recurrenceDay >= 1 && recurrenceDay <= 31
      ? recurrenceDay
      : day;
  const clampedDay = Math.min(desiredDay, daysInTargetMonth);

  return `${targetYear}-${String(targetMonthIndex + 1).padStart(2, '0')}-${String(clampedDay).padStart(2, '0')}`;
}

function getTaskByIdWithMeta(id, userId) {
  return db
    .prepare(`${TASK_SELECT_WITH_META} WHERE tasks.id = ? AND tasks.user_id = ?`)
    .get(id, userId);
}

function validateUserFinanceRefs(userId, accountId, creditCardId) {
  let validAccountId = null;
  let validCardId = null;

  if (accountId !== undefined && accountId !== null && accountId !== '') {
    const aid = Number(accountId);
    const acc = db
      .prepare('SELECT id FROM accounts WHERE id = ? AND user_id = ?')
      .get(aid, userId);
    if (!acc) return { error: 'Conta bancária inválida para este usuário.' };
    validAccountId = acc.id;
  }

  if (creditCardId !== undefined && creditCardId !== null && creditCardId !== '') {
    const cid = Number(creditCardId);
    const card = db
      .prepare('SELECT id FROM credit_cards WHERE id = ? AND user_id = ?')
      .get(cid, userId);
    if (!card) return { error: 'Cartão de crédito inválido para este usuário.' };
    validCardId = card.id;
  }

  return { account_id: validAccountId, credit_card_id: validCardId };
}

function syncTaskTransaction(userId, task, options = {}) {
  const {
    generateTransaction,
    transactionType,
    account_id,
    credit_card_id,
  } = options;

  if (!generateTransaction || !(Number(task.amount) > 0)) return;

  const txType = transactionType === 'income' ? 'income' : 'expense';
  const txDate = task.due_date ? String(task.due_date).slice(0, 10) : getLocalDateString();
  const txStatus = task.is_paid || task.status === 'done' ? 'paid' : 'pending';

  const catRow = db
    .prepare('SELECT id FROM categories WHERE user_id = ? AND name = ?')
    .get(userId, task.category);
  const categoryId = catRow ? catRow.id : null;

  const existingTx = db
    .prepare('SELECT * FROM transactions WHERE task_id = ? AND user_id = ? LIMIT 1')
    .get(task.id, userId);

  if (existingTx) {
    db.prepare(`
      UPDATE transactions
      SET description = ?,
          amount = ?,
          type = ?,
          category_id = ?,
          date = ?,
          status = ?,
          account_id = COALESCE(?, account_id),
          credit_card_id = COALESCE(?, credit_card_id),
          updated_at = datetime('now')
      WHERE id = ? AND user_id = ?
    `).run(
      task.title,
      Number(task.amount),
      txType,
      categoryId,
      txDate,
      txStatus,
      account_id ?? null,
      credit_card_id ?? null,
      existingTx.id,
      userId
    );
  } else {
    db.prepare(`
      INSERT INTO transactions (
        user_id, description, amount, type, category_id, date, status,
        account_id, credit_card_id, task_id
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      userId,
      task.title,
      Number(task.amount),
      txType,
      categoryId,
      txDate,
      txStatus,
      account_id ?? null,
      credit_card_id ?? null,
      task.id
    );
  }
}

router.get('/', (req, res) => {
  const { category, type, priority, status, month, date, search } = req.query;
  const conditions = ['tasks.user_id = ?'];
  const params = [req.userId];

  if (category) {
    conditions.push('tasks.category = ?');
    params.push(String(category));
  }

  if (type) {
    if (!VALID_TYPES.has(String(type))) {
      return res.status(400).json({ error: 'Tipo inválido.' });
    }
    conditions.push('tasks.type = ?');
    params.push(String(type));
  }

  if (priority !== undefined && priority !== '') {
    const prioNum = Number(priority);
    if (!Number.isInteger(prioNum) || prioNum < 1 || prioNum > 5) {
      return res.status(400).json({ error: 'Prioridade deve estar entre 1 e 5.' });
    }
    conditions.push('tasks.priority = ?');
    params.push(prioNum);
  }

  if (status) {
    if (!VALID_STATUSES.has(String(status))) {
      return res.status(400).json({ error: 'Status inválido.' });
    }
    conditions.push('tasks.status = ?');
    params.push(String(status));
  }

  if (month) {
    if (!/^\d{4}-\d{2}$/.test(String(month))) {
      return res.status(400).json({ error: 'Formato de mês inválido. Use YYYY-MM.' });
    }
    conditions.push('substr(tasks.due_date, 1, 7) = ?');
    params.push(String(month));
  }

  if (date) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date))) {
      return res.status(400).json({ error: 'Formato de data inválido. Use YYYY-MM-DD.' });
    }
    conditions.push('substr(tasks.due_date, 1, 10) = ?');
    params.push(String(date));
  }

  if (search && String(search).trim()) {
    const pattern = `%${String(search).trim()}%`;
    conditions.push('(tasks.title LIKE ? OR tasks.description LIKE ?)');
    params.push(pattern, pattern);
  }

  const sql = `
    ${TASK_SELECT_WITH_META}
    WHERE ${conditions.join(' AND ')}
    ORDER BY
      tasks.priority DESC,
      CASE WHEN tasks.due_date IS NULL OR tasks.due_date = '' THEN 1 ELSE 0 END ASC,
      tasks.due_date ASC,
      tasks.created_at DESC
  `;

  const rows = db.prepare(sql).all(...params);
  return res.json(rows.map(normalizeTask));
});

router.get('/:id', (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ error: 'ID inválido.' });
  }

  const task = getTaskByIdWithMeta(id, req.userId);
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

  const isRecurring = Boolean(req.body?.is_recurring);
  const recurrenceDay = parseRecurrenceDay(req.body?.recurrence_day, dueDate, isRecurring);
  if (recurrenceDay && typeof recurrenceDay === 'object' && recurrenceDay.error) {
    return res.status(400).json({ error: recurrenceDay.error });
  }

  const generateTransaction = Boolean(req.body?.generate_transaction);
  let financeRefs = { account_id: null, credit_card_id: null };
  if (generateTransaction) {
    financeRefs = validateUserFinanceRefs(
      req.userId,
      req.body?.account_id,
      req.body?.credit_card_id
    );
    if (financeRefs.error) {
      return res.status(400).json({ error: financeRefs.error });
    }
  }

  const createTx = db.transaction(() => {
    const result = db
      .prepare(`
        INSERT INTO tasks (
          user_id, title, description, category, type, priority, status, due_date, amount, is_paid,
          is_recurring, recurrence_day, recurrence_generated
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)
      `)
      .run(
        req.userId,
        title,
        description,
        category,
        type,
        priority,
        status,
        dueDate || null,
        amount,
        isPaid ? 1 : 0,
        isRecurring ? 1 : 0,
        recurrenceDay
      );

    const taskId = Number(result.lastInsertRowid);
    const createdRow = db
      .prepare('SELECT * FROM tasks WHERE id = ? AND user_id = ?')
      .get(taskId, req.userId);

    syncTaskTransaction(req.userId, createdRow, {
      generateTransaction,
      transactionType: req.body?.transaction_type,
      account_id: financeRefs.account_id,
      credit_card_id: financeRefs.credit_card_id,
    });

    return taskId;
  });

  const taskId = createTx();
  const created = getTaskByIdWithMeta(taskId, req.userId);
  return res.status(201).json(normalizeTask(created));
});

router.put('/:id', (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ error: 'ID inválido.' });
  }

  const existing = db
    .prepare('SELECT * FROM tasks WHERE id = ? AND user_id = ?')
    .get(id, req.userId);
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

  const status = req.body?.status !== undefined ? String(req.body.status) : existing.status;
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

  const isRecurring = req.body?.is_recurring !== undefined
    ? (req.body.is_recurring ? 1 : 0)
    : existing.is_recurring;

  const rawRecurrenceDay =
    req.body?.recurrence_day !== undefined ? req.body.recurrence_day : existing.recurrence_day;
  const recurrenceDay = parseRecurrenceDay(rawRecurrenceDay, dueDate, Boolean(isRecurring));
  if (recurrenceDay && typeof recurrenceDay === 'object' && recurrenceDay.error) {
    return res.status(400).json({ error: recurrenceDay.error });
  }

  const generateTransaction = Boolean(req.body?.generate_transaction);
  let financeRefs = { account_id: null, credit_card_id: null };
  if (generateTransaction) {
    financeRefs = validateUserFinanceRefs(
      req.userId,
      req.body?.account_id,
      req.body?.credit_card_id
    );
    if (financeRefs.error) {
      return res.status(400).json({ error: financeRefs.error });
    }
  }

  const updateTx = db.transaction(() => {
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
          is_recurring = ?,
          recurrence_day = ?,
          updated_at = datetime('now')
      WHERE id = ? AND user_id = ?
    `).run(
      title,
      description,
      category,
      type,
      priority,
      status,
      dueDate,
      amount,
      isPaid,
      isRecurring,
      recurrenceDay,
      id,
      req.userId
    );

    const updatedRow = db
      .prepare('SELECT * FROM tasks WHERE id = ? AND user_id = ?')
      .get(id, req.userId);

    syncTaskTransaction(req.userId, updatedRow, {
      generateTransaction,
      transactionType: req.body?.transaction_type,
      account_id: financeRefs.account_id,
      credit_card_id: financeRefs.credit_card_id,
    });
  });

  updateTx();
  const updated = getTaskByIdWithMeta(id, req.userId);
  return res.json(normalizeTask(updated));
});

router.patch('/:id/status', (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ error: 'ID inválido.' });
  }

  const existing = db
    .prepare('SELECT * FROM tasks WHERE id = ? AND user_id = ?')
    .get(id, req.userId);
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
    WHERE id = ? AND user_id = ?
  `).run(status, nextIsPaid, id, req.userId);

  const updated = getTaskByIdWithMeta(id, req.userId);
  return res.json(normalizeTask(updated));
});

router.patch('/:id/pay', (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ error: 'ID inválido.' });
  }

  const existing = db
    .prepare('SELECT * FROM tasks WHERE id = ? AND user_id = ?')
    .get(id, req.userId);
  if (!existing) {
    return res.status(404).json({ error: 'Registro não encontrado.' });
  }

  const nextPaid = typeof req.body?.is_paid === 'boolean'
    ? (req.body.is_paid ? 1 : 0)
    : (existing.is_paid ? 0 : 1);
  const nextStatus = nextPaid ? 'done' : 'open';

  const shouldGenerateNext =
    nextPaid === 1 && existing.is_recurring === 1 && existing.recurrence_generated === 0;

  if (shouldGenerateNext) {
    const nextDueDate = computeNextMonthDueDate(existing.due_date, existing.recurrence_day);
    const applyRecurringPay = db.transaction(() => {
      db.prepare(`
        UPDATE tasks
        SET is_paid = 1,
            status = 'done',
            recurrence_generated = 1,
            updated_at = datetime('now')
        WHERE id = ? AND user_id = ?
      `).run(id, req.userId);

      // Sync linked transaction if exists
      db.prepare(`
        UPDATE transactions
        SET status = 'paid', updated_at = datetime('now')
        WHERE task_id = ? AND user_id = ?
      `).run(id, req.userId);

      const insertRes = db.prepare(`
        INSERT INTO tasks (
          user_id, title, description, category, type, priority, status, due_date, amount, is_paid,
          is_recurring, recurrence_day, recurrence_generated
        )
        VALUES (?, ?, ?, ?, ?, ?, 'open', ?, ?, 0, 1, ?, 0)
      `).run(
        req.userId,
        existing.title,
        existing.description,
        existing.category,
        existing.type,
        existing.priority,
        nextDueDate,
        existing.amount,
        existing.recurrence_day
      );

      return Number(insertRes.lastInsertRowid);
    });

    const nextId = applyRecurringPay();
    const updated = getTaskByIdWithMeta(id, req.userId);
    const createdNext = getTaskByIdWithMeta(nextId, req.userId);

    return res.json({
      ...normalizeTask(updated),
      next_occurrence: normalizeTask(createdNext),
    });
  }

  db.prepare(`
    UPDATE tasks
    SET is_paid = ?, status = ?, updated_at = datetime('now')
    WHERE id = ? AND user_id = ?
  `).run(nextPaid, nextStatus, id, req.userId);

  // Sync linked transaction if exists
  db.prepare(`
    UPDATE transactions
    SET status = ?, updated_at = datetime('now')
    WHERE task_id = ? AND user_id = ?
  `).run(nextPaid ? 'paid' : 'pending', id, req.userId);

  const updated = getTaskByIdWithMeta(id, req.userId);
  return res.json(normalizeTask(updated));
});

router.delete('/:id', (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ error: 'ID inválido.' });
  }

  // Gather stored filenames before ON DELETE CASCADE removes task_attachments rows
  const attachments = db
    .prepare('SELECT stored_name FROM task_attachments WHERE task_id = ? AND user_id = ?')
    .all(id, req.userId);

  const result = db
    .prepare('DELETE FROM tasks WHERE id = ? AND user_id = ?')
    .run(id, req.userId);

  if (result.changes === 0) {
    return res.status(404).json({ error: 'Registro não encontrado.' });
  }

  for (const att of attachments) {
    removeAttachmentFile(req.userId, att.stored_name);
  }

  return res.json({ message: 'Registro excluído com sucesso.', id });
});

// Attachments (proofs, documents, photos)
router.get('/:id/attachments', (req, res) => {
  const taskId = Number(req.params.id);
  if (!Number.isInteger(taskId) || taskId <= 0) {
    return res.status(400).json({ error: 'ID inválido.' });
  }

  const taskExists = db
    .prepare('SELECT id FROM tasks WHERE id = ? AND user_id = ?')
    .get(taskId, req.userId);
  if (!taskExists) {
    return res.status(404).json({ error: 'Registro não encontrado.' });
  }

  const rows = db
    .prepare(`
      SELECT id, task_id, original_name, mime_type, size_bytes, created_at
      FROM task_attachments
      WHERE task_id = ? AND user_id = ?
      ORDER BY created_at DESC, id DESC
    `)
    .all(taskId, req.userId);

  return res.json(rows);
});

router.post(
  '/:id/attachments',
  (req, res, next) => {
    const taskId = Number(req.params.id);
    if (!Number.isInteger(taskId) || taskId <= 0) {
      return res.status(400).json({ error: 'ID inválido.' });
    }

    const taskExists = db
      .prepare('SELECT id FROM tasks WHERE id = ? AND user_id = ?')
      .get(taskId, req.userId);
    if (!taskExists) {
      return res.status(404).json({ error: 'Registro não encontrado.' });
    }

    req.attachmentTaskId = taskId;
    return next();
  },
  (req, res, next) => {
    attachmentUpload.single('file')(req, res, (err) => {
      if (err) {
        if (err.code === 'LIMIT_FILE_SIZE') {
          return res.status(413).json({ error: 'Arquivo muito grande. O limite é de 10 MB por anexo.' });
        }
        return res.status(err.status || 400).json({ error: err.message || 'Falha no upload do arquivo.' });
      }
      return next();
    });
  },
  (req, res) => {
    if (!req.file) {
      return res.status(400).json({ error: 'Envie um arquivo no campo "file".' });
    }

    const originalName = sanitizeOriginalName(req.file.originalname);
    const mimeType = resolveStoredMimeType(originalName, req.file.mimetype);
    const sizeBytes = Number(req.file.size) || 0;

    try {
      const insertRes = db
        .prepare(`
          INSERT INTO task_attachments (user_id, task_id, original_name, stored_name, mime_type, size_bytes)
          VALUES (?, ?, ?, ?, ?, ?)
        `)
        .run(
          req.userId,
          req.attachmentTaskId,
          originalName,
          req.file.filename,
          mimeType,
          sizeBytes
        );

      db.prepare("UPDATE tasks SET updated_at = datetime('now') WHERE id = ? AND user_id = ?").run(
        req.attachmentTaskId,
        req.userId
      );

      const created = db
        .prepare(`
          SELECT id, task_id, original_name, mime_type, size_bytes, created_at
          FROM task_attachments
          WHERE id = ? AND user_id = ?
        `)
        .get(insertRes.lastInsertRowid, req.userId);

      return res.status(201).json(created);
    } catch (err) {
      removeAttachmentFile(req.userId, req.file.filename);
      return res.status(500).json({ error: err.message || 'Erro ao salvar anexo.' });
    }
  }
);

// Comments (GLPI-style follow-ups)
router.get('/:id/comments', (req, res) => {
  const taskId = Number(req.params.id);
  if (!Number.isInteger(taskId) || taskId <= 0) {
    return res.status(400).json({ error: 'ID inválido.' });
  }

  const taskExists = db
    .prepare('SELECT id FROM tasks WHERE id = ? AND user_id = ?')
    .get(taskId, req.userId);
  if (!taskExists) {
    return res.status(404).json({ error: 'Registro não encontrado.' });
  }

  const comments = db
    .prepare(`
      SELECT * FROM task_comments
      WHERE task_id = ? AND user_id = ?
      ORDER BY created_at ASC, id ASC
    `)
    .all(taskId, req.userId);

  return res.json(comments);
});

router.post('/:id/comments', (req, res) => {
  const taskId = Number(req.params.id);
  if (!Number.isInteger(taskId) || taskId <= 0) {
    return res.status(400).json({ error: 'ID inválido.' });
  }

  const taskExists = db
    .prepare('SELECT id FROM tasks WHERE id = ? AND user_id = ?')
    .get(taskId, req.userId);
  if (!taskExists) {
    return res.status(404).json({ error: 'Registro não encontrado.' });
  }

  const content = typeof req.body?.content === 'string' ? req.body.content.trim() : '';
  if (!content) {
    return res.status(400).json({ error: 'O texto do acompanhamento é obrigatório.' });
  }

  const result = db
    .prepare('INSERT INTO task_comments (user_id, task_id, content) VALUES (?, ?, ?)')
    .run(req.userId, taskId, content);

  db.prepare("UPDATE tasks SET updated_at = datetime('now') WHERE id = ? AND user_id = ?").run(
    taskId,
    req.userId
  );

  const created = db
    .prepare('SELECT * FROM task_comments WHERE id = ? AND user_id = ?')
    .get(result.lastInsertRowid, req.userId);

  return res.status(201).json(created);
});

router.delete('/:id/comments/:commentId', (req, res) => {
  const taskId = Number(req.params.id);
  const commentId = Number(req.params.commentId);
  if (!Number.isInteger(taskId) || taskId <= 0 || !Number.isInteger(commentId) || commentId <= 0) {
    return res.status(400).json({ error: 'ID inválido.' });
  }

  const result = db
    .prepare('DELETE FROM task_comments WHERE id = ? AND task_id = ? AND user_id = ?')
    .run(commentId, taskId, req.userId);

  if (result.changes === 0) {
    return res.status(404).json({ error: 'Acompanhamento não encontrado.' });
  }

  return res.json({ message: 'Acompanhamento excluído com sucesso.', id: commentId });
});

module.exports = router;
