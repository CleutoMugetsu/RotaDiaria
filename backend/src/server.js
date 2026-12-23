const fs = require('fs');
const path = require('path');
const express = require('express');
const cors = require('cors');
const { dbPath } = require('./db');
const { startAutoBackupScheduler } = require('./lib/autoBackup');
const { startTelegramBot } = require('./lib/telegramBot');
const { requireAuth, requireAdmin } = require('./middleware/auth');

const authRouter = require('./routes/auth');
const usersRouter = require('./routes/users');
const categoriesRouter = require('./routes/categories');
const tasksRouter = require('./routes/tasks');
const attachmentsRouter = require('./routes/attachments');
const searchRouter = require('./routes/search');
const notificationsRouter = require('./routes/notifications');
const routinesRouter = require('./routes/routines');
const dashboardRouter = require('./routes/dashboard');
const backupRouter = require('./routes/backup');
const accountsRouter = require('./routes/accounts');
const creditCardsRouter = require('./routes/creditCards');
const transactionsRouter = require('./routes/transactions');
const budgetsRouter = require('./routes/budgets');
const financeAnalyticsRouter = require('./routes/financeAnalytics');
const ofxImportRouter = require('./routes/ofxImport');
const futurePurchasesRouter = require('./routes/futurePurchases');
const changelogRouter = require('./routes/changelog');
const settingsRouter = require('./routes/settings');
const assistantRouter = require('./routes/assistant');

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';

app.use(cors());
app.use(express.json({ limit: '10mb' }));

// Public endpoints
app.get('/api/health', (_req, res) => {
  res.json({
    status: 'ok',
    version: '2.0',
    dbPath,
    timestamp: new Date().toISOString(),
  });
});

app.use('/api/auth', authRouter);

// Admin-only endpoints
app.use('/api/users', requireAuth, requireAdmin, usersRouter);

// Protected endpoints (strictly isolated by req.userId)
app.use('/api/categories', requireAuth, categoriesRouter);
app.use('/api/tasks', requireAuth, tasksRouter);
app.use('/api/attachments', requireAuth, attachmentsRouter);
app.use('/api/search', requireAuth, searchRouter);
app.use('/api/notifications', requireAuth, notificationsRouter);
app.use('/api/routines', requireAuth, routinesRouter);
app.use('/api/dashboard', requireAuth, dashboardRouter);
app.use('/api/backup', requireAuth, backupRouter);
app.use('/api/accounts', requireAuth, accountsRouter);
app.use('/api/credit-cards', requireAuth, creditCardsRouter);
app.use('/api/transactions', requireAuth, transactionsRouter);
app.use('/api/budgets', requireAuth, budgetsRouter);
app.use('/api/finance/ofx', requireAuth, ofxImportRouter);
app.use('/api/finance', requireAuth, financeAnalyticsRouter);
app.use('/api/future-purchases', requireAuth, futurePurchasesRouter);
app.use('/api/changelog', requireAuth, changelogRouter);
app.use('/api/settings', requireAuth, settingsRouter);
app.use('/api/assistant', requireAuth, assistantRouter);

app.use('/api/*', (_req, res) => {
  res.status(404).json({ error: 'Endpoint da API não encontrado.' });
});

const frontendDist = process.env.FRONTEND_DIST
  ? path.resolve(process.env.FRONTEND_DIST)
  : path.resolve(__dirname, '../../frontend/dist');

if (fs.existsSync(frontendDist)) {
  app.use(express.static(frontendDist));
  app.get('*', (_req, res) => {
    res.sendFile(path.join(frontendDist, 'index.html'));
  });
}

app.use((err, _req, res, _next) => {
  console.error('[API Error]', err);
  res.status(err.status || 500).json({
    error: err.message || 'Erro interno do servidor.',
  });
});

app.listen(PORT, HOST, () => {
  console.log(`Rotina backend v2.0 rodando em http://${HOST}:${PORT}`);
  console.log(`SQLite salvo em: ${dbPath}`);
  startAutoBackupScheduler();
  startTelegramBot();
});
