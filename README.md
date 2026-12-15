# SEO Tools Software

A complete, fully workable SEO tools website — **frontend + backend** —
with **26 tools**. Zero dependencies: it runs on plain Python 3.9+
(standard library only), so there is nothing to `pip install`.

## Quick start

**Windows:** double-click `run.bat`
**Mac / Linux:** `./run.sh`

Then open <http://localhost:8000> in your browser. Press `Ctrl+C` to stop.

> No Python yet? Install it from <https://www.python.org/downloads/>.
> On Windows, tick **“Add python.exe to PATH”** during installation.

Other ways to run it:

```bash
python3 server.py                      # http://localhost:8000
PORT=8080 python3 server.py            # custom port
HOST=0.0.0.0 PORT=8000 python3 server.py   # reachable from other devices
docker compose up --build              # Docker (http://localhost:8000)
```

## The 26 tools

| # | Tool | What it does |
|---|------|--------------|
| 1 | Website SEO Audit | Score + 21 checks + fix list for any live page |
| 2 | Word Counter | Words, characters, sentences, reading/speaking time |
| 3 | Keyword Density Checker | Occurrences, density %, healthy-range advice |
| 4 | Readability Checker | Flesch, Flesch-Kincaid, Gunning Fog, SMOG, Coleman-Liau, ARI |
| 5 | Keyword Extractor | Top keywords + 2/3-word phrases with density |
| 6 | On-Page SEO Analyzer | Title, description, H1, URL, content & keyword score |
| 7 | Meta Tags Generator | Title/description/keywords/robots/canonical + warnings |
| 8 | Open Graph Generator | OG + Twitter Card tags for social sharing |
| 9 | Schema Markup Generator | Article, FAQ, Product, LocalBusiness, Organization, WebSite, BreadcrumbList (JSON-LD) |
| 10 | SERP Snippet Preview | Desktop/mobile Google result preview |
| 11 | Robots.txt Generator | Allow/disallow, crawl-delay, sitemap + download |
| 12 | XML Sitemap Generator | Validated, de-duplicated sitemap + download |
| 13 | Slug Generator | Clean URL slugs, separator/length/stop-word options |
| 14 | UTM Link Builder | Campaign URLs with validation |
| 15 | Case Converter | Title/UPPER/lower/camelCase/snake_case/kebab-case/… |
| 16 | URL Encoder / Decoder | Component or full-URL encoding |
| 17 | HTML Minifier | Safe minification (pre/script/style preserved) |
| 18 | Image Compressor | JPEG/WebP/PNG, quality + resize, in-browser |
| 19 | Meta Tag Analyzer | Live page: meta, OG, headings, links, images, schema |
| 20 | HTTP Status Checker | Status, redirect chain, timing, headers |
| 21 | Broken Link Checker | Scans a page's links for 4xx/5xx errors |
| 22 | SSL Certificate Checker | Issuer, expiry, days left, hostname match |
| 23 | WHOIS Lookup | Registrar, dates, status, nameservers (RDAP fallback) |
| 24 | IP Address Lookup | Domain → IPs, or IP → reverse DNS |
| 25 | DNS Lookup | A, AAAA, MX, TXT, NS, CNAME, SOA, SRV, CAA records |
| 26 | Robots.txt & Sitemap Tester | Crawlability test + sitemap validation |

Frontend extras: search, categories, **favourites** (★), recently used,
**dark mode**, deep links (`#/tool/dns`), a worked example for every tool,
copy / download / export-JSON on every result, mobile responsive, and an
offline shell (service worker) for the generator tools.

## Project structure

