/* Vigie-fridge API — routes/equipements.js — © 2026 Jérémy Bizeul / Vigie-lance
   Équipements (congélateur, cellier…), leurs emplacements (tiroirs, séparations) et leur partage. */
'use strict';
const router = require('express').Router();
const { ObjectId } = require('mongodb');
const { col } = require('../db');
const { droitSur, equipementAvecDroit } = require('../access');
const { HttpError, oid, str, wrap } = require('../util');
const { ZONES, zoneDe } = require('../regles');

const TYPES = ['congelateur_bac', 'congelateur_armoire', 'combo', 'cellier', 'cave', 'frigo', 'autre'];
const vue = (e, userId) => ({
  _id: e._id, nom: e.nom, type: e.type, foyerId: e.foyerId || null,
  emplacements: (e.emplacements || []).map((m) => ({ ...m, zone: zoneDe(e, m) })), droit: droitSur(e, userId),
  partages: e.ownerId.equals(userId) ? (e.partages || []) : undefined,
});

router.get('/', wrap(async (req, res) => {
  const liste = await col('equipements').find({ $or: [{ ownerId: req.userId }, { 'partages.userId': req.userId }] }).sort({ nom: 1 }).toArray();
  // Nom du lieu (même pour un équipement partagé par quelqu'un d'autre : seul le nom du lieu est communiqué, jamais les membres du foyer)
  const ids = [...new Set(liste.map((e) => e.foyerId).filter(Boolean).map(String))].map((i) => new ObjectId(i));
  const foyers = ids.length ? await col('foyers').find({ _id: { $in: ids } }, { projection: { lieu: 1 } }).toArray() : [];
  const lieu = {}; foyers.forEach((f) => { lieu[String(f._id)] = f.lieu; });
  res.json(liste.map((e) => ({ ...vue(e, req.userId), lieu: e.foyerId ? lieu[String(e.foyerId)] || null : null })));
}));

router.post('/', wrap(async (req, res) => {
  const type = str(req.body.type, 'Type', 40);
  if (!TYPES.includes(type)) throw new HttpError(400, 'Type invalide : ' + TYPES.join(', '));
  let foyerId;
  if (req.body.foyerId) {
    foyerId = oid(req.body.foyerId);
    if (!(await col('foyers').findOne({ _id: foyerId, ownerId: req.userId }))) throw new HttpError(404, 'Foyer introuvable');
  }
  const doc = { ownerId: req.userId, nom: str(req.body.nom, 'Nom', 80), type, foyerId, emplacements: [], partages: [], creeLe: new Date() };
  const r = await col('equipements').insertOne(doc);
  res.status(201).json(vue({ ...doc, _id: r.insertedId }, req.userId));
}));

router.patch('/:id', wrap(async (req, res) => {
  const { equip } = await equipementAvecDroit(oid(req.params.id), req.userId, 'proprietaire');
  const maj = {};
  if (req.body.nom !== undefined) maj.nom = str(req.body.nom, 'Nom', 80);
  if (req.body.type !== undefined) {
    if (!TYPES.includes(req.body.type)) throw new HttpError(400, 'Type invalide');
    maj.type = req.body.type;
  }
  const r = await col('equipements').findOneAndUpdate({ _id: equip._id }, { $set: maj }, { returnDocument: 'after' });
  res.json(vue(r, req.userId));
}));

router.delete('/:id', wrap(async (req, res) => {
  const { equip } = await equipementAvecDroit(oid(req.params.id), req.userId, 'proprietaire');
  if (await col('stock').findOne({ equipementId: equip._id })) throw new HttpError(409, 'Cet équipement contient encore des produits');
  await col('equipements').deleteOne({ _id: equip._id });
  res.status(204).end();
}));

// --- Emplacements (écriture suffit pour en ajouter ; propriétaire pour renommer/supprimer)
router.post('/:id/emplacements', wrap(async (req, res) => {
  const { equip } = await equipementAvecDroit(oid(req.params.id), req.userId, 'ecriture');
  if (req.body.zone !== undefined && !ZONES.includes(req.body.zone)) throw new HttpError(400, 'Zone : ' + ZONES.join(', '));
  const emp = { id: new ObjectId(), nom: str(req.body.nom, 'Nom', 60), ordre: (equip.emplacements || []).length + 1, zone: req.body.zone || zoneDe(equip, null) };
  await col('equipements').updateOne({ _id: equip._id }, { $push: { emplacements: emp } });
  res.status(201).json(emp);
}));
router.patch('/:id/emplacements/:empId', wrap(async (req, res) => {
  const { equip } = await equipementAvecDroit(oid(req.params.id), req.userId, 'proprietaire');
  const maj = {};
  if (req.body.nom !== undefined) maj['emplacements.$.nom'] = str(req.body.nom, 'Nom', 60);
  if (req.body.zone !== undefined) { if (!ZONES.includes(req.body.zone)) throw new HttpError(400, 'Zone : ' + ZONES.join(', ')); maj['emplacements.$.zone'] = req.body.zone; }
  if (!Object.keys(maj).length) throw new HttpError(400, 'Rien à modifier');
  const r = await col('equipements').updateOne({ _id: equip._id, 'emplacements.id': oid(req.params.empId) }, { $set: maj });
  if (!r.matchedCount) throw new HttpError(404, 'Emplacement introuvable');
  res.json({ ok: true });
}));
router.delete('/:id/emplacements/:empId', wrap(async (req, res) => {
  const { equip } = await equipementAvecDroit(oid(req.params.id), req.userId, 'proprietaire');
  const empId = oid(req.params.empId);
  if (await col('stock').findOne({ equipementId: equip._id, emplacementId: empId })) throw new HttpError(409, 'Cet emplacement contient encore des produits');
  await col('equipements').updateOne({ _id: equip._id }, { $pull: { emplacements: { id: empId } } });
  res.status(204).end();
}));

// --- Partage (propriétaire uniquement) : lecture seule ou lecture + modification
router.post('/:id/partages', wrap(async (req, res) => {
  const { equip } = await equipementAvecDroit(oid(req.params.id), req.userId, 'proprietaire');
  const droits = req.body.droits;
  if (!['lecture', 'ecriture'].includes(droits)) throw new HttpError(400, 'Droits : lecture ou ecriture');
  const email = str(req.body.email, 'Email', 200).toLowerCase();
  const u = await col('users').findOne({ email }, { projection: { _id: 1 } });
  if (!u) throw new HttpError(404, 'Aucun compte avec cet email');
  if (u._id.equals(req.userId)) throw new HttpError(400, 'C\'est déjà votre équipement');
  await col('equipements').updateOne({ _id: equip._id }, { $pull: { partages: { userId: u._id } } });
  await col('equipements').updateOne({ _id: equip._id }, { $push: { partages: { userId: u._id, email, droits } } });
  res.status(201).json({ email, droits });
}));
router.delete('/:id/partages/:userId', wrap(async (req, res) => {
  const { equip } = await equipementAvecDroit(oid(req.params.id), req.userId, 'proprietaire');
  await col('equipements').updateOne({ _id: equip._id }, { $pull: { partages: { userId: oid(req.params.userId) } } });
  res.status(204).end();
}));
module.exports = router;
