const fs = require('fs');
const path = require('path');
const express = require('express');
const cors = require('cors');
const { dbPath } = require('./db');

const categoriesRouter = require('./routes/categories');
const tasksRouter = require('./routes/tasks');
const routinesRouter = require('./routes/routines');
const dashboardRouter = require('./routes/dashboard');

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';

app.use(cors());
app.use(express.json());

app.get('/api/health', (_req, res) => {
  res.json({
    status: 'ok',
    dbPath,
    timestamp: new Date().toISOString(),
  });
});

app.use('/api/categories', categoriesRouter);
app.use('/api/tasks', tasksRouter);
app.use('/api/routines', routinesRouter);
app.use('/api/dashboard', dashboardRouter);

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
  console.log(`Rotina backend rodando em http://${HOST}:${PORT}`);
  console.log(`SQLite salvo em: ${dbPath}`);
});
