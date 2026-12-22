const fs = require('fs');
const express = require('express');
const { db, dbPath, getLocalDateString, seedDefaultCategoriesForUser } = require('../db');
const { requireAdmin } = require('../middleware/auth');
const { removeUserAttachmentDir } = require('../lib/uploads');
const {
  getAutoBackupConfig,
  getSchedulerStatus,
  listAutoBackups,
  resolveAutoBackupPath,
  runAutoBackup,
  deleteAutoBackup,
} = require('../lib/autoBackup');

const router = express.Router();

router.get('/export', (req, res) => {
  const uid = req.userId;
  const payload = {
    version: 6,
    exported_at: new Date().toISOString(),
    data: {
      categories: db.prepare('SELECT * FROM categories WHERE user_id = ? ORDER BY id ASC').all(uid),
      budgets: db.prepare('SELECT * FROM budgets WHERE user_id = ? ORDER BY id ASC').all(uid),
      future_purchases: db
        .prepare('SELECT * FROM future_purchases WHERE user_id = ? ORDER BY id ASC')
        .all(uid),
      tasks: db.prepare('SELECT * FROM tasks WHERE user_id = ? ORDER BY id ASC').all(uid),
      task_comments: db
        .prepare('SELECT * FROM task_comments WHERE user_id = ? ORDER BY id ASC')
        .all(uid),
      daily_routines: db
        .prepare('SELECT * FROM daily_routines WHERE user_id = ? ORDER BY id ASC')
        .all(uid),
      routine_logs: db
        .prepare('SELECT * FROM routine_logs WHERE user_id = ? ORDER BY id ASC')
        .all(uid),
      accounts: db.prepare('SELECT * FROM accounts WHERE user_id = ? ORDER BY id ASC').all(uid),
      credit_cards: db
        .prepare('SELECT * FROM credit_cards WHERE user_id = ? ORDER BY id ASC')
        .all(uid),
      card_invoices: db
        .prepare('SELECT * FROM card_invoices WHERE user_id = ? ORDER BY id ASC')
        .all(uid),
      transactions: db
        .prepare('SELECT * FROM transactions WHERE user_id = ? ORDER BY id ASC')
        .all(uid),
    },
  };

  const filename = `rotina-backup-${getLocalDateString()}.json`;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  return res.send(JSON.stringify(payload, null, 2));
});

router.get('/sqlite', (_req, res) => {
  const filename = `rotina-database-${getLocalDateString()}.sqlite`;
  return res.download(dbPath, filename);
});

// Admin-only automatic server backups
router.get('/auto', requireAdmin, (_req, res) => {
  return res.json({
    config: getAutoBackupConfig(),
    scheduler: getSchedulerStatus(),
    backups: listAutoBackups(),
  });
});

router.post('/auto/run', requireAdmin, async (_req, res) => {
  try {
    const result = await runAutoBackup();
    return res.status(201).json({
      message: 'Snapshot gerado com sucesso.',
      ...result,
    });
  } catch (err) {
    return res.status(500).json({ error: err.message || 'Erro ao gerar snapshot.' });
  }
});

router.get('/auto/:filename', requireAdmin, (req, res) => {
  const filename = String(req.params.filename || '');
  const filePath = resolveAutoBackupPath(filename);
  if (!filePath) {
    return res.status(400).json({ error: 'Nome de arquivo de backup inválido.' });
  }
  if (!fs.existsSync(filePath)) {
    return res.status(404).json({ error: 'Snapshot não encontrado.' });
  }

  res.setHeader('Content-Type', 'application/x-sqlite3');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  return res.sendFile(filePath);
});

router.delete('/auto/:filename', requireAdmin, (req, res) => {
  const filename = String(req.params.filename || '');
  const result = deleteAutoBackup(filename);
  if (!result.valid) {
    return res.status(400).json({ error: 'Nome de arquivo de backup inválido.' });
  }
  if (!result.deleted) {
    return res.status(404).json({ error: 'Snapshot não encontrado.' });
  }
  return res.json({ message: 'Snapshot excluído com sucesso.', filename });
});

