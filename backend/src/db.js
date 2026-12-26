const fs = require('fs');
const path = require('path');
const bcrypt = require('bcryptjs');
const Database = require('better-sqlite3');
const { deriveCreditCardPeriod } = require('./lib/cardPeriod');

// Load root .env automatically for local dev (without overwriting existing env vars)
(function loadEnvFile() {
  const envPath = path.resolve(__dirname, '../../.env');
  if (!fs.existsSync(envPath)) return;
  const content = fs.readFileSync(envPath, 'utf8');
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIndex = line.indexOf('=');
    if (eqIndex <= 0) continue;
    const key = line.slice(0, eqIndex).trim();
    let value = line.slice(eqIndex + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (process.env[key] === undefined) {
      process.env[key] = value;
    }
  }
})();

const dbPath = process.env.DB_PATH
  ? path.resolve(process.env.DB_PATH)
  : path.resolve(__dirname, '../../data/database.sqlite');

const uploadsDir = path.join(path.dirname(dbPath), 'uploads');

fs.mkdirSync(path.dirname(dbPath), { recursive: true });
fs.mkdirSync(uploadsDir, { recursive: true });

const db = new Database(dbPath);
const journalMode = process.env.SQLITE_JOURNAL_MODE || 'DELETE';
db.pragma(`journal_mode = ${journalMode}`);
db.pragma('busy_timeout = 5000');
db.pragma('foreign_keys = ON');

