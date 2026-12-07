/* Vigie-fridge API — routes/tableau.js — © 2026 Jérémy Bizeul / Vigie-lance
   Tableau de bord : alertes, stock bas (estimé d'après la consommation), nutrition, idées de repas,
   prochaines courses (suggestions + liste manuelle). */
'use strict';
const router = require('express').Router();
const { col } = require('../db');
const { HttpError, oid, str, wrap } = require('../util');
const { zoneDe, etatTemperature, SEUILS_TEMP } = require('../regles');

const JOUR = 86400000;
const SEUIL_JOURS = 14;     // sous 14 jours de réserve estimée : « stock bas »
const MIN_SORTIES = 2;      // il faut au moins 2 sorties de stock pour estimer un rythme

// Famille alimentaire estimée d'après le nom du produit (approximation, sans données officielles)
const FAMILLES = [
  ['poissons', /poisson|saumon|cabillaud|colin|thon|crevette|jacques|moule|merlu|lieu |fruits de mer|surimi/i],
  ['feculents', /pomme[s]? de terre|sarladaise|frite|\briz\b|p[âa]te[s]?\b|gnocchi|pizza|\bpain\b|quinoa|semoule|boulgour/i],
  ['viandes', /poulet|dinde|porc|b[oœ]+uf|steak|c[oô]te|entrec|jambon|saucisse|veau|agneau|cordon|aiguillette|canard|lapin|viande|merguez|lardon/i],
  ['fruits', /fraise|framboise|fruit|pomme|cerise|myrtille|mangue|abricot|p[êe]che|poire|mûre|mure/i],
  ['legumes', /l[ée]gume|[ée]pinard|haricot|petits pois|brocoli|carotte|po[êe]l[ée]e|ratatouille|courgette|chou|jardini|poireau/i],
  ['desserts', /glace|dessert|sorbet|g[âa]teau|tarte|cr[eè]me|cr[eê]pe|brioche/i],
];
const famille = (nom) => { const f = FAMILLES.find((x) => x[1].test(nom || '')); return f ? f[0] : 'autres'; };

// Stock bas estimé : réserve / rythme de consommation. Renvoie les produits suivis (≥ MIN_SORTIES sorties).
function estimerStockBas(qteParProduit, consos, observationJours, seuil = SEUIL_JOURS) {
  const suivis = [], bas = [];
  Object.keys(consos).forEach((pid) => {
    const c = consos[pid];
    if (c.sorties < MIN_SORTIES) return;
    const parJour = c.total / observationJours;
    const quantite = qteParProduit[pid] || 0;
    const joursRestants = parJour > 0 ? quantite / parJour : Infinity;
    const ligne = { produitId: pid, nom: c.nom, quantite, parJour: Math.round(parJour * 100) / 100, joursRestants: Math.round(joursRestants) };
    suivis.push(ligne);
    if (quantite === 0) bas.push({ ...ligne, etat: 'epuise' });
    else if (joursRestants < seuil) bas.push({ ...ligne, etat: 'bas' });
  });
  bas.sort((a, b) => a.joursRestants - b.joursRestants);
  return { suivis, bas };
}

async function perimetre(userId) {
  const equips = await col('equipements').find({ $or: [{ ownerId: userId }, { 'partages.userId': userId }] }, { projection: { _id: 1, nom: 1, type: 1, emplacements: 1 } }).toArray();
  const ids = equips.map((e) => e._id);
  return { equips, accesStock: { $or: [{ equipementId: { $in: ids } }, { equipementId: null, creePar: userId }] },
    accesMvt: { $or: [{ equipementId: { $in: ids } }, { equipementId: null, userId }] } };
}

