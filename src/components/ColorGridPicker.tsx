import React, { useCallback, useEffect, useRef, useState } from 'react';
import { RotateCcw, Trash2 } from 'lucide-react';
import {
  DEFAULT_COLOR_SPECS,
  hexToRgb,
  hslToHex,
  hslToRgb,
  rgbToHsl,
} from '../constants/themes';
import { CustomColorSpec } from '../types';

interface ColorGridPickerProps {
  spec: CustomColorSpec;
  canDelete: boolean;
  onChange: (updated: CustomColorSpec) => void;
  onDelete?: () => void;
}

const GRID_W = 216;
const GRID_H = 104;
const MIN_L = 16;
const MAX_L = 95;

export const ColorGridPicker: React.FC<ColorGridPickerProps> = ({
  spec,
  canDelete,
  onChange,
  onDelete,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const latestSpecRef = useRef(spec);
  latestSpecRef.current = spec;

  const currentHex = hslToHex(spec.h, spec.s, spec.l);
  const currentRgb = hslToRgb(spec.h, spec.s, spec.l);
  const [hexInput, setHexInput] = useState(currentHex);

  useEffect(() => {
    setHexInput(hslToHex(spec.h, spec.s, spec.l));
  }, [spec.h, spec.s, spec.l]);

  // Paint smooth 2D RGB Spectrum Grid at the current variable Saturation
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const img = ctx.createImageData(GRID_W, GRID_H);
    const data = img.data;
    const sat = spec.s;

    for (let y = 0; y < GRID_H; y++) {
      const l = MAX_L - (y / (GRID_H - 1)) * (MAX_L - MIN_L);
      for (let x = 0; x < GRID_W; x++) {
        const h = (x / (GRID_W - 1)) * 360;
        const { r, g, b } = hslToRgb(h, sat, l);
        const idx = (y * GRID_W + x) * 4;
        data[idx] = r;
        data[idx + 1] = g;
        data[idx + 2] = b;
        data[idx + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  }, [spec.s]);

  const pickFromCanvasEvent = useCallback(
    (clientX: number, clientY: number) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const rect = canvas.getBoundingClientRect();
      const rx = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
      const ry = Math.max(0, Math.min(1, (clientY - rect.top) / rect.height));
      const h = Math.round(rx * 360);
      const l = Math.round(MAX_L - ry * (MAX_L - MIN_L));
      onChange({
        ...latestSpecRef.current,
        h,
        l,
      });
    },
    [onChange]
  );

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    pickFromCanvasEvent(e.clientX, e.clientY);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.buttons !== 1) return;
    pickFromCanvasEvent(e.clientX, e.clientY);
  };

  const handleRgbChannelChange = (channel: 'r' | 'g' | 'b', valStr: string) => {
    const num = Math.max(0, Math.min(255, Number(valStr) || 0));
    const nextRgb = { ...currentRgb, [channel]: num };
    const hsl = rgbToHsl(nextRgb.r, nextRgb.g, nextRgb.b);
    onChange({
      ...spec,
      h: hsl.h,
      s: hsl.s,
      l: Math.max(MIN_L, Math.min(MAX_L, hsl.l)),
    });
  };

  const markerXPercent = Math.max(0, Math.min(100, (spec.h / 360) * 100));
  const markerYPercent = Math.max(
    0,
    Math.min(100, ((MAX_L - spec.l) / (MAX_L - MIN_L)) * 100)
  );

  const builtInDefault = DEFAULT_COLOR_SPECS.find((d) => d.id === spec.id);

  return (
    <div className="mt-2 pt-2.5 border-t border-white/10 space-y-2.5">
      {/* Header: Color Name & Reset/Delete */}
      <div className="flex items-center justify-between gap-1.5">
        <input
          type="text"
          value={spec.name}
          onChange={(e) => onChange({ ...spec, name: e.target.value })}
          placeholder="Color name"
          className="flex-1 min-w-0 bg-white/[0.06] border border-white/10 rounded-md px-2 py-1 text-[11px] text-stone-100 focus:outline-none focus:border-amber-400/70"
        />
        {builtInDefault && (
          <button
            type="button"
            title="Reset to original color"
            onClick={() => onChange({ ...builtInDefault })}
            className="p-1 rounded-md hover:bg-white/10 text-stone-400 hover:text-stone-200 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        )}
        {canDelete && !spec.isBuiltIn && onDelete && (
          <button
            type="button"
            title="Delete custom color"
            onClick={onDelete}
            className="p-1 rounded-md hover:bg-rose-500/20 text-stone-400 hover:text-rose-300 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {/* 2D RGB Hue × Tone Spectrum Grid */}
      <div className="relative rounded-lg overflow-hidden border border-white/15 shadow-inner select-none">
        <canvas
          ref={canvasRef}
          width={GRID_W}
          height={GRID_H}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          className="w-full h-[96px] block cursor-crosshair touch-none"
        />
        {/* Selected Point Reticle */}
        <div
          className="pointer-events-none absolute w-3.5 h-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-[0_0_0_1px_rgba(0,0,0,0.55)]"
          style={{
            left: `${markerXPercent}%`,
            top: `${markerYPercent}%`,
            backgroundColor: currentHex,
          }}
        />
      </div>

      {/* Variable Saturation Slider */}
      <div>
        <div className="flex items-center justify-between text-[10px] text-stone-400 mb-1">
          <span>Saturation</span>
          <span className="font-mono text-stone-300">{spec.s}%</span>
        </div>
        <div className="relative flex items-center">
          <input
            type="range"
            min={0}
            max={100}
            value={spec.s}
            onChange={(e) => onChange({ ...spec, s: Number(e.target.value) })}
            className="w-full h-2 rounded-full appearance-none cursor-pointer"
            style={{
              background: `linear-gradient(90deg, ${hslToHex(spec.h, 0, spec.l)} 0%, ${hslToHex(
                spec.h,
                100,
                spec.l
              )} 100%)`,
            }}
          />
        </div>
      </div>

      {/* Compact HEX + R G B Fine-Tuning Row */}
      <div className="flex items-center gap-1 text-[10.5px] font-mono">
        <input
          type="text"
          value={hexInput}
          maxLength={7}
          onChange={(e) => {
            const val = e.target.value;
            setHexInput(val);
            const parsed = hexToRgb(val);
            if (parsed) {
              const hsl = rgbToHsl(parsed.r, parsed.g, parsed.b);
              onChange({
                ...spec,
                h: hsl.h,
                s: hsl.s,
                l: Math.max(MIN_L, Math.min(MAX_L, hsl.l)),
              });
            }
          }}
          className="w-[68px] bg-white/[0.06] border border-white/10 rounded px-1.5 py-0.5 text-stone-200 focus:outline-none focus:border-amber-400/70"
        />
        {(['r', 'g', 'b'] as const).map((ch) => (
          <label
            key={ch}
            className="flex-1 flex items-center bg-white/[0.06] border border-white/10 rounded px-1 py-0.5 text-stone-400"
          >
            <span className="uppercase text-[9px] mr-0.5">{ch}</span>
            <input
              type="number"
              min={0}
              max={255}
              value={currentRgb[ch]}
              onChange={(e) => handleRgbChannelChange(ch, e.target.value)}
              className="w-full bg-transparent text-stone-200 text-right focus:outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
            />
          </label>
        ))}
      </div>
    </div>
  );
};
