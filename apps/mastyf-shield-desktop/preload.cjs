'use strict';

/**
 * Preload bridge for Mastyf Shield.
 * Exposes status/IPC only — never evaluates policy or AIA.
 */
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('mastyfShield', {
  getStatus: () => ipcRenderer.invoke('shield:status'),
  restartGateway: () => ipcRenderer.invoke('shield:restart-gateway'),
  restartBff: () => ipcRenderer.invoke('shield:restart-bff'),
  openLogs: () => ipcRenderer.invoke('shield:open-logs'),
  getGuardStatus: () => ipcRenderer.invoke('shield:guard-status'),
  openDeepLink: (target) => ipcRenderer.invoke('shield:open-deeplink', target),
  retryHealthGate: () => ipcRenderer.invoke('shield:retry-gate'),
  licenseStatus: () => ipcRenderer.invoke('shield:license-status'),
  activateLicense: (token) => ipcRenderer.invoke('shield:activate-license', token),
  openExternal: (url) => ipcRenderer.invoke('shield:open-external', url),
  discoverAgents: () => ipcRenderer.invoke('shield:discover-agents'),
  protectAgent: (clientId, options) => ipcRenderer.invoke('shield:protect-agent', clientId, options),
  unprotectAgent: (clientId, options) => ipcRenderer.invoke('shield:unprotect-agent', clientId, options),
  protectAllAgents: (options) => ipcRenderer.invoke('shield:protect-all-agents', options),
  cliHandoffStatus: () => ipcRenderer.invoke('shield:cli-handoff-status'),
  foresightStatus: () => ipcRenderer.invoke('shield:foresight-status'),
  foresightUsePlanKey: (opts) => ipcRenderer.invoke('shield:foresight-use-plan-key', opts),
  foresightSave: (opts) => ipcRenderer.invoke('shield:foresight-save', opts),
  foresightSetMode: (mode) => ipcRenderer.invoke('shield:foresight-set-mode', mode),
  foresightClear: () => ipcRenderer.invoke('shield:foresight-clear'),
  openForesight: () => ipcRenderer.invoke('shield:open-foresight'),
  compliancePack: () => ipcRenderer.invoke('shield:compliance-pack'),
  cliHandoff: () => ipcRenderer.invoke('shield:cli-handoff'),
});
