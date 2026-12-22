import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ChevronDown,
  ChevronUp,
  ExternalLink,
  LayoutGrid,
  Lock,
  LockOpen,
  Palette,
  Pin,
  PinOff,
  Plus,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import {
  DEFAULT_COLOR_SPECS,
  DEFAULT_FONT_SIZE,
  FONT_STYLES,
  MAX_FONT_SIZE,
  MIN_FONT_SIZE,
  resolvePalette,
  TAPE_STYLES,
} from '../constants/themes';
import { bridge } from '../services/bridge';
import {
  CustomColorSpec,
  NoteBlock,
  StickyNote,
  TapeStyleId,
  Topic,
} from '../types';
import { NoteStylePanel } from './NoteStylePanel';
import { NotionBlockEditor } from './NotionBlockEditor';
import { TapeDecoration } from './TapeDecoration';

type ResizeDir = 'n' | 's' | 'e' | 'w' | 'nw' | 'ne' | 'sw' | 'se';

interface StickyNoteCardProps {
  note: StickyNote;
  topics: Topic[];
  colors: CustomColorSpec[];
  mode: 'floating' | 'board';
  doubleClickHeaderRollUp?: boolean;
  corkboardTilt?: boolean;
  cursorClass?: string;
  onUpdate: (updated: StickyNote) => void;
  onColorsChange?: (nextColors: CustomColorSpec[]) => void;
  onApplyColor?: (noteId: string, colorId: string, topicId?: string) => void;
  onDelete?: (noteId: string, permanent?: boolean) => void;
  onTogglePin?: (noteId: string) => void;
  onCreateNew?: (topicId?: string) => void;
  onOpenHub?: () => void;
}

const MIN_RESIZE_W = 240;
const MIN_RESIZE_H = 180;
const PANEL_W = 268;

