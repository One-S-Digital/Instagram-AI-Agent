# V1 Render Build Plan (Core Build)

## Objective
Deliver a stable, deployable, usable V1 on Render with three separated services:

- **instagram-api** (web service): auth + jobs API + job status/logs
- **instagram-worker** (background worker): Instagram automation job executor
- **instagram-frontend** (static site): dashboard for login, submit, and monitoring

This plan converts the current monolithic/infinite-loop bot runtime into a queue-driven web architecture.

---

## 1) Target Architecture (3 Services)

### A. `instagram-api` (Render Web Service)
**Responsibilities**
- JWT auth (or temporary admin token mode for V1)
- Job creation (`POST /jobs`)
- Job status (`GET /jobs/:id`)
- Lightweight operational endpoints (`GET /health`)

**Must not do**
- No Puppeteer/Playwright startup
- No infinite loops
- No browser session management in API process

### B. `instagram-worker` (Render Background Worker)
**Responsibilities**
- Consume queued jobs from Redis (BullMQ)
- Execute Instagram browser automation
- Persist job progress and logs to MongoDB
- Maintain session/cookies on mounted disk (`/data`)

### C. `instagram-frontend` (Render Static Site)
**Responsibilities**
- Login/auth flow
- Submit jobs
- Poll/view job status + logs

---

## 2) Repository Structure (Minimum)

```text
/src
  /api
    index.ts
    routes.ts
  /worker
    worker.ts
    instagram.ts
  /shared
    config.ts
    mongo.ts
    queue.ts
    logger.ts
/frontend
  ...
```

### Mapping from current codebase
- Move Express bootstrap concerns from current `src/app.ts` and `src/index.ts` into `/src/api/index.ts`.
- Move Instagram automation logic from `src/client/Instagram.ts` into `/src/worker/instagram.ts`.
- Centralize shared utilities now spread across `src/config/*`, `src/utils/*`, and `src/secret/*` under `/src/shared/*`.

---

## 3) Queue + Storage Design (Render Practical)

## Queue
- **BullMQ + Redis** with `REDIS_URL`
- Queue name from `QUEUE_NAME` (default `instagram-jobs`)

## Persistence
- **MongoDB** via `MONGODB_URI`
- Collections:
  - `jobs`: request payload, status, timestamps, retry counters
  - `job_logs`: append-only logs per job
  - `sessions`: account/session metadata (cookie file refs + health)

## Worker Disk
- Mount Render disk at `/data`
- Store cookie/session files in `/data/cookies`
- Never rely on ephemeral working directory for persistent session state

---

## 4) Build Outputs & NPM Scripts

## Build target
- `npm run build` emits compiled files to `/build`

## Runtime entrypoints
- API: `node build/api/index.js`
- Worker: `node build/worker/worker.js`

## Root `package.json` scripts (minimum)
- `build`
- `start:api`
- `start:worker`
- `typecheck`

---

## 5) Render Deployment (IaC)

Create `render.yaml` defining:

1. **Web Service**: `instagram-api`
   - Start command: `npm run start:api`
2. **Background Worker**: `instagram-worker`
   - Start command: `npm run start:worker`
   - Attach disk mounted at `/data`
3. **Static Site**: `instagram-frontend`
   - Build/publish from `/frontend`

## Required environment variables
- `MONGODB_URI`
- `JWT_SECRET`
- `REDIS_URL` (if/when BullMQ replaces the Mongo-backed V1 fallback queue)
- `QUEUE_NAME`
- `OPENROUTER_API_KEY`
- `OPENROUTER_FREE_MODELS` as a comma-separated list of explicit free model IDs. Do not use `openrouter/free` for this app's default ordering because the app should try named free models before paid fallback models.
  - Default: `deepseek/deepseek-r1:free,qwen/qwen3-coder:free,meta-llama/llama-3.3-70b-instruct:free,google/gemma-3-12b-it:free`
- `OPENROUTER_PAID_FALLBACK_MODELS` as exactly two comma-separated paid fallback model IDs.
  - Default: `mistralai/magistral-small-2506,meta-llama/llama-3.1-8b-instruct`