// 1. Users table
db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'user' CHECK(role IN ('admin', 'user')),
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
`);

// 2. Migrate legacy categories table (v1 had no user_id)
const existingCatCols = db.prepare('PRAGMA table_info(categories)').all().map((c) => c.name);
if (existingCatCols.length > 0 && !existingCatCols.includes('user_id')) {
  db.exec('DROP TABLE categories');
}

// 3. Create all tables
db.exec(`
  CREATE TABLE IF NOT EXISTS categories (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    color TEXT NOT NULL DEFAULT '#64748b',
    icon TEXT NOT NULL DEFAULT 'Tag',
    type TEXT NOT NULL DEFAULT 'both' CHECK(type IN ('task', 'finance', 'both')),
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    UNIQUE(user_id, name)
  );

  CREATE TABLE IF NOT EXISTS tasks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    category TEXT NOT NULL,
    type TEXT NOT NULL DEFAULT 'ticket' CHECK(type IN ('ticket', 'event', 'payment')),
    priority INTEGER NOT NULL DEFAULT 3 CHECK(priority BETWEEN 1 AND 5),
    status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open', 'in_progress', 'waiting', 'done')),
    due_date TEXT,
    amount REAL,
    is_paid INTEGER NOT NULL DEFAULT 0,
    is_recurring INTEGER NOT NULL DEFAULT 0,
    recurrence_day INTEGER,
    recurrence_generated INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS daily_routines (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    category TEXT NOT NULL,
    time_of_day TEXT NOT NULL DEFAULT 'qualquer' CHECK(time_of_day IN ('manhã', 'tarde', 'noite', 'qualquer')),
    active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS routine_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
    routine_id INTEGER NOT NULL REFERENCES daily_routines(id) ON DELETE CASCADE,
    date TEXT NOT NULL,
    completed INTEGER NOT NULL DEFAULT 0,
    UNIQUE(routine_id, date)
  );

  CREATE TABLE IF NOT EXISTS task_comments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
    task_id INTEGER NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
    content TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS task_attachments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    task_id INTEGER NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
    original_name TEXT NOT NULL,
    stored_name TEXT NOT NULL,
    mime_type TEXT NOT NULL,
    size_bytes INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS accounts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    type TEXT NOT NULL DEFAULT 'checking' CHECK(type IN ('checking', 'savings', 'cash', 'digital_wallet', 'investment', 'prepaid', 'other')),
    initial_balance REAL NOT NULL DEFAULT 0,
    color TEXT NOT NULL DEFAULT '#3b82f6',
    exclude_from_balance INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'inactive')),
    note TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS credit_cards (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    limit_amount REAL NOT NULL DEFAULT 0,
    closing_day INTEGER NOT NULL CHECK(closing_day BETWEEN 1 AND 31),
    due_day INTEGER NOT NULL CHECK(due_day BETWEEN 1 AND 31),
    color TEXT NOT NULL DEFAULT '#a855f7',
    status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'inactive')),
    brand TEXT DEFAULT 'Mastercard',
    note TEXT,
    account_id INTEGER REFERENCES accounts(id) ON DELETE SET NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS card_invoices (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    credit_card_id INTEGER NOT NULL REFERENCES credit_cards(id) ON DELETE CASCADE,
    period TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'paid')),
    paid_account_id INTEGER REFERENCES accounts(id) ON DELETE SET NULL,
    paid_at TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    UNIQUE(user_id, credit_card_id, period)
  );

  CREATE TABLE IF NOT EXISTS budgets (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    category_id INTEGER NOT NULL REFERENCES categories(id) ON DELETE CASCADE,
    month TEXT NOT NULL,
    amount REAL NOT NULL CHECK(amount >= 0),
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    UNIQUE(user_id, category_id, month)
  );

  CREATE TABLE IF NOT EXISTS future_purchases (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    estimated_price REAL NOT NULL DEFAULT 0 CHECK(estimated_price >= 0),
    url TEXT,
    image_url TEXT,
    category_id INTEGER REFERENCES categories(id) ON DELETE SET NULL,
    category_label TEXT,
    priority TEXT NOT NULL DEFAULT 'medium' CHECK(priority IN ('low', 'medium', 'high')),
    status TEXT NOT NULL DEFAULT 'planned' CHECK(status IN ('planned', 'purchased')),
    purchased_at TEXT,
    transaction_id INTEGER REFERENCES transactions(id) ON DELETE SET NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS passkeys (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name TEXT,
    credential_id TEXT NOT NULL UNIQUE,
    public_key TEXT NOT NULL,
    counter INTEGER NOT NULL DEFAULT 0,
    device_type TEXT NOT NULL DEFAULT 'singleDevice',
    backed_up INTEGER NOT NULL DEFAULT 0,
    transports TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS api_tokens (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    token_hash TEXT NOT NULL UNIQUE,
    token_prefix TEXT NOT NULL,
    last_used_at TEXT,
    last_used_ip TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    revoked_at TEXT
  );

  CREATE TABLE IF NOT EXISTS assistant_messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    role TEXT NOT NULL CHECK(role IN ('user', 'assistant')),
    content TEXT NOT NULL,
    meta_json TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS ai_usage_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    channel TEXT NOT NULL DEFAULT 'web' CHECK(channel IN ('web', 'telegram')),
    model TEXT NOT NULL,
    prompt_tokens INTEGER NOT NULL DEFAULT 0,
    candidates_tokens INTEGER NOT NULL DEFAULT 0,
    total_tokens INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'ok' CHECK(status IN ('ok', 'rate_limited', 'error')),
    created_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_passkeys_user_id ON passkeys(user_id);
  CREATE INDEX IF NOT EXISTS idx_api_tokens_user_id ON api_tokens(user_id);
  CREATE INDEX IF NOT EXISTS idx_assistant_messages_user_id ON assistant_messages(user_id, id);
  CREATE INDEX IF NOT EXISTS idx_ai_usage_logs_model_created ON ai_usage_logs(model, created_at);

  CREATE TABLE IF NOT EXISTS transactions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    description TEXT NOT NULL,
    amount REAL NOT NULL CHECK(amount >= 0),
    type TEXT NOT NULL CHECK(type IN ('income', 'expense', 'transfer')),
    category_id INTEGER REFERENCES categories(id) ON DELETE SET NULL,
    date TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('paid', 'pending')),
    account_id INTEGER REFERENCES accounts(id) ON DELETE SET NULL,
    credit_card_id INTEGER REFERENCES credit_cards(id) ON DELETE SET NULL,
    task_id INTEGER REFERENCES tasks(id) ON DELETE SET NULL,
    invoice_period TEXT,
    is_invoice_payment INTEGER NOT NULL DEFAULT 0,
    invoice_id INTEGER REFERENCES card_invoices(id) ON DELETE SET NULL,
    condition TEXT NOT NULL DEFAULT 'spot' CHECK(condition IN ('spot', 'installment', 'recurring')),
    payment_method TEXT,
    installment_group_id TEXT,
    installment_number INTEGER,
    installment_total INTEGER,
    recurrence_group_id TEXT,
    recurrence_frequency TEXT,
    transfer_account_id INTEGER REFERENCES accounts(id) ON DELETE SET NULL,
    external_id TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
`);

// 4. Safe column migrations for existing v1 databases
function ensureColumn(table, column, definitionSql) {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all().map((c) => c.name);
  if (!cols.includes(column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${definitionSql}`);
  }
}

