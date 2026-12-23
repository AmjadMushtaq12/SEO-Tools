"""Core SEO tools logic. Python standard library only — no pip installs.

Every public function returns JSON-serialisable data and raises ValueError
with a user-friendly message for bad input. URL-fetching functions are
SSRF-guarded: they resolve the host, reject non-public IPs, and connect to
the validated IP directly (correct Host header / TLS SNI), so DNS
rebinding cannot redirect a request to a private address.
"""
import base64
import concurrent.futures
import gzip
import html as html_lib
import http.client
import ipaddress
import json
import os
import random
import re
import socket
import ssl
import struct
import time
import unicodedata
import urllib.error
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from collections import Counter
from datetime import datetime, timezone
from html.parser import HTMLParser

VERSION = "7.9.0"
USER_AGENT = "SEOTools/2.0 (website audit bot)"
MAX_TEXT = 500_000
STOP = set(
    "the a an and or of to in is are was were for on with as by at from this "
    "that it its be been has have had not but we you they he she i our your "
    "their will can all more one two if then than so such into about over "
    "after before between through during each other some any only own same "
    "too very just should now".split()
)
WORD_RE = re.compile(r"[^\W_]+(?:['’\-][^\W_]+)*", re.UNICODE)


def _text(value, name="text"):
    value = "" if value is None else str(value)
    if len(value) > MAX_TEXT:
        raise ValueError(f"{name} is too long (max {MAX_TEXT:,} characters).")
    return value


def words(text):
    """Unicode-aware word tokens (Urdu/Arabic/Hindi etc. count too)."""
    return WORD_RE.findall(_text(text))


def _sentences(text):
    return [s for s in re.split(r"[.!?。！？]+", text or "") if s.strip()]


# ---------------------------------------------------------------- text tools
def word_stats(text):
    text = _text(text)
    w, s = words(text), _sentences(text)
    p = [x for x in re.split(r"\n\s*\n", text) if x.strip()]
    uniq = {x.lower() for x in w}
    return {
        "words": len(w), "unique_words": len(uniq),
        "characters": len(text),
        "characters_no_spaces": len(re.sub(r"\s", "", text)),
        "sentences": len(s), "paragraphs": len(p),
        "lines": len(text.splitlines()) if text else 0,
        "reading_time_min": round(len(w) / 200, 2) if w else 0,
        "speaking_time_min": round(len(w) / 130, 2) if w else 0,
        "avg_sentence_length": round(len(w) / len(s), 1) if s else 0,
        "avg_word_length": round(sum(len(x) for x in w) / len(w), 2) if w else 0,
        "longest_word": max(w, key=len) if w else "",
        "lexical_diversity_percent": round(len(uniq) / len(w) * 100, 1) if w else 0,
    }


def keyword_density(text, keyword):
    text, keyword = _text(text), _text(keyword, "keyword").strip()
    if not keyword:
        raise ValueError("Enter a keyword to check.")
    w = [x.lower() for x in words(text)]
    kw = [x.lower() for x in words(keyword)]
    if not kw:
        raise ValueError("Enter a keyword using letters or numbers.")
    n = sum(1 for i in range(len(w) - len(kw) + 1) if w[i:i + len(kw)] == kw)
    density = round(n * len(kw) / len(w) * 100, 2) if w else 0
    advice = ("Not found — add the keyword naturally." if n == 0 else
              "Low — consider using it a little more." if density < 0.5 else
              "Healthy range for most content." if density <= 2.5 else
              "High — risk of keyword stuffing; reduce repetition.")
    return {"keyword": keyword, "occurrences": n, "total_words": len(w),
            "density_percent": density, "advice": advice}


def syllables(word):
    word = re.sub(r"[^a-z]", "", word.lower())
    if not word:
        return 1
    if len(word) <= 3:
        return 1
    word = re.sub(r"(?:[^laeiouy]e|ed|es)$", "", word)
    return max(1, len(re.findall(r"[aeiouy]+", word)))


def readability(text):
    text = _text(text)
    w = words(text)
    if not w:
        raise ValueError("Paste some text to analyse.")
    s = max(1, len(_sentences(text)))
    syl = sum(syllables(x) for x in w)
    asl, asw = len(w) / s, syl / len(w)
    flesch = 206.835 - 1.015 * asl - 84.6 * asw
    complex_words = [x for x in w if syllables(x) >= 3]
    chars = sum(len(x) for x in w)
    level = ("Very easy" if flesch >= 80 else "Easy" if flesch >= 70 else
             "Fairly easy" if flesch >= 60 else "Standard" if flesch >= 50 else
             "Fairly difficult" if flesch >= 30 else "Difficult")
    return {
        "flesch_reading_ease": round(flesch, 1), "level": level,
        "flesch_kincaid_grade": round(0.39 * asl + 11.8 * asw - 15.59, 1),
        "gunning_fog": round(0.4 * (asl + 100 * len(complex_words) / len(w)), 1),
        "smog_index": (round(1.043 * (len(complex_words) * 30 / s) ** 0.5 + 3.1291, 1)
                       if s >= 30 else "N/A — SMOG needs 30+ sentences"),
        "coleman_liau": round(0.0588 * chars / len(w) * 100
                              - 0.296 * s / len(w) * 100 - 15.8, 1),
        "automated_readability_index": round(
            4.71 * chars / len(w) + 0.5 * asl - 21.43, 1),
        "words": len(w), "sentences": s, "syllables": syl,
        "avg_sentence_length": round(asl, 1),
        "complex_words": len(complex_words),
        "reading_time_min": round(len(w) / 200, 2),
    }


def keyword_extract(text, limit=20):
    text = _text(text)
    limit = max(1, min(int(limit or 20), 100))
    tokens = [x.lower() for x in words(text)]
    if not tokens:
        raise ValueError("Paste some text to extract keywords from.")
    singles = Counter(t for t in tokens if t not in STOP and len(t) > 2)
    # Phrases must stay inside one sentence/line — never cross a full stop.
    segments = [[x.lower() for x in words(part)]
                for part in re.split(r"[.!?。！？\n]+", text) if part.strip()]

    def phrases(n):
        out = Counter()
        for seg in segments:
            for i in range(len(seg) - n + 1):
                gram = seg[i:i + n]
                if gram[0] in STOP or gram[-1] in STOP:
                    continue
                if all(len(g) > 2 for g in gram):
                    out[" ".join(gram)] += 1
        return out

    def fmt(counter):
        return [{"keyword": k, "count": v,
                 "density_percent": round(v / len(tokens) * 100, 2)}
                for k, v in counter.most_common(limit) if v > 0]

    return {"total_words": len(tokens),
            "single_keywords": fmt(singles),
            "two_word_phrases": fmt(phrases(2)),
            "three_word_phrases": fmt(phrases(3))}


def onpage_analyze(title, description, content, keyword, h1="", url=""):
    title, description = _text(title, "title").strip(), _text(description, "description").strip()
    content, keyword = _text(content, "content"), _text(keyword, "keyword").strip()
    h1, url = _text(h1, "h1").strip(), _text(url, "url").strip()
    checks = []

    def add(name, ok, detail, fix):
        checks.append({"check": name, "passed": bool(ok), "detail": detail,
                       "recommendation": "" if ok else fix})

    add("Title present", bool(title), title or "Missing",
        "Add a descriptive title tag.")
    add("Title length (30–60 chars)", 30 <= len(title) <= 60,
        f"{len(title)} characters", "Aim for 30–60 characters.")
    add("Meta description length (120–160)", 120 <= len(description) <= 160,
        f"{len(description)} characters",
        "Write a 120–160 character meta description.")
    wc = len(words(content))
    add("Content length (300+ words)", wc >= 300, f"{wc} words",
        "Add more useful content (300+ words for most pages).")
    add("H1 heading present", bool(h1), h1 or "Missing",
        "Add one clear H1 heading.")
    headings = len(re.findall(r"(?m)^#{2,6}\s", content))
    add("Subheadings used", headings > 0 or wc < 300,
        f"{headings} markdown subheadings",
        "Break content up with H2/H3 subheadings.")
    if keyword:
        k = keyword.lower()
        add("Keyword in title", k in title.lower(), keyword,
            "Include the target keyword in the title.")
        add("Keyword in description", k in description.lower(), keyword,
            "Include the target keyword in the meta description.")
        add("Keyword in H1", k in h1.lower(), keyword,
            "Include the target keyword in the H1.")
        intro = " ".join(words(content)[:100]).lower()
        add("Keyword in first 100 words", k in intro, keyword,
            "Mention the keyword early in the content.")
        d = keyword_density(content, keyword)
        add("Keyword density (0.5%–2.5%)", 0.5 <= d["density_percent"] <= 2.5,
            f"{d['density_percent']}% ({d['occurrences']} occurrences)",
            "Adjust keyword use to roughly 0.5%–2.5% density.")
        if url:
            add("Keyword in URL slug", slugify(keyword) in url.lower(), url,
                "Use a short URL slug containing the keyword.")
    if wc >= 30:
        r = readability(content)
        add("Readability (Flesch 50+)", r["flesch_reading_ease"] >= 50,
            f"Flesch {r['flesch_reading_ease']} ({r['level']})",
            "Use shorter sentences and simpler words.")
    passed = sum(c["passed"] for c in checks)
    score = round(passed / len(checks) * 100) if checks else 0
    grade = "A" if score >= 90 else "B" if score >= 75 else "C" if score >= 60 else "D" if score >= 40 else "F"
    return {"score": score, "grade": grade, "passed": passed,
            "total_checks": len(checks), "checks": checks,
            "recommendations": [c["recommendation"] for c in checks if not c["passed"]]}


