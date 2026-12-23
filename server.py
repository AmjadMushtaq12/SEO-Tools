#!/usr/bin/env python3
"""SEO Tools Software — backend server (Python standard library only).

Run:   python3 server.py            then open http://localhost:8000
Env:   HOST=0.0.0.0 PORT=8080 python3 server.py
       RATE_LIMIT_PER_MIN=120  CORS_ORIGIN=*  ACCESS_LOG=1  TRUST_PROXY=1

On Render / Railway the platform sets PORT and puts a proxy in front of
this server. HOST then defaults to 0.0.0.0 and TRUST_PROXY defaults on,
so rate limiting uses each visitor's real IP (X-Forwarded-For) instead
of the proxy's single IP.
"""
import gzip
import ipaddress
import json
import mimetypes
import os
import signal
import sys
import threading
import time
from collections import defaultdict, deque
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse
import urllib.request
import urllib.error

ROOT = os.path.dirname(os.path.abspath(__file__))
# Support both layouts: the normal frontend/ + backend/ folders, and a
# flat layout where every file sits at the repository root (which is
# what GitHub's web upload produces when files are dragged in loose).
_BACKEND = os.path.join(ROOT, "backend")
sys.path.insert(0, _BACKEND if os.path.isfile(
    os.path.join(_BACKEND, "tools.py")) else ROOT)
import tools  # noqa: E402

_FRONTEND_DIR = os.path.join(ROOT, "frontend")
FRONTEND = _FRONTEND_DIR if os.path.isfile(
    os.path.join(_FRONTEND_DIR, "index.html")) else ROOT
# In the flat layout the frontend shares the root with the backend, so
# only these public files may be served — never server.py/tools.py etc.
_FLAT_PUBLIC = {"index.html", "app.js", "styles.css", "404.html",
                "sw.js", "favicon.svg", "manifest.webmanifest",
                "robots.txt"}
MAX_BODY = 2_000_000
RATE_LIMIT = int(os.environ.get("RATE_LIMIT_PER_MIN", "120"))
CORS_ORIGIN = os.environ.get("CORS_ORIGIN", "*")
ACCESS_LOG = os.environ.get("ACCESS_LOG", "1") != "0"
_ON_PLATFORM = any(k in os.environ for k in (
    "RENDER", "RENDER_SERVICE_ID", "RAILWAY_ENVIRONMENT",
    "RAILWAY_PROJECT_ID", "RAILWAY_SERVICE_ID"))
TRUST_PROXY = os.environ.get(
    "TRUST_PROXY", "1" if _ON_PLATFORM else "0") == "1"


def client_ip(peer_ip, forwarded_for, trust_proxy=None):
    """Real visitor IP: first X-Forwarded-For entry when behind a
    trusted platform proxy, otherwise the direct peer. Invalid or
    spoofed-looking values fall back to the peer IP."""
    if trust_proxy is None:
        trust_proxy = TRUST_PROXY
    if trust_proxy and forwarded_for:
        candidate = forwarded_for.split(",")[0].strip()
        try:
            return str(ipaddress.ip_address(candidate))
        except ValueError:
            pass
    return peer_ip


def _api(func, *keys):
    return lambda data: func(*[data.get(k, "") for k in keys])


