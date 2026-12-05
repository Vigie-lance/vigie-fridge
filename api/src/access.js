/* Vigie-fridge API — access.js — © 2026 Jérémy Bizeul / Vigie-lance
   Droits sur un équipement : 'proprietaire' > 'ecriture' > 'lecture'. */
'use strict';
const { col } = require('./db');
const { HttpError } = require('./util');
const RANG = { lecture: 1, ecriture: 2, proprietaire: 3 };

function droitSur(equip, userId) {
  if (equip.ownerId.equals(userId)) return 'proprietaire';
  const p = (equip.partages || []).find((x) => x.userId.equals(userId));
  return p ? p.droits : null;
}
// Charge l'équipement et vérifie le droit minimal. 404 si aucun droit (ne révèle pas l'existence).
async function equipementAvecDroit(equipementId, userId, minimum) {
  const equip = await col('equipements').findOne({ _id: equipementId });
  const d = equip && droitSur(equip, userId);
  if (!d) throw new HttpError(404, 'Équipement introuvable');
  if (RANG[d] < RANG[minimum]) throw new HttpError(403, 'Droits insuffisants');
  return { equip, droit: d };
}
module.exports = { droitSur, equipementAvecDroit };