# ------------------------------------------------------------- generators
def slugify(title, separator="-", max_length=0, remove_stopwords=False):
    title = _text(title, "title")
    sep = separator if separator in ("-", "_") else "-"
    ascii_text = unicodedata.normalize("NFKD", title).encode("ascii", "ignore").decode()
    parts = re.findall(r"[a-z0-9]+", ascii_text.lower())
    if remove_stopwords:
        parts = [p for p in parts if p not in STOP] or parts
    slug = sep.join(parts)
    try:
        max_length = int(max_length or 0)
    except (TypeError, ValueError):
        max_length = 0
    if max_length > 0 and len(slug) > max_length:
        slug = slug[:max_length].rsplit(sep, 1)[0].strip(sep) or slug[:max_length]
    if not slug:
        raise ValueError("Enter a title with letters or numbers.")
    return slug


def case_convert(text, mode="Title Case"):
    text = _text(text)
    mode = mode or "Title Case"
    mode = str(mode or "Title Case")
    if mode == "UPPERCASE":
        out = text.upper()
    elif mode == "lowercase":
        out = text.lower()
    elif mode == "Title Case":
        out = re.sub(r"[^\W\d_]+(?:['’][^\W\d_]+)?",
                     lambda m: m.group(0).capitalize(), text.lower())
    elif mode == "Sentence case":
        out = re.sub(r"(^\s*\w|[.!?]\s*\w)",
                     lambda m: m.group(0).upper(), text.lower())
    elif mode == "aLtErNaTiNg":
        out = "".join(c.upper() if i % 2 else c.lower() for i, c in enumerate(text))
    elif mode in ("camelCase", "PascalCase", "snake_case", "kebab-case", "CONSTANT_CASE"):
        parts = [p.lower() for p in WORD_RE.findall(text)]
        if mode == "camelCase":
            out = (parts[0] + "".join(p.capitalize() for p in parts[1:])) if parts else ""
        elif mode == "PascalCase":
            out = "".join(p.capitalize() for p in parts)
        elif mode == "snake_case":
            out = "_".join(parts)
        elif mode == "kebab-case":
            out = "-".join(parts)
        else:
            out = "_".join(parts).upper()
    else:
        raise ValueError(f"Unknown case mode: {mode}")
    return {"result": out, "characters": len(out), "mode": mode}


def url_codec(text, mode="Encode", scope="component"):
    text = _text(text)
    mode, scope = mode or "Encode", scope or "component"
    try:
        if str(mode).lower().startswith("enc"):
            safe = "" if scope == "component" else ":/?#[]@!$&'()*+,;="
            out = urllib.parse.quote(text, safe=safe)
        else:
            out = urllib.parse.unquote(text)
    except Exception as exc:
        raise ValueError(f"Could not {str(mode).lower()} that text: {exc}")
    return {"result": out, "mode": mode, "scope": scope}


def html_minify(source):
    source = _text(source, "html")
    if not source.strip():
        raise ValueError("Paste some HTML to minify.")
    preserved = []

    def keep(match):
        preserved.append(match.group(0))
        return f"\x00{len(preserved) - 1}\x00"

    out = re.sub(r"<(pre|textarea|script|style)\b[^>]*>.*?</\1\s*>",
                 keep, source, flags=re.I | re.S)
    out = re.sub(r"<!--(?!\[if).*?-->", "", out, flags=re.S)
    out = re.sub(r">\s+<", "><", out)
    out = re.sub(r"\s{2,}", " ", out).strip()
    for i, block in enumerate(preserved):
        out = out.replace(f"\x00{i}\x00", block)
    return {"result": out, "original_chars": len(source),
            "minified_chars": len(out),
            "saved_percent": round((1 - len(out) / len(source)) * 100, 1)}


def normalize_url(url, require_host=True):
    url = _text(url, "url").strip()
    if not url:
        raise ValueError("Enter a URL.")
    if not re.match(r"^https?://", url, re.I):
        url = "https://" + url
    if any(ch.isspace() for ch in url):
        raise ValueError("Enter a valid http(s) URL, e.g. https://example.com/page")
    parsed = urllib.parse.urlparse(url)
    if parsed.scheme not in ("http", "https") or (require_host and not parsed.hostname):
        raise ValueError("Enter a valid http(s) URL, e.g. https://example.com/page")
    host = parsed.hostname or ""
    if require_host and not re.match(
            r"^(localhost|[a-z0-9\-]+(\.[a-z0-9\-]+)+|\d+\.\d+\.\d+\.\d+)$",
            host, re.I):
        raise ValueError("Enter a valid domain, e.g. https://example.com/page")
    if parsed.username or parsed.password:
        raise ValueError("URLs with embedded credentials are not accepted.")
    return url


def utm_build(url, source="", medium="", campaign="", term="", content="",
              lowercase=False):
    url = normalize_url(url)
    params = {"utm_source": source, "utm_medium": medium,
              "utm_campaign": campaign, "utm_term": term, "utm_content": content}
    warnings = [f"{k} is empty — most analytics tools need it."
                for k in ("utm_source", "utm_medium", "utm_campaign")
                if not str(params[k]).strip()]
    parsed = urllib.parse.urlparse(url)
    query = dict(urllib.parse.parse_qsl(parsed.query, keep_blank_values=True))
    for key, value in params.items():
        value = str(value or "").strip()
        if value:
            query[key] = value.lower() if lowercase else value
    final = urllib.parse.urlunparse(
        parsed._replace(query=urllib.parse.urlencode(query)))
    return {"url": final, "parameters": {k: v for k, v in query.items()
                                         if k.startswith("utm_")},
            "warnings": warnings}


def _esc_attr(value):
    return html_lib.escape(str(value or ""), quote=True)


def _length_warnings(title, description):
    warnings = []
    if title and not 30 <= len(title) <= 60:
        warnings.append(f"Title is {len(title)} chars — aim for 30–60.")
    if description and not 120 <= len(description) <= 160:
        warnings.append(f"Description is {len(description)} chars — aim for 120–160.")
    return warnings


def meta_generate(title="", description="", keywords="", author="", url="",
                  robots="index, follow"):
    title, description = str(title or "").strip(), str(description or "").strip()
    if not title and not description:
        raise ValueError("Enter at least a title or a description.")
    lines = []
    if title:
        lines.append(f"<title>{html_lib.escape(title)}</title>")
    if description:
        lines.append(f'<meta name="description" content="{_esc_attr(description)}">')
    if str(keywords).strip():
        lines.append(f'<meta name="keywords" content="{_esc_attr(keywords.strip())}">')
    if str(author).strip():
        lines.append(f'<meta name="author" content="{_esc_attr(author.strip())}">')
    lines.append(f'<meta name="robots" content="{_esc_attr(robots or "index, follow")}">')
    lines.append('<meta name="viewport" content="width=device-width, initial-scale=1.0">')
    if str(url).strip():
        lines.append(f'<link rel="canonical" href="{_esc_attr(normalize_url(url))}">')
    return {"code": "\n".join(lines),
            "warnings": _length_warnings(title, description)}


