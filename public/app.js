"use strict";
/* SEO Tools frontend v7.9.1 — 209 visible tools.
   Analysis/network tools call the Python backend API; generators and the
   image compressor run instantly in the browser. */
const esc = s => String(s ?? "").replace(/[&<>"']/g,
  c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c]));

async function api(path, data) {
  let response;
  try {
    response = await fetch(path, {method: "POST",
      headers: {"Content-Type": "application/json"},
      body: JSON.stringify(data)});
  } catch (e) {
    throw new Error("Cannot reach the backend. Is the server running? " +
      "Start it with run.bat (Windows) or ./run.sh (Mac/Linux).");
  }
  const json = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(json.error || `Server error (${response.status}).`);
  return json;
}

const pre = t => `<pre>${esc(t)}</pre>`;
const warningsHtml = list => (list && list.length)
  ? `<div class="warn">⚠️ ${list.map(esc).join("<br>⚠️ ")}</div>` : "";
const stats = obj => `<div class="stats">${Object.entries(obj)
  .filter(([, v]) => ["string", "number", "boolean"].includes(typeof v))
  .map(([k, v]) => `<div class="stat"><b>${esc(v)}</b><span>${
    esc(k.replaceAll("_", " "))}</span></div>`).join("")}</div>`;
const table = (rows, heads) => rows.length
  ? `<table><tr>${heads.map(h => `<th>${esc(h)}</th>`).join("")}</tr>${
      rows.map(r => `<tr>${r.map(c => `<td>${c}</td>`).join("")}</tr>`).join("")}</table>`
  : "<p class=\"muted\">No results.</p>";
const kv = obj => table(Object.entries(obj)
  .filter(([, v]) => v !== "" && v !== null && v !== undefined &&
    !(Array.isArray(v) && !v.length) &&
    !(typeof v === "object" && !Array.isArray(v) && !Object.keys(v).length))
  .map(([k, v]) => [esc(k.replaceAll("_", " ")),
    esc(Array.isArray(v) ? v.join(", ")
      : typeof v === "object" ? JSON.stringify(v) : v)]), ["Item", "Value"]);
const checksHtml = r => {
  const cls = r.score >= 75 ? "" : r.score >= 50 ? "mid" : "bad";
  const rows = r.checks.map(c => [esc(c.check),
    c.passed ? '<span class="pass">✓ Pass</span>' : '<span class="fail">✗ Fix</span>',
    esc(c.detail)]);
  return `<div class="scorebox"><div class="score ${cls}">${r.score}<small>/100</small></div>
    <div><b>Grade ${esc(r.grade || "")}</b><br><span class="muted">
    ${r.passed} of ${r.total_checks} checks passed</span></div></div>`
    + table(rows, ["Check", "Result", "Detail"])
    + (r.recommendations && r.recommendations.length
      ? `<h3>How to improve</h3><ul>${r.recommendations.map(x =>
          `<li>${esc(x)}</li>`).join("")}</ul>` : "");
};
const jsonResult = (r, html) => ({html, text: JSON.stringify(r, null, 2), raw: r});
const codeResult = (code, warnings, download) => ({
  html: warningsHtml(warnings) + pre(code), text: code,
  raw: {code, warnings: warnings || []}, download});

/* Field helpers */
const T = (k, label, ph = "", extra = {}) => ({k, label, type: "text", ph, ...extra});
const TA = (k, label, ph = "", extra = {}) => ({k, label, type: "textarea", ph, ...extra});
const SEL = (k, label, options, extra = {}) => ({k, label, type: "select", options, ...extra});
const S = (k, label, options) => ({k, label, type: "select", options});
const mdHtml = text => {
  const inline = t => {
    const codes = [];
    return esc(t)
      .replace(/`([^`]+)`/g, (m, c) => "\u0001" + (codes.push(c) - 1) + "\u0001")
      .replace(/\$\\rightarrow\$/g, "→").replace(/\\rightarrow/g, "→")
      .replace(/!\[([^\]]*)\]\((https?:[^)\s]+)\)/g,
        '<img src="$2" alt="$1" loading="lazy" style="max-width:100%">')
      .replace(/\*\*\*([^*]+)\*\*\*/g, "<strong><em>$1</em></strong>")
      .replace(/___([^_]+)___/g, "<strong><em>$1</em></strong>")
      .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
      .replace(/__([^_]+)__/g, "<strong>$1</strong>")
      .replace(/~~([^~]+)~~/g, "<del>$1</del>")
      .replace(/(^|[^*])\*([^*\n]+)\*/g, "$1<em>$2</em>")
      .replace(/(^|[^_\w])_([^_\n]+)_/g, "$1<em>$2</em>")
      .replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>')
      .replace(/\u0001(\d+)\u0001/g, (m, i) => "<code>" + codes[+i] + "</code>");
  };
  const out = []; let list = null, fence = null, table = null;
  const closeList = () => { if (list) { out.push("</" + list + ">"); list = null; } };
  const flushTable = () => {
    if (!table) return;
    const rows = table.filter(r => !/^[\s|:-]+$/.test(r));
    if (rows.length) {
      const cells = r => r.replace(/^\||\|$/g, "").split("|").map(c => inline(c.trim()));
      out.push("<table><thead><tr>" + cells(rows[0]).map(c => "<th>" + c + "</th>").join("") +
        "</tr></thead><tbody>" + rows.slice(1).map(r =>
          "<tr>" + cells(r).map(c => "<td>" + c + "</td>").join("") + "</tr>").join("") +
        "</tbody></table>");
    }
    table = null;
  };
  String(text || "").split(/\n/).forEach(raw => {
    const line = raw.trim();
    if (fence !== null) {
      if (/^```/.test(line)) { out.push("<pre>" + esc(fence.join("\n")) + "</pre>"); fence = null; }
      else fence.push(raw);
      return;
    }
    if (/^```/.test(line)) { closeList(); flushTable(); fence = []; return; }
    if (/^\|.*\|$/.test(line)) { closeList(); (table = table || []).push(line); return; }
    flushTable();
    const h = line.match(/^(#{1,6})\s+(.*?)\s*#*\s*$/);
    const ul = line.match(/^[-*•]\s+(?:\[[ xX]\]\s+)?(.*)/);
    const ol = line.match(/^\d+[.)]\s+(.*)/);
    const quote = line.match(/^>\s?(.*)/);
    if (/^([-*_])(?:\s*\1){2,}$/.test(line) || /^={3,}$/.test(line)) {
      closeList(); out.push("<hr>");
    } else if (h) { closeList(); const n = Math.min(4, h[1].length + 1);
      out.push(`<h${n}>${inline(h[2])}</h${n}>`); }
    else if (quote) { closeList();
      out.push("<blockquote>" + inline(quote[1]) + "</blockquote>"); }
    else if (ul || ol) { const tag = ul ? "ul" : "ol";
      if (list !== tag) { closeList(); out.push("<" + tag + ">"); list = tag; }
      out.push("<li>" + inline((ul || ol)[1]) + "</li>"); }
    else if (!line) closeList();
    else { closeList(); out.push("<p>" + inline(line) + "</p>"); }
  });
  if (fence !== null) out.push("<pre>" + esc(fence.join("\n")) + "</pre>");
  flushTable(); closeList();
  return `<div class="ai-result">${out.join("")}</div>`;
};
const aiResult = (text, name) => ({html: mdHtml(text) +
  '<p class="muted small">AI-generated — review and edit before use. Your text was sent to Google Gemini to generate this.</p>',
  text: String(text), raw: {result: String(text)},
  download: name ? {name, content: String(text)} : undefined});
const CUR = () => SEL("currency", "Currency", ["$", "£", "€", "SAR ", "AED ", "₹"]);
const fmtMoney = (v, x) => (v && v.currency ? v.currency : "") +
  Number(x).toLocaleString(undefined, {minimumFractionDigits: 2, maximumFractionDigits: 2});
const textResult = text => ({html: "<pre>"+String(text).replace(/&/g,"&amp;").replace(/</g,"&lt;")+"</pre>", text: String(text), raw:{result:String(text)}});
const CHK = (k, label) => ({k, label, type: "checkbox"});
const URLF = (k, label, ph = "https://example.com") => ({k, label, type: "url", ph});

/* Browser-side generator helpers (mirrored by the backend API). */
function normUrl(value) {
  let url = String(value || "").trim();
  if (!url) throw new Error("Enter a URL.");
  if (!/^https?:\/\//i.test(url)) url = "https://" + url;
  let parsed;
  try { parsed = new URL(url); } catch (e) {
    throw new Error("Enter a valid URL, e.g. https://example.com/page");
  }
  if (!parsed.hostname) throw new Error("Enter a valid URL with a domain.");
  return parsed;
}

function resizeImage(v, convertOnly) {
  return new Promise((resolve, reject) => {
    const file = v.file;
    if (!file) return reject(new Error("Choose an image first."));
    if (!file.type.startsWith("image/")) return reject(new Error("That file is not an image."));
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(url);
      let w = parseInt(v.width, 10) || img.naturalWidth;
      let h = parseInt(v.height, 10) || Math.round(img.naturalHeight * w / img.naturalWidth);
      if (convertOnly) { w = img.naturalWidth; h = img.naturalHeight; }
      const canvas = document.createElement("canvas");
      canvas.width = w; canvas.height = h;
      const ctx = canvas.getContext("2d");
      if (v.format === "image/jpeg") { ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, w, h); }
      ctx.drawImage(img, 0, 0, w, h);
      canvas.toBlob(blob => {
        if (!blob) return reject(new Error("Could not process that image."));
        const ext = v.format.split("/")[1].replace("jpeg", "jpg");
        resolve({html: `<img class="preview-img" alt="Processed image preview" src="${URL.createObjectURL(blob)}"><p>Done: ${w}×${h}px, ${(blob.size/1024).toFixed(1)} KB — tap Download.</p>`,
          text: w + "x" + h, raw: {width: w, height: h, bytes: blob.size},
          download: {name: "image-" + w + "x" + h + "." + ext, blob}});
      }, v.format, 0.92);
    };
    img.onerror = () => reject(new Error("Could not read that image."));
    img.src = url;
  });
}


/* PDF helpers: libraries load on demand from CDN; files stay in the browser. */
const loadScript = src => new Promise((resolve, reject) => {
  const s = document.createElement("script");
  s.src = src; s.onload = resolve;
  s.onerror = () => reject(new Error("Could not load the PDF library — check your connection and try again."));
  document.head.appendChild(s);
});
async function loadPdfLib() {
  if (!window.PDFLib)
    await loadScript("https://cdn.jsdelivr.net/npm/pdf-lib@1.17.1/dist/pdf-lib.min.js");
  return window.PDFLib;
}
async function loadPdfJs() {
  if (!window.pdfjsLib) {
    await loadScript("https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.min.js");
    window.pdfjsLib.GlobalWorkerOptions.workerSrc =
      "https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.worker.min.js";
  }
  return window.pdfjsLib;
}
async function loadPdf(file) {
  if (!file) throw new Error("Choose a PDF file first.");
  const {PDFDocument} = await loadPdfLib();
  try { return await PDFDocument.load(await file.arrayBuffer()); }
  catch (e) { throw new Error("Could not read that PDF — it may be password-protected or damaged."); }
}
function parsePageRange(text, total) {
  const keep = [];
  String(text || "").split(",").forEach(part => {
    const m = part.trim().match(/^(\d+)(?:\s*-\s*(\d+))?$/);
    if (!m) return;
    const a = parseInt(m[1], 10), b = m[2] ? parseInt(m[2], 10) : a;
    for (let i = Math.min(a, b); i <= Math.max(a, b); i++)
      if (i >= 1 && i <= total && !keep.includes(i - 1)) keep.push(i - 1);
  });
  return keep.sort((a, b) => a - b);
}
const pdfResult = (bytes, name, message) => {
  const blob = new Blob([bytes], {type: "application/pdf"});
  return {html: `<p>✅ ${esc(message)}</p><p>Tap <b>Download</b> below to save <b>${esc(name)}</b> (${(blob.size/1024).toFixed(1)} KB).</p>`,
    text: name, raw: {file: name, bytes: blob.size}, download: {name, blob}};
};


function editImage(v, draw) {
  return new Promise((resolve, reject) => {
    if (!v.file) return reject(new Error("Choose an image first."));
    if (!v.file.type.startsWith("image/")) return reject(new Error("That file is not an image."));
    const img = new Image(), url = URL.createObjectURL(v.file);
    img.onload = () => {
      URL.revokeObjectURL(url);
      const canvas = document.createElement("canvas");
      let message;
      try { message = draw(img, canvas, canvas.getContext("2d")); }
      catch (e) { return reject(e); }
      canvas.toBlob(blob => blob
        ? resolve({html: `<img class="preview-img" alt="Edited image preview" src="${URL.createObjectURL(blob)}"><p>${esc(message)} Tap Download.</p>`,
            text: canvas.width + "x" + canvas.height,
            raw: {width: canvas.width, height: canvas.height, bytes: blob.size},
            download: {name: "edited-image.jpg", blob}})
        : reject(new Error("Could not process that image.")), "image/jpeg", 0.92);
    };
    img.onerror = () => reject(new Error("Could not read that image."));
    img.src = url;
  });
}

function convertImage(v,mime,name,whiteBg){
  return new Promise((resolve,reject)=>{
    if(!v.file) return reject(new Error("Choose an image first."));
    const img=new Image(),url=URL.createObjectURL(v.file);
    img.onload=()=>{URL.revokeObjectURL(url);
      const c=document.createElement("canvas");c.width=img.naturalWidth;c.height=img.naturalHeight;
      const ctx=c.getContext("2d"); if(whiteBg){ctx.fillStyle="#fff";ctx.fillRect(0,0,c.width,c.height);}
      ctx.drawImage(img,0,0);
      c.toBlob(b=>{ if(!b||b.type!==mime) return reject(new Error("Your browser cannot encode "+mime));
        resolve({html:`<img class="preview-img" src="${URL.createObjectURL(b)}"><p>${c.width}×${c.height} · ${(b.size/1024).toFixed(1)} KB. Tap Download.</p>`,
        text:name,raw:{bytes:b.size},download:{name,blob:b}});},mime,.92);};
    img.onerror=()=>reject(new Error("Could not read that image.")); img.src=url;});
}

/* Social design maker engine: exact-size canvas designs, no API needed */
const DESIGN_STYLES = {
  Ocean: ["#0ea5e9", "#1e3a8a", "#ffffff"], Sunset: ["#f97316", "#db2777", "#ffffff"],
  Forest: ["#22c55e", "#14532d", "#ffffff"], Royal: ["#8b5cf6", "#312e81", "#ffffff"],
  Rose: ["#fb7185", "#881337", "#ffffff"], Midnight: ["#334155", "#020617", "#f8fafc"],
  Gold: ["#f59e0b", "#78350f", "#ffffff"], Mono: ["#f8fafc", "#cbd5e1", "#0f172a"]
};
function wrapCanvasText(ctx, text, maxWidth) {
  const words = String(text).split(/\s+/).filter(Boolean), lines = [];
  let line = "";
  for (const word of words) {
    const test = line ? line + " " + word : word;
    if (ctx.measureText(test).width > maxWidth && line) { lines.push(line); line = word; }
    else line = test;
  }
  if (line) lines.push(line);
  return lines.slice(0, 4);
}
async function runDesign(v, w, h, id, isProfile) {
  const headline = (v.headline || "").trim() || "Your Headline Here";
  const sub = (v.subtext || "").trim();
  const canvas = document.createElement("canvas");
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext && canvas.getContext("2d");
  if (!ctx || !ctx.createLinearGradient) return {html: `<p>Design ready: ${esc(headline)} (${w}×${h})</p>`,
    text: headline, raw: {width: w, height: h, headline}};
  const [c1, c2, ink] = DESIGN_STYLES[v.style] || DESIGN_STYLES.Ocean;
  const grad = ctx.createLinearGradient(0, 0, w, h);
  grad.addColorStop(0, c1); grad.addColorStop(1, c2);
  ctx.fillStyle = grad; ctx.fillRect(0, 0, w, h);
  if (v.bgImage) {
    const img = new Image();
    await new Promise(res => { img.onload = res; img.onerror = res; img.src = v.bgImage; });
    if (img.width) {
      const scale = Math.max(w / img.width, h / img.height);
      const dw = img.width * scale, dh = img.height * scale;
      ctx.drawImage(img, (w - dw) / 2, (h - dh) / 2, dw, dh);
      ctx.fillStyle = "rgba(0,0,0,.38)"; ctx.fillRect(0, 0, w, h);
    }
  }
  ctx.save(); ctx.globalAlpha = 0.16; ctx.fillStyle = ink; ctx.strokeStyle = ink;
  if (v.pattern === "Circles") {
    for (let i = 0; i < 14; i++) {
      ctx.beginPath();
      ctx.arc((i * 373) % w, (i * 271) % h, 40 + (i % 5) * 55, 0, Math.PI * 2); ctx.fill();
    }
  } else if (v.pattern === "Diagonal") {
    ctx.lineWidth = Math.max(6, w / 160);
    for (let x = -h; x < w; x += w / 9) {
      ctx.beginPath(); ctx.moveTo(x, h); ctx.lineTo(x + h, 0); ctx.stroke();
    }
  } else if (v.pattern === "Grid") {
    ctx.lineWidth = 2;
    for (let x = 0; x <= w; x += w / 12) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke(); }
    for (let y = 0; y <= h; y += h / 12) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke(); }
  }
  ctx.restore();
  const safeW = isProfile ? w * 0.66 : w * 0.84;
  let size = Math.min(w, h) * (isProfile ? 0.16 : 0.11);
  ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillStyle = ink;
  const setFont = s => ctx.font = `800 ${s}px Arial, Helvetica, sans-serif`;
  setFont(size);
  let lines = wrapCanvasText(ctx, headline, safeW);
  while (lines.some(l => ctx.measureText(l).width > safeW) && size > 24) {
    size *= 0.9; setFont(size); lines = wrapCanvasText(ctx, headline, safeW);
  }
  const lineH = size * 1.18, subSize = Math.max(22, size * 0.34);
  const totalH = lines.length * lineH + (sub ? subSize * 1.9 : 0);
  let y = h / 2 - totalH / 2 + lineH / 2;
  ctx.shadowColor = "rgba(0,0,0,.35)"; ctx.shadowBlur = size * 0.08; ctx.shadowOffsetY = 3;
  for (const line of lines) { ctx.fillText(line, w / 2, y); y += lineH; }
  if (sub) {
    ctx.font = `600 ${subSize}px Arial, Helvetica, sans-serif`;
    ctx.globalAlpha = 0.92;
    ctx.fillText(sub, w / 2, y + subSize * 0.55);
  }
  ctx.restore && ctx.restore();
  const blob = await new Promise(r => canvas.toBlob ? canvas.toBlob(r, "image/png") : r(null));
  const url = canvas.toDataURL ? canvas.toDataURL("image/png") : "";
  return {
    html: `<img src="${url}" alt="${esc(headline)} design preview" style="max-width:min(100%,720px);max-height:72vh;width:auto;height:auto;display:block;margin:0 auto;border-radius:12px;box-shadow:0 8px 30px rgba(0,0,0,.25)">
      <div class="actions" style="margin-top:14px"><a class="primary" href="${url}" download="${id}-${w}x${h}.png">⬇ Download PNG (${w}×${h})</a>
      <button type="button" class="ghost" id="editDesignBtn">✏️ Edit design</button></div>`,
    text: `${headline} (${w}x${h})`, raw: {width: w, height: h, headline, subtext: sub, style: v.style},
    download: blob ? {name: id + "-" + w + "x" + h + ".png", blob} : null};
}

const TRAFFIC_SAMPLE = {SiteName:"github.com",Description:"Sample data (GitHub) — for UI testing only.",GlobalRank:{Rank:40},CountryRank:{CountryCode:"US",Rank:73},Engagments:{BounceRate:"0.3597",PagePerVisit:"5.67",Visits:"744024923",TimeOnSite:"386.77"},EstimatedMonthlyVisits:{"2026-09-01":645466516,"2026-10-01":745628929,"2026-11-01":744024923},TrafficSources:{Direct:0.5213,SearchOrganic:0.2429,SocialOrganic:0.1024,Referrals:0.0935,Mail:0.0116,GenAi:0.0229,SearchPaid:0.0003,SocialPaid:0.002,DisplayAds:0.003},TopCountryShares:[{CountryCode:"US",Value:0.1836},{CountryCode:"CN",Value:0.1211},{CountryCode:"IN",Value:0.0895},{CountryCode:"RU",Value:0.0688},{CountryCode:"DE",Value:0.0432}],TopKeywords:[{Name:"github",Volume:11757220,Cpc:1.4}],AiTrafficDetails:{TotalVisits:16311792,Traffic:{Distribution:{Chatbots:[{Name:"chatgpt.com",Value:82.0},{Name:"claude.ai",Value:8.28},{Name:"gemini.google.com",Value:7.69}]}}}};
function fmtNum(n){n=+n||0;if(n>=1e9)return (n/1e9).toFixed(1)+"B";if(n>=1e6)return (n/1e6).toFixed(1)+"M";if(n>=1e3)return (n/1e3).toFixed(1)+"K";return ""+Math.round(n);}
function fmtDur(s){s=Math.round(+s||0);return String(Math.floor(s/60)).padStart(2,"0")+":"+String(s%60).padStart(2,"0");}
function flagEmoji(cc){return (cc||"").toUpperCase().replace(/./g,c=>String.fromCodePoint(127397+c.charCodeAt(0)));}
function trafficDashboard(d,cached){
  const e=d.Engagments||{},ts=d.TrafficSources||{};
  const sources=[["Search",(ts.SearchOrganic||0)+(ts.SearchPaid||0)],["Direct",ts.Direct||0],["Referrals",ts.Referrals||0],["Social",(ts.SocialOrganic||0)+(ts.SocialPaid||0)],["Mail",ts.Mail||0],["AI (GenAI)",ts.GenAi||0],["Paid / Ads",(ts.DisplayAds||0)+(ts.SearchPaid||0)]].sort((a,b)=>b[1]-a[1]);
  const bar=(label,val)=>`<div style="margin:6px 0"><div style="display:flex;justify-content:space-between"><span>${esc(label)}</span><b>${(val*100).toFixed(1)}%</b></div><div style="height:10px;background:#eee;border-radius:6px;overflow:hidden"><div style="height:100%;width:${Math.min(100,val*100)}%;background:linear-gradient(90deg,#ef4444,#db2777,#f97316)"></div></div></div>`;
  let html=`<h3>${esc(d.SiteName||"")}</h3><p>${esc(d.Description||d.Desc||"")}</p>
  <p><b>Global Rank:</b> #${esc((d.GlobalRank||{}).Rank??"—")} &nbsp; <b>Country Rank:</b> ${esc((d.CountryRank||{}).CountryCode||"")} #${esc((d.CountryRank||{}).Rank??"—")}${cached?' &nbsp; <span class="muted">(cached, &lt;7 days)</span>':""}</p>
  <div class="stats">
   <div class="stat"><span>Estimated Monthly Visits </span><strong>${fmtNum(e.Visits)}</strong></div>
   <div class="stat"><span>Bounce Rate </span><strong>${((+e.BounceRate||0)*100).toFixed(1)}%</strong></div>
   <div class="stat"><span>Pages per Visit </span><strong>${(+e.PagePerVisit||0).toFixed(2)}</strong></div>
   <div class="stat"><span>Avg Visit Duration </span><strong>${fmtDur(e.TimeOnSite)}</strong></div></div>`;
  const months=Object.entries(d.EstimatedMonthlyVisits||{});
  if(months.length)html+="<h3>Monthly visits history</h3><ul>"+months.map(([m,v])=>`<li>${esc(m.slice(0,7))}: <b>${fmtNum(v)}</b></li>`).join("")+"</ul>";
  html+="<h3>Traffic Sources</h3>"+sources.map(([l,v])=>bar(l,v)).join("");
  const countries=d.TopCountryShares||[];
  if(countries.length)html+="<h3>Top Countries</h3>"+countries.map(c=>bar(flagEmoji(c.CountryCode)+" "+(c.CountryCode||""),c.Value||0)).join("");
  const kw=d.TopKeywords||[];
  if(kw.length)html+="<h3>Top Keywords</h3><ul>"+kw.map(k=>`<li><b>${esc(k.Name)}</b> — volume ${fmtNum(k.Volume)}${k.Cpc?" · CPC $"+esc(k.Cpc):""}</li>`).join("")+"</ul>";
  const ai=((d.AiTrafficDetails||{}).Traffic||{}).Distribution;
  if(ai&&(ai.Chatbots||[]).length)html+="<h3>AI Referrals</h3><ul>"+ai.Chatbots.map(c=>`<li>${esc(c.Name)} — ${(+c.Value).toFixed(1)}%</li>`).join("")+"</ul>";
  html+='<p class="muted">Estimated data from Similarweb. Results cached 7 days to protect API quota.</p>';
  return jsonResult(d,html);
}

const lengthWarnings = (title, description) => {
  const w = [];
  if (title && (title.length < 30 || title.length > 60))
    w.push(`Title is ${title.length} chars — aim for 30–60.`);
  if (description && (description.length < 120 || description.length > 160))
    w.push(`Description is ${description.length} chars — aim for 120–160.`);
  return w;
};
function makeSlug(title, separator = "-", maxLength = 0, dropStop = false) {
  const stop = new Set("the a an and or of to in is are for on with as by at from".split(" "));
  let parts = String(title || "").toLowerCase().normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "").match(/[a-z0-9]+/g) || [];
  if (dropStop) parts = parts.filter(p => !stop.has(p));
  let slug = parts.join(separator);
  const max = parseInt(maxLength, 10) || 0;
  if (max > 0 && slug.length > max)
    slug = slug.slice(0, max).split(separator).slice(0, -1).join(separator) || slug.slice(0, max);
  if (!slug) throw new Error("Enter a title with letters or numbers.");
  return slug;
}

const SAMPLE_TEXT = "Search engine optimisation helps your website appear " +
  "higher in Google results. Good SEO combines useful content, the right " +
  "keywords, fast pages and quality backlinks. When people search for " +
  "your products or services, strong SEO brings free, targeted traffic " +
  "to your website every day. Start with keyword research, write helpful " +
  "content for real people, and optimize your titles and meta descriptions.";

const TOOLS = [
{id: "website-audit", icon: "🩺", name: "Website SEO Audit", cat: "Analysis",
 desc: "Full audit of any live page: score, 21 checks and fix recommendations.",
 fields: [URLF("url", "Website URL")],
 sample: {url: "https://example.com"},
 run: async v => { const r = await api("/api/website-audit", v);
   return jsonResult(r, `<p><b>${esc(r.url)}</b></p>` + checksHtml(r)
     + "<h3>Summary</h3>" + kv(r.summary)); }},

{id: "word-counter", icon: "🔢", name: "Word Counter", cat: "Content",
 desc: "Count words, characters, sentences, paragraphs and reading time.",
 fields: [TA("text", "Your text", "Paste your content here…")],
 sample: {text: SAMPLE_TEXT},
 run: async v => {
   if (!(v.text || "").trim()) throw new Error("Type or paste some text first — counts update live as you type.");
   const r = await api("/api/word-counter", v);
   return jsonResult(r, "<p>✅ Counted — see the live results above. Copy or export them below.</p>");
 }},

{id: "keyword-density", icon: "🎯", name: "Keyword Density Checker", cat: "Keywords",
 desc: "See how often a keyword appears and whether the density is healthy.",
 fields: [T("keyword", "Keyword", "e.g. seo tools"), TA("text", "Your text")],
 sample: {keyword: "seo", text: SAMPLE_TEXT},
 run: async v => { const r = await api("/api/keyword-density", v);
   return jsonResult(r, stats({keyword: r.keyword, occurrences: r.occurrences, total_words: r.total_words, density: r.density_percent + "%"}) + `<p>${esc(r.advice)}</p>`); }},

{id: "readability", icon: "📖", name: "Readability Checker", cat: "Content",
 desc: "Flesch, Gunning Fog, SMOG, Coleman-Liau and grade level scores.",
 fields: [TA("text", "Your text")],
 sample: {text: SAMPLE_TEXT},
 run: async v => { const r = await api("/api/readability", v);
   return jsonResult(r, stats(r) + (r.sentences < 30
     ? '<p class="muted">SMOG needs 30+ sentences, so it is shown as N/A for short text.</p>' : "")); }},

{id: "keyword-extractor", icon: "🗝️", name: "Keyword Extractor", cat: "Keywords",
 desc: "Extract the most frequent keywords and 2–3 word phrases from text.",
 fields: [TA("text", "Your text"),
   SEL("limit", "How many keywords?", ["10", "20", "50"])],
 sample: {text: SAMPLE_TEXT, limit: "20"},
 run: async v => { const r = await api("/api/keyword-extractor",
     {text: v.text, limit: parseInt(v.limit, 10)});
   const rows = list => list.map(x => [esc(x.keyword), x.count, x.density_percent + "%"]);
   return jsonResult(r, `<p class="muted">${r.total_words} words analysed</p>`
     + "<h3>Top keywords</h3>" + table(rows(r.single_keywords), ["Keyword", "Count", "Density"])
     + "<h3>Two-word phrases</h3>" + table(rows(r.two_word_phrases), ["Phrase", "Count", "Density"])
     + "<h3>Three-word phrases</h3>" + table(rows(r.three_word_phrases), ["Phrase", "Count", "Density"])); }},

{id: "onpage", icon: "🧭", name: "On-Page SEO Analyzer", cat: "Analysis",
 desc: "Score your title, description, H1, content and keyword use.",
 fields: [T("title", "Page title", "", {count: true}),
   TA("description", "Meta description", "", {count: true}),
   T("h1", "H1 heading"), T("keyword", "Target keyword"),
   T("url", "Page URL / slug", "https://example.com/seo-tips"),
   TA("content", "Page content")],
 sample: {title: "SEO Tips for Beginners: Rank Higher on Google",
   description: "Learn practical SEO tips for beginners: keyword research, " +
     "on-page optimisation, meta tags and link building to rank higher.",
   h1: "SEO Tips for Beginners", keyword: "seo tips",
   url: "https://example.com/seo-tips", content: SAMPLE_TEXT},
 run: async v => { const r = await api("/api/onpage-analyzer", v);
   return jsonResult(r, checksHtml(r)); }},

{id: "meta-generator", icon: "🏷️", name: "Meta Tags Generator", cat: "Meta & Schema",
 desc: "Generate title, description, keywords, robots and canonical tags.",
 fields: [T("title", "Page title", "", {count: true}),
   TA("description", "Meta description", "", {count: true}),
   T("keywords", "Keywords (comma separated)"), T("author", "Author"),
   SEL("robots", "Robots", ["index, follow", "noindex, follow",
     "index, nofollow", "noindex, nofollow"]),
   URLF("url", "Canonical URL (optional)", "https://example.com/page")],
 sample: {title: "Best SEO Tools for Small Businesses in 2026",
   description: "Discover the best free SEO tools for keyword research, " +
     "site audits, meta tags and sitemaps to grow your traffic fast.",
   keywords: "seo tools, keyword research, site audit", author: "",
   robots: "index, follow", url: "https://example.com/seo-tools"},
 run: v => {
   if (!v.title && !v.description)
     throw new Error("Enter at least a title or a description.");
   const lines = [];
   if (v.title) lines.push(`<title>${esc(v.title)}</title>`);
   if (v.description) lines.push(`<meta name="description" content="${esc(v.description)}">`);
   if (v.keywords) lines.push(`<meta name="keywords" content="${esc(v.keywords)}">`);
   if (v.author) lines.push(`<meta name="author" content="${esc(v.author)}">`);
   lines.push(`<meta name="robots" content="${esc(v.robots)}">`);
   lines.push('<meta name="viewport" content="width=device-width, initial-scale=1.0">');
   if (v.url) lines.push(`<link rel="canonical" href="${esc(normUrl(v.url).href)}">`);
   return codeResult(lines.join("\n"), lengthWarnings(v.title, v.description)); }},

{id: "og-generator", icon: "📣", name: "Open Graph Generator", cat: "Meta & Schema",
 desc: "Generate Open Graph and Twitter Card tags for social sharing.",
 fields: [T("title", "Title", "", {count: true}),
   TA("description", "Description", "", {count: true}),
   URLF("url", "Page URL"), URLF("image", "Image URL (1200×630 recommended)"),
   T("site", "Site name"),
   SEL("type", "Page type", ["website", "article", "product", "profile"]),
   T("twitter", "Twitter/X handle (optional)", "@yourhandle")],
 sample: {title: "Best SEO Tools for Small Businesses",
   description: "The free SEO tools every small business needs to rank higher.",
   url: "https://example.com/seo-tools",
   image: "https://example.com/images/seo-tools.jpg",
   site: "Example", type: "article", twitter: "@example"},
 run: v => {
   if (!v.title) throw new Error("Enter a title for the social tags.");
   const lines = [`<meta property="og:type" content="${esc(v.type)}">`,
     `<meta property="og:title" content="${esc(v.title)}">`];
   if (v.description) lines.push(`<meta property="og:description" content="${esc(v.description)}">`);
   if (v.url) lines.push(`<meta property="og:url" content="${esc(normUrl(v.url).href)}">`);
   if (v.image) lines.push(`<meta property="og:image" content="${esc(normUrl(v.image).href)}">`);
   if (v.site) lines.push(`<meta property="og:site_name" content="${esc(v.site)}">`);
   lines.push(`<meta name="twitter:card" content="${v.image ? "summary_large_image" : "summary"}">`);
   if (v.twitter) lines.push(`<meta name="twitter:site" content="${esc(
     v.twitter.startsWith("@") ? v.twitter : "@" + v.twitter)}">`);
   lines.push(`<meta name="twitter:title" content="${esc(v.title)}">`);
   if (v.description) lines.push(`<meta name="twitter:description" content="${esc(v.description)}">`);
   if (v.image) lines.push(`<meta name="twitter:image" content="${esc(normUrl(v.image).href)}">`);
   return codeResult(lines.join("\n"), lengthWarnings(v.title, v.description)); }},

