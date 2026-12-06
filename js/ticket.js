/* Vigie-fridge — ticket.js — © 2026 Jérémy Bizeul / Vigie-lance
   Photo du ticket de caisse : lecture du texte (Tesseract.js, dans le navigateur), puis rapprochement SEMI-AUTOMATIQUE
   avec les produits « À ranger » : rien n'est enregistré sans ta validation. Seul le prix est rattaché aux lots. */
(function () {
  'use strict';
  const E = VF.esc;
  const TESS = 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js';
  const IGNORE = /^(sous[- ]?total|total|montant|net a payer|a payer|cb\b|carte|esp[eè]ces?|rendu|tva|ttc|\bht\b|reduc|remise|avantage|cagnotte|points?|ticket|nb\b|nombre|article|merci|siret|tel\b|paiement|bancaire|visa|mastercard|contactless|date|caisse|magasin|client|fid[eé]lit|economie|[eé]conomie|dont|rcs|code|facture)/i;

  const sansAccent = function (s) { return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase(); };
  const nombre = function (t) { return parseFloat(String(t).replace(',', '.')); };

  // Texte du ticket -> [{libelle, total, qte}]
  function parser(texte) {
    const out = [];
    String(texte || '').split(/\r?\n/).forEach(function (brut) {
      let l = brut.replace(/\s+/g, ' ').trim(); if (l.length < 3) return;
      // ligne « 2 x 1,50 » qui suit un article
      const qteSeule = /^(\d+)\s*[xX*]\s*(\d+[.,]\d{2})\s*(?:€|EUR)?$/.exec(l);
      if (qteSeule && out.length) { const d = out[out.length - 1]; d.qte = +qteSeule[1]; if (!d.total) d.total = Math.round(d.qte * nombre(qteSeule[2]) * 100) / 100; return; }
      const m = /^(.*?)\s+(-?\d{1,4}[.,]\d{2})\s*(?:€|EUR|E)?\s*[A-Z]?$/.exec(l);
      if (!m) return;
      let nom = m[1].trim(), qte = 1;
      const q = /^(\d+)\s*[xX*]\s+(.*)$/.exec(nom); if (q) { qte = +q[1]; nom = q[2]; }
      nom = nom.replace(/\s*\d+\s*[xX*]\s*\d+[.,]\d{2}.*$/, '').replace(/[|_~]+/g, ' ').trim();
      if (nom.length < 3 || /^[\d\s.,€-]+$/.test(nom) || IGNORE.test(sansAccent(nom))) return;
      const total = nombre(m[2]); if (!(total > 0)) return;
      out.push({ libelle: nom, total: total, qte: qte });
    });
    return out;
  }

  // Proximité entre un libellé de ticket (abréviations) et le nom d'un produit : préfixes de 4 lettres en commun
  function jetons(s) { return sansAccent(s).replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter(function (x) { return x.length >= 3; }).map(function (x) { return x.slice(0, 4); }); }
  function proximite(a, b) {
    const A = jetons(a), B = jetons(b); if (!A.length || !B.length) return 0;
    const commun = A.filter(function (x) { return B.indexOf(x) >= 0; }).length;
    return commun / (A.length + B.length - commun);
  }
  // Associe chaque ligne de ticket à une ligne « À ranger » (une ligne de stock ne sert qu'une fois)
  function rapprocher(lignesTicket, stock) {
    const paires = [];
    lignesTicket.forEach(function (t, i) { stock.forEach(function (s, j) { const sc = proximite(t.libelle, s.produitNom); if (sc >= 0.34) paires.push({ i: i, j: j, sc: sc }); }); });
    paires.sort(function (x, y) { return y.sc - x.sc; });
    const ti = {}, sj = {}, res = {};
    paires.forEach(function (p) { if (ti[p.i] === undefined && sj[p.j] === undefined) { ti[p.i] = p.j; sj[p.j] = p.i; res[p.i] = p.j; } });
    return res;
  }
  VF.ticketParser = parser; VF.ticketRapprocher = rapprocher; VF.ticketProximite = proximite;

  function charger(url) {
    return new Promise(function (ok, ko) {
      if (window.Tesseract) return ok();
      const s = document.createElement('script'); s.src = url; s.onload = ok; s.onerror = function () { ko(new Error('Lecture de ticket indisponible (connexion ?)')); };
      document.head.appendChild(s);
    });
  }
  // Réduit la photo (rapide et plus fiable) : 1800 px max de large
  function reduire(fichier) {
    return new Promise(function (ok) {
      const img = new Image(), url = URL.createObjectURL(fichier);
      img.onload = function () {
        const k = Math.min(1, 1800 / img.width), c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url); c.toBlob(function (b) { ok(b || fichier); }, 'image/jpeg', 0.9);
      };
      img.onerror = function () { URL.revokeObjectURL(url); ok(fichier); };
      img.src = url;
    });
  }

  VF.ecranTicket = async function () {
    VF.attente();
    let stock = [];
    try { stock = await VF.api('GET', '/api/stock/a-ranger'); } catch (e) { VF.toast(e.message, true); VF.ecranAccueil(); return; }
    VF.ecran('<div class="carte"><h2>🧾 Ticket de caisse</h2><p class="aide">Prends le ticket en photo (à plat, bien éclairé) : l\'appli lit les lignes, te propose le rapprochement avec tes produits « À ranger » et rattache le <strong>prix</strong>. Rien n\'est enregistré sans ta validation.</p>' +
      '<label class="principal gros" style="display:block;text-align:center">📷 Photographier / choisir le ticket<input id="t-photo" type="file" accept="image/*" capture="environment" hidden></label>' +
      '<details><summary>Ou coller le texte du ticket</summary><textarea id="t-texte" rows="6" placeholder="Une ligne par article, avec le prix à la fin"></textarea><button id="t-lire" type="button">Analyser ce texte</button></details>' +
      '<p id="t-etat" class="aide"></p></div><div id="t-res"></div>', 'Ticket de caisse', VF.ecranAccueil);
    const etat = VF.$('#t-etat');

    const montrer = function (texte) {
      const lignes = parser(texte), match = rapprocher(lignes, stock);
      const zone = VF.$('#t-res');
      if (!lignes.length) { zone.innerHTML = '<div class="carte"><p>Aucune ligne reconnue. Réessaie avec une photo plus nette, ou colle le texte.</p></div>'; return; }
      if (!stock.length) { zone.innerHTML = '<div class="carte"><p>Aucun produit « À ranger » : saisis d\'abord les produits achetés, puis relis le ticket pour rattacher les prix.</p></div>'; return; }
      const opts = function (sel) { return '<option value="">— ignorer —</option>' + stock.map(function (s, j) { return '<option value="' + j + '"' + (sel === j ? ' selected' : '') + '>' + E(s.produitNom) + ' × ' + VF.qteTxt(s) + '</option>'; }).join(''); };
      zone.innerHTML = '<form class="carte" id="f-tk"><h2>' + lignes.length + ' ligne' + (lignes.length > 1 ? 's' : '') + ' lue' + (lignes.length > 1 ? 's' : '') + '</h2><p class="aide">Vérifie le prix et le produit associé. Le prix unitaire = prix de la ligne ÷ quantité du produit.</p>' +
        lignes.map(function (t, i) {
          return '<div class="carte" style="margin:6px 0"><strong>' + E(t.libelle) + '</strong><div class="enligne"><label style="flex:1">Prix de la ligne (€)<input name="p' + i + '" type="number" step="0.01" min="0" value="' + t.total.toFixed(2) + '" inputmode="decimal"></label>' +
            '<label style="flex:2">Produit<select name="s' + i + '">' + opts(match[i]) + '</select></label></div></div>';
        }).join('') + '<button class="principal gros" type="submit">Rattacher les prix</button></form>';
      VF.$('#f-tk').onsubmit = async function (ev) {
        ev.preventDefault(); const f = ev.target; let n = 0; const vus = {};
        try {
          for (let i = 0; i < lignes.length; i++) {
            const j = f.elements['s' + i].value; if (j === '') continue;
            if (vus[j]) throw new Error('Le produit « ' + stock[+j].produitNom + ' » est associé à deux lignes : corrige.');
            vus[j] = true;
            const tot = parseFloat(f.elements['p' + i].value); if (!(tot >= 0)) throw new Error('Prix invalide pour « ' + lignes[i].libelle + ' »');
            const s = stock[+j], pu = Math.round((tot / s.quantite) * 1000) / 1000;
            await VF.api('PATCH', '/api/stock/' + s._id, { prixUnitaire: pu }); n++;
          }
          VF.toast(n ? n + ' prix rattaché' + (n > 1 ? 's' : '') + ' ✔' : 'Aucun produit associé');
          if (n) VF.ecranARanger();
        } catch (e) { VF.toast(e.message, true); }
      };
    };

    VF.$('#t-photo').onchange = async function (ev) {
      const fich = ev.target.files && ev.target.files[0]; if (!fich) return;
      try {
        etat.textContent = 'Chargement du lecteur…'; await charger(TESS);
        const img = await reduire(fich);
        const r = await window.Tesseract.recognize(img, 'fra', { logger: function (m) { if (m.status === 'recognizing text') etat.textContent = 'Lecture du ticket… ' + Math.round((m.progress || 0) * 100) + ' %'; } });
        etat.textContent = 'Lecture terminée.'; VF.$('#t-texte').value = r.data.text; VF.$('#t-texte').parentElement.open = true; montrer(r.data.text);
      } catch (e) { etat.textContent = ''; VF.toast(e.message, true); }
    };
    VF.$('#t-lire').onclick = function () { montrer(VF.$('#t-texte').value); };
  };
})();
