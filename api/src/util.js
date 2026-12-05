/* Vigie-fridge API — util.js — © 2026 Jérémy Bizeul / Vigie-lance */
'use strict';
const { ObjectId } = require('mongodb');

class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
const oid = (v) => {
  if (typeof v !== 'string' || !ObjectId.isValid(v) || String(new ObjectId(v)) !== v) throw new HttpError(400, 'Identifiant invalide');
  return new ObjectId(v);
};
const str = (v, nom, max = 120, requis = true) => {
  if (v === undefined || v === null || v === '') { if (requis) throw new HttpError(400, nom + ' requis'); return undefined; }
  if (typeof v !== 'string') throw new HttpError(400, nom + ' invalide');
  const t = v.trim();
  if (!t && requis) throw new HttpError(400, nom + ' requis');
  if (t.length > max) throw new HttpError(400, nom + ' trop long');
  return t;
};
const num = (v, nom, { min = 0, max = 1e6, requis = true } = {}) => {
  if (v === undefined || v === null || v === '') { if (requis) throw new HttpError(400, nom + ' requis'); return undefined; }
  const n = Number(v);
  if (!Number.isFinite(n) || n < min || n > max) throw new HttpError(400, nom + ' invalide');
  return n;
};
// Date d'étiquette : "AAAA-MM-JJ" (jour) ou "AAAA-MM" (mois seul). Renvoie { dateLimite, precision, dateLimiteFin }.
function dateEtiquette(v) {
  const m = /^(\d{4})-(\d{2})(?:-(\d{2}))?$/.exec(String(v || ''));
  if (!m) throw new HttpError(400, 'Date invalide (AAAA-MM-JJ ou AAAA-MM)');
  const y = +m[1], mo = +m[2];
  if (mo < 1 || mo > 12 || y < 2000 || y > 2100) throw new HttpError(400, 'Date invalide');
  if (m[3]) {
    const d = +m[3];
    const fin = new Date(Date.UTC(y, mo - 1, d));
    if (fin.getUTCMonth() !== mo - 1) throw new HttpError(400, 'Date invalide');
    return { dateLimite: v, precision: 'jour', dateLimiteFin: fin };
  }
  return { dateLimite: v, precision: 'mois', dateLimiteFin: new Date(Date.UTC(y, mo, 0)) }; // dernier jour du mois
}
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
module.exports = { HttpError, oid, str, num, dateEtiquette, wrap };
