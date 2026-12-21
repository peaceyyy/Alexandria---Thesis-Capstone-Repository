# Local Frontend with DCISM Backend via SSH Tunnel

This guide shows how to run the Alexandria Next.js app locally on your machine (`http://localhost:3000`) while connecting its backend to the DCISM PostgreSQL database on `ver.dcism.org` through an SSH tunnel.

> [!IMPORTANT]
> **Target staging only.** Point local development at the staging database and schema (`s24103175_alexandria` / `alexandria_scratch`). Never point local dev credentials at the production schema (`alexandria_prod_db`).

---

## How the setup works

- **Frontend + Next.js server:** Runs locally via `bun run dev` on `http://localhost:3000`.
- **Auth & user profiles:** Still connects directly to the shared Supabase project over HTTPS (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`).
- **Thesis database (DCISM Postgres):** PostgreSQL on `ver.dcism.org` only listens on `127.0.0.1:5432` and is not exposed to the internet. An SSH tunnel forwards a local port on your machine (for example, `127.0.0.1:15432`) to `127.0.0.1:5432` on `ver.dcism.org`.
- **Thesis PDF files:** Stored on your local disk inside `DCISM_THESIS_PDF_DIR`, not on `ver.dcism.org` (see [PDF storage behavior](#pdf-storage-behavior) below).

```text
Browser (http://localhost:3000)
  └── Next.js dev server (local)
        ├── Supabase Auth / public.users (HTTPS)
        ├── Local disk: DCISM_THESIS_PDF_DIR (PDF files)
        └── 127.0.0.1:15432 ──[ SSH tunnel via ver.dcism.org:22072 ]──▶ 127.0.0.1:5432 (DCISM Postgres)
```

---

## Prerequisites

- **Bun** installed locally (`1.4.5`, matching `Alexandria/package.json`)
- **OpenSSH client** (`ssh` command available in PowerShell, Terminal, or Git Bash)
- **SSH access** to `ver.dcism.org` (port `22072`, user `s24103175`)
- **Staging credentials** (keep these local — never commit them to git):
  - Supabase URL, anon key, and service role key
  - DCISM staging `browse` password (`s24103175_alexandria_browse`)
  - DCISM staging `write` password (`s24103175_alexandria_write`) — only needed if you want to test uploads, reviews, or edits

---

## Step 1: Create a local PDF folder

Alexandria requires `DCISM_THESIS_PDF_DIR` to be an **absolute path to a real folder** (not a symlink) outside the project's public web root.

**Windows (PowerShell):**
```powershell
mkdir "$HOME\alexandria-local-pdfs"
```

**macOS / Linux:**
```bash
mkdir -p "$HOME/alexandria-local-pdfs"
chmod 700 "$HOME/alexandria-local-pdfs"
```

---

## Step 2: Configure `Alexandria/.env.local`

Create or update `Alexandria/.env.local` (this file is gitignored and must never be committed).

Replace the placeholder values with your local paths and staging credentials:

```env
# 1. Supabase Auth & public.users
NEXT_PUBLIC_SUPABASE_URL=<supabase-url>
NEXT_PUBLIC_SUPABASE_ANON_KEY=<supabase-anon-key>
SUPABASE_SERVICE_ROLE_KEY=<supabase-service-role-key>

# 2. DCISM Postgres schema & host guard
DCISM_POSTGRES_ALLOWED_HOSTS=alexandria-staging.dcism.org
DCISM_POSTGRES_SCHEMA=alexandria_scratch
DCISM_POSTGRES_ALLOW_LOCALHOST=true

# 3. SSH tunnel target (matches the local port in Step 3)
DCISM_POSTGRES_HOST=127.0.0.1
DCISM_POSTGRES_PORT=15432

# 4. Staging read-only browse login
DCISM_POSTGRES_BROWSE_ENABLED=true
DCISM_POSTGRES_BROWSE_DATABASE=s24103175_alexandria
DCISM_POSTGRES_BROWSE_USER=s24103175_alexandria_browse
DCISM_POSTGRES_BROWSE_PASSWORD=<staging-browse-password>

# 5. Local folder for PDF files (use an absolute path for your OS)
# Windows example: C:\Users\<your-username>\alexandria-local-pdfs
# macOS/Linux example: /home/<your-username>/alexandria-local-pdfs
DCISM_THESIS_PDF_DIR=<absolute-path-to-alexandria-local-pdfs>

# 6. Staging write login (set UPLOAD_ENABLED=false if you only want read-only browsing)
DCISM_POSTGRES_UPLOAD_ENABLED=true
DCISM_POSTGRES_WRITE_DATABASE=s24103175_alexandria
DCISM_POSTGRES_WRITE_USER=s24103175_alexandria_write
DCISM_POSTGRES_WRITE_PASSWORD=<staging-write-password>
```

> [!NOTE]
> `DCISM_POSTGRES_ALLOW_LOCALHOST=true` only works when `NODE_ENV` is not `production` (such as `bun run dev`). Running `bun run build && bun run start` sets `NODE_ENV=production` and will intentionally reject `localhost` requests as a safety guard.

---

## Step 3: Start the SSH tunnel (Terminal 1)

Open a terminal and forward local port `15432` to PostgreSQL (`127.0.0.1:5432`) on `ver.dcism.org`:

```bash
ssh -N -p 22072 -L 127.0.0.1:15432:127.0.0.1:5432 s24103175@ver.dcism.org
```

What each flag does:
- `-N`: Do not open a remote shell; keep the connection open solely for port forwarding.
- `-p 22072`: Connects to DCISM's SSH port.
- `-L 127.0.0.1:15432:127.0.0.1:5432`: Listens on your machine's `127.0.0.1:15432` and forwards traffic to `127.0.0.1:5432` on `ver.dcism.org`.

After you authenticate, the terminal will sit quietly with no prompt — that means the tunnel is active. Keep this terminal open while working, and press `Ctrl+C` when you are done.

**Optional keepalive flags** (helps prevent idle disconnects):
```bash
ssh -N -o ServerAliveInterval=30 -o ServerAliveCountMax=3 -p 22072 -L 127.0.0.1:15432:127.0.0.1:5432 s24103175@ver.dcism.org
```

---

## Step 4: Start the local frontend (Terminal 2)

In a second terminal:

```bash
cd Alexandria
bun install
bun run dev
```

Open `http://localhost:3000/home` in your browser.

---

## Step 5: Verify the connection

Check the Next.js terminal output after starting the server and loading `/home`. You should see both log lines confirming DCISM Postgres is active instead of falling back to Supabase:

```text
[alexandria] Startup backend config: DCISM Postgres candidate (target=127.0.0.1:15432, schema=alexandria_scratch, allowedHosts=alexandria-staging.dcism.org, write=enabled, allowLocalhost=true) | Auth: Supabase
[alexandria] Active thesis backend: DCISM Postgres (requestHost=localhost:3000, target=127.0.0.1:15432, schema=alexandria_scratch, allowedHosts=alexandria-staging.dcism.org, write=enabled) | Auth: Supabase
```

If you see `Active thesis backend: Supabase (...)`, check the troubleshooting section below.

---

## PDF storage behavior

Because `DCISM_THESIS_PDF_DIR` reads from the machine running Next.js:

- **Existing staging theses:** Metadata rows load from `ver.dcism.org`, but their PDF files live on `ver.dcism.org` — not on your laptop. Opening their PDF locally will return `404` unless you copy those `<uuid>.pdf` files into your local `DCISM_THESIS_PDF_DIR`.
- **New local uploads:** Uploading a thesis locally writes the database row to `alexandria_scratch` on `ver.dcism.org`, but saves the `<uuid>.pdf` file to your local `DCISM_THESIS_PDF_DIR`. That PDF will preview fine locally, but will not exist on `https://alexandria-staging.dcism.org`.
- **Keep staging tidy:** Tag test submissions clearly (for example, prefix the title with `[LOCAL TEST]`) and clean up test rows/files when you finish testing.

---

## Troubleshooting

| Symptom | Likely cause | Fix |
| --- | --- | --- |
| Log says `Active thesis backend: Supabase (... requestHost=localhost:3000 is not allowed ...)` | `DCISM_POSTGRES_ALLOW_LOCALHOST` is not `true`, or you ran `bun run start` (`NODE_ENV=production`) instead of `bun run dev`. | Set `DCISM_POSTGRES_ALLOW_LOCALHOST=true` in `Alexandria/.env.local` and run `bun run dev`. |
| `ECONNREFUSED 127.0.0.1:15432` or connection timeout | The SSH tunnel is not running, dropped, or uses a different port. | Check Terminal 1, restart the `ssh -N ...` command, and confirm `DCISM_POSTGRES_PORT` matches the `-L` port. |
| `bind: Address already in use` when starting SSH | Another process (or an older tunnel) is already using port `15432`. | Close the old tunnel or pick another local port (e.g. `15433`) and update `DCISM_POSTGRES_PORT` to match. |
| Error: `DCISM_POSTGRES_SCHEMA is required` | `DCISM_POSTGRES_SCHEMA` is missing or blank in `.env.local`. | Set `DCISM_POSTGRES_SCHEMA=alexandria_scratch` and restart `bun run dev`. |
| Error: `The configured thesis PDF root directory is unavailable` | `DCISM_THESIS_PDF_DIR` does not exist, is a relative path, or is a symlink. | Create a real folder, set its full absolute path in `DCISM_THESIS_PDF_DIR`, and restart `bun run dev`. |
| `404` when opening a PDF for an older staging thesis | The `<uuid>.pdf` file exists on `ver.dcism.org` but not in your local `DCISM_THESIS_PDF_DIR`. | Expected for remote staging records; upload a fresh local test thesis or copy the PDF locally if you need to preview it. |

---

## Related docs

- [DCISM Staging Deployment & Restart Runbook](dcism-staging-deployment-runbook.md)
- [Local Dev Testing Against DCISM PostgreSQL (Implementation Plan)](../reports/2026-12-07-local-dev-postgres-tunnel-plan.md)
- [DCISM Production Cutover Runbook](dcism-production-cutover-runbook.md)
