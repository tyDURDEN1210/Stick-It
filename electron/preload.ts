import { contextBridge, ipcRenderer } from 'electron';
import {
  AppSettings,
  AppStateData,
  CustomColorSpec,
  ElectronAPI,
  NoteBounds,
  NotionSettings,
  QuickDockMode,
  StickyNote,
  Topic,
} from '../src/types';

const api: ElectronAPI = {
  isElectron: true,
  getState: () => ipcRenderer.invoke('state:get'),
  saveNote: (note: StickyNote) => ipcRenderer.invoke('note:save', note),
  createNote: (partial?: Partial<StickyNote>, openFloating?: boolean) =>
    ipcRenderer.invoke('note:create', partial, openFloating),
  deleteNote: (noteId: string, permanent?: boolean) =>
    ipcRenderer.invoke('note:delete', noteId, permanent),
  saveTopics: (topics: Topic[]) => ipcRenderer.invoke('topics:save', topics),
  saveColors: (colors: CustomColorSpec[]) => ipcRenderer.invoke('colors:save', colors),
  saveAppSettings: (settings: Partial<AppSettings>) =>
    ipcRenderer.invoke('settings:save', settings),
  applyNoteColor: (noteId: string, colorId: string, topicId?: string) =>
    ipcRenderer.invoke('note:applyColor', noteId, colorId, topicId),
  setHubTheme: (theme: AppStateData['hubTheme']) => ipcRenderer.invoke('hub:setTheme', theme),
  togglePinDesktop: (noteId: string, pinned?: boolean) =>
    ipcRenderer.invoke('note:togglePin', noteId, pinned),
  setNoteAlwaysOnTop: (noteId: string, alwaysOnTop: boolean) =>
    ipcRenderer.invoke('note:setAlwaysOnTop', noteId, alwaysOnTop),
  setNoteOpacity: (noteId: string, opacity: number) =>
    ipcRenderer.invoke('note:setOpacity', noteId, opacity),
  setNoteRolledUp: (noteId: string, rolledUp: boolean) =>
    ipcRenderer.invoke('note:setRolledUp', noteId, rolledUp),
  getNoteWindowBounds: (noteId: string) => ipcRenderer.invoke('note:getBounds', noteId),
  setNoteBounds: (noteId: string, bounds: Partial<NoteBounds>, commit = false) => {
    ipcRenderer.send('note:setBoundsFast', noteId, bounds, commit);
  },
  toggleNoteStylePopup: (noteId: string) => ipcRenderer.invoke('window:toggleStylePopup', noteId),
  closeStylePopup: () => ipcRenderer.invoke('window:closeStylePopup'),
  openHub: () => ipcRenderer.invoke('window:openHub'),
  focusNoteWindow: (noteId: string) => ipcRenderer.invoke('window:focusNote', noteId),
  minimizeHub: () => ipcRenderer.invoke('window:minimizeHub'),
  maximizeHub: () => ipcRenderer.invoke('window:maximizeHub'),
  closeWindow: () => ipcRenderer.invoke('window:closeCurrent'),
  openExternal: (url: string) => ipcRenderer.invoke('shell:openExternal', url),
  // Backup & Update Checks
  checkForUpdates: () => ipcRenderer.invoke('app:checkForUpdates'),
  exportBackup: () => ipcRenderer.invoke('backup:export'),
  importBackup: () => ipcRenderer.invoke('backup:import'),
  // Global Hotkeys & Right-Side Taskbar Quick-Dock
  setShortcutsPaused: (paused: boolean) => ipcRenderer.invoke('shortcuts:setPaused', paused),
  getShortcutStatus: () => ipcRenderer.invoke('shortcuts:getStatus'),
  setQuickDockMode: (mode: QuickDockMode, dotCount?: number) =>
    ipcRenderer.invoke('quickDock:setMode', mode, dotCount),
  showQuickDockContextMenu: () => ipcRenderer.invoke('quickDock:contextMenu'),
  onQuickDockForceCollapse: (callback: () => void) => {
    const listener = () => callback();
    ipcRenderer.on('quickDock:forceCollapse', listener);
    return () => {
      ipcRenderer.removeListener('quickDock:forceCollapse', listener);
    };
  },
  // Notion Sync & OAuth
  saveNotionSettings: (settings: Partial<NotionSettings>) =>
    ipcRenderer.invoke('notion:saveSettings', settings),
  startNotionOAuth: (config?: { clientId?: string; proxyUrl?: string }) =>
    ipcRenderer.invoke('notion:startOAuth', config),
  disconnectNotion: () => ipcRenderer.invoke('notion:disconnect'),
  testNotionConnection: (apiKey: string) => ipcRenderer.invoke('notion:test', apiKey),
  createNotionDatabase: (apiKey: string, parentPageId: string) =>
    ipcRenderer.invoke('notion:createDb', apiKey, parentPageId),
  syncWithNotion: () => ipcRenderer.invoke('notion:sync'),
  onStateUpdated: (callback: (state: AppStateData) => void) => {
    const listener = (_event: unknown, nextState: AppStateData) => callback(nextState);
    ipcRenderer.on('state:updated', listener);
    return () => {
      ipcRenderer.removeListener('state:updated', listener);
    };
  },
};

contextBridge.exposeInMainWorld('stickyAPI', api);
