# Deploying PrintDrop on Render

PrintDrop ships with a ready-to-use Render Blueprint ([render.yaml](render.yaml)) that provisions:

1. **`printdrop-redis`** — Private Redis-compatible **Key Value** instance (`ipAllowList: []`, internal network only, `maxmemoryPolicy: volatile-ttl`).
2. **`printdrop`** — Docker **Web Service** built directly from [Dockerfile](Dockerfile), wired to `REDIS_URL` automatically, with health checks at `/api/health`.

Render automatically provides **HTTPS** (`https://<your-app>.onrender.com`), which enables the browser's Web Crypto API (`crypto.subtle`) automatically.

---

## Option 1 — Deploy via Blueprint (Recommended, ~3 minutes)

1. **Push this repository to GitHub (or GitLab)** including `render.yaml` and `Dockerfile`.
   *(Ensure `.env` stays ignored — never push secrets to Git.)*
2. Sign in to the [Render Dashboard](https://dashboard.render.com).
3. Click **New +** → **Blueprint**.
4. Connect and select your **PrintDrop** repository.
5. Render reads [render.yaml](render.yaml) and shows the two services (`printdrop-redis` and `printdrop`).
6. When prompted for **`JEV_API_KEY`** (`sync: false`), enter your active TypeSafe AI key — or leave it blank if you don't want the optional filename advisor.
7. Click **Apply** / **Deploy Blueprint**.
8. Once both services show **Live**, verify:
   ```bash
   curl https://<your-app>.onrender.com/api/health
   # Expected: {"ok":true,"storageMode":"redis"}
   ```

---

## Option 2 — Deploy from Your Published Docker Hub Image

If you prefer pulling from **Docker Hub** instead of building from source on Render:

1. First create a **Key Value** instance in Render (`New + → Key Value`, name it `printdrop-redis`, leave **IP Allow List** empty for internal-only access) and copy its **Internal Redis URL**.
2. Click **New +** → **Web Service** → **Existing Image**.
3. Enter your image URL: `docker.io/<your-username>/printdrop:latest`.
4. Add environment variables:
   - `NODE_ENV` = `production`
   - `HOSTNAME` = `0.0.0.0`
   - `REDIS_URL` = *(paste Internal Redis URL)*
   - `JEV_API_KEY` = *(optional)*
5. Under **Advanced**, set **Health Check Path** to `/api/health`.
6. Click **Create Web Service**.

---

## Important Production Notes on Render

- **Free-tier limits:**
  - `printdrop` (`free`) spins down after 15 minutes of inactivity (first request after sleep takes ~30–50s to wake). Upgrade to `starter` for instant always-on print links at shops.
  - `printdrop-redis` (`free`) has **25 MB** memory. Since PrintDrop supports uploads up to 15 MB, upgrade the Key Value plan if multiple large PDFs are active simultaneously.
- **SSE & live updates:** Single-instance Render web services deliver SSE events instantaneously via in-process `EventEmitter`. If you scale horizontally to multiple instances later, add Redis Pub/Sub so kill-switch events reach other instances instantly.
- **Optional custom domain:** Add your domain under **Settings → Custom Domains** in Render — TLS certificates are provisioned automatically.
- **Updating `PORT`:** Render automatically injects `PORT` (default `10000`) into Docker web services. PrintDrop's `Dockerfile` and `server.js` honor `process.env.PORT` automatically.
