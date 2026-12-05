/* Vigie-fridge — accueil.js — © 2026 Jérémy Bizeul / Vigie-lance
   Tableau de bord : alertes, stock bas, prochaines courses, nutrition, idées de repas, équipements. */
(function () {
  'use strict';
  const E = VF.esc;
  const FAM = { viandes: 'Viandes', poissons: 'Poissons', legumes: 'Légumes', fruits: 'Fruits', feculents: 'Féculents', desserts: 'Desserts / glaces', autres: 'Autres' };

  function barres(map, noms, total, couleur) {
    return Object.keys(noms).filter(function (k) { return map[k]; }).map(function (k) {
      const p = total ? Math.round(map[k] * 100 / total) : 0;
      return '<div class="barre"><span class="b-nom">' + E(noms[k]) + '</span><span class="b-fond"><span class="b-val ' + (couleur ? couleur(k) : '') + '" style="width:' + p + '%"></span></span><span class="b-pct">' + p + '%</span></div>';
    }).join('');
  }

  // Bloc « Rappels de produits » : résultats du contrôle de ton stock sur RappelConso (données officielles)
  VF.htmlRappels = function (r) {
    let h = '<h2>🚨 Rappels de produits</h2>';
    if (r.erreur) h += '<p class="aide">Contrôle incomplet : ' + E(r.erreur) + '.</p>';
    if (!r.resultats.length) {
      if (!r.erreur) h += '<p>Aucun rappel ne correspond à ton stock. ✅</p>';
    } else h += r.resultats.map(function (x) {
      const ou = x.equipementNom ? '📍 ' + E(x.equipementNom) : '📍 À ranger';
      return '<div class="rappel ' + (x.niveau === 'rappel' ? 'rouge' : 'orange') + '"><strong>' + E(x.produitNom) + '</strong> × ' + E(x.quantite) + (x.numLot ? ' <span class="aide">lot ' + E(x.numLot) + '</span>' : '') +
        '<br><span class="pastille ' + (x.niveau === 'rappel' ? 'rouge' : 'orange') + '">' + (x.niveau === 'rappel' ? 'RAPPEL : ne pas consommer' : 'À vérifier') + '</span> <span class="aide">' + E(x.raison) + '</span>' +
        '<br><span class="aide">' + E(x.rappel.motif || '') + (x.rappel.risques ? ' — ' + E(x.rappel.risques) : '') + '</span>' +
        (x.rappel.conduite ? '<br><span class="aide">Conduite à tenir : ' + E(String(x.rappel.conduite).replace(/\|/g, ', ')) + '</span>' : '') +
        '<br><span class="aide">' + ou + '</span> · <a href="' + E(x.rappel.lien) + '" target="_blank" rel="noopener">Fiche officielle</a></div>';
    }).join('');
    h += '<p class="aide">Contrôle fait ' + E(new Date(r.verifieLe).toLocaleString('fr-FR')) + ' sur ' + E(r.produitsControles) + ' produit(s), d\'après RappelConso (DGCCRF). Cette vérification ne remplace pas ta vigilance : en cas de doute, consulte <a href="https://rappel.conso.gouv.fr" target="_blank" rel="noopener">rappel.conso.gouv.fr</a>.</p>';
    return h;
  };

  VF.ecranAccueil = async function () {
    VF.arreterScan(); VF.onglet('accueil'); VF.attente('Chargement du tableau de bord…');
    try {
      const d = await VF.api('GET', '/api/tableau');
      const a = d.alertes; let h = '';

      // 1. Alertes
      const nb = a.depassees + a.bientot + a.manquantes;
      h += '<button class="carte lien" id="c-alertes"><h2>⚠ À surveiller</h2>' + (nb || a.aRanger
        ? '<p>' + (a.depassees ? '<span class="pastille rouge">' + a.depassees + ' date dépassée</span> ' : '') + (a.bientot ? '<span class="pastille bientot">' + a.bientot + ' bientôt (30 j)</span> ' : '') +
          (a.manquantes ? '<span class="pastille manquant">' + a.manquantes + ' date à compléter</span> ' : '') + (a.aRanger ? '<span class="pastille">' + a.aRanger + ' à ranger</span>' : '') + '</p>'
        : '<p>Rien à signaler. 👍</p>') + '</button>';

      // 1 bis. Rappels de produits (chargés ensuite : la requête vers RappelConso peut prendre quelques secondes)
      h += '<div class="carte" id="c-rappels"><h2>🚨 Rappels de produits</h2><p class="aide">Contrôle sur RappelConso en cours…</p></div>';

      // 1 ter. Températures (chaîne du froid)
      const tp = d.temperatures || [];
      if (tp.length) {
        const aucun = tp.every(function (t) { return t.etat === 'aucun'; });
        h += '<div class="carte"><h2>🌡 Températures</h2>' + (aucun ? '<p class="aide">Aucun relevé. Ouvre un congélateur ou un frigo puis « Relever la température » : l\'appli te prévient si c\'est hors norme.</p>'
          : tp.map(function (t) {
            const txt = t.etat === 'aucun' ? 'pas de relevé' : E(t.tempC) + ' °C · ' + E(new Date(t.date).toLocaleDateString('fr-FR')) + (t.etat === 'ancien' ? ' · relevé ancien' : '');
            return '<div class="ligne"><div>' + VF.zoneIcone(t.zone) + '<strong>' + E(t.equipementNom) + '</strong><br><span class="aide">' + txt + ' (limite ' + E(t.seuil) + ' °C)</span></div>' +
              (t.etat === 'hors' ? '<span class="pastille rouge">Hors norme</span>' : t.etat === 'ok' ? '<span class="pastille">OK</span>' : t.etat === 'ancien' ? '<span class="pastille bientot">À refaire</span>' : '') + '</div>';
          }).join('')) + '</div>';
      }

      // 2. Stock bas
      h += '<div class="carte"><h2>📉 Stock bas</h2>';
      if (d.stockBas.length) {
        h += d.stockBas.map(function (b) {
          return '<div class="ligne"><div>' + VF.mini(b) + '<strong>' + E(b.nom) + '</strong><br><span class="aide">' + (b.etat === 'epuise' ? 'Épuisé' : 'Reste ' + E(b.quantite) + ' — environ ' + E(b.joursRestants) + ' j') + '</span></div></div>';
        }).join('');
      } else if (!d.suivis) {
        h += '<p class="aide">L\'appli apprend ton rythme : après quelques sorties de stock par produit (au moins 2), elle estimera quand tu vas manquer de chacun.</p>';
      } else h += '<p>Aucun produit suivi n\'est bas. 👍</p><p class="aide">' + d.suivis + ' produit' + (d.suivis > 1 ? 's' : '') + ' suivi' + (d.suivis > 1 ? 's' : '') + ' (rythme estimé sur ' + d.observationJours + ' jours).</p>';
      h += '</div>';

      // 3. Prochaines courses
      const c = d.courses;
      h += '<div class="carte"><h2>🛒 Prochaines courses</h2>';
      c.manuel.forEach(function (x) {
        h += '<div class="ligne"><label class="coche"><input type="checkbox" data-co="' + E(x._id) + '"' + (x.fait ? ' checked' : '') + '> <span' + (x.fait ? ' class="barre-txt"' : '') + '>' + E(x.nom) + '</span></label><button data-sup="' + E(x._id) + '" aria-label="Retirer">✕</button></div>';
      });
      if (c.suggestions.length) {
        h += '<p class="aide">Suggéré d\'après ton stock bas :</p>' + c.suggestions.map(function (s) {
          return '<div class="ligne"><div><strong>' + E(s.nom) + '</strong> <span class="aide">' + (s.etat === 'epuise' ? '(épuisé)' : '(bientôt vide)') + '</span></div><button data-aj="' + E(s.nom) + '">Ajouter</button></div>';
        }).join('');
      }
      if (!c.manuel.length && !c.suggestions.length) h += '<p class="aide">Liste vide.</p>';
      h += '<form id="f-co" class="enligne"><input name="nom" required maxlength="100" placeholder="Ajouter un article"><button class="principal" type="submit">＋</button></form></div>';

      // 4. Nutrition
      const n = d.nutri, connus = n.A + n.B + n.C + n.D + n.E;
      h += '<div class="carte"><h2>🥗 Nutrition</h2>';
      if (connus) {
        h += '<p class="aide">Nutri-Score de ton stock (' + connus + ' unité' + (connus > 1 ? 's' : '') + ' sur ' + d.totalUnites + ')</p>' +
          barres(n, { A: 'A', B: 'B', C: 'C', D: 'D', E: 'E' }, connus, function (k) { return 'ns-' + k; });
      } else h += '<p class="aide">Nutri-Score : pas encore de données (il s\'enregistre quand tu scannes un produit connu d\'Open Food Facts).</p>';
      if (d.totalUnites) h += '<p class="aide">Équilibre du stock par famille (estimé d\'après le nom des produits)</p>' + barres(d.familles, FAM, d.totalUnites);
      h += '</div>';

      // 5. Idées de repas
      h += '<div class="carte"><h2>🍳 Idées de repas</h2>';
      if (d.idees.length) h += '<p class="aide">À consommer en priorité :</p>' + d.idees.map(function (i) {
        return '<div class="ligne"><div><strong>' + E(i.nom) + '</strong><br><span class="aide">date ' + E(VF.dateTxt(i.date)) + '</span></div><a class="bouton" href="' + E(i.lien) + '" target="_blank" rel="noopener">Recettes</a></div>';
      }).join(''); else h += '<p class="aide">Ajoute des produits avec une date pour avoir des idées.</p>';
      h += '</div>';

      // 6. Accès rapide aux équipements
      h += '<div class="carte"><h2>❄ Équipements</h2>' + (d.equipements.length ? d.equipements.map(function (q) {
        return '<button class="lien-eq" data-id="' + E(q._id) + '">' + E(q.nom) + '</button>';
      }).join('') : '<p class="aide">Aucun équipement.</p>') + '</div>';

      VF.ecran(h, 'Vigie-fridge');
      VF.$('#c-alertes').onclick = VF.ecranAlertes;
      VF.api('GET', '/api/rappels').then(function (r) { const z = VF.$('#c-rappels'); if (z) z.innerHTML = VF.htmlRappels(r); })
        .catch(function () { const z = VF.$('#c-rappels'); if (z) z.innerHTML = '<h2>🚨 Rappels de produits</h2><p class="aide">Contrôle indisponible pour le moment. <a href="https://rappel.conso.gouv.fr" target="_blank" rel="noopener">Voir RappelConso</a></p>'; });
      document.querySelectorAll('.lien-eq').forEach(function (b) { b.onclick = function () { VF.ecranEquipement(b.dataset.id); }; });
      const rafraichir = function (p) { p.then(VF.ecranAccueil).catch(function (e) { VF.toast(e.message, true); }); };
      document.querySelectorAll('[data-co]').forEach(function (b) { b.onchange = function () { rafraichir(VF.api('PATCH', '/api/tableau/courses/' + b.dataset.co, { fait: b.checked })); }; });
      document.querySelectorAll('[data-sup]').forEach(function (b) { b.onclick = function () { rafraichir(VF.api('DELETE', '/api/tableau/courses/' + b.dataset.sup)); }; });
      document.querySelectorAll('[data-aj]').forEach(function (b) { b.onclick = function () { rafraichir(VF.api('POST', '/api/tableau/courses', { nom: b.dataset.aj })); }; });
      VF.$('#f-co').onsubmit = function (ev) { ev.preventDefault(); rafraichir(VF.api('POST', '/api/tableau/courses', { nom: ev.target.nom.value })); };
    } catch (e) { VF.ecran('<div class="carte"><p>' + E(e.message) + '</p><button class="principal" id="re">Réessayer</button></div>'); VF.$('#re').onclick = VF.ecranAccueil; }
  };
})();
