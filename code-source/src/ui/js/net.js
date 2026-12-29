'use strict';
/*
 * Connexions : une par serveur Palabre (le tien sur ce PC, et ceux de tes amis).
 * Net choisit tout seul la bonne connexion selon le salon, l'espace ou la personne visée.
 */
class Host {
  constructor(base, local) { this.base = base; this.local = !!local; this.ws = null; this.n = 0; this.wait = new Map(); this.ok = false; this.tries = 0; this.users = new Map(); this.id = null; this.token = null; this.me = null; this.friends = {}; }
  open() {
    this.shut();
    return new Promise((ok, ko) => {
      let ws; try { ws = new WebSocket(this.base.replace(/^http/, 'ws')); } catch { return ko(new Error('Adresse invalide.')); }
      this.ws = ws; const to = setTimeout(() => ws.close(), 7000); let up = false;
      ws.onopen = () => { clearTimeout(to); up = true; if (isRelay(this.base)) { clearInterval(this.beat); this.beat = setInterval(() => (this.ws === ws ? ws.send('ping') : clearInterval(this.beat)), 45000); } ok(); };
      ws.onmessage = (e) => {
        if (e.data === 'pong') return; const m = JSON.parse(e.data);
        if (m.ev) { if (this.ok) try { Net.on[m.ev]?.(m.d, this); } catch (x) { console.error(m.ev, x); } return; }
        const w = this.wait.get(m.id); if (!w) return; this.wait.delete(m.id); if (m.ok) w.ok(m.d); else w.ko(new Error(m.d));
      };
      ws.onclose = () => {
        clearTimeout(to); if (this.ws !== ws) return; this.ws = null; const was = this.ok; this.ok = false;
        for (const w of this.wait.values()) w.ko(new Error('Connexion perdue.')); this.wait.clear();
        if (!up) ko(new Error("Impossible de joindre ce serveur. Vérifie l'adresse et que son hôte a bien Palabre ouvert.")); else if (was) { Net.lost(this); this.retry(); }
      };
    });
  }
  async auth(opt = {}) {
    const h = await this.req('auth.hello'); await Net.pin(this, h.server);
    const r = await this.req('auth.key', { pub: S.acct.pub, sig: await desk.acct('sign', { server: h.server, nonce: h.nonce }), name: S.acct.name, minor: S.acct.minor, ...opt, local: this.local ? S.info.localKey : undefined });
    this.id = h.server; this.passe = +r.ready.passe || 0; this.relay = r.ready.relay || this.relay || ''; this.token = r.token; this.tries = 0; Net.load(this, r.ready); this.ok = true; if (S.acct.club) { const c = await this.req('me.club', { code: S.acct.club }).catch(() => null); if (c && this.local) S.me = { ...S.me, club: true, clubE: c.e, clubB: c.b }; } return r;
  }
  /* Par le réseau Palabre, on est prévenu du retour de l'hôte : on l'appelle donc rarement. */
  retry(ms) { clearTimeout(this.timer); if (this.tries > 2 && this.relay && R.ok && !isRelay(this.base)) this.base = relayOf(this.relay); this.timer = setTimeout(async () => { try { await this.open(); await this.auth(); Net.back(this); } catch { this.shut(); this.tries++; if (Net.hosts.includes(this)) this.retry(); } }, ms ?? (isRelay(this.base) ? Math.min(900000, 1500 * 4 ** this.tries) : Math.min(15000, 800 * 2 ** this.tries))); }
  shut() { clearTimeout(this.timer); const w = this.ws; this.ws = null; this.ok = false; w?.close(); for (const x of this.wait.values()) x.ko(new Error('Connexion fermée.')); this.wait.clear(); }
  req(op, d = {}) { if (this.ws?.readyState !== 1) return Promise.reject(new Error('Ce serveur est hors ligne pour le moment.')); return new Promise((ok, ko) => { const id = ++this.n; this.wait.set(id, { ok, ko }); this.ws.send(JSON.stringify({ id, op, d })); }); }
}
const Net = {
  hosts: [], on: {},
  get home() { return this.hosts[0]; }, get big() { return this.hosts[0]; }, // « big » : le PC qui héberge ; sur téléphone, le PC lié

  parse(addr) {
    let a = String(addr || '').trim().replace(/\/+$/, ''), code = ''; const sec = /^(https|wss):\/\//i.test(a); a = a.replace(/^[a-z]+:\/\//i, '');
    const i = a.indexOf('/'); if (i > 0) { code = a.slice(i + 1).trim(); a = a.slice(0, i); } else if (/^[A-Z0-9]{10}$/i.test(a)) return { base: this.home.base, code: a };
    if (!a || !/^[\w.\-:[\]]+$/.test(a)) throw new Error('Invitation invalide. Exemple : 192.168.1.20:4780/ABCDE23456'); if (window.MOB && !sec) throw new Error('Sur téléphone, il faut une invitation par le réseau Palabre : demande à ton ami le code court à 10 caractères.');
    if (!sec && !/:\d+$/.test(a)) a += ':4780'; return { base: (sec ? 'https://' : 'http://') + a, code };
  },
  /* Un serveur connu qui réapparaît à une autre adresse demande confirmation : ça évite qu'un inconnu se fasse passer pour lui. */
  async pin(h, id) {
    if (!/^[a-f0-9]{8,64}$/.test(id)) throw new Error('Ce serveur est trop ancien. Son hôte doit mettre Palabre à jour.');
    const same = this.hosts.find((x) => x !== h && (x.id === id || x.want === id)); if (!same) { if (h.want && h.want !== id) throw new Error('Ce serveur a changé d’identité.'); return; }
    if (same.ok || same.local) { const e = new Error('déjà connecté'); e.same = same; throw e; }
    if (!(isRelay(h.base) && same.relay === hostIdOf(h)) && !(await ask("L'adresse de ce serveur a changé", `Tu le connaissais à ${same.base.replace(/^https?:\/\//, '')}, il répond maintenant à ${h.base.replace(/^https?:\/\//, '')}. Continue seulement si ton ami confirme avoir changé d'adresse.`, 'Continuer', false))) throw new Error('Connexion annulée.');
    this.drop(same);
  },
  async start(acct) {
    this.stop(); S.acct = acct; S.info = await desk.host(); const home = new Host(`http://127.0.0.1:${S.info.port}`, true); this.hosts = [home]; await home.open(); await home.auth();
    for (const k of acct.hosts) { const h = new Host(k.base); h.want = k.id; h.relay = k.relay || ''; this.hosts.push(h); h.open().then(() => h.auth()).then(() => this.back(h)).catch(() => { h.shut(); h.tries = 2; if (this.hosts.includes(h)) h.retry(); }); }
  },
  async join(base, opt) {
    let h = this.hosts.find((x) => x.base === base);
    const inside = async (x) => { const r = await x.req('space.join', opt.open ? { open: opt.open } : { code: opt.invite }); return r.id; };
    if (h?.ok) return inside(h); if (h && !h.local) { this.drop(h); }
    h = new Host(base); this.hosts.push(h);
    try { await h.open(); const r = await h.auth(opt); this.save(); await this.dress(h); return r.joined; }
    catch (e) { this.hosts = this.hosts.filter((x) => x !== h); h.shut(); if (e.same) return inside(e.same); throw e; }
  },
  // Recopie le profil principal sur un serveur où l'on vient d'arriver.
  async dress(h) {
    const m = S.me, d = { display: m.display, bio: m.bio, pron: m.pron, custom: m.custom, color: m.color, status: m.chosen, priv: m.priv, semo: m.semo, until: m.until, fx: m.fx, cam: m.cam || undefined, links: m.links };
    for (const k of ['avatar', 'banner']) if (m[k]) try { const b = await (await fetch(this.file(m[k], this.home))).blob(); d[k] = (await this.upload(new File([b], k), null, h)).id; } catch { /* sans image */ }
    await h.req('me.update', d).catch(() => {});
  },
  /* Prévient aussi l'autre appareil de la même personne (PC ou téléphone). */
  save() { const now = new Set(this.hosts.filter((h) => !h.local).map(hostIdOf).filter((x) => x && x !== R.host)), old = this.kept || now; this.kept = now; const add = [...now].filter((x) => !old.has(x)), del = [...old].filter((x) => !now.has(x)), b = this.big; if (b?.ok && !b.pocket && (add.length || del.length)) b.req('me.hosts', { ...(add.length ? { add } : {}), ...(del.length ? { del } : {}) }).catch(() => {}); desk.acct('hosts', this.hosts.filter((h) => !h.local).map((h) => ({ base: h.base, id: h.id || h.want, relay: h.relay }))).catch(() => {}); },
  drop(h) { h.shut(); this.hosts = this.hosts.filter((x) => x !== h); S.spaces = S.spaces.filter((s) => s._h !== h); S.dms = S.dms.filter((d) => d._h !== h); this.save(); },
  stop() { this.hosts.forEach((h) => h.shut()); this.hosts = []; },
  find(d) {
    if (d._h) return d._h; const c = d.chan && ofChan(d.chan); if (c) return c._h; if (d.space) return S.spaces.find((s) => s.id === d.space)?._h || this.big;
    const g = d.id && S.dms.find((x) => x.id === d.id); if (g) return g._h; if (d.user) return S.users.get(d.user)?._h || this.big; return this.big;
  },
  req(op, d = {}) { const h = this.find(d), { _h, ...x } = d; return h ? h.req(op, x) : Promise.reject(new Error('Pas de connexion.')); },
  async go(op, d) { try { return (await this.req(op, d)) ?? true; } catch (e) { toast(e.message, 'bad'); return null; } },
  fire(op, d) { this.req(op, d).catch(() => {}); },
  async mine(d) { const l = await Promise.allSettled(this.hosts.filter((h) => h.ok).map((h) => h.req('me.update', d))); const x = l.find((y) => y.status === 'rejected'); if (x) toast(x.reason.message, 'bad'); return !x; },
  file(id, h) { return `${(h || this.home).base}/f/${id}`; },
  upload(file, onp, h = this.big) {
    return new Promise((ok, ko) => {
      if (file.size > 50 * 1048576) return ko(new Error(`${file.name} dépasse 50 Mo.`));
      const x = new XMLHttpRequest(); x.open('POST', h.base + '/upload'); x.setRequestHeader('Authorization', h.token); x.setRequestHeader('X-Name', encodeURIComponent(file.name || 'fichier')); x.setRequestHeader('Content-Type', (file.type || 'application/octet-stream').split(';')[0]);
      x.upload.onprogress = (e) => onp?.(e.loaded / e.total);
      x.onload = () => { let r = {}; try { r = JSON.parse(x.responseText); } catch { /* réponse vide */ } x.status === 200 ? ok(r) : ko(new Error(r.error || "L'envoi a échoué.")); }; x.onerror = () => ko(new Error("L'envoi a échoué.")); x.send(file);
    });
  },
};
