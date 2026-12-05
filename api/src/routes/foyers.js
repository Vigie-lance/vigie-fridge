/* Vigie-fridge API — routes/foyers.js — © 2026 Jérémy Bizeul / Vigie-lance
   Un foyer = un lieu + des membres anonymes (sexe + année de naissance, jamais de prénom). */
'use strict';
const router = require('express').Router();
const { col } = require('../db');
const { HttpError, oid, str, num, wrap } = require('../util');

function lireMembres(v) {
  if (v === undefined) return undefined;
  if (!Array.isArray(v) || v.length > 20) throw new HttpError(400, 'Membres invalides');
  const an = new Date().getFullYear();
  return v.map((m) => {
    if (!m || !['F', 'M'].includes(m.sexe)) throw new HttpError(400, 'Sexe : F ou M');
    return { sexe: m.sexe, anneeNaissance: num(m.anneeNaissance, 'Année de naissance', { min: 1900, max: an }) };
  });
}

router.get('/', wrap(async (req, res) => {
  res.json(await col('foyers').find({ ownerId: req.userId }).sort({ lieu: 1 }).toArray());
}));
router.post('/', wrap(async (req, res) => {
  const doc = { ownerId: req.userId, lieu: str(req.body.lieu, 'Lieu', 80), membres: lireMembres(req.body.membres) || [], creeLe: new Date() };
  const r = await col('foyers').insertOne(doc);
  res.status(201).json({ ...doc, _id: r.insertedId });
}));
router.patch('/:id', wrap(async (req, res) => {
  const maj = {};
  if (req.body.lieu !== undefined) maj.lieu = str(req.body.lieu, 'Lieu', 80);
  if (req.body.membres !== undefined) maj.membres = lireMembres(req.body.membres);
  const r = await col('foyers').findOneAndUpdate({ _id: oid(req.params.id), ownerId: req.userId }, { $set: maj }, { returnDocument: 'after' });
  if (!r) throw new HttpError(404, 'Foyer introuvable');
  res.json(r);
}));
router.delete('/:id', wrap(async (req, res) => {
  const id = oid(req.params.id);
  if (await col('equipements').findOne({ foyerId: id })) throw new HttpError(409, 'Ce foyer contient encore des équipements');
  const r = await col('foyers').deleteOne({ _id: id, ownerId: req.userId });
  if (!r.deletedCount) throw new HttpError(404, 'Foyer introuvable');
  res.status(204).end();
}));
module.exports = router;
