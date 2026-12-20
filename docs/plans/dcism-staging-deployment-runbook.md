# DCISM Staging Deployment & Restart Runbook

Operational reference for deploying reviewed commits from `school-postgres-migration` to `https://alexandria-staging.dcism.org`.

## Server layout & supervision

- **SSH / SFTP host:** `ver.dcism.org` (port `22072`, user `s24103175`)
- **Repo directory:** `~/alexandria-staging.dcism.org/alexandria-staging`
- **App directory:** `~/alexandria-staging.dcism.org/alexandria-staging/Alexandria`
- **Private PDF root:** `/data/users/s24103175/alexandria-data/staging/thesis-pdfs` (`chmod 0700`, outside public web root)
- **Runtime env file:** `~/alexandria-staging.dcism.org/alexandria-staging/Alexandria/.env.local` (`chmod 0600`)
- **Process supervisor:** DCISM Custom App supervisor keeps the app running on `127.0.0.1:20348` via:
  `/usr/local/bin/bun --env-file=.env.local run --bun start --hostname 127.0.0.1 --port 20348`
  *(Do not launch a second `nohup` process alongside the supervisor — killing the active `bun` + `next start` worker PIDs causes the supervisor to respawn automatically on the new build and `.env.local`; running `nohup` separately hits `EADDRINUSE`.)*

## Required `.env.local` keys (values stay on server only)

```env
DCISM_POSTGRES_ALLOWED_HOSTS=alexandria-staging.dcism.org
DCISM_POSTGRES_SCHEMA=alexandria_scratch
DCISM_POSTGRES_ALLOW_LOCALHOST=false

DCISM_POSTGRES_BROWSE_ENABLED=true
DCISM_POSTGRES_BROWSE_DATABASE=s24103175_alexandria
DCISM_POSTGRES_BROWSE_USER=s24103175_alexandria_browse
DCISM_POSTGRES_BROWSE_PASSWORD=
DCISM_THESIS_PDF_DIR=/data/users/s24103175/alexandria-data/staging/thesis-pdfs

DCISM_POSTGRES_UPLOAD_ENABLED=true
DCISM_POSTGRES_WRITE_DATABASE=s24103175_alexandria
DCISM_POSTGRES_WRITE_USER=s24103175_alexandria_write
DCISM_POSTGRES_WRITE_PASSWORD=
```

## Deploy & restart steps (DCISM SSH)

1. **Pull the reviewed commit and install/build:**
   ```bash
   cd ~/alexandria-staging.dcism.org/alexandria-staging
   git fetch && git pull

   cd Alexandria
   bun install
   bun run build
   ```

2. **Find your current staging worker PIDs (port `20348` only) and restart them via the supervisor:**
   *(Do not grep bare `next-server` — production shares the same SSH user on port `20364`, and its `next-server` child process may not include the port flag in its own argv. Match the `bun` wrapper PID by port `20348`, then locate its child PID by `PPID`.)*
   ```bash
   ps -u "$USER" -o pid,ppid,args | grep -E 'bun.*--port[= ]20348([^0-9]|$)' | grep -v grep
   ```
   Find the child `next start` / `next-server` PID whose `PPID` equals `<staging-bun-pid>`:
   ```bash
   ps -u "$USER" -o pid,ppid,args | awk -v p="<staging-bun-pid>" '$2 == p'
   ```
   Kill only that staging `bun` wrapper PID and its child PID (never touch PIDs belonging to other users or port `20364`), then wait a few seconds for the supervisor to respawn:
   ```bash
   kill <staging-bun-pid> <staging-next-pid>
   sleep 3
   ps -u "$USER" -o pid,ppid,args | grep -E 'bun.*--port[= ]20348([^0-9]|$)' | grep -v grep
   ```

3. **Verify the respawned server locally and over HTTPS:**
   ```bash
   curl -sS -I -H 'Host: alexandria-staging.dcism.org' http://127.0.0.1:20348/api/school/theses/1/file
   curl -sS -I https://alexandria-staging.dcism.org/api/school/theses/1/file
   curl -sS -I https://alexandria-staging.dcism.org/api/school/theses/2/file
   ```
   Expect `200 OK` (`application/pdf`, `2545` bytes) on `/api/school/theses/1/file` and `404` when signed out on `/api/school/theses/2/file`.

## Rollback

- Turn off `DCISM_POSTGRES_UPLOAD_ENABLED=false` (and/or `DCISM_POSTGRES_BROWSE_ENABLED=false`) in `.env.local` and restart the worker PIDs.
- Keep committed `alexandria_scratch` records and files in `/data/users/s24103175/alexandria-data/staging/thesis-pdfs` intact for reconciliation.
