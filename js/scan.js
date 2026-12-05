/* Vigie-fridge — scan.js — © 2026 Jérémy Bizeul / Vigie-lance
   Scan de code-barres par la caméra (bibliothèque html5-qrcode, compatible Safari)
   et recherche Open Food Facts. */
(function () {
  'use strict';
  let scanner = null;

  VF.arreterScan = function () {
    if (scanner) { const s = scanner; scanner = null; s.stop().then(function () { s.clear(); }).catch(function () {}); }
  };

  // Lance la caméra dans l'élément #camera ; appelle onCode(code) au premier code lu.
  VF.lancerScan = function (onCode, onErreur) {
    if (!window.Html5Qrcode) { onErreur('Le module de scan n\'a pas pu se charger (réseau ?). Saisis le code à la main.'); return; }
    VF.arreterScan();
    scanner = new Html5Qrcode('camera');
    scanner.start({ facingMode: 'environment' }, { fps: 10, qrbox: { width: 260, height: 160 } },
      function (texte) { VF.arreterScan(); onCode(texte); }, function () {})
      .catch(function () { scanner = null; onErreur('Caméra inaccessible : autorise-la dans les réglages du navigateur, ou saisis le code à la main.'); });
  };

  // Open Food Facts : renvoie {nom, marque, conditionnement, imageUrl, categorie} ou null
  VF.chercherOFF = async function (code) {
    try {
      const r = await fetch('https://world.openfoodfacts.org/api/v2/product/' + encodeURIComponent(code) +
        '.json?fields=product_name,product_name_fr,brands,quantity,image_front_small_url,categories,nutrition_grades');
      if (!r.ok) return null;
      const j = await r.json();
      if (j.status !== 1 || !j.product) return null;
      const p = j.product;
      const nom = p.product_name_fr || p.product_name;
      if (!nom) return null;
      return { nom: nom, marque: (p.brands || '').split(',')[0].trim(), conditionnement: p.quantity || '',
        imageUrl: p.image_front_small_url || '', categorie: (p.categories || '').split(',')[0].trim(),
        nutriscore: /^[a-e]$/.test(p.nutrition_grades || '') ? p.nutrition_grades.toUpperCase() : '' };
    } catch (e) { return null; }
  };
})();
