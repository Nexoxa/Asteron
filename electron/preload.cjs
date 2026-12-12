'use strict';

const { contextBridge, ipcRenderer } = require('electron');

let openFileCallback = null;
let commandCallback = null;

ipcRenderer.on('desktop:open-file', (_event, payload) => {
  if (openFileCallback) openFileCallback(payload);
});

ipcRenderer.on('desktop:command', (_event, command) => {
  if (commandCallback) commandCallback(command);
});

contextBridge.exposeInMainWorld('desktop', {
  isDesktop: true,
  info: () => ipcRenderer.invoke('desktop:info'),
  openAnalysis: () => ipcRenderer.invoke('desktop:open-analysis'),
  takePendingOpen: () => ipcRenderer.invoke('desktop:take-pending-open'),
  saveAnalysis: (content, suggestedName) => ipcRenderer.invoke('desktop:save-analysis', content, suggestedName),
  exportCSV: (content, suggestedName) => ipcRenderer.invoke('desktop:export-csv', content, suggestedName),
  openLayer: () => ipcRenderer.invoke('desktop:open-layer'),
  onOpenFile: (callback) => {
    openFileCallback = callback;
  },
  onCommand: (callback) => {
    commandCallback = callback;
  },
});
