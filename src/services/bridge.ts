import {
  createDefaultNotes,
  DEFAULT_APP_SETTINGS,
  DEFAULT_COLOR_SPECS,
  DEFAULT_TOPICS,
} from '../constants/themes';
import {
  AppSettings,
  AppStateData,
  CustomColorSpec,
  ElectronAPI,
  NoteBounds,
  NotionSettings,
  StickyNote,
  Topic,
} from '../types';

const LOCAL_STORAGE_KEY = 'papertape-browser-fallback-v2';

function loadBrowserFallback(): AppStateData {
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        notes: Array.isArray(parsed.notes) ? parsed.notes : [],
        topics: Array.isArray(parsed.topics) ? parsed.topics : [],
        colors: parsed.colors || DEFAULT_COLOR_SPECS,
        colorSizes: parsed.colorSizes || {},
        settings: { ...DEFAULT_APP_SETTINGS, ...(parsed.settings || {}) },
        hubTheme: parsed.hubTheme || 'corkboard',
        notion: parsed.notion || {
          apiKey: '',
          databaseId: '',
          autoSync: true,
          syncIntervalSec: 45,
          lastSyncStatus: 'idle',
        },
      };
    }
  } catch {
    // ignore
  }
  return {
    notes: createDefaultNotes(),
    topics: DEFAULT_TOPICS,
    colors: DEFAULT_COLOR_SPECS,
    colorSizes: {},
    settings: { ...DEFAULT_APP_SETTINGS },
    hubTheme: 'corkboard',
    notion: {
      apiKey: '',
      databaseId: '',
      autoSync: true,
      syncIntervalSec: 45,
      lastSyncStatus: 'idle',
    },
  };
}

const listeners = new Set<(state: AppStateData) => void>();
let browserState = loadBrowserFallback();

