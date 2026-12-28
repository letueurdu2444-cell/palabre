'use strict';
/* État de l'application et rendu des grandes zones. */
const S = { acct: null, me: null, users: new Map(), friends: {}, spaces: [], dms: [], unread: {}, voice: {}, vsince: {}, msgs: {}, typing: {}, at: { space: 'dm', chan: null }, last: {}, info: {}, members: store.get('presents', false), folded: new Set(store.get('folded', [])), drafts: {}, notif: store.get('notif', {}), ftab: 'online' };
const A = {}; // actions des clics
const F = {}; // envois de formulaires
const PERM = {
  admin: ['Administrateur', 'Tous les droits, sans exception'], space: ['Gérer le serveur', 'Nom, images, invitations, AutoMod et journal'], channels: ['Gérer les salons', 'Créer, modifier, supprimer et voir les salons privés'],
  roles: ['Gérer les rôles', 'Créer des rôles et les attribuer'], messages: ['Modérer les messages', 'Supprimer et épingler les messages des autres'], timeout: ['Rendre muet', 'Exclure temporairement un membre des discussions'], kick: ['Expulser', 'Retirer un membre (il peut revenir)'], ban: ['Bannir', 'Retirer un membre et bloquer son retour'],
  nick: ['Gérer les surnoms', 'Changer le surnom des autres'], vmod: ['Modérer le vocal', 'Couper un micro, déplacer ou déconnecter'], emojis: ['Gérer les emojis', 'Ajouter et supprimer emojis et stickers'], events: ['Gérer les événements', 'Créer et supprimer des événements'], hooks: ['Gérer les webhooks', 'Relier des outils externes'],
  invite: ['Inviter', "Créer des codes d'invitation"], everyone: ['Mentionner @tous', 'Prévenir tout le salon et tous les rôles'], send: ['Écrire', 'Envoyer des messages et créer des fils'], files: ['Joindre des fichiers', 'Images, vidéos, documents'], voice: ['Parler en vocal', 'Rejoindre les salons vocaux'],
};
const STATUS = { online: 'En ligne', idle: 'Absent', dnd: 'Ne pas déranger', invisible: 'Invisible', offline: 'Hors ligne' };
const KIND = { text: 'message-square', voice: 'audio-lines', forum: 'messages-square', thread: 'corner-down-right', board: 'square-kanban', rules: 'scroll-text', door: 'door-closed', gallery: 'images', page: 'newspaper', web: 'globe' };
const chIcon = (c, px = 18) => (c.deco?.icon ? `<img class="cimg" src="${esc(Net.file(c.deco.icon, ofChan(c.id)?._h))}" alt="">` : c.emo ? `<span class="cemo">${esc(c.emo)}</span>` : `<span class="cic" ${c.tint ? `style="color:${c.tint}"` : ''}>${ic(c.type === 'text' && c.write.length ? 'megaphone' : KIND[c.type], px)}</span>`);

