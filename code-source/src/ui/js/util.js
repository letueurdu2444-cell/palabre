'use strict';
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ic = (n, s = 18) => `<svg class="ic" width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[n] || ''}</svg>`;
const btn = (act, icon, title, attrs = '', cls = 'ib') => `<button type="button" class="${cls}" data-act="${act}" title="${esc(title)}" aria-label="${esc(title)}" ${attrs}>${ic(icon)}</button>`;
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* stockage indisponible */ } },
  del(k) { try { localStorage.removeItem(k); } catch { /* rien */ } },
};
const two = (n) => String(n).padStart(2, '0');
const hm = (t) => { const d = new Date(t), k = store.get('look', {}).clock, h = d.getHours(), m = two(d.getMinutes()); return k === '12' ? `${h % 12 || 12}:${m} ${h < 12 ? 'AM' : 'PM'}` : `${two(h)}:${m}${k === 'sec' ? ':' + two(d.getSeconds()) : ''}`; };
const dayKey = (t) => new Date(t).toDateString();
const dayName = (t) => {
  const y = new Date(); y.setDate(y.getDate() - 1);
  if (dayKey(t) === dayKey(Date.now())) return "Aujourd'hui";
  if (dayKey(t) === y.toDateString()) return 'Hier';
  return new Date(t).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
};
const when = (t) => (dayKey(t) === dayKey(Date.now()) ? hm(t) : new Date(t).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' }) + ' ' + hm(t));
const size = (n) => (n < 1024 ? n + ' o' : n < 1048576 ? (n / 1024).toFixed(0) + ' Ko' : (n / 1048576).toFixed(1).replace('.', ',') + ' Mo');
const plural = (n, s, p = s + 's') => `${n} ${n > 1 ? p : s}`;
const initials = (s) => { const w = s.trim().split(/\s+/); return ([...w[0]][0] + (w[1] ? [...w[1]][0] : '')).toUpperCase(); };
// Texte sombre ou clair selon la couleur de fond
const inkOn = (h) => { const n = parseInt(h.slice(1), 16), l = 0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255); return l > 140 ? '#10201f' : '#ffffff'; };

function toast(text, kind = '') {
  const t = document.createElement('div'); t.className = 'toast ' + kind; t.textContent = text;
  $('#toasts').append(t); setTimeout(() => t.remove(), kind === 'bad' ? 6000 : 3500);
}

