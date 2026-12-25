# DCISM Quick Deploy & Restart Runbook

Simple step-by-step guide for pulling new code, rebuilding, and restarting Alexandria on DCISM using PowerShell + SSH.

Use this when you already set up the server and database. For first-time setup or full cutover checks, see the [staging runbook](dcism-staging-deployment-runbook.md) and [production cutover runbook](dcism-production-cutover-runbook.md).

## Quick reference

| Setting | Staging | Production |
| --- | --- | --- |
| Live URL | `https://alexandria-staging.dcism.org` | `https://alexandria.dcism.org` |
| Port (loopback) | `20348` | `20365` |
| Repo folder | `~/alexandria-staging.dcism.org/alexandria-staging` | `~/alexandria.dcism.org/alexandria-prod` |
| App folder | `.../alexandria-staging/Alexandria` | `.../alexandria-prod/Alexandria` |
| Bun binary | `/data/users/s24103175/.bun/bin/bun` | `/data/users/s24103175/.bun/bin/bun` |
| Log file (outside repo) | `~/alexandria-staging.log` | `~/alexandria-prod.log` |

## Safety rules

- **Always update staging first.** Check it works before touching production.
- **Never kill bare `next-server`.** Staging and production share the same user (`s24103175`). Always match by port (`20348` for staging, `20365` for prod).
- **Never kill your SSH shell PID.** In `ps -o pid,ppid,args`, the first number is the process PID and the second number is the parent (`PPID`). Only kill the `bun` wrapper PID for the target port and its child `next start` PID.
- **Watch for auto-respawn.** If the DCISM Custom App supervisor owns the app, it restarts on its own after you kill the old PIDs. Only run the `nohup` start command if nothing comes back after a few seconds (for example, if Apache returns `503`).

## Step 0: Connect from PowerShell

Open PowerShell and connect to the DCISM server:

```powershell
ssh -p 22072 s24103175@ver.dcism.org
```

All commands below run **inside that SSH session**.

---

## Staging (`alexandria-staging.dcism.org`, port `20348`)

### 1. Pull the latest code and build

```bash
cd ~/alexandria-staging.dcism.org/alexandria-staging
git fetch && git pull

cd Alexandria
/data/users/s24103175/.bun/bin/bun install
/data/users/s24103175/.bun/bin/bun run build
```

### 2. Stop only the old staging process (port `20348`)

```bash
BUN_PID=$(ps -u "$USER" -o pid=,args= | grep -E 'bun.*--port[= ]20348([^0-9]|$)' | grep -v grep | awk '{print $1}')
echo "Found staging bun PID: $BUN_PID"

if [ -n "$BUN_PID" ]; then
  for p in $BUN_PID; do
    CHILD_PIDS=$(ps -u "$USER" -o pid=,ppid= | awk -v p="$p" '$2 == p {print $1}')
    echo "Stopping staging PIDs: $p $CHILD_PIDS"
    kill $p $CHILD_PIDS
  done
  sleep 3
fi
```

### 3. Check if it restarted on its own — if not, start it detached

```bash
ps -u "$USER" -o pid,ppid,args | grep -E 'bun.*--port[= ]20348([^0-9]|$)' | grep -v grep
```

- **If a new PID shows up:** skip to Step 4.
- **If nothing shows up:** start staging detached so closing PowerShell will not kill it:

```bash
cd ~/alexandria-staging.dcism.org/alexandria-staging/Alexandria
nohup /data/users/s24103175/.bun/bin/bun --env-file=.env.local run --bun start --hostname 127.0.0.1 --port 20348 \
  </dev/null >~/alexandria-staging.log 2>&1 &
sleep 3
ps -u "$USER" -o pid,ppid,args | grep -E 'bun.*--port[= ]20348([^0-9]|$)' | grep -v grep
```

### 4. Check that staging works

```bash
curl -sS -I -H 'Host: alexandria-staging.dcism.org' http://127.0.0.1:20348/api/school/theses/1/file
curl -sS -I https://alexandria-staging.dcism.org/api/school/theses/1/file
curl -sS -I https://alexandria-staging.dcism.org/api/school/theses/2/file
```

Expected: `200 OK` on `/1/file` (`application/pdf`, `2545` bytes) and `404` when signed out on `/2/file`.

---

## Production (`alexandria.dcism.org`, port `20365`)

Only run this after staging looks good.

### 1. Pull the latest `production` commit and build

```bash
cd ~/alexandria.dcism.org/alexandria-prod
git fetch && git checkout production && git pull --ff-only origin production

cd Alexandria
chmod 0600 .env.local
/data/users/s24103175/.bun/bin/bun install
/data/users/s24103175/.bun/bin/bun run build
```

*(If you deploy a specific commit SHA instead of the `production` branch, replace line 2 with `git fetch && git checkout <reviewed-sha>`.)*

### 2. Stop only the old production process (port `20365`)

```bash
BUN_PID=$(ps -u "$USER" -o pid=,args= | grep -E 'bun.*--port[= ]20365([^0-9]|$)' | grep -v grep | awk '{print $1}')
echo "Found prod bun PID: $BUN_PID"

if [ -n "$BUN_PID" ]; then
  for p in $BUN_PID; do
    CHILD_PIDS=$(ps -u "$USER" -o pid=,ppid= | awk -v p="$p" '$2 == p {print $1}')
    echo "Stopping prod PIDs: $p $CHILD_PIDS"
    kill $p $CHILD_PIDS
  done
  sleep 3
fi
```

### 3. Check if it restarted on its own — if not, start it detached

```bash
ps -u "$USER" -o pid,ppid,args | grep -E 'bun.*--port[= ]20365([^0-9]|$)' | grep -v grep
```

- **If a new PID shows up:** skip to Step 4.
- **If nothing shows up:** start production detached so closing PowerShell will not kill it:

```bash
cd ~/alexandria.dcism.org/alexandria-prod/Alexandria
nohup /data/users/s24103175/.bun/bin/bun --env-file=.env.local run --bun start --hostname 127.0.0.1 --port 20365 \
  </dev/null >~/alexandria-prod.log 2>&1 &
sleep 3
ps -u "$USER" -o pid,ppid,args | grep -E 'bun.*--port[= ]20365([^0-9]|$)' | grep -v grep
```

### 4. Check that production works

```bash
curl -sS -I -H 'Host: alexandria.dcism.org' http://127.0.0.1:20365/home
curl -sS -I https://alexandria.dcism.org/home
```

Expected: `200 OK` on both.

---

## Troubleshooting

- **`503 Service Unavailable` from Apache** — Nothing is listening on that port (`20348` or `20365`). Run Step 3 (`nohup`) for that environment and check the log file below.
- **App crashed or `EADDRINUSE`** — Check the log to see why:
  ```bash
  tail -n 40 ~/alexandria-staging.log   # staging
  tail -n 40 ~/alexandria-prod.log      # prod
  ```
- **Leftover child process holding the port** — Repeat Step 2 to make sure no old `bun` or `next start` process for that port is still running before starting a new one.
- **Wrong `bun` version** — Check `/data/users/s24103175/.bun/bin/bun --version` (should be `1.4.5`, matching `Alexandria/package.json`).
