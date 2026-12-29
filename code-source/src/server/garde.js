'use strict';
/*
 * Protection des mineurs. Tout se passe ici, sur le serveur : rien n'est analysé sur le PC des membres, et les messages privés
 * ne sont pas lus. Entre adultes, la parole est libre : les propos et images à caractère sexuel sont bloqués seulement dans les
 * salons qu'un mineur peut voir. Un avertissement ne compte que s'il est vérifié : contenu bloqué devant un mineur, ou sanction
 * du propriétaire (sexuel ou raciste) confirmée par les messages de la personne. Au 10e : bannissement définitif, compte et IP.
 */
const crypto = require('crypto'), { check, racist } = require('../guard/mots');
const MAX = 10, KEEP = 365 * 864e5, GAP = 60000;
const KINDS = { sexuel: 'contenu à caractère sexuel', raciste: 'propos racistes', mauvais: 'mauvais comportement', autre: 'autre raison' };
const SAY = /^(msg\.(send|edit)|thread\.create|card\.(add|set)|event\.create|big\.form|member\.nick|later\.add)$/, BUILD = /^(space\.(update|images)|channel\.(create|update)|role\.(create|update)|emoji\.add|sound\.(add|edit)|bot\.save|greet\.save|big\.save|cmd\.set|widgets\.set)$/;
module.exports = (x) => {
  const { db, Err, fail, own, id, str, space, isMember, can, conns, toUser, pushSpace, audit, label, dropMember, vUser, findChan, getMsg, voiceCheck, seesChan, post, save } = x;
  const G = (db.guard ||= { strikes: {}, bans: {}, salt: crypto.randomBytes(16).toString('hex') }); let list = { bannis: [], debloques: [] };
  const net = (ip) => { let a = String(ip || '').replace(/^::ffff:/, ''); if (!a || a === '::1' || a.startsWith('127.')) return ''; if (a.includes(':')) { const [l, r = ''] = a.split('::'), L = l ? l.split(':') : [], R = r ? r.split(':') : []; a = [...L, ...Array(Math.max(0, 8 - L.length - R.length)).fill('0'), ...R].slice(0, 4).map((y) => parseInt(y || '0', 16).toString(16)).join(':'); } return a; };
  const mark = (ip) => { const a = net(ip); return a && crypto.createHmac('sha256', G.salt).update(a).digest('hex'); };
  const minor = (uid) => !!own(db.users, uid)?.minor, minorIn = (s, uid) => minor(uid) || !!own(s.members, uid)?.minor;
  const alert = (s, a) => { a = { id: id(), at: Date.now(), ...a }; s.alerts.unshift(a); s.alerts.length = Math.min(s.alerts.length, 100); toUser(s.owner, 'alert', { space: s.id, a }); };
  const seen = (s, c) => Object.keys(s.members).some((u) => minorIn(s, u) && (!c || seesChan(s, c, u)));
  /* Rappel poli, sans nommer personne et un peu plus tard, pour ne pas désigner le mineur qui vient d'entrer. */
  const soon = new Map();
  const remind = (s) => {
    if (soon.has(s.id) || Date.now() - (s.told || 0) < (x.gap ?? 3600e3)) return; soon.set(s.id, setTimeout(() => {
      soon.delete(s.id); if (!own(db.spaces, s.id) || !s.safe || !seen(s)) return; const ch = s.channels.find((c) => c.id === s.welcome.chan && c.type === 'text' && !c.adult) || s.channels.find((c) => c.type === 'text' && !c.roles.length && !c.adult); if (!ch) return; s.told = Date.now();
      post({ chan: ch.id, by: 'hook-protection', as: 'Protection', face: { emo: '🛡️' }, mentions: [], text: 'Bonjour à tous ! Ce serveur accueille aussi des mineurs. Merci de ne pas parler ici de sujets réservés aux adultes, comme la sexualité : gardez-les pour les salons réservés aux majeurs. Sinon, le propriétaire du serveur peut vous bannir. Merci pour eux !' }, { s, c: ch });
    }, x.gap ?? 60000 + crypto.randomInt(240000)));
  };
  const role = (s) => { let r = s.roles.find((y) => y.id === s.minRole); if (!r) { for (const y of s.roles) if (y.pos >= 1) y.pos++; r = { id: id(), name: 'Mineur', color: '#7fb0ee', perms: [], pos: 1, hoist: false, ment: false, hidden: true }; s.roles.push(r); s.minRole = r.id; } return r; };
  /* Place (ou retire) le rôle Mineur, visible seulement par la personne et par l'équipe du serveur. */
  const place = (s, uid, fresh) => {
    const m = own(s.members, uid); if (!m) return; const on = minorIn(s, uid);
    if (!on) { if (s.minRole) m.roles = m.roles.filter((r) => r !== s.minRole); return; }
    const r = role(s); if (!m.roles.includes(r.id)) m.roles.push(r.id); if (fresh && s.owner !== uid) { alert(s, { k: 'mineur', uid, name: label(uid) }); remind(s); }
  };
  const age = (uid, on) => { const u = db.users[uid], was = u.minor; u.minor = !!on; if (was === u.minor) return; for (const s of Object.values(db.spaces)) if (isMember(s, uid)) { if (on && !s.safe && s.owner !== uid) { dropMember(s, uid); continue; } if (on) s.safe = true; place(s, uid, on); voiceCheck(s); pushSpace(s); } };
  const live = (uid) => (G.strikes[uid] || []).filter((y) => y.at > Date.now() - KEEP);
  const banned = (uid, ip) => { if (list.debloques.includes(uid)) return false; if (own(G.bans, uid) || list.bannis.includes(uid)) return true; const k = mark(ip); return !!k && Object.entries(G.bans).some(([u, b]) => b.ips.includes(k) && !list.debloques.includes(u)); };
  const NO = "Accès refusé : ce compte ou cette connexion est banni définitivement. Si c'est une erreur, contacte la personne qui héberge le serveur.";
  const ban = (uid, why) => {
    const ips = [...new Set([...(conns.get(uid) || [])].map((c) => mark(c.ip)).filter(Boolean))]; G.bans[uid] = { at: Date.now(), why, name: label(uid), ips };
    for (const s of Object.values(db.spaces)) if (isMember(s, uid) && s.owner !== uid) { audit(s, uid, 'a été banni définitivement (10 avertissements vérifiés)'); alert(s, { k: 'ban', uid, name: label(uid), why }); dropMember(s, uid, 'ban'); }
    for (const [k, v] of Object.entries(db.sessions)) if (v.uid === uid) delete db.sessions[k];
    toUser(uid, 'appban', { uid, why }); const l = [...(conns.get(uid) || [])]; setTimeout(() => l.forEach((c) => c.ws.close()), 400); save();
  };
  const count = (uid, why, s, quiet) => { const l = live(uid); l.push({ at: Date.now(), why, space: s.id }); G.strikes[uid] = l; const n = l.length; audit(s, uid, `avertissement vérifié ${n}/${MAX} (${why})`); if (!quiet) { alert(s, { k: 'avert', uid, name: label(uid), why, n }); toUser(uid, 'strike', { n, max: MAX, why, space: s.name }); } if (n >= MAX) ban(uid, why); save(); return n; };
  const strike = (uid, why, s) => { const last = live(uid).at(-1), n = !last || Date.now() - last.at > (x.gap ?? GAP) ? count(uid, why, s) : live(uid).length; fail(n >= MAX ? NO : `Bloqué : ${why}, alors que des mineurs voient ce salon. Avertissement ${n} sur ${MAX}.`); };
  /* Cherche dans les messages publics de la personne ce qui confirme la sanction. Chaque message ne sert qu'une fois. */
  const proof = (s, uid, kind, use) => {
    if (!['sexuel', 'raciste'].includes(kind)) return []; const out = [];
    for (const c of s.channels) for (const m of db.messages[c.id] || []) if (m.by === uid && !m.cited && m.at > Date.now() - 30 * 864e5 && (kind === 'raciste' ? racist(m.text) : seen(s, c) && (check(m.text) === 'A' || m.files.some((f) => db.files[f.id]?.nsfw === 'A')))) out.push(m);
    if (use) out.forEach((m) => { m.cited = true; }); return out;
  };
  /* Sanction du propriétaire : elle compte dans les 10 seulement si l'analyse la confirme. */
  const judge = (s, by, uid, kind) => { if (s.owner !== by) return { ok: false, n: live(uid).length }; const l = proof(s, uid, kind, true); if (!l.length) return { ok: false, n: live(uid).length }; return { ok: true, n: count(uid, KINDS[kind], s, true) }; };
  const texts = (v, out = [], deep = 0) => { if (typeof v === 'string') out.push(v); else if (v && typeof v === 'object' && deep < 10) for (const y of Object.values(v)) texts(y, out, deep + 1); return out; };
  const worst = (l) => (l.includes('A') ? 'A' : l.includes('X') ? 'X' : l.includes('B') ? 'B' : '');
  const what = (f) => (f?.type?.startsWith('video/') ? 'vidéo à caractère sexuel' : 'image à caractère sexuel');
  /* Passage obligé avant chaque action qui publie quelque chose. */
  const gate = (op, d, uid) => {
    const me = op === 'me.update', say = SAY.test(op), build = BUILD.test(op); if (!me && !say && !build) return;
    let s = null, c = null; if (!me) { s = d.space && own(db.spaces, d.space); if (d.chan) { const f = findChan(d.chan); s ||= f?.s; c = f?.c || null; } if (!s || !s.safe || !isMember(s, uid)) return; if (say && !seen(s, c)) return; }
    const { chan: _c, id: _i, space: _s, ...rest0 } = d, rest = op === 'big.save' && rest0.bot ? { ...rest0, bot: { ...rest0.bot, wordL: '' } } : rest0, all = texts(rest), files = all.map((t) => own(db.files, t)).filter(Boolean); if (d.fwd && op === 'msg.send') { const { m } = getMsg(d.fwd, uid); all.push(m.text); for (const f of m.files) if (db.files[f.id]) files.push(db.files[f.id]); }
    const img = worst(files.map((f) => f.nsfw || '')), bad = files.find((f) => f.nsfw === 'A'), txt = worst([...all.map(check), op === 'msg.send' || op === 'msg.edit' ? check(all.join(' ')) : '']);
    if (img === 'A') { if (s && !me) strike(uid, what(bad), s); fail('Cette image est à caractère sexuel : elle est refusée.'); }
    if (txt === 'A') { if (say) strike(uid, 'propos à caractère sexuel', s); fail('Refusé : ce texte contient des propos à caractère sexuel.'); }
    if (img === 'X') fail("Bloqué par précaution : ce fichier n'a pas pu être vérifié. Ça ne compte pas comme un avertissement."); if (img === 'B') fail('Bloqué par précaution : ce fichier ressemble à un contenu sexuel. Ça ne compte pas comme un avertissement.');
    if (txt === 'B' && (say || me)) fail("Bloqué : un mot de ce message n'est pas autorisé ici. Ça ne compte pas comme un avertissement.");
  };
  const mine = (d, uid) => { const s = space(d.space); if (s.owner !== uid) fail('Seul le propriétaire du serveur peut faire ça.'); return s; };
  const host = (c) => c.local || fail('Réservé à la personne qui héberge ce serveur.');
  return {
    minor, minorIn, place, judge, seen, stop: () => soon.forEach(clearTimeout),
    /* Un mineur ne voit pas les anciens échanges entre adultes. */
    veil(v, uid, s) { if (!s || !minorIn(s, uid) || v.by === uid) return v; if (check(v.text) || (v.pan && check(v.pan.t + ' ' + v.pan.x)) || v.files.some((f) => db.files[f.id]?.nsfw) || (v.poll && check([v.poll.q, ...v.poll.opts.map((o) => o.t)].join(' ')))) { const { poll, sticker, pan, ...o } = v; return { ...o, text: '*Message masqué : réservé aux adultes.*', files: [], replyTo: null }; } if (v.replyTo && check(v.replyTo.text)) return { ...v, replyTo: { ...v.replyTo, text: 'Message masqué' } }; return v; },
 age, gate, banned, NO, dirty: (t) => check(t) === 'A', setList: (l) => { list = l; for (const uid of l.debloques) if (own(G.bans, uid)) { delete G.bans[uid]; delete G.strikes[uid]; } for (const uid of l.bannis) for (const c of conns.get(uid) || []) if (banned(uid)) c.ws.close(); save(); },
    /* Ce que chacun voit : le rôle Mineur et les signalements restent réservés à l'équipe. */
    view(s, uid) { const team = ['roles', 'kick', 'ban', 'timeout'].some((p) => can(s, uid, p)), hid = new Set(s.roles.filter((r) => r.hidden).map((r) => r.id)); return { safe: s.safe, alerts: s.owner === uid ? s.alerts : [], roles: s.roles.filter((r) => !r.hidden || team || own(s.members, uid)?.roles.includes(r.id)), members: Object.fromEntries(Object.entries(s.members).map(([u, m]) => { const { minor: k, warns, ok, ...o } = m; return [u, { ...o, roles: team || u === uid ? m.roles : m.roles.filter((r) => !hid.has(r)), ...(s.owner === uid ? { minor: k, warns } : {}), ...(u === uid ? { ok } : {}) }]; })) }; },
    ops: {
      'safe.set'(d, uid) {
        const s = mine(d, uid); if (!d.on) { if (minor(uid)) fail('Un mineur ne peut pas désactiver la protection.'); const n = Object.keys(s.members).filter((u) => minorIn(s, u)).length; if (n) fail(`${n} mineur${n > 1 ? 's sont' : ' est'} dans ce serveur : la protection doit rester active. Un serveur sans protection est réservé aux majeurs.`); }
        s.safe = !!d.on; audit(s, uid, s.safe ? 'a activé la protection' : 'a désactivé la protection (serveur réservé aux majeurs)'); pushSpace(s);
      },
      'safe.ok'(d, uid) { const s = space(d.space), m = own(s.members, uid) || fail('Serveur introuvable.'); m.ok = Date.now(); },
      'safe.seen'(d, uid) { const s = mine(d, uid); s.alerts.forEach((a) => { a.seen = true; }); pushSpace(s); },
      'member.minor'(d, uid) { const s = mine(d, uid), m = own(s.members, d.user) || fail('Membre introuvable.'); if (d.user === uid) fail('Tu ne peux pas faire ça sur toi.'); if (!d.on && minor(d.user)) fail('Cette personne a déclaré être mineure.'); if (d.on && !s.safe) fail('Active d’abord la protection : ce serveur est réservé aux majeurs.'); m.minor = !!d.on; place(s, d.user); audit(s, uid, `a ${d.on ? 'placé' : 'retiré'} ${label(d.user)} ${d.on ? 'dans' : 'de'} Mineur`); voiceCheck(s); pushSpace(s); },
      /* Sanction décidée par le propriétaire, par exemple après des propos en vocal. */
      'member.warn'(d, uid) {
        const s = mine(d, uid), m = own(s.members, d.user) || fail('Membre introuvable.'); if (d.user === uid) fail('Tu ne peux pas t’avertir toi-même.'); const kind = own(KINDS, d.kind) ? d.kind : 'autre', why = str(d.why || '', 200, 'Raison') || KINDS[kind];
        m.warns = [...(m.warns || []), { at: Date.now(), why, kind }].slice(-50); audit(s, uid, `a averti ${label(d.user)} : ${why}`); const j = judge(s, uid, d.user, kind); if (j.n < MAX) toUser(d.user, 'strike', { n: j.ok ? j.n : 0, max: MAX, why, space: s.name, by: true }); if (isMember(s, d.user)) pushSpace(s); return j;
      },
      /* Signalement par un membre : il est transmis au propriétaire, qui décide. Seul, il ne sanctionne personne. */
      'report.send'(d, uid, c) {
        x.limited(c, 'signaler', 5, 600000); const s = space(d.space); if (!isMember(s, uid) || !isMember(s, d.user)) fail('Membre introuvable.'); if (d.user === uid) fail('Tu ne peux pas te signaler toi-même.'); if (d.user === s.owner) fail('Cette personne est propriétaire du serveur : bloque-la, quitte le serveur et parles-en à un adulte. En France, appelle le 3018.');
        if (s.alerts.some((a) => a.k === 'signal' && !a.done && a.uid === d.user && a.by === uid)) fail('Tu as déjà signalé cette personne. Le propriétaire va regarder.'); const kind = own(KINDS, d.kind) ? d.kind : 'autre', desc = str(d.desc || '', 1000, 'Description', 20); let quote = ''; if (d.msg) { const { m } = getMsg({ chan: d.chan, id: d.msg }, uid); if (m.by === d.user && findChan(d.chan)?.s === s) quote = m.text.slice(0, 300) || 'Pièce jointe'; }
        alert(s, { k: 'signal', uid: d.user, name: label(d.user), by: uid, byName: label(uid), kind, why: KINDS[kind], desc, quote, found: proof(s, d.user, kind).length });
      },
      'report.close'(d, uid) { const s = mine(d, uid), a = s.alerts.find((y) => y.id === d.id && y.k === 'signal') || fail('Signalement introuvable.'); a.done = d.abuse ? 'abus' : 'vu'; if (d.abuse && isMember(s, a.by)) { const m = s.members[a.by]; m.warns = [...(m.warns || []), { at: Date.now(), why: 'signalement abusif', kind: 'autre' }].slice(-50); toUser(a.by, 'strike', { n: 0, max: MAX, why: 'signalement jugé abusif', space: s.name, by: true }); } audit(s, uid, `a classé un signalement${d.abuse ? ' (abusif)' : ''}`); pushSpace(s); },
      'host.bans'(_d, _u, c) { host(c); return Object.entries(G.bans).map(([uid, b]) => ({ uid, name: b.name, at: b.at, why: b.why, ip: b.ips.length })); },
      'host.unban'(d, _u, c) { host(c); delete G.bans[d.user]; delete G.strikes[d.user]; },
    },
  };
};