ensureColumn('users', 'role', "role TEXT NOT NULL DEFAULT 'user'");
ensureColumn('users', 'google_id', 'google_id TEXT');
ensureColumn('tasks', 'user_id', 'user_id INTEGER REFERENCES users(id) ON DELETE CASCADE');
ensureColumn('tasks', 'is_recurring', 'is_recurring INTEGER NOT NULL DEFAULT 0');
ensureColumn('tasks', 'recurrence_day', 'recurrence_day INTEGER');
ensureColumn('tasks', 'recurrence_generated', 'recurrence_generated INTEGER NOT NULL DEFAULT 0');
ensureColumn('daily_routines', 'user_id', 'user_id INTEGER REFERENCES users(id) ON DELETE CASCADE');
ensureColumn('routine_logs', 'user_id', 'user_id INTEGER REFERENCES users(id) ON DELETE CASCADE');
ensureColumn('task_comments', 'user_id', 'user_id INTEGER REFERENCES users(id) ON DELETE CASCADE');
ensureColumn('accounts', 'exclude_from_balance', 'exclude_from_balance INTEGER NOT NULL DEFAULT 0');
ensureColumn('accounts', 'status', "status TEXT NOT NULL DEFAULT 'active'");
ensureColumn('accounts', 'note', 'note TEXT');
ensureColumn('credit_cards', 'status', "status TEXT NOT NULL DEFAULT 'active'");
ensureColumn('credit_cards', 'brand', "brand TEXT DEFAULT 'Mastercard'");
ensureColumn('credit_cards', 'note', 'note TEXT');
ensureColumn('credit_cards', 'account_id', 'account_id INTEGER REFERENCES accounts(id) ON DELETE SET NULL');
ensureColumn('future_purchases', 'category_label', 'category_label TEXT');

// Rebuild legacy accounts table if CHECK constraint does not yet allow extended account types
const accTableRow = db
  .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'accounts'")
  .get();
if (accTableRow?.sql && !accTableRow.sql.includes("'digital_wallet'")) {
  db.pragma('foreign_keys = OFF');
  const rebuildAcc = db.transaction(() => {
    db.exec(`
      CREATE TABLE accounts_new (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        type TEXT NOT NULL DEFAULT 'checking' CHECK(type IN ('checking', 'savings', 'cash', 'digital_wallet', 'investment', 'prepaid', 'other')),
        initial_balance REAL NOT NULL DEFAULT 0,
        color TEXT NOT NULL DEFAULT '#3b82f6',
        exclude_from_balance INTEGER NOT NULL DEFAULT 0,
        status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'inactive')),
        note TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      INSERT INTO accounts_new (
        id, user_id, name, type, initial_balance, color, exclude_from_balance, status, note, created_at
      )
      SELECT
        id, user_id, name, type, initial_balance, color, exclude_from_balance,
        COALESCE(status, 'active'), note, created_at
      FROM accounts;

      DROP TABLE accounts;
      ALTER TABLE accounts_new RENAME TO accounts;
    `);
  });
  rebuildAcc();
  db.pragma('foreign_keys = ON');
  console.log('[DB] Tabela accounts migrada com suporte a novos tipos de conta e status.');
}
ensureColumn('transactions', 'invoice_period', 'invoice_period TEXT');
ensureColumn('transactions', 'is_invoice_payment', 'is_invoice_payment INTEGER NOT NULL DEFAULT 0');
ensureColumn('transactions', 'invoice_id', 'invoice_id INTEGER REFERENCES card_invoices(id) ON DELETE SET NULL');

