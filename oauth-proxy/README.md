# Stick-It 1-Click Notion OAuth Proxy (Free Serverless Deployment)

When distributing **Stick-It** publicly to 1,000+ users, Notion's Public OAuth requires exchanging a temporary `code` for an `access_token` using your Notion `CLIENT_SECRET`. Putting `CLIENT_SECRET` inside a desktop `.exe` or public GitHub repository is unsafe—this 1-file serverless endpoint keeps `NOTION_CLIENT_SECRET` safely on Vercel's free tier (supports 100,000+ sign-ins/month for $0).

## 3-Minute Setup for Public 1-Click "Sign in with Notion"

1. **Create a Public Notion Integration:**
   - Go to https://www.notion.so/profile/integrations → **New integration** → set Type to **Public**.
   - Add this exact **Redirect URI**:
     ```
     http://localhost:43821/callback
     ```
   - Copy your **OAuth Client ID** and **OAuth Client Secret**.

2. **Deploy `oauth-proxy/` to Vercel:**
   ```powershell
   cd oauth-proxy
   npx vercel deploy --prod
   ```
   In your Vercel Project Settings → **Environment Variables**, add:
   - `NOTION_CLIENT_ID` = `<your_oauth_client_id>`
   - `NOTION_CLIENT_SECRET` = `<your_oauth_client_secret>`
   Redeploy once (`npx vercel --prod`) so the env vars take effect.

3. **Set Your Public Client ID & Proxy URL in Stick-It:**
   - Open `src/constants/oauth.ts` and paste:
     ```ts
     export const DEFAULT_NOTION_OAUTH_CLIENT_ID = '<your_oauth_client_id>';
     export const DEFAULT_NOTION_OAUTH_PROXY_URL = 'https://<your-vercel-app>.vercel.app/api/notion-token';
     ```
   - Rebuild with `npm run dist`! Every user will now get instant 1-click **"Sign in with Notion"** right in the app.
