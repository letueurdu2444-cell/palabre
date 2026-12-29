'use strict';
const { app, net, BrowserWindow, ipcMain, Tray, Menu, shell, session, desktopCapturer, Notification, nativeImage, dialog, screen } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const { createServer } = require('./server');
const lan = require('./lan');
let accounts = null;
let updates = null, updater = null;
const games = require('./games'), images = require('./guard/images');
const TEST = !app.isPackaged && !!process.env.PALABRE_DATA, SITE = require('../package.json').homepage;
const club = require('./club'); let clubCfg = club.clean({}), readClub = () => {}, readNet = () => {}, syncNow = async () => {}, clubAt = 0, makers = null;
let stopGames = null, gameNow = '', gamePref = { on: false, extra: [], hide: [] }, openApps = [];

if (process.env.PALABRE_DATA) app.setPath('userData', process.env.PALABRE_DATA);
app.setAppUserModelId('app.palabre.desktop');
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
app.commandLine.appendSwitch('disable-features', 'WebRtcHideLocalIpsWithMdns');
app.commandLine.appendSwitch('disable-renderer-backgrounding');

let win = null, second = null, tray = null, hosted = null, hosting = null, quitting = false;
const ICON = path.join(__dirname, 'ui', 'icon.png');
const PAGE = path.join(__dirname, 'ui', 'index.html');
const picks = new Map(); // webContents.id -> source choisie

const prefFile = () => path.join(app.getPath('userData'), 'palabre.json');
let prefs = { net: true, port: 4780, tray: true, told: false };
const loadPrefs = () => { try { Object.assign(prefs, JSON.parse(fs.readFileSync(prefFile(), 'utf8'))); } catch { /* premier lancement */ } };
const savePrefs = () => { fs.mkdirSync(app.getPath('userData'), { recursive: true }); fs.writeFileSync(prefFile(), JSON.stringify(prefs, null, 2)); };
const dataDir = () => path.join(app.getPath('userData'), 'serveur');

function addresses() {
  const out = [];
  for (const [name, list] of Object.entries(os.networkInterfaces()))
    for (const a of list || []) if (a.family === 'IPv4' && !a.internal && !a.address.startsWith('169.254.')) out.push({ name, address: a.address });
  const score = (a) => (/virtual|vethernet|vmware|docker|wsl|hyper|vbox/i.test(a.name) ? 10 : 0) + (a.address.startsWith('192.168.') ? 0 : a.address.startsWith('10.') ? 1 : 2);
  return out.sort((a, b) => score(a) - score(b));
}
const slotOf = (w) => (w === second ? 'test' : 'principal');
const REPO = (([, u, r]) => `https://github.com/${u}/${r}`)(/^https:\/\/([^.]+)\.github\.io\/([^/]+)/.exec(SITE));
const info = () => ({ site: SITE, repo: REPO, dev: !app.isPackaged, store: !!process.windowsStore, update: updates ? updates.state() : { can: false }, localKey: hosted?.localKey || null, accounts: accounts.list(), version: app.getVersion(), platform: process.platform, hosting: !!hosted, port: hosted?.port || null, addresses: addresses(), tray: prefs.tray, login: app.getLoginItemSettings().openAtLogin });

function startHost() {
  if (hosted) return Promise.resolve(hosted);
  if (!hosting) hosting = createServer({ dataDir: dataDir(), port: prefs.port, scan: (b, t) => images.scan(b, t, TEST), gap: TEST ? 1200 : undefined }).then((s) => { hosted = s; return s; }).finally(() => { hosting = null; });
  return hosting;
}