```
seo-tools-software/
├── server.py              # Backend: HTTP server + REST API (stdlib only)
├── backend/
│   └── tools.py           # All tool logic: analysis, generators,
│                          # SSRF-safe fetching, DNS/WHOIS/SSL clients
├── frontend/
│   ├── index.html         # Page shell (SEO meta + schema included)
│   ├── styles.css         # Responsive styling + dark mode
│   ├── app.js             # 26 tool definitions + UI logic
│   ├── sw.js              # Service worker (offline shell)
│   ├── favicon.svg / manifest.webmanifest / robots.txt / 404.html
├── tests/
│   ├── test_tools.py      # Backend unit tests (no network needed)
│   ├── test_api.py        # API integration tests (boots the server)
│   └── test_frontend.js   # Frontend registry tests (node)
├── run.bat / run.sh       # One-click launchers (Windows / Mac / Linux)
├── Dockerfile / docker-compose.yml
├── render.yaml / railway.toml / Procfile  # Render / Railway / Heroku deploy
├── .python-version / runtime.txt          # Python 3.12 pin for hosts
├── .env.example           # Configuration reference
└── README.md / DEPLOY.md / CHANGELOG.md / LICENSE
```

## Configuration

Set environment variables (see `.env.example`):

| Variable | Default | Meaning |
|----------|---------|---------|
| `HOST` | `127.0.0.1` locally, `0.0.0.0` when `PORT` is set by a host | Bind address |
| `PORT` | `8000` | Port to listen on |
| `RATE_LIMIT_PER_MIN` | `120` | API requests per IP per minute (`0` = off) |
| `CORS_ORIGIN` | `*` | `Access-Control-Allow-Origin` for the API |
| `ACCESS_LOG` | `1` | `0` silences request logging |
| `TRUST_PROXY` | auto-on on Render/Railway, else `0` | Use `X-Forwarded-For` visitor IP for rate limiting |
| `HTTP_PROXY` / `HTTPS_PROXY` | — | Route live-site checks through a proxy |

Live-site tools need outbound internet access: ports 80/443 for page
checks, 43 for WHOIS (with automatic RDAP-over-HTTPS fallback), and UDP
53 for DNS (with automatic DNS-over-HTTPS fallback).

## API

Every tool is also a JSON API endpoint — use the software from your own
scripts. `GET /api/health` returns status/version, `GET /api/tools`
lists all endpoints. All tool endpoints accept `POST` with a JSON body
and return JSON (`400` with `{"error": "…"}` for bad input, `429` when
rate-limited).

```bash
curl -X POST localhost:8000/api/word-counter \
  -H 'Content-Type: application/json' \
  -d '{"text": "Hello world. SEO tools rock."}'

curl -X POST localhost:8000/api/website-audit \
  -H 'Content-Type: application/json' -d '{"url": "https://example.com"}'

curl -X POST localhost:8000/api/dns-lookup \
  -H 'Content-Type: application/json' \
  -d '{"domain": "example.com", "record_type": "MX"}'
```

| Endpoint | Body fields |
|----------|-------------|
| `POST /api/website-audit` | `url` |
| `POST /api/word-counter` | `text` |
| `POST /api/keyword-density` | `text`, `keyword` |
| `POST /api/readability` | `text` |
| `POST /api/keyword-extractor` | `text`, `limit` |
| `POST /api/onpage-analyzer` | `title`, `description`, `content`, `keyword`, `h1`, `url` |
| `POST /api/meta-generator` | `title`, `description`, `keywords`, `author`, `url`, `robots` |
| `POST /api/og-generator` | `title`, `description`, `url`, `image`, `site_name`, `page_type`, `twitter_handle` |
| `POST /api/schema-generator` | `schema_type`, `name`, `description`, `url`, + type-specific fields (`faq`, `price`, `phone`, …) |
| `POST /api/robots-generator` | `user_agent`, `allow_paths`, `disallow_paths`, `crawl_delay`, `sitemap_url` |
| `POST /api/sitemap-generator` | `urls` (one per line), `changefreq`, `priority` |
| `POST /api/slug-generator` | `title`, `separator`, `max_length`, `remove_stopwords` |
| `POST /api/utm-builder` | `url`, `source`, `medium`, `campaign`, `term`, `content`, `lowercase` |
| `POST /api/case-converter` | `text`, `mode` |
| `POST /api/url-codec` | `text`, `mode`, `scope` |
| `POST /api/html-minifier` | `html` |
| `POST /api/meta-analyzer` | `url` |
| `POST /api/status-checker` | `url` |
| `POST /api/broken-link-checker` | `url`, `limit` (max 100) |
| `POST /api/ssl-checker` | `domain` |
| `POST /api/whois-lookup` | `domain` |
| `POST /api/ip-lookup` | `query` (domain or IP) |
| `POST /api/dns-lookup` | `domain`, `record_type` (`ALL`/`A`/`MX`/`TXT`/…) |
| `POST /api/robots-sitemap-test` | `url`, `user_agent`, `test_path` |

