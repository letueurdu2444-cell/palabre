'use strict';
/* Palabre sur téléphone : profil sur l'appareil, liaison avec le PC, gestes et navigation petit écran. */
/* « Poche » : tient la place du serveur du PC. Garde le profil et les images ; ne peut héberger personne. */
class Poche extends Host {
  constructor() { super('poche:', true); this.pocket = true; this.urls = {}; }
  async open() { this.ok = false; }
  async auth() {
    const uid = 'u' + [...PLib.sha256(Uint8Array.from(atob(S.acct.pub), (c) => c.charCodeAt(0)))].map((x) => x.toString(16).padStart(2, '0')).join('').slice(0, 26); this.key = 'profil:' + uid;
    const p = (await desk.kv.get(this.key)) || {}, d = p.me || {}; for (const [k, b] of Object.entries(p.files || {})) this.urls[k] = URL.createObjectURL(b); this.files = p.files || {};
    const me = { id: uid, name: S.acct.name, display: S.acct.name, color: '#7cc4b4', avatar: null, banner: null, pron: '', since: Date.now(), bio: '', custom: '', semo: '', until: 0, links: [], fx: {}, cam: null, priv: {}, chosen: 'online', status: 'online', ...d }; me.status = me.chosen === 'invisible' ? 'offline' : me.chosen || 'online'; this.id = 'poche'; this.ok = true;
    const r = { ready: { me, users: [me], spaces: [], dms: [], friends: {}, unread: {}, voice: {}, since: {}, now: Date.now() } }; Net.load(this, r.ready); return r;
  }
  retry() {} shut() {}
  async keep() { const { _h, ...me } = S.me; this.files = Object.fromEntries(Object.entries(this.files).filter(([k]) => [me.avatar, me.banner].includes(k))); await desk.kv.set(this.key, { me, files: this.files }); }
  async req(op, d = {}) {
    if (op === 'me.update') { const m = S.me, { status, ...o } = d; Object.assign(m, o); if (status) { m.chosen = status; m.status = status === 'invisible' ? 'offline' : status; } for (const k of Object.keys(m)) if (m[k] === undefined) delete m[k]; Net.on.me(m, this); await this.keep(); return null; }
    if (['fav.list', 'plan.list', 'discover', 'host.bans'].includes(op)) return []; if (op === 'me.club') throw new Error('Active ton code sur le PC lié à ce téléphone.'); if (['net.friend', 'net.unfriend', 'me.hosts', 'typing'].includes(op)) return null;
    throw new Error(S.acct.pc ? 'Ton PC doit être allumé avec Palabre ouvert pour faire ça.' : 'Pour faire ça, il faut Palabre sur un PC, puis le lier à ce téléphone.');
  }
  put(b) { const id = 'poche-' + crypto.randomUUID(); this.files[id] = b; this.urls[id] = URL.createObjectURL(b); return { id, name: b.name || 'image', size: b.size, type: b.type }; }
}
const Pc = () => Net.hosts.find((h) => S.acct?.pc && hostIdOf(h) === S.acct.pc) || null;
Object.defineProperty(Net, 'big', { get: () => (Pc()?.ok ? Pc() : Net.home) });
{ const file = Net.file.bind(Net), up = Net.upload.bind(Net); Net.file = (id, h) => { const k = h || Net.home; return k?.pocket ? k.urls[id] || '' : file(id, k); }; Net.upload = (f, p, h = Net.home) => (h?.pocket ? Promise.resolve(h.put(f)) : up(f, p, h)); }
Net.start = async function (acct) {
  this.stop(); S.acct = acct; S.info = await desk.host(); const c = await desk.reseau(); R.url = c.url; R.host = c.host; this.kept = new Set(); const home = new Poche(); this.hosts = [home]; await home.auth(); if (!c.url) return;
  const l = [...(acct.pc ? [{ relay: acct.pc, id: '' }] : []), ...acct.hosts.filter((h) => h.relay && h.relay !== acct.pc)]; await Promise.all(l.map((k) => this.reach(k, !!acct.pc && k.relay === acct.pc)));
};
{ const load = Net.load; Net.load = (h, r) => { load(h, r); if (!h.pocket && S.acct.pc && hostIdOf(h) === S.acct.pc) { adopt(h, r.me); setTimeout(() => Net.share(), 50); } };
  const me = Net.on.me; Net.on.me = (u, h) => { me(u, h); if (!h.pocket && S.acct?.pc && hostIdOf(h) === S.acct.pc) adopt(h, u); }; }
