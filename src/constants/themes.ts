import {
  AppSettings,
  BlockType,
  CursorStyleId,
  CustomColorSpec,
  FontStyleId,
  NoteColorId,
  PaperTextureId,
  StickyNote,
  TapeStyleId,
  Topic,
} from '../types';

export const DEFAULT_FONT_SIZE = 15;
export const MIN_FONT_SIZE = 11;
export const MAX_FONT_SIZE = 30;

export const DEFAULT_APP_SETTINGS: AppSettings = {
  cursorStyle: 'pencil',
  cursorInHub: true,
  pinMode: 'always',
  newNotesFloatByDefault: true,
  doubleClickHeaderRollUp: false,
  keepNotesOnHubClose: true,
  corkboardTilt: true,
  launchAtStartup: false,
  newNoteShortcut: 'CommandOrControl+Shift+N',
  openHubShortcut: 'CommandOrControl+Shift+H',
  hotkeyTopicId: '',
  quickDockEnabled: true,
  defaultFont: 'handwritten',
  defaultFontSize: DEFAULT_FONT_SIZE,
  defaultTape: 'masking',
  defaultTexture: 'lined',
  defaultOpacity: 1,
};

export function formatShortcutLabel(accelerator?: string): string {
  if (!accelerator || !accelerator.trim()) return 'Off';
  return accelerator
    .split('+')
    .map((part) => {
      const p = part.trim();
      if (/^commandorcontrol$/i.test(p) || /^cmdorctrl$/i.test(p)) return 'Ctrl';
      if (/^super$/i.test(p) || /^meta$/i.test(p) || /^command$/i.test(p)) return 'Win';
      if (/^control$/i.test(p)) return 'Ctrl';
      if (/^arrow/i.test(p)) return p.replace(/^arrow/i, '');
      return p.length === 1 ? p.toUpperCase() : p;
    })
    .join('+');
}

export const CURSOR_STYLES: {
  id: CursorStyleId;
  label: string;
  description: string;
}[] = [
  { id: 'pencil', label: 'Hand-Drawn Pencil', description: 'Sketchy wooden pencil tip' },
  { id: 'fountain', label: 'Fountain Nib', description: 'Classic brass & ink pen' },
  { id: 'marker', label: 'Chisel Highlighter', description: 'Warm pastel studio marker' },
  { id: 'inkdot', label: 'Minimal Ink Dot', description: 'Clean precision dot reticle' },
  { id: 'system', label: 'Windows Default', description: 'Standard system arrow' },
];

export interface PaperPalette {
  id: NoteColorId;
  name: string;
  bgTop: string;
  bgBottom: string;
  bgFold: string;
  border: string;
  ink: string;
  mutedInk: string;
  accent: string;
  lineColor: string;
  badgeBg: string;
  swatch: string;
  isDarkPaper?: boolean;
}

export const DEFAULT_COLOR_SPECS: CustomColorSpec[] = [
  { id: 'canary', name: 'Classic Canary', h: 51, s: 94, l: 74, isBuiltIn: true },
  { id: 'blush', name: 'Blush Rose', h: 349, s: 88, l: 89, isBuiltIn: true },
  { id: 'mint', name: 'Matcha Sage', h: 130, s: 52, l: 86, isBuiltIn: true },
  { id: 'sky', name: 'Sky Mist', h: 207, s: 92, l: 88, isBuiltIn: true },
  { id: 'lavender', name: 'Lavender Milk', h: 257, s: 86, l: 90, isBuiltIn: true },
  { id: 'peach', name: 'Apricot Peach', h: 29, s: 92, l: 86, isBuiltIn: true },
  { id: 'kraft', name: 'Vintage Kraft', h: 38, s: 48, l: 78, isBuiltIn: true },
];

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

export function hslToRgb(h: number, s: number, l: number): { r: number; g: number; b: number } {
  const hn = ((h % 360) + 360) % 360;
  const sn = clamp(s, 0, 100) / 100;
  const ln = clamp(l, 0, 100) / 100;

  const c = (1 - Math.abs(2 * ln - 1)) * sn;
  const x = c * (1 - Math.abs(((hn / 60) % 2) - 1));
  const m = ln - c / 2;
  let r1 = 0, g1 = 0, b1 = 0;

  if (hn < 60) [r1, g1, b1] = [c, x, 0];
  else if (hn < 120) [r1, g1, b1] = [x, c, 0];
  else if (hn < 180) [r1, g1, b1] = [0, c, x];
  else if (hn < 240) [r1, g1, b1] = [0, x, c];
  else if (hn < 300) [r1, g1, b1] = [x, 0, c];
  else [r1, g1, b1] = [c, 0, x];

  return {
    r: Math.round((r1 + m) * 255),
    g: Math.round((g1 + m) * 255),
    b: Math.round((b1 + m) * 255),
  };
}