## Deploying online

**Step-by-step guide: see [DEPLOY.md](DEPLOY.md).** In short, push this
folder's *contents* to a GitHub repo (files at the repo root), then:

- **Render:** New → **Blueprint** → pick the repo. `render.yaml` creates
  the free-plan web service with build/start commands, Python 3.12,
  health check `/api/health` and env vars already set.
- **Railway:** New Project → **Deploy from GitHub repo** → pick the repo.
  `railway.toml` sets the start command and health check; then
  Settings → Networking → **Generate Domain** for your public link.
- **Docker / VPS:** `docker compose up -d --build`, then put Nginx or
  Caddy in front for HTTPS on your domain.
- **Plain VPS:** `HOST=0.0.0.0 PORT=8000 python3 server.py` behind a
  reverse proxy.

On Render/Railway never set `PORT` yourself — the platform injects it
and `server.py` binds `0.0.0.0:$PORT`, trusts the platform proxy for
per-visitor rate limiting, and shuts down cleanly on SIGTERM.

Before going public: set `CORS_ORIGIN` to your domain if you don't want
other sites calling your API, keep the rate limit on, and update the
`sitemap` line in `frontend/robots.txt` with your real domain.

## Security notes

- URL-fetching tools are **SSRF-guarded**: private/local IPs are blocked
  and direct connections go to the validated IP (correct Host/TLS SNI),
  which also defeats DNS rebinding. Redirects are re-validated, response
  size and count are capped, and credentials in URLs are rejected.
- The API is rate-limited per IP; request bodies are capped at 2 MB.
- Responses carry security headers (CSP, `nosniff`, frame options, …)
  and static files cannot escape the `frontend/` folder.
- If you set `HTTP_PROXY`/`HTTPS_PROXY`, the proxy resolves hostnames —
  only point it at a proxy you trust.

## Tests

```bash
python3 -m unittest discover tests -v   # 39 backend + API tests
node tests/test_frontend.js             # frontend registry tests
node --check frontend/app.js            # syntax check
```

## Customising

- **Name/logo:** edit the brand in `frontend/index.html` and
  `frontend/favicon.svg`.
- **Colours:** change the CSS variables at the top of
  `frontend/styles.css` (`--accent` is the green).
- **Add a tool:** add an entry to `TOOLS` in `frontend/app.js`; for a
  backend tool, add a function in `backend/tools.py` and one line in
  the `API` dict in `server.py`.

## Troubleshooting

- **“Python was not found”** — install Python 3 and, on Windows, tick
  “Add python.exe to PATH”, then run `run.bat` again.
- **“Address already in use”** — something else is on port 8000. Run
  with another port: `PORT=8080 ./run.sh` (Windows: `set PORT=8080`
  then `run.bat`), and open `http://localhost:8080`.
- **A live-site tool says it cannot connect** — check your internet
  connection; some networks block WHOIS (port 43) and DNS (UDP 53),
  which is why both tools fall back to HTTPS automatically. Behind a
  corporate proxy, set `HTTP_PROXY`/`HTTPS_PROXY`.
- **“Private/local addresses are blocked”** — by design: the checkers
  only fetch public websites, not `localhost` or LAN addresses.

## Licence

MIT — see `LICENSE`. Use it, modify it, sell it: it's yours.
