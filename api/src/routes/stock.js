/* Vigie-fridge API — routes/stock.js — © 2026 Jérémy Bizeul / Vigie-lance
   Entrées en stock (lot, date DLC/DDM, prix), consommation, déplacement et historique. */
'use strict';
const router = require('express').Router();
const { col } = require('../db');
const { equipementAvecDroit } = require('../access');
const { HttpError, oid, str, num, dateEtiquette, wrap } = require('../util');

const { uniteValide, quantiteValide, arrondi, limiteApresOuverture, prefixeLot, JOUR } = require('../regles');
const aujourdhuiParis = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' });
const TYPES_DATE = ['DLC', 'DDM'];
const empExiste = (equip, empId) => (equip.emplacements || []).some((e) => e.id.equals(empId));
// Ajoute la vignette du produit (imageUrl du catalogue) à chaque ligne de stock
async function avecImages(liste) {
  const ids = [...new Set(liste.map((l) => String(l.produitId)))].filter((x) => x && x !== 'undefined');
  if (!ids.length) return liste;
  const prods = await col('produits').find({ _id: { $in: ids.map((i) => oid(i)) } }, { projection: { imageUrl: 1 } }).toArray();
  const img = {}; prods.forEach((x) => { img[String(x._id)] = x.imageUrl || ''; });
  return liste.map((l) => ({ ...l, imageUrl: img[String(l.produitId)] || '' }));
}
// Après ouverture : la date limite devient la plus proche entre l'étiquette et (ouverture + durée) ; consommation après ouverture = DLC
function appliquerOuverture(ligne, ouvertLe, duree) {
  const etiquette = ligne.dateLimiteFinEtiquette !== undefined ? ligne.dateLimiteFinEtiquette : (ligne.infoManquante ? null : ligne.dateLimiteFin);
  const { fin, parOuverture } = limiteApresOuverture(etiquette, ouvertLe, duree);
  const maj = { ouvertLe, dureeApresOuverture: duree, dateLimiteFinEtiquette: etiquette || null, dateLimiteFin: fin, infoManquante: false };
  if (parOuverture) Object.assign(maj, { dateLimite: fin.toISOString().slice(0, 10), precision: 'jour', typeDate: 'DLC' });
  return maj;
}
// Détails d'une bouteille (cave à vin) : millésime, appellation, garde conseillée
function lireDetails(d) {
  if (!d || typeof d !== 'object') return undefined;
  const out = {};
  if (d.millesime) out.millesime = num(d.millesime, 'Millésime', { min: 1800, max: 2100 });
  if (d.appellation) out.appellation = str(d.appellation, 'Appellation', 100);
  if (d.gardeJusqua) out.gardeJusqua = num(d.gardeJusqua, 'Garde jusqu\'en', { min: 1900, max: 2200 });
  return Object.keys(out).length ? out : undefined;
}
const mouvement = (m) => col('mouvements').insertOne({ ...m, date: new Date() });