def ai_design(data):
    """Gemini AI design text. Key stays server-side in env var."""
    key = (os.environ.get("GEMINI_API_KEY") or os.environ.get("gemini_api_key") or "").strip()
    if not key:
        raise ValueError("AI is not configured yet.")
    topic = str(data.get("topic", "")).strip()[:500]
    reference = str(data.get("reference", "")).strip()[:300]
    tool = str(data.get("tool", "social media design")).strip()[:80]
    if len(topic) < 3:
        raise ValueError("Please describe your design topic first.")
    prompt = (
        f"You are a social media designer. Create text for a {tool} about: {topic}. "
        + (f"Previous design reference: {reference}. Apply the user change to it, keep what they did not ask to change. " if reference else "")
        + "Reply ONLY with JSON, no markdown: "
        '{"headline": "short catchy headline max 6 words", '
        '"subtext": "short supporting line max 10 words", '
        '"style": one of ["Ocean","Sunset","Forest","Royal","Rose","Midnight","Gold","Mono"], '
        '"pattern": one of ["Circles","Diagonal","Grid","None"]}')
    payload = json.dumps({
        "contents": [{"parts": [{"text": prompt}]}],
        "generationConfig": {"temperature": 0.9, "maxOutputTokens": 200,
                             "responseMimeType": "application/json"}}).encode()
    models = [os.environ.get("GEMINI_MODEL", ""), "gemini-3.5-flash-lite",
              "gemini-3.1-flash-lite", "gemini-3.8-flash"]
    result = None
    last_exc = None
    for model in [m for m in models if m]:
        req = urllib.request.Request(
            f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent",
            data=payload, headers={"Content-Type": "application/json",
                                   "x-goog-api-key": key})
        try:
            with urllib.request.urlopen(req, timeout=12) as resp:
                result = json.loads(resp.read())
            break
        except urllib.error.HTTPError as e:
            last_exc = e
            if e.code not in (404, 400, 429, 503, 500):
                detail = ""
                try:
                    detail = json.loads(e.read())["error"]["message"][:160]
                except Exception:
                    pass
                raise ValueError(f"AI error (Gemini {e.code}): {detail}")
        except Exception:
            last_exc = None
            continue
    if result is None:
        detail = ""
        try:
            detail = json.loads(last_exc.read())["error"]["message"][:160]
        except Exception:
            pass
        raise ValueError("AI is busy right now. Please try again in a minute.")
    try:
        design = json.loads("".join(str(p.get("text","")) for p in result["candidates"][0]["content"]["parts"]))
    except urllib.error.HTTPError as e:
        if e.code == 429:
            raise ValueError("AI free limit reached for now. Try again later.")
        raise ValueError(f"AI could not generate right now (Gemini {e.code}). Please try again.")
    except Exception:
        raise ValueError("AI could not generate right now. Please try again.")
    styles = ["Ocean","Sunset","Forest","Royal","Rose","Midnight","Gold","Mono"]
    patterns = ["Circles","Diagonal","Grid","None"]
    return {"headline": str(design.get("headline", ""))[:80],
            "subtext": str(design.get("subtext", ""))[:120],
            "style": design.get("style") if design.get("style") in styles else "Ocean",
            "pattern": design.get("pattern") if design.get("pattern") in patterns else "Circles"}


