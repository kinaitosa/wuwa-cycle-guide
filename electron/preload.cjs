const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('wuwaOverlay', {
  isElectron: true,
  openOverlay: () => ipcRenderer.invoke('wuwa:open-overlay'),
  closeOverlay: () => ipcRenderer.invoke('wuwa:close-overlay'),
  setOverlayLocked: (locked) => ipcRenderer.invoke('wuwa:set-overlay-locked', locked),
  setOverlayMousePassthrough: (ignore) =>
    ipcRenderer.send('wuwa:set-overlay-passthrough', ignore),
  setOverlayBounds: (width, height) =>
    ipcRenderer.invoke('wuwa:set-overlay-bounds', width, height),
  setOverlayMinSize: (minWidth, minHeight, fitHeightToMin = false) =>
    ipcRenderer.invoke('wuwa:set-overlay-min-size', minWidth, minHeight, fitHeightToMin),
  fitOverlayToContent: () => ipcRenderer.invoke('wuwa:fit-overlay-to-content'),
  startOverlayDrag: () => ipcRenderer.send('wuwa:start-overlay-drag'),
  updateOverlayDrag: () => ipcRenderer.send('wuwa:update-overlay-drag'),
  endOverlayDrag: () => ipcRenderer.send('wuwa:end-overlay-drag'),
  startOverlayResize: (payload) => ipcRenderer.send('wuwa:start-overlay-resize', payload),
  updateOverlayResize: () => ipcRenderer.send('wuwa:update-overlay-resize'),
  endOverlayResize: () => ipcRenderer.send('wuwa:end-overlay-resize'),
  syncState: (snapshot) => ipcRenderer.send('wuwa:sync-state', snapshot),
  loadPersistedStateSync: () => ipcRenderer.sendSync('wuwa:load-persisted-state-sync'),
  requestInitialState: () => ipcRenderer.invoke('wuwa:get-state'),
  getAppInfo: () => ipcRenderer.invoke('wuwa:get-app-info'),
  relaunchAsAdmin: () => ipcRenderer.invoke('wuwa:relaunch-as-admin'),
  openUserDataFolder: () => ipcRenderer.invoke('wuwa:open-user-data-folder'),
  checkForUpdate: () => ipcRenderer.invoke('wuwa:check-update'),
  downloadAndApplyUpdate: (payload) =>
    ipcRenderer.invoke('wuwa:download-and-apply-update', payload),
  launchDownloadedUpdate: (filePath, openFolderOnly = false) =>
    ipcRenderer.invoke('wuwa:launch-downloaded-update', filePath, openFolderOnly),
  onUpdateProgress: (cb) => {
    const listener = (_event, progress) => cb(progress);
    ipcRenderer.on('wuwa:update-progress', listener);
    return () => ipcRenderer.removeListener('wuwa:update-progress', listener);
  },
  updateHotkeys: (overlaySettings) =>
    ipcRenderer.invoke('wuwa:update-hotkeys', overlaySettings),
  setKeyTrackerActive: (active, watchedKeys = []) =>
    ipcRenderer.invoke('wuwa:set-key-tracker-active', active, watchedKeys),
  setKeyHistoryEnabled: (enabled, watchedKeys = []) =>
    ipcRenderer.invoke('wuwa:set-key-history-enabled', enabled, watchedKeys),
  onStateSync: (cb) => {
    const listener = (_event, snap) => cb(snap);
    ipcRenderer.on('wuwa:state-updated', listener);
    return () => ipcRenderer.removeListener('wuwa:state-updated', listener);
  },
  onOverlayCommand: (cb) => {
    const listener = (_event, cmd) => cb(cmd);
    ipcRenderer.on('wuwa:overlay-command', listener);
    return () => ipcRenderer.removeListener('wuwa:overlay-command', listener);
  },
  saveProfileDialog: (jsonText) =>
    ipcRenderer.invoke('wuwa:save-profile-dialog', jsonText),
  openProfileDialog: () => ipcRenderer.invoke('wuwa:open-profile-dialog'),
  saveCycleDialog: (jsonText, suggestedName) =>
    ipcRenderer.invoke('wuwa:save-cycle-dialog', jsonText, suggestedName),
  openCycleDialog: () => ipcRenderer.invoke('wuwa:open-cycle-dialog'),
  openExternalUrl: (url) => ipcRenderer.invoke('wuwa:open-external-url', url),
  ocrImageDataUrl: (dataUrl) => ipcRenderer.invoke('wuwa:ocr-image-data-url', dataUrl),
});
