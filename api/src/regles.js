/* Vigie-fridge API — regles.js — © 2026 Jérémy Bizeul / Vigie-lance
   Règles métier communes : zones de conservation, unités, quantités décimales, date limite après ouverture, seuils de température. */
'use strict';
const { HttpError } = require('./util');

const JOUR = 86400000;
const ZONES = ['negatif', 'positif', 'sec'];
const ZONE_PAR_TYPE = { congelateur_bac: 'negatif', congelateur_armoire: 'negatif', combo: 'negatif', frigo: 'positif', cellier: 'sec', cave: 'sec', autre: 'sec' };
const UNITES = ['u', 'g', 'kg', 'mL', 'L'];
const SEUILS_TEMP = { negatif: -18, positif: 4 }; // °C : au-dessus = hors norme (modifiable plus tard)

// Zone d'un emplacement : celle qui lui est donnée, sinon celle de son type d'équipement (un combiné se règle emplacement par emplacement)
const zoneDe = (equip, emp) => (emp && emp.zone) || ZONE_PAR_TYPE[equip.type] || 'sec';
const arrondi = (x) => Math.round(x * 1000) / 1000;
const uniteValide = (u) => (UNITES.includes(u) ? u : 'u');

// Quantité : entière pour les unités « u », décimale (jusqu'à 3 chiffres) pour le poids et le volume
function quantiteValide(v, unite, max = 99999) {
  const n = Number(v);
  const min = unite === 'u' ? 1 : 0.001;
  if (v === undefined || v === null || v === '' || !Number.isFinite(n) || n < min || n > max) throw new HttpError(400, 'Quantité invalide');
  if (unite === 'u' && !Number.isInteger(n)) throw new HttpError(400, 'Quantité entière pour une unité');
  return arrondi(n);
}

// Date limite effective après ouverture : la plus proche entre la date de l'étiquette et (ouverture + durée).
function limiteApresOuverture(etiquette, ouvertLe, dureeJours) {
  const ouverture = new Date(new Date(ouvertLe).getTime() + dureeJours * JOUR);
  if (etiquette && new Date(etiquette) <= ouverture) return { fin: new Date(etiquette), parOuverture: false };
  return { fin: ouverture, parOuverture: true };
}

function etatTemperature(zone, tempC) {
  const seuil = SEUILS_TEMP[zone];
  return seuil === undefined ? 'ok' : tempC <= seuil ? 'ok' : 'hors';
}
// Numéro de lot des plats maison : AAMMJJ-N (N = n° de la fournée du jour). Ex. 260810-1 = 1re fournée du 10 août 2026.
function prefixeLot(dateISO) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(dateISO || ''));
  if (!m) return null;
  return m[1].slice(2) + m[2] + m[3];
}

module.exports = { prefixeLot, JOUR, ZONES, ZONE_PAR_TYPE, UNITES, SEUILS_TEMP, zoneDe, arrondi, uniteValide, quantiteValide, limiteApresOuverture, etatTemperature };