def ai_text(data):
    """Gemini paraphrase/summarize. Key server-side only."""
    key = (os.environ.get("GEMINI_API_KEY") or os.environ.get("gemini_api_key") or "").strip()
    if not key:
        raise ValueError("AI is not configured yet.")
    mode = str(data.get("mode", "")).strip()
    text = str(data.get("text", "")).strip()[:20000]
    if len(text) < 3:
        raise ValueError("Enter a topic or text first.")
    TASKS = {
      "write": "Write helpful content about the following. Do not invent statistics, citations or facts. Return only the content:",
      "email": "Write a clear email (subject line + body) for the following. Never claim it was sent. Return only the email:",
      "rewrite": "Rewrite improving clarity and flow, preserve facts/names/numbers. Return only rewritten text:",
      "grammar": "Correct grammar, spelling and punctuation. List corrections with reasons, then corrected text. Do not claim perfection:",
      "tone": "Rewrite in the requested tone if stated, preserve meaning. Return only rewritten text:",
      "business": "Write business descriptions using ONLY facts provided; never invent awards/customers/years. Short + detailed + social bio:",
      "outline": "Create a blog outline: title, intro direction, H2/H3, questions, conclusion. No invented search volume:",
      "meeting": "Turn notes into summary, discussion points, decisions, action items. Only assign people/deadlines if explicitly stated:",
      "ideas": "Generate content ideas, titles, angles, audience questions. Label as AI-generated ideas, not verified trends:",
      "social": "Write platform-appropriate social content for the following. Do not invent performance data. Return only the content:",
      "keywords": "Suggest keyword ideas (AI-generated suggestions, NOT verified search-volume/CPC data). Group by intent:",
    }
    if mode in TASKS:
        prompt = TASKS[mode] + "\n\n" + text
    elif mode == "translate":
        lang=str(data.get("lang",""))[:30]
        prompt=("Translate each string in this JSON array into language code "+lang+". Keep brand names, numbers and emojis. Return ONLY a JSON array of strings, same length and order:\n\n"+text)
    elif mode not in ("paraphrase", "summarize"):
        raise ValueError("Unknown AI mode.")
    if mode in TASKS or mode=="translate":
        pass
    elif mode == "paraphrase":
        prompt = ("Rewrite the following text in fresh, natural words keeping the same meaning. "
                  "Return only the rewritten text, no explanation:\n\n" + text)
    else:
        count = str(data.get("count", "3"))[:2]
        prompt = (f"Summarize the following text in about {count} clear sentences. "
                  "Return only the summary, no explanation:\n\n" + text)
    models = []
    env_model = (os.environ.get("GEMINI_MODEL") or "").strip()
    if env_model: models.append(env_model)
    # Current free-tier models (checked Dec 2026). gemini-2.0-flash is
    # retired; do not use it. Fall through models on 503/429/timeout so
    # one busy model does not fail the tool for the user.
    for m in ("gemini-3.5-flash-lite", "gemini-3.1-flash-lite",
              "gemini-3.8-flash", "gemini-3.6-flash"):
        if m not in models: models.append(m)
    max_tokens = 2048 if mode in ("paraphrase", "summarize", "grammar") else 4096
    deadline = time.time() + 50  # stay inside Vercel 60s
    last = ""
    attempt = 0
    for model in models:
        for retry in range(2):
            if time.time() > deadline - 5:
                break
            attempt += 1
            url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
            gen = {"maxOutputTokens": max_tokens, "temperature": 0.7,
                   "thinkingConfig": {"thinkingBudget": 0}}
            if retry == 1 and last.startswith("badconfig"):
                gen.pop("thinkingConfig", None)
            req = urllib.request.Request(url, data=json.dumps(
                {"contents": [{"parts": [{"text": prompt}]}],
                 "generationConfig": gen}).encode(),
                headers={"Content-Type": "application/json",
                         "x-goog-api-key": key})
            try:
                timeout = max(8, min(18, int(deadline - time.time())))
                with urllib.request.urlopen(req, timeout=timeout) as resp:
                    payload = json.loads(resp.read().decode())
                cand = (payload.get("candidates") or [{}])[0]
                parts = ((cand.get("content") or {}).get("parts") or [])
                out = "".join(str(p.get("text", "")) for p in parts).strip()
                for _ in range(2):
                    if cand.get("finishReason") != "MAX_TOKENS" or not out:
                        break
                    if time.time() > deadline - 8:
                        break
                    cont_req = urllib.request.Request(url, data=json.dumps(
                        {"contents": [{"parts": [{"text":
                            prompt + "\n\nContinue exactly where this text "
                            "stopped, finishing the sentence. Return only the "
                            "continuation:\n\n" + out[-1500:]}]}],
                         "generationConfig": {"maxOutputTokens": 2048,
                                              "temperature": 0.7,
                                              "thinkingConfig": {"thinkingBudget": 0}}}).encode(),
                        headers={"Content-Type": "application/json",
                                 "x-goog-api-key": key})
                    try:
                        with urllib.request.urlopen(cont_req, timeout=15) as resp2:
                            payload2 = json.loads(resp2.read().decode())
                    except Exception:
                        break
                    cand = (payload2.get("candidates") or [{}])[0]
                    more = "".join(str(p.get("text", "")) for p in
                                   ((cand.get("content") or {}).get("parts") or []))
                    if not more.strip():
                        break
                    out = (out + more).strip()
                if out:
                    if mode in ("paraphrase", "summarize") and out[-1] not in ".!?…\"')":
                        cut = max(out.rfind(". "), out.rfind("! "), out.rfind("? "))
                        if cut > len(out) * 0.4:
                            out = out[:cut + 1]
                    return {"result": out, "mode": mode}
                last = "empty"
            except urllib.error.HTTPError as exc:
                detail = ""
                try: detail = json.loads(exc.read().decode())["error"]["message"][:200]
                except Exception: pass
                if exc.code == 400 and "thinking" in detail.lower():
                    last = "badconfig"
                    continue  # retry same model without thinkingConfig
                last = f"http{exc.code}"
                if exc.code not in (400, 404, 429, 500, 503):
                    raise ValueError(f"AI error (Gemini {exc.code}): {detail}")
                break  # next model
            except Exception:
                last = "timeout"
                break  # next model
            # brief backoff before retrying same model (empty/badconfig)
            time.sleep(1)
        if time.time() > deadline - 5:
            break
        time.sleep(1)  # backoff between models on 503/429/timeout
    if last == "http429":
        raise ValueError("Free AI limit reached for now. Please try again in a few minutes.")
    raise ValueError("AI is busy right now (high demand). Please try again in a minute.")

