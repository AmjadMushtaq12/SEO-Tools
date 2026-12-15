"""Vercel serverless entry point.

Reuses the exact same request handler as server.py so every tool and
API endpoint behaves identically on Vercel's free Hobby plan.

Vercel rewrites every URL to this function, which would hide the
original path from the handler, so vercel.json passes it explicitly
as the __path query parameter and we restore it here.
"""
import os
import sys
from urllib.parse import parse_qs, urlparse

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from server import Handler  # noqa: E402


class handler(Handler):
    def parse_request(self):
        ok = super().parse_request()
        if ok:
            parsed = urlparse(self.path)
            original = parse_qs(parsed.query).get("__path", [None])[0]
            if original:
                if not original.startswith("/"):
                    original = "/" + original
                self.path = original
        return ok
