import {
  app,
  BrowserWindow,
  dialog,
  globalShortcut,
  ipcMain,
  Menu,
  nativeImage,
  powerMonitor,
  screen,
  shell,
  Tray,
} from 'electron';
import { execFile } from 'node:child_process';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  createDefaultNotes,
  DEFAULT_APP_SETTINGS,
  DEFAULT_COLOR_SPECS,
  DEFAULT_FONT_SIZE,
  DEFAULT_TOPICS,
  formatShortcutLabel,
} from '../src/constants/themes';
import {
  AppSettings,
  AppStateData,
  ColorSizeMemory,
  CustomColorSpec,
  NoteBounds,
  NotionSettings,
  QuickDockMode,
  ShortcutRegistrationStatus,
  StickyNote,
  Topic,
  UpdateCheckResult,
} from '../src/types';
import { performNotionBrowserOAuth } from './notionOAuth';
import {
  createStickyNotesDatabase,
  performTwoWayNotionSync,
  testNotionConnection,
} from './notionSync';

const ROLLED_UP_HEIGHT = 104;
const MIN_NOTE_WIDTH = 240;
const MIN_NOTE_HEIGHT = 180;
const DEFAULT_NOTE_WIDTH = 355;
const DEFAULT_NOTE_HEIGHT = 425;
const STYLE_POPUP_WIDTH = 278;
const STYLE_POPUP_HEIGHT = 490;

let hubWindow: BrowserWindow | null = null;
const noteWindows = new Map<string, BrowserWindow>();
let stylePopupWindow: BrowserWindow | null = null;
let stylePopupNoteId: string | null = null;
let quickDockWindow: BrowserWindow | null = null;
let quickDockMode: QuickDockMode = 'collapsed';
let quickDockDotCount = 1;
let dockLeavePollTimer: NodeJS.Timeout | null = null;
let dockForceCollapseFallbackTimer: NodeJS.Timeout | null = null;
let dockOutsideSince: number | null = null;
let dockTopmostKeepAlive: NodeJS.Timeout | null = null;
let isBumpingDockTop = false;
let cachedTaskbarAnchor: {
  anchorRight: number;
  taskbarTop: number;
  taskbarHeight: number;
} | null = null;
let shortcutsPaused = false;
let shortcutStatus: ShortcutRegistrationStatus = {
  newNote: { accelerator: DEFAULT_APP_SETTINGS.newNoteShortcut, ok: true },
  openHub: { accelerator: DEFAULT_APP_SETTINGS.openHubShortcut, ok: true },
};
let tray: Tray | null = null;
let isQuitting = false;
let syncTimer: NodeJS.Timeout | null = null;
let debouncedPushTimer: NodeJS.Timeout | null = null;
let syncInFlight = false;

function getStorePath(): string {
  return path.join(app.getPath('userData'), 'stick-it-state.json');
}

function readStateJsonWithBackupFallback(mainFile: string): Partial<AppStateData> | null {
  const bakFile = `${mainFile}.bak`;

  if (fs.existsSync(mainFile)) {
    try {
      const raw = fs.readFileSync(mainFile, 'utf-8');
      if (raw && raw.trim().length > 2) {
        return JSON.parse(raw) as Partial<AppStateData>;
      }
    } catch (err) {
      console.warn('Primary state file corrupted, attempting .bak recovery:', err);
    }
  }

  if (fs.existsSync(bakFile)) {
    try {
      const rawBak = fs.readFileSync(bakFile, 'utf-8');
      if (rawBak && rawBak.trim().length > 2) {
        const recovered = JSON.parse(rawBak) as Partial<AppStateData>;
        try {
          fs.copyFileSync(bakFile, mainFile);
        } catch {
          // ignore restore copy error
        }
        return recovered;
      }
    } catch (err) {
      console.error('Backup .bak state file also unreadable:', err);
    }
  }

  return null;
}

function loadInitialState(): AppStateData {
  try {
    const file = getStorePath();
    const parsed = readStateJsonWithBackupFallback(file);
    if (parsed) {
      const loadedTopics = Array.isArray(parsed.topics) ? parsed.topics : [];
      const validTopicIds = new Set(loadedTopics.map((t) => t.id));
      // Keep only notes belonging to existing categories (or already in Trash); NEVER re-seed default sample notes on restart!
      const loadedNotes = (Array.isArray(parsed.notes) ? parsed.notes : []).filter(
        (n) => n.archived || validTopicIds.has(n.topicId)
      );

      return {
        notes: loadedNotes,
        topics: loadedTopics,
        colors:
          Array.isArray(parsed.colors) && parsed.colors.length > 0
            ? parsed.colors
            : DEFAULT_COLOR_SPECS,
        colorSizes:
          parsed.colorSizes && typeof parsed.colorSizes === 'object' ? parsed.colorSizes : {},
        settings: {
          ...DEFAULT_APP_SETTINGS,
          ...(parsed.settings || {}),
        },
        hubTheme: parsed.hubTheme || 'corkboard',
        notion: {
          apiKey: parsed.notion?.apiKey || '',
          authMethod: parsed.notion?.authMethod,
          workspaceName: parsed.notion?.workspaceName,
          botName: parsed.notion?.botName,
          oauthClientId: parsed.notion?.oauthClientId,
          oauthProxyUrl: parsed.notion?.oauthProxyUrl,
          databaseId: parsed.notion?.databaseId || '',
          databaseName: parsed.notion?.databaseName || '',
          syncMode: parsed.notion?.syncMode || 'category-notebook',
          autoSync: parsed.notion?.autoSync ?? true,
          syncIntervalSec: parsed.notion?.syncIntervalSec || 45,
          lastSyncAt: parsed.notion?.lastSyncAt,
          lastSyncStatus: 'idle',
          lastSyncMessage: parsed.notion?.lastSyncMessage,
        },
      };
    }
  } catch (e) {
    console.error('Failed to load state, using defaults:', e);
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
      databaseName: '',
      syncMode: 'category-notebook',
      autoSync: true,
      syncIntervalSec: 45,
      lastSyncStatus: 'idle',
    },
  };
}

let appState: AppStateData = {
  notes: [],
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
  },
};

function persistState(): void {
  try {
    const mainFile = getStorePath();
    const tmpFile = `${mainFile}.tmp`;
    const bakFile = `${mainFile}.bak`;
    const serialized = JSON.stringify(appState, null, 2);
    if (!serialized || serialized.length < 10) return;

    fs.mkdirSync(path.dirname(mainFile), { recursive: true });
    fs.writeFileSync(tmpFile, serialized, 'utf-8');

    if (fs.existsSync(mainFile)) {
      try {
        const st = fs.statSync(mainFile);
        if (st.size > 10) {
          fs.copyFileSync(mainFile, bakFile);
        }
      } catch {
        // ignore backup copy error
      }
    }

    try {
      fs.renameSync(tmpFile, mainFile);
    } catch {
      fs.copyFileSync(tmpFile, mainFile);
      try {
        fs.unlinkSync(tmpFile);
      } catch {
        // ignore
      }
    }
  } catch (e) {
    console.error('Failed to persist state:', e);
  }
}

function applyWindowsStartupSetting(enabled: boolean): void {
  if (!app.isPackaged) return;
  try {
    app.setLoginItemSettings({
      openAtLogin: !!enabled,
      path: process.execPath,
    });
  } catch (e) {
    console.warn('Could not update Windows startup login item:', e);
  }
}

function compareSemver(a: string, b: string): number {
  const pa = a.replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  const pb = b.replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) {
    const da = pa[i] || 0;
    const db = pb[i] || 0;
    if (da > db) return 1;
    if (da < db) return -1;
  }
  return 0;
}

