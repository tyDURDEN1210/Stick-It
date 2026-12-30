import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowUpCircle,
  Columns3,
  ExternalLink,
  LayoutGrid,
  Minus,
  Pencil,
  Pin,
  Plus,
  RefreshCw,
  Search,
  Sliders,
  Sparkles,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import {
  DEFAULT_APP_SETTINGS,
  DEFAULT_COLOR_SPECS,
  formatShortcutLabel,
  resolvePalette,
} from '../constants/themes';
import { bridge } from '../services/bridge';
import {
  AppStateData,
  CustomColorSpec,
  NoteColorId,
  StickyNote,
  Topic,
  UpdateCheckResult,
} from '../types';
import { AppSettingsModal } from './AppSettingsModal';
import { NotionSyncModal } from './NotionSyncModal';
import { StickyNoteCard } from './StickyNoteCard';

interface HubBoardProps {
  state: AppStateData;
  onStateChange: (next: AppStateData) => void;
}

const TOPIC_EMOJIS = ['💼', '💡', '📚', '🌿', '🔥', '☕', '🎯', '🎨', '🧪', '🚀', '🧠', '🎵'];

export const HubBoard: React.FC<HubBoardProps> = ({ state, onStateChange }) => {
  const [selectedFilter, setSelectedFilter] = useState<'all' | 'pinned' | 'trash' | string>('all');
  const [viewMode, setViewMode] = useState<'corkboard' | 'kanban'>('corkboard');
  const [searchQuery, setSearchQuery] = useState('');
  const [notionModalOpen, setNotionModalOpen] = useState(false);
  const [appSettingsOpen, setAppSettingsOpen] = useState(false);
  const [syncingNow, setSyncingNow] = useState(false);
  const [updateBanner, setUpdateBanner] = useState<UpdateCheckResult | null>(null);

  useEffect(() => {
    bridge
      .checkForUpdates()
      .then((res) => {
        if (res.available) setUpdateBanner(res);
      })
      .catch(() => {});
  }, []);

  const [addingTopic, setAddingTopic] = useState(false);
  const [editingTopicId, setEditingTopicId] = useState<string | null>(null);
  const [newTopicName, setNewTopicName] = useState('');
  const [newTopicEmoji, setNewTopicEmoji] = useState('📚');
  const [newTopicColor, setNewTopicColor] = useState<NoteColorId>('sky');

  const settings = { ...DEFAULT_APP_SETTINGS, ...(state.settings || {}) };
  const noteCursorClass =
    settings.cursorStyle !== 'system' ? `cursor-theme-${settings.cursorStyle}` : '';
  const hubCursorClass = settings.cursorInHub ? noteCursorClass : '';

  const activeNotes = useMemo(
    () => state.notes.filter((n) => !n.archived),
    [state.notes]
  );
  const trashedNotes = useMemo(
    () => state.notes.filter((n) => n.archived),
    [state.notes]
  );
  const pinnedNotes = useMemo(
    () => activeNotes.filter((n) => n.isPinnedToDesktop),
    [activeNotes]
  );

  const filteredNotes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return state.notes.filter((n) => {
      if (selectedFilter === 'trash') {
        if (!n.archived) return false;
      } else {
        if (n.archived) return false;
        if (selectedFilter === 'pinned' && !n.isPinnedToDesktop) return false;
        if (
          selectedFilter !== 'all' &&
          selectedFilter !== 'pinned' &&
          n.topicId !== selectedFilter
        ) {
          return false;
        }
      }

      if (!q) return true;
      const inTitle = (n.title || '').toLowerCase().includes(q);
      const inBlocks = n.blocks.some(
        (b) =>
          (b.content || '').toLowerCase().includes(q) ||
          (b.details || '').toLowerCase().includes(q)
      );
      return inTitle || inBlocks;
    });
  }, [state.notes, selectedFilter, searchQuery]);

  const handleCreateNote = async (topicId?: string, floatOnDesktop?: boolean) => {
    const chosenTopicId =
      topicId ||
      (selectedFilter !== 'all' && selectedFilter !== 'pinned' && selectedFilter !== 'trash'
        ? selectedFilter
        : state.topics[0]?.id);
    const topic = state.topics.find((t) => t.id === chosenTopicId) || state.topics[0];
    await bridge.createNote(
      {
        topicId: topic.id,
        color: topic.color,
      },
      floatOnDesktop
    );
    const refreshed = await bridge.getState();
    onStateChange(refreshed);
  };

  const colorList = state.colors && state.colors.length > 0 ? state.colors : DEFAULT_COLOR_SPECS;

  const handleColorsChange = async (nextColors: CustomColorSpec[]) => {
    const next = await bridge.saveColors(nextColors);
    onStateChange(next);
  };

  const handleApplyColor = async (noteId: string, colorId: string, topicId?: string) => {
    const next = await bridge.applyNoteColor(noteId, colorId, topicId);
    onStateChange(next);
  };

  const handleUpdateNote = async (updated: StickyNote) => {
    const next = await bridge.saveNote(updated);
    onStateChange(next);
  };

  const handleDeleteNote = async (noteId: string, permanent = false) => {
    const next = await bridge.deleteNote(noteId, permanent);
    onStateChange(next);
  };

  const handleTogglePin = async (noteId: string) => {
    const next = await bridge.togglePinDesktop(noteId);
    onStateChange(next);
  };

  const handleCreateTopic = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTopicName.trim()) return;

    if (editingTopicId) {
      const updatedTopics = state.topics.map((t) =>
        t.id === editingTopicId
          ? { ...t, name: newTopicName.trim(), emoji: newTopicEmoji, color: newTopicColor }
          : t
      );
      const next = await bridge.saveTopics(updatedTopics);
      onStateChange(next);
      setEditingTopicId(null);
      setNewTopicName('');
      setAddingTopic(false);
      return;
    }

    const created: Topic = {
      id: `topic-${Date.now()}`,
      name: newTopicName.trim(),
      emoji: newTopicEmoji,
      color: newTopicColor,
    };
    const next = await bridge.saveTopics([...state.topics, created]);
    onStateChange(next);
    setNewTopicName('');
    setAddingTopic(false);
    setSelectedFilter(created.id);
  };

  const handleQuickNotionSync = async () => {
    if (!state.notion.apiKey || !state.notion.databaseId) {
      setNotionModalOpen(true);
      return;
    }
    setSyncingNow(true);
    const res = await bridge.syncWithNotion();
    setSyncingNow(false);
    onStateChange(res.state);
  };

  const isLightDesk = state.hubTheme === 'minimal';
  const surfaceClass =
    state.hubTheme === 'corkboard'
      ? 'corkboard-surface'
      : state.hubTheme === 'darkdesk'
        ? 'darkdesk-surface'
        : 'minimal-surface';

  const notionConnected = !!(state.notion.apiKey && state.notion.databaseId);

  return (
    <div
      className={`w-full h-screen flex flex-col overflow-hidden ${surfaceClass} ${hubCursorClass}`}
      style={{ fontFamily: "'Inter', system-ui, sans-serif" }}
    >
      {/* Custom Windows Titlebar */}
      <header className="app-drag h-12 px-4 flex items-center justify-between bg-stone-950/85 text-stone-100 border-b border-white/10 backdrop-blur-md shrink-0">
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2">
            <span className="w-5 h-5 rounded-[4px] bg-amber-300 text-stone-950 flex items-center justify-center text-xs font-black shadow-sm -rotate-3">
              🗒
            </span>
            <span className="font-semibold text-sm tracking-tight text-amber-50">Stick-It</span>
            <span className="hidden sm:inline-block text-[11px] px-2 py-0.5 rounded-full bg-white/10 text-amber-200/90">
              Sticky Notes + Notion
            </span>
          </div>
        </div>

        {/* Center Search Bar */}
        <div className="app-no-drag flex-1 max-w-md mx-4">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search notes, checklists, topics..."
              className="w-full rounded-lg bg-white/10 hover:bg-white/[0.13] focus:bg-stone-900 border border-white/10 focus:border-amber-400/60 pl-8 pr-3 py-1.5 text-xs text-stone-100 placeholder:text-stone-400 focus:outline-none transition-colors"
            />
          </div>
        </div>

        {/* Right Header Actions & Window Controls */}
        <div className="app-no-drag flex items-center gap-2">
          {updateBanner?.available && updateBanner.downloadUrl && (
            <button
              type="button"
              onClick={() => bridge.openExternal(updateBanner.downloadUrl!)}
              title={`Download Stick-It v${updateBanner.latestVersion}`}
              className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-300 hover:bg-amber-200 text-stone-950 font-semibold text-xs shadow-sm cursor-pointer"
            >
              <ArrowUpCircle className="w-3.5 h-3.5" />
              <span>Update v{updateBanner.latestVersion}</span>
            </button>
          )}

          {/* Two-Way Notion Sync Pill */}
          <button
            type="button"
            onClick={handleQuickNotionSync}
            title={
              notionConnected
                ? 'Click to Sync Now with Notion'
                : 'Connect Two-Way Notion Sync'
            }
            className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
              notionConnected
                ? 'bg-emerald-500/15 border-emerald-400/30 text-emerald-200 hover:bg-emerald-500/25'
                : 'bg-white/10 border-white/10 text-stone-200 hover:bg-white/15'
            }`}
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${
                syncingNow || state.notion.lastSyncStatus === 'syncing' ? 'animate-spin' : ''
              }`}
            />
            <span>{notionConnected ? 'Sync Notion' : 'Notion'}</span>
          </button>

          {notionConnected && (
            <button
              type="button"
              onClick={() => setNotionModalOpen(true)}
              title="Configure Notion Sync Database"
              className="px-2 py-1 rounded-lg bg-white/5 hover:bg-white/10 text-[11px] text-stone-300 border border-white/10 cursor-pointer"
            >
              DB
            </button>
          )}

          {/* App Settings & Customization Button */}
          <button
            type="button"
            onClick={() => setAppSettingsOpen(true)}
            title="App Preferences: Cursor Design, Pin Behavior & Note Defaults"
            className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/15 text-xs text-amber-100 border border-white/10 cursor-pointer"
          >
            <Sliders className="w-3.5 h-3.5 text-amber-300" />
            <span>Settings</span>
          </button>

          {/* Desk Surface Theme Switcher */}
          <div className="hidden md:flex items-center bg-white/10 rounded-lg p-0.5 border border-white/10 text-[11px]">
            {(
              [
                { id: 'corkboard', label: 'Cork' },
                { id: 'darkdesk', label: 'Dark' },
                { id: 'minimal', label: 'Paper' },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={async () => {
                  const next = await bridge.setHubTheme(t.id);
                  onStateChange(next);
                }}
                className={`px-2 py-0.5 rounded-md transition-colors cursor-pointer ${
                  state.hubTheme === t.id
                    ? 'bg-amber-300 text-stone-950 font-semibold'
                    : 'text-stone-300 hover:text-white'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {bridge.isElectron && (
            <div className="flex items-center ml-1.5 pl-2 border-l border-white/10">
              <button
                type="button"
                onClick={() => bridge.minimizeHub()}
                className="p-1.5 rounded hover:bg-white/10 text-stone-300 cursor-pointer"
              >
                <Minus className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => bridge.maximizeHub()}
                className="p-1.5 rounded hover:bg-white/10 text-stone-300 cursor-pointer"
              >
                <Square className="w-3 h-3" />
              </button>
              <button
                type="button"
                onClick={() => bridge.closeWindow()}
                title="Close Hub"
                className="p-1.5 rounded hover:bg-rose-500/80 text-stone-300 hover:text-white cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>
      </header>

      {/* Main Split Workspace */}
      <div className="flex-1 flex min-h-0">
        {/* Sidebar: Color-Coded Topics & Views */}
        <aside className="w-60 bg-stone-950/80 text-stone-200 border-r border-white/10 backdrop-blur-md flex flex-col justify-between p-3 shrink-0 overflow-y-auto note-scroll">
          <div className="space-y-4">
            {/* Primary Tear-Off CTA */}
            <div className="space-y-1.5">
              <button
                type="button"
                onClick={() => handleCreateNote(undefined, true)}
                className="w-full py-2 px-3 rounded-xl bg-amber-300 hover:bg-amber-200 text-stone-950 font-semibold text-xs flex items-center justify-center gap-1.5 shadow-md transition-colors cursor-pointer"
              >
                <Plus className="w-4 h-4 stroke-[2.5]" />
                <span>New Desktop Sticky Note</span>
              </button>
              <button
                type="button"
                onClick={() => handleCreateNote(undefined, false)}
                className="w-full py-1.5 px-3 rounded-lg bg-white/[0.07] hover:bg-white/12 text-stone-200 text-[11.5px] flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add to Board Only</span>
              </button>
            </div>

            {/* Quick Filters */}
            <div className="space-y-0.5 text-xs">
              <button
                type="button"
                onClick={() => setSelectedFilter('all')}
                className={`w-full px-2.5 py-1.5 rounded-lg flex items-center justify-between transition-colors cursor-pointer ${
                  selectedFilter === 'all'
                    ? 'bg-white/15 text-white font-medium'
                    : 'hover:bg-white/8 text-stone-300'
                }`}
              >
                <span>🗂️ All Sticky Notes</span>
                <span className="text-[11px] opacity-70">{activeNotes.length}</span>
              </button>

              <button
                type="button"
                onClick={() => setSelectedFilter('pinned')}
                className={`w-full px-2.5 py-1.5 rounded-lg flex items-center justify-between transition-colors cursor-pointer ${
                  selectedFilter === 'pinned'
                    ? 'bg-amber-400/20 text-amber-200 font-medium'
                    : 'hover:bg-white/8 text-stone-300'
                }`}
              >
                <span className="flex items-center gap-1.5">
                  <Pin className="w-3.5 h-3.5 text-amber-300" />
                  <span>Pinned on Screen</span>
                </span>
                <span className="text-[11px] px-1.5 rounded-full bg-amber-400/20 text-amber-200">
                  {pinnedNotes.length}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setSelectedFilter('trash')}
                className={`w-full px-2.5 py-1.5 rounded-lg flex items-center justify-between transition-colors cursor-pointer ${
                  selectedFilter === 'trash'
                    ? 'bg-white/15 text-white font-medium'
                    : 'hover:bg-white/8 text-stone-400'
                }`}
              >
                <span className="flex items-center gap-1.5">
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Trash</span>
                </span>
                <span className="text-[11px] opacity-70">{trashedNotes.length}</span>
              </button>
            </div>

            {/* Color-Coded Topics / Subject Notebooks */}
            <div>
              <div className="px-2 mb-1.5 flex items-center justify-between">
                <span className="text-[10.5px] uppercase tracking-wider text-stone-400 font-semibold">
                  Categories / Notebooks
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setEditingTopicId(null);
                    setNewTopicName('');
                    setNewTopicEmoji('📚');
                    setNewTopicColor('sky');
                    setAddingTopic((v) => !v);
                  }}
                  title="Create a new category / Notion notebook (e.g. CN)"
                  className="p-0.5 rounded hover:bg-white/10 text-stone-300 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>

              {addingTopic && (
                <form
                  onSubmit={handleCreateTopic}
                  className="mb-2.5 p-2.5 rounded-xl bg-white/[0.06] border border-white/10 space-y-2 text-xs"
                >
                  <div className="flex gap-1.5">
                    <select
                      value={newTopicEmoji}
                      onChange={(e) => setNewTopicEmoji(e.target.value)}
                      className="rounded bg-stone-900 border border-white/15 px-1.5 py-1 text-xs"
                    >
                      {TOPIC_EMOJIS.map((em) => (
                        <option key={em} value={em}>
                          {em}
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      value={newTopicName}
                      onChange={(e) => setNewTopicName(e.target.value)}
                      placeholder="Category (e.g. CN)..."
                      autoFocus
                      className="flex-1 min-w-0 rounded bg-stone-900 border border-white/15 px-2 py-1 text-xs text-white focus:outline-none focus:border-amber-400"
                    />
                  </div>
                  <div className="flex items-center justify-between gap-1">
                    <div className="flex items-center gap-1 flex-wrap">
                      {colorList.map((spec) => (
                        <button
                          key={spec.id}
                          type="button"
                          title={spec.name}
                          onClick={() => setNewTopicColor(spec.id)}
                          className={`w-4 h-4 rounded-full border cursor-pointer ${
                            newTopicColor === spec.id ? 'border-white scale-110' : 'border-black/30'
                          }`}
                          style={{ backgroundColor: resolvePalette(spec.id, colorList).swatch }}
                        />
                      ))}
                    </div>
                    <div className="flex items-center gap-1">
                      {editingTopicId && (
                        <button
                          type="button"
                          onClick={() => {
                            setEditingTopicId(null);
                            setAddingTopic(false);
                          }}
                          className="px-1.5 py-0.5 rounded bg-white/10 text-stone-300 text-[11px] cursor-pointer"
                        >
                          Cancel
                        </button>
                      )}
                      <button
                        type="submit"
                        className="px-2 py-0.5 rounded bg-amber-300 text-stone-950 font-semibold text-[11px] cursor-pointer"
                      >
                        {editingTopicId ? 'Save' : 'Add'}
                      </button>
                    </div>
                  </div>
                </form>
              )}

              <div className="space-y-0.5 text-xs">
                {state.topics.map((topic) => {
                  const palette = resolvePalette(topic.color, colorList);
                  const count = activeNotes.filter((n) => n.topicId === topic.id).length;
                  const selected = selectedFilter === topic.id;
                  return (
                    <div
                      key={topic.id}
                      className={`group flex items-center justify-between px-2.5 py-1.5 rounded-lg transition-colors cursor-pointer ${
                        selected
                          ? 'bg-white/15 text-white font-medium'
                          : 'hover:bg-white/8 text-stone-300'
                      }`}
                      onClick={() => setSelectedFilter(topic.id)}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className="w-3 h-3 rounded-sm shadow-sm shrink-0 border border-black/20"
                          style={{ backgroundColor: palette.swatch }}
                        />
                        <span>{topic.emoji}</span>
                        <span className="truncate">{topic.name}</span>
                      </div>
                      <div className="flex items-center gap-0.5 shrink-0">
                        <button
                          type="button"
                          title={`Add new "${topic.name}" note (Shift+Click to float on desktop)`}
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedFilter(topic.id);
                            handleCreateNote(topic.id, e.shiftKey ? true : false);
                          }}
                          className="p-1 rounded-md opacity-80 hover:opacity-100 hover:bg-white/15 text-amber-200 hover:text-amber-100 transition-colors cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5 stroke-[2.4]" />
                        </button>
                        {topic.notionUrl && (
                          <button
                            type="button"
                            title={`Open "${topic.name}" Notion Notebook`}
                            onClick={(e) => {
                              e.stopPropagation();
                              bridge.openExternal(topic.notionUrl!);
                            }}
                            className="opacity-70 hover:opacity-100 p-0.5 rounded hover:bg-white/15 text-amber-300 cursor-pointer"
                          >
                            <ExternalLink className="w-3 h-3" />
                          </button>
                        )}
                        <button
                          type="button"
                          title={`Edit "${topic.name}" category`}
                          onClick={(e) => {
                            e.stopPropagation();
                            setEditingTopicId(topic.id);
                            setNewTopicName(topic.name);
                            setNewTopicEmoji(topic.emoji);
                            setNewTopicColor(topic.color);
                            setAddingTopic(true);
                          }}
                          className="opacity-0 group-hover:opacity-100 p-0.5 rounded hover:bg-white/15 text-stone-400 hover:text-stone-200 cursor-pointer"
                        >
                          <Pencil className="w-2.5 h-2.5" />
                        </button>
                        <span className="text-[11px] opacity-65 min-w-[14px] text-right">
                          {count}
                        </span>
                        {state.topics.length > 1 && (
                          <button
                            type="button"
                            title="Remove category"
                            onClick={async (e) => {
                              e.stopPropagation();
                              const remaining = state.topics.filter((t) => t.id !== topic.id);
                              const next = await bridge.saveTopics(remaining);
                              onStateChange(next);
                              if (selectedFilter === topic.id) setSelectedFilter('all');
                            }}
                            className="opacity-0 group-hover:opacity-100 p-0.5 rounded hover:bg-white/15 text-stone-400 hover:text-rose-300"
                          >
                            ×
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Bottom Sidebar Preferences + Shortcut Legend */}
          <div className="mt-4 pt-3 border-t border-white/10 space-y-2">
            <button
              type="button"
              onClick={() => setAppSettingsOpen(true)}
              className="w-full px-2.5 py-1.5 rounded-lg bg-white/[0.05] hover:bg-white/10 text-xs text-stone-200 flex items-center justify-between cursor-pointer"
            >
              <span className="flex items-center gap-1.5">
                <Sliders className="w-3.5 h-3.5 text-amber-300" />
                <span>App Preferences</span>
              </span>
              <span className="text-[10px] text-stone-400 capitalize">{settings.cursorStyle}</span>
            </button>

            <div className="text-[10.5px] text-stone-400 space-y-1 px-1">
              <div className="flex items-center justify-between">
                <span>New Floating Note</span>
                <kbd className="px-1.5 py-0.5 rounded bg-white/10 text-stone-200 font-mono text-[10px]">
                  {formatShortcutLabel(settings.newNoteShortcut)}
                </kbd>
              </div>
              <div className="flex items-center justify-between">
                <span>Open Hub</span>
                <kbd className="px-1.5 py-0.5 rounded bg-white/10 text-stone-200 font-mono text-[10px]">
                  {formatShortcutLabel(settings.openHubShortcut)}
                </kbd>
              </div>
            </div>
          </div>
        </aside>

        {/* Main Corkboard / Kanban Canvas */}
        <main className="flex-1 flex flex-col min-w-0 overflow-hidden">
          <div
            className={`px-6 py-3 flex items-center justify-between shrink-0 ${
              isLightDesk ? 'text-stone-800' : 'text-amber-50'
            }`}
          >
            <div>
              <div className="flex items-center gap-2.5">
                <h1 className="text-base font-bold tracking-tight drop-shadow-sm">
                  {selectedFilter === 'all'
                    ? 'All Sticky Notes'
                    : selectedFilter === 'pinned'
                      ? 'Pinned on Windows Screen'
                      : selectedFilter === 'trash'
                        ? 'Trash Bin'
                        : `${state.topics.find((t) => t.id === selectedFilter)?.emoji || ''} ${
                            state.topics.find((t) => t.id === selectedFilter)?.name || 'Topic'
                          }`}
                </h1>
                {selectedFilter !== 'trash' && (
                  <button
                    type="button"
                    title={
                      selectedFilter === 'pinned'
                        ? 'New pinned desktop sticky note'
                        : 'Add new note to this board (Shift+Click to float on desktop)'
                    }
                    onClick={(e) =>
                      handleCreateNote(
                        undefined,
                        selectedFilter === 'pinned' ? true : e.shiftKey ? true : false
                      )
                    }
                    className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-300 hover:bg-amber-200 text-stone-950 font-semibold text-xs shadow-sm transition-transform active:scale-95 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5 stroke-[2.6]" />
                    <span>New Note</span>
                  </button>
                )}
              </div>
              <p className={`text-xs mt-0.5 ${isLightDesk ? 'text-stone-500' : 'text-amber-100/75'}`}>
                Click tape to swap styles • Palette opens beside notes • Customize cursor & pin behavior in{' '}
                <button
                  type="button"
                  onClick={() => setAppSettingsOpen(true)}
                  className="underline font-medium cursor-pointer"
                >
                  Settings
                </button>
              </p>
            </div>

            <div className="flex items-center gap-1 bg-stone-950/70 text-stone-200 p-1 rounded-xl border border-white/10 backdrop-blur-md text-xs">
              <button
                type="button"
                onClick={() => setViewMode('corkboard')}
                className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg transition-colors cursor-pointer ${
                  viewMode === 'corkboard'
                    ? 'bg-amber-300 text-stone-950 font-semibold'
                    : 'hover:bg-white/10'
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5" />
                <span>Corkboard</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('kanban')}
                className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg transition-colors cursor-pointer ${
                  viewMode === 'kanban'
                    ? 'bg-amber-300 text-stone-950 font-semibold'
                    : 'hover:bg-white/10'
                }`}
              >
                <Columns3 className="w-3.5 h-3.5" />
                <span>Topic Board</span>
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-auto note-scroll px-6 pb-10">
            {viewMode === 'corkboard' ? (
              filteredNotes.length === 0 ? (
                <div className="h-64 flex flex-col items-center justify-center text-center">
                  <div className="px-6 py-5 rounded-2xl bg-stone-950/65 text-stone-200 border border-white/10 backdrop-blur-md max-w-sm space-y-2">
                    <Sparkles className="w-6 h-6 text-amber-300 mx-auto" />
                    <div className="font-semibold text-sm">No sticky notes here yet</div>
                    <p className="text-xs text-stone-400">
                      Tear off a fresh color-coded sticky note and pin it directly onto your Windows screen.
                    </p>
                    {selectedFilter !== 'trash' && (
                      <button
                        type="button"
                        onClick={(e) =>
                          handleCreateNote(
                            undefined,
                            selectedFilter === 'pinned' ? true : e.shiftKey ? true : false
                          )
                        }
                        className="mt-2 px-4 py-1.5 rounded-lg bg-amber-300 text-stone-950 font-semibold text-xs cursor-pointer"
                      >
                        + Add Sticky Note
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-7 pt-2 items-start">
                  {filteredNotes.map((note) => (
                    <div key={note.id} className={noteCursorClass}>
                      <StickyNoteCard
                        note={note}
                        topics={state.topics}
                        colors={colorList}
                        mode="board"
                        corkboardTilt={settings.corkboardTilt}
                        cursorClass={noteCursorClass}
                        onUpdate={handleUpdateNote}
                        onColorsChange={handleColorsChange}
                        onApplyColor={handleApplyColor}
                        onDelete={handleDeleteNote}
                        onTogglePin={handleTogglePin}
                      />
                    </div>
                  ))}
                  {selectedFilter !== 'trash' && (
                    <button
                      type="button"
                      title="Click to add another sticky note here (Shift+Click to float on desktop)"
                      onClick={(e) =>
                        handleCreateNote(
                          undefined,
                          selectedFilter === 'pinned' ? true : e.shiftKey ? true : false
                        )
                      }
                      className="mt-3.5 min-h-[260px] rounded-xl border-2 border-dashed border-white/25 hover:border-amber-300/70 bg-stone-950/20 hover:bg-stone-950/35 text-amber-100/75 hover:text-amber-200 flex flex-col items-center justify-center gap-2 transition-all cursor-pointer group"
                    >
                      <span className="w-11 h-11 rounded-full bg-white/10 group-hover:bg-amber-300 group-hover:text-stone-950 flex items-center justify-center transition-colors shadow-sm">
                        <Plus className="w-5 h-5 stroke-[2.5]" />
                      </span>
                      <span className="text-xs font-medium">
                        Add{' '}
                        {selectedFilter !== 'all' && selectedFilter !== 'pinned'
                          ? `${state.topics.find((t) => t.id === selectedFilter)?.name || ''} `
                          : ''}
                        Note
                      </span>
                    </button>
                  )}
                </div>
              )
            ) : (
              <div className="flex gap-6 items-start pb-4 min-w-max pt-2">
                {state.topics.map((topic) => {
                  const palette = resolvePalette(topic.color, colorList);
                  const colNotes = activeNotes.filter((n) => {
                    if (n.topicId !== topic.id) return false;
                    if (!searchQuery.trim()) return true;
                    const q = searchQuery.toLowerCase();
                    return (
                      n.title.toLowerCase().includes(q) ||
                      n.blocks.some((b) => b.content.toLowerCase().includes(q))
                    );
                  });

                  return (
                    <div
                      key={topic.id}
                      className="w-[330px] rounded-2xl bg-stone-950/55 border border-white/10 backdrop-blur-md p-3.5 flex flex-col gap-5 shrink-0"
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <span
                            className="w-3.5 h-3.5 rounded-sm border border-black/25"
                            style={{ backgroundColor: palette.swatch }}
                          />
                          <span className="text-sm">{topic.emoji}</span>
                          <span className="text-xs font-semibold text-stone-100">
                            {topic.name}
                          </span>
                          <span className="text-[11px] px-1.5 py-0.2 rounded-full bg-white/10 text-stone-300">
                            {colNotes.length}
                          </span>
                        </div>
                        <button
                          type="button"
                          title={`New ${topic.name} sticky note`}
                          onClick={() => handleCreateNote(topic.id, false)}
                          className="p-1 rounded-lg hover:bg-white/10 text-stone-300 cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      <div className="flex flex-col gap-6">
                        {colNotes.map((note) => (
                          <div key={note.id} className={noteCursorClass}>
                            <StickyNoteCard
                              note={{ ...note, rotation: 0 }}
                              topics={state.topics}
                              colors={colorList}
                              mode="board"
                              corkboardTilt={false}
                              cursorClass={noteCursorClass}
                              onUpdate={handleUpdateNote}
                              onColorsChange={handleColorsChange}
                              onApplyColor={handleApplyColor}
                              onDelete={handleDeleteNote}
                              onTogglePin={handleTogglePin}
                            />
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </main>
      </div>

      {notionModalOpen && (
        <NotionSyncModal
          notion={state.notion}
          onClose={() => setNotionModalOpen(false)}
          onStateChange={onStateChange}
        />
      )}

      {appSettingsOpen && (
        <AppSettingsModal
          settings={settings}
          topics={state.topics}
          onClose={() => setAppSettingsOpen(false)}
          onStateChange={onStateChange}
        />
      )}
    </div>
  );
};