def og_generate(title="", description="", url="", image="", site_name="",
                page_type="website", twitter_handle=""):
    title, description = str(title or "").strip(), str(description or "").strip()
    if not title:
        raise ValueError("Enter a title for the social tags.")
    lines = [f'<meta property="og:type" content="{_esc_attr(page_type or "website")}">',
             f'<meta property="og:title" content="{_esc_attr(title)}">']
    if description:
        lines.append(f'<meta property="og:description" content="{_esc_attr(description)}">')
    if str(url).strip():
        lines.append(f'<meta property="og:url" content="{_esc_attr(normalize_url(url))}">')
    if str(image).strip():
        lines.append(f'<meta property="og:image" content="{_esc_attr(normalize_url(image))}">')
    if str(site_name).strip():
        lines.append(f'<meta property="og:site_name" content="{_esc_attr(site_name.strip())}">')
    card = "summary_large_image" if str(image).strip() else "summary"
    lines.append(f'<meta name="twitter:card" content="{card}">')
    if str(twitter_handle).strip():
        handle = str(twitter_handle).strip()
        if not handle.startswith("@"):
            handle = "@" + handle
        lines.append(f'<meta name="twitter:site" content="{_esc_attr(handle)}">')
    lines.append(f'<meta name="twitter:title" content="{_esc_attr(title)}">')
    if description:
        lines.append(f'<meta name="twitter:description" content="{_esc_attr(description)}">')
    if str(image).strip():
        lines.append(f'<meta name="twitter:image" content="{_esc_attr(normalize_url(image))}">')
    return {"code": "\n".join(lines),
            "warnings": _length_warnings(title, description)}


def schema_generate(schema_type="Article", name="", description="", url="",
                    author="", image="", price="", currency="USD", brand="",
                    sku="", availability="InStock", rating="", review_count="",
                    phone="", address="", price_range="", opening_hours="",
                    logo="", faq="", breadcrumbs="", date_published=""):
    schema_type = str(schema_type or "Article")
    name, description = str(name or "").strip(), str(description or "").strip()
    obj = {"@context": "https://schema.org", "@type": schema_type}
    if schema_type == "FAQPage":
        items = []
        for line in str(faq or "").splitlines():
            if "|" in line:
                q, a = [p.strip() for p in line.split("|", 1)]
                if q and a:
                    items.append({"@type": "Question", "name": q,
                                  "acceptedAnswer": {"@type": "Answer", "text": a}})
        if not items:
            raise ValueError("Add FAQ lines like:  Question? | Answer")
        obj["mainEntity"] = items
    elif schema_type == "BreadcrumbList":
        items = []
        for i, line in enumerate(str(breadcrumbs or "").splitlines(), 1):
            if "|" in line:
                label, link = [p.strip() for p in line.split("|", 1)]
                items.append({"@type": "ListItem", "position": i,
                              "name": label, "item": normalize_url(link)})
        if not items:
            raise ValueError("Add breadcrumb lines like:  Home | https://example.com/")
        obj["itemListElement"] = items
    else:
        if not name:
            raise ValueError("Enter a name / headline.")
        obj["name"] = name
        if description:
            obj["description"] = description
        if str(url).strip():
            obj["url"] = normalize_url(url)
        if str(image).strip():
            obj["image"] = normalize_url(image)
    if schema_type == "Article":
        obj["headline"] = name
        if str(author).strip():
            obj["author"] = {"@type": "Person", "name": str(author).strip()}
        if str(date_published).strip():
            obj["datePublished"] = str(date_published).strip()
    elif schema_type == "Product":
        if str(brand).strip():
            obj["brand"] = {"@type": "Brand", "name": str(brand).strip()}
        if str(sku).strip():
            obj["sku"] = str(sku).strip()
        if str(price).strip():
            obj["offers"] = {"@type": "Offer", "price": str(price).strip(),
                             "priceCurrency": str(currency or "USD").strip().upper(),
                             "availability": f"https://schema.org/{availability or 'InStock'}"}
        if str(rating).strip() and str(review_count).strip():
            obj["aggregateRating"] = {"@type": "AggregateRating",
                                      "ratingValue": str(rating).strip(),
                                      "reviewCount": str(review_count).strip()}
    elif schema_type == "LocalBusiness":
        if str(phone).strip():
            obj["telephone"] = str(phone).strip()
        if str(address).strip():
            obj["address"] = {"@type": "PostalAddress",
                              "streetAddress": str(address).strip()}
        if str(price_range).strip():
            obj["priceRange"] = str(price_range).strip()
        if str(opening_hours).strip():
            obj["openingHours"] = str(opening_hours).strip()
    elif schema_type == "Organization" and str(logo).strip():
        obj["logo"] = normalize_url(logo)
    code = ('<script type="application/ld+json">\n'
            + json.dumps(obj, indent=2, ensure_ascii=False) + "\n</script>")
    return {"code": code, "schema": obj, "warnings": []}


def _path_lines(value):
    lines = value if isinstance(value, list) else str(value or "").splitlines()
    out = []
    for line in lines:
        line = str(line).strip()
        if line:
            out.append(line if line.startswith("/") else "/" + line)
    return out


def robots_generate(user_agent="*", allow_paths="", disallow_paths="",
                    crawl_delay="", sitemap_url=""):
    agent = str(user_agent or "*").strip() or "*"
    lines = [f"User-agent: {agent}"]
    allows, disallows = _path_lines(allow_paths), _path_lines(disallow_paths)
    for path in allows:
        lines.append(f"Allow: {path}")
    if disallows:
        lines += [f"Disallow: {p}" for p in disallows]
    elif not allows:
        lines.append("Disallow:")
    if str(crawl_delay).strip():
        try:
            delay = float(crawl_delay)
        except ValueError:
            raise ValueError("Crawl-delay must be a number of seconds.")
        lines.append(f"Crawl-delay: {delay:g}")
    if str(sitemap_url).strip():
        lines += ["", f"Sitemap: {normalize_url(sitemap_url)}"]
    return {"code": "\n".join(lines) + "\n", "warnings": []}


def sitemap_generate(urls="", changefreq="weekly", priority="0.8"):
    raw = urls if isinstance(urls, list) else str(urls or "").splitlines()
    freq = changefreq if changefreq in ("always", "hourly", "daily", "weekly",
                                         "monthly", "yearly", "never") else "weekly"
    try:
        prio = float(priority or 0.8)
    except (TypeError, ValueError):
        raise ValueError("Priority must be a number between 0.0 and 1.0.")
    if not 0.0 <= prio <= 1.0:
        raise ValueError("Priority must be between 0.0 and 1.0.")
    seen, valid, invalid = set(), [], []
    for line in raw:
        line = str(line).strip()
        if not line or line in seen:
            continue
        seen.add(line)
        try:
            valid.append(normalize_url(line))
        except ValueError:
            invalid.append(line)
    if not valid:
        raise ValueError("Add at least one valid URL, one per line.")
    today = datetime.now(timezone.utc).date().isoformat()
    items = "\n".join(
        "  <url>\n"
        f"    <loc>{html_lib.escape(u)}</loc>\n"
        f"    <lastmod>{today}</lastmod>\n"
        f"    <changefreq>{freq}</changefreq>\n"
        f"    <priority>{prio:.1f}</priority>\n  </url>" for u in valid)
    code = ('<?xml version="1.0" encoding="UTF-8"?>\n'
            '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
            f"{items}\n</urlset>\n")
    warnings = ([f"Skipped invalid lines: {', '.join(invalid[:5])}"] if invalid else [])
    if len(valid) > 50000:
        warnings.append("Over 50,000 URLs — split into a sitemap index.")
    return {"code": code, "url_count": len(valid), "invalid": invalid,
            "warnings": warnings}


# ------------------------------------------------------- safe URL fetching
def _resolve_public(host):
    """Resolve host; return list of public IPs or raise ValueError."""
    try:
        infos = socket.getaddrinfo(host, None, proto=socket.IPPROTO_TCP)
    except socket.gaierror:
        raise ValueError(f"Domain could not be resolved: {host}")
    ips = []
    for info in infos:
        ip = ipaddress.ip_address(info[4][0])
        if not ip.is_global:
            raise ValueError("Private/local addresses are blocked for safety.")
        if str(ip) not in ips:
            ips.append(str(ip))
    if not ips:
        raise ValueError(f"Domain could not be resolved: {host}")
    return ips


def _proxy_for(scheme):
    """Return (host, port, auth_header) from *_PROXY env vars, or None."""
    value = (os.environ.get(f"{scheme}_proxy")
             or os.environ.get(f"{scheme.upper()}_PROXY")
             or os.environ.get("all_proxy")
             or os.environ.get("ALL_PROXY") or "")
    if not value:
        return None
    if "://" not in value:
        value = "http://" + value
    parsed = urllib.parse.urlparse(value)
    if not parsed.hostname:
        return None
    auth = ""
    if parsed.username:
        token = base64.b64encode(
            f"{urllib.parse.unquote(parsed.username)}:"
            f"{urllib.parse.unquote(parsed.password or '')}".encode()).decode()
        auth = f"Basic {token}"
    return parsed.hostname, parsed.port or 3128, auth