{id: "schema", icon: "🧩", name: "Schema Markup Generator", cat: "Meta & Schema",
 desc: "JSON-LD structured data: Article, FAQ, Product, Local Business and more.",
 fields: [SEL("type", "Schema type",
     ["Article", "FAQPage", "Product", "LocalBusiness", "Organization",
      "WebSite", "BreadcrumbList"]),
   T("name", "Name / headline", "", {showIf: {k: "type",
     values: ["Article", "Product", "LocalBusiness", "Organization", "WebSite"]}}),
   TA("description", "Description", "", {showIf: {k: "type",
     values: ["Article", "Product", "LocalBusiness", "Organization", "WebSite"]}}),
   URLF("url", "URL", "https://example.com/page"),
   T("author", "Author", "", {showIf: {k: "type", values: ["Article"]}}),
   T("date", "Date published (YYYY-MM-DD)", "2026-12-15",
     {showIf: {k: "type", values: ["Article"]}}),
   T("price", "Price", "49.99", {showIf: {k: "type", values: ["Product"]}}),
   T("currency", "Currency", "USD", {showIf: {k: "type", values: ["Product"]}}),
   T("brand", "Brand", "", {showIf: {k: "type", values: ["Product"]}}),
   SEL("availability", "Availability", ["InStock", "OutOfStock", "PreOrder"],
     {showIf: {k: "type", values: ["Product"]}}),
   T("phone", "Phone", "+1 555 010 2030",
     {showIf: {k: "type", values: ["LocalBusiness"]}}),
   T("address", "Street address", "",
     {showIf: {k: "type", values: ["LocalBusiness"]}}),
   T("priceRange", "Price range", "$$",
     {showIf: {k: "type", values: ["LocalBusiness"]}}),
   URLF("logo", "Logo URL", "https://example.com/logo.png"),
   TA("faq", "FAQ lines — Question? | Answer (one per line)",
     "What is SEO? | Search engine optimisation…",
     {showIf: {k: "type", values: ["FAQPage"]}}),
   TA("breadcrumbs", "Breadcrumb lines — Name | URL (one per line)",
     "Home | https://example.com/\nBlog | https://example.com/blog",
     {showIf: {k: "type", values: ["BreadcrumbList"]}})],
 sample: {type: "FAQPage", url: "https://example.com/faq",
   faq: "What is SEO? | SEO is search engine optimisation: improving a " +
     "website so it ranks higher in search results.\n" +
     "How long does SEO take? | Most sites see meaningful results in 3–6 months."},
 run: v => {
   const o = {"@context": "https://schema.org", "@type": v.type};
   if (v.type === "FAQPage") {
     o.mainEntity = v.faq.split("\n").filter(l => l.includes("|")).map(l => {
       const [q, a] = l.split("|").map(s => s.trim());
       return {"@type": "Question", name: q,
         acceptedAnswer: {"@type": "Answer", text: a}}; });
     if (!o.mainEntity.length)
       throw new Error("Add FAQ lines like:  Question? | Answer");
   } else if (v.type === "BreadcrumbList") {
     o.itemListElement = v.breadcrumbs.split("\n")
       .filter(l => l.includes("|")).map((l, i) => {
         const [name, link] = l.split("|").map(s => s.trim());
         return {"@type": "ListItem", position: i + 1, name,
           item: normUrl(link).href}; });
     if (!o.itemListElement.length)
       throw new Error("Add breadcrumb lines like:  Home | https://example.com/");
   } else {
     if (!v.name) throw new Error("Enter a name / headline.");
     o.name = v.name;
     if (v.description) o.description = v.description;
     if (v.url) o.url = normUrl(v.url).href;
     if (v.type === "Article") {
       o.headline = v.name;
       if (v.author) o.author = {"@type": "Person", name: v.author};
       if (v.date) o.datePublished = v.date;
     }
     if (v.type === "Product") {
       if (v.brand) o.brand = {"@type": "Brand", name: v.brand};
       if (v.price) o.offers = {"@type": "Offer", price: v.price,
         priceCurrency: (v.currency || "USD").toUpperCase(),
         availability: "https://schema.org/" + v.availability};
     }
     if (v.type === "LocalBusiness") {
       if (v.phone) o.telephone = v.phone;
       if (v.address) o.address = {"@type": "PostalAddress", streetAddress: v.address};
       if (v.priceRange) o.priceRange = v.priceRange;
     }
     if (v.type === "Organization" && v.logo) o.logo = normUrl(v.logo).href;
   }
   const code = '<script type="application/ld+json">\n' +
     JSON.stringify(o, null, 2) + "\n</" + "script>";
   return codeResult(code, []); }},

{id: "serp", icon: "🔍", name: "SERP Snippet Preview", cat: "Analysis",
 desc: "Preview how your page looks in Google search results (desktop/mobile).",
 fields: [T("title", "Title tag", "", {count: true}),
   URLF("url", "URL", "https://example.com/page"),
   TA("description", "Meta description", "", {count: true}),
   SEL("device", "Device", ["Desktop", "Mobile"])],
 sample: {title: "Best SEO Tools for Small Businesses in 2026",
   url: "https://example.com/seo-tools",
   description: "Discover the best free SEO tools for keyword research, " +
     "site audits, meta tags and sitemaps to grow your traffic fast.",
   device: "Desktop"},
 run: v => {
   if (!v.title) throw new Error("Enter a title tag to preview.");
   const maxTitle = v.device === "Mobile" ? 55 : 60;
   const maxDesc = v.device === "Mobile" ? 120 : 160;
   const clip = (s, n) => s.length > n ? s.slice(0, n - 1) + "…" : s;
   let displayUrl = v.url || "example.com";
   try { const u = normUrl(v.url);
     displayUrl = u.hostname + u.pathname.replace(/\/$/, ""); } catch (e) { /* keep raw */ }
   const warn = (n, a, b) => n < a ? "too short" : n > b ? "too long — will be truncated" : "good length";
   const html = `<div class="serp${v.device === "Mobile" ? " mobile" : ""}">
     <div class="url">${esc(displayUrl)}</div>
     <div class="t">${esc(clip(v.title, maxTitle))}</div>
     <div class="d">${esc(clip(v.description, maxDesc))}</div></div>
     <p>Title: ${v.title.length} chars (${warn(v.title.length, 30, maxTitle)}) ·
     Description: ${v.description.length} chars (${warn(v.description.length, 120, maxDesc)})</p>`;
   return {html, text: `${v.title}\n${v.url}\n${v.description}`,
     raw: {title: v.title, url: v.url, description: v.description}}; }},

{id: "robots", icon: "🤖", name: "Robots.txt Generator", cat: "Technical",
 desc: "Create a robots.txt with allow/disallow rules, crawl-delay and sitemap.",
 fields: [T("agent", "User-agent", "*"),
   TA("allow", "Allow paths (one per line)", "/public/"),
   TA("disallow", "Disallow paths (one per line)", "/admin/\n/cart/"),
   T("delay", "Crawl-delay seconds (optional)", "10"),
   URLF("sitemap", "Sitemap URL (optional)", "https://example.com/sitemap.xml")],
 sample: {agent: "*", allow: "", disallow: "/admin/\n/cart/\n/checkout/",
   delay: "", sitemap: "https://example.com/sitemap.xml"},
 run: v => {
   const paths = s => s.split("\n").map(x => x.trim()).filter(Boolean)
     .map(x => x.startsWith("/") ? x : "/" + x);
   const lines = [`User-agent: ${v.agent || "*"}`];
   paths(v.allow).forEach(p => lines.push("Allow: " + p));
   const dis = paths(v.disallow);
   if (dis.length) dis.forEach(p => lines.push("Disallow: " + p));
   else if (!paths(v.allow).length) lines.push("Disallow:");
   if (v.delay) {
     if (isNaN(parseFloat(v.delay))) throw new Error("Crawl-delay must be a number.");
     lines.push("Crawl-delay: " + parseFloat(v.delay));
   }
   if (v.sitemap) lines.push("", "Sitemap: " + normUrl(v.sitemap).href);
   const code = lines.join("\n") + "\n";
   return codeResult(code, [], {name: "robots.txt", content: code, type: "text/plain"}); }},

{id: "sitemap", icon: "🗺️", name: "XML Sitemap Generator", cat: "Technical",
 desc: "Turn a list of URLs into a valid XML sitemap (validated + de-duplicated).",
 fields: [TA("urls", "URLs (one per line)",
     "https://example.com/\nhttps://example.com/about"),
   SEL("freq", "Change frequency",
     ["weekly", "daily", "monthly", "yearly", "always", "hourly", "never"]),
   T("priority", "Priority (0.0 – 1.0)", "0.8")],
 sample: {urls: "https://example.com/\nhttps://example.com/about\n" +
     "https://example.com/services\nhttps://example.com/contact",
   freq: "weekly", priority: "0.8"},
 run: v => {
   const prio = parseFloat(v.priority || "0.8");
   if (isNaN(prio) || prio < 0 || prio > 1)
     throw new Error("Priority must be between 0.0 and 1.0.");
   const seen = new Set(), valid = [], invalid = [];
   v.urls.split("\n").map(x => x.trim()).filter(Boolean).forEach(line => {
     if (seen.has(line)) return;
     seen.add(line);
     try { valid.push(normUrl(line).href); } catch (e) { invalid.push(line); }
   });
   if (!valid.length) throw new Error("Add at least one valid URL, one per line.");
   const today = new Date().toISOString().slice(0, 10);
   const items = valid.map(u => "  <url>\n    <loc>" + esc(u) + "</loc>\n" +
     `    <lastmod>${today}</lastmod>\n    <changefreq>${v.freq}</changefreq>\n` +
     `    <priority>${prio.toFixed(1)}</priority>\n  </url>`).join("\n");
   const code = '<?xml version="1.0" encoding="UTF-8"?>\n' +
     '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
     items + "\n</urlset>\n";
   const warnings = invalid.length
     ? [`Skipped invalid lines: ${invalid.slice(0, 5).join(", ")}`] : [];
   return codeResult(code, warnings,
     {name: "sitemap.xml", content: code, type: "application/xml"}); }},

{id: "slug", icon: "🔗", name: "Slug Generator", cat: "Technical",
 desc: "Convert any title into a clean, SEO-friendly URL slug.",
 fields: [T("title", "Title", "10 Best SEO Tips for Beginners!"),
   SEL("separator", "Separator", ["-", "_"]),
   T("maxLength", "Max length (optional)", "60"),
   CHK("dropStop", "Remove stop words (the, a, of…)")],
 sample: {title: "10 Best SEO Tips for Beginners in 2026!", separator: "-",
   maxLength: "", dropStop: false},
 run: v => { const slug = makeSlug(v.title, v.separator, v.maxLength, v.dropStop);
   return {html: pre(slug) + `<p class="muted">${slug.length} characters</p>`,
     text: slug, raw: {slug}}; }},

{id: "utm", icon: "📈", name: "UTM Link Builder", cat: "Technical",
 desc: "Build campaign tracking URLs with UTM parameters for analytics.",
 fields: [URLF("url", "Website URL", "https://example.com/landing"),
   T("source", "Campaign source", "google"), T("medium", "Campaign medium", "cpc"),
   T("campaign", "Campaign name", "summer_sale"),
   T("term", "Campaign term (optional)"), T("content", "Campaign content (optional)"),
   CHK("lowercase", "Force values to lowercase")],
 sample: {url: "https://example.com/landing", source: "google", medium: "cpc",
   campaign: "summer_sale", term: "seo tools", content: "banner_a", lowercase: true},
 run: v => {
   const u = normUrl(v.url);
   const params = {utm_source: v.source, utm_medium: v.medium,
     utm_campaign: v.campaign, utm_term: v.term, utm_content: v.content};
   const warnings = ["utm_source", "utm_medium", "utm_campaign"]
     .filter(k => !params[k]).map(k => `${k} is empty — analytics tools need it.`);
   Object.entries(params).forEach(([k, val]) => {
     if (val) u.searchParams.set(k, v.lowercase ? val.toLowerCase() : val); });
   return codeResult(u.href, warnings); }},

{id: "case", icon: "Aa", name: "Case Converter", cat: "Content",
 desc: "UPPERCASE, Title Case, camelCase, snake_case, kebab-case and more.",
 fields: [TA("text", "Your text"),
   SEL("mode", "Convert to", ["Title Case", "UPPERCASE", "lowercase",
     "Sentence case", "aLtErNaTiNg", "camelCase", "PascalCase",
     "snake_case", "kebab-case", "CONSTANT_CASE"])],
 sample: {text: "search engine optimisation tips", mode: "Title Case"},
 run: v => {
   let out = v.text;
   const parts = () => (v.text.toLowerCase().match(/[a-z0-9]+/g) || []);
   const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
   switch (v.mode) {
     case "UPPERCASE": out = out.toUpperCase(); break;
     case "lowercase": out = out.toLowerCase(); break;
     case "Title Case":
       out = out.toLowerCase().replace(/[^\s]+/g, w => cap(w)); break;
     case "Sentence case":
       out = out.toLowerCase().replace(/(^\s*\w|[.!?]\s*\w)/g,
         c => c.toUpperCase()); break;
     case "aLtErNaTiNg":
       out = [...out].map((c, i) => i % 2 ? c.toUpperCase() : c.toLowerCase()).join(""); break;
     case "camelCase": { const p = parts();
       out = p.length ? p[0] + p.slice(1).map(cap).join("") : ""; break; }
     case "PascalCase": out = parts().map(cap).join(""); break;
     case "snake_case": out = parts().join("_"); break;
     case "kebab-case": out = parts().join("-"); break;
     case "CONSTANT_CASE": out = parts().join("_").toUpperCase(); break;
   }
   return {html: pre(out), text: out, raw: {result: out, mode: v.mode}}; }},

{id: "url-codec", icon: "🔐", name: "URL Encoder / Decoder", cat: "Technical",
 desc: "Encode or decode URLs and query strings safely.",
 fields: [TA("text", "Text or URL"),
   SEL("mode", "Action", ["Encode", "Decode"]),
   SEL("scope", "Encode scope", ["component", "full URL"])],
 sample: {text: "https://example.com/search?q=seo tools&lang=en",
   mode: "Encode", scope: "full URL"},
 run: v => {
   let out;
   try {
     out = v.mode === "Encode"
       ? (v.scope === "component" ? encodeURIComponent(v.text) : encodeURI(v.text))
       : decodeURIComponent(v.text);
   } catch (e) { throw new Error("That text cannot be decoded — check for invalid % sequences."); }
   return {html: pre(out), text: out, raw: {result: out}}; }},

