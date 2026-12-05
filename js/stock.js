/* Vigie-fridge — stock.js — © 2026 Jérémy Bizeul / Vigie-lance
   Ajout de produit (scan + Open Food Facts), sortie, déplacement, alertes. */
(function () {
  'use strict';
  const E = VF.esc;

  // ---- Ajout : étape 1 = code-barres
  VF.ecranAjout = function (equip) {
    VF.ecran('<div class="carte"><div id="camera"></div><p class="aide" id="msg-scan">Vise le code-barres du produit.</p>' +
      '<form id="f-code" class="enligne"><input name="code" inputmode="numeric" pattern="\\d{8,14}" placeholder="ou saisis le code-barres"><button type="submit">OK</button></form>' +
      '<button id="sans-code">Produit sans code-barres (fait maison…)</button></div>', 'Ajouter un produit', function () { VF.ecranEquipement(equip._id); });
    VF.lancerScan(function (c) { VF.ficheProduit(equip, c); }, function (m) { VF.$('#msg-scan').textContent = m; });
    VF.$('#f-code').onsubmit = function (ev) { ev.preventDefault(); const c = ev.target.code.value.trim(); if (c) { VF.arreterScan(); VF.ficheProduit(equip, c); } };
    VF.$('#sans-code').onclick = function () { VF.arreterScan(); VF.ficheProduit(equip, null); };
  };

  // ---- Étape 2 : fiche produit + données de stock
  VF.ficheProduit = async function (equip, code) {
    VF.attente('Recherche du produit…');
    let prod = null, source = 'manuel';
    if (code) {
      try { prod = await VF.api('GET', '/api/produits/code/' + encodeURIComponent(code)); source = 'catalogue'; } catch (e) { prod = null; }
      if (!prod) { const o = await VF.chercherOFF(code); if (o) { prod = o; source = 'openfoodfacts'; } }
    }
    prod = prod || {};
    const aujourdhui = new Date().toISOString().slice(0, 10);
    const emps = equip.emplacements || [];
    VF.ecran('<form class="carte" id="f-prod">' +
      (code ? '<p class="aide">Code-barres ' + E(code) + ' — ' + (source === 'catalogue' ? 'produit déjà connu' : source === 'openfoodfacts' ? 'trouvé sur Open Food Facts' : 'inconnu : renseigne la fiche') + '</p>' : '<p class="aide">Produit sans code-barres</p>') +
      (prod.imageUrl ? '<img class="vignette" src="' + E(prod.imageUrl) + '" alt="">' : '') +
      '<label>Nom du produit<input name="nom" required maxlength="160" value="' + E(prod.nom || '') + '"></label>' +
      '<label>Marque<input name="marque" maxlength="80" value="' + E(prod.marque || '') + '"></label>' +
      '<hr><label>Emplacement<select name="emp" required>' + emps.map(function (e) { return '<option value="' + E(e.id) + '">' + E(e.nom) + '</option>'; }).join('') + '</select></label>' +
      '<label>Quantité<input name="qte" type="number" min="1" value="1" required inputmode="numeric"></label>' +
      '<label>Type de date<select name="typeDate"><option value="DLC">DLC — à consommer jusqu\'au (danger après)</option><option value="DDM">DDM — à consommer de préférence avant</option></select></label>' +
      '<div class="enligne"><label><input type="radio" name="prec" value="jour" checked> Jour précis</label><label><input type="radio" name="prec" value="mois"> Mois seul</label></div>' +
      '<label>Date<input name="dJour" type="date" required></label>' +
      '<label hidden id="l-mois">Mois<input name="dMois" type="month" placeholder="AAAA-MM"></label>' +
      '<label>Numéro de lot (facultatif)<input name="lot" maxlength="60"></label>' +
      '<label>Prix unitaire en € (facultatif)<input name="prix" type="number" step="0.01" min="0" inputmode="decimal"></label>' +
      '<label>Magasin (facultatif)<input name="mag" maxlength="80"></label>' +
      '<button class="principal gros" type="submit">Enregistrer en stock</button></form>', 'Fiche produit', function () { VF.ecranAjout(equip); });
    const f = VF.$('#f-prod');
    function bascule() {
      const m = f.prec.value === 'mois';
      f.dJour.required = !m; f.dJour.parentElement.hidden = m; f.dMois.required = m; VF.$('#l-mois').hidden = !m;
    }
    f.prec.forEach ? f.prec.forEach(function (r) { r.onchange = bascule; }) : null;
    f.onsubmit = async function (ev) {
      ev.preventDefault();
      const btn = VF.$('button[type=submit]', f); btn.disabled = true;
      try {
        const dateLimite = f.prec.value === 'mois' ? f.dMois.value : f.dJour.value;
        if (!dateLimite) throw new Error('Renseigne la date.');
        let produitId = prod._id;
        if (!produitId) {
          const p = await VF.api('POST', '/api/produits', { nom: f.nom.value, marque: f.marque.value, codeBarres: code || undefined,
            conditionnement: prod.conditionnement, categorie: prod.categorie, imageUrl: prod.imageUrl, source: source === 'openfoodfacts' ? 'openfoodfacts' : 'manuel' });
          produitId = p._id;
        }
        await VF.api('POST', '/api/stock', { equipementId: equip._id, emplacementId: f.emp.value, produitId: produitId, quantite: +f.qte.value,
          numLot: f.lot.value || undefined, typeDate: f.typeDate.value, dateLimite: dateLimite, dateCongelation: aujourdhui,
          prixUnitaire: f.prix.value ? +f.prix.value : undefined, magasin: f.mag.value || undefined });
        VF.toast('Ajouté au stock ✔'); VF.ecranEquipement(equip._id);
      } catch (e) { VF.toast(e.message, true); btn.disabled = false; }
    };
  };

  // ---- Sortie de stock
  VF.sortir = async function (id, max, equip) {
    const rep = max > 1 ? prompt('Combien en sortir ? (1 à ' + max + ')', '1') : '1';
    if (rep === null) return;
    const q = parseInt(rep, 10);
    if (!(q >= 1 && q <= max)) { VF.toast('Quantité invalide', true); return; }
    try { await VF.api('POST', '/api/stock/' + id + '/consommer', { quantite: q }); VF.toast('Sorti du stock'); VF.ecranEquipement(equip._id); }
    catch (e) { VF.toast(e.message, true); }
  };

  // ---- Déplacement vers un autre emplacement du même équipement
  VF.deplacer = function (id, max, equip) {
    const emps = equip.emplacements || [];
    VF.ecran('<form class="carte" id="f-dep"><label>Vers l\'emplacement<select name="emp">' + emps.map(function (e) { return '<option value="' + E(e.id) + '">' + E(e.nom) + '</option>'; }).join('') + '</select></label>' +
      (max > 1 ? '<label>Quantité à déplacer (max ' + max + ')<input name="qte" type="number" min="1" max="' + max + '" value="' + max + '"></label>' : '') +
      '<button class="principal" type="submit">Déplacer</button></form>', 'Déplacer', function () { VF.ecranEquipement(equip._id); });
    VF.$('#f-dep').onsubmit = async function (ev) {
      ev.preventDefault();
      try { await VF.api('POST', '/api/stock/' + id + '/deplacer', { emplacementId: ev.target.emp.value, quantite: ev.target.qte ? +ev.target.qte.value : max }); VF.toast('Déplacé'); VF.ecranEquipement(equip._id); }
      catch (e) { VF.toast(e.message, true); }
    };
  };

  // ---- Alertes de dates
  VF.ecranAlertes = async function () {
    VF.arreterScan(); VF.onglet('alertes'); VF.attente();
    try {
      const l = await VF.api('GET', '/api/stock/bientot?jours=30');
      const noms = {}; VF.equips.forEach(function (q) { noms[q._id] = q.nom; });
      let h = l.length ? '' : '<div class="carte"><p>Rien à signaler : aucune date dans les 30 jours. 👍</p></div>';
      l.forEach(function (s) {
        const et = VF.etatDate(s);
        h += '<button class="carte lien" data-id="' + E(s.equipementId) + '"><strong>' + E(s.produitNom) + '</strong> × ' + E(s.quantite) +
          '<br><span class="pastille ' + et + '">' + E(s.typeDate) + ' ' + E(VF.dateTxt(s.dateLimite)) + (et === 'rouge' ? ' — DÉPASSÉE, ne pas consommer' : et === 'orange' ? ' — dépassée (à juger)' : '') + '</span>' +
          '<br><span class="aide">' + E(noms[s.equipementId] || '') + '</span></button>';
      });
      VF.ecran(h, 'Alertes');
      document.querySelectorAll('button.lien').forEach(function (b) { b.onclick = function () { VF.ecranEquipement(b.dataset.id); }; });
    } catch (e) { VF.toast(e.message, true); }
  };
})();