def page_speed(data):
    """Real Google PageSpeed Insights. Key server-side only; honest error if absent."""
    key=(os.environ.get("PAGESPEED_API_KEY") or os.environ.get("pagespeed_api_key") or "").strip()
    if not key:
        raise ValueError("Real PageSpeed is not configured yet.")
    url=tools.normalize_url(str(data.get("url","")).strip())
    from urllib.parse import urlparse, urlencode
    host=(urlparse(url).hostname or "").lower()
    if host in ("localhost",) or tools._is_private_literal(host):
        raise ValueError("Private/local addresses are blocked for safety.")
    strategy=str(data.get("strategy","Mobile")).strip().lower()
    if strategy not in ("mobile","desktop"): strategy="mobile"
    q=urlencode([("url",url),("strategy",strategy),("key",key)]+[("category",c) for c in ("performance","accessibility","best-practices","seo")])
    req=urllib.request.Request("https://www.googleapis.com/pagespeedonline/v5/runPagespeed?"+q,headers={"Accept":"application/json"})
    try:
        with urllib.request.urlopen(req,timeout=55) as resp:
            payload=json.loads(resp.read().decode())
    except urllib.error.HTTPError as e:
        detail=""
        try: detail=json.loads(e.read().decode())["error"]["message"][:200]
        except Exception: pass
        if e.code==429: raise ValueError("Google PageSpeed free limit reached for now. Try again later.")
        raise ValueError(f"PageSpeed error (Google {e.code}): {detail}")
    except Exception as e:
        raise ValueError(f"PageSpeed request failed: {e}")
    lh=payload.get("lighthouseResult") or {}
    cats=lh.get("categories") or {}; audits=lh.get("audits") or {}
    def score(k):
        v=(cats.get(k) or {}).get("score")
        return round(v*100) if isinstance(v,(int,float)) else None
    def metric(k):
        a=audits.get(k) or {}; return a.get("displayValue") or ""
    # Field data: real users (Chrome UX Report), if Google has enough samples
    def field(exp):
        if not exp: return None
        ms=exp.get("metrics") or {}; out={"overall":exp.get("overall_category",""),"metrics":{}}
        labels={"LARGEST_CONTENTFUL_PAINT_MS":("LCP","s",1000),"INTERACTION_TO_NEXT_PAINT":("INP","ms",1),
          "CUMULATIVE_LAYOUT_SHIFT_SCORE":("CLS","",100),"FIRST_CONTENTFUL_PAINT_MS":("FCP","s",1000),
          "EXPERIMENTAL_TIME_TO_FIRST_BYTE":("TTFB","s",1000)}
        for k,(label,unit,div) in labels.items():
            m=ms.get(k)
            if m and m.get("percentile") is not None:
                val=m["percentile"]/div
                out["metrics"][label]={"value":(f"{val:.2f}".rstrip("0").rstrip(".")+" "+unit).strip(),
                  "category":m.get("category","")}
        return out if out["metrics"] else None
    # Audits grouped: failed insights/diagnostics + passed counts per category
    groups={}
    for ckey,cat in cats.items():
        failed=[]; passed=0
        for ref in cat.get("auditRefs") or []:
            a=audits.get(ref.get("id")) or {}
            if a.get("scoreDisplayMode") in ("notApplicable","manual","informative"): continue
            if a.get("score")==1: passed+=1
            elif isinstance(a.get("score"),(int,float)) and a["score"]<0.9:
                failed.append({"title":a.get("title",""),"value":a.get("displayValue","")})
        groups[ckey]={"failed":failed[:12],"passed":passed}
    shot=((audits.get("final-screenshot") or {}).get("details") or {}).get("data","")
    if len(shot)>400000: shot=""
    return {"url":payload.get("id") or url,"strategy":strategy,
      "source":"Google PageSpeed Insights (real Lighthouse data)",
      "report_time":lh.get("fetchTime",""),"lighthouse_version":lh.get("lighthouseVersion",""),
      "performance":score("performance"),"accessibility":score("accessibility"),
      "best_practices":score("best-practices"),"seo":score("seo"),
      "first_contentful_paint":metric("first-contentful-paint"),
      "largest_contentful_paint":metric("largest-contentful-paint"),
      "total_blocking_time":metric("total-blocking-time"),
      "cumulative_layout_shift":metric("cumulative-layout-shift"),
      "speed_index":metric("speed-index"),
      "field_data":field(payload.get("loadingExperience")),
      "origin_field_data":field(payload.get("originLoadingExperience")),
      "audit_groups":groups,"screenshot":shot}

