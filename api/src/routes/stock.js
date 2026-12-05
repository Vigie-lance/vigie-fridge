/* Vigie-fridge API — routes/stock.js — © 2026 Jérémy Bizeul / Vigie-lance
   Entrées en stock (lot, date DLC/DDM, prix), consommation, déplacement et historique. */
'use strict';
const router = require('express').Router();
const { col } = require('../db');
const { equipementAvecDroit } = require('../access');
const { HttpError, oid, str, num, dateEtiquette, wrap } = require('../util');

const TYPES_DATE = ['DLC', 'DDM'];
const empExiste = (equip, empId) => (equip.emplacements || []).some((e) => e.id.equals(empId));
const mouvement = (m) => col('mouvements').insertOne({ ...m, date: new Date() });

// Entrée en stock
router.post('/', wrap(async (req, res) => {
  const equipementId = oid(req.body.equipementId);
  const { equip } = await equipementAvecDroit(equipementId, req.userId, 'ecriture');
  const emplacementId = oid(req.body.emplacementId);
  if (!empExiste(equip, emplacementId)) throw new HttpError(400, 'Emplacement inconnu dans cet équipement');
  const produit = await col('produits').findOne({ _id: oid(req.body.produitId) });
  if (!produit) throw new HttpError(404, 'Produit introuvable');
  const typeDate = str(req.body.typeDate, 'Type de date', 3);
  if (!TYPES_DATE.includes(typeDate)) throw new HttpError(400, 'Type de date : DLC ou DDM');
  const doc = {
    equipementId, emplacementId, produitId: produit._id, produitNom: produit.nom,
    quantite: num(req.body.quantite, 'Quantité', { min: 1, max: 9999 }),
    numLot: str(req.body.numLot, 'Numéro de lot', 60, false),
    typeDate, ...dateEtiquette(req.body.dateLimite),
    dateCongelation: req.body.dateCongelation ? dateEtiquette(req.body.dateCongelation).dateLimiteFin : undefined,
    prixUnitaire: num(req.body.prixUnitaire, 'Prix unitaire', { min: 0, max: 100000, requis: false }),
    magasin: str(req.body.magasin, 'Magasin', 80, false),
    creePar: req.userId, creeLe: new Date(),
  };
  const r = await col('stock').insertOne(doc);
  await mouvement({ type: 'entree', stockId: r.insertedId, produitId: produit._id, produitNom: produit.nom, equipementId, vers: emplacementId, quantite: doc.quantite, userId: req.userId });
  res.status(201).json({ ...doc, _id: r.insertedId });
}));

// Contenu d'un équipement
router.get('/equipement/:id', wrap(async (req, res) => {
  const { equip } = await equipementAvecDroit(oid(req.params.id), req.userId, 'lecture');
  res.json(await col('stock').find({ equipementId: equip._id }).sort({ dateLimiteFin: 1 }).toArray());
}));

// Produits dont la date approche (ou dépassée), sur tous les équipements accessibles
router.get('/bientot', wrap(async (req, res) => {
  const jours = num(req.query.jours ?? 30, 'Jours', { min: 0, max: 3650 });
  const equips = await col('equipements').find({ $or: [{ ownerId: req.userId }, { 'partages.userId': req.userId }] }, { projection: { _id: 1 } }).toArray();
  const limite = new Date(Date.now() + jours * 86400000);
  const liste = await col('stock').find({ equipementId: { $in: equips.map((e) => e._id) }, dateLimiteFin: { $lte: limite } }).sort({ dateLimiteFin: 1 }).toArray();
  const now = new Date();
  res.json(liste.map((s) => ({ ...s, depasse: s.dateLimiteFin < now, niveau: s.dateLimiteFin < now ? (s.typeDate === 'DLC' ? 'rouge' : 'orange') : 'bientot' })));
}));

async function chargerStock(id, userId, minimum) {
  const s = await col('stock').findOne({ _id: id });
  if (!s) throw new HttpError(404, 'Ligne de stock introuvable');
  const { equip } = await equipementAvecDroit(s.equipementId, userId, minimum);
  return { s, equip };
}

// Consommation (sortie de stock) — alimente l'historique de consommation
router.post('/:id/consommer', wrap(async (req, res) => {
  const { s } = await chargerStock(oid(req.params.id), req.userId, 'ecriture');
  const q = num(req.body.quantite ?? 1, 'Quantité', { min: 1, max: 9999 });
  const r = await col('stock').findOneAndUpdate({ _id: s._id, quantite: { $gte: q } }, { $inc: { quantite: -q } }, { returnDocument: 'after' });
  if (!r) throw new HttpError(409, 'Quantité insuffisante en stock');
  await mouvement({ type: 'consommation', stockId: s._id, produitId: s.produitId, produitNom: s.produitNom, equipementId: s.equipementId, de: s.emplacementId, quantite: q, prixUnitaire: s.prixUnitaire, userId: req.userId });
  if (r.quantite === 0) await col('stock').deleteOne({ _id: s._id, quantite: 0 });
  res.json({ restant: r.quantite });
}));

// Déplacement vers un autre emplacement (ou un autre équipement si droits d'écriture sur les deux)
router.post('/:id/deplacer', wrap(async (req, res) => {
  const { s } = await chargerStock(oid(req.params.id), req.userId, 'ecriture');
  const versEquipId = req.body.equipementId ? oid(req.body.equipementId) : s.equipementId;
  const { equip: cible } = await equipementAvecDroit(versEquipId, req.userId, 'ecriture');
  const versEmp = oid(req.body.emplacementId);
  if (!empExiste(cible, versEmp)) throw new HttpError(400, 'Emplacement inconnu dans l\'équipement cible');
  const q = num(req.body.quantite ?? s.quantite, 'Quantité', { min: 1, max: s.quantite });
  if (versEquipId.equals(s.equipementId) && versEmp.equals(s.emplacementId)) throw new HttpError(400, 'Déjà à cet emplacement');
  let nouveauId = s._id;
  if (q === s.quantite) {
    await col('stock').updateOne({ _id: s._id }, { $set: { equipementId: versEquipId, emplacementId: versEmp } });
  } else {
    const r = await col('stock').findOneAndUpdate({ _id: s._id, quantite: { $gte: q + 1 } }, { $inc: { quantite: -q } });
    if (!r) throw new HttpError(409, 'Quantité insuffisante en stock');
    const { _id, ...copie } = s;
    const ins = await col('stock').insertOne({ ...copie, quantite: q, equipementId: versEquipId, emplacementId: versEmp });
    nouveauId = ins.insertedId;
  }
  await mouvement({ type: 'deplacement', stockId: nouveauId, produitId: s.produitId, produitNom: s.produitNom, equipementId: versEquipId, de: s.emplacementId, vers: versEmp, quantite: q, userId: req.userId });
  res.json({ ok: true, stockId: nouveauId });
}));

// Historique d'un équipement
router.get('/historique/:equipementId', wrap(async (req, res) => {
  const { equip } = await equipementAvecDroit(oid(req.params.equipementId), req.userId, 'lecture');
  const filtre = { equipementId: equip._id };
  if (req.query.type) filtre.type = str(req.query.type, 'Type', 20);
  res.json(await col('mouvements').find(filtre).sort({ date: -1 }).limit(200).toArray());
}));
module.exports = router;
