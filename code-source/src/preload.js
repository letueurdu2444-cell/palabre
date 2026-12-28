'use strict';
const { contextBridge, ipcRenderer } = require('electron');
const call = (ch) => (d) => ipcRenderer.invoke(ch, d);
contextBridge.exposeInMainWorld('desk', {
  info: call('info'),
  host: call('host'),
  lan: call('lan'),
  games: call('games'), apps: call('apps'), external: call('external'),
  onGame: (fn) => { ipcRenderer.on('game', (_e, g) => fn(g)); }, onSay: (fn) => { ipcRenderer.on('say', (_e, t) => fn(t)); },
  club: call('club'), createur: (op, d) => ipcRenderer.invoke('createur', { op, d }),
  quetes: call('quetes'), onCristal: (fn) => { ipcRenderer.on('cristal', (_e, d) => fn(d)); },
  reseau: call('reseau'), reseauOn: call('reseau.on'),
  checkUpdate: call('update.check'),
  installUpdate: call('update.install'),
  onUpdate: (fn) => { ipcRenderer.on('update', (_e, st) => fn(st)); },
  acct: async (op, d) => { const r = await ipcRenderer.invoke('acct.' + op, d); if (!r.ok) throw new Error(r.d); return r.d; },
  prefs: call('prefs'),
  second: call('second'),
  focus: call('focus'),
  mini: call('mini'), onEtat: (fn) => { ipcRenderer.on('etat', (_e, x) => fn(x)); },
  flash: call('flash'),
  overlay: call('overlay'),
  sources: call('sources'),
  pickSource: call('pickSource'),
  openData: call('openData'),
});