def _connect(host, port, scheme, timeout):
    """Open a TCP connection to host:port.

    Direct connections go to a validated public IP (SSRF / DNS-rebinding
    defence). If the operator configured an HTTP(S) proxy via environment
    variables, the connection is tunnelled through that proxy instead
    (CONNECT for HTTPS) and the proxy resolves the name.
    Returns (socket, use_absolute_uri, proxy_auth_header).
    """
    proxy = _proxy_for(scheme)
    if proxy is None:
        ip = _resolve_public(host)[0]
        return socket.create_connection((ip, port), timeout=timeout), False, ""
    proxy_host, proxy_port, auth = proxy
    if host.lower() in ("localhost",) or _is_private_literal(host):
        raise ValueError("Private/local addresses are blocked for safety.")
    sock = socket.create_connection((proxy_host, proxy_port), timeout=timeout)
    if scheme != "https":
        return sock, True, auth
    target = f"[{host}]:{port}" if ":" in host else f"{host}:{port}"
    lines = [f"CONNECT {target} HTTP/1.1", f"Host: {target}"]
    if auth:
        lines.append(f"Proxy-Authorization: {auth}")
    sock.sendall(("\r\n".join(lines) + "\r\n\r\n").encode())
    response = b""
    while b"\r\n\r\n" not in response and len(response) < 65536:
        chunk = sock.recv(4096)
        if not chunk:
            break
        response += chunk
    status_line = response.split(b"\r\n", 1)[0].decode("utf-8", "replace")
    if " 200" not in status_line:
        sock.close()
        raise ValueError(f"Proxy refused the connection: {status_line}")
    return sock, False, auth


def _is_private_literal(host):
    try:
        return not ipaddress.ip_address(host).is_global
    except ValueError:
        return False


def _fetch_once(url, method, max_bytes, timeout):
    parsed = urllib.parse.urlparse(url)
    host, port = parsed.hostname, parsed.port
    scheme = parsed.scheme.lower()
    port = port or (443 if scheme == "https" else 80)
    path = parsed.path or "/"
    if parsed.query:
        path += "?" + parsed.query
    host_header = f"[{host}]" if ":" in host else host
    if parsed.port:
        host_header += f":{parsed.port}"
    raw_sock, absolute_uri, proxy_auth = _connect(host, port, scheme, timeout)
    try:
        if scheme == "https":
            context = ssl.create_default_context()
            sock = context.wrap_socket(raw_sock, server_hostname=host)
        else:
            sock = raw_sock
        conn = http.client.HTTPConnection(host, port, timeout=timeout)
        conn.sock = sock
        headers = {"Host": host_header, "User-Agent": USER_AGENT,
                   "Accept": "text/html,application/xhtml+xml,*/*;q=0.8",
                   "Accept-Encoding": "gzip", "Connection": "close"}
        if absolute_uri and proxy_auth:
            headers["Proxy-Authorization"] = proxy_auth
        conn.request(method, url if absolute_uri else path, headers=headers)
        resp = conn.getresponse()
        body = resp.read(max_bytes + 1) if method != "HEAD" else b""
        truncated = len(body) > max_bytes
        body = body[:max_bytes]
        headers = {k: v for k, v in resp.getheaders()}
        encoding = ""
        for _k, _v in headers.items():
            if _k.lower() == "content-encoding":
                encoding = _v.lower()
        # Some servers send lowercase header names (Wikipedia/ATS) or omit
        # the header entirely — sniff the gzip magic bytes too, otherwise
        # the parser reads binary and reports 0 headings/links/images.
        if body and ("gzip" in encoding or body[:2] == b"\x1f\x8b"):
            try:
                body = gzip.decompress(body)[:max_bytes]
            except (OSError, EOFError):
                try:  # truncated gzip stream: decompress what we have
                    import zlib
                    body = zlib.decompressobj(31).decompress(
                        body, max_bytes)
                except Exception:
                    pass
        elif body and "deflate" in encoding:
            try:
                import zlib
                body = zlib.decompress(body)[:max_bytes]
            except Exception:
                try:
                    import zlib
                    body = zlib.decompress(body, -15)[:max_bytes]
                except Exception:
                    pass
        return resp.status, headers, body, truncated
    finally:
        try:
            raw_sock.close()
        except OSError:
            pass


def fetch_url(url, method="GET", max_redirects=5, max_bytes=2_000_000,
              timeout=12):
    """Fetch a public URL. Returns dict with status/headers/text/chain."""
    url = normalize_url(url)
    chain, started = [], time.time()
    for _ in range(max_redirects + 1):
        try:
            status, headers, body, truncated = _fetch_once(
                url, method, max_bytes, timeout)
        except ValueError:
            raise
        except ssl.SSLError as exc:
            raise ValueError(f"SSL error connecting to the site: {exc}")
        except (OSError, http.client.HTTPException) as exc:
            raise ValueError(f"Could not connect to the site: {exc}")
        location = headers.get("Location") or headers.get("location")
        if status in (301, 302, 303, 307, 308) and location:
            chain.append({"url": url, "status": status})
            url = normalize_url(urllib.parse.urljoin(url, location))
            if status == 303:
                method = "GET"
            continue
        charset = "utf-8"
        match = re.search(r"charset=([\w\-]+)", headers.get("Content-Type", ""))
        if match:
            charset = match.group(1)
        try:
            text = body.decode(charset, "replace")
        except LookupError:
            text = body.decode("utf-8", "replace")
        return {"url": url, "status": status, "headers": headers,
                "body": body, "text": text, "redirects": chain,
                "truncated": truncated, "size_bytes": len(body),
                "elapsed_ms": round((time.time() - started) * 1000)}
    raise ValueError("Too many redirects (more than 5).")


SECURITY_HEADERS = ("Strict-Transport-Security", "Content-Security-Policy",
                    "X-Content-Type-Options", "X-Frame-Options",
                    "Referrer-Policy", "Permissions-Policy")


def _header(headers, name):
    for key, value in headers.items():
        if key.lower() == name.lower():
            return value
    return ""


def _security_headers(headers):
    return {name: bool(_header(headers, name)) for name in SECURITY_HEADERS}


