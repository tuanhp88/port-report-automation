const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('khpApi', {
  selectInputFile: () => ipcRenderer.invoke('select-input-file'),
  selectSmpCatosFiles: () => ipcRenderer.invoke('select-smp-catos-files'),
  autoDetectSmpCatosFiles: (filePaths) => ipcRenderer.invoke('auto-detect-smp-catos-files', filePaths),
  selectOutputFile: (defaultName) => ipcRenderer.invoke('select-output-file', defaultName),
  runReport: (payload) => ipcRenderer.invoke('run-report', payload),
  getFilterConfig: () => ipcRenderer.invoke('get-filter-config'),
  saveFilterConfig: (config) => ipcRenderer.invoke('save-filter-config', config),
  resetFilterConfig: () => ipcRenderer.invoke('reset-filter-config'),
  onReportProgress: (callback) => {
    const listener = (_event, progress) => callback(progress);
    ipcRenderer.on('report-progress', listener);
    return () => ipcRenderer.removeListener('report-progress', listener);
  },
  getHistory: () => ipcRenderer.invoke('get-history'),
  openPath: (targetPath) => ipcRenderer.invoke('open-path', targetPath),
});
