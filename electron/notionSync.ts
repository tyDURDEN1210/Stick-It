import {
  AppStateData,
  NoteBlock,
  NoteColorId,
  NotionTargetOption,
  StickyNote,
  TapeStyleId,
  Topic,
} from '../src/types';

const NOTION_API_BASE = 'https://api.notion.com/v1';
const NOTION_VERSION = '2022-06-28';
const NOTE_MARKER_PREFIX = 'https://stickit.app/note/';

const VALID_NOTION_LANGUAGES = new Set([
  'abap', 'arduino', 'bash', 'basic', 'c', 'clojure', 'coffeescript', 'c++', 'c#', 'css',
  'dart', 'diff', 'docker', 'elixir', 'elm', 'erlang', 'flow', 'fortran', 'f#', 'gherkin',
  'glsl', 'go', 'graphql', 'groovy', 'haskell', 'html', 'java', 'javascript', 'json', 'julia',
  'kotlin', 'latex', 'less', 'lisp', 'livescript', 'lua', 'makefile', 'markdown', 'markup',
  'matlab', 'mermaid', 'nix', 'objective-c', 'ocaml', 'pascal', 'perl', 'php', 'plain text',
  'powershell', 'prolog', 'protobuf', 'python', 'r', 'reason', 'ruby', 'rust', 'sass', 'scala',
  'scheme', 'scss', 'shell', 'sql', 'swift', 'typescript', 'vb.net', 'verilog', 'vhdl',
  'visual basic', 'webassembly', 'xml', 'yaml',
]);

