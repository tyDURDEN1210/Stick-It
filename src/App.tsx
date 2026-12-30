import React, { useEffect, useState } from 'react';
import {
  DEFAULT_APP_SETTINGS,
  DEFAULT_COLOR_SPECS,
  DEFAULT_TOPICS,
} from './constants/themes';
import { HubBoard } from './components/HubBoard';
import { NoteStylePanel } from './components/NoteStylePanel';
import { QuickDock } from './components/QuickDock';
import { StickyNoteCard } from './components/StickyNoteCard';
import { bridge } from './services/bridge';
import { AppStateData, StickyNote } from './types';

type ParsedRoute =
  | { view: 'hub' }
  | { view: 'note'; noteId: string }
  | { view: 'style'; noteId: string }
  | { view: 'dock' };

function parseRoute(hash: string): ParsedRoute {
  const cleaned = hash.replace(/^#/, '') || '/hub';
  if (cleaned === '/dock') {
    return { view: 'dock' };
  }
  const noteMatch = cleaned.match(/^\/note\/(.+)$/);
  if (noteMatch && noteMatch[1]) {
    return { view: 'note', noteId: decodeURIComponent(noteMatch[1]) };
  }
  const styleMatch = cleaned.match(/^\/style\/(.+)$/);
  if (styleMatch && styleMatch[1]) {
    return { view: 'style', noteId: decodeURIComponent(styleMatch[1]) };
  }
  return { view: 'hub' };
}

export const App: React.FC = () => {
  const [route, setRoute] = useState<ParsedRoute>(() => parseRoute(window.location.hash));
  const [state, setState] = useState<AppStateData | null>(null);

  useEffect(() => {
    const onHash = () => setRoute(parseRoute(window.location.hash));
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  useEffect(() => {
    bridge.getState().then(setState);
    const unsub = bridge.onStateUpdated((nextState) => {
      setState(nextState);
    });
    return unsub;
  }, []);

  // Allow Escape key inside standalone Style Studio popup to close it immediately
  useEffect(() => {
    if (route.view !== 'style') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        bridge.closeStylePopup();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [route.view]);

  if (!state) {
    return null;
  }

  const settings = { ...DEFAULT_APP_SETTINGS, ...(state.settings || {}) };
  const noteCursorClass =
    settings.cursorStyle !== 'system' ? `cursor-theme-${settings.cursorStyle}` : '';
  const colorList =
    state.colors && state.colors.length > 0 ? state.colors : DEFAULT_COLOR_SPECS;

  if (route.view === 'dock') {
    return <QuickDock state={state} onStateChange={setState} />;
  }

  if (route.view === 'style') {
    const targetNote = state.notes.find((n) => n.id === route.noteId);
    if (!targetNote) {
      return null;
    }
    return (
      <div className={`w-screen h-screen p-2 overflow-hidden bg-transparent ${noteCursorClass}`}>
        <NoteStylePanel
          note={targetNote}
          colors={colorList}
          showOpacity={true}
          isStandaloneWindow={true}
          onUpdateNote={async (updated) => {
            const next = await bridge.saveNote(updated);
            setState(next);
          }}
          onColorsChange={async (nextColors) => {
            const next = await bridge.saveColors(nextColors);
            setState(next);
          }}
          onApplyColor={async (noteId, colorId) => {
            const next = await bridge.applyNoteColor(noteId, colorId);
            setState(next);
          }}
          onClose={() => bridge.closeStylePopup()}
        />
      </div>
    );
  }

  if (route.view === 'note') {
    const note = state.notes.find((n) => n.id === route.noteId);
    if (!note) {
      return (
        <div className="w-full h-screen p-4 flex items-center justify-center">
          <div className="rounded-xl bg-amber-100 text-stone-800 p-4 shadow-lg text-xs">
            Sticky note not found.
          </div>
        </div>
      );
    }

    const handleUpdate = async (updated: StickyNote) => {
      const next = await bridge.saveNote(updated);
      setState(next);
    };

    return (
      <div className={`w-screen h-screen overflow-hidden bg-transparent ${noteCursorClass}`}>
        <StickyNoteCard
          note={note}
          topics={state.topics.length > 0 ? state.topics : DEFAULT_TOPICS}
          colors={colorList}
          mode="floating"
          doubleClickHeaderRollUp={settings.doubleClickHeaderRollUp}
          cursorClass={noteCursorClass}
          onUpdate={handleUpdate}
          onColorsChange={async (nextColors) => {
            const next = await bridge.saveColors(nextColors);
            setState(next);
          }}
          onApplyColor={async (noteId, colorId, topicId) => {
            const next = await bridge.applyNoteColor(noteId, colorId, topicId);
            setState(next);
          }}
          onCreateNew={async (topicId) => {
            const topic = state.topics.find((t) => t.id === topicId) || state.topics[0];
            await bridge.createNote({ topicId: topic?.id, color: topic?.color }, true);
          }}
          onOpenHub={() => bridge.openHub()}
        />
      </div>
    );
  }

  return <HubBoard state={state} onStateChange={setState} />;
};

export default App;