async function checkGitHubForUpdates(): Promise<UpdateCheckResult> {
  const currentVersion = app.getVersion();
  try {
    const res = await fetch(
      'https://api.github.com/repos/tyDURDEN1210/Stick-It/releases/latest',
      {
        headers: {
          Accept: 'application/vnd.github+json',
          'User-Agent': `Stick-It-Desktop/${currentVersion}`,
        },
        signal: AbortSignal.timeout(6500),
      }
    );
    if (!res.ok) {
      return { available: false, currentVersion };
    }
    const data: any = await res.json();
    const latestTag: string = data?.tag_name || '';
    if (!latestTag) {
      return { available: false, currentVersion };
    }
    const latestClean = latestTag.replace(/^v/i, '');
    const isNewer = compareSemver(latestClean, currentVersion) > 0;
    const setupAsset = (data?.assets || []).find((a: any) =>
      /Setup.*\.exe$/i.test(a?.name || '')
    );
    return {
      available: isNewer,
      currentVersion,
      latestVersion: latestClean,
      releaseUrl: data?.html_url || 'https://github.com/tyDURDEN1210/Stick-It/releases/latest',
      downloadUrl:
        setupAsset?.browser_download_url ||
        data?.html_url ||
        'https://github.com/tyDURDEN1210/Stick-It/releases/latest',
      releaseNotes: data?.body || '',
    };
  } catch (err: any) {
    return {
      available: false,
      currentVersion,
      error: err?.message || 'Offline',
    };
  }
}

function broadcastState(): void {
  if (hubWindow && !hubWindow.isDestroyed()) {
    hubWindow.webContents.send('state:updated', appState);
  }
  for (const [, win] of noteWindows) {
    if (!win.isDestroyed()) {
      win.webContents.send('state:updated', appState);
    }
  }
  if (stylePopupWindow && !stylePopupWindow.isDestroyed()) {
    stylePopupWindow.webContents.send('state:updated', appState);
  }
  if (quickDockWindow && !quickDockWindow.isDestroyed()) {
    quickDockWindow.webContents.send('state:updated', appState);
    if (quickDockMode === 'expanded') {
      const nextCount = Math.max(1, appState.topics.length);
      if (nextCount !== quickDockDotCount) {
        quickDockDotCount = nextCount;
        quickDockWindow.setBounds(computeQuickDockBounds(quickDockMode, quickDockDotCount));
      }
    }
  }
  rebuildTrayMenu();
}

function stopDockLeavePoll(): void {
  if (dockLeavePollTimer) {
    clearInterval(dockLeavePollTimer);
    dockLeavePollTimer = null;
  }
  if (dockForceCollapseFallbackTimer) {
    clearTimeout(dockForceCollapseFallbackTimer);
    dockForceCollapseFallbackTimer = null;
  }
  dockOutsideSince = null;
}

function stopDockTopmostKeepAlive(): void {
  if (dockTopmostKeepAlive) {
    clearInterval(dockTopmostKeepAlive);
    dockTopmostKeepAlive = null;
  }
}

function bumpQuickDockToTop(): void {
  if (
    isBumpingDockTop ||
    quickDockMode === 'creating' ||
    !quickDockWindow ||
    quickDockWindow.isDestroyed()
  ) {
    return;
  }
  isBumpingDockTop = true;
  try {
    if (!quickDockWindow.isAlwaysOnTop()) {
      quickDockWindow.setAlwaysOnTop(true, 'screen-saver', 1);
    }
    quickDockWindow.moveTop();
  } finally {
    isBumpingDockTop = false;
  }
}

function startDockTopmostKeepAlive(): void {
  stopDockTopmostKeepAlive();
  dockTopmostKeepAlive = setInterval(() => {
    bumpQuickDockToTop();
  }, 35);
}

function refreshWindowsTaskbarMetrics(): void {
  if (process.platform !== 'win32') return;
  const psScript = [
    'Add-Type -TypeDefinition @"',
    'using System;',
    'using System.Runtime.InteropServices;',
    'public class StickItTrayRect {',
    '  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left, Top, Right, Bottom; }',
    '  [DllImport("user32.dll", SetLastError=true)] public static extern IntPtr FindWindow(string lpClassName, string lpWindowName);',
    '  [DllImport("user32.dll", SetLastError=true)] public static extern IntPtr FindWindowEx(IntPtr parent, IntPtr after, string cls, string title);',
    '  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr hWnd, out RECT rect);',
    '}',
    '"@',
    '$tray = [StickItTrayRect]::FindWindow("Shell_TrayWnd", $null)',
    '$notify = [StickItTrayRect]::FindWindowEx($tray, [IntPtr]::Zero, "TrayNotifyWnd", $null)',
    '$r1 = New-Object StickItTrayRect+RECT; [void][StickItTrayRect]::GetWindowRect($tray, [ref]$r1)',
    '$r2 = New-Object StickItTrayRect+RECT; [void][StickItTrayRect]::GetWindowRect($notify, [ref]$r2)',
    'Write-Output "$($r1.Left),$($r1.Top),$($r1.Right),$($r1.Bottom)|$($r2.Left),$($r2.Top),$($r2.Right),$($r2.Bottom)"',
  ].join('; ');

  execFile(
    'powershell.exe',
    ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-Command', psScript],
    { timeout: 5000, windowsHide: true },
    (err, stdout) => {
      if (err || !stdout) return;
      const line = stdout.trim().split(/\r?\n/).pop() || '';
      const parts = line.split('|');
      if (parts.length !== 2) return;
      const tb = parts[0].split(',').map((n) => parseInt(n.trim(), 10));
      const nf = parts[1].split(',').map((n) => parseInt(n.trim(), 10));
      if (tb.length !== 4 || nf.length !== 4) return;
      const [tbLeft, tbTop, tbRight, tbBottom] = tb;
      const [nfLeft] = nf;
      const tbWidth = tbRight - tbLeft;
      const tbHeight = tbBottom - tbTop;
      if (tbWidth <= 0 || tbHeight <= 0 || nfLeft <= tbLeft || nfLeft >= tbRight) return;

      const display = screen.getPrimaryDisplay();
      const rawScale = tbWidth / display.bounds.width;
      const scale = rawScale > 0.25 && rawScale < 4 ? rawScale : 1;

      const notifyLeftDip = Math.round(nfLeft / scale);
      const taskbarTopDip = Math.round(tbTop / scale);
      const taskbarHeightDip = Math.round(tbHeight / scale);

      cachedTaskbarAnchor = {
        anchorRight: notifyLeftDip - 6,
        taskbarTop: taskbarTopDip,
        taskbarHeight: taskbarHeightDip,
      };
      repositionQuickDock();
    }
  );
}

function computeQuickDockBounds(
  mode: QuickDockMode,
  dotCount: number
): { x: number; y: number; width: number; height: number } {
  const display = screen.getPrimaryDisplay();
  const b = display.bounds;
  const wa = display.workArea;

  let anchorRight: number;
  let taskbarTop: number;
  let taskbarHeight: number;

  if (cachedTaskbarAnchor) {
    anchorRight = cachedTaskbarAnchor.anchorRight;
    taskbarTop = cachedTaskbarAnchor.taskbarTop;
    taskbarHeight = cachedTaskbarAnchor.taskbarHeight;
  } else {
    taskbarHeight = b.height > wa.height && wa.y === b.y ? b.height - wa.height : 48;
    taskbarTop = b.y + b.height - taskbarHeight;
    anchorRight = b.x + b.width - 320;
  }

  const iconSize = Math.min(40, Math.max(32, taskbarHeight - 8));
  const iconTop = Math.round(taskbarTop + (taskbarHeight - iconSize) / 2);
  const iconBottom = iconTop + iconSize;
  const iconLeft = anchorRight - iconSize;
  const iconCenterX = iconLeft + Math.round(iconSize / 2);

  const maxHalf = Math.max(
    iconSize / 2,
    Math.min(iconCenterX - (b.x + 8), b.x + b.width - 8 - iconCenterX)
  );
  const evenClampedWidth = (desired: number) => {
    const w = Math.min(desired, Math.floor(maxHalf * 2));
    return w % 2 === 0 ? w : w - 1;
  };

  if (mode === 'expanded') {
    const desiredW = Math.min(420, Math.max(184, 72 + Math.max(1, dotCount) * 23));
    const width = evenClampedWidth(desiredW);
    const height = iconSize + 84;
    return {
      x: Math.round(iconCenterX - width / 2),
      y: iconBottom - height,
      width,
      height,
    };
  }
  if (mode === 'creating') {
    const desiredW = Math.max(304, Math.min(420, 72 + Math.max(1, dotCount) * 23));
    const width = evenClampedWidth(desiredW);
    const height = iconSize + 296;
    return {
      x: Math.round(iconCenterX - width / 2),
      y: iconBottom - height,
      width,
      height,
    };
  }
  return { x: iconLeft, y: iconTop, width: iconSize, height: iconSize };
}

