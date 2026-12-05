/* Vigie-fridge — foyers.js — © 2026 Jérémy Bizeul / Vigie-lance
   Lieux (foyers) et leurs membres anonymes : sexe + année de naissance, jamais de prénom.
   Sert plus tard à estimer les besoins nutritionnels du foyer. */
(function () {
  'use strict';
  const E = VF.esc;

  VF.ecranFoyers = async function () {
    VF.arreterScan(); VF.onglet(''); VF.attente();
    try {
      const foyers = await VF.api('GET', '/api/foyers');
      const an = new Date().getFullYear();
      let h = '<p class="aide">Un foyer = un lieu (ex. Le Moustoir). Les personnes sont anonymes : sexe et année de naissance seulement, sans prénom.</p>';
      foyers.forEach(function (f) {
        h += '<div class="carte"><h2>📍 ' + E(f.lieu) + ' <span class="aide">(' + (f.membres || []).length + ' pers.)</span></h2>';
        (f.membres || []).forEach(function (m, i) {
          h += '<div class="ligne"><div>' + (m.sexe === 'F' ? 'Femme' : 'Homme') + ' · née/né en ' + E(m.anneeNaissance) + ' <span class="aide">(' + E(an - m.anneeNaissance) + ' ans)</span></div><div class="actions"><button data-f="' + E(f._id) + '" data-i="' + i + '">Retirer</button></div></div>';
        });
        h += '<form class="enligne" data-ajout="' + E(f._id) + '"><select name="sexe"><option value="F">Femme</option><option value="M">Homme</option></select>' +
          '<input name="annee" type="number" required min="1900" max="' + an + '" inputmode="numeric" placeholder="Année de naissance"><button class="principal" type="submit">＋</button></form>' +
          '<div class="ligne"><span class="aide">Aucun équipement ? </span><button data-sup="' + E(f._id) + '">Supprimer ce lieu</button></div></div>';
      });
      h += '<form class="carte" id="f-lieu"><h2>Nouveau lieu</h2><label>Nom du lieu<input name="lieu" required maxlength="80" placeholder="Ex. Bédoin"></label><button class="principal" type="submit">Créer</button></form>';
      VF.ecran(h, 'Foyers et personnes', VF.ecranAccueil);
      const maj = function (id, membres) { return VF.api('PATCH', '/api/foyers/' + id, { membres: membres }).then(VF.ecranFoyers).catch(function (e) { VF.toast(e.message, true); }); };
      const trouver = function (id) { return foyers.find(function (x) { return x._id === id; }); };
      document.querySelectorAll('[data-f]').forEach(function (b) {
        b.onclick = function () { const f = trouver(b.dataset.f); const m = f.membres.slice(); m.splice(+b.dataset.i, 1); maj(f._id, m); };
      });
      document.querySelectorAll('form[data-ajout]').forEach(function (fm) {
        fm.onsubmit = function (ev) { ev.preventDefault(); const f = trouver(fm.dataset.ajout); maj(f._id, (f.membres || []).concat([{ sexe: fm.sexe.value, anneeNaissance: +fm.annee.value }])); };
      });
      document.querySelectorAll('[data-sup]').forEach(function (b) {
        b.onclick = function () { VF.api('DELETE', '/api/foyers/' + b.dataset.sup).then(function () { VF.toast('Lieu supprimé'); VF.ecranFoyers(); }).catch(function (e) { VF.toast(e.message, true); }); };
      });
      VF.$('#f-lieu').onsubmit = function (ev) {
        ev.preventDefault();
        VF.api('POST', '/api/foyers', { lieu: ev.target.lieu.value }).then(function () { VF.toast('Lieu créé'); VF.ecranFoyers(); }).catch(function (e) { VF.toast(e.message, true); });
      };
    } catch (e) { VF.ecran('<div class="carte"><p>' + E(e.message) + '</p></div>', 'Foyers', VF.ecranAccueil); }
  };
})();
