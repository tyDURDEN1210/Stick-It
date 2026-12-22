import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronRight,
  Copy,
  GripVertical,
  Plus,
  Trash2,
} from 'lucide-react';
import { CALLOUT_ICONS, PaperPalette, SLASH_COMMANDS, SlashCommandDef } from '../constants/themes';
import { BlockType, FontStyleId, NoteBlock } from '../types';

interface EditableRichTextProps {
  html: string;
  placeholder?: string;
  className?: string;
  style?: React.CSSProperties;
  autoFocus?: boolean;
  onFocus?: () => void;
  onBlur?: () => void;
  onChange: (nextHtml: string, plainText: string) => void;
  onKeyDown?: (e: React.KeyboardEvent<HTMLDivElement>, el: HTMLDivElement) => void;
  registerRef?: (el: HTMLDivElement | null) => void;
}

const EditableRichText: React.FC<EditableRichTextProps> = ({
  html,
  placeholder = '',
  className = '',
  style,
  onFocus,
  onBlur,
  onChange,
  onKeyDown,
  registerRef,
}) => {
  const ref = useRef<HTMLDivElement | null>(null);
  const lastHtmlRef = useRef<string>(html);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    // Update DOM only if changed externally (or cleared by slash/markdown conversion)
    if (el.innerHTML !== html && (document.activeElement !== el || html === '' || !html.includes('/'))) {
      if (el.innerHTML !== html && lastHtmlRef.current !== html) {
        el.innerHTML = html;
        lastHtmlRef.current = html;
      }
    }
  }, [html]);

  useEffect(() => {
    if (ref.current && ref.current.innerHTML !== html) {
      ref.current.innerHTML = html;
      lastHtmlRef.current = html;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const setRefs = (el: HTMLDivElement | null) => {
    ref.current = el;
    registerRef?.(el);
  };

  return (
    <div
      ref={setRefs}
      contentEditable
      suppressContentEditableWarning
      data-placeholder={placeholder}
      className={`editable-block ${className}`}
      style={style}
      onFocus={onFocus}
      onBlur={onBlur}
      onInput={(e) => {
        const el = e.currentTarget;
        let nextHtml = el.innerHTML;
        if (nextHtml === '<br>') {
          nextHtml = '';
          el.innerHTML = '';
        }
        lastHtmlRef.current = nextHtml;
        onChange(nextHtml, el.innerText || '');
      }}
      onKeyDown={(e) => {
        // Inline code shortcut Ctrl+E
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'e') {
          e.preventDefault();
          const sel = window.getSelection();
          if (sel && sel.rangeCount > 0 && !sel.isCollapsed) {
            const text = sel.toString();
            document.execCommand('insertHTML', false, `<code>${text}</code>`);
          }
          return;
        }
        // Strikethrough Ctrl+Shift+S
        if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 's') {
          e.preventDefault();
          document.execCommand('strikeThrough');
          return;
        }
        if (ref.current && onKeyDown) {
          onKeyDown(e, ref.current);
        }
      }}
      onPaste={(e) => {
        e.preventDefault();
        const text = e.clipboardData.getData('text/plain');
        document.execCommand('insertText', false, text);
      }}
    />
  );
};

interface NotionBlockEditorProps {
  blocks: NoteBlock[];
  palette: PaperPalette;
  font: FontStyleId;
  fontSize?: number;
  onChange: (nextBlocks: NoteBlock[]) => void;
  compact?: boolean;
}

const CODE_LANGUAGES = [
  'typescript',
  'javascript',
  'python',
  'powershell',
  'json',
  'sql',
  'bash',
  'html',
  'css',
  'plain text',
];

