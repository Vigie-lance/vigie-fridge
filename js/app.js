/* Vigie-fridge — app.js — © 2026 Jérémy Bizeul / Vigie-lance
   Point d'entrée : démarre l'appli. */
(function () {
  'use strict';
  document.addEventListener('DOMContentLoaded', function () {
    VF.$('#app').innerHTML =
      '<div class="carte"><strong>Vigie-fridge</strong> — version ' + VF.esc(VF.VERSION) +
      '<p>Application en construction.</p></div>';
  });
})();
