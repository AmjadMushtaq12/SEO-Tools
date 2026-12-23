"use strict";
/* Frontend registry tests. Run:  node tests/test_frontend.js */
const assert = require("assert");
const {TOOLS, makeSlug, normUrl} = require("../frontend/app.js");

assert.strictEqual(TOOLS.length, 210, "expected 210 registered tools");
assert.strictEqual(TOOLS.filter(t => !t.hidden).length, 209, "expected 209 visible tools");
assert.ok(TOOLS.find(t => t.id === "keyword-metrics-checker").hidden, "keyword volume must stay hidden until real data");
const ids = TOOLS.map(t => t.id);
assert.strictEqual(new Set(ids).size, ids.length, "tool ids must be unique");

for (const tool of TOOLS) {
  assert.ok(tool.name && tool.desc && tool.cat && tool.icon,
    `${tool.id} is missing name/desc/cat/icon`);
  assert.ok(Array.isArray(tool.fields),
    `${tool.id} has no fields array`);
  assert.strictEqual(typeof tool.run, "function", `${tool.id} has no run()`);
  const fieldKeys = tool.fields.map(f => f.k);
  assert.strictEqual(new Set(fieldKeys).size, fieldKeys.length,
    `${tool.id} has duplicate field keys`);
  if (tool.sample) {
    for (const key of Object.keys(tool.sample)) {
      assert.ok(fieldKeys.includes(key),
        `${tool.id} sample uses unknown field ${key}`);
    }
  }
}

assert.strictEqual(makeSlug("10 Best SEO Tips!"), "10-best-seo-tips");
assert.strictEqual(normUrl("example.com/page").href,
  "https://example.com/page");
assert.throws(() => normUrl(""), /Enter a URL/);

/* Browser-side generators must actually produce output. */
(async () => {
  const byId = id => TOOLS.find(t => t.id === id);
  const meta = await byId("meta-generator").run(
    {title: "A Title", description: "d".repeat(140), keywords: "",
     author: "", robots: "index, follow", url: "example.com"});
  assert.ok(meta.text.includes("<title>A Title</title>"));
  const sitemap = await byId("sitemap").run(
    {urls: "example.com/\nexample.com/about", freq: "weekly",
     priority: "0.8"});
  assert.ok(sitemap.text.includes("<loc>https://example.com/</loc>"));
  assert.strictEqual(sitemap.download.name, "sitemap.xml");
  const robots = await byId("robots").run(
    {agent: "*", allow: "", disallow: "/admin/", delay: "", sitemap: ""});
  assert.ok(robots.text.includes("Disallow: /admin/"));
  const schema = await byId("schema").run(
    {type: "FAQPage", faq: "What is SEO? | Search optimisation"});
  assert.ok(schema.text.includes('"@type": "FAQPage"'));
  console.log(`frontend tests passed (${TOOLS.length} tools)`);
})().catch(error => { console.error(error); process.exit(1); });
