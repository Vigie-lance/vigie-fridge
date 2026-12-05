/* Vigie-fridge API — routes/produits.js — © 2026 Jérémy Bizeul / Vigie-lance
   Catalogue de produits partagé entre les utilisateurs de l'appli (code-barres, nom, marque…).
   Le préremplissage Open Food Facts se fait côté appli ; l'API enregistre la fiche validée. */
'use strict';
const router = require('express').Router();
const { col } = require('../db');
const { HttpError, oid, str, wrap } = require('../util');

const CODE = /^\d{8,14}$/;
const champs = (b) => ({
  nom: str(b.nom, 'Nom', 160),
  marque: str(b.marque, 'Marque', 80, false),
  categorie: str(b.categorie, 'Catégorie', 80, false),
  conditionnement: str(b.conditionnement, 'Conditionnement', 60, false),
  imageUrl: str(b.imageUrl, 'Image', 500, false),
  nutriscore: /^[A-Ea-e]$/.test(b.nutriscore || '') ? String(b.nutriscore).toUpperCase() : undefined,
});
const echapper = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

router.get('/', wrap(async (req, res) => {
  const q = str(req.query.q, 'Recherche', 60, false);
  const filtre = q ? { nom: { $regex: echapper(q), $options: 'i' } } : {};
  res.json(await col('produits').find(filtre).sort({ nom: 1 }).limit(50).toArray());
}));
router.get('/code/:code', wrap(async (req, res) => {
  if (!CODE.test(req.params.code)) throw new HttpError(400, 'Code-barres invalide');
  const p = await col('produits').findOne({ codeBarres: req.params.code });
  if (!p) throw new HttpError(404, 'Produit inconnu');
  res.json(p);
}));
router.post('/', wrap(async (req, res) => {
  const doc = { ...champs(req.body), source: req.body.source === 'openfoodfacts' ? 'openfoodfacts' : 'manuel', creePar: req.userId, creeLe: new Date() };
  if (req.body.codeBarres) {
    if (!CODE.test(String(req.body.codeBarres))) throw new HttpError(400, 'Code-barres invalide');
    doc.codeBarres = String(req.body.codeBarres);
    const deja = await col('produits').findOne({ codeBarres: doc.codeBarres });
    if (deja) return res.json(deja); // déjà connu : on réutilise la fiche
  }
  const r = await col('produits').insertOne(doc);
  res.status(201).json({ ...doc, _id: r.insertedId });
}));
router.patch('/:id', wrap(async (req, res) => {
  const p = await col('produits').findOne({ _id: oid(req.params.id) });
  if (!p) throw new HttpError(404, 'Produit introuvable');
  if (!p.creePar.equals(req.userId)) throw new HttpError(403, 'Seul le créateur de la fiche peut la modifier');
  const r = await col('produits').findOneAndUpdate({ _id: p._id }, { $set: champs({ ...p, ...req.body }) }, { returnDocument: 'after' });
  res.json(r);
}));
module.exports = router;
