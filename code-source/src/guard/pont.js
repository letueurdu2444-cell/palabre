'use strict';
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('veille', { job: (fn) => ipcRenderer.on('job', (_e, d) => fn(d)), done: (d) => ipcRenderer.send('veille', d) });
