/* Vigie-fridge API — routes/rappels.js — © 2026 Jérémy Bizeul / Vigie-lance
   Contrôle des rappels de produits (RappelConso, données ouvertes DGCCRF) sur le stock de l'utilisateur.
   Niveaux : « rappel » (code-barres + lot/dates concordent) ou « verifier » (même produit, lot non comparable). */
'use strict';
const router = require('express').Router();
const { col } = require('../db');
const { oid, wrap } = require('../util');

const BASE = 'https://data.economie.gouv.fr/api/explore/v2.1/catalog/datasets/rappelconso-v2-gtin-espaces/records';
const CHAMPS = 'numero_fiche,date_publication,marque_produit,modeles_ou_references,libelle,identification_produits,motif_rappel,risques_encourus,conduites_a_tenir_par_le_consommateur,lien_vers_la_fiche_rappel,categorie_produit';
const JOUR = 86400000;

// ---------- Fonctions pures (testées) ----------
const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
const gtinNorm = (s) => String(s || '').replace(/\D/g, '').replace(/^0+/, '');
const gtinEgal = (a, b) => { const x = gtinNorm(a), y = gtinNorm(b); return x.length >= 8 && x === y; };

// « gtin$lot$typeDate$dateDebut$dateFin »
function lireIdentification(chaine) {
  const p = String(chaine || '').split('$');
  return { gtin: p[0] || '', lot: (p[1] || '').trim(), typeDate: p[2] || '', debut: p[3] || '', fin: p[4] || '' };
}
const lotGenerique = (lot) => !lot || /tous les lots|non concern/i.test(lot);
const lotRessembleAPlage = (lot) => /entre|\bdu\b|\bau\b|inclus|vendu|\bà\b|jusqu|depuis|->|–/i.test(lot);

// Compare une ligne de stock à une identification de rappel dont le code-barres correspond. Renvoie null, ou { niveau, raison }.
function comparerLot(ligne, id) {
  if (lotGenerique(id.lot)) {
    const fin = ligne.dateLimiteFin ? new Date(ligne.dateLimiteFin).getTime() : null;
    const d1 = id.debut && /^\d{4}-\d{2}-\d{2}/.test(id.debut) ? new Date(id.debut).getTime() : null;
    const d2 = id.fin && /^\d{4}-\d{2}-\d{2}/.test(id.fin) ? new Date(id.fin).getTime() + JOUR : null;
    if (fin && ((d1 && fin < d1) || (d2 && fin > d2))) return null; // date hors de la plage rappelée
    return { niveau: 'rappel', raison: 'Même code-barres, tous les lots concernés' + (d1 || d2 ? ' (dates dans la plage rappelée)' : '') };
  }
  const lotStock = norm(ligne.numLot);
  const lotRappel = norm(id.lot);
  if (!lotStock) return { niveau: 'verifier', raison: 'Même code-barres ; le rappel vise le lot « ' + id.lot + ' » et le lot de ton produit n\'est pas renseigné' };
  if (lotStock === lotRappel || (lotStock.length >= 4 && lotRappel.includes(lotStock))) return { niveau: 'rappel', raison: 'Même code-barres et même lot (' + ligne.numLot + ')' };
  if (lotRessembleAPlage(id.lot)) return { niveau: 'verifier', raison: 'Même code-barres ; le rappel vise « ' + id.lot + ' », compare avec ton lot ' + ligne.numLot };
  return null; // autre lot : non concerné
}

const MOTS_GENERIQUES = new Set(['surgele', 'surgeles', 'surgelee', 'surgelees', 'congele', 'congeles', 'congelee', 'congelees', 'griller', 'grille', 'petits', 'nature', 'frais', 'fraiche', 'fraiches', 'bouchees', 'pieces', 'avec', 'sans', 'pour', 'selon', 'morceaux', 'tranche', 'tranches', 'tranchee', 'barquette', 'sachet', 'boite']);
const motsDistinctifs = (nom) => String(nom || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\([^)]*\)/g, ' ')
  .split(/[^a-z0-9]+/).filter((m) => m.length >= 5 && !MOTS_GENERIQUES.has(m) && !/^\d+$/.test(m));

// Rapprochement par le nom (produits sans code-barres concordant) : toujours « à vérifier », et prudent pour limiter les faux positifs.
// Avec une marque connue : la marque doit figurer dans le rappel + 2 mots distinctifs. Sans marque : 3 mots distinctifs au moins, et au moins 75 % des mots du nom.
function comparerNom(ligne, produit, rappel) {
  const texte = norm([rappel.marque_produit, rappel.modeles_ou_references, rappel.libelle].join(' '));
  const mots = motsDistinctifs(ligne.produitNom);
  const trouves = mots.filter((m) => texte.includes(m));
  const marque = norm(produit && produit.marque);
  if (marque) { if (!texte.includes(marque) || trouves.length < 2) return null; }
  else if (trouves.length < 3 || trouves.length < 0.75 * mots.length) return null;
  return { niveau: 'verifier', raison: 'Nom proche (' + trouves.join(', ') + ') : à comparer avec l\'étiquette' };
}

