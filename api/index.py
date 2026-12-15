"""Vercel serverless entry point.

Reuses the exact same request handler as server.py so every tool and
API endpoint behaves identically on Vercel's free Hobby plan.
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from server import Handler  # noqa: E402


class handler(Handler):
    pass