{id: "html-minifier", icon: "🗜️", name: "HTML Minifier", cat: "Technical",
 desc: "Minify HTML safely — pre/script/style content is preserved.",
 fields: [TA("html", "Your HTML code")],
 sample: {html: "<!-- header -->\n<div class=\"hero\">\n  <h1>  Hello   World </h1>\n" +
   "  <p>Welcome to my   website.</p>\n</div>"},
 run: v => {
   if (!v.html.trim()) throw new Error("Paste some HTML to minify.");
   const kept = [];
   let out = v.html.replace(/<(pre|textarea|script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi,
     m => { kept.push(m); return "\x00" + (kept.length - 1) + "\x00"; });
   out = out.replace(/<!--(?!\[if)[\s\S]*?-->/g, "")
     .replace(/>\s+</g, "><").replace(/\s{2,}/g, " ").trim();
   kept.forEach((block, i) => { out = out.replace("\x00" + i + "\x00", block); });
   const saved = Math.round((1 - out.length / v.html.length) * 100);
   return {html: stats({original_chars: v.html.length,
       minified_chars: out.length, saved_percent: saved + "%"})
       + "<br>" + pre(out),
     text: out, raw: {result: out, saved_percent: saved},
     download: {name: "minified.html", content: out, type: "text/html"}}; }},

{id: "image-compressor", icon: "🖼️", name: "Image Compressor", cat: "Images",
 desc: "Compress and resize JPG/PNG/WebP in your browser. Nothing is uploaded.",
 fields: [{k: "file", label: "Choose image", type: "file"},
   SEL("format", "Output format", ["image/jpeg", "image/webp", "image/png"]),
   {k: "quality", label: "Quality (JPEG/WebP)", type: "range",
    min: 10, max: 100, value: 80},
   T("maxWidth", "Max width in px (optional, keeps aspect ratio)", "1920")],
 sample: null,
 run: v => new Promise((resolve, reject) => {
   const file = v.file;
   if (!file) return reject(new Error("Choose an image first."));
   if (!file.type.startsWith("image/"))
     return reject(new Error("That file is not an image."));
   const img = new Image();
   const objectUrl = URL.createObjectURL(file);
   img.onload = () => {
     URL.revokeObjectURL(objectUrl);
     const maxW = parseInt(v.maxWidth, 10) || 0;
     const scale = maxW > 0 && img.naturalWidth > maxW
       ? maxW / img.naturalWidth : 1;
     const canvas = document.createElement("canvas");
     canvas.width = Math.round(img.naturalWidth * scale);
     canvas.height = Math.round(img.naturalHeight * scale);
     const ctx = canvas.getContext("2d");
     if (v.format === "image/jpeg") {  // JPEG has no transparency
       ctx.fillStyle = "#ffffff";
       ctx.fillRect(0, 0, canvas.width, canvas.height);
     }
     ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
     canvas.toBlob(blob => {
       if (!blob) return reject(new Error(
         "Your browser could not encode that format. Try JPEG."));
       const ext = v.format.split("/")[1].replace("jpeg", "jpg");
       const base = file.name.replace(/\.[^.]+$/, "") || "image";
       resolve({
         html: stats({original_kb: Math.round(file.size / 1024),
             compressed_kb: Math.round(blob.size / 1024),
             saved_percent: Math.round((1 - blob.size / file.size) * 100) + "%",
             dimensions: canvas.width + "×" + canvas.height})
           + `<p><img class="preview-img" src="${URL.createObjectURL(blob)}"
              alt="Compressed image preview"></p>`,
         text: "", raw: {original_bytes: file.size,
           compressed_bytes: blob.size, format: v.format},
         download: {name: base + "-compressed." + ext, blob}});
     }, v.format, (parseInt(v.quality, 10) || 80) / 100);
   };
   img.onerror = () => { URL.revokeObjectURL(objectUrl);
     reject(new Error("Could not read that image.")); };
   img.src = objectUrl;
 })},

{id: "meta-analyzer", icon: "🕵️", name: "Meta Tag Analyzer", cat: "Analysis",
 desc: "Fetch any live URL and inspect title, meta, OG, headings, links, schema.",
 fields: [URLF("url", "Website URL")],
 sample: {url: "https://example.com"},
 run: async v => { const r = await api("/api/meta-analyzer", v);
   const sec = Object.entries(r.security_headers)
     .map(([k, ok]) => `${ok ? "✓" : "✗"} ${k}`).join("<br>");
   const rows = [["Final URL", esc(r.url)], ["HTTP status", r.status],
     ["Response time", r.response_time_ms + " ms"],
     ["Page size", r.page_size_kb + " KB"],
     ["Title", esc(r.title) + ` (${r.title_length} chars)`],
     ["Description", esc(r.description) + ` (${r.description_length} chars)`],
     ["Canonical", esc(r.canonical || "—")],
     ["Robots", esc(r.robots || "—")],
     ["Language / charset", esc([r.lang, r.charset].filter(Boolean).join(" / ") || "—")],
     ["Viewport", esc(r.viewport || "—")],
     ["H1 headings", r.h1.map(esc).join("<br>") || "—"],
     ["Heading counts", esc(Object.entries(r.heading_counts)
        .map(([k, n]) => k.toUpperCase() + ":" + n).join("  "))],
     ["Word count", r.word_count],
     ["Images", `${r.images_total} (${r.images_missing_alt} missing alt)`],
     ["Links", `${r.internal_links} internal · ${r.external_links} external`],
     ["Schema types", esc(r.schema_types.join(", ") || "—")],
     ["Open Graph", Object.entries(r.open_graph)
        .map(([k, x]) => esc(k) + ": " + esc(x)).join("<br>") || "—"],
     ["Twitter cards", Object.entries(r.twitter)
        .map(([k, x]) => esc(k) + ": " + esc(x)).join("<br>") || "—"],
     ["Security headers", sec]];
   return jsonResult(r, warningsHtml(r.warnings)
     + table(rows, ["Item", "Value"])); }},

{id: "status-checker", icon: "🚦", name: "HTTP Status Checker", cat: "Technical",
 desc: "Check a URL's status code, redirect chain, timing and headers.",
 fields: [URLF("url", "Website URL")],
 sample: {url: "https://example.com"},
 run: async v => { const r = await api("/api/status-checker", v);
   const rows = [...r.redirects.map(x => [esc(x.url), x.status]),
     [esc(r.url), r.status + " (final)"]];
   return jsonResult(r, table(rows, ["URL", "Status"]) + "<h3>Details</h3>" + kv({
     response_time_ms: r.response_time_ms, https: r.https,
     content_type: r.content_type, content_length: r.content_length,
     content_encoding: r.content_encoding, server: r.server,
     powered_by: r.powered_by, cache_control: r.cache_control,
     last_modified: r.last_modified,
     security_headers: Object.entries(r.security_headers)
       .filter(([, ok]) => ok).map(([k]) => k).join(", ") || "none"})); }},

{id: "broken-links", icon: "⛓️‍💥", name: "Broken Link Checker", cat: "Analysis",
 desc: "Scan a page's links and find broken (4xx/5xx) destinations.",
 fields: [URLF("url", "Page URL"),
   SEL("limit", "Max links to check", ["25", "50", "100"])],
 sample: {url: "https://example.com", limit: "25"},
 run: async v => { const r = await api("/api/broken-link-checker",
     {url: v.url, limit: parseInt(v.limit, 10)});
   const rows = r.links.map(l => [esc(l.url),
     l.status || "error",
     l.ok ? '<span class="pass">✓ OK</span>' : '<span class="fail">✗ Broken</span>',
     esc(l.error || (l.final_url !== l.url ? "→ " + l.final_url : ""))]);
   return jsonResult(r, stats({links_found: r.total_found,
       checked: r.checked, ok: r.ok_count, broken: r.broken_count})
     + (r.note ? `<p class="muted">${esc(r.note)}</p>` : "")
     + "<br>" + table(rows, ["URL", "Status", "Result", "Note"])); }},

{id: "ssl-checker", icon: "🔒", name: "SSL Certificate Checker", cat: "Technical",
 desc: "Check a site's HTTPS certificate: issuer, expiry and validity.",
 fields: [T("domain", "Domain", "example.com")],
 sample: {domain: "example.com"},
 run: async v => { const r = await api("/api/ssl-checker", v);
   const warn = r.expired ? ["Certificate has EXPIRED — renew it now."]
     : r.expiring_soon ? [`Certificate expires in ${r.days_remaining} days — renew soon.`]
     : !r.hostname_matches ? ["Certificate does not match this hostname."] : [];
   return jsonResult(r, warningsHtml(warn) + kv(r)); }},

{id: "whois", icon: "📇", name: "WHOIS Lookup", cat: "Technical",
 desc: "Domain registration details: registrar, dates, status, nameservers.",
 fields: [T("domain", "Domain", "example.com")],
 sample: {domain: "example.com"},
 run: async v => { const r = await api("/api/whois-lookup", v);
   const {raw, ...fields} = r;
   return jsonResult(r, kv(fields)
     + "<h3>Raw WHOIS record</h3>" + pre(raw)); }},

{id: "ip-lookup", icon: "📍", name: "IP Address Lookup", cat: "Technical",
 desc: "Resolve a domain to its IPs, or reverse-lookup an IP address.",
 fields: [T("query", "Domain or IP address", "example.com or 8.8.8.8")],
 sample: {query: "example.com"},
 run: async v => { const r = await api("/api/ip-lookup", v);
   const html = r.type === "ip" ? kv(r)
     : `<p><b>${esc(r.query)}</b> → ${esc(r.canonical_name)}</p>` + table(
         r.addresses.map(a => [esc(a.ip), "IPv" + a.version,
           a.is_public ? "Public" : "Private"]),
         ["IP address", "Version", "Type"]);
   return jsonResult(r, html); }},

{id: "dns", icon: "🌐", name: "DNS Lookup", cat: "Technical",
 desc: "All DNS records: A, AAAA, MX, TXT, NS, CNAME, SOA, SRV and CAA.",
 fields: [T("domain", "Domain", "example.com"),
   SEL("record_type", "Record type",
     ["ALL", "A", "AAAA", "MX", "TXT", "NS", "CNAME", "SOA", "SRV", "CAA"])],
 sample: {domain: "example.com", record_type: "ALL"},
 run: async v => { const r = await api("/api/dns-lookup", v);
   const rows = r.records.map(x => [esc(x.type), esc(x.name),
     esc(x.value), x.ttl + "s"]);
   return jsonResult(r, `<p><b>${esc(r.domain)}</b> — ${r.record_count} records</p>`
     + table(rows, ["Type", "Name", "Value", "TTL"])
     + `<p class="muted">${esc(r.note)}</p>`); }},

{id: "robots-tester", icon: "🧪", name: "Robots.txt & Sitemap Tester",
 cat: "Technical",
 desc: "Fetch a site's robots.txt and sitemap.xml, test if a path is crawlable.",
 fields: [URLF("url", "Website URL"),
   T("user_agent", "User-agent to test", "*"),
   T("test_path", "Path to test", "/admin/")],
 sample: {url: "https://example.com", user_agent: "Googlebot",
   test_path: "/"},
 run: async v => { const r = await api("/api/robots-sitemap-test", v);
   const t = r.robots.test;
   let html = "<h3>robots.txt</h3>" + kv({
     url: r.robots.url, exists: r.robots.exists, status: r.robots.status,
     sitemaps_declared: r.robots.sitemaps_declared});
   html += `<p>Test: <b>${esc(t.user_agent)}</b> crawling <b>${esc(t.path)}</b> → `
     + (t.allowed ? '<span class="pass">✓ Allowed</span>'
                  : '<span class="fail">✗ Blocked</span>')
     + (t.matched_rule ? ` <span class="muted">(${esc(t.matched_rule)})</span>` : "")
     + "</p>";
   if (r.robots.content) html += pre(r.robots.content);
   html += "<h3>sitemap.xml</h3>" + kv({
     url: r.sitemap.url, exists: r.sitemap.exists, status: r.sitemap.status,
     type: r.sitemap.type, valid_xml: r.sitemap.valid_xml,
     url_count: r.sitemap.url_count, with_lastmod: r.sitemap.with_lastmod,
     child_sitemaps: r.sitemap.child_sitemaps, error: r.sitemap.error});
   if (r.sitemap.sample_urls && r.sitemap.sample_urls.length)
     html += "<h4>Sample URLs</h4>" + pre(r.sitemap.sample_urls.join("\n"));
   return jsonResult(r, html); }},
{id: "long-tail-keywords", icon: "🌱", name: "Keyword Ideas Generator", cat: "Keywords",
 desc: "Generate keyword ideas (ideas only, no search-volume data) from a seed keyword, audience and place.",
 fields: [T("keyword", "Seed keyword", "e.g. coffee shop"), T("topic", "Audience / place (optional)", "e.g. Dubai remote workers")],
 sample: {keyword: "coffee shop", topic: "Dubai remote workers"},
 run: v => {
   const k = (v.keyword || "").trim().toLowerCase().replace(/\s+/g, " ");
   if (!k) throw new Error("Enter a seed keyword.");
   const t = (v.topic || "").trim().toLowerCase().replace(/\s+/g, " ");
   const groups = {
     "Questions people ask": [`how to choose a ${k}`, `what makes a good ${k}`,
       `how much does ${k} cost`, `where is the best ${k}`, `when is ${k} open`],
     "Comparison / choosing": [`best ${k}`, `top rated ${k}`, `${k} reviews`,
       `${k} near me`, `affordable ${k}`, `${k} price list`],
     "Guides & tips": [`${k} guide for beginners`, `${k} tips`, `${k} checklist`,
       `${k} mistakes to avoid`, `${k} examples`]};
   if (t) {
     groups["For your audience / place"] = [`${k} for ${t}`, `best ${k} for ${t}`,
       `${k} ${t}`, `${t} ${k} guide`, `where ${t} go for ${k}`];
     groups["Questions people ask"].push(`best ${k} for ${t} near me`);
   }
   const text = "Keyword ideas for \"" + k + "\" (ideas only — no search-volume data)\n\n" +
     Object.entries(groups).map(([g, items]) =>
       g + ":\n" + [...new Set(items)].map(x => "- " + x).join("\n")).join("\n\n");
   return {html: mdHtml(text), text, raw: {keyword: k, audience: t, groups},
     download: {name: "keyword-ideas.txt", content: text}};
 }},

{id: "text-summarizer", icon: "✂️", name: "Text Summarizer", cat: "Content",
 desc: "Summarize long text with real AI (Gemini) into clear key sentences.",
 fields: [TA("text", "Your text"), SEL("count", "Summary sentences", ["3", "5", "8"])],
 sample: {text: SAMPLE_TEXT, count: "3"},
 run: async v => {
   if ((v.text || "").trim().length < 20) throw new Error("Enter at least a sentence or two.");
   const r = await api("/api/ai-text", {mode: "summarize", text: v.text, count: v.count});
   return aiResult(r.result, "summary.txt");
 }},

{id: "paraphrasing-tool", icon: "🔄", name: "Paraphrasing Tool", cat: "Content",
 desc: "Rewrite text in fresh, natural words with real AI (Gemini), same meaning.",
 fields: [TA("text", "Your text")],
 sample: {text: "This is a very good and important tool to help you improve your website quickly."},
 run: async v => {
   if ((v.text || "").trim().length < 20) throw new Error("Enter at least a sentence or two.");
   const r = await api("/api/ai-text", {mode: "paraphrase", text: v.text});
   return aiResult(r.result, "paraphrased.txt");
 }},

{id: "small-text-generator", icon: "ᵃ", name: "Small Text Generator", cat: "Content",
 desc: "Convert normal text into small superscript-style Unicode text for bios and posts.",
 fields: [T("text", "Your text", "Hello World")],
 sample: {text: "Hello World"},
 run: v => {
   const map = {a:"ᵃ",b:"ᵇ",c:"ᶜ",d:"ᵈ",e:"ᵉ",f:"ᶠ",g:"ᵍ",h:"ʰ",i:"ⁱ",j:"ʲ",k:"ᵏ",l:"ˡ",m:"ᵐ",n:"ⁿ",o:"ᵒ",p:"ᵖ",q:"۹",r:"ʳ",s:"ˢ",t:"ᵗ",u:"ᵘ",v:"ᵛ",w:"ʷ",x:"ˣ",y:"ʸ",z:"ᶻ","0":"⁰","1":"¹","2":"²","3":"³","4":"⁴","5":"⁵","6":"⁶","7":"⁷","8":"⁸","9":"⁹"};
   const out = (v.text || "").toLowerCase().split("").map(c => map[c] || c).join("");
   if (!out.trim()) throw new Error("Enter some text.");
   return codeResult(out);
 }},

{id: "invisible-character", icon: "👻", name: "Invisible Character Generator", cat: "Content",
 desc: "Generate invisible Unicode characters to copy for blank names, bios and messages.",
 fields: [SEL("count", "How many characters?", ["1", "5", "10", "50"])],
 sample: {count: "5"},
 run: v => codeResult("\u3164".repeat(parseInt(v.count, 10)),
   ["The characters above are invisible — tap Copy result to use them."])},

{id: "citation-generator", icon: "📚", name: "Citation Generator", cat: "Content",
 desc: "Create APA, MLA and Chicago citations for a web page in seconds.",
 fields: [T("author", "Author", "e.g. Smith, John"), T("title", "Page / article title"),
   T("site", "Website name"), URLF("url", "Page URL"), T("year", "Year", "2026")],
 sample: {author: "Smith, John", title: "SEO Tips for Beginners", site: "Example Blog",
   url: "https://example.com/seo-tips", year: "2026"},
 run: v => {
   if (!v.title || !v.url) throw new Error("Enter at least a title and URL.");
   const a = v.author || "Unknown author", y = v.year || new Date().getFullYear();
   const lines = [
     "APA: " + a + " (" + y + "). " + v.title + ". " + (v.site || "") + ". " + v.url,
     "MLA: " + a + ". “" + v.title + ".” " + (v.site || "") + ", " + y + ", " + v.url + ".",
     "Chicago: " + a + ". “" + v.title + ".” " + (v.site || "") + ". " + y + ". " + v.url + "."];
   return codeResult(lines.join("\n\n"));
 }},

{id: "remove-duplicate-lines", icon: "🧹", name: "Remove Duplicate Lines", cat: "Content",
 desc: "Clean lists by removing repeated lines, keeping the first copy of each.",
 fields: [TA("text", "Your list (one item per line)")],
 sample: {text: "apple\nbanana\napple\norange\nbanana"},
 run: v => {
   const lines = (v.text || "").split("\n");
   const seen = new Set(), out = [];
   lines.forEach(l => { const k = l.trim().toLowerCase();
     if (k && !seen.has(k)) { seen.add(k); out.push(l.trim()); } });
   if (!out.length) throw new Error("Enter at least one line.");
   return codeResult(out.join("\n"),
     ["Removed " + (lines.filter(l => l.trim()).length - out.length) + " duplicate line(s)."],
     {name: "unique-lines.txt", content: out.join("\n")});
 }},

{id: "sort-lines", icon: "↕️", name: "Sort Lines Alphabetically", cat: "Content",
 desc: "Sort any list A–Z or Z–A, with optional duplicate removal.",
 fields: [TA("text", "Your list (one item per line)"),
   SEL("order", "Order", ["A to Z", "Z to A"]), CHK("unique", "Remove duplicates")],
 sample: {text: "banana\napple\ncherry", order: "A to Z", unique: false},
 run: v => {
   let lines = (v.text || "").split("\n").map(l => l.trim()).filter(Boolean);
   if (!lines.length) throw new Error("Enter at least one line.");
   if (v.unique) lines = [...new Set(lines)];
   lines.sort((a, b) => a.localeCompare(b));
   if (v.order === "Z to A") lines.reverse();
   return codeResult(lines.join("\n"), [], {name: "sorted-lines.txt", content: lines.join("\n")});
 }},

{id: "find-and-replace", icon: "🔍", name: "Find and Replace Text", cat: "Content",
 desc: "Find every occurrence of a word or phrase and replace it in your text.",
 fields: [TA("text", "Your text"), T("find", "Find"), T("replace", "Replace with")],
 sample: {text: "I love cats. Cats are great.", find: "cats", replace: "dogs"},
 run: v => {
   if (!v.text || !v.find) throw new Error("Enter text and what to find.");
   const count = v.text.toLowerCase().split(v.find.toLowerCase()).length - 1;
   const out = v.text.replace(new RegExp(v.find.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi"), v.replace || "");
   return codeResult(out, ["Replaced " + count + " occurrence(s)."]);
 }},

{id: "lorem-ipsum-generator", icon: "📄", name: "Lorem Ipsum Generator", cat: "Content",
 desc: "Generate placeholder paragraphs, sentences or words for designs and mockups.",
 fields: [SEL("unit", "Generate", ["Paragraphs", "Sentences", "Words"]),
   SEL("count", "How many?", ["1", "3", "5", "10"])],
 sample: {unit: "Paragraphs", count: "3"},
 run: v => {
   const words = "lorem ipsum dolor sit amet consectetur adipiscing elit sed do eiusmod tempor incididunt ut labore et dolore magna aliqua enim ad minim veniam quis nostrud exercitation ullamco laboris nisi aliquip ex ea commodo consequat".split(" ");
   const rnd = n => Math.floor(Math.random() * n);
   const sentence = () => { const s = Array.from({length: 6 + rnd(8)}, () => words[rnd(words.length)]).join(" ");
     return s[0].toUpperCase() + s.slice(1) + "."; };
   const n = parseInt(v.count, 10);
   let out;
   if (v.unit === "Words") out = Array.from({length: n * 10}, () => words[rnd(words.length)]).join(" ");
   else if (v.unit === "Sentences") out = Array.from({length: n}, sentence).join(" ");
   else out = Array.from({length: n}, () => Array.from({length: 4}, sentence).join(" ")).join("\n\n");
   return codeResult(out, [], {name: "lorem-ipsum.txt", content: out});
 }},

{id: "image-resizer", icon: "↔️", name: "Image Resizer", cat: "Images",
 desc: "Resize JPG, PNG or WebP images to exact dimensions in your browser. Nothing is uploaded.",
 fields: [{k: "file", label: "Choose image", type: "file"},
   T("width", "New width (px)", "800"), T("height", "New height (px, optional)", ""),
   SEL("format", "Output format", ["image/jpeg", "image/png", "image/webp"])],
 sample: null,
 run: v => resizeImage(v, false)},

{id: "image-converter", icon: "🔁", name: "Image Converter", cat: "Images",
 desc: "Convert images between JPG, PNG and WebP in your browser. Nothing is uploaded.",
 fields: [{k: "file", label: "Choose image", type: "file"},
   SEL("format", "Convert to", ["image/png", "image/jpeg", "image/webp"])],
 sample: null,
 run: v => resizeImage({...v, width: "", height: ""}, true)},

{id: "favicon-generator", icon: "⭐", name: "Favicon Generator", cat: "Images",
 desc: "Create a favicon from a letter or emoji with your brand color, ready to download.",
 fields: [T("letter", "Letter or emoji", "S"), T("color", "Background color (hex)", "#111a33"),
   SEL("size", "Size", ["64", "128", "256", "512"])],
 sample: {letter: "S", color: "#111a33", size: "256"},
 run: v => new Promise((resolve, reject) => {
   const size = parseInt(v.size, 10) || 256;
   const canvas = document.createElement("canvas");
   canvas.width = canvas.height = size;
   const ctx = canvas.getContext("2d");
   ctx.fillStyle = /^#[0-9a-f]{6}$/i.test(v.color || "") ? v.color : "#111a33";
   ctx.beginPath(); ctx.roundRect(0, 0, size, size, size * 0.2); ctx.fill();
   ctx.fillStyle = "#ffffff"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
   ctx.font = "bold " + Math.round(size * 0.55) + "px system-ui, sans-serif";
   ctx.fillText((v.letter || "S").slice(0, 2), size / 2, size / 2 + size * 0.03);
   canvas.toBlob(blob => blob
     ? resolve({html: `<img class="preview-img" alt="Favicon preview" src="${URL.createObjectURL(blob)}"><p>Your ${size}×${size} favicon is ready — tap Download.</p>`,
         text: "favicon.png", raw: {size}, download: {name: "favicon.png", blob}})
     : reject(new Error("Could not create the favicon.")), "image/png");
 })},

{id: "domain-age-checker", icon: "🎂", name: "Domain Age Checker", cat: "Technical",
 desc: "Find when a domain was registered and exactly how old it is.",
 fields: [T("domain", "Domain", "example.com")],
 sample: {domain: "google.com"},
 run: async v => {
   const r = await api("/api/whois-lookup", v);
   if (!r.created) throw new Error("No registration date found for this domain.");
   const created = new Date(r.created), now = new Date();
   const days = Math.floor((now - created) / 86400000);
   const years = (days / 365.25).toFixed(1);
   return jsonResult({...r, age_days: days, age_years: years},
     stats({domain: r.domain, registered: r.created.slice(0, 10),
       age_years: years + " years", age_days: days,
       registrar: r.registrar || "—", expires: (r.expires || "").slice(0, 10) || "—"}));
 }},

{id: "redirect-checker", icon: "↪️", name: "Redirect Checker", cat: "Technical",
 desc: "Follow a URL's redirect chain and see every hop, status code and final destination.",
 fields: [URLF("url", "Website URL", "http://example.com")],
 sample: {url: "http://example.com"},
 run: async v => {
   const r = await api("/api/status-checker", v);
   const hops = (r.redirects || []).map((x, i) =>
     `<li>Hop ${i + 1}: ${esc(typeof x === "string" ? x : (x.url || JSON.stringify(x)))}</li>`).join("");
   return jsonResult(r, stats({final_status: r.status, redirects: r.redirect_count || 0,
     response_time_ms: r.response_time_ms, https: r.https ? "Yes" : "No"}) +
     (hops ? "<h3>Redirect chain</h3><ul>" + hops + "</ul>"
           : "<p>No redirects — the URL loads directly.</p>"));
 }},

{id: "what-is-my-browser", icon: "🌐", name: "What Is My Browser?", cat: "Technical",
 desc: "See your browser, device, screen size, language and connection details instantly.",
 fields: [],
 sample: {},
 run: () => {
   const info = {browser: navigator.userAgent, language: navigator.language,
     platform: navigator.platform || "—",
     screen: screen.width + "×" + screen.height,
     window: innerWidth + "×" + innerHeight,
     online: navigator.onLine ? "Yes" : "No",
     cookies_enabled: navigator.cookieEnabled ? "Yes" : "No",
     touch_points: navigator.maxTouchPoints || 0,
     timezone: Intl.DateTimeFormat().resolvedOptions().timeZone};
   return jsonResult(info, kv(info));
 }},

{id: "password-generator", icon: "🔐", name: "Password Generator", cat: "Technical",
 desc: "Generate strong random passwords with letters, numbers and symbols.",
 fields: [SEL("length", "Length", ["12", "16", "20", "32"]),
   CHK("symbols", "Include symbols"), SEL("count", "How many?", ["1", "5", "10"])],
 sample: {length: "16", symbols: true, count: "5"},
 run: v => {
   let chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";
   if (v.symbols) chars += "!@#$%^&*()-_=+";
   const make = () => Array.from(crypto.getRandomValues(new Uint32Array(parseInt(v.length, 10))),
     n => chars[n % chars.length]).join("");
   const out = Array.from({length: parseInt(v.count, 10)}, make).join("\n");
   return codeResult(out, ["Store passwords in a password manager — never reuse them."]);
 }},

{id: "hash-generator", icon: "🧬", name: "Hash Generator (SHA)", cat: "Technical",
 desc: "Generate SHA-1, SHA-256, SHA-384 and SHA-512 hashes of any text.",
 fields: [TA("text", "Your text")],
 sample: {text: "hello world"},
 run: async v => {
   if (!(v.text || "").trim()) throw new Error("Enter some text.");
   const data = new TextEncoder().encode(v.text);
   const lines = [];
   for (const algo of ["SHA-1", "SHA-256", "SHA-384", "SHA-512"]) {
     const buf = await crypto.subtle.digest(algo, data);
     lines.push(algo + ": " + [...new Uint8Array(buf)]
       .map(b => b.toString(16).padStart(2, "0")).join(""));
   }
   return codeResult(lines.join("\n\n"));
 }},

{id: "base64-codec", icon: "🔤", name: "Base64 Encoder / Decoder", cat: "Technical",
 desc: "Encode text to Base64 or decode Base64 back to text, Unicode-safe.",
 fields: [TA("text", "Your text"), SEL("mode", "Mode", ["Encode", "Decode"])],
 sample: {text: "Hello SEO Tools!", mode: "Encode"},
 run: v => {
   if (!(v.text || "").trim()) throw new Error("Enter some text.");
   try {
     const out = v.mode === "Encode"
       ? btoa(String.fromCharCode(...new TextEncoder().encode(v.text)))
       : new TextDecoder().decode(Uint8Array.from(atob(v.text.trim()), c => c.charCodeAt(0)));
     return codeResult(out);
   } catch (e) { throw new Error("That is not valid Base64 text."); }
 }},

{id: "text-to-binary", icon: "01", name: "Text to Binary Converter", cat: "Technical",
 desc: "Convert any text into binary code (0s and 1s).",
 fields: [T("text", "Your text", "Hi")],
 sample: {text: "Hi"},
 run: v => {
   if (!(v.text || "").trim()) throw new Error("Enter some text.");
   return codeResult([...new TextEncoder().encode(v.text)]
     .map(b => b.toString(2).padStart(8, "0")).join(" "));
 }},

{id: "binary-to-text", icon: "10", name: "Binary to Text Converter", cat: "Technical",
 desc: "Convert binary code back into readable text.",
 fields: [TA("text", "Binary code", "01001000 01101001")],
 sample: {text: "01001000 01101001"},
 run: v => {
   const parts = (v.text || "").trim().split(/\s+/).filter(Boolean);
   if (!parts.length || parts.some(p => !/^[01]{1,8}$/.test(p)))
     throw new Error("Enter binary groups like 01001000 01101001.");
   return codeResult(new TextDecoder().decode(
     Uint8Array.from(parts, p => parseInt(p, 2))));
 }},

{id: "json-formatter", icon: "🧾", name: "JSON Formatter & Validator", cat: "Technical",
 desc: "Format, beautify and validate JSON, with clear errors when it is invalid.",
 fields: [TA("text", "Your JSON")],
 sample: {text: '{"name":"SEO Tools","tools":52,"free":true}'},
 run: v => {
   try {
     const parsed = JSON.parse(v.text);
     const pretty = JSON.stringify(parsed, null, 2);
     return codeResult(pretty, ["✓ Valid JSON"], {name: "formatted.json", content: pretty, type: "application/json"});
   } catch (e) { throw new Error("Invalid JSON: " + e.message); }
 }},

{id: "age-calculator", icon: "🎈", name: "Age Calculator", cat: "Calculators",
 desc: "Calculate exact age in years, months and days from a date of birth.",
 fields: [T("dob", "Date of birth (YYYY-MM-DD)", "2000-01-15")],
 sample: {dob: "2000-01-15"},
 run: v => {
   const dob = new Date(v.dob);
   if (isNaN(dob) || dob > new Date()) throw new Error("Enter a valid past date like 2000-01-15.");
   const now = new Date();
   let y = now.getFullYear() - dob.getFullYear();
   let m = now.getMonth() - dob.getMonth();
   let d = now.getDate() - dob.getDate();
   if (d < 0) { m--; d += new Date(now.getFullYear(), now.getMonth(), 0).getDate(); }
   if (m < 0) { y--; m += 12; }
   const totalDays = Math.floor((now - dob) / 86400000);
   return jsonResult({years: y, months: m, days: d, total_days: totalDays},
     stats({age: y + " years " + m + " months " + d + " days",
       total_days: totalDays, total_weeks: Math.floor(totalDays / 7)}));
 }},

{id: "percentage-calculator", icon: "％", name: "Percentage Calculator", cat: "Calculators",
 desc: "Percentage change between two values, plus X% of Y.",
 fields: [T("a", "Original value", "4200"), T("b", "New value", "4830"),
   T("pct", "Percent (%) for X% of Y", "15"), T("of", "Value Y for X% of Y", "200")],
 sample: {a: "4200", b: "4830", pct: "15", of: "200"},
 run: v => {
   const a = parseFloat(v.a), b = parseFloat(v.b);
   const pct = parseFloat(v.pct), of = parseFloat(v.of);
   const out = {};
   if (!isNaN(a) && !isNaN(b) && a !== 0) {
     const change = (b - a) / Math.abs(a) * 100;
     out.change = `${a.toLocaleString()} → ${b.toLocaleString()} is a ${Math.abs(change).toFixed(2)}% ${change >= 0 ? "increase" : "decrease"} (${change >= 0 ? "+" : ""}${(b - a).toLocaleString()})`;
     if (b !== 0) out.share = `${a.toLocaleString()} is ${(a / b * 100).toFixed(2)}% of ${b.toLocaleString()}`;
   }
   if (!isNaN(pct) && !isNaN(of))
     out.percent_of = `${pct}% of ${of.toLocaleString()} = ${(pct / 100 * of).toLocaleString(undefined, {maximumFractionDigits: 2})}`;
   if (!Object.keys(out).length) throw new Error("Enter original and new values, or a percent and a value.");
   return jsonResult(out, stats(out));
 }},

{id: "bmi-calculator", icon: "⚖️", name: "BMI Calculator", cat: "Calculators",
 desc: "Calculate Body Mass Index (metric or imperial), with healthy weight range.",
 fields: [SEL("units", "Units", ["Metric (cm, kg)", "Imperial (inches, lb)"]),
   T("height", "Height (cm or inches)", "175"), T("weight", "Weight (kg or lb)", "70")],
 sample: {units: "Metric (cm, kg)", height: "175", weight: "70"},
 run: v => {
   let h = parseFloat(v.height), w = parseFloat(v.weight);
   if (!(h > 0) || !(w > 0)) throw new Error("Enter your height and weight.");
   const imperial = String(v.units).startsWith("Imperial");
   if (imperial) { h = h * 2.54; w = w * 0.45359237; }
   const hm = h / 100, bmi = w / (hm * hm);
   const cat = bmi < 18.5 ? "Underweight" : bmi < 25 ? "Healthy weight"
     : bmi < 30 ? "Overweight" : "Obese";
   const lo = 18.5 * hm * hm, hi = 24.9 * hm * hm;
   const fmtW = kg => imperial ? (kg / 0.45359237).toFixed(1) + " lb" : kg.toFixed(1) + " kg";
   return jsonResult({bmi: +bmi.toFixed(1), category: cat,
       healthy_range: fmtW(lo) + " – " + fmtW(hi)},
     stats({bmi: bmi.toFixed(1), category: cat,
       healthy_weight_range: fmtW(lo) + " – " + fmtW(hi)}) +
     '<p class="muted">BMI is a general guide only, not medical advice. Talk to a health professional for personal advice.</p>');
 }},

{id: "hours-calculator", icon: "⏰", name: "Hours Calculator", cat: "Calculators",
 desc: "Add up work hours between start and end times, with break time removed.",
 fields: [T("start", "Start time (HH:MM)", "09:00"), T("end", "End time (HH:MM)", "17:30"),
   T("break", "Break (minutes)", "30")],
 sample: {start: "09:00", end: "17:30", break: "30"},
 run: v => {
   const parse = s => { const m = /^(\d{1,2}):(\d{2})$/.exec(s || "");
     return m ? (+m[1]) * 60 + (+m[2]) : null; };
   const s = parse(v.start), e = parse(v.end);
   if (s === null || e === null) throw new Error("Enter times like 09:00 and 17:30.");
   let mins = e - s; if (mins < 0) mins += 1440;
   mins -= parseInt(v.break, 10) || 0;
   if (mins < 0) throw new Error("Break is longer than the shift.");
   return jsonResult({minutes: mins, hours: +(mins / 60).toFixed(2)},
     stats({total: Math.floor(mins / 60) + "h " + (mins % 60) + "m",
       decimal_hours: (mins / 60).toFixed(2)}));
 }},

{id: "merge-pdf", icon: "📑", name: "Merge PDF", cat: "PDF",
 desc: "Combine two or more PDF files into one PDF, in your browser. Files are never uploaded.",
 fields: [{k: "files", label: "Choose PDF files (2 or more)", type: "file", accept: "application/pdf", multiple: true}],
 sample: null,
 run: async v => {
   const files = v.files || [];
   if (files.length < 2) throw new Error("Choose at least 2 PDF files.");
   const {PDFDocument} = await loadPdfLib();
   const out = await PDFDocument.create();
   for (const f of files) {
     const src = await PDFDocument.load(await f.arrayBuffer());
     (await out.copyPages(src, src.getPageIndices())).forEach(p => out.addPage(p));
   }
   return pdfResult(await out.save(), "merged.pdf",
     `Merged ${files.length} files into ${out.getPageCount()} pages.`);
 }},

{id: "split-pdf", icon: "✂️", name: "Split PDF / Extract Pages", cat: "PDF",
 desc: "Extract selected pages from a PDF into a new file, in your browser. Nothing is uploaded.",
 fields: [{k: "file", label: "Choose PDF file", type: "file", accept: "application/pdf"},
   T("pages", "Pages to keep (e.g. 1-3, 5)", "1-3")],
 sample: null,
 run: async v => {
   const src = await loadPdf(v.file);
   const total = src.getPageCount();
   const keep = parsePageRange(v.pages, total);
   if (!keep.length) throw new Error(`Enter pages between 1 and ${total}, e.g. 1-3, 5.`);
   const {PDFDocument} = await loadPdfLib();
   const out = await PDFDocument.create();
   (await out.copyPages(src, keep)).forEach(p => out.addPage(p));
   return pdfResult(await out.save(), "extracted-pages.pdf",
     `Extracted ${keep.length} of ${total} pages.`);
 }},

{id: "rotate-pdf", icon: "🔃", name: "Rotate PDF", cat: "PDF",
 desc: "Rotate every page of a PDF by 90, 180 or 270 degrees, in your browser.",
 fields: [{k: "file", label: "Choose PDF file", type: "file", accept: "application/pdf"},
   SEL("angle", "Rotate by", ["90", "180", "270"])],
 sample: null,
 run: async v => {
   const {degrees} = await loadPdfLib();
   const doc = await loadPdf(v.file);
   doc.getPages().forEach(p => p.setRotation(degrees((p.getRotation().angle + parseInt(v.angle, 10)) % 360)));
   return pdfResult(await doc.save(), "rotated.pdf",
     `Rotated ${doc.getPageCount()} page(s) by ${v.angle}°.`);
 }},

{id: "compress-pdf", icon: "🗜️", name: "Compress PDF", cat: "PDF",
 desc: "Reduce PDF file size by re-saving with compressed structure, in your browser.",
 fields: [{k: "file", label: "Choose PDF file", type: "file", accept: "application/pdf"}],
 sample: null,
 run: async v => {
   const doc = await loadPdf(v.file);
   const bytes = await doc.save({useObjectStreams: true});
   const before = v.file.size, after = bytes.length;
   const pct = before ? Math.max(0, Math.round((1 - after / before) * 100)) : 0;
   return pdfResult(bytes, "compressed.pdf",
     `Size: ${(before/1024).toFixed(1)} KB → ${(after/1024).toFixed(1)} KB (${pct}% smaller).` +
     (pct === 0 ? " This PDF was already well compressed." : ""));
 }},

{id: "jpg-to-pdf", icon: "🖼️", name: "JPG to PDF", cat: "PDF",
 desc: "Convert JPG or PNG images into a PDF, one image per page, in your browser.",
 fields: [{k: "files", label: "Choose images (JPG or PNG)", type: "file", accept: "image/jpeg,image/png", multiple: true}],
 sample: null,
 run: async v => {
   const files = v.files || [];
   if (!files.length) throw new Error("Choose at least one JPG or PNG image.");
   const {PDFDocument} = await loadPdfLib();
   const doc = await PDFDocument.create();
   for (const f of files) {
     const bytes = await f.arrayBuffer();
     const img = f.type === "image/png" ? await doc.embedPng(bytes) : await doc.embedJpg(bytes);
     const page = doc.addPage([img.width, img.height]);
     page.drawImage(img, {x: 0, y: 0, width: img.width, height: img.height});
   }
   return pdfResult(await doc.save(), "images.pdf",
     `Created a ${doc.getPageCount()}-page PDF from ${files.length} image(s).`);
 }},

{id: "pdf-to-jpg", icon: "📸", name: "PDF to JPG", cat: "PDF",
 desc: "Convert the first page of a PDF into a JPG image, in your browser.",
 fields: [{k: "file", label: "Choose PDF file", type: "file", accept: "application/pdf"},
   T("page", "Page number", "1")],
 sample: null,
 run: async v => {
   if (!v.file) throw new Error("Choose a PDF file first.");
   const pdfjs = await loadPdfJs();
   const doc = await pdfjs.getDocument({data: await v.file.arrayBuffer()}).promise;
   const n = Math.min(Math.max(1, parseInt(v.page, 10) || 1), doc.numPages);
   const page = await doc.getPage(n);
   const viewport = page.getViewport({scale: 2});
   const canvas = document.createElement("canvas");
   canvas.width = viewport.width; canvas.height = viewport.height;
   await page.render({canvasContext: canvas.getContext("2d"), viewport}).promise;
   return new Promise((resolve, reject) => canvas.toBlob(blob => blob
     ? resolve({html: `<img class="preview-img" alt="PDF page preview" src="${URL.createObjectURL(blob)}"><p>Page ${n} of ${doc.numPages} converted — tap Download.</p>`,
         text: "page-" + n + ".jpg", raw: {page: n, pages: doc.numPages},
         download: {name: "pdf-page-" + n + ".jpg", blob}})
     : reject(new Error("Could not convert that page.")), "image/jpeg", 0.92));
 }},

{id: "pdf-to-text", icon: "📝", name: "PDF to Text", cat: "PDF",
 desc: "Extract all text from a PDF file, in your browser. Files are never uploaded.",
 fields: [{k: "file", label: "Choose PDF file", type: "file", accept: "application/pdf"}],
 sample: null,
 run: async v => {
   if (!v.file) throw new Error("Choose a PDF file first.");
   const pdfjs = await loadPdfJs();
   const doc = await pdfjs.getDocument({data: await v.file.arrayBuffer()}).promise;
   const parts = [];
   for (let i = 1; i <= doc.numPages; i++) {
     const tc = await (await doc.getPage(i)).getTextContent();
     parts.push(tc.items.map(it => it.str).join(" "));
   }
   const text = parts.join("\n\n").trim();
   if (!text) throw new Error("No text found — this PDF may be scanned images (needs OCR).");
   return codeResult(text, [`Extracted text from ${doc.numPages} page(s).`],
     {name: "extracted-text.txt", content: text});
 }},

{id: "text-to-pdf", icon: "📄", name: "Text to PDF", cat: "PDF",
 desc: "Turn typed or pasted text into a clean, downloadable PDF document.",
 fields: [T("title", "Document title", "My Document"), TA("text", "Your text")],
 sample: {title: "My Document", text: SAMPLE_TEXT},
 run: async v => {
   if (!(v.text || "").trim()) throw new Error("Enter some text.");
   const {PDFDocument, StandardFonts, rgb} = await loadPdfLib();
   const doc = await PDFDocument.create();
   const font = await doc.embedFont(StandardFonts.Helvetica);
   const bold = await doc.embedFont(StandardFonts.HelveticaBold);
   const wrap = (text, f, size, max) => {
     const lines = [];
     text.split("\n").forEach(par => {
       let line = "";
       par.split(/\s+/).forEach(w => {
         if (f.widthOfTextAtSize(line + " " + w, size) > max && line) { lines.push(line); line = w; }
         else line = line ? line + " " + w : w;
       });
       lines.push(line);
     });
     return lines;
   };
   let page = doc.addPage([595, 842]), y = 790;
   if (v.title) { page.drawText(v.title.slice(0, 80), {x: 50, y, size: 20, font: bold, color: rgb(0.07, 0.1, 0.2)}); y -= 36; }
   for (const line of wrap(v.text, font, 12, 495)) {
     if (y < 60) { page = doc.addPage([595, 842]); y = 790; }
     if (line) page.drawText(line.replace(/[^\x20-\x7E]/g, ""), {x: 50, y, size: 12, font});
     y -= 18;
   }
   return pdfResult(await doc.save(), "document.pdf",
     `Created a ${doc.getPageCount()}-page PDF.`);
 }},

{id: "fancy-text-generator", icon: "✨", name: "Fancy Text Generator", cat: "Content",
 desc: "Turn plain text into fancy Unicode styles for Instagram, TikTok and social media bios.",
 fields: [T("text", "Your text", "Hello World")],
 sample: {text: "Hello World"},
 run: v => {
   const t = (v.text || "").trim();
   if (!t) throw new Error("Enter some text.");
   const style = (upper, lower, digit) => [...t].map(c => {
     if (c >= "A" && c <= "Z") return String.fromCodePoint(upper + c.charCodeAt(0) - 65);
     if (c >= "a" && c <= "z") return String.fromCodePoint(lower + c.charCodeAt(0) - 97);
     if (digit && c >= "0" && c <= "9") return String.fromCodePoint(digit + c.charCodeAt(0) - 48);
     return c;
   }).join("");
   const lines = [
     "Bold: " + style(0x1D400, 0x1D41A, 0x1D7CE),
     "Italic: " + style(0x1D434, 0x1D44E, 0),
     "Script: " + style(0x1D49C, 0x1D4B6, 0),
     "Double-struck: " + style(0x1D538, 0x1D552, 0x1D7D8),
     "Monospace: " + style(0x1D670, 0x1D68A, 0x1D7F6),
     "Circled: " + [...t.toUpperCase()].map(c =>
       c >= "A" && c <= "Z" ? String.fromCodePoint(0x24B6 + c.charCodeAt(0) - 65) : c).join(""),
     "Strikethrough: " + [...t].map(c => c + "\u0336").join(""),
     "Underline: " + [...t].map(c => c + "\u0332").join("")];
   return codeResult(lines.join("\n\n"));
 }},

{id: "morse-code-converter", icon: "📡", name: "Morse Code Converter", cat: "Content",
 desc: "Convert text to Morse code, or Morse code back to text, instantly.",
 fields: [TA("text", "Text or Morse code"), SEL("mode", "Mode", ["Text to Morse", "Morse to Text"])],
 sample: {text: "SOS SEO", mode: "Text to Morse"},
 run: v => {
   const map = {A:".-",B:"-...",C:"-.-.",D:"-..",E:".",F:"..-.",G:"--.",H:"....",I:"..",J:".---",K:"-.-",L:".-..",M:"--",N:"-.",O:"---",P:".--.",Q:"--.-",R:".-.",S:"...",T:"-",U:"..-",V:"...-",W:".--",X:"-..-",Y:"-.--",Z:"--..","1":".----","2":"..---","3":"...--","4":"....-","5":".....","6":"-....","7":"--...","8":"---..","9":"----.","0":"-----"};
   if (!(v.text || "").trim()) throw new Error("Enter text or Morse code.");
   if (v.mode === "Text to Morse")
     return codeResult(v.text.toUpperCase().split(" ").map(w =>
       [...w].map(c => map[c] || "").filter(Boolean).join(" ")).join(" / "));
   const rev = Object.fromEntries(Object.entries(map).map(([k, val]) => [val, k]));
   return codeResult(v.text.trim().split(/\s*\/\s*/).map(w =>
     w.split(/\s+/).map(c => rev[c] || "?").join("")).join(" "));
 }},

{id: "reverse-text", icon: "↩️", name: "Reverse Text Generator", cat: "Content",
 desc: "Flip text backwards, reverse each word, or reverse the order of lines.",
 fields: [TA("text", "Your text"), SEL("mode", "Mode", ["Reverse everything", "Reverse each word", "Reverse line order"])],
 sample: {text: "SEO tools are great", mode: "Reverse everything"},
 run: v => {
   if (!(v.text || "").trim()) throw new Error("Enter some text.");
   const out = v.mode === "Reverse each word"
     ? v.text.split("\n").map(l => l.split(" ").map(w => [...w].reverse().join("")).join(" ")).join("\n")
     : v.mode === "Reverse line order"
       ? v.text.split("\n").reverse().join("\n")
       : [...v.text].reverse().join("");
   return codeResult(out);
 }},

{id: "remove-extra-spaces", icon: "🧽", name: "Remove Extra Spaces", cat: "Content",
 desc: "Clean messy text: remove extra spaces, empty lines and line breaks in one click.",
 fields: [TA("text", "Your text"), CHK("lines", "Also remove line breaks")],
 sample: {text: "Hello    world.\n\n\nThis   is   messy text.", lines: false},
 run: v => {
   if (!(v.text || "").trim()) throw new Error("Enter some text.");
   let out = v.text.replace(/[ \t]+/g, " ").replace(/ +\n/g, "\n")
     .replace(/\n{3,}/g, "\n\n").trim();
   if (v.lines) out = out.replace(/\s*\n\s*/g, " ");
   return codeResult(out, [], {name: "clean-text.txt", content: out});
 }},

{id: "text-repeater", icon: "🔁", name: "Text Repeater", cat: "Content",
 desc: "Repeat any text, word or emoji many times with your chosen separator.",
 fields: [T("text", "Text to repeat", "Hello"), SEL("count", "How many times?", ["5", "10", "50", "100", "500"]),
   SEL("sep", "Separator", ["Space", "New line", "Comma", "None"])],
 sample: {text: "Hello", count: "10", sep: "Space"},
 run: v => {
   if (!(v.text || "").trim()) throw new Error("Enter text to repeat.");
   const sep = {"Space": " ", "New line": "\n", "Comma": ", ", "None": ""}[v.sep];
   const out = Array(parseInt(v.count, 10)).fill(v.text).join(sep);
   return codeResult(out, [], {name: "repeated-text.txt", content: out});
 }},

{id: "text-compare", icon: "⚖️", name: "Text Compare / Diff Checker", cat: "Content",
 desc: "Compare two texts and see which words were added or removed between versions.",
 fields: [TA("a", "Original text"), TA("b", "New text")],
 sample: {a: "SEO tools help websites rank higher", b: "SEO tools help websites rank much higher on Google"},
 run: v => {
   const A = (v.a || "").split(/\s+/).filter(Boolean);
   const B = (v.b || "").split(/\s+/).filter(Boolean);
   if (!A.length || !B.length) throw new Error("Enter both texts.");
   const setA = new Set(A.map(w => w.toLowerCase())), setB = new Set(B.map(w => w.toLowerCase()));
   const added = [...new Set(B.filter(w => !setA.has(w.toLowerCase())))];
   const removed = [...new Set(A.filter(w => !setB.has(w.toLowerCase())))];
   const same = A.filter(w => setB.has(w.toLowerCase())).length;
   return jsonResult({added, removed, words_a: A.length, words_b: B.length},
     stats({words_original: A.length, words_new: B.length, common_words: same}) +
     "<h3>Added words</h3>" + pre(added.join(", ") || "None") +
     "<h3>Removed words</h3>" + pre(removed.join(", ") || "None"));
 }},

{id: "crop-image", icon: "✂️", name: "Crop Image", cat: "Images",
 desc: "Crop images to square, 16:9, 4:5 and other ratios for social media, in your browser.",
 fields: [{k: "file", label: "Choose image", type: "file"},
   SEL("ratio", "Crop ratio", ["1:1 Square", "16:9 Wide", "9:16 Story/Reel", "4:5 Portrait", "4:3"])],
 sample: null,
 run: v => editImage(v, (img, canvas, ctx) => {
   const [rw, rh] = v.ratio.split(" ")[0].split(":").map(Number);
   const target = rw / rh, src = img.naturalWidth / img.naturalHeight;
   let w = img.naturalWidth, h = img.naturalHeight;
   if (src > target) w = Math.round(h * target); else h = Math.round(w / target);
   canvas.width = w; canvas.height = h;
   ctx.drawImage(img, (img.naturalWidth - w) / 2, (img.naturalHeight - h) / 2, w, h, 0, 0, w, h);
   return `Cropped to ${w}×${h}px (${v.ratio}).`;
 })},

{id: "rotate-flip-image", icon: "🔄", name: "Rotate & Flip Image", cat: "Images",
 desc: "Rotate images 90, 180 or 270 degrees, or flip them horizontally and vertically.",
 fields: [{k: "file", label: "Choose image", type: "file"},
   SEL("mode", "Action", ["Rotate 90°", "Rotate 180°", "Rotate 270°", "Flip horizontal", "Flip vertical"])],
 sample: null,
 run: v => editImage(v, (img, canvas, ctx) => {
   const W = img.naturalWidth, H = img.naturalHeight;
   const swap = v.mode.includes("90") || v.mode.includes("270");
   canvas.width = swap ? H : W; canvas.height = swap ? W : H;
   ctx.translate(canvas.width / 2, canvas.height / 2);
   if (v.mode === "Rotate 90°") ctx.rotate(Math.PI / 2);
   else if (v.mode === "Rotate 180°") ctx.rotate(Math.PI);
   else if (v.mode === "Rotate 270°") ctx.rotate(-Math.PI / 2);
   else if (v.mode === "Flip horizontal") ctx.scale(-1, 1);
   else ctx.scale(1, -1);
   ctx.drawImage(img, -W / 2, -H / 2);
   return `${v.mode} done: ${canvas.width}×${canvas.height}px.`;
 })},

{id: "image-filters", icon: "🎨", name: "Image Filters", cat: "Images",
 desc: "Apply grayscale, sepia, invert, blur and brightness filters to any image.",
 fields: [{k: "file", label: "Choose image", type: "file"},
   SEL("filter", "Filter", ["Grayscale", "Sepia", "Invert", "Blur", "Brighten", "High contrast"])],
 sample: null,
 run: v => editImage(v, (img, canvas, ctx) => {
   canvas.width = img.naturalWidth; canvas.height = img.naturalHeight;
   ctx.filter = {"Grayscale": "grayscale(1)", "Sepia": "sepia(0.8)", "Invert": "invert(1)",
     "Blur": "blur(4px)", "Brighten": "brightness(1.3)", "High contrast": "contrast(1.5)"}[v.filter];
   ctx.drawImage(img, 0, 0);
   return `${v.filter} filter applied.`;
 })},

{id: "add-text-to-image", icon: "✍️", name: "Add Text to Image", cat: "Images",
 desc: "Add a caption or watermark text to your image for social media posts.",
 fields: [{k: "file", label: "Choose image", type: "file"},
   T("text", "Your text", "Your caption"), SEL("pos", "Position", ["Bottom", "Top", "Center"]),
   T("color", "Text color (hex)", "#ffffff")],
 sample: null,
 run: v => editImage(v, (img, canvas, ctx) => {
   canvas.width = img.naturalWidth; canvas.height = img.naturalHeight;
   ctx.drawImage(img, 0, 0);
   const size = Math.max(20, Math.round(canvas.width / 18));
   ctx.font = `bold ${size}px system-ui, sans-serif`;
   ctx.textAlign = "center";
   ctx.fillStyle = /^#[0-9a-f]{6}$/i.test(v.color || "") ? v.color : "#ffffff";
   ctx.strokeStyle = "rgba(0,0,0,0.6)"; ctx.lineWidth = Math.max(2, size / 12);
   const y = v.pos === "Top" ? size + 16 : v.pos === "Center" ? canvas.height / 2 : canvas.height - 24;
   const text = (v.text || "").slice(0, 80);
   ctx.strokeText(text, canvas.width / 2, y);
   ctx.fillText(text, canvas.width / 2, y);
   return "Text added to your image.";
 })},

{id: "image-to-base64", icon: "🔣", name: "Image to Base64", cat: "Images",
 desc: "Convert an image to a Base64 data string for HTML, CSS or email embedding.",
 fields: [{k: "file", label: "Choose image", type: "file"}],
 sample: null,
 run: v => new Promise((resolve, reject) => {
   if (!v.file) return reject(new Error("Choose an image first."));
   const reader = new FileReader();
   reader.onload = () => resolve(codeResult(String(reader.result),
     [`${(v.file.size/1024).toFixed(1)} KB image converted.`],
     {name: "image-base64.txt", content: String(reader.result)}));
   reader.onerror = () => reject(new Error("Could not read that image."));
   reader.readAsDataURL(v.file);
 })},

{id: "compress-image-to-size", icon: "🎯", name: "Compress Image to Target Size", cat: "Images",
 desc: "Compress JPG images to under 20KB, 50KB, 100KB or 200KB for forms and uploads.",
 fields: [{k: "file", label: "Choose image", type: "file"},
   SEL("target", "Target size", ["20", "50", "100", "200"])],
 sample: null,
 run: v => new Promise((resolve, reject) => {
   if (!v.file) return reject(new Error("Choose an image first."));
   const img = new Image(), url = URL.createObjectURL(v.file);
   img.onload = () => {
     URL.revokeObjectURL(url);
     const targetBytes = parseInt(v.target, 10) * 1024;
     let scale = 1, quality = 0.92, tries = 0;
     const attempt = () => {
       const canvas = document.createElement("canvas");
       canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
       canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
       const ctx = canvas.getContext("2d");
       ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, canvas.width, canvas.height);
       ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
       canvas.toBlob(blob => {
         if (!blob) return reject(new Error("Could not compress that image."));
         if (blob.size <= targetBytes || tries++ > 14) {
           resolve({html: `<img class="preview-img" alt="Compressed image preview" src="${URL.createObjectURL(blob)}"><p>Done: ${(blob.size/1024).toFixed(1)} KB (${canvas.width}×${canvas.height}px) — tap Download.</p>`,
             text: canvas.width + "x" + canvas.height,
             raw: {bytes: blob.size, width: canvas.width, height: canvas.height},
             download: {name: "compressed-" + v.target + "kb.jpg", blob}});
         } else {
           if (quality > 0.35) quality -= 0.12; else scale *= 0.8;
           attempt();
         }
       }, "image/jpeg", quality);
     };
     attempt();
   };
   img.onerror = () => reject(new Error("Could not read that image."));
   img.src = url;
 })},
{id: "loan-calculator", icon: "🏦", name: "Loan / EMI Calculator", cat: "Calculators",
 desc: "Calculate monthly loan payments (EMI), total interest and total repayment.",
 fields: [CUR(), T("amount", "Loan amount", "100000"), T("rate", "Annual interest rate (%)", "5"),
   T("years", "Loan term", "5"), SEL("termUnit", "Term unit", ["Years", "Months"])],
 sample: {currency: "$", amount: "100000", rate: "5", years: "5", termUnit: "Years"},
 run: v => {
   const P = parseFloat(v.amount), r = parseFloat(v.rate) / 1200, n = v.termUnit === "Months" ? parseFloat(v.years) : parseFloat(v.years) * 12;
   if (!(P > 0) || isNaN(r) || r < 0 || !(n > 0)) throw new Error("Enter a positive amount, a rate of 0 or more, and years above 0.");
   const emi = r === 0 ? P / n : P * r * Math.pow(1 + r, n) / (Math.pow(1 + r, n) - 1);
   const total = emi * n;
   const money = x => x.toLocaleString(undefined, {maximumFractionDigits: 2});
   return jsonResult({monthly_payment: +emi.toFixed(2), total_interest: +(total - P).toFixed(2), total_payment: +total.toFixed(2)},
     stats({monthly_payment: fmtMoney(v, emi), total_interest: fmtMoney(v, total - P), total_payment: fmtMoney(v, total)}));
 }},

{id: "compound-interest-calculator", icon: "📈", name: "Compound Interest Calculator", cat: "Calculators",
 desc: "See how savings grow with compound interest over months and years.",
 fields: [CUR(), T("principal", "Starting amount", "10000"), T("rate", "Annual interest rate (%)", "8"),
   T("years", "Years", "10"), SEL("freq", "Compounded", ["Yearly", "Monthly", "Daily"])],
 sample: {currency: "$", principal: "10000", rate: "8", years: "10", freq: "Monthly"},
 run: v => {
   const P = parseFloat(v.principal), r = parseFloat(v.rate) / 100, y = parseFloat(v.years);
   if (!P || isNaN(r) || !y) throw new Error("Enter amount, rate and years.");
   const m = {"Yearly": 1, "Monthly": 12, "Daily": 365}[v.freq];
   const total = P * Math.pow(1 + r / m, m * y);
   const money = x => x.toLocaleString(undefined, {maximumFractionDigits: 2});
   return jsonResult({final_amount: +total.toFixed(2), interest_earned: +(total - P).toFixed(2)},
     stats({final_amount: fmtMoney(v, total), interest_earned: fmtMoney(v, total - P), starting_amount: fmtMoney(v, P)}));
 }},

{id: "discount-calculator", icon: "🏷️", name: "Discount Calculator", cat: "Calculators",
 desc: "Calculate sale prices, discount amounts and how much you save.",
 fields: [CUR(), T("price", "Original price", "200"), T("discount", "Discount (%)", "25")],
 sample: {currency: "$", price: "200", discount: "25"},
 run: v => {
   const p = parseFloat(v.price), d = parseFloat(v.discount);
   if (isNaN(p) || isNaN(d)) throw new Error("Enter price and discount.");
   const save = p * d / 100, final = p - save;
   const money = x => x.toLocaleString(undefined, {maximumFractionDigits: 2});
   return jsonResult({final_price: +final.toFixed(2), you_save: +save.toFixed(2)},
     stats({final_price: fmtMoney(v, final), you_save: fmtMoney(v, save), original_price: fmtMoney(v, p)}));
 }},

{id: "tip-calculator", icon: "🧾", name: "Tip Calculator", cat: "Calculators",
 desc: "Split a restaurant bill with tip (preset or custom %) between people.",
 fields: [CUR(), T("bill", "Bill amount", "186.40"),
   SEL("tip", "Tip (%)", ["10", "15", "18", "20", "25"]),
   T("custom", "Custom tip % (optional, overrides preset)", "e.g. 12.5"),
   T("people", "Number of people", "4")],
 sample: {currency: "$", bill: "186.40", tip: "18", custom: "", people: "4"},
 run: v => {
   const bill = parseFloat(v.bill);
   const tip = v.custom && String(v.custom).trim() !== ""
     ? parseFloat(v.custom) : parseFloat(v.tip);
   const people = Math.max(1, parseInt(v.people, 10) || 1);
   if (isNaN(bill) || isNaN(tip) || tip < 0) throw new Error("Enter the bill amount and a tip %.");
   const tipAmt = bill * tip / 100, total = bill + tipAmt;
   return jsonResult({tip_percent: tip, tip_amount: +tipAmt.toFixed(2),
       total: +total.toFixed(2), per_person: +(total / people).toFixed(2)},
     stats({tip: tip + "% = " + fmtMoney(v, tipAmt), total_bill: fmtMoney(v, total),
       per_person: fmtMoney(v, total / people)}));
 }},

{id: "days-between-dates", icon: "📅", name: "Days Between Dates Calculator", cat: "Calculators",
 desc: "Count exact days, weeks and months between any two dates.",
 fields: [T("from", "From date (YYYY-MM-DD)", "2026-01-01"), T("to", "To date (YYYY-MM-DD)", "2026-12-31")],
 sample: {from: "2026-01-01", to: "2026-12-31"},
 run: v => {
   const a = new Date(v.from), b = new Date(v.to);
   if (isNaN(a) || isNaN(b)) throw new Error("Enter dates like 2026-01-01.");
   const days = Math.round(Math.abs(b - a) / 86400000);
   return jsonResult({days, weeks: +(days / 7).toFixed(1), months: +(days / 30.44).toFixed(1)},
     stats({days, weeks: (days / 7).toFixed(1), months: (days / 30.44).toFixed(1), years: (days / 365.25).toFixed(2)}));
 }},

{id: "unit-converter", icon: "📏", name: "Unit Converter", cat: "Calculators",
 desc: "Convert length, weight, temperature and data units instantly.",
 fields: [T("value", "Value", "100"),
   SEL("unit", "Convert", ["km to miles", "miles to km", "kg to pounds", "pounds to kg",
     "°C to °F", "°F to °C", "cm to inches", "inches to cm", "MB to GB", "GB to MB", "liters to gallons", "gallons to liters"])],
 sample: {value: "100", unit: "km to miles"},
 run: v => {
   const x = parseFloat(v.value);
   if (isNaN(x)) throw new Error("Enter a number.");
   const conv = {"km to miles": x * 0.621371, "miles to km": x * 1.60934,
     "kg to pounds": x * 2.20462, "pounds to kg": x * 0.453592,
     "°C to °F": x * 9 / 5 + 32, "°F to °C": (x - 32) * 5 / 9,
     "cm to inches": x / 2.54, "inches to cm": x * 2.54,
     "MB to GB": x / 1024, "GB to MB": x * 1024,
     "liters to gallons": x * 0.264172, "gallons to liters": x * 3.78541};
   const result = conv[v.unit];
   const [from, to] = v.unit.split(" to ");
   return jsonResult({value: x, from, to, result: +result.toFixed(4)},
     stats({result: x + " " + from + " = " + result.toLocaleString(undefined, {maximumFractionDigits: 4}) + " " + to}));
 }},

{id: "qr-code-generator", icon: "🔳", name: "QR Code Generator", cat: "Technical",
 desc: "Create a downloadable QR code for any link, text, phone number or Wi-Fi details.",
 fields: [T("text", "Link or text", "https://example.com"), SEL("size", "Size", ["256", "512", "1024"])],
 sample: {text: "https://seo-tools-delta-six.vercel.app/", size: "512"},
 run: async v => {
   if (!(v.text || "").trim()) throw new Error("Enter a link or text.");
   if (!window.qrcode)
     await loadScript("https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/qrcode.min.js");
   const qr = window.qrcode(0, "M");
   qr.addData(v.text); qr.make();
   const size = parseInt(v.size, 10);
   const canvas = document.createElement("canvas");
   canvas.width = canvas.height = size;
   const ctx = canvas.getContext("2d");
   const count = qr.getModuleCount(), cell = size / (count + 8);
   ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, size, size);
   ctx.fillStyle = "#000000";
   for (let r = 0; r < count; r++) for (let c = 0; c < count; c++)
     if (qr.isDark(r, c)) ctx.fillRect((c + 4) * cell, (r + 4) * cell, Math.ceil(cell), Math.ceil(cell));
   return new Promise((resolve, reject) => canvas.toBlob(blob => blob
     ? resolve({html: `<img class="preview-img" alt="QR code" src="${URL.createObjectURL(blob)}"><p>Your QR code is ready — tap Download.</p>`,
         text: v.text, raw: {text: v.text, size}, download: {name: "qr-code.png", blob}})
     : reject(new Error("Could not create the QR code.")), "image/png"));
 }},

{id: "username-generator", icon: "👤", name: "Username Generator", cat: "Content",
 desc: "Generate unique username ideas for Instagram, TikTok, YouTube and gaming.",
 fields: [T("word", "Your name or keyword", "amjad"), SEL("style", "Style", ["Cool", "Professional", "Cute", "Gaming"])],
 sample: {word: "amjad", style: "Cool"},
 run: v => {
   const w = (v.word || "user").trim().toLowerCase().replace(/[^a-z0-9]/g, "") || "user";
   const parts = {"Cool": ["x", "its", "the", "official", "vibes", "zone", "hub", "lab"],
     "Professional": ["official", "hq", "studio", "media", "consulting", "pro", "group", "works"],
     "Cute": ["cute", "sweet", "little", "happy", "sunny", "bloom", "bunny", "star"],
     "Gaming": ["pro", "gamer", "sniper", "legend", "boss", "ninja", "wolf", "king"]}[v.style];
   const rnd = a => a[Math.floor(Math.random() * a.length)];
   const out = new Set();
   while (out.size < 20) {
     const p = rnd(parts), n = Math.floor(Math.random() * 900 + 10);
     out.add(rnd([w + p, p + w, w + "_" + p, w + "." + p, w + n, p + "_" + w + n, "its" + w, w + "official"]));
   }
   return codeResult([...out].join("\n"));
 }},

{id: "business-name-generator", icon: "💼", name: "Business Name Generator", cat: "Content",
 desc: "Generate brandable business and shop name ideas from your keyword.",
 fields: [T("word", "Keyword", "bee"), T("industry", "Industry (optional)", "tools")],
 sample: {word: "bee", industry: "tools"},
 run: v => {
   const w = (v.word || "").trim();
   if (!w) throw new Error("Enter a keyword.");
   const cap = s => s[0].toUpperCase() + s.slice(1);
   const ind = (v.industry || "").trim();
   const pre = ["Nova", "Prime", "Bright", "Swift", "Golden", "Urban", "Pure", "Next"];
   const post = ["Lab", "Hub", "Works", "Studio", "Nest", "Wave", "Forge", "Hive", "Loop", "Spark"];
   const out = new Set();
   pre.forEach(p => out.add(p + cap(w)));
   post.forEach(p => out.add(cap(w) + p));
   if (ind) { out.add(cap(w) + " " + cap(ind)); out.add(cap(ind) + cap(w) + " Co"); }
   out.add("The " + cap(w) + " Company"); out.add(cap(w) + " & Co");
   return codeResult([...out].join("\n"));
 }},

{id: "hashtag-generator", icon: "＃", name: "Hashtag Generator", cat: "Content",
 desc: "Generate ready-to-paste hashtags for Instagram, TikTok and social media posts.",
 fields: [T("topic", "Topic or keyword", "seo tips"), SEL("count", "How many?", ["10", "20", "30"])],
 sample: {topic: "seo tips", count: "20"},
 run: v => {
   const words = (v.topic || "").toLowerCase().match(/[a-z0-9]+/g) || [];
   if (!words.length) throw new Error("Enter a topic.");
   const base = words.join("");
   const suffix = ["tips", "guide", "expert", "community", "daily", "online", "marketing",
     "growth", "strategy", "forbeginners", "smallbusiness", "entrepreneur", "success",
     "learning", "tools", "hacks", "pro", "mastery", "journey", "life"];
   const tags = new Set(["#" + base, ...words.map(w => "#" + w)]);
   suffix.forEach(s => tags.add("#" + base + s));
   return codeResult([...tags].slice(0, parseInt(v.count, 10)).join(" "));
 }},

{id: "color-palette-generator", icon: "🎨", name: "Color Palette Generator", cat: "Images",
 desc: "Generate color palettes by mood with HEX codes. Tap a color to copy it.",
 fields: [SEL("mood", "Mood", ["Warm", "Cool", "Pastel", "Dark", "Random"]),
   T("seed", "Seed color HEX (optional)", "e.g. #F97316")],
 sample: {mood: "Warm", seed: ""},
 run: v => {
   const sets = {
     Warm: [["#7C2D12","#C2410C","#EA580C","#F59E0B","#FDE68A"],
            ["#831843","#BE123C","#F43F5E","#FB923C","#FEF3C7"],
            ["#713F12","#A16207","#D97706","#FBBF24","#FFEDD5"]],
     Cool: [["#0C4A6E","#0369A1","#0EA5E9","#38BDF8","#E0F2FE"],
            ["#134E4A","#0F766E","#14B8A6","#5EEAD4","#CCFBF1"],
            ["#1E3A8A","#2563EB","#60A5FA","#93C5FD","#DBEAFE"]],
     Pastel: [["#FBCFE8","#FDE68A","#BBF7D0","#BFDBFE","#DDD6FE"],
              ["#FED7AA","#FECACA","#FEF9C3","#D9F99D","#A5F3FC"]],
     Dark: [["#020617","#0F172A","#1E293B","#334155","#F59E0B"],
            ["#111827","#1F2937","#374151","#6B7280","#F9FAFB"]],
     Random: [["#111827","#7C3AED","#EC4899","#F59E0B","#10B981"],
              ["#0F766E","#F97316","#1D4ED8","#BE185D","#FACC15"]]};
   const mood = sets[v.mood] ? v.mood : "Random";
   let colors = [...sets[mood][Math.floor(Math.random() * sets[mood].length)]];
   const seed = (v.seed || "").trim().toUpperCase();
   if (seed) {
     if (!/^#[0-9A-F]{6}$/.test(seed)) throw new Error("Seed color must look like #F97316.");
     colors = [seed, ...colors.slice(1)];
   }
   const swatches = colors.map(c =>
     `<button type="button" title="Copy ${c}" onclick="navigator.clipboard&&navigator.clipboard.writeText('${c}');this.querySelector('span').textContent='Copied!'" style="display:inline-block;width:96px;height:96px;border-radius:14px;background:${c};margin:4px;border:1px solid #e5e7eb;cursor:pointer;vertical-align:top"><span style="background:rgba(255,255,255,.9);border-radius:6px;padding:2px 6px;font-size:12px;font-weight:700">${c}</span></button>`).join("");
   return {html: `<p>${esc(mood)} palette — tap a color to copy its HEX. Run again for another ${esc(mood.toLowerCase())} palette.</p><p>${swatches}</p>` + pre(colors.join("\n")),
     text: colors.join("\n"), raw: {mood, colors},
     download: {name: "color-palette.txt", content: colors.join("\n")}};
 }},

{id: "uuid-generator", icon: "🆔", name: "UUID Generator", cat: "Technical",
 desc: "Generate random UUID v4 identifiers for developers and databases.",
 fields: [SEL("count", "How many?", ["1", "5", "10", "50"]), CHK("upper", "Uppercase")],
 sample: {count: "5", upper: false},
 run: v => {
   const out = Array.from({length: parseInt(v.count, 10)}, () =>
     v.upper ? crypto.randomUUID().toUpperCase() : crypto.randomUUID()).join("\n");
   return codeResult(out, [], {name: "uuids.txt", content: out});
 }},
{id: "is-it-down", icon: "🟢", name: "Is It Down Checker", cat: "Technical",
 desc: "Check if a website is up or down for everyone, with status and response time.",
 fields: [URLF("url", "Website URL")],
 sample: {url: "https://example.com"},
 run: async v => {
   const r = await api("/api/status-checker", v);
   const up = r.status >= 200 && r.status < 400;
   return jsonResult(r, `<p style="font-size:1.3rem">${up ? "🟢 <b>It's up!</b>" : "🔴 <b>It looks down</b>"}</p>` +
     stats({status_code: r.status, response_time: r.response_time_ms + " ms",
       https: r.https ? "Yes" : "No", server: r.server || "—"}));
 }},

{id: "ping-website", icon: "📶", name: "Ping Website Tool", cat: "Technical",
 desc: "Measure how fast a website responds, with a speed grade from A to F.",
 fields: [URLF("url", "Website URL")],
 sample: {url: "https://example.com"},
 run: async v => {
   const r = await api("/api/status-checker", v);
   const ms = r.response_time_ms;
   const grade = ms < 200 ? "A (Very fast)" : ms < 500 ? "B (Fast)" : ms < 1000 ? "C (Okay)" : ms < 2000 ? "D (Slow)" : "F (Very slow)";
   return jsonResult({...r, grade}, stats({response_time: ms + " ms", grade, status_code: r.status}));
 }},

{id: "page-speed-checker", icon: "⚡", name: "Page Speed Checker", cat: "Analysis",
 desc: "Real Google PageSpeed scores (Performance, Accessibility, Best Practices, SEO) and Core Web Vitals for any website.",
 fields: [URLF("url", "Website URL"), SEL("strategy", "Device", ["Mobile", "Desktop"])],
 sample: {url: "https://example.com", strategy: "Mobile"},
 run: async v => {
   try {
     const r = await api("/api/page-speed", v);
     const ring = (label, val) => `<div class="stat"><span>${esc(label)}</span><strong>${val ?? "—"} / 100</strong></div>`;
     let html = `<p class="muted">Report: ${esc(r.report_time || "")} · ${esc(r.url || "")} · ${esc(r.strategy || "mobile")} · Lighthouse ${esc(r.lighthouse_version || "")}</p>`;
     const fd = r.field_data || r.origin_field_data;
     if (fd) {
       html += `<h3>Core Web Vitals — real users (Chrome UX Report, 28 days)</h3><p><strong>Assessment: ${esc(fd.overall || "—")}</strong>${r.field_data ? " (this URL)" : " (whole origin)"}</p><div class="stats">` +
         Object.entries(fd.metrics).map(([k,m]) => `<div class="stat"><span>${esc(k)}</span><strong>${esc(m.value)}</strong><span>${esc(m.category)}</span></div>`).join("") + "</div>";
     } else {
       html += '<p class="muted">Core Web Vitals field data: not enough real-user samples in Chrome UX Report for this URL yet. Lab results below are from Google Lighthouse.</p>';
     }
     html += '<h3>Diagnose performance issues</h3><div class="stats">' +
       ring("Performance", r.performance) + ring("Accessibility", r.accessibility) +
       ring("Best Practices", r.best_practices) + ring("SEO", r.seo) + "</div>";
     html += '<h3>Metrics (lab test)</h3><div class="stats">' +
       [["First Contentful Paint",r.first_contentful_paint],["Largest Contentful Paint",r.largest_contentful_paint],
        ["Total Blocking Time",r.total_blocking_time],["Cumulative Layout Shift",r.cumulative_layout_shift],
        ["Speed Index",r.speed_index]].map(([k,val]) =>
        `<div class="stat"><span>${esc(k)}</span><strong>${esc(val || "—")}</strong></div>`).join("") + "</div>";
     if (r.screenshot) html += `<h3>Final Screenshot</h3><img src="${r.screenshot}" alt="Page screenshot from Google Lighthouse" style="max-width:320px;width:100%;border-radius:12px">`;
     const names = {performance:"Performance insights & diagnostics",accessibility:"Accessibility issues",
       "best-practices":"Best Practices issues",seo:"SEO issues"};
     for (const [key,label] of Object.entries(names)) {
       const g = (r.audit_groups || {})[key]; if (!g) continue;
       html += `<h3>${esc(label)}</h3>`;
       html += g.failed.length ? "<ul>" + g.failed.map(a =>
         `<li>${esc(a.title)}${a.value ? " — " + esc(a.value) : ""}</li>`).join("") + "</ul>"
         : "<p>✅ No failed audits.</p>";
       html += `<p class="muted">Passed audits: ${g.passed}</p>`;
     }
     html += '<p class="muted">Real data from Google PageSpeed Insights. Values are estimated and may vary. 0–49 poor · 50–89 needs improvement · 90–100 good.</p>';
     const {screenshot, ...rest} = r;
     return jsonResult(rest, html);
   } catch (e) {
     if (!/not configured/i.test(e.message || "")) throw e;
     const r = await api("/api/meta-analyzer", v);
     let score = 100;
     if (r.response_time_ms > 1000) score -= 30; else if (r.response_time_ms > 500) score -= 15; else if (r.response_time_ms > 200) score -= 5;
     if (r.page_size_kb > 3000) score -= 30; else if (r.page_size_kb > 1500) score -= 15; else if (r.page_size_kb > 500) score -= 5;
     return jsonResult({...r, speed_score: score}, stats({speed_score: score + " / 100 (estimate)", response_time: r.response_time_ms + " ms", page_size: r.page_size_kb + " KB"}) +
       '<p class="muted">Estimate only — real Google PageSpeed is not configured yet.</p>');
   }
 }},
{id: "http-headers-checker", icon: "🧾", name: "HTTP Headers Checker", cat: "Technical",
 desc: "View all HTTP response headers and check security headers of any website.",
 fields: [URLF("url", "Website URL")],
 sample: {url: "https://example.com"},
 run: async v => {
   const r = await api("/api/status-checker", v);
   const sec = Object.entries(r.security_headers || {})
     .map(([k, val]) => `<li>${val ? "✅" : "❌"} ${esc(k)}</li>`).join("");
   return jsonResult(r, stats({status_code: r.status, server: r.server || "—",
       content_type: r.content_type || "—"}) +
     "<h3>Security headers</h3><ul>" + sec + "</ul>" +
     "<h3>All headers</h3>" + kv(r.all_headers || {}));
 }},

{id: "open-graph-checker", icon: "🖼️", name: "Open Graph Checker", cat: "Meta & Schema",
 desc: "Check a page's Open Graph tags to see how it looks when shared on Facebook and WhatsApp.",
 fields: [URLF("url", "Website URL")],
 sample: {url: "https://seo-tools-delta-six.vercel.app/"},
 run: async v => {
   const r = await api("/api/meta-analyzer", v);
   const og = r.open_graph || {};
   const need = ["og:title", "og:description", "og:image", "og:url", "og:type"];
   const checks = need.map(k => `<li>${og[k] ? "✅" : "❌"} ${k}${og[k] ? ": " + esc(og[k]) : " missing"}</li>`).join("");
   return jsonResult(r, "<h3>Open Graph tags</h3><ul>" + checks + "</ul>" +
     (og["og:image"] ? `<img class="preview-img" alt="Open Graph image preview" src="${esc(og["og:image"])}">` : ""));
 }},

{id: "twitter-card-checker", icon: "🐦", name: "Twitter Card Checker", cat: "Meta & Schema",
 desc: "Check Twitter/X card tags and preview how your link looks when shared.",
 fields: [URLF("url", "Website URL")],
 sample: {url: "https://seo-tools-delta-six.vercel.app/"},
 run: async v => {
   const r = await api("/api/meta-analyzer", v);
   const tw = r.twitter || {};
   const need = ["twitter:card", "twitter:title", "twitter:description", "twitter:image"];
   const checks = need.map(k => `<li>${tw[k] ? "✅" : "❌"} ${k}${tw[k] ? ": " + esc(tw[k]) : " missing"}</li>`).join("");
   return jsonResult(r, "<h3>Twitter Card tags</h3><ul>" + checks + "</ul>" +
     (tw["twitter:image"] ? `<img class="preview-img" alt="Twitter card image preview" src="${esc(tw["twitter:image"])}">` : ""));
 }},

{id: "mobile-friendly-test", icon: "📱", name: "Mobile Friendly Test", cat: "Analysis",
 desc: "Check if a page is set up for mobile: viewport tag, charset and readable structure.",
 fields: [URLF("url", "Website URL")],
 sample: {url: "https://seo-tools-delta-six.vercel.app/"},
 run: async v => {
   const r = await api("/api/meta-analyzer", v);
   const checks = [
     ["Viewport meta tag", !!r.viewport, r.viewport || "missing"],
     ["Responsive width (width=device-width)", /width=device-width/.test(r.viewport || ""), ""],
     ["Charset declared", !!r.charset, r.charset || "missing"],
     ["Language declared", !!r.lang, r.lang || "missing"],
     ["Exactly one H1", (r.heading_counts || {}).h1 === 1, ((r.heading_counts || {}).h1 || 0) + " found"]];
   const passed = checks.filter(c => c[1]).length;
   return jsonResult(r, stats({score: passed + " / " + checks.length,
       verdict: passed >= 4 ? "Mobile friendly ✅" : "Needs mobile fixes ⚠️"}) +
     "<ul>" + checks.map(c => `<li>${c[1] ? "✅" : "❌"} ${esc(c[0])}${c[2] ? " — " + esc(c[2]) : ""}</li>`).join("") + "</ul>");
 }},

{id: "domain-hosting-checker", icon: "🏠", name: "Domain Hosting Checker", cat: "Technical",
 desc: "Find a domain's IP address, nameservers and web server / hosting clues.",
 fields: [T("domain", "Domain", "example.com")],
 sample: {domain: "example.com"},
 run: async v => {
   const dns = await api("/api/dns-lookup", v);
   const status = await api("/api/status-checker", {url: "https://" + v.domain});
   return jsonResult({dns, server: status.server},
     stats({domain: v.domain, server: status.server || "—",
       powered_by: status.powered_by || "—", https: status.https ? "Yes" : "No"}) +
     "<h3>DNS records</h3>" + kv(Object.fromEntries(
       Object.entries(dns).filter(([k, val]) => typeof val !== "object" || Array.isArray(val))
         .map(([k, val]) => [k, Array.isArray(val) ? val.join(", ") : val]))));
 }},

{id: "heading-structure-checker", icon: "🪜", name: "Heading Structure Checker", cat: "Analysis",
 desc: "Check H1–H6 heading counts and structure of any web page for SEO.",
 fields: [URLF("url", "Website URL")],
 sample: {url: "https://seo-tools-delta-six.vercel.app/"},
 run: async v => {
   const r = await api("/api/meta-analyzer", v);
   const h = r.heading_counts || {};
   const tips = [];
   if (h.h1 !== 1) tips.push("Use exactly one H1 heading.");
   if (!h.h2) tips.push("Add H2 subheadings to structure your content.");
   if (!tips.length) tips.push("Heading structure looks good.");
   return jsonResult(r, stats({h1: h.h1 || 0, h2: h.h2 || 0, h3: h.h3 || 0,
       h4: h.h4 || 0, h5: h.h5 || 0, h6: h.h6 || 0}) +
     ((r.h1 || []).length ? "<h3>H1 text</h3>" + pre(r.h1.join("\n")) : "") +
     "<h3>Tips</h3><ul>" + tips.map(t => `<li>${esc(t)}</li>`).join("") + "</ul>");
 }},

{id: "canonical-checker", icon: "🔗", name: "Canonical Tag Checker", cat: "Meta & Schema",
 desc: "Check a page's canonical URL, robots meta and hreflang tags.",
 fields: [URLF("url", "Website URL")],
 sample: {url: "https://seo-tools-delta-six.vercel.app/"},
 run: async v => {
   const r = await api("/api/meta-analyzer", v);
   return jsonResult(r, stats({canonical: r.canonical || "❌ Not declared",
       robots_meta: r.robots || "Not declared (indexable by default)",
       hreflang_tags: (r.hreflang || []).length, language: r.lang || "—"}) +
     ((r.hreflang || []).length ? "<h3>Hreflang</h3>" + pre(JSON.stringify(r.hreflang, null, 2)) : ""));
 }},
{id: "html-viewer", icon: "👁️", name: "HTML Viewer / Previewer", cat: "Technical",
 desc: "Paste HTML code and preview how it renders, safely in a sandboxed frame.",
 fields: [TA("html", "Your HTML code")],
 sample: {html: "<h1>Hello!</h1><p>This is <b>bold</b> text with a <a href='#'>link</a>.</p>"},
 run: v => {
   if (!(v.html || "").trim()) throw new Error("Paste some HTML code.");
   const srcdoc = esc(v.html);
   return {html: `<iframe title="HTML preview" sandbox="" srcdoc="${srcdoc}" style="width:100%;height:320px;border:1px solid var(--border);border-radius:12px;background:#fff"></iframe>`,
     text: v.html, raw: {bytes: v.html.length},
     download: {name: "preview.html", content: v.html, type: "text/html"}};
 }},

{id: "css-minifier", icon: "🎛️", name: "CSS Minifier", cat: "Technical",
 desc: "Minify CSS by removing comments, spaces and line breaks to speed up your site.",
 fields: [TA("css", "Your CSS code")],
 sample: {css: "body {\n  margin: 0;\n  /* main styles */\n  color: #333333;\n}\n\nh1 { font-size: 32px; }"},
 run: v => {
   if (!(v.css || "").trim()) throw new Error("Paste some CSS code.");
   const out = v.css.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\s+/g, " ")
     .replace(/\s*([{}:;,>])\s*/g, "$1").replace(/;}/g, "}").trim();
   const saved = Math.max(0, Math.round((1 - out.length / v.css.length) * 100));
   return codeResult(out, [`Saved ${saved}% (${v.css.length} → ${out.length} characters).`],
     {name: "style.min.css", content: out, type: "text/css"});
 }},

{id: "markdown-to-html", icon: "⬇️", name: "Markdown to HTML Converter", cat: "Technical",
 desc: "Convert Markdown headings, bold, links and lists into clean HTML code.",
 fields: [TA("text", "Your Markdown")],
 sample: {text: "# Hello\n\nThis is **bold** and *italic* text.\n\n- First item\n- Second item\n\n[Visit site](https://example.com)"},
 run: v => {
   if (!(v.text || "").trim()) throw new Error("Enter some Markdown.");
   const inline = s => esc(s)
     .replace(/\*\*\*([^*]+)\*\*\*/g, "<strong><em>$1</em></strong>")
     .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
     .replace(/~~([^~]+)~~/g, "<del>$1</del>")
     .replace(/`([^`]+)`/g, "<code>$1</code>")
     .replace(/\*([^*]+)\*/g, "<em>$1</em>")
     .replace(/!\[([^\]]*)\]\((https?:[^)\s]+)\)/g, '<img src="$2" alt="$1">')
     .replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g, '<a href="$2">$1</a>');
   const out = [], lines = v.text.split("\n");
   let inList = false;
   lines.forEach(line => {
     const h = line.match(/^(#{1,6})\s+(.*)/), li = line.match(/^[-*]\s+(.*)/);
     if (li) { if (!inList) { out.push("<ul>"); inList = true; } out.push("<li>" + inline(li[1]) + "</li>"); return; }
     if (inList) { out.push("</ul>"); inList = false; }
     if (/^([-*_])(?:\s*\1){2,}$/.test(line.trim())) out.push("<hr>");
     else if (/^>\s?/.test(line.trim())) out.push("<blockquote>" + inline(line.trim().replace(/^>\s?/, "")) + "</blockquote>");
     else if (h) out.push(`<h${h[1].length}>${inline(h[2])}</h${h[1].length}>`);
     else if (line.trim()) out.push("<p>" + inline(line) + "</p>");
   });
   if (inList) out.push("</ul>");
   const html = out.join("\n");
   return codeResult(html, [], {name: "converted.html", content: html, type: "text/html"});
 }},

{id: "html-entity-encoder", icon: "🔡", name: "HTML Entity Encoder / Decoder", cat: "Technical",
 desc: "Encode special characters to HTML entities, or decode entities back to text.",
 fields: [TA("text", "Your text"), SEL("mode", "Mode", ["Encode", "Decode"])],
 sample: {text: '<p>Hello & "world"</p>', mode: "Encode"},
 run: v => {
   if (!(v.text || "").trim()) throw new Error("Enter some text.");
   if (v.mode === "Encode")
     return codeResult(v.text.replace(/&/g, "&amp;").replace(/</g, "&lt;")
       .replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;"));
   const el = document.createElement("textarea");
   el.innerHTML = v.text;
   return codeResult(el.value);
 }},

{id: "text-to-speech", icon: "🔊", name: "Text to Speech", cat: "Content",
 desc: "Listen to any text read aloud in your browser, with speed control.",
 fields: [TA("text", "Text to read aloud"), SEL("speed", "Speed", ["0.75", "1", "1.25", "1.5"])],
 sample: {text: "Hello! Welcome to our free SEO tools website.", speed: "1"},
 run: v => {
   if (!(v.text || "").trim()) throw new Error("Enter text to read.");
   if (!("speechSynthesis" in window)) throw new Error("Your browser does not support text to speech.");
   speechSynthesis.cancel();
   const u = new SpeechSynthesisUtterance(v.text.slice(0, 1000));
   u.rate = parseFloat(v.speed);
   speechSynthesis.speak(u);
   return {html: "<p>🔊 Reading your text aloud now. Run the tool again to replay.</p>",
     text: v.text, raw: {characters: v.text.length}};
 }},

{id: "fake-data-generator", icon: "🎭", name: "Fake Name & Data Generator", cat: "Content",
 desc: "Generate fake names, emails and phone numbers for testing forms and apps.",
 fields: [SEL("count", "How many people?", ["1", "5", "10"])],
 sample: {count: "5"},
 run: v => {
   const first = ["James", "Mary", "Ahmed", "Fatima", "John", "Sara", "Ali", "Emma", "Omar", "Layla", "David", "Noor"];
   const last = ["Smith", "Khan", "Johnson", "Ali", "Brown", "Hassan", "Wilson", "Ibrahim", "Taylor", "Ahmed"];
   const rnd = a => a[Math.floor(Math.random() * a.length)];
   const people = Array.from({length: parseInt(v.count, 10)}, () => {
     const f = rnd(first), l = rnd(last);
     return {name: f + " " + l,
       email: (f + "." + l + Math.floor(Math.random() * 90 + 10)).toLowerCase() + "@example.com",
       phone: "+1-555-" + String(Math.floor(Math.random() * 900 + 100)) + "-" + String(Math.floor(Math.random() * 9000 + 1000))};
   });
   const text = people.map(p => `${p.name}\n${p.email}\n${p.phone}`).join("\n\n");
   return {html: pre(text), text, raw: {people},
     download: {name: "fake-data.txt", content: text}};
 }},

{id: "emoji-picker", icon: "😀", name: "Emoji Copy & Paste Picker", cat: "Content",
 desc: "Browse popular emojis by category and copy them for posts, bios and messages.",
 fields: [SEL("cat", "Category", ["Smileys", "Hearts & Symbols", "Business", "Social Media", "Nature"])],
 sample: {cat: "Smileys"},
 run: v => {
   const sets = {"Smileys": "😀 😁 😂 🤣 😊 😍 😘 😎 🤔 😴 😭 😡 🥳 🤩 😇 🙃 😉 😌",
     "Hearts & Symbols": "❤️ 🧡 💛 💚 💙 💜 🖤 🤍 💯 ✨ ⭐ 🔥 ✅ ❌ ⚠️ 💡 🎯 🚀",
     "Business": "💼 📈 📊 💰 💳 🏦 📱 💻 🖥️ 📧 📅 🤝 🏆 🎯 📦 🛒 🏪",
     "Social Media": "📸 🎥 🎬 👍 👎 👏 🙏 💬 🔔 📣 #️⃣ @️⃣ 🔗 ▶️ ⏸️ 🎵 🎧",
     "Nature": "🌍 🌙 ☀️ ⭐ 🌈 🌧️ ❄️ 🌸 🌴 🐝 🦋 🐶 🐱 🦁 🐘 🌊 🔥"};
   const emojis = sets[v.cat];
   return {html: `<p style="font-size:2rem;line-height:1.8">${esc(emojis)}</p><p class="muted">Tap Copy result, then paste anywhere.</p>`,
     text: emojis, raw: {category: v.cat}};
 }},

{id: "roman-numeral-converter", icon: "🏛️", name: "Roman Numeral Converter", cat: "Calculators",
 desc: "Convert numbers to Roman numerals, or Roman numerals back to numbers.",
 fields: [T("value", "Number or Roman numeral", "2026"), SEL("mode", "Mode", ["Number to Roman", "Roman to Number"])],
 sample: {value: "2026", mode: "Number to Roman"},
 run: v => {
   const table = [[1000,"M"],[900,"CM"],[500,"D"],[400,"CD"],[100,"C"],[90,"XC"],[50,"L"],[40,"XL"],[10,"X"],[9,"IX"],[5,"V"],[4,"IV"],[1,"I"]];
   if (v.mode === "Number to Roman") {
     let n = parseInt(v.value, 10);
     if (!n || n < 1 || n > 3999) throw new Error("Enter a number between 1 and 3999.");
     let out = "";
     table.forEach(([val, sym]) => { while (n >= val) { out += sym; n -= val; } });
     return codeResult(out);
   }
   const s = (v.value || "").trim().toUpperCase();
   if (!/^[MDCLXVI]+$/.test(s)) throw new Error("Enter a Roman numeral like MMXXVI.");
   const vals = {I:1,V:5,X:10,L:50,C:100,D:500,M:1000};
   let total = 0;
   [...s].forEach((c, i) => { total += vals[c] < (vals[s[i + 1]] || 0) ? -vals[c] : vals[c]; });
   return codeResult(String(total));
 }},

{id: "number-to-words", icon: "🔢", name: "Number to Words Converter", cat: "Calculators",
 desc: "Convert numbers into English words for checks, invoices and documents.",
 fields: [T("value", "Number", "1234567")],
 sample: {value: "1234567"},
 run: v => {
   let n = parseInt(String(v.value).replace(/[^0-9]/g, ""), 10);
   if (isNaN(n)) throw new Error("Enter a number.");
   if (n === 0) return codeResult("Zero");
   const ones = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten",
     "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"];
   const tens = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];
   const under1000 = x => (x >= 100 ? ones[Math.floor(x / 100)] + " Hundred" + (x % 100 ? " " : "") : "") +
     (x % 100 >= 20 ? tens[Math.floor(x % 100 / 10)] + (x % 10 ? "-" + ones[x % 10] : "") : ones[x % 100]);
   const scales = [[1e9, "Billion"], [1e6, "Million"], [1e3, "Thousand"]];
   const parts = [];
   scales.forEach(([val, name]) => {
     if (n >= val) { parts.push(under1000(Math.floor(n / val)) + " " + name); n %= val; }
   });
   if (n) parts.push(under1000(n));
   return codeResult(parts.join(" "));
 }},

{id: "word-frequency-counter", icon: "📊", name: "Word Frequency Counter", cat: "Content",
 desc: "Count how often every word appears in your text, ranked most frequent first.",
 fields: [TA("text", "Your text")],
 sample: {text: SAMPLE_TEXT},
 run: v => {
   const words = (v.text || "").toLowerCase().match(/[a-z0-9']+/g) || [];
   if (!words.length) throw new Error("Enter some text.");
   const freq = {};
   words.forEach(w => freq[w] = (freq[w] || 0) + 1);
   const sorted = Object.entries(freq).sort((a, b) => b[1] - a[1]);
   const text = sorted.map(([w, c]) => `${w}: ${c} (${(c / words.length * 100).toFixed(1)}%)`).join("\n");
   return {html: stats({total_words: words.length, unique_words: sorted.length}) + pre(text),
     text, raw: {total: words.length, unique: sorted.length},
     download: {name: "word-frequency.txt", content: text}};
 }},

{id: "mac-address-generator", icon: "🖧", name: "MAC Address Generator", cat: "Technical",
 desc: "Generate random MAC addresses for network testing and development.",
 fields: [SEL("count", "How many?", ["1", "5", "10", "50"]), SEL("sep", "Separator", ["Colon (:)", "Hyphen (-)"])],
 sample: {count: "5", sep: "Colon (:)"},
 run: v => {
   const sep = v.sep.startsWith("Colon") ? ":" : "-";
   const make = () => [...crypto.getRandomValues(new Uint8Array(6))]
     .map((b, i) => (i === 0 ? (b & 0xFE) | 0x02 : b).toString(16).padStart(2, "0").toUpperCase())
     .join(sep);
   const out = Array.from({length: parseInt(v.count, 10)}, make).join("\n");
   return codeResult(out, [], {name: "mac-addresses.txt", content: out});
 }},

{id: "online-notepad", icon: "🗒️", name: "Online Notepad", cat: "Content",
 desc: "Write notes online with live word count, then download as a text file.",
 fields: [T("title", "Note title", "My note"), TA("text", "Write your note here…")],
 sample: {title: "My note", text: "Ideas:\n- Write a blog post\n- Check SEO tools\n- Share on social media"},
 run: v => {
   if (!(v.text || "").trim()) throw new Error("Write something first.");
   const words = (v.text.match(/\S+/g) || []).length;
   const content = (v.title ? v.title + "\n\n" : "") + v.text;
   return codeResult(content, [`${words} words, ${v.text.length} characters.`],
     {name: ((v.title || "note").toLowerCase().replace(/[^a-z0-9]+/g, "-") || "note") + ".txt", content});
 }},
{id: "plagiarism-checker", icon: "🕵️", name: "Plagiarism Checker", cat: "Content",
 desc: "Real plagiarism check powered by Winston AI: detailed report with score, unique %, matched sources and sentence analysis. Free limit 100 words, minimum 100 characters.",
 fields: [TA("text", "Paste your text here (100 characters minimum, 100 words maximum)")],
 sample: {text: "Search engine optimisation helps your website appear higher in Google results. Good SEO combines useful content, the right keywords, fast pages and quality backlinks for long term growth."},
 run: async v => {
   const text=(v.text||"").trim();
   if (text.length<100) throw new Error("Enter at least 100 characters to check.");
   if (text.split(/\s+/).length>100) throw new Error("Free limit: please check up to 100 words at a time.");
   const r=await fetch("/api/plagiarism-checker",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({text})});
   const d=await r.json().catch(()=>({}));
   if(!r.ok) throw new Error(d.error||"Plagiarism check failed. Try again.");
   const res=d.result||{};
   const plag=Number(res.score??0), unique=Math.max(0,100-plag);
   const sentences=(text.match(/[^.!?\n]+[.!?]+/g)||[text]).map(s=>s.trim()).filter(Boolean);
   const seqs=a=>(a||[]).map(x=>String(x&&(x.sequence||x.word||x.text)||x||"").toLowerCase()).filter(Boolean);
   const matchedSeq=seqs(d.indexes), similarSeq=seqs(d.similarWords);
   const seen=new Set();
   const sources=(d.sources||[]).filter(x=>{const k=String(x.url||x.title||"").toLowerCase();if(!k||seen.has(k))return false;seen.add(k);return Number(x.score||0)>0||Number(x.plagiarismWords||0)>0;}).sort((a,b)=>Number(b.score||0)-Number(a.score||0));
   const sentInfo=sentences.map((s,i)=>{
     const low=s.toLowerCase();
     const srcIdx=sources.map((src,j)=>seqs(src.plagiarismFound).some(m=>low.includes(m.slice(0,40)))?j:-1).filter(j=>j>=0);
     const hit=srcIdx.length>0||matchedSeq.some(m=>low.includes(m.slice(0,40)));
     const similar=!hit&&similarSeq.some(m=>m.length>3&&low.includes(m.slice(0,40)));
     return {s,i,hit,similar,srcIdx,status:hit?"Matched":similar?"Similar":"Unique"};
   });
   const matchedCount=sentInfo.filter(x=>x.hit).length, uniqueCount=sentInfo.filter(x=>x.status==="Unique").length;
   const detail=x=>x.hit?(x.srcIdx.length?x.srcIdx.map(j=>`Sentence ${x.i+1} matched: ${sources[j].title||sources[j].url} (${sources[j].score??""}% match)`).join(" | "):`Sentence ${x.i+1}: matched content, source not identified by API.`):`Sentence ${x.i+1}: no matching source found.`;
   const sentHtml=sentInfo.map(x=>{const color=x.hit?"#dc2626":x.similar?"#d97706":"#16a34a";
     return `<div data-status="${x.status}" onclick="document.getElementById('plagDetail').textContent=this.dataset.detail" data-detail="${esc(detail(x))}" style="cursor:pointer;border-left:4px solid ${color};padding:8px 12px;margin:8px 0;background:#F8F9FB;border-radius:8px"><b style="color:${color}">${x.status}</b> · Sentence ${x.i+1}${x.srcIdx.length?` · Source ${x.srcIdx.map(j=>j+1).join(", ")}`:""}<br>${esc(x.s)}</div>`;}).join("");
   const domain=u=>{try{return new URL(u).hostname}catch(e){return ""}};
   const srcHtml=sources.length?sources.map((s,j)=>{
     const rel=sentInfo.filter(x=>x.srcIdx.includes(j)).map(x=>x.i+1);
     const excerpt=seqs(s.plagiarismFound)[0]||"";
     return `<div style="border:1px solid #e5e7eb;border-radius:12px;padding:12px;margin:8px 0"><b>${j+1}. ${esc(s.title||s.url||"Source")}</b><br><span>${esc(domain(s.url))} · ${esc(String(s.score??""))}% match · ${esc(String(s.plagiarismWords??"Not provided"))} words${rel.length?` · Sentences ${rel.join(", ")}`:""}</span>${excerpt?`<br><i>“${esc(excerpt.slice(0,160))}”</i>`:""}<br><a href="${esc(s.url||"#")}" target="_blank" rel="noopener">Open Source ↗</a></div>`;}).join(""):"<p>✅ No matching sources found.</p>";
   const card=(label,val,color)=>`<div style="flex:1;min-width:130px;background:#fff;border:1px solid #e5e7eb;border-top:4px solid ${color};border-radius:14px;padding:14px;text-align:center"><div style="font-size:28px;font-weight:800;color:${color}">${val}</div><div>${label}</div></div>`;
   const summary=`TinyBeeLab Plagiarism Report\nPlagiarism: ${plag}%\nUnique: ${unique}%\nWords checked: ${res.textWordCounts??""}\nSources: ${sources.length}\nMatched sentences: ${matchedCount}\nUnique sentences: ${uniqueCount}\nExact matched words: ${res.identicalWordCounts??"Not provided"}\nSimilar words: ${res.similarWordCounts??"Not provided"}\n\nSources:\n${sources.map(s=>`- ${s.title||s.url} (${s.score??""}%) ${s.url||""}`).join("\n")||"None"}\n\nOriginal text:\n${text}`;
   const filterBtn=(label,val)=>`<button type="button" onclick="this.closest('#plagReport').querySelectorAll('[data-status]').forEach(e=>e.style.display=('${val}'==='All'||e.dataset.status==='${val}')?'':'none')" style="padding:6px 12px;border-radius:99px;border:1px solid #e5e7eb;background:#fff;cursor:pointer">${label}</button>`;
   return {html:`<div id="plagReport"><h3>📊 Plagiarism Report</h3>
     <div style="display:flex;gap:10px;flex-wrap:wrap">${card("Plagiarism",plag+"%","#dc2626")}${card("Unique",unique+"%","#16a34a")}${card("Sources",String(sources.length),"#F4B938")}${card("Words",String(res.textWordCounts??""),"#202936")}</div>
     <p>Matched sentences: <b>${matchedCount}</b> · Unique sentences: <b>${uniqueCount}</b> · Total sentences: <b>${sentences.length}</b></p>
     <div style="height:14px;border-radius:99px;overflow:hidden;display:flex;margin:14px 0;background:#e5e7eb"><div style="width:${unique}%;background:#16a34a"></div><div style="width:${plag}%;background:#dc2626"></div></div>
     <p><b>Legend:</b> <span style="background:#fecaca;padding:2px 8px;border-radius:6px">Matched</span> <span style="background:#bbf7d0;padding:2px 8px;border-radius:6px">Unique</span> <span style="background:#fde68a;padding:2px 8px;border-radius:6px">Similar (only if API identifies)</span></p>
     <div class="plag-card" style="margin:12px 0"><b>Score Breakdown</b><br>Exact matched words: ${res.identicalWordCounts??"Not provided"} · Similar words: ${res.similarWordCounts??"Not provided"} · Total matched words: ${res.totalPlagiarismWords??"Not provided"} · Unique: ${unique}%</div>
     <details open><summary><b>Original Document (highlighted — tap a sentence)</b></summary><p style="line-height:1.9">${sentInfo.map(x=>`<span onclick="document.getElementById('plagDetail').textContent=this.dataset.detail" data-detail="${esc(detail(x))}" title="${x.status}" style="cursor:pointer;background:${x.hit?"#fecaca":x.similar?"#fde68a":"#bbf7d0"};padding:2px 4px;border-radius:6px">${esc(x.s)}</span>`).join(" ")}</p><p id="plagDetail" class="muted">Tap a highlighted sentence to see its source.</p></details>
     <details open><summary><b>Sentence Analysis (${sentences.length})</b></summary><p style="display:flex;gap:6px;flex-wrap:wrap">${filterBtn("All","All")}${filterBtn("Matched","Matched")}${filterBtn("Similar","Similar")}${filterBtn("Unique","Unique")}</p>${sentHtml}</details>
     <details open><summary><b>Matched Sources (${sources.length})</b></summary>${srcHtml}</details>
     <p class="muted">Results identify matching content; review sources before making decisions.</p></div>`,
     text:summary, raw:d, download:{name:"tinybeelab-plagiarism-report.txt",content:summary}};
 }},
{id: "image-to-text", icon: "🔤", name: "Image to Text Converter (OCR)", cat: "Images",
 desc: "Extract text from images, screenshots and photos using OCR, in English or Arabic. Images stay in your browser.",
 fields: [{k: "file", label: "Choose image with text", type: "file"},
   SEL("lang", "Text language", ["English", "Arabic", "English + Arabic"])],
 sample: null,
 run: async v => {
   if (!v.file) throw new Error("Choose an image first.");
   if (!v.file.type.startsWith("image/")) throw new Error("That file is not an image.");
   if (!window.Tesseract)
     await loadScript("https://cdn.jsdelivr.net/npm/tesseract.js@5.0.5/dist/tesseract.min.js");
   const lang = {"English": "eng", "Arabic": "ara", "English + Arabic": "eng+ara"}[v.lang];
   const {data} = await window.Tesseract.recognize(v.file, lang);
   const text = (data.text || "").trim();
   if (!text) throw new Error("No text found in that image. Try a clearer, larger image.");
   const words = text.split(/\s+/).length;
   return codeResult(text,
     [`Extracted ${words} words. OCR confidence: ${Math.round(data.confidence || 0)}%.`],
     {name: "extracted-text.txt", content: text});
 }},
{id: "facebook-cover-maker", icon: "🖼️", name: "Facebook Cover Maker", cat: "Design",
 desc: "Design a Facebook Cover design at the exact 1640×924 size. Describe it, AI generates the image, download PNG free.",
 sample: {headline: "Your Headline Here", subtext: "Your tagline or website", style: "Ocean", pattern: "Circles"},
 fields: [{k: "headline", label: "Main text", type: "text", ph: "Your Headline Here"},
  {k: "subtext", label: "Small text (optional)", type: "text", ph: "Your tagline or website"},
  {k: "style", label: "Color style", type: "select", options: ["Ocean","Sunset","Forest","Royal","Rose","Midnight","Gold","Mono"]},
  {k: "pattern", label: "Pattern", type: "select", options: ["Circles","Diagonal","Grid","None"]}],
 run: v => runDesign(v, 1640, 924, "facebook-cover-maker", false)},
{id: "youtube-banner-maker", icon: "🖼️", name: "YouTube Banner Maker", cat: "Design",
 desc: "Design a YouTube Banner design at the exact 2560×1440 size. Describe it, AI generates the image, download PNG free.",
 sample: {headline: "Your Headline Here", subtext: "Your tagline or website", style: "Ocean", pattern: "Circles"},
 fields: [{k: "headline", label: "Main text", type: "text", ph: "Your Headline Here"},
  {k: "subtext", label: "Small text (optional)", type: "text", ph: "Your tagline or website"},
  {k: "style", label: "Color style", type: "select", options: ["Ocean","Sunset","Forest","Royal","Rose","Midnight","Gold","Mono"]},
  {k: "pattern", label: "Pattern", type: "select", options: ["Circles","Diagonal","Grid","None"]}],
 run: v => runDesign(v, 2560, 1440, "youtube-banner-maker", false)},
{id: "twitch-banner-maker", icon: "🖼️", name: "Twitch Banner Maker", cat: "Design",
 desc: "Design a Twitch Banner design at the exact 1200×480 size. Describe it, AI generates the image, download PNG free.",
 sample: {headline: "Your Headline Here", subtext: "Your tagline or website", style: "Ocean", pattern: "Circles"},
 fields: [{k: "headline", label: "Main text", type: "text", ph: "Your Headline Here"},
  {k: "subtext", label: "Small text (optional)", type: "text", ph: "Your tagline or website"},
  {k: "style", label: "Color style", type: "select", options: ["Ocean","Sunset","Forest","Royal","Rose","Midnight","Gold","Mono"]},
  {k: "pattern", label: "Pattern", type: "select", options: ["Circles","Diagonal","Grid","None"]}],
 run: v => runDesign(v, 1200, 480, "twitch-banner-maker", false)},
{id: "linkedin-banner-maker", icon: "🖼️", name: "LinkedIn Banner Maker", cat: "Design",
 desc: "Design a LinkedIn Banner design at the exact 1584×396 size. Describe it, AI generates the image, download PNG free.",
 sample: {headline: "Your Headline Here", subtext: "Your tagline or website", style: "Ocean", pattern: "Circles"},
 fields: [{k: "headline", label: "Main text", type: "text", ph: "Your Headline Here"},
  {k: "subtext", label: "Small text (optional)", type: "text", ph: "Your tagline or website"},
  {k: "style", label: "Color style", type: "select", options: ["Ocean","Sunset","Forest","Royal","Rose","Midnight","Gold","Mono"]},
  {k: "pattern", label: "Pattern", type: "select", options: ["Circles","Diagonal","Grid","None"]}],
 run: v => runDesign(v, 1584, 396, "linkedin-banner-maker", false)},
{id: "facebook-event-cover-maker", icon: "🖼️", name: "Facebook Event Cover Maker", cat: "Design",
 desc: "Design a Facebook Event Cover design at the exact 1920×1005 size. Describe it, AI generates the image, download PNG free.",
 sample: {headline: "Your Headline Here", subtext: "Your tagline or website", style: "Ocean", pattern: "Circles"},
 fields: [{k: "headline", label: "Main text", type: "text", ph: "Your Headline Here"},
  {k: "subtext", label: "Small text (optional)", type: "text", ph: "Your tagline or website"},
  {k: "style", label: "Color style", type: "select", options: ["Ocean","Sunset","Forest","Royal","Rose","Midnight","Gold","Mono"]},
  {k: "pattern", label: "Pattern", type: "select", options: ["Circles","Diagonal","Grid","None"]}],
 run: v => runDesign(v, 1920, 1005, "facebook-event-cover-maker", false)},
{id: "soundcloud-banner-maker", icon: "🖼️", name: "SoundCloud Banner Maker", cat: "Design",
 desc: "Design a SoundCloud Banner design at the exact 2480×520 size. Describe it, AI generates the image, download PNG free.",
 sample: {headline: "Your Headline Here", subtext: "Your tagline or website", style: "Ocean", pattern: "Circles"},
 fields: [{k: "headline", label: "Main text", type: "text", ph: "Your Headline Here"},
  {k: "subtext", label: "Small text (optional)", type: "text", ph: "Your tagline or website"},
  {k: "style", label: "Color style", type: "select", options: ["Ocean","Sunset","Forest","Royal","Rose","Midnight","Gold","Mono"]},
  {k: "pattern", label: "Pattern", type: "select", options: ["Circles","Diagonal","Grid","None"]}],
 run: v => runDesign(v, 2480, 520, "soundcloud-banner-maker", false)},
{id: "twitter-header-maker", icon: "🖼️", name: "Twitter Header Maker", cat: "Design",
 desc: "Design a Twitter Header design at the exact 1500×500 size. Describe it, AI generates the image, download PNG free.",
 sample: {headline: "Your Headline Here", subtext: "Your tagline or website", style: "Ocean", pattern: "Circles"},
 fields: [{k: "headline", label: "Main text", type: "text", ph: "Your Headline Here"},
  {k: "subtext", label: "Small text (optional)", type: "text", ph: "Your tagline or website"},
  {k: "style", label: "Color style", type: "select", options: ["Ocean","Sunset","Forest","Royal","Rose","Midnight","Gold","Mono"]},
  {k: "pattern", label: "Pattern", type: "select", options: ["Circles","Diagonal","Grid","None"]}],
 run: v => runDesign(v, 1500, 500, "twitter-header-maker", false)},
{id: "pinterest-board-cover-maker", icon: "🖼️", name: "Pinterest Board Cover Maker", cat: "Design",
 desc: "Design a Pinterest Board Cover design at the exact 1000×1000 size. Describe it, AI generates the image, download PNG free.",
 sample: {headline: "Your Headline Here", subtext: "Your tagline or website", style: "Ocean", pattern: "Circles"},
 fields: [{k: "headline", label: "Main text", type: "text", ph: "Your Headline Here"},
  {k: "subtext", label: "Small text (optional)", type: "text", ph: "Your tagline or website"},
  {k: "style", label: "Color style", type: "select", options: ["Ocean","Sunset","Forest","Royal","Rose","Midnight","Gold","Mono"]},
  {k: "pattern", label: "Pattern", type: "select", options: ["Circles","Diagonal","Grid","None"]}],
 run: v => runDesign(v, 1000, 1000, "pinterest-board-cover-maker", false)},
{id: "zoom-background-maker", icon: "🖼️", name: "Zoom Background Maker", cat: "Design",
 desc: "Design a Zoom Background design at the exact 1920×1080 size. Describe it, AI generates the image, download PNG free.",
 sample: {headline: "Your Headline Here", subtext: "Your tagline or website", style: "Ocean", pattern: "Circles"},
 fields: [{k: "headline", label: "Main text", type: "text", ph: "Your Headline Here"},
  {k: "subtext", label: "Small text (optional)", type: "text", ph: "Your tagline or website"},
  {k: "style", label: "Color style", type: "select", options: ["Ocean","Sunset","Forest","Royal","Rose","Midnight","Gold","Mono"]},
  {k: "pattern", label: "Pattern", type: "select", options: ["Circles","Diagonal","Grid","None"]}],
 run: v => runDesign(v, 1920, 1080, "zoom-background-maker", false)},
{id: "etsy-banner-maker", icon: "🖼️", name: "Etsy Banner Maker", cat: "Design",
 desc: "Design an Etsy Banner design at the exact 3360×840 size. Describe it, AI generates the image, download PNG free.",
 sample: {headline: "Your Headline Here", subtext: "Your tagline or website", style: "Ocean", pattern: "Circles"},
 fields: [{k: "headline", label: "Main text", type: "text", ph: "Your Headline Here"},
  {k: "subtext", label: "Small text (optional)", type: "text", ph: "Your tagline or website"},
  {k: "style", label: "Color style", type: "select", options: ["Ocean","Sunset","Forest","Royal","Rose","Midnight","Gold","Mono"]},
  {k: "pattern", label: "Pattern", type: "select", options: ["Circles","Diagonal","Grid","None"]}],
 run: v => runDesign(v, 3360, 840, "etsy-banner-maker", false)},
{id: "tumblr-banner-maker", icon: "🖼️", name: "Tumblr Banner Maker", cat: "Design",
 desc: "Design a Tumblr Banner design at the exact 3000×1055 size. Describe it, AI generates the image, download PNG free.",
 sample: {headline: "Your Headline Here", subtext: "Your tagline or website", style: "Ocean", pattern: "Circles"},
 fields: [{k: "headline", label: "Main text", type: "text", ph: "Your Headline Here"},
  {k: "subtext", label: "Small text (optional)", type: "text", ph: "Your tagline or website"},
  {k: "style", label: "Color style", type: "select", options: ["Ocean","Sunset","Forest","Royal","Rose","Midnight","Gold","Mono"]},
  {k: "pattern", label: "Pattern", type: "select", options: ["Circles","Diagonal","Grid","None"]}],
 run: v => runDesign(v, 3000, 1055, "tumblr-banner-maker", false)},
{id: "instagram-post-maker", icon: "📱", name: "Instagram Post Maker", cat: "Design",
 desc: "Design an Instagram Post design at the exact 1080×1080 size. Describe it, AI generates the image, download PNG free.",
 sample: {headline: "Your Headline Here", subtext: "@yourhandle", style: "Ocean", pattern: "Circles"},
 fields: [{k: "headline", label: "Main text", type: "text", ph: "Your Headline Here"},
  {k: "subtext", label: "Small text (optional)", type: "text", ph: "@yourhandle"},
  {k: "style", label: "Color style", type: "select", options: ["Ocean","Sunset","Forest","Royal","Rose","Midnight","Gold","Mono"]},
  {k: "pattern", label: "Pattern", type: "select", options: ["Circles","Diagonal","Grid","None"]}],
 run: v => runDesign(v, 1080, 1080, "instagram-post-maker", false)},
{id: "instagram-story-maker", icon: "📱", name: "Instagram Story Maker", cat: "Design",
 desc: "Design an Instagram Story design at the exact 1080×1920 size. Describe it, AI generates the image, download PNG free.",
 sample: {headline: "Your Headline Here", subtext: "@yourhandle", style: "Ocean", pattern: "Circles"},
 fields: [{k: "headline", label: "Main text", type: "text", ph: "Your Headline Here"},
  {k: "subtext", label: "Small text (optional)", type: "text", ph: "@yourhandle"},
  {k: "style", label: "Color style", type: "select", options: ["Ocean","Sunset","Forest","Royal","Rose","Midnight","Gold","Mono"]},
  {k: "pattern", label: "Pattern", type: "select", options: ["Circles","Diagonal","Grid","None"]}],
 run: v => runDesign(v, 1080, 1920, "instagram-story-maker", false)},
{id: "facebook-post-maker", icon: "📱", name: "Facebook Post Maker", cat: "Design",
 desc: "Design a Facebook Post design at the exact 1200×630 size. Describe it, AI generates the image, download PNG free.",
 sample: {headline: "Your Headline Here", subtext: "@yourhandle", style: "Ocean", pattern: "Circles"},
 fields: [{k: "headline", label: "Main text", type: "text", ph: "Your Headline Here"},
  {k: "subtext", label: "Small text (optional)", type: "text", ph: "@yourhandle"},
  {k: "style", label: "Color style", type: "select", options: ["Ocean","Sunset","Forest","Royal","Rose","Midnight","Gold","Mono"]},
  {k: "pattern", label: "Pattern", type: "select", options: ["Circles","Diagonal","Grid","None"]}],
 run: v => runDesign(v, 1200, 630, "facebook-post-maker", false)},
{id: "facebook-story-maker", icon: "📱", name: "Facebook Story Maker", cat: "Design",
 desc: "Design a Facebook Story design at the exact 1080×1920 size. Describe it, AI generates the image, download PNG free.",
 sample: {headline: "Your Headline Here", subtext: "@yourhandle", style: "Ocean", pattern: "Circles"},
 fields: [{k: "headline", label: "Main text", type: "text", ph: "Your Headline Here"},
  {k: "subtext", label: "Small text (optional)", type: "text", ph: "@yourhandle"},
  {k: "style", label: "Color style", type: "select", options: ["Ocean","Sunset","Forest","Royal","Rose","Midnight","Gold","Mono"]},
  {k: "pattern", label: "Pattern", type: "select", options: ["Circles","Diagonal","Grid","None"]}],
 run: v => runDesign(v, 1080, 1920, "facebook-story-maker", false)},
{id: "facebook-ad-maker", icon: "📱", name: "Facebook Ad Maker", cat: "Design",
 desc: "Design a Facebook Ad design at the exact 1200×628 size. Describe it, AI generates the image, download PNG free.",
 sample: {headline: "Your Headline Here", subtext: "@yourhandle", style: "Ocean", pattern: "Circles"},
 fields: [{k: "headline", label: "Main text", type: "text", ph: "Your Headline Here"},
  {k: "subtext", label: "Small text (optional)", type: "text", ph: "@yourhandle"},
  {k: "style", label: "Color style", type: "select", options: ["Ocean","Sunset","Forest","Royal","Rose","Midnight","Gold","Mono"]},
  {k: "pattern", label: "Pattern", type: "select", options: ["Circles","Diagonal","Grid","None"]}],
 run: v => runDesign(v, 1200, 628, "facebook-ad-maker", false)},
{id: "twitter-post-maker", icon: "📱", name: "Twitter Post Maker", cat: "Design",
 desc: "Design a Twitter Post design at the exact 1600×900 size. Describe it, AI generates the image, download PNG free.",
 sample: {headline: "Your Headline Here", subtext: "@yourhandle", style: "Ocean", pattern: "Circles"},
 fields: [{k: "headline", label: "Main text", type: "text", ph: "Your Headline Here"},
  {k: "subtext", label: "Small text (optional)", type: "text", ph: "@yourhandle"},
  {k: "style", label: "Color style", type: "select", options: ["Ocean","Sunset","Forest","Royal","Rose","Midnight","Gold","Mono"]},
  {k: "pattern", label: "Pattern", type: "select", options: ["Circles","Diagonal","Grid","None"]}],
 run: v => runDesign(v, 1600, 900, "twitter-post-maker", false)},
{id: "linkedin-post-maker", icon: "📱", name: "LinkedIn Post Maker", cat: "Design",
 desc: "Design a LinkedIn Post design at the exact 1200×627 size. Describe it, AI generates the image, download PNG free.",
 sample: {headline: "Your Headline Here", subtext: "@yourhandle", style: "Ocean", pattern: "Circles"},
 fields: [{k: "headline", label: "Main text", type: "text", ph: "Your Headline Here"},
  {k: "subtext", label: "Small text (optional)", type: "text", ph: "@yourhandle"},
  {k: "style", label: "Color style", type: "select", options: ["Ocean","Sunset","Forest","Royal","Rose","Midnight","Gold","Mono"]},
  {k: "pattern", label: "Pattern", type: "select", options: ["Circles","Diagonal","Grid","None"]}],
 run: v => runDesign(v, 1200, 627, "linkedin-post-maker", false)},
{id: "pinterest-pin-maker", icon: "📱", name: "Pinterest Pin Maker", cat: "Design",
 desc: "Design a Pinterest Pin design at the exact 1000×1500 size. Describe it, AI generates the image, download PNG free.",
 sample: {headline: "Your Headline Here", subtext: "@yourhandle", style: "Ocean", pattern: "Circles"},
 fields: [{k: "headline", label: "Main text", type: "text", ph: "Your Headline Here"},
  {k: "subtext", label: "Small text (optional)", type: "text", ph: "@yourhandle"},
  {k: "style", label: "Color style", type: "select", options: ["Ocean","Sunset","Forest","Royal","Rose","Midnight","Gold","Mono"]},
  {k: "pattern", label: "Pattern", type: "select", options: ["Circles","Diagonal","Grid","None"]}],
 run: v => runDesign(v, 1000, 1500, "pinterest-pin-maker", false)},
{id: "tiktok-video-cover-maker", icon: "📱", name: "TikTok Video Cover Maker", cat: "Design",
 desc: "Design a TikTok Video Cover design at the exact 1080×1920 size. Describe it, AI generates the image, download PNG free.",
 sample: {headline: "Your Headline Here", subtext: "@yourhandle", style: "Ocean", pattern: "Circles"},
 fields: [{k: "headline", label: "Main text", type: "text", ph: "Your Headline Here"},
  {k: "subtext", label: "Small text (optional)", type: "text", ph: "@yourhandle"},
  {k: "style", label: "Color style", type: "select", options: ["Ocean","Sunset","Forest","Royal","Rose","Midnight","Gold","Mono"]},
  {k: "pattern", label: "Pattern", type: "select", options: ["Circles","Diagonal","Grid","None"]}],
 run: v => runDesign(v, 1080, 1920, "tiktok-video-cover-maker", false)},
{id: "instagram-reel-cover-maker", icon: "📱", name: "Instagram Reel Cover Maker", cat: "Design",
 desc: "Design an Instagram Reel Cover design at the exact 1080×1920 size. Describe it, AI generates the image, download PNG free.",
 sample: {headline: "Your Headline Here", subtext: "@yourhandle", style: "Ocean", pattern: "Circles"},
 fields: [{k: "headline", label: "Main text", type: "text", ph: "Your Headline Here"},
  {k: "subtext", label: "Small text (optional)", type: "text", ph: "@yourhandle"},
  {k: "style", label: "Color style", type: "select", options: ["Ocean","Sunset","Forest","Royal","Rose","Midnight","Gold","Mono"]},
  {k: "pattern", label: "Pattern", type: "select", options: ["Circles","Diagonal","Grid","None"]}],
 run: v => runDesign(v, 1080, 1920, "instagram-reel-cover-maker", false)},
{id: "youtube-shorts-cover-maker", icon: "📱", name: "YouTube Shorts Cover Maker", cat: "Design",
 desc: "Design a YouTube Shorts Cover design at the exact 1080×1920 size. Describe it, AI generates the image, download PNG free.",
 sample: {headline: "Your Headline Here", subtext: "@yourhandle", style: "Ocean", pattern: "Circles"},
 fields: [{k: "headline", label: "Main text", type: "text", ph: "Your Headline Here"},
  {k: "subtext", label: "Small text (optional)", type: "text", ph: "@yourhandle"},
  {k: "style", label: "Color style", type: "select", options: ["Ocean","Sunset","Forest","Royal","Rose","Midnight","Gold","Mono"]},
  {k: "pattern", label: "Pattern", type: "select", options: ["Circles","Diagonal","Grid","None"]}],
 run: v => runDesign(v, 1080, 1920, "youtube-shorts-cover-maker", false)},
{id: "youtube-thumbnail-maker", icon: "📱", name: "YouTube Thumbnail Maker", cat: "Design",
 desc: "Design a YouTube Thumbnail design at the exact 1920×1080 size. Describe it, AI generates the image, download PNG free.",
 sample: {headline: "Your Headline Here", subtext: "@yourhandle", style: "Ocean", pattern: "Circles"},
 fields: [{k: "headline", label: "Main text", type: "text", ph: "Your Headline Here"},
  {k: "subtext", label: "Small text (optional)", type: "text", ph: "@yourhandle"},
  {k: "style", label: "Color style", type: "select", options: ["Ocean","Sunset","Forest","Royal","Rose","Midnight","Gold","Mono"]},
  {k: "pattern", label: "Pattern", type: "select", options: ["Circles","Diagonal","Grid","None"]}],
 run: v => runDesign(v, 1920, 1080, "youtube-thumbnail-maker", false)},
{id: "whatsapp-story-maker", icon: "📱", name: "WhatsApp Story Maker", cat: "Design",
 desc: "Design a WhatsApp Story design at the exact 1080×1920 size. Describe it, AI generates the image, download PNG free.",
 sample: {headline: "Your Headline Here", subtext: "@yourhandle", style: "Ocean", pattern: "Circles"},
 fields: [{k: "headline", label: "Main text", type: "text", ph: "Your Headline Here"},
  {k: "subtext", label: "Small text (optional)", type: "text", ph: "@yourhandle"},
  {k: "style", label: "Color style", type: "select", options: ["Ocean","Sunset","Forest","Royal","Rose","Midnight","Gold","Mono"]},
  {k: "pattern", label: "Pattern", type: "select", options: ["Circles","Diagonal","Grid","None"]}],
 run: v => runDesign(v, 1080, 1920, "whatsapp-story-maker", false)},
{id: "snapchat-design-maker", icon: "📱", name: "Snapchat Design Maker", cat: "Design",
 desc: "Design a Snapchat Design design at the exact 1080×1920 size. Describe it, AI generates the image, download PNG free.",
 sample: {headline: "Your Headline Here", subtext: "@yourhandle", style: "Ocean", pattern: "Circles"},
 fields: [{k: "headline", label: "Main text", type: "text", ph: "Your Headline Here"},
  {k: "subtext", label: "Small text (optional)", type: "text", ph: "@yourhandle"},
  {k: "style", label: "Color style", type: "select", options: ["Ocean","Sunset","Forest","Royal","Rose","Midnight","Gold","Mono"]},
  {k: "pattern", label: "Pattern", type: "select", options: ["Circles","Diagonal","Grid","None"]}],
 run: v => runDesign(v, 1080, 1920, "snapchat-design-maker", false)},
{id: "facebook-profile-picture-maker", icon: "👤", name: "Facebook Profile Picture Maker", cat: "Design",
 desc: "Design a Facebook Profile Picture profile picture design at the exact 1080×1080 size. Describe it, AI generates the image, download PNG free.",
 sample: {headline: "Your Name", subtext: "@yourhandle", style: "Ocean", pattern: "Circles"},
 fields: [{k: "headline", label: "Main text", type: "text", ph: "Your Name"},
  {k: "subtext", label: "Small text (optional)", type: "text", ph: "@yourhandle"},
  {k: "style", label: "Color style", type: "select", options: ["Ocean","Sunset","Forest","Royal","Rose","Midnight","Gold","Mono"]},
  {k: "pattern", label: "Pattern", type: "select", options: ["Circles","Diagonal","Grid","None"]}],
 run: v => runDesign(v, 1080, 1080, "facebook-profile-picture-maker", true)},
{id: "instagram-profile-picture-maker", icon: "👤", name: "Instagram Profile Picture Maker", cat: "Design",
 desc: "Design an Instagram Profile Picture profile picture design at the exact 1080×1080 size. Describe it, AI generates the image, download PNG free.",
 sample: {headline: "Your Name", subtext: "@yourhandle", style: "Ocean", pattern: "Circles"},
 fields: [{k: "headline", label: "Main text", type: "text", ph: "Your Name"},
  {k: "subtext", label: "Small text (optional)", type: "text", ph: "@yourhandle"},
  {k: "style", label: "Color style", type: "select", options: ["Ocean","Sunset","Forest","Royal","Rose","Midnight","Gold","Mono"]},
  {k: "pattern", label: "Pattern", type: "select", options: ["Circles","Diagonal","Grid","None"]}],
 run: v => runDesign(v, 1080, 1080, "instagram-profile-picture-maker", true)},
{id: "linkedin-profile-picture-maker", icon: "👤", name: "LinkedIn Profile Picture Maker", cat: "Design",
 desc: "Design a LinkedIn Profile Picture profile picture design at the exact 1080×1080 size. Describe it, AI generates the image, download PNG free.",
 sample: {headline: "Your Name", subtext: "@yourhandle", style: "Ocean", pattern: "Circles"},
 fields: [{k: "headline", label: "Main text", type: "text", ph: "Your Name"},
  {k: "subtext", label: "Small text (optional)", type: "text", ph: "@yourhandle"},
  {k: "style", label: "Color style", type: "select", options: ["Ocean","Sunset","Forest","Royal","Rose","Midnight","Gold","Mono"]},
  {k: "pattern", label: "Pattern", type: "select", options: ["Circles","Diagonal","Grid","None"]}],
 run: v => runDesign(v, 1080, 1080, "linkedin-profile-picture-maker", true)},
{id: "pinterest-profile-picture-maker", icon: "👤", name: "Pinterest Profile Picture Maker", cat: "Design",
 desc: "Design a Pinterest Profile Picture profile picture design at the exact 1080×1080 size. Describe it, AI generates the image, download PNG free.",
 sample: {headline: "Your Name", subtext: "@yourhandle", style: "Ocean", pattern: "Circles"},
 fields: [{k: "headline", label: "Main text", type: "text", ph: "Your Name"},
  {k: "subtext", label: "Small text (optional)", type: "text", ph: "@yourhandle"},
  {k: "style", label: "Color style", type: "select", options: ["Ocean","Sunset","Forest","Royal","Rose","Midnight","Gold","Mono"]},
  {k: "pattern", label: "Pattern", type: "select", options: ["Circles","Diagonal","Grid","None"]}],
 run: v => runDesign(v, 1080, 1080, "pinterest-profile-picture-maker", true)},
{id: "soundcloud-profile-picture-maker", icon: "👤", name: "SoundCloud Profile Picture Maker", cat: "Design",
 desc: "Design a SoundCloud Profile Picture profile picture design at the exact 1080×1080 size. Describe it, AI generates the image, download PNG free.",
 sample: {headline: "Your Name", subtext: "@yourhandle", style: "Ocean", pattern: "Circles"},
 fields: [{k: "headline", label: "Main text", type: "text", ph: "Your Name"},
  {k: "subtext", label: "Small text (optional)", type: "text", ph: "@yourhandle"},
  {k: "style", label: "Color style", type: "select", options: ["Ocean","Sunset","Forest","Royal","Rose","Midnight","Gold","Mono"]},
  {k: "pattern", label: "Pattern", type: "select", options: ["Circles","Diagonal","Grid","None"]}],
 run: v => runDesign(v, 1080, 1080, "soundcloud-profile-picture-maker", true)},
{id: "tumblr-profile-picture-maker", icon: "👤", name: "Tumblr Profile Picture Maker", cat: "Design",
 desc: "Design a Tumblr Profile Picture profile picture design at the exact 1080×1080 size. Describe it, AI generates the image, download PNG free.",
 sample: {headline: "Your Name", subtext: "@yourhandle", style: "Ocean", pattern: "Circles"},
 fields: [{k: "headline", label: "Main text", type: "text", ph: "Your Name"},
  {k: "subtext", label: "Small text (optional)", type: "text", ph: "@yourhandle"},
  {k: "style", label: "Color style", type: "select", options: ["Ocean","Sunset","Forest","Royal","Rose","Midnight","Gold","Mono"]},
  {k: "pattern", label: "Pattern", type: "select", options: ["Circles","Diagonal","Grid","None"]}],
 run: v => runDesign(v, 1080, 1080, "tumblr-profile-picture-maker", true)},
{id: "twitch-profile-picture-maker", icon: "👤", name: "Twitch Profile Picture Maker", cat: "Design",
 desc: "Design a Twitch Profile Picture profile picture design at the exact 1080×1080 size. Describe it, AI generates the image, download PNG free.",
 sample: {headline: "Your Name", subtext: "@yourhandle", style: "Ocean", pattern: "Circles"},
 fields: [{k: "headline", label: "Main text", type: "text", ph: "Your Name"},
  {k: "subtext", label: "Small text (optional)", type: "text", ph: "@yourhandle"},
  {k: "style", label: "Color style", type: "select", options: ["Ocean","Sunset","Forest","Royal","Rose","Midnight","Gold","Mono"]},
  {k: "pattern", label: "Pattern", type: "select", options: ["Circles","Diagonal","Grid","None"]}],
 run: v => runDesign(v, 1080, 1080, "twitch-profile-picture-maker", true)},
{id: "youtube-channel-icon-maker", icon: "👤", name: "YouTube Channel Icon Maker", cat: "Design",
 desc: "Design a YouTube Channel Icon profile picture design at the exact 1080×1080 size. Describe it, AI generates the image, download PNG free.",
 sample: {headline: "Your Name", subtext: "@yourhandle", style: "Ocean", pattern: "Circles"},
 fields: [{k: "headline", label: "Main text", type: "text", ph: "Your Name"},
  {k: "subtext", label: "Small text (optional)", type: "text", ph: "@yourhandle"},
  {k: "style", label: "Color style", type: "select", options: ["Ocean","Sunset","Forest","Royal","Rose","Midnight","Gold","Mono"]},
  {k: "pattern", label: "Pattern", type: "select", options: ["Circles","Diagonal","Grid","None"]}],
 run: v => runDesign(v, 1080, 1080, "youtube-channel-icon-maker", true)},
{id: "traffic-checker", icon: "📈", name: "Website Traffic Checker", cat: "Analysis",
 desc: "Check estimated monthly visits, bounce rate, traffic sources, top countries and keywords for any website (Similarweb data).",
 fields: [URLF("url", "Website URL")],
 sample: {url: "https://github.com"},
 run: async v => {
   const host = (v.url || "").trim().toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").split("/")[0].split("?")[0];
   if (!host.includes(".")) throw new Error("Enter a valid website, e.g. example.com");
   const cacheKey = "tbl_traffic_" + host;
   let d = null, cached = false;
   try {
     const c = JSON.parse(localStorage.getItem(cacheKey) || "null");
     if (c && Date.now() - c.at < 7 * 24 * 3600 * 1000) { d = c.data; cached = true; }
   } catch (e) {}
   if (!d) {
     d = await api("/api/traffic-checker", {domain: host});
     try { localStorage.setItem(cacheKey, JSON.stringify({at: Date.now(), data: d})); } catch (e) {}
   }
   return trafficDashboard(d, cached);
 }},
{id: "ai-writing-assistant", icon: "✍️", name: "AI Writing Assistant", cat: "Content",
 desc: "Real AI (Gemini) writing assistant — review and edit before use.",
 fields: [TA("text", "Topic, audience, type, tone and instructions")],
 sample: {text: "A friendly online tools website for creators and small businesses"},
 run: async v => { const d = await api("/api/ai-text", {mode: "write", text: v.text});
   return aiResult(d.result); }},
{id: "ai-email-writer", icon: "📧", name: "AI Email Writer", cat: "Content",
 desc: "Real AI (Gemini) email writer — review and edit before use.",
 fields: [TA("text", "Purpose, recipient context and key points")],
 sample: {text: "A friendly online tools website for creators and small businesses"},
 run: async v => { const d = await api("/api/ai-text", {mode: "email", text: v.text});
   return aiResult(d.result); }},
{id: "ai-text-rewriter", icon: "🔁", name: "AI Text Rewriter", cat: "Content",
 desc: "Real AI (Gemini) text rewriter — review and edit before use.",
 fields: [TA("text", "Text to rewrite, simplify or expand")],
 sample: {text: "A friendly online tools website for creators and small businesses"},
 run: async v => { const d = await api("/api/ai-text", {mode: "rewrite", text: v.text});
   return aiResult(d.result); }},
{id: "grammar-checker", icon: "✅", name: "AI Grammar Checker", cat: "Content",
 desc: "Real AI (Gemini) grammar checker — review and edit before use.",
 fields: [TA("text", "Text to check")],
 sample: {text: "A friendly online tools website for creators and small businesses"},
 run: async v => { const d = await api("/api/ai-text", {mode: "grammar", text: v.text});
   return aiResult(d.result); }},
{id: "ai-tone-changer", icon: "🎭", name: "AI Tone Changer", cat: "Content",
 desc: "Real AI (Gemini) tone changer — review and edit before use.",
 fields: [TA("text", "Tone + text, e.g. Professional: ...")],
 sample: {text: "A friendly online tools website for creators and small businesses"},
 run: async v => { const d = await api("/api/ai-text", {mode: "tone", text: v.text});
   return aiResult(d.result); }},
{id: "business-description-generator", icon: "🏢", name: "Business Description Generator", cat: "Content",
 desc: "Real AI (Gemini) business description generator — review and edit before use.",
 fields: [TA("text", "Business name, industry, services, audience, real differentiators")],
 sample: {text: "A friendly online tools website for creators and small businesses"},
 run: async v => { const d = await api("/api/ai-text", {mode: "business", text: v.text});
   return aiResult(d.result); }},
{id: "blog-outline-generator", icon: "🧾", name: "Blog Outline Generator", cat: "Content",
 desc: "Real AI (Gemini) blog outline generator — review and edit before use.",
 fields: [TA("text", "Topic, audience, main keyword")],
 sample: {text: "A friendly online tools website for creators and small businesses"},
 run: async v => { const d = await api("/api/ai-text", {mode: "outline", text: v.text});
   return aiResult(d.result); }},
{id: "meeting-notes-generator", icon: "📝", name: "Meeting Notes Generator", cat: "Content",
 desc: "Real AI (Gemini) meeting notes generator — review and edit before use.",
 fields: [TA("text", "Meeting notes or transcript")],
 sample: {text: "A friendly online tools website for creators and small businesses"},
 run: async v => { const d = await api("/api/ai-text", {mode: "meeting", text: v.text});
   return aiResult(d.result); }},
{id: "content-ideas-generator", icon: "💡", name: "Content Ideas Generator", cat: "Content",
 desc: "Real AI (Gemini) content ideas generator — review and edit before use.",
 fields: [TA("text", "Topic, industry, audience, platform")],
 sample: {text: "A friendly online tools website for creators and small businesses"},
 run: async v => { const d = await api("/api/ai-text", {mode: "ideas", text: v.text});
   return aiResult(d.result); }},
{id: "instagram-caption-generator", icon: "📸", name: "Instagram Caption Generator", cat: "Content",
 desc: "Real AI (Gemini) instagram caption generator — review and edit before use.",
 fields: [TA("text", "Instagram caption about: topic, tone")],
 sample: {text: "A friendly online tools website for creators and small businesses"},
 run: async v => { const d = await api("/api/ai-text", {mode: "social", text: v.text});
   return aiResult(d.result); }},
{id: "tiktok-script-generator", icon: "🎵", name: "TikTok Script Generator", cat: "Content",
 desc: "Real AI (Gemini) tiktok script generator — review and edit before use.",
 fields: [TA("text", "TikTok video script about: topic, length")],
 sample: {text: "A friendly online tools website for creators and small businesses"},
 run: async v => { const d = await api("/api/ai-text", {mode: "social", text: v.text});
   return aiResult(d.result); }},
{id: "youtube-title-generator", icon: "▶️", name: "YouTube Title Generator", cat: "Content",
 desc: "Real AI (Gemini) youtube title generator — review and edit before use.",
 fields: [TA("text", "YouTube titles for video about: topic")],
 sample: {text: "A friendly online tools website for creators and small businesses"},
 run: async v => { const d = await api("/api/ai-text", {mode: "social", text: v.text});
   return aiResult(d.result); }},
{id: "youtube-description-generator", icon: "▶️", name: "YouTube Description Generator", cat: "Content",
 desc: "Real AI (Gemini) youtube description generator — review and edit before use.",
 fields: [TA("text", "YouTube description for video about: topic")],
 sample: {text: "A friendly online tools website for creators and small businesses"},
 run: async v => { const d = await api("/api/ai-text", {mode: "social", text: v.text});
   return aiResult(d.result); }},
{id: "linkedin-post-generator", icon: "💼", name: "LinkedIn Post Generator", cat: "Content",
 desc: "Real AI (Gemini) linkedin post generator — review and edit before use.",
 fields: [TA("text", "LinkedIn post about: topic, tone")],
 sample: {text: "A friendly online tools website for creators and small businesses"},
 run: async v => { const d = await api("/api/ai-text", {mode: "social", text: v.text});
   return aiResult(d.result); }},
{id: "facebook-post-generator", icon: "👍", name: "Facebook Post Generator", cat: "Content",
 desc: "Real AI (Gemini) facebook post generator — review and edit before use.",
 fields: [TA("text", "Facebook post about: topic, tone")],
 sample: {text: "A friendly online tools website for creators and small businesses"},
 run: async v => { const d = await api("/api/ai-text", {mode: "social", text: v.text});
   return aiResult(d.result); }},
{id: "social-bio-generator", icon: "👤", name: "Social Media Bio Generator", cat: "Content",
 desc: "Real AI (Gemini) social media bio generator — review and edit before use.",
 fields: [TA("text", "Bio for platform, who you are, what you do")],
 sample: {text: "A friendly online tools website for creators and small businesses"},
 run: async v => { const d = await api("/api/ai-text", {mode: "social", text: v.text});
   return aiResult(d.result); }},
{id: "hook-generator", icon: "🪝", name: "Social Media Hook Generator", cat: "Content",
 desc: "Real AI (Gemini) social media hook generator — review and edit before use.",
 fields: [TA("text", "Hooks for content about: topic, platform")],
 sample: {text: "A friendly online tools website for creators and small businesses"},
 run: async v => { const d = await api("/api/ai-text", {mode: "social", text: v.text});
   return aiResult(d.result); }},
{id: "cta-generator", icon: "📣", name: "CTA Generator", cat: "Content",
 desc: "Real AI (Gemini) cta generator — review and edit before use.",
 fields: [TA("text", "Call-to-action lines for: product/offer")],
 sample: {text: "A friendly online tools website for creators and small businesses"},
 run: async v => { const d = await api("/api/ai-text", {mode: "social", text: v.text});
   return aiResult(d.result); }},
{id: "keyword-suggestions", icon: "🔑", name: "Keyword Suggestion Generator", cat: "Keywords",
 desc: "Real AI (Gemini) keyword suggestion generator — review and edit before use.",
 fields: [TA("text", "Seed keyword, industry, country, intent")],
 sample: {text: "A friendly online tools website for creators and small businesses"},
 run: async v => { const d = await api("/api/ai-text", {mode: "keywords", text: v.text});
   return aiResult(d.result); }},
{id: "related-keywords", icon: "🔗", name: "Related Keywords Finder", cat: "Keywords",
 desc: "Real AI (Gemini) related keywords finder — review and edit before use.",
 fields: [TA("text", "Seed keyword for related + long-tail ideas")],
 sample: {text: "A friendly online tools website for creators and small businesses"},
 run: async v => { const d = await api("/api/ai-text", {mode: "keywords", text: v.text});
   return aiResult(d.result); }},

{id: "character-counter", icon: "🔢", name: "Character Counter", cat: "Content",
 desc: "Count characters with/without spaces, words, sentences, paragraphs and lines locally.",
 fields: [TA("text", "Your text")], sample: {text: "Hello TinyBeeLab! Small tools."},
 run: v => textResult(`Characters: ${[...v.text].length}\nWithout spaces: ${[...v.text.replace(/\s/g,"")].length}\nWords: ${(v.text.match(/\S+/g)||[]).length}\nSentences: ${(v.text.match(/[.!?]+/g)||[]).length}\nParagraphs: ${v.text.split(/\n\s*\n/).filter(Boolean).length}\nLines: ${v.text.split("\n").length}`)},
{id: "reading-time-calculator", icon: "⏱️", name: "Reading Time Calculator", cat: "Content",
 desc: "Estimate reading time from word count and your words-per-minute speed.",
 fields: [TA("text", "Your text"), T("wpm", "Words per minute", "200")],
 sample: {text: "word ".repeat(400), wpm: "200"},
 run: v => { const w=(v.text.match(/\S+/g)||[]).length, wpm=Math.max(50,+v.wpm||200);
   return textResult(`${w} words at ${wpm} wpm = about ${(w/wpm).toFixed(1)} minutes (estimate).`); }},
{id: "text-cleanup", icon: "🧹", name: "Text Cleanup Tool", cat: "Content",
 desc: "Remove extra spaces, blank lines and duplicate lines locally.",
 fields: [TA("text", "Messy text")], sample: {text: "Hello   world\n\n\nHello   world\nBye"},
 run: v => { const lines=v.text.split("\n").map(l=>l.trim().replace(/\s+/g," ")).filter(Boolean);
   return textResult([...new Set(lines)].join("\n")); }},
{id: "keyword-frequency", icon: "📊", name: "Keyword Frequency Counter", cat: "Keywords",
 desc: "Word frequency table from your text, processed locally.",
 fields: [TA("text", "Your text")], sample: {text: "seo tools seo website tools seo"},
 run: v => { const m={}; (v.text.toLowerCase().match(/[a-z0-9]+/g)||[]).forEach(w=>m[w]=(m[w]||0)+1);
   return textResult(Object.entries(m).sort((a,b)=>b[1]-a[1]).map(([w,c])=>`${w}: ${c}`).join("\n")); }},
{id: "keyword-clustering", icon: "🗂️", name: "Keyword Clustering Tool", cat: "Keywords",
 desc: "Group keywords by shared topic words (stemming method, not SERP data).",
 fields: [TA("text", "Keywords, one per line")], sample: {text: "seo tools\nfree seo tools\npdf merger\nmerge pdf online"},
 run: v => {
   const seenKw = new Set();
   const ks = v.text.split("\n").map(x => x.trim()).filter(x =>
     x && !seenKw.has(x.toLowerCase()) && seenKw.add(x.toLowerCase()));
   if (ks.length < 2) throw new Error("Enter at least 2 keywords, one per line.");
   const stop = new Set("the a an and or of to in for on with how what is are best top free online near me".split(" "));
   const stem = w => w.toLowerCase().replace(/[^a-z0-9]/g, "")
     .replace(/(ing|edly|ed|es|s)$/, "");
   const toks = ks.map(k => new Set(k.toLowerCase().split(/\s+/)
     .map(stem).filter(w => w.length > 2 && !stop.has(w))));
   const parent = ks.map((_, i) => i);
   const find = x => parent[x] === x ? x : (parent[x] = find(parent[x]));
   for (let i = 0; i < ks.length; i++) for (let j = i + 1; j < ks.length; j++) {
     const shared = [...toks[i]].filter(w => toks[j].has(w));
     const jaccard = shared.length / Math.max(1, new Set([...toks[i], ...toks[j]]).size);
     const buy = t => [...t].some(w => ["buy","order","deliveri","delivery","price","shop"].includes(w) && w !== "shop");
     const intentClash = buy(toks[i]) !== buy(toks[j]);
     if (!intentClash && (shared.length >= 2 || (shared.length === 1 && jaccard >= 0.34)))
       parent[find(i)] = find(j);
   }
   const groups = {}; const assigned = new Set();
   ks.forEach((k, i) => { const key = k.toLowerCase();
     if (assigned.has(key)) return; assigned.add(key);
     const r = find(i); (groups[r] = groups[r] || []).push(k); });
   const named = Object.values(groups).map(items => {
     const freq = {};
     items.forEach(k => k.toLowerCase().split(/\s+/)
       .filter(w => stem(w).length > 2 && !stop.has(stem(w)))
       .forEach(w => { const key = stem(w);
         freq[key] = freq[key] || {n: 0, word: w};
         freq[key].n++; if (w.length < freq[key].word.length) freq[key].word = w; }));
     const label = Object.values(freq).sort((a, b) => b.n - a.n)
       .slice(0, 2).map(x => x.word).join(" ") || items[0];
     return {label, items};
   }).sort((a, b) => b.items.length - a.items.length);
   const text = named.map(g => "Cluster: " + g.label + " (" + g.items.length + ")\n- " +
     g.items.join("\n- ")).join("\n\n") +
     "\n\nMethod: shared topic words with stemming (bean = beans). Not SERP data.";
   return {html: mdHtml(text), text, raw: {clusters: named},
     download: {name: "keyword-clusters.txt", content: text}};
 }},
{id: "keyword-intent-classifier", icon: "🎯", name: "Keyword Intent Classifier", cat: "Keywords",
 desc: "Heuristic intent estimate: informational, navigational, commercial or transactional.",
 fields: [TA("text", "Keywords, one per line")], sample: {text: "how to merge pdf\nbuy seo tool\nbest pdf editor\ngithub login"},
 run: v => {
   const brands = "starbucks|mcdonald|amazon|google|youtube|facebook|instagram|twitter|linkedin|github|apple|microsoft|netflix|spotify|nike|adidas|ikea|walmart|target|ebay|paypal|whatsapp|tiktok|snapchat|pinterest|reddit|wikipedia|chatgpt|openai|tinybeelab";
   const rows = v.text.split("\n").map(x => x.trim()).filter(Boolean).map(k => {
     const s = " " + k.toLowerCase() + " ";
     let intent;
     if (new RegExp("\\b(" + brands + ")\\b").test(s) &&
         /opening hours|hours|login|sign in|official|website|near me|location|address|menu|contact|phone|app|download/.test(s))
       intent = "Navigational";
     else if (/\b(buy|order|price|pricing|cost|discount|coupon|deal|shop|purchase|subscribe|book|hire|rent|delivery|for sale)\b/.test(s))
       intent = "Transactional";
     else if (/\b(best|top|review|reviews|vs|versus|compare|comparison|alternative|alternatives|recommended)\b/.test(s))
       intent = "Commercial";
     else if (/\b(login|sign in|official site|website|homepage)\b/.test(s))
       intent = "Navigational";
     else intent = "Informational";
     return [esc(k), intent];
   });
   if (!rows.length) throw new Error("Enter keywords, one per line.");
   const text = rows.map(r => r[0].replace(/&amp;/g, "&") + " — " + r[1]).join("\n");
   return {html: table(rows, ["Keyword", "Intent (heuristic estimate)"]),
     text, raw: {results: rows.map(r => ({keyword: r[0], intent: r[1]}))}};
 }},
{id: "keyword-list-cleaner", icon: "🧽", name: "Keyword List Cleaner", cat: "Keywords",
 desc: "Deduplicate, trim, lowercase and sort a keyword list locally.",
 fields: [TA("text", "Keywords, one per line")], sample: {text: "SEO Tools\nseo tools\n PDF Merger "},
 run: v => textResult([...new Set(v.text.split("\n").map(x=>x.trim().toLowerCase()).filter(Boolean))].sort().join("\n"))},
{id: "keyword-comparison", icon: "⚖️", name: "Keyword Comparison Tool", cat: "Keywords",
 desc: "Compare keyword structure and shared terms. No invented volume/CPC.",
 fields: [TA("text", "Keywords, one per line")], sample: {text: "free seo tools\nseo tools online"},
 run: v => { const ks=v.text.split("\n").filter(Boolean);
   return textResult(ks.map(k=>`${k}: ${k.split(/\s+/).length} words, ${k.length} chars`).join("\n")+"\nVerified volume/CPC unavailable without a data provider."); }},
{id: "keyword-cannibalization-checker", icon: "🔍", name: "Keyword Cannibalization Checker", cat: "Keywords",
 desc: "Find potential overlap from page titles/URLs you paste (potential, not proof).",
 fields: [TA("text", "One page title or URL per line")], sample: {text: "Free SEO Tools Guide\nBest Free SEO Tools"},
 run: v => { const ls=v.text.split("\n").filter(Boolean), seen={};
   ls.forEach(l=>l.toLowerCase().match(/[a-z0-9]+/g)?.forEach(w=>{(seen[w]=seen[w]||[]).push(l);}));
   const shared=Object.entries(seen).filter(([,a])=>new Set(a).size>1);
   return textResult(shared.length?shared.map(([w,a])=>`"${w}" in ${new Set(a).size} pages — potential overlap`).join("\n"):"No shared terms found."); }},
{id: "keyword-metrics-checker", hidden: true, icon: "📈", name: "Keyword Volume & CPC Checker", cat: "Keywords",
 desc: "Verified volume/CPC/difficulty needs an approved data provider — no fake metrics.",
 fields: [T("text", "Keyword")], sample: {text: "seo tools"},
 run: v => textResult("Verified keyword metrics are unavailable. Connect an approved data provider (Google Ads Keyword Planning with API access approval, or licensed provider). AI keyword ideas are available in Keyword Suggestion Generator, labelled separately.")},
{id: "twitter-card-generator", icon: "🐦", name: "Twitter Card Generator", cat: "Meta & Schema",
 desc: "Generate twitter:card meta tags with preview values.",
 fields: [T("title","Title","My Page"),T("description","Description","A great page"),T("image","Image URL","https://example.com/og.png"),T("site","@site (optional)","")],
 sample: {title:"TinyBeeLab",description:"Small tools. Big possibilities.",image:"https://example.com/og.png",site:""},
 run: v => textResult(`<meta name="twitter:card" content="summary_large_image">\n<meta name="twitter:title" content="${esc(v.title)}">\n<meta name="twitter:description" content="${esc(v.description)}">\n<meta name="twitter:image" content="${esc(v.image)}">${v.site?`\n<meta name="twitter:site" content="${esc(v.site)}">`:""}`)},
{id: "canonical-url-generator", icon: "🔗", name: "Canonical URL Generator", cat: "Meta & Schema",
 desc: "Generate a canonical link tag. Canonical is a hint, not a force.",
 fields: [URLF("url","Preferred URL")], sample:{url:"https://example.com/page"},
 run: v => { const u=new URL(v.url); return textResult(`<link rel="canonical" href="${u.href}">`); }},
{id: "robots-meta-generator", icon: "🤖", name: "Robots Meta Tag Generator", cat: "Meta & Schema",
 desc: "Generate robots meta directives without contradictions.",
 fields: [S("index","Indexing",["index","noindex"]),S("follow","Links",["follow","nofollow"])],
 sample:{index:"index",follow:"follow"},
 run: v => textResult(`<meta name="robots" content="${v.index}, ${v.follow}">\nX-Robots-Tag: ${v.index}, ${v.follow}\nNote: robots.txt and meta robots differ; don't block in robots.txt if crawlers must read noindex.`)},
{id: "json-ld-generator", icon: "🧩", name: "JSON-LD Generator", cat: "Meta & Schema",
 desc: "Format, validate and wrap JSON-LD in a script tag.",
 fields: [TA("text","JSON-LD")], sample:{text:'{"@context":"https://schema.org","@type":"WebSite","name":"TinyBeeLab"}'},
 run: v => { const d=JSON.parse(v.text); if(!d["@context"]||!d["@type"]) throw new Error("Missing @context or @type");
   return textResult(`<script type="application/ld+json">\n${JSON.stringify(d,null,2)}\n</script>`); }},
{id: "structured-data-validator", icon: "✅", name: "Structured Data Validator", cat: "Meta & Schema",
 desc: "Validate JSON-LD syntax, @context and @type. Not a Google rich-result guarantee.",
 fields: [TA("text","JSON-LD")], sample:{text:'{"@context":"https://schema.org","@type":"Organization","name":"TinyBeeLab"}'},
 run: v => { let d; try{d=JSON.parse(v.text);}catch(e){return textResult("Invalid JSON: "+e.message);}
   const issues=[]; if(!d["@context"])issues.push("Missing @context"); if(!d["@type"])issues.push("Missing @type");
   return textResult(issues.length?issues.join("\n"):`Valid JSON-LD syntax. Type: ${d["@type"]}. Google rich-result eligibility is separate — use Google Rich Results Test.`); }},
{id: "social-media-preview", icon: "👀", name: "Social Media Preview Generator", cat: "Meta & Schema",
 desc: "Visual simulation of Facebook/LinkedIn/X share cards.",
 fields: [T("title","Title","TinyBeeLab"),T("description","Description","Small tools. Big possibilities."),URLF("url","URL")],
 sample:{title:"TinyBeeLab",description:"Small tools. Big possibilities.",url:"https://example.com"},
 run: v => jsonResult(v,`<div class="card"><h3>${esc(v.title)}</h3><p>${esc(v.description)}</p><p class="muted">${esc(v.url)} — preview simulation, platforms may render differently.</p></div>`)},
{id: "hreflang-generator", icon: "🌍", name: "Hreflang Tag Generator", cat: "Meta & Schema",
 desc: "Generate hreflang alternate link tags from lang=url lines.",
 fields: [TA("text","lang=url per line")], sample:{text:"en=https://example.com/\nar=https://example.com/ar/"},
 run: v => textResult(v.text.split("\n").filter(Boolean).map(l=>{const [lang,url]=l.split("=");return `<link rel="alternate" hreflang="${lang.trim()}" href="${url.trim()}">`;}).join("\n"))},
{id: "html-meta-extractor", icon: "🏷️", name: "HTML Meta Tag Extractor", cat: "Meta & Schema",
 desc: "Extract title/meta/canonical/OG/Twitter from pasted HTML locally.",
 fields: [TA("text","Paste HTML")], sample:{text:"<title>Hi</title><meta name=\"description\" content=\"Desc\">"},
 run: v => { const get=re=>(v.text.match(re)||[])[1]||"";
   return textResult(`Title: ${get(/<title>([^<]*)<\/title>/i)}\nDescription: ${get(/name="description" content="([^"]*)"/i)}\nCanonical: ${get(/rel="canonical" href="([^"]*)"/i)}\nOG title: ${get(/property="og:title" content="([^"]*)"/i)}`); }},
{id: "schema-comparison", icon: "⚖️", name: "Schema Comparison Tool", cat: "Meta & Schema",
 desc: "Compare two JSON-LD objects: added, removed, changed properties.",
 fields: [TA("a","First JSON-LD"),TA("b","Second JSON-LD")],
 sample:{a:'{"@type":"Organization","name":"A"}',b:'{"@type":"Organization","name":"B","url":"https://example.com"}'},
 run: v => { const a=JSON.parse(v.a),b=JSON.parse(v.b),out=[];
   Object.keys(b).forEach(k=>{if(!(k in a))out.push("Added: "+k);else if(JSON.stringify(a[k])!==JSON.stringify(b[k]))out.push(`Changed: ${k}: ${a[k]} -> ${b[k]}`);});
   Object.keys(a).forEach(k=>{if(!(k in b))out.push("Removed: "+k);});
   return textResult(out.join("\n")||"No differences."); }},
{id: "redirect-trace", icon: "↪️", name: "Redirect Trace Checker", cat: "Technical",
 desc: "Trace redirect chain with status and final URL (safe fetch).",
 fields: [URLF("url","URL")], sample:{url:"https://example.com"},
 run: async v => { const d=await api("/api/status-checker",{url:v.url});
   return jsonResult(d,`<p>Status <b>${d.status}</b> · Final: ${esc(d.url)} · Redirects: ${d.redirect_count}</p><pre>${esc(JSON.stringify(d.redirects,null,2))}</pre>`); }},
{id: "indexability-checker", icon: "🔎", name: "Indexability Checker", cat: "Technical",
 desc: "Check status, robots meta, canonical signals. Not confirmed Google indexing.",
 fields: [URLF("url","URL")], sample:{url:"https://example.com"},
 run: async v => { const d=await api("/api/meta-analyzer",{url:v.url});
   return jsonResult(d,`<p>Status ${d.status} · Robots: ${esc(d.robots||"none")} · Canonical: ${esc(d.canonical||"none")}</p><p class="muted">Public signals only. Confirmed indexing needs Search Console.</p>`); }},
{id: "hreflang-checker", icon: "🌐", name: "Hreflang Checker", cat: "Technical",
 desc: "Inspect hreflang tags on a public page.",
 fields: [URLF("url","URL")], sample:{url:"https://example.com"},
 run: async v => { const d=await api("/api/meta-analyzer",{url:v.url});
   return jsonResult(d,`<p>${(d.hreflang||[]).length} hreflang tags found.</p><pre>${esc(JSON.stringify(d.hreflang,null,2))}</pre>`); }},
{id: "crawlability-checker", icon: "🕷️", name: "Website Crawlability Checker", cat: "Technical",
 desc: "Limited safe check: status, robots/sitemap signals, links. Not an unlimited crawler.",
 fields: [URLF("url","URL")], sample:{url:"https://example.com"},
 run: async v => { const d=await api("/api/meta-analyzer",{url:v.url});
   return jsonResult(d,`<p>Status ${d.status} · Internal ${d.internal_links} · External ${d.external_links} · Robots meta: ${esc(d.robots||"none")}</p>`); }},
{id: "sitemap-extractor", icon: "🗺️", name: "Sitemap URL Extractor", cat: "Technical",
 desc: "Extract URLs from pasted sitemap XML, count duplicates.",
 fields: [TA("text","Sitemap XML")], sample:{text:"<urlset><url><loc>https://example.com/</loc></url></urlset>"},
 run: v => { const urls=[...v.text.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m=>m[1]);
   return textResult(`${urls.length} URLs, ${urls.length-new Set(urls).size} duplicates\n`+urls.join("\n")); }},
{id: "page-indexing-diagnostics", icon: "🩺", name: "Page Indexing Diagnostics", cat: "Technical",
 desc: "Combine status, robots, canonical and content signals.",
 fields: [URLF("url","URL")], sample:{url:"https://example.com"},
 run: async v => { const d=await api("/api/meta-analyzer",{url:v.url});
   return jsonResult(d,`<p>Status ${d.status} · Words ${d.word_count} · Canonical ${esc(d.canonical||"none")} · Robots ${esc(d.robots||"none")}</p><p class="muted">Diagnostics only — not confirmed Google index status.</p>`); }},
{id: "jpg-to-png", icon: "🖼️", name: "JPG to PNG Converter", cat: "Images",
 desc: "Convert JPG image data to PNG in your browser.",
 fields: [{k:"file",label:"JPG image",type:"file",accept:"image/jpeg"}], sample:{},
 run: v => convertImage(v,"image/png","converted.png")},
{id: "png-to-jpg", icon: "🖼️", name: "PNG to JPG Converter", cat: "Images",
 desc: "Convert PNG to JPG on white background (transparency removed).",
 fields: [{k:"file",label:"PNG image",type:"file",accept:"image/png"}], sample:{},
 run: v => convertImage(v,"image/jpeg","converted.jpg",true)},
{id: "webp-converter", icon: "🖼️", name: "WebP Converter", cat: "Images",
 desc: "Convert image to WebP if your browser encoder supports it.",
 fields: [{k:"file",label:"Image",type:"file",accept:"image/*"}], sample:{},
 run: v => convertImage(v,"image/webp","converted.webp")},
{id: "image-information", icon: "ℹ️", name: "Image Information", cat: "Images",
 desc: "Show file name, type, size, dimensions and aspect ratio. No invented EXIF.",
 fields: [{k:"file",label:"Image",type:"file",accept:"image/*"}], sample:{},
 run: v => editImage(v,(img,canvas,ctx)=>{canvas.width=img.naturalWidth;canvas.height=img.naturalHeight;ctx.drawImage(img,0,0);
   return `${v.file.name} · ${v.file.type} · ${(v.file.size/1024).toFixed(1)} KB · ${img.naturalWidth}×${img.naturalHeight} · aspect ${(img.naturalWidth/img.naturalHeight).toFixed(2)}`;})},
{id: "image-size-calculator", icon: "📐", name: "Image Size Calculator", cat: "Images",
 desc: "Megapixels, aspect ratio and raw pixel memory estimate.",
 fields: [T("w","Width px","1920"),T("h","Height px","1080")], sample:{w:"1920",h:"1080"},
 run: v => { const w=+v.w,h=+v.h; if(!(w>0&&h>0)) throw new Error("Enter positive dimensions.");
   return textResult(`${w}×${h} = ${((w*h)/1e6).toFixed(2)} megapixels\nAspect ${(w/h).toFixed(3)}\nRaw RGBA memory ≈ ${((w*h*4)/1048576).toFixed(1)} MB (not compressed file size)`); }},
{id: "pdf-page-counter", icon: "📄", name: "PDF Page Counter", cat: "PDF",
 desc: "Count actual PDF pages in your browser.",
 fields: [{k:"file",label:"PDF file",type:"file",accept:"application/pdf"}], sample:{},
 run: async v => { const doc=await loadPdf(v.file);
   return textResult(`${doc.getPageCount()} pages · ${(v.file.size/1024).toFixed(1)} KB`); }},
{id: "pdf-watermark", icon: "💧", name: "PDF Watermark Tool", cat: "PDF",
 desc: "Add a text watermark to every PDF page locally.",
 fields: [{k:"file",label:"PDF file",type:"file",accept:"application/pdf"},T("text","Watermark text","CONFIDENTIAL")],
 sample:{text:"CONFIDENTIAL"},
 run: async v => { const {StandardFonts,rgb,degrees}=await loadPdfLib(); const doc=await loadPdf(v.file);
   const font=await doc.embedFont(StandardFonts.HelveticaBold);
   doc.getPages().forEach(p=>{const {width,height}=p.getSize();
     p.drawText(v.text||"CONFIDENTIAL",{x:width/4,y:height/2,size:42,font,color:rgb(.8,.2,.2),opacity:.3,rotate:degrees(30)});});
   return pdfResult(await doc.save(),"watermarked.pdf","Watermark added."); }},
{id: "pdf-page-extractor", icon: "📑", name: "PDF Page Extractor", cat: "PDF",
 desc: "Extract selected pages (e.g. 1-3,5) to a new PDF.",
 fields: [{k:"file",label:"PDF file",type:"file",accept:"application/pdf"},T("pages","Pages","1")],
 sample:{pages:"1"},
 run: async v => { const {PDFDocument}=await loadPdfLib(); const src=await loadPdf(v.file);
   const keep=parsePageRange(v.pages,src.getPageCount()); if(!keep.length) throw new Error("Enter valid pages.");
   const out=await PDFDocument.create(); (await out.copyPages(src,keep)).forEach(p=>out.addPage(p));
   return pdfResult(await out.save(),"extracted.pdf",`Extracted ${keep.length} page(s).`); }},
{id: "social-media-post-maker", icon: "📱", name: "Social Media Post Maker", cat: "Design",
 desc: "Design a 1080×1080 social post. Describe it, AI generates the image, download PNG free.",
 sample:{headline:"Your Headline Here",subtext:"",style:"Ocean",pattern:"Circles"},
 fields:[{k:"headline",label:"Main text",type:"text"},{k:"subtext",label:"Small text",type:"text"},{k:"style",label:"Color style",type:"select",options:["Ocean","Sunset","Forest","Royal","Rose","Midnight","Gold","Mono"]},{k:"pattern",label:"Pattern",type:"select",options:["Circles","Diagonal","Grid","None"]}],
 run: v => runDesign(v,1080,1080,"social-media-post-maker",false)},
{id: "open-house-flyer-maker", icon: "🏠", name: "Open House Flyer Maker", cat: "Design",
 desc: "Design an open-house flyer 1080×1350 using only facts you provide. Describe it, AI generates the image, download PNG free.",
 sample:{headline:"Open House",subtext:"",style:"Gold",pattern:"None"},
 fields:[{k:"headline",label:"Main text",type:"text"},{k:"subtext",label:"Small text",type:"text"},{k:"style",label:"Color style",type:"select",options:["Ocean","Sunset","Forest","Royal","Rose","Midnight","Gold","Mono"]},{k:"pattern",label:"Pattern",type:"select",options:["Circles","Diagonal","Grid","None"]}],
 run: v => runDesign(v,1080,1350,"open-house-flyer-maker",false)},
{id: "real-estate-carousel-maker", icon: "🏡", name: "Real Estate Carousel Maker", cat: "Design",
 desc: "Design a 1080×1080 property carousel slide from verified facts. Describe it, AI generates the image, download PNG free.",
 sample:{headline:"Property Highlight",subtext:"",style:"Forest",pattern:"None"},
 fields:[{k:"headline",label:"Main text",type:"text"},{k:"subtext",label:"Small text",type:"text"},{k:"style",label:"Color style",type:"select",options:["Ocean","Sunset","Forest","Royal","Rose","Midnight","Gold","Mono"]},{k:"pattern",label:"Pattern",type:"select",options:["Circles","Diagonal","Grid","None"]}],
 run: v => runDesign(v,1080,1080,"real-estate-carousel-maker",false)},
{id: "property-marketing-maker", icon: "🏘️", name: "Property Marketing Graphic Maker", cat: "Design",
 desc: "Design a 1200×628 property graphic from verified facts. Describe it, AI generates the image, download PNG free.",
 sample:{headline:"Just Listed",subtext:"",style:"Royal",pattern:"None"},
 fields:[{k:"headline",label:"Main text",type:"text"},{k:"subtext",label:"Small text",type:"text"},{k:"style",label:"Color style",type:"select",options:["Ocean","Sunset","Forest","Royal","Rose","Midnight","Gold","Mono"]},{k:"pattern",label:"Pattern",type:"select",options:["Circles","Diagonal","Grid","None"]}],
 run: v => runDesign(v,1200,628,"property-marketing-maker",false)},
{id: "mortgage-calculator", icon: "🏠", name: "Mortgage Calculator", cat: "Calculators",
 desc: "Monthly payment, total interest and total paid. Excludes tax/insurance/fees.",
 fields:[CUR(),T("price","Property price","300000"),T("down","Down payment","60000"),T("rate","Annual rate %","6"),T("years","Years","30")],
 sample:{currency:"$",price:"300000",down:"60000",rate:"6",years:"30"},
 run:v=>{const P=+v.price-+v.down,r=+v.rate/1200,n=+v.years*12;if(!(P>0&&r>=0&&n>0))throw new Error("Check inputs.");
  const m=r===0?P/n:P*r*Math.pow(1+r,n)/(Math.pow(1+r,n)-1);
  return textResult(`Loan: ${fmtMoney(v,P)}\nMonthly payment: ${fmtMoney(v,m)}\nTotal interest: ${fmtMoney(v,m*n-P)}\nTotal paid: ${fmtMoney(v,m*n)}\nExcludes tax, insurance, fees.`);}},
{id: "down-payment-calculator", icon: "💵", name: "Down Payment Calculator", cat: "Calculators",
 desc: "Down payment amount and remaining mortgage.",
 fields:[CUR(),T("price","Price","300000"),T("pct","Down payment %","20"),T("costs","Other upfront costs (fees, taxes, registration)","0")],
 sample:{currency:"$",price:"300000",pct:"20",costs:"0"},
 run:v=>{const d=+v.price*+v.pct/100;return textResult(`Down payment: ${fmtMoney(v,d)}\nMortgage: ${fmtMoney(v,+v.price-d)}\nTotal cash needed upfront: ${fmtMoney(v,d+(+v.costs||0))}`);}},
{id: "mortgage-affordability", icon: "🧮", name: "Mortgage Affordability Calculator", cat: "Calculators",
 desc: "Estimate affordable price using the 28% housing and 36% total-debt guides. Not lender approval.",
 fields:[CUR(),T("income","Gross monthly income","12500"),T("debts","Monthly debts","850"),T("down","Down payment","180000"),T("rate","Rate %","5.9"),T("years","Years","25"),T("taxIns","Monthly tax + insurance (estimate)","0")],
 sample:{currency:"$",income:"12500",debts:"850",down:"180000",rate:"5.9",years:"25",taxIns:"0"},
 run:v=>{
  const income=+v.income, debts=+v.debts||0, taxIns=+v.taxIns||0;
  if(!(income>0)) throw new Error("Enter your gross monthly income.");
  const housing28=Math.max(0,income*0.28-taxIns);
  const total36=Math.max(0,income*0.36-debts-taxIns);
  const budget=Math.min(housing28,total36);
  const ratePct = v.rate === "" || v.rate == null ? 5.9 : +v.rate;
  const yearsN = v.years === "" || v.years == null ? 25 : +v.years;
  const r=ratePct/1200,n=yearsN*12;
  if(!(n>0)||isNaN(r)||r<0) throw new Error("Check rate and years.");
  const loan=r===0?budget*n:budget*(Math.pow(1+r,n)-1)/(r*Math.pow(1+r,n));
  return textResult(
   `28% housing guide: ${fmtMoney(v,housing28)}/mo for mortgage payment\n`+
   `36% total-debt guide: ${fmtMoney(v,total36)}/mo after debts\n`+
   `Safe monthly payment used (lower of the two): ${fmtMoney(v,budget)}\n`+
   `Estimated loan you can afford: ${fmtMoney(v,loan)}\n`+
   `Estimated affordable home price: ${fmtMoney(v,loan+(+v.down||0))} `+
   `(loan + down payment ${fmtMoney(v,+v.down||0)}, at ${ratePct}% for ${yearsN} years)\n`+
   `Estimate only, not lender approval. Tax/insurance field above is already subtracted from the payment budget.`);}},

{id: "savings-calculator", icon: "🐷", name: "Savings Calculator", cat: "Calculators",
 desc: "Project savings with monthly contributions. Projection, not guarantee.",
 fields:[T("start","Starting savings","1000"),T("monthly","Monthly contribution","200"),T("rate","Annual rate %","4"),T("years","Years","10")],
 sample:{start:"1000",monthly:"200",rate:"4",years:"10"},
 run:v=>{let bal=+v.start;const r=+v.rate/1200;for(let i=0;i<+v.years*12;i++)bal=bal*(1+r)+ +v.monthly;
  const contrib=+v.start+ +v.monthly*+v.years*12;
  return textResult(`Final balance: ${bal.toFixed(2)}\nContributions: ${contrib.toFixed(2)}\nInterest: ${(bal-contrib).toFixed(2)}`);}},
{id: "simple-interest-calculator", icon: "％", name: "Simple Interest Calculator", cat: "Calculators",
 desc: "Simple Interest = Principal × Rate × Time.",
 fields:[T("p","Principal","10000"),T("rate","Annual rate %","5"),T("years","Years","3")],
 sample:{p:"10000",rate:"5",years:"3"},
 run:v=>{const i=+v.p*+v.rate/100*+v.years;return textResult(`Interest: ${i.toFixed(2)}\nFinal amount: ${(+v.p+i).toFixed(2)}`);}},
{id: "investment-return-calculator", icon: "📈", name: "Investment Return Calculator", cat: "Calculators",
 desc: "Profit/loss and percentage return from your own numbers.",
 fields:[T("initial","Initial investment","10000"),T("final","Current/sale value","13000"),T("added","Additional contributions","0"),T("years","Years","3")],
 sample:{initial:"10000",final:"13000",added:"0",years:"3"},
 run:v=>{const total=+v.initial+(+v.added||0),profit=+v.final-total;
  return textResult(`Profit/loss: ${profit.toFixed(2)}\nReturn: ${(profit/total*100).toFixed(2)}%\nAnnualized approx: ${((Math.pow(+v.final/total,1/+v.years)-1)*100).toFixed(2)}%`);}},
{id: "gross-to-net-salary", icon: "💼", name: "Gross-to-Net Salary Estimator", cat: "Calculators",
 desc: "Estimate take-home pay using your own deduction % from your payslip. No invented tax rates.",
 fields:[S("country","Country (sets currency)",["USA","UK","Canada","Australia","Saudi Arabia","UAE"]),T("gross","Annual gross salary","68500"),T("deduct","Total deductions % (tax + payroll, from your payslip)","28.5")],
 sample:{country:"UK",gross:"68500",deduct:"28.5"},
 run:v=>{
  const sym={USA:"$",UK:"£",Canada:"CA$",Australia:"A$","Saudi Arabia":"SAR ",UAE:"AED "}[v.country]||"";
  const gross=+v.gross, ded=+v.deduct;
  if(!(gross>0)||isNaN(ded)||ded<0||ded>=100) throw new Error("Enter gross salary and a deduction % between 0 and 100.");
  const net=gross*(1-ded/100), f=x=>sym+x.toLocaleString(undefined,{minimumFractionDigits:2,maximumFractionDigits:2});
  return textResult(`Country: ${v.country}\nGross/year: ${f(gross)}\nDeductions (${ded}%): ${f(gross-net)}\nEstimated net/year: ${f(net)}\nNet/month: ${f(net/12)}\nNet/week: ${f(net/52)}\nEstimate using YOUR deduction % — not tax advice. Check your payslip or official calculator for your exact rate.`);}},

{id: "hourly-to-annual-salary", icon: "⏰", name: "Hourly to Annual Salary Converter", cat: "Calculators",
 desc: "Convert hourly wage to weekly, monthly and annual gross.",
 fields:[CUR(),T("hourly","Hourly wage","25"),T("hours","Hours/week","40"),T("weeks","Weeks/year","52")],
 sample:{currency:"$",hourly:"25",hours:"40",weeks:"52"},
 run:v=>{const annual=+v.hourly*+v.hours*+v.weeks;
  return textResult(`Weekly: ${fmtMoney(v,+v.hourly*+v.hours)}\nMonthly avg: ${fmtMoney(v,annual/12)}\nAnnual gross: ${fmtMoney(v,annual)}`);}},
{id: "salary-increase-calculator", icon: "📊", name: "Salary Increase Calculator", cat: "Calculators",
 desc: "Increase amount and percentage between salaries.",
 fields:[T("old","Current salary","50000"),T("new","New salary","55000")],sample:{old:"50000",new:"55000"},
 run:v=>textResult(`Increase: ${(+v.new-+v.old).toFixed(2)}\nPercentage: ${((+v.new-+v.old)/+v.old*100).toFixed(2)}%\nMonthly difference: ${((+v.new-+v.old)/12).toFixed(2)}`)},
{id: "overtime-calculator", icon: "🕐", name: "Overtime Calculator", cat: "Calculators",
 desc: "Regular + overtime earnings with configurable multiplier.",
 fields:[T("rate","Hourly pay","20"),T("regular","Regular hours","40"),T("ot","Overtime hours","5"),T("mult","Overtime multiplier","1.5")],
 sample:{rate:"20",regular:"40",ot:"5",mult:"1.5"},
 run:v=>{const reg=+v.rate*+v.regular,ot=+v.rate*+v.mult*+v.ot;
  return textResult(`Regular: ${reg.toFixed(2)}\nOvertime: ${ot.toFixed(2)}\nTotal gross: ${(reg+ot).toFixed(2)}\nLaws/contracts vary by jurisdiction.`);}},
{id: "time-calculator", icon: "⌛", name: "Time Calculator", cat: "Calculators",
 desc: "Add hours/minutes and convert time units.",
 fields:[T("hours","Hours","2"),T("minutes","Minutes","90")],sample:{hours:"2",minutes:"90"},
 run:v=>{const total=+v.hours*60+ +v.minutes;
  return textResult(`Total minutes: ${total}\n= ${Math.floor(total/60)}h ${total%60}m\n= ${(total/60).toFixed(2)} hours`);}},
];


/* Phase 4: centralized tool registry + engine (derived, single source = TOOLS) */
const COLLECTIONS = ["AI Tools","Social Media Tools","Real Estate Tools","Career and Productivity Tools","Business Tools","Educational Tools"];
function toolCollections(t){
  const c=[]; const s=(t.id+" "+t.name+" "+t.cat).toLowerCase();
  if(/paraphras|summar|ai|design|cover|post|story|thumbnail|banner/.test(s)) c.push("AI Tools");
  if(/instagram|facebook|twitter|linkedin|pinterest|tiktok|youtube|whatsapp|snapchat|hashtag|social/.test(s)) c.push("Social Media Tools");
  if(/loan|mortgage|property|real estate/.test(s)) c.push("Real Estate Tools");
  if(/resume|citation|notepad|word|grammar/.test(s)) c.push("Career and Productivity Tools");
  if(/business|invoice|qr|utm|domain/.test(s)) c.push("Business Tools");
  if(/calculator|converter|age|percentage|bmi/.test(s)) c.push("Educational Tools");
  return [...new Set(c)];
}
function executionType(t){
  if(t.cat==="Design"||/paraphras|summar/.test(t.id)) return "ai";
  if((t.fields||[]).some(f=>f.type==="file")) return "file";
  if(t.cat==="Calculators") return "calculation";
  if(/audit|checker|lookup|traffic|speed|whois|dns|ssl|status|broken|meta-analyzer|onpage/.test(t.id)) return "server-api";
  return "browser";
}
const TOOL_REGISTRY = TOOLS.map(t=>({
  id:t.id, slug:t.id, name:t.name, description:t.desc, shortDescription:t.desc,
  primaryCategory:t.cat, secondaryCategories:[], collections:toolCollections(t),
  tags:[t.cat], icon:t.icon, route:"/tools/"+t.id+"/",
  seoTitle:t.name+" Online Free — No Sign-Up | TinyBeeLab", seoDescription:t.desc,
  keywords:[t.name.toLowerCase()], inputSchema:t.fields||[], outputSchema:{type:"result"},
  executionType:executionType(t), executionHandler:typeof t.run==="function"?"run":null,
  accessLevel:"free", availabilityStatus:t.hidden?"disabled":"available",
  implementationStatus:t.hidden?"PLANNED":(t.id==="traffic-checker"||t.cat==="Design"?"IMPLEMENTED BUT NEEDS API KEY":"IMPLEMENTED AND TESTED"),
  relatedTools:TOOLS.filter(x=>x.cat===t.cat&&x.id!==t.id&&!x.hidden).slice(0,4).map(x=>x.id),
  faq:[], createdAt:"2026-12-16", updatedAt:"2026-12-18"
}));
const ToolRegistry = {
  all:()=>TOOL_REGISTRY.filter(t=>t.availabilityStatus==="available"),
  byId:id=>TOOL_REGISTRY.find(t=>t.id===id), bySlug:s=>TOOL_REGISTRY.find(t=>t.slug===s),
  byCategory:c=>ToolRegistry.all().filter(t=>t.primaryCategory===c),
  byCollection:c=>ToolRegistry.all().filter(t=>t.collections.includes(c)),
  search:q=>{q=(q||"").toLowerCase();return ToolRegistry.all().filter(t=>(t.name+" "+t.description+" "+t.primaryCategory+" "+t.collections.join(" ")).toLowerCase().includes(q));},
  related:id=>{const t=ToolRegistry.byId(id);return t?t.relatedTools.map(x=>ToolRegistry.byId(x)).filter(Boolean):[];},
  count:()=>ToolRegistry.all().length,
  validate:()=>{
    const ids=new Set(),routes=new Set(),errors=[];
    for(const t of TOOL_REGISTRY){
      if(ids.has(t.id))errors.push("dup id "+t.id); ids.add(t.id);
      if(routes.has(t.route))errors.push("dup route "+t.route); routes.add(t.route);
      if(!t.name||!t.description||!t.primaryCategory)errors.push("missing meta "+t.id);
      if(!t.executionHandler&&t.availabilityStatus==="available")errors.push("missing handler "+t.id);
    }
    return {ok:!errors.length,errors,total:TOOL_REGISTRY.length,available:ToolRegistry.count()};
  }
};
if(typeof window!=="undefined") window.TinyBeeLabRegistry=ToolRegistry;

/* Export for the Node test-suite; harmless in the browser. */
if (typeof module !== "undefined" && module.exports) {
  module.exports = {TOOLS, makeSlug, normUrl};
}

/* ------------------------------------------------------------------ UI */
if (typeof document !== "undefined") {
const $ = s => document.querySelector(s);
let activeCat = "All", current = null, lastResult = null;
const store = {
  get(key, fallback) {
    try { return JSON.parse(localStorage.getItem(key)) ?? fallback; }
    catch (e) { return fallback; }
  },
  set(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) {}
  }
};
const BRAND = {name: "TinyBeeLab", tagline: "Small tools. Big possibilities.", email: "hello@tinybeelab.com"};
const CATEGORY_REGISTRY = [
  {id: "Analysis", label: "Analysis Tools"}, {id: "Content", label: "Content Tools"},
  {id: "Keywords", label: "Keyword Tools"}, {id: "Meta & Schema", label: "Meta & Schema Tools"},
  {id: "Technical", label: "Technical SEO Tools"}, {id: "Images", label: "Image Tools"},
  {id: "Calculators", label: "Calculators"}, {id: "PDF", label: "PDF Tools"},
  {id: "Design", label: "Design Makers"}];
const catLabel = id => (CATEGORY_REGISTRY.find(c => c.id === id) || {}).label || id;
let favorites = store.get("seo_favs", []);
let recent = store.get("seo_recent", []);

function toast(message) {
  const el = $("#toast");
  if (!el) return;
  el.textContent = message;
  el.classList.add("show");
  setTimeout(() => el.classList.remove("show"), 1800);
}

function applyTheme() {
  const dark = store.get("seo_theme", "") === "dark" ||
    (!store.get("seo_theme", "") &&
     window.matchMedia("(prefers-color-scheme: dark)").matches);
  document.body.classList.toggle("dark", dark);
  document.body.classList.toggle("light", !dark);
  const tb = $("#themeBtn"); if (tb) tb.textContent = dark ? "☀️" : "🌙";
}
const _themeBtn = $("#themeBtn"); if (_themeBtn) _themeBtn.addEventListener("click", () => {
  const dark = !document.body.classList.contains("dark");
  store.set("seo_theme", dark ? "dark" : "light");
  applyTheme();
});

const categories = ["All", "★ Favorites", ...CATEGORY_REGISTRY.map(c => c.id)];
function renderNav() {
  if (!$("#catNav")) return;
  $("#catNav").innerHTML = categories.map(c =>
    `<button type="button" class="${c === activeCat ? "active" : ""}"
       data-cat="${esc(c)}">${esc(catLabel(c))}</button>`).join("");
  $("#catNav").querySelectorAll("button").forEach(btn =>
    btn.addEventListener("click", () => {
      activeCat = btn.dataset.cat;
      $("#search").value = "";
      if (location.hash !== "#/" && location.hash !== "") location.hash = "#/";
      showHome();
    }));
}

function renderGrid() {
  if (!$("#search") || !$("#grid")) return;
  const q = ($("#search").value || "").toLowerCase();
  const filtering = q || activeCat !== "All";
  const seo = document.querySelector("#home .seo-content");
  if (seo) seo.hidden = !!filtering;
  if (filtering) $("#recentWrap").hidden = true; else renderRecent();
  const list = VISIBLE_TOOLS.filter(t =>
    (activeCat === "All" || t.cat === activeCat ||
     (activeCat === "★ Favorites" && favorites.includes(t.id))) &&
    (t.name + " " + t.desc + " " + t.cat).toLowerCase().includes(q));
  const cardHtml = t =>
    `<div class="card" data-cat="${esc(t.cat)}" data-id="${t.id}">
       <button type="button" class="star ${favorites.includes(t.id) ? "on" : ""}"
         data-fav="${t.id}" aria-label="Favorite ${esc(t.name)}">★</button>
       <a class="card-link" href="/tools/${t.id}/" aria-label="Open ${esc(t.name)}">
       <div class="icon" aria-hidden="true">${t.icon}</div><h3>${esc(t.name)}</h3>
       <p>${esc(t.desc)}</p><span class="tag">${esc(catLabel(t.cat))}</span></a></div>`;
  if (!list.length) $("#grid").innerHTML = `<p>No tools match${q ? ` “${esc(q)}”` : ""}${activeCat !== "All" ? ` in ${esc(activeCat)}` : ""}. ` +
      (activeCat === "★ Favorites" && !q
        ? "Tap ★ on any tool to save it here."
        : 'Try another search.') + "</p>";
  else if (filtering) $("#grid").innerHTML = list.map(cardHtml).join("");
  else {
    const cats=[...new Set(list.map(t=>t.cat))];
    $("#grid").innerHTML = cats.map(c=>{
      const items=list.filter(t=>t.cat===c);
      return `<h2 style="grid-column:1/-1;margin:28px 0 4px">${esc(catLabel(c))} (${items.length})</h2>`+items.map(cardHtml).join("");
    }).join("");
  }
  $("#grid").querySelectorAll("[data-fav]").forEach(btn =>
    btn.addEventListener("click", event => {
      event.preventDefault(); event.stopPropagation();
      const id = btn.dataset.fav;
      favorites = favorites.includes(id)
        ? favorites.filter(f => f !== id) : [...favorites, id];
      store.set("seo_favs", favorites);
      renderGrid();
    }));
  if (filtering && list.length)
    $("#favHint").textContent = list.length + (list.length === 1 ? " tool" : " tools") +
      (q ? ` matching “${q}”` : ` in ${catLabel(activeCat)}`);
  else $("#favHint").textContent = favorites.length
    ? `★ ${favorites.length} favorite${favorites.length > 1 ? "s" : ""} saved · Tip: press / to search`
    : "Tip: tap ★ on any tool to save it under Favorites.";
}

function renderRecent() { var w=document.querySelector("#recentWrap"); if(w) w.hidden=true; }


const SITE = "https://seo-tools-delta-six.vercel.app";
function setMeta(title, desc, path) {
  document.title = title;
  const set = (sel, val) => { const el = document.querySelector(sel);
    if (el) el.setAttribute("content", val); };
  set('meta[name="description"]', desc);
  set('meta[property="og:title"]', title);
  set('meta[property="og:description"]', desc);
  set('meta[property="og:url"]', SITE + path);
  set('meta[name="twitter:title"]', title);
  set('meta[name="twitter:description"]', desc);
  const canon = document.querySelector('link[rel="canonical"]');
  if (canon) canon.setAttribute("href", SITE + path);
}

function showHome() {
  current = null;
  if ($("#toolView")) $("#toolView").hidden = true;
  if ($("#home")) $("#home").hidden = false;
  setMeta(VISIBLE_TOOLS.length + " Free Online Tools — SEO, PDF, Image & Design | TinyBeeLab",
    VISIBLE_TOOLS.length + " free, fast SEO tools: website audit, keyword density, meta tag and schema generators, sitemap and robots.txt generators, DNS, SSL and WHOIS lookup, broken link checker and more. No sign-up.", "/");
  renderNav(); renderGrid();
  const cg0 = $("#catGrid"); if (cg0) cg0.remove(); return;
  let cg = $("#catGrid");
  if (!cg) { cg = document.createElement("section"); cg.id = "catGrid";
    cg.innerHTML = "<h2>Tool categories</h2><div class=\"cat-grid\">" + CATEGORY_REGISTRY.map(c => {
      const n = VISIBLE_TOOLS.filter(t => t.cat === c.id).length;
      const slug = c.label.toLowerCase().replace(/[^a-z]+/g, "-").replace(/-tools$/, "-tools");
      const map = {"Analysis":"analysis-tools","Content":"content-tools","Keywords":"keyword-tools","Meta & Schema":"meta-schema","Technical":"technical-seo","Images":"image-tools","Calculators":"calculators","PDF":"pdf-tools","Design":"design-makers"};
      return `<a class="cat-card" href="/categories/${map[c.id]}/"><h3>${esc(c.label)}</h3><p>${n} tools</p></a>`; }).join("") + "</div>";
    $("#grid").after(cg); }
  const tc = $("#toolCount"); if (tc) tc.textContent = VISIBLE_TOOLS.length;
  window.scrollTo(0, 0);
}

function fieldHtml(f, value) {
  const id = "f_" + f.k;
  const count = f.count
    ? `<span class="count" id="c_${f.k}"></span>` : "";
  if (f.type === "checkbox")
    return `<label class="checkline"><input type="checkbox" id="${id}"
      ${value ? "checked" : ""}> ${esc(f.label)}</label>`;
  if (f.type === "textarea")
    return `<label for="${id}">${esc(f.label)}${count}</label>
      <textarea id="${id}" placeholder="${esc(f.ph || "")}">${esc(value || "")}</textarea>`;
  if (f.type === "select")
    return `<label for="${id}">${esc(f.label)}</label><select id="${id}">${
      f.options.map(o => `<option ${o === value ? "selected" : ""}>${esc(o)}</option>`)
        .join("")}</select>`;
  if (f.type === "file")
    return `<label for="${id}">${esc(f.label)}</label>
      <input type="file" id="${id}" accept="${esc(f.accept || "image/*")}"${f.multiple ? " multiple" : ""}>`;
  if (f.type === "range")
    return `<label for="${id}">${esc(f.label)}${count}</label>
      <input type="range" id="${id}" min="${f.min}" max="${f.max}"
        value="${value ?? f.value}">`;
  const ph = /^\d[\d.,]*$/.test(f.ph || "") ? "e.g. " + f.ph : (f.ph || "");
  return `<label for="${id}">${esc(f.label)}${count}</label>
    <input type="${f.type}" id="${id}" placeholder="${esc(ph)}"
      value="${esc(value || "")}">`;
}

function collectValues() {
  const values = {};
  current.fields.forEach(f => {
    const el = document.getElementById("f_" + f.k);
    if (!el) { values[f.k] = ""; return; }
    values[f.k] = f.type === "file" ? (f.multiple ? [...el.files] : (el.files[0] || null))
      : f.type === "checkbox" ? el.checked : el.value.trim();
  });
  return values;
}


/* Instant live results: fast in-browser tools update as the user types,
   with no loading spinner. Server/file tools still use the Run button. */
const VISIBLE_TOOLS = TOOLS.filter(t => !t.hidden);
const LIVE_TOOLS = new Set([
  "case", "slug", "utm", "meta-generator", "og-generator", "schema", "serp",
  "robots", "sitemap", "url-codec", "html-minifier", "long-tail-keywords",
  "small-text-generator",
  "invisible-character", "citation-generator", "remove-duplicate-lines",
  "sort-lines", "find-and-replace", "lorem-ipsum-generator",
  "password-generator", "hash-generator", "base64-codec", "text-to-binary",
  "binary-to-text", "json-formatter", "age-calculator",
  "percentage-calculator", "bmi-calculator", "hours-calculator",
  "fancy-text-generator", "morse-code-converter", "reverse-text",
  "remove-extra-spaces", "text-repeater", "text-compare",
  "loan-calculator", "compound-interest-calculator", "discount-calculator",
  "tip-calculator", "days-between-dates", "unit-converter",
  "username-generator", "business-name-generator", "hashtag-generator",
  "color-palette-generator", "uuid-generator", "html-viewer",
  "css-minifier", "markdown-to-html", "html-entity-encoder",
  "fake-data-generator", "emoji-picker", "roman-numeral-converter",
  "number-to-words", "word-frequency-counter", "mac-address-generator",
  "online-notepad", "favicon-generator",
  "qr-code-generator", "what-is-my-browser",
  "mortgage-calculator", "down-payment-calculator", "mortgage-affordability",
  "savings-calculator", "simple-interest-calculator", "investment-return-calculator",
  "gross-to-net-salary", "hourly-to-annual-salary", "salary-increase-calculator",
  "overtime-calculator", "time-calculator", "keyword-clustering",
  "keyword-intent-classifier", "facebook-cover-maker", "youtube-banner-maker", "twitch-banner-maker", "linkedin-banner-maker", "facebook-event-cover-maker", "soundcloud-banner-maker", "twitter-header-maker", "pinterest-board-cover-maker", "zoom-background-maker", "etsy-banner-maker", "tumblr-banner-maker", "instagram-post-maker", "instagram-story-maker", "facebook-post-maker", "facebook-story-maker", "facebook-ad-maker", "twitter-post-maker", "linkedin-post-maker", "pinterest-pin-maker", "tiktok-video-cover-maker", "instagram-reel-cover-maker", "youtube-shorts-cover-maker", "youtube-thumbnail-maker", "whatsapp-story-maker", "snapchat-design-maker", "facebook-profile-picture-maker", "instagram-profile-picture-maker", "linkedin-profile-picture-maker", "pinterest-profile-picture-maker", "soundcloud-profile-picture-maker", "tumblr-profile-picture-maker", "twitch-profile-picture-maker", "youtube-channel-icon-maker"
]);
let liveTimer = null;
let liveSeq = 0;
function scheduleLiveRun() {
  if (!current || !LIVE_TOOLS.has(current.id)) return;
  const seq = ++liveSeq;
  clearTimeout(liveTimer);
  liveTimer = setTimeout(async () => {
    const values = collectValues();
    const hasInput = Object.values(values).some(v =>
      typeof v === "string" ? v.trim() : v);
    if (!hasInput) { $("#result").innerHTML = ""; return; }
    try {
      const res = await current.run(values);
      if (seq !== liveSeq) return; /* a newer keystroke already queued */
      /* If fields changed while running, recompute with latest values
         instead of showing a stale result for the previous input. */
      const nowVals = collectValues();
      if (JSON.stringify(nowVals) !== JSON.stringify(values)) {
        scheduleLiveRun(); return;
      }
      lastResult = res;
      $("#result").innerHTML = lastResult.html;
      $("#copyBtn").hidden = !lastResult.text;
      $("#downloadBtn").hidden = !lastResult.download;
      $("#exportBtn").hidden = !lastResult.raw || !!lastResult.download;
    } catch (e) {
      if (seq !== liveSeq) return;
      /* incomplete input while typing: stay quiet, no error, no spinner */
      $("#result").innerHTML =
        '<p class="muted">Keep typing — results appear here instantly.</p>';
    }
  }, 120);
}

function renderFields(values = {}) {
  const visible = current.fields.filter(f => !f.showIf ||
    f.showIf.values.includes(values[f.showIf.k] ??
      (current.fields.find(x => x.k === f.showIf.k) || {}).options?.[0]));
  $("#fields").innerHTML = visible.map(f => fieldHtml(f, values[f.k])).join("");
  visible.forEach(f => {
    const el = document.getElementById("f_" + f.k);
    if (!el) return;
    const updateCount = () => {
      const counter = document.getElementById("c_" + f.k);
      if (counter) counter.textContent = f.type === "range"
        ? el.value + "%" : el.value.length + " chars";
    };
    updateCount();
    el.addEventListener("input", updateCount);
    el.addEventListener("input", () => {
      if (el.value && document.querySelector("#result .err"))
        $("#result").innerHTML = "";
    });
    el.addEventListener("input", scheduleLiveRun);
    el.addEventListener("change", scheduleLiveRun);
    el.addEventListener("keyup", scheduleLiveRun);
    el.addEventListener("paste", () => setTimeout(scheduleLiveRun, 0));
    if (current.fields.some(x => x.showIf && x.showIf.k === f.k))
      el.addEventListener("change", () => renderFields(collectValues()));
    el.addEventListener("keydown", event => {
      if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) runCurrent();
    });
  });
}


/* Delegated backup: any field edit inside #fields recomputes live,
   even if the field node was re-rendered (last-field stale fix). */
if (typeof document !== "undefined" && document.addEventListener) {
  ["input", "change", "keyup"].forEach(ev =>
    document.addEventListener(ev, e => {
      if (e.target && e.target.closest && e.target.closest("#fields"))
        scheduleLiveRun();
    }));
}

/* Uses / how-to / FAQ shown under every tool */
const CAT_USES = {
  "Analysis": "Use it before publishing or when traffic drops, to find exactly what to fix first instead of guessing.",
  "Content": "Use it while writing articles, essays, product pages and social posts, so your text is the right length and easy to read.",
  "Keywords": "Use it when choosing and checking keywords, so your page targets real searches without repeating words too much.",
  "Meta & Schema": "Use it when adding a new page, so Google and social media show the right title, description, image and rich results.",
  "Images": "Use it to make images the right size and format for your website, so pages load faster and look sharp on every device.",
  "PDF": "Use it to work with PDF files quickly and privately — everything happens in your browser, so your documents are never uploaded to a server.",
  "Calculators": "Use it for quick, accurate everyday calculations without doing the maths by hand.",
  "Design": "Use it to make ready-to-upload social media designs at the exact size each platform needs — no design software, no sign-up.",
  "Technical": "Use it to keep search engines able to crawl, index and trust your website, and to catch technical problems early."
};
function renderToolInfo(t) {
  if (!$("#toolInfo")) return;
  if (!$("#toolInfo")) return;
  const related = VISIBLE_TOOLS.filter(x => x.cat === t.cat && x.id !== t.id).slice(0, 4);
  const hasFile = (t.fields || []).some(f => f.type === "file");
  const step1 = hasFile
    ? "Choose your file(s) above — they stay in your browser and are never uploaded."
    : t.cat === "Design"
      ? "Describe your design in the prompt box above. You can also type your own headline."
      : t.cat === "Calculators"
        ? "Enter your numbers above — pick your currency if shown. Results update as you type."
        : t.cat === "Keywords"
          ? "Enter your keyword(s) above, one per line where shown."
          : t.cat === "Analysis" || t.cat === "Technical"
            ? "Enter the website URL or domain above."
            : t.cat === "Meta & Schema"
              ? "Fill in the fields above with your page details."
              : `Enter your text above${t.sample ? " — or tap \u201cLoad example\u201d" : ""}.`;
  const step3 = hasFile
    ? "Tap Download to save your finished file."
    : t.cat === "Design"
      ? "Tap Download PNG to save your design, or Edit design to change it."
      : t.id === "traffic-checker"
        ? "Read the dashboard: visits, sources, countries and keywords. Results are cached 7 days."
        : t.cat === "Calculators"
          ? "Check the result — amounts use the currency you picked."
          : "Copy the result, download it, or export it as JSON to keep or share.";
  $("#toolInfo").innerHTML =
    `<h2>What is the ${esc(t.name)} used for?</h2>
     <p>${esc(t.desc)} ${esc(CAT_USES[t.cat] || "")}</p>
     <h2>How to use the ${esc(t.name)}</h2>
     <ol><li>${step1}</li>
     ${t.cat === "Design" ? "<li>Press ✨ Generate — AI creates your image below.</li>" : LIVE_TOOLS.has(t.id) || t.id === "word-counter" ? "<li>Results appear instantly as you type — no button to press.</li>" : "<li>Tap “Run tool” and read your result.</li>"}
     <li>${step3}</li></ol>
     <h2>Frequently asked questions</h2>
     <h3>Is the ${esc(t.name)} free?</h3>
     <p>Yes, it is completely free online with no sign-up.</p>
     <h3>Does it work on my phone?</h3>
     <p>Yes, it works on phones, tablets, laptops and large screens.</p>` +
    (related.length ? `<h2>Related ${esc(catLabel(t.cat))}</h2><ul>` +
      related.map(x => `<li><a href="/tools/${x.id}/">${x.icon} ${esc(x.name)}</a> — ${esc(x.desc)}</li>`).join("") +
      `</ul>` : "");
}

/* Live Word Counter: counts as you type or paste, with auto-save */
const STOPWORDS = new Set(("the a an and or but if then else of at by for with about into through after over between out against during without before under around among is are was were be been being have has had do does did will would shall should can could may might must i you he she it we they this that these those my your his her its our their me him us them as to in on from not no yes so too very just").split(" "));
let kwMode = 1;
function syllables(word) {
  const w = word.toLowerCase().replace(/[^a-z]/g, "");
  if (!w) return 1;
  const groups = w.replace(/e$/, "").match(/[aeiouy]+/g);
  return Math.max(1, groups ? groups.length : 1);
}
function fmtTime(words, perMin) {
  if (!words) return "0 sec";
  const sec = Math.round(words / perMin * 60);
  return sec < 60 ? sec + " sec" : Math.floor(sec / 60) + " min " + (sec % 60) + " sec";
}
function wordStats(text) {
  const words = text.match(/[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu) || [];
  const lower = words.map(w => w.toLowerCase());
  const sentences = (text.match(/[^.!?\n]+[.!?]+/g) || []).length ||
    (words.length ? 1 : 0);
  const paragraphs = text.trim() ? text.trim().split(/\n\s*\n/).filter(Boolean).length : 0;
  const syll = lower.reduce((n, w) => n + syllables(w), 0);
  const grade = words.length >= 30 && sentences
    ? Math.max(0, 0.39 * (words.length / sentences) + 11.8 * (syll / words.length) - 15.59) : null;
  const freq = n => {
    const map = new Map();
    for (let i = 0; i + n <= lower.length; i++) {
      const gram = lower.slice(i, i + n);
      if (n === 1 && STOPWORDS.has(gram[0])) continue;
      const key = gram.join(" ");
      map.set(key, (map.get(key) || 0) + 1);
    }
    return [...map.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10);
  };
  return {words, lower, sentences, paragraphs, grade, freq,
    chars: text.length, charsNoSpaces: text.replace(/\s/g, "").length,
    lines: text ? text.split("\n").length : 0,
    unique: new Set(lower).size,
    longest: words.reduce((a, w) => w.length > a.length ? w : a, "")};
}
function renderLiveStats(text) {
  const box = $("#liveStats");
  if (!box) return;
  const s = wordStats(text);
  const n = s.words.length;
  const kw = s.freq(kwMode);
  const stat = (v, label) => `<div class="stat"><b>${esc(v)}</b><span>${label}</span></div>`;
  box.innerHTML =
    `<p class="live-head">${n} word${n === 1 ? "" : "s"} <small>${s.chars} characters</small></p>
     <div class="stats">
       ${stat(n, "Words")}${stat(s.chars, "Characters")}
       ${stat(s.sentences, "Sentences")}${stat(s.paragraphs, "Paragraphs")}
       ${stat(s.grade === null ? "N/A" : "Grade " + s.grade.toFixed(1), "Reading Level")}
       ${stat(fmtTime(n, 200), "Reading Time")}
       ${stat(fmtTime(n, 130), "Speaking Time")}
       ${stat(s.charsNoSpaces, "Characters (no spaces)")}
       ${stat(s.unique, "Unique Words")}${stat(s.lines, "Lines")}
       ${stat(n ? (n / Math.max(1, s.sentences)).toFixed(1) : "0", "Avg Sentence Length")}
       ${stat(s.longest || "—", "Longest Word")}
     </div>
     <div class="kw-tabs"><b>Keyword Density</b>
       ${[1, 2, 3].map(m => `<button type="button" data-kw="${m}" class="${kwMode === m ? "active" : ""}">x${m}</button>`).join("")}
     </div>
     ${kw.length ? `<ul class="kw-list">${kw.map(([k, c]) =>
       `<li><span>${esc(k)}</span><span class="pct">${c} (${(c / Math.max(1, n - kwMode + 1) * 100).toFixed(1)}%)</span></li>`).join("")}</ul>`
       : `<p class="muted">Start typing or paste your text — words, characters, reading time and keyword density update live.</p>`}
     <p class="autosave-note">Auto-saved on this device — your text will still be here if you leave and come back. Tap Clear to delete it.</p>`;
  box.querySelectorAll("[data-kw]").forEach(btn =>
    btn.addEventListener("click", () => { kwMode = parseInt(btn.dataset.kw, 10);
      renderLiveStats($("#f_text") ? $("#f_text").value : ""); }));
}
function setupWordCounter(restore) {
  const ta = $("#f_text");
  if (!ta) return;
  if (restore && !ta.value) ta.value = store.get("seo_wordcounter_draft", "") || "";
  renderLiveStats(ta.value);
  ta.addEventListener("input", () => {
    store.set("seo_wordcounter_draft", ta.value);
    renderLiveStats(ta.value);
  });
}


/* Image Resizer: drag-to-resize edit preview, fields stay in sync */
function setupImageResizer() {
  const fileEl = $("#f_file"), wEl = $("#f_width"), hEl = $("#f_height");
  if (!fileEl || !wEl || !hEl) return;
  let box = $("#resizeEditor");
  if (!box) {
    box = document.createElement("div");
    box.id = "resizeEditor"; box.hidden = true;
    box.innerHTML = `<p class="resize-hint">✋ Drag the corner handle to resize — width and height update automatically. Aspect ratio stays locked.</p>
      <div class="resize-stage"><div class="resize-frame" id="resizeFrame">
        <img id="resizeImg" alt="Your image preview">
        <span class="resize-size" id="resizeSize"></span>
        <span class="resize-handle" id="resizeHandle" role="slider" aria-label="Drag to resize image" tabindex="0"></span>
      </div></div>`;
    fileEl.closest(".field")?.after(box) || $("#fields").appendChild(box);
  }
  let natW = 0, natH = 0, scale = 1;
  const frame = $("#resizeFrame"), img = $("#resizeImg"), label = $("#resizeSize");
  function show(w, h) {
    const stageW = Math.min(box.clientWidth || 560, 560);
    scale = Math.min(1, stageW / w, 420 / h);
    frame.style.width = Math.max(60, w * scale) + "px";
    frame.style.height = Math.max(45, h * scale) + "px";
    label.textContent = Math.round(w) + " × " + Math.round(h) + " px";
  }
  function fromFields() {
    if (!natW) return;
    let w = parseInt(wEl.value, 10) || natW;
    let h = parseInt(hEl.value, 10) || Math.round(w * natH / natW);
    show(w, h);
  }
  fileEl.addEventListener("change", () => {
    const f = fileEl.files[0]; if (!f) return;
    const url = URL.createObjectURL(f);
    img.onload = () => {
      natW = img.naturalWidth; natH = img.naturalHeight;
      wEl.value = natW; hEl.value = natH;
      box.hidden = false; show(natW, natH);
    };
    img.src = url;
  });
  wEl.addEventListener("input", () => {
    if (!natW) return;
    const w = parseInt(wEl.value, 10);
    if (w > 0) { hEl.value = Math.round(w * natH / natW); fromFields(); }
  });
  hEl.addEventListener("input", () => {
    if (!natW) return;
    const h = parseInt(hEl.value, 10);
    if (h > 0) { wEl.value = Math.round(h * natW / natH); fromFields(); }
  });
  const handle = $("#resizeHandle");
  let drag = null;
  handle.addEventListener("pointerdown", e => {
    e.preventDefault(); handle.setPointerCapture(e.pointerId);
    drag = { x: e.clientX, w: parseInt(wEl.value, 10) || natW };
  });
  handle.addEventListener("pointermove", e => {
    if (!drag || !natW) return;
    const dx = (e.clientX - drag.x) / (scale || 1);
    const w = Math.max(16, Math.min(8000, Math.round(drag.w + dx)));
    wEl.value = w; hEl.value = Math.round(w * natH / natW); show(w, +hEl.value);
  });
  const end = () => { drag = null; };
  handle.addEventListener("pointerup", end);
  handle.addEventListener("pointercancel", end);
  handle.addEventListener("keydown", e => {
    if (!natW || (e.key !== "ArrowRight" && e.key !== "ArrowLeft")) return;
    e.preventDefault();
    const w = Math.max(16, (parseInt(wEl.value, 10) || natW) + (e.key === "ArrowRight" ? 10 : -10));
    wEl.value = w; hEl.value = Math.round(w * natH / natW); show(w, +hEl.value);
  });
}


/* AI Design generator (Gemini via secure server API) */
function setupAiDesign() {
  if ($("#aiDesignPanel")) return;
  const isHouse = current && /open-house|real-estate|property/.test(current.id);
  const panel = document.createElement("div");
  panel.id = "aiDesignPanel"; panel.className = "ai-panel";
  panel.innerHTML = `<label for="aiTopic">✨ Describe your design</label>
    <div class="ai-row">
      <input id="aiTopic" type="text" maxlength="500"
        placeholder="${isHouse ? "e.g. bright modern villa exterior, sunny day" : "e.g. Ramadan sale for my shop, 50% off"}">
      <button id="aiGenerateBtn" type="button">✨ Generate</button>
    </div>
    <div class="ai-row" style="margin-top:10px">
      <input id="aiHeadline" type="text" maxlength="80" placeholder="Your headline text (optional — AI writes one if empty)">
      <input id="aiSubtext" type="text" maxlength="120" placeholder="Small text (optional)">
    </div>` +
    (isHouse ? `<div class="ai-row" style="margin-top:10px;flex-wrap:wrap">
      <input id="ohAddress" type="text" placeholder="Property address / area">
      <input id="ohWhen" type="text" placeholder="Open house date & time">
      <input id="ohPrice" type="text" placeholder="Price (only if real)">
      <input id="ohBeds" type="text" placeholder="Beds / baths">
    </div>
    <label style="margin-top:10px">Property photo (optional, stays in your browser)
      <input id="ohPhoto" type="file" accept="image/*"></label>
    <p class="muted small">Only facts you type here are used. Nothing is invented.</p>` : "") +
    `<p id="aiStatus" class="ai-status" aria-live="polite"></p>
     <p class="muted small">Your prompt is sent to Google Gemini to generate the image. Free AI has a limit — if it is reached, you still get a text design and can retry the picture after the countdown.</p>`;
  $("#fields").before(panel);
  let cooldownUntil = 0;
  const startCooldown = seconds => {
    cooldownUntil = Date.now() + seconds * 1000;
    const btn = $("#aiGenerateBtn"), status = $("#aiStatus");
    const tick = () => {
      const left = Math.ceil((cooldownUntil - Date.now()) / 1000);
      if (left <= 0) { btn.disabled = false; btn.textContent = "✨ Generate";
        status.textContent = "You can try generating the AI picture again now."; return; }
      btn.disabled = true; btn.textContent = "Wait " + left + "s";
      setTimeout(tick, 1000);
    };
    tick();
  };
  $("#aiGenerateBtn").addEventListener("click", async () => {
    const topic = $("#aiTopic").value.trim();
    const status = $("#aiStatus"), btn = $("#aiGenerateBtn");
    if (topic.length < 3) { status.textContent = "Please describe your design first."; return; }
    if (Date.now() < cooldownUntil) return;
    btn.disabled = true;
    btn.innerHTML = '<span class="btn-spinner"></span>Creating…';
    status.textContent = "⏳ AI is generating your image… (10-30 seconds)";
    showLoadBar();
    try {
      let facts = "";
      if (isHouse) {
        const parts = [["Address", "#ohAddress"], ["Open house", "#ohWhen"],
          ["Price", "#ohPrice"], ["Beds/baths", "#ohBeds"]]
          .map(([label, sel]) => { const el = $(sel);
            return el && el.value.trim() ? label + ": " + el.value.trim() : ""; })
          .filter(Boolean);
        facts = parts.join(" · ");
        const photo = $("#ohPhoto") && $("#ohPhoto").files[0];
        if (photo) window._bgImage = await new Promise(res => {
          const r = new FileReader();
          r.onload = () => res(r.result); r.onerror = () => res("");
          r.readAsDataURL(photo);
        });
      }
      const fullTopic = facts ? topic + ". Property facts (use only these): " + facts : topic;
      const [res, imgRes] = await Promise.all([
        fetch("/api/ai-design", {method: "POST", headers: {"Content-Type": "application/json"},
          body: JSON.stringify({topic: fullTopic, tool: current.name, reference: window._lastDesign || ""})}),
        fetch("/api/ai-image", {method: "POST", headers: {"Content-Type": "application/json"},
          body: JSON.stringify({topic: fullTopic, tool: current.name, reference: window._lastDesign || ""})})]);
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "AI failed");
      const imgData = await imgRes.json().catch(() => ({}));
      const imageOk = imgRes.ok && imgData.image;
      if (imageOk) window._bgImage = imgData.image;
      const myHeadline = $("#aiHeadline").value.trim();
      const mySub = $("#aiSubtext").value.trim();
      if ($("#f_headline")) $("#f_headline").value =
        myHeadline || (isHouse && facts ? "Open House" : data.headline);
      if ($("#f_subtext")) $("#f_subtext").value =
        mySub || (isHouse && facts ? facts : data.subtext);
      if ($("#f_style")) $("#f_style").value = data.style;
      if ($("#f_pattern")) $("#f_pattern").value = data.pattern;
      window._lastDesign = `headline: ${$("#f_headline").value}; subtext: ${$("#f_subtext").value}; style: ${data.style}; pattern: ${data.pattern}`;
      await runCurrent();
      const eb = $("#editDesignBtn");
      if (eb) eb.addEventListener("click", () => {
        $("#aiTopic").value = "";
        $("#aiTopic").placeholder = "Describe the change… e.g. make headline shorter, use blue colors";
        $("#aiTopic").focus();
        panel.scrollIntoView({behavior: "smooth"});
        status.textContent = "✏️ Type what to change, edit the headline text, then press Generate.";
      });
      if (!imageOk) {
        status.textContent = "⚠️ " + (imgData.error ||
          "Free AI image limit reached.") +
          " A text design was made below instead — download it, or retry for an AI picture after the countdown.";
        startCooldown(60);
      } else {
        status.textContent = "✅ Design ready below — Download PNG, or edit the headline and Generate again.";
      }
      $("#result").scrollIntoView({behavior: "smooth"});
    } catch (e) {
      status.textContent = "⚠️ " + e.message;
      if (/limit/i.test(e.message)) startCooldown(60);
    } finally {
      if (Date.now() >= cooldownUntil) {
        btn.disabled = false; btn.textContent = "✨ Generate";
      }
      hideLoadBar();
    }
  });
  $("#aiTopic").addEventListener("keydown", e => {
    if (e.key === "Enter") { e.preventDefault(); $("#aiGenerateBtn").click(); }
  });
}

function setupPlagiarism(){
  const fields=$("#fields"), act=document.querySelector(".actions");
  fields.hidden=false; if(act) act.hidden=true; setTimeout(()=>{const a=document.querySelector(".actions"); if(a && current && current.id==="plagiarism-checker" && !lastResult) a.hidden=true;},50);
  fields.innerHTML=`<div class="plag-card">
   <div class="plag-tabs"><span class="plag-tab active">📝 Text</span><span class="plag-tab" aria-disabled="true" style="opacity:.55" title="Not available yet">Upload — coming soon</span><span class="plag-tab" aria-disabled="true" style="opacity:.55" title="Not available yet">URL — coming soon</span></div>
   <textarea id="plagText" rows="9" placeholder="Paste your text here… (100 characters minimum, 100 words maximum free)"></textarea>
   <div class="plag-meta"><span id="plagCount">0 words · 0 characters</span><span>Free limit: 100 words</span></div>
   <p class="muted small">Your text is sent to Winston AI to check it against web sources. Free limit 100 words per check.</p><div class="plag-actions"><button id="plagCheck" class="plag-btn" type="button">🔍 Check Plagiarism</button>
   <button id="plagSample" type="button">Load example</button><button id="plagClear" type="button">Clear</button></div>
   </div>`;
  const ta=$("#plagText"), cnt=$("#plagCount");
  const upd=()=>{const w=ta.value.trim()?ta.value.trim().split(/\s+/).length:0;cnt.textContent=w+" words · "+ta.value.length+" characters";cnt.style.color=w>100?"#dc2626":"";};
  ta.addEventListener("input",upd); upd();
  $("#plagClear").onclick=()=>{ta.value="";upd();$("#result").innerHTML="";};
  $("#plagSample").onclick=()=>{ta.value=current.sample.text;upd();};
  $("#plagCheck").onclick=async()=>{
    const btn=$("#plagCheck"); btn.disabled=true; btn.textContent="⏳ Scanning…";
    $("#result").innerHTML='<div class="plag-card"><p><span class="spinner"></span> Scanning sources… please wait</p></div>';
    try{ lastResult=await current.run({text:ta.value});
      $("#result").innerHTML=lastResult.html;
      if(act) act.hidden=true;
      $("#result").insertAdjacentHTML("beforeend",
        '<div class="actions"><button type="button" id="plagCopy">Copy report</button>' +
        '<button type="button" id="plagDownload">Download report</button></div>');
      $("#plagCopy").onclick=async()=>{try{await navigator.clipboard.writeText(lastResult.text);toast("Copied ✓");}catch(e){toast("Copy failed");}};
      $("#plagDownload").onclick=()=>downloadFile(lastResult.download.name,
        new Blob([lastResult.download.content],{type:"text/plain"}));
    }catch(e){ $("#result").innerHTML=`<div class="err">⚠️ ${esc(e.message)}</div>`; }
    btn.disabled=false; btn.textContent="🔍 Check Plagiarism";
  };
}

function openTool(id) {
  current = TOOLS.find(t => t.id === id && !t.hidden);
  if (!current) { showHome(); toast("Tool not found — pick one below"); return; }
  lastResult = null;
  recent = [id, ...recent.filter(r => r !== id)].slice(0, 6);
  store.set("seo_recent", recent);
  if ($("#home")) $("#home").hidden = true;
  $("#toolView").hidden = false;
  $("#toolTitle").textContent = current.icon + " " + current.name;
  $("#toolDesc").textContent = current.desc;
  setMeta(current.name + " Online Free — No Sign-Up | TinyBeeLab",
    current.desc + " Free online, no sign-up.", "/tools/" + current.id + "/");
  $("#result").innerHTML = "";
  $("#copyBtn").hidden = $("#downloadBtn").hidden = $("#exportBtn").hidden = true;
  $("#sampleBtn").hidden = !current.sample || current.id === "traffic-checker";
  renderFields({});
  $("#runBtn").hidden = LIVE_TOOLS.has(current.id) || current.id === "word-counter";
  renderToolInfo(current);
  if (current.id === "word-counter") setupWordCounter(true);
  if (current.id === "image-resizer") setupImageResizer();
  if (current.id === "plagiarism-checker") setupPlagiarism();
  if (current.id !== "word-counter") $("#liveStats").innerHTML = "";
  const isDesign = current.cat === "Design";
  $("#fields").hidden = isDesign;
  const act = document.querySelector(".actions"); if (act) act.hidden = isDesign;
  if (isDesign) { window._lastDesign = ""; setupAiDesign();
    $("#result").innerHTML = '<p class="muted">Describe your design above and press ✨ Generate — your image will appear here.</p>'; }
  else { const ap = $("#aiDesignPanel"); if (ap) ap.remove(); }
  const oldSb = $("#trafficSampleBtn"); if (oldSb) oldSb.remove();
  if (current.id === "traffic-checker") {
    const sb = document.createElement("button");
    sb.id = "trafficSampleBtn"; sb.type = "button"; sb.className = "ghost";
    sb.textContent = "Load Sample Data";
    sb.addEventListener("click", () => { const inp=document.querySelector("#fields input"); if(inp) inp.value="github.com"; const r = trafficDashboard(TRAFFIC_SAMPLE, false);
      $("#result").innerHTML = '<p class="muted">Sample data for UI testing — not a live lookup.</p>' + r.html; });
    document.querySelector(".actions").appendChild(sb);
  }
  if (!isDesign && LIVE_TOOLS.has(current.id)) scheduleLiveRun();
  window.scrollTo(0, 0);
}

async function runCurrent() {
  if (!current) return;
  const fileField = current.fields.find(f => f.type === "file");
  if (fileField) {
    const el = document.getElementById("f_" + fileField.k);
    const files = el ? [...el.files] : [];
    const tooBig = files.find(f => f.size > 25 * 1024 * 1024);
    if (tooBig) {
      $("#result").innerHTML = `<div class="err">⚠️ “${esc(tooBig.name)}” is larger than 25 MB. Please choose a smaller file.</div>`;
      return;
    }
    if (files.some(f => f.size === 0)) {
      $("#result").innerHTML = '<div class="err">⚠️ That file is empty. Please choose a valid file.</div>';
      return;
    }
  }
  const button = $("#runBtn");
  button.disabled = true;
  button.classList.add("is-loading");
  button.innerHTML = '<span class="btn-spinner"></span>Running…';
  showLoadBar();
  const spinnerTimer = setTimeout(() => {
    $("#result").innerHTML =
      '<p><span class="spinner"></span>Running — live checks can take a few seconds…</p>';
  }, 500);
  try {
    const _vals = collectValues(); if (current.cat === "Design") _vals.bgImage = window._bgImage || "";
    lastResult = await current.run(_vals);
    $("#result").innerHTML = lastResult.html;
    $("#copyBtn").hidden = !lastResult.text;
    $("#downloadBtn").hidden = !lastResult.download;
    $("#exportBtn").hidden = !lastResult.raw || !!lastResult.download;
  } catch (error) {
    lastResult = null;
    $("#result").innerHTML = `<div class="err">⚠️ ${esc(error.message)}</div>`;
    const first = document.querySelector("#fields input, #fields textarea, #fields select");
    if (first) { first.classList.add("field-error"); first.focus();
      first.addEventListener("input", () => first.classList.remove("field-error"), {once: true}); }
    $("#copyBtn").hidden = $("#downloadBtn").hidden = $("#exportBtn").hidden = true;
  } finally {
    clearTimeout(spinnerTimer);
    hideLoadBar();
    button.disabled = false;
    button.classList.remove("is-loading");
    button.textContent = "Run tool";
  }
}

function downloadFile(name, blob) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

if ($("#runBtn")) if ($("#runBtn")) $("#runBtn").addEventListener("click", runCurrent);
if ($("#search")) if ($("#search")) $("#search").addEventListener("input", renderGrid);
if ($("#sampleBtn")) if ($("#sampleBtn")) $("#sampleBtn").addEventListener("click", () => {
  if (current && current.sample) { renderFields({...current.sample});
    if (current.id === "word-counter") setupWordCounter(false);
    else if (LIVE_TOOLS.has(current.id)) runCurrent();
    toast("Example loaded"); }
});
if ($("#clearBtn")) if ($("#clearBtn")) $("#clearBtn").addEventListener("click", () => {
  renderFields({});
  if (current && current.id === "word-counter") {
    store.set("seo_wordcounter_draft", ""); setupWordCounter(false);
  }
  $("#result").innerHTML = "";
  lastResult = null;
  $("#copyBtn").hidden = $("#downloadBtn").hidden = $("#exportBtn").hidden = true;
});
if ($("#copyBtn")) if ($("#copyBtn")) $("#copyBtn").addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(lastResult.text);
    toast("Copied ✓");
  } catch (e) { toast("Copy failed — select the text manually"); }
});
if ($("#downloadBtn")) if ($("#downloadBtn")) $("#downloadBtn").addEventListener("click", () => {
  const d = lastResult.download;
  downloadFile(d.name, d.blob || new Blob([d.content],
    {type: d.type || "text/plain"}));
});
if ($("#exportBtn")) if ($("#exportBtn")) $("#exportBtn").addEventListener("click", () => {
  downloadFile(current.id + "-result.json", new Blob(
    [JSON.stringify(lastResult.raw, null, 2)], {type: "application/json"}));
});

