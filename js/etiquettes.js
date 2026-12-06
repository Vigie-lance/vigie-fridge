/* Vigie-fridge — etiquettes.js — © 2026 Jérémy Bizeul / Vigie-lance
   Étiquettes pour imprimante Niimbot : fichier CSV / Excel (1 ligne = 1 étiquette, colonne QR) ou PDF à la taille de l'étiquette.
   Le QR code ouvre l'appli sur la recherche du lot (ou du nom du produit). */
(function () {
  'use strict';
  const E = VF.esc;
  const BASE = 'https://vigie-lance.github.io/vigie-fridge/';
  const CDN = {
    jspdf: 'https://cdn.jsdelivr.net/npm/jspdf@2.5.1/dist/jspdf.umd.min.js',
    qr: 'https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/qrcode.js',
    xlsx: 'https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js'
  };
  const TAILLES = { '50x30': [50, 30], '40x30': [40, 30], '30x15': [30, 15] };
  function charger(url) {
    return new Promise(function (ok, ko) {
      if (document.querySelector('script[src="' + url + '"]')) return ok();
      const s = document.createElement('script'); s.src = url; s.onload = ok;
      s.onerror = function () { ko(new Error('Bibliothèque indisponible (connexion ?)')); };
      document.head.appendChild(s);
    });
  }
  const lienQr = function (s) { return BASE + '?q=' + encodeURIComponent(s.numLot || s.produitNom || ''); };
  const dateTxt = function (s) {
    const d = s.dateLimiteFin || s.dateLimite || ''; if (!d) return '';
    const p = String(d).slice(0, 10).split('-');
    return (s.typeDate || 'DLC') + ' ' + (String(s.dateLimite || '').length === 7 ? p[1] + '/' + p[0] : p[2] + '/' + p[1] + '/' + p[0]);
  };
  // Texte complémentaire : bouteille (millésime, appellation) ou « ouvert le … » ; sans HTML
  const detail = function (s) {
    const d = s.details || {}, p = [];
    if (d.millesime) p.push(d.millesime);
    if (d.appellation) p.push(d.appellation);
    if (s.maisonFait && s.dateFabrication) p.push('fait le ' + String(s.dateFabrication).slice(0, 10).split('-').reverse().join('/'));
    if (s.ouvertLe) p.push('ouvert le ' + String(s.ouvertLe).slice(0, 10).split('-').reverse().join('/'));
    return p.join(' · ');
  };
  // Une étiquette par ligne (ou par unité si demandé, limité à 50 par ligne)
  function etiquettes(lignes, emp, parUnite) {
    const out = [];
    lignes.forEach(function (s) {
      const n = parUnite && (s.unite || 'u') === 'u' ? Math.min(Math.max(1, Math.floor(s.quantite)), 50) : 1;
      for (let i = 0; i < n; i++) out.push({ nom: s.produitNom, emplacement: emp[s.emplacementId] || '', date: dateTxt(s), lot: s.numLot || '', detail: detail(s), qr: lienQr(s) });
    });
    return out;
  }
  VF.etiquettesPreparer = etiquettes;

  function csv(et) {
    const c = function (v) { return '"' + String(v).replace(/"/g, '""') + '"'; };
    const l = [['Produit', 'Emplacement', 'Date limite', 'Lot', 'Détail', 'QR'].map(c).join(';')];
    et.forEach(function (e) { l.push([e.nom, e.emplacement, e.date, e.lot, e.detail, e.qr].map(c).join(';')); });
    const blob = new Blob(['﻿' + l.join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'etiquettes.csv'; document.body.appendChild(a); a.click(); a.remove();
  }
  async function excel(et) {
    await charger(CDN.xlsx);
    const rows = [['Produit', 'Emplacement', 'Date limite', 'Lot', 'Détail', 'QR']].concat(et.map(function (e) { return [e.nom, e.emplacement, e.date, e.lot, e.detail, e.qr]; }));
    const wb = window.XLSX.utils.book_new(); window.XLSX.utils.book_append_sheet(wb, window.XLSX.utils.aoa_to_sheet(rows), 'Étiquettes');
    window.XLSX.writeFile(wb, 'etiquettes.xlsx');
  }
  async function pdf(et, taille) {
    await charger(CDN.jspdf); await charger(CDN.qr);
    const t = TAILLES[taille], W = t[0], H = t[1], petit = H < 20;
    const doc = new window.jspdf.jsPDF({ unit: 'mm', format: [W, H], orientation: 'landscape' });
    et.forEach(function (e, i) {
      if (i) doc.addPage([W, H], 'landscape');
      const q = window.qrcode(0, 'M'); q.addData(e.qr); q.make();
      const cote = Math.min(H - 2, petit ? 11 : 20); doc.addImage(q.createDataURL(4, 0), 'GIF', W - cote - 1, (H - cote) / 2, cote, cote);
      const largeur = W - cote - 4;
      // Écrit une ligne en réduisant la police jusqu'à ce qu'elle tienne dans la largeur
      const ligne = function (txt, x, y, taille, gras) {
        doc.setFont('helvetica', gras ? 'bold' : 'normal'); let t = taille; doc.setFontSize(t);
        while (t > 4 && doc.getTextWidth(txt) > largeur) { t -= 0.5; doc.setFontSize(t); }
        doc.text(txt, x, y);
      };
      doc.setFont('helvetica', 'bold'); doc.setFontSize(petit ? 6 : 10);
      const nom = doc.splitTextToSize(e.nom, largeur).slice(0, petit ? 2 : 3);
      nom.forEach(function (l, k) { doc.text(l, 2, (petit ? 3.5 : 5) + k * (petit ? 2.6 : 4)); });
      let y = (petit ? 3.5 : 5) + nom.length * (petit ? 2.6 : 4) + (petit ? 0.8 : 1);
      if (e.date) { ligne(e.date, 2, y, petit ? 5.5 : 8, false); y += petit ? 2.6 : 3.8; }
      if (!petit && e.emplacement) { ligne(e.emplacement, 2, y, 8, false); y += 3.8; }
      if (!petit && e.lot) { ligne('Lot ' + e.lot, 2, y, 8, false); y += 3.8; }
      if (!petit && e.detail) ligne(e.detail, 2, y, 7, false);
    });
    doc.save('etiquettes-' + taille + '.pdf');
  }

  // Étiquette d'une seule ligne (plat maison, produit ouvert, bouteille) : taille, une par unité, puis PDF / CSV / Excel
  VF.etiquetteLigne = function (s, equip, retour) {
    const emp = {}; ((equip && equip.emplacements) || []).forEach(function (m) { emp[m.id] = m.nom; });
    const entier = (s.unite || 'u') === 'u' && s.quantite > 1;
    VF.ecran('<form class="carte" id="f-el"><h2>🏷 Étiquette</h2><p><strong>' + E(s.produitNom) + '</strong>' + (s.numLot ? '<br>Lot ' + E(s.numLot) : '') + '<br><span class="aide">' + E(dateTxt(s)) + '</span></p>' +
      (entier ? '<label><input type="checkbox" name="parUnite" checked> Une étiquette par unité (' + E(Math.min(Math.floor(s.quantite), 50)) + ')</label>' : '') +
      '<label>Taille (PDF)<select name="taille"><option value="50x30">50 × 30 mm</option><option value="40x30">40 × 30 mm</option><option value="30x15">30 × 15 mm</option></select></label>' +
      '<div class="enligne"><button class="principal" type="button" id="el-pdf">PDF</button><button class="principal" type="button" id="el-csv">CSV</button><button class="principal" type="button" id="el-xls">Excel</button></div>' +
      '<button type="button" id="el-fin">Terminé</button></form>', 'Étiquette', retour || VF.ecranAccueil);
    const f = VF.$('#f-el');
    const faire = function (fn) {
      return async function () {
        try { await fn(etiquettes([s], emp, !!(f.parUnite && f.parUnite.checked)), f.taille.value); VF.toast('Fichier prêt ✔'); } catch (e) { VF.toast(e.message, true); }
      };
    };
    VF.$('#el-pdf').onclick = faire(pdf); VF.$('#el-csv').onclick = faire(csv); VF.$('#el-xls').onclick = faire(excel);
    VF.$('#el-fin').onclick = function () { (retour || VF.ecranAccueil)(); };
  };

  VF.ecranEtiquettes = async function () {
    VF.attente();
    try {
      const eqs = await VF.api('GET', '/api/equipements');
      if (!eqs.length) { VF.ecran('<div class="carte"><p>Crée d\'abord un équipement.</p></div>', 'Étiquettes', VF.ecranAccueil); return; }
      VF.ecran('<form class="carte" id="f-et"><h2>🏷 Étiquettes Niimbot</h2>' +
        '<label>Équipement<select name="eq">' + eqs.map(function (q) { return '<option value="' + E(q._id) + '">' + E(q.nom) + (q.lieu ? ' (' + E(q.lieu) + ')' : '') + '</option>'; }).join('') + '</select></label>' +
        '<label><input type="checkbox" name="parUnite"> Une étiquette par unité (sinon une par ligne de stock)</label>' +
        '<div id="l-et"></div>' +
        '<label>Taille de l\'étiquette (PDF)<select name="taille"><option value="50x30">50 × 30 mm</option><option value="40x30">40 × 30 mm</option><option value="30x15">30 × 15 mm</option></select></label>' +
        '<div class="enligne"><button class="principal" type="button" id="e-csv">CSV</button><button class="principal" type="button" id="e-xls">Excel</button><button class="principal" type="button" id="e-pdf">PDF</button></div>' +
        '<p class="aide">CSV / Excel : 1 ligne = 1 étiquette, colonnes Produit, Emplacement, Date limite, Lot, QR (à importer dans l\'appli Niimbot). Le QR ouvre la recherche du lot dans Vigie-fridge. À tester sur ton modèle avec 2-3 étiquettes d\'abord.</p></form>', 'Étiquettes', VF.ecranAccueil);
      const f = VF.$('#f-et'); let lignes = [], emp = {};
      const charge = async function () {
        VF.$('#l-et').innerHTML = '<p class="attente">Chargement…</p>';
        const q = eqs.find(function (x) { return x._id === f.eq.value; }); emp = {}; (q.emplacements || []).forEach(function (m) { emp[m.id] = m.nom; });
        lignes = await VF.api('GET', '/api/stock/equipement/' + q._id);
        VF.$('#l-et').innerHTML = lignes.length ? lignes.map(function (s, i) {
          return '<label><input type="checkbox" class="sel" value="' + i + '" checked> ' + E(s.produitNom) + ' <span class="aide">× ' + VF.qteTxt(s) + '</span></label>';
        }).join('') : '<p class="aide">Aucun produit dans cet équipement.</p>';
      };
      f.eq.onchange = function () { charge().catch(function (e) { VF.toast(e.message, true); }); };
      await charge();
      const faire = function (fn) {
        return async function () {
          const ch = [].slice.call(f.querySelectorAll('.sel:checked')).map(function (c) { return lignes[+c.value]; });
          if (!ch.length) { VF.toast('Coche au moins un produit', true); return; }
          try { await fn(etiquettes(ch, emp, f.parUnite.checked), f.taille.value); VF.toast('Fichier prêt ✔'); } catch (e) { VF.toast(e.message, true); }
        };
      };
      VF.$('#e-csv').onclick = faire(csv); VF.$('#e-xls').onclick = faire(excel); VF.$('#e-pdf').onclick = faire(pdf);
    } catch (e) { VF.toast(e.message, true); }
  };
})();