// Entrée en stock
router.post('/', wrap(async (req, res) => {
  // Sans équipement : produit « à ranger » (acheté mais pas encore placé dans un congélateur)
  let equipementId = null, emplacementId = null;
  if (req.body.equipementId) {
    equipementId = oid(req.body.equipementId);
    const { equip } = await equipementAvecDroit(equipementId, req.userId, 'ecriture');
    emplacementId = oid(req.body.emplacementId);
    if (!empExiste(equip, emplacementId)) throw new HttpError(400, 'Emplacement inconnu dans cet équipement');
  }
  const produit = await col('produits').findOne({ _id: oid(req.body.produitId) });
  if (!produit) throw new HttpError(404, 'Produit introuvable');
  // Date absente ou illisible : la ligne est créée « info manquante » et apparaît dans les alertes jusqu'à complétion
  const sansDate = !req.body.dateLimite;
  let typeDate = null;
  if (!sansDate || req.body.typeDate) {
    typeDate = str(req.body.typeDate, 'Type de date', 3);
    if (!TYPES_DATE.includes(typeDate)) throw new HttpError(400, 'Type de date : DLC ou DDM');
  }
  const unite = uniteValide(req.body.unite);
  // Plat maison sans numéro de lot saisi : on réserve le suivant (nouvelle fournée). Un numéro saisi = ajout à une fournée existante.
  let numLotAuto = null;
  if (req.body.maisonFait && !str(req.body.numLot, 'Numéro de lot', 60, false)) {
    const p = prefixeLot(req.body.dateFabrication || aujourdhuiParis());
    if (!p) throw new HttpError(400, 'Date de préparation invalide');
    const c = await col('compteurs_lots').findOneAndUpdate({ _id: p }, { $inc: { n: 1 } }, { upsert: true, returnDocument: 'after' });
    numLotAuto = p + '-' + (c.value ? c.value.n : c.n);
  }
  const doc = {
    equipementId, emplacementId, produitId: produit._id, produitNom: produit.nom,
    unite, quantite: quantiteValide(req.body.quantite, unite),
    maisonFait: req.body.maisonFait ? true : undefined,
    dateFabrication: req.body.dateFabrication ? dateEtiquette(req.body.dateFabrication).dateLimiteFin : undefined,
    details: lireDetails(req.body.details),
    numLot: numLotAuto || str(req.body.numLot, 'Numéro de lot', 60, false),
    typeDate, ...(sansDate ? { dateLimite: null, precision: null, dateLimiteFin: null, infoManquante: true } : dateEtiquette(req.body.dateLimite)),
    note: str(req.body.note, 'Note', 200, false),
    dateCongelation: req.body.dateCongelation ? dateEtiquette(req.body.dateCongelation).dateLimiteFin : undefined,
    prixUnitaire: num(req.body.prixUnitaire, 'Prix unitaire', { min: 0, max: 100000, requis: false }),
    magasin: str(req.body.magasin, 'Magasin', 80, false),
    creePar: req.userId, creeLe: new Date(),
  };
  if (req.body.ouvertLe && req.body.dureeApresOuverture) {
    Object.assign(doc, appliquerOuverture(doc, dateEtiquette(req.body.ouvertLe).dateLimiteFin, num(req.body.dureeApresOuverture, 'Durée après ouverture', { min: 1, max: 3650 })));
  }
  const r = await col('stock').insertOne(doc);
  await mouvement({ type: 'entree', stockId: r.insertedId, produitId: produit._id, produitNom: produit.nom, equipementId, vers: emplacementId, quantite: doc.quantite, userId: req.userId });
  res.status(201).json({ ...doc, _id: r.insertedId });
}));

// Produits « à ranger » de l'utilisateur (sans équipement)
// Prochain numéro de lot « fournée » pour une date (sans le réserver) : AAMMJJ-N
router.get('/prochain-lot', wrap(async (req, res) => {
  const p = prefixeLot(req.query.date || aujourdhuiParis());
  if (!p) throw new HttpError(400, 'Date invalide');
  const c = await col('compteurs_lots').findOne({ _id: p });
  res.json({ numLot: p + '-' + ((c ? c.n : 0) + 1) });
}));

router.get('/a-ranger', wrap(async (req, res) => {
  res.json(await avecImages(await col('stock').find({ equipementId: null, creePar: req.userId }).sort({ dateLimiteFin: 1 }).toArray()));
}));

// Contenu d'un équipement
router.get('/equipement/:id', wrap(async (req, res) => {
  const { equip } = await equipementAvecDroit(oid(req.params.id), req.userId, 'lecture');
  res.json(await avecImages(await col('stock').find({ equipementId: equip._id }).sort({ dateLimiteFin: 1 }).toArray()));
}));

