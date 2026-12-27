// Démarre l'appli compilée, crée un compte et un serveur, envoie un message. node test/demarrage.js <exécutable>
const { _electron } = require('playwright-core'), fs = require('fs'), os = require('os'), path = require('path');
(async () => {
  const env = { ...process.env, PALABRE_DATA: fs.mkdtempSync(path.join(os.tmpdir(), 'pal-')) };
  const app = await _electron.launch({ executablePath: path.resolve(process.argv[2]), args: ['--no-sandbox', '--password-store=basic'], env, timeout: 90000 }), a = await app.firstWindow({ timeout: 90000 }); a.setDefaultTimeout(45000);
  const errs = []; a.on('pageerror', (e) => errs.push(e.message));
  // Installation neuve : aucun compte présent, on demande d'en créer un, et pas d'outil de test.
  await a.waitForSelector('[data-form=signup]'); const n = await a.evaluate(() => desk.info()); if (n.accounts.length || n.dev) throw new Error('La version publique contient un compte ou un outil de test.');
  await a.fill('[data-form=signup] [name=name]', 'Essai'); await a.fill('[name=password]', 'motdepasse1'); await a.fill('[name=again]', 'motdepasse1'); await a.click('.b.go');
  await a.click('#rail [data-act=addSpace]'); await a.click('[data-act=mkSpace]'); await a.click('.modal .go'); await a.fill('#box', 'Bonjour'); await a.press('#box', 'Enter'); await a.waitForSelector('.tx:has-text("Bonjour")');
  await a.evaluate(() => settings('serveur')); if (/fenêtre de test/i.test(await a.textContent('.modal'))) throw new Error('Outil de test visible.');
  // Sur Windows : la liste des fenêtres sert à reconnaître les jeux. Simple information, ne bloque pas la publication.
  if (process.platform === 'win32') { await a.evaluate(() => desk.games({ on: true })); let l = []; for (let i = 0; i < 20 && !l.length; i++) { await a.waitForTimeout(1500); l = await a.evaluate(() => desk.apps()); } console.log(l.length ? 'ok  fenêtres vues pour la détection des jeux : ' + l.length : 'info  aucune fenêtre vue pour la détection des jeux'); }
  if (errs.length) throw new Error(errs.join('\n')); console.log('ok  démarrage, compte, serveur, message (version ' + (await a.evaluate(() => S.info.version)) + ')'); app.process().kill(); process.exit(0);
})().catch((e) => { console.error('ÉCHEC', e.message); process.exit(1); });
