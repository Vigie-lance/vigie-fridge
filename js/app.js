/* Vigie-fridge — app.js — © 2026 Jérémy Bizeul / Vigie-lance
   Point d'entrée : barre de navigation et démarrage. */
(function () {
  'use strict';
  VF.onglet = function (nom) {
    document.querySelectorAll('#nav button').forEach(function (b) { b.classList.toggle('actif', b.dataset.o === nom); });
    VF.$('#nav').hidden = !VF.jeton();
    VF.$('#btn-menu').hidden = !VF.jeton();
  };
  VF.demarrer = function () {
    VF.$('#menu').hidden = true;
    if (VF.jeton()) VF.ecranAccueil();
    else { VF.onglet(''); VF.ecranAuth('connexion'); }
  };
  document.addEventListener('DOMContentLoaded', function () {
    VF.$('#nav [data-o=accueil]').onclick = VF.ecranAccueil;
    VF.$('#nav [data-o=equip]').onclick = VF.ecranEquipements;
    VF.$('#nav [data-o=aranger]').onclick = VF.ecranARanger;
    VF.$('#nav [data-o=alertes]').onclick = VF.ecranAlertes;
    VF.$('#nav [data-o=chercher]').onclick = VF.ecranRecherche;
    VF.$('#btn-menu').onclick = function () { const m = VF.$('#menu'); m.hidden = !m.hidden; };
    VF.$('#btn-export').onclick = function () { VF.$('#menu').hidden = true; VF.ecranExport(); };
    VF.$('#btn-foyers').onclick = function () { VF.$('#menu').hidden = true; VF.ecranFoyers(); };
    VF.$('#btn-deco').onclick = VF.deconnexion;
    VF.$('#version').textContent = 'version ' + VF.VERSION;
    VF.demarrer();
    // Installation sur l'écran d'accueil + ouverture sans réseau (service worker minimal)
    if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(function () {});
  });
})();