def ai_image(data):
    """Real AI image generation via Gemini image model. Key server-side only."""
    key=(os.environ.get("GEMINI_API_KEY") or os.environ.get("gemini_api_key") or "").strip()
    if not key: raise ValueError("AI is not configured yet.")
    topic=str(data.get("topic","")).strip()[:500]
    tool=str(data.get("tool","social media design")).strip()[:80]
    reference=str(data.get("reference","")).strip()[:300]
    if len(topic)<3: raise ValueError("Please describe your design first.")
    prompt=(f"Create a high-quality {tool} image. Subject: {topic}. "
      + (f"Edit reference: previous design was {reference}; apply the requested change. " if reference else "")
      + "Photorealistic or polished illustration as fits the subject, vibrant, professional, "
        "no text, no words, no letters, no watermark, no logo.")
    payload=json.dumps({"contents":[{"parts":[{"text":prompt}]}],
      "generationConfig":{"responseModalities":["IMAGE"]}}).encode()
    last=""
    for model in ("gemini-2.5-flash-image","gemini-3.1-flash-image","gemini-2.0-flash-preview-image-generation"):
        req=urllib.request.Request(
          f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent",
          data=payload,headers={"Content-Type":"application/json","x-goog-api-key":key})
        try:
            with urllib.request.urlopen(req,timeout=25) as resp:
                result=json.loads(resp.read())
            for part in result["candidates"][0]["content"]["parts"]:
                inline=part.get("inlineData") or part.get("inline_data")
                if inline and inline.get("data"):
                    return {"image":"data:"+(inline.get("mimeType") or "image/png")+";base64,"+inline["data"]}
            last="AI returned no image. Try describing it differently."
        except urllib.error.HTTPError as e:
            detail=""
            try: detail=json.loads(e.read())["error"]["message"][:200]
            except Exception: pass
            if e.code==429: break
            last=f"AI image error (Gemini {e.code}): {detail}"
            if e.code not in (400,404,500,503): break
        except Exception as e:
            last=f"AI image request failed: {e}"
    # Free fallback: Pollinations image generation (no key), with retry
    import base64, time
    from urllib.parse import quote
    img_prompt=quote(prompt[:400])
    for attempt in range(2):
        try:
            req=urllib.request.Request(
              f"https://image.pollinations.ai/prompt/{img_prompt}?width=1024&height=1024&nologo=true&seed={attempt}",
              headers={"User-Agent":"TinyBeeLab/1.0"})
            with urllib.request.urlopen(req,timeout=20) as resp:
                data=resp.read(); ctype=resp.headers.get_content_type()
            if ctype.startswith("image/") and len(data)>5000:
                return {"image":"data:"+ctype+";base64,"+base64.b64encode(data).decode()}
        except Exception:
            pass
        time.sleep(1)
    raise ValueError("Free AI image limit reached for now. Wait about 60 seconds, then try again — or use the text design below.")