function repositionQuickDock(): void {
  if (!quickDockWindow || quickDockWindow.isDestroyed()) return;
  quickDockWindow.setBounds(computeQuickDockBounds(quickDockMode, quickDockDotCount));
}

function setQuickDockMode(mode: QuickDockMode, dotCount?: number): void {
  if (dockForceCollapseFallbackTimer) {
    clearTimeout(dockForceCollapseFallbackTimer);
    dockForceCollapseFallbackTimer = null;
  }
  if (typeof dotCount === 'number' && dotCount > 0) {
    quickDockDotCount = dotCount;
  } else {
    quickDockDotCount = Math.max(1, appState.topics.length);
  }
  quickDockMode = mode;

  if (!quickDockWindow || quickDockWindow.isDestroyed()) {
    stopDockLeavePoll();
    return;
  }

  quickDockWindow.setBounds(computeQuickDockBounds(quickDockMode, quickDockDotCount));

  if (mode === 'creating') {
    stopDockLeavePoll();
    quickDockWindow.setFocusable(true);
    quickDockWindow.setAlwaysOnTop(true, 'screen-saver', 1);
    quickDockWindow.show();
    quickDockWindow.focus();
  } else if (mode === 'expanded') {
    quickDockWindow.setFocusable(false);
    quickDockWindow.setAlwaysOnTop(true, 'screen-saver', 1);
    stopDockLeavePoll();
    dockLeavePollTimer = setInterval(() => {
      if (!quickDockWindow || quickDockWindow.isDestroyed() || quickDockMode !== 'expanded') {
        stopDockLeavePoll();
        return;
      }
      const cursor = screen.getCursorScreenPoint();
      const b = quickDockWindow.getBounds();
      const margin = 10;
      const inside =
        cursor.x >= b.x - margin &&
        cursor.x <= b.x + b.width + margin &&
        cursor.y >= b.y - margin &&
        cursor.y <= b.y + b.height + margin;

      if (inside) {
        dockOutsideSince = null;
      } else if (dockOutsideSince === null) {
        dockOutsideSince = Date.now();
      } else if (Date.now() - dockOutsideSince >= 220) {
        if (dockLeavePollTimer) {
          clearInterval(dockLeavePollTimer);
          dockLeavePollTimer = null;
        }
        dockOutsideSince = null;
        if (quickDockWindow && !quickDockWindow.isDestroyed()) {
          quickDockWindow.webContents.send('quickDock:forceCollapse');
        }
        dockForceCollapseFallbackTimer = setTimeout(() => {
          dockForceCollapseFallbackTimer = null;
          if (quickDockMode === 'expanded') {
            setQuickDockMode('collapsed');
          }
        }, 320);
      }
    }, 120);
  } else {
    stopDockLeavePoll();
    quickDockWindow.setFocusable(false);
    quickDockWindow.setAlwaysOnTop(true, 'screen-saver', 1);
  }
}

