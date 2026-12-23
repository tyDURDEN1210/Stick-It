export type NoteColorId = string;

export type TapeStyleId =
  | 'masking'
  | 'scotch'
  | 'double-corner'
  | 'washi-botanical'
  | 'washi-gingham'
  | 'pushpin';

export type PaperTextureId = 'plain' | 'lined' | 'dots' | 'grid';

export type FontStyleId = 'handwritten' | 'sans' | 'serif';

export type CursorStyleId = 'pencil' | 'fountain' | 'marker' | 'inkdot' | 'system';

export type PinBehaviorMode = 'always' | 'on-demand';

export type BlockType =
  | 'paragraph'
  | 'h1'
  | 'h2'
  | 'h3'
  | 'todo'
  | 'bullet'
  | 'numbered'
  | 'toggle'
  | 'callout'
  | 'quote'
  | 'code'
  | 'divider';

export interface CustomColorSpec {
  id: string;
  name: string;
  h: number;
  s: number;
  l: number;
  isBuiltIn?: boolean;
}

export interface NoteBlock {
  id: string;
  type: BlockType;
  content: string;
  checked?: boolean;
  collapsed?: boolean;
  details?: string;
  icon?: string;
  language?: string;
}

export interface Topic {
  id: string;
  name: string;
  emoji: string;
  color: NoteColorId;
  notionPageId?: string;
  notionParentId?: string;
  notionUrl?: string;
  lastSyncedAt?: string;
  lastRemoteEditedTime?: string;
}

export interface NoteBounds {
  x?: number;
  y?: number;
  width: number;
  height: number;
}

export interface ColorSizeMemory {
  width: number;
  height: number;
}

export interface StickyNote {
  id: string;
  title: string;
  topicId: string;
  color: NoteColorId;
  tape: TapeStyleId;
  texture: PaperTextureId;
  font: FontStyleId;
  fontSize?: number;
  blocks: NoteBlock[];
  isPinnedToDesktop: boolean;
  alwaysOnTop: boolean;
  isLockedClickThrough?: boolean;
  isRolledUp: boolean;
  opacity: number;
  rotation: number;
  bounds: NoteBounds;
  hasCustomSize?: boolean;
  archived: boolean;
  createdAt: string;
  updatedAt: string;
  notionPageId?: string;
  notionDatabaseId?: string;
  notionUrl?: string;
  lastSyncedAt?: string;
  syncDirty?: boolean;
}

export interface AppSettings {
  cursorStyle: CursorStyleId;
  cursorInHub: boolean; // true = apply cursor across entire app + notes; false = notes only
  pinMode: PinBehaviorMode; // 'always' = notes stay always-on-top automatically; 'on-demand' = only when locked/asked
  newNotesFloatByDefault: boolean;
  doubleClickHeaderRollUp: boolean; // default false so fast navbar clicks never collapse note
  keepNotesOnHubClose: boolean;
  corkboardTilt: boolean;
  defaultFont: FontStyleId;
  defaultFontSize: number;
  defaultTape: TapeStyleId;
  defaultTexture: PaperTextureId;
  defaultOpacity: number;
}

export type NotionSyncMode = 'category-notebook' | 'per-note';

export interface NotionSettings {
  apiKey: string;
  databaseId: string;
  databaseName?: string;
  syncMode?: NotionSyncMode;
  autoSync: boolean;
  syncIntervalSec: number;
  lastSyncAt?: string;
  lastSyncStatus?: 'idle' | 'syncing' | 'success' | 'error';
  lastSyncMessage?: string;
}

export interface AppStateData {
  notes: StickyNote[];
  topics: Topic[];
  colors: CustomColorSpec[];
  colorSizes: Record<string, ColorSizeMemory>;
  settings: AppSettings;
  notion: NotionSettings;
  hubTheme: 'corkboard' | 'darkdesk' | 'minimal';
}

export interface NotionTargetOption {
  id: string;
  title: string;
  type: 'database' | 'page';
  url?: string;
}

export interface ElectronAPI {
  isElectron: boolean;
  getState: () => Promise<AppStateData>;
  saveNote: (note: StickyNote) => Promise<AppStateData>;
  createNote: (partial?: Partial<StickyNote>, openFloating?: boolean) => Promise<StickyNote>;
  deleteNote: (noteId: string, permanent?: boolean) => Promise<AppStateData>;
  saveTopics: (topics: Topic[]) => Promise<AppStateData>;
  saveColors: (colors: CustomColorSpec[]) => Promise<AppStateData>;
  saveAppSettings: (settings: Partial<AppSettings>) => Promise<AppStateData>;
  applyNoteColor: (noteId: string, colorId: string, topicId?: string) => Promise<AppStateData>;
  setHubTheme: (theme: AppStateData['hubTheme']) => Promise<AppStateData>;
  togglePinDesktop: (noteId: string, pinned?: boolean) => Promise<AppStateData>;
  setNoteAlwaysOnTop: (noteId: string, alwaysOnTop: boolean) => Promise<AppStateData>;
  setNoteOpacity: (noteId: string, opacity: number) => Promise<void>;
  setNoteRolledUp: (noteId: string, rolledUp: boolean) => Promise<AppStateData>;
  getNoteWindowBounds: (
    noteId: string
  ) => Promise<{ x: number; y: number; width: number; height: number } | null>;
  setNoteBounds: (noteId: string, bounds: Partial<NoteBounds>, commit?: boolean) => void;
  toggleNoteStylePopup: (noteId: string) => Promise<void>;
  closeStylePopup: () => Promise<void>;
  openHub: () => Promise<void>;
  focusNoteWindow: (noteId: string) => Promise<void>;
  minimizeHub: () => Promise<void>;
  maximizeHub: () => Promise<void>;
  closeWindow: () => Promise<void>;
  openExternal: (url: string) => Promise<void>;
  saveNotionSettings: (settings: Partial<NotionSettings>) => Promise<AppStateData>;
  testNotionConnection: (apiKey: string) => Promise<{
    ok: boolean;
    botName?: string;
    workspaceName?: string;
    databases: NotionTargetOption[];
    pages: NotionTargetOption[];
    error?: string;
  }>;
  createNotionDatabase: (apiKey: string, parentPageId: string) => Promise<{
    ok: boolean;
    databaseId?: string;
    databaseName?: string;
    url?: string;
    error?: string;
  }>;
  syncWithNotion: () => Promise<{
    ok: boolean;
    pushed: number;
    pulled: number;
    message: string;
    state: AppStateData;
  }>;
  onStateUpdated: (callback: (state: AppStateData) => void) => () => void;
}

declare global {
  interface Window {
    stickyAPI?: ElectronAPI;
  }
}
