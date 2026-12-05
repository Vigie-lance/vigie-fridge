/* Vigie-fridge — core.js — © 2026 Jérémy Bizeul / Vigie-lance
   Configuration et utilitaires communs. */
window.VF = window.VF || {};
VF.VERSION = '0.0.1';
// Adresse de l'API (service Render) : à renseigner quand elle sera créée.
VF.API_URL = '';
VF.$ = function (sel, root) { return (root || document).querySelector(sel); };
VF.esc = function (s) {
  return String(s).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
  });
};
