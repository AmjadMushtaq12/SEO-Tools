# Deploy guide — Render or Railway

This software is ready to deploy as-is. No database, no API keys, no
`pip install` of packages (Python standard library only). Both platforms
give it a public HTTPS link automatically.

## First: put the code on GitHub (needed for both)

1. Unzip `seo-tools-software.zip`.
2. Create a new GitHub repository (e.g. `seo-tools`).
3. Upload the **contents** of the unzipped `seo-tools-software` folder —
   `server.py`, `render.yaml`, `railway.toml`, `frontend/`, `backend/`,
   etc. must be at the **root** of the repository (not inside another
   folder, and not the ZIP file itself).
4. Commit. The **Actions** tab should show the tests passing.

> ⚠️ Most common mistake: uploading the ZIP, or uploading the folder so
> the repo root contains only `seo-tools-software/`. Then Render/Railway
> cannot find `render.yaml` / `railway.toml` / `server.py` and the deploy
> fails. The files must be at the top level.

## Option A — Render (free plan included in `render.yaml`)

1. Go to <https://dashboard.render.com> and sign in (GitHub login works).
2. Click **New → Blueprint**.
3. Connect GitHub and select your `seo-tools` repository.
4. Render reads `render.yaml` and shows one web service named
   `seo-tools` on the **free** plan. Click **Apply / Create**.
5. Wait for the build. When it says **Live**, open the
   `https://seo-tools-xxxx.onrender.com` link at the top.

That's it — build command, start command, Python version, health check
(`/api/health`) and environment variables are all in `render.yaml`.
Do **not** set a `PORT` variable yourself; Render provides it.

**Free-plan note:** Render's free service sleeps after ~15 minutes with
no visitors. The next visit takes about a minute to wake up, then it is
fast again. Upgrade the plan in Render if you want it always awake.

Manual alternative (without Blueprint): **New → Web Service** → pick the
repo → Language: Python 3, Build Command:
`pip install -r requirements.txt`, Start Command: `python3 server.py`,
Health Check Path: `/api/health`.

## Option B — Railway

1. Go to <https://railway.app> and sign in with GitHub.
2. Click **New Project → Deploy from GitHub repo** and select `seo-tools`.
3. Railway reads `railway.toml` (start command + health check) and builds
   automatically. Wait until the deployment shows **Success / Active**.
4. Open the service → **Settings → Networking → Public Networking** and
   click **Generate Domain**. Railway gives you a public
   `https://…up.railway.app` link — open it.

Do **not** set a `PORT` variable yourself; Railway provides it and
`server.py` binds to it on `0.0.0.0` automatically.

## Check it is fully working

Open these on your deployed link:

- `/` — the tools homepage with all 26 tools.
- `/api/health` — should show `{"ok": true, "version": "2.1.0", "tools": 26}`.
- Try one live tool, e.g. **DNS Lookup** for `example.com` and
  **Website SEO Audit** for any website. Live tools need outbound
  internet, which both platforms allow; WHOIS and DNS automatically fall
  back to HTTPS-based lookups if their usual ports are blocked.

## Optional settings (environment variables)

Set these in the platform dashboard only if you want to change defaults:

| Variable | Default | Meaning |
|----------|---------|---------|
| `RATE_LIMIT_PER_MIN` | `120` | API requests per visitor IP per minute (`0` = off) |
| `CORS_ORIGIN` | `*` | Set to your domain to stop other sites using your API |
| `ACCESS_LOG` | `1` | `0` silences request logging |

`HOST`, `PORT`, `PYTHON_VERSION` and `TRUST_PROXY` are already handled —
leave them as configured. `TRUST_PROXY` makes rate limiting use each
visitor's real IP behind the Render/Railway proxy.

## Troubleshooting

| Problem | Fix |
|---------|-----|
| "No start command found" / build fails immediately | Files are not at repo root — see the GitHub step above. |
| Deploy succeeds but site won't open (Railway) | Generate a domain: Settings → Networking → Generate Domain. |
| First visit is very slow (Render free) | Normal sleep/wake behaviour of the free plan. |
| Health check fails | Make sure the health check path is `/api/health` and you didn't set your own `PORT`. |
| A live tool (WHOIS/DNS/audit) errors | Retry once; check the platform **Logs** tab. These tools call the live internet. |
| You changed code but site didn't update | Push to GitHub — both platforms auto-deploy on push (Render: `autoDeploy` is on). |