// Rebuild legacy transactions table if CHECK constraint does not yet allow 'transfer'
const txTableRow = db
  .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'transactions'")
  .get();
if (txTableRow?.sql && !txTableRow.sql.includes("'transfer'")) {
  db.pragma('foreign_keys = OFF');
  const rebuildTx = db.transaction(() => {
    db.exec(`
      CREATE TABLE transactions_new (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        description TEXT NOT NULL,
        amount REAL NOT NULL CHECK(amount >= 0),
        type TEXT NOT NULL CHECK(type IN ('income', 'expense', 'transfer')),
        category_id INTEGER REFERENCES categories(id) ON DELETE SET NULL,
        date TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('paid', 'pending')),
        account_id INTEGER REFERENCES accounts(id) ON DELETE SET NULL,
        credit_card_id INTEGER REFERENCES credit_cards(id) ON DELETE SET NULL,
        task_id INTEGER REFERENCES tasks(id) ON DELETE SET NULL,
        invoice_period TEXT,
        is_invoice_payment INTEGER NOT NULL DEFAULT 0,
        invoice_id INTEGER REFERENCES card_invoices(id) ON DELETE SET NULL,
        condition TEXT NOT NULL DEFAULT 'spot' CHECK(condition IN ('spot', 'installment', 'recurring')),
        payment_method TEXT,
        installment_group_id TEXT,
        installment_number INTEGER,
        installment_total INTEGER,
        recurrence_group_id TEXT,
        recurrence_frequency TEXT,
        transfer_account_id INTEGER REFERENCES accounts(id) ON DELETE SET NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      INSERT INTO transactions_new (
        id, user_id, description, amount, type, category_id, date, status,
        account_id, credit_card_id, task_id, invoice_period, is_invoice_payment,
        invoice_id, created_at, updated_at
      )
      SELECT
        id, user_id, description, amount, type, category_id, date, status,
        account_id, credit_card_id, task_id, invoice_period, is_invoice_payment,
        invoice_id, created_at, updated_at
      FROM transactions;

      DROP TABLE transactions;
      ALTER TABLE transactions_new RENAME TO transactions;
    `);
  });
  rebuildTx();
  db.pragma('foreign_keys = ON');
  console.log('[DB] Tabela transactions migrada com suporte a transferências e parcelamentos.');
}

ensureColumn('transactions', 'condition', "condition TEXT NOT NULL DEFAULT 'spot'");
ensureColumn('transactions', 'payment_method', 'payment_method TEXT');
ensureColumn('transactions', 'installment_group_id', 'installment_group_id TEXT');
ensureColumn('transactions', 'installment_number', 'installment_number INTEGER');
ensureColumn('transactions', 'installment_total', 'installment_total INTEGER');
ensureColumn('transactions', 'recurrence_group_id', 'recurrence_group_id TEXT');
ensureColumn('transactions', 'recurrence_frequency', 'recurrence_frequency TEXT');
ensureColumn('transactions', 'transfer_account_id', 'transfer_account_id INTEGER REFERENCES accounts(id) ON DELETE SET NULL');
ensureColumn('transactions', 'external_id', 'external_id TEXT');

