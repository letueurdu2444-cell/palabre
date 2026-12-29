'use strict';
/*
 * Serveur Palabre : comptes, espaces, salons, messages, droits, signalisation vocale.
 * Il tourne dans l'application (mode « héberger ») ou seul via standalone.js.
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { WebSocketServer } = require('ws');

const PERMS = ['admin', 'space', 'channels', 'roles', 'messages', 'kick', 'ban', 'invite', 'everyone', 'send', 'files', 'voice', 'timeout', 'nick', 'vmod', 'emojis', 'events', 'hooks'];
const DEFAULT_PERMS = ['invite', 'send', 'files', 'voice'];
const MAX_FILE = 50 * 1024 * 1024;
const COLORS = ['#e8a13a', '#e2725b', '#5fa8a0', '#7c9b4e', '#b07bac', '#5b8fd0', '#c9675f', '#4e9b78'];

class Err extends Error {}
const fail = (m) => { throw new Err(m); };
const id = () => Date.now().toString(36) + crypto.randomBytes(5).toString('hex');
const secret = () => crypto.randomBytes(32).toString('base64url');
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
const str = (v, max, name = 'Texte', min = 0) => {
  if (typeof v !== 'string') fail(name + ' invalide.');
  v = v.replace(/\u0000/g, '').trim();
  if (v.length < min) fail(min === 1 ? name + ' obligatoire.' : `${name} : ${min} caractères minimum.`);
  if (v.length > max) fail(`${name} : ${max} caractères maximum.`);
  return v;
};
const color = (v) => (/^#[0-9a-f]{6}$/i.test(v || '') ? v : COLORS[crypto.randomInt(COLORS.length)]);
const scrypt = (pw, salt) => new Promise((ok, ko) => crypto.scrypt(pw, salt, 32, (e, k) => (e ? ko(e) : ok(k.toString('hex')))));
const own = (o, k) => (typeof k === 'string' && Object.prototype.hasOwnProperty.call(o, k) ? o[k] : undefined);

async function createServer({ dataDir, port = 4780, host = '0.0.0.0', portTries = 10, scan = null, gap, tickMs }) {
  const filesDir = path.join(dataDir, 'files');
  fs.mkdirSync(filesDir, { recursive: true });
  const dbPath = path.join(dataDir, 'db.json');

  let db = { users: {}, sessions: {}, spaces: {}, invites: {}, dms: {}, messages: {}, read: {}, files: {}, friends: {}, hooks: {}, server: null, later: [], rem: [], favs: {}, expect: {} };
  if (fs.existsSync(dbPath)) {
    try { db = Object.assign(db, JSON.parse(fs.readFileSync(dbPath, 'utf8'))); }
    catch (e) {
      // On ne détruit jamais une base illisible : on la met de côté.
      fs.renameSync(dbPath, dbPath + '.illisible-' + Date.now());
      if (fs.existsSync(dbPath + '.bak')) db = Object.assign(db, JSON.parse(fs.readFileSync(dbPath + '.bak', 'utf8')));
    }
  }
  db.server ||= crypto.randomBytes(16).toString('hex');
  const localKey = secret();
  // Complète les espaces créés avec une version précédente.
  const fix = (s) => {
    for (const [k, v] of Object.entries({ icon: null, banner: null, emojis: [], events: [], public: false, mod: { words: [], links: false, ments: 0 }, welcome: { on: true, chan: '', text: '' }, levels: { on: true, say: true, gifts: [] }, cmds: [], bots: [], widgets: [], packs: {}, look: null, bot: 'Assistant', slogan: '', tags: [], links: [], frame: '', c2: '', bnr: '', games: [], bpos: 'center', sounds: [], sbx: true, safe: true, alerts: [], minRole: '', boosts: {}, abn: '' })) s[k] ??= v;
    for (const c of s.channels) { c.write ??= []; c.slow ??= 0; c.limit ??= 0; }
    for (const x of s.roles) x.hoist ??= x.id !== 'all';
    return s;
  };
  Object.values(db.spaces).forEach(fix);
  let saveTimer = null;
  const saveNow = () => {
    clearTimeout(saveTimer); saveTimer = null;
    fs.writeFileSync(dbPath + '.tmp', JSON.stringify(db));
    if (fs.existsSync(dbPath)) fs.copyFileSync(dbPath, dbPath + '.bak');
    fs.renameSync(dbPath + '.tmp', dbPath);
  };
  const save = () => { if (!saveTimer) saveTimer = setTimeout(saveNow, 800); };

  const conns = new Map(); // uid -> Set<conn>
  const playing = new Map(), icons = new Map(), started = new Map(); // jeux en cours, logos, début des vocaux
  const voice = new Map(); // salon -> Map<uid, état>

  /* ---------- Droits ---------- */
  const space = (sid) => own(db.spaces, sid) || fail('Serveur introuvable.');
  const isMember = (s, uid) => !!own(s.members, uid);
  const rolesOf = (s, uid) => s.roles.filter((r) => r.id === 'all' || (own(s.members, uid)?.roles || []).includes(r.id));
  const can = (s, uid, p) => {
    if (s.owner === uid) return true;
    if (!isMember(s, uid)) return false;
    const rs = rolesOf(s, uid);
    return rs.some((r) => r.perms.includes('admin') || r.perms.includes(p));
  };
  const need = (s, uid, p) => can(s, uid, p) || fail("Tu n'as pas la permission de faire ça.");
  const rank = (s, uid) => (s.owner === uid ? Infinity : Math.max(0, ...rolesOf(s, uid).map((r) => r.pos)));
  const outrank = (s, by, target) => rank(s, by) > rank(s, target) || fail('Ce membre a un rôle égal ou supérieur au tien.');
  const seesChan = (s, c, uid) => {
    if (c.adult && s.owner !== uid && garde.minorIn(s, uid)) return false;
    if (c.type === 'thread') { const p = s.channels.find((y) => y.id === c.parent); return !!p && seesChan(s, p, uid); }
    if (c.only) return isMember(s, uid) && (c.only.includes(uid) || can(s, uid, 'channels') || rolesOf(s, uid).some((r) => c.roles.includes(r.id)));
    return isMember(s, uid) && (!c.roles.length || can(s, uid, 'channels') || rolesOf(s, uid).some((r) => c.roles.includes(r.id)));
  };
  const quiet = (s, uid) => (own(s.members, uid)?.until || 0) > Date.now();
  const canWrite = (s, c, uid) => {
    const p = c.type === 'thread' ? s.channels.find((y) => y.id === c.parent) : c;
    return can(s, uid, 'send') && !quiet(s, uid) && (!p?.write.length || c.type === 'thread' || can(s, uid, 'messages') || rolesOf(s, uid).some((r) => p.write.includes(r.id)));
  };

  const findChan = (cid) => {
    const dm = own(db.dms, cid);
    if (dm) return { dm };
    for (const s of Object.values(db.spaces)) { const c = s.channels.find((x) => x.id === cid); if (c) return { s, c }; }
    return null;
  };
  const access = (cid, uid) => {
    const f = findChan(cid);
    if (!f || (f.dm ? !f.dm.users.includes(uid) : !seesChan(f.s, f.c, uid))) fail('Salon introuvable.');
    return f;
  };
  const audience = (f) => (f.dm ? f.dm.users : Object.keys(f.s.members).filter((u) => seesChan(f.s, f.c, u)));

  /* ---------- Vues envoyées au client ---------- */
  const online = (uid) => (conns.get(uid)?.size || 0) > 0;
  const vUser = (uid) => {
    const u = own(db.users, uid);
    if (!u) return { id: uid, name: 'inconnu', display: 'Compte supprimé', color: '#777777', status: 'offline' };
    const st = u.status || 'online', live = !u.until || u.until > Date.now();
    return { id: u.id, name: u.name, display: u.display, color: u.color, avatar: u.avatar || null, banner: u.banner || null, pron: u.pron || '', since: u.created, bio: u.bio || '', custom: live ? u.custom || '' : '', semo: live ? u.semo || '' : '', until: live ? u.until || 0 : 0, game: online(uid) && st !== 'invisible' ? playing.get(uid) || null : null, fx: club.fx(uid, u.fx), cam: u.cam || null, club: !!club.card(uid), links: u.links || [], status: online(uid) && st !== 'invisible' ? st : 'offline' };
  };
  const vSpace = (s, uid) => ({
    id: s.id, name: s.name, color: s.color, icon: s.icon, banner: s.banner, slogan: s.slogan, tags: s.tags, links: s.links, frame: s.frame, c2: s.c2, bpos: s.bpos, bnr: s.bnr, games: s.games, sounds: s.sounds, sbx: s.sbx, emojis: s.emojis, events: s.events, public: s.public, welcome: s.welcome, levels: s.levels, cmds: [...s.cmds, ...grands.cmds(s), ...bots.cmds(s)], bots: can(s, uid, 'admin') ? s.bots : [], greet: can(s, uid, 'admin') ? s.greet || null : null, big: can(s, uid, 'admin') ? s.big || {} : null, widgets: s.widgets, packs: s.packs, look: s.look, bot: s.bot, mod: can(s, uid, 'space') ? s.mod : null, desc: s.desc || '', owner: s.owner, created: s.created,
    ...garde.view(s, uid), ...club.view(s, uid), channels: s.channels.filter((c) => seesChan(s, c, uid)).map((c) => salon.view(s, c, uid)),
  });
  const vMsg = (m) => {
    const o = { ...m };
    if (m.thread) { const t = findChan(m.thread); o.thread = t ? { id: m.thread, name: t.c.name, n: (db.messages[m.thread] || []).length } : null; }
    if (m.reply) {
      const p = (db.messages[m.chan] || []).find((x) => x.id === m.reply);
      o.replyTo = p ? { id: p.id, by: p.by, text: p.text.slice(0, 140) || (p.poll ? 'Sondage' : 'Pièce jointe') } : null;
    }
    return o;
  };
  const vVoice = (cid) => [...(voice.get(cid)?.values() || [])];
  const contacts = (uid) => {
    const set = new Set([uid]);
    for (const s of Object.values(db.spaces)) if (isMember(s, uid)) Object.keys(s.members).forEach((u) => set.add(u));
    for (const d of Object.values(db.dms)) if (d.users.includes(uid)) d.users.forEach((u) => set.add(u));
    for (const [u, st] of Object.entries(db.friends[uid] || {})) if (st === 'friend') set.add(u);
    return set;
  };

  /* ---------- Envoi ---------- */
  const toConn = (c, ev, d) => { if (c.ws.readyState === 1) c.ws.send(JSON.stringify({ ev, d })); };
  const toUser = (uid, ev, d) => { for (const c of conns.get(uid) || []) toConn(c, ev, d); };
  const toChan = (f, ev, d) => audience(f).forEach((u) => toUser(u, ev, f.s && ['msg', 'msg.up'].includes(ev) ? garde.veil(d, u, f.s) : d));
  const pushUser = (uid) => { const v = vUser(uid); for (const u of contacts(uid)) toUser(u, 'user', v); };
  const pushSpace = (s) => {
    const users = Object.keys(s.members).map(vUser);
    for (const uid of Object.keys(s.members)) if (online(uid)) toUser(uid, 'space', { space: vSpace(s, uid), users });
  };
  const audit = (s, by, text) => { s.audit.unshift({ at: Date.now(), by, text }); s.audit.length = Math.min(s.audit.length, 300); };
  const label = (uid) => (uid === 'bot' ? 'Bot' : db.users[uid]?.display || '?');

  const unread = (uid) => {
    const out = {};
    const scan = (cid) => {
      const since = db.read[uid]?.[cid] || 0; let n = 0, ment = 0;
      const list = db.messages[cid] || [];
      for (let i = list.length - 1; i >= 0 && list[i].at > since; i--) {
        if (list[i].by === uid) continue;
        n++; if (list[i].mentions?.includes(uid)) ment++;
      }
      if (n) out[cid] = { n, ment };
    };
    for (const s of Object.values(db.spaces)) if (isMember(s, uid)) s.channels.forEach((c) => salon.WRITE.includes(c.type) && seesChan(s, c, uid) && scan(c.id));
    for (const d of Object.values(db.dms)) if (d.users.includes(uid)) scan(d.id);
    return out;
  };
  const mine = (uid) => { const c = club.card(uid); return { clubE: c?.e || 0, clubB: c?.b || 0 }; };
  const ready = (uid) => {
    const spaces = Object.values(db.spaces).filter((s) => isMember(s, uid)).map((s) => vSpace(s, uid));
    const dms = Object.values(db.dms).filter((d) => d.users.includes(uid)).map(more.vDm);
    const v = {};
    for (const cid of voice.keys()) { const f = findChan(cid); if (f && audience(f).includes(uid)) v[cid] = vVoice(cid); }
    const fr = more.vFriends(uid);
    return { server: db.server, relay, passe: 2, now: Date.now(), since: Object.fromEntries(started), me: { ...vUser(uid), ...mine(uid), chosen: db.users[uid].status || 'online', priv: db.users[uid].priv || {} }, friends: fr.map, users: [...new Map([...[...contacts(uid)].map(vUser), ...fr.users].map((u) => [u.id, u])).values()], spaces, dms, unread: unread(uid), voice: v };
  };

  /* ---------- Vocal ---------- */
  const pushVoice = (cid) => { const f = findChan(cid); if (f) { const n = voice.get(cid)?.size; if (!n) started.delete(cid); else if (!started.has(cid)) started.set(cid, Date.now()); toChan(f, 'voice', { chan: cid, list: vVoice(cid), since: started.get(cid) || 0 }); } };
  const voiceLeave = (uid, sid) => {
    for (const [cid, m] of voice) {
      const p = m.get(uid);
      if (p && (!sid || p.sid === sid)) { m.delete(uid); pushVoice(cid); if (!m.size) voice.delete(cid); }
    }
  };
  const voiceCheck = (s) => {
    for (const [cid, m] of voice) {
      const f = findChan(cid);
      if (!f) { for (const uid of m.keys()) toUser(uid, 'voice.kick', { chan: cid }); voice.delete(cid); continue; }
      if (f.s !== s) continue;
      for (const uid of [...m.keys()]) if (!seesChan(s, f.c, uid) || !can(s, uid, 'voice') || quiet(s, uid)) { m.delete(uid); toUser(uid, 'voice.kick', { chan: cid }); pushVoice(cid); }
    }
  };

  /* ---------- Outils ---------- */
  const useInvite = (code) => {
    const inv = own(db.invites, String(code || '').trim().toUpperCase());
    if (!inv || !own(db.spaces, inv.space) || (inv.exp && inv.exp < Date.now()) || (inv.max && inv.uses >= inv.max)) fail("Ce code d'invitation n'est pas valide ou a expiré.");
    return inv;
  };
  const joinSpace = (uid, inv, open) => {
    const s = open || db.spaces[inv.space];
    if (own(s.bans, uid)) fail('Tu es banni de ce serveur.');
    if (!isMember(s, uid)) {
      if (!s.safe && garde.minor(uid)) fail('Ce serveur est réservé aux majeurs.');
      s.members[uid] = { joined: Date.now(), roles: [] }; garde.place(s, uid, true);
      if (inv) inv.uses++;
      audit(s, uid, inv ? `a rejoint le serveur (invitation ${inv.code})` : "a rejoint le serveur (accès public)");
      pushSpace(s);
      const first = s.channels.find((c) => c.id === s.welcome.chan && c.type === 'text') || s.channels.find((c) => c.type === 'text' && !c.roles.length);
      if (first && s.welcome.on && !accueil.takes(s, uid)) post({ chan: first.id, by: uid, text: s.welcome.text, system: 'join' }, { s, c: first });
      accueil.join(s, uid, inv?.by); grands.join(s, uid); bots.fire(s, 'join', { uid });
      toUser(uid, 'voiceAll', ready(uid).voice);
    }
    return s;
  };
  const dropMember = (s, uid, why = 'left') => {
    const joined = s.members[uid]?.joined; setImmediate(() => { if (!own(db.spaces, s.id)) return; accueil.leave(s, uid, why, joined); grands.leave(s); bots.fire(s, 'leave', { uid }); });
    delete s.members[uid];
    toUser(uid, 'space.gone', { id: s.id });
    voiceCheck(s); pushSpace(s);
  };
  const openSpace = (sid) => { const s = own(db.spaces, sid); return s?.public ? s : fail("Ce serveur n'est pas public."); };
  const TPL = {
    amis: [['Discussions', 'text', ['général', 'photos', 'idées']], ['Vocal', 'voice', ['Le canapé', 'Session jeu']]],
    jeux: [['Infos', 'text', ['annonces']], ['Discussions', 'text', ['général', 'clips', 'recherche-équipe']], ['Vocal', 'voice', ['Lobby', 'Équipe 1', 'Équipe 2']]],
    etudes: [['Infos', 'text', ['annonces']], ['Cours', 'text', ['général', 'devoirs', 'ressources']], ['Cours', 'forum', ['questions']], ['Vocal', 'voice', ['Salle de travail', 'Pause']]],
    communaute: [['Infos', 'text', ['annonces', 'règles']], ['Discussions', 'text', ['général', 'présentations']], ['Discussions', 'forum', ['entraide']], ['Vocal', 'voice', ['Salon public', 'Détente']]],
  };
  const newSpace = (uid, name, col, tpl) => {
    const s = {
      id: id(), name, color: color(col), desc: '', owner: uid, created: Date.now(),
      roles: [
        { id: 'all', name: 'Tout le monde', color: '', perms: [...DEFAULT_PERMS], pos: 0 },
        { id: id(), name: 'Modération', color: '#5fa8a0', perms: ['messages', 'kick', 'invite', 'everyone', 'send', 'files', 'voice'], pos: 1 },
      ],
      channels: (TPL[own(TPL, tpl) ? tpl : 'amis']).flatMap(([cat, type, names]) => names.map((n) => ({ id: id(), name: n, type, cat, topic: '', roles: [] }))),
      members: { [uid]: { joined: Date.now(), roles: [] } }, bans: {}, audit: [],
    };
    fix(s); for (const c of s.channels) if (['annonces', 'règles'].includes(c.name)) c.write = [s.roles[1].id];
    db.spaces[s.id] = s; audit(s, uid, "a créé le serveur");
    return s;
  };
  const post = (m, f) => {
    m = { id: id(), at: Date.now(), reactions: {}, files: [], ...m };
    const list = db.messages[m.chan] || (db.messages[m.chan] = []);
    if (list.length && m.at <= list.at(-1).at) m.at = list.at(-1).at + 1;
    list.push(m);
    (db.read[m.by] ||= {})[m.chan] = m.at;
    toChan(f, 'msg', vMsg(m)); save();
    return m;
  };
  const getMsg = (d, uid) => {
    const f = access(d.chan, uid);
    const list = db.messages[d.chan] || [];
    const i = list.findIndex((x) => x.id === d.id);
    if (i < 0) fail('Message introuvable.');
    return { f, list, i, m: list[i] };
  };
  const ownFile = (fid, uid) => { const fl = own(db.files, fid); return fl && fl.by === uid ? fl : fail('Fichier introuvable.'); };
  const cleanPerms = (s, uid, perms, before = []) => {
    if (!Array.isArray(perms)) fail('Permissions invalides.');
    const next = PERMS.filter((p) => perms.includes(p));
    for (const p of PERMS) if (next.includes(p) !== before.includes(p) && !can(s, uid, p)) fail('Tu ne peux pas donner ou retirer un droit que tu ne possèdes pas.');
    return next;
  };
  const cleanRoles = (s, list) => (Array.isArray(list) ? s.roles.filter((r) => list.includes(r.id) && r.id !== 'all').map((r) => r.id) : []);
  const mentionsIn = (text, f, uid) => {
    const names = new Set([...text.matchAll(/(?:^|[^\w@])@([a-z0-9_.-]{2,24})/gi)].map((x) => x[1].toLowerCase()));
    if (!names.size) return [];
    const all = names.has('tous') && (f.dm || can(f.s, uid, 'everyone'));
    const rs = f.s ? f.s.roles.filter((r) => r.id !== 'all' && names.has(slug(r.name)) && (r.ment || can(f.s, uid, 'everyone'))).map((r) => r.id) : [];
    return audience(f).filter((u) => u !== uid && (all || names.has(db.users[u]?.name) || (rs.length && f.s.members[u].roles.some((r) => rs.includes(r)))));
  };
  const session = (uid) => { const t = secret(); for (const [k, v] of Object.entries(db.sessions)) if (v.created < Date.now() - 7 * 864e5) delete db.sessions[k]; db.sessions[sha(t)] = { uid, created: Date.now() }; save(); return t; };
  const used = (fid) => Object.values(db.messages).some((l) => l.some((m) => m.files.some((f) => f.id === fid)));
  const dropFiles = (m) => { for (const f of m.files) if (!used(f.id)) { delete db.files[f.id]; fs.rm(path.join(filesDir, f.id), { force: true }, () => {}); } };
  const removeChan = (s, c) => {
    const gone = [c, ...s.channels.filter((y) => y.parent === c.id)]; s.channels = s.channels.filter((y) => !gone.includes(y));
    for (const g of gone) { const l = db.messages[g.id] || []; delete db.messages[g.id]; l.forEach(dropFiles); for (const [k, h] of Object.entries(db.hooks)) if (h.chan === g.id) delete db.hooks[k]; }
  };
  const moderate = (s, uid, text) => {
    if (can(s, uid, 'messages')) return; const low = text.toLowerCase(), esc = (w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (s.mod.words.some((w) => new RegExp(`(^|[^\\p{L}\\p{N}])${esc(w)}($|[^\\p{L}\\p{N}])`, 'u').test(low))) fail("Message bloqué : il contient un mot interdit dans ce serveur.");
    if (s.mod.links && /https?:\/\/|www\./i.test(text)) fail('Message bloqué : les liens sont interdits dans ce serveur.');
    if (s.mod.ments && (text.match(/(^|\s)@[\w.-]+/g) || []).length > s.mod.ments) fail('Message bloqué : trop de mentions.');
  };
  const limited = (c, key, n, ms) => { const now = Date.now(), l = ((c.lim ||= {})[key] || []).filter((t) => now - t < ms); if (l.length >= n) fail('Doucement ! Attends quelques secondes.'); l.push(now); c.lim[key] = l; };
  const slug = (v) => v.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9_.-]+/g, '-');

  /* ---------- Connexion ---------- */
  const attempts = new Map();
  const throttle = (ip) => {
    const now = Date.now(); const a = (attempts.get(ip) || []).filter((t) => now - t < 60000);
    if (a.length >= 15) fail('Trop de tentatives. Réessaie dans une minute.');
    a.push(now); attempts.set(ip, a);
  };
  const attach = (c, uid) => {
    c.uid = uid;
    if (!conns.has(uid)) conns.set(uid, new Set());
    const first = conns.get(uid).size === 0;
    conns.get(uid).add(c);
    if (first) pushUser(uid);
    return ready(uid);
  };

  const authOps = {
    'auth.hello'(_d, c) { c.nonce = secret(); return { server: db.server, nonce: c.nonce }; },
    // L'identité est une paire de clés : le mot de passe ne quitte jamais le PC de la personne.
    'auth.key'(d, c) {
      throttle(c.ip);
      const nonce = c.nonce; c.nonce = null; if (!nonce) fail('Demande expirée.');
      let ok = false, der;
      try { der = Buffer.from(String(d.pub), 'base64'); ok = der.length === 44 && crypto.verify(null, Buffer.from(`palabre-connexion\n${db.server}\n${nonce}`), { key: der, format: 'der', type: 'spki' }, Buffer.from(String(d.sig), 'base64')); } catch { ok = false; }
      if (!ok) fail('Identité refusée.');
      if (garde.banned(uidOf(der), c.ip)) fail(garde.NO); if (typeof d.minor !== 'boolean') fail('Mets Palabre à jour : ce serveur demande maintenant ton âge.');
      c.local = d.local === localKey; const uid = uidOf(der); let u = own(db.users, uid), inv = null, open = null;
      if (!u) {
        const local = d.local === localKey;
        if (d.open) open = openSpace(d.open); else if (d.invite) inv = useInvite(d.invite); else if (!local && Object.keys(db.users).length && !own(db.expect, uid)) fail("Il faut une invitation pour entrer sur ce serveur.");
        const s = open || (inv && db.spaces[inv.space]); if (s && own(s.bans, uid)) fail('Tu es banni de ce serveur.');
        if (s && !s.safe && d.minor) fail('Ce serveur est réservé aux majeurs.');
        u = addUser(uid, d.name); if (own(db.expect, uid)) { for (const by of db.expect[uid]) if (own(db.users, by)) { (db.friends[by] ||= {})[uid] = 'friend'; (db.friends[uid] ||= {})[by] = 'friend'; more.pushFriends(by); } delete db.expect[uid]; }
      } else if (d.open) open = openSpace(d.open); else if (d.invite) inv = useInvite(d.invite);
      garde.age(uid, d.minor); const token = session(uid); attach(c, uid); let joined = null;
      if (inv || open) joined = joinSpace(uid, inv, open).id; save();
      return { token, joined, ready: ready(uid) };
    },
  };
  const uidOf = (der) => 'u' + sha(der).slice(0, 26);
  const addUser = (uid, want) => {
    const base = str(want || '', 24, 'Pseudo', 2), clean = base.toLowerCase(); if (!/^[a-z0-9_.-]+$/.test(clean) || clean === 'tous') fail('Pseudo invalide.');
    let name = clean; for (let i = 2; Object.values(db.users).some((y) => y.name === name); i++) name = clean.slice(0, 20) + i;
    return (db.users[uid] = { id: uid, name, display: base, color: color(), status: 'online', created: Date.now() });
  };

  const ops = {
    'auth.logout'(d) { delete db.sessions[sha(String(d.token || ''))]; },
    'me.update'(d, uid) {
      const u = db.users[uid];
      if (d.display !== undefined) u.display = str(d.display, 32, 'Nom affiché', 1);
      if (d.pron !== undefined) u.pron = str(d.pron, 30, 'Pronoms');
      if (d.priv && typeof d.priv === 'object') u.priv = { dm: d.priv.dm !== false, fr: d.priv.fr !== false };
      if (d.banner !== undefined) u.banner = d.banner ? (ownFile(d.banner, uid).type.startsWith('image/') ? d.banner : fail('Choisis une image.')) : null;
      if (d.bio !== undefined) u.bio = str(d.bio, 300, 'Bio');
      if (d.custom !== undefined) { u.custom = str(d.custom, 60, 'Statut'); u.until = 0; }
      if (d.semo !== undefined) u.semo = emo(d.semo);
      if (d.until !== undefined) u.until = Math.max(0, Number(d.until) || 0);
      if (d.fx && typeof d.fx === 'object') u.fx = { frame: FRAMES.includes(d.fx.frame) ? d.fx.frame : club.pick(uid, 'frame', d.fx.frame), name: NAMES.includes(d.fx.name) ? d.fx.name : club.pick(uid, 'name', d.fx.name), c2: color(d.fx.c2), font: club.pick(uid, 'font', d.fx.font), ban: club.pick(uid, 'ban', d.fx.ban) };
      if (d.cam && typeof d.cam === 'object') { const c = d.cam, one = (l, v) => (l.includes(v) ? v : l[0]), n = (v, a, b, z) => { v = Math.round(Number(v)); return Number.isFinite(v) ? Math.max(a, Math.min(b, v)) : z; }, hex = (v, z) => (/^#[0-9a-f]{6}$/i.test(v || '') ? v : z); u.cam = { fr: one(CAMF, c.fr), c1: hex(c.c1, '#f0a63c'), c2: hex(c.c2, '#ef7d63'), w: n(c.w, 1, 14, 4), r: n(c.r, 0, 60, 14), sp: n(c.sp, 1, 10, 5), an: one(CAMA, c.an), ac: hex(c.ac, '#7bc88f'), am: n(c.am, 1, 10, 5), fl: one(['', 'nb', 'sepia', 'chaud', 'froid', 'vif', 'doux', 'film', 'bulle'], c.fl), nm: one(['pilule', 'centre', 'haut', 'survol'], c.nm), fit: one(['entier', 'rempli'], c.fit), em: c.em ? emo(c.em) : '' }; }
      if (Array.isArray(d.links)) u.links = d.links.map((l) => str(l, 120, 'Lien')).filter(Boolean).slice(0, 4).map((l) => (/^https?:\/\/[^\s"'<>]+$/i.test(l) ? l : fail('Un lien doit commencer par https://')));
      if (d.color !== undefined) u.color = color(d.color);
      if (d.status !== undefined && ['online', 'idle', 'dnd', 'invisible'].includes(d.status)) u.status = d.status;
      if (d.avatar !== undefined) u.avatar = d.avatar ? (ownFile(d.avatar, uid).type.startsWith('image/') ? d.avatar : fail('Choisis une image.')) : null;
      pushUser(uid); toUser(uid, 'me', { ...vUser(uid), ...mine(uid), chosen: u.status, priv: u.priv || {} });
    },

    /* Liste des serveurs de la personne, partagée entre son PC et son téléphone. Un serveur quitté ne revient pas. */
    'me.hosts'(d, uid) {
      const u = db.users[uid], ok = (l) => (Array.isArray(l) ? l : []).filter((h) => /^h[a-f0-9]{30}$/.test(h)).slice(0, 100), on = new Set(u.hosts || []), off = new Set(u.hostsOff || []);
      for (const h of ok(d.sync)) if (!off.has(h)) on.add(h); for (const h of ok(d.add)) { on.add(h); off.delete(h); } for (const h of ok(d.del)) { on.delete(h); off.add(h); }
      u.hosts = [...on].slice(-100); u.hostsOff = [...off].slice(-200); const r = { hosts: u.hosts, off: u.hostsOff }; if (d.add || d.del) toUser(uid, 'hosts', r); return r;
    },
    'me.game'(d, uid, c) {
      limited(c, 'jeu', 12, 60000); if (!d.name) { if (playing.delete(uid)) pushUser(uid); return null; }
      const name = str(d.name, 60, 'Jeu', 1), b = /^data:image\/png;base64,([A-Za-z0-9+/=]{20,60000})$/.exec(d.icon || ''); let icon = '';
      if (b) { const buf = Buffer.from(b[1], 'base64'); if (buf.subarray(0, 8).toString('hex') === '89504e470d0a1a0a') { icon = sha(buf).slice(0, 32); icons.delete(icon); icons.set(icon, buf); if (icons.size > 400) icons.delete(icons.keys().next().value); } }
      const o = playing.get(uid); playing.set(uid, { name, icon, at: o?.name === name ? o.at : Date.now() }); pushUser(uid); return null;
    },

    /* Espaces */
    'space.create'(d, uid) { const s = newSpace(uid, str(d.name, 40, 'Nom', 1), d.color, d.tpl); pushSpace(s); return { id: s.id }; },
    'space.update'(d, uid) {
      const s = space(d.space); need(s, uid, 'space');
      if (Array.isArray(d.links) && d.links.some((l) => l && !/^https?:\/\/[^\s"'<>]+$/i.test(String(l).trim()))) fail('Un lien doit commencer par https://');
      if (d.name !== undefined) s.name = str(d.name, 40, 'Nom', 1);
      if (d.desc !== undefined) s.desc = str(d.desc, 300, 'Description');
      if (d.color !== undefined) s.color = color(d.color);
      if (d.slogan !== undefined) s.slogan = str(d.slogan, 80, 'Slogan');
      if (Array.isArray(d.tags)) s.tags = [...new Set(d.tags.map((t) => str(t, 30, 'Particularité')).filter(Boolean))].slice(0, 5);
      if (Array.isArray(d.links)) s.links = d.links.map((l) => str(l, 120, 'Lien')).filter(Boolean).slice(0, 4).map((l) => (/^https?:\/\/[^\s"'<>]+$/i.test(l) ? l : fail('Un lien doit commencer par https://')));
      if (d.frame !== undefined) s.frame = FRAMES.includes(d.frame) ? d.frame : ''; if (d.c2 !== undefined) s.c2 = color(d.c2); if (d.bpos !== undefined) s.bpos = ['top', 'center', 'bottom'].includes(d.bpos) ? d.bpos : 'center';
      if (d.bnr !== undefined) s.bnr = /^[a-z]{2,12}$/.test(d.bnr) ? d.bnr : ''; if (Array.isArray(d.games)) s.games = [...new Set(d.games.map((t) => str(t, 40, 'Jeu')).filter(Boolean))].slice(0, 3);
      if (d.public !== undefined) s.public = !!d.public;
      if (d.welcome && typeof d.welcome === 'object') s.welcome = { on: !!d.welcome.on, chan: String(d.welcome.chan || ''), text: str(d.welcome.text || '', 300, 'Message') };
      audit(s, uid, "a modifié les réglages du serveur"); pushSpace(s);
    },
    'space.delete'(d, uid) {
      const s = space(d.space); if (s.owner !== uid) fail('Seul le propriétaire peut supprimer ce serveur.');
      const members = Object.keys(s.members);
      [...s.channels].forEach((c) => removeChan(s, c));
      for (const [k, i] of Object.entries(db.invites)) if (i.space === s.id) delete db.invites[k];
      delete db.spaces[s.id]; voiceCheck(s);
      members.forEach((u) => toUser(u, 'space.gone', { id: s.id }));
    },
    'space.leave'(d, uid) {
      const s = space(d.space); if (!isMember(s, uid)) fail('Serveur introuvable.');
      if (s.owner === uid) fail("Le propriétaire ne peut pas quitter son serveur. Supprime-le depuis le panel si besoin.");
      audit(s, uid, "a quitté le serveur"); dropMember(s, uid);
    },
    'space.join'(d, uid) { return { id: (d.open ? joinSpace(uid, null, openSpace(d.open)) : joinSpace(uid, useInvite(d.code))).id }; },

    /* Amis venus du réseau Palabre : le compte de ce PC autorise la personne à se connecter ici. */
    'net.friend'(d, uid, c) { if (!c.local) fail('Réservé à ce PC.'); const o = String(d.user); if (!/^u[a-f0-9]{26}$/.test(o) || o === uid) fail('Personne introuvable.'); if (own(db.users, o)) { if (db.friends[uid]?.[o] === 'friend' || db.friends[uid]?.[o] === 'block') return null; (db.friends[uid] ||= {})[o] = 'friend'; (db.friends[o] ||= {})[uid] = 'friend'; more.pushFriends(uid, o); } else { const l = (db.expect[o] ||= []); if (!l.includes(uid)) l.push(uid); } },
    'net.unfriend'(d, uid, c) { if (!c.local) fail('Réservé à ce PC.'); const o = String(d.user); if (own(db.expect, o)) delete db.expect[o]; if (db.friends[uid]?.[o] === 'friend') { delete db.friends[uid][o]; if (db.friends[o]?.[uid] === 'friend') delete db.friends[o][uid]; more.pushFriends(uid, o); } },
    'invite.look'(d) { useInvite(d.code); return null; },
    'invite.drop'(d, uid) { const i = own(db.invites, d.code); if (i && i.by === uid) delete db.invites[d.code]; },

    /* Invitations */
    'invite.create'(d, uid) {
      const s = space(d.space); need(s, uid, 'invite');
      const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
      const code = Array.from({ length: 10 }, () => abc[crypto.randomInt(abc.length)]).join('');
      const hours = Math.max(0, Math.min(8760, Number(d.hours) || 0)), max = Math.max(0, Math.min(1000, Math.floor(Number(d.max) || 0)));
      db.invites[code] = { code, space: s.id, by: uid, uses: 0, max, exp: hours ? Date.now() + hours * 3600e3 : 0, created: Date.now() };
      audit(s, uid, `a créé l'invitation ${code}`);
      return db.invites[code];
    },
    'invite.list'(d, uid) { const s = space(d.space); need(s, uid, 'space'); return Object.values(db.invites).filter((i) => i.space === s.id && (!i.exp || i.exp > Date.now())); },
    'invite.delete'(d, uid) {
      const inv = own(db.invites, d.code) || fail('Invitation introuvable.'); const s = space(inv.space); need(s, uid, 'space');
      delete db.invites[inv.code]; audit(s, uid, `a supprimé l'invitation ${inv.code}`);
    },

    /* Salons */
    'channel.create'(d, uid) {
      const s = space(d.space); need(s, uid, 'channels');
      if (s.channels.filter((c) => c.type !== 'thread').length >= 200) fail('Nombre maximum de salons atteint.');
      const c = { id: id(), name: str(d.name, 40, 'Nom', 1), type: salon.TYPES.includes(d.type) ? d.type : 'text', cat: str(d.cat || 'Discussions', 40), topic: str(d.topic || '', 200), roles: cleanRoles(s, d.roles), write: cleanRoles(s, d.write), slow: num(d.slow, 21600), limit: num(d.limit, 99), emo: emo(d.emo), tint: d.tint ? color(d.tint) : '' };
      salon.apply(s, c, d, uid); if (c.type === 'door' && !c.gate) c.gate = { label: '', role: '', code: '', style: 'bois' };
      if (['rules', 'door'].includes(c.type) && d.first !== false) s.channels.unshift(c); else s.channels.push(c);
      if (c.gate && d.lock) salon.lock(s, c, uid); audit(s, uid, `a créé le salon ${c.name}`); pushSpace(s); return { id: c.id };
    },
    'channel.update'(d, uid) {
      const s = space(d.space); need(s, uid, 'channels');
      const c = s.channels.find((x) => x.id === d.id) || fail('Salon introuvable.');
      if (d.name !== undefined) c.name = str(d.name, 40, 'Nom', 1);
      if (d.cat !== undefined) c.cat = str(d.cat, 40, 'Catégorie', 1);
      if (d.topic !== undefined) c.topic = str(d.topic, 200, 'Sujet');
      if (d.roles !== undefined) c.roles = cleanRoles(s, d.roles);
      if (d.write !== undefined) c.write = cleanRoles(s, d.write);
      if (d.slow !== undefined) c.slow = num(d.slow, 21600);
      if (d.limit !== undefined) c.limit = num(d.limit, 99);
      if (d.emo !== undefined) c.emo = emo(d.emo);
      salon.apply(s, c, d, uid); if (c.gate && d.lock) salon.lock(s, c, uid);
      if (d.tint !== undefined) c.tint = d.tint ? color(d.tint) : '';
      audit(s, uid, `a modifié le salon ${c.name}`); voiceCheck(s); pushSpace(s);
    },
    'channel.move'(d, uid) {
      const s = space(d.space); need(s, uid, 'channels');
      const i = s.channels.findIndex((x) => x.id === d.id); if (i < 0) fail('Salon introuvable.');
      const step = d.dir < 0 ? -1 : 1; let j = i + step; while (s.channels[j]?.type === 'thread') j += step; if (j < 0 || j >= s.channels.length) return;
      [s.channels[i], s.channels[j]] = [s.channels[j], s.channels[i]]; pushSpace(s);
    },
    'channel.delete'(d, uid) {
      const s = space(d.space); need(s, uid, 'channels');
      const i = s.channels.findIndex((x) => x.id === d.id); if (i < 0) fail('Salon introuvable.');
      const c = s.channels[i]; removeChan(s, c);
      audit(s, uid, `a supprimé le salon ${c.name}`); voiceCheck(s); pushSpace(s);
    },

    /* Rôles et membres */
    'role.create'(d, uid) {
      const s = space(d.space); need(s, uid, 'roles');
      if (s.roles.length >= 50) fail('Nombre maximum de rôles atteint.');
      for (const r of s.roles) if (r.pos >= 1) r.pos++;
      const r = { id: id(), name: str(d.name || 'Nouveau rôle', 32, 'Nom', 1), color: color(d.color), perms: [], pos: 1, hoist: true, ment: false };
      s.roles.push(r); audit(s, uid, `a créé le rôle ${r.name}`); pushSpace(s); return { id: r.id };
    },
    'role.update'(d, uid) {
      const s = space(d.space); need(s, uid, 'roles');
      const r = s.roles.find((x) => x.id === d.id) || fail('Rôle introuvable.');
      if (r.pos >= rank(s, uid)) fail('Ce rôle est égal ou supérieur au tien.');
      const perms = d.perms !== undefined ? cleanPerms(s, uid, d.perms, r.perms) : r.perms;
      if (r.hidden && (d.self || perms.some((p) => !plus.SAFE.includes(p)))) fail('Le rôle Mineur ne peut pas être en libre-service ni donner de droits de modération.');
      if ((d.self ?? r.self) && perms.some((p) => !plus.SAFE.includes(p))) fail('Un rôle en libre-service ne peut pas donner de droits de modération.');
      const emoR = d.emo !== undefined ? emo(d.emo) : r.emo;
      if (r.id !== 'all') { if (d.name !== undefined) r.name = str(d.name, 32, 'Nom', 1); if (d.color !== undefined) r.color = color(d.color); if (d.hoist !== undefined) r.hoist = !!d.hoist; if (d.ment !== undefined) r.ment = !!d.ment; if (d.emo !== undefined) r.emo = emoR; if (d.c2 !== undefined) r.c2 = d.c2 ? color(d.c2) : ''; if (d.self !== undefined) r.self = !!d.self; }
      r.perms = perms;
      audit(s, uid, `a modifié le rôle ${r.name}`); voiceCheck(s); pushSpace(s);
    },
    'role.move'(d, uid) {
      const s = space(d.space); need(s, uid, 'roles');
      const r = s.roles.find((x) => x.id === d.id && x.id !== 'all') || fail('Rôle introuvable.');
      const o = s.roles.find((x) => x.id !== 'all' && x.pos === r.pos + (d.dir < 0 ? 1 : -1)); if (!o) return;
      if (Math.max(r.pos, o.pos) >= rank(s, uid)) fail('Ce rôle est égal ou supérieur au tien.');
      [r.pos, o.pos] = [o.pos, r.pos]; pushSpace(s);
    },
    'role.delete'(d, uid) {
      const s = space(d.space); need(s, uid, 'roles');
      const r = s.roles.find((x) => x.id === d.id && x.id !== 'all') || fail('Rôle introuvable.');
      if (r.pos >= rank(s, uid)) fail('Ce rôle est égal ou supérieur au tien.');
      const locked = s.channels.find((c) => c.roles.length === 1 && c.roles[0] === r.id);
      if (locked) fail(`Le salon privé « ${locked.name} » n'est ouvert qu'à ce rôle. Change ses accès d'abord.`);
      s.roles = s.roles.filter((x) => x !== r); s.roles.forEach((x) => { if (x.pos > r.pos) x.pos--; });
      Object.values(s.members).forEach((m) => { m.roles = m.roles.filter((x) => x !== r.id); });
      s.levels.gifts = s.levels.gifts.filter((g) => g.role !== r.id); s.channels.forEach((c) => { if (c.gate?.role === r.id) c.gate.role = ''; }); s.bots.forEach((b) => b.rules.forEach((y) => { if (y.who === 'role:' + r.id) y.who = 'mods'; y.do.forEach((a) => { if (a.role === r.id) a.role = ''; }); }));
      s.channels.forEach((c) => { c.roles = c.roles.filter((x) => x !== r.id); });
      audit(s, uid, `a supprimé le rôle ${r.name}`); voiceCheck(s); pushSpace(s);
    },
    'member.roles'(d, uid) {
      const s = space(d.space); need(s, uid, 'roles');
      const m = own(s.members, d.user) || fail('Membre introuvable.');
      if (d.user !== uid) outrank(s, uid, d.user);
      const next = cleanRoles(s, d.roles);
      for (const r of s.roles) if (next.includes(r.id) !== m.roles.includes(r.id) && r.pos >= rank(s, uid)) fail(`Le rôle ${r.name} est égal ou supérieur au tien.`);
      m.roles = next; garde.place(s, d.user); audit(s, uid, `a changé les rôles de ${label(d.user)}`); voiceCheck(s); pushSpace(s);
    },
    'member.kick'(d, uid) {
      const s = space(d.space); need(s, uid, 'kick'); if (!isMember(s, d.user)) fail('Membre introuvable.');
      outrank(s, uid, d.user); audit(s, uid, `a expulsé ${label(d.user)}`); dropMember(s, d.user, 'kick');
    },
    'member.ban'(d, uid) {
      const s = space(d.space); need(s, uid, 'ban'); if (!isMember(s, d.user)) fail('Membre introuvable.');
      outrank(s, uid, d.user);
      s.bans[d.user] = { by: uid, at: Date.now(), reason: str(d.reason || '', 200) };
      audit(s, uid, `a banni ${label(d.user)}`); const j = garde.judge(s, uid, d.user, d.kind); if (isMember(s, d.user)) dropMember(s, d.user, 'ban'); return j;
    },
    'member.unban'(d, uid) { const s = space(d.space); need(s, uid, 'ban'); if (own(s.bans, d.user)) { delete s.bans[d.user]; audit(s, uid, `a débanni ${label(d.user)}`); } },
    'ban.list'(d, uid) { const s = space(d.space); need(s, uid, 'ban'); return Object.entries(s.bans).map(([u, b]) => ({ user: vUser(u), by: label(b.by), at: b.at, reason: b.reason })); },

    /* Messages */
    'msg.list'(d, uid) {
      const f = access(d.chan, uid);
      let list = db.messages[d.chan] || [];
      if (d.before) list = list.filter((m) => m.at < d.before);
      const page = list.slice(-50);
      const users = new Set(page.flatMap((m) => [m.by, ...Object.values(m.reactions).flat()]).filter((u) => !u.startsWith('hook-')));
      return { list: page.map((m) => garde.veil(vMsg(m), uid, f.s)), done: list.length <= 50, users: [...users].map(vUser) };
    },
    'msg.send'(d, uid, c) {
      const f = access(d.chan, uid);
      if (f.s) {
        if (quiet(f.s, uid)) fail('Tu es muet dans ce serveur pour le moment.');
        if (!canWrite(f.s, f.c, uid)) fail('Tu ne peux pas écrire ici.'); if (f.c.type === 'forum') fail('Crée un post pour écrire ici.'); if (!salon.WRITE.includes(f.c.type)) fail('On ne peut pas écrire de message dans ce type de salon.');
        moderate(f.s, uid, String(d.text || ''));
        const k = d.chan + uid, w = f.c.slow * 1000 - (Date.now() - (slow.get(k) || 0)); if (f.c.slow && w > 0 && !can(f.s, uid, 'messages')) fail(`Mode lent : attends encore ${Math.ceil(w / 1000)} s.`);
      } else if (!f.dm.group) { const o = f.dm.users.find((u) => u !== uid); if (db.friends[o]?.[uid] === 'block' || db.friends[uid]?.[o] === 'block') fail('Impossible d’écrire à cette personne.'); if (db.users[o]?.priv?.dm === false && db.friends[o]?.[uid] !== 'friend') fail('Cette personne accepte seulement les messages de ses amis.'); if (garde.minor(o) !== garde.minor(uid) && db.friends[o]?.[uid] !== 'friend') fail('Cette personne accepte seulement les messages de ses amis.'); }
      const now = Date.now(); c.sent = (c.sent || []).filter((t) => now - t < 5000);
      if (c.sent.length >= 10) fail('Doucement ! Attends quelques secondes.'); c.sent.push(now);
      let text = str(d.text || '', 4000, 'Message'); const g = plus.game(text); if (g) text = g.text;
      const files = (Array.isArray(d.files) ? d.files.slice(0, 10) : []).map((x) => { const { id: i, name, size, type } = ownFile(x, uid); return { id: i, name, size, type }; });
      if (files.length && f.s) need(f.s, uid, 'files');
      let poll;
      if (d.poll) {
        const opts = (Array.isArray(d.poll.opts) ? d.poll.opts : []).map((o) => str(o, 100, 'Choix')).filter(Boolean).slice(0, 10);
        if (opts.length < 2) fail('Il faut au moins deux choix.');
        poll = { q: str(d.poll.q, 200, 'Question', 1), multi: !!d.poll.multi, opts: opts.map((t) => ({ t, votes: [] })) };
      }
      const m = { chan: d.chan, by: uid, text, files }; if (g) m.game = g.game;
      if (d.sticker) m.sticker = (f.s || fail('Sticker indisponible ici.')).emojis.find((e) => e.id === d.sticker && e.kind === 'sticker')?.id || fail('Sticker introuvable.');
      if (d.fwd) { const { m: o } = getMsg(d.fwd, uid); m.fwd = db.users[o.by]?.display || o.as || '?'; m.text = o.text; m.files = o.files.map((y) => ({ ...y })); if (f.s) { moderate(f.s, uid, m.text); if (m.files.length) need(f.s, uid, 'files'); } }
      if (!m.text && !m.files.length && !poll && !m.sticker) fail('Message vide.');
      if (poll) m.poll = poll;
      if (f.c?.type === 'gallery' && !m.files.some((y) => y.type.startsWith('image/'))) fail('Ajoute au moins une image dans la galerie.');
      if (typeof d.reply === 'string' && (db.messages[d.chan] || []).some((x) => x.id === d.reply)) m.reply = d.reply;
      m.mentions = mentionsIn(text, f, uid);
      if (f.s && f.c.slow) slow.set(d.chan + uid, Date.now());
      const sent = post(m, f); if (!grands.onMessage(sent, f)) { plus.after(sent, f); bots.onMessage(sent, f); } return { id: sent.id };
    },
    'msg.edit'(d, uid) {
      const { f, m } = getMsg(d, uid); if (m.by !== uid || m.system || m.fwd || m.game) fail('Tu ne peux modifier que tes messages.');
      if (f.s) { if (!canWrite(f.s, f.c, uid)) fail('Tu ne peux pas écrire ici.'); moderate(f.s, uid, String(d.text || '')); }
      m.text = str(d.text, 4000, 'Message', m.files.length || m.poll ? 0 : 1); m.edited = Date.now(); m.mentions = mentionsIn(m.text, f, uid);
      toChan(f, 'msg.up', vMsg(m)); if (f.s?.big) grands.guard(m, f, true);
    },
    'msg.delete'(d, uid) {
      const { f, m, list, i } = getMsg(d, uid);
      if (m.by !== uid) { if (!f.s) fail('Tu ne peux supprimer que tes messages.'); need(f.s, uid, 'messages'); audit(f.s, uid, `a supprimé un message de ${label(m.by)} dans ${f.c.name}`); }
      list.splice(i, 1);
      dropFiles(m);
      toChan(f, 'msg.del', { chan: d.chan, id: m.id });
      if (f.s) bots.fire(f.s, 'del', { uid: m.by, f, args: m.text.slice(0, 500) });
    },
    'msg.react'(d, uid) {
      const { f, m } = getMsg(d, uid); const e = str(d.emoji, 30, 'Emoji', 1);
      if (f.s && quiet(f.s, uid)) fail('Tu es muet dans ce serveur pour le moment.');
      if (!(f.s && /^:\w+:$/.test(e) && f.s.emojis.some((y) => `:${y.name}:` === e)) && !/\p{Extended_Pictographic}|\p{Regional_Indicator}/u.test(e)) fail('Emoji invalide.');
      const l = own(m.reactions, e) || [];
      if (!l.length && Object.keys(m.reactions).length >= 20) fail('Trop de réactions différentes.');
      const n = l.includes(uid) ? l.filter((x) => x !== uid) : [...l, uid];
      if (n.length) m.reactions[e] = n; else delete m.reactions[e];
      toChan(f, 'msg.up', vMsg(m));
      if (f.s) bots.fire(f.s, n.includes(uid) ? 'react' : 'unreact', { uid, m, f, emo: e, count: n.filter((u) => u !== m.by).length });
    },
    'msg.pin'(d, uid) {
      const { f, m } = getMsg(d, uid); if (f.s) need(f.s, uid, 'messages');
      m.pinned = !m.pinned; if (f.s) audit(f.s, uid, `${m.pinned ? 'a épinglé' : 'a désépinglé'} un message dans ${f.c.name}`);
      toChan(f, 'msg.up', vMsg(m));
    },
    'msg.pins'(d, uid) { const { s } = access(d.chan, uid); return (db.messages[d.chan] || []).filter((m) => m.pinned).reverse().map((m) => garde.veil(vMsg(m), uid, s)); },
    'msg.search'(d, uid) {
      const q = str(d.q, 100, 'Recherche', 2).toLowerCase(); const out = [];
      const s = space(d.space === 'dm' ? fail('Choisis un serveur.') : d.space);
      for (const c of s.channels) if (seesChan(s, c, uid)) for (const m of db.messages[c.id] || []) if (m.text.toLowerCase().includes(q) && (!d.by || m.by === d.by) && (!d.has || (d.has === 'file' ? m.files.length : d.has === 'link' ? /https?:/.test(m.text) : m.pinned))) out.push(m);
      return out.sort((a, b) => b.at - a.at).slice(0, 40).map((m) => garde.veil(vMsg(m), uid, s));
    },
    'poll.vote'(d, uid) {
      const { f, m } = getMsg(d, uid); if (!m.poll) fail('Sondage introuvable.');
      const o = m.poll.opts[d.opt] || fail('Choix invalide.'); const had = o.votes.includes(uid);
      if (!m.poll.multi) m.poll.opts.forEach((x) => { x.votes = x.votes.filter((v) => v !== uid); });
      o.votes = had ? o.votes.filter((v) => v !== uid) : [...o.votes, uid];
      toChan(f, 'msg.up', vMsg(m));
    },
    typing(d, uid) { const f = access(d.chan, uid); audience(f).forEach((u) => u !== uid && toUser(u, 'typing', { chan: d.chan, uid })); return null; },
    read(d, uid) { access(d.chan, uid); (db.read[uid] ||= {})[d.chan] = Date.now(); toUser(uid, 'read', { chan: d.chan }); },
    'dm.open'(d, uid) {
      if (d.user === uid || !contacts(uid).has(d.user)) fail('Tu dois partager un serveur avec cette personne.');
      let dm = Object.values(db.dms).find((x) => !x.group && x.users.includes(uid) && x.users.includes(d.user));
      if (!dm) { dm = { id: id(), users: [uid, d.user], created: Date.now() }; db.dms[dm.id] = dm; more.pushDm(dm); }
      return { id: dm.id };
    },

    /* Vocal */
    'voice.join'(d, uid, c) {
      const f = access(d.chan, uid);
      if (f.s) { if (f.c.type !== 'voice') fail('Ce salon est textuel.'); need(f.s, uid, 'voice'); if (quiet(f.s, uid)) fail('Tu es muet dans ce serveur pour le moment.'); if (f.c.limit && !voice.get(d.chan)?.has(uid) && (voice.get(d.chan)?.size || 0) >= f.c.limit && !can(f.s, uid, 'vmod')) fail('Ce salon vocal est plein.'); }
      else if (f.dm.users.some((u) => db.friends[u]?.[uid] === 'block')) fail('Appel impossible.');
      const smute = voice.get(d.chan)?.get(uid)?.smute;
      for (const o of conns.get(uid) || []) if (o !== c) toConn(o, 'voice.moved', {});
      voiceLeave(uid);
      if (!voice.has(d.chan)) voice.set(d.chan, new Map());
      const ring = f.dm && !voice.get(d.chan).size;
      voice.get(d.chan).set(uid, { uid, sid: c.sid, mute: !!d.mute, deaf: !!d.deaf, cam: null, screen: null, smute: !!smute, ...(d.simple ? { simple: true } : {}), at: Date.now() });
      pushVoice(d.chan);
      if (f.s) setImmediate(() => { if (!grands.onVoice(f.s, uid, d.chan, c.sid)) bots.fire(f.s, 'voice', { uid, f, sid: c.sid }); });
      if (ring) f.dm.users.forEach((u) => u !== uid && toUser(u, 'ring', { chan: d.chan, from: uid }));
      return { sid: c.sid };
    },
    'voice.leave'(d, uid, c) { voiceLeave(uid, c.sid); return null; },
    'voice.state'(d, uid, c) {
      for (const [cid, m] of voice) {
        const p = m.get(uid); if (!p || p.sid !== c.sid) continue;
        p.mute = !!d.mute; p.deaf = !!d.deaf;
        p.cam = d.cam ? String(d.cam).slice(0, 80) : null; p.screen = d.screen ? String(d.screen).slice(0, 80) : null;
        pushVoice(cid);
      }
      return null;
    },
    'voice.signal'(d, uid, c) {
      for (const m of voice.values()) {
        const me = m.get(uid), to = m.get(d.to);
        if (me?.sid === c.sid && to) for (const o of conns.get(d.to) || []) if (o.sid === to.sid) toConn(o, 'voice.signal', { from: uid, sid: c.sid, data: d.data });
      }
      return null;
    },

    /* Panel */
    'panel.stats'(d, uid) {
      const s = space(d.space); if (!['space', 'channels', 'roles', 'kick', 'ban', 'messages'].some((p) => can(s, uid, p))) fail("Tu n'as pas accès au panel.");
      const day = new Date(); day.setHours(0, 0, 0, 0);
      const days = Array.from({ length: 14 }, (_, i) => { const x = new Date(day); x.setDate(x.getDate() - 13 + i); return { at: x.getTime(), n: 0 }; });
      const byC = {}, byU = {}; let total = 0, bytes = 0;
      for (const c of s.channels) for (const m of db.messages[c.id] || []) {
        if (m.system) continue;
        total++; byU[m.by] = (byU[m.by] || 0) + 1; m.files.forEach((x) => { bytes += x.size; });
        if (seesChan(s, c, uid)) byC[c.name] = (byC[c.name] || 0) + 1;
        for (let i = 13; i >= 0; i--) if (m.at >= days[i].at) { days[i].n++; break; }
      }
      const top = (o) => Object.entries(o).sort((a, b) => b[1] - a[1]).slice(0, 5);
      const mem = Object.keys(s.members);
      return { days, total, bytes, members: mem.length, online: mem.filter((u) => vUser(u).status !== 'offline').length, inVoice: s.channels.reduce((n, c) => n + (voice.get(c.id)?.size || 0), 0), chans: top(byC), people: top(byU) };
    },
    'panel.audit'(d, uid) { const s = space(d.space); need(s, uid, 'space'); return s.audit.map((a) => ({ ...a, by: label(a.by) })); },
  };

  const CAMF = ['sans', 'trait', 'double', 'pointille', 'degrade', 'tournant', 'neon', 'arcenciel', 'feu', 'glace', 'pellicule', 'crayon'], CAMA = ['lueur', 'sans', 'onde', 'pulse', 'rebond', 'barres', 'tour', 'etincelles', 'vibre'];
  const FRAMES = ['anneau', 'neon', 'pointilles', 'double', 'arc', 'couronne'], NAMES = ['degrade', 'lueur', 'contour'];
  const emo = (v) => { v = str(v || '', 16, 'Emoji'); return !v || /^(?:\p{Extended_Pictographic}|\p{Regional_Indicator})[\p{Extended_Pictographic}\p{Regional_Indicator}\p{Emoji_Modifier}\uFE0F\u200D]*$/u.test(v) ? v : fail('Choisis un emoji.'); };
  const slow = new Map();
  const num = (v, max) => Math.max(0, Math.min(max, Math.floor(Number(v) || 0)));
  const more = require('./extra')({ db, fail, str, id, own, vUser, toUser, toConn, toChan, space, can, need, outrank, isMember, audit, label, pushSpace, pushVoice, access, getMsg, post, contacts, ownFile, voice, findChan, seesChan, canWrite, conns, save, vMsg, dropFiles, unread, limited, moderate, removeChan, boost: (s) => club.count(s), dirty: (t) => garde.dirty(t), minor: (u) => garde.minor(u) });
  const plus = require('./plus')({ db, fail, str, id, own, toUser, space, need, isMember, audit, pushSpace, access, getMsg, post, canWrite, save, vMsg, rank, moderate, online, findChan, color, seesChan, send: (d, uid) => ops['msg.send'](d, uid, {}) });
  const salon = require('./salon')({ fail, str, own, ownFile, need, can, rank, id, audit, pushSpace, access, limited, SAFE: plus.SAFE });
  const garde = require('./garde')({ db, Err, fail, own, id, str, space, isMember, can, conns, toUser, pushSpace, audit, label, dropMember, vUser, findChan, getMsg, voiceCheck, seesChan, post, limited, save, gap });
  const club = require('./club')({ db, own, fail, space, isMember, pushUser, pushSpace, toUser, audit });
  const live = (uid) => { for (const [cid, m] of voice) if (m.has(uid)) return { cid, m, p: m.get(uid) }; return null; };
  const sons = require('./sons')({ fail, str, space, isMember, ownFile, audit, pushSpace, limited, live, quiet, access, toUser });
  const bots = require('./bots')({ db, fail, str, id, own, space, need, can, rank, audit, pushSpace, access, post, limited, save, SAFE: plus.SAFE, isMember, toUser, toConn, conns, voice, removeChan, dropMember, toChan, vMsg, dropFiles, color, ownFile, seesChan, xpLevel: plus.xpLevel, fix, mentionsIn, voiceCheck, salon, emo });
  const accueil = require('./accueil')({ db, fail, str, own, space, can, audit, pushSpace, post, toUser, toChan, dropFiles, color, ownFile, emo, rank, SAFE: plus.SAFE, mentionsIn, salon, isMember, limited, save });
  /* Fichier écrit par un bot (copie d'une demande de support). */
  const addFile = (name, type, buf, by) => { const fid = id() + crypto.randomBytes(8).toString('hex'); fs.writeFileSync(path.join(filesDir, fid), buf); db.files[fid] = { id: fid, name, size: buf.length, type, by }; return { id: fid, name, size: buf.length, type }; };
  const grands = require('./grands')({ db, fail, str, id, own, space, need, can, rank, audit, pushSpace, access, post, limited, save, SAFE: plus.SAFE, isMember, toUser, toConn, conns, voice, removeChan, dropMember, toChan, vMsg, dropFiles, color, ownFile, xpLevel: plus.xpLevel, fix, mentionsIn, voiceCheck, salon, emo, addFile, online, moderate, pushVoice, tick: tickMs });
  plus.onLevel = (s, uid, lvl, f) => bots.fire(s, 'level', { uid, lvl, f }); salon.onPass = (s, uid, f) => bots.fire(s, 'pass', { uid, f });
  Object.assign(ops, club.ops, garde.ops, sons.ops, more.ops, plus.ops, salon.ops, bots.ops, accueil.ops, grands.ops);

  /* ---------- HTTP : fichiers ---------- */
  const INLINE = /^(image\/(png|jpeg|gif|webp|avif)|audio\/[\w.+-]+|video\/(mp4|webm|ogg|quicktime))$/;
  const server = http.createServer((req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Headers', 'authorization, content-type, x-name');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (req.method === 'OPTIONS') return res.writeHead(204).end();
    const url = new URL(req.url, 'http://x');
    const hk = /^\/hook\/([a-z0-9]+)\/([a-f0-9]+)$/.exec(url.pathname);
    if (req.method === 'POST' && hk) {
      let b = ''; req.on('data', (x) => { b += x; if (b.length > 20000) req.destroy(); });
      req.on('end', () => { let j = null; try { j = JSON.parse(b); } catch { /* invalide */ } res.writeHead(j && typeof j === 'object' ? more.hook(hk[1], hk[2], j) : 400).end(); }); return;
    }
    if (req.method === 'POST' && url.pathname === '/upload') return upload(req, res);
    if (req.method === 'POST' && url.pathname === '/clip') { const s = own(db.sessions, sha(String(req.headers.authorization || ''))); if (!s) return json(res, 401, { error: 'Session expirée.' }); return sons.put(s.uid, String(req.headers['content-type'] || '').split(';')[0].toLowerCase(), req, (code, v) => { if (!res.headersSent) json(res, code, code === 200 ? { id: v } : { error: v }); }); }
    const cl = /^\/c\/([a-f0-9]{32})$/.exec(url.pathname); if (req.method === 'GET' && cl) { const k = sons.get(cl[1]); return k ? res.writeHead(200, { 'Content-Type': k.type, 'Content-Length': k.buf.length, 'Cache-Control': 'private, max-age=86400', 'Content-Security-Policy': "default-src 'none'; sandbox" }).end(k.buf) : res.writeHead(404).end(); }
    const gi = /^\/g\/([a-f0-9]{32})$/.exec(url.pathname); if (req.method === 'GET' && gi) { const b = icons.get(gi[1]); return b ? res.writeHead(200, { 'Content-Type': 'image/png', 'Cache-Control': 'private, max-age=86400' }).end(b) : res.writeHead(404).end(); }
    const m = /^\/f\/([a-z0-9]+)/.exec(url.pathname);
    if (req.method === 'GET' && m) return sendFile(m[1], req, res);
    res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Serveur Palabre');
  });
  const json = (res, code, d) => res.writeHead(code, { 'Content-Type': 'application/json', Connection: 'close' }).end(JSON.stringify(d));
  function upload(req, res) {
    const s = own(db.sessions, sha(String(req.headers.authorization || '')));
    if (!s) return json(res, 401, { error: 'Session expirée.' });
    if (Number(req.headers['content-length']) > MAX_FILE) return json(res, 413, { error: 'Fichier trop lourd (50 Mo maximum).' });
    let name = 'fichier'; try { name = decodeURIComponent(req.headers['x-name'] || name); } catch { /* nom par défaut */ }
    name = name.replace(/[\\/\u0000-\u001f]/g, '_').slice(0, 120);
    const fid = id() + crypto.randomBytes(8).toString('hex'), file = path.join(filesDir, fid), out = fs.createWriteStream(file);
    let size = 0, dead = false;
    const abort = (code, msg) => { if (dead) return; dead = true; out.destroy(); fs.rm(file, { force: true }, () => {}); if (!res.headersSent) json(res, code, { error: msg }); };
    req.on('data', (b) => { size += b.length; if (size > MAX_FILE) { abort(413, 'Fichier trop lourd (50 Mo maximum).'); req.destroy(); } });
    req.on('aborted', () => abort(400, 'Envoi interrompu.')); out.on('error', () => abort(500, 'Écriture impossible.'));
    req.pipe(out);
    out.on('finish', async () => {
      if (dead) return;
      const type = String(req.headers['content-type'] || '').split(';')[0].toLowerCase();
      let nsfw = ''; if (scan) try { nsfw = await scan(await fs.promises.readFile(file), type); } catch { nsfw = 'X'; }
      db.files[fid] = { ...(nsfw ? { nsfw } : {}), id: fid, name, size, type: /^[\w.+-]+\/[\w.+-]+$/.test(type) ? type : 'application/octet-stream', by: s.uid }; save();
      json(res, 200, { id: fid, name, size, type: db.files[fid].type });
    });
  }
  function sendFile(fid, req, res) {
    const f = own(db.files, fid), file = path.join(filesDir, fid);
    if (!f || !fs.existsSync(file)) return res.writeHead(404).end();
    const inline = INLINE.test(f.type);
    const h = { 'Content-Type': inline ? f.type : 'application/octet-stream', 'Accept-Ranges': 'bytes', 'Cache-Control': 'private, max-age=31536000, immutable', 'Content-Security-Policy': "default-src 'none'; sandbox", 'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(f.name).replace(/['()*]/g, (c) => '%' + c.charCodeAt(0).toString(16))}` };
    const r = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range || '');
    if (r && +r[1] < f.size) {
      const a = +r[1], b = Math.min(r[2] ? +r[2] : f.size - 1, f.size - 1);
      if (b >= a) { res.writeHead(206, { ...h, 'Content-Range': `bytes ${a}-${b}/${f.size}`, 'Content-Length': b - a + 1 }); return fs.createReadStream(file, { start: a, end: b }).pipe(res); }
    }
    res.writeHead(200, { ...h, 'Content-Length': f.size }); fs.createReadStream(file).pipe(res);
  }

  /* ---------- WebSocket ---------- */
  /* Passerelle vocale : seulement entre personnes présentes dans le même vocal, sans réponse ni trace. */
  const pass = (d, c) => {
    const m = voice.get(d.chan), me = m?.get(c.uid); if (!me || me.sid !== c.sid || typeof d.x !== 'string' || d.x.length > 240000) return; const now = Date.now(); if (!(now - c.pt < 1000)) { c.pt = now; c.pn = 0; } if ((c.pn += d.x.length) > 1500000) return;
    let k; if (d.k === 'a') { if (me.mute || me.deaf || me.smute) return; k = { k: 'a', n: +d.n, x: d.x, r: +d.r, c: +d.c, t: +d.t, ...(d.f === 'p' ? { f: 'p' } : {}) }; } else if (d.k === 'v' && d.id && (d.id === me.cam || d.id === me.screen)) k = { k: 'v', id: d.id, n: +d.n, key: !!d.key, x: d.x, t: +d.t, ...(d.f === 'j' ? { f: 'j' } : {}) }; else return;
    const msg = JSON.stringify({ ev: 'voice.son', d: { from: c.uid, sid: c.sid, d: k } }); for (const u of (Array.isArray(d.to) ? d.to : []).slice(0, 99)) { const to = m.get(u); if (!to || u === c.uid || (k.k === 'a' && to.deaf)) continue; for (const o of conns.get(u) || []) if (o.sid === to.sid && o.ws.readyState === 1 && o.ws.bufferedAmount < 400000) o.ws.send(msg); }
  };
  /* Adresse réelle, transmise par le tunnel de ce PC (lui seul connaît la clé). */
  const ipOf = (req) => (req.headers['x-palabre-cle'] === localKey ? String(req.headers['x-palabre-ip'] || '') : req.socket.remoteAddress); let relay = '';
  const wss = new WebSocketServer({ server, maxPayload: 256 * 1024 });
  wss.on('error', () => {});
  wss.on('connection', (ws, req) => {
    const c = { ws, sid: id(), ip: ipOf(req), uid: null, alive: true };
    ws.on('pong', () => { c.alive = true; });
    ws.on('error', () => {});
    ws.palabre = c;
    ws.on('message', async (raw) => {
      let q; try { q = JSON.parse(raw); } catch { return; }
      if (!q || typeof q !== 'object') return;
      const reply = (ok, d) => ws.readyState === 1 && ws.send(JSON.stringify({ id: q.id, ok, d }));
      try {
        const d = q.d && typeof q.d === 'object' ? q.d : {};
        if (own(authOps, q.op)) { if (c.uid || c.busy) fail('Déjà connecté.'); c.busy = true; try { return reply(true, await authOps[q.op](d, c)); } finally { c.busy = false; } }
        if (!c.uid) fail('Connecte-toi d’abord.');
        if (q.op === 'voice.son') return pass(d, c); const op = own(ops, q.op) || fail('Action inconnue.');
        garde.gate(q.op, d, c.uid);
        const r = await op(d, c.uid, c);
        if (r !== null) save();
        reply(true, r ?? null);
      } catch (e) {
        if (!(e instanceof Err)) console.error('[palabre]', q.op, e);
        reply(false, e instanceof Err ? e.message : 'Erreur interne du serveur.');
      }
    });
    ws.on('close', () => {
      if (!c.uid) return;
      voiceLeave(c.uid, c.sid);
      const set = conns.get(c.uid); set?.delete(c);
      if (!set?.size) { conns.delete(c.uid); playing.delete(c.uid); pushUser(c.uid); }
    });
  });
  const beat = setInterval(() => { for (const ws of wss.clients) { if (!ws.palabre.alive) { ws.terminate(); continue; } ws.palabre.alive = false; ws.ping(); } }, 20000);

  const listen = (p) => new Promise((ok, ko) => {
    const bad = (e) => { server.off('listening', good); ko(e); };
    const good = () => { server.off('error', bad); ok(server.address().port); };
    server.once('error', bad); server.once('listening', good); server.listen(p, host);
  });
  let real;
  for (let i = 0; ; i++) { try { real = await listen(port + i); break; } catch (e) { if (e.code !== 'EADDRINUSE' || i >= portTries) throw e; } }

  return {
    port: real, localKey, id: db.server, uidOf,
    publicSpaces: () => Object.values(db.spaces).filter((s) => s.public).map((s) => ({ adult: !s.safe, boost: club.count(s), id: s.id, name: s.name, desc: s.desc.slice(0, 120), color: s.color, n: Object.keys(s.members).length })).sort((a, b) => b.boost - a.boost).slice(0, 8),
    /* Rattache un compte de la version 0.1 (pseudo + mot de passe) à la nouvelle identité. */
    async claim(name, password, uid) {
      const u = Object.values(db.users).find((y) => y.hash && y.name === String(name).toLowerCase()); if (!u || db.users[uid] || (await scrypt(password, u.salt)) !== u.hash) return false;
      const fresh = JSON.parse(JSON.stringify(db).replaceAll(`"${u.id}"`, `"${uid}"`)); for (const k of Object.keys(db)) db[k] = fresh[k];
      delete db.users[uid].hash; delete db.users[uid].salt; saveNow(); return true;
    },
    setRelay: (r) => { relay = r; }, flush: saveNow, setList: garde.setList, setClub: club.setCfg,
    close() { clearInterval(beat); garde.stop(); more.stop(); plus.stop(); bots.stop(); accueil.stop(); grands.stop(); saveNow(); for (const ws of wss.clients) ws.terminate(); return new Promise((ok) => server.close(ok)); },
  };
}

module.exports = { createServer, PERMS };