const U = (id) => S.users.get(id) || (String(id).startsWith('hook-') && { id, name: 'bot', display: 'Bot', color: '#7c8f8a', status: '' }) || { id, name: '?', display: 'Inconnu', color: '#777777', status: 'offline' };
const ofChan = (cid) => S.spaces.find((s) => s.channels.some((c) => c.id === cid)) || S.dms.find((d) => d.id === cid) || null;
const curSpace = () => S.spaces.find((s) => s.id === S.at.space) || null;
const spaceOf = (cid) => S.spaces.find((s) => s.channels.some((c) => c.id === cid)) || null;
const nm = (s, uid) => s?.members?.[uid]?.nick || U(uid).display;
const peerOf = (d) => d.users.find((u) => u !== S.me.id) || S.me.id;
const dmName = (d) => (d.group ? d.name || d.users.filter((u) => u !== S.me.id).map((u) => U(u).display).join(', ') || 'Groupe vide' : U(peerOf(d)).display);
const chanOf = (cid) => { for (const s of S.spaces) { const c = s.channels.find((x) => x.id === cid); if (c) return c; } const d = S.dms.find((x) => x.id === cid); return d ? { id: d.id, name: dmName(d), type: 'dm', topic: '', roles: [], write: [], dm: d } : null; };
const rolesOf = (s, uid) => s.roles.filter((r) => r.id !== 'all' && s.members[uid]?.roles.includes(r.id)).sort((a, b) => b.pos - a.pos);
const can = (s, p, uid = S.me.id) => { if (!s) return false; if (s.owner === uid) return true; const m = s.members[uid]; return !!m && s.roles.some((r) => (r.id === 'all' || m.roles.includes(r.id)) && (r.perms.includes('admin') || r.perms.includes(p))); };
const muted = (s, uid = S.me.id) => (s?.members[uid]?.until || 0) > Date.now();
const canWrite = (s, c) => !s || (can(s, 'send') && !muted(s) && (c.type === 'thread' || !c.write.length || can(s, 'messages') || c.write.some((r) => s.members[S.me.id].roles.includes(r))));
const rankOf = (s, uid) => (s.owner === uid ? Infinity : Math.max(0, ...rolesOf(s, uid).map((r) => r.pos)));
const canPanel = (s) => ['space', 'channels', 'roles', 'kick', 'ban', 'messages'].some((p) => can(s, p));
const nameColor = (s, uid) => (s && s.members[uid] && rolesOf(s, uid)[0]?.color) || '';
const levelOf = (cid) => { const s = spaceOf(cid), c = chanOf(cid); return S.notif[cid] || (c?.parent && S.notif[c.parent]) || (s && S.notif[s.id]) || 'ment'; };

function av(u, px = 36, dot = false) {
  const img = u.face?.img ? `<img src="${esc(Net.file(u.face.img, u._h))}" alt="">` : u.face ? esc(u.face.emo) : u.avatar ? `<img src="${esc(Net.file(u.avatar, u._h))}" alt="">` : esc(initials(u.display));
  return `<span class="av ${u.fx?.frame ? 'f-' + u.fx.frame : ''}" data-spk="${u.id}" style="--s:${px}px;background:${u.color};color:${inkOn(u.color)};--c1:${u.color};--c2:${u.fx?.c2 || u.color}">${img}${dot ? `<i class="dot ${u.status}"></i>` : ''}</span>`;
}
const sq = (s, px = 48) => (s.frame ? `<span class="av f-${s.frame}" style="--s:${px}px;--c2:${s.c2 || s.color}">${sq0(s, px)}</span>` : sq0(s, px));
const sq0 = (s, px = 48) => `<span class="sq" style="--s:${px}px;background:${s.color};color:${inkOn(s.color)}">${s.icon ? `<img src="${esc(Net.file(s.icon, s._h))}" alt="">` : esc(initials(s.name))}</span>`;
const dmIcon = (d, px, dot) => (d.group ? `<span class="av" style="--s:${px}px;background:var(--up)">${ic('users', px / 2)}</span>` : av(U(peerOf(d)), px, dot));
const countOf = (ids) => ids.reduce((a, i) => { const u = S.unread[i]; if (u && levelOf(i) !== 'none') { a.n += u.n; a.ment += u.ment; } return a; }, { n: 0, ment: 0 });
const badge = (c, dm) => (c.ment || (dm && c.n) ? `<b class="badge">${dm ? c.n : c.ment}</b>` : c.n ? '<b class="pip"></b>' : '');
const sorted = () => { const o = store.get('order', []); return [...S.spaces].sort((a, b) => (o.indexOf(a.id) + 1 || 999) - (o.indexOf(b.id) + 1 || 999)); };
const pending = () => Object.values(S.friends).filter((x) => x === 'in').length + R.inv.length;

