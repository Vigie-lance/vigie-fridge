/* Vigie-fridge — core.js — © 2026 Jérémy Bizeul / Vigie-lance
   Configuration, accès à l'API et petits utilitaires communs. */
window.VF = window.VF || {};
VF.VERSION = '0.1.0';
VF.API_URL = 'https://vigie-fridge-api.onrender.com';

VF.$ = function (sel, root) { return (root || document).querySelector(sel); };
VF.esc = function (s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
  });
};

// Jeton de connexion (stocké sur l'appareil)
VF.jeton = function () { try { return localStorage.getItem('vf_jeton'); } catch (e) { return null; } };
VF.setJeton = function (t) { try { if (t) localStorage.setItem('vf_jeton', t); else { localStorage.removeItem('vf_jeton'); if (VF.viderHorsLigne) VF.viderHorsLigne(); } } catch (e) { /* ignoré */ } };

// Appel de l'API. Renvoie le JSON ou lève une Error au message lisible.
VF.api = async function (methode, chemin, corps) {
  const h = { 'Content-Type': 'application/json' };
  if (VF.jeton()) h.Authorization = 'Bearer ' + VF.jeton();
  let r;
  try {
    r = await fetch(VF.API_URL + chemin, { method: methode, headers: h, body: corps ? JSON.stringify(corps) : undefined });
  } catch (e) {
    const er = new Error('Serveur injoignable. Il se réveille peut-être (jusqu\'à 1 minute) : réessaie dans un instant.');
    er.reseau = true; throw er;
  }
  let j = null;
  try { j = await r.json(); } catch (e) { /* pas de corps */ }
  if (r.status === 401 && chemin.indexOf('/api/auth/') !== 0) { VF.setJeton(null); VF.demarrer(); throw new Error('Session expirée : reconnecte-toi.'); }
  if (!r.ok) throw new Error((j && j.erreur) || ('Erreur ' + r.status));
  return j;
};

// Message court en bas d'écran
VF.toast = function (msg, erreur) {
  let t = VF.$('#toast');
  if (!t) { t = document.createElement('div'); t.id = 'toast'; document.body.appendChild(t); }
  t.textContent = msg; t.className = erreur ? 'erreur visible' : 'visible';
  clearTimeout(VF._tt); VF._tt = setTimeout(function () { t.className = ''; }, erreur ? 6000 : 2500);
};

// Affiche un écran dans la zone principale
VF.ecran = function (html, titre, retour) {
  VF.$('#titre').textContent = titre || 'Vigie-fridge';
  const b = VF.$('#retour');
  b.hidden = !retour; b.onclick = retour || null;
  VF.$('#app').innerHTML = html;
  window.scrollTo(0, 0);
};
VF.attente = function (txt) { VF.ecran('<p class="attente">' + VF.esc(txt || 'Chargement…') + '</p>'); };

// Dates : "AAAA-MM-JJ" ou "AAAA-MM" -> texte français ; état par rapport à aujourd'hui
VF.dateTxt = function (d) {
  if (!d) return '';
  const p = d.split('-');
  return p.length === 3 ? p[2] + '/' + p[1] + '/' + p[0] : p[1] + '/' + p[0];
};
VF.etatDate = function (s, jours) {
  if (s.infoManquante) return 'manquant';
  const fin = new Date(s.dateLimiteFin).getTime(), now = Date.now();
  if (fin < now - 86400000) return s.typeDate === 'DLC' ? 'rouge' : 'orange';
  if (fin < now + (jours || 30) * 86400000) return 'bientot';
  return 'ok';
};
VF.TYPES = { congelateur_bac: 'Congélateur bac', congelateur_armoire: 'Congélateur armoire', combo: 'Combiné', cellier: 'Cellier (sec)', cave: 'Cave à vin', frigo: 'Frigo', autre: 'Autre' };

// Pastille de date d'une ligne de stock (« date à compléter » si manquante)
VF.pastille = function (s) {
  const et = VF.etatDate(s);
  if (et === 'manquant') return '<span class="pastille manquant">⚠ date à compléter</span>' + (s.note ? ' <span class="aide">' + VF.esc(s.note) + '</span>' : '');
  return '<span class="pastille ' + et + '">' + VF.esc(s.typeDate) + ' ' + VF.esc(VF.dateTxt(s.dateLimite)) + '</span>' + (s.note ? ' <span class="aide">' + VF.esc(s.note) + '</span>' : '');
};

// Zones de conservation et quantités avec unité
VF.ZONES = { negatif: '❄ Froid négatif', positif: '🧊 Froid positif', sec: '📦 Sec' };
VF.zoneIcone = function (z) { return z === 'negatif' ? '❄ ' : z === 'positif' ? '🧊 ' : z === 'sec' ? '📦 ' : ''; };
VF.qteTxt = function (s) { return VF.esc(s.quantite) + (s.unite && s.unite !== 'u' ? ' ' + VF.esc(s.unite) : ''); };
VF.detailsTxt = function (s) {
  const t = [];
  if (s.ouvertLe) t.push('ouvert le ' + VF.dateTxt(String(s.ouvertLe).slice(0, 10)));
  if (s.maisonFait) t.push('fait maison');
  if (s.details) { if (s.details.millesime) t.push(s.details.millesime); if (s.details.appellation) t.push(s.details.appellation); if (s.details.gardeJusqua) t.push('garde jusqu\'en ' + s.details.gardeJusqua); }
  return t.length ? '<br><span class="aide">' + t.map(VF.esc).join(' · ') + '</span>' : '';
};