class _PageParser(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.title, self.metas, self.headings = "", {}, {f"h{i}": [] for i in range(1, 7)}
        self.canonical, self.lang, self.charset, self.favicon = "", "", "", ""
        self.hreflang, self.images, self.links, self.schema_types = [], [], [], []
        self._capture, self._skip, self._text = None, 0, []

    def handle_starttag(self, tag, attrs):
        a = {k.lower(): (v or "") for k, v in attrs}
        if tag == "html":
            self.lang = a.get("lang", "")
        elif tag == "title":
            self._capture = ("title", [])
        elif tag in self.headings:
            self._capture = (tag, [])
        elif tag in ("script", "style", "noscript"):
            self._skip += 1
            if tag == "script" and "ld+json" in a.get("type", ""):
                self._capture = ("schema", [])
        elif tag == "meta":
            if a.get("charset"):
                self.charset = a["charset"]
            key = a.get("name") or a.get("property") or a.get("http-equiv")
            if key and a.get("content"):
                self.metas[key.lower()] = a["content"]
                if key.lower() == "content-type":
                    m = re.search(r"charset=([\w\-]+)", a["content"])
                    if m:
                        self.charset = m.group(1)
        elif tag == "link":
            rel = a.get("rel", "").lower()
            if "canonical" in rel:
                self.canonical = a.get("href", "")
            elif "alternate" in rel and a.get("hreflang"):
                self.hreflang.append({"lang": a["hreflang"], "href": a.get("href", "")})
            elif "icon" in rel:
                self.favicon = a.get("href", "")
        elif tag == "img":
            self.images.append({"src": a.get("src", ""), "alt": a.get("alt")})
        elif tag == "a" and a.get("href"):
            self.links.append({"href": a["href"], "rel": a.get("rel", "")})

    def handle_endtag(self, tag):
        if tag in ("script", "style", "noscript") and self._skip:
            self._skip -= 1
        if self._capture and self._capture[0] == tag:
            text = " ".join("".join(self._capture[1]).split())
            if tag == "title":
                self.title = text
            elif tag in self.headings:
                self.headings[tag].append(text)
            self._capture = None
        elif self._capture and self._capture[0] == "schema" and tag == "script":
            try:
                data = json.loads("".join(self._capture[1]))
                for item in data if isinstance(data, list) else [data]:
                    if isinstance(item, dict) and item.get("@type"):
                        self.schema_types.append(str(item["@type"]))
            except (ValueError, TypeError):
                pass
            self._capture = None

    def handle_data(self, data):
        if self._capture:
            self._capture[1].append(data)
        if not self._skip:
            self._text.append(data)


def parse_page(html_text, base_url):
    parser = _PageParser()
    try:
        parser.feed(html_text or "")
    except Exception:
        pass
    visible = " ".join(" ".join(parser._text).split())
    host = urllib.parse.urlparse(base_url).hostname or ""
    internal = external = nofollow = 0
    for link in parser.links:
        absolute = urllib.parse.urljoin(base_url, link["href"])
        link["absolute"] = absolute
        if absolute.startswith(("http://", "https://")):
            if urllib.parse.urlparse(absolute).hostname == host:
                internal += 1
            else:
                external += 1
        if "nofollow" in link["rel"].lower():
            nofollow += 1
    missing_alt = sum(1 for i in parser.images if not (i["alt"] or "").strip())
    return {
        "title": parser.title, "metas": parser.metas,
        "description": parser.metas.get("description", ""),
        "canonical": urllib.parse.urljoin(base_url, parser.canonical) if parser.canonical else "",
        "lang": parser.lang, "charset": parser.charset,
        "viewport": parser.metas.get("viewport", ""),
        "robots_meta": parser.metas.get("robots", ""),
        "favicon": urllib.parse.urljoin(base_url, parser.favicon) if parser.favicon else "",
        "hreflang": parser.hreflang, "headings": parser.headings,
        "h1": parser.headings["h1"],
        "heading_counts": {k: len(v) for k, v in parser.headings.items()},
        "images_total": len(parser.images), "images_missing_alt": missing_alt,
        "links": parser.links, "internal_links": internal,
        "external_links": external, "nofollow_links": nofollow,
        "word_count": len(words(visible)), "schema_types": parser.schema_types,
        "open_graph": {k: v for k, v in parser.metas.items() if k.startswith("og:")},
        "twitter": {k: v for k, v in parser.metas.items() if k.startswith("twitter:")},
    }


def meta_analyze(url):
    page = fetch_url(url)
    info = parse_page(page["text"], page["url"])
    warnings = _length_warnings(info["title"], info["description"])
    if not info["title"]:
        warnings.append("No <title> tag found.")
    if not info["description"]:
        warnings.append("No meta description found.")
    if len(info["h1"]) != 1:
        warnings.append(f"Found {len(info['h1'])} H1 headings — exactly one is ideal.")
    if not info["canonical"]:
        warnings.append("No canonical URL declared.")
    if not info["viewport"]:
        warnings.append("No viewport meta tag (mobile rendering).")
    if "noindex" in info["robots_meta"].lower():
        warnings.append("Page is set to noindex — search engines will drop it.")
    return {
        "url": page["url"], "status": page["status"],
        "redirects": page["redirects"], "response_time_ms": page["elapsed_ms"],
        "page_size_kb": round(page["size_bytes"] / 1024, 1),
        "content_type": _header(page["headers"], "Content-Type"),
        "title": info["title"], "title_length": len(info["title"]),
        "description": info["description"],
        "description_length": len(info["description"]),
        "canonical": info["canonical"], "lang": info["lang"],
        "charset": info["charset"], "viewport": info["viewport"],
        "robots": info["robots_meta"], "favicon": info["favicon"],
        "h1": info["h1"], "heading_counts": info["heading_counts"],
        "word_count": info["word_count"],
        "images_total": info["images_total"],
        "images_missing_alt": info["images_missing_alt"],
        "internal_links": info["internal_links"],
        "external_links": info["external_links"],
        "schema_types": info["schema_types"], "hreflang": info["hreflang"],
        "open_graph": info["open_graph"], "twitter": info["twitter"],
        "security_headers": _security_headers(page["headers"]),
        "warnings": warnings,
    }


def status_check(url):
    try:
        page = fetch_url(url, method="HEAD", max_bytes=0)
        if page["status"] in (405, 501):
            raise ValueError("HEAD not supported")
    except ValueError as exc:
        if "HEAD" not in str(exc):
            raise
        page = fetch_url(url, method="GET", max_bytes=65_536)
    headers = page["headers"]
    return {
        "url": page["url"], "status": page["status"],
        "redirects": page["redirects"],
        "redirect_count": len(page["redirects"]),
        "response_time_ms": page["elapsed_ms"],
        "https": page["url"].startswith("https://"),
        "content_type": _header(headers, "Content-Type"),
        "content_length": _header(headers, "Content-Length"),
        "content_encoding": _header(headers, "Content-Encoding"),
        "server": _header(headers, "Server"),
        "powered_by": _header(headers, "X-Powered-By"),
        "cache_control": _header(headers, "Cache-Control"),
        "last_modified": _header(headers, "Last-Modified"),
        "security_headers": _security_headers(headers),
        "all_headers": headers,
    }


def _origin(url):
    p = urllib.parse.urlparse(url)
    return f"{p.scheme}://{p.netloc}"


def _exists(url):
    try:
        page = fetch_url(url, method="GET", max_bytes=262_144, timeout=10)
        return page
    except ValueError:
        return None


def website_audit(url):
    page = fetch_url(url)
    info = parse_page(page["text"], page["url"])
    origin = _origin(page["url"])
    robots_page = _exists(origin + "/robots.txt")
    sitemap_page = _exists(origin + "/sitemap.xml")
    sec = _security_headers(page["headers"])
    checks = []

    def add(name, ok, detail, fix):
        checks.append({"check": name, "passed": bool(ok), "detail": detail,
                       "recommendation": "" if ok else fix})

    add("HTTPS enabled", page["url"].startswith("https://"), page["url"],
        "Serve the site over HTTPS with a valid certificate.")
    add("Page returns HTTP 200", page["status"] == 200, f"HTTP {page['status']}",
        "Fix the server error / redirect so the page returns 200.")
    add("Fast response (< 2.5s)", page["elapsed_ms"] < 2500,
        f"{page['elapsed_ms']} ms", "Speed up server response (caching, hosting).")
    add("Title tag (30–60 chars)", 30 <= len(info["title"]) <= 60,
        f"{len(info['title'])} chars: {info['title'][:80]}",
        "Write a unique 30–60 character title.")
    add("Meta description (120–160)", 120 <= len(info["description"]) <= 160,
        f"{len(info['description'])} characters",
        "Write a 120–160 character meta description.")
    add("Exactly one H1", len(info["h1"]) == 1,
        f"{len(info['h1'])} found", "Use exactly one H1 per page.")
    add("Canonical URL set", bool(info["canonical"]), info["canonical"] or "Missing",
        "Add a self-referencing canonical link.")
    add("Mobile viewport set", bool(info["viewport"]), info["viewport"] or "Missing",
        "Add <meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">.")
    add("Language declared", bool(info["lang"]), info["lang"] or "Missing",
        "Add lang=\"en\" (or your language) to the <html> tag.")
    add("Charset declared", bool(info["charset"]), info["charset"] or "Missing",
        "Declare <meta charset=\"UTF-8\">.")
    add("Indexable (no noindex)", "noindex" not in info["robots_meta"].lower(),
        info["robots_meta"] or "indexable",
        "Remove noindex if this page should rank.")
    add("Open Graph tags", bool(info["open_graph"]),
        ", ".join(info["open_graph"]) or "Missing",
        "Add og:title, og:description and og:image.")
    add("Structured data (schema)", bool(info["schema_types"]),
        ", ".join(info["schema_types"]) or "Missing",
        "Add JSON-LD schema markup for rich results.")
    alt_ok = info["images_total"] == 0 or \
        info["images_missing_alt"] / info["images_total"] <= 0.1
    add("Images have alt text", alt_ok,
        f"{info['images_missing_alt']} of {info['images_total']} missing alt",
        "Add descriptive alt text to images.")
    add("Content depth (300+ words)", info["word_count"] >= 300,
        f"{info['word_count']} words", "Add more useful, original content.")
    add("Internal links present", info["internal_links"] > 0,
        f"{info['internal_links']} internal / {info['external_links']} external",
        "Link to related pages on your site.")
    add("Compression enabled",
        bool(_header(page["headers"], "Content-Encoding")),
        _header(page["headers"], "Content-Encoding") or "none",
        "Enable gzip/brotli compression on the server.")
    add("Security headers (3+)", sum(sec.values()) >= 3,
        ", ".join(k for k, v in sec.items() if v) or "none",
        "Add HSTS, X-Content-Type-Options, Referrer-Policy etc.")
    add("robots.txt exists",
        bool(robots_page and robots_page["status"] == 200),
        f"HTTP {robots_page['status']}" if robots_page else "not reachable",
        "Publish a robots.txt file.")
    add("sitemap.xml exists",
        bool(sitemap_page and sitemap_page["status"] == 200),
        f"HTTP {sitemap_page['status']}" if sitemap_page else "not reachable",
        "Publish an XML sitemap and submit it to Search Console.")
    _fav = info["favicon"] if not info["favicon"].startswith("data:") else ""
    add("Favicon set", bool(_fav), _fav or "Missing",
        "Add a favicon for branding in search results.")
    passed = sum(c["passed"] for c in checks)
    score = round(passed / len(checks) * 100)
    grade = "A" if score >= 90 else "B" if score >= 75 else "C" if score >= 60 else "D" if score >= 40 else "F"
    return {"url": page["url"], "score": score, "grade": grade,
            "passed": passed, "total_checks": len(checks), "checks": checks,
            "recommendations": [c["recommendation"] for c in checks if not c["passed"]],
            "summary": {"status": page["status"],
                        "response_time_ms": page["elapsed_ms"],
                        "page_size_kb": round(page["size_bytes"] / 1024, 1),
                        "title": info["title"], "word_count": info["word_count"],
                        "internal_links": info["internal_links"],
                        "external_links": info["external_links"],
                        "images_total": info["images_total"]}}


def _check_link(url):
    try:
        try:
            page = fetch_url(url, method="HEAD", max_bytes=0, timeout=10)
            if page["status"] in (405, 501):
                raise ValueError("HEAD unsupported")
        except ValueError as exc:
            if "HEAD" not in str(exc):
                raise
            page = fetch_url(url, method="GET", max_bytes=32_768, timeout=10)
        return {"url": url, "final_url": page["url"], "status": page["status"],
                "ok": page["status"] < 400,
                "redirects": len(page["redirects"]), "error": ""}
    except ValueError as exc:
        return {"url": url, "final_url": url, "status": 0, "ok": False,
                "redirects": 0, "error": str(exc)}


def broken_link_checker(url, limit=50):
    try:
        limit = max(1, min(int(limit or 50), 100))
    except (TypeError, ValueError):
        limit = 50
    page = fetch_url(url)
    info = parse_page(page["text"], page["url"])
    seen, targets = set(), []
    for link in info["links"]:
        absolute = link["absolute"].split("#")[0]
        if absolute.startswith(("http://", "https://")) and absolute not in seen:
            seen.add(absolute)
            targets.append(absolute)
    total_found = len(targets)
    targets = targets[:limit]
    if not targets:
        return {"url": page["url"], "total_found": 0, "checked": 0,
                "broken_count": 0, "ok_count": 0, "links": [],
                "note": "No http(s) links found on this page."}
    with concurrent.futures.ThreadPoolExecutor(max_workers=8) as pool:
        results = list(pool.map(_check_link, targets))
    results.sort(key=lambda r: (r["ok"], r["status"], r["url"]))
    broken = [r for r in results if not r["ok"]]
    return {"url": page["url"], "total_found": total_found,
            "checked": len(results), "broken_count": len(broken),
            "ok_count": len(results) - len(broken), "links": results,
            "note": (f"Checked first {limit} of {total_found} links."
                     if total_found > limit else "")}


def _clean_domain(value):
    domain = _text(value, "domain").strip().lower()
    domain = re.sub(r"^https?://", "", domain).split("/")[0].split("?")[0]
    domain = domain.split("@")[-1]
    if domain.startswith("[") and "]" in domain:
        domain = domain[1:domain.index("]")]
    elif domain.count(":") == 1:
        domain = domain.split(":")[0]
    domain = domain.rstrip(".")
    if not domain or " " in domain:
        raise ValueError("Enter a valid domain, e.g. example.com")
    return domain


def _flatten_name(name_tuples):
    out = {}
    for part in name_tuples or ():
        for key, value in part:
            out[key] = value
    return out


def ssl_checker(domain):
    host = _clean_domain(domain)
    context = ssl.create_default_context()
    raw, _absolute, _auth = _connect(host, 443, "https", timeout=10)
    try:
        with context.wrap_socket(raw, server_hostname=host) as tls:
            cert = tls.getpeercert()
            cipher = tls.cipher()
            version = tls.version()
    except ssl.SSLCertVerificationError as exc:
        raise ValueError(f"Certificate verification failed: {exc.verify_message or exc}")
    except (OSError, ssl.SSLError) as exc:
        raise ValueError(f"Could not establish a TLS connection: {exc}")
    fmt = "%b %d %H:%M:%S %Y %Z"
    try:
        not_before = datetime.strptime(cert.get("notBefore", ""), fmt).replace(tzinfo=timezone.utc)
        not_after = datetime.strptime(cert.get("notAfter", ""), fmt).replace(tzinfo=timezone.utc)
    except ValueError:
        raise ValueError("Could not read the certificate dates.")
    now = datetime.now(timezone.utc)
    days_left = (not_after - now).days
    sans = [v for k, v in cert.get("subjectAltName", ()) if k == "DNS"]
    issuer = _flatten_name(cert.get("issuer"))
    subject = _flatten_name(cert.get("subject"))

    def matches(pattern):
        pattern = pattern.lower()
        if pattern.startswith("*."):
            return host.endswith(pattern[1:]) and host.count(".") == pattern.count(".")
        return host == pattern

    return {
        "domain": host, "valid": not_before <= now <= not_after,
        "hostname_matches": any(matches(s) for s in sans) or matches(subject.get("commonName", "")),
        "issuer": issuer.get("organizationName") or issuer.get("commonName", ""),
        "subject": subject.get("commonName", ""),
        "subject_alt_names": sans,
        "valid_from": not_before.date().isoformat(),
        "valid_until": not_after.date().isoformat(),
        "days_remaining": days_left,
        "expired": days_left < 0, "expiring_soon": 0 <= days_left < 30,
        "tls_version": version,
        "cipher": cipher[0] if cipher else "",
        "serial_number": cert.get("serialNumber", ""),
    }


def ip_lookup(query):
    query = _text(query, "query").strip()
    if not query:
        raise ValueError("Enter a domain or an IP address.")
    try:
        ip = ipaddress.ip_address(query)
    except ValueError:
        ip = None
    if ip is not None:
        try:
            hostname = socket.gethostbyaddr(str(ip))[0]
        except (socket.herror, socket.gaierror):
            hostname = ""
        return {"query": query, "type": "ip", "ip": str(ip),
                "version": ip.version, "is_public": ip.is_global,
                "is_private": ip.is_private, "reverse_dns": hostname}
    host = _clean_domain(query)
    try:
        infos = socket.getaddrinfo(host, None)
    except socket.gaierror:
        raise ValueError(f"Domain could not be resolved: {host}")
    addresses = []
    for info in infos:
        addr = info[4][0]
        if addr not in [a["ip"] for a in addresses]:
            addresses.append({"ip": addr,
                              "version": ipaddress.ip_address(addr).version,
                              "is_public": ipaddress.ip_address(addr).is_global})
    try:
        canonical = socket.gethostbyname_ex(host)[0]
    except (socket.herror, socket.gaierror):
        canonical = host
    return {"query": host, "type": "domain", "canonical_name": canonical,
            "addresses": addresses}


def _whois_query(server, query, timeout=12):
    _resolve_public(server)  # never connect to a private referral target
    with socket.create_connection((server, 43), timeout=timeout) as sock:
        sock.sendall((query + "\r\n").encode())
        chunks, total = [], 0
        while total < 262_144:
            data = sock.recv(8192)
            if not data:
                break
            chunks.append(data)
            total += len(data)
    return b"".join(chunks).decode("utf-8", "replace")


def _parse_whois(raw):
    fields = {"registrar": "", "created": "", "updated": "", "expires": "",
              "status": [], "name_servers": [], "registrant_org": "",
              "registrant_country": "", "dnssec": ""}
    patterns = {
        "registrar": r"(?im)^\s*(?:Registrar|Sponsoring Registrar):\s*(.+)$",
        "created": r"(?im)^\s*(?:Creation Date|Created On|Registered On|Domain Registration Date):\s*(.+)$",
        "updated": r"(?im)^\s*(?:Updated Date|Last Updated On|Last Modified):\s*(.+)$",
        "expires": r"(?im)^\s*(?:Registry Expiry Date|Registrar Registration Expiration Date|Expiration Date|Expires On|Expiry Date):\s*(.+)$",
        "registrant_org": r"(?im)^\s*Registrant Organization:\s*(.+)$",
        "registrant_country": r"(?im)^\s*Registrant Country:\s*(.+)$",
        "dnssec": r"(?im)^\s*DNSSEC:\s*(.+)$",
    }
    for key, pattern in patterns.items():
        match = re.search(pattern, raw)
        if match:
            fields[key] = match.group(1).strip()
    fields["status"] = sorted({s.strip() for s in
                               re.findall(r"(?im)^\s*Domain Status:\s*(\S+)", raw)})
    fields["name_servers"] = sorted({s.strip().lower().rstrip(".") for s in
                                     re.findall(r"(?im)^\s*Name Server:\s*(\S+)", raw)})
    return fields


def _rdap_lookup(host):
    """RDAP-over-HTTPS fallback (many ISPs block WHOIS port 43)."""
    page = fetch_url(f"https://rdap.org/domain/{host}",
                     max_bytes=524_288, timeout=15)
    if page["status"] == 404:
        raise ValueError("No WHOIS/RDAP record found — the domain may be "
                         "unregistered.")
    if page["status"] != 200:
        raise ValueError(f"RDAP lookup failed (HTTP {page['status']}).")
    try:
        data = json.loads(page["text"])
    except ValueError:
        raise ValueError("RDAP lookup returned invalid data.")
    result = {"domain": host, "whois_server": "RDAP (rdap.org)",
              "registrar": "", "created": "", "updated": "", "expires": "",
              "status": data.get("status", []),
              "name_servers": sorted(
                  ns.get("ldhName", "").lower().rstrip(".")
                  for ns in data.get("nameservers", []) if ns.get("ldhName")),
              "registrant_org": "", "registrant_country": "",
              "dnssec": "signed" if (data.get("secureDNS") or {}).get(
                  "delegationSigned") else ""}
    event_map = {"registration": "created", "expiration": "expires",
                 "last changed": "updated"}
    for event in data.get("events", []):
        key = event_map.get(str(event.get("eventAction", "")).lower())
        if key:
            result[key] = str(event.get("eventDate", ""))
    for entity in data.get("entities", []):
        roles = [str(r).lower() for r in entity.get("roles", [])]
        vcard = entity.get("vcardArray", [None, []])[1]
        fields = {item[0]: item[3] for item in vcard if len(item) > 3}
        if "registrar" in roles:
            result["registrar"] = str(fields.get("fn", ""))
        if "registrant" in roles:
            result["registrant_org"] = str(fields.get("org", "") or
                                           fields.get("fn", ""))
    result["raw"] = json.dumps(data, indent=2)[:8000]
    return result


def whois_lookup(domain):
    host = _clean_domain(domain)
    if "." not in host:
        raise ValueError("Enter a full domain, e.g. example.com")
    try:
        raw = _whois_query("whois.iana.org", host)
        referral = re.search(r"(?im)^\s*(?:refer|whois):\s*(\S+)", raw)
        server = "whois.iana.org"
        if referral and referral.group(1).lower() != server:
            server = referral.group(1).strip().lower()
            detailed = _whois_query(server, host)
            if len(detailed.strip()) > 50:
                raw = detailed
    except (ValueError, OSError) as exc:
        # Port 43 is blocked on many networks — fall back to RDAP/HTTPS.
        try:
            return _rdap_lookup(host)
        except ValueError as rdap_exc:
            raise ValueError(f"WHOIS lookup failed ({exc}); {rdap_exc}")
    if re.search(r"(?i)no match|not found|no entries found|domain not found", raw) \
            and not _parse_whois(raw)["registrar"]:
        raise ValueError("No WHOIS record found — the domain may be unregistered.")
    result = {"domain": host, "whois_server": server}
    parsed = _parse_whois(raw)
    if not parsed.get("created"):
        m = re.search(r"(?im)^created:\s*(\S+)", raw)
        if m: parsed["created"] = m.group(1)
    if not parsed.get("registrant_org"):
        m = re.search(r"(?im)^organisation:\s*(.+)$", raw)
        if m: parsed["registrant_org"] = m.group(1).strip()
    result.update(parsed)
    result["raw"] = raw.strip()[:8000]
    return result


def parse_robots(text):
    groups, sitemaps, current = [], [], None
    for raw_line in (text or "").splitlines():
        line = raw_line.split("#", 1)[0].strip()
        if not line or ":" not in line:
            continue
        key, value = [p.strip() for p in line.split(":", 1)]
        key = key.lower()
        if key == "sitemap":
            sitemaps.append(value)
        elif key == "user-agent":
            if current is None or current["rules"] or current.get("crawl_delay"):
                current = {"agents": [], "rules": [], "crawl_delay": ""}
                groups.append(current)
            current["agents"].append(value)
        elif current is not None and key in ("allow", "disallow"):
            current["rules"].append({"type": key, "path": value})
        elif current is not None and key == "crawl-delay":
            current["crawl_delay"] = value
    return {"groups": groups, "sitemaps": sitemaps}


def _robots_rule_matches(pattern, path):
    if not pattern:
        return False
    regex = "^" + re.escape(pattern).replace(r"\*", ".*")
    if regex.endswith(r"\$"):
        regex = regex[:-2] + "$"
    return re.match(regex, path) is not None


def robots_allowed(parsed, user_agent="*", path="/"):
    agent = (user_agent or "*").lower()
    chosen = None
    for group in parsed["groups"]:
        agents = [a.lower() for a in group["agents"]]
        if agent in agents:
            chosen = group
            break
        if "*" in agents and chosen is None:
            chosen = group
    if chosen is None:
        return {"allowed": True, "matched_rule": "", "group_agents": []}
    best = None
    for rule in chosen["rules"]:
        if _robots_rule_matches(rule["path"], path):
            length = len(rule["path"])
            if best is None or length > best[0] or \
                    (length == best[0] and rule["type"] == "allow"):
                best = (length, rule)
    if best is None:
        return {"allowed": True, "matched_rule": "",
                "group_agents": chosen["agents"]}
    rule = best[1]
    return {"allowed": rule["type"] == "allow",
            "matched_rule": f"{rule['type'].capitalize()}: {rule['path']}",
            "group_agents": chosen["agents"]}


def _parse_sitemap(xml_text):
    try:
        root = ET.fromstring(xml_text)
    except ET.ParseError as exc:
        raise ValueError(f"Sitemap is not valid XML: {exc}")
    tag = root.tag.rsplit("}", 1)[-1].lower()

    def find_all(name):
        # Match by local name so any sitemap namespace works
        # (sitemaps.org, Google's 0.84 variant, or none).
        return [el for el in root.iter()
                if el.tag.rsplit("}", 1)[-1].lower() == name]

    if tag == "sitemapindex":
        children = [el.text.strip() for el in find_all("loc") if el.text]
        return {"type": "sitemap_index", "child_sitemaps": children,
                "url_count": 0, "sample_urls": [], "with_lastmod": 0}
    urls = [el.text.strip() for el in find_all("loc") if el.text]
    return {"type": "urlset", "child_sitemaps": [], "url_count": len(urls),
            "sample_urls": urls[:10],
            "with_lastmod": len(find_all("lastmod"))}


def robots_sitemap_test(url, user_agent="*", test_path="/"):
    url = normalize_url(url)
    origin = _origin(url)
    path = str(test_path or "/").strip()
    if path.startswith("http"):
        path = urllib.parse.urlparse(path).path or "/"
    if not path.startswith("/"):
        path = "/" + path
    robots_page = _exists(origin + "/robots.txt")
    robots = {"url": origin + "/robots.txt", "exists": False, "status": 0,
              "sitemaps_declared": [], "groups": [],
              "test": {"user_agent": user_agent or "*", "path": path,
                       "allowed": True, "matched_rule": ""}}
    declared = []
    if robots_page:
        robots["status"] = robots_page["status"]
        if robots_page["status"] == 200:
            parsed = parse_robots(robots_page["text"])
            declared = parsed["sitemaps"]
            robots.update({"exists": True, "groups": parsed["groups"],
                           "sitemaps_declared": declared,
                           "content": robots_page["text"][:4000]})
            verdict = robots_allowed(parsed, user_agent or "*", path)
            robots["test"].update(verdict)
    sitemap_url = declared[0] if declared else origin + "/sitemap.xml"
    sitemap = {"url": sitemap_url, "exists": False, "status": 0}
    sitemap_page = _exists(sitemap_url)
    if sitemap_page:
        sitemap["status"] = sitemap_page["status"]
        if sitemap_page["status"] == 200:
            sitemap["exists"] = True
            try:
                sitemap.update(_parse_sitemap(sitemap_page["text"]))
                sitemap["valid_xml"] = True
            except ValueError as exc:
                sitemap.update({"valid_xml": False, "error": str(exc),
                                "url_count": 0, "sample_urls": []})
    return {"site": origin, "robots": robots, "sitemap": sitemap}


# --------------------------------------------------------------------- DNS
DNS_TYPES = {"A": 1, "NS": 2, "CNAME": 5, "SOA": 6, "PTR": 12, "MX": 15,
             "TXT": 16, "AAAA": 28, "SRV": 33, "CAA": 257}
DNS_TYPE_NAMES = {v: k for k, v in DNS_TYPES.items()}


def _build_dns_query(name, qtype, query_id):
    packet = struct.pack(">HHHHHH", query_id, 0x0100, 1, 0, 0, 0)
    for label in name.rstrip(".").split("."):
        encoded = label.encode("idna")
        packet += bytes([len(encoded)]) + encoded
    return packet + b"\x00" + struct.pack(">HH", qtype, 1)


def _read_dns_name(data, offset):
    labels, jumped, next_offset, guard = [], False, offset, 0
    while guard < 64:
        guard += 1
        if offset >= len(data):
            break
        length = data[offset]
        if length == 0:
            offset += 1
            break
        if length & 0xC0 == 0xC0:
            if offset + 1 >= len(data):
                break
            pointer = struct.unpack(">H", data[offset:offset + 2])[0] & 0x3FFF
            if not jumped:
                next_offset = offset + 2
            jumped, offset = True, pointer
            continue
        offset += 1
        labels.append(data[offset:offset + length].decode("utf-8", "replace"))
        offset += length
    return ".".join(labels), (next_offset if jumped else offset)


def _format_rdata(data, rtype, offset, rdlength):
    end = offset + rdlength
    raw = data[offset:end]
    try:
        if rtype == 1 and rdlength == 4:
            return socket.inet_ntop(socket.AF_INET, raw)
        if rtype == 28 and rdlength == 16:
            return socket.inet_ntop(socket.AF_INET6, raw)
        if rtype in (2, 5, 12):
            return _read_dns_name(data, offset)[0]
        if rtype == 15:
            pref = struct.unpack(">H", raw[:2])[0]
            return f"{pref} {_read_dns_name(data, offset + 2)[0]}"
        if rtype == 16:
            parts, pos = [], offset
            while pos < end:
                size = data[pos]
                pos += 1
                parts.append(data[pos:pos + size].decode("utf-8", "replace"))
                pos += size
            return "".join(parts)
        if rtype == 6:
            mname, pos = _read_dns_name(data, offset)
            rname, pos = _read_dns_name(data, pos)
            serial = struct.unpack(">I", data[pos:pos + 4])[0]
            return f"{mname} {rname} serial {serial}"
        if rtype == 33:
            prio, weight, port = struct.unpack(">HHH", raw[:6])
            target = _read_dns_name(data, offset + 6)[0]
            return f"{prio} {weight} {port} {target}"
        if rtype == 257:
            flags, tag_len = raw[0], raw[1]
            tag = raw[2:2 + tag_len].decode("utf-8", "replace")
            value = raw[2 + tag_len:].decode("utf-8", "replace")
            return f'{flags} {tag} "{value}"'
    except Exception:
        pass
    return raw.hex()


def _parse_dns_response(data, query_id=None):
    if len(data) < 12:
        raise ValueError("Invalid DNS response.")
    rid, flags, qd, an, _ns, _ar = struct.unpack(">HHHHHH", data[:12])
    if query_id is not None and rid != query_id:
        raise ValueError("Mismatched DNS response.")
    rcode = flags & 0x000F
    offset = 12
    for _ in range(qd):
        _name, offset = _read_dns_name(data, offset)
        offset += 4
    records = []
    for _ in range(an):
        if offset >= len(data):
            break
        name, offset = _read_dns_name(data, offset)
        if offset + 10 > len(data):
            break
        rtype, _rclass, ttl, rdlength = struct.unpack(
            ">HHIH", data[offset:offset + 10])
        offset += 10
        records.append({
            "name": name, "type": DNS_TYPE_NAMES.get(rtype, str(rtype)),
            "ttl": ttl,
            "value": _format_rdata(data, rtype, offset, rdlength)})
        offset += rdlength
    return {"rcode": rcode, "records": records}


def _dns_query_udp(name, record_type, timeout=3):
    qtype = DNS_TYPES[record_type]
    query_id = random.randint(0, 65535)
    packet = _build_dns_query(name, qtype, query_id)
    last_error = None
    for server in ("1.1.1.1", "8.8.8.8"):
        try:
            with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as sock:
                sock.settimeout(timeout)
                sock.sendto(packet, (server, 53))
                data, _addr = sock.recvfrom(8192)
            return _parse_dns_response(data, query_id)["records"]
        except OSError as exc:
            last_error = exc
    raise ValueError(f"DNS query failed: {last_error}")


def _dns_query_doh(name, record_type, timeout=8):
    """DNS-over-HTTPS fallback for networks that block UDP port 53."""
    query = urllib.parse.urlencode({"name": name, "type": record_type})
    request = urllib.request.Request(
        f"https://cloudflare-dns.com/dns-query?{query}",
        headers={"Accept": "application/dns-json", "User-Agent": USER_AGENT})
    try:
        with urllib.request.urlopen(request, timeout=timeout) as response:
            payload = json.loads(response.read(262_144))
    except (urllib.error.URLError, OSError, ValueError) as exc:
        raise ValueError(f"DNS-over-HTTPS query failed: {exc}")
    records = []
    for answer in payload.get("Answer", []):
        value = str(answer.get("data", ""))
        if answer.get("type") == 16:
            value = value.strip('"').replace('" "', "")
        records.append({"name": str(answer.get("name", "")).rstrip("."),
                        "type": DNS_TYPE_NAMES.get(answer.get("type"), record_type),
                        "ttl": answer.get("TTL", 0), "value": value.rstrip(".")
                        if answer.get("type") in (2, 5, 12) else value})
    return records


def dns_lookup(domain, record_type="ALL"):
    host = _clean_domain(domain)
    # SRV/CAA lookups often need a prefixed name; allow _service._tcp.host
    if not re.match(r"^_?[a-z0-9\-]+(\._?[a-z0-9\-]+)*\.[a-z]{2,}$", host):
        raise ValueError("Enter a valid domain, e.g. example.com")
    wanted = str(record_type or "ALL").strip().upper() or "ALL"
    if wanted == "ALL":
        types = ["A", "AAAA", "MX", "TXT", "NS", "CNAME", "SOA", "CAA"]
    elif wanted in DNS_TYPES:
        types = [wanted]
    else:
        raise ValueError(f"Unsupported record type: {wanted}")
    records, method, errors = [], "udp", {}
    use_doh = False
    for rtype in types:
        try:
            if use_doh:
                found = _dns_query_doh(host, rtype)
            else:
                try:
                    found = _dns_query_udp(host, rtype)
                except ValueError:
                    use_doh, method = True, "dns-over-https"
                    found = _dns_query_doh(host, rtype)
            # A CNAME answer can appear for other types; keep everything.
            records.extend(found)
        except ValueError as exc:
            errors[rtype] = str(exc)
    if not records and errors and len(errors) == len(types):
        raise ValueError("DNS lookup failed — check the domain and connection.")
    seen, unique = set(), []
    for record in records:
        key = (record["type"], record["name"].lower(), record["value"])
        if key not in seen:
            seen.add(key)
            unique.append(record)
    unique.sort(key=lambda r: (r["type"], r["value"]))
    ips = [r["value"] for r in unique if r["type"] in ("A", "AAAA")]
    cnames = [r["value"] for r in unique if r["type"] == "CNAME"]
    grouped = {}
    for record in unique:
        grouped.setdefault(record["type"], []).append(record)
    return {"domain": host, "method": method, "records": unique,
            "records_by_type": grouped, "record_count": len(unique),
            "ip_addresses": ips,
            "canonical_name": cnames[0] if cnames else host,
            "note": "Live records via " + ("DNS-over-HTTPS (Cloudflare)."
                                           if method != "udp" else
                                           "public resolvers 1.1.1.1 / 8.8.8.8.")}