// Backfill invoice_period for existing credit card transactions
const legacyCardTxs = db
  .prepare(`
    SELECT t.id, t.date, cc.closing_day, cc.due_day
    FROM transactions t
    INNER JOIN credit_cards cc ON cc.id = t.credit_card_id
    WHERE t.credit_card_id IS NOT NULL AND t.invoice_period IS NULL
  `)
  .all();
if (legacyCardTxs.length > 0) {
  const updatePeriodStmt = db.prepare('UPDATE transactions SET invoice_period = ? WHERE id = ?');
  const backfillTx = db.transaction((rows) => {
    for (const row of rows) {
      const period = deriveCreditCardPeriod(row.date, row.closing_day, row.due_day);
      if (period) updatePeriodStmt.run(period, row.id);
    }
  });
  backfillTx(legacyCardTxs);
}

// 5. Indexes
db.exec(`
  CREATE INDEX IF NOT EXISTS idx_categories_user_id ON categories(user_id);
  CREATE INDEX IF NOT EXISTS idx_tasks_user_id ON tasks(user_id);
  CREATE INDEX IF NOT EXISTS idx_tasks_category ON tasks(category);
  CREATE INDEX IF NOT EXISTS idx_tasks_status ON tasks(status);
  CREATE INDEX IF NOT EXISTS idx_tasks_due_date ON tasks(due_date);
  CREATE INDEX IF NOT EXISTS idx_daily_routines_user_id ON daily_routines(user_id);
  CREATE INDEX IF NOT EXISTS idx_routine_logs_user_id ON routine_logs(user_id);
  CREATE INDEX IF NOT EXISTS idx_routine_logs_date ON routine_logs(date);
  CREATE INDEX IF NOT EXISTS idx_task_comments_user_id ON task_comments(user_id);
  CREATE INDEX IF NOT EXISTS idx_task_comments_task_id ON task_comments(task_id);
  CREATE INDEX IF NOT EXISTS idx_task_attachments_user_id ON task_attachments(user_id);
  CREATE INDEX IF NOT EXISTS idx_task_attachments_task_id ON task_attachments(task_id);
  CREATE INDEX IF NOT EXISTS idx_accounts_user_id ON accounts(user_id);
  CREATE INDEX IF NOT EXISTS idx_credit_cards_user_id ON credit_cards(user_id);
  CREATE INDEX IF NOT EXISTS idx_card_invoices_user_id ON card_invoices(user_id);
  CREATE INDEX IF NOT EXISTS idx_card_invoices_card_period ON card_invoices(credit_card_id, period);
  CREATE INDEX IF NOT EXISTS idx_budgets_user_id ON budgets(user_id);
  CREATE INDEX IF NOT EXISTS idx_budgets_user_month ON budgets(user_id, month);
  CREATE INDEX IF NOT EXISTS idx_future_purchases_user_id ON future_purchases(user_id);
  CREATE INDEX IF NOT EXISTS idx_future_purchases_user_status ON future_purchases(user_id, status);
  CREATE INDEX IF NOT EXISTS idx_transactions_user_id ON transactions(user_id);
  CREATE INDEX IF NOT EXISTS idx_transactions_date ON transactions(date);
  CREATE INDEX IF NOT EXISTS idx_transactions_account_id ON transactions(account_id);
  CREATE INDEX IF NOT EXISTS idx_transactions_credit_card_id ON transactions(credit_card_id);
  CREATE INDEX IF NOT EXISTS idx_transactions_invoice_period ON transactions(invoice_period);
  CREATE INDEX IF NOT EXISTS idx_transactions_task_id ON transactions(task_id);
  CREATE INDEX IF NOT EXISTS idx_transactions_transfer_account_id ON transactions(transfer_account_id);
  CREATE INDEX IF NOT EXISTS idx_transactions_installment_group_id ON transactions(installment_group_id);
  CREATE INDEX IF NOT EXISTS idx_transactions_recurrence_group_id ON transactions(recurrence_group_id);
  CREATE INDEX IF NOT EXISTS idx_transactions_user_external_id ON transactions(user_id, external_id);
`);