export const NotionBlockEditor: React.FC<NotionBlockEditorProps> = ({
  blocks,
  palette,
  font,
  fontSize = 15,
  onChange,
  compact = false,
}) => {
  const blockRefs = useRef<Map<string, HTMLDivElement | HTMLTextAreaElement>>(new Map());
  const slashMenuRef = useRef<HTMLDivElement | null>(null);
  const blockMenuRef = useRef<HTMLDivElement | null>(null);
  const [slashState, setSlashState] = useState<{
    blockId: string;
    query: string;
    selectedIndex: number;
  } | null>(null);
  const [menuOpenForBlock, setMenuOpenForBlock] = useState<string | null>(null);
  const [copiedBlockId, setCopiedBlockId] = useState<string | null>(null);

  // Dismiss '/' slash menu or block menu immediately when clicking anywhere else on the note
  useEffect(() => {
    if (!slashState && !menuOpenForBlock) return;
    const handlePointerDown = (ev: PointerEvent) => {
      const target = ev.target as Node | null;
      if (slashState && slashMenuRef.current && target && !slashMenuRef.current.contains(target)) {
        setSlashState(null);
      }
      if (
        menuOpenForBlock &&
        blockMenuRef.current &&
        target &&
        !blockMenuRef.current.contains(target)
      ) {
        setMenuOpenForBlock(null);
      }
    };
    document.addEventListener('pointerdown', handlePointerDown, true);
    return () => document.removeEventListener('pointerdown', handlePointerDown, true);
  }, [slashState, menuOpenForBlock]);

  const filteredCommands = useMemo<SlashCommandDef[]>(() => {
    if (!slashState) return [];
    const q = slashState.query.toLowerCase().trim();
    if (!q) return SLASH_COMMANDS;
    return SLASH_COMMANDS.filter(
      (cmd) =>
        cmd.label.toLowerCase().includes(q) ||
        cmd.type.toLowerCase().includes(q) ||
        cmd.keywords.some((k) => k.includes(q))
    );
  }, [slashState]);

  const focusBlockAtEnd = useCallback((blockId: string) => {
    requestAnimationFrame(() => {
      const el = blockRefs.current.get(blockId);
      if (!el) return;
      el.focus();
      if (el instanceof HTMLTextAreaElement) {
        el.selectionStart = el.value.length;
        el.selectionEnd = el.value.length;
        return;
      }
      const range = document.createRange();
      range.selectNodeContents(el);
      range.collapse(false);
      const sel = window.getSelection();
      sel?.removeAllRanges();
      sel?.addRange(range);
    });
  }, []);

  const updateBlock = useCallback(
    (blockId: string, updater: (prev: NoteBlock) => NoteBlock) => {
      onChange(blocks.map((b) => (b.id === blockId ? updater(b) : b)));
    },
    [blocks, onChange]
  );

  const applySlashCommand = useCallback(
    (blockId: string, targetType: BlockType) => {
      const idx = blocks.findIndex((b) => b.id === blockId);
      if (idx === -1) return;
      const current = blocks[idx];

      // Strip trailing `/query` from content
      const cleanedContent = current.content.replace(/(?:^|\s)\/[a-zA-Z0-9_-]*$/, '').trim();

      if (targetType === 'divider') {
        const nextBlockId = `b-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
        const nextBlocks = [...blocks];
        nextBlocks.splice(
          idx,
          1,
          ...(cleanedContent
            ? [{ ...current, content: cleanedContent }]
            : []),
          { id: `div-${Date.now()}`, type: 'divider', content: '' },
          { id: nextBlockId, type: 'paragraph', content: '' }
        );
        setSlashState(null);
        onChange(nextBlocks);
        focusBlockAtEnd(nextBlockId);
        return;
      }

      const converted: NoteBlock = {
        ...current,
        type: targetType,
        content: cleanedContent,
        checked: targetType === 'todo' ? false : undefined,
        collapsed: targetType === 'toggle' ? false : undefined,
        details: targetType === 'toggle' ? current.details ?? '' : undefined,
        icon: targetType === 'callout' ? current.icon || '💡' : undefined,
        language: targetType === 'code' ? current.language || 'typescript' : undefined,
      };

      const el = blockRefs.current.get(blockId);
      if (el && !(el instanceof HTMLTextAreaElement)) {
        el.innerHTML = cleanedContent;
      }

      setSlashState(null);
      const next = [...blocks];
      next[idx] = converted;
      onChange(next);
      focusBlockAtEnd(blockId);
    },
    [blocks, focusBlockAtEnd, onChange]
  );

  const handleContentChange = (block: NoteBlock, nextHtml: string, plainText: string) => {
    // 1. Check live Markdown auto-triggers at start of block
    if (block.type === 'paragraph') {
      const markdownTriggers: { regex: RegExp; type: BlockType; checked?: boolean }[] = [
        { regex: /^#\s$/, type: 'h1' },
        { regex: /^##\s$/, type: 'h2' },
        { regex: /^###\s$/, type: 'h3' },
        { regex: /^\[\s?\]\s$/, type: 'todo', checked: false },
        { regex: /^\[x\]\s$/i, type: 'todo', checked: true },
        { regex: /^[-*]\s$/, type: 'bullet' },
        { regex: /^1\.\s$/, type: 'numbered' },
        { regex: /^>\s$/, type: 'toggle' },
        { regex: /^"\s$/, type: 'quote' },
        { regex: /^```$/, type: 'code' },
        { regex: /^---$/, type: 'divider' },
      ];

      for (const trig of markdownTriggers) {
        if (trig.regex.test(plainText)) {
          if (trig.type === 'divider') {
            const idx = blocks.findIndex((b) => b.id === block.id);
            const afterId = `b-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
            const next = [...blocks];
            next.splice(
              idx,
              1,
              { id: block.id, type: 'divider', content: '' },
              { id: afterId, type: 'paragraph', content: '' }
            );
            onChange(next);
            focusBlockAtEnd(afterId);
            return;
          }

          const el = blockRefs.current.get(block.id);
          if (el && !(el instanceof HTMLTextAreaElement)) {
            el.innerHTML = '';
          }
          updateBlock(block.id, (prev) => ({
            ...prev,
            type: trig.type,
            content: '',
            checked: trig.type === 'todo' ? !!trig.checked : undefined,
            collapsed: trig.type === 'toggle' ? false : undefined,
            icon: trig.type === 'callout' ? '💡' : undefined,
            language: trig.type === 'code' ? 'typescript' : undefined,
          }));
          setSlashState(null);
          focusBlockAtEnd(block.id);
          return;
        }
      }
    }

    // 2. Detect `/slash` trigger at end of typed text
    const slashMatch = plainText.match(/(?:^|\s)\/([a-zA-Z0-9_-]*)$/);
    if (slashMatch) {
      setSlashState((prev) => ({
        blockId: block.id,
        query: slashMatch[1] || '',
        selectedIndex: prev?.blockId === block.id ? 0 : 0,
      }));
    } else if (slashState?.blockId === block.id) {
      setSlashState(null);
    }

    updateBlock(block.id, (prev) => ({ ...prev, content: nextHtml }));
  };

  const insertBlockAfter = (index: number, type: BlockType = 'paragraph') => {
    const newId = `b-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
    const created: NoteBlock = {
      id: newId,
      type,
      content: '',
      checked: type === 'todo' ? false : undefined,
    };
    const next = [...blocks];
    next.splice(index + 1, 0, created);
    onChange(next);
    focusBlockAtEnd(newId);
  };

  const removeBlockAt = (index: number) => {
    if (blocks.length <= 1) {
      const only = blocks[0];
      const el = blockRefs.current.get(only.id);
      if (el && !(el instanceof HTMLTextAreaElement)) el.innerHTML = '';
      onChange([{ ...only, type: 'paragraph', content: '', checked: undefined }]);
      focusBlockAtEnd(only.id);
      return;
    }
    const prevBlock = blocks[Math.max(0, index - 1)];
    const next = blocks.filter((_, i) => i !== index);
    onChange(next);
    if (prevBlock) focusBlockAtEnd(prevBlock.id);
  };

  const handleBlockKeyDown = (
    e: React.KeyboardEvent<HTMLDivElement>,
    el: HTMLDivElement,
    block: NoteBlock,
    index: number
  ) => {
    // Handle Slash Command Menu keyboard navigation
    if (slashState && slashState.blockId === block.id && filteredCommands.length > 0) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSlashState((s) =>
          s ? { ...s, selectedIndex: (s.selectedIndex + 1) % filteredCommands.length } : null
        );
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSlashState((s) =>
          s
            ? {
                ...s,
                selectedIndex:
                  (s.selectedIndex - 1 + filteredCommands.length) % filteredCommands.length,
              }
            : null
        );
        return;
      }
      if (e.key === 'Enter' || e.key === 'Tab') {
        e.preventDefault();
        const chosen = filteredCommands[slashState.selectedIndex] || filteredCommands[0];
        if (chosen) {
          applySlashCommand(block.id, chosen.type);
        }
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        setSlashState(null);
        return;
      }
    }

    const plain = (el.innerText || '').trim();

    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      // Like Notion: pressing Enter on an empty list/todo/quote turns it back into normal paragraph
      if (!plain && ['todo', 'bullet', 'numbered', 'quote'].includes(block.type)) {
        updateBlock(block.id, (prev) => ({ ...prev, type: 'paragraph', checked: undefined }));
        return;
      }
      const nextType: BlockType = ['todo', 'bullet', 'numbered'].includes(block.type)
        ? block.type
        : 'paragraph';
      insertBlockAfter(index, nextType);
      return;
    }

    if (e.key === 'Backspace' && !plain) {
      if (block.type !== 'paragraph') {
        e.preventDefault();
        updateBlock(block.id, (prev) => ({
          ...prev,
          type: 'paragraph',
          checked: undefined,
          icon: undefined,
        }));
        return;
      }
      if (blocks.length > 1) {
        e.preventDefault();
        removeBlockAt(index);
        return;
      }
    }

    if (e.key === 'ArrowUp' && index > 0) {
      const sel = window.getSelection();
      if (sel && sel.anchorOffset === 0) {
        const prev = blocks[index - 1];
        if (prev && prev.type !== 'divider') {
          e.preventDefault();
          focusBlockAtEnd(prev.id);
        }
      }
    }

    if (e.key === 'ArrowDown' && index < blocks.length - 1) {
      const next = blocks[index + 1];
      if (next && next.type !== 'divider') {
        const sel = window.getSelection();
        const len = (el.innerText || '').length;
        if (sel && sel.anchorOffset >= len) {
          e.preventDefault();
          focusBlockAtEnd(next.id);
        }
      }
    }
  };

  // Compute numbered list ordinal per block
  const getNumberedOrdinal = (idx: number): number => {
    let count = 1;
    for (let i = idx - 1; i >= 0; i--) {
      if (blocks[i].type === 'numbered') count++;
      else break;
    }
    return count;
  };

  const opticalFactor = font === 'handwritten' ? 1.26 : 1;
  const compactFactor = compact ? 0.93 : 1;
  const bodyPx = Math.round(fontSize * opticalFactor * compactFactor);
  const h1Px = Math.round(bodyPx * 1.42);
  const h2Px = Math.round(bodyPx * 1.22);
  const h3Px = Math.round(bodyPx * 1.08);
  const subTextPx = Math.max(11, Math.round(fontSize * compactFactor * 0.86));
  const baseLineClass = font === 'handwritten' ? 'leading-[1.45]' : 'leading-[1.55]';
  const baseTextStyle: React.CSSProperties = {
    color: palette.ink,
    fontSize: `${bodyPx}px`,
  };

  return (
    <div
      className="relative flex flex-col gap-1 pb-4"
      onClick={() => {
        if (menuOpenForBlock) setMenuOpenForBlock(null);
      }}
    >
      {blocks.map((block, index) => {
        const isSlashHere = slashState?.blockId === block.id && filteredCommands.length > 0;

        return (
          <div key={block.id} className="group/block relative flex items-start gap-1">
            {/* Notion Hover Gutter Controls (+ & Drag/Actions Menu) */}
            <div className="app-no-drag flex items-center opacity-0 group-hover/block:opacity-100 transition-opacity pt-1 -ml-1 select-none shrink-0">
              <button
                type="button"
                title="Add block below"
                onClick={(e) => {
                  e.stopPropagation();
                  insertBlockAfter(index, 'paragraph');
                }}
                className="p-0.5 rounded hover:bg-black/10 transition-colors"
                style={{ color: palette.mutedInk }}
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                title="Change block type or delete"
                onClick={(e) => {
                  e.stopPropagation();
                  setMenuOpenForBlock(menuOpenForBlock === block.id ? null : block.id);
                }}
                className="p-0.5 rounded hover:bg-black/10 transition-colors"
                style={{ color: palette.mutedInk }}
              >
                <GripVertical className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Block Action Mini-Menu */}
            {menuOpenForBlock === block.id && (
              <div
                ref={blockMenuRef}
                onClick={(e) => e.stopPropagation()}
                className="app-no-drag absolute left-5 top-6 z-40 w-44 rounded-lg bg-stone-900/95 text-stone-100 shadow-xl border border-white/10 py-1 text-xs backdrop-blur-md"
              >
                <div className="px-2.5 py-1 text-[10px] uppercase tracking-wider text-stone-400 font-semibold">
                  Turn into
                </div>
                <div className="max-h-44 overflow-y-auto note-scroll">
                  {SLASH_COMMANDS.filter((c) => c.type !== 'divider').map((cmd) => (
                    <button
                      key={cmd.type}
                      type="button"
                      onClick={() => {
                        setMenuOpenForBlock(null);
                        applySlashCommand(block.id, cmd.type);
                      }}
                      className="w-full px-2.5 py-1.5 text-left flex items-center gap-2 hover:bg-white/10 transition-colors"
                    >
                      <span className="w-5 text-center font-mono text-[11px] opacity-80">
                        {cmd.badge}
                      </span>
                      <span>{cmd.label}</span>
                    </button>
                  ))}
                </div>
                <div className="border-t border-white/10 mt-1 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpenForBlock(null);
                      removeBlockAt(index);
                    }}
                    className="w-full px-2.5 py-1.5 text-left flex items-center gap-2 text-rose-300 hover:bg-rose-500/20 transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Delete block</span>
                  </button>
                </div>
              </div>
            )}

            {/* Main Block Content by Type */}
            <div className="flex-1 min-w-0">
              {block.type === 'h1' && (
                <EditableRichText
                  html={block.content}
                  placeholder="Heading 1"
                  className={
                    font === 'handwritten'
                      ? 'font-bold leading-tight mt-1'
                      : 'font-bold tracking-tight leading-snug mt-1'
                  }
                  style={{ color: palette.ink, fontSize: `${h1Px}px` }}
                  registerRef={(el) => {
                    if (el) blockRefs.current.set(block.id, el);
                  }}
                  onChange={(h, p) => handleContentChange(block, h, p)}
                  onKeyDown={(e, el) => handleBlockKeyDown(e, el, block, index)}
                />
              )}

              {block.type === 'h2' && (
                <EditableRichText
                  html={block.content}
                  placeholder="Heading 2"
                  className={
                    font === 'handwritten'
                      ? 'font-bold leading-tight mt-0.5'
                      : 'font-semibold tracking-tight leading-snug mt-0.5'
                  }
                  style={{ color: palette.ink, fontSize: `${h2Px}px` }}
                  registerRef={(el) => {
                    if (el) blockRefs.current.set(block.id, el);
                  }}
                  onChange={(h, p) => handleContentChange(block, h, p)}
                  onKeyDown={(e, el) => handleBlockKeyDown(e, el, block, index)}
                />
              )}

              {block.type === 'h3' && (
                <EditableRichText
                  html={block.content}
                  placeholder="Heading 3"
                  className="font-semibold leading-snug"
                  style={{ color: palette.ink, fontSize: `${h3Px}px` }}
                  registerRef={(el) => {
                    if (el) blockRefs.current.set(block.id, el);
                  }}
                  onChange={(h, p) => handleContentChange(block, h, p)}
                  onKeyDown={(e, el) => handleBlockKeyDown(e, el, block, index)}
                />
              )}

              {block.type === 'paragraph' && (
                <EditableRichText
                  html={block.content}
                  placeholder={index === 0 ? "Type '/' for Notion blocks, or just write..." : "Type '/' for commands..."}
                  className={baseLineClass}
                  style={baseTextStyle}
                  registerRef={(el) => {
                    if (el) blockRefs.current.set(block.id, el);
                  }}
                  onChange={(h, p) => handleContentChange(block, h, p)}
                  onKeyDown={(e, el) => handleBlockKeyDown(e, el, block, index)}
                />
              )}

              {block.type === 'todo' && (
                <div className="flex items-start gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      updateBlock(block.id, (prev) => ({ ...prev, checked: !prev.checked }))
                    }
                    className="app-no-drag mt-1.5 w-4 h-4 rounded-[4px] border flex items-center justify-center shrink-0 transition-all cursor-pointer"
                    style={{
                      borderColor: block.checked ? palette.accent : palette.mutedInk,
                      backgroundColor: block.checked ? palette.accent : 'rgba(255,255,255,0.38)',
                      color: '#fff',
                    }}
                  >
                    {block.checked && <Check className="w-3 h-3 stroke-[3]" />}
                  </button>
                  <EditableRichText
                    html={block.content}
                    placeholder="To-do item"
                    className={`flex-1 ${baseLineClass} ${
                      block.checked ? 'line-through opacity-55' : ''
                    }`}
                    style={baseTextStyle}
                    registerRef={(el) => {
                      if (el) blockRefs.current.set(block.id, el);
                    }}
                    onChange={(h, p) => handleContentChange(block, h, p)}
                    onKeyDown={(e, el) => handleBlockKeyDown(e, el, block, index)}
                  />
                </div>
              )}

              {block.type === 'bullet' && (
                <div className="flex items-start gap-2">
                  <span
                    className="mt-2 w-1.5 h-1.5 rounded-full shrink-0"
                    style={{ backgroundColor: palette.ink }}
                  />
                  <EditableRichText
                    html={block.content}
                    placeholder="List item"
                    className={`flex-1 ${baseLineClass}`}
                    style={baseTextStyle}
                    registerRef={(el) => {
                      if (el) blockRefs.current.set(block.id, el);
                    }}
                    onChange={(h, p) => handleContentChange(block, h, p)}
                    onKeyDown={(e, el) => handleBlockKeyDown(e, el, block, index)}
                  />
                </div>
              )}

              {block.type === 'numbered' && (
                <div className="flex items-start gap-1.5">
                  <span
                    className={`${baseLineClass} font-semibold shrink-0 min-w-[18px] select-none`}
                    style={{ color: palette.mutedInk, fontSize: `${bodyPx}px` }}
                  >
                    {getNumberedOrdinal(index)}.
                  </span>
                  <EditableRichText
                    html={block.content}
                    placeholder="Step"
                    className={`flex-1 ${baseLineClass}`}
                    style={baseTextStyle}
                    registerRef={(el) => {
                      if (el) blockRefs.current.set(block.id, el);
                    }}
                    onChange={(h, p) => handleContentChange(block, h, p)}
                    onKeyDown={(e, el) => handleBlockKeyDown(e, el, block, index)}
                  />
                </div>
              )}

              {block.type === 'toggle' && (
                <div className="rounded-md">
                  <div className="flex items-start gap-1">
                    <button
                      type="button"
                      onClick={() =>
                        updateBlock(block.id, (prev) => ({ ...prev, collapsed: !prev.collapsed }))
                      }
                      className="app-no-drag mt-1 p-0.5 rounded hover:bg-black/10 transition-transform cursor-pointer"
                      style={{
                        color: palette.ink,
                        transform: block.collapsed ? 'rotate(0deg)' : 'rotate(90deg)',
                      }}
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>
                    <EditableRichText
                      html={block.content}
                      placeholder="Toggle title"
                      className={`flex-1 font-semibold ${baseLineClass}`}
                      style={baseTextStyle}
                      registerRef={(el) => {
                        if (el) blockRefs.current.set(block.id, el);
                      }}
                      onChange={(h, p) => handleContentChange(block, h, p)}
                      onKeyDown={(e, el) => handleBlockKeyDown(e, el, block, index)}
                    />
                  </div>
                  {!block.collapsed && (
                    <div
                      className="ml-5 mt-1 pl-2.5 border-l-2"
                      style={{ borderColor: palette.border }}
                    >
                      <textarea
                        rows={2}
                        value={block.details || ''}
                        placeholder="Add nested toggle notes..."
                        onChange={(e) =>
                          updateBlock(block.id, (prev) => ({ ...prev, details: e.target.value }))
                        }
                        className="app-no-drag w-full bg-black/[0.035] rounded px-2 py-1 leading-relaxed resize-y focus:outline-none"
                        style={{
                          color: palette.ink,
                          fontFamily: 'inherit',
                          fontSize: `${subTextPx}px`,
                        }}
                      />
                    </div>
                  )}
                </div>
              )}

              {block.type === 'callout' && (
                <div
                  className="flex items-start gap-2 rounded-lg px-2.5 py-2 my-0.5 border"
                  style={{
                    backgroundColor: palette.badgeBg,
                    borderColor: palette.border,
                  }}
                >
                  <button
                    type="button"
                    title="Click to cycle callout icon"
                    onClick={() => {
                      const currIdx = CALLOUT_ICONS.indexOf(block.icon || '💡');
                      const nextIcon = CALLOUT_ICONS[(currIdx + 1) % CALLOUT_ICONS.length];
                      updateBlock(block.id, (prev) => ({ ...prev, icon: nextIcon }));
                    }}
                    className="app-no-drag text-base leading-none mt-0.5 hover:scale-110 transition-transform cursor-pointer select-none"
                  >
                    {block.icon || '💡'}
                  </button>
                  <EditableRichText
                    html={block.content}
                    placeholder="Callout highlight..."
                    className={`flex-1 ${baseLineClass}`}
                    style={baseTextStyle}
                    registerRef={(el) => {
                      if (el) blockRefs.current.set(block.id, el);
                    }}
                    onChange={(h, p) => handleContentChange(block, h, p)}
                    onKeyDown={(e, el) => handleBlockKeyDown(e, el, block, index)}
                  />
                </div>
              )}

              {block.type === 'quote' && (
                <div
                  className="pl-3 py-0.5 my-0.5 border-l-[3px] italic"
                  style={{ borderColor: palette.accent }}
                >
                  <EditableRichText
                    html={block.content}
                    placeholder="Captured quote..."
                    className={baseLineClass}
                    style={baseTextStyle}
                    registerRef={(el) => {
                      if (el) blockRefs.current.set(block.id, el);
                    }}
                    onChange={(h, p) => handleContentChange(block, h, p)}
                    onKeyDown={(e, el) => handleBlockKeyDown(e, el, block, index)}
                  />
                </div>
              )}

              {block.type === 'code' && (
                <div className="app-no-drag rounded-lg bg-stone-900/90 text-amber-50 p-2.5 my-1 shadow-inner border border-black/20 font-mono text-xs">
                  <div className="flex items-center justify-between mb-1.5 text-[10px] text-stone-400">
                    <select
                      value={block.language || 'typescript'}
                      onChange={(e) =>
                        updateBlock(block.id, (prev) => ({ ...prev, language: e.target.value }))
                      }
                      className="bg-transparent text-stone-300 hover:text-white focus:outline-none cursor-pointer"
                    >
                      {CODE_LANGUAGES.map((lang) => (
                        <option key={lang} value={lang} className="bg-stone-900 text-stone-100">
                          {lang}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(block.content || '');
                        setCopiedBlockId(block.id);
                        setTimeout(() => setCopiedBlockId(null), 1400);
                      }}
                      className="flex items-center gap-1 px-1.5 py-0.5 rounded hover:bg-white/10 text-stone-300 cursor-pointer"
                    >
                      {copiedBlockId === block.id ? (
                        <>
                          <Check className="w-3 h-3 text-emerald-400" />
                          <span className="text-emerald-300">Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3 h-3" />
                          <span>Copy</span>
                        </>
                      )}
                    </button>
                  </div>
                  <textarea
                    ref={(el) => {
                      if (el) blockRefs.current.set(block.id, el);
                    }}
                    rows={Math.max(2, (block.content || '').split('\n').length)}
                    value={block.content}
                    placeholder="// Write code snippet..."
                    onChange={(e) =>
                      updateBlock(block.id, (prev) => ({ ...prev, content: e.target.value }))
                    }
                    onKeyDown={(e) => {
                      if (e.key === 'Backspace' && !block.content && blocks.length > 1) {
                        e.preventDefault();
                        removeBlockAt(index);
                      }
                    }}
                    className="w-full bg-transparent text-amber-50 font-mono text-[12px] leading-relaxed resize-y focus:outline-none"
                  />
                </div>
              )}

              {block.type === 'divider' && (
                <div className="py-2 flex items-center gap-2">
                  <div
                    className="flex-1 h-[1.5px] rounded-full"
                    style={{
                      background: `linear-gradient(90deg, transparent 0%, ${palette.mutedInk}55 15%, ${palette.mutedInk}66 85%, transparent 100%)`,
                    }}
                  />
                  <button
                    type="button"
                    title="Remove divider"
                    onClick={() => removeBlockAt(index)}
                    className="app-no-drag opacity-0 group-hover/block:opacity-100 text-[10px] px-1 rounded hover:bg-black/10"
                    style={{ color: palette.mutedInk }}
                  >
                    ×
                  </button>
                </div>
              )}

              {/* Floating Notion `/` Slash Command Palette */}
              {isSlashHere && (
                <div
                  ref={slashMenuRef}
                  onClick={(e) => e.stopPropagation()}
                  className="app-no-drag relative z-50 mt-1.5 w-64 max-w-full rounded-xl bg-stone-900/96 text-stone-100 shadow-2xl border border-white/15 py-1.5 backdrop-blur-md"
                  style={{ fontFamily: "'Inter', system-ui, sans-serif" }}
                >
                  <div className="px-3 py-1 flex items-center justify-between text-[10px] uppercase tracking-wider text-stone-400 font-semibold border-b border-white/10">
                    <span>Notion Blocks</span>
                    <span className="font-mono text-[10px] text-amber-300/90">
                      /{slashState?.query}
                    </span>
                  </div>
                  <div className="max-h-52 overflow-y-auto note-scroll py-1">
                    {filteredCommands.map((cmd, cmdIdx) => {
                      const active = cmdIdx === slashState?.selectedIndex;
                      return (
                        <button
                          key={cmd.type}
                          type="button"
                          onMouseEnter={() =>
                            setSlashState((s) => (s ? { ...s, selectedIndex: cmdIdx } : null))
                          }
                          onMouseDown={(e) => {
                            e.preventDefault();
                            applySlashCommand(block.id, cmd.type);
                          }}
                          className={`w-full px-2.5 py-1.5 text-left flex items-center gap-2.5 transition-colors cursor-pointer ${
                            active ? 'bg-amber-400/20 text-amber-200' : 'hover:bg-white/10'
                          }`}
                        >
                          <span className="w-7 h-7 rounded-md bg-white/10 flex items-center justify-center font-mono text-xs font-semibold shrink-0">
                            {cmd.badge}
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className="text-xs font-medium leading-tight truncate">
                              {cmd.label}
                            </div>
                            <div className="text-[10.5px] text-stone-400 truncate">
                              {cmd.description}
                            </div>
                          </div>
                          <span className="text-[10px] font-mono text-stone-400 shrink-0">
                            {cmd.shortcut}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
};
