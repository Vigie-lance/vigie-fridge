/* Vigie-fridge API — db.js — © 2026 Jérémy Bizeul / Vigie-lance */
'use strict';
const { MongoClient } = require('mongodb');
let client, db;

async function connect(uri, name) {
  if (!uri) throw new Error('MONGODB_URI manquant');
  client = new MongoClient(uri);
  await client.connect();
  db = client.db(name);
  await db.collection('users').createIndex({ email: 1 }, { unique: true });
  await db.collection('produits').createIndex({ codeBarres: 1 });
  await db.collection('stock').createIndex({ equipementId: 1 });
  await db.collection('stock').createIndex({ dateLimiteFin: 1 });
  await db.collection('mouvements').createIndex({ equipementId: 1, date: -1 });
  return db;
}
const col = (n) => db.collection(n);
async function close() { if (client) await client.close(); }
module.exports = { connect, col, close };
