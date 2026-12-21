# Local Dev Testing Against DCISM PostgreSQL (SSH Tunnel Plan)

> **Archive note:** Original implementation plan. Follow the [current SSH tunnel guide](../guides/local-frontend-ssh-tunnel-backend.md) for local setup.

> **Status:** Planned for implementation on a separate local-testing branch (forked from `school-postgres-migration` after sidebar cleanup / staging workflow checks).
> **Goal:** Run `bun run dev` (`http://localhost:3000`) locally on Windows while connecting the backend to DCISM PostgreSQL (`s24103175_alexandria` / `alexandria_scratch` on `ver.dcism.org`) through a local SSH port-forward tunnel — without exposing PostgreSQL publicly or weakening staging production host checks.

---

## 1. Why it does not work today

Three staging safety checks currently block local `next dev` from reading or writing DCISM Postgres:

1. **Staging `Host` header check:** `isSchoolThesisBrowseEnabled()` in `Alexandria/lib/services/school-thesis-browse.ts` requires `host` to match `alexandria-staging.dcism.org` (or `:443`). Local requests use `localhost:3000` or `127.0.0.1:3000`.
2. **Derived upload gate:** `isSchoolThesisUploadEnabled()` in `Alexandria/lib/services/school-thesis-upload-config.ts` depends on `isSchoolThesisBrowseEnabled()`.
3. **Hardcoded socket target:** Both `getSchoolPool()` (`school-thesis-browse.ts`) and `getSchoolWritePool()` (`school-thesis-upload-config.ts`) hardcode `host: "localhost"` and `port: 5432`. Because DCISM Postgres listens locally on `ver.dcism.org:5432`, local Windows needs a forwarded port (for example `127.0.0.1:15432`).

---

## 2. Explicit Scope & Tradeoffs

- **Postgres stays unexposed:** Port `5432` remains bound locally on `ver.dcism.org`. Local dev connects strictly over an authenticated SSH tunnel (`ssh -N -p 22072 -L 15432:127.0.0.1:5432 s24103175@ver.dcism.org`).
- **PDF storage stays split per machine:** `resolveVerifiedPdfRoot()` in `Alexandria/lib/services/school-thesis-files.ts` reads `DCISM_THESIS_PDF_DIR` from the local machine's filesystem (must be an absolute, real directory, not a symlink).
  - PDFs uploaded during local dev are stored on the local Windows disk, while rows go into `alexandria_scratch` on `ver.dcism.org`.
  - PDFs previously uploaded on staging won't exist on local disk (unless manually copied into your local `DCISM_THESIS_PDF_DIR`), and PDFs uploaded from local dev won't exist on `ver.dcism.org`.
  - Keep test submissions made through local dev clearly tagged/isolated (or delete test rows from `alexandria_scratch` / delete orphan test PDFs later) so staging data stays tidy.
- **No production relaxation:** `localhost` / `127.0.0.1` host acceptance must require **both** non-production (`process.env.NODE_ENV !== "production"`) **and** an explicit opt-in env flag (`DCISM_POSTGRES_ALLOW_LOCALHOST=true`). `next build` / `next start` on staging continues to reject anything other than `alexandria-staging.dcism.org`.

---

## 3. Code Changes on the Local-Testing Branch

Keep the diff narrow (2 service config files + unit tests + `.env.example` docs) so merging later only touches predictable lines.

### A. Configurable PG host & port (`school-thesis-browse.ts` & `school-thesis-upload-config.ts`)

1. Add a small shared helper (or small config parser in `school-thesis-browse.ts`, exported and reused by `school-thesis-upload-config.ts` so validation logic is not duplicated):
   - Read optional `DCISM_POSTGRES_HOST` (trimmed; default `"localhost"`). Reject empty strings or accidental protocol prefixes.
   - Read optional `DCISM_POSTGRES_PORT` (default `5432`). Parse strictly as a base-10 integer in `1..65535`; throw a clear configuration error if invalid.
2. Replace hardcoded `host: "localhost", port: 5432` in `getSchoolPool()` and `getSchoolWritePool()` with the parsed host and port.
3. Optional connection tuning: keep `connect_timeout: 5`, `idle_timeout: 20`, `max: 3`, `fetch_types: false`, and existing read-only / statement timeout options unchanged.

### B. Safe dev-only host gate (`school-thesis-browse.ts`)

