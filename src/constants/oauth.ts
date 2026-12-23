// Public Notion OAuth Configuration for 1-Click "Sign in with Notion".
// Set these once after deploying `oauth-proxy/` to Vercel/Cloudflare (client_secret stays ONLY on the server!).
export const NOTION_OAUTH_LOOPBACK_PORT = 43821;
export const NOTION_OAUTH_REDIRECT_URI = `http://localhost:${NOTION_OAUTH_LOOPBACK_PORT}/callback`;

export const DEFAULT_NOTION_OAUTH_CLIENT_ID = '';
export const DEFAULT_NOTION_OAUTH_PROXY_URL = '';
