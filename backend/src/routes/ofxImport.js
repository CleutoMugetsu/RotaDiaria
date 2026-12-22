const express = require('express');
const multer = require('multer');
const { db } = require('../db');
const { deriveCreditCardPeriod } = require('../lib/cardPeriod');
const { parseOfxContent } = require('../lib/ofxParser');

const router = express.Router();

const MAX_OFX_BYTES = 5 * 1024 * 1024; // 5 MB

const ofxUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_OFX_BYTES,
  },
});

function getExistingExternalIds(userId, externalIds) {
  const uniqueIds = [...new Set(externalIds.filter(Boolean))];
  if (uniqueIds.length === 0) return new Set();

  const existing = new Set();
  const chunkSize = 400;
  for (let i = 0; i < uniqueIds.length; i += chunkSize) {
    const chunk = uniqueIds.slice(i, i + chunkSize);
    const placeholders = chunk.map(() => '?').join(', ');
    const rows = db
      .prepare(
        `SELECT external_id FROM transactions WHERE user_id = ? AND external_id IN (${placeholders})`
      )
      .all(userId, ...chunk);
    for (const row of rows) {
      if (row.external_id) existing.add(row.external_id);
    }
  }
  return existing;
}

// POST /api/finance/ofx/preview
router.post(
  '/preview',
  (req, res, next) => {
    const contentType = String(req.headers['content-type'] || '').toLowerCase();
    if (!contentType.includes('multipart/form-data')) {
      return next();
    }
    ofxUpload.single('file')(req, res, (err) => {
      if (err) {
        if (err.code === 'LIMIT_FILE_SIZE') {
          return res.status(413).json({ error: 'Arquivo OFX muito grande. O limite é de 5 MB.' });
        }
        return res.status(400).json({ error: err.message || 'Erro ao ler arquivo OFX.' });
      }
      return next();
    });
  },
  (req, res) => {
    const input = req.file?.buffer ?? req.body?.content;
    if (!input || (typeof input === 'string' && !input.trim())) {
      return res.status(400).json({ error: 'Envie um arquivo .ofx no campo "file" ou o texto bruto em "content".' });
    }

    let parsed;
    try {
      parsed = parseOfxContent(input);
    } catch (err) {
      return res.status(400).json({ error: err.message || 'Falha ao interpretar o arquivo OFX.' });
    }

    const existingSet = getExistingExternalIds(
      req.userId,
      parsed.items.map((item) => item.external_id)
    );

    const seenInFile = new Set();
    let duplicatesCount = 0;
    const items = parsed.items.map((item) => {
      const isDuplicate =
        existingSet.has(item.external_id) || seenInFile.has(item.external_id);
      seenInFile.add(item.external_id);
      if (isDuplicate) duplicatesCount += 1;
      return {
        ...item,
        is_duplicate: isDuplicate,
      };
    });

    return res.json({
      source_type: parsed.source_type,
      bank_name: parsed.bank_name,
      account_number: parsed.account_number,
      period: parsed.period,
      total_found: items.length,
      duplicates_count: duplicatesCount,
      items,
    });
  }
);

// POST /api/finance/ofx/commit
router.post('/commit', (req, res) => {
  const targetType = req.body?.target_type ? String(req.body.target_type) : '';
  const targetId = Number(req.body?.target_id);
  const rawItems = req.body?.items;

  if (targetType !== 'account' && targetType !== 'credit_card') {
    return res.status(400).json({ error: 'target_type inválido. Use "account" ou "credit_card".' });
  }
  if (!Number.isInteger(targetId) || targetId <= 0) {
    return res.status(400).json({ error: 'Selecione uma conta ou cartão de destino válido.' });
  }
  if (!Array.isArray(rawItems) || rawItems.length === 0) {
    return res.status(400).json({ error: 'Nenhum lançamento enviado para importação.' });
  }

  const uid = req.userId;
  let targetCard = null;
  if (targetType === 'account') {
    const acc = db
      .prepare('SELECT id FROM accounts WHERE id = ? AND user_id = ?')
      .get(targetId, uid);
    if (!acc) {
      return res.status(404).json({ error: 'Conta de destino não encontrada.' });
    }
  } else {
    targetCard = db
      .prepare('SELECT id, closing_day, due_day FROM credit_cards WHERE id = ? AND user_id = ?')
      .get(targetId, uid);
    if (!targetCard) {
      return res.status(404).json({ error: 'Cartão de crédito de destino não encontrado.' });
    }
  }

  // Validate optional category_ids belong to this user
  const userCatRows = db
    .prepare('SELECT id FROM categories WHERE user_id = ?')
    .all(uid);
  const validCategoryIds = new Set(userCatRows.map((c) => c.id));

  // Preload invoice statuses if importing to a credit card
  const invoiceStatusMap = new Map();
  if (targetCard) {
    const invRows = db
      .prepare('SELECT period, status FROM card_invoices WHERE user_id = ? AND credit_card_id = ?')
      .all(uid, targetCard.id);
    for (const row of invRows) {
      invoiceStatusMap.set(row.period, row.status);
    }
  }

  const existingCheckStmt = db.prepare(
    'SELECT 1 FROM transactions WHERE user_id = ? AND external_id = ? LIMIT 1'
  );

  const insertStmt = db.prepare(`
    INSERT INTO transactions (
      user_id, description, amount, type, category_id, date, status,
      account_id, transfer_account_id, credit_card_id, task_id,
      invoice_period, is_invoice_payment, condition, payment_method, external_id
    )
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, NULL, ?, 0, 'spot', ?, ?)
  `);

  const commitTx = db.transaction(() => {
    let importedCount = 0;
    let skippedDuplicates = 0;
    const seenInBatch = new Set();

    for (const raw of rawItems) {
      const externalId =
        typeof raw?.external_id === 'string' && raw.external_id.trim()
          ? raw.external_id.trim()
          : null;
      const date = typeof raw?.date === 'string' ? raw.date.trim().slice(0, 10) : '';
      const description =
        typeof raw?.description === 'string' && raw.description.trim()
          ? raw.description.trim()
          : '';
      const amount = Number(raw?.amount);
      const type = raw?.type === 'income' ? 'income' : 'expense';

      if (!description || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(amount) || amount < 0) {
        continue;
      }

      if (externalId) {
        if (seenInBatch.has(externalId) || existingCheckStmt.get(uid, externalId)) {
          skippedDuplicates += 1;
          continue;
        }
        seenInBatch.add(externalId);
      }

      const rawCatId = raw?.category_id;
      const categoryId =
        rawCatId !== undefined && rawCatId !== null && rawCatId !== '' && validCategoryIds.has(Number(rawCatId))
          ? Number(rawCatId)
          : null;

      let invoicePeriod = null;
      let status = 'paid';
      let paymentMethod = null;
      if (targetCard) {
        invoicePeriod = deriveCreditCardPeriod(date, targetCard.closing_day, targetCard.due_day);
        status = invoiceStatusMap.get(invoicePeriod) === 'paid' ? 'paid' : 'pending';
        paymentMethod = 'credit_card';
      }

      insertStmt.run(
        uid,
        description,
        Math.round(amount * 100) / 100,
        type,
        categoryId,
        date,
        status,
        targetType === 'account' ? targetId : null,
        targetType === 'credit_card' ? targetId : null,
        invoicePeriod,
        paymentMethod,
        externalId
      );
      importedCount += 1;
    }

    return { imported_count: importedCount, skipped_duplicates: skippedDuplicates };
  });

  const result = commitTx();
  return res.status(201).json(result);
});

module.exports = router;
