/* Vigie-fridge — horsligne.js — © 2026 Jérémy Bizeul / Vigie-lance
   Mode hors-ligne : sans réseau, l'appli montre la dernière version vue du stock et met en attente les SORTIES de stock
   (consommations), envoyées dès que le réseau revient. Les autres actions demandent le réseau. */
(function () {
  'use strict';
  const PREF = 'vf_cache:', FILE = 'vf_file';
  const apiReelle = VF.api;
  let etatHors = false, vieDe = null, envoi = false;

  const lire = function (k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } };
  const ecrire = function (k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } };
  const file = function () { return lire(FILE) || []; };

  function bandeau() {
    const z = document.getElementById('hors'); if (!z) return;
    const n = file().length;
    const t = etatHors ? '📴 Hors ligne' + (vieDe ? ' — données du ' + new Date(vieDe).toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '') + (n ? ' · ' + n + ' sortie' + (n > 1 ? 's' : '') + ' en attente' : '')
      : (n ? '🔄 ' + n + ' sortie' + (n > 1 ? 's' : '') + ' à synchroniser' : '');
    z.textContent = t; z.hidden = !t;
  }

  // Met à jour les listes mémorisées quand une sortie est faite hors ligne (la quantité baisse aussi à l'écran)
  function majCacheSortie(id, q) {
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i); if (!k || k.indexOf(PREF) !== 0) continue;
        const c = lire(k); if (!c || !Array.isArray(c.d)) continue;
        let change = false;
        const d = c.d.map(function (s) {
          if (s && String(s._id) === String(id) && typeof s.quantite === 'number') { change = true; return Object.assign({}, s, { quantite: Math.round((s.quantite - q) * 1000) / 1000 }); }
          return s;
        }).filter(function (s) { return !(s && String(s._id) === String(id) && s.quantite <= 0.0005); });
        if (change) { c.d = d; ecrire(k, c); }
      }
    } catch (e) { /* mémoire pleine : ignoré */ }
  }

  async function envoyer() {
    if (envoi) return; envoi = true; let faits = 0;
    try {
      let f = file();
      while (f.length) {
        const a = f[0];
        try { await apiReelle(a.methode, a.chemin, a.corps); faits++; f.shift(); ecrire(FILE, f); }
        catch (e) {
          if (e.reseau) break;                       // toujours pas de réseau : on réessaiera
          f.shift(); ecrire(FILE, f);               // refus du serveur (déjà sorti, droits…) : on abandonne cette sortie et on prévient
          VF.toast('Une sortie faite hors ligne n\'a pas pu être appliquée : ' + e.message, true);
        }
      }
    } finally { envoi = false; }
    if (faits) VF.toast(faits + ' sortie' + (faits > 1 ? 's' : '') + ' synchronisée' + (faits > 1 ? 's' : '') + ' ✔');
    bandeau();
  }

  // Serveur gratuit endormi : si la réponse tarde, on le dit (le réveil prend 20 à 60 s)
  let enAttente = 0, minuteur = null;
  const debutAttente = function () { enAttente++; if (!minuteur) minuteur = setTimeout(function () { const z = document.getElementById('hors'); if (z && enAttente > 0) { z.textContent = '⏳ Le serveur se réveille (jusqu\'à 1 minute), patiente…'; z.hidden = false; } }, 4000); };
  const finAttente = function () { enAttente = Math.max(0, enAttente - 1); if (!enAttente) { clearTimeout(minuteur); minuteur = null; bandeau(); } };
  const apiAvecAttente = async function (methode, chemin, corps) { debutAttente(); try { return await apiInterne(methode, chemin, corps); } finally { finAttente(); } };

  const apiInterne = async function (methode, chemin, corps) {
    const lecture = methode === 'GET' && chemin.indexOf('/api/auth/') !== 0;
    try {
      const r = await apiReelle(methode, chemin, corps);
      etatHors = false;
      if (lecture) ecrire(PREF + chemin, { t: Date.now(), d: r });
      if (file().length && !envoi) setTimeout(envoyer, 0); else bandeau();
      return r;
    } catch (e) {
      if (!e.reseau) throw e;
      if (lecture) {
        const c = lire(PREF + chemin);
        if (c) { etatHors = true; vieDe = c.t; bandeau(); return c.d; }
        throw new Error('Pas de réseau et cet écran n\'a pas encore été ouvert en ligne.');
      }
      const m = /^\/api\/stock\/([a-f0-9]{24})\/consommer$/.exec(chemin);
      if (methode === 'POST' && m && corps && corps.quantite > 0) {
        const f = file(); f.push({ methode: methode, chemin: chemin, corps: corps, le: Date.now() });
        if (!ecrire(FILE, f)) throw new Error('Mémoire de l\'appareil pleine : sortie non enregistrée.');
        majCacheSortie(m[1], corps.quantite); etatHors = true; bandeau();
        return { horsLigne: true, enAttente: true };
      }
      throw new Error('Pas de réseau : seules les sorties de stock peuvent se faire hors ligne.');
    }
  };
  VF.api = apiAvecAttente;

  // Effacement des données mémorisées à la déconnexion (aucune donnée de stock ne reste sur l'appareil)
  VF.viderHorsLigne = function (aussiFile) {
    try { const del = []; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k && (k.indexOf(PREF) === 0 || (aussiFile && k === FILE))) del.push(k); } del.forEach(function (k) { localStorage.removeItem(k); }); } catch (e) { /* ignoré */ }
    etatHors = false; bandeau();
  };

  VF.fileHorsLigne = file;
  window.addEventListener('online', function () { envoyer(); });
  window.addEventListener('offline', function () { etatHors = true; bandeau(); });
  document.addEventListener('DOMContentLoaded', function () { bandeau(); if (file().length) setTimeout(envoyer, 2000); });
  setInterval(function () { if (file().length) envoyer(); }, 30000);
})();
