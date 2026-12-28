'use strict';
/*
 * Bot d'accueil : messages et cartes quand quelqu'un arrive, revient ou part.
 * La carte est décrite par des réglages (jamais par du code) et dessinée par l'appli.
 */
const STYLES = ['bandeau', 'affiche', 'ticket', 'polaroid', 'neon', 'journal', 'badge', 'ligne'], FONTS = ['', 'instru', 'nunito', 'atkinson', 'lora', 'systeme', 'mono'], FX = ['', 'confettis', 'neige', 'etoiles', 'bulles', 'pluie', 'lucioles', 'braises', 'petales'];
const AV = ['rond', 'carre', 'hexa', 'fleur', 'sans'], RING = ['simple', 'double', 'pointille', 'lueur', 'sans'], SND = ['', 'carillon', 'fanfare', 'bulle', 'porte', 'triste'], SIDES = ['join', 'back', 'leave'];
const pick = (l) => l[Math.floor(Math.random() * l.length)];
module.exports = (x) => {
  const { db, fail, str, own, space, can, audit, pushSpace, post, toUser, toChan, dropFiles, color, ownFile, emo, rank, SAFE, mentionsIn, salon, isMember, limited, save, gap = 20000 } = x;
  const num = (v, a, b, z) => { const n = Math.floor(Number(v)); return Number.isFinite(n) ? Math.max(a, Math.min(b, n)) : z; }, one = (l, v) => (l.includes(v) ? v : l[0]);
  const ec = (v) => { try { return emo(v || '') || ''; } catch { return ''; } };
  const image = (v, old, uid) => (!v ? '' : v === old ? v : /^image\//.test(ownFile(v, uid).type) ? v : fail('Choisis une image.'));
  const text = (s, id) => s.channels.find((c) => c.id === id && salon.WRITE.includes(c.type) && c.type !== 'gallery' && c.type !== 'forum'), first = (s) => s.channels.find((c) => c.type === 'text' && !c.roles.length && !c.write.length) || s.channels.find((c) => c.type === 'text' && !c.roles.length);

  function side(s, uid, k, d = {}, old = {}) {
    const c = d.card || {}, w = d.why || {};
    return {
      on: !!d.on, ch: text(s, d.ch) ? d.ch : '', texts: (Array.isArray(d.texts) ? d.texts : []).map((t) => str(t || '', 1000, 'Message')).filter(Boolean).slice(0, 12), order: d.order === 'suite' ? 'suite' : 'hasard', ping: !!d.ping, del: num(d.del, 0, 10080, 0), delay: num(d.delay, 0, 300, 0), son: one(SND, d.son),
      rx: (Array.isArray(d.rx) ? d.rx : []).map(ec).filter(Boolean).filter((e, i, l) => l.indexOf(e) === i).slice(0, 6), btns: (Array.isArray(d.btns) ? d.btns : []).map((b) => ({ t: str(b?.t || '', 40, 'Bouton'), ch: b?.ch === 'salut' ? 'salut' : s.channels.some((y) => y.id === b?.ch) ? b.ch : '' })).filter((b) => b.t && b.ch).slice(0, 5),
      card: { on: !!c.on, style: one(STYLES, c.style), title: str(c.title || '', 120, 'Titre'), sub: str(c.sub || '', 240, 'Sous-titre'), tag: str(c.tag || '', 40, 'Étiquette'), foot: str(c.foot || '', 80, 'Bas de carte'), bg: color(c.bg), to: color(c.to || c.bg), ink: color(c.ink), accent: color(c.accent), img: image(c.img, old.card?.img, uid), see: num(c.see, 5, 100, 60), blur: num(c.blur, 0, 20, 0), font: one(FONTS, c.font), fx: one(FX, c.fx), av: one(AV, c.av), ring: one(RING, c.ring), size: one(['moyenne', 'petite', 'grande'], c.size), align: one(['centre', 'gauche', 'droite'], c.align), angle: num(c.angle, 0, 360, 135), round: num(c.round, 0, 40, 22) },
      ...(k === 'leave' ? { why: { left: w.left !== false, kick: !!w.kick, ban: !!w.ban } } : {}),
    };
  }
  function clean(s, uid, d) {
    const old = s.greet || {}, roles = (Array.isArray(d.roles) ? d.roles : []).slice(0, 5).map((r) => { const y = s.roles.find((z) => z.id === r && z.id !== 'all'); if (!y) return ''; if (old.roles?.includes(r)) return r; if (y.pos >= rank(s, uid)) fail(`Le rôle ${y.name} est égal ou supérieur au tien.`); if (y.perms.some((p) => !SAFE.includes(p))) fail(`${y.name} est un rôle de modération : un bot ne peut pas le donner tout seul.`); return r; }).filter(Boolean), p = d.priv || {}, c = d.cap || {};
    return { on: d.on !== false, name: str(d.name || '', 32, 'Nom', 1), emo: ec(d.emo) || '👋', img: image(d.img, old.img, uid), color: color(d.color), ...Object.fromEntries(SIDES.map((k) => [k, side(s, uid, k, d[k], old[k])])), priv: { on: !!p.on, title: str(p.title || '', 120, 'Titre'), text: str(p.text || '', 1500, 'Message privé'), card: !!p.card }, cap: { n: num(c.n, 0, 100000, 0), text: str(c.text || '', 300, 'Palier') }, roles, group: d.group !== false };
  }

  /* ---------- Mots magiques ---------- */
  const span = (ms) => { const m = Math.max(1, Math.round(ms / 60000)), h = Math.floor(m / 60), j = Math.floor(h / 24), a = Math.floor(j / 365), pl = (n, w) => `${n} ${w}${n > 1 && w !== 'mois' ? 's' : ''}`; return a ? pl(a, 'an') : j >= 60 ? pl(Math.floor(j / 30), 'mois') : j ? pl(j, 'jour') : h ? pl(h, 'heure') : pl(m, 'minute'); };
  const WHY = { left: 'est parti', kick: 'a été expulsé', ban: 'a été banni' };
  function fill(t, c, inCard) {
    const u = c.u, now = new Date(), n = Object.keys(c.s.members).length, v = { membre: inCard ? u.display : '@' + u.name, pseudo: u.display, serveur: c.s.name, nombre: n, rang: n === 1 ? '1er' : n + 'e', date: now.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' }), heure: now.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }), moment: now.getHours() >= 18 || now.getHours() < 5 ? 'Bonsoir' : 'Bonjour', duree: c.time ? span(c.time) : 'quelques instants', raison: WHY[c.why] || WHY.left, visites: c.visits || 1, inviteur: c.by && db.users[c.by] ? db.users[c.by].display : 'un ami' };
    // Le hasard d'abord : un pseudo ne peut ainsi jamais être lu comme un mot magique.
    return String(t).replace(/\{hasard:((?:[^{}]|\{\w+\})+)\}/g, (_, l) => pick(l.split('/')).trim()).replace(/\{(\w+)\}/g, (all, k) => String(v[k] ?? all));
  }

  /* ---------- Envoi ---------- */
  const flow = new Map(), turn = new Map(), timers = new Set(), later = (ms, fn) => { const t = setTimeout(() => { timers.delete(t); try { fn(); } catch (e) { console.error('[accueil]', e.message); } }, ms); timers.add(t); };
  const base = (g, ch) => ({ chan: ch.id, by: 'hook-accueil', as: g.name, face: { emo: g.emo, img: g.img, color: g.color } });
  const cardOf = (d, c) => ({ ...d.card, title: fill(d.card.title, c, true), sub: fill(d.card.sub, c, true), tag: fill(d.card.tag, c, true), foot: fill(d.card.foot, c, true), n: Object.keys(c.s.members).length, p: { id: c.u.id, display: c.u.display, color: c.u.color, avatar: c.u.avatar || null } });
  function put(s, k, c) {
    const g = s.greet, d = g[k], ch = text(s, d.ch) || first(s); if (!ch) return null; const f = { s, c: ch }, key = s.id + k; let t = '';
    if (d.texts.length) { const i = d.order === 'suite' ? (turn.get(key) || 0) % d.texts.length : Math.floor(Math.random() * d.texts.length); turn.set(key, i + 1); t = fill(d.texts[i], c); } if (!t && !d.card.on) return null;
    const cap = k !== 'leave' && g.cap.n > 0 && Object.keys(s.members).length % g.cap.n === 0 && !c.test ? fill(g.cap.text || 'Nous sommes maintenant {nombre} !', c) : ''; if (cap) t += `${t ? '\n' : ''}🎉 ${cap}`;
    const m = post({ ...base(g, ch), text: t.slice(0, 4000), mentions: d.ping && k !== 'leave' ? mentionsIn('@' + c.u.name, f, '') : [], ...(d.card.on ? { card: cardOf(d, c) } : {}), ...(d.btns.length ? { gb: d.btns } : {}), ...(d.son ? { son: d.son } : {}), greet: k, who: c.u.id, reactions: Object.fromEntries(d.rx.map((e) => [e, ['hook-accueil']])) }, f);
    if (d.del || c.test) (s.greetdel ||= []).push({ ch: ch.id, id: m.id, at: Date.now() + (c.test ? Math.min(d.del || 10, 10) : d.del) * 60000 }); return m;
  }
  /* Beaucoup de monde d'un coup : quelques cartes, puis un seul message pour les autres. */
  function send(s, k, c) {
    const key = s.id + (k === 'leave' ? 'l' : 'j'), q = flow.get(key) || { t: [], more: 0 }; flow.set(key, q); const now = Date.now(); q.t = q.t.filter((y) => now - y < gap);
    if (s.greet.group && q.t.length >= 5) { q.more++; if (!q.wait) { q.wait = true; later(gap, () => { const n = q.more; q.more = 0; q.wait = false; const g = own(db.spaces, s.id)?.greet, ch = g && (text(s, g[k].ch) || first(s)); if (ch && n) post({ ...base(g, ch), text: k === 'leave' ? `${n} autre${n > 1 ? 's personnes sont parties' : ' personne est partie'}.` : `Et ${n} autre${n > 1 ? 's personnes viennent' : ' personne vient'} d'arriver. Bienvenue à tous !` }, { s, c: ch }); }); } return; }
    q.t.push(now); const go = () => { if (own(db.spaces, s.id) && s.greet?.on && s.greet[k].on && (k === 'leave' || isMember(s, c.u.id))) put(s, k, c); }; if (s.greet[k].delay) later(s.greet[k].delay * 1000, go); else go();
  }
  const snap = (uid) => { const u = db.users[uid]; return u && { id: uid, name: u.name, display: u.display, color: u.color, avatar: u.avatar }; };
  const hello = (s, c) => toUser(c.u.id, 'greet.hello', { space: s.id, name: s.greet.name, emo: s.greet.emo, title: fill(s.greet.priv.title || 'Bienvenue !', c, true), text: fill(s.greet.priv.text, c, true), card: s.greet.priv.card && s.greet.join.card.on ? cardOf(s.greet.join, c) : null });
  const kindOf = (s, uid) => (own(s.gone || {}, uid) && s.greet.back.on ? 'back' : 'join');

  /* Vrai si ce bot s'occupe déjà de l'arrivée : la phrase d'origine n'est alors pas envoyée. */
  const takes = (s, uid) => !!(s.greet?.on && s.greet[kindOf(s, uid)].on);
  function join(s, uid, by) {
    const g = s.greet, u = snap(uid); if (!g?.on || !u) return; const was = own(s.gone || {}, uid), c = { s, u, by, visits: (was?.n || 0) + 1, time: was ? Date.now() - was.at : 0 }, k = kindOf(s, uid);
    const m = s.members[uid], add = g.roles.filter((r) => { const y = s.roles.find((z) => z.id === r); return y && !m.roles.includes(r) && !y.perms.some((p) => !SAFE.includes(p)); }); if (add.length) { m.roles.push(...add); pushSpace(s); }
    if (g[k].on) send(s, k, c); if (g.priv.on && (g.priv.text || g.priv.title)) later(900, () => isMember(s, uid) && hello(s, c)); save();
  }
  function leave(s, uid, why, joined) {
    const u = snap(uid); if (!u) return; const l = (s.gone ||= {}), was = own(l, uid); l[uid] = { at: Date.now(), n: (was?.n || 0) + 1 }; const ks = Object.keys(l); if (ks.length > 3000) delete l[ks[0]];
    const g = s.greet; if (g?.on && g.leave.on && g.leave.why[why]) send(s, 'leave', { s, u, why, time: joined ? Date.now() - joined : 0, visits: l[uid].n }); save();
  }
  const tick = setInterval(() => { const now = Date.now(); for (const s of Object.values(db.spaces)) { const due = (s.greetdel || []).filter((y) => y.at <= now); if (!due.length) continue; s.greetdel = s.greetdel.filter((y) => y.at > now); for (const y of due) { const l = db.messages[y.ch], i = l ? l.findIndex((m) => m.id === y.id) : -1, ch = s.channels.find((c) => c.id === y.ch); if (i < 0) continue; const [m] = l.splice(i, 1); dropFiles(m); if (ch) toChan({ s, c: ch }, 'msg.del', { chan: y.ch, id: y.id }); } save(); } }, 5000);

  const admin = (d, uid) => { const s = space(d.space); if (!can(s, uid, 'admin')) fail("Il faut être administrateur pour gérer le bot d'accueil."); return s; };
  const ops = {
    'greet.save'(d, uid) { const s = admin(d, uid), n = clean(s, uid, d.greet || {}); audit(s, uid, s.greet ? "a modifié le bot d'accueil" : "a installé le bot d'accueil"); s.greet = n; pushSpace(s); },
    'greet.off'(d, uid) { const s = admin(d, uid); s.greet = null; audit(s, uid, "a retiré le bot d'accueil"); pushSpace(s); },
    'greet.test'(d, uid, conn) { limited(conn, 'essai', 6, 30000); const s = admin(d, uid), g = s.greet || fail("Enregistre d'abord ton bot."), u = snap(uid), c = { s, u, by: uid, visits: 2, time: Date.now() - (s.members[uid]?.joined || 0), why: 'left', test: true }; if (d.k === 'priv') { hello(s, c); return null; } if (!SIDES.includes(d.k)) fail('Essai inconnu.'); const m = put(s, d.k, c) || fail('Il faut un texte ou une carte.'); return { chan: m.chan, id: m.id }; },
  };
  return { ops, takes, join, leave, stop() { clearInterval(tick); timers.forEach(clearTimeout); } };
};
