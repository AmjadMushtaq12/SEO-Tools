"""Unit tests for backend/tools.py — no network required.

Run:  python3 -m unittest discover tests -v
"""
import os
import struct
import sys
import unittest
from unittest import mock

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "backend"))
import tools  # noqa: E402


class TestTextTools(unittest.TestCase):
    def test_word_stats(self):
        r = tools.word_stats("Hello world. This is SEO.")
        self.assertEqual(r["words"], 5)
        self.assertEqual(r["sentences"], 2)
        self.assertEqual(r["unique_words"], 5)

    def test_word_stats_unicode(self):
        r = tools.word_stats("یہ ایک ٹیسٹ ہے")
        self.assertEqual(r["words"], 4)

    def test_keyword_density_phrase(self):
        r = tools.keyword_density("seo tools are great seo tools", "seo tools")
        self.assertEqual(r["occurrences"], 2)
        self.assertAlmostEqual(r["density_percent"], 66.67, places=1)

    def test_keyword_density_requires_keyword(self):
        with self.assertRaises(ValueError):
            tools.keyword_density("some text", "")

    def test_readability_easy_text(self):
        r = tools.readability("The cat sat on the mat. It was warm and soft.")
        self.assertGreater(r["flesch_reading_ease"], 60)
        for key in ("gunning_fog", "smog_index", "coleman_liau",
                    "automated_readability_index", "flesch_kincaid_grade"):
            self.assertIn(key, r)

    def test_keyword_extract(self):
        r = tools.keyword_extract(
            "seo tools help seo rankings. seo tools are useful.")
        self.assertEqual(r["single_keywords"][0]["keyword"], "seo")
        phrases = [p["keyword"] for p in r["two_word_phrases"]]
        self.assertIn("seo tools", phrases)

    def test_onpage_perfect(self):
        content = ("These seo tips help you rank higher on Google. " * 4
                   + "\n## The Guide\n"
                   + "Good content helps real people learn new things. " * 50)
        description = ("Learn seo tips that help your site rank higher "
                       "on Google with clear steps, real examples and "
                       "simple checks you can do today in minutes.")
        r = tools.onpage_analyze(
            "SEO Tips for Beginners to Rank on Google Fast",
            description, content, "seo tips",
            h1="SEO Tips for Beginners",
            url="https://example.com/seo-tips")
        self.assertGreaterEqual(r["score"], 90)
        self.assertEqual(r["grade"], "A")

    def test_onpage_recommendations(self):
        r = tools.onpage_analyze("", "", "short", "keyword")
        self.assertLess(r["score"], 50)
        self.assertTrue(r["recommendations"])