function syncQuickDockWithSetting(): void {
  if (!appState.settings.quickDockEnabled) {
    stopDockLeavePoll();
    stopDockTopmostKeepAlive();
    if (quickDockWindow && !quickDockWindow.isDestroyed()) {
      quickDockWindow.close();
    }
    quickDockWindow = null;
    quickDockMode = 'collapsed';
    return;
  }

  if (quickDockWindow && !quickDockWindow.isDestroyed()) {
    repositionQuickDock();
    refreshWindowsTaskbarMetrics();
    return;
  }

  quickDockMode = 'collapsed';
  quickDockDotCount = Math.max(1, appState.topics.length);
  const bounds = computeQuickDockBounds('collapsed', quickDockDotCount);

  quickDockWindow = new BrowserWindow({
    ...bounds,
    frame: false,
    transparent: true,
    hasShadow: false,
    resizable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    focusable: false,
    alwaysOnTop: true,
    backgroundColor: '#00000000',
    webPreferences: {
      preload: getPreloadPath(),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  quickDockWindow.setAlwaysOnTop(true, 'screen-saver', 1);
  quickDockWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  if (process.platform === 'win32') {
    const onPosChange = () => {
      if (!isBumpingDockTop && quickDockMode !== 'creating') {
        setImmediate(bumpQuickDockToTop);
      }
    };
    quickDockWindow.hookWindowMessage(0x0046, onPosChange); // WM_WINDOWPOSCHANGING
    quickDockWindow.hookWindowMessage(0x0047, onPosChange); // WM_WINDOWPOSCHANGED
  }
  quickDockWindow.loadURL(getAppUrl('/dock'));
  startDockTopmostKeepAlive();
  refreshWindowsTaskbarMetrics();

  quickDockWindow.on('closed', () => {
    stopDockLeavePoll();
    stopDockTopmostKeepAlive();
    quickDockWindow = null;
    quickDockMode = 'collapsed';
  });
}

function pickTopicForHotkey(): Topic | undefined {
  const topics = appState.topics;
  if (topics.length === 0) return undefined;

  if (appState.settings.hotkeyTopicId) {
    const preferred = topics.find((t) => t.id === appState.settings.hotkeyTopicId);
    if (preferred) return preferred;
  }

  const validTopicIds = new Set(topics.map((t) => t.id));
  const recentNote = appState.notes
    .filter((n) => !n.archived && validTopicIds.has(n.topicId))
    .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())[0];

  if (recentNote) {
    return topics.find((t) => t.id === recentNote.topicId);
  }
  return topics[0];
}

function registerGlobalShortcuts(): void {
  globalShortcut.unregisterAll();

  const newNoteAccel = (appState.settings.newNoteShortcut ?? '').trim();
  const openHubAccel = (appState.settings.openHubShortcut ?? '').trim();

  if (shortcutsPaused) {
    shortcutStatus = {
      newNote: { accelerator: newNoteAccel, ok: true },
      openHub: { accelerator: openHubAccel, ok: true },
    };
    return;
  }

  const nextStatus: ShortcutRegistrationStatus = {
    newNote: { accelerator: newNoteAccel, ok: true },
    openHub: { accelerator: openHubAccel, ok: true },
  };

  if (newNoteAccel) {
    try {
      const ok = globalShortcut.register(newNoteAccel, () => {
        const topic = pickTopicForHotkey();
        createNewStickyNote(
          topic ? { topicId: topic.id, color: topic.color } : undefined,
          true
        );
      });
      nextStatus.newNote = ok
        ? { accelerator: newNoteAccel, ok: true }
        : {
            accelerator: newNoteAccel,
            ok: false,
            error: 'Already in use by Windows or another app.',
          };
    } catch (err: any) {
      nextStatus.newNote = {
        accelerator: newNoteAccel,
        ok: false,
        error: err?.message || 'Invalid shortcut key combination.',
      };
    }
  }

  if (openHubAccel) {
    try {
      const ok = globalShortcut.register(openHubAccel, () => {
        openOrFocusHub();
      });
      nextStatus.openHub = ok
        ? { accelerator: openHubAccel, ok: true }
        : {
            accelerator: openHubAccel,
            ok: false,
            error: 'Already in use by Windows or another app.',
          };
    } catch (err: any) {
      nextStatus.openHub = {
        accelerator: openHubAccel,
        ok: false,
        error: err?.message || 'Invalid shortcut key combination.',
      };
    }
  }

  shortcutStatus = nextStatus;
}

function getAppUrl(hashRoute: string): string {
  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) {
    return `${devUrl}/#${hashRoute}`;
  }
  const indexHtml = path.join(__dirname, '..', 'dist', 'index.html');
  return `${pathToFileURL(indexHtml).toString()}#${hashRoute}`;
}

function getPreloadPath(): string {
  return path.join(__dirname, 'preload.cjs');
}

function getPreferredSizeForColor(colorId: string, fallback?: Partial<NoteBounds>): ColorSizeMemory {
  const remembered = appState.colorSizes?.[colorId];
  if (remembered && remembered.width >= MIN_NOTE_WIDTH && remembered.height >= MIN_NOTE_HEIGHT) {
    return { width: remembered.width, height: remembered.height };
  }
  return {
    width: Math.max(MIN_NOTE_WIDTH, fallback?.width || DEFAULT_NOTE_WIDTH),
    height: Math.max(MIN_NOTE_HEIGHT, fallback?.height || DEFAULT_NOTE_HEIGHT),
  };
}

function recordColorSize(colorId: string, width: number, height: number): void {
  if (width < MIN_NOTE_WIDTH || height < MIN_NOTE_HEIGHT) return;
  appState.colorSizes = {
    ...appState.colorSizes,
    [colorId]: {
      width: Math.round(width),
      height: Math.round(height),
    },
  };
}

function computeStylePopupBoundsForNote(noteId: string): {
  x: number;
  y: number;
  width: number;
  height: number;
} | null {
  const noteWin = noteWindows.get(noteId);
  if (!noteWin || noteWin.isDestroyed()) return null;
  const nb = noteWin.getBounds();
  const display = screen.getDisplayMatching(nb);
  const wa = display.workArea;

  // Dock right outside the sticky note's right edge (or left edge if near right monitor boundary)
  let x = nb.x + nb.width + 6;
  if (x + STYLE_POPUP_WIDTH > wa.x + wa.width) {
    x = Math.max(wa.x + 8, nb.x - STYLE_POPUP_WIDTH - 6);
  }
  const y = Math.max(
    wa.y + 8,
    Math.min(nb.y + 12, wa.y + wa.height - STYLE_POPUP_HEIGHT - 8)
  );

  return {
    x,
    y,
    width: STYLE_POPUP_WIDTH,
    height: STYLE_POPUP_HEIGHT,
  };
}

function closeStylePopupWindow(): void {
  stylePopupNoteId = null;
  if (stylePopupWindow && !stylePopupWindow.isDestroyed()) {
    stylePopupWindow.close();
  }
  stylePopupWindow = null;
}

function toggleStylePopupForNote(noteId: string): void {
  if (stylePopupWindow && !stylePopupWindow.isDestroyed() && stylePopupNoteId === noteId) {
    closeStylePopupWindow();
    return;
  }

  const popupBounds = computeStylePopupBoundsForNote(noteId);
  if (!popupBounds) return;

  stylePopupNoteId = noteId;

  if (stylePopupWindow && !stylePopupWindow.isDestroyed()) {
    stylePopupWindow.setBounds(popupBounds);
    stylePopupWindow.loadURL(getAppUrl(`/style/${noteId}`));
    stylePopupWindow.show();
    stylePopupWindow.focus();
    return;
  }

  stylePopupWindow = new BrowserWindow({
    ...popupBounds,
    frame: false,
    transparent: true,
    hasShadow: false,
    resizable: false,
    minimizable: false,
    maximizable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    backgroundColor: '#00000000',
    webPreferences: {
      preload: getPreloadPath(),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  stylePopupWindow.setAlwaysOnTop(true, 'floating');
  stylePopupWindow.loadURL(getAppUrl(`/style/${noteId}`));

  stylePopupWindow.on('closed', () => {
    stylePopupWindow = null;
    stylePopupNoteId = null;
  });
}

function repositionStylePopupIfAttached(noteId: string): void {
  if (stylePopupNoteId !== noteId || !stylePopupWindow || stylePopupWindow.isDestroyed()) {
    return;
  }
  const nextBounds = computeStylePopupBoundsForNote(noteId);
  if (nextBounds) {
    stylePopupWindow.setBounds(nextBounds);
  }
}

function createStickyTrayIcon(): Electron.NativeImage {
  const size = 16;
  const buf = Buffer.alloc(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      const isTape = y >= 0 && y <= 3 && x >= 5 && x <= 10;
      const isPaper = y >= 2 && y <= 14 && x >= 1 && x <= 14 && !(x + y > 25);
      const isFold = y >= 11 && x >= 11 && x + y <= 25;

      if (isTape) {
        buf[idx] = 215;
        buf[idx + 1] = 242;
        buf[idx + 2] = 250;
        buf[idx + 3] = 245;
      } else if (isFold) {
        buf[idx] = 45;
        buf[idx + 1] = 195;
        buf[idx + 2] = 235;
        buf[idx + 3] = 255;
      } else if (isPaper) {
        const isLine = (y === 6 || y === 9 || y === 12) && x >= 3 && x <= 11;
        if (isLine) {
          buf[idx] = 40;
          buf[idx + 1] = 145;
          buf[idx + 2] = 185;
          buf[idx + 3] = 255;
        } else {
          buf[idx] = 98;
          buf[idx + 1] = 233;
          buf[idx + 2] = 255;
          buf[idx + 3] = 255;
        }
      } else {
        buf[idx] = 0;
        buf[idx + 1] = 0;
        buf[idx + 2] = 0;
        buf[idx + 3] = 0;
      }
    }
  }
  return nativeImage.createFromBitmap(buf, { width: size, height: size });
}

export function openOrFocusHub(): BrowserWindow {
  if (hubWindow && !hubWindow.isDestroyed()) {
    if (hubWindow.isMinimized()) hubWindow.restore();
    hubWindow.show();
    hubWindow.focus();
    return hubWindow;
  }

  hubWindow = new BrowserWindow({
    width: 1180,
    height: 780,
    minWidth: 820,
    minHeight: 540,
    frame: false,
    resizable: true,
    thickFrame: true,
    backgroundColor: '#231C16',
    icon: createStickyTrayIcon(),
    webPreferences: {
      preload: getPreloadPath(),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  hubWindow.loadURL(getAppUrl('/hub'));

  hubWindow.on('close', (e) => {
    const hasPinnedNotes = appState.notes.some((n) => !n.archived && n.isPinnedToDesktop);
    if (
      !isQuitting &&
      (hasPinnedNotes || appState.settings.quickDockEnabled) &&
      appState.settings.keepNotesOnHubClose
    ) {
      e.preventDefault();
      hubWindow?.hide();
    } else if (!appState.settings.keepNotesOnHubClose) {
      isQuitting = true;
      app.quit();
    }
  });

  hubWindow.on('show', () => setImmediate(bumpQuickDockToTop));
  hubWindow.on('hide', () => setImmediate(bumpQuickDockToTop));
  hubWindow.on('minimize', () => setImmediate(bumpQuickDockToTop));
  hubWindow.on('restore', () => setImmediate(bumpQuickDockToTop));
  hubWindow.on('focus', () => setImmediate(bumpQuickDockToTop));
  hubWindow.on('blur', () => setImmediate(bumpQuickDockToTop));

  hubWindow.on('closed', () => {
    hubWindow = null;
  });

  return hubWindow;
}

function computeNextNotePosition(
  indexOffset = 0,
  noteWidth = DEFAULT_NOTE_WIDTH
): { x: number; y: number } {
  const display = screen.getPrimaryDisplay();
  const { width } = display.workAreaSize;
  const col = indexOffset % 3;
  const row = Math.floor(indexOffset / 3) % 2;
  const x = Math.max(40, width - noteWidth - 48 - col * 42);
  const y = Math.max(40, 56 + row * 60 + col * 36);
  return { x, y };
}

export function openOrUpdateNoteWindow(note: StickyNote, focusWindow = false): BrowserWindow {
  const preferredSize = getPreferredSizeForColor(note.color, note.bounds);
  const resolvedWidth = note.hasCustomSize
    ? Math.max(MIN_NOTE_WIDTH, note.bounds.width || preferredSize.width)
    : preferredSize.width;
  const resolvedFullHeight = note.hasCustomSize
    ? Math.max(MIN_NOTE_HEIGHT, note.bounds.height || preferredSize.height)
    : preferredSize.height;

  const existing = noteWindows.get(note.id);
  if (existing && !existing.isDestroyed()) {
    existing.setAlwaysOnTop(note.alwaysOnTop, 'floating');
    existing.setOpacity(Math.max(0.35, Math.min(1, note.opacity || 1)));
    const targetHeight = note.isRolledUp ? ROLLED_UP_HEIGHT : resolvedFullHeight;
    const currentBounds = existing.getBounds();
    if (
      Math.abs(currentBounds.height - targetHeight) > 3 ||
      Math.abs(currentBounds.width - resolvedWidth) > 3
    ) {
      existing.setBounds({
        x: currentBounds.x,
        y: currentBounds.y,
        width: resolvedWidth,
        height: targetHeight,
      });
      repositionStylePopupIfAttached(note.id);
    }
    if (focusWindow) {
      existing.show();
      existing.focus();
    }
    return existing;
  }

  const pos =
    typeof note.bounds.x === 'number' && typeof note.bounds.y === 'number'
      ? { x: note.bounds.x, y: note.bounds.y }
      : computeNextNotePosition(noteWindows.size, resolvedWidth);

  const height = note.isRolledUp ? ROLLED_UP_HEIGHT : resolvedFullHeight;

  const win = new BrowserWindow({
    x: pos.x,
    y: pos.y,
    width: resolvedWidth,
    height,
    minWidth: MIN_NOTE_WIDTH,
    minHeight: ROLLED_UP_HEIGHT,
    frame: false,
    transparent: true,
    hasShadow: false,
    resizable: true,
    minimizable: !note.alwaysOnTop,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    alwaysOnTop: note.alwaysOnTop,
    backgroundColor: '#00000000',
    webPreferences: {
      preload: getPreloadPath(),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  win.setAlwaysOnTop(note.alwaysOnTop, 'floating');
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  win.setOpacity(Math.max(0.35, Math.min(1, note.opacity || 1)));

  win.on('show', () => setImmediate(bumpQuickDockToTop));
  win.on('restore', () => setImmediate(bumpQuickDockToTop));
  win.on('focus', () => setImmediate(bumpQuickDockToTop));
  win.on('blur', () => setImmediate(bumpQuickDockToTop));

  win.on('minimize', () => {
    setImmediate(bumpQuickDockToTop);
    const latest = appState.notes.find((n) => n.id === note.id);
    if (latest?.alwaysOnTop) {
      setImmediate(() => {
        if (!win.isDestroyed()) {
          win.restore();
          win.setAlwaysOnTop(true, 'floating');
        }
      });
    }
  });

  let moveTimer: NodeJS.Timeout | null = null;
  const saveBoundsFromWindow = () => {
    if (win.isDestroyed()) return;
    repositionStylePopupIfAttached(note.id);
    if (moveTimer) clearTimeout(moveTimer);
    moveTimer = setTimeout(() => {
      if (win.isDestroyed()) return;
      const b = win.getBounds();
      const idx = appState.notes.findIndex((n) => n.id === note.id);
      if (idx >= 0) {
        const current = appState.notes[idx];
        const nextFullHeight = current.isRolledUp ? current.bounds.height : b.height;
        appState.notes[idx] = {
          ...current,
          hasCustomSize: true,
          bounds: {
            x: b.x,
            y: b.y,
            width: b.width,
            height: nextFullHeight,
          },
        };
        if (!current.isRolledUp) {
          recordColorSize(current.color, b.width, nextFullHeight);
        }
        persistState();
      }
    }, 220);
  };

  win.on('moved', saveBoundsFromWindow);
  win.on('resized', saveBoundsFromWindow);

  win.on('closed', () => {
    noteWindows.delete(note.id);
    if (stylePopupNoteId === note.id) {
      closeStylePopupWindow();
    }
  });

  win.loadURL(getAppUrl(`/note/${note.id}`));
  noteWindows.set(note.id, win);

  return win;
}

function syncFloatingWindowsWithState(): void {
  const activePinnedIds = new Set<string>();
  for (const note of appState.notes) {
    if (!note.archived && note.isPinnedToDesktop) {
      activePinnedIds.add(note.id);
      openOrUpdateNoteWindow(note, false);
    }
  }

  for (const [id, win] of noteWindows.entries()) {
    if (!activePinnedIds.has(id)) {
      if (stylePopupNoteId === id) {
        closeStylePopupWindow();
      }
      if (!win.isDestroyed()) win.close();
      noteWindows.delete(id);
    }
  }
}

function createNewStickyNote(partial?: Partial<StickyNote>, openFloating?: boolean): StickyNote {
  const shouldFloat =
    openFloating !== undefined ? openFloating : appState.settings.newNotesFloatByDefault;
  const shouldAlwaysOnTop =
    partial?.alwaysOnTop !== undefined
      ? partial.alwaysOnTop
      : appState.settings.pinMode === 'always';

  const defaultTopic =
    appState.topics.find((t) => t.id === partial?.topicId) || appState.topics[0] || DEFAULT_TOPICS[0];
  const targetColor = partial?.color ?? defaultTopic.color;
  const preferredSize = getPreferredSizeForColor(targetColor, partial?.bounds);
  const now = new Date().toISOString();
  const pos = computeNextNotePosition(noteWindows.size, preferredSize.width);

  const created: StickyNote = {
    id: `note-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    title: partial?.title ?? '',
    topicId: defaultTopic.id,
    color: targetColor,
    tape: partial?.tape ?? appState.settings.defaultTape ?? 'masking',
    texture: partial?.texture ?? appState.settings.defaultTexture ?? 'lined',
    font: partial?.font ?? appState.settings.defaultFont ?? 'handwritten',
    fontSize: partial?.fontSize ?? appState.settings.defaultFontSize ?? DEFAULT_FONT_SIZE,
    blocks:
      partial?.blocks && partial.blocks.length > 0
        ? partial.blocks
        : [
            {
              id: `b-${Date.now()}`,
              type: 'paragraph',
              content: '',
            },
          ],
    isPinnedToDesktop: shouldFloat,
    alwaysOnTop: shouldAlwaysOnTop,
    isRolledUp: false,
    opacity: appState.settings.defaultOpacity ?? 1,
    rotation: Number(((Math.random() - 0.5) * 3.2).toFixed(2)),
    bounds: {
      x: partial?.bounds?.x ?? pos.x,
      y: partial?.bounds?.y ?? pos.y,
      width: preferredSize.width,
      height: preferredSize.height,
    },
    hasCustomSize: true,
    archived: false,
    createdAt: now,
    updatedAt: now,
    syncDirty: true,
  };

  appState.notes = [created, ...appState.notes];
  persistState();
  syncFloatingWindowsWithState();
  if (created.isPinnedToDesktop) {
    const win = noteWindows.get(created.id);
    win?.focus();
  }
  broadcastState();
  scheduleAutoNotionPush();
  return created;
}

async function runNotionSync(): Promise<{
  ok: boolean;
  pushed: number;
  pulled: number;
  message: string;
  state: AppStateData;
}> {
  if (syncInFlight) {
    return {
      ok: false,
      pushed: 0,
      pulled: 0,
      message: 'Sync already in progress...',
      state: appState,
    };
  }
  if (
    !appState.notion.apiKey ||
    (appState.notion.syncMode === 'per-note' && !appState.notion.databaseId)
  ) {
    return {
      ok: false,
      pushed: 0,
      pulled: 0,
      message: 'Connect your Notion token in Notion Sync settings first.',
      state: appState,
    };
  }

  syncInFlight = true;
  appState.notion.lastSyncStatus = 'syncing';
  broadcastState();

  try {
    const res = await performTwoWayNotionSync(appState);
    const now = new Date().toISOString();
    appState.notes = res.notes;
    appState.topics = res.topics;
    appState.notion = {
      ...appState.notion,
      databaseId: res.resolvedDatabaseId || appState.notion.databaseId,
      databaseName: res.databaseName || appState.notion.databaseName,
      lastSyncAt: now,
      lastSyncStatus: res.ok ? 'success' : 'error',
      lastSyncMessage: res.message,
    };
    persistState();
    syncFloatingWindowsWithState();
    broadcastState();
    return {
      ok: res.ok,
      pushed: res.pushed,
      pulled: res.pulled,
      message: res.message,
      state: appState,
    };
  } catch (err: any) {
    const msg = err?.message || 'Notion sync error';
    appState.notion.lastSyncStatus = 'error';
    appState.notion.lastSyncMessage = msg;
    persistState();
    broadcastState();
    return {
      ok: false,
      pushed: 0,
      pulled: 0,
      message: msg,
      state: appState,
    };
  } finally {
    syncInFlight = false;
  }
}

function scheduleAutoNotionPush(): void {
  if (!appState.notion.autoSync || !appState.notion.apiKey || !appState.notion.databaseId) return;
  if (debouncedPushTimer) clearTimeout(debouncedPushTimer);
  debouncedPushTimer = setTimeout(() => {
    runNotionSync().catch(() => {});
  }, 4000);
}

function configurePeriodicSync(): void {
  if (syncTimer) {
    clearInterval(syncTimer);
    syncTimer = null;
  }
  if (appState.notion.autoSync && appState.notion.apiKey && appState.notion.databaseId) {
    const intervalMs = Math.max(20, appState.notion.syncIntervalSec || 45) * 1000;
    syncTimer = setInterval(() => {
      runNotionSync().catch(() => {});
    }, intervalMs);
  }
}

function rebuildTrayMenu(): void {
  if (!tray) return;
  const pinnedCount = appState.notes.filter((n) => !n.archived && n.isPinnedToDesktop).length;
  const newNoteLabel = formatShortcutLabel(appState.settings.newNoteShortcut);
  const openHubLabel = formatShortcutLabel(appState.settings.openHubShortcut);

  const contextMenu = Menu.buildFromTemplate([
    {
      label:
        newNoteLabel !== 'Off'
          ? `➕ New Floating Sticky Note (${newNoteLabel})`
          : '➕ New Floating Sticky Note',
      click: () => {
        const topic = pickTopicForHotkey();
        createNewStickyNote(
          topic ? { topicId: topic.id, color: topic.color } : undefined,
          true
        );
      },
    },
    {
      label:
        openHubLabel !== 'Off'
          ? `🗂️ Open Corkboard Hub (${openHubLabel})`
          : '🗂️ Open Corkboard Hub',
      click: () => openOrFocusHub(),
    },
    {
      label: '📌 Right-Side Taskbar Quick-Dock',
      type: 'checkbox',
      checked: !!appState.settings.quickDockEnabled,
      click: (item) => {
        appState.settings = {
          ...appState.settings,
          quickDockEnabled: item.checked,
        };
        persistState();
        syncQuickDockWithSetting();
        broadcastState();
      },
    },
    { type: 'separator' },
    {
      label: `📌 Bring All Pinned Notes to Front (${pinnedCount})`,
      click: () => {
        for (const [id, win] of noteWindows.entries()) {
          if (!win.isDestroyed()) {
            const note = appState.notes.find((n) => n.id === id);
            win.show();
            win.setAlwaysOnTop(note?.alwaysOnTop ?? true, 'floating');
          }
        }
      },
    },
    {
      label: '🔄 Sync with Notion Now',
      enabled: !!(appState.notion.apiKey && appState.notion.databaseId),
      click: () => {
        runNotionSync().catch(() => {});
      },
    },
    { type: 'separator' },
    {
      label: 'Quit Stick-It',
      click: () => {
        isQuitting = true;
        app.quit();
      },
    },
  ]);
  tray.setContextMenu(contextMenu);
}

function setupTray(): void {
  tray = new Tray(createStickyTrayIcon());
  tray.setToolTip('Stick-It — Sticky Notes + Notion Sync');
  tray.on('click', () => openOrFocusHub());
  rebuildTrayMenu();
}

function registerIpcHandlers(): void {
  ipcMain.handle('state:get', () => appState);

  ipcMain.handle('note:save', (_e, updated: StickyNote) => {
    const idx = appState.notes.findIndex((n) => n.id === updated.id);
    const stamped: StickyNote = {
      ...updated,
      updatedAt: new Date().toISOString(),
      syncDirty: true,
    };
    if (idx >= 0) {
      const win = noteWindows.get(updated.id);
      if (win && !win.isDestroyed()) {
        const wb = win.getBounds();
        stamped.bounds = {
          x: wb.x,
          y: wb.y,
          width: wb.width,
          height: stamped.isRolledUp ? stamped.bounds.height : wb.height,
        };
      }
      appState.notes[idx] = stamped;
    } else {
      appState.notes.unshift(stamped);
    }
    persistState();
    syncFloatingWindowsWithState();
    broadcastState();
    scheduleAutoNotionPush();
    return appState;
  });

  ipcMain.handle('settings:save', (_e, partial: Partial<AppSettings>) => {
    const prevPinMode = appState.settings.pinMode;
    appState.settings = {
      ...appState.settings,
      ...partial,
    };

    // Apply global pinMode switch immediately across floating notes
    if (partial.pinMode && partial.pinMode !== prevPinMode) {
      const targetAlwaysOnTop = partial.pinMode === 'always';
      appState.notes = appState.notes.map((n) => ({
        ...n,
        alwaysOnTop: targetAlwaysOnTop,
      }));
      for (const [, win] of noteWindows.entries()) {
        if (!win.isDestroyed()) {
          win.setMinimizable(!targetAlwaysOnTop);
          win.setAlwaysOnTop(targetAlwaysOnTop, 'floating');
        }
      }
    }

    if (partial.launchAtStartup !== undefined) {
      applyWindowsStartupSetting(partial.launchAtStartup);
    }

    if (partial.newNoteShortcut !== undefined || partial.openHubShortcut !== undefined) {
      registerGlobalShortcuts();
    }

    if (partial.quickDockEnabled !== undefined) {
      syncQuickDockWithSetting();
    }

    persistState();
    broadcastState();
    return appState;
  });

  ipcMain.handle('shortcuts:setPaused', (_e, paused: boolean) => {
    shortcutsPaused = !!paused;
    registerGlobalShortcuts();
  });

  ipcMain.handle('shortcuts:getStatus', () => shortcutStatus);

  ipcMain.handle('quickDock:setMode', (_e, mode: QuickDockMode, dotCount?: number) => {
    setQuickDockMode(mode, dotCount);
  });

  ipcMain.handle('quickDock:contextMenu', () => {
    const targetWin = quickDockWindow && !quickDockWindow.isDestroyed() ? quickDockWindow : undefined;
    const menu = Menu.buildFromTemplate([
      {
        label: 'Open Corkboard Hub',
        click: () => openOrFocusHub(),
      },
      {
        label: 'New Floating Note',
        click: () => {
          const topic = pickTopicForHotkey();
          createNewStickyNote(
            topic ? { topicId: topic.id, color: topic.color } : undefined,
            true
          );
        },
      },
      { type: 'separator' },
      {
        label: 'Snap Next to System Tray (^)',
        click: () => {
          refreshWindowsTaskbarMetrics();
        },
      },
      {
        label: 'Hide Taskbar Quick-Dock',
        click: () => {
          appState.settings = {
            ...appState.settings,
            quickDockEnabled: false,
          };
          persistState();
          syncQuickDockWithSetting();
          broadcastState();
        },
      },
      { type: 'separator' },
      {
        label: 'Quit Stick-It',
        click: () => {
          isQuitting = true;
          app.quit();
        },
      },
    ]);
    menu.popup({ window: targetWin });
  });

  ipcMain.handle('note:applyColor', (_e, noteId: string, colorId: string, topicId?: string) => {
    const idx = appState.notes.findIndex((n) => n.id === noteId);
    if (idx >= 0) {
      const current = appState.notes[idx];
      const remembered = appState.colorSizes?.[colorId];
      const nextWidth = remembered?.width || current.bounds.width || DEFAULT_NOTE_WIDTH;
      const nextHeight = remembered?.height || current.bounds.height || DEFAULT_NOTE_HEIGHT;

      const win = noteWindows.get(noteId);
      let nextX = current.bounds.x;
      let nextY = current.bounds.y;
      if (win && !win.isDestroyed()) {
        const wb = win.getBounds();
        nextX = wb.x;
        nextY = wb.y;
        if (remembered && !current.isRolledUp) {
          win.setBounds({
            x: wb.x,
            y: wb.y,
            width: nextWidth,
            height: nextHeight,
          });
          repositionStylePopupIfAttached(noteId);
        }
      }

      appState.notes[idx] = {
        ...current,
        color: colorId,
        topicId: topicId ?? current.topicId,
        hasCustomSize: true,
        bounds: {
          x: nextX,
          y: nextY,
          width: nextWidth,
          height: nextHeight,
        },
        updatedAt: new Date().toISOString(),
        syncDirty: true,
      };
      persistState();
      broadcastState();
      scheduleAutoNotionPush();
    }
    return appState;
  });

  ipcMain.handle('colors:save', (_e, colors: CustomColorSpec[]) => {
    if (Array.isArray(colors) && colors.length > 0) {
      appState.colors = colors;
      persistState();
      broadcastState();
    }
    return appState;
  });

  ipcMain.handle('note:create', (_e, partial?: Partial<StickyNote>, openFloating?: boolean) => {
    return createNewStickyNote(partial, openFloating);
  });

  ipcMain.handle('note:delete', (_e, noteId: string, permanent = false) => {
    if (stylePopupNoteId === noteId) {
      closeStylePopupWindow();
    }
    if (permanent) {
      appState.notes = appState.notes.filter((n) => n.id !== noteId);
    } else {
      appState.notes = appState.notes.map((n) =>
        n.id === noteId
          ? {
              ...n,
              archived: true,
              isPinnedToDesktop: false,
              updatedAt: new Date().toISOString(),
              syncDirty: true,
            }
          : n
      );
    }
    persistState();
    syncFloatingWindowsWithState();
    broadcastState();
    scheduleAutoNotionPush();
    return appState;
  });

  ipcMain.handle('topics:save', (_e, topics: Topic[]) => {
    const validIds = new Set(topics.map((t) => t.id));
    const removedTopics = appState.topics.filter((t) => !validIds.has(t.id));
    appState.topics = topics;
    // Archive any notes whose category was deleted so orphaned notes never linger on All Sticky Notes
    appState.notes = appState.notes.map((n) =>
      !n.archived && !validIds.has(n.topicId)
        ? {
            ...n,
            archived: true,
            isPinnedToDesktop: false,
            notionPageId: undefined,
            updatedAt: new Date().toISOString(),
            syncDirty: true,
          }
        : n
    );
    persistState();
    syncFloatingWindowsWithState();
    broadcastState();

    // If a deleted category had a synced Notion notebook page, archive it in Notion too so it isn't re-imported on restart
    if (appState.notion.apiKey && removedTopics.some((rt) => rt.notionPageId)) {
      const key = appState.notion.apiKey.trim();
      for (const rt of removedTopics) {
        if (rt.notionPageId) {
          fetch(`https://api.notion.com/v1/pages/${rt.notionPageId}`, {
            method: 'PATCH',
            headers: {
              Authorization: `Bearer ${key}`,
              'Notion-Version': '2022-06-28',
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({ archived: true }),
          }).catch(() => {});
        }
      }
    }

    scheduleAutoNotionPush();
    return appState;
  });

  ipcMain.handle('hub:setTheme', (_e, theme: AppStateData['hubTheme']) => {
    appState.hubTheme = theme;
    persistState();
    broadcastState();
    return appState;
  });

  ipcMain.handle('note:togglePin', (_e, noteId: string, pinned?: boolean) => {
    appState.notes = appState.notes.map((n) => {
      if (n.id !== noteId) return n;
      const nextPinned = pinned !== undefined ? pinned : !n.isPinnedToDesktop;
      const colorSize = nextPinned ? getPreferredSizeForColor(n.color, n.bounds) : null;
      const nextAlwaysOnTop =
        nextPinned ? appState.settings.pinMode === 'always' : n.alwaysOnTop;
      return {
        ...n,
        isPinnedToDesktop: nextPinned,
        alwaysOnTop: nextAlwaysOnTop,
        archived: nextPinned ? false : n.archived,
        hasCustomSize: true,
        bounds: colorSize
          ? {
              ...n.bounds,
              width: colorSize.width,
              height: colorSize.height,
            }
          : n.bounds,
        updatedAt: new Date().toISOString(),
        syncDirty: true,
      };
    });
    persistState();
    syncFloatingWindowsWithState();
    const targetWin = noteWindows.get(noteId);
    if (targetWin && !targetWin.isDestroyed()) {
      targetWin.show();
      targetWin.focus();
    }
    broadcastState();
    scheduleAutoNotionPush();
    return appState;
  });

  ipcMain.handle('note:setAlwaysOnTop', (_e, noteId: string, alwaysOnTop: boolean) => {
    appState.notes = appState.notes.map((n) =>
      n.id === noteId ? { ...n, alwaysOnTop } : n
    );
    const win = noteWindows.get(noteId);
    if (win && !win.isDestroyed()) {
      win.setMinimizable(!alwaysOnTop);
      win.setAlwaysOnTop(alwaysOnTop, 'floating');
    }
    persistState();
    broadcastState();
    return appState;
  });

  ipcMain.handle('note:setOpacity', (_e, noteId: string, opacity: number) => {
    const clamped = Math.max(0.35, Math.min(1, opacity));
    appState.notes = appState.notes.map((n) =>
      n.id === noteId ? { ...n, opacity: clamped } : n
    );
    const win = noteWindows.get(noteId);
    if (win && !win.isDestroyed()) {
      win.setOpacity(clamped);
    }
    persistState();
    broadcastState();
  });

  ipcMain.handle('note:setRolledUp', (_e, noteId: string, rolledUp: boolean) => {
    appState.notes = appState.notes.map((n) =>
      n.id === noteId ? { ...n, isRolledUp: rolledUp } : n
    );
    const note = appState.notes.find((n) => n.id === noteId);
    if (note) {
      openOrUpdateNoteWindow(note, false);
    }
    persistState();
    broadcastState();
    return appState;
  });

  ipcMain.handle('note:getBounds', (_e, noteId: string) => {
    const win = noteWindows.get(noteId);
    if (!win || win.isDestroyed()) return null;
    return win.getBounds();
  });

  ipcMain.on('note:setBoundsFast', (_e, noteId: string, bounds: Partial<NoteBounds>, commit = false) => {
    const win = noteWindows.get(noteId);
    if (!win || win.isDestroyed()) return;

    const current = win.getBounds();
    const nextWidth = Math.max(MIN_NOTE_WIDTH, Math.round(bounds.width ?? current.width));
    const nextHeight = Math.max(ROLLED_UP_HEIGHT, Math.round(bounds.height ?? current.height));
    const nextX = bounds.x !== undefined ? Math.round(bounds.x) : current.x;
    const nextY = bounds.y !== undefined ? Math.round(bounds.y) : current.y;

    win.setBounds({
      x: nextX,
      y: nextY,
      width: nextWidth,
      height: nextHeight,
    });
    repositionStylePopupIfAttached(noteId);

    const idx = appState.notes.findIndex((n) => n.id === noteId);
    if (idx >= 0) {
      const note = appState.notes[idx];
      const fullHeight = note.isRolledUp ? note.bounds.height : nextHeight;
      appState.notes[idx] = {
        ...note,
        hasCustomSize: true,
        bounds: {
          x: nextX,
          y: nextY,
          width: nextWidth,
          height: fullHeight,
        },
      };
      if (!note.isRolledUp) {
        recordColorSize(note.color, nextWidth, fullHeight);
      }
      if (commit) {
        persistState();
        broadcastState();
      }
    }
  });

  ipcMain.handle('window:toggleStylePopup', (_e, noteId: string) => {
    toggleStylePopupForNote(noteId);
  });

  ipcMain.handle('window:closeStylePopup', () => {
    closeStylePopupWindow();
  });

  ipcMain.handle('window:openHub', () => {
    openOrFocusHub();
  });

  ipcMain.handle('window:focusNote', (_e, noteId: string) => {
    const idx = appState.notes.findIndex((n) => n.id === noteId);
    if (idx === -1) return;
    const note = appState.notes[idx];
    if (!note.isPinnedToDesktop) {
      const colorSize = getPreferredSizeForColor(note.color, note.bounds);
      appState.notes[idx] = {
        ...note,
        isPinnedToDesktop: true,
        alwaysOnTop: appState.settings.pinMode === 'always',
        hasCustomSize: true,
        bounds: {
          ...note.bounds,
          width: colorSize.width,
          height: colorSize.height,
        },
      };
      persistState();
      broadcastState();
    }
    openOrUpdateNoteWindow(appState.notes[idx], true);
  });

  ipcMain.handle('window:minimizeHub', (e) => {
    const win = BrowserWindow.fromWebContents(e.sender);
    win?.minimize();
  });

  ipcMain.handle('window:maximizeHub', (e) => {
    const win = BrowserWindow.fromWebContents(e.sender);
    if (!win) return;
    if (win.isMaximized()) win.unmaximize();
    else win.maximize();
  });

  ipcMain.handle('window:closeCurrent', (e) => {
    const win = BrowserWindow.fromWebContents(e.sender);
    win?.close();
  });

  ipcMain.handle('shell:openExternal', (_e, url: string) => {
    if (url && /^https?:\/\//i.test(url)) {
      shell.openExternal(url);
    }
  });

  ipcMain.handle('app:checkForUpdates', () => {
    return checkGitHubForUpdates();
  });

  ipcMain.handle('backup:export', async () => {
    try {
      const parentWin = hubWindow && !hubWindow.isDestroyed() ? hubWindow : undefined;
      const dateStamp = new Date().toISOString().slice(0, 10);
      const saveRes = await dialog.showSaveDialog(parentWin as any, {
        title: 'Export Stick-It Notes Backup',
        defaultPath: path.join(app.getPath('documents'), `Stick-It-Backup-${dateStamp}.json`),
        filters: [{ name: 'Stick-It Backup JSON', extensions: ['json'] }],
      });
      if (saveRes.canceled || !saveRes.filePath) {
        return { ok: false, error: 'Cancelled' };
      }
      // Exclude Notion API token from portable backup files so users never accidentally share secrets
      const safeExport = {
        app: 'Stick-It',
        version: app.getVersion(),
        exportedAt: new Date().toISOString(),
        notes: appState.notes,
        topics: appState.topics,
        colors: appState.colors,
        colorSizes: appState.colorSizes,
        settings: appState.settings,
        hubTheme: appState.hubTheme,
      };
      fs.writeFileSync(saveRes.filePath, JSON.stringify(safeExport, null, 2), 'utf-8');
      return { ok: true, filePath: saveRes.filePath };
    } catch (err: any) {
      return { ok: false, error: err?.message || 'Failed to export backup' };
    }
  });

  ipcMain.handle('backup:import', async () => {
    try {
      const parentWin = hubWindow && !hubWindow.isDestroyed() ? hubWindow : undefined;
      const openRes = await dialog.showOpenDialog(parentWin as any, {
        title: 'Restore Stick-It Notes Backup',
        properties: ['openFile'],
        filters: [{ name: 'Stick-It Backup JSON', extensions: ['json'] }],
      });
      if (openRes.canceled || openRes.filePaths.length === 0) {
        return { ok: false, error: 'Cancelled' };
      }
      const raw = fs.readFileSync(openRes.filePaths[0], 'utf-8');
      const imported = JSON.parse(raw);
      if (!Array.isArray(imported?.notes) || !Array.isArray(imported?.topics)) {
        return { ok: false, error: 'Selected file is not a valid Stick-It backup.' };
      }
      appState = {
        ...appState,
        notes: imported.notes,
        topics: imported.topics,
        colors:
          Array.isArray(imported.colors) && imported.colors.length > 0
            ? imported.colors
            : appState.colors,
        colorSizes:
          imported.colorSizes && typeof imported.colorSizes === 'object'
            ? imported.colorSizes
            : appState.colorSizes,
        settings: {
          ...appState.settings,
          ...(imported.settings || {}),
        },
        hubTheme: imported.hubTheme || appState.hubTheme,
      };
      persistState();
      syncFloatingWindowsWithState();
      broadcastState();
      return { ok: true, state: appState };
    } catch (err: any) {
      return { ok: false, error: err?.message || 'Failed to import backup' };
    }
  });

  ipcMain.handle('notion:saveSettings', (_e, partial: Partial<NotionSettings>) => {
    appState.notion = {
      ...appState.notion,
      ...partial,
    };
    persistState();
    configurePeriodicSync();
    broadcastState();
    return appState;
  });

  ipcMain.handle(
    'notion:startOAuth',
    async (_e, config?: { clientId?: string; proxyUrl?: string }) => {
      const oauthRes = await performNotionBrowserOAuth({
        clientId: config?.clientId || appState.notion.oauthClientId,
        proxyUrl: config?.proxyUrl || appState.notion.oauthProxyUrl,
        onFocusApp: () => {
          openOrFocusHub();
        },
      });

      if (!oauthRes.ok || !oauthRes.accessToken) {
        return {
          ok: false,
          error: oauthRes.error || 'Notion OAuth sign-in did not complete.',
        };
      }

      appState.notion = {
        ...appState.notion,
        apiKey: oauthRes.accessToken,
        authMethod: 'oauth',
        workspaceName: oauthRes.workspaceName,
        oauthClientId: config?.clientId || appState.notion.oauthClientId,
        oauthProxyUrl: config?.proxyUrl || appState.notion.oauthProxyUrl,
        databaseId: '',
        databaseName: '',
      };
      persistState();
      configurePeriodicSync();
      broadcastState();

      const syncRes = await runNotionSync();
      return {
        ok: true,
        workspaceName: oauthRes.workspaceName,
        state: syncRes.state,
      };
    }
  );

  ipcMain.handle('notion:disconnect', () => {
    appState.notion = {
      ...appState.notion,
      apiKey: '',
      authMethod: undefined,
      workspaceName: undefined,
      botName: undefined,
      databaseId: '',
      databaseName: '',
      lastSyncStatus: 'idle',
      lastSyncMessage: 'Disconnected from Notion.',
    };
    persistState();
    configurePeriodicSync();
    broadcastState();
    return appState;
  });

  ipcMain.handle('notion:test', (_e, apiKey: string) => {
    return testNotionConnection(apiKey);
  });

  ipcMain.handle('notion:createDb', async (_e, apiKey: string, parentPageId: string) => {
    const res = await createStickyNotesDatabase(apiKey, parentPageId, appState.topics);
    if (res.ok && res.databaseId) {
      appState.notion = {
        ...appState.notion,
        apiKey: apiKey.trim(),
        databaseId: res.databaseId,
        databaseName: res.databaseName || 'Stick-It Sticky Notes',
      };
      persistState();
      configurePeriodicSync();
      broadcastState();
    }
    return res;
  });

  ipcMain.handle('notion:sync', () => {
    return runNotionSync();
  });
}

// Prevent multiple instances of Stick-It from spawning duplicate desktop sticky notes!
const gotSingleInstanceLock = app.requestSingleInstanceLock();

if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    openOrFocusHub();
  });

  app.whenReady().then(() => {
    const storeFile = getStorePath();
    const isFirstInstall = !fs.existsSync(storeFile) && !fs.existsSync(`${storeFile}.bak`);
    appState = loadInitialState();
    if (isFirstInstall) {
      persistState();
    }
    applyWindowsStartupSetting(!!appState.settings.launchAtStartup);
    registerIpcHandlers();
    setupTray();
    openOrFocusHub();
    syncFloatingWindowsWithState();
    syncQuickDockWithSetting();
    configurePeriodicSync();
    registerGlobalShortcuts();

    screen.on('display-metrics-changed', () => {
      repositionQuickDock();
      refreshWindowsTaskbarMetrics();
    });
    screen.on('display-added', () => {
      repositionQuickDock();
      refreshWindowsTaskbarMetrics();
    });
    screen.on('display-removed', () => {
      repositionQuickDock();
      refreshWindowsTaskbarMetrics();
    });

    powerMonitor.on('suspend', () => {
      stopDockTopmostKeepAlive();
    });
    powerMonitor.on('lock-screen', () => {
      stopDockTopmostKeepAlive();
    });
    const resumeDock = () => {
      if (quickDockWindow && !quickDockWindow.isDestroyed()) {
        quickDockWindow.setAlwaysOnTop(true, 'screen-saver', 1);
        quickDockWindow.moveTop();
        startDockTopmostKeepAlive();
      }
    };
    powerMonitor.on('resume', resumeDock);
    powerMonitor.on('unlock-screen', resumeDock);
  });
}

app.on('before-quit', () => {
  isQuitting = true;
});

app.on('will-quit', () => {
  globalShortcut.unregisterAll();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin' && isQuitting) {
    app.quit();
  }
});
