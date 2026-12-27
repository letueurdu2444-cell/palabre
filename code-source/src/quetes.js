'use strict';
/*
 * Cristaux : quêtes du jour choisies au hasard, suivies et récompensées toutes seules.
 * La liste des jeux installés sert ici, sur ce PC, à choisir les quêtes ; elle n'est envoyée nulle part. Les fiches des jeux
 * (image officielle, description) viennent du magasin Steam. Les vidéos et streams sont toujours choisis par la personne.
 */
const fs = require('fs'), path = require('path'), { execFile } = require('child_process'), games = require('./games');
const read = (f) => { try { return fs.readFileSync(f, 'utf8'); } catch { return ''; } }, dirs = (d) => { try { return fs.readdirSync(d, { withFileTypes: true }).filter((x) => x.isDirectory()).map((x) => x.name); } catch { return []; } }, files = (d, r) => { try { return fs.readdirSync(d).filter((x) => r.test(x)); } catch { return []; } };
const norm = (s) => String(s || '').normalize('NFD').replace(/[^a-z0-9]/gi, '').toLowerCase(), key = (d) => `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
const TOOL = /redistributable|proton|steam linux|steamvr|wallpaper engine|soundpad|dedicated server|sdk|^blender|obs studio|benchmark|launcher|editor/i, ADULT = /grand theft auto|gta|counter-?strike|call of duty|cyberpunk|doom|mortal kombat|resident evil|dead by daylight|rust$|tarkov|rainbow six|hitman|dying light|the last of us|red dead|witcher|diablo|elden ring|pubg|payday|left 4 dead/i;
/* [Steam, nom, ancien, pour tous] : jeux proposés à quelqu'un qui n'en a pas, ou pour découvrir. */
const IDEAS = [[440, 'Team Fortress 2', 1, 0], [570, 'Dota 2', 1, 0], [620, 'Portal 2', 1, 1], [220, 'Half-Life 2', 1, 0], [4000, "Garry's Mod", 1, 0], [105600, 'Terraria', 1, 1], [391540, 'Undertale', 1, 1], [413150, 'Stardew Valley', 1, 1], [504230, 'Celeste', 1, 1], [367520, 'Hollow Knight', 1, 1], [268910, 'Cuphead', 1, 1], [322170, 'Geometry Dash', 1, 1], [227300, 'Euro Truck Simulator 2', 1, 1], [322330, "Don't Starve Together", 1, 1], [304930, 'Unturned', 1, 0], [291550, 'Brawlhalla', 1, 1], [230410, 'Warframe', 1, 0], [477160, 'Human Fall Flat', 1, 1], [945360, 'Among Us', 1, 1], [427520, 'Factorio', 0, 1], [548430, 'Deep Rock Galactic', 0, 0], [892970, 'Valheim', 0, 0], [1145360, 'Hades', 0, 0], [1426210, 'It Takes Two', 0, 1], [1794680, 'Vampire Survivors', 0, 1], [1868140, 'DAVE THE DIVER', 0, 1], [2225070, 'Trackmania', 0, 1], [2379780, 'Balatro', 0, 1], [1623730, 'Palworld', 0, 0], [1966720, 'Lethal Company', 0, 0]];
const VIDS = ['documentaire sur l’espace', 'recette facile', 'histoire des jeux vidéo', 'speedrun', 'animaux marins', 'apprendre à dessiner', 'expérience scientifique', 'construction impressionnante', 'les volcans', 'tour de magie expliqué', 'musique pour se détendre', 'restauration d’objets anciens'], LIVES = [['minecraft', 'Minecraft'], ['rocket-league', 'Rocket League'], ['art', 'Dessin et art'], ['music', 'Musique'], ['chess', 'Échecs'], ['geoguessr', 'GeoGuessr'], ['stardew-valley', 'Stardew Valley'], ['trackmania', 'Trackmania'], ['super-mario-64', 'Super Mario 64']];
const PRICE = { frame: { cristal: 200, givre: 200, jade: 150, grenat: 150 }, name: { cristal: 150, givre: 150 }, ban: { geode: 300, glacier: 300, emeraude: 250, grenat: 250 } };

/* Jeux installés : Steam, Epic, Xbox, Riot, Minecraft, Roblox */
async function installed(env = process.env, roots = null) {
  const out = [], add = (g) => { if (g.name && !TOOL.test(g.name) && !out.some((x) => norm(x.name) === norm(g.name))) out.push(g); };
  const steam = new Set(roots ? [roots.steam] : [path.join(env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', 'Steam')]);
  if (!roots) await new Promise((q) => execFile('reg', ['query', 'HKCU\\Software\\Valve\\Steam', '/v', 'SteamPath'], { windowsHide: true, timeout: 5000 }, (_e, o) => { const m = /SteamPath\s+REG_SZ\s+(.+)/.exec(o || ''); if (m) steam.add(path.normalize(m[1].trim())); q(); }));
  for (const s of [...steam]) for (const m of read(path.join(s, 'steamapps', 'libraryfolders.vdf')).matchAll(/"path"\s+"([^"]+)"/g)) steam.add(path.normalize(m[1].replace(/\\\\/g, '\\')));
  for (const s of steam) for (const f of files(path.join(s, 'steamapps'), /^appmanifest_\d+\.acf$/)) { const t = read(path.join(s, 'steamapps', f)), g = (k) => new RegExp(`"${k}"\\s+"([^"]*)"`, 'i').exec(t)?.[1]; add({ src: 'steam', app: +g('appid') || 0, name: g('name'), dir: g('installdir') }); }
  const epic = roots ? roots.epic : path.join(env.ProgramData || 'C:\\ProgramData', 'Epic', 'EpicGamesLauncher', 'Data', 'Manifests');
  for (const f of files(epic, /\.item$/)) try { const m = JSON.parse(read(path.join(epic, f))); if ((m.AppCategories || []).includes('games') && !(m.AppCategories || []).includes('addons')) add({ src: 'epic', name: m.DisplayName, loc: m.InstallLocation, exe: m.LaunchExecutable && path.win32.join(m.InstallLocation, m.LaunchExecutable), epic: m.AppName }); } catch { /* fiche illisible */ }
  for (const d of roots ? [roots.xbox] : ['C', 'D', 'E', 'F'].map((x) => x + ':\\XboxGames')) for (const n of dirs(d)) if (!/^GameSave$/i.test(n)) add({ src: 'xbox', name: n, loc: path.join(d, n) });
  for (const n of dirs(roots ? roots.riot : 'C:\\Riot Games')) if (!/riot client/i.test(n)) add({ src: 'riot', name: n, loc: path.join(roots ? roots.riot : 'C:\\Riot Games', n) });
  if (env.APPDATA && dirs(path.join(env.APPDATA, '.minecraft')).length) add({ src: 'autre', name: 'Minecraft' }); if (env.LOCALAPPDATA && dirs(path.join(env.LOCALAPPDATA, 'Roblox', 'Versions')).length) add({ src: 'autre', name: 'Roblox' });
  return out;
}
module.exports = ({ file, get, icon, tell, open, need = 600, gap = 40000, roots = null, sites = null }) => {
  let db = { on: false, users: {} }, who = '', have = [], haveAt = 0, last = 0, ticks = {}, making = {}; try { Object.assign(db, JSON.parse(fs.readFileSync(file, 'utf8'))); } catch { /* premier lancement */ }
  const save = () => { fs.writeFileSync(file + '.tmp', JSON.stringify(db)); fs.renameSync(file + '.tmp', file); }, me = (uid) => (db.users[uid] ||= { bal: 0, total: 0, own: [], day: '', q: [], swap: 3 });
  const pick = (l) => l[Math.floor(Math.random() * l.length)], mix = (l) => l.map((x) => [Math.random(), x]).sort((a, b) => a[0] - b[0]).map((x) => x[1]), qid = () => Math.random().toString(36).slice(2, 10);
  const rescan = async (max = 600000) => { if (Date.now() - haveAt < max) return; haveAt = Date.now(); have = await installed(process.env, roots).catch(() => []); };
  const sheet = async (app) => { try { const d = (await get(`https://store.steampowered.com/api/appdetails?appids=${app}&l=french`))?.[app]?.data; return d ? { type: d.type, name: String(d.name), text: String(d.short_description || '').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").slice(0, 220), img: /^https:\/\/[\w.-]+\.steamstatic\.com\//.test(d.header_image) ? d.header_image : '', free: !!d.is_free, age: +d.required_age || 0, tags: d.content_descriptors?.ids || [] } : null; } catch { return null; } };
  const fine = (s, minor) => !s || (!s.tags.some((t) => [1, 3, 4].includes(t)) && !(minor && (s.age >= 16 || s.tags.length))), img = (app) => `https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/${app}/header.jpg`;
  const base = (o) => ({ id: qid(), got: 0, need, done: false, ...o });
  async function mine(minor, not) { for (const g of mix(have).filter((x) => !not.has(norm(x.name)) && !(minor && ADULT.test(x.name)))) { const s = g.app ? await sheet(g.app) : null; if (s && s.type !== 'game') continue; if (!fine(s, minor)) continue; return base({ k: 'jeu', name: s?.name || g.name, text: s?.text || '', img: s?.img || (g.app ? img(g.app) : ''), ico: g.app ? '' : await icon(g.exe).catch(() => ''), app: g.app || 0, dir: g.dir || '', loc: g.loc || '', epic: g.epic || '', have: true, gain: pick([20, 25, 30]) }); } return null; }
  async function idea(minor, not, kind) {
    if (kind === 'neuf') { const l = await get('https://store.steampowered.com/api/featuredcategories?l=french').then((c) => c?.new_releases?.items || []).catch(() => []); for (const x of mix(l.filter((y) => Number.isInteger(y.id) && y.type !== 1)).slice(0, 5)) { if (not.has(norm(x.name))) continue; const s = await sheet(x.id); if (s?.type === 'game' && fine(s, minor)) return base({ k: 'jeu', name: s.name, text: s.text, img: s.img, app: x.id, free: s.free, neuf: true, gain: 50 }); } }
    for (const [app, name, old] of mix(IDEAS.filter((x) => (!minor || x[3]) && !not.has(norm(x[1])) && (kind !== 'vieux' || x[2]) && (kind !== 'neuf' || !x[2])))) { const s = await sheet(app); if (s && (norm(s.name) !== norm(name) || !fine(s, minor))) continue; return base({ k: 'jeu', name, text: s?.text || '', img: s?.img || img(app), app, free: !!s?.free, vieux: !!old, gain: s?.free ? 40 : 50 }); }
    return null;
  }
  const media = (k) => { if (k === 'video') { const t = pick(VIDS); return base({ k, name: t[0].toUpperCase() + t.slice(1), text: `Choisis une vidéo qui te plaît sur le thème « ${t} », ou une autre, et regarde-la.`, site: 'YouTube', url: sites?.video || 'https://www.youtube.com/results?search_query=' + encodeURIComponent(t), gain: pick([10, 15]) }); } if (k === 'live') { const [s, n] = pick(LIVES); return base({ k, name: 'Un stream ' + n, text: `Choisis un stream en direct dans la catégorie ${n}, ou dans une autre, et regarde-le.`, site: 'Twitch', url: sites?.live || 'https://www.twitch.tv/directory/category/' + s, gain: pick([15, 20]) }); } return base({ k: 'vocal', name: 'Papoter entre amis', text: 'Rejoins un salon vocal avec au moins une autre personne.', gain: 20 }); };
  async function day(uid, minor) {
    const u = me(uid), k = key(new Date()); if (u.day === k && u.q.length) return u; await rescan(); const not = new Set(have.map((g) => norm(g.name))), used = new Set(), l = [], put = (q) => { if (q) { l.push(q); used.add(norm(q.name)); not.add(norm(q.name)); } };
    for (let i = 0; i < 2; i++) put(await mine(minor, used)); put(await idea(minor, not, 'neuf')); if (l.length < 3) put(await idea(minor, not, 'vieux')); if (l.length < 3) put(await idea(minor, not, ''));
    Object.assign(u, { day: k, swap: 3, q: [...l, media('video'), media('live'), media('vocal')] }); save(); return u;
  }
  const view = (uid) => { const u = me(uid); return { on: db.on, bal: u.bal, total: u.total, own: u.own, swap: u.swap, q: u.q, price: PRICE }; };
  const give = (uid, q, sec) => { if (!q || q.done || sec <= 0) return false; q.got = Math.min(q.need, q.got + sec); if (q.got >= q.need) { q.done = true; const u = me(uid); u.bal += q.gain; u.total += q.gain; save(); tell({ uid, st: view(uid), won: { name: q.name, gain: q.gain } }); } else tell({ uid, st: view(uid) }); return true; };
  const today = (uid) => { const u = db.users[uid]; return u && u.day === key(new Date()) ? u : null; };
  return {
    on: () => db.on, installed,
    /* Reçoit la liste des fenêtres ouvertes et fait avancer la quête du jeu lancé. */
    async apps(l) {
      const now = Date.now(), sec = Math.min(gap, now - last) / 1000; last = now; const u = db.on && today(who); if (!u || !Array.isArray(l)) return; const q = u.q.filter((x) => x.k === 'jeu' && !x.done); if (!q.length) return; const hit = new Set();
      for (const w of l) { const p = String(w?.p || ''), dir = /\\steamapps\\common\\([^\\]+)\\/i.exec(p)?.[1], n = games.match([w])?.name; if (dir && !have.some((g) => g.dir?.toLowerCase() === dir.toLowerCase())) await rescan(60000); const g = dir && have.find((x) => x.dir?.toLowerCase() === dir.toLowerCase()); for (const x of q) if ((g?.app && g.app === x.app) || (n && norm(n) === norm(x.name)) || (x.loc && p.toLowerCase().startsWith(x.loc.toLowerCase() + '\\'))) hit.add(x); }
      if (sec > 0.1) for (const x of hit) give(who, x, sec); if (hit.size) save();
    },
    async op(d) {
      const uid = String(d.uid || ''); if (!/^u[a-f0-9]{26}$/.test(uid)) throw new Error('Compte inconnu.'); if (d.main) who = uid;
      if (d.op === 'on') { db.on = !!d.on; save(); }
      if (d.op === 'swap') { const u = await day(uid, d.minor), i = u.q.findIndex((x) => x.id === d.id && !x.done); if (i < 0 || u.swap < 1) throw new Error('Tu as déjà changé 3 quêtes aujourd’hui.'); const q = u.q[i], not = new Set(u.q.map((x) => norm(x.name))), out = q.k === 'jeu' ? (q.have && (await mine(d.minor, not))) || (await idea(d.minor, new Set([...not, ...have.map((g) => norm(g.name))]), pick(['neuf', 'vieux', '']))) : media(q.k); if (out) { u.q[i] = out; u.swap--; save(); } }
      if (d.op === 'tick') { const u = today(uid), q = u?.q.find((x) => x.k === d.k && !x.done), t = Date.now(), k = uid + d.k, was = ticks[k] || 0; ticks[k] = t; if (db.on && q && t - was < 9000) { give(uid, q, (t - was) / 1000); save(); } return view(uid); }
      if (d.op === 'buy') { const p = PRICE[d.k]?.[d.v], u = me(uid), k = d.k + ':' + d.v; if (!p) throw new Error('Objet inconnu.'); if (u.own.includes(k)) return view(uid); if (u.bal < p) throw new Error(`Il te manque ${p - u.bal} cristaux.`); u.bal -= p; u.own.push(k); save(); }
      if (d.op === 'go') { const q = today(uid)?.q.find((x) => x.id === d.id); if (q?.k !== 'jeu') return null; if (q.app) return open(q.have ? `steam://rungameid/${q.app}` : `https://store.steampowered.com/app/${q.app}/`); if (/^[\w-]+$/.test(q.epic || '')) return open(`com.epicgames.launcher://apps/${q.epic}?action=launch&silent=true`); return 'seul'; }
      if (db.on) { making[uid] ||= day(uid, d.minor).finally(() => { delete making[uid]; }); await making[uid]; } return view(uid);
    },
  };
};