function saveBrowserState(next: AppStateData): AppStateData {
  browserState = next;
  try {
    localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  listeners.forEach((cb) => cb(next));
  return next;
}

const fallbackAPI: ElectronAPI = {
  isElectron: false,
  getState: async () => browserState,
  saveNote: async (note: StickyNote) => {
    const exists = browserState.notes.some((n) => n.id === note.id);
    const stamped = { ...note, updatedAt: new Date().toISOString() };
    const notes = exists
      ? browserState.notes.map((n) => (n.id === note.id ? stamped : n))
      : [stamped, ...browserState.notes];
    return saveBrowserState({ ...browserState, notes });
  },
  createNote: async (partial?: Partial<StickyNote>, openFloating = true) => {
    const topic =
      browserState.topics.find((t) => t.id === partial?.topicId) || browserState.topics[0];
    const color = partial?.color ?? topic.color;
    const savedSize = browserState.colorSizes[color];
    const now = new Date().toISOString();
    const created: StickyNote = {
      id: `note-${Date.now()}`,
      title: partial?.title ?? '',
      topicId: topic.id,
      color,
      tape: partial?.tape ?? browserState.settings.defaultTape ?? 'masking',
      texture: partial?.texture ?? browserState.settings.defaultTexture ?? 'lined',
      font: partial?.font ?? browserState.settings.defaultFont ?? 'handwritten',
      fontSize: partial?.fontSize ?? browserState.settings.defaultFontSize ?? 15,
      blocks: partial?.blocks ?? [{ id: `b-${Date.now()}`, type: 'paragraph', content: '' }],
      isPinnedToDesktop: openFloating,
      alwaysOnTop: true,
      isRolledUp: false,
      opacity: 1,
      rotation: Number(((Math.random() - 0.5) * 3).toFixed(2)),
      bounds: {
        width: savedSize?.width || 355,
        height: savedSize?.height || 425,
      },
      archived: false,
      createdAt: now,
      updatedAt: now,
    };
    saveBrowserState({ ...browserState, notes: [created, ...browserState.notes] });
    return created;
  },
  deleteNote: async (noteId: string, permanent = false) => {
    const notes = permanent
      ? browserState.notes.filter((n) => n.id !== noteId)
      : browserState.notes.map((n) =>
          n.id === noteId ? { ...n, archived: true, isPinnedToDesktop: false } : n
        );
    return saveBrowserState({ ...browserState, notes });
  },
  saveTopics: async (topics: Topic[]) => saveBrowserState({ ...browserState, topics }),
  saveColors: async (colors: CustomColorSpec[]) => saveBrowserState({ ...browserState, colors }),
  saveAppSettings: async (partial: Partial<AppSettings>) =>
    saveBrowserState({
      ...browserState,
      settings: { ...browserState.settings, ...partial },
    }),
  applyNoteColor: async (noteId: string, colorId: string, topicId?: string) => {
    const remembered = browserState.colorSizes[colorId];
    const notes = browserState.notes.map((n) =>
      n.id === noteId
        ? {
            ...n,
            color: colorId,
            topicId: topicId ?? n.topicId,
            bounds: remembered ? { ...n.bounds, ...remembered } : n.bounds,
          }
        : n
    );
    return saveBrowserState({ ...browserState, notes });
  },
  setHubTheme: async (hubTheme) => saveBrowserState({ ...browserState, hubTheme }),
  togglePinDesktop: async (noteId: string, pinned?: boolean) => {
    const notes = browserState.notes.map((n) =>
      n.id === noteId
        ? { ...n, isPinnedToDesktop: pinned !== undefined ? pinned : !n.isPinnedToDesktop }
        : n
    );
    return saveBrowserState({ ...browserState, notes });
  },
  setNoteAlwaysOnTop: async (noteId: string, alwaysOnTop: boolean) => {
    const notes = browserState.notes.map((n) => (n.id === noteId ? { ...n, alwaysOnTop } : n));
    return saveBrowserState({ ...browserState, notes });
  },
  setNoteOpacity: async (noteId: string, opacity: number) => {
    const notes = browserState.notes.map((n) => (n.id === noteId ? { ...n, opacity } : n));
    saveBrowserState({ ...browserState, notes });
  },
  setNoteRolledUp: async (noteId: string, isRolledUp: boolean) => {
    const notes = browserState.notes.map((n) => (n.id === noteId ? { ...n, isRolledUp } : n));
    return saveBrowserState({ ...browserState, notes });
  },
  getNoteWindowBounds: async () => ({
    x: window.screenX,
    y: window.screenY,
    width: window.innerWidth,
    height: window.innerHeight,
  }),
  setNoteBounds: (noteId: string, bounds: Partial<NoteBounds>) => {
    const target = browserState.notes.find((n) => n.id === noteId);
    const nextColorSizes = { ...browserState.colorSizes };
    if (target && bounds.width && bounds.height) {
      nextColorSizes[target.color] = { width: bounds.width, height: bounds.height };
    }
    const notes = browserState.notes.map((n) =>
      n.id === noteId ? { ...n, bounds: { ...n.bounds, ...bounds } } : n
    );
    saveBrowserState({ ...browserState, notes, colorSizes: nextColorSizes });
  },
  toggleNoteStylePopup: async () => {},
  closeStylePopup: async () => {},
  openHub: async () => {
    window.location.hash = '#/hub';
  },
  focusNoteWindow: async (noteId: string) => {
    window.open(`#/note/${noteId}`, '_blank', 'width=370,height=450');
  },
  minimizeHub: async () => {},
  maximizeHub: async () => {},
  closeWindow: async () => window.close(),
  openExternal: async (url: string) => {
    window.open(url, '_blank', 'noopener,noreferrer');
  },
  checkForUpdates: async () => ({
    available: false,
    currentVersion: '1.2.0',
  }),
  exportBackup: async () => ({
    ok: false,
    error: 'Backup export requires the Stick-It desktop app.',
  }),
  importBackup: async () => ({
    ok: false,
    error: 'Backup import requires the Stick-It desktop app.',
  }),
  setShortcutsPaused: async () => {},
  getShortcutStatus: async () => ({
    newNote: { accelerator: browserState.settings.newNoteShortcut, ok: true },
    openHub: { accelerator: browserState.settings.openHubShortcut, ok: true },
  }),
  setQuickDockMode: async () => {},
  showQuickDockContextMenu: async () => {},
  onQuickDockForceCollapse: () => () => {},
  saveNotionSettings: async (partial: Partial<NotionSettings>) =>
    saveBrowserState({ ...browserState, notion: { ...browserState.notion, ...partial } }),
  startNotionOAuth: async () => ({
    ok: false,
    error: 'Notion OAuth requires the Stick-It desktop app.',
  }),
  disconnectNotion: async () =>
    saveBrowserState({
      ...browserState,
      notion: { ...browserState.notion, apiKey: '', databaseId: '' },
    }),
  testNotionConnection: async () => ({
    ok: false,
    databases: [],
    pages: [],
    error: 'Run inside the Electron desktop app (`npm run dev` or `npm start`) for direct Notion API sync.',
  }),
  createNotionDatabase: async () => ({
    ok: false,
    error: 'Run inside the Electron desktop app to create a Notion database.',
  }),
  syncWithNotion: async () => ({
    ok: false,
    pushed: 0,
    pulled: 0,
    message: 'Run inside the Electron desktop app for two-way Notion sync.',
    state: browserState,
  }),
  onStateUpdated: (cb) => {
    listeners.add(cb);
    return () => listeners.delete(cb);
  },
};

export const bridge: ElectronAPI = window.stickyAPI ?? fallbackAPI;
