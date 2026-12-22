const fs = require('fs');
const express = require('express');
const { db } = require('../db');
const {
  INLINE_MIME_TYPES,
  resolveAttachmentPath,
  removeAttachmentFile,
} = require('../lib/uploads');

const router = express.Router();

router.get('/:id/download', (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ error: 'ID inválido.' });
  }

  const attachment = db
    .prepare('SELECT * FROM task_attachments WHERE id = ? AND user_id = ?')
    .get(id, req.userId);

  if (!attachment) {
    return res.status(404).json({ error: 'Anexo não encontrado.' });
  }

  const filePath = resolveAttachmentPath(req.userId, attachment.stored_name);
  if (!filePath || !fs.existsSync(filePath)) {
    return res.status(404).json({ error: 'Arquivo do anexo não encontrado no servidor.' });
  }

  const mimeBase = String(attachment.mime_type || '').toLowerCase().split(';')[0].trim();
  const wantsInline = req.query.inline === '1' && INLINE_MIME_TYPES.has(mimeBase);
  const disposition = wantsInline ? 'inline' : 'attachment';
  const encodedName = encodeURIComponent(attachment.original_name);

  res.setHeader('Content-Type', attachment.mime_type || 'application/octet-stream');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader(
    'Content-Disposition',
    `${disposition}; filename="${attachment.original_name.replace(/"/g, '_')}"; filename*=UTF-8''${encodedName}`
  );

  return res.sendFile(filePath);
});

router.delete('/:id', (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ error: 'ID inválido.' });
  }

  const existing = db
    .prepare('SELECT * FROM task_attachments WHERE id = ? AND user_id = ?')
    .get(id, req.userId);

  if (!existing) {
    return res.status(404).json({ error: 'Anexo não encontrado.' });
  }

  db.prepare('DELETE FROM task_attachments WHERE id = ? AND user_id = ?').run(id, req.userId);
  const fileRemoved = removeAttachmentFile(req.userId, existing.stored_name);

  return res.json({
    message: 'Anexo excluído com sucesso.',
    id,
    file_removed: fileRemoved,
  });
});

module.exports = router;
