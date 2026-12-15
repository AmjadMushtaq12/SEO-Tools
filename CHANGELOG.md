# Changelog

## 2.1.0 — Render / Railway deploy-ready
- `railway.toml` added (Railpack builder, start command, `/api/health`
  health check, restart policy) — Railway no longer has to guess how to
  start the app. `Procfile` kept as fallback.
- `render.yaml` completed: free plan, standard pip build command,
  Python 3.12.7 pinned, auto-deploy, proxy-aware env vars.
- `.python-version` + `runtime.txt` pin Python 3.12 on hosts.
- Server is proxy-aware: on Render/Railway (or `TRUST_PROXY=1`) rate
  limiting and logs use each visitor's real IP from `X-Forwarded-For`
  instead of the platform proxy's single IP.
- Graceful SIGTERM/SIGINT shutdown for platform deploys/restarts.
- Fixed keep-alive corruption: error replies (404/429) now consume the
  request body first, so proxied connections stay clean.
- Docker health check now uses the platform-provided `$PORT`.
- New `DEPLOY.md`: step-by-step GitHub → Render / Railway guide with
  verification checks and troubleshooting.

## 2.0.0 — Complete, fully workable release
- 6 new tools (26 total): Website SEO Audit, Broken Link Checker,
  SSL Certificate Checker, WHOIS Lookup, IP Address Lookup,
  Robots.txt & Sitemap Tester.
- DNS Lookup now returns A, AAAA, MX, TXT, NS, CNAME, SOA, SRV and CAA
  records (real DNS queries, DNS-over-HTTPS fallback) — not just IPs.
- Meta Tag Analyzer expanded: headings, images/alt, links, word count,
  schema types, hreflang, security headers, warnings.
- Readability: Flesch, Flesch-Kincaid, Gunning Fog, SMOG, Coleman-Liau, ARI.
- On-Page Analyzer: H1/URL/intro/readability checks + recommendations.
- Generators validate input and warn about lengths; schema generator
  supports Article, FAQ, Product, LocalBusiness, Organization, WebSite,
  BreadcrumbList with per-type fields.
- Image Compressor: JPEG/WebP/PNG output, quality slider, resize,
  keeps your filename.
- Frontend: dark mode, favourites, recently used, deep links
  (#/tool/<id>), examples for every tool, copy/download/JSON export,
  offline shell (service worker), keyboard-accessible cards.
- Backend: API endpoints for every tool (GET /api/tools lists them),
  rate limiting, gzip, security headers, CORS, proper error codes,
  SSRF protection with DNS-rebinding defence.
- Packaging: Dockerfile + docker-compose, Render/Railway/Heroku configs,
  .env.example, LICENSE, CI workflow, expanded test suite.

## 1.0.0
- First release: 20 tools, frontend + Python backend, ZIP download.