export function rgbToHsl(r: number, g: number, b: number): { h: number; s: number; l: number } {
  const rn = clamp(r, 0, 255) / 255;
  const gn = clamp(g, 0, 255) / 255;
  const bn = clamp(b, 0, 255) / 255;

  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;

  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case rn:
        h = (gn - bn) / d + (gn < bn ? 6 : 0);
        break;
      case gn:
        h = (bn - rn) / d + 2;
        break;
      case bn:
        h = (rn - gn) / d + 4;
        break;
    }
    h *= 60;
  }

  return {
    h: Math.round(h),
    s: Math.round(s * 100),
    l: Math.round(l * 100),
  };
}

export function rgbToHex(r: number, g: number, b: number): string {
  const toHex = (v: number) => clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`.toUpperCase();
}

export function hslToHex(h: number, s: number, l: number): string {
  const { r, g, b } = hslToRgb(h, s, l);
  return rgbToHex(r, g, b);
}

export function hexToRgb(hex: string): { r: number; g: number; b: number } | null {
  const cleaned = hex.trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{3}$/.test(cleaned)) {
    return {
      r: parseInt(cleaned[0] + cleaned[0], 16),
      g: parseInt(cleaned[1] + cleaned[1], 16),
      b: parseInt(cleaned[2] + cleaned[2], 16),
    };
  }
  if (/^[0-9a-fA-F]{6}$/.test(cleaned)) {
    return {
      r: parseInt(cleaned.slice(0, 2), 16),
      g: parseInt(cleaned.slice(2, 4), 16),
      b: parseInt(cleaned.slice(4, 6), 16),
    };
  }
  return null;
}

export function buildPaletteFromSpec(spec: CustomColorSpec): PaperPalette {
  const h = ((spec.h % 360) + 360) % 360;
  const s = clamp(spec.s, 0, 100);
  const l = clamp(spec.l, 12, 96);

  const topL = clamp(l + 4, 15, 98);
  const bottomL = clamp(l - 3, 10, 94);
  const foldL = clamp(l - 12, 6, 86);

  const bgTop = hslToHex(h, s, topL);
  const bgBottom = hslToHex(h, clamp(s + 3, 0, 100), bottomL);
  const bgFold = hslToHex(h, clamp(s + 5, 0, 100), foldL);
  const swatch = hslToHex(h, s, l);

  // Perceived relative luminance to choose crisp dark ink vs warm cream ink
  const { r, g, b } = hslToRgb(h, s, l);
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  const isDarkPaper = lum < 0.52;

  const ink = isDarkPaper
    ? hslToHex(h, clamp(Math.round(s * 0.22), 0, 25), 95)
    : hslToHex(h, clamp(Math.round(s * 0.42), 0, 48), 14);

  const mutedInk = isDarkPaper
    ? hslToHex(h, clamp(Math.round(s * 0.20), 0, 28), 74)
    : hslToHex(h, clamp(Math.round(s * 0.36), 0, 45), 37);

  const accent = isDarkPaper
    ? hslToHex(h, clamp(Math.max(s, 55), 0, 95), 68)
    : hslToHex(h, clamp(Math.max(s, 60), 0, 92), 38);

  const borderRgb = hslToRgb(h, clamp(s * 0.6, 0, 80), isDarkPaper ? clamp(l + 18, 25, 85) : clamp(l - 34, 15, 65));
  const border = `rgba(${borderRgb.r}, ${borderRgb.g}, ${borderRgb.b}, ${isDarkPaper ? 0.34 : 0.27})`;
  const lineColor = `rgba(${borderRgb.r}, ${borderRgb.g}, ${borderRgb.b}, ${isDarkPaper ? 0.22 : 0.16})`;
  const badgeBg = `rgba(${borderRgb.r}, ${borderRgb.g}, ${borderRgb.b}, ${isDarkPaper ? 0.24 : 0.13})`;

  return {
    id: spec.id,
    name: spec.name,
    bgTop,
    bgBottom,
    bgFold,
    border,
    ink,
    mutedInk,
    accent,
    lineColor,
    badgeBg,
    swatch,
    isDarkPaper,
  };
}

export const PAPER_PALETTES: Record<string, PaperPalette> = Object.fromEntries(
  DEFAULT_COLOR_SPECS.map((spec) => [spec.id, buildPaletteFromSpec(spec)])
);

export function resolvePalette(colorId: string, colors?: CustomColorSpec[]): PaperPalette {
  const list = colors && colors.length > 0 ? colors : DEFAULT_COLOR_SPECS;
  const found = list.find((c) => c.id === colorId);
  if (found) return buildPaletteFromSpec(found);
  return PAPER_PALETTES[colorId] || buildPaletteFromSpec(list[0] || DEFAULT_COLOR_SPECS[0]);
}

export const TAPE_STYLES: { id: TapeStyleId; label: string; preview: string }[] = [
  { id: 'masking', label: 'Masking Tape', preview: 'Cream crepe paper' },
  { id: 'scotch', label: 'Frosted Clear', preview: 'Translucent matte' },
  { id: 'double-corner', label: 'Corner Tapes', preview: 'Dual angled strips' },
  { id: 'washi-botanical', label: 'Botanical Washi', preview: 'Sage & gold leaf' },
  { id: 'washi-gingham', label: 'Gingham Washi', preview: 'Rose checkered' },
  { id: 'pushpin', label: 'Red Pushpin', preview: '3D thumbtack' },
];

export const PAPER_TEXTURES: { id: PaperTextureId; label: string }[] = [
  { id: 'plain', label: 'Matte Plain' },
  { id: 'lined', label: 'Ruled Lines' },
  { id: 'dots', label: 'Dot Grid' },
  { id: 'grid', label: 'Graph Grid' },
];

export const FONT_STYLES: { id: FontStyleId; label: string; family: string }[] = [
  { id: 'handwritten', label: 'Handwritten', family: "'Kalam', 'Caveat', cursive" },
  { id: 'sans', label: 'Notion Sans', family: "'Inter', system-ui, sans-serif" },
  { id: 'serif', label: 'Editorial Serif', family: "'Lora', Georgia, serif" },
];

export interface SlashCommandDef {
  type: BlockType;
  label: string;
  description: string;
  shortcut: string;
  keywords: string[];
  badge: string;
}

export const SLASH_COMMANDS: SlashCommandDef[] = [
  {
    type: 'paragraph',
    label: 'Text',
    description: 'Plain sticky note text block',
    shortcut: '/text',
    keywords: ['text', 'paragraph', 'p', 'plain'],
    badge: 'Aa',
  },
  {
    type: 'todo',
    label: 'To-do Checklist',
    description: 'Track tasks with an ink checkbox',
    shortcut: '[] ',
    keywords: ['todo', 'task', 'check', 'checkbox', 'list'],
    badge: '☑',
  },
  {
    type: 'h1',
    label: 'Heading 1',
    description: 'Large section heading',
    shortcut: '# ',
    keywords: ['h1', 'heading1', 'title', 'big'],
    badge: 'H1',
  },
  {
    type: 'h2',
    label: 'Heading 2',
    description: 'Medium topic sub-heading',
    shortcut: '## ',
    keywords: ['h2', 'heading2', 'subtitle'],
    badge: 'H2',
  },
  {
    type: 'h3',
    label: 'Heading 3',
    description: 'Compact section header',
    shortcut: '### ',
    keywords: ['h3', 'heading3', 'small'],
    badge: 'H3',
  },
  {
    type: 'bullet',
    label: 'Bulleted List',
    description: 'Quick bullet points',
    shortcut: '- ',
    keywords: ['bullet', 'ul', 'list', 'point'],
    badge: '•',
  },
  {
    type: 'numbered',
    label: 'Numbered List',
    description: 'Ordered step-by-step list',
    shortcut: '1. ',
    keywords: ['numbered', 'ol', 'ordered', 'number', 'steps'],
    badge: '1.',
  },
  {
    type: 'toggle',
    label: 'Toggle Section',
    description: 'Collapsible Notion toggle drawer',
    shortcut: '> ',
    keywords: ['toggle', 'collapse', 'expand', 'dropdown', 'details'],
    badge: '▸',
  },
  {
    type: 'callout',
    label: 'Callout Box',
    description: 'Highlighted note with custom emoji',
    shortcut: '/callout',
    keywords: ['callout', 'info', 'alert', 'box', 'highlight', 'tip'],
    badge: '💡',
  },
  {
    type: 'quote',
    label: 'Quote',
    description: 'Captured quote or key takeaway',
    shortcut: '" ',
    keywords: ['quote', 'blockquote', 'citation'],
    badge: '❝',
  },
  {
    type: 'code',
    label: 'Code Snippet',
    description: 'Monospace code block with copy button',
    shortcut: '```',
    keywords: ['code', 'snippet', 'pre', 'dev', 'terminal'],
    badge: '</>',
  },
  {
    type: 'divider',
    label: 'Divider Line',
    description: 'Pencil-drawn section separator',
    shortcut: '---',
    keywords: ['divider', 'hr', 'line', 'separator'],
    badge: '—',
  },
];

