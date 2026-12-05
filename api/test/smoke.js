/* Vigie-fridge API — test/smoke.js — © 2026 Jérémy Bizeul / Vigie-lance
   Tests sans base de données : validations, dates, authentification. Lancer : npm test */
'use strict';
process.env.JWT_SECRET = 'x'.repeat(40);
process.env.INVITE_CODE = 'code-test';
const assert = require('assert');
const { dateEtiquette, oid, HttpError } = require('../src/util');
const { signer } = require('../src/auth');
const { createApp } = require('../src/app');

let n = 0;
const ok = (nom, fn) => Promise.resolve().then(fn).then(() => { n++; console.log('OK  ' + nom); }, (e) => { console.error('KO  ' + nom + ' -> ' + e.message); process.exitCode = 1; });

(async () => {
  await ok('date jour', () => { const d = dateEtiquette('2029-05-31'); assert.equal(d.precision, 'jour'); assert.equal(d.dateLimiteFin.toISOString().slice(0, 10), '2029-05-31'); });
  await ok('date mois seul -> dernier jour du mois', () => { const d = dateEtiquette('2028-02'); assert.equal(d.precision, 'mois'); assert.equal(d.dateLimiteFin.toISOString().slice(0, 10), '2028-02-29'); });
  await ok('date 31 avril refusée', () => assert.throws(() => dateEtiquette('2028-04-31'), HttpError));
  await ok('date mois 13 refusée', () => assert.throws(() => dateEtiquette('2028-13'), HttpError));
  await ok('date texte refusée', () => assert.throws(() => dateEtiquette('05/2029'), HttpError));
  await ok('identifiant invalide refusé', () => assert.throws(() => oid('abc'), HttpError));

  const srv = createApp().listen(0);
  const base = 'http://127.0.0.1:' + srv.address().port;
  const appel = async (m, p, corps, token) => {
    const r = await fetch(base + p, { method: m, headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}) }, body: corps ? JSON.stringify(corps) : undefined });
    return { status: r.status, json: await r.json().catch(() => null) };
  };
  const token = signer('64b7f0f0f0f0f0f0f0f0f0f0');
  try {
    await ok('santé publique', async () => assert.equal((await appel('GET', '/api/sante')).status, 200));
    await ok('route protégée sans jeton -> 401', async () => assert.equal((await appel('GET', '/api/equipements')).status, 401));
    await ok('jeton falsifié -> 401', async () => assert.equal((await appel('GET', '/api/equipements', null, token + 'x')).status, 401));
    await ok('inscription : mauvais code -> 403', async () => assert.equal((await appel('POST', '/api/auth/register', { inviteCode: 'non', email: 'a@b.fr', password: 'motdepasse123' })).status, 403));
    await ok('inscription : mot de passe court -> 400', async () => assert.equal((await appel('POST', '/api/auth/register', { inviteCode: 'code-test', email: 'a@b.fr', password: 'court' })).status, 400));
    await ok('inscription : email invalide -> 400', async () => assert.equal((await appel('POST', '/api/auth/register', { inviteCode: 'code-test', email: 'pasunemail', password: 'motdepasse123' })).status, 400));
    await ok('stock : identifiant invalide -> 400', async () => assert.equal((await appel('POST', '/api/stock', { equipementId: 'nimporte' }, token)).status, 400));
    await ok('foyer : sexe invalide -> 400', async () => assert.equal((await appel('POST', '/api/foyers', { lieu: 'Bannalec', membres: [{ sexe: 'X', anneeNaissance: 1980 }] }, token)).status, 400));
    await ok('route inconnue -> 404', async () => assert.equal((await appel('GET', '/api/nimportequoi', null, token)).status, 404));
    await ok('JSON invalide -> 400', async () => { const r = await fetch(base + '/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{pas du json' }); assert.equal(r.status, 400); });
  } finally { srv.close(); }
  console.log(n + ' tests OK' + (process.exitCode ? ' — AVEC ÉCHECS' : ''));
})();
