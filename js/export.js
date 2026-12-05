/* Vigie-fridge — export.js — © 2026 Jérémy Bizeul / Vigie-lance
   Export assurance : inventaire valorisé (PDF + Excel), par équipement, avec totaux, date d'édition et photos. */
(function () {
  'use strict';
  const E = VF.esc;
  const CDN = {
    jspdf: 'https://cdn.jsdelivr.net/npm/jspdf@2.5.1/dist/jspdf.umd.min.js',
    autotable: 'https://cdn.jsdelivr.net/npm/jspdf-autotable@3.8.2/dist/jspdf.plugin.autotable.min.js',
    xlsx: 'https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js'
  };
  function charger(url) {
    return new Promise(function (ok, ko) {
      if (document.querySelector('script[src="' + url + '"]')) return ok();
      const s = document.createElement('script'); s.src = url; s.onload = ok;
      s.onerror = function () { ko(new Error('Bibliothèque d\'export indisponible (connexion ?)')); };
      document.head.appendChild(s);
    });
  }
  const euro = function (n) { return (Math.round(n * 100) / 100).toFixed(2).replace('.', ',') + ' €'; };

  // Rassemble les lignes de tous les équipements accessibles
  async function collecter(ids) {
    const eqs = await VF.api('GET', '/api/equipements');
    const out = [];
    for (const q of eqs) {
      if (ids && ids.indexOf(q._id) < 0) continue;
      const lignes = await VF.api('GET', '/api/stock/equipement/' + q._id);
      const emp = {}; (q.emplacements || []).forEach(function (m) { emp[m.id] = m.nom; });
      const rows = lignes.map(function (s) {
        const prix = typeof s.prixUnitaire === 'number' ? s.prixUnitaire : null;
        return { nom: s.produitNom, qte: s.quantite, unite: s.unite || 'u', prix: prix, total: prix === null ? null : prix * s.quantite,
          emplacement: emp[s.emplacementId] || '', date: s.dateLimite || '', lot: s.numLot || '', imageUrl: s.imageUrl || '' };
      });
      out.push({ nom: q.nom, lieu: q.lieu || '', rows: rows, total: rows.reduce(function (a, r) { return a + (r.total || 0); }, 0),
        sansPrix: rows.filter(function (r) { return r.prix === null; }).length });
    }
    return out;
  }
  const qtxt = function (r) { return String(r.qte).replace('.', ',') + (r.unite === 'u' ? '' : ' ' + r.unite); };

  async function imageData(url) {
    try {
      const r = await fetch(url); if (!r.ok) return null; const b = await r.blob();
      return await new Promise(function (ok) { const f = new FileReader(); f.onload = function () { ok(f.result); }; f.onerror = function () { ok(null); }; f.readAsDataURL(b); });
    } catch (e) { return null; }
  }

  async function pdf(data, photos) {
    await charger(CDN.jspdf); await charger(CDN.autotable);
    const doc = new window.jspdf.jsPDF({ unit: 'mm', format: 'a4' });
    const date = new Date().toLocaleDateString('fr-FR');
    doc.setFontSize(16); doc.text('Inventaire du stock alimentaire — valorisation', 14, 16);
    doc.setFontSize(10); doc.text('Édité le ' + date + ' — Vigie-fridge', 14, 22);
    const imgs = {};
    if (photos) for (const g of data) for (const r of g.rows) if (r.imageUrl && !(r.imageUrl in imgs)) imgs[r.imageUrl] = await imageData(r.imageUrl);
    let y = 28, general = 0;
    for (const g of data) {
      general += g.total;
      doc.setFontSize(12); doc.text(g.nom + (g.lieu ? ' (' + g.lieu + ')' : ''), 14, y);
      doc.autoTable({
        startY: y + 2, theme: 'grid', styles: { fontSize: 8, minCellHeight: photos ? 10 : 0 }, headStyles: { fillColor: [11, 94, 168] },
        head: [[photos ? 'Photo' : '', 'Produit', 'Emplacement', 'Quantité', 'Prix unit.', 'Total']].map(function (h) { return photos ? h : h.slice(1); }),
        body: g.rows.map(function (r) {
          const l = [r.nom, r.emplacement, qtxt(r), r.prix === null ? '—' : euro(r.prix), r.total === null ? '—' : euro(r.total)];
          return photos ? [''].concat(l) : l;
        }),
        foot: [(photos ? ['', '', '', '', 'Total équipement', euro(g.total)] : ['', '', '', 'Total équipement', euro(g.total)])],
        footStyles: { fillColor: [230, 238, 246], textColor: 20 },
        didDrawCell: function (h) {
          if (photos && h.section === 'body' && h.column.index === 0) {
            const r = g.rows[h.row.index], im = r && imgs[r.imageUrl];
            if (im) { try { doc.addImage(im, 'JPEG', h.cell.x + 1, h.cell.y + 1, 8, 8); } catch (e) { /* image illisible : ignorée */ } }
          }
        }
      });
      y = doc.lastAutoTable.finalY + 8;
      if (y > 260) { doc.addPage(); y = 16; }
    }
    doc.setFontSize(13); doc.text('TOTAL GÉNÉRAL : ' + euro(general), 14, y);
    const manque = data.reduce(function (a, g) { return a + g.sansPrix; }, 0);
    if (manque) { doc.setFontSize(9); doc.text(manque + ' ligne(s) sans prix saisi : non valorisées.', 14, y + 6); }
    doc.save('Inventaire-assurance-' + new Date().toISOString().slice(0, 10) + '.pdf');
  }

  async function excel(data) {
    await charger(CDN.xlsx);
    const X = window.XLSX, wb = X.utils.book_new(), date = new Date().toLocaleDateString('fr-FR');
    const rec = [['Inventaire du stock alimentaire — valorisation'], ['Édité le', date], [], ['Équipement', 'Lieu', 'Lignes', 'Total (€)']];
    data.forEach(function (g) { rec.push([g.nom, g.lieu, g.rows.length, Math.round(g.total * 100) / 100]); });
    rec.push(['TOTAL GÉNÉRAL', '', '', Math.round(data.reduce(function (a, g) { return a + g.total; }, 0) * 100) / 100]);
    X.utils.book_append_sheet(wb, X.utils.aoa_to_sheet(rec), 'Récapitulatif');
    const det = [['Équipement', 'Lieu', 'Emplacement', 'Produit', 'Quantité', 'Unité', 'Prix unitaire (€)', 'Total (€)', 'Date limite', 'N° de lot']];
    data.forEach(function (g) { g.rows.forEach(function (r) { det.push([g.nom, g.lieu, r.emplacement, r.nom, r.qte, r.unite, r.prix === null ? '' : r.prix, r.total === null ? '' : Math.round(r.total * 100) / 100, r.date, r.lot]); }); });
    X.utils.book_append_sheet(wb, X.utils.aoa_to_sheet(det), 'Détail');
    X.writeFile(wb, 'Inventaire-assurance-' + new Date().toISOString().slice(0, 10) + '.xlsx');
  }

  VF.ecranExport = async function () {
    VF.attente();
    try {
      const eqs = await VF.api('GET', '/api/equipements');
      let h = '<form class="carte" id="f-exp"><h2>📄 Export pour l\'assurance</h2><p class="aide">Inventaire valorisé (prix unitaire × quantité), par équipement, avec totaux et date d\'édition.</p>' +
        eqs.map(function (q) { return '<label><input type="checkbox" name="eq" value="' + E(q._id) + '" checked> ' + E(q.nom) + (q.lieu ? ' <span class="aide">(' + E(q.lieu) + ')</span>' : '') + '</label>'; }).join('') +
        '<label><input type="checkbox" name="photos"> Joindre les photos des produits (PDF plus lourd)</label>' +
        '<div class="enligne"><button class="principal" type="button" id="x-pdf">PDF</button><button class="principal" type="button" id="x-xls">Excel</button></div>' +
        '<p class="aide">Les lignes sans prix saisi restent listées mais ne sont pas valorisées.</p></form>';
      VF.ecran(h, 'Export assurance', function () { VF.ecranAccueil(); });
      const lancer = function (fn) {
        return async function () {
          const f = VF.$('#f-exp'); const ids = [].slice.call(f.querySelectorAll('input[name=eq]:checked')).map(function (c) { return c.value; });
          if (!ids.length) { VF.toast('Coche au moins un équipement', true); return; }
          try { VF.toast('Préparation…'); await fn(await collecter(ids), f.querySelector('input[name=photos]').checked); VF.toast('Fichier prêt ✔'); }
          catch (e) { VF.toast(e.message, true); }
        };
      };
      VF.$('#x-pdf').onclick = lancer(pdf);
      VF.$('#x-xls').onclick = lancer(function (d) { return excel(d); });
    } catch (e) { VF.toast(e.message, true); }
  };
  VF.exportCollecter = collecter;
})();
