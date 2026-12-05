/* Vigie-fridge API — auth.js — © 2026 Jérémy Bizeul / Vigie-lance */
'use strict';
const jwt = require('jsonwebtoken');
const { HttpError, oid } = require('./util');

const secret = () => {
  if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) throw new Error('JWT_SECRET manquant ou trop court (32 caractères minimum)');
  return process.env.JWT_SECRET;
};
const signer = (userId) => jwt.sign({ sub: String(userId) }, secret(), { expiresIn: '30d' });
function requireAuth(req, res, next) {
  const h = req.headers.authorization || '';
  const t = h.startsWith('Bearer ') ? h.slice(7) : '';
  try {
    const p = jwt.verify(t, secret());
    req.userId = oid(p.sub);
    next();
  } catch (e) { next(new HttpError(401, 'Connexion requise')); }
}
module.exports = { signer, requireAuth };
