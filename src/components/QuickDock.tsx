import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Palette, Plus, X } from 'lucide-react';
import { DEFAULT_COLOR_SPECS, hslToHex, resolvePalette } from '../constants/themes';
import { bridge } from '../services/bridge';
import { AppStateData, CustomColorSpec, NoteColorId, QuickDockMode, Topic } from '../types';

interface QuickDockProps {
  state: AppStateData;
  onStateChange: (next: AppStateData) => void;
}

const DOCK_EMOJIS = ['📚', '💼', '💡', '☕', '🎯', '🎨', '🧪', '🚀', '🧠', '🔥', '🌿', '🎵'];

export const QuickDock: React.FC<QuickDockProps> = ({ state, onStateChange }) => {
  const [mode, setMode] = useState<QuickDockMode>('collapsed');
  const [popupVisible, setPopupVisible] = useState(false);
  const [hoveredLabel, setHoveredLabel] = useState<string | null>(null);
  const [newName, setNewName] = useState('');
  const [newEmoji, setNewEmoji] = useState('📚');
  const [newColorId, setNewColorId] = useState<NoteColorId>(
    () => state.colors?.[0]?.id || DEFAULT_COLOR_SPECS[0].id
  );
  const [useCustomColor, setUseCustomColor] = useState(false);
  const [customHue, setCustomHue] = useState(205);
  const [customSat, setCustomSat] = useState(82);

  const inputRef = useRef<HTMLInputElement | null>(null);
  const closeTimerRef = useRef<number | null>(null);
  const rafRef = useRef<number | null>(null);
  const raf2Ref = useRef<number | null>(null);
  const modeRef = useRef<QuickDockMode>('collapsed');
  const topicsLenRef = useRef<number>(state.topics?.length || 0);

  const colorList = state.colors && state.colors.length > 0 ? state.colors : DEFAULT_COLOR_SPECS;
  const topics = state.topics || [];
  modeRef.current = mode;
  topicsLenRef.current = topics.length;

  const clearPendingTimers = useCallback(() => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (raf2Ref.current !== null) {
      window.cancelAnimationFrame(raf2Ref.current);
      raf2Ref.current = null;
    }
  }, []);

  const revealPopupNextFrame = useCallback(() => {
    rafRef.current = window.requestAnimationFrame(() => {
      rafRef.current = null;
      raf2Ref.current = window.requestAnimationFrame(() => {
        raf2Ref.current = null;
        setPopupVisible(true);
      });
    });
  }, []);

  const openExpanded = useCallback(() => {
    clearPendingTimers();
    if (modeRef.current === 'expanded') {
      setPopupVisible(true);
      return;
    }
    setPopupVisible(false);
    setMode('expanded');
    bridge.setQuickDockMode('expanded', topicsLenRef.current).catch(() => {});
    revealPopupNextFrame();
  }, [clearPendingTimers, revealPopupNextFrame]);

  const openCreating = useCallback(() => {
    clearPendingTimers();
    setHoveredLabel(null);
    setNewColorId(colorList[0]?.id || DEFAULT_COLOR_SPECS[0].id);
    setPopupVisible(false);
    setMode('creating');
    bridge.setQuickDockMode('creating', topicsLenRef.current).catch(() => {});
    revealPopupNextFrame();
  }, [clearPendingTimers, colorList, revealPopupNextFrame]);

  const collapseSmooth = useCallback(() => {
    clearPendingTimers();
    setPopupVisible(false);
    setHoveredLabel(null);
    setUseCustomColor(false);
    if (modeRef.current === 'collapsed') return;

    closeTimerRef.current = window.setTimeout(() => {
      closeTimerRef.current = null;
      setMode('collapsed');
      bridge.setQuickDockMode('collapsed', topicsLenRef.current).catch(() => {});
    }, 190);
  }, [clearPendingTimers]);

  useEffect(() => {
    return () => {
      clearPendingTimers();
    };
  }, [clearPendingTimers]);

  useEffect(() => {
    const unsub = bridge.onQuickDockForceCollapse(() => {
      collapseSmooth();
    });
    return unsub;
  }, [collapseSmooth]);

  useEffect(() => {
    if (mode === 'creating') {
      const timer = window.setTimeout(() => {
        inputRef.current?.focus();
      }, 60);
      return () => window.clearTimeout(timer);
    }
  }, [mode]);

  useEffect(() => {
    if (mode !== 'creating') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        collapseSmooth();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mode, collapseSmooth]);

  const handleDotClick = async (topic: Topic) => {
    await bridge.createNote({ topicId: topic.id, color: topic.color }, true);
    const refreshed = await bridge.getState();
    onStateChange(refreshed);
    collapseSmooth();
  };

  const handleCreateCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newName.trim();
    if (!trimmed) {
      inputRef.current?.focus();
      return;
    }

    let chosenColorId = newColorId;
    if (useCustomColor) {
      const customSpec: CustomColorSpec = {
        id: `custom-${Date.now().toString(36)}`,
        name: trimmed,
        h: customHue,
        s: customSat,
        l: 84,
        isBuiltIn: false,
      };
      const nextColors = [...colorList, customSpec];
      const afterColors = await bridge.saveColors(nextColors);
      onStateChange(afterColors);
      chosenColorId = customSpec.id;
    }

    const createdTopic: Topic = {
      id: `topic-${Date.now()}`,
      name: trimmed,
      emoji: newEmoji,
      color: chosenColorId,
    };

    const nextState = await bridge.saveTopics([...topics, createdTopic]);
    onStateChange(nextState);
    await bridge.createNote({ topicId: createdTopic.id, color: createdTopic.color }, true);
    const refreshed = await bridge.getState();
    onStateChange(refreshed);

    setNewName('');
    setNewEmoji('📚');
    setUseCustomColor(false);
    collapseSmooth();
  };

  const customPreviewHex = hslToHex(customHue, customSat, 84);

  return (
    <div
      className="w-screen h-screen flex flex-col items-center justify-end p-0 select-none bg-transparent overflow-hidden"
      style={{ fontFamily: "'Inter', system-ui, sans-serif" }}
    >
      {/* Inline New Category Mini-Card Floating Directly Above Icon */}
      {mode === 'creating' && (
        <form
          onSubmit={handleCreateCategory}
          onClick={(e) => e.stopPropagation()}
          className={`quick-dock-popup ${
            popupVisible ? 'quick-dock-popup-open' : 'quick-dock-popup-closed'
          } mb-[10px] w-[288px] rounded-2xl bg-stone-950/94 backdrop-blur-xl border border-white/15 shadow-2xl p-3 space-y-2.5 text-stone-100`}
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-amber-300" />
              <span className="text-xs font-semibold">New Category</span>
            </div>
            <button
              type="button"
              onClick={collapseSmooth}
              className="p-1 rounded-lg hover:bg-white/10 text-stone-400 hover:text-white cursor-pointer"
              title="Cancel (Esc)"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="flex items-center gap-1.5">
            <select
              value={newEmoji}
              onChange={(e) => setNewEmoji(e.target.value)}
              className="rounded-lg bg-stone-900 border border-white/15 px-1.5 py-1.5 text-xs focus:outline-none focus:border-amber-300 cursor-pointer"
            >
              {DOCK_EMOJIS.map((em) => (
                <option key={em} value={em}>
                  {em}
                </option>
              ))}
            </select>
            <input
              ref={inputRef}
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="e.g. DSA, Ideas, Work..."
              className="flex-1 min-w-0 rounded-lg bg-stone-900 border border-white/15 px-2.5 py-1.5 text-xs text-white placeholder:text-stone-500 focus:outline-none focus:border-amber-300"
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-[10.5px] uppercase tracking-wider text-stone-400 font-semibold">
                Paper Color
              </span>
              <button
                type="button"
                onClick={() => setUseCustomColor((v) => !v)}
                className={`flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10.5px] transition-colors cursor-pointer ${
                  useCustomColor
                    ? 'bg-amber-400/20 text-amber-200 border border-amber-300/40'
                    : 'bg-white/[0.06] text-stone-300 hover:bg-white/10'
                }`}
              >
                <Palette className="w-3 h-3" />
                <span>Custom Color</span>
              </button>
            </div>

            {!useCustomColor ? (
              <div className="flex items-center gap-1.5 flex-wrap">
                {colorList.map((spec) => {
                  const swatch = resolvePalette(spec.id, colorList).swatch;
                  const active = newColorId === spec.id;
                  return (
                    <button
                      key={spec.id}
                      type="button"
                      title={spec.name}
                      onClick={() => setNewColorId(spec.id)}
                      className={`w-5 h-5 rounded-full transition-transform cursor-pointer border ${
                        active
                          ? 'scale-115 border-white ring-2 ring-amber-300/70'
                          : 'border-black/40 hover:scale-110'
                      }`}
                      style={{ backgroundColor: swatch }}
                    />
                  );
                })}
              </div>
            ) : (
              <div className="rounded-xl bg-white/[0.05] border border-white/10 p-2 space-y-1.5">
                <div className="flex items-center gap-2">
                  <span
                    className="w-6 h-6 rounded-full border border-white/40 shrink-0 shadow"
                    style={{ backgroundColor: customPreviewHex }}
                  />
                  <div className="flex-1 space-y-1">
                    <div className="flex items-center justify-between text-[10px] text-stone-400">
                      <span>Hue</span>
                      <span className="font-mono">{customHue}°</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={359}
                      value={customHue}
                      onChange={(e) => setCustomHue(Number(e.target.value))}
                      className="w-full h-1.5 rounded-full appearance-none cursor-pointer"
                      style={{
                        background:
                          'linear-gradient(to right, #f87171, #facc15, #4ade80, #38bdf8, #818cf8, #f472b6, #f87171)',
                      }}
                    />
                  </div>
                </div>
                <div className="space-y-0.5">
                  <div className="flex items-center justify-between text-[10px] text-stone-400">
                    <span>Saturation</span>
                    <span className="font-mono">{customSat}%</span>
                  </div>
                  <input
                    type="range"
                    min={15}
                    max={100}
                    value={customSat}
                    onChange={(e) => setCustomSat(Number(e.target.value))}
                    className="w-full h-1.5 accent-amber-300 cursor-pointer"
                  />
                </div>
              </div>
            )}
          </div>

          <button
            type="submit"
            className="w-full py-1.5 rounded-xl bg-amber-300 hover:bg-amber-200 text-stone-950 font-semibold text-xs shadow transition-colors cursor-pointer"
          >
            Create &amp; Open Note
          </button>
        </form>
      )}

      {/* Above-Icon Hover Bridge + Tooltip + macOS-Style Dot Capsule */}
      {mode === 'expanded' && (
        <div
          className="flex flex-col items-center pb-[10px]"
          onMouseEnter={openExpanded}
        >
          {/* Floating Micro-Tooltip Pill */}
          <div className="h-[22px] mb-1.5 flex items-center justify-center pointer-events-none">
            <div
              className={`px-2 py-0.5 rounded-full bg-stone-950/92 border border-white/15 text-stone-100 text-[10.5px] font-medium shadow-lg whitespace-nowrap transition-all duration-150 ${
                hoveredLabel
                  ? 'opacity-100 translate-y-0 scale-100'
                  : 'opacity-0 translate-y-1 scale-95'
              }`}
            >
              {hoveredLabel || '\u00A0'}
            </div>
          </div>

          {/* Frosted macOS-Style Dot Capsule */}
          <div
            className={`quick-dock-popup ${
              popupVisible ? 'quick-dock-popup-open' : 'quick-dock-popup-closed'
            } h-[30px] px-2 rounded-full bg-stone-950/92 backdrop-blur-xl border border-white/15 shadow-[0_10px_28px_rgba(0,0,0,0.55)] flex items-center gap-0.5`}
          >
            {topics.map((topic, idx) => {
              const swatch = resolvePalette(topic.color, colorList).swatch;
              return (
                <button
                  key={topic.id}
                  type="button"
                  onClick={() => handleDotClick(topic)}
                  onMouseEnter={() => setHoveredLabel(`${topic.emoji} ${topic.name}`)}
                  onMouseLeave={() => setHoveredLabel(null)}
                  className="w-[21px] h-[21px] flex items-center justify-center group cursor-pointer shrink-0"
                  title={`New ${topic.name} note`}
                >
                  <span
                    className={`quick-dock-dot w-[12.5px] h-[12.5px] rounded-full border border-black/20 group-hover:scale-125 group-active:scale-95 ${
                      popupVisible ? 'opacity-100 scale-100' : 'opacity-0 scale-50'
                    }`}
                    style={{
                      backgroundColor: swatch,
                      transitionDelay: popupVisible ? `${idx * 22}ms` : '0ms',
                    }}
                  />
                </button>
              );
            })}

            {/* Hairline Divider */}
            <span className="w-px h-3 mx-1 bg-white/15 shrink-0" />

            {/* Compact + New Category Button */}
            <button
              type="button"
              onClick={openCreating}
              onMouseEnter={() => setHoveredLabel('+ New Category')}
              onMouseLeave={() => setHoveredLabel(null)}
              className="w-[18px] h-[18px] rounded-full bg-white/12 hover:bg-amber-300 hover:text-stone-950 text-stone-200 flex items-center justify-center transition-all duration-150 hover:scale-110 active:scale-95 cursor-pointer shrink-0"
              title="Create new category"
            >
              <Plus className="w-2.5 h-2.5" strokeWidth={2.75} />
            </button>
          </div>
        </div>
      )}

      {/* Stationary Bottom Windows 11 Taskbar Icon */}
      <button
        type="button"
        onMouseEnter={() => {
          if (mode !== 'creating') openExpanded();
        }}
        onClick={() => {
          bridge.openHub();
          collapseSmooth();
        }}
        onContextMenu={(e) => {
          e.preventDefault();
          bridge.showQuickDockContextMenu();
        }}
        title="Hover for quick notes • Click to open Hub • Right-click for menu"
        className={`w-[40px] h-[40px] rounded-lg flex items-center justify-center transition-colors duration-150 cursor-pointer shrink-0 ${
          mode !== 'collapsed' ? 'bg-white/[0.1]' : 'bg-transparent hover:bg-white/[0.09]'
        }`}
      >
        <svg viewBox="0 0 24 24" className="w-[22px] h-[22px]">
          {/* Mini Tape */}
          <rect x="8" y="1.5" width="8" height="3.2" rx="0.6" fill="rgba(255,248,220,0.88)" />
          {/* Sticky Note Body */}
          <path
            d="M3.5 4.2 H20.5 V16.2 L15.7 21 H3.5 Z"
            fill="#FBE87E"
            stroke="#B4931E"
            strokeWidth="0.9"
            strokeLinejoin="round"
          />
          {/* Curled Corner Fold */}
          <path d="M15.7 21 V16.2 H20.5 Z" fill="#E3C341" />
          {/* Mini Ruled Lines */}
          <line x1="6.8" y1="9.5" x2="17.2" y2="9.5" stroke="#B4931E" strokeWidth="1.2" strokeLinecap="round" opacity="0.65" />
          <line x1="6.8" y1="13" x2="16" y2="13" stroke="#B4931E" strokeWidth="1.2" strokeLinecap="round" opacity="0.65" />
          <line x1="6.8" y1="16.5" x2="12.8" y2="16.5" stroke="#B4931E" strokeWidth="1.2" strokeLinecap="round" opacity="0.65" />
        </svg>
      </button>
    </div>
  );
};
