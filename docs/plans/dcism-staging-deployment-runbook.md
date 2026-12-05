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

2. **Find your current staging worker PIDs and restart them via the supervisor:**
   ```bash
   ps -u "$USER" -o pid,ppid,args | grep -E '20348|next-server' | grep -v grep
   ```
   Kill both the `bun` wrapper PID and its child `next start` PID (never touch PIDs belonging to other users), then wait a few seconds for the supervisor to respawn:
   ```bash
   kill <bun-pid> <next-pid>
   sleep 3
   ps -u "$USER" -o pid,ppid,args | grep -E '20348|next-server' | grep -v grep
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
