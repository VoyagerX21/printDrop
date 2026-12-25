# Deploying PrintOnce with Docker Hub & Docker Compose

PrintOnce ships with a multi-stage standalone [Dockerfile](Dockerfile) and a zero-retention [docker-compose.yml](docker-compose.yml) pairing the app with `redis:7-alpine` (persistence disabled: `--save "" --appendonly no`).

> **Important (HTTPS required):** Browser Web Crypto (`crypto.subtle`) only runs on `https://` domains or `http://localhost`. Put a TLS reverse proxy (Caddy, Nginx, Cloudflare Tunnel, or Traefik) in front of port `3000` in production.

---

## 1. Test Locally with Docker Compose

```bash
cp .env.example .env
# Edit .env and set a strong REDIS_PASSWORD
docker compose up --build -d
docker compose ps
```

Verify health & Redis mode:

```bash
curl http://localhost:3000/api/health
# Expected: {"ok":true,"storageMode":"redis"}
```

---

## 2. Build & Publish the Image to Docker Hub

Replace `<username>` with your Docker Hub username:

```bash
docker login
docker build -t <username>/printonce:1.0.0 -t <username>/printonce:latest .
docker push <username>/printonce:1.0.0
docker push <username>/printonce:latest
```

### Multi-architecture build (for both AMD64 servers & ARM64/Raspberry Pi/AWS Graviton)

```bash
docker buildx create --use --name printonce-builder 2>/dev/null || docker buildx use printonce-builder
docker buildx build \
  --platform linux/amd64,linux/arm64 \
  -t <username>/printonce:1.0.0 \
  -t <username>/printonce:latest \
  --push .
```

---

## 3. Deploy on Any Server (Pulling from Docker Hub)

Copy only `docker-compose.yml` and `.env` to your server (you don't need the source code on the server):

```env
DOCKERHUB_IMAGE=<username>/printonce:latest
PORT=3000
REDIS_PASSWORD=<long-random-secret>
```

Start the stack (pulls your published image without rebuilding):

```bash
docker compose pull
docker compose up -d --no-build
```

Check logs:

```bash
docker compose logs -f printonce
```

Stop everything:

```bash
docker compose down
```

---

## Security & Scaling Notes

- **Private Redis:** Redis is attached only to the internal `printonce-internal` bridge network — port `6379` is never exposed to the host or internet.
- **Zero-retention Redis:** `--save "" --appendonly no` guarantees encrypted blobs never touch disk inside the Redis container.
- **Non-root container:** Runs as UID `1001` (`nextjs`) with `cap_drop: [ALL]` and `no-new-privileges:true`.
- **Single vs multi-replica SSE:** Single-container Compose delivers SSE events instantaneously via in-process `EventEmitter`. Multiple replicas behind a load balancer stay synced on heartbeat reads from Redis (add Redis Pub/Sub if you scale horizontally and need sub-second cross-replica kill switches).