export const DEFAULT_TOPICS: Topic[] = [
  { id: 'topic-sample', name: 'Sample', emoji: '🗒️', color: 'canary' },
];

export const CALLOUT_ICONS = ['💡', '📌', '🔥', '✨', '⚠️', '🎯', '📎', '🧠', '💬', '✅'];

export function createDefaultNotes(): StickyNote[] {
  const now = new Date().toISOString();
  return [
    {
      id: 'note-sample-1',
      title: 'Sample Note',
      topicId: 'topic-sample',
      color: 'canary',
      tape: 'masking',
      texture: 'lined',
      font: 'handwritten',
      fontSize: DEFAULT_FONT_SIZE,
      isPinnedToDesktop: false,
      alwaysOnTop: true,
      isRolledUp: false,
      opacity: 1,
      rotation: -1.0,
      bounds: { width: 355, height: 390 },
      archived: false,
      createdAt: now,
      updatedAt: now,
      blocks: [
        {
          id: 'b-1',
          type: 'todo',
          checked: false,
          content: 'Click <b>Pin</b> above to stick this note onto your Windows desktop',
        },
        {
          id: 'b-2',
          type: 'todo',
          checked: false,
          content: 'Type <code>/</code> anywhere for Notion blocks, or click the palette icon to style',
        },
      ],
    },
  ];
}
