/* Vigie-fridge — debug.js — © 2026 Jérémy Bizeul / Vigie-lance */
(function () {
  'use strict';
  console.log('%cVigie-fridge%c © 2026 Jérémy Bizeul / Vigie-lance', 'font-weight:bold;color:#0b5ea8', 'color:inherit');
  window.addEventListener('error', function (e) {
    console.error('[Vigie-fridge] Erreur :', e.message, e.filename + ':' + e.lineno);
  });
  window.addEventListener('unhandledrejection', function (e) {
    console.error('[Vigie-fridge] Promesse rejetée :', e.reason);
  });
})();
