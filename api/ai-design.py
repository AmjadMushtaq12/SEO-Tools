import json, os, time, urllib.request, urllib.error
from http.server import BaseHTTPRequestHandler

# Simple in-memory rate limit per IP (best effort on serverless)
HITS = {}
LIMIT, WINDOW = 10, 60

class handler(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def _send(self, code, obj):
        body = json.dumps(obj).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_POST(self):
        ip = (self.headers.get("x-forwarded-for") or "unknown").split(",")[0].strip()
        now = time.time()
        hits = [t for t in HITS.get(ip, []) if now - t < WINDOW]
        if len(hits) >= LIMIT:
            return self._send(429, {"error": "Too many AI requests. Please wait a minute and try again."})
        hits.append(now); HITS[ip] = hits

        key = os.environ.get("GEMINI_API_KEY", "").strip()
        if not key:
            return self._send(503, {"error": "AI is not configured yet. You can still design manually below."})
        try:
            length = min(int(self.headers.get("Content-Length") or 0), 4000)
            data = json.loads(self.rfile.read(length) or b"{}")
        except Exception:
            return self._send(400, {"error": "Invalid request."})
        topic = str(data.get("topic", "")).strip()[:200]
        tool = str(data.get("tool", "social media design")).strip()[:80]
        if len(topic) < 3:
            return self._send(400, {"error": "Please describe your design topic first."})

        prompt = (
            f"You are a social media designer. Create text for a {tool} about: {topic}. "
            "Reply ONLY with JSON, no markdown: "
            '{"headline": "short catchy headline max 6 words", '
            '"subtext": "short supporting line max 10 words", '
            '"style": one of ["Ocean","Sunset","Forest","Royal","Rose","Midnight","Gold","Mono"], '
            '"pattern": one of ["Circles","Diagonal","Grid","None"]}'
        )
        payload = json.dumps({
            "contents": [{"parts": [{"text": prompt}]}],
            "generationConfig": {"temperature": 0.9, "maxOutputTokens": 200,
                                 "responseMimeType": "application/json"},
        }).encode()
        model = os.environ.get("GEMINI_MODEL", "gemini-2.5-flash")
        url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
        req = urllib.request.Request(url, data=payload, headers={
            "Content-Type": "application/json", "x-goog-api-key": key})
        try:
            with urllib.request.urlopen(req, timeout=30) as resp:
                result = json.loads(resp.read())
            text = result["candidates"][0]["content"]["parts"][0]["text"]
            design = json.loads(text)
        except urllib.error.HTTPError as e:
            if e.code == 429:
                return self._send(429, {"error": "AI free limit reached for now. Try again later, or design manually below."})
            return self._send(502, {"error": "AI could not generate right now. Please try again."})
        except Exception:
            return self._send(502, {"error": "AI could not generate right now. Please try again."})

        styles = ["Ocean","Sunset","Forest","Royal","Rose","Midnight","Gold","Mono"]
        patterns = ["Circles","Diagonal","Grid","None"]
        return self._send(200, {
            "headline": str(design.get("headline", ""))[:80],
            "subtext": str(design.get("subtext", ""))[:120],
            "style": design.get("style") if design.get("style") in styles else "Ocean",
            "pattern": design.get("pattern") if design.get("pattern") in patterns else "Circles",
        })
