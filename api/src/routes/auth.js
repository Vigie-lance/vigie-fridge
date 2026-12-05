/* Vigie-fridge API — routes/auth.js — © 2026 Jérémy Bizeul / Vigie-lance */
'use strict';
const router = require('express').Router();
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const { col } = require('../db');
const { signer, requireAuth } = require('../auth');
const { HttpError, str, wrap } = require('../util');

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const egal = (a, b) => { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && crypto.timingSafeEqual(x, y); };

// Inscription réservée aux personnes qui connaissent le code d'invitation (variable INVITE_CODE sur Render).
router.post('/register', wrap(async (req, res) => {
  const attendu = process.env.INVITE_CODE;
  if (!attendu) throw new HttpError(503, 'Inscriptions fermées');
  const code = str(req.body.inviteCode, 'Code d\'invitation', 200);
  if (!egal(code, attendu)) throw new HttpError(403, 'Code d\'invitation incorrect');
  const email = str(req.body.email, 'Email', 200).toLowerCase();
  if (!EMAIL.test(email)) throw new HttpError(400, 'Email invalide');
  const mdp = str(req.body.password, 'Mot de passe', 200);
  if (mdp.length < 10) throw new HttpError(400, 'Mot de passe : 10 caractères minimum');
  const hash = await bcrypt.hash(mdp, 11);
  try {
    const r = await col('users').insertOne({ email, passwordHash: hash, createdAt: new Date() });
    res.status(201).json({ token: signer(r.insertedId), email });
  } catch (e) {
    if (e.code === 11000) throw new HttpError(409, 'Un compte existe déjà avec cet email');
    throw e;
  }
}));

router.post('/login', wrap(async (req, res) => {
  const email = str(req.body.email, 'Email', 200).toLowerCase();
  const mdp = str(req.body.password, 'Mot de passe', 200);
  const u = await col('users').findOne({ email });
  // comparaison faite même si le compte n'existe pas (limite l'énumération des comptes)
  const ok = await bcrypt.compare(mdp, u ? u.passwordHash : '$2a$11$invalidinvalidinvalidinvalidinvalidinvalidinvalidinvalidin');
  if (!u || !ok) throw new HttpError(401, 'Email ou mot de passe incorrect');
  res.json({ token: signer(u._id), email: u.email });
}));

router.get('/moi', requireAuth, wrap(async (req, res) => {
  const u = await col('users').findOne({ _id: req.userId }, { projection: { email: 1 } });
  if (!u) throw new HttpError(401, 'Connexion requise');
  res.json({ id: u._id, email: u.email });
}));
module.exports = router;