function showLoadBar() { const b = $("#loadBar"); if (b) { b.classList.remove("done"); b.classList.add("on"); } }
function hideLoadBar() { const b = $("#loadBar"); if (b) { b.classList.add("done"); setTimeout(() => b.classList.remove("on", "done"), 350); } }
function syncCatPills() {
  document.querySelectorAll("#catNav button").forEach(btn =>
    btn.classList.toggle("active", btn.dataset.cat === activeCat));
}

/* Search autocomplete + keyboard navigation */
function setupSearchSuggest() {
  const input = $("#search"), box = $("#searchSuggest"), clear = $("#searchClear");
  if (!input || !box || !document.addEventListener) return;
  let items = [], active = -1;
  function close() { box.hidden = true; input.setAttribute("aria-expanded", "false"); active = -1; }
  function open() {
    const q = input.value.trim().toLowerCase();
    clear.hidden = !input.value;
    if (!q) return close();
    items = VISIBLE_TOOLS.filter(t => (t.name + " " + t.desc + " " + t.cat).toLowerCase().includes(q)).slice(0, 8);
    if (!items.length) {
      box.innerHTML = '<p class="suggest-empty">No tools match — try “pdf”, “keyword” or “image”.</p>';
    } else {
      box.innerHTML = items.map((t, i) =>
        `<button type="button" role="option" class="suggest-item" data-i="${i}">${t.icon} <span>${esc(t.name)}</span><small>${esc(t.cat)}</small></button>`).join("");
      box.querySelectorAll(".suggest-item").forEach(btn =>
        btn.addEventListener("click", () => { close(); location.href = "/tools/" + items[+btn.dataset.i].id + "/"; }));
    }
    box.hidden = false; input.setAttribute("aria-expanded", "true"); active = -1;
  }
  input.addEventListener("input", () => { if (input.value && activeCat !== "All") { activeCat = "All"; syncCatPills(); renderGrid(); } open(); });
  input.addEventListener("focus", open);
  input.addEventListener("keydown", e => {
    if (box.hidden) return;
    if (e.key === "Escape") close();
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      active = Math.max(0, Math.min(items.length - 1, active + (e.key === "ArrowDown" ? 1 : -1)));
      box.querySelectorAll(".suggest-item").forEach((el, i) => el.classList.toggle("active", i === active));
    }
    if (e.key === "Enter" && active >= 0 && items[active]) {
      e.preventDefault(); close(); location.href = "/tools/" + items[active].id + "/";
    }
  });
  document.addEventListener("click", e => { if (!e.target.closest(".search-wrap")) close(); });
  clear.addEventListener("click", () => { input.value = ""; clear.hidden = true; close(); renderGrid(); input.focus(); });
}

