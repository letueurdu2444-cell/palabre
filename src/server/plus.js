'use strict';
/* Fonctions propres à Palabre : niveaux, rôles en libre-service, commandes, tableaux, envois programmés, rappels, favoris. */
const crypto = require('crypto');
const SAFE = ['invite', 'send', 'files', 'voice'];
module.exports = (x) => {
  const { db, fail, str, id, own, toUser, space, need, isMember, audit, pushSpace, access, getMsg, post, canWrite, save, vMsg, rank, moderate, online, findChan, color, seesChan } = x;
  const api = {};
  const levelOf = (xp) => Math.floor(Math.sqrt((xp || 0) / 50));
  const when = (at) => { const t = Number(at); if (!(t > Date.now() + 5000)) fail('Choisis un moment à venir.'); if (t > Date.now() + 366 * 864e5) fail('Un an maximum.'); return t; };
  const board = (d, uid) => { const f = access(d.chan, uid); if (f.c?.type !== 'board') fail('Tableau introuvable.'); if (!canWrite(f.s, f.c, uid)) fail('Tu ne peux pas modifier ce tableau.'); f.c.cards ??= []; return f; };
  const ops = {
    'role.self'(d, uid) {
      const s = space(d.space), m = own(s.members, uid) || fail('Serveur introuvable.'), r = s.roles.find((y) => y.id === d.role && y.self) || fail('Ce rôle ne se choisit pas soi-même.');
      if (r.perms.some((p) => !SAFE.includes(p))) fail('Ce rôle donne des droits de modération : demande à un responsable.');
      m.roles = m.roles.includes(r.id) ? m.roles.filter((y) => y !== r.id) : [...m.roles, r.id]; pushSpace(s);
    },
    'levels.set'(d, uid) {
      const s = space(d.space); need(s, uid, 'space'); const gifts = (Array.isArray(d.gifts) ? d.gifts : []).slice(0, 20).map((g) => ({ lvl: Math.max(1, Math.min(100, Math.floor(Number(g.lvl) || 1))), role: String(g.role) })).filter((g) => s.roles.some((r) => r.id === g.role && r.id !== 'all'));
      const before = new Set(s.levels.gifts.map((g) => g.role)); if (gifts.some((g) => !before.has(g.role))) need(s, uid, 'roles');
      for (const g of gifts) if (!before.has(g.role) && s.roles.find((r) => r.id === g.role).pos >= rank(s, uid)) fail('Un de ces rôles est égal ou supérieur au tien.');
      s.levels = { on: !!d.on, say: !!d.say, gifts }; audit(s, uid, 'a modifié les niveaux'); pushSpace(s);
    },
    'levels.reset'(d, uid) { const s = space(d.space); need(s, uid, 'space'); for (const m of Object.values(s.members)) m.xp = 0; audit(s, uid, 'a remis les niveaux à zéro'); pushSpace(s); },
    'cmd.set'(d, uid) {
      const s = space(d.space); need(s, uid, 'space'); const name = str(d.name, 24, 'Nom', 2).toLowerCase().replace(/^!/, ''); if (!/^[a-z0-9_-]+$/.test(name)) fail('Nom : lettres sans accent, chiffres, tiret et _ uniquement.');
      s.cmds = s.cmds.filter((c) => c.name !== name); if (!d.del) { if (s.cmds.length >= 100) fail('100 commandes maximum.'); s.cmds.push({ name, text: str(d.text, 1500, 'Réponse', 1) }); s.cmds.sort((a, b) => a.name.localeCompare(b.name)); }
      audit(s, uid, `${d.del ? 'a supprimé' : 'a enregistré'} la commande !${name}`); pushSpace(s);
    },
    'space.look'(d, uid) { const s = space(d.space); need(s, uid, 'space'); s.look = d.on ? { theme: String(d.theme || 'nuit').slice(0, 20), accent: color(d.accent) } : null; s.bot = str(d.bot || 'Assistant', 32, 'Nom de l’assistant'); audit(s, uid, 'a changé le style du serveur'); pushSpace(s); },

    /* Tableaux de tâches */
    'card.add'(d, uid) { const { s, c } = board(d, uid); if (c.cards.length >= 500) fail('Tableau plein.'); c.cards.push({ id: id(), t: str(d.t, 200, 'Tâche', 1), col: 0, by: uid, who: null, at: Date.now() }); pushSpace(s); },
    'card.set'(d, uid) {
      const { s, c } = board(d, uid), i = c.cards.findIndex((y) => y.id === d.id); if (i < 0) fail('Carte introuvable.'); const k = c.cards[i];
      if (d.t !== undefined) k.t = str(d.t, 200, 'Tâche', 1); if (d.who !== undefined) k.who = d.who && isMember(s, d.who) ? d.who : null; if (d.tint !== undefined) k.tint = d.tint ? color(d.tint) : null;
      if (d.col !== undefined) { k.col = Math.max(0, Math.min(2, Math.floor(Number(d.col) || 0))); c.cards.splice(i, 1); const j = d.before ? c.cards.findIndex((y) => y.id === d.before) : -1; if (j < 0) c.cards.push(k); else c.cards.splice(j, 0, k); }
      pushSpace(s);
    },
    'card.del'(d, uid) { const { s, c } = board(d, uid); c.cards = c.cards.filter((y) => y.id !== d.id); pushSpace(s); },

    /* Envois programmés, rappels, favoris */
    'later.add'(d, uid) { const f = access(d.chan, uid); if (f.s && !canWrite(f.s, f.c, uid)) fail('Tu ne peux pas écrire ici.'); if (db.later.filter((l) => l.uid === uid).length >= 50) fail('50 messages programmés maximum.'); if (f.s) moderate(f.s, uid, String(d.text || '')); db.later.push({ id: id(), uid, chan: d.chan, text: str(d.text, 4000, 'Message', 1), at: when(d.at) }); },
    'remind.add'(d, uid) { if (db.rem.filter((l) => l.uid === uid).length >= 100) fail('100 rappels maximum.'); if (d.chan) access(d.chan, uid); db.rem.push({ id: id(), uid, chan: d.chan || null, msg: typeof d.id === 'string' ? d.id : null, text: str(d.text || 'Rappel', 300, 'Texte'), at: when(d.at) }); },
    'plan.list'(_d, uid) { const m = (l) => l.filter((y) => y.uid === uid).sort((a, b) => a.at - b.at); return { later: m(db.later), rem: m(db.rem) }; },
    'plan.del'(d, uid) { for (const k of ['later', 'rem']) db[k] = db[k].filter((y) => !(y.id === d.id && y.uid === uid)); },
    'fav.toggle'(d, uid) { const { m } = getMsg(d, uid), l = (db.favs[uid] ||= []), i = l.findIndex((y) => y.id === m.id); if (i >= 0) { l.splice(i, 1); return { on: false }; } if (l.length >= 300) fail('300 favoris maximum.'); l.unshift({ chan: d.chan, id: m.id }); return { on: true }; },
    'fav.list'(_d, uid) { return (db.favs[uid] || []).flatMap((f) => { const c = findChan(f.chan); if (!c || (c.dm ? !c.dm.users.includes(uid) : !seesChan(c.s, c.c, uid))) return []; const m = (db.messages[f.chan] || []).find((y) => y.id === f.id); return m ? [vMsg(m)] : []; }); },
  };
  /* Après chaque message : expérience, passage de niveau, commandes !nom */
  const last = new Map();
  function after(m, f) {
    const { s } = f; if (!s) return; const mem = own(s.members, m.by), k = s.id + m.by;
    const cmd = /^!([a-z0-9_-]{2,24})$/i.exec(m.text || ''), c = cmd && s.cmds.find((y) => y.name === cmd[1].toLowerCase());
    if (c) post({ chan: m.chan, by: 'hook-bot', as: s.bot, text: c.text.replaceAll('{membre}', '@' + db.users[m.by].name), mentions: [] }, f);
    if (!s.levels.on || !mem || Date.now() - (last.get(k) || 0) < 30000) return; last.set(k, Date.now());
    const a = levelOf(mem.xp); mem.xp = (mem.xp || 0) + 10 + crypto.randomInt(11); const b = levelOf(mem.xp); if (b <= a) return;
    for (const g of s.levels.gifts) if (g.lvl <= b && !mem.roles.includes(g.role) && s.roles.some((r) => r.id === g.role)) mem.roles.push(g.role);
    pushSpace(s); api.onLevel?.(s, m.by, b, f); if (s.levels.say) post({ chan: m.chan, by: m.by, text: '', system: 'level', lvl: b, mentions: [] }, f);
  }
  /* « /de 20 » : tiré par le serveur, donc impossible à truquer. */
  function game(text) {
    const r = /^\/(?:de|dé)(?:\s+(\d{1,4}))?$/i.exec(text); if (r) { const n = Math.max(2, Number(r[1]) || 6); return { text: `**${crypto.randomInt(n) + 1}** sur un dé à ${n} faces`, game: '🎲' }; }
    if (/^\/pile$/i.test(text)) return { text: crypto.randomInt(2) ? '**Pile**' : '**Face**', game: '🪙' };
    const c = /^\/choisir\s+(.+)$/is.exec(text); if (c) { const l = c[1].split(/[,|]/).map((y) => y.trim()).filter(Boolean); if (l.length < 2) fail('Exemple : /choisir pizza, burger, sushi'); return { text: `**${l[crypto.randomInt(l.length)]}** (parmi ${l.join(', ')})`, game: '🎯' }; }
    return null;
  }
  const tick = setInterval(() => {
    const now = Date.now();
    for (const l of db.later.filter((y) => y.at <= now)) { db.later = db.later.filter((y) => y !== l); save(); try { const f = access(l.chan, l.uid); if (f.s && !canWrite(f.s, f.c, l.uid)) fail(''); x.send({ chan: l.chan, text: l.text }, l.uid); } catch { toUser(l.uid, 'reminder', { text: 'Un message programmé n’a pas pu partir : ' + l.text.slice(0, 80), chan: null }); } }
    for (const r of db.rem.filter((y) => y.at <= now && online(y.uid))) { db.rem = db.rem.filter((y) => y !== r); save(); toUser(r.uid, 'reminder', { text: r.text, chan: r.chan, id: r.msg }); }
  }, 3000);
  return Object.assign(api, { ops, after, game, SAFE, xpLevel: levelOf, stop: () => clearInterval(tick) });
};