Update `isSchoolThesisBrowseEnabled()`:
- Keep `if (process.env.DCISM_POSTGRES_BROWSE_ENABLED !== "true") return false;`.
- Always allow `host === "alexandria-staging.dcism.org" || host === "alexandria-staging.dcism.org:443"`.
- Only when `process.env.NODE_ENV !== "production" && process.env.DCISM_POSTGRES_ALLOW_LOCALHOST === "true"`:
  - Also allow `localhost`, `127.0.0.1`, or `[::1]` with any port (`/^((localhost|127\.0\.0\.1|\[::1\])(:\d+)?)$/`).
  - Never match arbitrary hosts or non-loopback domains.

### C. Update `.env.example`

Document the optional tunnel overrides without any real secrets or server details:
```env
# Optional host/port overrides (e.g. local SSH tunnel); defaults to localhost:5432
DCISM_POSTGRES_HOST=
DCISM_POSTGRES_PORT=
# Set to true only for local non-production dev when tunneling to DCISM Postgres
DCISM_POSTGRES_ALLOW_LOCALHOST=false
```

### D. Unit Tests

Add/extend Vitest unit tests (without requiring a live SSH tunnel or DB connection) covering:
1. Production mode (`NODE_ENV=production`) still rejects `localhost:3000` even if `DCISM_POSTGRES_ALLOW_LOCALHOST=true`.
2. Non-production with `DCISM_POSTGRES_ALLOW_LOCALHOST=true` allows `localhost:3000` and `127.0.0.1:3000`, while rejecting arbitrary external hostnames.
3. Missing `DCISM_POSTGRES_ALLOW_LOCALHOST` rejects `localhost:3000` even in development.
4. Default host/port resolves to `localhost` and `5432`; valid overrides (`127.0.0.1`, `15432`) pass through; invalid ports (`abc`, `0`, `70000`) throw cleanly.

---

## 4. Developer Local Setup (Windows + SSH Tunnel)

1. **Create a local scratch PDF directory** (outside the repo, real folder, not a symlink), for example:
   `C:\Users\<user>\alexandria-local-pdfs`
2. **Configure `Alexandria/.env.local` locally** (never commit):
   - Keep `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` for auth/sessions.
   - Set:
     ```env
     DCISM_POSTGRES_BROWSE_ENABLED=true
     DCISM_POSTGRES_BROWSE_DATABASE=s24103175_alexandria
     DCISM_POSTGRES_BROWSE_USER=s24103175_alexandria_browse
     DCISM_POSTGRES_BROWSE_PASSWORD=<staging-browse-password>
     DCISM_THESIS_PDF_DIR=C:\Users\<user>\alexandria-local-pdfs

     DCISM_POSTGRES_UPLOAD_ENABLED=true
     DCISM_POSTGRES_WRITE_DATABASE=s24103175_alexandria
     DCISM_POSTGRES_WRITE_USER=s24103175_alexandria_write
     DCISM_POSTGRES_WRITE_PASSWORD=<staging-write-password>

     DCISM_POSTGRES_HOST=127.0.0.1
     DCISM_POSTGRES_PORT=15432
     DCISM_POSTGRES_ALLOW_LOCALHOST=true
     ```
3. **Open the SSH tunnel in Terminal 1:**
   ```bash
   ssh -N -p 22072 -L 15432:127.0.0.1:5432 s24103175@ver.dcism.org
   ```
   *(Keep this terminal open while testing locally; exit with `Ctrl+C` when done.)*
4. **Run Next.js locally in Terminal 2:**
   ```bash
   cd Alexandria
   bun run dev
   ```
   Visit `http://localhost:3000/home`.

---

## 5. Verification Checklist for the Separate Agent

- [ ] Unit tests for host gating and `DCISM_POSTGRES_HOST`/`DCISM_POSTGRES_PORT` parsing pass (`bun run test:run ...`).
- [ ] `bun run lint`, `bun run typecheck`, and `bun run build` pass cleanly.
- [ ] Confirm `NODE_ENV=production` still rejects `localhost` host headers.
- [ ] Live smoke test over SSH tunnel: `/home` browse, `/school/upload` submit (saves PDF locally + inserts row into `alexandria_scratch`), `/school/review` comment/flag, `/school/submissions` correction + resubmission, and `/api/school/theses/[id]/file` inline/download preview for the locally uploaded thesis.
