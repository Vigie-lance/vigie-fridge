/* Vigie-fridge API — © 2026 Jérémy Bizeul / Vigie-lance */
'use strict';
const { createApp } = require('./src/app');
const { connect } = require('./src/db');

const port = process.env.PORT || 3000;
connect(process.env.MONGODB_URI, process.env.MONGODB_DB || 'vigie_fridge')
  .then(() => {
    createApp().listen(port, () => console.log('[Vigie-fridge API] © 2026 Jérémy Bizeul / Vigie-lance — port ' + port));
  })
  .catch((e) => { console.error('Connexion MongoDB impossible :', e.message); process.exit(1); });
