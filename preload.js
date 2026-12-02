// Narrow, explicit IPC bridge. The renderer never receives filesystem access.
'use strict';
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('daftariDesktop', Object.freeze({
  platform: process.platform,
  appName: 'Daftari Pro',
  getBackupDirectory: () => ipcRenderer.invoke('backup:get-directory'),
  chooseBackupDirectory: () => ipcRenderer.invoke('backup:choose-directory'),
  writeAutoBackup: (jsonText) => ipcRenderer.invoke('backup:write', jsonText)
}));