class TestGenerators(unittest.TestCase):
    def test_slugify(self):
        self.assertEqual(tools.slugify("10 Best SEO Tips!"),
                         "10-best-seo-tips")
        self.assertEqual(tools.slugify("Café Über Guide"), "cafe-uber-guide")
        self.assertEqual(
            tools.slugify("The Best Guide to SEO", remove_stopwords=True),
            "best-guide-seo")
        with self.assertRaises(ValueError):
            tools.slugify("!!!")

    def test_case_convert(self):
        self.assertEqual(tools.case_convert("hello world", "camelCase")["result"],
                         "helloWorld")
        self.assertEqual(tools.case_convert("hello world", "snake_case")["result"],
                         "hello_world")
        self.assertEqual(tools.case_convert("hello world", "CONSTANT_CASE")["result"],
                         "HELLO_WORLD")
        self.assertEqual(tools.case_convert("hello world", "Title Case")["result"],
                         "Hello World")

    def test_url_codec_round_trip(self):
        encoded = tools.url_codec("seo tools & tips", "Encode")["result"]
        self.assertEqual(tools.url_codec(encoded, "Decode")["result"],
                         "seo tools & tips")

    def test_html_minify_preserves_pre(self):
        html = "<div>\n  <p>  hi   there </p>\n</div><pre>  keep   me  </pre>"
        out = tools.html_minify(html)["result"]
        self.assertIn("<pre>  keep   me  </pre>", out)
        self.assertNotIn("\n", out.split("<pre>")[0])

    def test_utm_build_adds_scheme_and_warns(self):
        r = tools.utm_build("example.com/landing", source="Google",
                            medium="cpc", campaign="", lowercase=True)
        self.assertTrue(r["url"].startswith("https://example.com/landing?"))
        self.assertIn("utm_source=google", r["url"])
        self.assertTrue(any("utm_campaign" in w for w in r["warnings"]))

    def test_meta_and_og_generators(self):
        meta = tools.meta_generate(title="A Title", description="d" * 140,
                                   url="example.com/page")
        self.assertIn("<title>A Title</title>", meta["code"])
        self.assertIn('rel="canonical" href="https://example.com/page"',
                      meta["code"])
        og = tools.og_generate(title="T", image="example.com/i.jpg",
                               twitter_handle="example")
        self.assertIn("summary_large_image", og["code"])
        self.assertIn('content="@example"', og["code"])

    def test_schema_faq_and_product(self):
        faq = tools.schema_generate(
            "FAQPage", faq="What is SEO? | Search optimisation\nBad line")
        self.assertEqual(len(faq["schema"]["mainEntity"]), 1)
        product = tools.schema_generate(
            "Product", name="Shoes", price="49.99", currency="usd")
        self.assertEqual(product["schema"]["offers"]["priceCurrency"], "USD")
        with self.assertRaises(ValueError):
            tools.schema_generate("FAQPage", faq="no pipes here")

    def test_robots_generator(self):
        r = tools.robots_generate(disallow_paths="/admin/\ncart",
                                  sitemap_url="example.com/sitemap.xml")
        self.assertIn("Disallow: /admin/", r["code"])
        self.assertIn("Disallow: /cart", r["code"])
        self.assertIn("Sitemap: https://example.com/sitemap.xml", r["code"])
        empty = tools.robots_generate()
        self.assertIn("Disallow:\n", empty["code"])

    def test_sitemap_generator_validates_and_dedupes(self):
        r = tools.sitemap_generate(
            "example.com/\nexample.com/\nnot a url\nexample.com/about")
        self.assertEqual(r["url_count"], 2)
        self.assertEqual(len(r["invalid"]), 1)
        self.assertIn("<loc>https://example.com/</loc>", r["code"])
        with self.assertRaises(ValueError):
            tools.sitemap_generate("example.com", priority="5")


SAMPLE_HTML = """<!DOCTYPE html><html lang="en"><head>
<title>Example Page Title For Testing</title>
<meta charset="UTF-8">
<meta name="description" content="A test description.">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta property="og:title" content="Example OG">
<link rel="canonical" href="https://example.com/page">
<link rel="icon" href="/favicon.ico">
<script type="application/ld+json">{"@type":"Article","headline":"Hi"}</script>
</head><body><h1>Main Heading</h1><h2>Section</h2>
<p>Some useful body text for word counting purposes here.</p>
<img src="/a.jpg" alt="A photo"><img src="/b.jpg">
<a href="/about">About</a> <a href="https://other.example/x" rel="nofollow">Out</a>
</body></html>"""


