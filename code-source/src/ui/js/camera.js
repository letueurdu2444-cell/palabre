'use strict';
/* Caméra : contour et animation de voix (visibles par tous), et mini-fenêtre quand Palabre n'est plus devant. */
const CFR = { sans: 'Aucun', trait: 'Simple', double: 'Double', pointille: 'Pointillé', degrade: 'Dégradé', tournant: 'Tournant', neon: 'Néon', arcenciel: 'Arc-en-ciel', feu: 'Feu', glace: 'Glace', pellicule: 'Pellicule', crayon: 'Crayon' };
const CAN = { sans: 'Aucune', lueur: 'Lueur', onde: 'Ondes', pulse: 'Pulsation', rebond: 'Rebond', barres: 'Barres', tour: 'Éclair', etincelles: 'Étincelles', vibre: 'Vibration' };
const CFL = { '': ['Normal', 'none'], nb: ['Noir et blanc', 'grayscale(1)'], sepia: ['Ancien', 'sepia(.75) contrast(1.05)'], chaud: ['Chaud', 'sepia(.25) saturate(1.35) hue-rotate(-8deg)'], froid: ['Froid', 'saturate(1.1) hue-rotate(14deg) brightness(1.03)'], vif: ['Vif', 'saturate(1.7) contrast(1.08)'], doux: ['Doux', 'brightness(1.1) contrast(.88) saturate(.9)'], film: ['Cinéma', 'contrast(1.28) saturate(.82) brightness(.95)'], bulle: ['Pop', 'saturate(2.3) contrast(1.25)'] };
const CDEF = { fr: 'sans', c1: '#f0a63c', c2: '#ef7d63', w: 4, r: 14, sp: 5, an: 'lueur', ac: '#7bc88f', am: 5, fl: '', nm: 'pilule', em: '', fit: 'entier' };
const camOf = (u) => ({ ...CDEF, ...(store.get('mini', {}).plain && u.id !== S.me?.id ? {} : u.cam || {}) });
const camv = () => ({ dev: '', res: '720', fps: '30', mirror: true, ...store.get('camv', {}) });

/* Vignette commune à la scène, à la mini-fenêtre et à l'aperçu. */
function camTile(doc, k) { const e = doc.createElement('div'); e.dataset.k = k; e.innerHTML = '<div class="tw"><div class="tb"></div><i class="cs"></i><i class="cf"></i><span class="ce"></span></div><div class="tl"></div>'; return e; }
function camDress(e, uid, scr, over) {
  const c = scr ? { ...CDEF, an: 'sans' } : over || camOf(U(uid)); if (scr) delete e.dataset.lv; else e.dataset.lv = uid; const cs = $('.cs', e), cf = $('.cf', e), key = c.fr + c.an; e.classList.add('n-' + c.nm); e.classList.toggle('plein', c.fit === 'rempli' && !scr);
  if (cf.dataset.key !== key) { cf.dataset.key = key; cf.className = 'cf c-' + c.fr; cs.className = 'cs a-' + c.an; cs.innerHTML = c.an === 'barres' ? Array.from({ length: 15 }, (_, i) => `<b style="--q:${(0.35 + 0.65 * Math.abs(Math.sin(i * 1.9 + 1))).toFixed(2)};--d:${(i * 0.037).toFixed(2)}s"></b>`).join('') : c.an === 'etincelles' ? Array.from({ length: 14 }, (_, i) => `<b style="left:${(i * 37.7) % 100}%;--d:${((i * 0.31) % 1.6).toFixed(2)}s;--x:${((i * 13) % 40) - 20}px"></b>`).join('') : c.an === 'onde' ? '<b></b><b></b><b></b>' : ''; }
  for (const [p, v] of Object.entries({ '--c1': c.c1, '--c2': c.c2, '--cw': c.w + 'px', '--cr': c.r + 'px', '--ct': (11 - c.sp) * 0.9 + 's', '--ac': c.ac, '--am': c.am / 5, '--cfl': (CFL[c.fl] || CFL[''])[1] })) e.style.setProperty(p, v);
  $('.ce', e).textContent = scr ? '' : c.em; e.dataset.an = c.an;
}
/* Appelé 16 fois par seconde avec le volume de chaque voix. */
const camLevel = (u, level, on) => { for (const d of [document, Mini.w?.document]) if (d) for (const e of d.querySelectorAll(`[data-lv="${u}"]`)) { const was = +e.dataset.v || 0, v = on ? Math.max(Math.min(1, level * 7), was * 0.8) : was * 0.7; const n = v < 0.03 ? 0 : Math.round(v * 8) / 8 || 0.125; if (n !== was) { e.dataset.v = n; e.style.setProperty('--lv', n); } if (e.classList.contains('parle') !== on) e.classList.toggle('parle', on); } if (on) Mini.last = u; };
const camTiles = (cid) => { const l = []; for (const p of S.voice[cid] || []) { const mine = p.uid === S.me.id, look = (id, k) => (V.chan !== cid || !id ? null : mine ? V[k] : V.peers.get(p.uid)?.streams[id]); if (p.screen) l.push({ k: p.uid + ':s', p, st: look(p.screen, 'screen'), scr: true }); l.push({ k: p.uid, p, st: look(p.cam, 'cam') }); } return l; };
const camVideo = (b, t) => { let v = $('video', b); if (!v) { b.innerHTML = ''; v = b.ownerDocument.createElement('video'); v.autoplay = v.playsInline = v.muted = true; b.append(v); } if (v.srcObject !== t.st) v.srcObject = t.st; v.classList.toggle('flip', !t.scr && t.p.uid === S.me.id && camv().mirror); return v; };

