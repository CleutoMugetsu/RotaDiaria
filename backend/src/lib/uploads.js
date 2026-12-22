const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const multer = require('multer');
const { uploadsDir } = require('../db');

const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024; // 10 MB

const ALLOWED_EXTENSIONS = new Map([
  ['.png', new Set(['image/png'])],
  ['.jpg', new Set(['image/jpeg', 'image/pjpeg'])],
  ['.jpeg', new Set(['image/jpeg', 'image/pjpeg'])],
  ['.webp', new Set(['image/webp'])],
  ['.pdf', new Set(['application/pdf'])],
  ['.txt', new Set(['text/plain'])],
  ['.csv', new Set(['text/csv', 'application/csv', 'application/vnd.ms-excel', 'text/plain'])],
  [
    '.docx',
    new Set([
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/zip',
    ]),
  ],
  [
    '.xlsx',
    new Set([
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'application/zip',
    ]),
  ],
]);

const INLINE_MIME_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp', 'application/pdf']);

const EXTENSION_DEFAULT_MIME = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.pdf': 'application/pdf',
  '.txt': 'text/plain; charset=utf-8',
  '.csv': 'text/csv; charset=utf-8',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
};

function sanitizeOriginalName(rawName) {
  const base = path.basename(String(rawName || 'anexo')).replace(/[\r\n\0<>:"/\\|?*]+/g, '_').trim();
  return base || 'anexo';
}

function getSafeUserUploadsDir(userId) {
  const uid = Number(userId);
  if (!Number.isInteger(uid) || uid <= 0) {
    throw new Error('ID de usuário inválido para uploads.');
  }
  const baseResolved = path.resolve(uploadsDir);
  const userDir = path.resolve(baseResolved, String(uid));
  if (!userDir.startsWith(baseResolved + path.sep)) {
    throw new Error('Caminho de upload inválido.');
  }
  return userDir;
}

function resolveAttachmentPath(userId, storedName) {
  if (!storedName || typeof storedName !== 'string') return null;
  if (storedName.includes('/') || storedName.includes('\\') || storedName.includes('..')) {
    return null;
  }
  try {
    const baseResolved = path.resolve(uploadsDir);
    const userDir = getSafeUserUploadsDir(userId);
    const fullPath = path.resolve(userDir, storedName);
    if (!fullPath.startsWith(baseResolved + path.sep) || !fullPath.startsWith(userDir + path.sep)) {
      return null;
    }
    return fullPath;
  } catch {
    return null;
  }
}

function removeAttachmentFile(userId, storedName) {
  const fullPath = resolveAttachmentPath(userId, storedName);
  if (!fullPath) return false;
  try {
    fs.unlinkSync(fullPath);
    return true;
  } catch (err) {
    if (err.code === 'ENOENT') return false;
    console.warn('[Uploads] Falha ao remover arquivo:', fullPath, err.message);
    return false;
  }
}

function removeTaskAttachmentFiles(db, userId, taskId) {
  const rows = db
    .prepare('SELECT stored_name FROM task_attachments WHERE user_id = ? AND task_id = ?')
    .all(userId, taskId);
  let removed = 0;
  for (const row of rows) {
    if (removeAttachmentFile(userId, row.stored_name)) {
      removed += 1;
    }
  }
  return removed;
}

function removeUserAttachmentDir(userId) {
  try {
    const userDir = getSafeUserUploadsDir(userId);
    fs.rmSync(userDir, { recursive: true, force: true });
    return true;
  } catch (err) {
    console.warn('[Uploads] Falha ao limpar diretório do usuário:', userId, err.message);
    return false;
  }
}

const storage = multer.diskStorage({
  destination(req, _file, cb) {
    try {
      const userDir = getSafeUserUploadsDir(req.userId);
      fs.mkdirSync(userDir, { recursive: true });
      cb(null, userDir);
    } catch (err) {
      cb(err);
    }
  },
  filename(_req, file, cb) {
    const ext = path.extname(String(file.originalname || '')).toLowerCase();
    const safeExt = ALLOWED_EXTENSIONS.has(ext) ? ext : '';
    cb(null, `${crypto.randomUUID()}${safeExt}`);
  },
});

function fileFilter(_req, file, cb) {
  const ext = path.extname(String(file.originalname || '')).toLowerCase();
  const allowedMimes = ALLOWED_EXTENSIONS.get(ext);
  if (!allowedMimes) {
    const err = new Error(
      'Tipo de arquivo não permitido. Envie imagens (PNG, JPG, WEBP), PDF, TXT, CSV, DOCX ou XLSX.'
    );
    err.status = 400;
    return cb(err, false);
  }

  const mime = String(file.mimetype || '').toLowerCase().split(';')[0].trim();
  if (mime && mime !== 'application/octet-stream' && !allowedMimes.has(mime)) {
    const err = new Error('O conteúdo/MIME type do arquivo não corresponde à extensão enviada.');
    err.status = 400;
    return cb(err, false);
  }

  return cb(null, true);
}

const attachmentUpload = multer({
  storage,
  fileFilter,
  limits: {
    fileSize: MAX_ATTACHMENT_BYTES,
  },
});

function resolveStoredMimeType(originalName, uploadedMime) {
  const ext = path.extname(String(originalName || '')).toLowerCase();
  const cleanMime = String(uploadedMime || '').toLowerCase().split(';')[0].trim();
  if (cleanMime && cleanMime !== 'application/octet-stream') {
    return cleanMime;
  }
  return EXTENSION_DEFAULT_MIME[ext] || 'application/octet-stream';
}

module.exports = {
  MAX_ATTACHMENT_BYTES,
  INLINE_MIME_TYPES,
  sanitizeOriginalName,
  resolveAttachmentPath,
  removeAttachmentFile,
  removeTaskAttachmentFiles,
  removeUserAttachmentDir,
  attachmentUpload,
  resolveStoredMimeType,
};