// Produits dont la date approche (ou dépassée), sur tous les équipements accessibles
router.get('/bientot', wrap(async (req, res) => {
  const jours = num(req.query.jours ?? 30, 'Jours', { min: 0, max: 3650 });
  const equips = await col('equipements').find({ $or: [{ ownerId: req.userId }, { 'partages.userId': req.userId }] }, { projection: { _id: 1 } }).toArray();
  const limite = new Date(Date.now() + jours * 86400000);
  const liste = await col('stock').find({ $and: [
    { $or: [{ equipementId: { $in: equips.map((e) => e._id) } }, { equipementId: null, creePar: req.userId }] },
    { $or: [{ dateLimiteFin: { $lte: limite } }, { infoManquante: true }] },
  ] }).sort({ dateLimiteFin: 1 }).toArray();
  const now = new Date();
  res.json((await avecImages(liste)).map((s) => (s.infoManquante
    ? { ...s, depasse: false, niveau: 'manquante' }
    : { ...s, depasse: s.dateLimiteFin < now, niveau: s.dateLimiteFin < now ? (s.typeDate === 'DLC' ? 'rouge' : 'orange') : 'bientot' })));
}));

async function chargerStock(id, userId, minimum) {
  const s = await col('stock').findOne({ _id: id });
  if (!s) throw new HttpError(404, 'Ligne de stock introuvable');
  if (!s.equipementId) { // produit à ranger : réservé à celui qui l'a saisi
    if (!s.creePar || !s.creePar.equals(userId)) throw new HttpError(404, 'Ligne de stock introuvable');
    return { s, equip: null };
  }
  const { equip } = await equipementAvecDroit(s.equipementId, userId, minimum);
  return { s, equip };
}

// Recherche (rappel produit) : par numéro de lot, nom ou code-barres, sur tout ce que l'utilisateur peut voir
const echap = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
router.get('/recherche', wrap(async (req, res) => {
  const q = str(req.query.q, 'Recherche', 60);
  if (q.length < 2) throw new HttpError(400, 'Saisis au moins 2 caractères');
  const motif = echap(q.trim()).replace(/\s+/g, '\\s*');
  const equips = await col('equipements').find({ $or: [{ ownerId: req.userId }, { 'partages.userId': req.userId }] }).toArray();
  const prods = /^\d{8,14}$/.test(q) ? await col('produits').find({ codeBarres: q }, { projection: { _id: 1 } }).toArray() : [];
  const crit = [{ numLot: { $regex: motif, $options: 'i' } }, { produitNom: { $regex: motif, $options: 'i' } }];
  if (prods.length) crit.push({ produitId: { $in: prods.map((p) => p._id) } });
  const liste = await col('stock').find({ $and: [
    { $or: [{ equipementId: { $in: equips.map((e) => e._id) } }, { equipementId: null, creePar: req.userId }] },
    { $or: crit },
  ] }).sort({ produitNom: 1 }).limit(100).toArray();
  const lieu = (st) => {
    if (!st.equipementId) return { equipementNom: null, emplacementNom: null };
    const e = equips.find((x) => x._id.equals(st.equipementId));
    const em = e && (e.emplacements || []).find((m) => st.emplacementId && m.id.equals(st.emplacementId));
    return { equipementNom: e ? e.nom : null, emplacementNom: em ? em.nom : null };
  };
  res.json((await avecImages(liste)).map((st) => ({ ...st, ...lieu(st) })));
}));