/* ---------- Mini-fenêtre ---------- */
const Mini = {
  w: null, last: '', st: { min: false, focus: true }, no: false, timer: null,
  cfg: () => ({ on: true, min: true, out: true, away: true, si: 'camera', who: 'tous', pos: 'bd', size: 'moyenne', op: 100, bar: true, scr: true, top: true, ...store.get('mini', {}) }),
  want() {
    const c = this.cfg(), l = S.voice[V.chan]; if (!S.me || !V.chan || !l || !c.on) return false; const seen = $('#stage')?.dataset.chan === V.chan;
    const where = this.st.min ? c.min : !this.st.focus ? c.out : c.away && !seen; if (!where) return false;
    return c.si === 'vocal' || (c.si === 'moi' ? !!(V.cam || V.screen) : l.some((p) => p.cam || (c.scr && p.screen)));
  },
  rest() { for (const v of $$('#stage video')) if (this.st.min) v.pause(); else if (v.paused) v.play().catch(() => {}); },
  sync() { clearTimeout(this.timer); this.timer = setTimeout(() => { const w = this.want(); if (!w) { this.no = false; this.close(); } else if (!this.no && !this.w) this.open(); else this.draw(); }, 200); },
  async open() {
    if (this.busy) return; this.busy = true; try { await desk.mini(this.cfg()); const w = this.want() && window.open('about:blank', 'palabre-mini'); if (!w) return; this.w = w; const d = w.document; d.title = 'Palabre'; d.body.className = 'mwin';
      const css = d.createElement('link'); css.rel = 'stylesheet'; css.href = new URL('app.css', location.href).href; d.head.append(css); d.body.innerHTML = '<div id="mg"></div><div id="mb"></div>';
      d.addEventListener('click', (e) => { const a = e.target.closest?.('[data-act]')?.dataset.act; if (a === 'mclose') { this.no = true; this.close(); } else if (a === 'mback') { const c = V.chan; desk.focus(); if (c) goChan(c); } else if (['mute', 'deaf', 'cam', 'hang'].includes(a)) { A[a](e.target); setTimeout(() => this.draw(), 80); } }); d.addEventListener('dblclick', (e) => { if (!e.target.closest('[data-act]')) desk.focus(); }); w.addEventListener('resize', () => this.draw());
      // Déplacée à la main : une zone de glisse de Windows empêcherait le survol des boutons.
      let g = null; d.addEventListener('pointerdown', (e) => { if (e.button || e.target.closest('[data-act]')) return; g = [e.screenX - w.screenX, e.screenY - w.screenY]; d.body.setPointerCapture(e.pointerId); }); d.addEventListener('pointermove', (e) => { if (g) w.moveTo(e.screenX - g[0], e.screenY - g[1]); }); for (const x of ['pointerup', 'pointercancel']) d.addEventListener(x, () => { g = null; }); w.addEventListener('pagehide', () => { if (this.w === w) { this.w = null; if (this.want()) this.no = true; } }); this.draw();
    } finally { this.busy = false; }
  },
  close() { const w = this.w; this.w = null; w?.close(); },
  list() { const c = this.cfg(), me = S.me.id; let l = camTiles(V.chan).filter((t) => c.scr || !t.scr); if (c.who === 'cameras') l = l.filter((t) => t.st); if (c.who === 'autres') l = l.filter((t) => t.p.uid !== me); if (c.who === 'moi') l = l.filter((t) => t.p.uid === me); if (c.who === 'parle') { const x = l.find((t) => t.scr) || l.find((t) => t.p.uid === this.last) || l.find((t) => t.st && t.p.uid !== me) || l[0]; l = x ? [x] : []; } return l.sort((a, b) => !!b.st - !!a.st).slice(0, 6); },
  draw() {
    const w = this.w; if (!w || w.closed || !V.chan) return; const d = w.document, h = d.documentElement, src = document.documentElement, c = this.cfg(); if (h.style.cssText !== src.style.cssText) h.style.cssText = src.style.cssText; Object.assign(h.dataset, src.dataset);
    const g = d.querySelector('#mg'), s = spaceOf(V.chan), l = this.list(), n = l.length, wide = g.clientWidth > g.clientHeight * 1.15, cols = n <= 1 ? 1 : n === 2 ? (wide ? 2 : 1) : n <= 4 ? 2 : wide ? 3 : 2; g.style.gridTemplateColumns = `repeat(${cols},minmax(0,1fr))`;
    const have = new Map([...g.children].map((e) => [e.dataset.k, e])); for (const [k, e] of have) if (!l.some((t) => t.k === k)) e.remove(); if (!n) g.innerHTML = '<p class="soft" data-k="_">Personne à afficher</p>';
    l.forEach((t, i) => { let e = have.get(t.k); if (!e) e = camTile(d, t.k); if (g.children[i] !== e) g.insertBefore(e, g.children[i] || null); const v = +e.dataset.v ? 'parle' : ''; e.className = `tile ${t.scr ? 'scr' : ''} ${v}`; camDress(e, t.p.uid, t.scr); const b = $('.tb', e); if (t.st) camVideo(b, t); else { const x = av(U(t.p.uid), 60); if (b.dataset.h !== x || !b.firstChild || $('video', b)) { b.dataset.h = x; b.innerHTML = x; } } const off = t.p.mute || t.p.deaf || t.p.smute; e.lastChild.innerHTML = `${off ? ic(t.p.deaf ? 'headphone-off' : 'mic-off', 12) : ''}<span>${esc(t.scr ? 'Écran' : nm(s, t.p.uid))}</span>`; });
    const off = V.mute || V.deaf || V.smute, bar = d.querySelector('#mb'); bar.hidden = !c.bar; bar.innerHTML = `${btn('mute', off ? 'mic-off' : 'mic', 'Micro', '', 'rb ' + (off ? 'red' : ''))}${btn('deaf', V.deaf ? 'headphone-off' : 'headphones', 'Son', '', 'rb ' + (V.deaf ? 'red' : ''))}${btn('cam', V.cam ? 'video' : 'video-off', 'Caméra', '', 'rb ' + (V.cam ? 'lit' : ''))}${btn('mback', 'maximize-2', 'Revenir à Palabre', '', 'rb')}${btn('hang', 'phone-off', 'Quitter le vocal', '', 'rb hang')}${btn('mclose', 'x', 'Fermer la mini-fenêtre', '', 'rb')}`;
  },
};
desk.onEtat((x) => { Object.assign(Mini.st, x); if (x.focus) Mini.no = false; Mini.rest(); Mini.sync(); });