export const StickyNoteCard: React.FC<StickyNoteCardProps> = ({
  note,
  topics,
  colors,
  mode,
  doubleClickHeaderRollUp = false,
  corkboardTilt = true,
  cursorClass = '',
  onUpdate,
  onColorsChange,
  onApplyColor,
  onDelete,
  onTogglePin,
  onCreateNew,
  onOpenHub,
}) => {
  const cardRef = useRef<HTMLDivElement | null>(null);
  const portalPanelRef = useRef<HTMLDivElement | null>(null);
  const [boardStylePos, setBoardStylePos] = useState<{ top: number; left: number } | null>(null);
  const [topicMenuOpen, setTopicMenuOpen] = useState(false);
  const topicMenuRef = useRef<HTMLDivElement | null>(null);

  const colorList = colors && colors.length > 0 ? colors : DEFAULT_COLOR_SPECS;
  const palette = useMemo(
    () => resolvePalette(note.color, colorList),
    [note.color, colorList]
  );

  const currentTopic = topics.find((t) => t.id === note.topicId) || topics[0];
  const fontDef = FONT_STYLES.find((f) => f.id === note.font) || FONT_STYLES[0];

  const [localTitle, setLocalTitle] = useState(note.title);
  const [localBlocks, setLocalBlocks] = useState<NoteBlock[]>(note.blocks);
  const saveTimerRef = useRef<number | null>(null);
  const latestNoteRef = useRef<StickyNote>(note);
  latestNoteRef.current = note;

  useEffect(() => {
    setLocalTitle(note.title);
  }, [note.id, note.title]);

  useEffect(() => {
    setLocalBlocks(note.blocks);
  }, [note.id, note.updatedAt]);

  // Dismiss topic dropdown or board style portal when clicking outside
  useEffect(() => {
    if (!topicMenuOpen && !boardStylePos) return;
    const handleOutside = (ev: PointerEvent) => {
      const target = ev.target as Node | null;
      if (topicMenuOpen && topicMenuRef.current && target && !topicMenuRef.current.contains(target)) {
        setTopicMenuOpen(false);
      }
      if (boardStylePos && portalPanelRef.current && target && !portalPanelRef.current.contains(target)) {
        setBoardStylePos(null);
      }
    };
    document.addEventListener('pointerdown', handleOutside, true);
    return () => document.removeEventListener('pointerdown', handleOutside, true);
  }, [topicMenuOpen, boardStylePos]);

  const scheduleSave = (patch: Partial<StickyNote>) => {
    const merged: StickyNote = {
      ...latestNoteRef.current,
      title: patch.title !== undefined ? patch.title : localTitle,
      blocks: patch.blocks !== undefined ? patch.blocks : localBlocks,
      ...patch,
    };
    latestNoteRef.current = merged;
    if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    saveTimerRef.current = window.setTimeout(() => {
      onUpdate(merged);
    }, 220);
  };

  const immediateSave = (patch: Partial<StickyNote>) => {
    if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    const merged: StickyNote = {
      ...latestNoteRef.current,
      title: localTitle,
      blocks: localBlocks,
      ...patch,
    };
    latestNoteRef.current = merged;
    onUpdate(merged);
  };

  const handleSelectColor = (colorId: string, topicId?: string) => {
    if (onApplyColor) {
      onApplyColor(note.id, colorId, topicId);
    } else {
      immediateSave({ color: colorId, ...(topicId ? { topicId } : {}) });
    }
  };

  const cycleTape = () => {
    const idx = TAPE_STYLES.findIndex((t) => t.id === note.tape);
    const nextTape: TapeStyleId = TAPE_STYLES[(idx + 1) % TAPE_STYLES.length].id;
    immediateSave({ tape: nextTape });
  };

  const handleToggleStyleStudio = (e: React.MouseEvent) => {
    e.stopPropagation();
    setTopicMenuOpen(false);

    // Floating desktop sticky note -> open external companion window right next to the note!
    if (mode === 'floating' && bridge.isElectron) {
      bridge.toggleNoteStylePopup(note.id);
      return;
    }

    // Board card in Hub -> position portal outside the card's left or right edge so the card stays 100% uncovered!
    if (boardStylePos) {
      setBoardStylePos(null);
      return;
    }
    const el = cardRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    let left = rect.right + 10;
    if (left + PANEL_W > window.innerWidth - 12) {
      left = Math.max(12, rect.left - PANEL_W - 10);
    }
    const top = Math.max(56, Math.min(rect.top + 8, window.innerHeight - 470));
    setBoardStylePos({ top, left });
  };

  const isFloating = mode === 'floating';
  const effectiveFontSize = note.fontSize || DEFAULT_FONT_SIZE;
  const bodyOpticalPx = Math.round(
    effectiveFontSize * (note.font === 'handwritten' ? 1.26 : 1) * (!isFloating ? 0.93 : 1)
  );
  const titleFontPx = Math.round(bodyOpticalPx * 1.22);

  const textureCss = useMemo<React.CSSProperties>(() => {
    const line = palette.lineColor;
    const lineGap = Math.max(
      21,
      Math.round(bodyOpticalPx * (note.font === 'handwritten' ? 1.45 : 1.55) + 4)
    );
    switch (note.texture) {
      case 'lined':
        return {
          backgroundImage: `repeating-linear-gradient(to bottom, transparent 0px, transparent ${
            lineGap - 1
          }px, ${line} ${lineGap - 1}px, ${line} ${lineGap}px)`,
          backgroundPosition: '0 8px',
        };
      case 'dots':
        return {
          backgroundImage: `radial-gradient(${line} 1.25px, transparent 1.25px)`,
          backgroundSize: '18px 18px',
        };
      case 'grid':
        return {
          backgroundImage: `
            linear-gradient(to right, ${line} 1px, transparent 1px),
            linear-gradient(to bottom, ${line} 1px, transparent 1px)
          `,
          backgroundSize: '20px 20px',
        };
      case 'plain':
      default:
        return {};
    }
  }, [note.texture, note.font, bodyOpticalPx, palette.lineColor]);

  const todoStats = useMemo(() => {
    const todos = localBlocks.filter((b) => b.type === 'todo');
    if (todos.length === 0) return null;
    const done = todos.filter((b) => b.checked).length;
    return { done, total: todos.length };
  }, [localBlocks]);

  const startEdgeResize = async (dir: ResizeDir, e: React.PointerEvent<HTMLDivElement>) => {
    if (mode !== 'floating' || note.isRolledUp) return;
    e.preventDefault();
    e.stopPropagation();
    const target = e.currentTarget;
    const pointerId = e.pointerId;
    target.setPointerCapture(pointerId);

    const startScreenX = e.screenX;
    const startScreenY = e.screenY;
    const initial = (await bridge.getNoteWindowBounds(note.id)) || {
      x: window.screenX,
      y: window.screenY,
      width: window.innerWidth,
      height: window.innerHeight,
    };

    let rafId: number | null = null;
    let lastComputed = { ...initial };

    const computeBounds = (screenX: number, screenY: number) => {
      const dx = screenX - startScreenX;
      const dy = screenY - startScreenY;
      let nextX = initial.x;
      let nextY = initial.y;
      let nextW = initial.width;
      let nextH = initial.height;

      if (dir.includes('e')) {
        nextW = Math.max(MIN_RESIZE_W, initial.width + dx);
      }
      if (dir.includes('w')) {
        nextW = Math.max(MIN_RESIZE_W, initial.width - dx);
        nextX = initial.x + (initial.width - nextW);
      }
      if (dir.includes('s')) {
        nextH = Math.max(MIN_RESIZE_H, initial.height + dy);
      }
      if (dir.includes('n')) {
        nextH = Math.max(MIN_RESIZE_H, initial.height - dy);
        nextY = initial.y + (initial.height - nextH);
      }

      return { x: nextX, y: nextY, width: nextW, height: nextH };
    };

    const onPointerMove = (ev: PointerEvent) => {
      lastComputed = computeBounds(ev.screenX, ev.screenY);
      if (rafId !== null) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = null;
        bridge.setNoteBounds(note.id, lastComputed, false);
      });
    };

    const onPointerUp = (ev: PointerEvent) => {
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
        rafId = null;
      }
      const finalBounds = computeBounds(ev.screenX, ev.screenY);
      bridge.setNoteBounds(note.id, finalBounds, true);
      target.removeEventListener('pointermove', onPointerMove);
      target.removeEventListener('pointerup', onPointerUp);
      target.removeEventListener('pointercancel', onPointerUp);
      try {
        target.releasePointerCapture(pointerId);
      } catch {
        // ignore
      }
    };

    target.addEventListener('pointermove', onPointerMove);
    target.addEventListener('pointerup', onPointerUp);
    target.addEventListener('pointercancel', onPointerUp);
  };

  return (
    <div
      ref={cardRef}
      onKeyDown={(e) => {
        if (e.ctrlKey || e.metaKey) {
          if (e.key === '=' || e.key === '+') {
            e.preventDefault();
            immediateSave({
              fontSize: Math.min(MAX_FONT_SIZE, effectiveFontSize + 1),
            });
          } else if (e.key === '-') {
            e.preventDefault();
            immediateSave({
              fontSize: Math.max(MIN_FONT_SIZE, effectiveFontSize - 1),
            });
          } else if (e.key === '0') {
            e.preventDefault();
            immediateSave({ fontSize: DEFAULT_FONT_SIZE });
          }
        }
      }}
      className={`group/note relative flex flex-col ${
        isFloating ? 'w-full h-full pt-4 px-3 pb-3.5' : 'w-full pt-3.5'
      }`}
      style={{
        transform:
          !isFloating && corkboardTilt ? `rotate(${note.rotation || 0}deg)` : undefined,
      }}
    >
      {/* Realistic Paper Sheet */}
      <div
        className={`sticky-paper paper-grain relative flex flex-col w-full ${
          isFloating ? 'h-full' : 'min-h-[300px] max-h-[430px]'
        }`}
        style={
          {
            '--paper-fold': palette.bgFold,
            background: `linear-gradient(180deg, ${palette.bgTop} 0%, ${palette.bgBottom} 100%)`,
            border: `1px solid ${palette.border}`,
            color: palette.ink,
          } as React.CSSProperties
        }
      >
        {/* 8-Direction Invisible Edge & Corner Resize Zones */}
        {isFloating && !note.isRolledUp && (
          <>
            <div
              onPointerDown={(e) => startEdgeResize('n', e)}
              className="app-no-drag resize-edge-ns absolute -top-1.5 left-3 right-3 h-2.5 z-30"
            />
            <div
              onPointerDown={(e) => startEdgeResize('s', e)}
              className="app-no-drag resize-edge-ns absolute -bottom-1.5 left-3 right-6 h-3 z-30"
            />
            <div
              onPointerDown={(e) => startEdgeResize('w', e)}
              className="app-no-drag resize-edge-ew absolute top-3 bottom-3 -left-1.5 w-3 z-30"
            />
            <div
              onPointerDown={(e) => startEdgeResize('e', e)}
              className="app-no-drag resize-edge-ew absolute top-3 bottom-6 -right-1.5 w-3 z-30"
            />
            <div
              onPointerDown={(e) => startEdgeResize('nw', e)}
              className="app-no-drag resize-edge-nwse absolute -top-1.5 -left-1.5 w-4 h-4 z-40"
            />
            <div
              onPointerDown={(e) => startEdgeResize('ne', e)}
              className="app-no-drag resize-edge-nesw absolute -top-1.5 -right-1.5 w-4 h-4 z-40"
            />
            <div
              onPointerDown={(e) => startEdgeResize('sw', e)}
              className="app-no-drag resize-edge-nesw absolute -bottom-1.5 -left-1.5 w-4 h-4 z-40"
            />
            <div
              onPointerDown={(e) => startEdgeResize('se', e)}
              title="Drag any edge or corner to resize"
              className="app-no-drag resize-edge-nwse absolute -bottom-1.5 -right-1.5 w-7 h-7 z-40 flex items-end justify-end p-1.5"
            >
              <svg
                viewBox="0 0 10 10"
                className="w-2.5 h-2.5 opacity-0 group-hover/note:opacity-45 transition-opacity pointer-events-none"
                style={{ stroke: palette.ink }}
              >
                <line x1="9" y1="3" x2="3" y2="9" strokeWidth="1.3" strokeLinecap="round" />
                <line x1="9" y1="6.5" x2="6.5" y2="9" strokeWidth="1.3" strokeLinecap="round" />
              </svg>
            </div>
          </>
        )}

        {/* Top Masking / Washi Tape or 3D Pushpin */}
        <TapeDecoration style={note.tape} onCycle={cycleTape} compact={!isFloating} />

        {/* Top Draggable Sticky Note Header Bar */}
        <div
          className={`flex items-center justify-between gap-1.5 px-3 pt-3.5 pb-1.5 select-none ${
            isFloating ? 'app-drag cursor-grab active:cursor-grabbing' : ''
          }`}
          onDoubleClick={(e) => {
            // Only roll up if explicitly enabled in Settings AND user double-clicked empty header space (never a button!)
            if (!isFloating || !doubleClickHeaderRollUp) return;
            if ((e.target as HTMLElement).closest('button, input, select, .app-no-drag')) return;
            bridge.setNoteRolledUp(note.id, !note.isRolledUp);
          }}
        >
          {/* Left: Color-Coded Topic Pill */}
          <div
            ref={topicMenuRef}
            className="app-no-drag relative"
            onDoubleClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setTopicMenuOpen((v) => !v);
                setBoardStylePos(null);
              }}
              title="Change Topic (applies topic color & remembered size)"
              className="flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium transition-colors cursor-pointer border"
              style={{
                backgroundColor: palette.badgeBg,
                borderColor: palette.border,
                color: palette.ink,
                fontFamily: "'Inter', system-ui, sans-serif",
              }}
            >
              <span>{currentTopic?.emoji || '🏷️'}</span>
              <span className="max-w-[105px] truncate">{currentTopic?.name || 'General'}</span>
              <ChevronDown className="w-3 h-3 opacity-65" />
            </button>

            {topicMenuOpen && (
              <div
                onClick={(e) => e.stopPropagation()}
                className="absolute left-0 top-7 z-50 w-48 rounded-xl bg-stone-900/95 text-stone-100 shadow-2xl border border-white/15 py-1.5 text-xs backdrop-blur-md"
                style={{ fontFamily: "'Inter', system-ui, sans-serif" }}
              >
                <div className="px-2.5 py-1 text-[10px] uppercase tracking-wider text-stone-400 font-semibold">
                  Topic & Color Code
                </div>
                {topics.map((t) => {
                  const tp = resolvePalette(t.color, colorList);
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => {
                        setTopicMenuOpen(false);
                        handleSelectColor(t.color, t.id);
                      }}
                      className={`w-full px-2.5 py-1.5 text-left flex items-center gap-2 hover:bg-white/10 transition-colors cursor-pointer ${
                        t.id === note.topicId ? 'bg-white/10 font-semibold' : ''
                      }`}
                    >
                      <span
                        className="w-3 h-3 rounded-full border border-black/20 shrink-0"
                        style={{ backgroundColor: tp.swatch }}
                      />
                      <span>{t.emoji}</span>
                      <span className="truncate flex-1">{t.name}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Right: Minimal Action Controls (double-click propagation strictly stopped!) */}
          <div
            className="app-no-drag flex items-center gap-0.5"
            onDoubleClick={(e) => e.stopPropagation()}
          >
            {isFloating && (
              <>
                <button
                  type="button"
                  title="Tear off a new sticky note (Ctrl+Shift+N)"
                  onClick={() => onCreateNew?.(note.topicId)}
                  className="p-1 rounded hover:bg-black/10 transition-colors cursor-pointer"
                  style={{ color: palette.mutedInk }}
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  title="Open Central Corkboard Hub (Ctrl+Shift+H)"
                  onClick={() => onOpenHub?.()}
                  className="p-1 rounded hover:bg-black/10 transition-colors cursor-pointer"
                  style={{ color: palette.mutedInk }}
                >
                  <LayoutGrid className="w-3.5 h-3.5" />
                </button>
              </>
            )}

            {/* Opens External Style & Color Studio OUTSIDE the sticky note! */}
            <button
              type="button"
              title="Open Style & Color Studio next to note"
              onClick={handleToggleStyleStudio}
              className="p-1 rounded hover:bg-black/10 transition-colors cursor-pointer"
              style={{ color: palette.mutedInk }}
            >
              <Palette className="w-3.5 h-3.5" />
            </button>

            {isFloating && (
              <>
                <button
                  type="button"
                  title={
                    note.alwaysOnTop
                      ? 'Always on Top ON (never minimizes when clicking elsewhere)'
                      : 'Always on Top OFF (click to pin above all windows)'
                  }
                  onClick={() => bridge.setNoteAlwaysOnTop(note.id, !note.alwaysOnTop)}
                  className={`p-1 rounded transition-colors cursor-pointer ${
                    note.alwaysOnTop ? 'bg-black/10' : 'hover:bg-black/10 opacity-60'
                  }`}
                  style={{ color: note.alwaysOnTop ? palette.ink : palette.mutedInk }}
                >
                  {note.alwaysOnTop ? (
                    <Lock className="w-3.5 h-3.5" />
                  ) : (
                    <LockOpen className="w-3.5 h-3.5" />
                  )}
                </button>

                <button
                  type="button"
                  title={note.isRolledUp ? 'Unroll sticky note' : 'Roll up under tape'}
                  onClick={() => bridge.setNoteRolledUp(note.id, !note.isRolledUp)}
                  className="p-1 rounded hover:bg-black/10 transition-colors cursor-pointer"
                  style={{ color: palette.mutedInk }}
                >
                  {note.isRolledUp ? (
                    <ChevronDown className="w-3.5 h-3.5" />
                  ) : (
                    <ChevronUp className="w-3.5 h-3.5" />
                  )}
                </button>

                <button
                  type="button"
                  title="Unpin from desktop screen (stays saved in Corkboard Hub)"
                  onClick={() => bridge.togglePinDesktop(note.id, false)}
                  className="p-1 rounded hover:bg-black/10 transition-colors cursor-pointer"
                  style={{ color: palette.mutedInk }}
                >
                  <PinOff className="w-3.5 h-3.5" />
                </button>
              </>
            )}

            {!isFloating && (
              <>
                {!note.archived ? (
                  <button
                    type="button"
                    title={
                      note.isPinnedToDesktop
                        ? 'Pinned on your Windows desktop! Click to unpin'
                        : 'Pin onto Windows desktop'
                    }
                    onClick={() => onTogglePin?.(note.id)}
                    className={`flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium transition-all cursor-pointer ${
                      note.isPinnedToDesktop
                        ? 'bg-stone-900/85 text-amber-200 shadow-sm'
                        : 'hover:bg-black/10'
                    }`}
                    style={
                      !note.isPinnedToDesktop
                        ? {
                            color: palette.ink,
                            fontFamily: "'Inter', system-ui, sans-serif",
                          }
                        : { fontFamily: "'Inter', system-ui, sans-serif" }
                    }
                  >
                    <Pin className="w-3 h-3" />
                    <span>{note.isPinnedToDesktop ? 'On Screen' : 'Pin'}</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    title="Restore note"
                    onClick={() => immediateSave({ archived: false })}
                    className="p-1 rounded hover:bg-black/10 transition-colors cursor-pointer"
                    style={{ color: palette.ink }}
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                  </button>
                )}

                <button
                  type="button"
                  title={note.archived ? 'Delete permanently' : 'Move to Trash'}
                  onClick={() => onDelete?.(note.id, note.archived)}
                  className="p-1 rounded hover:bg-rose-500/15 transition-colors cursor-pointer"
                  style={{ color: palette.mutedInk }}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </>
            )}
          </div>
        </div>

        {/* Sticky Note Title Input */}
        <div
          className="px-3.5 pb-1"
          style={{ fontFamily: fontDef.family }}
          onPointerDown={() => {
            if (isFloating && bridge.isElectron) {
              bridge.closeStylePopup();
            }
          }}
        >
          <input
            type="text"
            value={localTitle}
            placeholder="Untitled note..."
            onChange={(e) => {
              setLocalTitle(e.target.value);
              scheduleSave({ title: e.target.value });
            }}
            className={`app-no-drag w-full bg-transparent font-bold focus:outline-none placeholder:opacity-40 ${
              note.font === 'handwritten'
                ? 'leading-tight'
                : 'tracking-tight leading-snug'
            }`}
            style={{ color: palette.ink, fontSize: `${titleFontPx}px` }}
          />
        </div>

        {/* Rich Notion-Style Block Body */}
        {!note.isRolledUp && (
          <div
            className="flex-1 overflow-y-auto note-scroll px-3.5 pt-1 pb-6"
            style={{
              ...textureCss,
              fontFamily: fontDef.family,
            }}
            onPointerDown={() => {
              if (isFloating && bridge.isElectron) {
                bridge.closeStylePopup();
              }
            }}
          >
            <NotionBlockEditor
              blocks={localBlocks}
              palette={palette}
              font={note.font}
              fontSize={effectiveFontSize}
              compact={!isFloating}
              onChange={(nextBlocks) => {
                setLocalBlocks(nextBlocks);
                scheduleSave({ blocks: nextBlocks });
              }}
            />
          </div>
        )}

        {/* Subtle Footer Status Bar */}
        {!note.isRolledUp && (
          <div
            className="px-3.5 py-1.5 flex items-center justify-between text-[10.5px] select-none pr-8"
            style={{
              color: palette.mutedInk,
              fontFamily: "'Inter', system-ui, sans-serif",
            }}
          >
            <div className="flex items-center gap-2">
              {todoStats && (
                <span
                  className="px-1.5 py-0.5 rounded font-medium"
                  style={{ backgroundColor: palette.badgeBg }}
                >
                  ✓ {todoStats.done}/{todoStats.total}
                </span>
              )}
              <span className="opacity-70">Type / for blocks</span>
            </div>

            {note.notionUrl && (
              <button
                type="button"
                title="Open synced page in Notion"
                onClick={() => bridge.openExternal(note.notionUrl!)}
                className="app-no-drag flex items-center gap-1 hover:underline opacity-85 hover:opacity-100 cursor-pointer"
              >
                <span>Notion</span>
                <ExternalLink className="w-2.5 h-2.5" />
              </button>
            )}
          </div>
        )}

        {/* Realistic Curled Bottom-Right Paper Corner */}
        <div className="paper-curl" />
      </div>

      {/* Board Mode Outside-Card Portal for Style & Color Studio */}
      {!isFloating &&
        boardStylePos &&
        createPortal(
          <div
            ref={portalPanelRef}
            className={`fixed z-[100] ${cursorClass}`}
            style={{ top: boardStylePos.top, left: boardStylePos.left }}
          >
            <NoteStylePanel
              note={note}
              colors={colorList}
              showOpacity={false}
              onUpdateNote={(updated) => immediateSave(updated)}
              onColorsChange={(nextColors) => onColorsChange?.(nextColors)}
              onApplyColor={(nid, cid) => handleSelectColor(cid)}
              onClose={() => setBoardStylePos(null)}
            />
          </div>,
          document.body
        )}
    </div>
  );
};
