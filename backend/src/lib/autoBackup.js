const fs = require('fs');
const path = require('path');
const { db, dbPath } = require('../db');

const backupsDir = path.join(path.dirname(dbPath), 'backups');
const BACKUP_FILE_REGEX = /^rotina-\d{4}-\d{2}-\d{2}_\d{2}-\d{2}-\d{2}(?:-\d{1,3})?\.sqlite$/;
const MAX_TIMER_MS = 2147483647; // ~24.8 days (Node setInterval 32-bit limit)

let schedulerTimer = null;
let lastRunAt = null;
let lastError = null;
let running = false;

function getAutoBackupConfig() {
  const rawEnabled = process.env.AUTO_BACKUP_ENABLED;
  const enabled = rawEnabled === undefined ? true : String(rawEnabled).toLowerCase() !== 'false' && rawEnabled !== '0';

  const parsedInterval = Number.parseFloat(process.env.AUTO_BACKUP_INTERVAL_HOURS);
  const intervalHours = Number.isFinite(parsedInterval)
    ? Math.min(720, Math.max(1, parsedInterval))
    : 24;

  const parsedKeep = Number.parseInt(process.env.AUTO_BACKUP_KEEP, 10);
  const keepCount = Number.isInteger(parsedKeep)
    ? Math.min(365, Math.max(1, parsedKeep))
    : 14;

  return {
    enabled,
    interval_hours: intervalHours,
    keep_count: keepCount,
    directory: backupsDir,
  };
}

function getSchedulerStatus() {
  return {
    active: Boolean(schedulerTimer),
    running,
    last_run_at: lastRunAt,
    last_error: lastError,
  };
}

function formatBackupTimestamp(date = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}_${pad(
    date.getHours()
  )}-${pad(date.getMinutes())}-${pad(date.getSeconds())}`;
}

function resolveAutoBackupPath(filename) {
  if (!filename || typeof filename !== 'string') return null;
  if (filename.includes('/') || filename.includes('\\') || filename.includes('..')) {
    return null;
  }
  if (!BACKUP_FILE_REGEX.test(filename)) {
    return null;
  }

  const baseResolved = path.resolve(backupsDir);
  const fullPath = path.resolve(baseResolved, filename);
  if (!fullPath.startsWith(baseResolved + path.sep)) {
    return null;
  }
  return fullPath;
}

function listAutoBackups() {
  if (!fs.existsSync(backupsDir)) {
    return [];
  }

  const entries = fs.readdirSync(backupsDir, { withFileTypes: true });
  const backups = [];

  for (const entry of entries) {
    if (!entry.isFile() || !BACKUP_FILE_REGEX.test(entry.name)) continue;
    const fullPath = path.join(backupsDir, entry.name);
    try {
      const stat = fs.statSync(fullPath);
      backups.push({
        filename: entry.name,
        size_bytes: stat.size,
        created_at: stat.mtime.toISOString(),
        mtime_ms: stat.mtimeMs,
      });
    } catch {
      // ignore vanished files
    }
  }

  backups.sort((a, b) => b.mtime_ms - a.mtime_ms || b.filename.localeCompare(a.filename));
  return backups.map(({ mtime_ms, ...rest }) => rest);
}

function pruneOldBackups(keepCount) {
  const backups = listAutoBackups();
  if (backups.length <= keepCount) return 0;

  let removed = 0;
  for (const old of backups.slice(keepCount)) {
    const filePath = resolveAutoBackupPath(old.filename);
    if (!filePath) continue;
    try {
      fs.unlinkSync(filePath);
      removed += 1;
    } catch (err) {
      if (err.code !== 'ENOENT') {
        console.warn('[AutoBackup] Falha ao remover backup antigo:', old.filename, err.message);
      }
    }
  }
  return removed;
}

function chooseUniqueFilename() {
  const baseStamp = formatBackupTimestamp(new Date());
  let candidate = `rotina-${baseStamp}.sqlite`;
  let counter = 1;
  while (fs.existsSync(path.join(backupsDir, candidate)) && counter <= 999) {
    candidate = `rotina-${baseStamp}-${String(counter).padStart(2, '0')}.sqlite`;
    counter += 1;
  }
  return candidate;
}

async function runAutoBackup() {
  if (running) {
    throw new Error('Já existe um backup automático em andamento.');
  }

  running = true;
  lastError = null;
  try {
    fs.mkdirSync(backupsDir, { recursive: true });
    const config = getAutoBackupConfig();
    const filename = chooseUniqueFilename();
    const destPath = path.join(backupsDir, filename);

    // Hot-backup nativo e atômico do better-sqlite3
    await db.backup(destPath);

    const stat = fs.statSync(destPath);
    const prunedCount = pruneOldBackups(config.keep_count);
    lastRunAt = new Date().toISOString();

    return {
      backup: {
        filename,
        size_bytes: stat.size,
        created_at: stat.mtime.toISOString(),
      },
      pruned_count: prunedCount,
      keep_count: config.keep_count,
    };
  } catch (err) {
    lastError = err.message || 'Erro desconhecido ao gerar snapshot.';
    throw err;
  } finally {
    running = false;
  }
}

function deleteAutoBackup(filename) {
  const filePath = resolveAutoBackupPath(filename);
  if (!filePath) {
    return { valid: false, deleted: false };
  }
  if (!fs.existsSync(filePath)) {
    return { valid: true, deleted: false };
  }
  fs.unlinkSync(filePath);
  return { valid: true, deleted: true };
}

function shouldRunStartupBackup(intervalHours) {
  const existing = listAutoBackups();
  if (existing.length === 0) return true;
  const newestMs = new Date(existing[0].created_at).getTime();
  if (Number.isNaN(newestMs)) return true;
  const ageMs = Date.now() - newestMs;
  return ageMs >= intervalHours * 60 * 60 * 1000;
}

function startAutoBackupScheduler() {
  if (process.env.NODE_ENV === 'test') {
    return;
  }

  const config = getAutoBackupConfig();
  if (!config.enabled) {
    console.log('[AutoBackup] Desabilitado via AUTO_BACKUP_ENABLED.');
    return;
  }

  fs.mkdirSync(backupsDir, { recursive: true });

  if (schedulerTimer) {
    clearInterval(schedulerTimer);
    schedulerTimer = null;
  }

  const safeCheck = async () => {
    try {
      if (shouldRunStartupBackup(config.interval_hours)) {
        const res = await runAutoBackup();
        console.log(
          `[AutoBackup] Snapshot gerado: ${res.backup.filename} (removidos: ${res.pruned_count})`
        );
      }
    } catch (err) {
      console.error('[AutoBackup] Falha no backup automático:', err.message);
    }
  };

  // Checagem leve no startup (sem bloquear o listen)
  setTimeout(safeCheck, 2000).unref();

  const intervalMs = Math.min(config.interval_hours * 60 * 60 * 1000, MAX_TIMER_MS);
  schedulerTimer = setInterval(safeCheck, intervalMs);
  schedulerTimer.unref();

  console.log(
    `[AutoBackup] Agendador ativo (a cada ${config.interval_hours}h, mantendo ${config.keep_count} cópias em ${backupsDir})`
  );
}

module.exports = {
  backupsDir,
  getAutoBackupConfig,
  getSchedulerStatus,
  listAutoBackups,
  resolveAutoBackupPath,
  runAutoBackup,
  deleteAutoBackup,
  startAutoBackupScheduler,
};