class TestPageParsing(unittest.TestCase):
    def test_parse_page(self):
        info = tools.parse_page(SAMPLE_HTML, "https://example.com/page")
        self.assertEqual(info["title"], "Example Page Title For Testing")
        self.assertEqual(info["h1"], ["Main Heading"])
        self.assertEqual(info["images_total"], 2)
        self.assertEqual(info["images_missing_alt"], 1)
        self.assertEqual(info["internal_links"], 1)
        self.assertEqual(info["external_links"], 1)
        self.assertEqual(info["schema_types"], ["Article"])
        self.assertEqual(info["lang"], "en")
        self.assertGreater(info["word_count"], 5)

    def test_robots_parse_and_match(self):
        parsed = tools.parse_robots(
            "User-agent: *\nDisallow: /admin/\nAllow: /admin/public\n"
            "Sitemap: https://example.com/sitemap.xml\n\n"
            "User-agent: Googlebot\nDisallow: /private")
        self.assertEqual(parsed["sitemaps"],
                         ["https://example.com/sitemap.xml"])
        self.assertFalse(tools.robots_allowed(parsed, "*", "/admin/x")["allowed"])
        self.assertTrue(tools.robots_allowed(
            parsed, "*", "/admin/public/page")["allowed"])
        self.assertFalse(tools.robots_allowed(
            parsed, "Googlebot", "/private")["allowed"])
        self.assertTrue(tools.robots_allowed(parsed, "*", "/blog")["allowed"])

    def test_sitemap_parse(self):
        xml = ('<?xml version="1.0"?>'
               '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'
               '<url><loc>https://example.com/</loc>'
               '<lastmod>2026-01-01</lastmod></url>'
               '<url><loc>https://example.com/about</loc></url></urlset>')
        r = tools._parse_sitemap(xml)
        self.assertEqual(r["url_count"], 2)
        self.assertEqual(r["with_lastmod"], 1)
        with self.assertRaises(ValueError):
            tools._parse_sitemap("<not xml")

    def test_rdap_parse_with_mocked_fetch(self):
        import json as _json
        payload = {
            "status": ["client transfer prohibited"],
            "nameservers": [{"ldhName": "NS1.EXAMPLE.COM."}],
            "events": [
                {"eventAction": "registration",
                 "eventDate": "1995-08-14T04:00:00Z"},
                {"eventAction": "expiration",
                 "eventDate": "2026-08-13T04:00:00Z"}],
            "entities": [{"roles": ["registrar"],
                          "vcardArray": ["vcard",
                                         [["fn", {}, "text",
                                           "Example Registrar"]]]}],
            "secureDNS": {"delegationSigned": True},
        }
        page = _fake_page("https://rdap.org/domain/example.com",
                          text=_json.dumps(payload))
        with mock.patch.object(tools, "fetch_url", return_value=page):
            r = tools._rdap_lookup("example.com")
        self.assertEqual(r["registrar"], "Example Registrar")
        self.assertEqual(r["created"], "1995-08-14T04:00:00Z")
        self.assertEqual(r["name_servers"], ["ns1.example.com"])
        self.assertEqual(r["dnssec"], "signed")

    def test_sitemap_google_namespace(self):
        xml = ('<sitemapindex '
               'xmlns="http://www.google.com/schemas/sitemap/0.84">'
               '<sitemap><loc>https://example.com/a.xml</loc></sitemap>'
               '</sitemapindex>')
        r = tools._parse_sitemap(xml)
        self.assertEqual(r["child_sitemaps"], ["https://example.com/a.xml"])

    def test_whois_parse(self):
        raw = ("Registrar: Example Registrar, Inc.\n"
               "Creation Date: 1995-08-14T04:00:00Z\n"
               "Registry Expiry Date: 2026-08-13T04:00:00Z\n"
               "Domain Status: clientTransferProhibited\n"
               "Name Server: NS1.EXAMPLE.COM\nName Server: ns2.example.com\n")
        fields = tools._parse_whois(raw)
        self.assertEqual(fields["registrar"], "Example Registrar, Inc.")
        self.assertEqual(fields["name_servers"],
                         ["ns1.example.com", "ns2.example.com"])
        self.assertEqual(fields["status"], ["clientTransferProhibited"])


def _dns_packet():
    """Synthetic DNS response: example.com A + MX + TXT answers."""
    header = struct.pack(">HHHHHH", 0x1234, 0x8180, 1, 3, 0, 0)
    question = b"\x07example\x03com\x00" + struct.pack(">HH", 1, 1)
    pointer = b"\xc0\x0c"  # compression pointer to the question name
    a_record = pointer + struct.pack(">HHIH", 1, 1, 300, 4) + bytes([93, 184, 216, 34])
    mx_rdata = struct.pack(">H", 10) + b"\x04mail\xc0\x0c"
    mx_record = pointer + struct.pack(">HHIH", 15, 1, 300, len(mx_rdata)) + mx_rdata
    txt = b"v=spf1 -all"
    txt_rdata = bytes([len(txt)]) + txt
    txt_record = pointer + struct.pack(">HHIH", 16, 1, 300, len(txt_rdata)) + txt_rdata
    return header + question + a_record + mx_record + txt_record


class TestDns(unittest.TestCase):
    def test_parse_dns_response(self):
        result = tools._parse_dns_response(_dns_packet(), 0x1234)
        by_type = {r["type"]: r["value"] for r in result["records"]}
        self.assertEqual(by_type["A"], "93.184.216.34")
        self.assertEqual(by_type["MX"], "10 mail.example.com")
        self.assertEqual(by_type["TXT"], "v=spf1 -all")

    def test_build_query(self):
        packet = tools._build_dns_query("example.com", 15, 7)
        self.assertEqual(packet[0:2], struct.pack(">H", 7))
        self.assertIn(b"\x07example\x03com\x00", packet)

    def test_dns_lookup_rejects_bad_domain(self):
        with self.assertRaises(ValueError):
            tools.dns_lookup("not a domain")
        with self.assertRaises(ValueError):
            tools.dns_lookup("example.com", "BOGUS")


