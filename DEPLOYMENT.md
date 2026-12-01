# Free Deployment Guide — Sangeetkar

This setup runs **100% free** with the frontend on **Vercel** (`https://musicapp.alwaystired.me`) and the backend on **Render Free** (or **Koyeb Free** / **Hugging Face Spaces**).

---

## 1. Deploy the Backend (Free)

### Option A: Render Free (Easiest — uses `render.yaml`)
1. Push your repository to GitHub.
2. Go to [render.com](https://render.com) → **New +** → **Blueprint** → select `SANGEETKAR-MUSIC-PLAYER`.
3. Render detects [`render.yaml`](./render.yaml) and builds [`backend/Dockerfile`](./backend/Dockerfile) with Node 22 + `yt-dlp`.
4. Copy your backend URL (e.g. `https://sangeetkar-backend.onrender.com`).

> **Tip on Render cold starts:** Render Free sleeps after 15 minutes of inactivity (~25s wake-up; the UI already displays a calm *"Waking up audio server…"* banner). You can optionally ping `https://your-backend.onrender.com/api/health` every 14 minutes with a free monitor like [cron-job.org](https://cron-job.org) when you want instant wake-ups during hangout hours.

### Option B: Koyeb Free or Hugging Face Spaces (Docker)
- Point either platform at [`backend/Dockerfile`](./backend/Dockerfile) with root directory `backend`, port `3001`, and set:
  - `FRONTEND_URL=https://musicapp.alwaystired.me`
  - `JWT_SECRET=<any random string>`

### Handling YouTube Bot Checks on Cloud IPs (Optional)
Sangeetkar already uses a **3-tier fallback chain** (`yt-dlp` → `youtubei.js` → Piped API). If a free cloud datacenter IP is ever rate-limited by YouTube:
1. Export YouTube cookies from a burner account using a browser extension into `cookies.txt`.
2. Encode it as base64: `base64 -w 0 cookies.txt`.
3. Add `YT_COOKIES_B64=<that base64 string>` to your backend environment variables.

### Optional: Persistent Free Database (Only needed for Discord Saved Playlists)
Guest listening rooms require **no database at all**. If you enable optional Discord login and want saved playlists to survive free-tier redeploys:
1. Create a free database at [turso.tech](https://turso.tech).
2. Add `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN` to your backend env vars — Sangeetkar switches to Turso automatically.

---

## 2. Deploy the Frontend on Vercel (`musicapp.alwaystired.me`)

1. Go to [vercel.com](https://vercel.com) → **Add New Project** → import `SANGEETKAR-MUSIC-PLAYER`.
2. Set **Root Directory** to `frontend`.
3. Add Environment Variable:
   - `VITE_BACKEND_URL` = `https://your-backend-url` (no trailing slash).
4. Deploy. (`frontend/vercel.json` automatically handles `/room/:id` SPA routing!)

### Connect Custom Subdomain `musicapp.alwaystired.me`
1. In your Vercel project → **Settings** → **Domains** → add `musicapp.alwaystired.me`.
2. In your DNS provider for `alwaystired.me`, add a **CNAME** record:
   - **Host / Name**: `musicapp`
   - **Target / Value**: `cname.vercel-dns.com`
3. Wait 1–5 minutes for SSL provisioning — your app is live at `https://musicapp.alwaystired.me`!
