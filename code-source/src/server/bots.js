'use strict';
/*
 * Plugins et bots : des règles « quand… si… alors… », sans aucun code à exécuter.
 * Un plugin partagé ne peut donc faire que ce qui est listé ici. Les responsables ne sont jamais sanctionnés par un bot.
 */
const crypto = require('crypto');
const WHEN = ['join', 'leave', 'msg', 'words', 'links', 'caps', 'spam', 'cmd', 'react', 'unreact', 'level', 'pass', 'voice', 'button', 'daily', 'every', 'del'];
const DO = ['say', 'whisper', 'react', 'delete', 'role', 'unrole', 'timeout', 'warn', 'kick', 'thread', 'pin', 'xp', 'poll', 'event', 'give', 'ticket', 'close', 'copy', 'bday', 'room', 'quiz', 'count', 'warns', 'unwarn'];
const pick = (l) => l[crypto.randomInt(l.length)], low = (v) => String(v || '').toLowerCase();
const span = (v) => { const m = /^(\d{1,4})\s*(m|min|h|j)$/i.exec(v || ''); return m ? m[1] * { m: 6e4, h: 36e5, j: 864e5 }[m[2][0].toLowerCase()] : 0; };
module.exports = (x) => {
  const { db, fail, str, id, own, space, need, can, rank, audit, pushSpace, access, post, limited, save, SAFE, isMember, toUser, toConn, conns, voice, removeChan, dropMember, toChan, vMsg, dropFiles, color, ownFile, seesChan, xpLevel, fix, mentionsIn, voiceCheck, salon, emo } = x;
  const num = (v, a, b, z) => { const n = Math.floor(Number(v)); return Number.isFinite(n) ? Math.max(a, Math.min(b, n)) : z; };
  const data = (s) => (s.botdata ||= { warns: {}, bdays: {}, gives: [], stars: {}, days: {}, tickets: {} });
  const chan = (s, v) => (s.channels.some((c) => c.id === v) ? v : '');

  function clean(s, uid, d, old) {
    const role = (v) => { const r = s.roles.find((y) => y.id === v && y.id !== 'all'); if (!r) return ''; if (r.pos >= rank(s, uid)) fail(`Le rôle ${r.name} est égal ou supérieur au tien.`); return r.id; };
    const rules = (Array.isArray(d.rules) ? d.rules : []).slice(0, 30).map((r) => {
      const w = r?.when || {}; if (!WHEN.includes(w.k)) fail('Déclencheur inconnu.');
      const who = /^(all|mods)$/.test(r.who) ? r.who : /^role:/.test(r.who || '') && s.roles.some((y) => 'role:' + y.id === r.who) ? r.who : 'all';
      if (w.k === 'daily' && !/^([01]?\d|2[0-3]):[0-5]\d$/.test(w.v || '')) fail('Donne une heure, par exemple 18:30.');
      if (w.k === 'cmd' && !/^[a-z0-9_-]{2,24}$/.test(low(w.v).replace(/^!/, ''))) fail('Commande : 2 à 24 lettres sans accent, chiffres, tiret ou _.');
      const acts = (Array.isArray(r.do) ? r.do : []).slice(0, 8).map((a) => {
        if (!DO.includes(a?.k)) fail('Action inconnue.'); const o = { k: a.k, t: str(a.t || '', 2000, 'Texte'), ch: chan(s, a.ch), n: num(a.n, 0, 100000, 0), tgt: a.tgt === 'mention' ? 'mention' : 'author' };
        if (['role', 'unrole', 'ticket'].includes(a.k)) { o.role = role(a.role); const y = s.roles.find((z) => z.id === o.role); if (a.k !== 'ticket' && o.tgt === 'author' && y?.perms.some((p) => !SAFE.includes(p))) fail('Un bot ne peut pas donner tout seul un rôle de modération.'); }
        if (a.k === 'react') o.emo = emo(a.emo || '') || fail('Choisis un emoji pour la réaction.'); if (a.k === 'say') o.btns = (Array.isArray(a.btns) ? a.btns : []).map((b) => str(b, 40, 'Bouton')).filter(Boolean).slice(0, 5);
        return o;
      });
      return { id: /^[a-z0-9]{6,40}$/.test(r.id || '') ? r.id : id(), when: { k: w.k, v: str(w.v || '', 1000, 'Texte'), ch: chan(s, w.ch), n: num(w.n, 0, 100000, 0) }, who, cd: num(r.cd, 0, 86400, 0), pct: num(r.pct, 1, 100, 100), do: acts };
    });
    let img = ''; if (d.img) img = d.img === old?.img ? d.img : /^image\//.test(ownFile(d.img, uid).type) ? d.img : fail('Choisis une image.');
    return { id: old?.id || id(), key: String(d.key || '').slice(0, 24), name: str(d.name, 32, 'Nom', 1), emo: emo(d.emo || '🤖'), img, color: color(d.color), on: d.on !== false, rules };
  }

  /* ---------- Moteur ---------- */
  const cool = new Map(), burst = new Map(), flood = new Map(), quiz = new Map(), counts = new Map();
  const fill = (t, c) => String(t).replace(/\{hasard:((?:[^{}]|\{\w+\})+)\}/g, (_, l) => pick(l.split('/')).trim()).replace(/\{(\w+)\}/g, (all, k) => ({ membre: c.uid && db.users[c.uid] ? '@' + db.users[c.uid].name : '', pseudo: c.uid ? c.s.members[c.uid]?.nick || db.users[c.uid]?.display || '' : '', serveur: c.s.name, nombre: Object.keys(c.s.members).length, salon: c.f?.c?.name || '', texte: c.args || '', niveau: xpLevel(c.s.members[c.uid]?.xp), avertissements: data(c.s).warns[c.tgt || c.uid] || 0, cible: c.tgt ? '@' + db.users[c.tgt].name : '' })[k] ?? all);
  const say = (c, chanId, text, more = {}) => { const ch = c.s.channels.find((y) => y.id === chanId && salon.WRITE.includes(y.type) && y.type !== 'gallery'); if (!ch) return null; const f = { s: c.s, c: ch }; return post({ chan: ch.id, by: 'hook-' + c.b.id, as: c.b.name, face: { emo: c.b.emo, img: c.b.img, color: c.b.color }, text: text.slice(0, 4000), mentions: text ? mentionsIn(text, f, '') : [], ...more }, f); };
  const first = (s) => s.channels.find((c) => c.type === 'text' && !c.write.length)?.id;
  const whisper = (c, uid, text) => toUser(uid, 'bot.say', { space: c.s.id, name: c.b.name, emo: c.b.emo, text });
  const immune = (s, uid) => s.owner === uid || can(s, uid, 'messages');
  const react = (f, m, e, by) => { const l = own(m.reactions, e) || []; if (l.includes(by) || Object.keys(m.reactions).length >= 20) return; m.reactions[e] = [...l, by]; toChan(f, 'msg.up', vMsg(m)); };
  const mute = (c, uid, min) => { const m = own(c.s.members, uid); if (!m || immune(c.s, uid)) return; m.until = Date.now() + Math.max(1, Math.min(40320, min || 5)) * 60000; voiceCheck(c.s); audit(c.s, 'bot', `${c.b.name} a rendu ${db.users[uid].display} muet`); c.push = true; };
  const NEED = { role: 'roles', unrole: 'roles', timeout: 'timeout', warn: 'timeout', unwarn: 'timeout', kick: 'kick' };

  const ACT = {
    say(a, c) { say(c, a.ch || c.f?.c?.id || first(c.s), fill(a.t, c), a.btns?.length ? { btns: a.btns } : {}); },
    whisper(a, c) { if (c.uid) whisper(c, c.uid, fill(a.t, c)); },
    react(a, c) { if (c.m) react(c.f, c.m, a.emo, 'hook-' + c.b.id); },
    delete(a, c) { const l = c.m && db.messages[c.m.chan], i = l ? l.indexOf(c.m) : -1; if (i < 0) return; l.splice(i, 1); dropFiles(c.m); toChan(c.f, 'msg.del', { chan: c.m.chan, id: c.m.id }); },
    role(a, c) { const m = own(c.s.members, c.who); if (m && a.role && c.s.roles.some((r) => r.id === a.role) && !m.roles.includes(a.role)) { m.roles.push(a.role); c.push = true; } },
    unrole(a, c) { const m = own(c.s.members, c.who); if (m?.roles.includes(a.role)) { m.roles = m.roles.filter((r) => r !== a.role); c.push = true; } },
    timeout(a, c) { mute(c, c.who, a.n); },
    warn(a, c) {
      if (!own(c.s.members, c.who) || immune(c.s, c.who)) return; const w = data(c.s).warns, max = a.n || 3; w[c.who] = (w[c.who] || 0) + 1; whisper(c, c.who, `Avertissement ${Math.min(w[c.who], max)} sur ${max}. ${fill(a.t, c)}`); audit(c.s, 'bot', `${c.b.name} a averti ${db.users[c.who].display} (${w[c.who]}/${max})`);
      if (w[c.who] >= max) { w[c.who] = 0; mute(c, c.who, 60); }
    },
    unwarn(a, c) { delete data(c.s).warns[c.who]; },
    warns(a, c) { const u = c.tgt || c.uid; say(c, c.f.c.id, `${db.users[u].display} : ${data(c.s).warns[u] || 0} avertissement(s).`); },
    kick(a, c) { if (!own(c.s.members, c.who) || immune(c.s, c.who)) return; audit(c.s, 'bot', `${c.b.name} a expulsé ${db.users[c.who].display}`); dropMember(c.s, c.who, 'kick'); },
    thread(a, c) { if (!c.m || c.f.c.type !== 'text' || c.m.thread) return; const t = fix({ channels: [{ id: id(), type: 'thread', parent: c.f.c.id, name: (fill(a.t, c) || c.m.text || 'Discussion').slice(0, 60), by: c.uid, at: Date.now(), cat: '', topic: '', roles: [] }], roles: [] }).channels[0]; c.s.channels.push(t); c.m.thread = t.id; toChan(c.f, 'msg.up', vMsg(c.m)); c.push = true; },
    pin(a, c) { if (c.m) { c.m.pinned = true; toChan(c.f, 'msg.up', vMsg(c.m)); } },
    xp(a, c) { const m = own(c.s.members, c.uid); if (m) { m.xp = (m.xp || 0) + Math.min(1000, a.n || 10); c.push = true; } },
    poll(a, c) { const [q, ...o] = (c.args || fill(a.t, c)).split('|').map((y) => y.trim()).filter(Boolean); if (!q) return; say(c, a.ch || c.f?.c?.id || first(c.s), '', { poll: { q: q.slice(0, 200), multi: false, opts: (o.length > 1 ? o : ['Oui', 'Non']).slice(0, 10).map((t) => ({ t: t.slice(0, 100), votes: [] })) } }); },
    event(a, c) { const m = /^(\S+)\s+([\s\S]+)$/.exec(c.args || ''), t = m && span(m[1]); if (!t) return whisper(c, c.uid, 'Exemple : 2h Soirée jeux'); if (c.s.events.length < 100) { c.s.events.push({ id: id(), name: m[2].slice(0, 80), desc: '', place: '', at: Date.now() + t, by: c.uid, going: [c.uid] }); c.s.events.sort((y, z) => y.at - z.at); c.push = true; say(c, a.ch || c.f.c.id, `📅 **${m[2].slice(0, 80)}** est dans l'agenda.`); } },
    give(a, c) { const m = /^(\S+)\s+([\s\S]+)$/.exec(c.args || ''), t = m && span(m[1]); if (!t) return whisper(c, c.uid, 'Exemple : 10m Un jeu surprise'); if (data(c.s).gives.length >= 20) return; const g = { id: id(), at: Date.now() + t, prize: m[2].slice(0, 200), in: [], bot: c.b.id }; const p = say(c, a.ch || c.f.c.id, `🎁 **${g.prize}**\nClique pour participer. Tirage dans ${m[1]}.`, { btns: ['Participer'], give: g.id }); if (p) { g.chan = p.chan; data(c.s).gives.push(g); } },
    ticket(a, c) { const t = data(c.s).tickets; const had = Object.keys(t).find((k) => t[k] === c.uid && c.s.channels.some((y) => y.id === k)); if (had) return whisper(c, c.uid, 'Tu as déjà une demande ouverte.'); if (c.s.channels.length >= 400) return; const ch = { id: id(), type: 'text', name: ('demande-' + db.users[c.uid].name).slice(0, 40), cat: 'Demandes', topic: '', roles: a.role ? [a.role] : [], only: [c.uid] }; fix({ channels: [ch], roles: [] }); c.s.channels.push(ch); t[ch.id] = c.uid; pushSpace(c.s); say(c, ch.id, fill(a.t, c) || `Salut @${db.users[c.uid].name}, explique ta demande ici. Un responsable va te répondre.`, { btns: ['Fermer la demande'] }); toUser(c.uid, 'bot.open', { chan: ch.id }); },
    close(a, c) { const t = data(c.s).tickets, ch = c.f?.c; if (!ch || !own(t, ch.id) || !(t[ch.id] === c.uid || can(c.s, c.uid, 'messages') || ch.roles.some((r) => c.s.members[c.uid]?.roles.includes(r)))) return; delete t[ch.id]; removeChan(c.s, ch); audit(c.s, 'bot', `${c.b.name} a fermé ${ch.name}`); c.push = true; },
    copy(a, c) { if (!c.m || !a.ch || c.m.chan === a.ch || data(c.s).stars[c.m.id]) return; data(c.s).stars[c.m.id] = 1; const u = db.users[c.m.by]; say(c, a.ch, `⭐ **${u?.display || c.m.as || '?'}** dans ${c.f.c.name}\n${c.m.text}`, { files: c.m.files.map((y) => ({ ...y })) }); },
    bday(a, c) { const m = /^(\d{1,2})[/-](\d{1,2})$/.exec((c.args || '').trim()); if (!m || m[1] < 1 || m[1] > 31 || m[2] < 1 || m[2] > 12) return whisper(c, c.uid, 'Exemple : 12/05'); data(c.s).bdays[c.uid] = `${+m[1]}/${+m[2]}`; whisper(c, c.uid, 'C’est noté !'); },
    room(a, c) { if (!c.uid || c.s.channels.length >= 400) return; const src = c.f.c, ch = { id: id(), type: 'voice', name: (fill(a.t, c) || 'Chez ' + (c.s.members[c.uid].nick || db.users[c.uid].display)).slice(0, 40), cat: src.cat, topic: '', roles: [...src.roles], temp: Date.now(), deco: src.deco || null }; fix({ channels: [ch], roles: [] }); ch.limit = Math.min(99, a.n); c.s.channels.splice(c.s.channels.indexOf(src) + 1, 0, ch); pushSpace(c.s); for (const o of conns.get(c.uid) || []) if (o.sid === c.sid) toConn(o, 'voice.go', { chan: ch.id, quiet: true }); },
    quiz(a, c) { const l = a.t.split('\n').map((y) => y.split('=').map((z) => z.trim())).filter((y) => y[0] && y[1]); if (!l.length) return; const [q, r] = pick(l), to = c.f.c.id; if (quiz.get(to)?.end > Date.now()) return; quiz.set(to, { r: low(r), show: r, end: Date.now() + 45000, b: c.b, s: c.s.id, xp: a.n }); say(c, to, `❓ ${q}\nPremière bonne réponse en 45 secondes.`); },
    count(a, c) { if (!c.m) return; const k = c.f.c.id, st = counts.get(k) || own(data(c.s), 'count_' + k) || { n: 0, by: '' }, v = Number(c.m.text.trim()); if (!Number.isInteger(v)) return; if (v === st.n + 1 && st.by !== c.uid) { const z = { n: v, by: c.uid }; counts.set(k, z); data(c.s)['count_' + k] = z; if (v % 10 === 0) react(c.f, c.m, '🎉', 'hook-' + c.b.id); } else { counts.set(k, { n: 0, by: '' }); data(c.s)['count_' + k] = { n: 0, by: '' }; react(c.f, c.m, '❌', 'hook-' + c.b.id); say(c, k, `Raté à ${st.n + 1} ! On repart de 1.`); } },
  };
  const fits = (r, k, c) => {
    const w = r.when; if (w.k !== k) return false; if (w.ch && c.f?.c?.id !== w.ch) return false;
    if (r.who === 'mods' && !(c.uid && can(c.s, c.uid, 'messages'))) return false; if (r.who.startsWith('role:') && !c.s.members[c.uid]?.roles.includes(r.who.slice(5))) return false;
    if (k === 'cmd') return low(w.v).replace(/^!/, '') === c.cmd; if (k === 'button') return low(w.v) === low(c.btn); if (k === 'react' || k === 'unreact') return (!w.v || w.v === c.emo) && (k === 'unreact' || (c.count || 1) >= (w.n || 1)); if (k === 'level') return !w.n || c.lvl === w.n;
    if (k === 'words') { const t = low(c.m.text); return w.v.split(/[,\n]/).map((y) => low(y).trim()).filter(Boolean).some((y) => t.includes(y)); }
    if (k === 'links') return /https?:\/\/|www\./i.test(c.m.text); if (k === 'caps') { const l = c.m.text.replace(/[^\p{L}]/gu, ''); return l.length >= 10 && l.replace(/[^\p{Lu}]/gu, '').length / l.length > 0.7; }
    return true;
  };
  let depth = 0;
  function fire(s, k, o = {}) {
    if (!s.bots?.length || depth > 2) return; const now = Date.now(); let push = false; depth++;
    try {
      for (const b of [...s.bots]) if (b.on) for (const r of b.rules) {
        const c = { s, b, ...o, f: o.f ? { s, c: o.f.c } : null }; if (!db.spaces[s.id]) return;
        if (k === 'spam') { if (r.when.k !== 'spam' || (r.when.ch && r.when.ch !== c.f.c.id)) continue; const q = s.id + b.id + r.id + c.uid, l = (flood.get(q) || []).filter((t) => now - t < 7000); l.push(now); flood.set(q, l); if (l.length < (r.when.n || 5)) continue; flood.set(q, []); } else if (!fits(r, k, c)) continue;
        if (['words', 'links', 'caps', 'spam'].includes(k) && immune(s, c.uid)) continue; if (r.pct < 100 && crypto.randomInt(100) >= r.pct) continue;
        const ck = r.id + (c.uid || ''); if (r.cd && now - (cool.get(ck) || 0) < r.cd * 1000) continue; if (r.cd) cool.set(ck, now);
        const h = (burst.get(s.id) || []).filter((t) => now - t < 10000); if (h.length >= 40) return; h.push(now); burst.set(s.id, h);
        const mt = /(?:^|\s)@([a-z0-9_.-]+)/i.exec(c.args || ''); c.tgt = mt ? Object.keys(s.members).find((u) => db.users[u]?.name === low(mt[1])) : null;
        for (const a of r.do) {
          c.who = a.tgt === 'mention' ? c.tgt : c.uid;
          if (a.tgt === 'mention' && NEED[a.k]) { if (!c.who || !can(s, c.uid, NEED[a.k]) || rank(s, c.uid) <= rank(s, c.who)) { whisper(c, c.uid, c.who ? 'Tu n’as pas le droit de faire ça sur cette personne.' : 'Mentionne un membre, par exemple @pseudo.'); break; } if (a.role && s.roles.find((y) => y.id === a.role)?.pos >= rank(s, c.uid)) break; }
          try { ACT[a.k](a, c); } catch (e) { console.error('[bot]', a.k, e.message); }
        }
        push ||= c.push;
      }
      if (push && db.spaces[s.id]) pushSpace(s); save();
    } finally { depth--; }
  }
  /* Tout ce qu'un message peut déclencher. */
  function onMessage(m, f) {
    if (!f.s || String(m.by).startsWith('hook-') || m.system) return; const o = { uid: m.by, m, f }, q = quiz.get(m.chan);
    if (q && q.end > Date.now() && low(m.text).trim() === q.r) { quiz.delete(m.chan); const c = { s: f.s, b: q.b, uid: m.by }; const me = f.s.members[m.by]; me.xp = (me.xp || 0) + Math.min(1000, q.xp || 0); say(c, m.chan, `🏆 Bravo @${db.users[m.by].name}, c'était **${q.show}** !`); }
    const cm = /^!([a-z0-9_-]{2,24})(?:\s+([\s\S]*))?$/i.exec(m.text || ''); if (cm) return fire(f.s, 'cmd', { ...o, cmd: low(cm[1]), args: (cm[2] || '').slice(0, 1000) });
    const alive = () => (db.messages[m.chan] || []).includes(m); for (const k of ['spam', 'words', 'links', 'caps', 'msg']) { if (!alive()) return; fire(f.s, k, o); }
  }
  const tick = setInterval(() => {
    const now = new Date(), hm = `${now.getHours()}:${String(now.getMinutes()).padStart(2, '0')}`, day = now.toDateString();
    for (const [k, q] of quiz) if (q.end < Date.now()) { quiz.delete(k); const s = db.spaces[q.s]; if (s) say({ s, b: q.b }, k, `⏰ Temps écoulé, c'était **${q.show}**.`); }
    for (const s of Object.values(db.spaces)) {
      const rooms = s.channels.filter((c) => c.temp && Date.now() - c.temp > 15000 && !voice.get(c.id)?.size); if (rooms.length) { rooms.forEach((c) => removeChan(s, c)); pushSpace(s); save(); }
      if (!s.botdata && !s.bots?.length) continue; const d = data(s);
      for (const g of d.gives.filter((y) => y.at <= Date.now())) { d.gives = d.gives.filter((y) => y !== g); const l = g.in.filter((u) => isMember(s, u)), b = s.bots.find((y) => y.id === g.bot) || { id: 'x', name: 'Concours', emo: '🎁', color: '#e8a13a' }; say({ s, b }, g.chan, l.length ? `🎉 @${db.users[pick(l)].name} gagne **${g.prize}** ! (${l.length} participant${l.length > 1 ? 's' : ''})` : `Personne n'a participé pour **${g.prize}**.`); save(); }
      for (const b of s.bots || []) if (b.on) for (const r of b.rules) {
        const last = d.days[r.id] || 0; let go = false;
        if (r.when.k === 'daily' && r.when.v.replace(/^0/, '') === hm && last !== day) { d.days[r.id] = day; go = true; }
        if (r.when.k === 'every') { if (!last) d.days[r.id] = Date.now(); else if (Date.now() - last >= Math.max(5, r.when.n || 60) * 60000) { d.days[r.id] = Date.now(); go = true; } }
        if (!go) continue; const c = { s, b, uid: null }; const bd = r.do.some((a) => a.k === 'bday');
        if (bd) { for (const [u, v] of Object.entries(d.bdays)) if (v === `${now.getDate()}/${now.getMonth() + 1}` && isMember(s, u)) say({ ...c, uid: u }, r.do.find((a) => a.k === 'bday').ch || first(s), fill(r.do.find((a) => a.k === 'bday').t || '🎂 Joyeux anniversaire {membre} !', { ...c, uid: u })); } else for (const a of r.do) if (['say', 'poll', 'quiz'].includes(a.k)) { const to = s.channels.find((y) => y.id === (a.ch || first(s))); try { ACT[a.k](a, { ...c, f: to ? { s, c: to } : null }); } catch (e) { console.error('[bot]', e.message); } } save();
      }
    }
  }, 5000);

  const admin = (d, uid) => { const s = space(d.space); if (!can(s, uid, 'admin')) fail('Il faut être administrateur pour gérer les plugins.'); return s; };
  const cmds = (s) => (s.bots || []).filter((b) => b.on).flatMap((b) => b.rules.filter((r) => r.when.k === 'cmd').map((r) => ({ name: low(r.when.v).replace(/^!/, ''), text: b.name })));
  const ops = {
    'bot.save'(d, uid) { const s = admin(d, uid), i = s.bots.findIndex((b) => b.id === d.bot?.id); if (i < 0 && s.bots.length >= 30) fail('30 bots maximum.'); const b = clean(s, uid, d.bot || {}, s.bots[i]); if (i < 0) s.bots.push(b); else s.bots[i] = b; audit(s, uid, `${i < 0 ? 'a installé' : 'a modifié'} le plugin ${b.name}`); pushSpace(s); return { id: b.id }; },
    'bot.toggle'(d, uid) { const s = admin(d, uid), b = s.bots.find((y) => y.id === d.id) || fail('Plugin introuvable.'); b.on = !b.on; audit(s, uid, `${b.on ? 'a activé' : 'a coupé'} le plugin ${b.name}`); pushSpace(s); },
    'bot.delete'(d, uid) { const s = admin(d, uid), b = s.bots.find((y) => y.id === d.id) || fail('Plugin introuvable.'); s.bots = s.bots.filter((y) => y !== b); audit(s, uid, `a retiré le plugin ${b.name}`); pushSpace(s); },
    'bot.click'(d, uid, conn) {
      limited(conn, 'bouton', 12, 10000); const f = access(d.chan, uid), m = (db.messages[d.chan] || []).find((y) => y.id === d.id); if (!f.s || !m?.btns?.includes(d.btn)) fail('Ce bouton ne marche plus.');
      if (m.give) { const g = data(f.s).gives.find((y) => y.id === m.give); if (!g) fail('Ce concours est terminé.'); g.in = g.in.includes(uid) ? g.in.filter((u) => u !== uid) : [...g.in, uid]; return { text: g.in.includes(uid) ? 'Tu participes ! Bonne chance.' : 'Tu ne participes plus.' }; }
      if (own(data(f.s).tickets, d.chan) && d.btn === 'Fermer la demande') { const c = { s: f.s, f, uid, b: { name: m.as } }; ACT.close({}, c); if (c.push) pushSpace(f.s); return; }
      fire(f.s, 'button', { uid, f, btn: d.btn, sid: conn.sid });
    },
    'widgets.set'(d, uid) { const s = space(d.space); need(s, uid, 'space'); s.widgets = (Array.isArray(d.widgets) ? d.widgets : []).slice(0, 8).map((w) => ({ k: ['bandeau', 'rebours', 'membres', 'liens'].includes(w?.k) ? w.k : fail('Widget inconnu.'), t: str(w.t || '', 600, 'Texte'), n: num(w.n, 0, 100000, 0), at: Number(w.at) || 0, color: color(w.color) })); audit(s, uid, 'a changé les widgets'); pushSpace(s); },
    'pack.add'(d, uid) {
      const s = space(d.space); need(s, uid, 'space'); need(s, uid, 'channels'); const key = str(d.key, 24, 'Pack', 2); if (own(s.packs, key)) fail('Ce pack est déjà installé.'); const l = (Array.isArray(d.channels) ? d.channels : []).slice(0, 15); if (s.channels.filter((c) => c.type !== 'thread').length + l.length > 200) fail('Trop de salons.');
      for (const c of l) { const n = { id: id(), name: str(c.name, 40, 'Nom', 1), type: salon.TYPES.includes(c.type) ? c.type : 'text', cat: str(c.cat || 'Discussions', 40), topic: str(c.topic || '', 200), roles: [], emo: emo(c.emo || ''), tint: '', pack: key }; fix({ channels: [n], roles: [] }); salon.apply(s, n, c, uid); if (n.type === 'rules' && !n.gate) n.gate = { label: '', role: '', code: '', style: 'bois' }; if (n.type === 'rules') s.channels.unshift(n); else s.channels.push(n); }
      s.packs[key] = { name: str(d.name, 40, 'Nom', 1), look: s.look }; if (d.look) s.look = { theme: String(d.look.theme || 'nuit').slice(0, 20), accent: color(d.look.accent) }; audit(s, uid, `a installé le pack ${s.packs[key].name}`); pushSpace(s);
    },
    'pack.remove'(d, uid) { const s = space(d.space); need(s, uid, 'space'); need(s, uid, 'channels'); const p = own(s.packs, d.key) || fail('Pack introuvable.'); s.channels.filter((c) => c.pack === d.key).forEach((c) => removeChan(s, c)); s.look = p.look || null; delete s.packs[d.key]; audit(s, uid, `a retiré le pack ${p.name}`); voiceCheck(s); pushSpace(s); },
  };
  return { ops, fire, onMessage, cmds, stop: () => clearInterval(tick) };
};