def traffic_checker(data):
    """Similarweb traffic via RapidAPI /domain/overview. Key server-side only."""
    key=(os.environ.get("RAPIDAPI_KEY") or os.environ.get("rapidapi_key") or "").strip()
    host=(os.environ.get("RAPIDAPI_SIMILARWEB_HOST") or "similarweb-website-traffic-domain-insights.p.rapidapi.com").strip()
    if not key:
        raise ValueError("Traffic data is not configured yet. Try Load Sample Data.")
    domain=str(data.get("domain","")).strip().lower()
    domain=domain.replace("https://","").replace("http://","").removeprefix("www.").split("/")[0]
    if "." not in domain: raise ValueError("Enter a valid website, e.g. example.com")
    from urllib.parse import quote
    for path in (f"/domain/overview?domain={quote(domain)}",)*3:
        req=urllib.request.Request(f"https://{host}{path}",
          headers={"X-RapidAPI-Key":key,"X-RapidAPI-Host":host,"Accept":"application/json","User-Agent":"Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36"})
        try:
            with urllib.request.urlopen(req,timeout=30) as resp:
                return json.loads(resp.read().decode())
        except urllib.error.HTTPError as e:
            if e.code==429: raise ValueError("Monthly traffic API limit reached. Cached/sample data still works.")
            if e.code in (403,503):
                import time; time.sleep(2); continue
            if e.code!=404:
                try: detail=e.read().decode()[:200]
                except Exception: detail=""
                raise ValueError(f"Traffic API error ({e.code}): {detail}")
        except Exception as e:
            raise ValueError(f"Traffic request failed: {e}")
    raise ValueError("Traffic service busy right now — please try again in a minute.")

def plagiarism_checker(data):
    """Winston AI plagiarism API. Key server-side only (Vercel env)."""
    key=""
    for name in ("Tinybeelabapi_westonai","WINSTON_API_KEY","winston_api_key","WESTON_API_KEY","weston_api_key"):
        key=(os.environ.get(name) or "").strip()
        if key: break
    if not key:
        raise ValueError("Plagiarism checker is not configured yet.")
    text=str(data.get("text","")).strip()
    if len(text)<100: raise ValueError("Enter at least 100 characters to check.")
    if len(text.split())>100: raise ValueError("Free limit: please check up to 100 words at a time.")
    body=json.dumps({"text":text,"language":"auto","country":"us"}).encode()
    req=urllib.request.Request("https://api.gowinston.ai/v2/plagiarism",data=body,
      headers={"Authorization":"Bearer "+key,"Content-Type":"application/json","User-Agent":"Mozilla/5.0 TinyBeeLab"})
    try:
        with urllib.request.urlopen(req,timeout=55) as resp:
            return json.loads(resp.read().decode())
    except urllib.error.HTTPError as e:
        try: detail=e.read().decode()[:250]
        except Exception: detail=""
        if e.code in (401,403): raise ValueError("Plagiarism API key was rejected — check the Vercel variable name/value.")
        if e.code==429: raise ValueError("Plagiarism API credits/limit reached.")
        raise ValueError(f"Plagiarism API error ({e.code}): {detail}")
    except Exception as e:
        raise ValueError(f"Plagiarism request failed: {e}")