/* ---------- Réglages ---------- */
let Cz = null;
function camTab() {
  const c = Cz || (Cz = { ...CDEF, ...(S.me.cam || {}) }), m = Mini.cfg(), v = camv(), sel = (at, k, l, cur, t) => `<label class="grow">${t}<select ${at}="${k}">${Object.entries(l).map(([i, n]) => `<option value="${i}" ${String(cur) === i ? 'selected' : ''}>${Array.isArray(n) ? n[0] : n}</option>`).join('')}</select></label>`, rg = (k, a, b, t, cur = c[k], at = 'data-cz') => `<label class="grow">${t}<input type="range" ${at}="${k}" min="${a}" max="${b}" value="${cur}"></label>`, co = (k, t) => `<label>${t}<input type="color" data-cz="${k}" value="${c[k]}"></label>`, sw = (k, t, h = '', on = m[k]) => `<label class="sw"><input type="checkbox" data-mn="${k}" ${on ? 'checked' : ''}><span>${t}${h ? `<small>${h}</small>` : ''}</span></label>`;
  const chips = (k, l) => `<div class="cch" role="group">${Object.entries(l).map(([i, n]) => `<button type="button" data-act="czPick" data-k="${k}" data-v="${i}" class="${c[k] === i ? 'on' : ''}">${n}</button>`).join('')}</div>`;
  return `<h2>Caméra</h2><div class="cpv"><div id="cpv"></div><div><p class="soft">Les autres voient ton contour et ton animation, avec ou sans caméra.</p><div class="row"><button type="button" class="b" data-act="czCam">${camPrev.st ? 'Couper l’aperçu' : 'Essayer avec ma caméra'}</button><button type="button" class="b" data-act="czVoice">${camPrev.fake ? 'Arrêter la fausse voix' : 'Simuler ma voix'}</button></div></div></div>
  <h3>Contour</h3>${chips('fr', CFR)}<div class="row">${co('c1', 'Couleur 1')}${co('c2', 'Couleur 2')}${rg('w', 1, 14, 'Épaisseur')}${rg('r', 0, 60, 'Arrondi')}${rg('sp', 1, 10, 'Vitesse')}</div>
  <h3>Quand tu parles</h3>${chips('an', CAN)}<div class="row">${co('ac', 'Couleur')}${rg('am', 1, 10, 'Force')}</div>
  <h3>Image</h3><div class="row">${sel('data-cz', 'fl', CFL, c.fl, 'Filtre')}${sel('data-cz', 'fit', { entier: 'Image entière', rempli: 'Remplir le cadre' }, c.fit, 'Cadrage')}${sel('data-cz', 'nm', { pilule: 'En bas à gauche', centre: 'En bas au centre', haut: 'En haut', survol: 'Au survol' }, c.nm, 'Ton nom')}<label>Emoji<input data-cz="em" class="tiny" maxlength="8" value="${esc(c.em)}" placeholder="⭐"></label></div>
  <div class="row"><label class="grow">Caméra<select data-cv="dev" id="cdev"><option value="">Par défaut</option></select></label>${sel('data-cv', 'res', { 360: '360p', 480: '480p', 720: '720p', 1080: '1080p' }, v.res, 'Qualité')}${sel('data-cv', 'fps', { 15: '15', 24: '24', 30: '30', 60: '60' }, v.fps, 'Images par seconde')}</div><label class="sw"><input type="checkbox" data-cv="mirror" ${v.mirror ? 'checked' : ''}><span>Me voir en miroir<small>Les autres te voient toujours à l'endroit</small></span></label>
${window.MOB ? '' : `<h3>Mini-fenêtre</h3>${sw('on', 'Garder la caméra en petit par-dessus le reste')}<div class="row two">${sw('min', 'Quand je réduis Palabre')}${sw('out', 'Quand je vais ailleurs', 'Site internet, jeu, autre appli')}${sw('away', 'Quand je change de salon', 'Tout en restant dans Palabre')}${sw('top', 'Toujours au premier plan')}${sw('bar', 'Afficher les boutons')}${sw('scr', 'Montrer aussi les partages d’écran')}</div>
  <div class="row">${sel('data-mn', 'si', { camera: 'Une caméra est allumée', moi: 'Ma caméra est allumée', vocal: 'Je suis en vocal' }, m.si, 'L’ouvrir si')}${sel('data-mn', 'who', { tous: 'Tout le monde', cameras: 'Ceux qui ont une caméra', autres: 'Les autres, sans moi', moi: 'Moi seulement', parle: 'La personne qui parle' }, m.who, 'Montrer')}</div><div class="row">${sel('data-mn', 'pos', { bd: 'En bas à droite', bg: 'En bas à gauche', hd: 'En haut à droite', hg: 'En haut à gauche', libre: 'Là où je la laisse' }, m.pos, 'Place')}${sel('data-mn', 'size', { petite: 'Petite', moyenne: 'Moyenne', grande: 'Grande' }, m.size, 'Taille')}${rg('op', 30, 100, 'Opacité', m.op, 'data-mn')}</div><p class="soft">Tu peux la déplacer et l'agrandir à la souris.</p>`}
  <h3>Affichage des autres</h3>${sw('plain', 'Cacher les contours et animations des autres', '', !!m.plain)}`;
}
const camPrev = {
  st: null, fake: 0,
  draw() { const z = $('#cpv'); if (!z) return this.stop(); let e = z.firstChild; if (!e) { e = camTile(document, 'ap'); z.append(e); } e.className = 'tile ' + (this.fake ? 'parle' : ''); camDress(e, S.me.id, false, Cz); const b = $('.tb', e), st = this.st || V.cam; if (st) camVideo(b, { st, p: { uid: S.me.id } }); else b.innerHTML = av(S.me, 84); e.lastChild.innerHTML = `<span>${esc(S.me.display)}</span>`; },
  stop() { this.st?.getTracks().forEach((t) => t.stop()); this.st = null; clearInterval(this.fake); this.fake = 0; },
};
let czT = 0; const czSave = () => { clearTimeout(czT); czT = setTimeout(() => { if (Cz) Net.mine({ cam: { ...Cz } }); }, 500); };
async function camBind() {
  camPrev.draw(); $$('[data-cz]').forEach((i) => { i.oninput = () => { Cz[i.dataset.cz] = i.type === 'range' ? +i.value : i.value; camPrev.draw(); czSave(); }; });
  $$('[data-mn]').forEach((i) => { i.onchange = async () => { store.set('mini', { ...store.get('mini', {}), [i.dataset.mn]: i.type === 'checkbox' ? i.checked : i.type === 'range' ? +i.value : i.value }); await desk.mini(Mini.cfg()); Mini.no = false; Mini.sync(); draw.stage(); }; });
  $$('[data-cv]').forEach((i) => { i.onchange = async () => { store.set('camv', { ...store.get('camv', {}), [i.dataset.cv]: i.type === 'checkbox' ? i.checked : i.value }); if (i.dataset.cv !== 'mirror') { if (V.cam) { V.stopVideo('cam'); await V.toggleCam(); } if (camPrev.st) { camPrev.st.getTracks().forEach((t) => t.stop()); camPrev.st = null; await A.czCam(); } } camPrev.draw(); draw.stage(); }; });
  const l = (await navigator.mediaDevices.enumerateDevices().catch(() => [])).filter((d) => d.kind === 'videoinput'), z = $('#cdev'); if (z) z.innerHTML = `<option value="">Par défaut</option>${l.map((d, i) => `<option value="${esc(d.deviceId)}" ${camv().dev === d.deviceId ? 'selected' : ''}>${esc(d.label || 'Caméra ' + (i + 1))}</option>`).join('')}`;
}
const camAsk = () => { const v = camv(); return navigator.mediaDevices.getUserMedia({ video: { ...(v.dev ? { deviceId: { ideal: v.dev } } : {}), height: { ideal: +v.res }, width: { ideal: Math.round((+v.res * 16) / 9) }, frameRate: { ideal: +v.fps } } }); };
Object.assign(A, {
  czPick(el) { Cz[el.dataset.k] = el.dataset.v; $$('.on', el.parentNode).forEach((b) => b.classList.remove('on')); el.classList.add('on'); camPrev.draw(); czSave(); },
  async czCam() { if (camPrev.st) { camPrev.st.getTracks().forEach((t) => t.stop()); camPrev.st = null; } else try { const s = await camAsk(); if (!$('#cpv')) return s.getTracks().forEach((t) => t.stop()); camPrev.st = s; } catch { toast('Caméra introuvable ou refusée.', 'bad'); } const b = $('[data-act=czCam]'); if (b) b.textContent = camPrev.st ? 'Couper l’aperçu' : 'Essayer avec ma caméra'; camPrev.draw(); },
  czVoice(el) { if (camPrev.fake) { clearInterval(camPrev.fake); camPrev.fake = 0; $('#cpv .tile').style.setProperty('--lv', 0); } else { let i = 0; camPrev.fake = setInterval(() => { const e = $('#cpv .tile'); if (!e) return camPrev.stop(); e.classList.add('parle'); e.style.setProperty('--lv', (0.35 + 0.35 * Math.sin(i / 2.1) + 0.3 * Math.abs(Math.sin(i++ / 0.9))).toFixed(2)); }, 70); } el.textContent = camPrev.fake ? 'Arrêter la fausse voix' : 'Simuler ma voix'; camPrev.draw(); },
});