async function notionRequest(
  apiKey: string,
  endpoint: string,
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE' = 'GET',
  body?: unknown
): Promise<any> {
  const cleanKey = apiKey.trim();
  const res = await fetch(`${NOTION_API_BASE}${endpoint}`, {
    method,
    headers: {
      Authorization: `Bearer ${cleanKey}`,
      'Notion-Version': NOTION_VERSION,
      'Content-Type': 'application/json',
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  const text = await res.text();
  let json: any = {};
  try {
    json = text ? JSON.parse(text) : {};
  } catch {
    json = { message: text };
  }

  if (!res.ok) {
    throw new Error(json?.message || `Notion API error (${res.status})`);
  }
  return json;
}

function decodeHtmlEntities(str: string): string {
  return str
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

interface RichSegment {
  text: string;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  strikethrough?: boolean;
  code?: boolean;
}

export function htmlToNotionRichText(html: string): any[] {
  if (!html) return [];
  const normalized = html.replace(/<br\s*\/?>/gi, '\n');
  const tokenRegex = /(<\/?(?:b|strong|i|em|u|s|strike|del|code)\b[^>]*>)/gi;
  const parts = normalized.split(tokenRegex);

  let bold = false;
  let italic = false;
  let underline = false;
  let strikethrough = false;
  let code = false;

  const segments: RichSegment[] = [];

  for (const part of parts) {
    if (!part) continue;
    const lower = part.toLowerCase();
    if (lower.startsWith('<')) {
      if (/^<(b|strong)\b/.test(lower)) bold = true;
      else if (/^<\/(b|strong)>/.test(lower)) bold = false;
      else if (/^<(i|em)\b/.test(lower)) italic = true;
      else if (/^<\/(i|em)>/.test(lower)) italic = false;
      else if (/^<u\b/.test(lower)) underline = true;
      else if (/^<\/u>/.test(lower)) underline = false;
      else if (/^<(s|strike|del)\b/.test(lower)) strikethrough = true;
      else if (/^<\/(s|strike|del)>/.test(lower)) strikethrough = false;
      else if (/^<code\b/.test(lower)) code = true;
      else if (/^<\/code>/.test(lower)) code = false;
      continue;
    }

    const stripped = decodeHtmlEntities(part.replace(/<[^>]+>/g, ''));
    if (!stripped) continue;

    for (let i = 0; i < stripped.length; i += 1900) {
      segments.push({
        text: stripped.slice(i, i + 1900),
        bold,
        italic,
        underline,
        strikethrough,
        code,
      });
    }
  }

  return segments.map((seg) => ({
    type: 'text',
    text: { content: seg.text },
    annotations: {
      bold: !!seg.bold,
      italic: !!seg.italic,
      underline: !!seg.underline,
      strikethrough: !!seg.strikethrough,
      code: !!seg.code,
      color: 'default',
    },
  }));
}

export function notionRichTextToHtml(richText: any[] | undefined): string {
  if (!Array.isArray(richText) || richText.length === 0) return '';
  return richText
    .map((item) => {
      let content = escapeHtml(item?.plain_text ?? item?.text?.content ?? '');
      content = content.replace(/\n/g, '<br>');
      const ann = item?.annotations || {};
      if (ann.code) content = `<code>${content}</code>`;
      if (ann.bold) content = `<b>${content}</b>`;
      if (ann.italic) content = `<i>${content}</i>`;
      if (ann.underline) content = `<u>${content}</u>`;
      if (ann.strikethrough) content = `<s>${content}</s>`;
      return content;
    })
    .join('');
}

export function localBlocksToNotionChildren(blocks: NoteBlock[], limit?: number): any[] {
  const children: any[] = [];

  for (const b of blocks) {
    if (b.type === 'divider') {
      children.push({ object: 'block', type: 'divider', divider: {} });
      continue;
    }

    if (b.type === 'code') {
      const rawText = decodeHtmlEntities(
        (b.content || '').replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '')
      );
      const langCandidate = (b.language || 'plain text').toLowerCase();
      const language = VALID_NOTION_LANGUAGES.has(langCandidate) ? langCandidate : 'plain text';
      children.push({
        object: 'block',
        type: 'code',
        code: {
          rich_text: rawText
            ? [{ type: 'text', text: { content: rawText.slice(0, 1950) } }]
            : [],
          language,
        },
      });
      continue;
    }

    const rich_text = htmlToNotionRichText(b.content);

    switch (b.type) {
      case 'h1':
        children.push({ object: 'block', type: 'heading_1', heading_1: { rich_text } });
        break;
      case 'h2':
        children.push({ object: 'block', type: 'heading_2', heading_2: { rich_text } });
        break;
      case 'h3':
        children.push({ object: 'block', type: 'heading_3', heading_3: { rich_text } });
        break;
      case 'todo':
        children.push({
          object: 'block',
          type: 'to_do',
          to_do: { rich_text, checked: !!b.checked },
        });
        break;
      case 'bullet':
        children.push({
          object: 'block',
          type: 'bulleted_list_item',
          bulleted_list_item: { rich_text },
        });
        break;
      case 'numbered':
        children.push({
          object: 'block',
          type: 'numbered_list_item',
          numbered_list_item: { rich_text },
        });
        break;
      case 'toggle': {
        const toggleChildren = b.details?.trim()
          ? [
              {
                object: 'block',
                type: 'paragraph',
                paragraph: { rich_text: htmlToNotionRichText(b.details) },
              },
            ]
          : undefined;
        children.push({
          object: 'block',
          type: 'toggle',
          toggle: {
            rich_text,
            ...(toggleChildren ? { children: toggleChildren } : {}),
          },
        });
        break;
      }
      case 'callout':
        children.push({
          object: 'block',
          type: 'callout',
          callout: {
            rich_text,
            icon: { type: 'emoji', emoji: b.icon || '💡' },
          },
        });
        break;
      case 'quote':
        children.push({
          object: 'block',
          type: 'quote',
          quote: { rich_text },
        });
        break;
      case 'paragraph':
      default:
        children.push({
          object: 'block',
          type: 'paragraph',
          paragraph: { rich_text },
        });
        break;
    }
  }

  return limit ? children.slice(0, limit) : children;
}

async function fetchAllRawBlockChildren(apiKey: string, blockId: string): Promise<any[]> {
  const all: any[] = [];
  let cursor: string | undefined = undefined;

  while (true) {
    const qs = cursor ? `?page_size=100&start_cursor=${encodeURIComponent(cursor)}` : '?page_size=100';
    const res = await notionRequest(apiKey, `/blocks/${blockId}/children${qs}`, 'GET');
    const results: any[] = res?.results || [];
    all.push(...results);
    if (!res?.has_more || !res?.next_cursor) break;
    cursor = res.next_cursor;
  }

  return all;
}

async function convertSingleNotionBlockToLocal(apiKey: string, item: any): Promise<NoteBlock | null> {
  const id = item.id || `nb-${Math.random().toString(36).slice(2, 9)}`;
  const t = item.type;

  if (t === 'child_page' || t === 'child_database') return null;

  if (t === 'divider') {
    return { id, type: 'divider', content: '' };
  } else if (t === 'heading_1') {
    return { id, type: 'h1', content: notionRichTextToHtml(item.heading_1?.rich_text) };
  } else if (t === 'heading_2') {
    return { id, type: 'h2', content: notionRichTextToHtml(item.heading_2?.rich_text) };
  } else if (t === 'heading_3') {
    return { id, type: 'h3', content: notionRichTextToHtml(item.heading_3?.rich_text) };
  } else if (t === 'to_do') {
    return {
      id,
      type: 'todo',
      checked: !!item.to_do?.checked,
      content: notionRichTextToHtml(item.to_do?.rich_text),
    };
  } else if (t === 'bulleted_list_item') {
    return {
      id,
      type: 'bullet',
      content: notionRichTextToHtml(item.bulleted_list_item?.rich_text),
    };
  } else if (t === 'numbered_list_item') {
    return {
      id,
      type: 'numbered',
      content: notionRichTextToHtml(item.numbered_list_item?.rich_text),
    };
  } else if (t === 'toggle') {
    let details = '';
    if (item.has_children) {
      try {
        const childRes = await notionRequest(apiKey, `/blocks/${item.id}/children?page_size=25`, 'GET');
        details = (childRes?.results || [])
          .map((c: any) => notionRichTextToHtml(c?.[c.type]?.rich_text))
          .filter(Boolean)
          .join('\n');
      } catch {
        // ignore toggle child error
      }
    }
    return {
      id,
      type: 'toggle',
      collapsed: false,
      content: notionRichTextToHtml(item.toggle?.rich_text),
      details,
    };
  } else if (t === 'callout') {
    return {
      id,
      type: 'callout',
      icon: item.callout?.icon?.emoji || '💡',
      content: notionRichTextToHtml(item.callout?.rich_text),
    };
  } else if (t === 'quote') {
    return {
      id,
      type: 'quote',
      content: notionRichTextToHtml(item.quote?.rich_text),
    };
  } else if (t === 'code') {
    const plain = (item.code?.rich_text || []).map((r: any) => r.plain_text || '').join('');
    return {
      id,
      type: 'code',
      language: item.code?.language || 'plain text',
      content: plain,
    };
  } else if (t === 'paragraph') {
    return {
      id,
      type: 'paragraph',
      content: notionRichTextToHtml(item.paragraph?.rich_text),
    };
  } else if (item?.[t]?.rich_text) {
    return {
      id,
      type: 'paragraph',
      content: notionRichTextToHtml(item[t].rich_text),
    };
  }
  return null;
}

async function fetchNotionBlocksAsLocal(apiKey: string, blockId: string): Promise<NoteBlock[]> {
  const results = await fetchAllRawBlockChildren(apiKey, blockId);
  const blocks: NoteBlock[] = [];

  for (const item of results) {
    const converted = await convertSingleNotionBlockToLocal(apiKey, item);
    if (converted) blocks.push(converted);
  }

  if (blocks.length === 0) {
    blocks.push({
      id: `b-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      type: 'paragraph',
      content: '',
    });
  }

  return blocks;
}

export function normalizeNotionId(input: string): string {
  const trimmed = input.trim();
  if (!trimmed) return '';

  const pathOnly = trimmed.split('?')[0].split('#')[0];

  const uuidMatch = pathOnly.match(
    /([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})/
  );
  if (uuidMatch) return uuidMatch[1].toLowerCase();

  const hex32Match = pathOnly.match(/([0-9a-fA-F]{32})(?:\/)?$/);
  if (hex32Match) {
    const h = hex32Match[1].toLowerCase();
    return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
  }
  return trimmed;
}

function sanitizeSelectOption(name: string): string {
  return name.replace(/,/g, ' ·').trim().slice(0, 95) || 'General';
}

function extractPlainTitle(titleArr: any[] | undefined): string {
  if (!Array.isArray(titleArr)) return 'Untitled';
  const joined = titleArr.map((t) => t?.plain_text || '').join('').trim();
  return joined || 'Untitled';
}

function extractPageObjectTitle(pageObj: any): string {
  const props = pageObj?.properties || {};
  const titleProp = Object.values(props).find((p: any) => p?.type === 'title') as any;
  return extractPlainTitle(titleProp?.title);
}

export async function testNotionConnection(apiKey: string): Promise<{
  ok: boolean;
  botName?: string;
  workspaceName?: string;
  databases: NotionTargetOption[];
  pages: NotionTargetOption[];
  error?: string;
}> {
  try {
    const me = await notionRequest(apiKey, '/users/me', 'GET');
    const search = await notionRequest(apiKey, '/search', 'POST', {
      page_size: 60,
      sort: { direction: 'descending', timestamp: 'last_edited_time' },
    });

    const databases: NotionTargetOption[] = [];
    const pages: NotionTargetOption[] = [];

    for (const item of search?.results || []) {
      if (item.archived) continue;
      if (item.object === 'database') {
        databases.push({
          id: item.id,
          title: extractPlainTitle(item.title),
          type: 'database',
          url: item.url,
        });
      } else if (item.object === 'page') {
        pages.push({
          id: item.id,
          title: extractPageObjectTitle(item),
          type: 'page',
          url: item.url,
        });
      }
    }

    return {
      ok: true,
      botName: me?.name || 'Notion Integration',
      workspaceName: me?.bot?.workspace_name || 'Connected Workspace',
      databases,
      pages,
    };
  } catch (err: any) {
    return {
      ok: false,
      databases: [],
      pages: [],
      error: err?.message || 'Failed to connect to Notion',
    };
  }
}

export async function createStickyNotesDatabase(
  apiKey: string,
  parentPageId: string,
  topics: Topic[]
): Promise<{
  ok: boolean;
  databaseId?: string;
  databaseName?: string;
  url?: string;
  error?: string;
}> {
  try {
    const db = await notionRequest(apiKey, '/databases', 'POST', {
      parent: { type: 'page_id', page_id: normalizeNotionId(parentPageId) },
      icon: { type: 'emoji', emoji: '🗒️' },
      title: [{ type: 'text', text: { content: 'Stick-It Sticky Notes' } }],
      properties: {
        Name: { title: {} },
        Topic: {
          select: {
            options: topics.map((t) => ({ name: sanitizeSelectOption(t.name) })),
          },
        },
        Color: {
          select: {
            options: [
              { name: 'canary', color: 'yellow' },
              { name: 'blush', color: 'pink' },
              { name: 'mint', color: 'green' },
              { name: 'sky', color: 'blue' },
              { name: 'lavender', color: 'purple' },
              { name: 'peach', color: 'orange' },
              { name: 'kraft', color: 'brown' },
            ],
          },
        },
        Tape: {
          select: {
            options: [
              { name: 'masking' },
              { name: 'scotch' },
              { name: 'double-corner' },
              { name: 'washi-botanical' },
              { name: 'washi-gingham' },
              { name: 'pushpin' },
            ],
          },
        },
        Pinned: { checkbox: {} },
        NoteAppId: { rich_text: {} },
      },
    });

    return {
      ok: true,
      databaseId: db.id,
      databaseName: extractPlainTitle(db.title),
      url: db.url,
    };
  } catch (err: any) {
    return {
      ok: false,
      error: err?.message || 'Could not create Notion database',
    };
  }
}

interface DbSchemaInfo {
  titlePropName: string;
  hasTopicSelect: boolean;
  hasColorSelect: boolean;
  hasTapeSelect: boolean;
  hasPinnedCheckbox: boolean;
  hasNoteAppIdText: boolean;
  databaseTitle: string;
}

async function inspectDatabaseSchema(apiKey: string, databaseId: string): Promise<DbSchemaInfo> {
  const db = await notionRequest(apiKey, `/databases/${databaseId.trim()}`, 'GET');
  const props = db?.properties || {};
  let titlePropName = 'Name';
  for (const [key, val] of Object.entries(props) as [string, any][]) {
    if (val?.type === 'title') {
      titlePropName = key;
      break;
    }
  }

  return {
    titlePropName,
    hasTopicSelect: props?.Topic?.type === 'select',
    hasColorSelect: props?.Color?.type === 'select',
    hasTapeSelect: props?.Tape?.type === 'select',
    hasPinnedCheckbox: props?.Pinned?.type === 'checkbox',
    hasNoteAppIdText: props?.NoteAppId?.type === 'rich_text',
    databaseTitle: extractPlainTitle(db?.title),
  };
}

function buildNotionProperties(
  note: StickyNote,
  topics: Topic[],
  schema: DbSchemaInfo
): Record<string, any> {
  const topic = topics.find((t) => t.id === note.topicId);
  const props: Record<string, any> = {
    [schema.titlePropName]: {
      title: [{ type: 'text', text: { content: note.title || 'Untitled Note' } }],
    },
  };

  if (schema.hasTopicSelect && topic) {
    props.Topic = { select: { name: sanitizeSelectOption(topic.name) } };
  }
  if (schema.hasColorSelect) {
    props.Color = { select: { name: sanitizeSelectOption(note.color) } };
  }
  if (schema.hasTapeSelect) {
    props.Tape = { select: { name: note.tape } };
  }
  if (schema.hasPinnedCheckbox) {
    props.Pinned = { checkbox: !!note.isPinnedToDesktop };
  }
  if (schema.hasNoteAppIdText) {
    props.NoteAppId = {
      rich_text: [{ type: 'text', text: { content: note.id } }],
    };
  }
  return props;
}

async function replaceRawPageBlocks(
  apiKey: string,
  pageId: string,
  newBlocks: any[]
): Promise<void> {
  const existing = await fetchAllRawBlockChildren(apiKey, pageId);
  // Delete existing non-subpage blocks in small batches of 4 for speed while respecting Notion rate limits
  const deletable = existing.filter(
    (b) => b.type !== 'child_page' && b.type !== 'child_database'
  );
  for (let i = 0; i < deletable.length; i += 4) {
    const batch = deletable.slice(i, i + 4);
    await Promise.all(
      batch.map((b) =>
        notionRequest(apiKey, `/blocks/${b.id}`, 'DELETE').catch(() => {})
      )
    );
  }

  // Append in chunks of 85 blocks (Notion allows max 100 blocks per PATCH call)
  for (let i = 0; i < newBlocks.length; i += 85) {
    const chunk = newBlocks.slice(i, i + 85);
    await notionRequest(apiKey, `/blocks/${pageId}/children`, 'PATCH', {
      children: chunk,
    });
  }
}

async function replacePageBlocks(apiKey: string, pageId: string, blocks: NoteBlock[]): Promise<void> {
  await replaceRawPageBlocks(apiKey, pageId, localBlocksToNotionChildren(blocks));
}

// ============================================================================
// CATEGORY NOTEBOOK MODE:
// Every Topic/Category (e.g., "CN") gets ONE single Notion Notebook Page.
// All sticky notes in that Category live inside that single Notion page,
// separated by a horizontal divider line (---) and formatted date of edit!
// ============================================================================

function formatEditDateLabel(isoString: string): string {
  try {
    const d = new Date(isoString);
    if (Number.isNaN(d.getTime())) return isoString;
    return d.toLocaleString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    });
  } catch {
    return isoString;
  }
}

function buildCategoryNotebookNotionBlocks(notesInTopic: StickyNote[]): any[] {
  if (notesInTopic.length === 0) {
    return [
      {
        object: 'block',
        type: 'paragraph',
        paragraph: {
          rich_text: [
            {
              type: 'text',
              text: { content: 'No active sticky notes in this category yet.' },
              annotations: { italic: true, color: 'gray' },
            },
          ],
        },
      },
    ];
  }

  const combined: any[] = [];

  notesInTopic.forEach((note, index) => {
    // Horizontal separator line between sticky notes!
    if (index > 0) {
      combined.push({
        object: 'block',
        type: 'divider',
        divider: {},
      });
    }

    // Note Title Heading
    const titleText = (note.title || '').trim() || `Note ${index + 1}`;
    combined.push({
      object: 'block',
      type: 'heading_2',
      heading_2: {
        rich_text: [
          {
            type: 'text',
            text: { content: titleText.slice(0, 1900) },
          },
        ],
      },
    });

    // Date of Edit stamp (with clean invisible note ID anchor on the 🗒️ icon for exact two-way sync!)
    combined.push({
      object: 'block',
      type: 'paragraph',
      paragraph: {
        rich_text: [
          {
            type: 'text',
            text: {
              content: '🗒️',
              link: { url: `${NOTE_MARKER_PREFIX}${encodeURIComponent(note.id)}` },
            },
          },
          {
            type: 'text',
            text: {
              content: `  Edited: ${formatEditDateLabel(note.updatedAt)}`,
            },
            annotations: {
              italic: true,
              color: 'gray',
            },
          },
        ],
      },
    });

    // All Notion blocks of this sticky note
    const bodyBlocks = localBlocksToNotionChildren(note.blocks);
    combined.push(...bodyBlocks);
  });

  return combined;
}

function extractNoteIdFromStampBlock(rawBlock: any): string | null {
  if (rawBlock?.type !== 'paragraph') return null;
  const rt: any[] = rawBlock?.paragraph?.rich_text || [];
  for (const seg of rt) {
    const url: string = seg?.href || seg?.text?.link?.url || '';
    if (url.startsWith(NOTE_MARKER_PREFIX)) {
      return decodeURIComponent(url.slice(NOTE_MARKER_PREFIX.length));
    }
  }
  const plain = rt.map((r) => r?.plain_text || '').join('').trim();
  if (/^🗒️\s*Edited:/i.test(plain)) {
    return '__STAMP_WITHOUT_ID__';
  }
  return null;
}

function isEmptyPlaceholderParagraph(rawBlock: any): boolean {
  if (rawBlock?.type !== 'paragraph') return false;
  const plain = (rawBlock?.paragraph?.rich_text || [])
    .map((r: any) => r?.plain_text || '')
    .join('')
    .trim();
  return plain === 'No active sticky notes in this category yet.';
}

interface ParsedNotebookSection {
  noteId?: string;
  title: string;
  rawBlocks: any[];
}

function splitRawBlocksIntoNoteSections(rawBlocks: any[]): ParsedNotebookSection[] {
  const cleaned = rawBlocks.filter(
    (b) =>
      b.type !== 'child_page' &&
      b.type !== 'child_database' &&
      !isEmptyPlaceholderParagraph(b)
  );
  if (cleaned.length === 0) return [];

  // Identify indices where each sticky note section starts
  interface Boundary {
    startIdx: number; // first block of section (heading or first content block)
    contentStartIdx: number; // first body block after header/date stamp
    dividerBeforeIdx?: number; // divider block right above this section (excluded from previous note's body)
    noteId?: string;
    title: string;
  }

  const boundaries: Boundary[] = [];

  for (let i = 0; i < cleaned.length; i++) {
    const stampId = extractNoteIdFromStampBlock(cleaned[i]);
    if (stampId) {
      const prev = i > 0 ? cleaned[i - 1] : null;
      const hasHeadingBefore =
        prev && (prev.type === 'heading_1' || prev.type === 'heading_2' || prev.type === 'heading_3');
      const headingIdx = hasHeadingBefore ? i - 1 : i;
      const title = hasHeadingBefore
        ? extractPlainTitle(prev[prev.type]?.rich_text)
        : 'Untitled Note';
      const maybeDividerIdx =
        headingIdx > 0 && cleaned[headingIdx - 1]?.type === 'divider'
          ? headingIdx - 1
          : undefined;

      boundaries.push({
        startIdx: headingIdx,
        contentStartIdx: i + 1,
        dividerBeforeIdx: maybeDividerIdx,
        noteId: stampId === '__STAMP_WITHOUT_ID__' ? undefined : stampId,
        title,
      });
    }
  }

  // Also detect brand-new user-typed sections added directly in Notion after a `---` divider + Heading!
  if (boundaries.length === 0) {
    // Entire page has freeform Notion content without stamps yet -> split on `divider` followed by a heading (or import as 1+ notes)
    let currentTitle = 'Untitled Note';
    let currentBlocks: any[] = [];
    const freeformSections: ParsedNotebookSection[] = [];

    for (let i = 0; i < cleaned.length; i++) {
      const blk = cleaned[i];
      if (blk.type === 'divider') {
        if (currentBlocks.length > 0 || currentTitle !== 'Untitled Note') {
          freeformSections.push({ title: currentTitle, rawBlocks: currentBlocks });
          currentTitle = 'Untitled Note';
          currentBlocks = [];
        }
        continue;
      }
      if (
        currentBlocks.length === 0 &&
        (blk.type === 'heading_1' || blk.type === 'heading_2' || blk.type === 'heading_3')
      ) {
        currentTitle = extractPlainTitle(blk[blk.type]?.rich_text);
        continue;
      }
      currentBlocks.push(blk);
    }
    if (currentBlocks.length > 0 || currentTitle !== 'Untitled Note') {
      freeformSections.push({ title: currentTitle, rawBlocks: currentBlocks });
    }
    return freeformSections;
  }

  const sections: ParsedNotebookSection[] = [];

  // Check if user added new blocks ABOVE the very first stamped note (followed by a divider)
  const firstBoundary = boundaries[0];
  const leadingEnd =
    firstBoundary.dividerBeforeIdx !== undefined
      ? firstBoundary.dividerBeforeIdx
      : firstBoundary.startIdx;
  if (leadingEnd > 0) {
    const leadingSlice = cleaned.slice(0, leadingEnd);
    let leadTitle = 'New Note from Notion';
    let bodySlice = leadingSlice;
    if (
      leadingSlice[0] &&
      ['heading_1', 'heading_2', 'heading_3'].includes(leadingSlice[0].type)
    ) {
      leadTitle = extractPlainTitle(leadingSlice[0][leadingSlice[0].type]?.rich_text);
      bodySlice = leadingSlice.slice(1);
    }
    if (bodySlice.length > 0) {
      sections.push({ title: leadTitle, rawBlocks: bodySlice });
    }
  }

  for (let bIdx = 0; bIdx < boundaries.length; bIdx++) {
    const b = boundaries[bIdx];
    const nextB = boundaries[bIdx + 1];
    const rawEnd = nextB
      ? nextB.dividerBeforeIdx !== undefined
        ? nextB.dividerBeforeIdx
        : nextB.startIdx
      : cleaned.length;

    const slice = cleaned.slice(b.contentStartIdx, rawEnd);

    // Check if the user added a trailing `---` divider + `## Heading` at the end of this note to create a brand-new note in Notion!
    let splitAt = -1;
    for (let k = 0; k < slice.length - 1; k++) {
      if (
        slice[k].type === 'divider' &&
        ['heading_1', 'heading_2', 'heading_3'].includes(slice[k + 1].type)
      ) {
        splitAt = k;
        break;
      }
    }

    if (splitAt === -1) {
      sections.push({
        noteId: b.noteId,
        title: b.title,
        rawBlocks: slice,
      });
    } else {
      sections.push({
        noteId: b.noteId,
        title: b.title,
        rawBlocks: slice.slice(0, splitAt),
      });
      // Remaining blocks after `divider + heading` become new notes!
      const tail = slice.slice(splitAt + 1);
      const extra = splitRawBlocksIntoNoteSections(tail);
      sections.push(...extra);
    }
  }

  return sections;
}

function normalizeTopicTitleForMatch(str: string): string {
  return str
    .replace(/[\p{Emoji_Presentation}\p{Extended_Pictographic}]/gu, '')
    .trim()
    .toLowerCase();
}

async function performCategoryNotebookSync(state: AppStateData): Promise<{
  ok: boolean;
  pushed: number;
  pulled: number;
  message: string;
  notes: StickyNote[];
  topics: Topic[];
  databaseName?: string;
  resolvedDatabaseId?: string;
}> {
  const { apiKey, databaseId } = state.notion;
  let targetId = normalizeNotionId(databaseId);

  // Determine whether the user connected a Parent Page (notebooks = subpages) or a Database (notebooks = 1 page row per category)
  let containerType = 'page' as 'page' | 'database';
  let containerTitle = 'Notion Notebooks';
  let dbSchema = null as DbSchemaInfo | null;

  const tryResolveTarget = async (candidateId: string): Promise<boolean> => {
    if (!candidateId) return false;
    try {
      const pageObj = await notionRequest(apiKey, `/pages/${candidateId}`, 'GET');
      if (pageObj && pageObj.id && !pageObj.archived) {
        containerType = 'page';
        containerTitle = extractPageObjectTitle(pageObj);
        targetId = pageObj.id;
        return true;
      }
    } catch {
      // try database next
    }
    try {
      dbSchema = await inspectDatabaseSchema(apiKey, candidateId);
      containerType = 'database';
      containerTitle = dbSchema.databaseTitle;
      targetId = candidateId;
      return true;
    } catch {
      return false;
    }
  };

  let resolved = await tryResolveTarget(targetId);

  // Auto-fallback: if the typed ID was blank or a Teamspace/unshared ID, automatically check if the user shared a page with the integration!
  if (!resolved) {
    try {
      const searchRes = await notionRequest(apiKey, '/search', 'POST', {
        page_size: 20,
        sort: { direction: 'descending', timestamp: 'last_edited_time' },
      });
      const results: any[] = (searchRes?.results || []).filter((r: any) => !r.archived);
      // Prefer a top-level workspace page first, then any page, then any database
      const bestPage =
        results.find((r) => r.object === 'page' && r.parent?.type === 'workspace') ||
        results.find((r) => r.object === 'page') ||
        results.find((r) => r.object === 'database');
      if (bestPage?.id) {
        resolved = await tryResolveTarget(bestPage.id);
      }
    } catch {
      // ignore search error
    }
  }

  if (!resolved) {
    let integrationLabel = 'your integration';
    try {
      const me = await notionRequest(apiKey, '/users/me', 'GET');
      if (me?.name) integrationLabel = `"${me.name}"`;
    } catch {
      // ignore
    }
    throw new Error(
      `0 Notion pages are shared with ${integrationLabel} yet (and "${
        targetId || 'the current ID'
      }" is not a shared Page). On your Notion Developer page for ${integrationLabel}, click the "Access" tab → "Edit access" → select a Notion Page → Save (or open a page in Notion → ••• → Connections → add ${integrationLabel}), then click Save & Sync Now!`
    );
  }

  // Discover existing Category Notebook pages inside the target Parent Page or Database
  interface RemoteNotebookInfo {
    pageId: string;
    title: string;
    url?: string;
    lastEditedTime: string;
    lastEditedMs: number;
    emoji?: string;
  }

  const remoteNotebooks: RemoteNotebookInfo[] = [];

  if (containerType === 'page') {
    const children = await fetchAllRawBlockChildren(apiKey, targetId);
    for (const blk of children) {
      if (blk.type === 'child_page' && !blk.archived) {
        try {
          const pg = await notionRequest(apiKey, `/pages/${blk.id}`, 'GET');
          if (!pg.archived) {
            remoteNotebooks.push({
              pageId: pg.id,
              title: blk.child_page?.title || extractPageObjectTitle(pg),
              url: pg.url,
              lastEditedTime: pg.last_edited_time,
              lastEditedMs: new Date(pg.last_edited_time).getTime(),
              emoji: pg.icon?.type === 'emoji' ? pg.icon.emoji : undefined,
            });
          }
        } catch {
          // ignore inaccessible child page
        }
      }
    }
  } else if (dbSchema) {
    const queryRes = await notionRequest(apiKey, `/databases/${targetId}/query`, 'POST', {
      page_size: 100,
    });
    for (const pg of queryRes?.results || []) {
      if (pg.archived) continue;
      remoteNotebooks.push({
        pageId: pg.id,
        title: extractPlainTitle(pg.properties?.[dbSchema.titlePropName]?.title),
        url: pg.url,
        lastEditedTime: pg.last_edited_time,
        lastEditedMs: new Date(pg.last_edited_time).getTime(),
        emoji: pg.icon?.type === 'emoji' ? pg.icon.emoji : undefined,
      });
    }
  }

  const updatedTopics: Topic[] = state.topics.map((t) =>
    t.notionParentId && t.notionParentId !== targetId
      ? { ...t, notionPageId: undefined, notionParentId: undefined, notionUrl: undefined, lastSyncedAt: undefined }
      : { ...t }
  );
  const notesMap = new Map<string, StickyNote>();
  for (const n of state.notes) {
    notesMap.set(n.id, { ...n });
  }

  let pushedNotebooks = 0;
  let pulledNotebooks = 0;
  const matchedRemotePageIds = new Set<string>();

  // 1. Sync each local Category / Topic to its single Notion Notebook page
  for (let tIdx = 0; tIdx < updatedTopics.length; tIdx++) {
    const topic = updatedTopics[tIdx];
    const topicNotes = Array.from(notesMap.values()).filter(
      (n) => n.topicId === topic.id && !n.archived
    );
    const archivedDirtyNotes = Array.from(notesMap.values()).filter(
      (n) => n.topicId === topic.id && n.archived && n.syncDirty
    );

    // Match existing remote notebook by saved notionPageId or by category name
    let remote = remoteNotebooks.find((r) => r.pageId === topic.notionPageId);
    if (!remote) {
      const normTopic = normalizeTopicTitleForMatch(topic.name);
      remote = remoteNotebooks.find(
        (r) =>
          !matchedRemotePageIds.has(r.pageId) &&
          normalizeTopicTitleForMatch(r.title) === normTopic
      );
    }

    if (remote) {
      matchedRemotePageIds.add(remote.pageId);
    }

    // Skip creating empty Notion notebooks for unused categories that aren't in Notion yet
    if (!remote && topicNotes.length === 0) {
      continue;
    }

    if (!remote) {
      // Create ONE single Notion Notebook Page for this Category (e.g., "CN")!
      const createPayload: any =
        containerType === 'page'
          ? {
              parent: { page_id: targetId },
              icon: { type: 'emoji', emoji: topic.emoji || '📒' },
              properties: {
                title: [{ type: 'text', text: { content: topic.name } }],
              },
            }
          : {
              parent: { database_id: targetId },
              icon: { type: 'emoji', emoji: topic.emoji || '📒' },
              properties: {
                [dbSchema!.titlePropName]: {
                  title: [{ type: 'text', text: { content: topic.name } }],
                },
                ...(dbSchema!.hasTopicSelect
                  ? { Topic: { select: { name: sanitizeSelectOption(topic.name) } } }
                  : {}),
                ...(dbSchema!.hasColorSelect
                  ? { Color: { select: { name: sanitizeSelectOption(topic.color) } } }
                  : {}),
              },
            };

      const notebookBlocks = buildCategoryNotebookNotionBlocks(topicNotes);
      // Notion allows max 100 children on initial POST /pages; overflow appended via replaceRawPageBlocks/PATCH
      createPayload.children = notebookBlocks.slice(0, 85);
      const createdPage = await notionRequest(apiKey, '/pages', 'POST', createPayload);

      let latestRemoteEdited = createdPage.last_edited_time as string | undefined;
      if (notebookBlocks.length > 85) {
        for (let i = 85; i < notebookBlocks.length; i += 85) {
          await notionRequest(apiKey, `/blocks/${createdPage.id}/children`, 'PATCH', {
            children: notebookBlocks.slice(i, i + 85),
          });
        }
        try {
          const refreshed = await notionRequest(apiKey, `/pages/${createdPage.id}`, 'GET');
          latestRemoteEdited = refreshed?.last_edited_time || latestRemoteEdited;
        } catch {
          // ignore
        }
      }

      const nowIso = new Date().toISOString();
      updatedTopics[tIdx] = {
        ...topic,
        notionPageId: createdPage.id,
        notionParentId: targetId,
        notionUrl: createdPage.url,
        lastSyncedAt: nowIso,
        lastRemoteEditedTime: latestRemoteEdited,
      };

      for (const n of topicNotes) {
        notesMap.set(n.id, {
          ...n,
          notionPageId: createdPage.id,
          notionDatabaseId: targetId,
          notionUrl: createdPage.url,
          lastSyncedAt: nowIso,
          syncDirty: false,
        });
      }
      for (const an of archivedDirtyNotes) {
        notesMap.set(an.id, {
          ...an,
          notionPageId: undefined,
          syncDirty: false,
          lastSyncedAt: nowIso,
        });
      }
      pushedNotebooks++;
      continue;
    }

    // Existing Notion Notebook found for this Category!
    const topicLastSyncMs = topic.lastSyncedAt ? new Date(topic.lastSyncedAt).getTime() : 0;
    const movedOrArchivedFromThisNotebook = Array.from(notesMap.values()).filter(
      (n) => n.notionPageId === remote!.pageId && (n.topicId !== topic.id || n.archived)
    );
    const hasLocalChanges =
      movedOrArchivedFromThisNotebook.length > 0 ||
      topicNotes.some(
        (n) =>
          n.syncDirty ||
          !n.lastSyncedAt ||
          new Date(n.updatedAt).getTime() > topicLastSyncMs + 1500
      ) ||
      archivedDirtyNotes.length > 0 ||
      normalizeTopicTitleForMatch(remote.title) !== normalizeTopicTitleForMatch(topic.name);

    const hasRemoteChanges = topic.lastRemoteEditedTime
      ? remote.lastEditedTime !== topic.lastRemoteEditedTime
      : remote.lastEditedMs > topicLastSyncMs + 5000;

    if (hasLocalChanges) {
      // Update Category Notebook Page title/icon + rewrite all category notes separated by lines & edit dates
      const titleUpdateProps =
        containerType === 'page'
          ? { title: [{ type: 'text', text: { content: topic.name } }] }
          : {
              [dbSchema!.titlePropName]: {
                title: [{ type: 'text', text: { content: topic.name } }],
              },
            };

      await notionRequest(apiKey, `/pages/${remote.pageId}`, 'PATCH', {
        icon: { type: 'emoji', emoji: topic.emoji || '📒' },
        properties: titleUpdateProps,
      });

      const notebookBlocks = buildCategoryNotebookNotionBlocks(topicNotes);
      await replaceRawPageBlocks(apiKey, remote.pageId, notebookBlocks);

      let latestRemoteEdited = remote.lastEditedTime;
      try {
        const refreshed = await notionRequest(apiKey, `/pages/${remote.pageId}`, 'GET');
        latestRemoteEdited = refreshed?.last_edited_time || latestRemoteEdited;
      } catch {
        // ignore
      }

      const nowIso = new Date().toISOString();
      updatedTopics[tIdx] = {
        ...topic,
        notionPageId: remote.pageId,
        notionParentId: targetId,
        notionUrl: remote.url,
        lastSyncedAt: nowIso,
        lastRemoteEditedTime: latestRemoteEdited,
      };

      for (const n of topicNotes) {
        notesMap.set(n.id, {
          ...n,
          notionPageId: remote.pageId,
          notionDatabaseId: targetId,
          notionUrl: remote.url,
          lastSyncedAt: nowIso,
          syncDirty: false,
        });
      }
      for (const an of [...archivedDirtyNotes, ...movedOrArchivedFromThisNotebook]) {
        if (an.archived) {
          notesMap.set(an.id, {
            ...an,
            notionPageId: undefined,
            syncDirty: false,
            lastSyncedAt: nowIso,
          });
        }
      }
      pushedNotebooks++;
    } else if (hasRemoteChanges || !topic.lastSyncedAt) {
      // Pull edits made inside the Category's Notion Notebook back into Stick-It sticky notes!
      const rawBlocks = await fetchAllRawBlockChildren(apiKey, remote.pageId);
      const sections = splitRawBlocksIntoNoteSections(rawBlocks);
      const nowIso = new Date().toISOString();
      const seenSectionNoteIds = new Set<string>();
      const savedColorSize = state.colorSizes?.[topic.color];

      for (const sec of sections) {
        const convertedBlocks: NoteBlock[] = [];
        for (const rb of sec.rawBlocks) {
          const cb = await convertSingleNotionBlockToLocal(apiKey, rb);
          if (cb) convertedBlocks.push(cb);
        }
        if (convertedBlocks.length === 0) {
          convertedBlocks.push({
            id: `b-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            type: 'paragraph',
            content: '',
          });
        }

        const existingNote = sec.noteId ? notesMap.get(sec.noteId) : undefined;
        if (existingNote) {
          // Never resurrect a note that the user already moved to Trash locally!
          if (existingNote.archived) {
            continue;
          }
          seenSectionNoteIds.add(existingNote.id);
          notesMap.set(existingNote.id, {
            ...existingNote,
            title: sec.title === 'Untitled Note' && !existingNote.title ? '' : sec.title,
            topicId: topic.id,
            blocks: convertedBlocks,
            archived: false,
            notionPageId: remote.pageId,
            notionDatabaseId: targetId,
            notionUrl: remote.url,
            updatedAt: new Date(remote.lastEditedMs).toISOString(),
            lastSyncedAt: nowIso,
            syncDirty: false,
          });
        } else {
          // Brand-new section added directly inside this Category's Notion Notebook!
          const newId = `note-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
          seenSectionNoteIds.add(newId);
          notesMap.set(newId, {
            id: newId,
            title: sec.title === 'Untitled Note' ? '' : sec.title,
            topicId: topic.id,
            color: topic.color,
            tape: state.settings?.defaultTape || 'masking',
            texture: state.settings?.defaultTexture || 'lined',
            font: state.settings?.defaultFont || 'handwritten',
            fontSize: state.settings?.defaultFontSize || 15,
            blocks: convertedBlocks,
            isPinnedToDesktop: false,
            alwaysOnTop: state.settings?.pinMode !== 'on-demand',
            isRolledUp: false,
            opacity: state.settings?.defaultOpacity || 1,
            rotation: Number(((Math.random() - 0.5) * 3).toFixed(2)),
            bounds: {
              width: savedColorSize?.width || 355,
              height: savedColorSize?.height || 425,
            },
            archived: false,
            createdAt: nowIso,
            updatedAt: new Date(remote.lastEditedMs).toISOString(),
            notionPageId: remote.pageId,
            notionDatabaseId: targetId,
            notionUrl: remote.url,
            lastSyncedAt: nowIso,
            syncDirty: true, // mark dirty so next push stamps its clean 🗒️ Edited date anchor
          });
        }
      }

      // If a previously synced note in this category was deleted from the Notion Notebook page, archive it locally
      for (const n of topicNotes) {
        if (n.lastSyncedAt && !n.syncDirty && !seenSectionNoteIds.has(n.id)) {
          notesMap.set(n.id, {
            ...n,
            archived: true,
            isPinnedToDesktop: false,
            lastSyncedAt: nowIso,
          });
        }
      }

      updatedTopics[tIdx] = {
        ...topic,
        notionPageId: remote.pageId,
        notionParentId: targetId,
        notionUrl: remote.url,
        lastSyncedAt: nowIso,
        lastRemoteEditedTime: remote.lastEditedTime,
      };
      pulledNotebooks++;
    } else {
      // Ensure URLs are linked even when already up to date
      updatedTopics[tIdx] = {
        ...topic,
        notionPageId: remote.pageId,
        notionParentId: targetId,
        notionUrl: remote.url || topic.notionUrl,
        lastRemoteEditedTime: remote.lastEditedTime,
      };
    }
  }

  // 2. Import any brand-new Notion child notebook pages created directly in Notion!
  const paletteIds = state.colors.map((c) => c.id);
  let colorCycleIdx = updatedTopics.length;

  for (const remote of remoteNotebooks) {
    if (matchedRemotePageIds.has(remote.pageId)) continue;
    const rawBlocks = await fetchAllRawBlockChildren(apiKey, remote.pageId);
    const sections = splitRawBlocksIntoNoteSections(rawBlocks);
    if (sections.length === 0) continue;

    const assignedColor =
      paletteIds[colorCycleIdx % Math.max(1, paletteIds.length)] || 'sky';
    colorCycleIdx++;
    const nowIso = new Date().toISOString();
    const newTopic: Topic = {
      id: `topic-notion-${remote.pageId.slice(0, 8)}`,
      name: remote.title || 'Imported Notebook',
      emoji: remote.emoji || '📒',
      color: assignedColor,
      notionPageId: remote.pageId,
      notionParentId: targetId,
      notionUrl: remote.url,
      lastSyncedAt: nowIso,
      lastRemoteEditedTime: remote.lastEditedTime,
    };
    updatedTopics.push(newTopic);

    const savedColorSize = state.colorSizes?.[assignedColor];
    for (const sec of sections) {
      const convertedBlocks: NoteBlock[] = [];
      for (const rb of sec.rawBlocks) {
        const cb = await convertSingleNotionBlockToLocal(apiKey, rb);
        if (cb) convertedBlocks.push(cb);
      }
      if (convertedBlocks.length === 0) {
        convertedBlocks.push({
          id: `b-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          type: 'paragraph',
          content: '',
        });
      }
      const newNoteId = `note-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      notesMap.set(newNoteId, {
        id: newNoteId,
        title: sec.title === 'Untitled Note' ? '' : sec.title,
        topicId: newTopic.id,
        color: assignedColor,
        tape: state.settings?.defaultTape || 'masking',
        texture: state.settings?.defaultTexture || 'lined',
        font: state.settings?.defaultFont || 'handwritten',
        fontSize: state.settings?.defaultFontSize || 15,
        blocks: convertedBlocks,
        isPinnedToDesktop: false,
        alwaysOnTop: state.settings?.pinMode !== 'on-demand',
        isRolledUp: false,
        opacity: state.settings?.defaultOpacity || 1,
        rotation: Number(((Math.random() - 0.5) * 3).toFixed(2)),
        bounds: {
          width: savedColorSize?.width || 355,
          height: savedColorSize?.height || 425,
        },
        archived: false,
        createdAt: nowIso,
        updatedAt: new Date(remote.lastEditedMs).toISOString(),
        notionPageId: remote.pageId,
        notionDatabaseId: targetId,
        notionUrl: remote.url,
        lastSyncedAt: nowIso,
        syncDirty: false,
      });
    }
    pulledNotebooks++;
  }

  return {
    ok: true,
    pushed: pushedNotebooks,
    pulled: pulledNotebooks,
    databaseName: containerTitle,
    resolvedDatabaseId: targetId,
    message:
      pushedNotebooks === 0 && pulledNotebooks === 0
        ? 'All category notebooks are up to date with Notion.'
        : `Synced category notebooks! Updated ${pushedNotebooks} in Notion, pulled ${pulledNotebooks} from Notion.`,
    notes: Array.from(notesMap.values()),
    topics: updatedTopics,
  };
}

// ============================================================================
// PER-NOTE DATABASE MODE (Optional legacy mode: 1 Notion page per sticky note)
// ============================================================================

const VALID_TAPES = new Set<TapeStyleId>([
  'masking', 'scotch', 'double-corner', 'washi-botanical', 'washi-gingham', 'pushpin',
]);

async function performPerNoteDatabaseSync(state: AppStateData): Promise<{
  ok: boolean;
  pushed: number;
  pulled: number;
  message: string;
  notes: StickyNote[];
  topics: Topic[];
  databaseName?: string;
  resolvedDatabaseId?: string;
}> {
  const { apiKey, databaseId } = state.notion;
  let cleanDbId = normalizeNotionId(databaseId);
  let schema: DbSchemaInfo;

  try {
    schema = await inspectDatabaseSchema(apiKey, cleanDbId);
  } catch (dbErr: any) {
    try {
      const pageObj = await notionRequest(apiKey, `/pages/${cleanDbId}`, 'GET');
      if (pageObj && pageObj.id) {
        let childDbId: string | undefined;
        try {
          const childrenRes = await notionRequest(
            apiKey,
            `/blocks/${cleanDbId}/children?page_size=50`,
            'GET'
          );
          const existingChildDb = (childrenRes?.results || []).find(
            (b: any) => b.type === 'child_database' && !b.archived
          );
          if (existingChildDb) {
            childDbId = existingChildDb.id;
          }
        } catch {
          // ignore
        }

        if (!childDbId) {
          const created = await createStickyNotesDatabase(apiKey, cleanDbId, state.topics);
          if (!created.ok || !created.databaseId) {
            throw new Error(created.error || 'Could not create database inside that Notion page.');
          }
          childDbId = created.databaseId;
        }

        cleanDbId = childDbId;
        schema = await inspectDatabaseSchema(apiKey, cleanDbId);
      } else {
        throw dbErr;
      }
    } catch {
      let integrationLabel = 'your integration';
      try {
        const me = await notionRequest(apiKey, '/users/me', 'GET');
        if (me?.name) integrationLabel = `"${me.name}"`;
      } catch {
        // ignore
      }
      throw new Error(
        `Notion couldn't access "${cleanDbId}". In Notion, open that Page/Database → click ••• (top right) → Connections → add ${integrationLabel}, then click Save & Sync Now.`
      );
    }
  }

  const queryRes = await notionRequest(apiKey, `/databases/${cleanDbId}/query`, 'POST', {
    page_size: 100,
  });
  const remotePages: any[] = queryRes?.results || [];

  const updatedTopics = [...state.topics];
  const notesMap = new Map<string, StickyNote>();
  for (const n of state.notes) {
    if (n.notionDatabaseId && n.notionDatabaseId !== cleanDbId) {
      notesMap.set(n.id, {
        ...n,
        notionPageId: undefined,
        notionDatabaseId: undefined,
        notionUrl: undefined,
        syncDirty: true,
      });
    } else {
      notesMap.set(n.id, { ...n });
    }
  }

  let pushed = 0;
  let pulled = 0;
  const seenLocalIds = new Set<string>();

  const ensureTopicByName = (topicName: string | undefined, fallbackColor: NoteColorId): Topic => {
    if (!topicName) return updatedTopics[0];
    const found = updatedTopics.find((t) => t.name.toLowerCase() === topicName.toLowerCase());
    if (found) return found;
    const created: Topic = {
      id: `topic-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      name: topicName,
      emoji: '🏷️',
      color: fallbackColor,
    };
    updatedTopics.push(created);
    return created;
  };

  for (const page of remotePages) {
    if (page.archived) continue;
    const pageId: string = page.id;
    const props = page.properties || {};

    const remoteAppId = schema.hasNoteAppIdText
      ? extractPlainTitle(props?.NoteAppId?.rich_text)
      : '';

    const matchedNote = Array.from(notesMap.values()).find(
      (n) =>
        n.notionPageId === pageId ||
        (remoteAppId && remoteAppId !== 'Untitled' && n.id === remoteAppId)
    );

    const remoteTitle = extractPlainTitle(props?.[schema.titlePropName]?.title);
    const remoteColorRaw = props?.Color?.select?.name as NoteColorId | undefined;
    const remoteTapeRaw = props?.Tape?.select?.name as TapeStyleId | undefined;
    const remoteTopicName = props?.Topic?.select?.name as string | undefined;
    const remoteEditedMs = new Date(page.last_edited_time).getTime();

    const hasKnownColor = (cid: string | undefined) =>
      !!cid && state.colors.some((c) => c.id === cid);

    if (!matchedNote) {
      const color: NoteColorId = hasKnownColor(remoteColorRaw) ? remoteColorRaw! : 'canary';
      const topic = ensureTopicByName(remoteTopicName, color);
      const finalColor = hasKnownColor(remoteColorRaw) ? remoteColorRaw! : topic.color;
      const savedColorSize = state.colorSizes?.[finalColor];
      const tape: TapeStyleId =
        remoteTapeRaw && VALID_TAPES.has(remoteTapeRaw) ? remoteTapeRaw : 'masking';
      const blocks = await fetchNotionBlocksAsLocal(apiKey, pageId);
      const nowIso = new Date().toISOString();
      const newId = `note-notion-${pageId.slice(0, 8)}`;

      notesMap.set(newId, {
        id: newId,
        title: remoteTitle,
        topicId: topic.id,
        color: finalColor,
        tape,
        texture: 'plain',
        font: 'handwritten',
        blocks,
        isPinnedToDesktop: !!props?.Pinned?.checkbox,
        alwaysOnTop: true,
        isRolledUp: false,
        opacity: 1,
        rotation: Number(((Math.random() - 0.5) * 3).toFixed(2)),
        bounds: {
          width: savedColorSize?.width || 355,
          height: savedColorSize?.height || 425,
        },
        archived: false,
        createdAt: page.created_time || nowIso,
        updatedAt: page.last_edited_time || nowIso,
        notionPageId: pageId,
        notionDatabaseId: cleanDbId,
        notionUrl: page.url,
        lastSyncedAt: nowIso,
        syncDirty: false,
      });
      seenLocalIds.add(newId);
      pulled++;
    } else {
      seenLocalIds.add(matchedNote.id);
      const lastSyncMs = matchedNote.lastSyncedAt ? new Date(matchedNote.lastSyncedAt).getTime() : 0;
      const localUpdatedMs = new Date(matchedNote.updatedAt).getTime();

      if (!matchedNote.syncDirty && remoteEditedMs > lastSyncMs + 3000) {
        const blocks = await fetchNotionBlocksAsLocal(apiKey, pageId);
        const color: NoteColorId = hasKnownColor(remoteColorRaw)
          ? remoteColorRaw!
          : matchedNote.color;
        const topic = remoteTopicName
          ? ensureTopicByName(remoteTopicName, color)
          : updatedTopics.find((t) => t.id === matchedNote.topicId) || updatedTopics[0];
        const tape: TapeStyleId =
          remoteTapeRaw && VALID_TAPES.has(remoteTapeRaw) ? remoteTapeRaw : matchedNote.tape;
        const nowIso = new Date().toISOString();

        notesMap.set(matchedNote.id, {
          ...matchedNote,
          title: remoteTitle,
          topicId: topic.id,
          color,
          tape,
          blocks,
          notionPageId: pageId,
          notionDatabaseId: cleanDbId,
          notionUrl: page.url,
          updatedAt: page.last_edited_time || nowIso,
          lastSyncedAt: nowIso,
          syncDirty: false,
        });
        pulled++;
      } else if (matchedNote.syncDirty || localUpdatedMs > lastSyncMs + 2000) {
        const nowIso = new Date().toISOString();
        await notionRequest(apiKey, `/pages/${pageId}`, 'PATCH', {
          archived: !!matchedNote.archived,
          properties: buildNotionProperties(matchedNote, updatedTopics, schema),
        });
        if (!matchedNote.archived) {
          await replacePageBlocks(apiKey, pageId, matchedNote.blocks);
        }
        notesMap.set(matchedNote.id, {
          ...matchedNote,
          notionPageId: pageId,
          notionDatabaseId: cleanDbId,
          notionUrl: page.url,
          lastSyncedAt: nowIso,
          syncDirty: false,
        });
        pushed++;
      } else if (!matchedNote.notionDatabaseId) {
        notesMap.set(matchedNote.id, { ...matchedNote, notionDatabaseId: cleanDbId });
      }
    }
  }

  for (const note of Array.from(notesMap.values())) {
    if (seenLocalIds.has(note.id)) continue;

    if (note.archived) {
      if (note.notionPageId && note.syncDirty) {
        try {
          await notionRequest(apiKey, `/pages/${note.notionPageId}`, 'PATCH', { archived: true });
          notesMap.set(note.id, {
            ...note,
            syncDirty: false,
            lastSyncedAt: new Date().toISOString(),
          });
          pushed++;
        } catch {
          // ignore
        }
      }
      continue;
    }

    if (!note.notionPageId) {
      const createdPage = await notionRequest(apiKey, '/pages', 'POST', {
        parent: { database_id: cleanDbId },
        icon: { type: 'emoji', emoji: '🗒️' },
        properties: buildNotionProperties(note, updatedTopics, schema),
        children: localBlocksToNotionChildren(note.blocks, 95),
      });
      const nowIso = new Date().toISOString();
      notesMap.set(note.id, {
        ...note,
        notionPageId: createdPage.id,
        notionDatabaseId: cleanDbId,
        notionUrl: createdPage.url,
        lastSyncedAt: nowIso,
        syncDirty: false,
      });
      pushed++;
    } else if (!note.syncDirty) {
      notesMap.set(note.id, {
        ...note,
        archived: true,
        isPinnedToDesktop: false,
        lastSyncedAt: new Date().toISOString(),
      });
      pulled++;
    } else {
      const createdPage = await notionRequest(apiKey, '/pages', 'POST', {
        parent: { database_id: cleanDbId },
        icon: { type: 'emoji', emoji: '🗒️' },
        properties: buildNotionProperties(note, updatedTopics, schema),
        children: localBlocksToNotionChildren(note.blocks, 95),
      });
      const nowIso = new Date().toISOString();
      notesMap.set(note.id, {
        ...note,
        notionPageId: createdPage.id,
        notionDatabaseId: cleanDbId,
        notionUrl: createdPage.url,
        lastSyncedAt: nowIso,
        syncDirty: false,
      });
      pushed++;
    }
  }

  return {
    ok: true,
    pushed,
    pulled,
    databaseName: schema.databaseTitle,
    resolvedDatabaseId: cleanDbId,
    message:
      pushed === 0 && pulled === 0
        ? 'Everything is up to date with Notion.'
        : `Synced! Pushed ${pushed} note${pushed === 1 ? '' : 's'}, pulled ${pulled} from Notion.`,
    notes: Array.from(notesMap.values()),
    topics: updatedTopics,
  };
}

export async function performTwoWayNotionSync(state: AppStateData): Promise<{
  ok: boolean;
  pushed: number;
  pulled: number;
  message: string;
  notes: StickyNote[];
  topics: Topic[];
  databaseName?: string;
  resolvedDatabaseId?: string;
}> {
  const { apiKey, databaseId, syncMode } = state.notion;
  if (!apiKey?.trim()) {
    return {
      ok: false,
      pushed: 0,
      pulled: 0,
      message: 'Please paste your Notion Internal Integration Secret first.',
      notes: state.notes,
      topics: state.topics,
    };
  }

  if ((syncMode || 'category-notebook') === 'category-notebook') {
    return performCategoryNotebookSync(state);
  }

  if (!databaseId?.trim()) {
    return {
      ok: false,
      pushed: 0,
      pulled: 0,
      message: 'Please choose a Notion Database first.',
      notes: state.notes,
      topics: state.topics,
    };
  }
  return performPerNoteDatabaseSync(state);
}