/* Le profil du PC est la référence : on le recopie ici, images comprises. */
async function adopt(h, u) { const home = Net.home, { _h, ...m } = u; if (!home?.pocket) return; for (const k of ['avatar', 'banner']) if (m[k] && !home.files[m[k]]) try { const r = await fetch(`${h.base}/f/${m[k]}`); if (r.ok) { const b = await r.blob(); home.files[m[k]] = b; home.urls[m[k]] = URL.createObjectURL(b); } } catch { /* sans image */ } if (!S.me) return; const name = S.me.name; Object.assign(S.me, m, { name, _h: home }); S.users.set(S.me.id, S.me); home.keep().catch(() => {}); if (!quiet()) { draw.side(); draw.me(); } }

/* ---------- Écran d'entrée ---------- */
function gateFix() { const g = $('#auth .gate'); if (!g || g.dataset.m) return; g.dataset.m = '1'; const p = document.createElement('div'); p.className = 'mlink'; p.innerHTML = `<button type="button" class="b" data-act="scan">${ic('monitor-up', 18)} J'ai déjà Palabre sur mon PC</button>`; ($('h1', g)?.nextElementSibling || g.firstChild).before(p); if (!standalone()) p.insertAdjacentHTML('beforeend', `<button type="button" class="b" data-act="howInstall">${ic('download', 18)} Installer sur ce téléphone</button>`); }
const standalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true, ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
let askInstall = null; addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); askInstall = e; });
let cam = null; const camOff = () => { cam?.getTracks().forEach((t) => t.stop()); cam = null; };
async function linked(text) { const n = await desk.acct('link', { text }); camOff(); closeModal(); await auth('login'); $('#root [name=name]').value = n; $('#root .gate .err').textContent = ''; $('#root [name=password]').focus(); toast(`Compte ${n} trouvé. Tape le mot de passe de ton PC.`); }
Object.assign(A, {
  async howInstall() { if (askInstall) { const e = askInstall; askInstall = null; e.prompt(); return; } modal(`<h2>Installer Palabre</h2><ol class="steps">${ios ? '<li>Ouvre cette page dans <b>Safari</b>.</li><li>Touche le bouton <b>Partager</b> (le carré avec une flèche).</li><li>Choisis <b>Sur l’écran d’accueil</b>, puis <b>Ajouter</b>.</li><li>Ouvre Palabre avec sa nouvelle icône, puis connecte-toi.</li>' : '<li>Ouvre cette page dans <b>Chrome</b>.</li><li>Touche les <b>trois points</b> en haut à droite.</li><li>Choisis <b>Installer l’application</b> ou <b>Ajouter à l’écran d’accueil</b>.</li>'}</ol><div class="row end"><button class="b go" data-act="close">Compris</button></div>`, 'small'); },
  async scan() {
    const m = modal(`<h2>Lier mon PC</h2><p>Sur ton PC, ouvre Palabre, puis <b>Réglages</b> et <b>Téléphone</b>. Montre le code à ce téléphone.</p><video class="scan" playsinline muted></video><p class="soft" id="scs">Ouverture de la caméra…</p><form data-form="linkText"><label>Ou colle le lien<input name="text" autocomplete="off" placeholder="https://…#c=…"></label><div class="row end"><button type="button" class="b" data-act="close">Annuler</button><button class="b go">Valider</button></div></form>`, 'small', camOff); m.querySelector('input').blur();
    try { cam = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1280 } } }); } catch { $('#scs').textContent = 'Caméra refusée. Tu peux coller le lien à la place.'; return; }
    const v = $('.scan', m), c = document.createElement('canvas'), g = c.getContext('2d', { willReadFrequently: true }); if (!v.isConnected) return camOff(); v.srcObject = cam; v.play().catch(() => {}); $('#scs').textContent = 'Vise le code…';
    const t = setInterval(async () => { if (!v.isConnected || !cam) { clearInterval(t); return camOff(); } if (!v.videoWidth) return; const k = Math.min(1, 900 / v.videoWidth); c.width = v.videoWidth * k; c.height = v.videoHeight * k; g.drawImage(v, 0, 0, c.width, c.height); const q = PLib.jsQR(g.getImageData(0, 0, c.width, c.height).data, c.width, c.height, { inversionAttempts: 'dontInvert' }); if (!q?.data) return; clearInterval(t); try { await linked(q.data); } catch (e) { toast(e.message, 'bad'); A.scan(); } }, 250);
  },
  async unlinkPc() { if (!(await ask('Délier ce PC ?', 'Tes serveurs du PC resteront visibles seulement si tu as une invitation. Ton compte reste sur ce téléphone.', 'Délier'))) return; await desk.acct('unlink'); location.reload(); }, mback: () => vue('liste'),
});
F.linkText = async (d) => { try { await linked(d.text); } catch (e) { toast(e.message, 'bad'); } };
{ const a0 = auth; auth = async (...x) => { await a0(...x); gateFix(); vue('salon'); document.activeElement?.blur?.(); if (desk.linkName) { const n = desk.linkName; desk.linkName = ''; if (!$('#root [data-form=login]')) return auth('login').then(() => { $('#root [name=name]').value = n; }); $('#root [name=name]').value = n; toast(`Compte ${n} trouvé. Tape le mot de passe de ton PC.`); } }; }
{ const m0 = modal; modal = (...x) => { const m = m0(...x), a = document.activeElement; if (a?.matches?.('input,textarea') && !a.matches('.small [autofocus],.pal input')) a.blur(); return m; }; }

