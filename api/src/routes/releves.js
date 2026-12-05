/* Vigie-fridge API — routes/releves.js — © 2026 Jérémy Bizeul / Vigie-lance
   Relevés de température (chaîne du froid) : saisis à la main, comparés aux seuils de la zone (frigo ≤ 4 °C, congélateur ≤ -18 °C). */
'use strict';
const router = require('express').Router();
const { col } = require('../db');
const { equipementAvecDroit } = require('../access');
const { HttpError, oid, num, wrap } = require('../util');
const { ZONES, SEUILS_TEMP, etatTemperature } = require('../regles');

router.post('/', wrap(async (req, res) => {
  const { equip } = await equipementAvecDroit(oid(req.body.equipementId), req.userId, 'ecriture');
  const zone = req.body.zone;
  if (!ZONES.includes(zone) || SEUILS_TEMP[zone] === undefined) throw new HttpError(400, 'Zone : negatif ou positif');
  const tempC = num(req.body.tempC, 'Température', { min: -60, max: 40 });
  const doc = { equipementId: equip._id, userId: req.userId, zone, tempC, date: new Date() };
  const r = await col('releves').insertOne(doc);
  res.status(201).json({ ...doc, _id: r.insertedId, etat: etatTemperature(zone, tempC), seuil: SEUILS_TEMP[zone] });
}));

router.get('/equipement/:id', wrap(async (req, res) => {
  const { equip } = await equipementAvecDroit(oid(req.params.id), req.userId, 'lecture');
  const l = await col('releves').find({ equipementId: equip._id }).sort({ date: -1 }).limit(30).toArray();
  res.json(l.map((x) => ({ ...x, etat: etatTemperature(x.zone, x.tempC), seuil: SEUILS_TEMP[x.zone] })));
}));
module.exports = router;
