// Démarre l'appli compilée, crée un compte et un serveur, envoie un message. node test/demarrage.js <exécutable>
const { _electron } = require('playwright-core'), fs = require('fs'), os = require('os'), path = require('path');
(async () => {
  const env = { ...process.env, PALABRE_DATA: fs.mkdtempSync(path.join(os.tmpdir(), 'pal-')) };
  const app = await _electron.launch({ executablePath: path.resolve(process.argv[2]), args: ['--no-sandbox', '--password-store=basic'], env, timeout: 90000 }), a = await app.firstWindow({ timeout: 90000 }); a.setDefaultTimeout(45000);
  const errs = []; a.on('pageerror', (e) => errs.push(e.message));
  // Installation neuve : aucun compte présent, on demande d'en créer un, et pas d'outil de test.
  await a.waitForSelector('[data-form=signup]'); const n = await a.evaluate(() => desk.info()); if (n.accounts.length || n.dev) throw new Error('La version publique contient un compte ou un outil de test.');
  await a.fill('[data-form=signup] [name=name]', 'Essai'); await a.fill('[name=password]', 'motdepasse1'); await a.fill('[name=again]', 'motdepasse1'); await a.fill('[name=birth]', '1995-04-12'); await a.click('.b.go');
  await a.click('#rail [data-act=addSpace]'); await a.click('[data-act=mkSpace]'); await a.click('.modal .go'); await a.fill('#box', 'Bonjour'); await a.press('#box', 'Enter'); await a.waitForSelector('.tx:has-text("Bonjour")');
  await a.evaluate(() => settings('serveur')); if (/fenêtre de test/i.test(await a.textContent('.modal'))) throw new Error('Outil de test visible.');
  // Le détecteur d'images embarqué doit fonctionner dans la version compilée : une image banale est acceptée, un faux fichier est refusé.
  const img = await a.evaluate(async () => { const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'); x.fillStyle = '#3f8f7a'; x.fillRect(0, 0, 128, 128); const b = await new Promise((q) => c.toBlob(q)), go = async (f) => { const r = await Net.upload(f); return Net.req('me.update', { avatar: r.id }).then(() => 'ok', (e) => e.message); }; return [await go(new File([b], 'a.png', { type: 'image/png' })), await go(new File(['faux'], 'b.png', { type: 'image/png' }))]; }); if (img[0] !== 'ok' || !/vérifié/.test(img[1])) throw new Error('Détecteur : ' + img.join(' / '));
  // Sur Windows : la liste des fenêtres sert à reconnaître les jeux. Simple information, ne bloque pas la publication.
  if (process.platform === 'win32') { await a.evaluate(() => desk.games({ on: true })); let l = []; for (let i = 0; i < 20 && !l.length; i++) { await a.waitForTimeout(1500); l = await a.evaluate(() => desk.apps()); } console.log(l.length ? 'ok  fenêtres vues pour la détection des jeux : ' + l.length : 'info  aucune fenêtre vue pour la détection des jeux'); }
  if (errs.length) throw new Error(errs.join('\n')); console.log('ok  démarrage, compte, serveur, message (version ' + (await a.evaluate(() => S.info.version)) + ')'); app.process().kill(); process.exit(0);
})().catch((e) => { console.error('ÉCHEC', e.message); process.exit(1); });