/* ---------- Navigation : une vue à la fois ---------- */
const vue = (v) => { document.documentElement.dataset.vue = v; };
{ const g0 = go; go = (sp, ch) => { const first = quiet(), stay = document.documentElement.dataset.vue === 'liste' && ch === undefined && sp !== S.at.space; g0(sp, ch); vue(first || stay ? 'liste' : 'salon'); document.activeElement?.id === 'box' && document.activeElement.blur(); }; const e0 = enter; enter = async (a) => { await e0(a); vue('liste'); }; }
/* Les nouvelles qui arrivent toutes seules ne changent pas la vue affichée. */
{ const calm = (f) => function (...x) { const v = document.documentElement.dataset.vue, r = f.apply(this, x); if (v) vue(v); return r; }; Net.back = calm(Net.back); for (const k of ['space', 'space.gone', 'dm.gone', 'hosts']) if (Net.on[k]) Net.on[k] = calm(Net.on[k]); }
document.addEventListener('keydown', (e) => { if (e.target.id === 'box' && e.key === 'Enter' && !e.ctrlKey && !(sug && sug.l[0]?.cmd)) e.stopImmediatePropagation(); }, true);
A.friends = ((f) => (...x) => { f(...x); vue('salon'); })(A.friends);
const back = () => { if (closePop() || closeModal()) return true; if (P.on) { panel.close(); return true; } if (S.members && !$('#app')?.classList.contains('nomem')) { A.members?.(); return true; } if (S.me && document.documentElement.dataset.vue === 'salon') { vue('liste'); return true; } return false; };
history.pushState({ p: 1 }, ''); addEventListener('popstate', () => { if (back()) history.pushState({ p: 1 }, ''); else history.back(); });
S.members = false; store.set('mini', { ...store.get('mini', {}), on: false });
/* Bouton retour dans l'en-tête, quel que soit le type de salon */
new MutationObserver(() => { const m = $('#main'); if (!m || $('.mbk', m)) return; const h = m.querySelector('.mhead') || m.firstElementChild; if (!h) return; const b = `<button class="ib mbk" data-act="mback" aria-label="Retour à la liste">${ic('arrow-left', 20)}</button>`; if (h.classList.contains('mhead')) h.insertAdjacentHTML('afterbegin', b); else m.insertAdjacentHTML('afterbegin', `<div class="mhead mob">${b}</div>`); }).observe(document.getElementById('root'), { childList: true, subtree: true });
/* Appui long : le menu du clic droit (l'iPhone ne l'envoie pas tout seul) */
let lp = 0, lpAt = null, lpDone = false; const lpOff = () => { clearTimeout(lp); lpAt = null; };
document.addEventListener('touchstart', (e) => { lpOff(); lpDone = false; const el = e.target.closest?.('[data-ctx]'); if (!el || e.touches.length > 1 || e.target.closest('input,textarea,video')) return; const t = e.touches[0]; lpAt = [t.clientX, t.clientY]; lp = setTimeout(() => { lpDone = true; navigator.vibrate?.(12); e.target.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: lpAt[0], clientY: lpAt[1] })); }, 430); }, { passive: true });
document.addEventListener('touchmove', (e) => { if (lpAt && Math.hypot(e.touches[0].clientX - lpAt[0], e.touches[0].clientY - lpAt[1]) > 9) lpOff(); }, { passive: true }); document.addEventListener('touchend', (e) => { lpOff(); if (lpDone) { e.preventDefault(); lpDone = false; } }); document.addEventListener('contextmenu', (e) => { if (e.isTrusted) { e.preventDefault(); if (e.target.closest?.('[data-ctx]')) { lpOff(); if (lpDone) e.stopImmediatePropagation(); } } }, true);
/* Hauteur réelle quand le clavier est ouvert */
const vv = window.visualViewport, fitVv = () => { document.documentElement.style.setProperty('--vh', (vv ? vv.height : innerHeight) + 'px'); if (vv && ios) scrollTo(0, 0); if (chat.stick && $('#msgs')) $('#msgs').scrollTop = 1e9; }; vv?.addEventListener('resize', fitVv); fitVv();
/* Retour au premier plan : les connexions coupées par le téléphone sont reprises tout de suite */
let hid = 0; document.addEventListener('visibilitychange', () => { if (document.hidden) { hid = Date.now(); return; } if (!S.me) return; const long = Date.now() - hid > 15000; for (const h of Net.hosts) if (!h.pocket) { if (h.ok && long) { const ws = h.ws; let ok = false; ws.addEventListener('message', () => { ok = true; }, { once: true }); try { ws.send('ping'); } catch { /* fermé */ } setTimeout(() => { if (!ok && h.ws === ws) ws.close(); }, 4000); } else if (!h.ok) { h.tries = 0; h.retry(200); } } if (R.ws && long) { const w = R.ws; let ok = false; w.addEventListener('message', () => { ok = true; }, { once: true }); try { w.send('ping'); } catch { /* fermé */ } setTimeout(() => { if (!ok && R.ws === w) w.close(); }, 4000); } else if (!R.ws && R.url) { R.tries = 0; clearTimeout(R.timer); R.open(); } chat.read?.(); });
let wl = null; const awake = async () => { try { if (V.chan && !wl) { wl = await navigator.wakeLock?.request('screen'); wl?.addEventListener('release', () => { wl = null; }); } else if (!V.chan && wl) { wl.release(); wl = null; } } catch { /* refusé */ } }; setInterval(awake, 4000);
/* Notifications : par le programme de fond, seule façon permise sur téléphone */
notify = (title, body, click) => { if (store.get('notifs', true) === false || !document.hidden || !('Notification' in window) || Notification.permission !== 'granted') return; navigator.serviceWorker?.ready.then((r) => r.showNotification(title, { body: String(body).slice(0, 160), icon: 'icone-192.png', badge: 'icone-192.png', silent: false })).catch(() => {}); void click; };
document.addEventListener('click', () => { if (S.me && 'Notification' in window && Notification.permission === 'default' && standalone()) Notification.requestPermission().catch(() => {}); }, { once: false, passive: true });
if ('serviceWorker' in navigator && !window.PTEST) navigator.serviceWorker.register('sw.js').catch(() => {});
/* Onglet choisi toujours visible dans les barres qui défilent */
new MutationObserver(() => { for (const n of $$('.modal.set>nav,#panel>nav .pns')) { const on = $('.ch.on', n); if (on && n.dataset.on !== on.dataset.id) { n.dataset.on = on.dataset.id; n.scrollLeft = on.offsetLeft - (n.clientWidth - on.offsetWidth) / 2; } else if (on && !n.scrollLeft && on.offsetLeft > n.clientWidth) n.scrollLeft = on.offsetLeft - 60; } }).observe(document.body, { childList: true, subtree: true });