- `OPENROUTER_SITE_URL` and `OPENROUTER_APP_NAME` (optional attribution headers)
- `IGusername`, `IGpassword` (or account vault integration later)

> All secrets must be configured in Render's environment variable settings (or secret files) and never committed to this repository.

---

## 6) V1 API Contract (Minimum)

## `GET /health`
Returns service liveness and dependency checks.

## `POST /auth/login`
Two options:
- **V1-fast**: admin token exchange
- **V1-proper**: username/password + JWT issuance

## `POST /jobs`
Enqueue one automation task.

**Request (example)**
```json
{
  "type": "runHashtagEngagement",
  "payload": {
    "hashtags": ["ai", "automation"],
    "maxPosts": 20
  }
}
```

**Response (example)**
```json
{
  "id": "job_123",
  "status": "queued"
}
```

## `GET /jobs/:id`
Returns status + latest logs.

---

## 7) Worker Job Contract (Minimum)

Implement these job types:

1. `runHashtagEngagement`
   - Replaces current infinite run loop
   - Processes bounded number of posts then exits

2. `processPostUrl`
   - Handles one explicit post URL

3. `loginAndSaveSession`
   - Performs login/session refresh
   - Persists updated cookies in `/data/cookies`

Each job must be:
- **bounded** (has max runtime and max actions)
- **retryable** (safe to retry with idempotency keys)
- **observable** (logs persisted and queryable)

---

## 8) Implementation Phases

## Phase 0 — Preflight (0.5 day)
- Freeze current behavior and list all env vars
- Add dependency checks for Mongo/Redis presence
- Define DTOs for job request/response

## Phase 1 — Shared foundation (1 day)
- Add `/src/shared/config.ts` with strict env validation
- Add `/src/shared/mongo.ts` and `/src/shared/queue.ts`
- Standardize logger to produce structured JSON logs

## Phase 2 — API extraction (1 day)
- Create `/src/api/index.ts` and `/src/api/routes.ts`
- Add endpoints: `/health`, `/auth/login`, `/jobs`, `/jobs/:id`
- Remove any automation execution from API process

## Phase 3 — Worker extraction (1.5 days)
- Create `/src/worker/worker.ts` consumer bootstrap
- Port Instagram automation into bounded job handlers
- Add cookie persistence path config (`COOKIE_DIR=/data/cookies`)

## Phase 4 — Frontend MVP (1.5 days)
- Scaffold frontend app
- Pages: Login, New Job, Job Detail
- Poll `GET /jobs/:id` and render logs/status timeline

## Phase 5 — Render deployment (0.5–1 day)
- Add `render.yaml`
- Configure three services and env vars
- Smoke test end-to-end queue flow in Render

---

## 9) Definition of Done (V1 Success Criteria)

V1 is complete when all are true:

- Render deploys all **3 services** successfully.
- Worker consumes jobs from Redis reliably.
- Session cookies persist across worker restarts on mounted disk.
- User can submit a job via frontend and view status/logs until completion.
- API remains responsive while worker executes long-running jobs.

---

## 10) Risks & Mitigations

1. **Instagram anti-bot friction**
   - Mitigation: slow randomized actions, bounded jobs, backoff/retry

2. **Session invalidation**
   - Mitigation: explicit `loginAndSaveSession` job + health checks

3. **Headless browser stability on Render**
   - Mitigation: pin browser versions, add startup diagnostics, capture artifacts

4. **Unbounded execution costs**
   - Mitigation: enforce per-job action caps and max runtime

5. **Secrets sprawl**
   - Mitigation: central env validation + staged key consolidation

---

## 11) Immediate Next Actions (Execution Checklist)

1. Create `/src/shared/config.ts` and fail-fast env validation.
2. Introduce BullMQ queue and minimal job schema in Mongo.
3. Stand up API with the 4 minimum endpoints.
4. Port one worker handler: `processPostUrl` (smallest vertical slice).
5. Scaffold frontend with submit + status polling.
6. Add `render.yaml` and deploy all three services.
7. Run end-to-end smoke test and record baseline metrics.
