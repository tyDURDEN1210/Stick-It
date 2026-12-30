import React, { useEffect, useState } from 'react';
import {
  Download,
  HardDriveDownload,
  Keyboard,
  MousePointer2,
  Pin,
  RefreshCw,
  RotateCcw,
  Sliders,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import {
  CURSOR_STYLES,
  DEFAULT_APP_SETTINGS,
  DEFAULT_FONT_SIZE,
  FONT_STYLES,
  formatShortcutLabel,
  MAX_FONT_SIZE,
  MIN_FONT_SIZE,
  PAPER_TEXTURES,
  TAPE_STYLES,
} from '../constants/themes';
import { bridge } from '../services/bridge';
import {
  AppSettings,
  AppStateData,
  CursorStyleId,
  ShortcutRegistrationStatus,
  Topic,
  UpdateCheckResult,
} from '../types';

interface AppSettingsModalProps {
  settings: AppSettings;
  topics: Topic[];
  onClose: () => void;
  onStateChange: (next: AppStateData) => void;
}

const CursorPreviewIcon: React.FC<{ id: CursorStyleId }> = ({ id }) => {
  switch (id) {
    case 'pencil':
      return (
        <svg viewBox="0 0 32 32" className="w-6 h-6 shrink-0">
          <g stroke="#231b12" strokeWidth="1.55" strokeLinecap="round" strokeLinejoin="round">
            <path d="M23.5 3.2 L28.8 8.5 L26.1 11.2 L20.8 5.9 Z" fill="#f497a9" />
            <path d="M20.8 5.9 L26.1 11.2 L24.2 13.1 L18.9 7.8 Z" fill="#d6d3cd" />
            <path d="M18.9 7.8 L24.2 13.1 L11.4 25.9 L6.1 20.6 Z" fill="#f6c945" />
            <path d="M6.1 20.6 L11.4 25.9 L3.2 28.8 Z" fill="#f3d5a5" />
            <path d="M4.7 25.2 L6.8 27.3 L3.2 28.8 Z" fill="#231b12" />
          </g>
        </svg>
      );
    case 'fountain':
      return (
        <svg viewBox="0 0 32 32" className="w-6 h-6 shrink-0">
          <g stroke="#1c1917" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
            <path d="M24.2 3.2 L28.8 7.8 L17.6 19.0 L13.0 14.4 Z" fill="#57534e" />
            <path d="M13.0 14.4 L17.6 19.0 L11.8 26.2 L3.0 29.0 L5.8 20.2 Z" fill="#eab308" />
            <circle cx="10.3" cy="21.7" r="1.3" fill="#1c1917" />
          </g>
        </svg>
      );
    case 'marker':
      return (
        <svg viewBox="0 0 32 32" className="w-6 h-6 shrink-0">
          <g stroke="#221c18" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
            <path d="M22.5 3.5 L28.5 9.5 L13.5 24.5 L7.5 18.5 Z" fill="#faf7f2" />
            <path d="M19.5 6.5 L25.5 12.5 L16.5 21.5 L10.5 15.5 Z" fill="#fb923c" />
            <path d="M5.5 22.5 L9.5 26.5 L3.2 28.5 L3.8 24.5 Z" fill="#f97316" />
          </g>
        </svg>
      );
    case 'inkdot':
      return (
        <svg viewBox="0 0 24 24" className="w-6 h-6 shrink-0">
          <circle cx="12" cy="12" r="7.5" fill="rgba(255,248,220,0.25)" stroke="#f5f5f4" strokeWidth="1.5" />
          <circle cx="12" cy="12" r="2.3" fill="#fcd34d" />
        </svg>
      );
    case 'system':
    default:
      return <MousePointer2 className="w-5 h-5 text-stone-300 shrink-0" />;
  }
};

interface ToggleRowProps {
  title: string;
  description: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}

const ToggleRow: React.FC<ToggleRowProps> = ({ title, description, checked, onChange }) => (
  <label className="flex items-center justify-between gap-4 rounded-xl bg-white/[0.04] hover:bg-white/[0.06] border border-white/10 px-3.5 py-2.5 cursor-pointer transition-colors">
    <div className="min-w-0">
      <div className="text-xs font-medium text-stone-100">{title}</div>
      <div className="text-[11px] text-stone-400 leading-snug">{description}</div>
    </div>
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={(e) => {
        e.preventDefault();
        onChange(!checked);
      }}
      className={`relative w-9 h-5 rounded-full transition-colors shrink-0 cursor-pointer ${
        checked ? 'bg-amber-400' : 'bg-white/15'
      }`}
    >
      <span
        className={`absolute top-0.5 left-0.5 w-4 h-4 rounded-full bg-stone-950 shadow transition-transform ${
          checked ? 'translate-x-4' : 'translate-x-0'
        }`}
      />
    </button>
  </label>
);

function keyEventToAccelerator(e: React.KeyboardEvent): string | null {
  const code = e.code;
  const ignoreCodes = new Set([
    'ControlLeft',
    'ControlRight',
    'ShiftLeft',
    'ShiftRight',
    'AltLeft',
    'AltRight',
    'MetaLeft',
    'MetaRight',
  ]);
  if (ignoreCodes.has(code)) return null;

  let keyName: string | null = null;
  if (/^Key[A-Z]$/.test(code)) {
    keyName = code.slice(3);
  } else if (/^Digit[0-9]$/.test(code)) {
    keyName = code.slice(5);
  } else if (/^F([1-9]|1[0-2])$/.test(code)) {
    keyName = code;
  } else if (code === 'Space') {
    keyName = 'Space';
  } else if (code === 'ArrowUp') {
    keyName = 'Up';
  } else if (code === 'ArrowDown') {
    keyName = 'Down';
  } else if (code === 'ArrowLeft') {
    keyName = 'Left';
  } else if (code === 'ArrowRight') {
    keyName = 'Right';
  } else {
    const map: Record<string, string> = {
      Minus: '-',
      Equal: '=',
      BracketLeft: '[',
      BracketRight: ']',
      Backslash: '\\',
      Semicolon: ';',
      Quote: "'",
      Backquote: '`',
      Comma: ',',
      Period: '.',
      Slash: '/',
      Tab: 'Tab',
      Enter: 'Enter',
      Backspace: 'Backspace',
      Insert: 'Insert',
      Delete: 'Delete',
      Home: 'Home',
      End: 'End',
      PageUp: 'PageUp',
      PageDown: 'PageDown',
    };
    keyName = map[code] || null;
  }

  if (!keyName) return null;

  const mods: string[] = [];
  if (e.ctrlKey || e.metaKey) mods.push('CommandOrControl');
  if (e.altKey) mods.push('Alt');
  if (e.shiftKey) mods.push('Shift');

  const isFunctionKey = /^F([1-9]|1[0-2])$/.test(keyName);
  if (mods.length === 0 && !isFunctionKey) {
    return null;
  }

  return [...mods, keyName].join('+');
}

interface HotkeyRecorderRowProps {
  title: string;
  description: string;
  value: string;
  defaultValue: string;
  otherValue: string;
  status?: { accelerator: string; ok: boolean; error?: string };
  recording: boolean;
  onStartRecord: () => void;
  onStopRecord: () => void;
  onSave: (nextAccelerator: string) => void;
}

const HotkeyRecorderRow: React.FC<HotkeyRecorderRowProps> = ({
  title,
  description,
  value,
  defaultValue,
  otherValue,
  status,
  recording,
  onStartRecord,
  onStopRecord,
  onSave,
}) => {
  const [hint, setHint] = useState<string | null>(null);

  useEffect(() => {
    if (!recording) {
      setHint(null);
    }
  }, [recording]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (!recording) return;
    e.preventDefault();
    e.stopPropagation();

    if (e.key === 'Escape') {
      onStopRecord();
      return;
    }

    const accel = keyEventToAccelerator(e);
    if (!accel) {
      setHint('Hold Ctrl, Alt, or Shift + a key (or press F1–F12). Esc to cancel.');
      return;
    }
    if (otherValue && accel.toLowerCase() === otherValue.toLowerCase()) {
      setHint('Already assigned to the other hotkey. Pick a different combo.');
      return;
    }
    setHint(null);
    onSave(accel);
    onStopRecord();
  };

  const hasConflict = !!value && status && status.accelerator === value && !status.ok;

  return (
    <div className="rounded-xl bg-white/[0.04] border border-white/10 px-3.5 py-2.5 space-y-1.5">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="text-xs font-medium text-stone-100">{title}</span>
            {value && !recording && (
              <span
                className={`text-[9.5px] px-1.5 py-0.5 rounded-full font-medium ${
                  hasConflict
                    ? 'bg-rose-500/20 text-rose-300 border border-rose-400/30'
                    : 'bg-emerald-500/15 text-emerald-300 border border-emerald-400/25'
                }`}
              >
                {hasConflict ? 'Conflict' : 'Active'}
              </span>
            )}
          </div>
          <div className="text-[11px] text-stone-400 leading-snug">{description}</div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            tabIndex={0}
            onClick={() => (recording ? onStopRecord() : onStartRecord())}
            onKeyDown={handleKeyDown}
            onBlur={() => {
              if (recording) onStopRecord();
            }}
            className={`px-2.5 py-1 rounded-lg font-mono text-[11px] border transition-all cursor-pointer min-w-[96px] text-center ${
              recording
                ? 'bg-amber-400/20 border-amber-300 text-amber-100 ring-2 ring-amber-300/35'
                : 'bg-stone-950 border-white/15 hover:border-amber-300/50 text-stone-100'
            }`}
          >
            {recording ? 'Press keys…' : formatShortcutLabel(value)}
          </button>

          {value !== defaultValue && (
            <button
              type="button"
              title={`Reset to ${formatShortcutLabel(defaultValue)}`}
              onClick={() => {
                onStopRecord();
                onSave(defaultValue);
              }}
              className="p-1.5 rounded-lg bg-white/5 hover:bg-white/15 text-stone-400 hover:text-stone-100 cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
            </button>
          )}

          {value && (
            <button
              type="button"
              title="Disable hotkey"
              onClick={() => {
                onStopRecord();
                onSave('');
              }}
              className="p-1.5 rounded-lg bg-white/5 hover:bg-rose-500/20 text-stone-400 hover:text-rose-200 cursor-pointer"
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </div>
      </div>

      {hint && <div className="text-[10.5px] text-amber-200/90">{hint}</div>}
      {!hint && hasConflict && status?.error && (
        <div className="text-[10.5px] text-rose-300">{status.error}</div>
      )}
    </div>
  );
};

export const AppSettingsModal: React.FC<AppSettingsModalProps> = ({
  settings,
  topics,
  onClose,
  onStateChange,
}) => {
  const s = { ...DEFAULT_APP_SETTINGS, ...settings };
  const [backupMsg, setBackupMsg] = useState<string | null>(null);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [updateInfo, setUpdateInfo] = useState<UpdateCheckResult | null>(null);
  const [recordingField, setRecordingField] = useState<'newNote' | 'openHub' | null>(null);
  const [shortcutStatus, setShortcutStatus] = useState<ShortcutRegistrationStatus | null>(null);

  useEffect(() => {
    bridge.getShortcutStatus().then(setShortcutStatus).catch(() => {});
  }, []);

  useEffect(() => {
    bridge.setShortcutsPaused(recordingField !== null).catch(() => {});
    if (recordingField === null) {
      bridge.getShortcutStatus().then(setShortcutStatus).catch(() => {});
    }
  }, [recordingField]);

  useEffect(() => {
    return () => {
      bridge.setShortcutsPaused(false).catch(() => {});
    };
  }, []);

  const updateSetting = async (patch: Partial<AppSettings>) => {
    const next = await bridge.saveAppSettings(patch);
    onStateChange(next);
    if (patch.newNoteShortcut !== undefined || patch.openHubShortcut !== undefined) {
      const status = await bridge.getShortcutStatus();
      setShortcutStatus(status);
    }
  };

  const handleExportBackup = async () => {
    const res = await bridge.exportBackup();
    if (res.ok && res.filePath) {
      setBackupMsg(`✓ Backup saved to ${res.filePath}`);
    } else if (res.error && res.error !== 'Cancelled') {
      setBackupMsg(`Could not export: ${res.error}`);
    }
  };

  const handleImportBackup = async () => {
    const res = await bridge.importBackup();
    if (res.ok && res.state) {
      onStateChange(res.state);
      setBackupMsg('✓ Backup restored! All sticky notes and categories updated.');
    } else if (res.error && res.error !== 'Cancelled') {
      setBackupMsg(`Could not import: ${res.error}`);
    }
  };

  const handleCheckUpdates = async () => {
    setCheckingUpdate(true);
    const res = await bridge.checkForUpdates();
    setCheckingUpdate(false);
    setUpdateInfo(res);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-sm p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl rounded-2xl bg-stone-900 text-stone-100 border border-white/15 shadow-2xl overflow-hidden flex flex-col max-h-[85vh]"
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between bg-stone-950/55 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-amber-400/15 border border-amber-300/25 flex items-center justify-center text-amber-300">
              <Sliders className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold">Preferences & Customization</h2>
              <p className="text-xs text-stone-400">
                Cursor aesthetics, desktop pinning behavior, and sticky note defaults
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-white/10 text-stone-400 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="p-5 space-y-6 overflow-y-auto note-scroll text-xs">
          {/* 1. Quick Launch, Taskbar Dock & Global Hotkeys */}
          <section className="space-y-2.5">
            <div className="flex items-center gap-1.5 text-[11px] uppercase tracking-wider text-amber-300/90 font-semibold">
              <Keyboard className="w-3.5 h-3.5" />
              <span>Quick Launch &amp; Hotkeys</span>
            </div>

            <div className="space-y-2">
              <ToggleRow
                title="Pin Quick-Dock on right side of taskbar"
                description="Hover the corner Stick-It dot to spawn color dots for every category plus a + button for new categories"
                checked={!!s.quickDockEnabled}
                onChange={(val) => updateSetting({ quickDockEnabled: val })}
              />

              <HotkeyRecorderRow
                title="New Floating Note Hotkey"
                description="Instantly opens a new sticky note on top from anywhere on Windows"
                value={s.newNoteShortcut ?? DEFAULT_APP_SETTINGS.newNoteShortcut}
                defaultValue={DEFAULT_APP_SETTINGS.newNoteShortcut}
                otherValue={s.openHubShortcut ?? ''}
                status={shortcutStatus?.newNote}
                recording={recordingField === 'newNote'}
                onStartRecord={() => setRecordingField('newNote')}
                onStopRecord={() => setRecordingField(null)}
                onSave={(accel) => updateSetting({ newNoteShortcut: accel })}
              />

              <HotkeyRecorderRow
                title="Open Corkboard Hub Hotkey"
                description="Brings the main Stick-It board to the front from any app"
                value={s.openHubShortcut ?? DEFAULT_APP_SETTINGS.openHubShortcut}
                defaultValue={DEFAULT_APP_SETTINGS.openHubShortcut}
                otherValue={s.newNoteShortcut ?? ''}
                status={shortcutStatus?.openHub}
                recording={recordingField === 'openHub'}
                onStartRecord={() => setRecordingField('openHub')}
                onStopRecord={() => setRecordingField(null)}
                onSave={(accel) => updateSetting({ openHubShortcut: accel })}
              />

              <div className="flex items-center justify-between gap-4 rounded-xl bg-white/[0.04] border border-white/10 px-3.5 py-2.5">
                <div className="min-w-0">
                  <div className="text-xs font-medium text-stone-100">Hotkey Default Category</div>
                  <div className="text-[11px] text-stone-400">
                    Which color/category opens when you press your new note hotkey
                  </div>
                </div>
                <select
                  value={s.hotkeyTopicId || ''}
                  onChange={(e) => updateSetting({ hotkeyTopicId: e.target.value })}
                  className="rounded-lg bg-stone-950 border border-white/15 px-2.5 py-1.5 text-xs text-stone-100 max-w-[180px] cursor-pointer"
                >
                  <option value="">Last Used Category</option>
                  {topics.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.emoji} {t.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </section>

          {/* 2. Hand-Drawn Cursor Design */}
          <section className="space-y-2.5">
            <div className="flex items-center gap-1.5 text-[11px] uppercase tracking-wider text-amber-300/90 font-semibold">
              <Sparkles className="w-3.5 h-3.5" />
              <span>Cursor Design</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {CURSOR_STYLES.map((cs) => {
                const active = s.cursorStyle === cs.id;
                return (
                  <button
                    key={cs.id}
                    type="button"
                    onClick={() => updateSetting({ cursorStyle: cs.id })}
                    className={`flex items-center gap-3 p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                      active
                        ? 'bg-amber-400/15 border-amber-300/50 text-amber-100 shadow-sm'
                        : 'bg-white/[0.03] border-white/10 hover:bg-white/[0.07] text-stone-200'
                    }`}
                  >
                    <div className="w-9 h-9 rounded-lg bg-white/10 flex items-center justify-center shrink-0">
                      <CursorPreviewIcon id={cs.id} />
                    </div>
                    <div className="min-w-0">
                      <div className="font-semibold text-xs truncate">{cs.label}</div>
                      <div className="text-[10.5px] text-stone-400 truncate">{cs.description}</div>
                    </div>
                  </button>
                );
              })}
            </div>

            {s.cursorStyle !== 'system' && (
              <ToggleRow
                title="Use custom cursor inside the Corkboard Hub too"
                description="Turn off if you only want the pencil cursor when hovering over sticky notes"
                checked={s.cursorInHub}
                onChange={(val) => updateSetting({ cursorInHub: val })}
              />
            )}
          </section>

          {/* 2. Pinning & Window Behavior */}
          <section className="space-y-2.5">
            <div className="flex items-center gap-1.5 text-[11px] uppercase tracking-wider text-amber-300/90 font-semibold">
              <Pin className="w-3.5 h-3.5" />
              <span>Desktop Pinning & Behavior</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => updateSetting({ pinMode: 'always' })}
                className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                  s.pinMode === 'always'
                    ? 'bg-amber-400/15 border-amber-300/50 text-amber-100'
                    : 'bg-white/[0.03] border-white/10 hover:bg-white/[0.07] text-stone-300'
                }`}
              >
                <div className="font-semibold text-xs mb-0.5">📌 Always Pinned on Top</div>
                <div className="text-[11px] text-stone-400 leading-snug">
                  Notes stay above all Windows apps and never hide when clicking elsewhere.
                </div>
              </button>

              <button
                type="button"
                onClick={() => updateSetting({ pinMode: 'on-demand' })}
                className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                  s.pinMode === 'on-demand'
                    ? 'bg-amber-400/15 border-amber-300/50 text-amber-100'
                    : 'bg-white/[0.03] border-white/10 hover:bg-white/[0.07] text-stone-300'
                }`}
              >
                <div className="font-semibold text-xs mb-0.5">🪟 Only When Asked</div>
                <div className="text-[11px] text-stone-400 leading-snug">
                  Notes sit behind active apps like normal windows unless you click Lock (🔒) on a note.
                </div>
              </button>
            </div>

            <div className="space-y-2">
              <ToggleRow
                title="Launch Stick-It automatically when Windows starts"
                description="Re-opens your pinned sticky notes automatically whenever you sign into Windows"
                checked={!!s.launchAtStartup}
                onChange={(val) => updateSetting({ launchAtStartup: val })}
              />
              <ToggleRow
                title="Keep desktop sticky notes open when closing Hub"
                description="Closing the Corkboard Hub leaves your pinned notes on screen (manageable from System Tray)"
                checked={s.keepNotesOnHubClose}
                onChange={(val) => updateSetting({ keepNotesOnHubClose: val })}
              />
              <ToggleRow
                title="Pop new notes onto desktop automatically"
                description="When off, new notes stay on the Corkboard until you click Pin"
                checked={s.newNotesFloatByDefault}
                onChange={(val) => updateSetting({ newNotesFloatByDefault: val })}
              />
              <ToggleRow
                title="Double-click empty note header to roll up"
                description="Keep off to prevent accidental collapse; use the ^ chevron button to roll notes up"
                checked={s.doubleClickHeaderRollUp}
                onChange={(val) => updateSetting({ doubleClickHeaderRollUp: val })}
              />
              <ToggleRow
                title="Organic Corkboard card tilt"
                description="Subtle ±1.5° natural paper tilt on the Corkboard Grid"
                checked={s.corkboardTilt}
                onChange={(val) => updateSetting({ corkboardTilt: val })}
              />
            </div>
          </section>

          {/* 3. Default Aesthetics for New Sticky Notes */}
          <section className="space-y-3">
            <div className="text-[11px] uppercase tracking-wider text-amber-300/90 font-semibold">
              New Note Defaults
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div className="space-y-1">
                <label className="text-[11px] text-stone-400">Default Font</label>
                <select
                  value={s.defaultFont}
                  onChange={(e) =>
                    updateSetting({ defaultFont: e.target.value as AppSettings['defaultFont'] })
                  }
                  className="w-full rounded-lg bg-stone-950 border border-white/15 px-2.5 py-1.5 text-xs text-stone-100"
                >
                  {FONT_STYLES.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-[11px] text-stone-400">Default Tape / Pin</label>
                <select
                  value={s.defaultTape}
                  onChange={(e) =>
                    updateSetting({ defaultTape: e.target.value as AppSettings['defaultTape'] })
                  }
                  className="w-full rounded-lg bg-stone-950 border border-white/15 px-2.5 py-1.5 text-xs text-stone-100"
                >
                  {TAPE_STYLES.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-[11px] text-stone-400">Default Paper Surface</label>
                <select
                  value={s.defaultTexture}
                  onChange={(e) =>
                    updateSetting({
                      defaultTexture: e.target.value as AppSettings['defaultTexture'],
                    })
                  }
                  className="w-full rounded-lg bg-stone-950 border border-white/15 px-2.5 py-1.5 text-xs text-stone-100"
                >
                  {PAPER_TEXTURES.map((pt) => (
                    <option key={pt.id} value={pt.id}>
                      {pt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div className="rounded-xl bg-white/[0.04] border border-white/10 px-3.5 py-2.5">
                <div className="flex items-center justify-between text-xs mb-1">
                  <span className="text-stone-200 font-medium">Default Font Size</span>
                  <span className="font-mono text-stone-300">
                    {s.defaultFontSize || DEFAULT_FONT_SIZE}px
                  </span>
                </div>
                <input
                  type="range"
                  min={MIN_FONT_SIZE}
                  max={MAX_FONT_SIZE}
                  step={1}
                  value={s.defaultFontSize || DEFAULT_FONT_SIZE}
                  onChange={(e) => updateSetting({ defaultFontSize: Number(e.target.value) })}
                  className="w-full accent-amber-400 cursor-pointer"
                />
              </div>

              <div className="rounded-xl bg-white/[0.04] border border-white/10 px-3.5 py-2.5">
                <div className="flex items-center justify-between text-xs mb-1">
                  <span className="text-stone-200 font-medium">Default Note Opacity</span>
                  <span className="font-mono text-stone-300">
                    {Math.round((s.defaultOpacity || 1) * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={50}
                  max={100}
                  value={Math.round((s.defaultOpacity || 1) * 100)}
                  onChange={(e) => updateSetting({ defaultOpacity: Number(e.target.value) / 100 })}
                  className="w-full accent-amber-400 cursor-pointer"
                />
              </div>
            </div>
          </section>

          {/* 4. Local Data Backup & Software Updates */}
          <section className="space-y-2.5">
            <div className="flex items-center gap-1.5 text-[11px] uppercase tracking-wider text-amber-300/90 font-semibold">
              <HardDriveDownload className="w-3.5 h-3.5" />
              <span>Backups & App Updates</span>
            </div>

            <div className="rounded-xl bg-white/[0.04] border border-white/10 p-3.5 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-medium text-stone-100">Local Notes Backup</div>
                  <div className="text-[11px] text-stone-400">
                    Auto-saved with crash-safe recovery (.bak). Export or restore anytime.
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleExportBackup}
                    className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 border border-white/10 text-xs text-stone-100 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5 text-amber-300" />
                    <span>Export</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleImportBackup}
                    className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 border border-white/10 text-xs text-stone-100 cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5 text-stone-300" />
                    <span>Restore</span>
                  </button>
                </div>
              </div>

              {backupMsg && (
                <div className="text-[11px] text-emerald-300 bg-emerald-500/10 border border-emerald-400/25 rounded-lg px-2.5 py-1.5">
                  {backupMsg}
                </div>
              )}

              <div className="pt-2 border-t border-white/10 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-medium text-stone-100">
                    Software Version{' '}
                    <span className="font-mono text-stone-400">
                      v{updateInfo?.currentVersion || '1.2.0'}
                    </span>
                  </div>
                  <div className="text-[11px] text-stone-400">
                    {updateInfo
                      ? updateInfo.available
                        ? `New version v${updateInfo.latestVersion} is ready to download!`
                        : 'You are on the latest release.'
                      : 'Check GitHub Releases for new Stick-It updates'}
                  </div>
                </div>

                {updateInfo?.available && updateInfo.downloadUrl ? (
                  <button
                    type="button"
                    onClick={() => bridge.openExternal(updateInfo.downloadUrl!)}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-300 hover:bg-amber-200 text-stone-950 font-semibold text-xs cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download v{updateInfo.latestVersion}</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={checkingUpdate}
                    onClick={handleCheckUpdates}
                    className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 border border-white/10 text-xs text-stone-200 cursor-pointer disabled:opacity-50"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${checkingUpdate ? 'animate-spin' : ''}`} />
                    <span>{checkingUpdate ? 'Checking...' : 'Check for Updates'}</span>
                  </button>
                )}
              </div>
            </div>
          </section>
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-white/10 bg-stone-950/60 flex items-center justify-end shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-lg bg-amber-300 hover:bg-amber-200 text-stone-950 font-semibold text-xs cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
