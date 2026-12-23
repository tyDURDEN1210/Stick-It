import * as crypto from 'node:crypto';
import * as http from 'node:http';
import { shell } from 'electron';
import {
  DEFAULT_NOTION_OAUTH_CLIENT_ID,
  DEFAULT_NOTION_OAUTH_PROXY_URL,
  NOTION_OAUTH_LOOPBACK_PORT,
  NOTION_OAUTH_REDIRECT_URI,
} from '../src/constants/oauth';

let activeServer: http.Server | null = null;

function renderOAuthResultHtml(success: boolean, detail: string): string {
  const accent = success ? '#FACC15' : '#FB7185';
  const badge = success ? '✓ Connected to Stick-It' : '× Connection Cancelled';
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>Stick-It — Notion Connection</title>
  <style>
    body {
      margin: 0; height: 100vh; display: flex; align-items: center; justify-content: center;
      background: #171412; color: #F5F5F4; font-family: system-ui, -apple-system, sans-serif;
    }
    .card {
      max-width: 390px; padding: 32px 28px; border-radius: 18px;
      background: #221E1B; border: 1px solid rgba(255,255,255,0.12);
      text-align: center; box-shadow: 0 20px 40px rgba(0,0,0,0.45);
    }
    .pill {
      display: inline-block; padding: 6px 14px; border-radius: 999px;
      background: rgba(250,204,21,0.14); color: ${accent}; font-weight: 700; font-size: 13px;
      margin-bottom: 14px;
    }
    h1 { margin: 0 0 8px; font-size: 19px; }
    p { margin: 0; font-size: 13.5px; color: #A8A29E; line-height: 1.55; }
  </style>
</head>
<body>
  <div class="card">
    <div class="pill">${badge}</div>
    <h1>${success ? 'You’re all set!' : 'Could not finish sign-in'}</h1>
    <p>${detail}</p>
  </div>
</body>
</html>`;
}

export async function performNotionBrowserOAuth(options?: {
  clientId?: string;
  proxyUrl?: string;
  onFocusApp?: () => void;
}): Promise<{
  ok: boolean;
  accessToken?: string;
  workspaceName?: string;
  botId?: string;
  error?: string;
}> {
  const clientId = (options?.clientId || DEFAULT_NOTION_OAUTH_CLIENT_ID).trim();
  const proxyUrl = (options?.proxyUrl || DEFAULT_NOTION_OAUTH_PROXY_URL).trim();

  if (!clientId || !proxyUrl) {
    return {
      ok: false,
      error:
        'Public OAuth Client ID & Token Proxy URL are not configured yet. Deploy oauth-proxy/ (see oauth-proxy/README.md) or connect immediately below with an Internal Integration Token (ntn_...).',
    };
  }

  if (activeServer) {
    try {
      activeServer.close();
    } catch {
      // ignore
    }
    activeServer = null;
  }

  const stateNonce = crypto.randomBytes(16).toString('hex');

  return new Promise((resolve) => {
    let settled = false;
    const finish = (result: {
      ok: boolean;
      accessToken?: string;
      workspaceName?: string;
      botId?: string;
      error?: string;
    }) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeoutHandle);
      if (activeServer) {
        try {
          activeServer.close();
        } catch {
          // ignore
        }
        activeServer = null;
      }
      options?.onFocusApp?.();
      resolve(result);
    };

    const timeoutHandle = setTimeout(() => {
      finish({
        ok: false,
        error: 'Notion sign-in timed out after 3 minutes. Click "Sign in with Notion" to try again.',
      });
    }, 180_000);

    const server = http.createServer(async (req, res) => {
      try {
        const reqUrl = new URL(
          req.url || '/',
          `http://localhost:${NOTION_OAUTH_LOOPBACK_PORT}`
        );
        if (reqUrl.pathname !== '/callback') {
          res.writeHead(404);
          res.end('Not found');
          return;
        }

        const errParam = reqUrl.searchParams.get('error');
        const code = reqUrl.searchParams.get('code');
        const returnedState = reqUrl.searchParams.get('state');

        if (errParam) {
          res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
          res.end(
            renderOAuthResultHtml(
              false,
              'Access was declined in Notion. Return to Stick-It anytime to reconnect.'
            )
          );
          finish({ ok: false, error: `Notion authorization cancelled (${errParam}).` });
          return;
        }

        if (!code || returnedState !== stateNonce) {
          res.writeHead(400, { 'Content-Type': 'text/html; charset=utf-8' });
          res.end(
            renderOAuthResultHtml(false, 'Invalid OAuth callback state. Please try again from Stick-It.')
          );
          finish({ ok: false, error: 'Invalid OAuth state nonce.' });
          return;
        }

        // Exchange authorization code via serverless token-exchange proxy (keeps client_secret off client devices!)
        const tokenRes = await fetch(proxyUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            code,
            redirect_uri: NOTION_OAUTH_REDIRECT_URI,
          }),
        });

        const tokenJson: any = await tokenRes.json().catch(() => ({}));
        if (!tokenRes.ok || !tokenJson?.access_token) {
          const msg =
            tokenJson?.error ||
            tokenJson?.message ||
            `Token exchange failed (HTTP ${tokenRes.status})`;
          res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
          res.end(renderOAuthResultHtml(false, msg));
          finish({ ok: false, error: msg });
          return;
        }

        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(
          renderOAuthResultHtml(
            true,
            `Workspace "${
              tokenJson.workspace_name || 'Notion'
            }" is now linked! You can close this browser tab and return to Stick-It.`
          )
        );

        finish({
          ok: true,
          accessToken: tokenJson.access_token,
          workspaceName: tokenJson.workspace_name || 'Notion Workspace',
          botId: tokenJson.bot_id,
        });
      } catch (err: any) {
        res.writeHead(500, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(renderOAuthResultHtml(false, err?.message || 'Unexpected OAuth error.'));
        finish({ ok: false, error: err?.message || 'Unexpected OAuth error.' });
      }
    });

    server.on('error', (err: any) => {
      finish({
        ok: false,
        error: `Could not start local OAuth listener on port ${NOTION_OAUTH_LOOPBACK_PORT}: ${
          err?.message || err
        }`,
      });
    });

    server.listen(NOTION_OAUTH_LOOPBACK_PORT, '127.0.0.1', () => {
      activeServer = server;
      const authUrl =
        `https://api.notion.com/v1/oauth/authorize` +
        `?client_id=${encodeURIComponent(clientId)}` +
        `&response_type=code` +
        `&owner=user` +
        `&redirect_uri=${encodeURIComponent(NOTION_OAUTH_REDIRECT_URI)}` +
        `&state=${encodeURIComponent(stateNonce)}`;
      shell.openExternal(authUrl);
    });
  });
}