const draw = {
  all() { look(); this.bar(); this.rail(); this.side(); this.main(); this.members(); },
  bar() {
    $('#bar').innerHTML = `<div class="brand"><img src="logo.svg" alt="">Palabre</div><div class="drag"></div>${S.me ? `<button class="find" data-act="palette">${ic('search', 15)}<span>Chercher un salon, une personne, une action</span><kbd>Ctrl K</kbd></button>` : ''}<div class="drag"></div>${majBtn()}<div id="me"></div>`; this.me();
  },
  me() {
    const el = $('#me'); if (!el) return; if (!S.me) { el.innerHTML = ''; return; } const off = V.mute || V.deaf || V.smute;
    el.innerHTML = `<div class="mecard">${crBtn()}${btn('mute', off ? 'mic-off' : 'mic', V.mute ? 'Réactiver le micro' : 'Couper le micro', '', 'ib ' + (off ? 'red' : ''))}${btn('deaf', V.deaf ? 'headphone-off' : 'headphones', V.deaf ? 'Réactiver le son' : 'Couper le son', '', 'ib ' + (V.deaf ? 'red' : ''))}${btn('settings', 'settings', 'Réglages')}<button class="who" data-act="statusMenu" title="${esc(S.me.display)} : changer de statut">${av({ ...S.me, status: S.me.chosen === 'invisible' ? 'offline' : S.me.chosen }, 30, true)}</button></div>`;
  },
  dock() {
    const el = $('#dock'), vc = V.chan && chanOf(V.chan); if (!el) return; const here = S.at.chan === V.chan;
    el.innerHTML = vc ? `<div class="dock ${here ? 'here' : ''}"><button class="dt" data-act="chan" data-id="${V.chan}">${ic('audio-lines', 17)}<b>${esc(vc.name)}</b>${spaceOf(V.chan) ? `<small>${esc(spaceOf(V.chan).name)}</small>` : ''}</button>${btn('cam', V.cam ? 'video' : 'video-off', V.cam ? 'Couper la caméra' : 'Activer la caméra', '', 'ib ' + (V.cam ? 'lit' : ''))}${btn('screen', V.screen ? 'monitor-x' : 'monitor-up', V.screen ? 'Arrêter le partage' : 'Partager un écran', '', 'ib ' + (V.screen ? 'lit' : ''))}${btn('hang', 'phone-off', 'Quitter le vocal', '', 'ib red')}</div>` : '';
  },
  /* Une seule colonne : chaque serveur est une ligne, celui qui est ouvert se déplie sur place. */
  rail() {
    const el = $('#rail'); if (!el) return; const d = countOf(S.dms.map((x) => x.id)), top = el.scrollTop, on = new Set(S.spaces.map((s) => s.id)), side = $('#side');
    const ghosts = store.get('ghosts', []).filter((g) => !on.has(g.id) && Net.hosts.some((h) => h.base === g.base && !h.ok)), box = document.activeElement?.closest?.('#side');
    side.remove();
    el.innerHTML = `<div class="rw"><button class="rs home ${S.at.space === 'dm' ? 'on' : ''}" data-act="space" data-id="dm" title="Messages privés et amis"><span class="sq hm" style="--s:34px">${ic('message-circle', 19)}</span><span class="rn">Mes conversations</span>${badge({ n: d.n + pending(), ment: 0 }, true)}</button></div>${sorted().map((s) => { const c = countOf(s.channels.map((x) => x.id)), live = s.channels.reduce((n, x) => n + (S.voice[x.id]?.length || 0), 0), cur = S.at.space === s.id; return `<div class="rw ${cur ? 'open' : ''}"><button class="rs ${cur ? 'on' : ''} ${s._h.ok ? '' : 'off'} ${c.n ? 'new' : ''}" draggable="true" data-act="space" data-ctx="space" data-id="${s.id}" title="${esc(s.name)}${s._h.ok ? '' : ' (hors ligne)'}" aria-expanded="${cur}">${sq(s, 34)}<span class="rn">${esc(s.name)}</span>${live ? `<i class="live">${ic('audio-lines', 13)}${live}</i>` : ''}${badge(c)}</button>${cur ? btn('spaceMenu', 'ellipsis', 'Menu du serveur', '', 'ib xs rm') : ''}</div>`; }).join('')}${ghosts.map((g) => `<div class="rw"><button class="rs off" data-act="ghost" data-ctx="ghost" data-id="${esc(g.base)}" title="${esc(g.name)} (hors ligne)"><span class="sq" style="--s:34px;background:${g.color};color:${inkOn(g.color)}">${esc(initials(g.name))}</span><span class="rn">${esc(g.name)}</span></button></div>`).join('')}<div class="adds"><button class="add" data-act="addSpace" title="Ajouter un serveur">${ic('plus', 18)}<span>Ajouter un serveur</span></button><button class="add sm" data-act="discover" title="Découvrir des serveurs" aria-label="Découvrir des serveurs">${ic('compass', 18)}</button></div>`;
    ($('.rs.on', el)?.parentNode || el.firstChild).after(side); el.scrollTop = top; if (box) $('#side button')?.focus({ preventScroll: true });
  },
  side() {
    const s = curSpace(), row = (act, icon, t, x = '') => `<button class="ch ${x}" data-act="${act}">${ic(icon)}<span>${t}</span></button>`, q = (act, icon, t, n = 0) => `<button class="qk" data-act="${act}">${ic(icon, 17)}<span>${t}</span>${n ? `<b class="pip"></b>` : ''}</button>`; let h = '';
    if (s) {
      if (s.banner || s.bnr || s.abn) h += `<button class="bn ${s.abn ? 'abn a-' + s.abn : ''}" data-act="card" title="Voir le profil du serveur" ${s.abn ? '' : `style="background:linear-gradient(transparent 40%,#0008),${banCss(s, s._h)}"`}><span>${esc(s.slogan || '')}</span></button>`; else if (s.slogan) h += `<button class="slg0" data-act="card">${esc(s.slogan)}</button>`;
      if (!s._h.ok) h += `<p class="note">${ic('wifi-off', 16)} Hors ligne. Il reviendra quand son hôte rouvrira Palabre.</p>`;
      if (muted(s)) h += `<p class="note">Tu es muet ici jusqu'au ${when(s.members[S.me.id].until)}.</p>`;
      const ev = s.events.filter((e) => e.at > Date.now() - 72e5).length;
      h += `<div class="qks">${canPanel(s) ? q('panel', 'layout-dashboard', 'Panel', fresh(s)) : ''}${can(s, 'invite') ? q('invite', 'user-plus', 'Inviter') : ''}${ev || can(s, 'events') ? q('events', 'calendar', 'Agenda', ev) : ''}${s.roles.some((r) => r.self) ? q('selfRoles', 'sparkles', 'Rôles') : ''}${s.levels.on ? q('board2', 'trophy', 'Niveaux') : ''}</div>`;
      h += gamesSide(s) + widgets(s);
      const cats = new Map(); s.channels.forEach((c) => { if (c.type === 'thread') return; if (!cats.has(c.cat)) cats.set(c.cat, []); cats.get(c.cat).push(c); });
      for (const [cat, list] of cats) {
        const key = s.id + '/' + cat, shut = S.folded.has(key);
        h += `<div class="cat"><button data-act="fold" data-id="${esc(key)}" aria-expanded="${!shut}">${esc(cat)}${ic(shut ? 'chevron-right' : 'chevron-down', 13)}</button>${can(s, 'channels') ? btn('newChan', 'plus', 'Créer un salon', `data-cat="${esc(cat)}" data-type="${list[0].type}"`, 'ib xs') : ''}</div>`;
        for (const c of list) {
          const mute = levelOf(c.id) === 'none', un = !mute && S.unread[c.id], on = S.at.chan === c.id; if (shut && !on && !un && !S.voice[c.id]?.length) continue;
          const n = S.voice[c.id]?.length || 0;
          h += `<div class="chw ${on ? 'on' : ''} ${mute ? 'mu' : ''}"><button class="ch ${un ? 'new' : ''}" data-act="chan" data-ctx="chan" data-id="${c.id}">${chIcon(c)}<span ${c.tint ? `style="color:${c.tint}"` : ''}>${esc(c.name)}</span>${c.roles.length && can(s, 'channels') ? ic('lock', 13) : ''}${c.type === 'voice' ? voiceSince(c, s) : ''}${c.limit ? `<small>${n}/${c.limit}</small>` : ''}${un ? badge(un) : ''}</button>${can(s, 'channels') ? btn('editChan', 'settings', 'Modifier le salon', `data-id="${c.id}"`, 'ib xs hov') : ''}</div>`;
          if (c.type === 'voice') h += (S.voice[c.id] || []).map((p) => vrow(p, s)).join('');
          if (c.type === 'text') h += s.channels.filter((t) => t.parent === c.id && (S.at.chan === t.id || S.unread[t.id] || t.at > Date.now() - 2 * 864e5)).map((t) => `<div class="chw sub ${S.at.chan === t.id ? 'on' : ''}"><button class="ch ${S.unread[t.id] ? 'new' : ''}" data-act="chan" data-ctx="chan" data-id="${t.id}">${ic('message-circle', 14)}<span>${esc(t.name)}</span>${S.unread[t.id] ? badge(S.unread[t.id]) : ''}</button></div>`).join('');
        }
      }
    } else {
      h += `<div class="chw ${S.at.chan ? '' : 'on'}"><button class="ch" data-act="friends">${ic('users')}<span>Amis</span>${pending() ? `<b class="badge">${pending()}</b>` : ''}</button></div>${row('newDm', 'pencil', 'Nouveau message')}${row('favs', 'bookmark', 'Favoris')}${row('plans', 'alarm-clock', 'Programmés et rappels')}`;
      h += [...S.dms].sort((a, b) => b.last - a.last).map((d) => { const u = U(peerOf(d)), un = S.unread[d.id]; return `<div class="chw ${S.at.chan === d.id ? 'on' : ''}"><button class="ch tall ${un ? 'new' : ''}" data-act="chan" data-ctx="dm" data-id="${d.id}">${dmIcon(d, 34, true)}<span>${esc(dmName(d))}<small>${d.group ? plural(d.users.length, 'membre') : esc(u.custom || STATUS[u.status])}</small></span>${S.voice[d.id]?.length ? ic('phone', 14) : ''}${un ? badge(un, true) : ''}</button></div>`; }).join('') || '<p class="hint">Tes conversations apparaîtront ici.</p>';
    }
    h += askGames(); const el = $('#side'); if (el) el.innerHTML = h; this.me(); this.dock();
  },
  members() {
    const s = curSpace(), el = $('#mem'), c = chanOf(S.at.chan), g = c?.dm?.group, show = S.members && ((s && ['text', 'thread'].includes(c?.type)) || g);
    $('#app').classList.toggle('nomem', !show); if (!show) { el.innerHTML = ''; return; }
    if (g) { el.innerHTML = `<h3>Membres <i>${c.dm.users.length}</i></h3>${c.dm.users.map((id) => person(null, id, c.dm.owner === id)).join('')}<button class="b wide" data-act="groupAdd">${ic('user-plus', 16)} Ajouter quelqu’un</button>`; return; }
    const p = c.type === 'thread' ? chanOf(c.parent) : c; let ids = Object.keys(s.members); if (p?.roles.length) ids = ids.filter((u) => can(s, 'channels', u) || p.roles.some((r) => s.members[u].roles.includes(r)));
    const on = ids.filter((u) => U(u).status !== 'offline'), groups = [], left = new Set(on);
    for (const r of s.roles.filter((x) => x.id !== 'all' && x.hoist).sort((a, b) => b.pos - a.pos)) { const l = [...left].filter((u) => s.members[u].roles.includes(r.id)); l.forEach((u) => left.delete(u)); if (l.length) groups.push([r.name, l]); }
    if (left.size) groups.push(['En ligne', [...left]]); const off = ids.filter((u) => U(u).status === 'offline'); if (off.length) groups.push(['Hors ligne', off]);
    const pl = playing(s).map(([n, l]) => { const v = l.filter((u) => ids.includes(u)); return v.length ? `<button class="gm2" data-act="whoPlays" data-n="${esc(n)}">${gLogo(U(v.find((i) => U(i).game.icon) || v[0]), 40)}<span><b>${esc(n)}</b><small>${esc(v.map((i) => nm(s, i)).join(', '))}</small></span></button>` : ''; }).join('');
    el.innerHTML = (pl ? `<h3>En train de jouer</h3>${pl}` : '') + groups.map(([n, l]) => `<h3>${esc(n)} <i>${l.length}</i></h3>` + l.sort((a, b) => nm(s, a).localeCompare(nm(s, b))).map((id) => person(s, id, s.owner === id)).join('')).join('');
  },
  voice() { if (!S.me) return; this.rail(); this.side(); this.stage(); const c = chanOf(S.at.chan); if (c?.type === 'dm') chat.head(); },
  /* Grille du vocal : les vidéos sont conservées d'un rendu à l'autre. */
  stage() {
    const g = $('#stage'); if (!g) return;
    const cid = g.dataset.chan, s = spaceOf(cid), list = S.voice[cid] || [], inside = V.chan === cid, tiles = [];
    for (const p of list) {
      const mine = p.uid === S.me.id, look = (id, k) => (!inside || !id ? null : mine ? V[k] : V.peers.get(p.uid)?.streams[id]);
      if (p.screen) tiles.push({ k: p.uid + ':s', p, st: look(p.screen, 'screen'), scr: true });
      tiles.push({ k: p.uid, p, st: look(p.cam, 'cam') });
    }
    // Sans vidéo, tout le monde s'assoit en cercle.
    const ring = tiles.length > 0 && tiles.length <= 12 && !tiles.some((t) => t.st || t.scr); g.classList.toggle('ring', ring); g.style.setProperty('--n', tiles.length);
    g.classList.toggle('big', tiles.some((t) => t.scr && t.st)); g.dataset.n = Math.min(tiles.length, 9);
    const have = new Map([...g.children].map((e) => [e.dataset.k, e])), keep = new Set(tiles.map((t) => t.k));
    for (const [k, e] of have) if (!keep.has(k)) e.remove();
    if (!tiles.length) g.innerHTML = '<div class="empty" data-k="_"><h2>C’est calme ici</h2><p>Rejoins le vocal, les autres verront que tu es là.</p></div>';
    tiles.forEach((t, i) => {
      let e = have.get(t.k); if (!e) { e = document.createElement('div'); e.dataset.k = t.k; e.innerHTML = '<div class="tb"></div><div class="tl"></div>'; }
      if (g.children[i] !== e) g.insertBefore(e, g.children[i] || null);
      if (ring) { const a = (i / tiles.length) * 2 * Math.PI - Math.PI / 2, one = tiles.length === 1; e.style.left = (one ? 50 : 50 + 36 * Math.cos(a)) + '%'; e.style.top = (one ? 50 : 50 + 34 * Math.sin(a)) + '%'; } else e.style.left = e.style.top = '';
      const u = U(t.p.uid), name = nm(s, t.p.uid); e.className = 'tile' + (t.scr ? ' scr' : ''); if (s && !t.scr) { e.dataset.ctx = 'voice'; e.dataset.id = t.p.uid; }
      const b = e.firstChild; let v = $('video', b);
      if (t.st) { if (!v) { b.innerHTML = ''; v = document.createElement('video'); v.autoplay = v.playsInline = v.muted = true; v.dataset.act = 'full'; v.title = 'Cliquer pour agrandir'; b.append(v); } if (v.srcObject !== t.st) v.srcObject = t.st; v.classList.toggle('flip', !t.scr && t.p.uid === S.me.id); }
      else b.innerHTML = t.scr ? `<div class="wait">${ic('monitor-up', 34)}<span>${inside ? 'Connexion au partage…' : 'Rejoins le vocal pour voir l’écran'}</span></div>` : av(u, 84);
      const conn = V.peers.get(t.p.uid)?.relay ? 'connected' : V.peers.get(t.p.uid)?.pc.connectionState, off = t.p.mute || t.p.deaf || t.p.smute;
      e.lastChild.innerHTML = `${off ? ic(t.p.deaf ? 'headphone-off' : 'mic-off', 14) : ''}<span>${esc(t.scr ? 'Écran de ' + name : name)}</span>${t.scr ? '' : `<small>${clock(t.p.at, ofChan(cid)?._h)}</small>${u.game ? gLogo(u, 18) : ''}`}${inside && t.p.uid !== S.me.id && conn === 'connecting' ? '<small>connexion…</small>' : conn === 'failed' ? '<small>connexion impossible</small>' : ''}`;
    });
    if ($('#vsin')) $('#vsin').innerHTML = voiceSince({ id: cid }, ofChan(cid));
    const j = $('#vbar'), off = V.mute || V.deaf || V.smute; if (j) j.innerHTML = inside
      ? `${btn('mute', off ? 'mic-off' : 'mic', 'Micro', '', 'rb ' + (off ? 'red' : ''))}${btn('deaf', V.deaf ? 'headphone-off' : 'headphones', 'Son', '', 'rb ' + (V.deaf ? 'red' : ''))}${btn('cam', V.cam ? 'video' : 'video-off', 'Caméra', '', 'rb ' + (V.cam ? 'lit' : ''))}${btn('screen', V.screen ? 'monitor-x' : 'monitor-up', "Partage d'écran", '', 'rb ' + (V.screen ? 'lit' : ''))}${btn('board', 'music', 'Boîte à sons', '', 'rb')}${btn('hang', 'phone-off', 'Quitter', '', 'rb hang')}`
      : `<button class="b go" data-act="joinVoice" data-id="${cid}">${ic('phone')} Rejoindre le vocal</button>`;
  },
  main() { this.main0(); dress(chanOf(S.at.chan)); },
  main0() {
    const c = chanOf(S.at.chan), m = $('#main'); chat.cid = null;
    if (!c) { if (S.at.space === 'dm') return this.friends(); m.innerHTML = '<div class="empty"><h2>Aucun salon ici</h2><p>Crée un premier salon depuis le menu du serveur.</p></div>'; return; }
    if (c.type === 'voice') { m.innerHTML = `<div class="mhead">${chIcon(c)}<h1>${esc(c.name)}</h1><span class="topic">${esc(c.topic)}</span><span id="vsin"></span></div><div id="stage" data-chan="${c.id}"></div><div id="vbar"></div>`; this.stage(); return; }
    if (SALON[c.type]) return SALON[c.type](c);
    if (c.type === 'board') return drawBoard(c);
    if (c.type === 'forum') return this.forum(c);
    chat.open(c);
  },
  forum(c) {
    const s = curSpace(), l = s.channels.filter((t) => t.parent === c.id).sort((a, b) => b.at - a.at);
    $('#main').innerHTML = `<div class="mhead">${chIcon(c)}<h1>${esc(c.name)}</h1><span class="topic">${esc(c.topic)}</span>${canWrite(s, c) ? `<button class="b go" data-act="newPost">${ic('plus', 16)} Nouveau post</button>` : ''}</div><div class="msgs posts">${l.map((t) => `<button class="post" data-act="chan" data-ctx="chan" data-id="${t.id}">${av(U(t.by), 38)}<span><b>${esc(t.name)}</b><small>${esc(nm(s, t.by))} · ${when(t.at)}</small></span>${S.unread[t.id] ? badge(S.unread[t.id]) : ''}${ic('chevron-right')}</button>`).join('') || '<div class="empty"><h2>Aucun post</h2><p>Lance le premier sujet : chaque post a sa propre discussion.</p></div>'}</div>`;
  },
  friends() {
    const m = $('#main'), by = (k) => Object.keys(S.friends).filter((u) => S.friends[u] === k), t = S.ftab, fr = by('friend');
    const row = (id, x) => { const u = U(id); return `<div class="tr" data-ctx="user" data-id="${id}">${av(u, 38, true)}<button class="grow" data-act="profile" data-id="${id}"><b>${esc(u.display)}</b><small>@${esc(u.name)}${S.friends[id] !== 'friend' ? '' : ' · '}${S.friends[id] !== 'friend' ? '' : u.game ? 'Joue à ' + esc(u.game.name) : esc(u.custom || STATUS[u.status])}</small></button>${x}</div>`; };
    const talk = (id) => btn('dm', 'message-circle', 'Écrire', `data-id="${id}"`) + btn('callUser', 'phone', 'Appeler', `data-id="${id}"`) + btn('unfriend', 'user-minus', 'Retirer des amis', `data-id="${id}"`);
    const L = { online: fr.filter((u) => U(u).status !== 'offline').map((u) => row(u, talk(u))), all: fr.map((u) => row(u, talk(u))), wait: [...R.inv.map(invRow), ...by('in').map((u) => row(u, `<small>${R.amis.get(u)?.adulte ? '<b class="warnt">C’est un adulte. Accepte seulement si tu le connais en vrai.</b>' : 'Demande reçue'}</small>${btn('accept', 'check', 'Accepter', `data-id="${u}"`, 'ib lit')}${btn('unfriend', 'x', 'Refuser', `data-id="${u}"`)}`)), ...by('out').map((u) => row(u, `<small>Demande envoyée</small>${btn('unfriend', 'x', 'Annuler', `data-id="${u}"`)}`))], block: by('block').map((u) => row(u, `<button class="b" data-act="unfriend" data-id="${u}">Débloquer</button>`)) }[t];
    const no = { online: ['Personne en ligne', 'Tes amis connectés apparaîtront ici.'], all: ['Pas encore d’amis', 'Ajoute quelqu’un avec son pseudo, juste au-dessus.'], wait: ['Aucune demande en attente', ''], block: ['Personne n’est bloqué', ''] }[t], keep = $('#fadd input')?.value || '', foc = document.activeElement === $('#fadd input');
    m.innerHTML = `<div class="mhead">${ic('users')}<h1>Amis</h1><nav class="ftabs">${[['online', 'En ligne'], ['all', 'Tous'], ['wait', 'En attente'], ['block', 'Bloqués']].map(([k, n]) => `<button class="${k === t ? 'on' : ''}" data-act="ftab" data-id="${k}">${n}${k === 'wait' && pending() ? ` <b class="badge">${pending()}</b>` : ''}</button>`).join('')}</nav></div><div class="msgs fl2"><form data-form="friend" id="fadd"><label class="grow">Ajouter un ami<input name="name" placeholder="Son pseudo, par exemple nadia" autocomplete="off" required value="${esc(keep)}"></label><button class="b go">Envoyer la demande</button></form>${netLine()}${L.length ? `<div class="table">${L.join('')}</div>` : `<div class="empty"><h2>${no[0]}</h2><p>${no[1]}</p></div>`}</div>`;
    if (foc) { const i = $('#fadd input'); i.focus(); i.setSelectionRange(keep.length, keep.length); }
  },
};
const person = (s, id, crown) => { const u = U(id), col = nameColor(s, id); return `<button class="person ${u.status === 'offline' ? 'off' : ''}" data-act="profile" data-ctx="user" data-id="${id}">${av(u, 32, true)}<span>${col ? `<i class="rd" style="background:${col}"></i>` : ''}${fancy(u, nm(s, id))}${s ? rolesOf(s, id).filter((r) => r.emo).map((r) => ` <span title="${esc(r.name)}">${esc(r.emo)}</span>`).join('') : ''}${crown ? ic('crown', 13) : ''}${s && muted(s, id) ? ic('timer', 13) : ''}<small>${gLine(u) || esc([u.semo, u.custom].filter(Boolean).join(' '))}</small></span></button>`; };
function vrow(p, s) {
  return `<button class="vr" data-act="profile" data-ctx="voice" data-id="${p.uid}">${av(U(p.uid), 24)}<span>${esc(nm(s, p.uid))}</span>${U(p.uid).game ? gLogo(U(p.uid), 16) : ''}<small>${clock(p.at, s?._h)}</small>${p.screen ? '<em>ÉCRAN</em>' : ''}${p.cam ? ic('video', 14) : ''}${p.deaf ? ic('headphone-off', 14) : p.mute || p.smute ? ic('mic-off', 14) : ''}</button>`;
}
function go(space, chan) {
  chat.keepDraft(); closePop();
  if (chan === undefined) { const s = S.spaces.find((x) => x.id === space); const shut = s && doorOf(s); chan = shut ? shut.id : S.last[space] && chanOf(S.last[space]) ? S.last[space] : s ? (s.channels.find((c) => c.type === 'text') || s.channels.find((c) => c.type !== 'voice'))?.id : null; }
  S.at = { space, chan: chan || null }; if (chan) S.last[space] = chan;
  store.set('at', S.at); draw.all();
}
const goChan = (id) => { const s = spaceOf(id); if (s) go(s.id, id); else if (S.dms.some((d) => d.id === id)) go('dm', id); };
