const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');

const dbPath = process.env.DB_PATH
  ? path.resolve(process.env.DB_PATH)
  : path.resolve(__dirname, '../../data/database.sqlite');

fs.mkdirSync(path.dirname(dbPath), { recursive: true });

const db = new Database(dbPath);
const journalMode = process.env.SQLITE_JOURNAL_MODE || 'DELETE';
db.pragma(`journal_mode = ${journalMode}`);
db.pragma('busy_timeout = 5000');
db.pragma('foreign_keys = ON');

db.exec(`
  CREATE TABLE IF NOT EXISTS categories (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL UNIQUE,
    color TEXT NOT NULL,
    icon TEXT NOT NULL,
    is_default INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS tasks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    category TEXT NOT NULL,
    type TEXT NOT NULL DEFAULT 'ticket' CHECK(type IN ('ticket', 'event', 'payment')),
    priority INTEGER NOT NULL DEFAULT 3 CHECK(priority BETWEEN 1 AND 5),
    status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open', 'in_progress', 'waiting', 'done')),
    due_date TEXT,
    amount REAL,
    is_paid INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS daily_routines (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    category TEXT NOT NULL,
    time_of_day TEXT NOT NULL DEFAULT 'qualquer' CHECK(time_of_day IN ('manhã', 'tarde', 'noite', 'qualquer')),
    active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS routine_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    routine_id INTEGER NOT NULL REFERENCES daily_routines(id) ON DELETE CASCADE,
    date TEXT NOT NULL,
    completed INTEGER NOT NULL DEFAULT 0,
    UNIQUE(routine_id, date)
  );

  CREATE INDEX IF NOT EXISTS idx_tasks_category ON tasks(category);
  CREATE INDEX IF NOT EXISTS idx_tasks_status ON tasks(status);
  CREATE INDEX IF NOT EXISTS idx_tasks_due_date ON tasks(due_date);
  CREATE INDEX IF NOT EXISTS idx_routine_logs_date ON routine_logs(date);
`);

const defaultCategories = [
  { name: 'Casa', color: '#10b981', icon: 'Home' },
  { name: 'Trabalho', color: '#3b82f6', icon: 'Briefcase' },
  { name: 'Higiene Pessoal', color: '#06b6d4', icon: 'Sparkles' },
  { name: 'Datas Importantes', color: '#a855f7', icon: 'CalendarHeart' },
  { name: 'Pagamentos', color: '#f59e0b', icon: 'Wallet' },
];

const insertCategory = db.prepare(`
  INSERT OR IGNORE INTO categories (name, color, icon, is_default)
  VALUES (@name, @color, @icon, 1)
`);

const seedCategories = db.transaction((items) => {
  for (const item of items) {
    insertCategory.run(item);
  }
});

seedCategories(defaultCategories);

function getLocalDateString(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

module.exports = {
  db,
  dbPath,
  getLocalDateString,
};