const STARTER_CATEGORIES = [
  { name: 'Casa', color: '#10b981', icon: 'Home', type: 'both' },
  { name: 'Trabalho', color: '#3b82f6', icon: 'Briefcase', type: 'both' },
  { name: 'Higiene Pessoal', color: '#06b6d4', icon: 'Sparkles', type: 'task' },
  { name: 'Datas Importantes', color: '#a855f7', icon: 'CalendarHeart', type: 'task' },
  { name: 'Pagamentos', color: '#f59e0b', icon: 'Wallet', type: 'both' },
  { name: 'Salário', color: '#22c55e', icon: 'TrendingUp', type: 'finance' },
  { name: 'Alimentação', color: '#ef4444', icon: 'Utensils', type: 'finance' },
  { name: 'Transporte', color: '#0ea5e9', icon: 'Car', type: 'finance' },
];

const insertStarterCategory = db.prepare(`
  INSERT OR IGNORE INTO categories (user_id, name, color, icon, type)
  VALUES (@user_id, @name, @color, @icon, @type)
`);

const seedDefaultCategoriesForUser = db.transaction((userId) => {
  for (const cat of STARTER_CATEGORIES) {
    insertStarterCategory.run({ user_id: userId, ...cat });
  }
});

function ensureAdminUser() {
  const adminName = (process.env.ADMIN_NAME || 'Administrador').trim() || 'Administrador';
  const adminEmail = (process.env.ADMIN_EMAIL || 'admin@rotina.local').trim().toLowerCase();
  const adminPassword = process.env.ADMIN_PASSWORD || '';

  if (!adminPassword) {
    console.warn('[Auth] ADMIN_PASSWORD não definida no .env — usuário admin padrão não foi criado/atualizado.');
    return;
  }

  const existing = db
    .prepare('SELECT id, name, role, password_hash FROM users WHERE email = ?')
    .get(adminEmail);

  if (!existing) {
    const passwordHash = bcrypt.hashSync(adminPassword, 10);
    const createAdmin = db.transaction(() => {
      const result = db
        .prepare("INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, 'admin')")
        .run(adminName, adminEmail, passwordHash);
      const adminId = Number(result.lastInsertRowid);

      // Claim any legacy v1 rows without user_id
      db.prepare('UPDATE tasks SET user_id = ? WHERE user_id IS NULL').run(adminId);
      db.prepare('UPDATE daily_routines SET user_id = ? WHERE user_id IS NULL').run(adminId);
      db.prepare('UPDATE routine_logs SET user_id = ? WHERE user_id IS NULL').run(adminId);
      db.prepare('UPDATE task_comments SET user_id = ? WHERE user_id IS NULL').run(adminId);

      seedDefaultCategoriesForUser(adminId);
      return adminId;
    });
    createAdmin();
    console.log(`[Auth] Usuário admin padrão criado: ${adminEmail}`);
    return;
  }

  const needsPasswordUpdate = !bcrypt.compareSync(adminPassword, existing.password_hash);
  const needsNameUpdate = existing.name !== adminName;
  const needsRoleUpdate = existing.role !== 'admin';
  if (needsPasswordUpdate || needsNameUpdate || needsRoleUpdate) {
    const nextHash = needsPasswordUpdate
      ? bcrypt.hashSync(adminPassword, 10)
      : existing.password_hash;
    db.prepare("UPDATE users SET name = ?, password_hash = ?, role = 'admin' WHERE id = ?").run(
      adminName,
      nextHash,
      existing.id
    );
    console.log(`[Auth] Credenciais do usuário admin sincronizadas com .env: ${adminEmail}`);
  }
}

ensureAdminUser();

function getLocalDateString(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

module.exports = {
  db,
  dbPath,
  uploadsDir,
  getLocalDateString,
  seedDefaultCategoriesForUser,
};
