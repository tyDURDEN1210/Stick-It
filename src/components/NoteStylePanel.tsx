import React, { useRef, useState } from 'react';
import { Pencil, Plus, X } from 'lucide-react';
import {
  DEFAULT_COLOR_SPECS,
  DEFAULT_FONT_SIZE,
  FONT_STYLES,
  MAX_FONT_SIZE,
  MIN_FONT_SIZE,
  PAPER_TEXTURES,
  resolvePalette,
  TAPE_STYLES,
} from '../constants/themes';
import { bridge } from '../services/bridge';
import { CustomColorSpec, StickyNote } from '../types';
import { ColorGridPicker } from './ColorGridPicker';

interface NoteStylePanelProps {
  note: StickyNote;
  colors: CustomColorSpec[];
  showOpacity?: boolean;
  isStandaloneWindow?: boolean;
  onUpdateNote: (updated: StickyNote) => void;
  onColorsChange: (nextColors: CustomColorSpec[]) => void;
  onApplyColor: (noteId: string, colorId: string) => void;
  onClose: () => void;
}

export const NoteStylePanel: React.FC<NoteStylePanelProps> = ({
  note,
  colors,
  showOpacity = true,
  isStandaloneWindow = false,
  onUpdateNote,
  onColorsChange,
  onApplyColor,
  onClose,
}) => {
  const [editingColor, setEditingColor] = useState(false);
  const colorSaveTimerRef = useRef<number | null>(null);

  const colorList = colors && colors.length > 0 ? colors : DEFAULT_COLOR_SPECS;
  const activeColorSpec =
    colorList.find((c) => c.id === note.color) || colorList[0] || DEFAULT_COLOR_SPECS[0];

  const handleAddNewCustomColor = () => {
    const newSpec: CustomColorSpec = {
      id: `custom-${Date.now().toString(36)}`,
      name: `Custom ${Math.max(1, colorList.length - DEFAULT_COLOR_SPECS.length + 1)}`,
      h: (activeColorSpec.h + 45) % 360,
      s: 78,
      l: 84,
      isBuiltIn: false,
    };
    const nextColors = [...colorList, newSpec];
    onColorsChange(nextColors);
    onApplyColor(note.id, newSpec.id);
    setEditingColor(true);
  };

  const handleUpdateColorSpec = (updatedSpec: CustomColorSpec) => {
    const nextColors = colorList.map((c) => (c.id === updatedSpec.id ? updatedSpec : c));
    if (colorSaveTimerRef.current) window.clearTimeout(colorSaveTimerRef.current);
    colorSaveTimerRef.current = window.setTimeout(() => {
      onColorsChange(nextColors);
    }, 35);
  };

  const handleDeleteCustomColor = () => {
    if (activeColorSpec.isBuiltIn || colorList.length <= 1) return;
    const nextColors = colorList.filter((c) => c.id !== activeColorSpec.id);
    onColorsChange(nextColors);
    onApplyColor(note.id, nextColors[0].id);
    setEditingColor(false);
  };

  return (
    <div
      onClick={(e) => e.stopPropagation()}
      className={`w-[262px] rounded-2xl bg-stone-900/96 text-stone-100 shadow-2xl border border-white/15 flex flex-col overflow-hidden backdrop-blur-md ${
        isStandaloneWindow ? 'h-full max-h-full' : 'max-h-[82vh]'
      }`}
      style={{ fontFamily: "'Inter', system-ui, sans-serif" }}
    >
      {/* Draggable Title Strip */}
      <div
        className={`px-3.5 py-2.5 border-b border-white/10 bg-stone-950/60 flex items-center justify-between shrink-0 ${
          isStandaloneWindow ? 'app-drag' : ''
        }`}
      >
        <div className="flex items-center gap-2 min-w-0">
          <span
            className="w-3 h-3 rounded-full border border-white/40 shrink-0"
            style={{ backgroundColor: resolvePalette(note.color, colorList).swatch }}
          />
          <span className="text-xs font-semibold truncate">
            Style Studio {note.title ? `— ${note.title}` : ''}
          </span>
        </div>
        <button
          type="button"
          onClick={onClose}
          title="Close Style Studio"
          className="app-no-drag p-1 rounded-lg hover:bg-white/10 text-stone-400 hover:text-white cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Scrollable Body */}
      <div className="app-no-drag p-3.5 space-y-3.5 overflow-y-auto note-scroll text-xs flex-1">
        {/* Paper Color Swatches + Tune RGB Grid / Add */}
        <div>
          <div className="flex items-center justify-between mb-2">
            <span className="text-[10px] uppercase tracking-wider text-stone-400 font-semibold">
              Paper Color
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                title="Edit selected color with RGB grid & saturation"
                onClick={() => setEditingColor((v) => !v)}
                className={`flex items-center gap-1 px-2 py-0.5 rounded-md text-[10.5px] transition-colors cursor-pointer ${
                  editingColor
                    ? 'bg-amber-400/25 text-amber-200 font-medium'
                    : 'bg-white/[0.07] hover:bg-white/12 text-stone-300'
                }`}
              >
                <Pencil className="w-2.5 h-2.5" />
                <span>{editingColor ? 'Hide Grid' : 'RGB Tune'}</span>
              </button>
              <button
                type="button"
                title="Add a new custom color"
                onClick={handleAddNewCustomColor}
                className="flex items-center gap-0.5 px-2 py-0.5 rounded-md text-[10.5px] bg-white/[0.07] hover:bg-white/12 text-stone-300 cursor-pointer"
              >
                <Plus className="w-2.5 h-2.5" />
                <span>Add</span>
              </button>
            </div>
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            {colorList.map((spec) => {
              const p = resolvePalette(spec.id, colorList);
              const active = note.color === spec.id;
              return (
                <button
                  key={spec.id}
                  type="button"
                  title={`${spec.name} (double-click to tune RGB & saturation)`}
                  onClick={() => onApplyColor(note.id, spec.id)}
                  onDoubleClick={() => {
                    onApplyColor(note.id, spec.id);
                    setEditingColor(true);
                  }}
                  className={`w-6 h-6 rounded-full border-2 transition-transform cursor-pointer ${
                    active
                      ? 'border-white scale-110 shadow-md'
                      : 'border-black/25 hover:scale-105'
                  }`}
                  style={{ backgroundColor: p.swatch }}
                />
              );
            })}
          </div>

          {editingColor && (
            <ColorGridPicker
              spec={activeColorSpec}
              canDelete={!activeColorSpec.isBuiltIn}
              onChange={handleUpdateColorSpec}
              onDelete={handleDeleteCustomColor}
            />
          )}
        </div>

        {/* Font Vibe & Size — Live Preview on Uncovered Note! */}
        <div className="space-y-2.5">
          <div>
            <div className="text-[10px] uppercase tracking-wider text-stone-400 font-semibold mb-1.5">
              Font Vibe
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              {FONT_STYLES.map((fs) => (
                <button
                  key={fs.id}
                  type="button"
                  onClick={() => onUpdateNote({ ...note, font: fs.id })}
                  style={{ fontFamily: fs.family }}
                  className={`px-2 py-1.5 rounded-lg text-[12px] truncate transition-colors cursor-pointer border ${
                    note.font === fs.id
                      ? 'bg-amber-400/25 border-amber-300/40 text-amber-200 font-semibold'
                      : 'bg-white/[0.05] border-white/5 hover:bg-white/10 text-stone-300'
                  }`}
                >
                  {fs.label.split(' ')[0]}
                </button>
              ))}
            </div>
          </div>

          {/* Font Size Stepper + Slider */}
          <div>
            <div className="flex items-center justify-between text-[10px] uppercase tracking-wider text-stone-400 font-semibold mb-1">
              <span>Font Size</span>
              <button
                type="button"
                title="Click to reset to default (15px)"
                onClick={() => onUpdateNote({ ...note, fontSize: DEFAULT_FONT_SIZE })}
                className="font-mono text-stone-300 hover:text-amber-200 cursor-pointer"
              >
                {note.fontSize || DEFAULT_FONT_SIZE}px
              </button>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                title="Smaller text (Ctrl + -)"
                onClick={() =>
                  onUpdateNote({
                    ...note,
                    fontSize: Math.max(
                      MIN_FONT_SIZE,
                      (note.fontSize || DEFAULT_FONT_SIZE) - 1
                    ),
                  })
                }
                className="w-7 h-6 rounded-md bg-white/[0.06] hover:bg-white/12 border border-white/10 text-[11px] font-semibold text-stone-200 cursor-pointer shrink-0"
              >
                A-
              </button>
              <input
                type="range"
                min={MIN_FONT_SIZE}
                max={MAX_FONT_SIZE}
                step={1}
                value={note.fontSize || DEFAULT_FONT_SIZE}
                onChange={(e) =>
                  onUpdateNote({ ...note, fontSize: Number(e.target.value) })
                }
                className="flex-1 accent-amber-400 cursor-pointer"
              />
              <button
                type="button"
                title="Larger text (Ctrl + +)"
                onClick={() =>
                  onUpdateNote({
                    ...note,
                    fontSize: Math.min(
                      MAX_FONT_SIZE,
                      (note.fontSize || DEFAULT_FONT_SIZE) + 1
                    ),
                  })
                }
                className="w-7 h-6 rounded-md bg-white/[0.06] hover:bg-white/12 border border-white/10 text-[12px] font-semibold text-stone-200 cursor-pointer shrink-0"
              >
                A+
              </button>
            </div>
          </div>
        </div>

        {/* Tape & Pin Picker */}
        <div>
          <div className="text-[10px] uppercase tracking-wider text-stone-400 font-semibold mb-1.5">
            Tape & Pin Style
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            {TAPE_STYLES.map((ts) => (
              <button
                key={ts.id}
                type="button"
                onClick={() => onUpdateNote({ ...note, tape: ts.id })}
                className={`px-2.5 py-1.5 rounded-lg text-left text-[11px] truncate transition-colors cursor-pointer border ${
                  note.tape === ts.id
                    ? 'bg-amber-400/25 border-amber-300/40 text-amber-200 font-medium'
                    : 'bg-white/[0.05] border-white/5 hover:bg-white/10 text-stone-300'
                }`}
              >
                {ts.label}
              </button>
            ))}
          </div>
        </div>

        {/* Paper Surface Lines/Dots */}
        <div>
          <div className="text-[10px] uppercase tracking-wider text-stone-400 font-semibold mb-1.5">
            Paper Surface
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            {PAPER_TEXTURES.map((pt) => (
              <button
                key={pt.id}
                type="button"
                onClick={() => onUpdateNote({ ...note, texture: pt.id })}
                className={`px-2.5 py-1.5 rounded-lg text-[11px] transition-colors cursor-pointer border ${
                  note.texture === pt.id
                    ? 'bg-amber-400/25 border-amber-300/40 text-amber-200 font-medium'
                    : 'bg-white/[0.05] border-white/5 hover:bg-white/10 text-stone-300'
                }`}
              >
                {pt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Window Opacity Slider */}
        {showOpacity && (
          <div>
            <div className="flex items-center justify-between text-[10px] uppercase tracking-wider text-stone-400 font-semibold mb-1">
              <span>Note Opacity</span>
              <span>{Math.round((note.opacity || 1) * 100)}%</span>
            </div>
            <input
              type="range"
              min={45}
              max={100}
              value={Math.round((note.opacity || 1) * 100)}
              onChange={(e) => {
                const val = Number(e.target.value) / 100;
                bridge.setNoteOpacity(note.id, val);
              }}
              className="w-full accent-amber-400 cursor-pointer"
            />
          </div>
        )}
      </div>
    </div>
  );
};