router.get('/', wrap(async (req, res) => {
  const { equips, accesStock, accesMvt } = await perimetre(req.userId);
  const now = Date.now();
  const depuis = new Date(now - 90 * JOUR);
  // Les trois lectures indépendantes partent en même temps (le serveur gratuit est lent : chaque aller-retour compte)
  const [lignes, mvts, manuel] = await Promise.all([
    col('stock').find(accesStock).toArray(),
    col('mouvements').find({ $and: [accesMvt, { date: { $gte: depuis } }] }, { projection: { type: 1, produitId: 1, produitNom: 1, quantite: 1, date: 1 } }).toArray(),
    col('courses').find({ userId: req.userId }).sort({ fait: 1, creeLe: -1 }).limit(200).toArray(),
  ]);
  const pids = [...new Set(lignes.map((l) => String(l.produitId)))];
  const prods = pids.length ? await col('produits').find({ _id: { $in: pids.map((i) => oid(i)) } }).toArray() : [];
  const prod = {}; prods.forEach((p) => { prod[String(p._id)] = p; });

  // Alertes
  const alertes = { depassees: 0, bientot: 0, manquantes: 0, aRanger: 0 };
  lignes.forEach((l) => {
    if (!l.equipementId) alertes.aRanger += l.quantite;
    if (l.infoManquante) alertes.manquantes++;
    else if (l.dateLimiteFin) {
      const fin = new Date(l.dateLimiteFin).getTime();
      if (fin < now - JOUR) alertes.depassees++; else if (fin < now + 30 * JOUR) alertes.bientot++;
    }
  });

  // Stock bas (apprentissage par la consommation sur 90 jours)
  const consos = {}; let premier = now;
  mvts.forEach((m) => {
    const t = new Date(m.date).getTime(); if (t < premier) premier = t;
    if (m.type !== 'consommation' || !m.produitId) return;
    const k = String(m.produitId); const c = consos[k] || (consos[k] = { nom: m.produitNom, total: 0, sorties: 0 });
    c.total += m.quantite; c.sorties++;
  });
  const qte = {}; lignes.forEach((l) => { const k = String(l.produitId); qte[k] = (qte[k] || 0) + l.quantite; });
  const observation = Math.min(90, Math.max(14, Math.round((now - premier) / JOUR)));
  const sb = estimerStockBas(qte, consos, observation);
  const stockBas = sb.bas.map((b) => ({ ...b, imageUrl: (prod[b.produitId] && prod[b.produitId].imageUrl) || '' }));

  // Nutrition : Nutri-Score (quand connu) et familles (estimées d'après le nom)
  const nutri = { A: 0, B: 0, C: 0, D: 0, E: 0, inconnu: 0 }; const familles = {};
  lignes.forEach((l) => {
    const p = prod[String(l.produitId)]; const g = p && p.nutriscore && p.nutriscore.toUpperCase();
    nutri[nutri[g] !== undefined ? g : 'inconnu'] += l.quantite;
    const f = famille(l.produitNom); familles[f] = (familles[f] || 0) + l.quantite;
  });

  // Idées de repas : les 3 produits à consommer en priorité (lien de recherche Marmiton)
  const vus = new Set(); const idees = [];
  lignes.filter((l) => l.dateLimiteFin && !l.infoManquante).sort((a, b) => new Date(a.dateLimiteFin) - new Date(b.dateLimiteFin)).forEach((l) => {
    if (idees.length >= 3 || vus.has(String(l.produitId))) return; vus.add(String(l.produitId));
    const mots = String(l.produitNom).replace(/\(.*?\)/g, '').replace(/surgel[ée]e?s?|congel[ée]e?s?/gi, '').trim().split(/\s+/).slice(0, 3).join(' ');
    idees.push({ nom: l.produitNom, date: l.dateLimite, lien: 'https://www.marmiton.org/recettes/recherche.aspx?aqt=' + encodeURIComponent(mots) });
  });

  // Courses : liste manuelle + suggestions issues du stock bas
  const deja = new Set(manuel.filter((c) => !c.fait).map((c) => c.nom.toLowerCase()));
  const suggestions = stockBas.filter((b) => !deja.has(b.nom.toLowerCase())).map((b) => ({ nom: b.nom, etat: b.etat, imageUrl: b.imageUrl }));

  // Températures : dernier relevé par équipement et par zone de froid (frigo ≤ 4 °C, congélateur ≤ -18 °C) ; « ancien » au-delà de 7 jours
  const paires = [];
  for (const e of equips) {
    const zones = new Set((e.emplacements || []).length ? e.emplacements.map((m) => zoneDe(e, m)) : [zoneDe(e, null)]);
    for (const z of zones) if (SEUILS_TEMP[z] !== undefined) paires.push([e, z]);
  }
  const temperatures = await Promise.all(paires.map(async ([e, z]) => {
    const x = (await col('releves').find({ equipementId: e._id, zone: z }).sort({ date: -1 }).limit(1).toArray())[0];
    const etat = !x ? 'aucun' : etatTemperature(z, x.tempC) === 'hors' ? 'hors' : (now - new Date(x.date).getTime() > 7 * JOUR ? 'ancien' : 'ok');
    return { equipementId: e._id, equipementNom: e.nom, zone: z, seuil: SEUILS_TEMP[z], tempC: x ? x.tempC : null, date: x ? x.date : null, etat };
  }));

  res.json({
    equipements: equips.map((e) => ({ _id: e._id, nom: e.nom, type: e.type })), temperatures,
    alertes, stockBas, suivis: sb.suivis.length, observationJours: observation,
    nutri, familles, totalUnites: lignes.reduce((s, l) => s + l.quantite, 0), idees, courses: { manuel, suggestions },
  });
}));

// Liste de courses manuelle (personnelle)
router.post('/courses', wrap(async (req, res) => {
  const nom = str(req.body.nom, 'Produit', 100);
  const doc = { userId: req.userId, nom, fait: false, creeLe: new Date() };
  const r = await col('courses').insertOne(doc);
  res.status(201).json({ ...doc, _id: r.insertedId });
}));
router.patch('/courses/:id', wrap(async (req, res) => {
  const r = await col('courses').findOneAndUpdate({ _id: oid(req.params.id), userId: req.userId }, { $set: { fait: !!req.body.fait } }, { returnDocument: 'after' });
  if (!r) throw new HttpError(404, 'Ligne introuvable');
  res.json(r);
}));
router.delete('/courses/:id', wrap(async (req, res) => {
  const r = await col('courses').deleteOne({ _id: oid(req.params.id), userId: req.userId });
  if (!r.deletedCount) throw new HttpError(404, 'Ligne introuvable');
  res.json({ ok: true });
}));

module.exports = router;
module.exports.famille = famille;
module.exports.estimerStockBas = estimerStockBas;