router.post('/import', (req, res) => {
  const data = req.body?.data;
  if (
    !data ||
    !Array.isArray(data.categories) ||
    !Array.isArray(data.tasks) ||
    !Array.isArray(data.daily_routines) ||
    !Array.isArray(data.routine_logs)
  ) {
    return res.status(400).json({
      error: 'Arquivo de backup inválido. Verifique se é um JSON exportado pelo Rotina.',
    });
  }

  const uid = req.userId;
  const taskComments = Array.isArray(data.task_comments) ? data.task_comments : [];
  const accounts = Array.isArray(data.accounts) ? data.accounts : [];
  const creditCards = Array.isArray(data.credit_cards) ? data.credit_cards : [];
  const cardInvoices = Array.isArray(data.card_invoices) ? data.card_invoices : [];
  const budgets = Array.isArray(data.budgets) ? data.budgets : [];
  const futurePurchases = Array.isArray(data.future_purchases) ? data.future_purchases : [];
  const transactions = Array.isArray(data.transactions) ? data.transactions : [];

  const restore = db.transaction(() => {
    // Clean up physical attachment files for this user before cascading DB deletes
    removeUserAttachmentDir(uid);

    // Delete strictly this user's data
    db.prepare('DELETE FROM future_purchases WHERE user_id = ?').run(uid);
    db.prepare('DELETE FROM transactions WHERE user_id = ?').run(uid);
    db.prepare('DELETE FROM card_invoices WHERE user_id = ?').run(uid);
    db.prepare('DELETE FROM budgets WHERE user_id = ?').run(uid);
    db.prepare('DELETE FROM routine_logs WHERE user_id = ?').run(uid);
    db.prepare('DELETE FROM task_comments WHERE user_id = ?').run(uid);
    db.prepare('DELETE FROM tasks WHERE user_id = ?').run(uid);
    db.prepare('DELETE FROM daily_routines WHERE user_id = ?').run(uid);
    db.prepare('DELETE FROM credit_cards WHERE user_id = ?').run(uid);
    db.prepare('DELETE FROM accounts WHERE user_id = ?').run(uid);
    db.prepare('DELETE FROM categories WHERE user_id = ?').run(uid);

    const categoryIdMap = new Map();
    const taskIdMap = new Map();
    const routineIdMap = new Map();
    const accountIdMap = new Map();
    const cardIdMap = new Map();
    const invoiceIdMap = new Map();
    const transactionIdMap = new Map();

    const insertCategory = db.prepare(`
      INSERT OR IGNORE INTO categories (user_id, name, color, icon, type, created_at)
      VALUES (?, ?, ?, ?, ?, COALESCE(?, datetime('now')))
    `);
    const findCategory = db.prepare('SELECT id FROM categories WHERE user_id = ? AND name = ?');
    for (const c of data.categories) {
      const catType = c.type === 'task' || c.type === 'finance' || c.type === 'both' ? c.type : 'both';
      insertCategory.run(uid, c.name, c.color || '#64748b', c.icon || 'Tag', catType, c.created_at || null);
      const inserted = findCategory.get(uid, c.name);
      if (inserted && c.id !== undefined) {
        categoryIdMap.set(c.id, inserted.id);
      }
    }

    const insertTask = db.prepare(`
      INSERT INTO tasks (
        user_id, title, description, category, type, priority, status, due_date,
        amount, is_paid, is_recurring, recurrence_day, recurrence_generated,
        created_at, updated_at
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, COALESCE(?, datetime('now')), COALESCE(?, datetime('now')))
    `);
    for (const t of data.tasks) {
      const r = insertTask.run(
        uid,
        t.title,
        t.description || '',
        t.category,
        t.type || 'ticket',
        t.priority ?? 3,
        t.status || 'open',
        t.due_date || null,
        t.amount ?? null,
        t.is_paid ? 1 : 0,
        t.is_recurring ? 1 : 0,
        t.recurrence_day ?? null,
        t.recurrence_generated ? 1 : 0,
        t.created_at || null,
        t.updated_at || null
      );
      if (t.id !== undefined) taskIdMap.set(t.id, Number(r.lastInsertRowid));
    }

    const insertComment = db.prepare(`
      INSERT INTO task_comments (user_id, task_id, content, created_at)
      VALUES (?, ?, ?, COALESCE(?, datetime('now')))
    `);
    for (const cm of taskComments) {
      const mappedTaskId = taskIdMap.get(cm.task_id);
      if (mappedTaskId) {
        insertComment.run(uid, mappedTaskId, cm.content, cm.created_at || null);
      }
    }

    const insertRoutine = db.prepare(`
      INSERT INTO daily_routines (user_id, title, category, time_of_day, active, created_at)
      VALUES (?, ?, ?, ?, ?, COALESCE(?, datetime('now')))
    `);
    for (const r of data.daily_routines) {
      const resInsert = insertRoutine.run(
        uid,
        r.title,
        r.category,
        r.time_of_day || 'qualquer',
        r.active === undefined ? 1 : (r.active ? 1 : 0),
        r.created_at || null
      );
      if (r.id !== undefined) routineIdMap.set(r.id, Number(resInsert.lastInsertRowid));
    }

    const insertLog = db.prepare(`
      INSERT OR IGNORE INTO routine_logs (user_id, routine_id, date, completed)
      VALUES (?, ?, ?, ?)
    `);
    for (const l of data.routine_logs) {
      const mappedRoutineId = routineIdMap.get(l.routine_id);
      if (mappedRoutineId) {
        insertLog.run(uid, mappedRoutineId, l.date, l.completed ? 1 : 0);
      }
    }

    const insertAccount = db.prepare(`
      INSERT INTO accounts (user_id, name, type, initial_balance, color, exclude_from_balance, created_at)
      VALUES (?, ?, ?, ?, ?, ?, COALESCE(?, datetime('now')))
    `);
    for (const a of accounts) {
      const accType = ['checking', 'savings', 'cash'].includes(a.type) ? a.type : 'checking';
      const r = insertAccount.run(
        uid,
        a.name,
        accType,
        Number(a.initial_balance) || 0,
        a.color || '#3b82f6',
        a.exclude_from_balance ? 1 : 0,
        a.created_at || null
      );
      if (a.id !== undefined) accountIdMap.set(a.id, Number(r.lastInsertRowid));
    }

    const insertCard = db.prepare(`
      INSERT INTO credit_cards (user_id, name, limit_amount, closing_day, due_day, color, created_at)
      VALUES (?, ?, ?, ?, ?, ?, COALESCE(?, datetime('now')))
    `);
    for (const cc of creditCards) {
      const r = insertCard.run(
        uid,
        cc.name,
        Number(cc.limit_amount) || 0,
        Math.min(31, Math.max(1, Number(cc.closing_day) || 1)),
        Math.min(31, Math.max(1, Number(cc.due_day) || 10)),
        cc.color || '#a855f7',
        cc.created_at || null
      );
      if (cc.id !== undefined) cardIdMap.set(cc.id, Number(r.lastInsertRowid));
    }

    const insertInvoice = db.prepare(`
      INSERT INTO card_invoices (
        user_id, credit_card_id, period, status, paid_account_id, paid_at, created_at, updated_at
      )
      VALUES (?, ?, ?, ?, ?, ?, COALESCE(?, datetime('now')), COALESCE(?, datetime('now')))
    `);
    for (const inv of cardInvoices) {
      const mappedCardId = cardIdMap.get(inv.credit_card_id);
      if (!mappedCardId) continue;
      const r = insertInvoice.run(
        uid,
        mappedCardId,
        inv.period,
        inv.status === 'paid' ? 'paid' : 'pending',
        inv.paid_account_id ? (accountIdMap.get(inv.paid_account_id) || null) : null,
        inv.paid_at || null,
        inv.created_at || null,
        inv.updated_at || null
      );
      if (inv.id !== undefined) invoiceIdMap.set(inv.id, Number(r.lastInsertRowid));
    }

    const insertTransaction = db.prepare(`
      INSERT INTO transactions (
        user_id, description, amount, type, category_id, date, status,
        account_id, transfer_account_id, credit_card_id, task_id,
        invoice_period, is_invoice_payment, invoice_id,
        condition, payment_method, installment_group_id, installment_number, installment_total,
        recurrence_group_id, recurrence_frequency, external_id,
        created_at, updated_at
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, COALESCE(?, datetime('now')), COALESCE(?, datetime('now')))
    `);
    for (const tr of transactions) {
      const txType = ['income', 'expense', 'transfer'].includes(tr.type) ? tr.type : 'expense';
      const txCond = ['spot', 'installment', 'recurring'].includes(tr.condition) ? tr.condition : 'spot';
      const rTx = insertTransaction.run(
        uid,
        tr.description,
        Number(tr.amount) || 0,
        txType,
        tr.category_id ? (categoryIdMap.get(tr.category_id) || null) : null,
        tr.date,
        tr.status === 'paid' ? 'paid' : 'pending',
        tr.account_id ? (accountIdMap.get(tr.account_id) || null) : null,
        tr.transfer_account_id ? (accountIdMap.get(tr.transfer_account_id) || null) : null,
        tr.credit_card_id ? (cardIdMap.get(tr.credit_card_id) || null) : null,
        tr.task_id ? (taskIdMap.get(tr.task_id) || null) : null,
        tr.invoice_period || null,
        tr.is_invoice_payment ? 1 : 0,
        tr.invoice_id ? (invoiceIdMap.get(tr.invoice_id) || null) : null,
        txCond,
        tr.payment_method || null,
        tr.installment_group_id || null,
        tr.installment_number ?? null,
        tr.installment_total ?? null,
        tr.recurrence_group_id || null,
        tr.recurrence_frequency || null,
        tr.external_id || null,
        tr.created_at || null,
        tr.updated_at || null
      );
      if (tr.id !== undefined) transactionIdMap.set(tr.id, Number(rTx.lastInsertRowid));
    }

    const insertBudget = db.prepare(`
      INSERT OR IGNORE INTO budgets (user_id, category_id, month, amount, created_at, updated_at)
      VALUES (?, ?, ?, ?, COALESCE(?, datetime('now')), COALESCE(?, datetime('now')))
    `);
    for (const b of budgets) {
      const mappedCategoryId = categoryIdMap.get(b.category_id);
      if (!mappedCategoryId || !b.month) continue;
      insertBudget.run(
        uid,
        mappedCategoryId,
        String(b.month),
        Math.max(0, Number(b.amount) || 0),
        b.created_at || null,
        b.updated_at || null
      );
    }

    const insertFuturePurchase = db.prepare(`
      INSERT INTO future_purchases (
        user_id, title, description, estimated_price, url, image_url,
        category_id, priority, status, purchased_at, transaction_id,
        created_at, updated_at
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, COALESCE(?, datetime('now')), COALESCE(?, datetime('now')))
    `);
    for (const fp of futurePurchases) {
      const prio = ['low', 'medium', 'high'].includes(fp.priority) ? fp.priority : 'medium';
      const st = ['planned', 'purchased'].includes(fp.status) ? fp.status : 'planned';
      insertFuturePurchase.run(
        uid,
        fp.title,
        fp.description || '',
        Math.max(0, Number(fp.estimated_price) || 0),
        fp.url || null,
        fp.image_url || null,
        fp.category_id ? (categoryIdMap.get(fp.category_id) || null) : null,
        prio,
        st,
        fp.purchased_at || null,
        fp.transaction_id ? (transactionIdMap.get(fp.transaction_id) || null) : null,
        fp.created_at || null,
        fp.updated_at || null
      );
    }

    const catCount = db
      .prepare('SELECT COUNT(*) AS count FROM categories WHERE user_id = ?')
      .get(uid).count;
    if (catCount === 0) {
      seedDefaultCategoriesForUser(uid);
    }
  });

  try {
    restore();
  } catch (err) {
    return res.status(400).json({
      error: `Falha ao restaurar backup: ${err.message}`,
    });
  }

  return res.json({
    message: 'Backup restaurado com sucesso.',
    counts: {
      categories: db.prepare('SELECT COUNT(*) AS count FROM categories WHERE user_id = ?').get(uid).count,
      tasks: db.prepare('SELECT COUNT(*) AS count FROM tasks WHERE user_id = ?').get(uid).count,
      task_comments: db.prepare('SELECT COUNT(*) AS count FROM task_comments WHERE user_id = ?').get(uid).count,
      daily_routines: db.prepare('SELECT COUNT(*) AS count FROM daily_routines WHERE user_id = ?').get(uid).count,
      routine_logs: db.prepare('SELECT COUNT(*) AS count FROM routine_logs WHERE user_id = ?').get(uid).count,
      accounts: db.prepare('SELECT COUNT(*) AS count FROM accounts WHERE user_id = ?').get(uid).count,
      credit_cards: db.prepare('SELECT COUNT(*) AS count FROM credit_cards WHERE user_id = ?').get(uid).count,
      card_invoices: db.prepare('SELECT COUNT(*) AS count FROM card_invoices WHERE user_id = ?').get(uid).count,
      budgets: db.prepare('SELECT COUNT(*) AS count FROM budgets WHERE user_id = ?').get(uid).count,
      future_purchases: db.prepare('SELECT COUNT(*) AS count FROM future_purchases WHERE user_id = ?').get(uid).count,
      transactions: db.prepare('SELECT COUNT(*) AS count FROM transactions WHERE user_id = ?').get(uid).count,
    },
  });
});

module.exports = router;
