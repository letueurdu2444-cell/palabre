// Vérifie la mise à jour contre un faux serveur : trouvée, téléchargée, contrôlée ; fichier falsifié refusé. xvfb-run electron --no-sandbox test/maj.js
const { app } = require('electron'), http = require('http'), crypto = require('crypto'), fs = require('fs'), assert = require('assert'), path = require('path'), { NsisUpdater } = require('electron-updater');
app.setPath('userData', fs.mkdtempSync('/tmp/maj-')); process.env.XDG_CACHE_HOME = app.getPath('userData');
const good = crypto.randomBytes(300000), run = (version, body, port) => new Promise((ok) => {
  const sha = crypto.createHash('sha512').update(good).digest('base64');
  const s = http.createServer((q, r) => { if (/^\/latest(-linux)?\.yml/.test(q.url)) return r.end(`version: ${version}\nfiles:\n  - url: Palabre-Installation.exe\n    sha512: ${sha}\n    size: ${good.length}\npath: Palabre-Installation.exe\nreleaseNotes: '<ul><li>Un &amp; deux</li><li>Trois</li></ul>'\nsha512: ${sha}\nreleaseDate: '2026-12-27T00:00:00.000Z'\n`); if (q.url.startsWith('/Palabre-Installation.exe') && !q.url.includes('blockmap')) return r.end(body); r.writeHead(404).end(); }).listen(port, () => {
    const u = new NsisUpdater({ provider: 'generic', url: `http://127.0.0.1:${port}` }); u.forceDevUpdateConfig = true; u.disableDifferentialDownload = true; fs.writeFileSync(path.join(app.getPath('userData'), 'u.yml'), `provider: generic\nurl: http://127.0.0.1:${port}\nupdaterCacheDirName: palabre-${port}\n`); u.updateConfigPath = path.join(app.getPath('userData'), 'u.yml');
    const steps = []; require('../src/updates')(u, (st) => { if (steps.at(-1) !== st.step) steps.push(st.step); if (['ready', 'latest', 'error'].includes(st.step)) { s.close(); u.autoInstallOnAppQuit = false; ok(Object.assign(steps, { notes: st.notes })); } }, { first: 10 });
  });
});
app.whenReady().then(async () => {
  const a = await run('99.0.0', good, 5101); assert.equal(a.at(-1), 'ready', a.join()); assert.deepEqual(a.notes, ['Un & deux', 'Trois']); const b = await run('0.0.1', good, 5102); assert.equal(b.at(-1), 'latest', b.join()); const bad = Buffer.from(good); bad[5] ^= 1; const c = await run('99.0.0', bad, 5103); assert.equal(c.at(-1), 'error', c.join());
  console.log('ok  mise à jour trouvée et téléchargée ; ancienne ignorée ; fichier falsifié refusé'); app.exit(0);
}).catch((e) => { console.error(e); app.exit(1); });
