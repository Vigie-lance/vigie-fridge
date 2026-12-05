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

  const { famille, estimerStockBas } = require('../src/routes/tableau');
  await ok('famille : poulet -> viandes, sarladaise -> féculents', () => { assert.equal(famille('Filets de poulet surgelés'), 'viandes'); assert.equal(famille('Pommes de terre à la sarladaise'), 'feculents'); assert.equal(famille('Noix de Saint-Jacques 20/30'), 'poissons'); assert.equal(famille('Glace vanille'), 'desserts'); assert.equal(famille('Truc'), 'autres'); });
  await ok('stock bas : moins de 2 sorties = pas suivi', () => assert.equal(estimerStockBas({ a: 5 }, { a: { nom: 'A', total: 1, sorties: 1 } }, 30).suivis.length, 0));
  await ok('stock bas : rythme 1/jour, reste 3 -> bas ; reste 0 -> épuisé ; reste 40 -> ok', () => {
    const r = estimerStockBas({ a: 3, b: 0, c: 40 }, { a: { nom: 'A', total: 30, sorties: 5 }, b: { nom: 'B', total: 30, sorties: 5 }, c: { nom: 'C', total: 30, sorties: 5 } }, 30);
    assert.equal(r.suivis.length, 3); assert.deepEqual(r.bas.map((x) => x.nom + ':' + x.etat), ['B:epuise', 'A:bas']); });

  const { evaluer, lireIdentification, gtinEgal } = require('../src/routes/rappels');
  await ok('rappels : code-barres EAN13 = GTIN14 avec zéro devant', () => { assert.ok(gtinEgal('3760018883176', '03760018883176')); assert.ok(!gtinEgal('3760018883176', '3700158412362')); assert.ok(!gtinEgal('1234', '1234')); });
  await ok('rappels : lecture de l\'identification', () => { const i = lireIdentification('3760018883176$k316b$date limite de consommation$2026-12-10$'); assert.equal(i.gtin, '3760018883176'); assert.equal(i.lot, 'k316b'); assert.equal(i.debut, '2026-12-10'); });
  const prodA = { codeBarres: '3760018883176', marque: '' };
  const rap = (id) => ({ numero_fiche: 'X', identification_produits: [id], marque_produit: 'autre', modeles_ou_references: 'autre chose', libelle: '' });
  await ok('rappels : même code-barres + même lot (casse ignorée) -> rappel', () => assert.equal(evaluer({ numLot: 'K316B', produitNom: 'A' }, prodA, rap('3760018883176$k316b$date limite de consommation$2026-12-10$')).niveau, 'rappel'));
  await ok('rappels : même code-barres, autre lot -> aucune alerte', () => assert.equal(evaluer({ numLot: 'ZZ99', produitNom: 'A' }, prodA, rap('3760018883176$k316b$date limite de consommation$2026-12-10$')), null));
  await ok('rappels : lot du stock inconnu -> à vérifier', () => assert.equal(evaluer({ numLot: '', produitNom: 'A' }, prodA, rap('3760018883176$k316b$date limite de consommation$2026-12-10$')).niveau, 'verifier'));
  await ok('rappels : tous les lots -> rappel ; date hors plage -> aucune alerte', () => {
    const r = rap('3760018883176$tous les lots$date limite de consommation$2023-06-01$2029-06-30');
    assert.equal(evaluer({ numLot: 'Q', dateLimiteFin: new Date('2027-01-01') }, prodA, r).niveau, 'rappel');
    assert.equal(evaluer({ numLot: 'Q', dateLimiteFin: new Date('2031-01-01') }, prodA, r), null); });
  await ok('rappels : lot décrit par une plage -> à vérifier', () => assert.equal(evaluer({ numLot: 'Q1', produitNom: 'A' }, prodA, rap('3760018883176$vendues entre le 25/11 et le 29/11$date limite de consommation$2026-11-27$')).niveau, 'verifier'));
  await ok('rappels : par le nom, sans marque = 3 mots distinctifs ; 2 mots seulement ou marque absente -> rien', () => {
    const r = { numero_fiche: 'N', identification_produits: [], marque_produit: 'x', modeles_ou_references: 'cordons bleus de dinde panés', libelle: '' };
    assert.equal(evaluer({ produitNom: 'Cordons bleus de dinde' }, {}, r).niveau, 'verifier');
    assert.equal(evaluer({ produitNom: 'Glace vanille' }, {}, r), null);
    assert.equal(evaluer({ produitNom: 'Noix de Saint-Jacques 20/30 surgelées' }, {}, { numero_fiche: 'S', identification_produits: [], marque_produit: 'sans marque', modeles_ou_references: 'coquilles st jacques', libelle: '' }), null);
    assert.equal(evaluer({ produitNom: 'Cordons bleus de dinde' }, { marque: 'Autre' }, r), null);
    assert.equal(evaluer({ produitNom: 'Cordons bleus de dinde' }, { marque: 'x' }, r).niveau, 'verifier'); });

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
