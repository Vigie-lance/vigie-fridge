/* Vigie-fridge — partage.js — © 2026 Jérémy Bizeul / Vigie-lance
   Partage d'un équipement avec une autre personne (lecture seule ou lecture + modification). Réservé au propriétaire. */
(function () {
  'use strict';
  const E = VF.esc;
  const LIBELLE = { lecture: 'lecture seule', ecriture: 'lecture + modification' };

  VF.ecranPartage = async function (id) {
    VF.attente();
    try {
      const liste = await VF.api('GET', '/api/equipements');
      const q = liste.find(function (x) { return x._id === id; });
      if (!q || q.droit !== 'proprietaire') throw new Error('Seul le propriétaire peut partager cet équipement.');
      let h = '<div class="carte"><h2>👥 Partagé avec</h2>';
      if (!(q.partages || []).length) h += '<p class="aide">Personne pour l\'instant : cet équipement est privé.</p>';
      (q.partages || []).forEach(function (p) {
        h += '<div class="ligne"><div><strong>' + E(p.email) + '</strong><br><span class="aide">' + E(LIBELLE[p.droits] || p.droits) + '</span></div><div class="actions"><button data-ret="' + E(p.userId) + '">Retirer</button></div></div>';
      });
      h += '</div><form class="carte" id="f-part"><h2>Partager avec quelqu\'un</h2>' +
        '<label>Email de son compte<input name="email" type="email" required maxlength="200" autocomplete="off" placeholder="prenom@exemple.fr"></label>' +
        '<label>Droits<select name="droits"><option value="lecture">Lecture seule (voir le contenu)</option><option value="ecriture">Lecture + modification (ajouter, sortir, déplacer)</option></select></label>' +
        '<p class="aide">La personne doit d\'abord créer son compte dans l\'appli avec le code d\'invitation. Elle ne voit que les équipements que tu partages ; tout le reste reste privé. Tu peux retirer l\'accès à tout moment.</p>' +
        '<button class="principal" type="submit">Partager</button></form>';
      VF.ecran(h, 'Partager « ' + q.nom + ' »', function () { VF.ecranEquipement(id); });
      document.querySelectorAll('[data-ret]').forEach(function (b) {
        b.onclick = async function () {
          try { await VF.api('DELETE', '/api/equipements/' + id + '/partages/' + b.dataset.ret); VF.toast('Accès retiré'); VF.ecranPartage(id); }
          catch (e) { VF.toast(e.message, true); }
        };
      });
      VF.$('#f-part').onsubmit = async function (ev) {
        ev.preventDefault();
        try { await VF.api('POST', '/api/equipements/' + id + '/partages', { email: ev.target.email.value, droits: ev.target.droits.value }); VF.toast('Partagé ✔'); VF.ecranPartage(id); }
        catch (e) { VF.toast(e.message, true); }
      };
    } catch (e) { VF.ecran('<div class="carte"><p>' + E(e.message) + '</p></div>', 'Partage', function () { VF.ecranEquipement(id); }); }
  };
})();
