/* Vigie-fridge — equipements.js — © 2026 Jérémy Bizeul / Vigie-lance
   Liste des équipements, création, emplacements, contenu. */
(function () {
  'use strict';
  const E = VF.esc;
  VF.equips = [];

  VF.ecranEquipements = async function () {
    VF.arreterScan(); VF.onglet('equip'); VF.attente('Connexion au serveur…');
    try {
      const r = await Promise.all([VF.api('GET', '/api/equipements'), VF.api('GET', '/api/stock/bientot?jours=30'), VF.api('GET', '/api/foyers')]);
      VF.equips = r[0]; const alertes = r[1]; const lieux = VF.lieux = {}; r[2].forEach(function (f) { lieux[f._id] = f.lieu; });
      let h = '';
      if (alertes.length) h += '<div class="bandeau" id="go-alertes">⚠ ' + alertes.length + ' produit' + (alertes.length > 1 ? 's' : '') + ' à surveiller (date proche ou dépassée) →</div>';
      if (!VF.equips.length) h += '<div class="carte"><p>Aucun équipement pour l\'instant. Crée ton premier congélateur ou cellier.</p></div>';
      let dernier = null;
      VF.equips.slice().sort(function (a, b) { return (a.lieu || lieux[a.foyerId] || 'zz').localeCompare(b.lieu || lieux[b.foyerId] || 'zz', 'fr'); }).forEach(function (q) {
        const lieu = q.lieu || lieux[q.foyerId] || 'Sans lieu';
        if (lieu !== dernier) { h += '<h2 class="lieu">📍 ' + E(lieu) + '</h2>'; dernier = lieu; }
        h += '<button class="carte lien" data-id="' + E(q._id) + '"><strong>' + E(q.nom) + '</strong><br><span class="aide">' + E(VF.TYPES[q.type] || q.type) +
          ' · ' + (q.emplacements || []).length + ' emplacement(s)' + (q.droit !== 'proprietaire' ? ' · partagé (' + E(q.droit) + ')' : '') + '</span></button>';
      });
      h += '<div class="carte"><h2>Nouvel équipement</h2><form id="f-eq"><label>Nom<input name="nom" required maxlength="80" placeholder="Ex. Congélateur bac Bannalec"></label>' +
        '<label>Type<select name="type">' + Object.keys(VF.TYPES).map(function (k) { return '<option value="' + k + '">' + E(VF.TYPES[k]) + '</option>'; }).join('') + '</select></label>' +
        '<label>Lieu<select name="foyer"><option value="">Sans lieu</option>' + r[2].map(function (f) { return '<option value="' + E(f._id) + '">' + E(f.lieu) + '</option>'; }).join('') + '</select></label>' +
        '<button class="principal" type="submit">Créer</button></form></div>';
      VF.ecran(h, 'Mes équipements');
      document.querySelectorAll('button.lien').forEach(function (b) { b.onclick = function () { VF.ecranEquipement(b.dataset.id); }; });
      const ga = VF.$('#go-alertes'); if (ga) ga.onclick = VF.ecranAlertes;
      VF.$('#f-eq').onsubmit = async function (ev) {
        ev.preventDefault();
        try { const n = await VF.api('POST', '/api/equipements', { nom: ev.target.nom.value, type: ev.target.type.value, foyerId: ev.target.foyer.value || undefined }); VF.toast('Équipement créé'); VF.ecranEquipement(n._id); }
        catch (e) { VF.toast(e.message, true); }
      };
    } catch (e) { VF.ecran('<div class="carte"><p>' + E(e.message) + '</p><button class="principal" id="re">Réessayer</button></div>'); VF.$('#re').onclick = VF.ecranEquipements; }
  };

  VF.ecranEquipement = async function (id) {
    VF.arreterScan(); VF.onglet('equip'); VF.attente();
    try {
      const r = await Promise.all([VF.api('GET', '/api/equipements'), VF.api('GET', '/api/stock/equipement/' + id)]);
      VF.equips = r[0];
      const q = VF.equips.find(function (x) { return x._id === id; });
      if (!q) throw new Error('Équipement introuvable');
      const stock = r[1], peutEcrire = q.droit !== 'lecture';
      // Rotation premier entré / premier sorti : quand un même produit a plusieurs lignes, la plus proche de sa date (puis la plus ancienne) est à sortir en premier
      const cle = function (s) { return (s.dateLimiteFin ? String(s.dateLimiteFin).slice(0, 10) : '9999-12-31') + '|' + (s.creeLe ? String(s.creeLe) : ''); };
      const parProduit = {}; stock.forEach(function (s) { (parProduit[s.produitId] = parProduit[s.produitId] || []).push(s); });
      const premiers = {};
      Object.keys(parProduit).forEach(function (k) { const l = parProduit[k]; if (l.length > 1) premiers[l.slice().sort(function (a, b) { return cle(a) < cle(b) ? -1 : 1; })[0]._id] = true; });
      let h = '';
      if (peutEcrire) h += '<button class="principal gros" id="ajout">＋ Ajouter un produit</button>';
      if (peutEcrire && (q.emplacements || []).some(function (m) { return m.zone !== 'sec'; })) h += '<button id="releve">🌡 Relever la température</button>';
      if (q.droit === 'proprietaire') h += '<button id="partager">👥 Partager cet équipement' + ((q.partages || []).length ? ' (' + q.partages.length + ')' : '') + '</button>';
      const emps = (q.emplacements || []).slice();
      const sans = stock.filter(function (s) { return !emps.some(function (e) { return e.id === s.emplacementId; }); });
      if (sans.length) emps.push({ id: '?', nom: 'Sans emplacement' });
      if (!emps.length) h += '<div class="carte"><p>Ajoute d\'abord un emplacement (tiroir, séparation…).</p></div>';
      emps.forEach(function (e) {
        const lignes = stock.filter(function (s) { return e.id === '?' ? sans.indexOf(s) >= 0 : s.emplacementId === e.id; }).sort(function (a, b) { return cle(a) < cle(b) ? -1 : cle(a) > cle(b) ? 1 : 0; });
        h += '<div class="carte"><h2>' + VF.zoneIcone(e.zone) + E(e.nom) + ' <span class="aide">(' + lignes.length + ')</span></h2>';
        if (!lignes.length) h += '<p class="aide">Vide</p>';
        lignes.forEach(function (s) {
          const et = VF.etatDate(s);
          h += '<div class="ligne"><div>' + VF.mini(s) + '<strong>' + E(s.produitNom) + '</strong> × ' + VF.qteTxt(s) +
            '<br>' + VF.pastille(s) + (premiers[s._id] ? ' <span class="pastille bientot">⬆ à sortir en premier</span>' : '') + (s.numLot ? ' <span class="aide">lot ' + E(s.numLot) + '</span>' : '') + VF.detailsTxt(s) + '</div>' +
            (peutEcrire ? '<div class="actions">' + (s.infoManquante ? '<button data-a="comp" data-id="' + E(s._id) + '">Compléter</button>' : '') + (!s.ouvertLe && e.zone !== 'negatif' ? '<button data-a="ouv" data-id="' + E(s._id) + '" data-q="' + E(s.quantite) + '" data-u="' + E(s.unite || 'u') + '">Ouvrir</button>' : '') + '<button data-a="k" data-id="' + E(s._id) + '">Corriger</button><button data-a="etq" data-id="' + E(s._id) + '">🏷</button><button data-a="conso" data-id="' + E(s._id) + '" data-q="' + E(s.quantite) + '" data-u="' + E(s.unite || 'u') + '">Sortir</button><button data-a="dep" data-id="' + E(s._id) + '" data-q="' + E(s.quantite) + '">Déplacer</button></div>' : '') + '</div>';
        });
        h += '</div>';
      });
      if (peutEcrire) h += '<div class="carte"><h2>Nouvel emplacement</h2><form id="f-emp" class="enligne"><input name="nom" required maxlength="60" placeholder="Ex. Tiroir du haut, étagère 2"><select name="zone"><option value="negatif">❄ Négatif</option><option value="positif">🧊 Positif</option><option value="sec">📦 Sec</option></select><button class="principal" type="submit">Ajouter</button></form></div>';
      VF.ecran(h, q.nom, VF.ecranEquipements);
      if (peutEcrire) VF.$('#ajout').onclick = function () { VF.ecranAjout(q); };
      const br = VF.$('#releve'); if (br) br.onclick = function () { VF.ecranReleve(q); };
      const bp = VF.$('#partager'); if (bp) bp.onclick = function () { VF.ecranPartage(q._id); };
      const fe = VF.$('#f-emp');
      if (fe) fe.onsubmit = async function (ev) { ev.preventDefault(); try { await VF.api('POST', '/api/equipements/' + id + '/emplacements', { nom: ev.target.nom.value, zone: ev.target.zone.value }); VF.ecranEquipement(id); } catch (e) { VF.toast(e.message, true); } };
      document.querySelectorAll('.actions button').forEach(function (b) {
        b.onclick = function () { b.dataset.a === 'comp' ? VF.completer(b.dataset.id, function () { VF.ecranEquipement(q._id); }) : b.dataset.a === 'ouv' ? VF.ouvrir(b.dataset.id, +b.dataset.q, b.dataset.u, q, stock.find(function (x) { return String(x._id) === b.dataset.id; })) : b.dataset.a === 'k' ? VF.corriger(b.dataset.id, stock.find(function (x) { return String(x._id) === b.dataset.id; }), function () { VF.ecranEquipement(q._id); }) : b.dataset.a === 'etq' ? VF.etiquetteLigne(stock.find(function (x) { return String(x._id) === b.dataset.id; }), q, function () { VF.ecranEquipement(q._id); }) : b.dataset.a === 'conso' ? VF.sortir(b.dataset.id, +b.dataset.q, q, b.dataset.u) : VF.deplacer(b.dataset.id, +b.dataset.q, q); };
      });
    } catch (e) { VF.toast(e.message, true); VF.ecranEquipements(); }
  };
})();