// Compléter / corriger une ligne (date manquante, lot, prix, note)
router.patch('/:id', wrap(async (req, res) => {
  const { s } = await chargerStock(oid(req.params.id), req.userId, 'ecriture');
  const maj = {};
  if (req.body.dateLimite) {
    const t = str(req.body.typeDate || s.typeDate, 'Type de date', 3);
    if (!TYPES_DATE.includes(t)) throw new HttpError(400, 'Type de date : DLC ou DDM');
    Object.assign(maj, { typeDate: t }, dateEtiquette(req.body.dateLimite), { infoManquante: false });
  }
  if (req.body.numLot !== undefined) maj.numLot = str(req.body.numLot, 'Numéro de lot', 60, false);
  if (req.body.note !== undefined) maj.note = str(req.body.note, 'Note', 200, false);
  if (req.body.prixUnitaire !== undefined) maj.prixUnitaire = num(req.body.prixUnitaire, 'Prix unitaire', { min: 0, max: 100000, requis: false });
  if (!Object.keys(maj).length) throw new HttpError(400, 'Rien à modifier');
  const r = await col('stock').findOneAndUpdate({ _id: s._id }, { $set: maj }, { returnDocument: 'after' });
  res.json(r);
}));

// Consommation (sortie de stock) — alimente l'historique de consommation
router.post('/:id/consommer', wrap(async (req, res) => {
  const { s } = await chargerStock(oid(req.params.id), req.userId, 'ecriture');
  const unite = uniteValide(s.unite);
  const q = quantiteValide(req.body.quantite ?? 1, unite);
  const r = await col('stock').findOneAndUpdate({ _id: s._id, quantite: { $gte: q } }, { $inc: { quantite: -q } }, { returnDocument: 'after' });
  if (!r) throw new HttpError(409, 'Quantité insuffisante en stock');
  await mouvement({ type: 'consommation', stockId: s._id, produitId: s.produitId, produitNom: s.produitNom, equipementId: s.equipementId, de: s.emplacementId, quantite: q, unite, prixUnitaire: s.prixUnitaire, userId: req.userId });
  const restant = arrondi(r.quantite);
  if (restant <= 0) await col('stock').deleteOne({ _id: s._id, quantite: { $lte: 0.0005 } });
  else if (restant !== r.quantite) await col('stock').updateOne({ _id: s._id }, { $set: { quantite: restant } });
  res.json({ restant: Math.max(0, restant) });
}));

// Correction de quantité (inventaire, erreur de saisie, paquet qui contient plusieurs pièces) ; le prix unitaire peut être ajusté en même temps
router.post('/:id/corriger', wrap(async (req, res) => {
  const { s } = await chargerStock(oid(req.params.id), req.userId, 'ecriture');
  const unite = req.body.unite !== undefined ? uniteValide(req.body.unite) : uniteValide(s.unite);
  const q = quantiteValide(req.body.quantite, unite);
  const ancienne = s.quantite;
  const maj = { quantite: q, unite };
  if (req.body.prixUnitaire !== undefined && req.body.prixUnitaire !== null) maj.prixUnitaire = num(req.body.prixUnitaire, 'Prix unitaire', { min: 0, max: 100000, requis: false });
  const r = await col('stock').findOneAndUpdate({ _id: s._id }, { $set: maj }, { returnDocument: 'after' });
  await mouvement({ type: 'correction', stockId: s._id, produitId: s.produitId, produitNom: s.produitNom, equipementId: s.equipementId, de: s.emplacementId, quantite: q, ancienneQuantite: ancienne, userId: req.userId });
  res.json(r);
}));

