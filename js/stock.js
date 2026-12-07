/* Vigie-fridge — stock.js — © 2026 Jérémy Bizeul / Vigie-lance
   Ajout de produit (scan + Open Food Facts), sortie, déplacement, alertes. */
(function () {
  'use strict';
  const E = VF.esc;
  // Petite vignette du produit (photo Open Food Facts) devant le nom
  VF.mini = function (s) { return s.imageUrl ? '<img class="mini" loading="lazy" src="' + E(s.imageUrl) + '" alt="">' : ''; };

  // ---- Ajout : étape 1 = code-barres
  VF.ecranAjout = function (equip) {
    VF.ecran('<div class="carte"><div id="camera"></div><p class="aide" id="msg-scan">Vise le code-barres du produit.</p>' +
      '<form id="f-code" class="enligne"><input name="code" inputmode="numeric" pattern="\\d{8,14}" placeholder="ou saisis le code-barres"><button type="submit">OK</button></form>' +
      '<button id="sans-code">Produit sans code-barres (fait maison…)</button></div>', 'Ajouter un produit', function () { equip ? VF.ecranEquipement(equip._id) : VF.ecranARanger(); });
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
    const emps = equip ? (equip.emplacements || []) : [];
    VF.ecran('<form class="carte" id="f-prod">' +
      (code ? '<p class="aide">Code-barres ' + E(code) + ' — ' + (source === 'catalogue' ? 'produit déjà connu' : source === 'openfoodfacts' ? 'trouvé sur Open Food Facts' : 'inconnu : renseigne la fiche') + '</p>' : '<p class="aide">Produit sans code-barres</p>') +
      (prod.imageUrl ? '<img class="vignette" src="' + E(prod.imageUrl) + '" alt="">' : '') +
      '<label>Nom du produit<input name="nom" required maxlength="160" value="' + E(prod.nom || '') + '"></label>' +
      '<label>Marque<input name="marque" maxlength="80" value="' + E(prod.marque || '') + '"></label>' +
      '<hr>' + (equip ? '<label>Emplacement<select name="emp" required>' + emps.map(function (e) { return '<option value="' + E(e.id) + '">' + E(e.nom) + '</option>'; }).join('') + '</select></label>' + (emps.length > 1 ? '<details id="rep"><summary>Répartir entre plusieurs emplacements</summary><p class="aide">Indique combien d\'unités vont dans chaque emplacement : la quantité totale et le numéro de lot restent les mêmes.</p>' + emps.map(function (e) { return '<label>' + E(e.nom) + '<input class="rep" data-emp="' + E(e.id) + '" type="number" min="0" step="1" inputmode="numeric" placeholder="0"></label>'; }).join('') + '</details>' : '') : '<p class="aide">Ce produit ira dans « À ranger » : tu choisiras le congélateur plus tard.</p>') +
      '<div class="enligne"><label style="flex:1">Quantité<input name="qte" type="number" min="0.001" step="any" value="1" required inputmode="decimal"></label><label style="flex:1">Unité<select name="unite"><option value="u">unité(s)</option><option value="g">g</option><option value="kg">kg</option><option value="mL">mL</option><option value="L">L</option></select></label></div>' +
      '<label>Type de date<select name="typeDate"><option value="DLC">DLC — à consommer jusqu\'au (danger après)</option><option value="DDM">DDM — à consommer de préférence avant</option></select></label>' +
      '<div class="enligne"><label><input type="radio" name="prec" value="jour" checked> Jour précis</label><label><input type="radio" name="prec" value="mois"> Mois seul</label></div>' +
      '<label>Date<input name="dJour" type="date" required></label>' +
      '<label hidden id="l-mois">Mois<input name="dMois" type="month" placeholder="AAAA-MM"></label>' +
      '<label>Numéro de lot (facultatif)<input name="lot" maxlength="60"></label>' +
      '<label>Prix unitaire en € (facultatif)<input name="prix" type="number" step="0.01" min="0" inputmode="decimal"></label>' +
      '<label>Magasin (facultatif)<input name="mag" maxlength="80"></label>' +
      '<details id="opts"><summary>Options : frigo, fait maison, bouteille</summary>' +
      '<label><input type="checkbox" name="maison"> Plat fait maison (sans date d\'étiquette)</label>' +
      '<div id="b-maison" hidden><label>Date de préparation<input name="dFab" type="date" value="' + aujourdhui + '"></label><label>Se conserve (jours)<input name="dureeMaison" type="number" min="1" inputmode="numeric" placeholder="Ex. 3"></label><p class="aide" id="lot-auto"></p><p class="aide">Plusieurs boîtes de la même cuisson : une seule ligne avec la quantité totale. Pour ajouter à une fournée déjà saisie, tape son numéro dans « Numéro de lot ».</p></div>' +
      '<label>Déjà ouvert le<input name="ouvertLe" type="date"></label>' +
      '<label>À consommer sous (jours après ouverture)<input name="dureeOuv" type="number" min="1" inputmode="numeric" placeholder="Ex. 3"></label>' +
      '<hr><p class="aide">Bouteille (cave à vin)</p><label>Millésime<input name="millesime" type="number" min="1800" max="2100" inputmode="numeric"></label>' +
      '<label>Appellation<input name="appellation" maxlength="100"></label><label>Garde conseillée jusqu\'en (année)<input name="garde" type="number" min="1900" max="2200" inputmode="numeric"></label></details>' +
      (equip ? '<label><input type="checkbox" name="rafale" checked> Enchaîner : scanner un autre produit ensuite</label>' : '') +
      '<button class="principal gros" type="submit">Enregistrer en stock</button></form>', 'Fiche produit', function () { VF.ecranAjout(equip); });
    const f = VF.$('#f-prod');
    function bascule() {
      const m = f.prec.value === 'mois';
      const libre = f.maison.checked || !!f.garde.value || (f.ouvertLe.value && f.dureeOuv.value);
      f.dJour.required = !m && !libre; f.dJour.parentElement.hidden = m; f.dMois.required = m && !libre; VF.$('#l-mois').hidden = !m;
      VF.$('#b-maison').hidden = !f.maison.checked;
    }
    f.prec.forEach ? f.prec.forEach(function (r) { r.onchange = bascule; }) : null;
    // N° de lot automatique des plats maison : AAMMJJ-N (aperçu, réservé à l'enregistrement)
    const majLot = async function () {
      const z = VF.$('#lot-auto'); if (!z) return;
      if (!f.maison.checked) { z.textContent = ''; return; }
      if (f.lot.value.trim()) { z.textContent = 'Ajout à la fournée ' + f.lot.value.trim(); return; }
      try { const r = await VF.api('GET', '/api/stock/prochain-lot?date=' + encodeURIComponent(f.dFab.value || aujourdhui)); z.textContent = 'Nouvelle fournée, numéro de lot automatique : ' + r.numLot; }
      catch (e) { z.textContent = 'Numéro de lot automatique (AAMMJJ-N)'; }
    };
    ['maison', 'dFab', 'lot'].forEach(function (n) { f[n].addEventListener('change', majLot); f[n].addEventListener('input', majLot); });
    ['maison', 'garde', 'ouvertLe', 'dureeOuv'].forEach(function (n) { f[n].onchange = bascule; f[n].oninput = bascule; });
    // Ouvre les options quand l'emplacement choisi est au frigo ou que l'équipement est une cave
    // Saisie en rafale : on garde l'emplacement du produit précédent
    if (equip && f.emp && VF._dernierEmp && VF._dernierEmp[equip._id] && emps.some(function (x) { return x.id === VF._dernierEmp[equip._id]; })) f.emp.value = VF._dernierEmp[equip._id];
    const zoneChoisie = function () { const m = emps.find(function (x) { return x.id === (f.emp && f.emp.value); }); return m ? m.zone : null; };
    if (equip && (equip.type === 'cave' || zoneChoisie() === 'positif')) VF.$('#opts').open = true;
    if (f.emp && f.emp.onchange !== undefined) f.emp.onchange = function () { if (zoneChoisie() === 'positif') VF.$('#opts').open = true; };
    f.onsubmit = async function (ev) {
      ev.preventDefault();
      const btn = VF.$('button[type=submit]', f); btn.disabled = true;
      try {
        let dateLimite = f.prec.value === 'mois' ? f.dMois.value : f.dJour.value, typeDate = f.typeDate.value;
        const extra = {};
        if (f.maison.checked) {
          if (!f.dFab.value || !f.dureeMaison.value) throw new Error('Plat maison : indique la date de préparation et la durée de conservation.');
          const x = new Date(f.dFab.value + 'T00:00:00Z'); x.setUTCDate(x.getUTCDate() + (+f.dureeMaison.value));
          dateLimite = x.toISOString().slice(0, 10); typeDate = 'DLC'; extra.maisonFait = true; extra.dateFabrication = f.dFab.value;
        } else if (!dateLimite && f.garde.value) { dateLimite = f.garde.value + '-12'; typeDate = 'DDM'; }
        if (f.ouvertLe.value || f.dureeOuv.value) {
          if (!(f.ouvertLe.value && f.dureeOuv.value)) throw new Error('Ouverture : indique la date d\'ouverture ET la durée de conservation après ouverture.');
          extra.ouvertLe = f.ouvertLe.value; extra.dureeApresOuverture = +f.dureeOuv.value;
        }
        if (f.millesime.value || f.appellation.value || f.garde.value) extra.details = { millesime: f.millesime.value || undefined, appellation: f.appellation.value || undefined, gardeJusqua: f.garde.value || undefined };
        if (!dateLimite && !extra.ouvertLe) throw new Error('Renseigne la date.');
        let produitId = prod._id;
        if (!produitId) {
          const p = await VF.api('POST', '/api/produits', { nom: f.nom.value, marque: f.marque.value, codeBarres: code || undefined,
            conditionnement: prod.conditionnement, categorie: prod.categorie, imageUrl: prod.imageUrl, nutriscore: prod.nutriscore, source: source === 'openfoodfacts' ? 'openfoodfacts' : 'manuel' });
          produitId = p._id;
        }
        const parts = [].slice.call(document.querySelectorAll('input.rep')).map(function (x) { return { emp: x.dataset.emp, qte: parseInt(x.value, 10) }; }).filter(function (x) { return x.qte > 0; });
        const poster = function (empId, qte, lot) { return VF.api('POST', '/api/stock', { equipementId: equip ? equip._id : undefined, emplacementId: empId, produitId: produitId, quantite: qte, unite: f.unite.value,
          numLot: lot, typeDate: dateLimite ? typeDate : undefined, dateLimite: dateLimite || undefined, dateCongelation: (equip && equip.type && /congelateur|combo/.test(equip.type)) || !equip ? aujourdhui : undefined,
          prixUnitaire: f.prix.value ? +f.prix.value : undefined, magasin: f.mag.value || undefined, ...extra }); };
        let ligne, lot = f.lot.value || undefined;
        if (equip && parts.length) {
          if (f.unite.value !== 'u') throw new Error('La répartition ne s\'applique qu\'aux unités entières.');
          for (const x of parts) { ligne = await poster(x.emp, x.qte, lot); if (!lot && ligne.numLot) lot = ligne.numLot; }
          ligne.quantite = parts.reduce(function (a, x) { return a + x.qte; }, 0);
        } else ligne = await poster(equip ? f.emp.value : undefined, +f.qte.value, lot);
        VF.toast('Ajouté au stock ✔' + (ligne && ligne.numLot && extra.maisonFait ? ' — lot ' + ligne.numLot : ''));
        if (equip) { VF._dernierEmp = VF._dernierEmp || {}; VF._dernierEmp[equip._id] = parts.length ? parts[parts.length - 1].emp : f.emp.value; }
        const retour = function () { if (equip && f.rafale && f.rafale.checked) VF.ecranAjout(equip); else equip ? VF.ecranEquipement(equip._id) : VF.ecranARanger(); };
        if ((extra.maisonFait || extra.details) && ligne && VF.etiquetteLigne && confirm('Imprimer l\'étiquette maintenant ?')) VF.etiquetteLigne(ligne, equip, retour); else retour();
      } catch (e) { VF.toast(e.message, true); btn.disabled = false; }
    };
  };

  // ---- Sortie de stock
  VF.sortir = async function (id, max, equip, unite) {
    const vrac = unite && unite !== 'u';
    const rep = (vrac || max > 1) ? prompt('Quelle quantité sortir' + (vrac ? ' (en ' + unite + ')' : '') + ' ? (max ' + max + ')', vrac ? String(max) : '1') : '1';
    if (rep === null) return;
    const q = vrac ? parseFloat(String(rep).replace(',', '.')) : parseInt(rep, 10);
    if (!(q > 0 && q <= max) || (!vrac && q < 1)) { VF.toast('Quantité invalide', true); return; }
    try { await VF.api('POST', '/api/stock/' + id + '/consommer', { quantite: q }); VF.toast('Sorti du stock'); equip ? VF.ecranEquipement(equip._id) : VF.ecranARanger(); }
    catch (e) { VF.toast(e.message, true); }
  };

  // ---- Correction de quantité (ex. un paquet de 8 pièces saisi comme « 1 »)
  VF.corriger = async function (id, ligne, retour) {
    const rep = prompt('Quantité exacte en stock pour « ' + ligne.produitNom + ' » (actuellement ' + VF.qteTxt(ligne) + ') ?', String(ligne.quantite));
    if (rep === null) return;
    const q = ligne.unite && ligne.unite !== 'u' ? parseFloat(String(rep).replace(',', '.')) : parseInt(rep, 10);
    if (!(q > 0)) { VF.toast('Quantité invalide', true); return; }
    const corps = { quantite: q };
    if (typeof ligne.prixUnitaire === 'number' && q !== ligne.quantite && confirm('Le prix enregistré (' + ligne.prixUnitaire + ' €) est le prix de la ligne entière ?\nOK = oui : le prix unitaire est recalculé pour ' + q + '.\nAnnuler = on garde ' + ligne.prixUnitaire + ' € par unité.')) corps.prixUnitaire = Math.round(ligne.prixUnitaire * ligne.quantite / q * 1000) / 1000;
    try { await VF.api('POST', '/api/stock/' + id + '/corriger', corps); VF.toast('Quantité corrigée ✔'); retour(); } catch (e) { VF.toast(e.message, true); }
  };

  // ---- Déplacement : autre emplacement, autre équipement, ou autre lieu (ex. Le Moustoir -> Bannalec)
  VF.deplacer = function (id, max, equip) {
    const eq = VF.equips.filter(function (q) { return q.droit !== 'lecture' && (q.emplacements || []).length; });
    const lieu = function (q) { return q.lieu || (VF.lieux && VF.lieux[q.foyerId]) || ''; };
    const nomEq = function (q) { return q.nom + (lieu(q) ? ' (' + lieu(q) + ')' : ''); };
    function emps(i) { return eq[i].emplacements.map(function (e) { return '<option value="' + E(e.id) + '">' + E(e.nom) + '</option>'; }).join(''); }
    const i0 = Math.max(0, eq.findIndex(function (q) { return q._id === equip._id; }));
    VF.ecran('<form class="carte" id="f-dep"><label>Vers l\'équipement<select name="eq">' + eq.map(function (q, i) { return '<option value="' + i + '"' + (i === i0 ? ' selected' : '') + '>' + E(nomEq(q)) + '</option>'; }).join('') + '</select></label>' +
      '<label>Vers l\'emplacement<select name="emp">' + emps(i0) + '</select></label>' +
      '<p class="aide" id="alerte-lieu" hidden>🚗 Changement de lieu : garde la chaîne du froid pendant le trajet (glacière).</p>' +
      (max > 1 ? '<label>Quantité à déplacer (max ' + max + ')<input name="qte" type="number" min="1" max="' + max + '" value="' + max + '"></label>' : '') +
      '<button class="principal" type="submit">Déplacer</button></form>', 'Déplacer', function () { VF.ecranEquipement(equip._id); });
    const f = VF.$('#f-dep');
    f.eq.onchange = function () {
      const q = eq[+f.eq.value]; f.emp.innerHTML = emps(+f.eq.value);
      VF.$('#alerte-lieu').hidden = !(q.foyerId && equip.foyerId && q.foyerId !== equip.foyerId);
    };
    f.onsubmit = async function (ev) {
      ev.preventDefault();
      const cible = eq[+f.eq.value];
      try { await VF.api('POST', '/api/stock/' + id + '/deplacer', { equipementId: cible._id, emplacementId: f.emp.value, quantite: f.qte ? +f.qte.value : max });
        VF.toast('Déplacé ✔' + (cible._id !== equip._id ? ' vers ' + cible.nom : '')); VF.ecranEquipement(equip._id); }
      catch (e) { VF.toast(e.message, true); }
    };
  };

  // ---- Produits à ranger (achetés, pas encore placés)
  VF.ecranARanger = async function () {
    VF.arreterScan(); VF.onglet('aranger'); VF.attente();
    try {
      const r = await Promise.all([VF.api('GET', '/api/stock/a-ranger'), VF.api('GET', '/api/equipements')]);
      const l = r[0]; VF.equips = r[1];
      let h = '<button class="principal gros" id="ajout-ar">＋ Ajouter un produit (sans le ranger)</button>';
      if (l.length > 1) h += '<button id="ranger-tout">📦 Ranger plusieurs produits d\'un coup</button>';
      if (!l.length) h += '<div class="carte"><p>Rien à ranger. 👍</p></div>';
      l.forEach(function (s) {
        const et = VF.etatDate(s);
        h += '<div class="carte"><div class="ligne"><div>' + VF.mini(s) + '<strong>' + E(s.produitNom) + '</strong> × ' + VF.qteTxt(s) +
          '<br>' + VF.pastille(s) + (s.numLot ? ' <span class="aide">lot ' + E(s.numLot) + '</span>' : '') + '</div>' +
          '<div class="actions">' + (s.infoManquante ? '<button data-a="c" data-id="' + E(s._id) + '">Compléter</button>' : '') + '<button data-a="r" data-id="' + E(s._id) + '" data-q="' + E(s.quantite) + '">Ranger</button><button data-a="s" data-id="' + E(s._id) + '" data-q="' + E(s.quantite) + '">Sortir</button><button data-a="k" data-id="' + E(s._id) + '">Corriger</button></div></div></div>';
      });
      VF.ecran(h, 'À ranger (' + l.length + ')');
      VF.$('#ajout-ar').onclick = function () { VF.ecranAjout(null); };
      const rt = VF.$('#ranger-tout'); if (rt) rt.onclick = function () { VF.rangerPlusieurs(l); };
      document.querySelectorAll('.actions button').forEach(function (b) {
        b.onclick = function () { b.dataset.a === 'c' ? VF.completer(b.dataset.id, VF.ecranARanger) : b.dataset.a === 'k' ? VF.corriger(b.dataset.id, l.find(function (x) { return String(x._id) === b.dataset.id; }), VF.ecranARanger) : b.dataset.a === 'r' ? VF.ranger(b.dataset.id, +b.dataset.q) : VF.sortir(b.dataset.id, +b.dataset.q, null); };
      });
    } catch (e) { VF.toast(e.message, true); }
  };

  // Ranger plusieurs produits « À ranger » d'un coup dans le même emplacement (quantité entière de chaque ligne)
  VF.rangerPlusieurs = function (lignes) {
    const eq = VF.equips.filter(function (q) { return q.droit !== 'lecture' && (q.emplacements || []).length; });
    if (!eq.length) { VF.toast('Crée d\'abord un équipement avec au moins un emplacement.', true); return; }
    const emps = function (i) { return eq[i].emplacements.map(function (e) { return '<option value="' + E(e.id) + '">' + E(e.nom) + '</option>'; }).join(''); };
    VF.ecran('<form class="carte" id="f-rp"><h2>Ranger plusieurs produits</h2><label>Équipement<select name="eq">' + eq.map(function (q, i) { return '<option value="' + i + '">' + E(q.nom) + '</option>'; }).join('') + '</select></label>' +
      '<label>Emplacement<select name="emp">' + emps(0) + '</select></label><p class="aide">Coche les produits qui vont à cet endroit :</p>' +
      lignes.map(function (s, i) { return '<label><input type="checkbox" class="rp" value="' + i + '" checked> ' + E(s.produitNom) + ' × ' + VF.qteTxt(s) + '</label>'; }).join('') +
      '<button class="principal gros" type="submit">Ranger la sélection</button></form>', 'Ranger plusieurs produits', VF.ecranARanger);
    const f = VF.$('#f-rp');
    f.eq.onchange = function () { f.emp.innerHTML = emps(+f.eq.value); };
    f.onsubmit = async function (ev) {
      ev.preventDefault();
      const ch = [].slice.call(f.querySelectorAll('.rp:checked')).map(function (c) { return lignes[+c.value]; });
      if (!ch.length) { VF.toast('Coche au moins un produit', true); return; }
      let n = 0;
      try {
        for (const s of ch) { await VF.api('POST', '/api/stock/' + s._id + '/deplacer', { equipementId: eq[+f.eq.value]._id, emplacementId: f.emp.value, quantite: s.quantite }); n++; }
        VF.toast(n + ' produit' + (n > 1 ? 's' : '') + ' rangé' + (n > 1 ? 's' : '') + ' ✔'); VF.ecranARanger();
      } catch (e) { VF.toast((n ? n + ' rangé(s), puis erreur : ' : '') + e.message, true); if (n) VF.ecranARanger(); }
    };
  };

  VF.ranger = function (id, max) {
    const eq = VF.equips.filter(function (q) { return q.droit !== 'lecture' && (q.emplacements || []).length; });
    if (!eq.length) { VF.toast('Crée d\'abord un équipement avec au moins un emplacement.', true); return; }
    function emps(i) { return eq[i].emplacements.map(function (e) { return '<option value="' + E(e.id) + '">' + E(e.nom) + '</option>'; }).join(''); }
    VF.ecran('<form class="carte" id="f-r"><label>Équipement<select name="eq">' + eq.map(function (q, i) { return '<option value="' + i + '">' + E(q.nom) + '</option>'; }).join('') + '</select></label>' +
      '<label>Emplacement<select name="emp">' + emps(0) + '</select></label>' +
      (max > 1 ? '<label>Quantité à ranger (max ' + max + ')<input name="qte" type="number" min="1" max="' + max + '" value="' + max + '"></label>' : '') +
      '<button class="principal" type="submit">Ranger</button></form>', 'Ranger le produit', VF.ecranARanger);
    const f = VF.$('#f-r');
    f.eq.onchange = function () { f.emp.innerHTML = emps(+f.eq.value); };
    f.onsubmit = async function (ev) {
      ev.preventDefault();
      try { await VF.api('POST', '/api/stock/' + id + '/deplacer', { equipementId: eq[+f.eq.value]._id, emplacementId: f.emp.value, quantite: f.qte ? +f.qte.value : max }); VF.toast('Rangé ✔'); VF.ecranARanger(); }
      catch (e) { VF.toast(e.message, true); }
    };
  };

  // ---- Compléter une ligne dont la date manque
  VF.completer = function (id, retour) {
    VF.ecran('<form class="carte" id="f-c"><label>Type de date<select name="typeDate"><option value="DDM">DDM — à consommer de préférence avant</option><option value="DLC">DLC — à consommer jusqu\'au</option></select></label>' +
      '<div class="enligne"><label><input type="radio" name="prec" value="jour" checked> Jour précis</label><label><input type="radio" name="prec" value="mois"> Mois seul</label></div>' +
      '<label>Date<input name="dJour" type="date" required></label><label hidden id="l-m">Mois<input name="dMois" type="month"></label>' +
      '<label>Numéro de lot (facultatif)<input name="lot" maxlength="60"></label>' +
      '<button class="principal" type="submit">Enregistrer la date</button></form>', 'Compléter la date', retour);
    const f = VF.$('#f-c');
    function bas() { const m = f.prec.value === 'mois'; f.dJour.required = !m; f.dJour.parentElement.hidden = m; f.dMois.required = m; VF.$('#l-m').hidden = !m; }
    f.prec.forEach(function (r) { r.onchange = bas; });
    f.onsubmit = async function (ev) {
      ev.preventDefault();
      try {
        const corps = { typeDate: f.typeDate.value, dateLimite: f.prec.value === 'mois' ? f.dMois.value : f.dJour.value };
        if (f.lot.value) corps.numLot = f.lot.value;
        await VF.api('PATCH', '/api/stock/' + id, corps); VF.toast('Date enregistrée ✔'); retour();
      } catch (e) { VF.toast(e.message, true); }
    };
  };

  // ---- Recherche (rappel produit) par numéro de lot, nom ou code-barres
  VF.ecranRecherche = function () {
    VF.arreterScan(); VF.onglet('chercher');
    VF.ecran('<form class="carte" id="f-q"><label>Numéro de lot, nom du produit ou code-barres<input name="q" required minlength="2" maxlength="60" autocomplete="off" placeholder="Ex. P278/26/07"></label>' +
      '<button class="principal" type="submit">Rechercher</button>' +
      '<p class="aide">Utile en cas de rappel de produit : tape le numéro de lot indiqué dans l\'alerte. Les rappels officiels : <a href="https://rappel.conso.gouv.fr" target="_blank" rel="noopener">rappel.conso.gouv.fr</a></p></form><div id="res"></div>', 'Rechercher');
    const f = VF.$('#f-q');
    f.onsubmit = async function (ev) {
      ev.preventDefault();
      const zone = VF.$('#res'); zone.innerHTML = '<p class="attente">Recherche…</p>';
      try {
        const l = await VF.api('GET', '/api/stock/recherche?q=' + encodeURIComponent(f.q.value.trim()));
        if (!l.length) { zone.innerHTML = '<div class="carte"><p>Aucun produit trouvé dans ton stock.</p></div>'; return; }
        zone.innerHTML = '<p class="aide">' + l.length + ' résultat' + (l.length > 1 ? 's' : '') + '</p>' + l.map(function (s) {
          const ou = s.equipementNom ? E(s.equipementNom) + (s.emplacementNom ? ' › ' + E(s.emplacementNom) : '') : 'À ranger (pas encore placé)';
          return '<button class="carte lien" data-id="' + E(s.equipementId || '') + '">' + VF.mini(s) + '<strong>' + E(s.produitNom) + '</strong> × ' + VF.qteTxt(s) +
            '<br>' + VF.pastille(s) + (s.numLot ? ' <span class="aide">lot ' + E(s.numLot) + '</span>' : ' <span class="aide">lot inconnu</span>') +
            '<br><span class="aide">📍 ' + ou + '</span></button>';
        }).join('');
        document.querySelectorAll('#res button.lien').forEach(function (b) { b.onclick = function () { b.dataset.id ? VF.ecranEquipement(b.dataset.id) : VF.ecranARanger(); }; });
      } catch (e) { zone.innerHTML = ''; VF.toast(e.message, true); }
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
        h += '<button class="carte lien" data-id="' + E(s.equipementId || '') + '">' + VF.mini(s) + '<strong>' + E(s.produitNom) + '</strong> × ' + VF.qteTxt(s) +
          '<br>' + (et === 'manquant' ? VF.pastille(s) : '<span class="pastille ' + et + '">' + E(s.typeDate) + ' ' + E(VF.dateTxt(s.dateLimite)) + (et === 'rouge' ? ' — DÉPASSÉE, ne pas consommer' : et === 'orange' ? ' — dépassée (à juger)' : '') + '</span>') +
          '<br><span class="aide">' + E(s.equipementId ? (noms[s.equipementId] || '') : 'À ranger') + '</span></button>';
      });
      VF.ecran(h, 'Alertes');
      document.querySelectorAll('button.lien').forEach(function (b) { b.onclick = function () { b.dataset.id ? VF.ecranEquipement(b.dataset.id) : VF.ecranARanger(); }; });
    } catch (e) { VF.toast(e.message, true); }
  };
})();