function miniPlace(w) {
  const c = w.miniCfg || {}, a = screen.getDisplayMatching(w.getBounds()).workArea, [W, H] = { petite: [230, 170], grande: [500, 350] }[c.size] || [340, 245], o = prefs.mini;
  if (c.pos === 'libre' && o && screen.getAllDisplays().some((d) => o.x + o.width > d.workArea.x + 40 && o.x < d.workArea.x + d.workArea.width - 40 && o.y >= d.workArea.y - 10 && o.y < d.workArea.y + d.workArea.height - 40)) return { x: o.x, y: o.y, width: o.width, height: o.height };
  const p = c.pos || 'bd'; return { width: W, height: H, x: p.endsWith('g') ? a.x + 16 : a.x + a.width - W - 16, y: p.startsWith('h') ? a.y + 16 : a.y + a.height - H - 16 };
}
function makeWindow(partition) {
  const w = new BrowserWindow({
    width: 1280, height: 800, minWidth: 940, minHeight: 600, show: false, title: 'Palabre', icon: ICON,
    backgroundColor: '#10201f', titleBarStyle: 'hidden', titleBarOverlay: { color: '#0b1716', symbolColor: '#dfe9e4', height: 45 },
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, nodeIntegration: false, webviewTag: true, partition, backgroundThrottling: false, spellcheck: true },
  });
  const ses = w.webContents.session;
  try { ses.setSpellCheckerLanguages(['fr']); } catch { /* indisponible */ }
  const ALLOWED = ['media', 'notifications', 'display-capture', 'fullscreen', 'clipboard-sanitized-write', 'speaker-selection'];
  ses.setPermissionRequestHandler((_wc, perm, cb) => cb(ALLOWED.includes(perm)));
  ses.setPermissionCheckHandler((_wc, perm) => ALLOWED.includes(perm));
  ses.setDisplayMediaRequestHandler((_req, cb) => {
    const src = picks.get(w.webContents.id); picks.delete(w.webContents.id);
    if (src) cb(src.audio && process.platform === 'win32' ? { video: src.source, audio: 'loopback' } : { video: src.source }); else cb({});
  });
  /* Mini-fenêtre de la caméra : une page vide, dessinée par Palabre lui-même. Rien d'autre ne peut s'y ouvrir. */
  const tell = (x) => { if (!w.isDestroyed()) w.webContents.send('etat', x); }; w.on('minimize', () => tell({ min: true })); w.on('hide', () => tell({ min: true })); w.on('restore', () => tell({ min: false })); w.on('show', () => tell({ min: false })); w.on('blur', () => tell({ focus: false })); w.on('focus', () => tell({ focus: true, min: false }));
  w.webContents.on('did-create-window', (m) => { w.mini = m; m.webContents.setWindowOpenHandler(() => ({ action: 'deny' })); m.webContents.on('will-navigate', (e) => e.preventDefault()); m.setMenu?.(null); const c = w.miniCfg || {}; if (c.top !== false) m.setAlwaysOnTop(true, 'screen-saver'); m.setOpacity(Math.max(0.3, (c.op ?? 100) / 100)); m.showInactive(); const keep = () => { if (!m.isDestroyed()) { prefs.mini = m.getBounds(); savePrefs(); } }; let t = 0; for (const e of ['move', 'resize']) m.on(e, () => { clearTimeout(t); t = setTimeout(keep, 400); }); m.on('closed', () => { clearTimeout(t); if (w.mini === m) w.mini = null; }); });
  w.on('closed', () => { if (w.mini && !w.mini.isDestroyed()) w.mini.destroy(); });
  w.webContents.setWindowOpenHandler(({ url, frameName }) => { if (url === 'about:blank' && frameName === 'palabre-mini' && !w.mini) return { action: 'allow', overrideBrowserWindowOptions: { ...miniPlace(w), minWidth: 150, minHeight: 110, frame: false, titleBarStyle: 'default', titleBarOverlay: false, show: false, skipTaskbar: true, minimizable: false, maximizable: false, fullscreenable: false, resizable: true, backgroundColor: '#0b1716', title: 'Palabre', icon: ICON } }; if (/^https?:\/\//i.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  w.webContents.on('will-navigate', (e) => e.preventDefault());
  w.webContents.on('context-menu', (_e, p) => {
    const items = [];
    for (const s of p.dictionarySuggestions || []) items.push({ label: s, click: () => w.webContents.replaceMisspelling(s) });
    if (items.length) items.push({ type: 'separator' });
    if (p.isEditable) items.push({ role: 'cut', label: 'Couper' }, { role: 'copy', label: 'Copier' }, { role: 'paste', label: 'Coller' });
    if (items.length) Menu.buildFromTemplate(items).popup({ window: w });
  });
  w.once('ready-to-show', () => w.show());
  w.on('focus', () => updates?.check(true));
  w.loadFile(PAGE);
  return w;
}
function openMain() {
  if (win) { if (win.isMinimized()) win.restore(); win.show(); win.focus(); return; }
  win = makeWindow('persist:principal');
  win.on('close', (e) => {
    if (quitting || !prefs.tray || !tray) return;
    e.preventDefault(); win.hide();
    if (!prefs.told) { prefs.told = true; savePrefs(); new Notification({ title: 'Palabre reste ouvert', body: "L'appli continue près de l'horloge. Clic droit sur l'icône pour la quitter.", icon: ICON }).show(); }
  });
  win.on('closed', () => { win = null; images.close(); if (!quitting) app.quit(); });
}
function openSecond() {
  if (second) return second.focus();
  second = makeWindow('persist:test');
  second.on('closed', () => { second = null; });
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', openMain);
  app.whenReady().then(async () => {
    loadPrefs(); require('./web')((t) => { for (const w of [win, second]) w?.webContents.send('say', t); }); accounts = require('./accounts')(path.join(app.getPath('userData'), 'comptes')); Menu.setApplicationMenu(null);
    try {
      tray = new Tray(nativeImage.createFromPath(ICON).resize({ width: 16, height: 16 }));
      tray.setToolTip('Palabre');
      tray.setContextMenu(Menu.buildFromTemplate([
        { label: 'Ouvrir Palabre', click: openMain },
        // Outil de développement : absent de la version installée.
        ...(app.isPackaged ? [] : [{ label: 'Fenêtre de test (2e compte)', click: openSecond }]),
        { type: 'separator' },
        { label: 'Quitter', click: () => app.quit() },
      ]));
      tray.on('click', openMain);
    } catch { tray = null; }
    await startHost().catch((e) => console.error(e));
    lan.answer(() => { const l = hosted?.publicSpaces(); return l?.length ? { id: hosted.id, port: hosted.port, spaces: l } : null; });
    openMain();
    // Liste commune tenue par l'auteur de Palabre sur le site : comptes bannis de toute l'appli, ou débloqués après une erreur.
    const file = path.join(app.getPath('userData'), 'protection.json'), ids = (l) => (Array.isArray(l) ? l : []).filter((u) => /^u[a-f0-9]{26}$/.test(u)).slice(0, 20000), put = (l) => hosted?.setList({ bannis: ids(l?.bannis), debloques: ids(l?.debloques) });
    try { put(JSON.parse(fs.readFileSync(file, 'utf8'))); } catch { /* pas encore de liste */ }
    const cf = path.join(app.getPath('userData'), 'club.json'); readClub = () => { try { clubCfg = club.clean(JSON.parse(fs.readFileSync(cf, 'utf8'))); hosted?.setClub(clubCfg); } catch { /* pas encore de Club */ } }; readClub();
    const nf = path.join(app.getPath('userData'), 'reseau.json'); readNet = () => { try { netUrl = tunnel.clean(JSON.parse(fs.readFileSync(nf, 'utf8')), TEST); } catch { netUrl = ''; } netGo(); }; readNet();
    const sync = async () => { try { const r = await net.fetch(SITE + 'reseau.json', { cache: 'no-cache' }); if (r.ok) { const j = await r.json(); fs.writeFileSync(nf, JSON.stringify({ url: tunnel.clean(j) })); readNet(); } } catch { /* hors ligne */ } try { const r = await net.fetch(SITE + 'protection.json', { cache: 'no-cache' }); if (r.ok) { const l = await r.json(); put(l); fs.writeFileSync(file, JSON.stringify(l)); } } catch { /* hors ligne : on garde la dernière liste */ } try { const r = await net.fetch(SITE + 'club.json', { cache: 'no-cache' }); if (r.ok) { fs.writeFileSync(cf, JSON.stringify(club.clean(await r.json()))); readClub(); } } catch { /* idem */ } }; syncNow = TEST ? async () => {} : sync; if (!TEST) { sync(); setInterval(sync, 3 * 3600e3); }
    // Présent seulement dans la version installée, fabriquée par GitHub.
    if (app.isPackaged && process.platform === 'win32' && !process.windowsStore && !process.env.PORTABLE_EXECUTABLE_FILE && fs.existsSync(path.join(process.resourcesPath, 'app-update.yml'))) {
      updater = require('electron-updater').autoUpdater;
      updates = require('./updates')(updater, (st) => { for (const w of [win, second]) w?.webContents.send('update', st); });
    }
  });
  app.on('window-all-closed', () => app.quit());
  app.on('will-quit', () => { images.close(); tun?.stop(); });
  app.on('before-quit', () => { quitting = true; stopGames?.(); try { hosted?.flush(); } catch (e) { console.error(e); } });
}

const handle = (ch, fn) => ipcMain.handle(ch, (e, d) => {
  if (!e.senderFrame || !e.senderFrame.url.startsWith('file://')) throw new Error('Origine refusée');
  return fn(d, BrowserWindow.fromWebContents(e.sender), e.sender);
});
handle('info', info);
handle('host', async () => { await startHost(); return info(); });
const acct = (ch, fn) => handle('acct.' + ch, async (d, w, wc) => { try { return { ok: true, d: await fn(d || {}, w, wc) }; } catch (e) { return { ok: false, d: e instanceof Error ? e.message : 'Fichier de compte invalide.' }; } });
acct('create', async (d, w, wc) => { const a = await accounts.create(wc.id, slotOf(w), d); await startHost(); await hosted.claim(d.name, d.password, hosted.uidOf(Buffer.from(a.pub, 'base64'))); return a; });
acct('login', (d, w, wc) => accounts.login(wc.id, slotOf(w), d));
acct('resume', (_d, w, wc) => accounts.resume(wc.id, slotOf(w)));
acct('logout', (_d, w, wc) => accounts.logout(wc.id, slotOf(w)));
/* Lien pour le téléphone : tout est après le #, donc jamais envoyé au site. */
acct('lien', (_d, _w, wc) => { const a = accounts.lien(wc.id); readNet(); return `${SITE}app/#c=${Buffer.from(JSON.stringify({ ...a, h: hostMe?.id || '' })).toString('base64url')}`; });
acct('birth', (d, _w, wc) => accounts.birth(wc.id, d));
acct('club', (d, _w, wc) => accounts.club(wc.id, d));
acct('signnet', (d, _w, wc) => accounts.signnet(wc.id, d));
acct('sign', (d, _w, wc) => accounts.sign(wc.id, d));
acct('hosts', (d, _w, wc) => accounts.hosts(wc.id, d));
acct('password', (d, w, wc) => accounts.password(wc.id, slotOf(w), d));
acct('export', async (_d, w, wc) => { const f = accounts.file(wc.id); const r = await dialog.showSaveDialog(w, { title: 'Sauvegarder mon compte', defaultPath: `compte-${f.name}.palabre`, filters: [{ name: 'Compte Palabre', extensions: ['palabre'] }] }); if (r.canceled) return false; fs.copyFileSync(f.path, r.filePath); return true; });
acct('import', async (_d, w) => { const r = await dialog.showOpenDialog(w, { title: 'Importer un compte', properties: ['openFile'], filters: [{ name: 'Compte Palabre', extensions: ['palabre'] }] }); return r.canceled ? null : accounts.import(r.filePaths[0]); });
/* Jeu en cours */
let quests = null;
const watchApps = () => { stopGames?.(); stopGames = null; if (!gamePref.on && !quests?.on()) return; const f = TEST ? path.join(process.env.PALABRE_DATA, 'apps.json') : null; stopGames = games.watch(onApps, f ? { fake: () => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return []; } } } : {}); };
const makeQuests = () => (quests ||= require('./quetes')({
  file: path.join(app.getPath('userData'), 'cristaux.json'), tell: (d) => { for (const w of [win, second]) w?.webContents.send('cristal', d); },
  icon: async (exe) => { if (!exe) return ''; const i = await app.getFileIcon(exe, { size: 'large' }); return i.isEmpty() ? '' : i.toDataURL(); }, open: (u) => { shell.openExternal(u); return 'ok'; },
  get: async (u) => { if (TEST) { const k = /appids=(\d+)/.exec(u); const j = JSON.parse(fs.readFileSync(path.join(process.env.PALABRE_DATA, 'steam.json'), 'utf8')); return k ? j.apps : j.une; } const r = await net.fetch(u, { signal: AbortSignal.timeout(6000) }); return r.ok ? r.json() : null; },
  ...(TEST ? { need: 4, gap: 1500, roots: Object.fromEntries(['steam', 'epic', 'xbox', 'riot'].map((k) => [k, path.join(process.env.PALABRE_DATA, 'pc', k)])), sites: process.env.PALABRE_SITES ? JSON.parse(process.env.PALABRE_SITES) : null } : {}),
}));
handle('quetes', async (d, w) => { const q = makeQuests(), was = q.on(), r = await q.op({ ...d, main: w !== second }); if (q.on() !== was || (q.on() && !stopGames)) watchApps(); return r; });
async function onApps(l) {
  quests?.apps(l);
  openApps = (Array.isArray(l) ? l : []).map((w) => ({ exe: path.win32.basename(String(w.p || '')).replace(/\.exe$/i, '').toLowerCase(), t: String(w.t || '').slice(0, 80) })).filter((w) => w.exe && w.exe !== 'palabre'); if (!gamePref.on) return; const g = games.match(l, gamePref.extra, gamePref.hide), k = g ? g.exe + g.name : ''; if (k === gameNow) return; gameNow = k;
  let icon = ''; if (g) try { const i = await app.getFileIcon(g.path, { size: 'large' }); if (!i.isEmpty()) icon = i.toDataURL(); } catch { /* sans logo */ } if (gameNow === k) win?.webContents.send('game', g ? { name: g.name, exe: g.exe, icon } : null);
}
/* Réseau Palabre : son adresse vient du site (reseau.json). */
const tunnel = require('./tunnel'); let tun = null, tunUrl = '', hostMe = null, netUrl = '';
function netGo() { if (!hosted) return; hostMe ||= tunnel.identity(path.join(app.getPath('userData'), 'hote.json')); const want = prefs.net ? netUrl : ''; if (want === tunUrl) return; tun?.stop(); tun = null; tunUrl = want; hosted.setRelay(want ? hostMe.id : ''); if (want) tun = tunnel.start({ url: want, me: hostMe, port: hosted.port, secret: hosted.localKey }); }
handle('reseau', async () => { if (!netUrl && !TEST) await Promise.race([syncNow(), new Promise((q) => setTimeout(q, 4000))]); readNet(); return { url: netUrl, on: prefs.net, host: hostMe?.id || '', up: !!tun?.ok }; });
handle('reseau.on', (on) => { prefs.net = !!on; savePrefs(); netGo(); });
handle('club', async () => { if (Date.now() - clubAt > 60000) { clubAt = Date.now(); await Promise.race([syncNow(), new Promise((q) => setTimeout(q, 2500))]); } readClub(); return clubCfg; });
handle('createur', async ({ op, d }, w) => {
  makers ||= require('./createur')(app.getPath('userData')); if (!['state', 'create', 'set', 'code', 'cancel', 'show', 'hide', 'backup', 'restore'].includes(op)) throw new Error('Action inconnue.');
  if (op === 'backup') { const t = makers.backup(), r = await dialog.showSaveDialog(w, { title: 'Sauvegarder la clé du Club (à garder secrète)', defaultPath: 'cle-du-club-SECRET.json' }); if (r.canceled) return false; fs.writeFileSync(r.filePath, t); return true; }
  if (op === 'restore') { const r = await dialog.showOpenDialog(w, { title: 'Reprendre la clé du Club', properties: ['openFile'], filters: [{ name: 'Sauvegarde', extensions: ['json'] }] }); return r.canceled ? makers.state() : makers.restore(fs.readFileSync(r.filePaths[0], 'utf8')); }
  return makers[op](d || {});
});
handle('games', (d) => {
  const ex = (l) => (Array.isArray(l) ? l : []).slice(0, 100); gamePref = { on: !!d?.on, extra: ex(d?.extra).map((e) => ({ exe: String(e.exe).toLowerCase(), name: String(e.name).slice(0, 60) })), hide: ex(d?.hide).map(String) };
  gameNow = '?'; watchApps(); if (!gamePref.on) win?.webContents.send('game', null);
});
handle('apps', () => openApps);
handle('external', (u) => { if (/^https?:\/\//i.test(u)) shell.openExternal(u); });
handle('update.check', async () => { await updates?.check(); return info(); });
handle('update.install', () => { if (updates?.state().step !== 'ready') return false; quitting = true; try { hosted?.flush(); } catch (e) { console.error(e); } updater.quitAndInstall(true, true); return true; });
handle('lan', () => {
  const t = new Set(['255.255.255.255', '127.0.0.1']);
  for (const l of Object.values(os.networkInterfaces())) for (const a of l || []) if (a.family === 'IPv4' && !a.internal) { const ip = a.address.split('.'), m = a.netmask.split('.'); t.add(ip.map((x, i) => (+x | (~m[i] & 255))).join('.')); }
  return lan.search([...t]);
});
handle('prefs', (d) => { if (typeof d?.tray === 'boolean') prefs.tray = d.tray; if (typeof d?.login === 'boolean') app.setLoginItemSettings({ openAtLogin: d.login, path: process.env.PORTABLE_EXECUTABLE_FILE || process.execPath }); savePrefs(); return info(); });
handle('second', () => { if (!app.isPackaged) openSecond(); });
handle('focus', (_d, w) => { w.show(); if (w.isMinimized()) w.restore(); w.focus(); });
handle('mini', (d, w) => { const c = d && typeof d === 'object' ? d : {}, was = w.miniCfg || {}; w.miniCfg = { pos: String(c.pos), size: String(c.size), op: Number(c.op) || 100, top: c.top !== false }; const m = w.mini; if (!m || m.isDestroyed()) return; m.setOpacity(Math.max(0.3, w.miniCfg.op / 100)); m.setAlwaysOnTop(w.miniCfg.top, 'screen-saver'); if (was.pos !== w.miniCfg.pos || was.size !== w.miniCfg.size) m.setBounds(miniPlace(w)); });
handle('flash', (_d, w) => { if (!w.isFocused()) w.flashFrame(true); });
handle('overlay', (d, w) => { try { w.setTitleBarOverlay({ color: String(d.color), symbolColor: String(d.symbol), height: 45 }); } catch { /* selon l'OS */ } });
handle('openData', () => { fs.mkdirSync(dataDir(), { recursive: true }); shell.openPath(dataDir()); });
let lastSources = [];
handle('sources', async () => {
  lastSources = await desktopCapturer.getSources({ types: ['screen', 'window'], thumbnailSize: { width: 320, height: 180 } });
  return lastSources.map((s) => ({ id: s.id, name: s.name, thumb: s.thumbnail.toDataURL() }));
});
handle('pickSource', (d, _w, wc) => { const s = lastSources.find((x) => x.id === d.id); if (s) picks.set(wc.id, { source: s, audio: !!d.audio }); return !!s; });
