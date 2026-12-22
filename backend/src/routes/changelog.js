const fs = require('fs');
const path = require('path');
const express = require('express');

const router = express.Router();

const CHANGELOG_PATH = path.resolve(__dirname, '../../../docs/CHANGELOG.md');

// GET /api/changelog
router.get('/', (_req, res) => {
  try {
    if (!fs.existsSync(CHANGELOG_PATH)) {
      return res.json({
        content: '# Histórico de Mudanças\n\nNenhum registro encontrado.',
        updated_at: null,
      });
    }
    const stat = fs.statSync(CHANGELOG_PATH);
    const content = fs.readFileSync(CHANGELOG_PATH, 'utf8');
    return res.json({
      content,
      updated_at: stat.mtime.toISOString(),
    });
  } catch (err) {
    return res.status(500).json({ error: err.message || 'Erro ao ler o changelog.' });
  }
});

module.exports = router;
