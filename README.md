# سپردن (Sepordan)

Persian RTL farm handoff system for Iran: Solar Hijri, multi-farm memberships, configurable roles, materials, task requires, review vs hours, offline worker outbox, and a scripted AI assistant.

## Run (local)

```bash
npm install
npm install --prefix web
npm install --prefix server
npm run seed --prefix server
npm run dev
```

- Web: http://localhost:5173
- API: http://localhost:8787

Copy `.env.example` values into your shell or a process manager as needed.

## Deploy (GCP)

Live service (Cloud Run, project `meetcommit`):

- Temporary URL: https://sepordan-228804627873.us-central1.run.app
- Custom domain: **https://farmers.signalgod.com** (after DNS)

Redeploy:

```powershell
powershell -File deploy/gcp/deploy.ps1
```

DNS at the host for `signalgod.com` — add:

| Host | Type | Value |
| --- | --- | --- |
| `farmers` | CNAME | `ghs.googlehosted.com.` |

Then wait for Google-managed TLS. Check: `https://farmers.signalgod.com/api/health`

## Production posture

| Area | Behavior |
| --- | --- |
| Auth | HttpOnly session cookie (`sepordan_session`). APIs no longer trust `X-Person-Id`. |
| Demo login | Passwordless account switcher via `DEMO_LOGIN` (on in development, off in production by default). |
| Worker links | Capability tokens expire (`WORKER_TOKEN_TTL_DAYS`, default 90) and can be revoked. |
| Seed | Destructive reset blocked unless `ALLOW_SEED_RESET=true`. |
| Config | `PORT`, `DB_PATH`, `CORS_ORIGINS`, `COOKIE_SECURE`, session/token TTLs. |
| Migrations | Versioned `schema_migrations` (sessions, token expiry, indexes). |
| PWA | Web manifest + service worker caches the app shell (API stays network-only). |
| CI | GitHub Actions: lint, typecheck, build, seed, `/api/health` smoke. |

### Docker

```bash
docker compose up --build
```

API listens on `:8787`. Set `CORS_ORIGINS` to your public web origin and `COOKIE_SECURE=true` behind HTTPS.

### Production checklist

1. `NODE_ENV=production`, `DEMO_LOGIN=false`, `ALLOW_SEED_RESET=false`, `COOKIE_SECURE=true`
2. Persist `DB_PATH` on a volume and take regular SQLite backups (copy while checkpointed, or `VACUUM INTO`)
3. Put TLS in front (Caddy/nginx) and point `CORS_ORIGINS` at the real web origin
4. Prefer invite + signup over demo accounts; roll real OTP/OAuth when you leave staged demos

## Demo people (when `DEMO_LOGIN=true`)

| Person | Typical roles |
| --- | --- |
| آقای احمدی | Owner on باغ احمدی and شالیزار |
| سارا | Manager on باغ احمدی; worker on گلخانه |
| ندا | Admin on باغ احمدی (roles/people access) |
| رضا | Worker |
| مجید | Owner on گلخانه؛ worker for mowing on باغ |

## What to try

1. Create a farm — empty name highlights red; manager/admin can be different people.
2. Open a farm → **وضعیت** (home): crop stages plus water/irrigation, fertilizer, pests, etc.; set partial % or done.
3. From a status tap **ایجاد کار** (same as assign). Switch to **ندا** → **ادمین** / **افراد**.
4. Open a task from **کارها** — edit, change status, revoke worker link, or delete.
5. **مواد** — planned purchase → confirm arrival → Reza collects 2 bags.
6. **دستیار** — paste the six-bag orchard sentence; answer Sara’s clarification.
7. Open a worker `/w/...` link; reports queue offline and flush when back online.