function route() {
  const legacy = location.hash.match(/^#\/tool\/([\w-]+)/);
  const qTool = new URLSearchParams(location.search).get("tool");
  const cat = location.hash.match(/^#\/category\/(.+)$/);
  const homeHash = location.hash === "#/" || location.hash === "#";
  // Landing page /tools/<id>/ with embedded tool mount: open it directly, no extra click.
  const landing = location.pathname.match(/^\/tools\/([\w-]+)\/?$/);
  if (landing && document.querySelector("#toolView[data-tool]")) {
    showLoadBar(); openTool(landing[1]);
    if (current) { activeCat = current.cat; syncCatPills(); }
    setTimeout(hideLoadBar, 450); return;
  }
  // "← All tools" (#/) and footer category links must win over a stale ?tool= in the URL.
  if (homeHash || cat) {
    if (qTool) history.replaceState(null, "", "/" + location.hash);
    activeCat = cat ? decodeURIComponent(cat[1]) : "All";
    syncCatPills(); showHome(); window.scrollTo(0, 0); return;
  }
  if (legacy && !qTool) { history.replaceState(null, "", "/tools/" + legacy[1] + "/"); location.replace("/tools/" + legacy[1] + "/"); return; }
  if (qTool) { showLoadBar(); openTool(qTool); if (current) { activeCat = current.cat; syncCatPills(); } return; }
  showLoadBar();
  setTimeout(hideLoadBar, 450);
  activeCat = "All";
  syncCatPills(); showHome();
}
window.addEventListener("hashchange", route);
setupSearchSuggest();
applyTheme();
route();

if ("serviceWorker" in navigator &&
    (location.protocol === "https:" || location.hostname === "localhost" ||
     location.hostname === "127.0.0.1")) {
  navigator.serviceWorker.register("/sw.js").catch(() => {});
}
/* ===== Accounts (saved in this browser) ===== */
let authMode = "signup";
async function hashPass(text) {
  try {
    const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("tbl:" + text));
    return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, "0")).join("");
  } catch { return "plain:" + text; }
}
function currentUser() { return store.get("tbl_session", null); }
function renderAuth() {
  const area = $("#authArea"); if (!area) return;
  const user = currentUser();
  if (user) {
    area.innerHTML = `<span class="auth-user">👋 ${esc(user.name)}</span>
      <button id="backupBtn" class="auth-ghost" type="button" title="Download a backup of your favorites and settings">Backup</button>
      <button id="deleteAccountBtn" class="auth-ghost" type="button">Delete account</button>
      <button id="logoutBtn" class="auth-ghost" type="button">Log out</button>`;
    $("#backupBtn").addEventListener("click", () => {
      const data = { name: user.name, email: user.email,
        favorites: store.get("seo_favs", []), recent: store.get("seo_recent", []),
        theme: store.get("seo_theme", ""), exported: new Date().toISOString() };
      downloadFile("tinybeelab-backup.json",
        new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
      toast("Backup downloaded ✓");
    });
    $("#deleteAccountBtn").addEventListener("click", () => {
      if (!confirm("Delete your account from this browser? This cannot be undone.")) return;
      const users = store.get("tbl_users", {});
      delete users[user.email];
      store.set("tbl_users", users);
      store.set("tbl_session", null);
      renderAuth(); toast("Account deleted");
    });
    $("#logoutBtn").addEventListener("click", () => {
      store.set("tbl_session", null); renderAuth();
    });
  } else {
    area.innerHTML = `<button id="loginBtn" class="auth-ghost" type="button">Log in</button>
      <button id="signupBtn" class="start-pill" type="button">Create account</button>`;
    $("#loginBtn").addEventListener("click", () => openAuth("login"));
    $("#signupBtn").addEventListener("click", () => openAuth("signup"));
  }
}
function openAuth(mode) {
  authMode = mode;
  const signup = mode === "signup";
  $("#authTitle").textContent = signup ? "Create account" : "Welcome back";
  $("#authSub").textContent = signup
    ? "Free forever. Your account is saved only in this browser on this device — it does not sync to other devices yet."
    : "Log in to your TinyBeeLab account.";
  $("#authNameWrap").hidden = !signup;
  $("#authSubmit").textContent = signup ? "Create account" : "Log in";
  $("#authSwitchText").textContent = signup ? "Already have an account?" : "New to TinyBeeLab?";
  $("#authSwitch").textContent = signup ? "Log in" : "Create account";
  $("#authError").hidden = true;
  $("#authModal").hidden = false;
  (signup ? $("#authName") : $("#authEmail")).focus();
}
function closeAuth() { $("#authModal").hidden = true; }
function authFail(msg) { const e = $("#authError"); e.textContent = msg; e.hidden = false; }
function initAuth() {
  if (!$("#authArea") || !document.addEventListener) return;
  renderAuth();
  $("#authClose").addEventListener("click", closeAuth);
  $("#authModal").addEventListener("click", e => { if (e.target.id === "authModal") closeAuth(); });
  document.addEventListener("keydown", e => { if (e.key === "Escape") closeAuth(); });
  $("#authSwitch").addEventListener("click", () => openAuth(authMode === "signup" ? "login" : "signup"));
  $("#authForm").addEventListener("submit", async e => {
    e.preventDefault();
    const name = $("#authName").value.trim();
    const email = $("#authEmail").value.trim().toLowerCase();
    const pass = $("#authPass").value;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return authFail("Please enter a valid email address.");
    if (pass.length < 6) return authFail("Password must be at least 6 characters.");
    const users = store.get("tbl_users", {});
    const hash = await hashPass(pass);
    if (authMode === "signup") {
      if (!name) return authFail("Please enter your name.");
      if (users[email]) return authFail("An account with this email already exists. Please log in.");
      users[email] = { name, hash, created: Date.now() };
      store.set("tbl_users", users);
      store.set("tbl_session", { name, email });
    } else {
      const u = users[email];
      if (!u) return authFail("No account found with this email. Please create an account first.");
      if (u.hash !== hash) return authFail("Wrong password. Please try again.");
      store.set("tbl_session", { name: u.name, email });
    }
    closeAuth(); renderAuth();
  });
}
if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", initAuth);
else initAuth();
}
