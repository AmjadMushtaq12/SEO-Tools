"""Vercel function for /api/broken-link-checker — reuses server.py handler."""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from server import Handler  # noqa: E402


class handler(Handler):
    def _fix_path(self):
        self.path = "/api/broken-link-checker"

    def do_GET(self):
        self._fix_path()
        super().do_GET()

    def do_HEAD(self):
        self._fix_path()
        super().do_HEAD()

    def do_POST(self):
        self._fix_path()
        super().do_POST()

    def do_OPTIONS(self):
        self._fix_path()
        super().do_OPTIONS()
