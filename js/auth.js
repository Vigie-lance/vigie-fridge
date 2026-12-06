/* Vigie-fridge — auth.js — © 2026 Jérémy Bizeul / Vigie-lance
   Écran de connexion / création de compte. */
(function () {
  'use strict';
  VF.ecranAuth = function (mode) {
    const inscr = mode === 'inscription';
    VF.ecran(
      '<div class="carte"><div class="onglets">' +
      '<button class="' + (inscr ? '' : 'actif') + '" id="t-co">Connexion</button>' +
      '<button class="' + (inscr ? 'actif' : '') + '" id="t-in">Créer un compte</button></div>' +
      '<form id="f-auth" autocomplete="on">' +
      '<label>Email<input type="email" name="email" required autocomplete="email"></label>' +
      '<label>Mot de passe' + (inscr ? ' (10 caractères minimum)' : '') + '<input type="password" name="mdp" required minlength="' + (inscr ? 10 : 1) + '" autocomplete="' + (inscr ? 'new-password' : 'current-password') + '"></label>' +
      (inscr ? '<label>Code d\'invitation<input type="text" name="code" required autocapitalize="characters"></label>' : '') +
      '<button class="principal" type="submit">' + (inscr ? 'Créer mon compte' : 'Me connecter') + '</button></form>' +
      '<p class="aide">Le serveur gratuit peut mettre jusqu\'à une minute à se réveiller.</p></div>');
    VF.$('#t-co').onclick = function () { VF.ecranAuth('connexion'); };
    VF.$('#t-in').onclick = function () { VF.ecranAuth('inscription'); };
    VF.$('#f-auth').onsubmit = async function (ev) {
      ev.preventDefault();
      const f = ev.target, btn = VF.$('button[type=submit]', f);
      btn.disabled = true; btn.textContent = 'Connexion au serveur…';
      try {
        const r = inscr
          ? await VF.api('POST', '/api/auth/register', { email: f.email.value, password: f.mdp.value, inviteCode: f.code.value.trim() })
          : await VF.api('POST', '/api/auth/login', { email: f.email.value, password: f.mdp.value });
        VF.setJeton(r.token); VF.email = r.email;
        VF.ecranEquipements();
      } catch (e) {
        VF.toast(e.message, true); btn.disabled = false; btn.textContent = inscr ? 'Créer mon compte' : 'Me connecter';
      }
    };
  };
  VF.deconnexion = function () {
    if (VF.fileHorsLigne && VF.fileHorsLigne().length && !confirm('Des sorties faites hors ligne ne sont pas encore envoyées. Se déconnecter les efface. Continuer ?')) return;
    VF.setJeton(null); if (VF.viderHorsLigne) VF.viderHorsLigne(true); VF.ecranAuth('connexion'); VF.$('#menu').hidden = true; };
})();