/* Mise en forme des messages : tout est échappé avant d'ajouter des balises. */
function md(src, me) {
  const keep = []; const hold = (h) => `\u0000${keep.push(h) - 1}\u0000`;
  let s = esc(String(src).replace(/\u0000/g, ''));
  s = s.replace(/```(?:[\w+-]*\n)?([\s\S]+?)```\n?/g, (_, c) => hold(`<pre><code>${c.replace(/\n$/, '')}</code></pre>`));
  s = s.replace(/`([^`\n]+)`/g, (_, c) => hold(`<code>${c}</code>`));
  s = s.replace(/https?:\/\/[^\s<]+/g, (u) => {
    const cut = /(?:[).,;!?]|&#39;|&quot;|&gt;)+$/.exec(u); let tail = '';
    if (cut && !(cut[0] === ')' && u.includes('('))) { tail = cut[0]; u = u.slice(0, -tail.length); }
    return hold(`<a href="${u}" target="_blank" rel="noreferrer">${u}</a>`) + tail;
  });
  s = s.replace(/(^|[^\w@])@([a-z0-9_.-]{2,24})/gi, (all, pre, n) => {
    const low = n.toLowerCase(); const u = low === 'tous' ? { id: 'tous', display: 'tous' } : byName(low) || roleBySlug(low);
    return u ? pre + hold(`<span class="mention${u.id === me || u.id === 'tous' || u.mine ? ' me' : ''}" ${u.id === 'tous' || u.role ? '' : `data-act="profile" data-id="${u.id}"`}>@${esc(u.display)}</span>`) : all;
  });
  s = s.replace(/:([a-z0-9_]{2,24}):/g, (all, n) => { const e = emoji(n); return e ? hold(`<img class="em" src="${esc(e)}" alt=":${n}:" title=":${n}:">`) : all; });
  s = s.replace(/(^|\n)(#{1,3}) ([^\n]+)\n?/g, (_, a, l, t) => `${a}<b class="h${l.length}">${t}</b>`).replace(/(^|\n)[-*] ([^\n]+)/g, '$1<span class="li">$2</span>');
  s = s.replace(/\*\*([^\n]+?)\*\*/g, '<strong>$1</strong>').replace(/__([^\n]+?)__/g, '<u>$1</u>')
    .replace(/~~([^\n]+?)~~/g, '<s>$1</s>').replace(/\|\|([^\n]+?)\|\|/g, '<span class="spoil" data-act="spoil">$1</span>')
    .replace(/(^|[^*\w])\*([^*\n]+?)\*(?!\w)/g, '$1<em>$2</em>').replace(/(^|[^_\w])_([^_\n]+?)_(?!\w)/g, '$1<em>$2</em>');
  s = s.replace(/(?:^|\n)&gt; ?([^\n]*(?:\n&gt; ?[^\n]*)*)/g, (_, q) => `<blockquote>${q.replace(/\n&gt; ?/g, '\n')}</blockquote>`);
  while (/\u0000\d+\u0000/.test(s)) s = s.replace(/\u0000(\d+)\u0000/g, (_, i) => keep[i]);
  return s;
}

const slug = (v) => v.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9_.-]+/g, '-');
const byName = (n) => { const s = curSpace(), d = S.dms.find((x) => x.id === S.at.chan), ids = s ? Object.keys(s.members) : d?.users || []; const i = ids.find((x) => (s || d)._h.users.get(x)?.name === n); return i ? { ...U(i), display: nm(s, i) } : null; };
const roleBySlug = (n) => { const s = curSpace(), r = s?.roles.find((x) => x.id !== 'all' && slug(x.name) === n); return r ? { id: r.id, display: r.name, role: true, mine: s.members[S.me.id]?.roles.includes(r.id) } : null; };
const emoji = (n) => { const s = curSpace(), e = s?.emojis.find((x) => x.name === n && x.kind === 'emoji'); return e ? Net.file(e.id, s._h) : null; };

/* Petits sons synthétisés */
let actx;
function beep(notes, vol = 0.06) {
  if (store.get('sounds', true) === false) return;
  vol *= (store.get('look', {}).vol ?? 100) / 100; if (vol <= 0) return; actx ||= new AudioContext(); let t = actx.currentTime;
  for (const [f, d] of notes) {
    const o = actx.createOscillator(), g = actx.createGain(); o.type = 'triangle'; o.frequency.value = f;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    o.connect(g).connect(actx.destination); o.start(t); o.stop(t + d); t += d * 0.6;
  }
}
const SND = { msg: [[660, 0.12], [880, 0.16]], join: [[440, 0.12], [587, 0.16]], leave: [[587, 0.12], [392, 0.18]], mute: [[330, 0.1]], ring: [[523, 0.25], [659, 0.25], [784, 0.4]], carillon: [[784, 0.18], [988, 0.18], [1175, 0.3]], fanfare: [[523, 0.12], [523, 0.12], [659, 0.12], [784, 0.35]], bulle: [[520, 0.07], [780, 0.09]], porte: [[262, 0.14], [392, 0.22]], triste: [[440, 0.2], [392, 0.2], [330, 0.4]] };

/* Boîte à sons : tout est synthétisé, aucun fichier. */
const BOARD = { Fanfare: [[523, .12], [523, .12], [523, .12], [659, .4]], Triste: [[392, .3], [370, .3], [349, .3], [330, .7]], Pièce: [[988, .1], [1319, .4]], Klaxon: [[233, .35], [233, .5]], Montée: [[262, .1], [330, .1], [392, .1], [523, .1], [659, .1], [784, .3]], Laser: [[1600, .08], [1200, .08], [800, .08], [400, .15]], Suspense: [[110, .5], [117, .5], [110, .9]], Sonnette: [[784, .4], [622, .7]] };

/* Fenêtres et menus */
let layerClose = null;
function modal(html, cls = '', onClose = null) {
  closeModal(); layerClose = onClose;
  $('#layer').innerHTML = `<div class="veil" data-act="veil"><div class="modal ${cls}" role="dialog" aria-modal="true">${html}</div></div>`;
  const m = $('#layer .modal'); (m.querySelector('[autofocus]') || m.querySelector('input,button'))?.focus();
  return m;
}
function closeModal() { if (!$('#layer').innerHTML) return false; $('#layer').innerHTML = ''; const f = layerClose; layerClose = null; f?.(); return true; }
function pop(html, anchor, cls = '') {
  const p = $('#pop'); p.innerHTML = `<div class="menu ${cls}">${html}</div>`;
  const b = p.firstChild, r = anchor.getBoundingClientRect ? anchor.getBoundingClientRect() : { left: anchor.x, right: anchor.x, top: anchor.y, bottom: anchor.y };
  const w = b.offsetWidth, h = b.offsetHeight;
  let x = Math.min(r.left, innerWidth - w - 8), y = r.bottom + 6;
  if (y + h > innerHeight - 8) y = Math.max(8, r.top - h - 6);
  b.style.left = Math.max(8, x) + 'px'; b.style.top = y + 'px'; return b;
}
const closePop = () => { const had = !!$('#pop').innerHTML; $('#pop').innerHTML = ''; return had; };
function ask(title, text, yes, danger = true) {
  return new Promise((ok) => {
    let r = false;
    const m = modal(`<h2>${esc(title)}</h2><p class="soft">${esc(text)}</p><div class="row end"><button class="b" data-x>Annuler</button><button class="b ${danger ? 'bad' : 'go'}" data-y>${esc(yes)}</button></div>`, 'small', () => ok(r));
    m.querySelector('[data-x]').onclick = closeModal; m.querySelector('[data-y]').onclick = () => { r = true; closeModal(); };
  });
}