function evaluer(ligne, produit, rappel) {
  const ids = (rappel.identification_produits || []).map(lireIdentification);
  let meilleur = null;
  if (produit && produit.codeBarres) {
    ids.filter((i) => gtinEgal(i.gtin, produit.codeBarres)).forEach((i) => {
      const r = comparerLot(ligne, i);
      if (r && (!meilleur || (r.niveau === 'rappel' && meilleur.niveau !== 'rappel'))) meilleur = r;
    });
    if (meilleur) return meilleur;
    if (ids.some((i) => gtinEgal(i.gtin, produit.codeBarres))) return null; // code-barres connu mais lot différent
  }
  return comparerNom(ligne, produit, rappel);
}

// ---------- Accès aux données officielles (avec mémoire pour ménager le serveur gratuit) ----------
const cache = new Map();
async function memo(cle, dureeMs, fn) {
  const c = cache.get(cle);
  if (c && Date.now() - c.t < dureeMs) return c.v;
  const v = await fn();
  cache.set(cle, { t: Date.now(), v });
  return v;
}
async function interroger(params) {
  const r = await fetch(BASE + '?' + params, { signal: AbortSignal.timeout(10000), headers: { accept: 'application/json' } });
  if (!r.ok) throw new Error('RappelConso indisponible (' + r.status + ')');
  return (await r.json()).results || [];
}
const rappelsPourCode = (code) => memo('gtin:' + code, 12 * 3600000, () => {
  const c = gtinNorm(code);
  const w = 'search(identification_produits,"' + c + '") or search(identification_produits,"0' + c + '")';
  return interroger('limit=30&select=' + CHAMPS + '&where=' + encodeURIComponent(w));
});
const rappelsRecents = () => memo('recents', 3 * 3600000, async () => {
  const depuis = new Date(Date.now() - 120 * JOUR).toISOString().slice(0, 10);
  const w = 'categorie_produit="alimentation" and date_publication>=date\'' + depuis + '\'';
  let tout = [];
  for (let off = 0; off < 600; off += 100) {
    const lot = await interroger('limit=100&offset=' + off + '&select=' + CHAMPS + '&order_by=date_publication%20desc&where=' + encodeURIComponent(w));
    tout = tout.concat(lot);
    if (lot.length < 100) break;
  }
  return tout;
});

router.get('/', wrap(async (req, res) => {
  const equips = await col('equipements').find({ $or: [{ ownerId: req.userId }, { 'partages.userId': req.userId }] }, { projection: { _id: 1, nom: 1 } }).toArray();
  const lignes = await col('stock').find({ $or: [{ equipementId: { $in: equips.map((e) => e._id) } }, { equipementId: null, creePar: req.userId }] }).toArray();
  const pids = [...new Set(lignes.map((l) => String(l.produitId)))];
  const prods = pids.length ? await col('produits').find({ _id: { $in: pids.map((i) => oid(i)) } }).toArray() : [];
  const prod = {}; prods.forEach((p) => { prod[String(p._id)] = p; });

  let erreur = null; const parCode = {}; let recents = [];
  try {
    for (const code of [...new Set(prods.map((p) => p.codeBarres).filter(Boolean))]) parCode[code] = await rappelsPourCode(code);
    recents = await rappelsRecents();
  } catch (e) { erreur = e.message; }

  const resultats = [];
  lignes.forEach((l) => {
    const p = prod[String(l.produitId)];
    const candidats = [...(p && p.codeBarres ? parCode[p.codeBarres] || [] : []), ...recents];
    const vus = new Set(); let meilleur = null;
    candidats.forEach((r) => {
      if (vus.has(r.numero_fiche)) return; vus.add(r.numero_fiche);
      const ev = evaluer(l, p, r);
      if (ev && (!meilleur || (ev.niveau === 'rappel' && meilleur.ev.niveau !== 'rappel'))) meilleur = { ev, r };
    });
    if (meilleur) {
      const e = equips.find((x) => l.equipementId && x._id.equals(l.equipementId));
      resultats.push({ stockId: l._id, produitNom: l.produitNom, quantite: l.quantite, numLot: l.numLot || '', equipementId: l.equipementId, equipementNom: e ? e.nom : null,
        niveau: meilleur.ev.niveau, raison: meilleur.ev.raison,
        rappel: { numero: meilleur.r.numero_fiche, titre: meilleur.r.libelle, marque: meilleur.r.marque_produit, motif: meilleur.r.motif_rappel, risques: meilleur.r.risques_encourus,
          conduite: meilleur.r.conduites_a_tenir_par_le_consommateur, lien: meilleur.r.lien_vers_la_fiche_rappel, date: meilleur.r.date_publication } });
    }
  });
  resultats.sort((a, b) => (a.niveau === b.niveau ? 0 : a.niveau === 'rappel' ? -1 : 1));
  res.json({ verifieLe: new Date().toISOString(), produitsControles: prods.length, rappelsRecentsLus: recents.length, erreur, resultats });
}));

module.exports = router;
module.exports.evaluer = evaluer;
module.exports.comparerLot = comparerLot;
module.exports.lireIdentification = lireIdentification;
module.exports.gtinEgal = gtinEgal;
