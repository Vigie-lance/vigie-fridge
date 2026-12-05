/* Vigie-fridge API — app.js — © 2026 Jérémy Bizeul / Vigie-lance */
'use strict';
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const { requireAuth } = require('./auth');

function createApp() {
  const app = express();
  app.set('trust proxy', 1); // derrière le proxy de Render
  app.use(helmet());
  const origines = (process.env.CORS_ORIGIN || '').split(',').map((s) => s.trim()).filter(Boolean);
  app.use(cors({ origin: origines.length ? origines : false }));
  app.use(express.json({ limit: '200kb' }));

  app.get('/api/sante', (req, res) => res.json({ ok: true, appli: 'vigie-fridge' }));

  app.use('/api/auth', rateLimit({ windowMs: 15 * 60 * 1000, max: 30, standardHeaders: true, legacyHeaders: false }));
  app.use('/api/auth', require('./routes/auth'));

  app.use('/api', requireAuth);
  app.use('/api/foyers', require('./routes/foyers'));
  app.use('/api/equipements', require('./routes/equipements'));
  app.use('/api/produits', require('./routes/produits'));
  app.use('/api/stock', require('./routes/stock'));
  app.use('/api/tableau', require('./routes/tableau'));
  app.use('/api/rappels', require('./routes/rappels'));
  app.use('/api/releves', require('./routes/releves'));

  app.use('/api', (req, res) => res.status(404).json({ erreur: 'Introuvable' }));
  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    if (err.type === 'entity.parse.failed') return res.status(400).json({ erreur: 'JSON invalide' });
    if (err.status) return res.status(err.status).json({ erreur: err.message });
    console.error('[Vigie-fridge API] Erreur :', err);
    res.status(500).json({ erreur: 'Erreur serveur' });
  });
  return app;
}
module.exports = { createApp };
