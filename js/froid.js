/* Vigie-fridge — froid.js — © 2026 Jérémy Bizeul / Vigie-lance
   Frigo (froid positif) : ouverture d'un produit (durée après ouverture) et relevés de température (chaîne du froid). */
(function () {
  'use strict';
  const E = VF.esc;

  // Ouvrir un produit : « à consommer sous N jours après ouverture » ; si plusieurs unités, on choisit combien on en ouvre
  VF.ouvrir = async function (id, max, unite, equip, ligne) {
    const vrac = unite && unite !== 'u';
    const duree = prompt('Une fois ouvert, à consommer sous combien de jours ? (voir l\'étiquette, ex. 3)', '3');
    if (duree === null) return;
    const d = parseInt(duree, 10);
    if (!(d >= 1 && d <= 3650)) { VF.toast('Durée invalide', true); return; }
    let q = max;
    if (max > 1 || vrac) {
      const rep = prompt('Quelle quantité ouvres-tu' + (vrac ? ' (en ' + unite + ')' : '') + ' ? (max ' + max + ')', vrac ? String(max) : '1');
      if (rep === null) return;
      q = vrac ? parseFloat(String(rep).replace(',', '.')) : parseInt(rep, 10);
      if (!(q > 0 && q <= max) || (!vrac && q < 1)) { VF.toast('Quantité invalide', true); return; }
    }
    try {
      const r = await VF.api('POST', '/api/stock/' + id + '/ouvrir', { duree: d, quantite: q });
      VF.toast('Ouvert ✔ — à consommer avant le ' + VF.dateTxt(String(r.dateLimiteFin).slice(0, 10)));
      const retour = function () { VF.ecranEquipement(equip._id); };
      if (ligne && VF.etiquetteLigne && confirm('Imprimer l\'étiquette « ouvert le » maintenant ?')) {
        VF.etiquetteLigne(Object.assign({}, ligne, { quantite: q, typeDate: 'DLC', dateLimite: String(r.dateLimiteFin).slice(0, 10), dateLimiteFin: r.dateLimiteFin, ouvertLe: new Date().toISOString() }), equip, retour);
      } else retour();
    } catch (e) { VF.toast(e.message, true); }
  };

  const ZONE_TXT = { negatif: 'congélateur (limite -18 °C)', positif: 'frigo (limite 4 °C)' };

  // Relevé de température d'un équipement
  VF.ecranReleve = async function (q) {
    VF.attente();
    try {
      const zones = [];
      (q.emplacements || []).forEach(function (m) { if (m.zone !== 'sec' && zones.indexOf(m.zone) < 0) zones.push(m.zone); });
      const hist = await VF.api('GET', '/api/releves/equipement/' + q._id);
      let h = '<form class="carte" id="f-rel"><h2>🌡 Nouveau relevé</h2>' +
        (zones.length > 1 ? '<label>Partie<select name="zone">' + zones.map(function (z) { return '<option value="' + z + '">' + E(ZONE_TXT[z]) + '</option>'; }).join('') + '</select></label>'
          : '<input type="hidden" name="zone" value="' + E(zones[0] || 'positif') + '"><p class="aide">' + E(ZONE_TXT[zones[0] || 'positif']) + '</p>') +
        '<label>Température lue (°C)<input name="temp" type="number" step="0.1" min="-60" max="40" required inputmode="decimal" placeholder="Ex. 3.5 ou -19"></label>' +
        '<button class="principal" type="submit">Enregistrer</button></form><div class="carte"><h2>Derniers relevés</h2>';
      if (!hist.length) h += '<p class="aide">Aucun relevé pour l\'instant.</p>';
      hist.slice(0, 10).forEach(function (x) {
        h += '<div class="ligne"><div><strong>' + E(x.tempC) + ' °C</strong> <span class="aide">' + E(ZONE_TXT[x.zone] || x.zone) + '</span><br><span class="aide">' + E(new Date(x.date).toLocaleString('fr-FR')) + '</span></div>' +
          '<span class="pastille ' + (x.etat === 'hors' ? 'rouge' : '') + '">' + (x.etat === 'hors' ? 'Hors norme' : 'OK') + '</span></div>';
      });
      h += '</div>';
      VF.ecran(h, 'Température — ' + q.nom, function () { VF.ecranEquipement(q._id); });
      VF.$('#f-rel').onsubmit = async function (ev) {
        ev.preventDefault();
        try {
          const r = await VF.api('POST', '/api/releves', { equipementId: q._id, zone: ev.target.zone.value, tempC: +ev.target.temp.value });
          VF.toast(r.etat === 'hors' ? '⚠ Hors norme (limite ' + r.seuil + ' °C) : vérifie l\'appareil' : 'Relevé enregistré ✔', r.etat === 'hors');
          VF.ecranReleve(q);
        } catch (e) { VF.toast(e.message, true); }
      };
    } catch (e) { VF.toast(e.message, true); VF.ecranEquipement(q._id); }
  };
})();