// Ouverture d'un produit (frigo surtout) : « ouvert le … », à consommer sous N jours. Si on n'ouvre qu'une partie de la ligne, elle est scindée.
router.post('/:id/ouvrir', wrap(async (req, res) => {
  const { s } = await chargerStock(oid(req.params.id), req.userId, 'ecriture');
  const duree = num(req.body.duree, 'Durée après ouverture (jours)', { min: 1, max: 3650 });
  const ouvertLe = req.body.ouvertLe ? dateEtiquette(req.body.ouvertLe).dateLimiteFin : new Date(new Date().toISOString().slice(0, 10));
  const q = quantiteValide(req.body.quantite ?? s.quantite, uniteValide(s.unite), s.quantite);
  const maj = appliquerOuverture(s, ouvertLe, duree);
  let id = s._id;
  if (q === arrondi(s.quantite)) {
    await col('stock').updateOne({ _id: s._id }, { $set: maj });
  } else {
    const r = await col('stock').findOneAndUpdate({ _id: s._id, quantite: { $gt: q } }, { $inc: { quantite: -q } }, { returnDocument: 'after' });
    if (!r) throw new HttpError(409, 'Quantité insuffisante en stock');
    if (arrondi(r.quantite) !== r.quantite) await col('stock').updateOne({ _id: s._id }, { $set: { quantite: arrondi(r.quantite) } });
    const { _id, ...copie } = s;
    id = (await col('stock').insertOne({ ...copie, ...maj, quantite: q })).insertedId;
  }
  await mouvement({ type: 'ouverture', stockId: id, produitId: s.produitId, produitNom: s.produitNom, equipementId: s.equipementId, de: s.emplacementId, quantite: q, userId: req.userId });
  res.json({ ok: true, stockId: id, dateLimite: maj.dateLimite || s.dateLimite, dateLimiteFin: maj.dateLimiteFin });
}));

// Déplacement vers un autre emplacement (ou un autre équipement si droits d'écriture sur les deux)
router.post('/:id/deplacer', wrap(async (req, res) => {
  const { s } = await chargerStock(oid(req.params.id), req.userId, 'ecriture');
  const versEquipId = req.body.equipementId ? oid(req.body.equipementId) : s.equipementId;
  if (!versEquipId) throw new HttpError(400, 'Choisis un équipement pour ranger ce produit');
  const { equip: cible } = await equipementAvecDroit(versEquipId, req.userId, 'ecriture');
  const versEmp = oid(req.body.emplacementId);
  if (!empExiste(cible, versEmp)) throw new HttpError(400, 'Emplacement inconnu dans l\'équipement cible');
  const q = quantiteValide(req.body.quantite ?? s.quantite, uniteValide(s.unite), s.quantite);
  if (s.equipementId && versEquipId.equals(s.equipementId) && s.emplacementId && versEmp.equals(s.emplacementId)) throw new HttpError(400, 'Déjà à cet emplacement');
  let nouveauId = s._id;
  if (q === arrondi(s.quantite)) {
    await col('stock').updateOne({ _id: s._id }, { $set: { equipementId: versEquipId, emplacementId: versEmp } });
  } else {
    const r = await col('stock').findOneAndUpdate({ _id: s._id, quantite: { $gt: q } }, { $inc: { quantite: -q } }, { returnDocument: 'after' });
    if (!r) throw new HttpError(409, 'Quantité insuffisante en stock');
    if (arrondi(r.quantite) !== r.quantite) await col('stock').updateOne({ _id: s._id }, { $set: { quantite: arrondi(r.quantite) } });
    const { _id, ...copie } = s;
    const ins = await col('stock').insertOne({ ...copie, quantite: q, equipementId: versEquipId, emplacementId: versEmp });
    nouveauId = ins.insertedId;
  }
  await mouvement({ type: !s.equipementId ? 'rangement' : (versEquipId.equals(s.equipementId) ? 'deplacement' : 'transfert'), deEquipementId: s.equipementId || null, stockId: nouveauId, produitId: s.produitId, produitNom: s.produitNom, equipementId: versEquipId, de: s.emplacementId, vers: versEmp, quantite: q, userId: req.userId });
  res.json({ ok: true, stockId: nouveauId });
}));

// Historique d'un équipement
router.get('/historique/:equipementId', wrap(async (req, res) => {
  const { equip } = await equipementAvecDroit(oid(req.params.equipementId), req.userId, 'lecture');
  const filtre = { $or: [{ equipementId: equip._id }, { deEquipementId: equip._id }] };
  if (req.query.type) filtre.type = str(req.query.type, 'Type', 20);
  res.json(await col('mouvements').find(filtre).sort({ date: -1 }).limit(200).toArray());
}));
module.exports = router;