API = {
    "/api/ai-design": ai_design,
    "/api/ai-text": ai_text,
    "/api/ai-image": ai_image,
    "/api/traffic-checker": traffic_checker,
    "/api/plagiarism-checker": plagiarism_checker,
    "/api/page-speed": page_speed,
    "/api/word-counter": _api(tools.word_stats, "text"),
    "/api/keyword-density": _api(tools.keyword_density, "text", "keyword"),
    "/api/readability": _api(tools.readability, "text"),
    "/api/keyword-extractor": lambda d: tools.keyword_extract(
        d.get("text", ""), d.get("limit", 20)),
    "/api/onpage-analyzer": _api(tools.onpage_analyze, "title", "description",
                                 "content", "keyword", "h1", "url"),
    "/api/meta-generator": lambda d: tools.meta_generate(**{
        k: d.get(k, "") for k in
        ("title", "description", "keywords", "author", "url", "robots")}),
    "/api/og-generator": lambda d: tools.og_generate(**{
        k: d.get(k, "") for k in
        ("title", "description", "url", "image", "site_name", "page_type",
         "twitter_handle")}),
    "/api/schema-generator": lambda d: tools.schema_generate(**{
        k: d.get(k, "") for k in
        ("schema_type", "name", "description", "url", "author", "image",
         "price", "currency", "brand", "sku", "availability", "rating",
         "review_count", "phone", "address", "price_range", "opening_hours",
         "logo", "faq", "breadcrumbs", "date_published")}),
    "/api/robots-generator": lambda d: tools.robots_generate(**{
        k: d.get(k, "") for k in
        ("user_agent", "allow_paths", "disallow_paths", "crawl_delay",
         "sitemap_url")}),
    "/api/sitemap-generator": _api(tools.sitemap_generate, "urls",
                                   "changefreq", "priority"),
    "/api/slug-generator": lambda d: {"slug": tools.slugify(
        d.get("title", ""), d.get("separator", "-"),
        d.get("max_length", 0), bool(d.get("remove_stopwords")))},
    "/api/utm-builder": lambda d: tools.utm_build(
        d.get("url", ""), d.get("source", ""), d.get("medium", ""),
        d.get("campaign", ""), d.get("term", ""), d.get("content", ""),
        bool(d.get("lowercase"))),
    "/api/case-converter": _api(tools.case_convert, "text", "mode"),
    "/api/url-codec": _api(tools.url_codec, "text", "mode", "scope"),
    "/api/html-minifier": _api(tools.html_minify, "html"),
    "/api/meta-analyzer": _api(tools.meta_analyze, "url"),
    "/api/status-checker": _api(tools.status_check, "url"),
    "/api/website-audit": _api(tools.website_audit, "url"),
    "/api/broken-link-checker": lambda d: tools.broken_link_checker(
        d.get("url", ""), d.get("limit", 50)),
    "/api/ssl-checker": _api(tools.ssl_checker, "domain"),
    "/api/whois-lookup": _api(tools.whois_lookup, "domain"),
    "/api/ip-lookup": _api(tools.ip_lookup, "query"),
    "/api/dns-lookup": lambda d: tools.dns_lookup(
        d.get("domain", ""), d.get("record_type", "ALL")),
    "/api/robots-sitemap-test": _api(tools.robots_sitemap_test, "url",
                                     "user_agent", "test_path"),
}


_rate_lock = threading.Lock()
_rate_hits = defaultdict(deque)


def rate_limited(ip):
    if RATE_LIMIT <= 0:
        return False
    now = time.time()
    with _rate_lock:
        hits = _rate_hits[ip]
        while hits and hits[0] < now - 60:
            hits.popleft()
        if len(hits) >= RATE_LIMIT:
            return True
        hits.append(now)
        return False