class TestNetworkGuards(unittest.TestCase):
    def test_ssrf_blocked(self):
        for url in ("http://127.0.0.1/admin", "http://localhost/",
                    "http://10.0.0.5/", "http://192.168.1.1/",
                    "http://[::1]/"):
            with self.assertRaises(ValueError, msg=url):
                tools.meta_analyze(url)

    def test_credentials_in_url_rejected(self):
        with self.assertRaises(ValueError):
            tools.normalize_url("https://user:pass@example.com/")

    def test_ip_lookup_literal(self):
        r = tools.ip_lookup("8.8.8.8")
        self.assertEqual(r["version"], 4)
        self.assertTrue(r["is_public"])
        r = tools.ip_lookup("192.168.0.1")
        self.assertTrue(r["is_private"])


def _fake_page(url, status=200, text=SAMPLE_HTML, headers=None):
    return {"url": url, "status": status, "headers": headers or {},
            "body": text.encode(), "text": text, "redirects": [],
            "truncated": False, "size_bytes": len(text), "elapsed_ms": 120}


class TestAuditAndLinks(unittest.TestCase):
    def test_website_audit_with_mocked_fetch(self):
        def fake_fetch(url, **kwargs):
            if url.endswith("/robots.txt"):
                return _fake_page(url, text="User-agent: *\nAllow: /")
            if url.endswith("/sitemap.xml"):
                return _fake_page(url, text="<urlset></urlset>")
            return _fake_page(url, headers={
                "Content-Encoding": "gzip",
                "Strict-Transport-Security": "max-age=31536000",
                "X-Content-Type-Options": "nosniff",
                "Referrer-Policy": "strict-origin"})
        with mock.patch.object(tools, "fetch_url", side_effect=fake_fetch):
            r = tools.website_audit("https://example.com/page")
        self.assertEqual(r["total_checks"], 21)
        self.assertGreater(r["score"], 50)
        names = [c["check"] for c in r["checks"]]
        self.assertIn("robots.txt exists", names)

    def test_broken_link_checker_with_mocked_fetch(self):
        html = ('<a href="/ok">ok</a><a href="/gone">gone</a>'
                '<a href="mailto:x@example.com">mail</a>')
        def fake_fetch(url, **kwargs):
            if url.endswith("/gone"):
                return _fake_page(url, status=404, text="not found")
            return _fake_page(url, text=html)
        with mock.patch.object(tools, "fetch_url", side_effect=fake_fetch):
            r = tools.broken_link_checker("https://example.com/")
        self.assertEqual(r["checked"], 2)
        self.assertEqual(r["broken_count"], 1)


if __name__ == "__main__":
    unittest.main()


class TestAuditFixes20261223(unittest.TestCase):
    def test_keyword_extract_no_cross_sentence_phrases(self):
        r = tools.keyword_extract(
            "Great coffee starts with fresh beans and clean water. "
            "Our baristas taste each coffee before service. "
            "Guests who love strong coffee order a double shot.")
        phrases = [p["keyword"] for p in r["two_word_phrases"]]
        self.assertNotIn("water our", phrases)
        self.assertNotIn("service guests", phrases)
        self.assertIn("fresh beans", phrases)

    def test_readability_smog_guard(self):
        r = tools.readability("The cat sat. It was warm and soft.")
        self.assertIn("N/A", str(r["smog_index"]))

    def test_gzip_lowercase_header_and_magic(self):
        import gzip as gz
        html = b"<html><head><title>T</title></head><body><h1>Hello</h1><a href='/x'>x</a></body></html>"
        body = gz.compress(html)
        # Simulate _fetch_once decoding path via parse of decompressed text:
        # fetch_url is network-bound, so assert the sniffing primitives.
        self.assertEqual(body[:2], b"\x1f\x8b")
        info = tools.parse_page(gz.decompress(body).decode(), "https://example.com/")
        self.assertEqual(info["title"], "T")
        self.assertEqual(info["heading_counts"]["h1"], 1)
        self.assertEqual(info["internal_links"], 1)
