import React, { useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  CheckCircle2,
  Database,
  ExternalLink,
  FileStack,
  KeyRound,
  Loader2,
  LogIn,
  LogOut,
  RefreshCw,
  Sparkles,
  X,
} from 'lucide-react';
import {
  DEFAULT_NOTION_OAUTH_CLIENT_ID,
  DEFAULT_NOTION_OAUTH_PROXY_URL,
} from '../constants/oauth';
import { bridge } from '../services/bridge';
import {
  AppStateData,
  NotionSettings,
  NotionSyncMode,
  NotionTargetOption,
} from '../types';

interface NotionSyncModalProps {
  notion: NotionSettings;
  onClose: () => void;
  onStateChange: (next: AppStateData) => void;
}

const UUID_REGEX =
  /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

export const NotionSyncModal: React.FC<NotionSyncModalProps> = ({
  notion,
  onClose,
  onStateChange,
}) => {
  const [apiKey, setApiKey] = useState(notion.apiKey || '');
  const [databaseId, setDatabaseId] = useState(notion.databaseId || '');
  const [databaseName, setDatabaseName] = useState(notion.databaseName || '');
  const [syncMode, setSyncMode] = useState<NotionSyncMode>(
    notion.syncMode || 'category-notebook'
  );
  const [autoSync, setAutoSync] = useState(notion.autoSync ?? true);

  const [oauthClientId, setOauthClientId] = useState(
    notion.oauthClientId || DEFAULT_NOTION_OAUTH_CLIENT_ID
  );
  const [oauthProxyUrl, setOauthProxyUrl] = useState(
    notion.oauthProxyUrl || DEFAULT_NOTION_OAUTH_PROXY_URL
  );
  const [showOAuthSetup, setShowOAuthSetup] = useState(false);

  const [oauthLoading, setOauthLoading] = useState(false);
  const [testing, setTesting] = useState(false);
  const [creatingDb, setCreatingDb] = useState(false);
  const [syncing, setSyncing] = useState(false);

  const [workspaceInfo, setWorkspaceInfo] = useState<{
    botName?: string;
    workspaceName?: string;
  } | null>(
    notion.workspaceName
      ? { botName: notion.botName, workspaceName: notion.workspaceName }
      : null
  );
  const [databases, setDatabases] = useState<NotionTargetOption[]>([]);
  const [pages, setPages] = useState<NotionTargetOption[]>([]);
  const [selectedParentPageId, setSelectedParentPageId] = useState('');
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error' | 'info';
    text: string;
  } | null>(
    notion.lastSyncMessage
      ? {
          type: notion.lastSyncStatus === 'error' ? 'error' : 'info',
          text: notion.lastSyncMessage,
        }
      : null
  );

  const hasConfiguredOAuth = !!(oauthClientId.trim() && oauthProxyUrl.trim());
  const looksLikeClientIdInTokenBox = UUID_REGEX.test(apiKey.trim());

  const handleBrowserOAuthSignIn = async () => {
    setOauthLoading(true);
    setFeedback(null);
    const res = await bridge.startNotionOAuth({
      clientId: oauthClientId.trim(),
      proxyUrl: oauthProxyUrl.trim(),
    });
    setOauthLoading(false);

    if (!res.ok) {
      setFeedback({
        type: 'error',
        text: res.error || 'Could not complete Notion sign-in.',
      });
      return;
    }

    if (res.state) {
      onStateChange(res.state);
      setApiKey(res.state.notion.apiKey);
      setDatabaseId(res.state.notion.databaseId);
      setDatabaseName(res.state.notion.databaseName || '');
    }
    setWorkspaceInfo({ workspaceName: res.workspaceName });
    setFeedback({
      type: 'success',
      text: `✓ Connected to "${res.workspaceName}" via Notion Sign-In and synced your notebooks!`,
    });
  };

  const handleDisconnect = async () => {
    const next = await bridge.disconnectNotion();
    onStateChange(next);
    setApiKey('');
    setDatabaseId('');
    setDatabaseName('');
    setWorkspaceInfo(null);
    setPages([]);
    setDatabases([]);
    setFeedback({ type: 'info', text: 'Disconnected from Notion.' });
  };

  const handleTestConnection = async () => {
    if (!apiKey.trim()) {
      setFeedback({ type: 'error', text: 'Paste your Notion Internal Integration Secret first.' });
      return;
    }
    if (looksLikeClientIdInTokenBox) {
      setFeedback({
        type: 'error',
        text: 'That looks like a Client ID (UUID). Copy the "API token" starting with ntn_... or secret_... instead!',
      });
      return;
    }

    setTesting(true);
    setFeedback(null);
    const res = await bridge.testNotionConnection(apiKey.trim());
    setTesting(false);

    if (!res.ok) {
      setFeedback({ type: 'error', text: res.error || 'Could not authenticate with Notion.' });
      return;
    }

    setWorkspaceInfo({ botName: res.botName, workspaceName: res.workspaceName });
    setDatabases(res.databases);
    setPages(res.pages);

    const allIds = new Set([
      ...res.pages.map((p) => p.id),
      ...res.databases.map((d) => d.id),
    ]);
    if (!databaseId || !allIds.has(databaseId.trim())) {
      if (syncMode === 'category-notebook' && res.pages.length > 0) {
        setDatabaseId(res.pages[0].id);
        setDatabaseName(res.pages[0].title);
      } else if (res.databases.length > 0) {
        setDatabaseId(res.databases[0].id);
        setDatabaseName(res.databases[0].title);
      } else if (res.pages.length > 0) {
        setDatabaseId(res.pages[0].id);
        setDatabaseName(res.pages[0].title);
      }
    }
    if (res.pages.length > 0 && !selectedParentPageId) {
      setSelectedParentPageId(res.pages[0].id);
    }

    const nextState = await bridge.saveNotionSettings({
      apiKey: apiKey.trim(),
      authMethod: 'token',
      botName: res.botName,
      workspaceName: res.workspaceName,
    });
    onStateChange(nextState);

    setFeedback({
      type: res.pages.length === 0 && res.databases.length === 0 ? 'info' : 'success',
      text:
        res.pages.length === 0 && res.databases.length === 0
          ? `Authenticated with "${res.workspaceName}", but 0 pages are shared yet. Open Notion → Content access (or ••• → Connections on a page) → select a page → click Load Workspace again.`
          : `Connected to "${res.workspaceName}" (${res.pages.length} page${
              res.pages.length === 1 ? '' : 's'
            } ready). Click "Save & Sync Now" below!`,
    });
  };

  const handleAutoCreateDb = async () => {
    if (!apiKey.trim() || !selectedParentPageId) {
      setFeedback({
        type: 'error',
        text: 'Select a Notion parent page shared with your integration first.',
      });
      return;
    }
    setCreatingDb(true);
    setFeedback(null);
    const res = await bridge.createNotionDatabase(apiKey.trim(), selectedParentPageId);
    setCreatingDb(false);

    if (!res.ok || !res.databaseId) {
      setFeedback({ type: 'error', text: res.error || 'Failed to create Notion database.' });
      return;
    }

    setDatabaseId(res.databaseId);
    setDatabaseName(res.databaseName || 'Stick-It Sticky Notes');
    setDatabases((prev) => [
      {
        id: res.databaseId!,
        title: res.databaseName || 'Stick-It Sticky Notes',
        type: 'database',
        url: res.url,
      },
      ...prev,
    ]);
    setFeedback({
      type: 'success',
      text: `Created "${res.databaseName}" in Notion! Click "Save & Sync Now" below to sync.`,
    });
  };

  const handleSaveAndSync = async () => {
    if (looksLikeClientIdInTokenBox) {
      setFeedback({
        type: 'error',
        text: 'That looks like a Client ID (UUID) in Step 1. Paste the ntn_... API Token instead!',
      });
      return;
    }

    const saved = await bridge.saveNotionSettings({
      apiKey: apiKey.trim(),
      databaseId: databaseId.trim(),
      databaseName,
      syncMode,
      autoSync,
      oauthClientId: oauthClientId.trim(),
      oauthProxyUrl: oauthProxyUrl.trim(),
    });
    onStateChange(saved);

    if (!apiKey.trim() || (syncMode === 'per-note' && !databaseId.trim())) {
      setFeedback({
        type: 'info',
        text: 'Settings saved. Connect Notion above to start syncing.',
      });
      return;
    }

    setSyncing(true);
    setFeedback(null);
    const res = await bridge.syncWithNotion();
    setSyncing(false);
    if (res.state.notion.databaseId && res.state.notion.databaseId !== databaseId) {
      setDatabaseId(res.state.notion.databaseId);
      setDatabaseName(res.state.notion.databaseName || '');
    }
    onStateChange(res.state);
    setFeedback({
      type: res.ok ? 'success' : 'error',
      text: res.message,
    });
  };

  const combinedTargets: NotionTargetOption[] =
    syncMode === 'category-notebook'
      ? [...pages, ...databases]
      : [...databases, ...pages];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-sm p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg rounded-2xl bg-stone-900 text-stone-100 border border-white/15 shadow-2xl overflow-hidden"
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between bg-stone-950/50">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-amber-400/15 border border-amber-300/25 flex items-center justify-center text-amber-300 font-bold">
              N
            </div>
            <div>
              <h2 className="text-sm font-semibold">Two-Way Notion Workspace Sync</h2>
              <p className="text-xs text-stone-400">
                Each user connects their own private Notion workspace
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            {notion.apiKey && (
              <button
                type="button"
                onClick={handleDisconnect}
                title="Disconnect Notion account from this device"
                className="flex items-center gap-1 px-2 py-1 rounded-lg bg-white/5 hover:bg-rose-500/20 text-stone-400 hover:text-rose-200 text-[11px] cursor-pointer"
              >
                <LogOut className="w-3 h-3" />
                <span>Disconnect</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg hover:bg-white/10 text-stone-400 hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4 max-h-[76vh] overflow-y-auto note-scroll text-xs">
          {/* 1-Click Browser OAuth Card (Shown prominently when configured, or configurable) */}
          {hasConfiguredOAuth && (
            <div className="rounded-xl bg-amber-400/10 border border-amber-300/30 p-3.5 flex items-center justify-between gap-3">
              <div>
                <div className="font-semibold text-amber-100 text-xs">
                  1-Click Notion Sign-In
                </div>
                <div className="text-[11px] text-stone-300">
                  Authorize in your browser and choose which Notion page to use.
                </div>
              </div>
              <button
                type="button"
                disabled={oauthLoading}
                onClick={handleBrowserOAuthSignIn}
                className="px-3.5 py-2 rounded-xl bg-amber-300 hover:bg-amber-200 text-stone-950 font-semibold text-xs flex items-center gap-1.5 shadow cursor-pointer shrink-0 disabled:opacity-50"
              >
                {oauthLoading ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <LogIn className="w-3.5 h-3.5" />
                )}
                <span>{oauthLoading ? 'Waiting...' : 'Sign in with Notion'}</span>
              </button>
            </div>
          )}

          {/* Sync Structure Selector */}
          <div className="space-y-1.5">
            <label className="block font-medium text-stone-300">Sync Organization</label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setSyncMode('category-notebook')}
                className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                  syncMode === 'category-notebook'
                    ? 'bg-amber-400/15 border-amber-300/50 text-amber-100'
                    : 'bg-white/[0.03] border-white/10 hover:bg-white/[0.07] text-stone-300'
                }`}
              >
                <div className="flex items-center gap-1.5 font-semibold text-xs mb-0.5">
                  <BookOpen className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                  <span>One Notebook per Category</span>
                </div>
                <div className="text-[10.5px] text-stone-400 leading-snug">
                  All notes in a category (e.g. <b>CN</b>) merge into 1 Notion page, separated by lines & edit dates.
                </div>
              </button>

              <button
                type="button"
                onClick={() => setSyncMode('per-note')}
                className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                  syncMode === 'per-note'
                    ? 'bg-amber-400/15 border-amber-300/50 text-amber-100'
                    : 'bg-white/[0.03] border-white/10 hover:bg-white/[0.07] text-stone-300'
                }`}
              >
                <div className="flex items-center gap-1.5 font-semibold text-xs mb-0.5">
                  <FileStack className="w-3.5 h-3.5 text-stone-300 shrink-0" />
                  <span>Separate Page per Note</span>
                </div>
                <div className="text-[10.5px] text-stone-400 leading-snug">
                  Each sticky note becomes its own individual row inside a Notion database.
                </div>
              </button>
            </div>
          </div>

          {/* Quick 3-Step Guide for Personal API Token */}
          <div className="rounded-xl bg-white/[0.04] border border-white/10 p-3.5 space-y-1.5 text-stone-300">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-amber-200 flex items-center gap-1.5">
                <KeyRound className="w-3.5 h-3.5" />
                <span>Quick 60-Second Notion Token Setup</span>
              </span>
              <button
                type="button"
                onClick={() => bridge.openExternal('https://www.notion.so/profile/integrations')}
                className="flex items-center gap-1 text-amber-300 hover:underline cursor-pointer"
              >
                <span>Open Notion Integrations</span>
                <ExternalLink className="w-3 h-3" />
              </button>
            </div>
            <ol className="list-decimal list-inside space-y-1 text-[11.5px] text-stone-400">
              <li>
                Create an <b>Internal</b> integration & copy its{' '}
                <code className="text-stone-200 bg-white/10 px-1 rounded">ntn_...</code> API token.
              </li>
              <li>
                Click the <b className="text-stone-200">Content access</b> tab on that Notion screen → select a Notion Page (e.g. <i>Stick-It</i>) → <b>Save</b>.
              </li>
              <li>
                Paste your <code className="text-stone-200">ntn_...</code> token below and click <b>Save & Sync Now</b> (no Page ID needed!).
              </li>
            </ol>
          </div>

          {/* Step 1: Integration Secret */}
          <div className="space-y-1.5">
            <label className="block font-medium text-stone-300">
              1. Notion API Token (<code className="text-amber-200">ntn_...</code>)
            </label>
            <div className="flex gap-2">
              <input
                type="password"
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
                placeholder="ntn_... or secret_..."
                className={`flex-1 rounded-lg bg-stone-950 border px-3 py-2 text-xs text-stone-100 focus:outline-none ${
                  looksLikeClientIdInTokenBox
                    ? 'border-rose-400'
                    : 'border-white/15 focus:border-amber-400'
                }`}
              />
              <button
                type="button"
                disabled={testing}
                onClick={handleTestConnection}
                className="px-3.5 py-2 rounded-lg bg-white/10 hover:bg-white/15 border border-white/10 font-medium flex items-center gap-1.5 cursor-pointer disabled:opacity-50 shrink-0"
              >
                {testing ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Database className="w-3.5 h-3.5 text-amber-300" />
                )}
                <span>Load Pages</span>
              </button>
            </div>
            {looksLikeClientIdInTokenBox && (
              <div className="text-[11px] text-rose-300">
                ⚠️ That looks like a <b>Client ID</b>. Copy the <b>API token</b> starting with{' '}
                <code>ntn_...</code> instead!
              </div>
            )}
            {workspaceInfo && (
              <div className="text-[11px] text-emerald-300">
                ✓ Connected{workspaceInfo.botName ? ` as ${workspaceInfo.botName}` : ''} in{' '}
                <b>{workspaceInfo.workspaceName}</b>
              </div>
            )}
          </div>

          {/* Step 2: Target Notion Parent Page (Auto-discovered if left blank!) */}
          <div className="space-y-2 pt-0.5">
            <label className="block font-medium text-stone-300">
              {syncMode === 'category-notebook'
                ? '2. Parent Notion Page (auto-detected if you shared 1 page)'
                : '2. Target Notion Database'}
            </label>

            {combinedTargets.length > 0 && (
              <select
                value={databaseId}
                onChange={(e) => {
                  const chosen = combinedTargets.find((d) => d.id === e.target.value);
                  setDatabaseId(e.target.value);
                  if (chosen) setDatabaseName(chosen.title);
                }}
                className="w-full rounded-lg bg-stone-950 border border-white/15 px-3 py-2 text-xs text-stone-100 focus:outline-none focus:border-amber-400"
              >
                <option value="">
                  — Auto-detect shared Notion Page —
                </option>
                {combinedTargets.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.type === 'page' ? '📄 Page:' : '🗂️ Database:'} {item.title}
                  </option>
                ))}
              </select>
            )}

            <input
              type="text"
              value={databaseId}
              onChange={(e) => setDatabaseId(e.target.value)}
              placeholder={
                syncMode === 'category-notebook'
                  ? 'Leave blank to auto-detect your shared page (or paste a Notion Page link)...'
                  : 'Paste Notion Database link or ID...'
              }
              className="w-full rounded-lg bg-stone-950 border border-white/15 px-3 py-2 text-xs font-mono text-stone-200 focus:outline-none focus:border-amber-400"
            />

            {syncMode === 'per-note' && pages.length > 0 && (
              <div className="rounded-xl bg-amber-400/[0.07] border border-amber-300/20 p-3 space-y-2">
                <div className="text-[11.5px] font-medium text-amber-200 flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Auto-create a dedicated Sticky Notes database?</span>
                </div>
                <div className="flex gap-2">
                  <select
                    value={selectedParentPageId}
                    onChange={(e) => setSelectedParentPageId(e.target.value)}
                    className="flex-1 rounded-lg bg-stone-950 border border-white/15 px-2.5 py-1.5 text-xs text-stone-100"
                  >
                    {pages.map((pg) => (
                      <option key={pg.id} value={pg.id}>
                        📄 Inside page: {pg.title}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={creatingDb}
                    onClick={handleAutoCreateDb}
                    className="px-3 py-1.5 rounded-lg bg-amber-400 text-stone-950 font-semibold hover:bg-amber-300 flex items-center gap-1.5 cursor-pointer disabled:opacity-50 shrink-0"
                  >
                    {creatingDb ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Sparkles className="w-3.5 h-3.5" />
                    )}
                    <span>Auto-Create DB</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Step 3: Auto-sync preference */}
          <label className="flex items-center justify-between rounded-xl bg-white/[0.04] border border-white/10 px-3.5 py-2.5 cursor-pointer">
            <div>
              <div className="font-medium text-stone-200">Automatic Background Two-Way Sync</div>
              <div className="text-[11px] text-stone-400">
                Updates each category’s Notion notebook automatically on edit & every 45s
              </div>
            </div>
            <input
              type="checkbox"
              checked={autoSync}
              onChange={(e) => setAutoSync(e.target.checked)}
              className="w-4 h-4 accent-amber-400 cursor-pointer"
            />
          </label>

          {/* Optional Advanced OAuth Proxy Endpoint Drawer */}
          <div className="pt-1">
            <button
              type="button"
              onClick={() => setShowOAuthSetup((v) => !v)}
              className="text-[11px] text-stone-500 hover:text-stone-300 underline cursor-pointer"
            >
              {showOAuthSetup
                ? 'Hide Public OAuth Server Settings'
                : 'Using a custom Public OAuth Server? Configure here'}
            </button>
            {showOAuthSetup && (
              <div className="mt-2 rounded-xl bg-white/[0.03] border border-white/10 p-3 space-y-2">
                <input
                  type="text"
                  value={oauthClientId}
                  onChange={(e) => setOauthClientId(e.target.value)}
                  placeholder="Public Notion OAuth Client ID"
                  className="w-full rounded-lg bg-stone-950 border border-white/15 px-2.5 py-1.5 text-xs font-mono text-stone-200"
                />
                <input
                  type="text"
                  value={oauthProxyUrl}
                  onChange={(e) => setOauthProxyUrl(e.target.value)}
                  placeholder="Token Exchange Proxy URL (https://.../api/notion-token)"
                  className="w-full rounded-lg bg-stone-950 border border-white/15 px-2.5 py-1.5 text-xs font-mono text-stone-200"
                />
              </div>
            )}
          </div>

          {/* Status Feedback Banner */}
          {feedback && (
            <div
              className={`rounded-xl px-3.5 py-2.5 flex items-start gap-2 border text-xs ${
                feedback.type === 'success'
                  ? 'bg-emerald-500/15 border-emerald-400/30 text-emerald-200'
                  : feedback.type === 'error'
                    ? 'bg-rose-500/15 border-rose-400/30 text-rose-200'
                    : 'bg-white/5 border-white/15 text-stone-300'
              }`}
            >
              {feedback.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-400" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-300" />
              )}
              <span className="leading-relaxed">{feedback.text}</span>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-white/10 bg-stone-950/60 flex items-center justify-between">
          <div className="text-[11px] text-stone-400">
            {notion.lastSyncAt
              ? `Last synced: ${new Date(notion.lastSyncAt).toLocaleTimeString()}`
              : 'Not synced yet'}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-1.5 rounded-lg hover:bg-white/10 text-xs text-stone-300 cursor-pointer"
            >
              Close
            </button>
            <button
              type="button"
              disabled={syncing}
              onClick={handleSaveAndSync}
              className="px-4 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-stone-950 font-semibold text-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-50 shadow"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
              <span>{syncing ? 'Syncing...' : 'Save & Sync Now'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
