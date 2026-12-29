'use strict';
/* Personnalisation : thèmes, fond d'écran, formes, polices, sons. Tout reste sur ce PC. */
const ACCENTS = ['#f0a63c', '#ef7d63', '#e8709a', '#c795d6', '#7fb0ee', '#7cc4b4', '#a5c25c', '#e6d35c'];
const THEMES = {
  nuit: ['Nuit', '#162a28', '#e6efea'], encre: ['Encre', '#0e1012', '#eceef0'], jour: ['Jour', '#fbfdfb', '#17302c'],
  abysse: ['Abysse', '#12233d', '#e4ecf8'], prune: ['Prune', '#2b1a33', '#f1e6f4'], braise: ['Braise', '#2e1b18', '#f7e9e3'], foret: ['Forêt', '#1d2b1a', '#e9f1e4'], ardoise: ['Ardoise', '#2a2f38', '#e9ecf1'],
  rose: ['Bonbon', '#fdf1f5', '#4a1f33'], sable: ['Sable', '#f6efe2', '#3b2d1c'], lagon: ['Lagon', '#ebf6f8', '#12363f'], contraste: ['Contraste', '#000000', '#ffffff'],
  cacao: ['Cacao', '#2b211c', '#f3e8dc'], olive: ['Olive', '#26281a', '#eef0dc'], petrole: ['Pétrole', '#0f2a33', '#dff1f4'], bordeaux: ['Bordeaux', '#2c141c', '#f8e6ea'], indigo: ['Indigo', '#1b1a3a', '#e9e8fb'], cendre: ['Cendre', '#232323', '#ececec'],
  menthe: ['Menthe', '#edf8f2', '#0f2f20'], lavande: ['Lavande', '#f1eefb', '#2c2350'], peche: ['Pêche', '#fdf0e6', '#4a2a17'], craie: ['Craie', '#f3f3f1', '#26282a'],
};
const FONTS = { instru: ['Palabre', 'Instru', 'Brico'], nunito: ['Ronde', 'Nunito', 'Nunito'], atkinson: ['Très lisible', 'Atkinson', 'Atkinson'], lora: ['Livre', 'Lora', 'Lora'], systeme: ['Windows', '"Segoe UI",system-ui', '"Segoe UI",system-ui'], mono: ['Machine', 'Consolas,"Cascadia Mono",monospace', 'Consolas,"Cascadia Mono",monospace'] };
const FRAMES = { '': 'Aucun', anneau: 'Anneau', neon: 'Néon', pointilles: 'Pointillés', double: 'Double', arc: 'Arc-en-ciel', couronne: 'Couronne' };
const NAMES = { '': 'Simple', degrade: 'Dégradé', lueur: 'Lueur', contour: 'Souligné' };
const PINGS = { bulle: ['Bulle', [[660, 0.12], [880, 0.16]]], goutte: ['Goutte', [[1200, 0.06], [900, 0.14]]], cloche: ['Cloche', [[1046, 0.5]]], retro: ['Rétro', [[440, 0.07], [660, 0.07], [990, 0.12]]], bois: ['Bois', [[220, 0.06], [330, 0.09]]] };
const hexOk = (v) => /^#[0-9a-f]{6}$/i.test(v || '');
const mix = (a, b, t) => '#' + [1, 3, 5].map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - t) + parseInt(b.slice(i, i + 2), 16) * t).toString(16).padStart(2, '0')).join('');
const lum = (h) => { const f = (i) => { const c = parseInt(h.slice(i, i + 2), 16) / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(1) + 0.7152 * f(3) + 0.0722 * f(5); };
const contrast = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
/* À partir d'un fond et d'une couleur de texte, on déduit toutes les autres surfaces. */
function shades(bg, ink, o = {}) {
  const light = lum(bg) > 0.35, d = light ? ink : '#000000', k = light ? [0.13, 0.06] : [0.45, 0.26];
  const sd = hexOk(o.side) ? o.side : '';
  return { '--main': bg, '--mg': hexOk(o.bg2) ? `linear-gradient(160deg,${bg},${o.bg2})` : bg, '--ink': ink, '--bar': sd ? mix(sd, d, k[0]) : mix(bg, d, k[0]), '--side': sd || mix(bg, d, k[1]), '--up': mix(bg, ink, light ? 0.1 : 0.09), '--line': mix(bg, ink, 0.2), '--soft': mix(ink, bg, light ? 0.28 : 0.32), '--bad': light ? '#b83c28' : '#f08573', '--ok': light ? '#2e8b57' : '#7bc88f', '--idle': light ? '#b98200' : '#f0c04c', 'color-scheme': light ? 'light' : 'dark' };
}
const myThemes = () => store.get('mesthemes', []), myTheme = (k) => (k === 'perso' ? store.get('perso', null) : String(k).startsWith('my:') ? myThemes().find((t) => 'my:' + t.id === k) : null);
const themeVars = (k, own = myTheme(k)) => (own ? shades(own.bg, own.ink, own) : ['nuit', 'encre', 'jour'].includes(k) || !THEMES[k] ? null : shades(THEMES[k][1], THEMES[k][2]));
const css = (v) => (v ? Object.entries(v).map(([a, b]) => `${a}:${b}`).join(';') : '');
let shown = '';
function look() {
  const h = document.documentElement, L = store.get('look', {}), sp = S.me && L.srv !== false ? curSpace()?.look : null, k = sp && (THEMES[sp.theme] ? sp.theme : 'nuit') || pickTheme(L), v = themeVars(k), a0 = (sp && sp.accent) || store.get('accent', ACCENTS[0]);
  for (const x of ['--mg', '--main', '--ink', '--bar', '--side', '--up', '--line', '--soft', '--bad', '--ok', '--idle', 'color-scheme']) h.style.removeProperty(x);
  h.dataset.theme = ['nuit', 'encre', 'jour'].includes(k) ? k : 'x'; if (v) for (const [x, y] of Object.entries(v)) h.style.setProperty(x, y); else if (h.dataset.theme === 'x') h.dataset.theme = 'nuit';
  // La couleur choisie est ajustée juste assez pour rester visible sur ce thème.
  const base = { nuit: ['#162a28', '#e6efea'], encre: ['#0e1012', '#eceef0'], jour: ['#e9f0eb', '#17302c'] }[k] || (v ? [v['--side'], v['--ink']] : ['#162a28', '#e6efea']); let a = hexOk(a0) ? a0 : ACCENTS[0]; for (let i = 0; i < 12 && contrast(a, base[0]) < 3.2; i++) a = mix(a, base[1], 0.1);
  h.style.setProperty('--accent', a); h.style.setProperty('--on', inkOn(a)); h.style.fontSize = store.get('zoom', 15) + 'px';
  const f = FONTS[L.font] || FONTS.instru; h.style.setProperty('--font', f[1]); h.style.setProperty('--head', f[2]);
  h.style.setProperty('--r', (L.round ?? 100) / 100); h.style.setProperty('--avr', { rond: '50%', doux: '32%', carre: '12%' }[L.avatar] || '32%'); h.style.setProperty('--sidew', (L.side || 276) + 'px');
  Object.assign(h.dataset, { dense: store.get('dense', false) ? '1' : '', msg: L.msg || 'bubble', still: L.still ? '1' : '', rail: L.rail === 'right' ? 'right' : 'left' });
  const w = L.wall ? store.get('wall', '') : ''; h.dataset.wall = w ? '1' : ''; h.style.setProperty('--wall', w ? `url("${w}")` : 'none'); h.style.setProperty('--wallo', (L.wallo ?? 25) / 100); h.style.setProperty('--wallb', (L.wallb ?? 0) + 'px');
  look2(h, L);
  SND.msg = (PINGS[L.ping] || PINGS.bulle)[1];
  const c = getComputedStyle(h), o = [c.getPropertyValue('--bar').trim(), c.getPropertyValue('--ink').trim()]; if (o.join() !== shown) { shown = o.join(); desk.overlay({ color: o[0], symbol: o[1] }); }
}
const setLook = (k, v) => { store.set('look', { ...store.get('look', {}), [k]: v }); look(); if (k === 'deco' && $('#main')) dress(chanOf(S.at.chan)); };
const themeCode = (t) => 'PALABRE-' + btoa(JSON.stringify([t.bg, t.ink, t.accent, t.side || '', t.bg2 || ''])).replace(/=+$/, '');
function readCode(s) { try { const [bg, ink, accent, side, bg2] = JSON.parse(atob(String(s).trim().replace(/^PALABRE-/, ''))); if ([bg, ink, accent].every(hexOk)) return { bg, ink, accent, side: hexOk(side) ? side : '', bg2: hexOk(bg2) ? bg2 : '' }; } catch { /* code illisible */ } throw new Error("Ce code de thème n'est pas valide."); }
/* Le fond est réduit avant d'être gardé, pour rester léger. */
async function setWall(file) {
  const b = await createImageBitmap(file), k = Math.min(1, 1600 / b.width, 1000 / b.height), c = document.createElement('canvas'); c.width = b.width * k; c.height = b.height * k; c.getContext('2d').drawImage(b, 0, 0, c.width, c.height);
  store.set('wall', c.toDataURL('image/jpeg', 0.82)); if (!store.get('wall', '')) throw new Error('Cette image est trop lourde.'); setLook('wall', true);
}
const seg = (name, list, cur) => `<div class="seg pick" role="group" aria-label="${name}">${list.map(([k, n]) => `<button type="button" data-act="lk" data-k="${name}" data-v="${k}" class="${String(cur) === k ? 'on' : ''}">${n}</button>`).join('')}</div>`;
const range = (k, a, b, v, label) => `<label>${label}<input type="range" data-lk="${k}" min="${a}" max="${b}" value="${v}"></label>`;
const lookTab = {
  themes() {
    const cur = store.get('theme', 'nuit'), own = store.get('perso', null), L = store.get('look', {}), card = (k, n) => `<button data-act="theme" data-id="${k}" ${['nuit', 'encre', 'jour'].includes(k) ? `data-theme="${k}"` : `style="${css(themeVars(k))}"`} class="${cur === k ? 'on' : ''}"><i><b></b><u></u></i>${n}</button>`;
    return `<h2>Thèmes</h2><div class="themes">${Object.entries(THEMES).map(([k, t]) => card(k, t[0])).join('')}${own ? card('perso', 'Le mien') : ''}${myThemes().map((t) => card('my:' + t.id, esc(t.name))).join('')}</div><button class="b" data-act="mkTheme">${ic('paintbrush', 16)} Créer un thème</button> ${/^(perso|my:)/.test(cur) ? '<button class="b" data-act="edTheme">Modifier celui-ci</button> <button class="b" data-act="rmTheme">Le supprimer</button>' : ''}${autoRow(L)}<h3>Couleur principale</h3><div class="row accs">${ACCENTS.map((c) => `<button class="acc ${store.get('accent', ACCENTS[0]) === c ? 'on' : ''}" data-act="accent" data-c="${c}" style="background:${c}" aria-label="Couleur ${c}"></button>`).join('')}<label class="inl">Autre<input type="color" id="acc" value="${store.get('accent', ACCENTS[0])}"></label></div>
    <h3>Fond de la conversation</h3><div class="row"><button class="b" data-act="wall">${ic('image', 16)} ${L.wall ? "Changer l'image" : 'Choisir une image'}</button>${L.wall ? '<button class="b" data-act="noWall">Retirer</button>' : ''}</div>${L.wall ? `<label class="sw"><input type="checkbox" data-lk="walla" ${L.walla ? 'checked' : ''}><span>Étendre l'image à toute l'application</span></label><div class="row two">${range('wallo', 5, 80, L.wallo ?? 25, 'Visibilité')}${range('wallb', 0, 20, L.wallb ?? 0, 'Flou')}</div>` : ''}
    <h3>Ambiance animée</h3><p class="soft">Derrière tes conversations, sauf si le salon a déjà la sienne.</p>${seg('fx', Object.entries(FXN), L.fx || '')}
    <label class="sw"><input type="checkbox" data-lk="deco" ${L.deco !== false ? 'checked' : ''}><span>Afficher les décors des salons<small>Fonds, images et ambiances choisis par chaque serveur</small></span></label><label class="sw"><input type="checkbox" data-lk="srv" ${L.srv !== false ? 'checked' : ''}><span>Utiliser le style choisi par chaque serveur<small>Les couleurs changent quand tu entres dans un serveur qui a son propre style</small></span></label>`;
  },
  forme() {
    const L = store.get('look', {});
    return `<h2>Affichage</h2>${msgDemo()}<h3>Messages</h3>${seg('msg', [['classic', 'Classique'], ['bubble', 'Bulles'], ['line', 'Une ligne']], L.msg || 'bubble')}<label class="sw"><input type="checkbox" id="dense" ${store.get('dense', false) ? 'checked' : ''}><span>Messages resserrés</span></label>${msgOpts(L)}<h3>Police</h3><div class="fonts">${Object.entries(FONTS).map(([k, f]) => `<button type="button" data-act="lk" data-k="font" data-v="${k}" class="${(L.font || 'instru') === k ? 'on' : ''}" style='font-family:${f[1]}'>${f[0]}</button>`).join('')}</div><label>Taille du texte<input type="range" id="zoom" min="13" max="19" value="${store.get('zoom', 15)}"></label>
    <h3>Formes</h3>${seg('avatar', [['rond', 'Ronds'], ['doux', 'Doux'], ['carre', 'Carrés']], L.avatar || 'doux')}<div class="row two">${range('round', 0, 160, L.round ?? 100, 'Arrondi des coins')}${range('side', 230, 380, L.side || 276, 'Largeur de la colonne')}</div><h3>Colonne des serveurs et salons</h3>${seg('rail', [['left', 'À gauche'], ['right', 'À droite']], L.rail === 'right' ? 'right' : 'left')}<h3>Heure</h3>${seg('clock', [['24', '14:30'], ['12', '2:30 PM'], ['sec', '14:30:05']], L.clock || '24')}<label class="sw"><input type="checkbox" data-lk="still" ${L.still ? 'checked' : ''}><span>Réduire les animations</span></label><label class="sw"><input type="checkbox" data-lk="zen" ${L.zen ? 'checked' : ''}><span>Mode concentration<small>Cache les colonnes. Ctrl + Maj + F pour l'activer ou le couper</small></span></label>`;
  },
  bind() {
    $$('[data-lk]').forEach((i) => { i.oninput = () => { setLook(i.dataset.lk, i.type === 'checkbox' ? i.checked : ['color', 'time'].includes(i.type) || i.tagName === 'SELECT' ? i.value : +i.value); if (i.dataset.lk === 'fx') dress(chanOf(S.at.chan)); if (i.dataset.re) settings(); }; });
    if ($('#zoom')) $('#zoom').oninput = (e) => { store.set('zoom', +e.target.value); look(); }; if ($('#dense')) $('#dense').onchange = (e) => { store.set('dense', e.target.checked); look(); };
    if ($('#acc')) $('#acc').oninput = (e) => { store.set('accent', e.target.value); look(); };
  },
};
/* Atelier de thème, avec aperçu en direct et contrôle de lisibilité */
let labT = null;
function themeLab(from) {
  const t = labT = { bg: '#1c2440', ink: '#eef1fb', accent: '#f0a63c', side: '', bg2: '', name: '', ...(from?.bg ? from : {}) }, opt = (k, n, z) => `<label class="lo"><input type="checkbox" name="${k}On" ${t[k] ? 'checked' : ''}><span>${n}</span><input type="color" name="${k}" value="${t[k] || z}"></label>`;
  const m = modal(`<h2>${t.id ? 'Modifier ce thème' : 'Nouveau thème'}</h2><div class="lab"><form data-form="perso"><label>Nom<input name="name" maxlength="24" value="${esc(t.name || '')}" placeholder="Mon thème"></label><label>Fond<input type="color" name="bg" value="${t.bg}"></label><label>Texte<input type="color" name="ink" value="${t.ink}"></label><label>Couleur principale<input type="color" name="accent" value="${t.accent}"></label>${opt('side', 'Colonnes d’une autre couleur', '#141a30')}${opt('bg2', 'Fond en dégradé', '#3a2450')}<button type="button" class="b" data-r>${ic('sparkles', 16)} Surprends-moi</button><p class="soft" id="lisi" role="status"></p><button class="b go">Enregistrer et utiliser</button></form><div class="demo"><div class="d1"></div><div class="d2"><b>général</b><span>idées</span><span>photos</span></div><div class="d3"><p><b>Nadia</b><br>Voilà à quoi ça ressemble.</p><p><b>Karim</b><br><em>@Nadia</em> j'adore !</p><button type="button" class="b go" tabindex="-1">Envoyer</button></div></div></div><hr><form data-form="tcode"><label>Partager : copie ce code, ou colle celui d'un ami<div class="row"><input name="code" class="grow" value="${themeCode(t)}" autocomplete="off">${btn('copyCode', 'copy', 'Copier')}<button class="b">Charger</button></div></label></form>`, 'wide');
  const f = $('[data-form=perso]', m), read = () => { const d = Object.fromEntries(new FormData(f)); return { name: d.name, bg: d.bg, ink: d.ink, accent: d.accent, side: d.sideOn ? d.side : '', bg2: d.bg2On ? d.bg2 : '' }; }, paint = () => { const d = read(), k = Math.min(...[d.bg, d.side, d.bg2].filter(Boolean).map((x) => contrast(x, d.ink))); $('.demo', m).style.cssText = css(shades(d.bg, d.ink, d)) + `;--accent:${d.accent};--on:${inkOn(d.accent)}`; $('#lisi').textContent = k >= 7 ? 'Lisibilité : excellente' : k >= 4.5 ? 'Lisibilité : bonne' : 'Lisibilité faible : éloigne la couleur du texte de celles des fonds.'; $('#lisi').className = k >= 4.5 ? 'soft' : 'warn'; $('[name=code]', m).value = themeCode(d); };
  f.oninput = paint; $('[data-r]', m).onclick = () => { const H = Math.random() * 360, hsl = (h, s, l) => { const a = s * Math.min(l, 1 - l), g = (n) => { const k = (n + h / 30) % 12; return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))).toString(16).padStart(2, '0'); }; return `#${g(0)}${g(8)}${g(4)}`; }, li = Math.random() < 0.3; f.bg.value = hsl(H, 0.35, li ? 0.96 : 0.14); f.ink.value = hsl(H, 0.3, li ? 0.15 : 0.93); f.accent.value = hsl((H + 120 + Math.random() * 120) % 360, 0.75, li ? 0.45 : 0.65); f.side.value = hsl((H + 30) % 360, 0.35, li ? 0.9 : 0.1); f.bg2.value = hsl((H + 50) % 360, 0.4, li ? 0.92 : 0.2); f.sideOn.checked = Math.random() < 0.5; f.bg2On.checked = Math.random() < 0.6; paint(); }; paint();
  f.dataset.ready = '1'; f._read = read;
}
Object.assign(F, {
  perso(_d, f) { const d = f._read(), l = myThemes(), id = labT.id || Date.now().toString(36), t = { ...d, id, name: d.name.trim() || 'Mon thème' }, i = l.findIndex((x) => x.id === id); if (i >= 0) l[i] = t; else if (l.length >= 12) return toast('12 thèmes au plus. Supprimes-en un.', 'bad'); else l.push(t); store.set('mesthemes', l); store.set('theme', 'my:' + id); store.set('accent', t.accent); setLookQ('auto', ''); look(); settings('look'); },
  tcode(d) { try { themeLab({ ...readCode(d.code), name: '' }); toast('Thème chargé. Clique sur « Enregistrer et utiliser ».'); } catch (e) { toast(e.message, 'bad'); } },
});
Object.assign(A, {
  lk: (el) => { setLook(el.dataset.k, el.dataset.v); if (el.dataset.k === 'ping') beep(SND.msg); if (el.dataset.k === 'snd' && SND[el.dataset.v]) beep(SND[el.dataset.v], 0.05); if (el.dataset.k === 'fx' && $('#main')) dress(chanOf(S.at.chan)); if (['clock'].includes(el.dataset.k)) chat.list(); settings(); }, mkTheme: () => themeLab(), edTheme: () => { const k = store.get('theme'), t = myTheme(k); themeLab(k === 'perso' ? { ...t, name: 'Le mien' } : t); }, async rmTheme() { const k = store.get('theme'); if (!(await ask('Supprimer ce thème ?', 'Tu reviendras au thème Nuit.', 'Supprimer'))) return settings('look'); if (k === 'perso') store.del('perso'); else store.set('mesthemes', myThemes().filter((t) => 'my:' + t.id !== k)); store.set('theme', 'nuit'); look(); settings('look'); }, copyCode: (el) => A.copy({ dataset: { t: el.parentNode.querySelector('input').value } }),
  theme: (el) => { store.set('theme', el.dataset.id); setLookQ('auto', ''); const own = myTheme(el.dataset.id); if (own) store.set('accent', own.accent); look(); settings(); }, accent: (el) => { store.set('accent', el.dataset.c); look(); settings(); },
  wall: () => pickImage(async (f) => { await setWall(f); settings('look'); }), noWall: () => { store.del('wall'); setLook('wall', false); settings('look'); },
});
/* Nom décoré */
const fancy = (u, text = u.display, col = '') => `<span class="nx ${u.fx?.name ? 'n-' + u.fx.name : ''} ${u.fx?.font ? 'ft-' + u.fx.font : ''}" style="--c1:${col || u.color};--c2:${u.fx?.c2 || u.color}${!u.fx?.name && col ? `;color:color-mix(in srgb,${col} 65%,var(--ink))` : ''}">${esc(text)}</span>`;
