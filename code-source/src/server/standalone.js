'use strict';
// Serveur seul (VPS, vieux PC…) : node src/server/standalone.js
// Variables : PORT (4780), DATA (./palabre-data)
const path = require('path');
const { createServer } = require('./index');
createServer({ dataDir: path.resolve(process.env.DATA || 'palabre-data'), port: Number(process.env.PORT) || 4780, portTries: 0 })
  .then((s) => {
    console.log('Serveur Palabre prêt sur le port ' + s.port);
    const stop = () => s.close().then(() => process.exit(0));
    process.on('SIGINT', stop); process.on('SIGTERM', stop);
  })
  .catch((e) => { console.error('Démarrage impossible :', e.message); process.exit(1); });
