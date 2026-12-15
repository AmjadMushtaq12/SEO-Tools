"""Integration tests: boot the real server on an ephemeral port.

Run:  python3 -m unittest discover tests -v
"""
import json
import os
import sys
import threading
import unittest
import urllib.error
import urllib.request
from http.server import ThreadingHTTPServer

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
import server  # noqa: E402


class TestApi(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.httpd = ThreadingHTTPServer(("127.0.0.1", 0), server.Handler)
        cls.port = cls.httpd.server_address[1]
        cls.thread = threading.Thread(target=cls.httpd.serve_forever,
                                      daemon=True)
        cls.thread.start()

    @classmethod
    def tearDownClass(cls):
        cls.httpd.shutdown()
        cls.httpd.server_close()

    def request(self, path, payload=None, method=None):
        url = f"http://127.0.0.1:{self.port}{path}"
        data = None
        headers = {}
        if payload is not None:
            data = json.dumps(payload).encode()
            headers["Content-Type"] = "application/json"
            method = method or "POST"
        req = urllib.request.Request(url, data=data, headers=headers,
                                     method=method or "GET")
        try:
            with urllib.request.urlopen(req, timeout=10) as response:
                return response.status, response.headers, response.read()
        except urllib.error.HTTPError as exc:
            return exc.code, exc.headers, exc.read()

    def test_health_and_tools_list(self):
        status, _headers, body = self.request("/api/health")
        self.assertEqual(status, 200)
        health = json.loads(body)
        self.assertTrue(health["ok"])
        self.assertEqual(health["tools"], 26)
        status, _h, body = self.request("/api/tools")
        endpoints = json.loads(body)["endpoints"]
        self.assertIn("/api/website-audit", endpoints)
        self.assertIn("/api/dns-lookup", endpoints)
        self.assertGreaterEqual(len(endpoints), 24)

    def test_homepage_and_static_assets(self):
        status, headers, body = self.request("/")
        self.assertEqual(status, 200)
        self.assertIn(b"26 Free SEO Tools", body)
        self.assertEqual(headers.get("X-Content-Type-Options"), "nosniff")
        for asset in ("/app.js", "/styles.css", "/favicon.svg",
                      "/manifest.webmanifest", "/robots.txt", "/sw.js"):
            status, _h, _b = self.request(asset)
            self.assertEqual(status, 200, asset)

    def test_404_and_path_traversal(self):
        status, _h, _b = self.request("/no-such-page")
        self.assertEqual(status, 404)
        status, _h, body = self.request("/../server.py")
        self.assertEqual(status, 404)
        self.assertNotIn(b"ThreadingHTTPServer", body)

    def test_text_tool_endpoints(self):
        status, _h, body = self.request(
            "/api/word-counter", {"text": "Hello world. SEO tools rock."})
        self.assertEqual(status, 200)
        self.assertEqual(json.loads(body)["words"], 5)
        status, _h, body = self.request(
            "/api/slug-generator", {"title": "Best SEO Tips!"})
        self.assertEqual(json.loads(body)["slug"], "best-seo-tips")
        status, _h, body = self.request(
            "/api/sitemap-generator",
            {"urls": "example.com/\nexample.com/about"})
        self.assertEqual(json.loads(body)["url_count"], 2)

    def test_error_handling(self):
        status, _h, body = self.request("/api/keyword-density",
                                        {"text": "x", "keyword": ""})
        self.assertEqual(status, 400)
        self.assertIn("error", json.loads(body))
        status, _h, _b = self.request("/api/unknown-tool", {})
        self.assertEqual(status, 404)
        status, _h, _b = self.request("/api/word-counter", method="GET")
        self.assertEqual(status, 405)

    def test_client_ip_behind_platform_proxy(self):
        # Render/Railway proxy: real visitor is first X-Forwarded-For entry.
        self.assertEqual(
            server.client_ip("10.0.0.1", "203.0.113.7, 10.0.0.1", True),
            "203.0.113.7")
        # Not trusted (direct/local): header ignored, peer IP used.
        self.assertEqual(
            server.client_ip("127.0.0.1", "203.0.113.7", False),
            "127.0.0.1")
        # Garbage header falls back to peer IP.
        self.assertEqual(
            server.client_ip("10.0.0.1", "not-an-ip", True), "10.0.0.1")
        self.assertEqual(server.client_ip("10.0.0.1", None, True), "10.0.0.1")

    def test_deploy_configs_present(self):
        root = os.path.join(os.path.dirname(__file__), "..")
        for name in ("render.yaml", "railway.toml", "Procfile",
                     "requirements.txt", ".python-version", "Dockerfile"):
            self.assertTrue(os.path.isfile(os.path.join(root, name)), name)
        with open(os.path.join(root, "railway.toml")) as fh:
            self.assertIn('startCommand = "python3 server.py"', fh.read())
        with open(os.path.join(root, "render.yaml")) as fh:
            render = fh.read()
        self.assertIn("healthCheckPath: /api/health", render)
        self.assertIn('startCommand: "python3 server.py"', render)

    def test_ssrf_blocked_over_api(self):
        status, _h, body = self.request(
            "/api/meta-analyzer", {"url": "http://127.0.0.1/admin"})
        self.assertEqual(status, 400)
        self.assertIn("Private", json.loads(body)["error"])


if __name__ == "__main__":
    unittest.main()