class Handler(BaseHTTPRequestHandler):
    server_version = f"SEOTools/{tools.VERSION}"
    protocol_version = "HTTP/1.1"

    def _send(self, code, body, ctype="application/json; charset=utf-8",
              cache="no-store", head_only=False):
        data = body if isinstance(body, bytes) else str(body).encode()
        encoding = None
        if (len(data) > 1024
                and "gzip" in self.headers.get("Accept-Encoding", "")
                and ctype.split(";")[0] in (
                    "application/json", "text/html", "text/css",
                    "text/javascript", "application/javascript",
                    "image/svg+xml", "text/plain")):
            data, encoding = gzip.compress(data), "gzip"
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", cache)
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("X-Frame-Options", "SAMEORIGIN")
        self.send_header("Referrer-Policy", "strict-origin-when-cross-origin")
        self.send_header("Permissions-Policy",
                         "camera=(), microphone=(), geolocation=()")
        self.send_header("Content-Security-Policy",
                         "default-src 'self'; img-src 'self' blob: data:; "
                         "style-src 'self'; script-src 'self'; "
                         "connect-src 'self'; frame-ancestors 'self'; "
                         "base-uri 'self'; form-action 'self'")
        if encoding:
            self.send_header("Content-Encoding", encoding)
            self.send_header("Vary", "Accept-Encoding")
        if self.path.startswith("/api/"):
            self.send_header("Access-Control-Allow-Origin", CORS_ORIGIN)
        self.end_headers()
        if not head_only:
            self.wfile.write(data)

    def _json(self, code, payload, head_only=False):
        self._send(code, json.dumps(payload), head_only=head_only)

    def _static(self, path, head_only=False):
        relative = "index.html" if path in ("/", "") else path.lstrip("/")
        if FRONTEND == ROOT and relative not in _FLAT_PUBLIC:
            relative = "__not_public__"
        full = os.path.normpath(os.path.join(FRONTEND, relative))
        if not full.startswith(FRONTEND + os.sep) or not os.path.isfile(full):
            not_found = os.path.join(FRONTEND, "404.html")
            if os.path.isfile(not_found) and not path.startswith("/api/"):
                with open(not_found, "rb") as fh:
                    return self._send(404, fh.read(),
                                      "text/html; charset=utf-8",
                                      head_only=head_only)
            return self._json(404, {"error": "Not found"}, head_only)
        ctype = mimetypes.guess_type(full)[0] or "application/octet-stream"
        if ctype.startswith("text/") or ctype in (
                "application/javascript", "application/json",
                "application/manifest+json"):
            ctype += "; charset=utf-8"
        cache = ("no-cache" if relative in ("index.html", "sw.js", "404.html")
                 else "public, max-age=86400")
        with open(full, "rb") as fh:
            self._send(200, fh.read(), ctype, cache=cache, head_only=head_only)


    def do_GET(self):
        self._handle_get(head_only=False)

    def do_HEAD(self):
        self._handle_get(head_only=True)

    def _handle_get(self, head_only):
        path = urlparse(self.path).path
        if path == "/api/health":
            return self._json(200, {"ok": True, "version": tools.VERSION,
                                    "tools": 141}, head_only)
        if path == "/api/tools":
            return self._json(200, {"version": tools.VERSION,
                                    "endpoints": sorted(API)}, head_only)
        if path.startswith("/api/"):
            return self._json(405, {"error": "Use POST for this endpoint."},
                              head_only)
        self._static(path, head_only=head_only)

    def do_OPTIONS(self):
        self.send_response(204)
        self.send_header("Access-Control-Allow-Origin", CORS_ORIGIN)
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.send_header("Content-Length", "0")
        self.end_headers()

    def do_POST(self):
        path = urlparse(self.path).path
        # Read the body first: replying early (404/429/…) with the body
        # still unread corrupts the next request on a keep-alive
        # connection, which platform proxies reuse.
        try:
            length = int(self.headers.get("Content-Length") or 0)
        except ValueError:
            self.close_connection = True
            return self._json(400, {"error": "Invalid Content-Length."})
        if length < 0 or length > MAX_BODY:
            self.close_connection = True
            return self._json(413, {"error": "Request too large (max 2 MB)."})
        raw = self.rfile.read(length) if length else b"{}"
        if path not in API:
            return self._json(404, {"error": "Unknown endpoint. See GET /api/tools"})
        if rate_limited(client_ip(self.client_address[0],
                                  self.headers.get("X-Forwarded-For"))):
            return self._json(429, {"error": "Too many requests — "
                                             "please wait a minute."})
        try:
            data = json.loads(raw or b"{}")
            if not isinstance(data, dict):
                raise ValueError("JSON body must be an object.")
        except (ValueError, json.JSONDecodeError) as exc:
            return self._json(400, {"error": f"Invalid JSON: {exc}"})
        try:
            self._json(200, API[path](data))
        except ValueError as exc:
            self._json(400, {"error": str(exc)})
        except Exception as exc:  # keep the server alive on any tool bug
            sys.stderr.write(f"Unhandled error on {path}: {exc!r}\n")
            self._json(500, {"error": "Internal server error."})

    def address_string(self):
        return client_ip(self.client_address[0],
                         self.headers.get("X-Forwarded-For"))

    def log_message(self, fmt, *args):
        if ACCESS_LOG:
            sys.stderr.write("%s - %s\n" % (self.address_string(), fmt % args))


def main():
    port = int(os.environ.get("PORT", "8000"))
    host = os.environ.get("HOST") or ("0.0.0.0" if "PORT" in os.environ
                                      else "127.0.0.1")
    server = ThreadingHTTPServer((host, port), Handler)
    server.daemon_threads = True

    def _shutdown(signum, _frame):
        # Render/Railway send SIGTERM on deploy/restart: stop accepting
        # new requests and exit cleanly instead of being force-killed.
        print(f"\nReceived signal {signum}, shutting down…", flush=True)
        threading.Thread(target=server.shutdown, daemon=True).start()

    for sig in (signal.SIGTERM, signal.SIGINT):
        try:
            signal.signal(sig, _shutdown)
        except (ValueError, OSError):  # not main thread / unsupported
            pass
    print(f"SEO Tools v{tools.VERSION} running at http://{host}:{port} "
          f"(open http://localhost:{port} — Ctrl+C to stop)", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nStopped.")
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
