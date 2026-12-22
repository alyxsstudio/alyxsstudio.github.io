/* Alyx's Studio — renders every page from the files in /data.
   Content and design are edited at /admin. You normally don't need to edit this file. */
(function () {
  "use strict";
  var app = document.getElementById("app");
  if (!app) return;

  var ROOT = app.getAttribute("data-root") || "";
  // a backup opened straight from a folder (no internet, no server): everything comes from data/offline.js
  var OFFLINE = window.ALYX_OFFLINE || null;
  var PAGE = app.getAttribute("data-page") || "home";
  var SECTIONS = ["daily", "ongoing", "write", "watch", "listen", "books", "visual", "design", "store", "traces", "follow"];
  var PRIVATE_SECTIONS = { write: 1 };   // only the owner sees these in the menu
  var D = {};          // everything loaded: D.settings, D.theme, D.sections, D.daily …
  var RAW = {};        // owner mode: the same, as loaded (before the language swap)
  var STATE = {};      // per-page view state (calendar month, filters …)

  /* ---------- live preview inside /admin ---------- */
  var PREVIEW = /[?&]preview=1/.test(location.search);
  var Q = PREVIEW ? location.search : "";
  var DRAFTS = "alyx-preview-" + ((location.search.match(/[?&]pid=([\w-]+)/) || [])[1] || "x");
  function readDrafts() { try { return JSON.parse(sessionStorage.getItem(DRAFTS) || "{}"); } catch (e) { return {}; } }
  function saveDraft(key, msg) {
    try { var d = readDrafts(); d[key] = msg; sessionStorage.setItem(DRAFTS, JSON.stringify(d)); } catch (e) {}
  }

  /* ---------- owner mode: open any page with ?me once to see download tools ---------- */
  /* Owner mode needs your GitHub sign-in (the same as /admin). Without it, ?me shows the sign-in,
     never the editing tools — visitors can't change anything. ?visitor shows the site as visitors see it. */
  var OWNER = false, WANTS_OWNER = false, VISITOR = false, NEEDS_SIGNIN = false, NEEDS_CHECK = false;
  function ghToken() {
    try { var u = JSON.parse(localStorage.getItem("sveltia-cms.user") || "null"); if (u && u.token) return u.token; } catch (e) {}
    try { return localStorage.getItem("alyx-gh-token") || ""; } catch (e) { return ""; }
  }
  function tokenMark(t) { var h = 0; for (var i = 0; i < t.length; i++) h = (h * 31 + t.charCodeAt(i)) | 0; return String(h); }
  try {
    if (/[?&]me=0\b/.test(location.search)) localStorage.removeItem("alyx-me");
    else if (/[?&]me\b/.test(location.search)) localStorage.setItem("alyx-me", "1");
    if (/[?&]visitor=0\b/.test(location.search)) sessionStorage.removeItem("alyx-visitor");
    else if (/[?&]visitor\b/.test(location.search)) sessionStorage.setItem("alyx-visitor", "1");
    VISITOR = sessionStorage.getItem("alyx-visitor") === "1";
    WANTS_OWNER = localStorage.getItem("alyx-me") === "1" && !VISITOR;
    var tok = ghToken(), ok = JSON.parse(localStorage.getItem("alyx-ok") || "null");
    if (WANTS_OWNER && !tok) NEEDS_SIGNIN = true;
    else if (WANTS_OWNER && ok && ok.m === tokenMark(tok) && Date.now() - ok.t < 7 * 864e5) OWNER = true;
    else if (WANTS_OWNER) NEEDS_CHECK = true;
  } catch (e) {}
  if (PREVIEW) OWNER = true;

  /* ---------- language: Chinese is written, English is shown (the build makes the English) ---------- */
  var EDIT = OWNER && !PREVIEW;   // owner mode: everything on the page can be changed
  if (EDIT) document.documentElement.classList.add("editing");
  var LANG = "en";
  try {
    var savedLang = localStorage.getItem("alyx-lang");
    LANG = savedLang ? (savedLang === "zh" ? "zh" : "en") : (EDIT ? "zh" : "en");
  } catch (e) {}
  function localize(o) {
    if (LANG !== "zh" || !o || typeof o !== "object") return o;
    if (Array.isArray(o)) { o.forEach(localize); return o; }
    Object.keys(o).forEach(function (k) {
      if (k === "text_zh") o.__en = o.text;
      if (/_zh$/.test(k)) o[k.slice(0, -3)] = o[k];
      else localize(o[k]);
    });
    return o;
  }

  // the text was written in Chinese and an English version exists
  function hasEnglish(o) { return !!(o && o.text_zh && (LANG === "zh" ? o.__en : o.text) && (LANG === "zh" ? o.__en : o.text) !== o.text_zh); }

  /* ---------- helpers ---------- */
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function num(v, d) { v = parseFloat(v); return isNaN(v) ? d : v; }
  /* owner mode: marks text that can be changed by clicking on it.
     path = file#field; when the page shows an automatic English version, the change is kept as the English one. */
  function ed(path, holder, key, ph, multi) {
    if (!EDIT) return "";
    var tr = holder && key && LANG === "en" && holder[key + "_zh"] && holder[key + "_zh"] !== holder[key] ? ' data-tr="1"' : "";
    return ' data-edit="' + esc(path) + '"' + tr + (ph ? ' data-ph="' + esc(ph) + '"' : "") + (multi ? ' data-multi="1"' : "");
  }
  function list(v) { return Array.isArray(v) ? v.filter(Boolean) : v ? [v] : []; }
  function asset(p) {
    if (!p) return "";
    // just uploaded from this page: show it from this device until the site has it
    if (window.AlyxUploads && window.AlyxUploads[p]) return window.AlyxUploads[p];
    if (/^(https?:|blob:|data:)/.test(p)) return p;
    if (p.charAt(0) === "/") return OFFLINE ? ROOT + p.slice(1) : p;
    return ROOT + p;
  }
  function absUrl(p) { try { return new URL(asset(p), location.href).href; } catch (e) { return p; } }
  function isExternal(u) { return /^https?:/.test(u || ""); }
  function a(url, inner, cls, extra) {
    if (!url) return '<span class="' + (cls || "") + ' nolink">' + inner + "</span>";
    var ext = isExternal(url) ? ' target="_blank" rel="noopener"' : "";
    return '<a class="' + (cls || "") + '" href="' + esc(url) + '"' + ext + (extra || "") + ">" + inner + "</a>";
  }
  function arrow(url) { return url && isExternal(url) ? ' <span class="ext" aria-hidden="true">↗</span>' : ""; }
  function md(text) {
    text = String(text || "");
    if (window.marked && window.marked.parse) return window.marked.parse(text);
    return text.split(/\n{2,}/).map(function (p) { return "<p>" + esc(p) + "</p>"; }).join("");
  }
  function plain(text) { return String(text || "").replace(/[#*_>`\[\]]/g, "").replace(/\(https?:[^)]+\)/g, "").replace(/\s+/g, " ").trim(); }
  function cut(s, n) { s = String(s || ""); return s.length > n ? s.slice(0, n - 1) + "…" : s; }
  var MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  function fmtDay(day) {
    var m = String(day || "").match(/^(\d{4})-(\d{2})-(\d{2})/);
    return m ? MONTHS[+m[2] - 1].slice(0, 3) + " " + (+m[3]) + ", " + m[1] : String(day || "");
  }

  /* ---------- holidays on the calendar: US federal holidays, mainland China's public holidays, a few festivals ---------- */
  var LUNAR = {   // the moon's days for the Chinese festivals (Spring Festival, Lantern, Qingming, Dragon Boat, Mid-Autumn)
    2025: ["01-29", "02-12", "04-04", "05-31", "10-06"], 2026: ["02-17", "03-03", "04-05", "06-19", "09-25"],
    2027: ["02-06", "02-20", "04-05", "06-09", "09-15"], 2028: ["01-26", "02-09", "04-04", "05-28", "10-03"]
  };
  function nthDay(y, m, wd, n) { var d = new Date(y, m - 1, 1), c = 0; while (true) { if (d.getDay() === wd && ++c === n) return d.getDate(); d.setDate(d.getDate() + 1); } }
  function lastDay(y, m, wd) { var d = new Date(y, m, 0); while (d.getDay() !== wd) d.setDate(d.getDate() - 1); return d.getDate(); }
  function holidays(y) {
    if (holidays[y]) return holidays[y];
    var H = {}, put = function (m, d, name) { var k = y + "-" + pad(m) + "-" + pad(d); H[k] = H[k] ? H[k] + " · " + name : name; };
    put(1, 1, "New Year"); put(1, nthDay(y, 1, 1, 3), "MLK Day"); put(2, 14, "Valentine's"); put(2, nthDay(y, 2, 1, 3), "Presidents Day");
    put(5, 1, "May Day"); put(5, nthDay(y, 5, 0, 2), "Mother's Day"); put(5, lastDay(y, 5, 1), "Memorial Day"); put(6, nthDay(y, 6, 0, 3), "Father's Day");
    put(6, 19, "Juneteenth"); put(7, 4, "July 4th"); put(9, nthDay(y, 9, 1, 1), "Labor Day"); put(10, 1, "National Day");
    put(10, nthDay(y, 10, 1, 2), "Columbus Day"); put(10, 31, "Halloween"); put(11, 11, "Veterans Day"); put(11, nthDay(y, 11, 4, 4), "Thanksgiving");
    put(12, 24, "Xmas Eve"); put(12, 25, "Christmas"); put(12, 31, "NYE");
    var L = LUNAR[y]; if (L) ["Spring Festival", "Lantern Festival", "Qingming", "Dragon Boat", "Mid-Autumn"].forEach(function (name, i) { var p = L[i].split("-"); put(+p[0], +p[1], name); });
    else put(4, 5, "Qingming");
    return (holidays[y] = H);
  }
  // a loose pen circle drawn round a day that has something on it — around the number, never over it
  var DAY_RING = '<svg class="u-ring" viewBox="0 0 44 32" aria-hidden="true"><path d="M9 19 C5 8 30 2 38 11 C44 19 31 29 17 28 C6 27 4 17 12 9 Q16 6 21 5"/></svg>';
  // the desk calendar: a page on a little easel stand, its rings along the top; the month sits on the page
  var DESK_CAL = '<svg class="doodle desk-draw" viewBox="0 0 1000 700" preserveAspectRatio="none" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1.15" stroke-linecap="round" stroke-linejoin="round">' +
    '<path d="M80 90 L22 650 M920 90 L978 650"/><path d="M22 650 H978 L956 690 H44 Z" fill="var(--paper)"/>' +
    '<path d="M90 618 H910 M98 628 H902" stroke-width=".8"/>' +
    '<rect x="80" y="60" width="840" height="550" rx="12" fill="var(--paper)"/>' +
    [150, 210, 270, 330, 390, 450, 530, 590, 650, 710, 770, 830].map(function (x) { return '<path d="M' + x + ' 60 C' + x + ' 22 ' + (x + 18) + ' 22 ' + (x + 18) + ' 60"/>'; }).join("") +
    "</g></svg>";
  var DESK_RINGS = '<svg class="doodle desk-rings" viewBox="0 0 840 40" preserveAspectRatio="none" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1.15" stroke-linecap="round">' +
    [20, 90, 160, 230, 300, 370, 450, 520, 590, 660, 730, 800].map(function (x) { return '<path d="M' + x + ' 40 C' + x + ' 0 ' + (x + 22) + ' 0 ' + (x + 22) + ' 40"/>'; }).join("") + "</g></svg>";
  // the easel behind the leaning page and the plate it stands on, drawn to wherever the page's corners fall on screen
  function deskStand() {
    Array.prototype.forEach.call(document.querySelectorAll(".desk-cal"), function (cal) {
      var old = cal.querySelector(".desk-stand"), box = cal.getBoundingClientRect(); if (!old || !box.width) return;
      var at = function (c) { var r = cal.querySelector(".dc." + c).getBoundingClientRect(); return [r.left - box.left, r.top - box.top]; };
      var TL = at("tl"), TR = at("tr"), BL = at("bl"), BR = at("br"), w = BR[0] - BL[0], h = BL[1] - TL[1];
      var d = [-0.1 * w, -0.13 * h], F = function (p, dx, dy) { return (p[0] + (dx || 0)).toFixed(1) + " " + (p[1] + (dy || 0)).toFixed(1); };
      var BLb = [BL[0] + d[0], BL[1] + d[1]], BRb = [BR[0] + d[0], BR[1] + d[1]];
      var svg = '<svg class="doodle desk-stand" viewBox="0 0 ' + box.width.toFixed(0) + " " + box.height.toFixed(0) + '" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1.15" stroke-linecap="round" stroke-linejoin="round">' +
        '<path d="M' + F(BL, -14, 24) + " L" + F(BR, 14, 24) + " L" + F(BRb, 14, 24) + " L" + F(BLb, -14, 24) + ' Z" fill="var(--paper)"/>' +
        '<path d="M' + F(TL, 0, 10) + " L" + F(BLb) + " L" + F(BL, 0, 0) + ' Z" fill="var(--paper)"/>' +
        "</g></svg>";
      var tmp = document.createElement("div"); tmp.innerHTML = svg; var nu = tmp.firstChild;
      old.parentNode.replaceChild(nu, old);
      doodle(cal);
    });
  }
  // the note and the question in one speech bubble, a little face speaking it
  var BUBBLE = '<svg class="doodle bubble-draw" viewBox="0 0 400 360" preserveAspectRatio="none" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1.15" stroke-linecap="round" stroke-linejoin="round">' +
    '<path d="M44 26 Q130 6 226 12 Q334 8 374 44 Q398 118 388 196 Q382 262 330 280 Q240 298 134 292 L84 334 L98 288 Q38 280 22 228 Q4 140 14 80 Q22 38 44 26 Z"/></g></svg>';
  var FACE = '<svg class="doodle bubble-face" viewBox="0 0 60 60" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1.15" stroke-linecap="round" stroke-linejoin="round">' +
    '<path d="M30 6 C46 5 55 17 54 31 C53 46 42 55 29 54 C15 53 6 43 7 29 C8 16 17 7 30 6 Z"/><path d="M19 26 Q22 22 25 26 M35 26 Q38 22 41 26"/><path d="M20 36 Q30 46 40 35"/></g></svg>';
  function fmtMonth(ym) { var m = ym.split("-"); return MONTHS[+m[1] - 1] + " " + m[0]; }
  function timeOf(d) { var m = String(d || "").match(/T(\d{2}:\d{2})/); return m ? m[1] : ""; }
  function today() { var t = new Date(); return t.getFullYear() + "-" + pad(t.getMonth() + 1) + "-" + pad(t.getDate()); }
  function pad(n) { return (n < 10 ? "0" : "") + n; }
  function hash() { try { return decodeURIComponent((location.hash || "").replace(/^#/, "")); } catch (e) { return ""; } }

  /* ---------- sections: one place for names, notes and menu order ---------- */
  function sections() { return ((D.sections || {}).sections || []).filter(function (s) { return s && SECTIONS.indexOf(s.key) > -1 && (OWNER || !PRIVATE_SECTIONS[s.key]); }); }
  function sec(key) {
    var s = sections().filter(function (x) { return x.key === key; })[0];
    return s || { key: key, title: key.charAt(0).toUpperCase() + key.slice(1), short: "", intro: "" };
  }
  function title(key) { return sec(key).title || key; }
  function href(key, frag) {
    if (key === "daily" && !(frag && frag.indexOf("p-") === 0)) key = "home";   // the feed is the home page now; only a single post still opens on its own
    var base = key === "home" ? (ROOT || "./") : ROOT + key + "/";
    if (OFFLINE) base += "index.html";   // a folder on disk doesn't open its index.html by itself
    return base + Q + (frag ? "#" + frag : "");
  }

  /* ---------- look: fonts, colours, sizes ---------- */
  var FONTS = {
    "Geist": "sans", "Instrument Sans": "sans", "DM Sans": "sans", "Work Sans": "sans", "IBM Plex Sans": "sans",
    "Manrope": "sans", "Karla": "sans", "Libre Franklin": "sans", "Space Grotesk": "sans", "Figtree": "sans",
    "Outfit": "sans", "Albert Sans": "sans", "Newsreader": "serif", "EB Garamond": "serif", "Cormorant Garamond": "serif",
    "Fraunces": "serif", "Libre Caslon Text": "serif", "Instrument Serif": "serif", "Spectral": "serif",
    "Gaegu": "hand", "Patrick Hand": "hand", "Caveat": "hand", "Geist Mono": "mono", "IBM Plex Mono": "mono",
    "DM Mono": "mono", "Space Mono": "mono", "JetBrains Mono": "mono", "Courier Prime": "mono"
  };
  var FALLBACK = {
    sans: '"Helvetica Neue", Helvetica, Arial, sans-serif', serif: 'Georgia, "Times New Roman", serif',
    hand: '"Comic Sans MS", "Marker Felt", cursive', mono: 'ui-monospace, "SFMono-Regular", Menlo, monospace'
  };
  function stack(name) { return '"AlyxCJK", "' + name.replace(/"/g, "") + '", ' + FALLBACK[FONTS[name] || "sans"]; }
  var CJK_LOCAL = {
    sans: ["PingFang SC", "PingFangSC-Regular", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans CJK SC", "Noto Sans SC", "Source Han Sans SC", "Noto Sans CJK TC"],
    serif: ["Songti SC", "STSong", "SimSun", "Noto Serif CJK SC", "Noto Serif SC", "Source Han Serif SC", "Noto Serif CJK TC"],
    kai: ["Kaiti SC", "STKaiti", "KaiTi", "BiauKai", "Kai", "Noto Serif CJK SC", "Noto Serif CJK TC"]
  };
  function cjkFace(g) {
    var names = CJK_LOCAL[g.font_cjk] || CJK_LOCAL.sans;
    var scale = Math.max(60, Math.min(120, num(g.cjk_scale, 85)));
    return '@font-face{font-family:"AlyxCJK";src:' + names.map(function (n) { return 'local("' + n + '")'; }).join(",") +
      ";size-adjust:" + scale + "%;unicode-range:U+2E80-2FDF,U+3000-303F,U+3100-312F,U+31A0-31EF,U+3200-9FFF,U+F900-FAFF,U+FE30-FE4F,U+FF00-FFEF,U+20000-2FA1F;}";
  }
  // fonts kept with the site itself (same look, no Google needed); any other font still comes from Google Fonts
  var LOCAL_FONTS = { "Gaegu": "assets/fonts/gaegu.css" };
  function loadFont(name) {
    if (!name || document.querySelector('link[data-font="' + name + '"]')) return;
    if (LOCAL_FONTS[name]) {
      var own = document.createElement("link"); own.rel = "stylesheet"; own.setAttribute("data-font", name); own.href = ROOT + LOCAL_FONTS[name];
      document.head.appendChild(own); return;
    }
    var base = "https://fonts.googleapis.com/css2?family=" + encodeURIComponent(name).replace(/%20/g, "+");
    var link = document.createElement("link");
    link.rel = "stylesheet";
    link.setAttribute("data-font", name);
    link.href = base + ":wght@400;500;700&display=swap";
    link.onerror = function () { link.onerror = null; link.href = base + "&display=swap"; };
    document.head.appendChild(link);
  }
  function applyTheme(g) {
    g = g || {};
    var body = (g.font_custom || "").trim() || g.font_body || "Geist";
    var head = !g.font_heading || g.font_heading === "Same as body" ? body : g.font_heading;
    var small = !g.font_small || g.font_small === "Same as body" ? body : g.font_small;
    [body, head, small].forEach(loadFont);
    STATE.fontBody = body;
    var css = cjkFace(g) + ":root{" +
      "--ink:" + (g.color_text || "#111111") + ";--paper:" + (g.color_background || "#ffffff") + ";" +
      "--mute:" + (g.color_muted || "#8a8984") + ";--line:" + (g.color_line || "#e7e6e1") + ";" +
      "--tile:" + (g.color_tile || "#f4f3ef") + ";--sun:" + (g.color_highlight || "#f5e47c") + ";" +
      "--sans:" + stack(body) + ";--head:" + stack(head) + ";--mono:" + stack(small) + ";" +
      "--size-body:" + num(g.size_body, 15) + "px;--size-h1:" + num(g.size_heading, 46) + "px;" +
      "--size-nav:" + num(g.size_nav, 13) + "px;--logo-home:" + num(g.logo_home_width, 300) + "px;" +
      "--logo-head:" + num(g.logo_header_width, 64) + "px;--max:" + num(g.page_width, 1240) + "px;" +
      "--radius:" + num(g.image_corners, 0) + "px;--cols-m:" + Math.max(1, Math.min(3, num(g.cols_mobile, 2))) + ";}";
    var el = document.getElementById("design-vars");
    if (!el) { el = document.createElement("style"); el.id = "design-vars"; document.head.appendChild(el); }
    el.textContent = css;
    document.documentElement.classList.toggle("no-caps", g.uppercase_labels === false);
  }
  function cols(key, d) { return Math.max(1, Math.min(6, num((D.theme || {})["cols_" + key], d))); }
  function shape(key, d) { return (D.theme || {})["shape_" + key] || d; }

  /* ---------- shared pieces ---------- */
  function header(current) {
    var s = D.settings || {};
    var items = sections().filter(function (x) { return x.in_menu !== false; }).map(function (x) {
      var cur = x.key === current || (x.key === "daily" && current === "home") || (x.key === "store" && current === "books") || (x.key === "write" && current === "traces") ? ' aria-current="page"' : "";
      return '<li><a href="' + esc(href(x.key)) + '"' + cur + ">" + esc(x.title || x.key) + "</a></li>";
    }).join("");
    return (
      '<header class="site-head">' +
        '<a class="brand" href="' + esc(href("home")) + '" aria-label="' + esc(s.name) + ', home">' +
          '<img src="' + esc(asset(s.logo || "assets/img/logo-sm.png")) + '" alt="' + esc(s.name) + '">' +
        "</a>" +
        '<button class="menu-btn" id="menu-btn" aria-expanded="false" aria-controls="site-nav">Menu</button>' +
        '<nav class="site-nav flat" id="site-nav" aria-label="Main"><ul>' + items + "</ul></nav>" +
      "</header>"
    );
  }
  function followLinks() {
    var out = [];
    ((D.follow || {}).groups || []).forEach(function (g) {
      (g.links || []).forEach(function (l) { if (l && l.label && l.url) out.push(l); });
    });
    return out;
  }
  function footer() {
    var s = D.settings || {};
    var links = [];
    ((D.follow || {}).groups || []).forEach(function (g, gi) {
      (g.links || []).forEach(function (l) { if (l && l.label && l.url) links.push('<a href="' + esc(l.url) + '" target="_blank" rel="noopener"' + (EDIT ? ' data-edit-spec="' + esc(JSON.stringify({ mode: "item", file: "follow", i: String(gi) })) + '"' : "") + ">" + esc(l.label) + "</a>"); });
    });
    links = links.join("");
    var owner = "";
    return (
      '<footer class="site-foot">' +
        (links ? '<p class="foot-links">' + links + "</p>" : "") +
        '<div class="foot-row">' +
          "<p>© " + new Date().getFullYear() + " " + esc(s.name) + "</p>" +
          (s.email || EDIT ? '<p class="mail"' + ed("data/settings.json#email", s, "email", "Email or a short line") + ">" + esc(s.email || "") + "</p>" : "") +
        "</div>" + owner +
        (!EDIT && s.language_switch ? '<p class="lang-switch">' +
          '<button type="button" class="linkish' + (LANG === "en" ? " on" : "") + '" data-act="lang" data-val="en">English</button>' +
          '<button type="button" class="linkish' + (LANG === "zh" ? " on" : "") + '" data-act="lang" data-val="zh">中文</button></p>' : "") +
      "</footer>"
    );
  }
  function secPath(key, field) { return "data/sections.json#sections[key=" + key + "]." + field; }
  function pageHead(key, extra) {
    var s = sec(key);
    // for you, the page's own button sits beside its name
    return '<div class="page-head sec-head"><div class="head-row"><h1' + ed(secPath(key, "title"), s, "title", "Page name") + ">" + esc(s.title) + "</h1>" +
      (EDIT ? '<button type="button" class="mini-btn" data-act="sheet" data-sheet="menu">Menu & page names</button>' : "") + "</div>" +
      (s.intro || EDIT ? '<p class="intro sec-intro"' + ed(secPath(key, "intro"), s, "intro", "Add a line about this page…", true) + ">" + esc(s.intro || "") + "</p>" : "") +
      (extra || "") + "</div>";
  }
  function pic(img, alt, attrs) {
    return img
      ? '<img src="' + esc(asset(img)) + '" alt="' + esc(alt || "") + '" loading="lazy"' + (attrs || "") + ">"
      : '<span class="blank" aria-hidden="true"></span>';
  }
  /* tiles: list of {title, note, image, url, act, extra} */
  // pictures are shown whole (A4 pages, book covers…) unless "crop to the same shape" is chosen in Look
  function natural() { return (D.theme || {}).image_fit !== "crop"; }
  function tiles(items, ratio, n, extra) {
    var t = Math.min(n, 3);
    // every picture gets the same 4 : 5 space; "ratio" now only names a look: "books", or "books shelf" for a bookshelf
    var look = /^[a-z ]+$/.test(ratio || "") ? " " + ratio : "";
    return '<ul class="tiles framed' + look + '" style="--ratio:4 / 5;--cols:' + n + ";--cols-t:" + t + '">' +
      items.map(function (it) {
        var media = '<div class="tile-pic">' + pic(it.image, it.title) + (it.badge ? '<span class="badge">' + esc(it.badge) + "</span>" : "") + "</div>";
        var wrapped = it.act
          ? '<button type="button" class="tile-link" ' + it.act + ' aria-label="' + esc(it.title || "Open") + '">' + media + "</button>"
          : it.url ? a(it.url, media, "tile-link") : media;
        return '<li class="tile">' + wrapped +
          '<div class="tile-cap">' +
            (it.title ? '<p class="tile-title">' + esc(it.title) + "</p>" : "") +
            (it.note ? '<p class="tile-note">' + esc(it.note) + "</p>" : "") +
            (extra ? extra(it) : "") +
          "</div></li>";
      }).join("") + "</ul>";
  }
  function chips(all, current, actName, renameFile) {
    if (EDIT && renameFile && all.length) {
      return '<div class="chips" role="tablist">' + ["All"].concat(all).map(function (c) {
        var on = (current || "All") === c;
        return '<span class="chip-wrap"><button type="button" role="tab" aria-selected="' + on + '" class="chip' + (on ? " on" : "") +
          '" data-act="' + actName + '" data-val="' + esc(c) + '">' + esc(c) + "</button>" +
          (c !== "All" ? '<button type="button" class="chip-ed" data-act="rename-cat" data-file="' + renameFile + '" data-val="' + esc(c) + '" aria-label="Rename ' + esc(c) + '">✎</button>' : "") + "</span>";
      }).join("") + "</div>";
    }
    if (all.length < 2) return "";
    return '<div class="chips" role="tablist">' + ["All"].concat(all).map(function (c) {
      var on = (current || "All") === c;
      return '<button type="button" role="tab" aria-selected="' + on + '" class="chip' + (on ? " on" : "") +
        '" data-act="' + actName + '" data-val="' + esc(c) + '">' + esc(c) + "</button>";
    }).join("") + "</div>";
  }
  function linkPills(links) {
    links = list(links).filter(function (l) { return l && l.label; });
    if (!links.length) return "";
    return '<p class="links">' + links.map(function (l) { return a(l.url, esc(l.label) + arrow(l.url), "pill"); }).join("") + "</p>";
  }
  function ownerEdit(kind) {
    if (!EDIT) return null;
    return function (it) {
      return it.id ? '<p class="tile-more"><button type="button" class="mini-btn" data-act="edit" data-kind="' + kind + '" data-id="' + esc(it.id) + '">Edit</button>' +
        (it.src ? deskBtn("content/" + (kind === "entry" ? "entries" : kind) + "/" + it.id + ".json", it.src) + hiddenBtn("content/" + (kind === "entry" ? "entries" : kind) + "/" + it.id + ".json", it.src) : "") + "</p>" : "";
    };
  }
  /* Edit / ← / → under items kept in one list file (books, store) */
  function listTools(file, i, n) {
    if (!EDIT) return "";
    return '<p class="tile-more owner-row"><button type="button" class="mini-btn" data-act="item" data-file="' + file + '" data-i="' + i + '">Edit</button>' +
      (i > 0 ? '<button type="button" class="mini-btn" data-act="item-move" data-file="' + file + '" data-i="' + i + '" data-dir="-1" aria-label="Move earlier">←</button>' : "") +
      (i < n - 1 ? '<button type="button" class="mini-btn" data-act="item-move" data-file="' + file + '" data-i="' + i + '" data-dir="1" aria-label="Move later">→</button>' : "") + "</p>";
  }
  /* owner: open the translation desk for something written in Chinese */
  var DESK_KEYS = ["title", "text", "note", "intro", "caption", "quote"], CJK_RE = /[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/;
  function deskBtn(file, it, label) {
    if (!EDIT || !it) return "";
    var zh = DESK_KEYS.filter(function (k) { return it[k + "_zh"] && CJK_RE.test(it[k + "_zh"]); });
    if (!zh.length) return "";
    var done = zh.every(function (k) { return it[k + "_en"]; });
    return ' <button type="button" class="mini-btn ' + (done ? "en-ok" : "en-todo") + '" data-act="desk" data-file="' + esc(file) + '" data-val="' + esc(label || "") + '">' + (done ? "English ✓" : "English") + "</button>";
  }
  /* things marked "hidden" are kept: visitors never see them, the owner sees them with a way back */
  function dropHidden() {
    var keep = function (x) { return x && !x.hidden; };
    if (D.daily && D.daily.posts) D.daily.posts = D.daily.posts.filter(keep);
    if (D.media && D.media.items) D.media.items = D.media.items.filter(keep);
    if (D.design && D.design.items) D.design.items = D.design.items.filter(keep);
    if (D.visual && D.visual.series) D.visual.series = D.visual.series.filter(keep);
    if (D.ongoing && D.ongoing.projects) {
      var gone = {}; D.ongoing.projects.forEach(function (p) { if (p.hidden) gone[p.id] = 1; });
      D.ongoing.projects = D.ongoing.projects.filter(keep);
      D.ongoing.recent = (D.ongoing.recent || []).filter(function (e) { return !gone[e.project]; });
    }
  }
  function hiddenBtn(file, it) {
    if (!EDIT || !it || !it.hidden) return "";
    return ' <button type="button" class="mini-btn hid" data-act="unhide" data-file="' + esc(file) + '" title="Only you can see this. Click to show it to everyone.">Hidden · show it</button>';
  }
  function addButton(label, attrs) {
    return EDIT ? '<p class="owner-tools"><button type="button" class="pill solid" ' + attrs + ">" + esc(label) + "</button></p>" : "";
  }
  /* the round + button: what it makes depends on the page */
  function fab() {
    if (!OWNER || PREVIEW) return "";
    var spec = null;
    if (PAGE === "home" || PAGE === "daily") spec = 'data-kind="daily"';
    if (PAGE === "design") spec = 'data-kind="design"';
    if (PAGE === "visual") spec = 'data-kind="visual"';
    if (PAGE === "watch" || PAGE === "listen") spec = 'data-kind="media" data-shelf="' + PAGE + '"';
    if (PAGE === "ongoing") {
      var pid = hash().split("/")[0];
      spec = pid && D.project && D.project.project.id === pid ? 'data-kind="entry" data-project="' + esc(pid) + '"' : 'data-kind="project"';
    }
    return spec ? '<button type="button" class="fab" data-act="new" ' + spec + ' aria-label="New">+</button>' : "";
  }
  function emptyNote(text) { return '<p class="empty">' + esc(text || "More soon.") + "</p>"; }

  /* ---------- download buttons (formats depend on the collection) ---------- */
  function downloadBar(collectionKey, formats, label) {
    return '<div class="dl-bar"><span class="dl-label">' + esc(label || "Download") + "</span>" +
      formats.map(function (f) {
        var name = { zip: "ZIP", epub: "EPUB · Kindle", pdf: "PDF" }[f];
        return '<button type="button" class="pill" data-act="export" data-col="' + esc(collectionKey) + '" data-fmt="' + f + '">' + name + "</button>";
      }).join("") + "</div>";
  }

  /* ---------- daily posts ---------- */
  function posts() { return ((D.daily || {}).posts || []); }
  function postsByDay() {
    var m = {};
    posts().forEach(function (p) { (m[p.day] = m[p.day] || []).push(p); });
    Object.keys(m).forEach(function (k) { m[k].sort(function (a, b) { return String(a.date).localeCompare(String(b.date)); }); });
    return m;
  }
  function hostOf(u) { try { return new URL(u).hostname.replace(/^www\./, ""); } catch (e) { return u; } }
  function postCard(p, opts) {
    opts = opts || {};
    var imgs = list(p.images);
    var gallery = imgs.length
      ? '<div class="post-images n' + Math.min(imgs.length, 4) + (natural() ? " natural" : "") + '">' + imgs.map(function (src, i) {
          return '<button type="button" class="post-img" data-act="lightbox" data-src="post:' + esc(p.id) + '" data-i="' + i + '">' + pic(src, "") + "</button>";
        }).join("") + "</div>"
      : "";
    var li = p.link && p.link.url ? mediaInfo({ id: "", url: p.link.url, meta: p.link.meta }) : null;
    var link = li && li.type !== "card"
      ? (p.link.quote ? '<p class="repost-quote solo">' + esc(p.link.quote) + "</p>" : "") + '<div class="post-media">' + player(li, { queue: "post-" + p.id }) + "</div>"
      : p.link && p.link.url
      ? '<a class="repost" href="' + esc(p.link.url) + '" target="_blank" rel="noopener">' +
          (p.link.quote ? '<span class="repost-quote">' + esc(p.link.quote) + "</span>" : "") +
          '<span class="repost-src">' + esc(p.link.title || hostOf(p.link.url)) + ' <span class="ext">↗</span></span></a>'
      : "";
    var audio = p.audio ? '<audio class="player" controls preload="none" src="' + esc(asset(p.audio)) + '"></audio>' : "";
    var tags = list(p.tags).length ? '<p class="post-tags">' + list(p.tags).map(function (t) { return "#" + esc(t); }).join(" ") + "</p>" : "";
    var meta = '<p class="post-meta"><a href="' + esc(href("daily", "p-" + p.id)) + '">' +
      (opts.showDay ? esc(fmtDay(p.day)) + " · " : "") + esc(timeOf(p.date)) + "</a>" +
      (hasEnglish(p) && (OWNER || (D.settings || {}).language_switch) ? ' <button type="button" class="mini-btn" data-act="orig" data-id="' + esc(p.id) + '">' + (LANG === "zh" ? "English" : "原文") + "</button>" : "") +
      (OWNER && !PREVIEW ? ' <button type="button" class="mini-btn" data-act="edit" data-kind="daily" data-id="' + esc(p.id) + '">Edit</button>' : "") +
      deskBtn("content/daily/" + p.id + ".json", p, cut(plain(p.text_zh || p.text), 30)) + hiddenBtn("content/daily/" + p.id + ".json", p) + "</p>";
    return '<article class="post" id="p-' + esc(p.id) + '">' + meta +
      (p.text ? '<div class="prose post-text"' + (EDIT ? ' data-act="edit" data-kind="daily" data-id="' + esc(p.id) + '" title="Click to edit"' : "") + ">" + md(p.text) + "</div>" : "") +
      gallery + audio + link + tags + shareRow(p) + "</article>";
  }
  function shareRow(p) {
    return '<div class="share">' +
      '<button type="button" class="share-btn" data-act="share" data-to="x" data-id="' + esc(p.id) + '">X</button>' +
      '<button type="button" class="share-btn" data-act="share" data-to="threads" data-id="' + esc(p.id) + '">Threads</button>' +
      '<button type="button" class="share-btn" data-act="share" data-to="story" data-id="' + esc(p.id) + '">Story image</button>' +
      '<button type="button" class="share-btn" data-act="share" data-to="copy" data-id="' + esc(p.id) + '">Copy link</button>' +
    "</div>";
  }
  function thumbFor(dayPosts) {
    for (var i = 0; i < dayPosts.length; i++) if (list(dayPosts[i].images).length) return { img: list(dayPosts[i].images)[0] };
    for (var j = 0; j < dayPosts.length; j++) {
      var l = dayPosts[j].link;
      if (l && l.url) { var mi = mediaInfo({ url: l.url, meta: l.meta }); if (mi.cover) return { img: mi.cover }; }
    }
    var p = dayPosts[0];
    if (p.text) return { text: cut(plain(p.text), 28) };
    if (p.audio) return { text: "♪" };
    if (p.link && p.link.url) return { text: "↗" };
    return { text: "·" };
  }
  function calendar(month, byDay, selected) {
    var parts = month.split("-"), y = +parts[0], m = +parts[1];
    var first = new Date(y, m - 1, 1), days = new Date(y, m, 0).getDate();
    var lead = (first.getDay() + 6) % 7; // weeks start on Monday
    var cells = "";
    for (var i = 0; i < lead; i++) cells += '<span class="cal-cell empty" aria-hidden="true"></span>';
    for (var d = 1; d <= days; d++) {
      var key = month + "-" + pad(d), ps = byDay[key];
      var cls = "cal-cell" + (ps ? " has" : "") + (key === selected ? " sel" : "") + (key === today() ? " today" : "");
      // owner: the private journal's marks (mood, period, food, money, notes) sit on every day
      var jm = EDIT && window.AlyxJournal ? window.AlyxJournal.marks(key) : "";
      if (ps) {
        var t = thumbFor(ps);
        cells += '<a class="' + cls + '" href="#' + key + '" aria-label="' + esc(fmtDay(key)) + ", " + ps.length + ' post' + (ps.length > 1 ? "s" : "") + '">' +
          '<span class="cal-num">' + d + "</span>" +
          (t.img ? '<span class="cal-thumb">' + pic(t.img, "") + "</span>" : '<span class="cal-text">' + esc(t.text) + "</span>") +
          (ps.length > 1 ? '<span class="cal-count">' + ps.length + "</span>" : "") + jm + "</a>";
      } else {
        cells += EDIT
          ? '<a class="' + cls + (jm ? " jhas" : "") + '" href="#' + key + '" aria-label="' + esc(fmtDay(key)) + '"><span class="cal-num">' + d + "</span>" + jm + "</a>"
          : '<span class="' + cls + '"><span class="cal-num">' + d + "</span></span>";
      }
    }
    return '<div class="cal" role="grid">' +
      ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map(function (w) { return '<span class="cal-wd">' + w + "</span>"; }).join("") +
      cells + "</div>";
  }
  function monthsWithPosts() {
    var set = {};
    posts().forEach(function (p) { if (p.day) set[p.day.slice(0, 7)] = 1; });
    set[today().slice(0, 7)] = 1;
    return Object.keys(set).sort();
  }


  /* ---------- Watch & Listen: a pasted link becomes a player ---------- */
  function mediaItems() { return ((D.media || {}).items || []); }
  function mediaInfo(it) {
    var M = window.AlyxMedia;
    var meta = it.meta || {};
    var info = M ? M.parse(it.file || it.url, meta) : { type: "card", shelf: "watch", category: "Video", platform: "", ratio: "16 / 9" };
    if (it.file && !/^https?:/.test(it.file)) info.file = it.file;
    if (it.shelf && it.shelf !== "auto") info.shelf = it.shelf;
    if (it.category && it.category !== "auto") info.category = it.category;
    info.cover = it.cover || meta.cover || info.thumb || "";
    info.title = it.title || meta.title || "";
    info.author = meta.author || "";
    info.link = it.url || "";
    info.id = it.id;
    return info;
  }
  function mediaOn(shelf) { return mediaItems().map(function (it) { var i = mediaInfo(it); i.item = it; return i; }).filter(function (i) { return i.shelf === shelf; }); }
  var AUTOPLAY_OK = true;
  try { AUTOPLAY_OK = !window.matchMedia("(prefers-reduced-motion: reduce)").matches && !(navigator.connection && navigator.connection.saveData); } catch (e) {}
  /* the player itself: a cover you tap (videos), the platform's own player (music), or a card */
  function player(info, opts) {
    opts = opts || {};
    var M = window.AlyxMedia || { ALLOW: "autoplay; encrypted-media; fullscreen; picture-in-picture" };
    var tag = info.platform ? '<span class="m-tag">' + esc(info.platform) + "</span>" : "";
    if ((info.type === "video" || info.type === "short") && (info.src || info.file)) {
      var auto = opts.auto !== false && AUTOPLAY_OK && (D.settings || {}).media_autoplay !== false && (info.auto || info.file) ? ' data-auto="' + esc(info.file ? "file" : info.auto) + '"' : "";
      var cover = info.cover ? '<img src="' + esc(asset(info.cover)) + '" alt="" loading="lazy" onerror="this.style.visibility=\'hidden\'">' : '<span class="m-blank">' + esc(info.platform || "Video") + "</span>";
      return '<div class="mplay' + (info.type === "short" ? " tall" : "") + '" style="--r:' + esc(info.ratio) + '" data-act="mplay"' +
        (info.file ? ' data-file="' + esc(asset(info.file)) + '"' : ' data-src="' + esc(info.src) + '"') + auto +
        ' role="button" tabindex="0" aria-label="Play ' + esc(info.title || info.platform || "video") + '">' + cover +
        '<span class="m-play" aria-hidden="true"></span>' + tag + "</div>";
    }
    if (info.type === "audio" && info.src) {
      return '<iframe class="m-audio" src="' + esc(info.src) + '" height="' + (info.height || 152) + '" loading="lazy" allow="' + M.ALLOW + '" title="' + esc(info.title || info.platform) + '" frameborder="0"></iframe>';
    }
    if (info.type === "audio" && info.file) return trackRow(info, opts.queue || "one", opts.index || 0);
    // anything else: a picture card that opens the original
    return '<a class="m-card" href="' + esc(info.link) + '" target="_blank" rel="noopener">' +
      (info.cover ? '<span class="m-card-pic">' + pic(info.cover, "") + "</span>" : "") +
      '<span class="m-card-text"><span class="m-card-title">' + esc(info.title || hostOf(info.link)) + "</span>" +
      '<span class="m-card-src">' + esc(info.platform || hostOf(info.link)) + ' <span class="ext">↗</span></span></span></a>';
  }
  /* songs and recordings uploaded to the site: a row with a play button, played by the bar at the bottom */
  var QUEUES = {};
  function trackRow(info, q, i) {
    (QUEUES[q] = QUEUES[q] || [])[i] = { src: asset(info.file), title: info.title || "Untitled", cover: info.cover ? asset(info.cover) : "", by: info.author || (D.settings || {}).name || "" };
    var on = PLAYER.q === q && PLAYER.i === i;
    return '<div class="track' + (on ? " on" : "") + '" data-q="' + esc(q) + '" data-i="' + i + '">' +
      '<button type="button" class="t-play" data-act="track" data-q="' + esc(q) + '" data-i="' + i + '" aria-label="Play ' + esc(info.title) + '">' +
        (info.cover ? pic(info.cover, "") : '<span class="t-blank">♪</span>') + '<span class="t-btn" aria-hidden="true"></span></button>' +
      '<span class="t-text"><span class="t-title">' + esc(info.title || "Untitled") + "</span>" +
      '<span class="t-by">' + esc([info.author || (info.platform !== "File" && info.platform) || (D.settings || {}).name || "", info.item && info.item.date ? fmtDay(info.item.date) : ""].filter(Boolean).join(" · ")) + "</span></span></div>";
  }
  function mediaCaption(info, withEdit) {
    var it = info.item || {};
    var bits = it.date ? fmtDay(it.date) : "";
    return '<div class="m-cap">' +
      (info.title && info.type !== "card" ? '<p class="m-title">' + esc(info.title) + "</p>" : "") +
      (it.note ? '<p class="m-note">' + esc(it.note) + "</p>" : "") +
      '<p class="m-meta">' + esc(bits) + (info.link && info.type !== "card" ? (bits ? " · " : "") + '<a href="' + esc(info.link) + '" target="_blank" rel="noopener">' + esc(info.platform || "Open") + " ↗</a>" : "") +
      (withEdit && OWNER && !PREVIEW && it.id ? ' <button type="button" class="mini-btn" data-act="edit" data-kind="media" data-id="' + esc(it.id) + '">Edit</button>' + deskBtn("content/media/" + it.id + ".json", it) + hiddenBtn("content/media/" + it.id + ".json", it) + " " + savedLine("content/media/" + it.id + ".json", it.file || "", true) : "") + "</p></div>";
  }
  function mediaFigure(info, cls, opts) {
    return '<figure class="m-item ' + (cls || "") + '" id="m-' + esc(info.id || "") + '">' + player(info, opts) + mediaCaption(info, true) + "</figure>";
  }
  function watchGrid(list, opts) {
    opts = opts || {};
    var wide = list.filter(function (i) { return i.type !== "short"; }), tall = list.filter(function (i) { return i.type === "short"; });
    var html = "";
    if (opts.feature && wide.length) html += mediaFigure(wide.shift(), "feature");
    if (wide.length) html += '<div class="mgrid">' + wide.map(function (i) { return mediaFigure(i, ""); }).join("") + "</div>";
    if (tall.length) html += (opts.label !== false && wide.length + (opts.feature ? 1 : 0) ? '<h2 class="block-title m-sub">Shorts</h2>' : "") +
      '<div class="mshorts">' + tall.map(function (i) { return mediaFigure(i, ""); }).join("") + "</div>";
    return html;
  }
  function listenList(list, q) {
    var files = list.filter(function (i) { return i.type === "audio" && i.file && !i.src; });
    var others = list.filter(function (i) { return files.indexOf(i) < 0; });
    var html = "";
    if (files.length) {
      html += '<div class="tracks">' + (files.length > 1 ? '<p class="t-all"><button type="button" class="pill solid" data-act="track" data-q="' + esc(q) + '" data-i="0">▶ Play all</button></p>' : "") +
        files.map(function (i, k) {
          var it = i.item || {}, edit = OWNER && !PREVIEW && it.id ? ' <button type="button" class="mini-btn" data-act="edit" data-kind="media" data-id="' + esc(it.id) + '">Edit</button> ' + savedLine("content/media/" + it.id + ".json", it.file || "", true) : "";
          return '<div class="t-wrap">' + trackRow(i, q, k) + (it.note || edit ? '<p class="m-note t-note">' + esc(it.note || "") + edit + "</p>" : "") + "</div>";
        }).join("") + "</div>";
    }
    if (others.length) html += '<div class="mlisten">' + others.map(function (i) { return mediaFigure(i, i.type === "card" ? "is-card" : ""); }).join("") + "</div>";
    return html;
  }

  /* the bar at the bottom that plays uploaded songs, one after another */
  var PLAYER = { q: "", i: -1, el: null, audio: null };
  function playTrack(q, i) {
    var list = QUEUES[q] || [], t = list[i];
    if (!t) return;
    if (!PLAYER.el) {
      PLAYER.el = document.createElement("div");
      PLAYER.el.className = "mbar"; PLAYER.el.hidden = true;
      PLAYER.el.innerHTML = '<span class="mb-pic"></span><span class="mb-text"><span class="mb-title"></span><span class="mb-by"></span></span>' +
        '<span class="mb-btns"><button type="button" data-mb="prev" aria-label="Previous">⏮</button><button type="button" data-mb="toggle" class="mb-main" aria-label="Pause">❚❚</button><button type="button" data-mb="next" aria-label="Next">⏭</button></span>' +
        '<input class="mb-seek" type="range" min="0" max="1000" value="0" aria-label="Position"><button type="button" class="mb-x" data-mb="close" aria-label="Close">×</button>';
      document.body.appendChild(PLAYER.el);
      PLAYER.audio = new Audio();
      PLAYER.audio.preload = "metadata";
      var seek = PLAYER.el.querySelector(".mb-seek"), main = PLAYER.el.querySelector(".mb-main");
      PLAYER.audio.addEventListener("timeupdate", function () { if (PLAYER.audio.duration) seek.value = Math.round(PLAYER.audio.currentTime / PLAYER.audio.duration * 1000); });
      PLAYER.audio.addEventListener("play", function () { main.textContent = "❚❚"; main.setAttribute("aria-label", "Pause"); markTracks(); });
      PLAYER.audio.addEventListener("pause", function () { main.textContent = "▶"; main.setAttribute("aria-label", "Play"); markTracks(); });
      PLAYER.audio.addEventListener("ended", function () { if ((QUEUES[PLAYER.q] || [])[PLAYER.i + 1]) playTrack(PLAYER.q, PLAYER.i + 1); });
      seek.addEventListener("input", function () { if (PLAYER.audio.duration) PLAYER.audio.currentTime = seek.value / 1000 * PLAYER.audio.duration; });
      PLAYER.el.addEventListener("click", function (e) {
        var b = e.target.closest("[data-mb]"); if (!b) return;
        var k = b.getAttribute("data-mb");
        if (k === "toggle") { if (PLAYER.audio.paused) PLAYER.audio.play(); else PLAYER.audio.pause(); }
        if (k === "next" && (QUEUES[PLAYER.q] || [])[PLAYER.i + 1]) playTrack(PLAYER.q, PLAYER.i + 1);
        if (k === "prev") { if (PLAYER.audio.currentTime > 3 || PLAYER.i === 0) PLAYER.audio.currentTime = 0; else playTrack(PLAYER.q, PLAYER.i - 1); }
        if (k === "close") { PLAYER.audio.pause(); PLAYER.el.hidden = true; document.documentElement.classList.remove("has-mbar"); PLAYER.q = ""; PLAYER.i = -1; markTracks(); }
      });
    }
    if (PLAYER.q === q && PLAYER.i === i && PLAYER.audio.src) { if (PLAYER.audio.paused) PLAYER.audio.play(); else PLAYER.audio.pause(); return; }
    PLAYER.q = q; PLAYER.i = i;
    stopAutoVideo();
    PLAYER.audio.src = t.src;
    PLAYER.audio.play().catch(function () {});
    PLAYER.el.querySelector(".mb-pic").innerHTML = t.cover ? '<img src="' + esc(t.cover) + '" alt="">' : "♪";
    PLAYER.el.querySelector(".mb-title").textContent = t.title;
    PLAYER.el.querySelector(".mb-by").textContent = t.by;
    PLAYER.el.hidden = false;
    document.documentElement.classList.add("has-mbar");
    if ("mediaSession" in navigator) {
      try { navigator.mediaSession.metadata = new MediaMetadata({ title: t.title, artist: t.by, artwork: t.cover ? [{ src: t.cover }] : [] });
        navigator.mediaSession.setActionHandler("nexttrack", function () { playTrack(PLAYER.q, PLAYER.i + 1); });
        navigator.mediaSession.setActionHandler("previoustrack", function () { if (PLAYER.i > 0) playTrack(PLAYER.q, PLAYER.i - 1); }); } catch (e) {}
    }
  }
  function markTracks() {
    var playing = PLAYER.audio && !PLAYER.audio.paused;
    app.querySelectorAll(".track").forEach(function (el) {
      var on = el.getAttribute("data-q") === PLAYER.q && +el.getAttribute("data-i") === PLAYER.i;
      el.classList.toggle("on", on); el.classList.toggle("playing", on && playing);
    });
  }

  /* videos: tap to play with sound; the one in the middle of the screen plays by itself, silently */
  var AUTO = { el: null, io: null };
  function frameHTML(src) {
    return '<iframe src="' + esc(src) + '" allow="' + ((window.AlyxMedia || {}).ALLOW || "autoplay; fullscreen") + '" allowfullscreen frameborder="0" title="Video"></iframe>';
  }
  function startVideo(el, muted) {
    if (el.getAttribute("data-live") === (muted ? "auto" : "user")) return;
    stopVideoIn(el);
    var file = el.getAttribute("data-file"), layer = document.createElement("div");
    layer.className = "m-live";
    if (file) layer.innerHTML = '<video src="' + esc(file) + '" playsinline ' + (muted ? "muted loop autoplay" : "controls autoplay") + "></video>";
    else layer.innerHTML = frameHTML(muted ? el.getAttribute("data-auto") : el.getAttribute("data-src"));
    el.appendChild(layer);
    el.setAttribute("data-live", muted ? "auto" : "user");
    if (!muted && PLAYER.audio && !PLAYER.audio.paused) PLAYER.audio.pause();
  }
  function stopVideoIn(el) { var l = el.querySelector(".m-live"); if (l) l.remove(); el.removeAttribute("data-live"); }
  function stopAutoVideo() { if (AUTO.el && AUTO.el.getAttribute("data-live") === "auto") stopVideoIn(AUTO.el); AUTO.el = null; }
  function wireMedia() {
    if (AUTO.io) AUTO.io.disconnect();
    AUTO.el = null;
    var els = app.querySelectorAll(".mplay[data-auto]");
    if (!els.length || !("IntersectionObserver" in window)) return;
    AUTO.io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        var el = en.target;
        if (el.getAttribute("data-live") === "user") return;
        if (en.intersectionRatio >= 0.7) {
          if (PLAYER.audio && !PLAYER.audio.paused) return; // a song is playing: don't start videos
          if (AUTO.el && AUTO.el !== el) stopAutoVideo();
          AUTO.el = el; startVideo(el, true);
        } else if (en.intersectionRatio < 0.3 && AUTO.el === el) stopAutoVideo();
      });
    }, { threshold: [0, 0.3, 0.7, 1] });
    els.forEach(function (el) { AUTO.io.observe(el); });
  }

  /* ---------- lightbox ---------- */
  var LB = { items: [], i: 0 };
  function openLightbox(items, i) {
    LB.items = items; LB.i = i || 0;
    var box = document.getElementById("lightbox");
    if (!box) {
      box = document.createElement("div");
      box.id = "lightbox";
      box.className = "lightbox";
      box.setAttribute("role", "dialog");
      box.setAttribute("aria-modal", "true");
      document.body.appendChild(box);
      box.addEventListener("click", function (e) {
        var t = e.target.closest("[data-lb]");
        if (t) { e.preventDefault(); var k = t.getAttribute("data-lb"); if (k === "close") closeLightbox(); else stepLightbox(k === "next" ? 1 : -1); return; }
        if (e.target === box) closeLightbox();
      });
      document.addEventListener("keydown", function (e) {
        if (!document.getElementById("lightbox") || box.hidden) return;
        if (e.key === "Escape") closeLightbox();
        if (e.key === "ArrowRight") stepLightbox(1);
        if (e.key === "ArrowLeft") stepLightbox(-1);
      });
    }
    box.hidden = false;
    document.documentElement.classList.add("lb-open");
    drawLightbox();
  }
  function stepLightbox(d) { LB.i = (LB.i + d + LB.items.length) % LB.items.length; drawLightbox(); }
  function closeLightbox() { var b = document.getElementById("lightbox"); if (b) b.hidden = true; document.documentElement.classList.remove("lb-open"); }
  function drawLightbox() {
    var it = LB.items[LB.i] || {}, box = document.getElementById("lightbox");
    var dls = (it.downloads || []).filter(function (x) { return x.url; }).map(function (x) {
      return '<a class="pill light" href="' + esc(asset(x.url)) + '" download>' + esc(x.label) + "</a>";
    }).join("");
    box.innerHTML =
      '<button type="button" class="lb-close" data-lb="close" aria-label="Close">×</button>' +
      (LB.items.length > 1 ? '<button type="button" class="lb-nav prev" data-lb="prev" aria-label="Previous">‹</button><button type="button" class="lb-nav next" data-lb="next" aria-label="Next">›</button>' : "") +
      '<figure class="lb-fig">' + (it.src ? '<img src="' + esc(asset(it.src)) + '" alt="' + esc(it.title || "") + '">' : '<span class="blank lb-blank"></span>') +
        '<figcaption>' +
          (it.title ? '<span class="lb-title">' + esc(it.title) + "</span>" : "") +
          (it.text ? '<span class="lb-text">' + esc(it.text) + "</span>" : "") +
          (LB.items.length > 1 ? '<span class="lb-count">' + (LB.i + 1) + " / " + LB.items.length + "</span>" : "") +
          (dls ? '<span class="lb-dl">' + dls + "</span>" : "") +
          (it.link ? '<span class="lb-dl">' + a(it.link, "Open ↗", "pill light") + "</span>" : "") +
          (it.src && !/^(https?:|blob:|data:)/.test(it.src) ? savedLine("", it.src, true) : "") +
        "</figcaption></figure>";
    savedNow();
  }

  /* ---------- pages ---------- */
  var TILE_LIMIT = 4;
  // on each item's own page, for you: is this one saved in the cloud, and when? (filled in by editor.js)
  function savedLine(file, pic, inline) {
    if (!EDIT) return "";
    var tag = inline ? "span" : "p";
    return "<" + tag + ' class="saved-line" data-saved-file="' + esc(file || "") + '" data-saved-asset="' + esc(pic || "") + '"></' + tag + ">";
  }
  function savedNow() { if (window.AlyxEditor && window.AlyxEditor.savedLines) window.AlyxEditor.savedLines(); }
  var BLOCK = {
    updates: function (b, s, i) {
      var by = activity(), days = Object.keys(by).sort();
      // any month, past or future, one step at a time (empty months are fine)
      var month = /^\d{4}-\d{2}$/.test(STATE.uMonth || "") ? STATE.uMonth : today().slice(0, 7);
      var inMonth = days.filter(function (d) { return d.slice(0, 7) === month; });
      var sel = STATE.uDay && STATE.uDay.slice(0, 7) === month ? STATE.uDay : "";   // nothing opens until you pick a day
      var parts = month.split("-"), y = +parts[0], m = +parts[1];
      var lead = (new Date(y, m - 1, 1).getDay() + 6) % 7, n = new Date(y, m, 0).getDate(), cells = "";
      for (var k = 0; k < lead; k++) cells += '<span class="u-cell empty" aria-hidden="true"></span>';
      var used = {};
      for (var d = 1; d <= n; d++) {
        var key = month + "-" + pad(d), ups = by[key] || [];
        var secs = []; ups.forEach(function (u) { if (secs.indexOf(u.key) < 0) secs.push(u.key); used[u.key] = 1; });
        // for you: your private notes' little pictures (🩸, 🥩, 🤧…) sit on the day too
        var jm = EDIT && window.AlyxJournal ? window.AlyxJournal.marks(key) + (window.AlyxAgent ? window.AlyxAgent.marks(key) : "") : "";
        var hol = holidays(y)[key] || "", marked = ups.length || jm;
        var cls = "u-cell" + (ups.length ? " has" : "") + (marked ? " marked" : "") + (hol ? " hol" : "") + (key === sel ? " sel" : "") + (key === today() ? " today" : "");
        var num = '<span class="u-num">' + (marked ? DAY_RING : "") + d + "</span>" + (hol ? '<span class="u-hol">' + esc(hol) + "</span>" : "");
        var tip = fmtDay(key) + (hol ? " · " + hol : "") + (secs.length ? ": " + secs.map(title).join(", ") : "");
        cells += ups.length || jm || EDIT
          ? '<button type="button" class="' + cls + '" data-act="u-day" data-day="' + key + '" title="' + esc(tip) + '" aria-label="' + esc(tip) + '">' + num + "</button>"
          : '<span class="' + cls + '" title="' + esc(tip) + '">' + num + "</span>";
      }
      var legend = Object.keys(used).map(function (x) { return '<span><b class="u-mark">' + esc(mark(x)) + "</b> " + esc(title(x)) + "</span>"; }).join("");
      var list = sel ? (by[sel] || []).map(function (u) {
        return '<li><a href="' + esc(u.url) + '"><span class="u-sec">' + esc(title(u.key)) + '</span><span class="u-what">' + esc(u.what) + "</span></a></li>";
      }).join("") : "";
      return '<section class="block updates">' + blockHead(b.title || "Updates", null, null, bt(b, i)) +
        '<div class="u-wrap"><div class="u-cal-col desk-cal" data-scene="calendar"><svg class="desk-stand" aria-hidden="true"></svg><div class="desk-sheet">' + DESK_RINGS + '<i class="dc tl"></i><i class="dc tr"></i><i class="dc bl"></i><i class="dc br"></i><div class="dc-page"><div class="cal-head">' +
          '<button type="button" class="cal-arrow" data-act="u-month" data-dir="-1" aria-label="Previous month">‹</button>' +
          '<h3 class="cal-title">' + esc(fmtMonth(month)) + "</h3>" +
          '<button type="button" class="cal-arrow" data-act="u-month" data-dir="1" aria-label="Next month">›</button></div>' +
          '<div class="u-cal">' + ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map(function (w) { return '<span class="cal-wd">' + w + "</span>"; }).join("") + cells + "</div>" +
          "</div></div></div>" +
          '<div class="u-side bubble" data-scene="note">' + BUBBLE + '<div class="bubble-in">' +
          (EDIT ? '<div class="j-day ag-box"><div id="agent-notes"></div></div><div class="ag-row"><div id="agent-ask"></div></div>'
            : '<div class="u-day" aria-live="polite">' + (sel ? '<h3 class="day-head">' + esc(fmtDay(sel)) + '</h3><ul class="u-list">' + list + "</ul>"
              : '<p class="empty">' + (inMonth.length ? "Pick a day to see what was added." : "Nothing new this month yet.") + "</p>") + "</div>") +
          "</div></div>" +
        (EDIT && sel ? '<div class="u-day u-day-below" aria-live="polite"><h3 class="day-head">' + esc(fmtDay(sel)) + "</h3>" + (list ? '<ul class="u-list">' + list + "</ul>" : "") + '<div id="agent-day"></div></div>' : "") +
        "</div></section>";
    },
    hero: function (b, s, i) {
      var line = b.show_tagline !== false && (s.tagline || EDIT) ? '<p class="hero-line"' + ed("data/settings.json#tagline", s, "tagline", "A line under the logo (optional)") + ">" + esc(s.tagline || "") + "</p>" : "";
      if (b.show_logo === false && !line) return "";
      return '<section class="hero' + (b.show_logo === false ? " no-logo" : "") + '">' +
        (b.show_logo === false ? "" : '<img class="hero-logo" src="' + esc(asset(s.logo_large || "assets/img/logo.png")) + '" alt="' + esc(s.name) + '">') +
        line + "</section>";
    },
    index: function (b, s, i) {
      var items = sections().filter(function (x) { return x.in_menu !== false; }).map(function (x) {
        return '<li><a href="' + esc(href(x.key)) + '"><span class="ix-name">' + esc(x.title) +
          '</span><span class="ix-note">' + esc(x.short || "") + "</span></a></li>";
      }).join("");
      return '<section class="block">' + blockHead(b.title || (EDIT ? "" : ""), null, null, bt(b, i)) + '<ul class="index">' + items + "</ul></section>";
    },
    daily: function (b, s, i) {
      var ps = posts().slice(0, num(b.count, 6));
      if (!ps.length) return "";
      var cards = ps.map(function (p) {
        var img = list(p.images)[0] || (p.link && p.link.url ? mediaInfo({ url: p.link.url, meta: p.link.meta }).cover : "");
        return '<li><a class="mini-post" href="' + esc(href("daily", "p-" + p.id)) + '">' +
          (img ? '<span class="mini-pic">' + pic(img, "") + "</span>" : '<span class="mini-text">' + esc(cut(plain(p.text) || (p.audio ? "♪ Voice note" : p.link && p.link.title) || "", 90)) + "</span>") +
          '<span class="mini-date">' + esc(fmtDay(p.day)) + "</span></a></li>";
      }).join("");
      return '<section class="block">' + blockHead(b.title || title("daily"), href("daily"), "Calendar", bt(b, i)) + '<ul class="mini-posts">' + cards + "</ul></section>";
    },
    ongoing: function (b, s, i) {
      var ps = ((D.ongoing || {}).projects || []).slice(0, num(b.count, 3));
      if (!ps.length) return "";
      return '<section class="block">' + blockHead(b.title || title("ongoing"), href("ongoing"), "See all", bt(b, i)) +
        tiles(ps.map(projectTile), "books", 3) + "</section>";
    },
    visual: function (b, s, i) {
      var imgs = [];
      ((D.visual || {}).series || []).forEach(function (s) {
        list(s.images).forEach(function (im) { imgs.push({ title: im.title, image: im.image, url: href("visual", "s-" + s.id) }); });
      });
      imgs = imgs.slice(0, num(b.count, 4));
      if (!imgs.length) return "";
      return '<section class="block">' + blockHead(b.title || title("visual"), href("visual"), "See all", bt(b, i)) +
        tiles(imgs, shape("visual", "3 / 4"), 4) + "</section>";
    },
    design: function (b, s, i) {
      var its = ((D.design || {}).items || []).slice(0, num(b.count, 3));
      if (!its.length) return "";
      return '<section class="block">' + blockHead(b.title || title("design"), href("design"), "See all", bt(b, i)) +
        tiles(its.map(function (x) { return { title: x.title, note: fmtDay(x.date), image: list(x.images)[0], url: href("design", "d-" + x.id) }; }),
          shape("design", "4 / 5"), 4) + "</section>";
    },
    store: function (b, s, i) {
      var its = ((D.store || {}).items || []).slice(0, num(b.count, 4));
      if (!its.length) return "";
      return '<section class="block">' + blockHead(b.title || title("store"), href("store"), "See all", bt(b, i)) +
        tiles(its, shape("store", "4 / 5"), 4, storeAction) + "</section>";
    },
    books: function (b, s, i) {
      var its = ((D.books || {}).items || []).slice(0, num(b.count, 4));
      if (!its.length) return "";
      return '<section class="block">' + blockHead(b.title || title("books"), href("books"), "See all", bt(b, i)) +
        tiles(its, "books", 4, function (it) { return linkPills(it.links); }) + "</section>";
    },
    watch: function (b, s, i) {
      var its = mediaOn("watch").slice(0, num(b.count, 3));
      if (!its.length) return "";
      return '<section class="block">' + blockHead(b.title || title("watch"), href("watch"), "See all", bt(b, i)) + watchGrid(its, { label: false }) + "</section>";
    },
    listen: function (b, s, i) {
      var its = mediaOn("listen").slice(0, num(b.count, 4));
      if (!its.length) return "";
      return '<section class="block">' + blockHead(b.title || title("listen"), href("listen"), "See all", bt(b, i)) + listenList(its, "home-listen") + "</section>";
    },
    follow: function (b, s, i) {
      var ls = followLinks();
      if (!ls.length) return "";
      return '<section class="block">' + blockHead(b.title || title("follow"), href("follow"), "All", bt(b, i)) +
        '<p class="links big">' + ls.map(function (l) { return a(l.url, esc(l.label) + arrow(l.url), "pill"); }).join("") + "</p></section>";
    },
    text: function (b, s, i) {
      if (!b.title && !b.body && !EDIT) return "";
      return '<section class="block text-block' + (b.align === "center" ? " center" : "") + '">' +
        (b.title || EDIT ? '<h2 class="text-title"' + ed("data/settings.json#home_blocks[" + i + "].title", b, "title", "Title (optional)") + ">" + esc(b.title || "") + "</h2>" : "") +
        (b.body ? '<div class="prose"' + (EDIT ? ' data-act="block" data-i="' + i + '" title="Click to edit"' : "") + ">" + md(b.body) + "</div>"
          : EDIT ? '<p class="blk-hint" data-act="block" data-i="' + i + '">Click to write…</p>' : "") + "</section>";
    },
    image: function (b, s, i) {
      if (!b.image) return EDIT ? '<section class="block"><p class="blk-hint" data-act="block" data-i="' + i + '">Click to add a picture</p></section>' : "";
      var img = '<img src="' + esc(asset(b.image)) + '" alt="' + esc(b.caption || "") + '" loading="lazy">';
      return '<section class="block image-block ' + esc(b.size || "wide") + '"><figure>' +
        (b.url ? a(b.url, img, "image-link") : img) +
        (b.caption || EDIT ? "<figcaption" + ed("data/settings.json#home_blocks[" + i + "].caption", b, "caption", "Caption (optional)") + ">" + esc(b.caption || "") + "</figcaption>" : "") + "</figure></section>";
    },
    spacer: function (b, s, i) {
      var h = { small: 24, medium: 64, large: 128 }[b.size || "medium"] || 64;
      return '<div class="spacer" style="height:' + h + 'px" aria-hidden="true"></div>';
    }
  };
  function bt(b, i) { return ed("data/settings.json#home_blocks[" + i + "].title", b, "title", "Title"); }
  function blockHead(t, moreHref, moreLabel, attrs) {
    if (!t && !moreHref && !attrs) return "";
    return '<div class="block-head"><h2 class="block-title"' + (attrs || "") + ">" + esc(t || "") + "</h2>" +
      (moreHref ? '<a class="more" href="' + esc(moreHref) + '">' + esc(moreLabel) + "</a>" : "") + "</div>";
  }
  /* ---------- what was updated on which day (home calendar) ---------- */
  function activity() {
    var by = {};
    var add = function (day, key, what, url) { day = String(day || "").slice(0, 10); if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return; (by[day] = by[day] || []).push({ key: key, what: what, url: url }); };
    posts().forEach(function (p) { add(p.day, "daily", cut(plain(p.text) || (p.link && p.link.title) || (list(p.images).length ? "Photos" : p.audio ? "Voice note" : "Post"), 70), href("daily", "p-" + p.id)); });
    var projects = {}; ((D.ongoing || {}).projects || []).forEach(function (p) { projects[p.id] = p; });
    // several entries in one collection on the same day: one line, "6 new"
    var perDay = {};
    ((D.ongoing || {}).recent || []).forEach(function (e) {
      var pr = projects[e.project]; if (!pr) return;
      var k = String(e.date || "").slice(0, 10) + "|" + e.project;
      (perDay[k] = perDay[k] || { day: e.date, pr: pr, list: [] }).list.push(e);
    });
    Object.keys(perDay).forEach(function (k) {
      var g = perDay[k], e = g.list[0];
      add(g.day, "ongoing", g.pr.title + " · " + (g.list.length > 1 ? g.list.length + " new" : e.title || "No. " + (e.number || "")),
        href("ongoing", g.list.length > 1 ? g.pr.id : g.pr.id + "/" + e.id));
    });
    mediaItems().forEach(function (m) { var i = mediaInfo(m); add(m.date, i.shelf, i.title || i.platform || "New", href(i.shelf, "m-" + m.id)); });
    ((D.design || {}).items || []).forEach(function (x) { add(x.date, "design", x.title, href("design", "d-" + x.id)); });
    ((D.visual || {}).series || []).forEach(function (x) { add(x.date, "visual", x.title, href("visual", "s-" + x.id)); });
    return by;
  }
  function mark(key) { var t = title(key) || key; return t.charAt(0).toUpperCase(); }

  var BLOCK_NAMES = { updates: "Updates calendar", hero: "Logo + line", index: "List of sections", daily: "Latest daily", ongoing: "Ongoing", watch: "Watch", listen: "Listen",
    visual: "Visual", design: "Design", store: "Store", books: "Books", follow: "Links to everywhere", text: "Text", image: "Picture", spacer: "Space" };
  function projectTile(p) {
    var meta = p.count + (p.count === 1 ? " entry" : " entries") + (p.updated ? " · " + fmtDay(p.updated) : "");
    return { pid: p.id, title: p.title, note: meta, image: p.cover, url: href("ongoing", p.id), badge: p.hidden ? "Hidden" : p.status === "finished" ? "Finished" : "" };
  }
  function storeAction(it) {
    var st = (it.status || "available").toLowerCase();
    var price = it.price ? '<span class="price">' + esc(it.price) + "</span>" : "";
    if (st === "sold out") return '<p class="buy">' + price + '<span class="state">Sold out</span></p>';
    if (st === "soon") return '<p class="buy">' + price + '<span class="state">Coming soon</span></p>';
    return '<p class="buy">' + price + (it.url ? a(it.url, (it.category === "Picks" ? "View" : "Buy") + arrow(it.url), "buy-btn") : '<span class="state">Available</span>') + "</p>";
  }

  /* ---------- Video: the phone, the TV and the home cinema ---------- */
  var ROOM_NAME = { phone: "Short videos", tv: "Videos", ipad: "Videos", laptop: "Videos", cinema: "Long videos", stage: "Music", mic: "Podcasts & conversations", table: "Conversations" };
  function audioRoomOf(i) {
    var r = (i.item || {}).room;
    if (r === "stage" || r === "mic") return r;
    if (r === "table") return "mic";
    return i.category === "Music" ? "stage" : "mic";
  }
  // the little round + on a drawing (only for you): add a file or paste a link, and it lands right there
  function roomPlus(shelf, k) {
    return EDIT ? '<button type="button" class="room-plus" data-act="new" data-kind="media" data-shelf="' + shelf + '" data-room="' + k + '" aria-label="Add to ' + ROOM_NAME[k] + '">+</button>' : "";
  }
  function roomOf(i) {
    var r = (i.item || {}).room;
    if (r === "phone" || r === "tv" || r === "cinema" || r === "ipad" || r === "laptop") return r;
    return i.type === "short" ? "phone" : "tv";
  }
  // the gift shop's awning, and my books' covers shrunk onto the bookcase's top shelves
  var SHOP_AWNING = '<svg class="shop-awning" viewBox="0 0 900 70" preserveAspectRatio="none" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round">' +
    (function () { var o = "", w = 900 / 12; for (var n = 0; n < 12; n++) { var x = n * w; o += '<path d="M' + x + " 6 H" + (x + w) + " V44 Q" + (x + w / 2) + " 66 " + x + ' 44 Z"' + (n % 2 ? ' fill="var(--paper)"' : ' fill="var(--paper)"') + "/>"; } return o; })() + "</g></svg>";
  function shopCovers(books) {
    var pics = books.filter(function (b) { return b.image; }).slice(0, 4);
    return pics.length ? '<span class="shop-covers">' + pics.map(function (b) { return '<img src="' + esc(asset(b.image)) + '" alt="" loading="lazy">'; }).join("") + "</span>" : "";
  }
  // the screen's own little signs: a phone feed has its heart, comment and share down the side; a TV its play bar
  var UI_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">';
  var SCR_UI = {
    phone: '<span class="scr-ui scr-feed">' + UI_ICON + '<path d="M12 20 C4 14 3 9 6.5 6.5 C9 5 11 6 12 8 C13 6 15 5 17.5 6.5 C21 9 20 14 12 20 Z"/></g></svg>' +
      UI_ICON + '<path d="M5 6 H19 Q20 6 20 7 V15 Q20 16 19 16 H10 L6 19 V16 H5 Q4 16 4 15 V7 Q4 6 5 6 Z"/></g></svg>' + UI_ICON + '<path d="M14 5 L20 11 L14 17 M20 11 H10 Q5 11 5 17"/></g></svg></span>',
    tv: '<span class="scr-ui scr-bar"><span class="scr-play"></span><span class="scr-line"><span></span></span></span>',
    cinema: ""
  };
  function screenThumbs(k, list) {
    var pics = list.filter(function (i) { return i.cover; }).slice(0, k === "tv" ? 4 : 1);
    var ui = SCR_UI[k] || "";
    if (!pics.length) return '<span class="scr-empty"></span>' + ui;
    return '<span class="scr-thumbs n' + pics.length + '">' + pics.map(function (i) { return '<img src="' + esc(asset(i.cover)) + '" alt="" loading="lazy">'; }).join("") + "</span>" + ui;
  }
  // hand-drawn line pictures (a slight wobble on the lines), with the screen left open for the pictures or the player
  function device(k, inner) {
    // pencil lines: each drawing is drawn twice with a slightly different wobble, the second pass fainter — like a sketch
    var wob = "\u0001", g = "\u0002";
    var V = function (body) { return '<svg viewBox="0 0 300 300" aria-hidden="true">' + wob + g + body + "</g></svg>"; };
    var NEW = {
      // Video — the same square for all three, standing on the same floor line
      phone: V('<rect x="92" y="34" width="116" height="248" rx="24"/><rect x="102" y="58" width="96" height="170.7" rx="6"/>' +
        '<rect x="134" y="43" width="32" height="7" rx="3.5"/><path d="M136 262 h28"/>'),
      tv: V('<path d="M150 72 L118 34 M150 72 L184 38"/><circle cx="116" cy="31" r="4"/><circle cx="186" cy="35" r="4"/>' +
        '<rect x="20" y="72" width="260" height="170" rx="18"/><rect x="32" y="84" width="236" height="132.75" rx="6"/><circle cx="262" cy="230" r="2.5"/>' +
        '<path d="M100 242 L86 286 M200 242 L214 286"/>'),
      // the hall for long films: an old theatre's arch and curtains drawn back, a big screen on the stage, footlights,
      // boxes at the sides, row upon curved row of seats
      cinema: '<svg viewBox="0 0 1000 640" aria-hidden="true">' + wob + g +
        '<path d="M90 498 V150 Q90 34 500 26 Q910 34 910 150 V498"/><path d="M138 470 V168 Q138 78 500 70 Q862 78 862 168 V470" stroke-width=".9"/><circle cx="500" cy="44" r="9"/>' +
        '<path d="M150 108 Q230 150 310 110 Q390 150 470 110 Q500 124 530 110 Q610 150 690 110 Q770 150 850 108" stroke-width=".9"/>' +
        '<path d="M150 108 Q174 300 152 468 Q196 470 212 444 Q192 300 228 116" fill="var(--paper)"/><path d="M850 108 Q826 300 848 468 Q804 470 788 444 Q808 300 772 116" fill="var(--paper)"/>' +
        '<rect x="250" y="140" width="500" height="281" rx="4"/>' +
        '<path d="M120 470 Q500 522 880 470"/>' + [180, 290, 400, 500, 600, 710, 820].map(function (x) { var y = 470 + 52 * (1 - Math.pow((x - 500) / 380, 2)) * 0.95; return '<circle cx="' + x + '" cy="' + y.toFixed(0) + '" r="3"/>'; }).join("") +
        '<path d="M14 230 H78 V300 Q46 316 14 300 Z" fill="var(--paper)"/><path d="M14 254 H78" stroke-width=".8"/><path d="M986 230 H922 V300 Q954 316 986 300 Z" fill="var(--paper)"/><path d="M922 254 H986" stroke-width=".8"/>' +
        '<path d="M70 515 V505 Q70 497 82 497 Q95 497 95 505 V515"/><path d="M104 521 V511 Q104 503 116 503 Q129 503 129 511 V521"/><path d="M138 527 V517 Q138 509 150 509 Q163 509 163 517 V527"/><path d="M172 532 V522 Q172 514 184 514 Q197 514 197 522 V532"/><path d="M206 536 V527 Q206 518 218 518 Q231 518 231 527 V536"/><path d="M240 541 V531 Q240 523 252 523 Q265 523 265 531 V541"/><path d="M274 544 V534 Q274 526 286 526 Q299 526 299 534 V544"/><path d="M308 547 V537 Q308 529 320 529 Q333 529 333 537 V547"/><path d="M342 550 V540 Q342 532 354 532 Q367 532 367 540 V550"/><path d="M376 552 V542 Q376 534 388 534 Q401 534 401 542 V552"/><path d="M410 554 V544 Q410 536 422 536 Q435 536 435 544 V554"/><path d="M444 555 V545 Q444 537 456 537 Q469 537 469 545 V555"/><path d="M478 555 V545 Q478 537 490 537 Q503 537 503 545 V555"/><path d="M512 555 V546 Q512 537 524 537 Q537 537 537 546 V555"/><path d="M546 555 V545 Q546 537 558 537 Q571 537 571 545 V555"/><path d="M580 554 V544 Q580 536 592 536 Q605 536 605 544 V554"/><path d="M614 553 V543 Q614 535 626 535 Q639 535 639 543 V553"/><path d="M648 551 V541 Q648 533 660 533 Q673 533 673 541 V551"/><path d="M682 548 V538 Q682 530 694 530 Q707 530 707 538 V548"/><path d="M716 545 V535 Q716 527 728 527 Q741 527 741 535 V545"/><path d="M750 542 V532 Q750 524 762 524 Q775 524 775 532 V542"/><path d="M784 538 V528 Q784 520 796 520 Q809 520 809 528 V538"/><path d="M818 533 V523 Q818 515 830 515 Q843 515 843 523 V533"/><path d="M852 528 V518 Q852 510 864 510 Q877 510 877 518 V528"/><path d="M886 523 V513 Q886 505 898 505 Q911 505 911 513 V523"/><path d="M920 517 V507 Q920 499 932 499 Q945 499 945 507 V517"/><path d="M76 552 V541 Q76 532 90 532 Q104 532 104 541 V552"/><path d="M114 559 V548 Q114 539 128 539 Q142 539 142 548 V559"/><path d="M152 565 V554 Q152 545 166 545 Q180 545 180 554 V565"/><path d="M190 570 V559 Q190 550 204 550 Q218 550 218 559 V570"/><path d="M228 575 V564 Q228 555 242 555 Q256 555 256 564 V575"/><path d="M266 579 V568 Q266 559 280 559 Q294 559 294 568 V579"/><path d="M304 583 V572 Q304 563 318 563 Q332 563 332 572 V583"/><path d="M342 586 V575 Q342 566 356 566 Q370 566 370 575 V586"/><path d="M380 588 V577 Q380 568 394 568 Q408 568 408 577 V588"/><path d="M418 590 V579 Q418 570 432 570 Q446 570 446 579 V590"/><path d="M456 591 V580 Q456 571 470 571 Q484 571 484 580 V591"/><path d="M494 591 V580 Q494 571 508 571 Q522 571 522 580 V591"/><path d="M532 591 V580 Q532 571 546 571 Q560 571 560 580 V591"/><path d="M570 590 V579 Q570 570 584 570 Q598 570 598 579 V590"/><path d="M608 589 V578 Q608 569 622 569 Q636 569 636 578 V589"/><path d="M646 587 V576 Q646 567 660 567 Q674 567 674 576 V587"/><path d="M684 584 V573 Q684 564 698 564 Q712 564 712 573 V584"/><path d="M722 581 V570 Q722 561 736 561 Q750 561 750 570 V581"/><path d="M760 577 V566 Q760 557 774 557 Q788 557 788 566 V577"/><path d="M798 572 V561 Q798 552 812 552 Q826 552 826 561 V572"/><path d="M836 567 V556 Q836 547 850 547 Q864 547 864 556 V567"/><path d="M874 561 V550 Q874 541 888 541 Q902 541 902 550 V561"/><path d="M912 554 V543 Q912 534 926 534 Q940 534 940 543 V554"/><path d="M82 591 V579 Q82 569 97 569 Q113 569 113 579 V591"/><path d="M124 598 V586 Q124 576 139 576 Q155 576 155 586 V598"/><path d="M166 605 V593 Q166 583 181 583 Q197 583 197 593 V605"/><path d="M208 611 V599 Q208 589 223 589 Q239 589 239 599 V611"/><path d="M250 616 V604 Q250 594 265 594 Q281 594 281 604 V616"/><path d="M292 620 V608 Q292 598 307 598 Q323 598 323 608 V620"/><path d="M334 623 V611 Q334 601 349 601 Q365 601 365 611 V623"/><path d="M376 626 V614 Q376 604 391 604 Q407 604 407 614 V626"/><path d="M418 628 V616 Q418 606 433 606 Q449 606 449 616 V628"/><path d="M460 629 V617 Q460 607 475 607 Q491 607 491 617 V629"/><path d="M502 629 V617 Q502 607 517 607 Q533 607 533 617 V629"/><path d="M544 629 V617 Q544 607 559 607 Q575 607 575 617 V629"/><path d="M586 628 V616 Q586 606 601 606 Q617 606 617 616 V628"/><path d="M628 626 V614 Q628 604 643 604 Q659 604 659 614 V626"/><path d="M670 623 V611 Q670 601 685 601 Q701 601 701 611 V623"/><path d="M712 620 V608 Q712 598 727 598 Q743 598 743 608 V620"/><path d="M754 615 V603 Q754 593 769 593 Q785 593 785 603 V615"/><path d="M796 610 V598 Q796 588 811 588 Q827 588 827 598 V610"/><path d="M838 604 V592 Q838 582 853 582 Q869 582 869 592 V604"/><path d="M880 598 V586 Q880 576 895 576 Q911 576 911 586 V598"/><path d="M922 590 V578 Q922 568 937 568 Q953 568 953 578 V590"/>' +
        "</g></svg>",
      // music: the click-wheel player with its big play button in the middle; around it, apart from each other, the
      // streaming app's note, big over-ear headphones, the little earbud case, wired earbuds; notes rise when you point
      stage: V(
        // the click-wheel player: its play button lights and the song's progress runs along the screen
        '<a href="#au-ipod" class="au-link"><g data-obj="ipod" class="au-dev"><rect class="hit" x="112" y="92" width="80" height="138" fill="transparent" stroke="none"/><rect x="112" y="92" width="80" height="138" rx="14" fill="var(--paper)"/><rect x="122" y="102" width="60" height="42" rx="5"/><path d="M130 126 h44" stroke-width=".7"/>' +
          '<g class="fx-prog"><path d="M130 134 h44" stroke-width="1.6"/></g>' +
          '<circle cx="152" cy="190" r="29"/><g class="fx-glow"><circle cx="152" cy="190" r="11"/><path d="M148 184 V196 L158 190 Z" fill="currentColor"/></g></g>' +
        // the streaming app's icon hops up
        '</a><a href="#au-app" class="au-link"><g data-obj="app" class="au-dev"><rect class="hit" x="22" y="22" width="58" height="58" fill="transparent" stroke="none"/><rect x="22" y="22" width="58" height="58" rx="16" fill="var(--paper)"/><path d="M44 66 V38 L66 33 V60"/><ellipse cx="39" cy="67" rx="5" ry="4" fill="currentColor"/><ellipse cx="61" cy="61" rx="5" ry="4" fill="currentColor"/></g>' +
        // over-ear headphones: the little light on the cup turns green
        '</a><a href="#au-headphones" class="au-link"><g data-obj="headphones" class="au-dev"><rect class="hit" x="194" y="18" width="100" height="82" fill="transparent" stroke="none"/><path d="M206 70 Q206 20 244 20 Q282 20 282 70"/><rect x="196" y="62" width="20" height="36" rx="9" fill="var(--paper)"/><rect x="272" y="62" width="20" height="36" rx="9" fill="var(--paper)"/>' +
          '<g class="fx-led"><circle cx="282" cy="90" r="2.2" fill="var(--paper)"/></g></g>' +
        // the earbud case: its lid lifts and the charge light turns green
        '</a><a href="#au-case" class="au-link"><g data-obj="case" class="au-dev"><rect class="hit" x="20" y="196" width="60" height="50" fill="transparent" stroke="none"/><path d="M22 216 V236 Q22 244 40 244 H60 Q78 244 78 236 V216 Z" fill="var(--paper)"/><g class="fx-lid"><path d="M22 214 V210 Q22 200 40 200 H60 Q78 200 78 210 V214 Z" fill="var(--paper)"/></g>' +
          '<g class="fx-led"><circle cx="50" cy="230" r="2.2" fill="var(--paper)"/></g></g>' +
        // wired earbuds: a little sound comes out of them
        '</a><a href="#au-earbuds" class="au-link"><g data-obj="earbuds" class="au-dev"><rect class="hit" x="188" y="226" width="106" height="56" fill="transparent" stroke="none"/><path d="M192 236 Q236 232 236 252 Q236 270 254 270"/><path d="M236 252 Q250 240 266 244"/><circle cx="272" cy="240" r="7"/><circle cx="262" cy="272" r="7"/>' +
          '<g class="fx-waves"><path d="M283 234 q6 6 0 12 M289 229 q11 11 0 22" stroke-width=".8"/></g></g>' +
        '</a>' +
        '<g class="au-notes"><path d="M222 150 V128 L244 123 V145"/><ellipse cx="218" cy="151" rx="5" ry="4" fill="currentColor"/><ellipse cx="240" cy="146" rx="5" ry="4" fill="currentColor"/><path d="M76 132 V112"/><ellipse cx="72" cy="133" rx="5" ry="4" fill="currentColor"/></g>'),
      // podcasts: the podcast sign with its rings, a microphone, a car radio — and, tucked in the corner, a tiny clip-on mic
      mic: V(
        '<a href="#au-sign" class="au-link"><g data-obj="sign" class="au-dev" transform="translate(0 -17)"><rect class="hit" x="90" y="32" width="120" height="120" fill="transparent" stroke="none"/><rect x="92" y="34" width="116" height="116" rx="30" fill="var(--paper)"/><circle cx="150" cy="80" r="14"/><path d="M150 94 V126"/>' +
          '<g class="au-rings"><path d="M126 102 Q114 80 126 58 M174 102 Q186 80 174 58 M112 114 Q92 80 112 46 M188 114 Q208 80 188 46" stroke-width=".9"/></g></g>' +
        // the microphone: its light turns on and its voice comes out — "test, test"
        '</a><a href="#au-mic" class="au-link"><g data-obj="mic" class="au-dev" transform="translate(0 -17)"><rect class="hit" x="22" y="188" width="84" height="100" fill="transparent" stroke="none"/><rect x="34" y="190" width="34" height="62" rx="17" fill="var(--paper)"/><path d="M40 210 h22 M40 226 h22" stroke-width=".8"/><path d="M26 240 Q28 270 51 270 Q74 270 76 240 M51 270 V286"/>' +
          '<g class="fx-led"><circle cx="51" cy="242" r="2.2" fill="var(--paper)"/></g><g class="fx-waves"><path d="M84 206 q8 9 0 18 M92 200 q14 15 0 30" stroke-width=".8"/></g></g>' +
        // the car radio: turn the knob and the station number runs
        '</a><a href="#au-radio" class="au-link"><g data-obj="radio" class="au-dev" transform="translate(0 -17)"><rect class="hit" x="110" y="208" width="164" height="68" fill="transparent" stroke="none"/><rect x="112" y="210" width="160" height="64" rx="12" fill="var(--paper)"/><rect x="124" y="222" width="72" height="22" rx="4" stroke-width=".9"/>' +
          '<g class="fx-dial"><path d="M134 233 h40" stroke-width=".7"/></g>' +
          '<g class="fx-fm"><text x="160" y="238" text-anchor="middle">88.1</text><text x="160" y="238" text-anchor="middle">95.5</text><text x="160" y="238" text-anchor="middle">101.7</text><text x="160" y="238" text-anchor="middle">104.3</text></g>' +
          '<circle cx="240" cy="242" r="16"/><g class="fx-knob"><path d="M240 242 l7 -7" stroke-width=".9"/></g><path d="M126 258 h10 M144 258 h10 M162 258 h10 M180 258 h10" stroke-width=".9"/></g>' +
        // the tiny clip-on wireless mic, a little surprise: its light blinks when you find it
        '</a><a href="#au-minimic" class="au-link"><g data-obj="minimic" class="au-dev" transform="translate(0 -17)"><rect class="hit" x="232" y="52" width="34" height="50" fill="transparent" stroke="none"/><rect x="236" y="62" width="26" height="36" rx="8" fill="var(--paper)"/><circle cx="249" cy="76" r="6" stroke-width=".8"/><path d="M246 76 h6 M249 73 v6" stroke-width=".5"/>' +
          '<path d="M242 62 V56 H256 V62" stroke-width=".8"/><g class="fx-led"><circle cx="249" cy="91" r="1.8" fill="var(--paper)"/></g></g></a>')

    };
    var svg = {
      bookcase: '<svg viewBox="0 0 260 280" aria-hidden="true">' + wob + g +
        '<path d="M14 276 V22 Q14 8 30 8 H230 Q246 8 246 22 V276" fill="var(--paper)"/>' +
        '<path d="M14 110 H246"/><path d="M14 196 H246"/><path d="M14 236 H246"/>' +
        [26, 46, 62, 84, 100].map(function (x, n) { var h = 26 + (n % 3) * 5; return '<rect x="' + x + '" y="' + (236 - h) + '" width="' + (n % 2 ? 12 : 16) + '" height="' + h + '" rx="2"' + (n === 2 ? ' fill="var(--paper)"' : "") + "/>"; }).join("") +
        '<path d="M124 236 l24 -30 l8 6 l-24 30"/><rect x="170" y="222" width="60" height="14" rx="3"/><rect x="176" y="210" width="50" height="12" rx="3"/>' +
        '<path d="M60 276 V256 M200 276 V256"/><circle cx="130" cy="256" r="3" fill="currentColor"/>' +
        '</g></svg>',
      gifts: '<svg viewBox="0 0 300 280" aria-hidden="true">' + wob + g +
        '<path d="M30 26 V150 M270 26 V150 M24 26 H276"/>' +
        '<path d="M70 26 v12 l-20 12 v40 h40 v-40 l-20 -12" fill="var(--paper)"/><path d="M58 50 h24" stroke-width="1"/>' +
        '<path d="M130 26 v10 M116 58 Q116 40 130 36 Q144 40 144 58 Z" fill="var(--paper)"/><path d="M110 58 H150"/>' +
        '<path d="M190 26 v16 M180 46 h24 l4 46 h-32 z" fill="var(--paper)"/><path d="M184 46 q8 -14 16 0"/>' +
        '<path d="M240 26 v20"/><circle cx="240" cy="54" r="8" fill="var(--paper)"/><path d="M236 52 h1 M243 52 h1 M236 57 q4 3 8 0" stroke-width="1.2"/>' +
        '<path d="M14 182 H286 L276 196 H24 Z" fill="var(--paper)"/><path d="M40 196 V276 M260 196 V276 M6 276 H294"/>' +
        '<rect x="40" y="150" width="34" height="32" rx="6" fill="var(--paper)"/><path d="M74 158 q12 0 10 10 q-2 8 -10 8"/>' +
        '<rect x="96" y="140" width="40" height="42" rx="3" fill="var(--paper)"/><path d="M102 150 l14 12 l14 -12" stroke-width="1.2"/>' +
        '<path d="M156 182 l6 -34 h30 l6 34 z" fill="var(--paper)"/><path d="M166 148 q11 -14 22 0"/>' +
        '<rect x="214" y="160" width="46" height="22" rx="4" fill="var(--paper)"/><path d="M237 160 v22 M214 171 h46"/><path d="M237 160 q-10 -12 -14 -2 q8 2 14 2 q6 0 14 -2 q-4 -10 -14 2"/></g></svg>',
      // a US curbside mailbox, door down and flag up: open, waiting for a letter
      // an American mailbox on its post, seen from the front corner: the arched door folded down, letters inside, flag up
      mailbox: '<svg viewBox="0 0 300 300" aria-hidden="true">' + wob + g +
        '<g data-obj="post"><path d="M112 214 V298 M136 214 V298"/><path d="M58 202 H196 V214 H58 Z" fill="var(--paper)"/></g>' +
        '<g data-obj="box"><path d="M40 202 V126 Q40 84 84 84 H206" fill="var(--paper)"/><path d="M40 202 H176"/><path d="M48 122 H172 M48 182 H172" stroke-width=".8"/>' +
          '<path d="M172 202 V130 Q172 82 218 82 Q264 82 264 130 V202 Z" fill="var(--paper)"/>' +
          '<g class="mb-inside"><path d="M182 202 V134 Q182 94 218 94 Q254 94 254 134 V202" stroke-width=".9"/>' +
            '<g transform="rotate(-8 218 170)"><rect x="192" y="150" width="52" height="30" rx="2" fill="var(--paper)"/><path d="M192 151 L218 168 L244 151" stroke-width=".8"/></g></g>' +
          '<g class="mb-shut"><path d="M176 200 V132 Q176 88 218 88 Q260 88 260 132 V200 Z" fill="var(--paper)"/><path d="M210 150 h16" stroke-width="1.4"/></g>' +
          '<g class="mb-open"><path d="M172 202 L158 262 Q156 272 166 272 H270 Q280 272 278 262 L264 202 Z" fill="var(--paper)"/><path d="M186 262 L194 218 H242 L250 262" stroke-width=".8"/></g>' +
          '<g class="mb-letter"><rect x="200" y="112" width="40" height="26" rx="2" fill="var(--paper)"/><path d="M200 113 L220 127 L240 113" stroke-width=".8"/></g></g>' +
        '<g data-obj="flag"><g class="mb-flag"><path d="M72 150 V54"/><path d="M72 56 H112 V78 H72" fill="var(--paper)"/></g><circle cx="72" cy="152" r="3.5"/></g></g></svg>',
      // a toy cordless phone like the one we grew up with: the handset docked on the left with its little aerial, a small
      // screen, round keys, a column of round buttons, a badge with our name
      phone2: '<svg viewBox="0 0 560 510" aria-hidden="true">' + wob + g +
        '<rect x="56" y="104" width="468" height="404" rx="56" fill="var(--paper)"/>' +
        '<path d="M506 150 V44 Q506 34 514 34 Q522 34 522 44 V156" fill="var(--paper)"/>' +
        '<g class="ph-handset"><path d="M100 150 V96 Q100 88 107 88 Q114 88 114 96 V146" fill="var(--paper)"/>' +
        '<rect x="80" y="140" width="130" height="346" rx="44" fill="var(--paper)"/><path d="M84 380 Q145 392 206 380" stroke-width=".9"/>' +
        '<path d="M128 178 h34 M124 190 h42 M128 202 h34" stroke-width=".8"/></g>' +
        '<g class="ph-keys">' + ["1", "2", "3", "4", "5", "6", "7", "8", "9", "*", "0", "#"].map(function (d, n) { var x = [272, 342, 412][n % 3], y = [236, 290, 344, 398][Math.floor(n / 3)];
          return '<g class="ph-k" data-d="' + d + '"><circle cx="' + x + '" cy="' + y + '" r="19" fill="var(--paper)"/><text x="' + x + '" y="' + (y + 6) + '" text-anchor="middle">' + d + "</text></g>"; }).join("") + "</g>" +
        '<g class="ph-lcd"><rect x="244" y="128" width="200" height="66" rx="12" fill="var(--paper)"/></g>' +
        '<circle cx="478" cy="236" r="17"/><circle cx="478" cy="290" r="17"/><circle cx="478" cy="344" r="17"/><circle cx="478" cy="404" r="15"/>' +
        '<path d="M232 106 V94 Q232 80 246 80 H442 Q456 80 456 94 V106" stroke-width=".9"/>' +
        '<ellipse cx="346" cy="474" rx="46" ry="15"/><path d="M332 474 q14 -10 28 0" stroke-width=".9"/><circle cx="420" cy="470" r="3"/></g></svg>',
      press: '<svg viewBox="0 0 220 280" aria-hidden="true">' + wob + g +
        '<rect x="10" y="20" width="200" height="190" rx="10" fill="var(--paper)"/>' +
        '<g transform="rotate(-4 60 74)"><rect x="26" y="36" width="72" height="84" rx="3" fill="var(--paper)"/><path d="M34 50 h56 M34 60 h40 M34 70 h50 M34 80 h30 M34 92 h52 M34 102 h44" stroke-width="1"/><circle cx="62" cy="36" r="4" fill="var(--paper)"/></g>' +
        '<g transform="rotate(3 152 70)"><rect x="118" y="34" width="76" height="62" rx="3" fill="var(--paper)"/><rect x="126" y="44" width="28" height="24" rx="2" fill="var(--paper)"/><path d="M160 46 h26 M160 56 h20 M160 66 h24 M126 78 h60 M126 86 h44" stroke-width="1"/><circle cx="156" cy="34" r="4" fill="var(--paper)"/></g>' +
        '<g transform="rotate(-2 110 160)"><rect x="56" y="130" width="110" height="62" rx="3" fill="var(--paper)"/><path d="M66 144 h90 M66 156 h70 M66 166 h84 M66 176 h50" stroke-width="1"/><circle cx="111" cy="130" r="4" fill="var(--paper)"/></g>' +
        '<path d="M30 210 V268 M190 210 V268 M6 270 H214"/><path d="M168 240 l18 -6 l2 10 l-18 6 z" fill="var(--paper)"/></g></svg>'
    }[k] || NEW[k];
    var head = svg.slice(0, svg.indexOf(wob)).replace("<svg ", '<svg class="doodle" '), body = svg.slice(svg.indexOf(g) + g.length, svg.length - "</g></svg>".length);
    svg = head + '<g fill="none" stroke="currentColor" stroke-width="1.15" stroke-linecap="round" stroke-linejoin="round">' + body + "</g></svg>";
    return '<span class="dev dev-' + k + '">' + svg + (inner == null ? "" : '<span class="scr">' + inner + "</span>") + "</span>";
  }

  /* ---------- the pen: every line, box and circle in a drawing (svg.doodle) is redrawn by hand (rough.js) — one clean,
     confident line with only a touch of a living hand, never ruler-stiff and never scratchy ---------- */
  function doodle(root) {
    if (!window.rough || !root) return;
    var gen = window.rough.generator(), NS = "http://www.w3.org/2000/svg", n = 0;
    Array.prototype.forEach.call(root.querySelectorAll("svg.doodle:not([data-done])"), function (svg) {
      svg.setAttribute("data-done", "1");
      var seed = 1 + (n++ * 37) % 900;
      Array.prototype.slice.call(svg.querySelectorAll("path, rect, circle, ellipse, line")).forEach(function (el, k) {
        if (el.classList && el.classList.contains("hit")) return;
        var sw = parseFloat(el.getAttribute("stroke-width") || (el.closest("[stroke-width]") || svg).getAttribute("stroke-width") || 1.2) || 1.2;
        var o = { roughness: 0.7, bowing: 1, strokeWidth: sw, stroke: "currentColor", seed: seed + k, disableMultiStroke: true, preserveVertices: true, curveFitting: 0.96 }, d;
        try {
          var t = el.tagName.toLowerCase(), A = function (x) { return parseFloat(el.getAttribute(x) || 0); };
          if (t === "rect") {
            var x = A("x"), y = A("y"), w = A("width"), h = A("height"), r = Math.min(A("rx"), w / 2, h / 2);
            d = r ? gen.path("M" + (x + r) + " " + y + " H" + (x + w - r) + " Q" + (x + w) + " " + y + " " + (x + w) + " " + (y + r) + " V" + (y + h - r) + " Q" + (x + w) + " " + (y + h) + " " + (x + w - r) + " " + (y + h) +
              " H" + (x + r) + " Q" + x + " " + (y + h) + " " + x + " " + (y + h - r) + " V" + (y + r) + " Q" + x + " " + y + " " + (x + r) + " " + y + " Z", o) : gen.rectangle(x, y, w, h, o);
          } else if (t === "circle") d = gen.ellipse(A("cx"), A("cy"), 2 * A("r"), 2 * A("r"), o);
          else if (t === "ellipse") d = gen.ellipse(A("cx"), A("cy"), 2 * A("rx"), 2 * A("ry"), o);
          else if (t === "line") d = gen.line(A("x1"), A("y1"), A("x2"), A("y2"), o);
          else d = gen.path(el.getAttribute("d"), o);
        } catch (e) { return; }
        var g = document.createElementNS(NS, "g");
        g.setAttribute("data-k", "e" + k);
        if (el.getAttribute("transform")) g.setAttribute("transform", el.getAttribute("transform"));
        var fill = el.getAttribute("fill");
        if (fill && fill !== "none") { var under = el.cloneNode(); under.removeAttribute("transform"); under.setAttribute("stroke", "none"); g.appendChild(under); }
        gen.toPaths(d).forEach(function (p) {
          var e2 = document.createElementNS(NS, "path"); e2.setAttribute("d", p.d); e2.setAttribute("fill", "none"); e2.setAttribute("stroke", "currentColor");
          e2.setAttribute("stroke-width", 1.6); e2.setAttribute("vector-effect", "non-scaling-stroke"); e2.setAttribute("stroke-linecap", "round"); e2.setAttribute("stroke-linejoin", "round"); g.appendChild(e2);
        });
        el.parentNode.replaceChild(g, el);
      });
      groupParts(svg);
    });
  }
  // the strokes that touch each other make one thing (an armchair, a TV, a table with what's on it): they are gathered
  // into one piece, so you can drag or hide the whole thing at once
  function OB(k, s) { return '<g data-obj="' + k + '">' + s + "</g>"; }
  function groupParts(svg) {
    var root = svg.querySelector(":scope > g"); if (!root) return;
    Array.prototype.forEach.call(root.querySelectorAll(":scope > g[data-obj], :scope > a > g[data-obj]"), function (o) { o.setAttribute("data-part", o.getAttribute("data-obj")); });
    var kids = Array.prototype.filter.call(root.children, function (x) { return x.tagName.toLowerCase() === "g" && x.hasAttribute("data-k"); });
    if (kids.length < 2) return;
    var bx = kids.map(function (k) { try { var b = k.getBBox(); return [b.x - 3, b.y - 3, b.x + b.width + 3, b.y + b.height + 3]; } catch (e) { return null; } });
    var par = kids.map(function (_, i) { return i; });
    var find = function (i) { while (par[i] !== i) { par[i] = par[par[i]]; i = par[i]; } return i; };
    for (var i = 0; i < kids.length; i++) for (var j = i + 1; j < kids.length; j++) {
      var A = bx[i], B = bx[j]; if (!A || !B) continue;
      if (A[0] < B[2] && B[0] < A[2] && A[1] < B[3] && B[1] < A[3]) { var x = find(i), y = find(j); if (x !== y) par[Math.max(x, y)] = Math.min(x, y); }
    }
    var groups = {};
    kids.forEach(function (k, i) { var r = find(i); (groups[r] = groups[r] || []).push(k); });
    Object.keys(groups).forEach(function (r) {
      var list = groups[r]; if (list.length < 2) { list[0].setAttribute("data-part", "p" + r); return; }
      var w = document.createElementNS("http://www.w3.org/2000/svg", "g"); w.setAttribute("data-part", "p" + r);
      root.insertBefore(w, list[0]); list.forEach(function (k) { w.appendChild(k); });
    });
  }
  window.AlyxDoodle = doodle;

  /* ---------- pins: anywhere in a picture you can pin a link — a web page, a thing to buy, anything. Double-click a
     picture to pin one (only you); visitors see the pin and tap it to open the link. Saved in data/spots.json ---------- */
  function drawSpots(root) {
    var list = ((D.spots || {}).items || []);
    var zones = Array.prototype.slice.call(root.querySelectorAll("[data-scene]")); var mainEl = document.getElementById("main"); if (mainEl && (root === mainEl || root.contains(mainEl) || mainEl.contains(root))) zones.push(mainEl);
    zones.forEach(function (sc) {
      var key = sc === mainEl ? "page" : sc.getAttribute("data-scene");
      Array.prototype.forEach.call(sc.querySelectorAll(":scope > .spot"), function (x) { x.remove(); });
      list.forEach(function (p, i) {
        if (p.page !== PAGE || p.scene !== key) return;
        var kind = p.kind || (p.url ? "link" : p.image ? "image" : "text"), words = p.text || p.title || "", inner;
        if (kind === "player" && p.url && window.AlyxMedia) { var info = window.AlyxMedia.parse(p.url) || {}; info.title = info.title || words; inner = player(info, { auto: false }); }
        else if (kind === "image" || (kind === "link" && p.image)) inner = p.image ? '<img src="' + esc(asset(p.image)) + '" alt="' + esc(words) + '">' + (words && kind === "link" ? '<span class="spot-t">' + esc(words) + "</span>" : "") : "";
        else inner = words ? '<span class="spot-w">' + esc(words).replace(/\n/g, "<br>") + "</span>" : (EDIT ? '<span class="spot-dot"></span>' : "");
        var el = document.createElement(kind === "link" && p.url && !EDIT ? "a" : "div");
        el.className = "spot spot-" + kind; el.style.left = p.x + "%"; el.style.top = p.y + "%";
        if (p.w) el.style.width = p.w + "%"; if (p.size) el.style.fontSize = p.size + "px";
        if (el.tagName === "A") { el.href = p.url; el.target = "_blank"; el.rel = "noopener"; }
        if (EDIT) el.setAttribute("data-edit-spec", JSON.stringify({ mode: "item", file: "spots", i: String(i) }));
        el.innerHTML = inner;
        if (sc === mainEl && getComputedStyle(mainEl).position === "static") mainEl.style.position = "relative";
        sc.appendChild(el);
      });
    });
  }
  // dragging a phone key (only you): it follows your finger; let go over any of the 12 places and it stays there
  var KD = null;
  app.addEventListener("pointerdown", function (e) {
    if (!EDIT) return; var k = e.target.closest && e.target.closest(".key[data-label]"); if (!k) return;
    KD = { k: k, x: e.clientX, y: e.clientY, moved: false };
  });
  window.addEventListener("pointermove", function (e) {
    if (!KD) return;
    var dx = e.clientX - KD.x, dy = e.clientY - KD.y;
    if (!KD.moved && Math.abs(dx) + Math.abs(dy) < 6) return;
    if (!KD.moved) { KD.moved = true; KD.k.classList.add("dragging"); try { KD.k.setPointerCapture(e.pointerId); } catch (er) {} }
    KD.k.style.transform = "translate(" + dx + "px," + dy + "px)";
  });
  window.addEventListener("pointerup", function (e) {
    if (!KD) return; var d = KD; KD = null;
    if (!d.moved) return;
    var pad = d.k.parentNode, r = pad.getBoundingClientRect();
    var c = Math.max(0, Math.min(2, Math.floor((e.clientX - r.left) / r.width * 3))), row = Math.max(0, Math.min(3, Math.floor((e.clientY - r.top) / r.height * 4)));
    var to = row * 3 + c, label = d.k.getAttribute("data-label");
    var slots = {};
    Array.prototype.forEach.call(pad.querySelectorAll(".key[data-label]"), function (k) { slots[k.getAttribute("data-label")] = (parseInt(k.style.gridRow, 10) - 1) * 3 + (parseInt(k.style.gridColumn, 10) - 1); });
    var from = slots[label];
    Object.keys(slots).forEach(function (l) { if (l !== label && slots[l] === to) slots[l] = from; });   // whoever was there swaps places
    slots[label] = to;
    d.k.addEventListener("click", function stop(ev) { ev.stopPropagation(); ev.preventDefault(); d.k.removeEventListener("click", stop, true); }, true);
    D.follow = D.follow || {}; D.follow.slots = slots; draw(true);
    withEditor(function () { window.AlyxEditor.saveKeyOrder(slots, editorCtx()); });
  });
  app.addEventListener("click", function (e) {
    if (STATE.arrange || e.metaKey || e.ctrlKey || e.shiftKey) return;
    var a = e.target.closest && e.target.closest(".lib-book > a, .lib-draft > a, .gs-item, .sc-book");
    if (!a || !a.href || a.target === "_blank" || a.classList.contains("opening")) return;
    // just let go after dragging it somewhere: it stays where you put it and doesn't open
    if (typeof CLK !== "undefined" && CLK.drag && Date.now() - CLK.drag < 500) { e.preventDefault(); e.stopPropagation(); return; }
    e.preventDefault(); a.classList.add("opening");
    setTimeout(function () { location.href = a.href; }, 420);
  }, true);
  // for you: one click opens (as for everyone); two clicks change. Double-click anything in a picture for a small menu;
  // double-click the menu or a page's words to rename them. Everything in a picture can be dragged where you like.
  var MENU_ICON_ALIAS = { "Move this, or make it bigger or smaller": "Make this bigger or smaller", "Move or resize the whole picture": "Move or resize" };
  var MENU_ICON = { "Make this bigger": '<circle cx="11" cy="11" r="6"/><path d="M15.5 15.5 L20 20 M8.5 11 H13.5 M11 8.5 V13.5"/>', "Make this smaller": '<circle cx="11" cy="11" r="6"/><path d="M15.5 15.5 L20 20 M8.5 11 H13.5"/>', "Open the workbench": '<path d="M5 4 H15 V20 H5 Z"/><path d="M8 8 H12 M8 11 H12"/><path d="M19 6 L20.5 7.5 L14 14 L12 14.5 L12.5 12.5 Z"/>',"Edit": "<path d=\"M4 20 L5 15 L15 5 L19 9 L9 19 Z M13 7 L17 11\"/>", "Add here": "<path d=\"M12 5 V19 M5 12 H19\"/>", "Hide this": "<path d=\"M3 10 Q12 18 21 10\"/><path d=\"M6.5 13.5 L5 16 M12 15.5 V18.5 M17.5 13.5 L19 16\"/>", "Add a link here": "<path d=\"M10 14 L14 10 M9 7 L11 5 Q14 2 17 5 L19 7 Q22 10 19 13 L17 15 M15 17 L13 19 Q10 22 7 19 L5 17 Q2 14 5 11 L7 9\"/>", "Hide the whole picture": "<rect x=\"4\" y=\"5\" width=\"16\" height=\"14\" rx=\"2\"/><path d=\"M4 20 L20 4\"/>", "Put this picture back as it was": "<path d=\"M5 12 A7 7 0 1 0 8 6 M8 2 V6 H4\"/>", "Delete": "<path d=\"M5 7 H19 M10 7 V5 H14 V7 M7 7 L8 20 H16 L17 7 M10.5 11 V16 M13.5 11 V16\"/>", "Show this again": "<path d=\"M3 12 Q12 4 21 12 Q12 20 3 12 Z\"/><circle cx=\"12\" cy=\"12\" r=\"3\"/>", "Move or resize": "<path d=\"M4 9 V4 H9 M15 4 H20 V9 M20 15 V20 H15 M9 20 H4 V15 M9 12 H15 M12 9 V15\"/>", "Put words, a link, a picture or a player here": "<path d=\"M12 5 V19 M5 12 H19\"/><path d=\"M4 4 H8 M4 4 V8 M20 20 H16 M20 20 V16\" stroke-width=\"1.2\"/>", "Make this bigger or smaller": "<path d=\"M14 4 H20 V10 M20 4 L13 11 M10 20 H4 V14 M4 20 L11 13\"/>", "Done": "<path d=\"M5 12 L10 17 L19 7\"/>", "Text, fonts and sizes": "<path d=\"M4 19 L9 6 L14 19 M6 14 H12 M15 19 V11 M13 11 H19 M17 11 V19\"/>", "Move up": "<path d=\"M12 19 V5 M6 11 L12 5 L18 11\"/>", "Move down": "<path d=\"M12 5 V19 M6 13 L12 19 L18 13\"/>", "Download": "<path d=\"M12 4 V15 M7 10 L12 15 L17 10 M5 20 H19\"/>", "More": "<circle cx=\"6\" cy=\"12\" r=\"1.5\"/><circle cx=\"12\" cy=\"12\" r=\"1.5\"/><circle cx=\"18\" cy=\"12\" r=\"1.5\"/>", "Undo": "<path d=\"M9 7 L4 12 L9 17 M4 12 H14 Q20 12 20 17\"/>", "Redo": "<path d=\"M15 7 L20 12 L15 17 M20 12 H10 Q4 12 4 17\"/>"};
  function ownerMenu(x, y, items) {
    var old = document.querySelector(".dbl-menu"); if (old) old.remove();
    var m = document.createElement("div"); m.className = "dbl-menu";
    m.style.left = Math.min(x, window.innerWidth - 44 * items.length - 20) + "px"; m.style.top = Math.min(y, window.innerHeight - 60) + "px";
    items.forEach(function (it) {
      var b = document.createElement("button"); b.type = "button"; b.title = it[0]; b.setAttribute("aria-label", it[0]);
      var icon = MENU_ICON[it[0]] || MENU_ICON[MENU_ICON_ALIAS[it[0]]] || MENU_ICON[/^\+|add|new/i.test(it[0]) ? "Add here" : /hid|show/i.test(it[0]) ? "Show this again" : /download|zip/i.test(it[0]) ? "Download" : /→|later|down/i.test(it[0]) ? "Move down" : /←|earlier|up/i.test(it[0]) ? "Move up" : /edit|setting|write|name|change/i.test(it[0]) ? "Edit" : "More"];
      b.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">' + icon + "</g></svg>";
      b.addEventListener("click", function () { m.remove(); it[1](); }); m.appendChild(b);
    });
    document.body.appendChild(m);
    setTimeout(function () { document.addEventListener("pointerdown", function off(ev) { if (!m.contains(ev.target)) { m.remove(); document.removeEventListener("pointerdown", off, true); } }, true); }, 0);
  }
  app.addEventListener("dblclick", function (e) {
    if (!EDIT) return;
    if (!e.target.closest || e.target.closest(".dbl-menu, .ed-sheet, input, textarea, [contenteditable]")) return;
    // a piece of writing: the menu's first button opens its workbench; the others move, resize or hide the box as usual
    var wbBtn = null, rdt = e.target.closest(".rdv-read");
    if (rdt) wbBtn = rdt.querySelector('[data-act="edit"][data-kind="entry"]');
    if (!wbBtn && e.target.closest(".rd")) wbBtn = document.querySelector("#main .rd-go-edit");
    var X = e.clientX + 6, Y = e.clientY + 6, look = ["Text, fonts and sizes", function () { openEditor({ mode: "sheet", sheet: "look" }); }];
    if (e.target.closest(".brand")) { e.preventDefault(); ownerMenu(X, Y, [["Edit", function () { openEditor({ mode: "sheet", sheet: "site" }); }], look]); return; }
    if (e.target.closest(".site-nav")) { e.preventDefault(); ownerMenu(X, Y, [["Edit", function () { openEditor({ mode: "sheet", sheet: "menu" }); }], look]); return; }
    var own = e.target.closest("[data-edit-spec]");
    if (e.target.closest(".site-foot")) {
      e.preventDefault();
      ownerMenu(X, Y, [["Edit", function () { own ? openEditor(JSON.parse(own.getAttribute("data-edit-spec"))) : openEditor({ mode: "sheet", sheet: "site" }); }], look]); return;
    }
    var sc = e.target.closest("[data-scene]");
    if (!sc && !e.target.closest(".spot")) {
      // not in a picture: the home page's blocks, then whatever this part of the page can do (its hidden owner buttons)
      var items0 = [], blk = e.target.closest(".blk[data-blk]"), BL = window.AlyxEditor && window.AlyxEditor.blocks;
      if (own) items0.push(["Edit", function () { openEditor(JSON.parse(own.getAttribute("data-edit-spec"))); }]);
      if (blk && BL) {
        var bi = +blk.getAttribute("data-blk"), nb = document.querySelectorAll(".blk[data-blk]").length;
        items0.push(["Edit", function () { BL.edit(bi); }], ["Add here", function () { BL.add(bi + 1); }]);
        if (bi > 0) items0.push(["Move up", function () { BL.move(bi, -1); }]);
        if (bi < nb - 1) items0.push(["Move down", function () { BL.move(bi, 1); }]);
        items0.push(["Delete", function () { BL.remove(bi); }]);
      }
      var zone = e.target.closest(".tile, .row, li, section, article, .series, .shop, #main") || document.getElementById("main");
      var seen = {};
      for (var z = zone; z && items0.length < 9; z = z.parentElement && z.parentElement.closest(".tile, .row, li, section, article, .series, #main")) {
        Array.prototype.forEach.call(z.querySelectorAll(".owner-tools [data-act], .owner-row [data-act], .tile-more [data-act], .mini-btn[data-act], .room-plus"), function (bt) {
          var lab = (bt.getAttribute("aria-label") || bt.textContent || "").trim(); if (!lab || seen[lab]) return; seen[lab] = 1;
          items0.push([lab, function () { bt.click(); }]);
        });
        if (z.id === "main") break;
      }
      if (!items0.length && PAGE === "home" && BL) items0.push(["Add here", function () { BL.add(document.querySelectorAll(".blk[data-blk]").length); }]);
      var mainR = document.getElementById("main").getBoundingClientRect(), qx = Math.round((e.clientX - mainR.left) / mainR.width * 1000) / 10, qy = Math.round((e.clientY - mainR.top) / mainR.height * 1000) / 10;
      items0.push(["Put words, a link, a picture or a player here", function () { openEditor({ mode: "item", file: "spots", i: null, preset: { page: PAGE, scene: "page", x: qx, y: qy } }); }]);
      if (items0.length) { e.preventDefault(); ownerMenu(X, Y, items0.slice(0, 9)); }
      return;
    }
    if (e.target.closest(".spot")) return;
    e.preventDefault(); clearTimeout(CLK.t);
    var r = sc.getBoundingClientRect(), key = layKey(sc), piece = e.target.closest("[data-lk]");
    // a tap zone lying over the drawing (the TV, the phone…) still finds the piece underneath
    if (!piece) document.elementsFromPoint(e.clientX, e.clientY).some(function (el) { var p = el.closest && el.closest("[data-lk]"); if (p && sc.contains(p)) { piece = p; return true; } });
    if (!piece) piece = pieceAt(sc, e.clientX, e.clientY);
    var px = Math.round((e.clientX - r.left) / r.width * 1000) / 10, py = Math.round((e.clientY - r.top) / r.height * 1000) / 10;
    var L = function () { return Object.assign({}, (((D.layout || {}).scenes || {})[key]) || {}); };
    var items = [];
    if (wbBtn) items.push(["Open the workbench", function () { wbBtn.click(); }]);
    // the thing's own edit, where it has one
    var ed = e.target.closest("[data-edit-spec]");
    if (ed) items.push(["Edit", function () { openEditor(JSON.parse(ed.getAttribute("data-edit-spec"))); }]);
    // the picture's own (hidden) add buttons: a new series, a new article, something to sell…
    Array.prototype.forEach.call(sc.querySelectorAll(".frame-new, .lib-new [data-l], .gs-plus, .room-plus"), function (bt) {
      var lab = bt.getAttribute("aria-label") || "Add here"; items.push([lab, function () { bt.click(); }]);
    });
    var room = e.target.closest("[data-add-room]");
    if (room) items.push(["Add here", function () { openEditor({ mode: "new", kind: "media", shelf: room.getAttribute("data-add-shelf"), room: room.getAttribute("data-add-room") }); }]);
    if (piece && piece.classList.contains("lay-hidden")) items.push(["Show this again", function () { var M = L(); delete M[piece.getAttribute("data-lk")]; piece.classList.remove("lay-hidden"); saveLayout(key, M); }]);
    else if (piece) items.push(["Hide this", function () { var M = L(); M[piece.getAttribute("data-lk")] = { hide: true }; piece.classList.add("lay-hidden"); saveLayout(key, M); }]);
    if (piece) items.push(["Move this, or make it bigger or smaller", function () { pieceSize(piece, sc); }]);
    if (piece) items.push(["Delete", function () { var M = L(); M[piece.getAttribute("data-lk")] = { del: true }; piece.classList.add("lay-deleted"); saveLayout(key, M); }]);
    items.push(["Move or resize the whole picture", function () { boxMode(sc); }]);
    // what you hid stays out of sight; this brings all of it back in this picture (deleted things stay gone)
    if (sc.querySelector(".lay-hidden")) items.push(["Show this again", function () { var M = L(); Object.keys(M).forEach(function (k) { if (M[k] && M[k].hide) delete M[k]; }); saveLayout(key, M); draw(true); }]);
    items.push(["Put words, a link, a picture or a player here", function () { openEditor({ mode: "item", file: "spots", i: null, preset: { page: PAGE, scene: sc.getAttribute("data-scene"), x: px, y: py } }); }]);
    items.push(["Put this picture back as it was", function () { saveLayout(key, {}); draw(true); }]);
    items.push(["Undo", function () { if (!UNDO.length) return; var u = UNDO.pop(); REDO.push([u[0], JSON.stringify((((D.layout || {}).scenes || {})[u[0]]) || {})]); saveLayout(u[0], JSON.parse(u[1]), true); draw(true); }]);
    items.push(["Redo", function () { if (!REDO.length) return; var r = REDO.pop(); UNDO.push([r[0], JSON.stringify((((D.layout || {}).scenes || {})[r[0]]) || {})]); saveLayout(r[0], JSON.parse(r[1]), true); draw(true); }]);
    ownerMenu(e.clientX + 6, e.clientY + 6, items);
  });
  // one click in a picture waits a moment, in case it becomes a double-click (only for you)
  var CLK = { t: 0, pass: false };
  app.addEventListener("click", function (e) {
    if (!EDIT || CLK.pass || e.detail === 0) return;
    if (CLK.drag && Date.now() - CLK.drag < 400 && e.target.closest && e.target.closest("[data-scene]")) { e.preventDefault(); e.stopPropagation(); return; }
    var t = e.target.closest && e.target.closest("[data-scene] a[href], [data-scene] button[data-act], [data-scene] .ph-tap");
    if (!t || e.target.closest(".dbl-menu")) return;
    e.preventDefault(); e.stopPropagation();
    if (e.detail > 1) { clearTimeout(CLK.t); return; }
    CLK.t = setTimeout(function () { CLK.pass = true; t.click(); CLK.pass = false; }, 260);
  }, true);

  // what has come out (published papers, talks, press) stands on the Library's one bookcase with the articles
  function pressBooks() {
    var tr = ((D.traces || {}).items || []).map(function (t, i) { return { t: t, i: i }; })
      .sort(function (a, b) { return String(b.t.year || "").localeCompare(String(a.t.year || "")); });
    return tr.map(function (x, n) {
      var t = x.t, h = [176, 188, 168, 182, 194, 172][n % 6], w = 40 + (String(t.title || "").length % 4) * 6;
      var inner = '<span class="lib-spine-t">' + esc(t.title || t.where || "") + '</span><span class="lib-spine-n">' + esc(t.year || "") + "</span>";
      var st = ' style="--w:' + w + "px;--h:" + h + 'px"', tip = ' title="' + esc([t.kind, t.title, t.where, t.year].filter(Boolean).join(" · ")) + '"';
      return '<li class="lib-book"' + st + ">" + (EDIT ? '<button type="button" class="lib-spine" data-act="item" data-file="traces" data-i="' + x.i + '"' + tip + ">" + inner + "</button>"
        : t.url ? '<a href="' + esc(t.url) + '" target="_blank" rel="noopener"' + tip + ">" + inner + "</a>" : '<span class="lib-spine"' + tip + ">" + inner + "</span>") + "</li>";
    }).join("");
  }

  /* ---------- Video: one room — phone, the sideways screens, the little theatre next door ---------- */
  var VIDEO_ROOM = '<svg class="doodle vw-draw" viewBox="0 0 1200 500" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1.15" stroke-linecap="round" stroke-linejoin="round">' +
    // in the middle: a stage that is a little of everything — a theatre's swagged curtains, a cinema's screen, a comedy
    // club's lone microphone
    OB("stage", '<path d="M384 300 V84 Q384 18 600 14 Q816 18 816 84 V300"/><path d="M402 76 Q484 104 554 80 Q600 98 646 80 Q716 104 798 76" stroke-width=".9"/>' +
      '<rect x="462" y="112" width="276" height="140" rx="4"/><g class="vw-glow"><path d="M588 164 L620 182 L588 200 Z" stroke-width="1.1"/></g>' +
      '<g class="vw-curtL"><path d="M404 96 Q418 200 406 294 Q430 296 440 280 Q430 190 448 100 Z" fill="var(--paper)"/></g><g class="vw-curtR"><path d="M796 96 Q782 200 794 294 Q770 296 760 280 Q770 190 752 100 Z" fill="var(--paper)"/></g>' +
      '<path d="M366 300 Q600 322 834 300" stroke-width=".9"/><path d="M700 300 V286 M688 300 H712" stroke-width=".9"/><ellipse cx="700" cy="278" rx="5" ry="7"/>') +
    // left: the old television with its rabbit ears; right, its mirror: a phone in a ring light on a little tripod
    OB("tv", '<path d="M171 128 L135 62 M171 128 L209 66"/><circle cx="133" cy="58" r="4"/><circle cx="211" cy="62" r="4"/><g class="vw-signal"><path d="M227 48 q10 10 0 22 M241 40 q18 18 0 38" stroke-width=".9"/></g>' +
      '<rect x="40" y="128" width="262" height="160" rx="24" fill="var(--paper)"/><rect x="54" y="140" width="188" height="136" rx="20"/>' +
      '<circle cx="272" cy="164" r="11"/><path d="M272 156 v8" stroke-width=".9"/><circle cx="272" cy="200" r="11"/><path d="M266 200 h8" stroke-width=".9"/><path d="M258 230 h28 M258 242 h28 M258 254 h28 M258 266 h28" stroke-width=".8"/>' +
      '<path d="M76 288 L66 304 M266 288 L276 304"/>') +
    OB("phone", '<g class="vw-ring"><circle cx="1039" cy="118" r="104"/><circle cx="1039" cy="118" r="90" stroke-width=".7" stroke-dasharray="2 7"/></g>' +
      '<rect x="1000" y="44" width="78" height="140" rx="13" fill="var(--paper)"/><rect x="1007" y="58" width="64" height="112" rx="4"/><rect x="1030" y="49" width="18" height="4" rx="2"/>' +
      '<path d="M1039 222 V280"/><path d="M1039 280 L1006 304 M1039 280 L1072 304 M1039 280 V304"/>') +
    // your seat: two long soft arms and between them the leg rest, stretched out like a first-class seat, slippers on it
    OB("armL", '<path d="M60 500 V452 Q60 418 96 418 H384 Q420 418 420 452 V500" fill="var(--paper)"/>') +
    OB("armR", '<path d="M1140 500 V452 Q1140 418 1104 418 H816 Q780 418 780 452 V500" fill="var(--paper)"/>') +
    OB("legrest", '<path d="M470 500 L496 460 H704 L730 500" fill="var(--paper)"/><path d="M488 482 H712" stroke-width=".7"/>') +
    OB("slippers", '<path d="M546 460 V428 Q546 404 568 404 Q590 404 590 428 V460" fill="var(--paper)"/><path d="M546 432 Q568 442 590 432" stroke-width=".8"/><circle cx="568" cy="420" r="6" stroke-width=".8"/>' +
      '<path d="M610 460 V428 Q610 404 632 404 Q654 404 654 428 V460" fill="var(--paper)"/><path d="M610 432 Q632 442 654 432" stroke-width=".8"/><circle cx="632" cy="420" r="6" stroke-width=".8"/>') +
    // on the left arm: popcorn, an ice-cream cone, an ice pop, a puffy bag of crisps, a bowl of fruit
    OB("popcorn", '<path d="M94 418 L86 356 H156 L148 418 Z" fill="var(--paper)"/><path d="M106 418 L102 356 M121 418 V356 M136 418 L140 356" stroke-width=".8"/><path d="M88 356 q4 -14 16 -10 q6 -12 18 -5 q10 -10 20 0 q12 -3 14 12"/>') +
    OB("cone", '<path d="M178 384 Q178 358 192 358 Q206 358 206 384 q-3.5 4 -7 0 q-3.5 4 -7 0 q-3.5 4 -7 0 q-3.5 4 -7 0"/><path d="M181 388 L192 418 L203 388"/>') +
    OB("icepop", '<rect x="226" y="366" width="22" height="36" rx="10"/><path d="M237 402 V418"/>') +
    OB("crisps", '<path d="M270 366 Q296 358 322 366 Q330 392 322 418 H270 Q262 392 270 366 Z" fill="var(--paper)"/><path d="M270 366 l4 -6 l4 6 l4 -6 l4 6 l4 -6 l4 6 l4 -6 l4 6 l4 -6 l4 6 l4 -6 l4 6" stroke-width=".8"/><circle cx="296" cy="392" r="9" stroke-width=".8"/>') +
    OB("fruit", '<path d="M340 396 Q340 418 376 418 Q412 418 412 396 Z" fill="var(--paper)"/><circle cx="358" cy="384" r="9"/><circle cx="378" cy="379" r="10"/><circle cx="397" cy="385" r="8"/><path d="M378 369 q2 -8 8 -10" stroke-width=".8"/>') +
    // on the right arm, the Brazilian takeaway: the lid open behind, picanha in fanned slices, rice, fried banana; little
    // cups of vinagrete and couve; a can of guaraná
    OB("lid", '<rect x="806" y="328" width="164" height="32" rx="9" fill="var(--paper)"/><path d="M818 340 H958" stroke-width=".6"/>') +
    OB("tray", '<rect x="800" y="368" width="176" height="50" rx="9" fill="var(--paper)"/><path d="M858 374 V412 M916 374 V412" stroke-width=".8"/>') +
    OB("rice", '<path d="M808 410 Q808 384 829 383 Q850 384 850 410 Z"/><path d="M820 396 h2 M830 391 h2 M838 400 h2 M826 404 h2" stroke-width="1.2"/>') +
    OB("picanha", '<path d="M866 410 Q866 386 878 384 L884 410 Z" fill="var(--paper)"/><path d="M882 410 Q884 382 896 382 L900 410 Z" fill="var(--paper)"/><path d="M866 389 Q872 384 878 384 M884 386 Q890 381 896 382" stroke-width=".7"/>') +
    OB("banana", '<path d="M924 404 Q940 390 966 396 Q944 400 926 410 Z" fill="var(--paper)"/><path d="M926 392 Q942 380 966 386 Q944 390 928 398 Z" fill="var(--paper)"/>') +
    OB("vinagrete", '<path d="M988 392 L992 418 H1018 L1022 392 Z" fill="var(--paper)"/><ellipse cx="1005" cy="392" rx="17" ry="4"/><path d="M998 402 h3 M1008 400 h3 M1003 408 h3 M1012 410 h3" stroke-width="1.1"/>') +
    OB("couve", '<path d="M1036 392 L1040 418 H1066 L1070 392 Z" fill="var(--paper)"/><ellipse cx="1053" cy="392" rx="17" ry="4"/><path d="M1042 386 q6 -8 11 0 q5 -8 11 0" stroke-width=".8"/>') +
    OB("guarana", '<rect x="1088" y="370" width="26" height="48" rx="5" fill="var(--paper)"/><path d="M1088 378 H1114 M1094 392 Q1101 386 1108 392 Q1101 404 1094 392" stroke-width=".8"/>') +
    "</g></svg>";

  /* ---------- Gift Shop: one shop, end to end ---------- */
  // the till: a counter with the register, a card reader, and paper shopping bags with handles waiting to be filled
  // the shop, end to end like a general store at Christmas: bunting across the top; a rail of clothes with a crate of
  // folded tees; totes and a cap on pegs, a shelf of mugs, candles, a plant and soap, a basket of rolled blankets; a wreath
  // over the table of books, gift boxes beneath; the till with its register, card reader and a paper bag, a clock above;
  // a long mirror, a tree of little charms, a straw hat on a hook. Every thing is drawn on its own, so it can be moved
  var GS_STORE = '<svg class="doodle gs-draw" viewBox="0 0 1200 480" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1.15" stroke-linecap="round" stroke-linejoin="round"><g data-obj="lamp120"><path d="M120 0 V14"/><path d="M96 40 Q96 14 120 14 Q144 14 144 40 Z" fill="var(--paper)"/><path d="M112 40 Q120 48 128 40" stroke-width=".8"/></g><g data-obj="lamp710"><path d="M710 0 V14"/><path d="M686 40 Q686 14 710 14 Q734 14 734 40 Z" fill="var(--paper)"/><path d="M702 40 Q710 48 718 40" stroke-width=".8"/></g><g data-obj="lamp930"><path d="M930 0 V14"/><path d="M906 40 Q906 14 930 14 Q954 14 954 40 Z" fill="var(--paper)"/><path d="M922 40 Q930 48 938 40" stroke-width=".8"/></g><g data-obj="tree"><path d="M110 96 L148 178 L132 178 L170 268 L150 268 L190 368 L30 368 L70 268 L50 268 L88 178 L72 178 Z" fill="var(--paper)"/><rect x="100" y="368" width="20" height="24" rx="2" fill="var(--paper)"/><path d="M86 160 Q110 172 134 158 M70 240 Q110 258 150 238 M58 330 Q110 350 164 328" stroke-width=".7"/><circle cx="100" cy="140" r="4.5" stroke-width=".8"/><circle cx="122" cy="196" r="4.5" stroke-width=".8"/><circle cx="92" cy="212" r="4.5" stroke-width=".8"/><circle cx="140" cy="300" r="4.5" stroke-width=".8"/><circle cx="80" cy="296" r="4.5" stroke-width=".8"/><circle cx="112" cy="278" r="4.5" stroke-width=".8"/><circle cx="64" cy="352" r="4.5" stroke-width=".8"/><circle cx="152" cy="352" r="4.5" stroke-width=".8"/><circle cx="110" cy="316" r="4.5" stroke-width=".8"/></g><g data-obj="star"><path d="M110 64 L114 76 L126 76 L116 84 L120 96 L110 89 L100 96 L104 84 L94 76 L106 76 Z" fill="var(--paper)"/></g><g data-obj="gift1"><rect x="34" y="420" width="58" height="50" rx="2" fill="var(--paper)"/><path d="M63 420 V470 M34 442.5 H92" stroke-width=".8"/><path d="M63 420 Q48 406 51 418 Z M63 420 Q78 406 75 418 Z" stroke-width=".8"/></g><g data-obj="gift2"><rect x="104" y="436" width="42" height="34" rx="2" fill="var(--paper)"/><path d="M125 436 V470 M104 451.3 H146" stroke-width=".8"/><path d="M125 436 Q110 422 113 434 Z M125 436 Q140 422 137 434 Z" stroke-width=".8"/></g><g data-obj="gift3"><rect x="154" y="424" width="38" height="46" rx="2" fill="var(--paper)"/><path d="M173 424 V470 M154 444.7 H192" stroke-width=".8"/><path d="M173 424 Q158 410 161 422 Z M173 424 Q188 410 185 422 Z" stroke-width=".8"/></g><g data-obj="shelves"><rect x="208" y="70" width="364" height="10" rx="2" fill="var(--paper)"/><rect x="214" y="80" width="352" height="320" rx="0" fill="var(--paper)"/><rect x="327" y="80" width="8" height="314" rx="0" fill="var(--paper)"/><rect x="445" y="80" width="8" height="314" rx="0" fill="var(--paper)"/><rect x="214" y="160" width="352" height="6" rx="0" fill="var(--paper)"/><rect x="214" y="250" width="352" height="6" rx="0" fill="var(--paper)"/><rect x="214" y="340" width="352" height="6" rx="0" fill="var(--paper)"/><rect x="214" y="394" width="352" height="6" rx="0" fill="var(--paper)"/><rect x="214" y="400" width="352" height="70" rx="0" fill="var(--paper)"/><rect x="222" y="407" width="164" height="56" rx="2" fill="var(--paper)" stroke-width=".8"/><rect x="394" y="407" width="164" height="56" rx="2" fill="var(--paper)" stroke-width=".8"/><circle cx="378" cy="435" r="3" stroke-width=".8"/><circle cx="402" cy="435" r="3" stroke-width=".8"/></g><g data-obj="basket-top"><path d="M232 70 L238 46 H298 L304 70 Z" fill="var(--paper)"/><path d="M236 56 H300" stroke-width=".7"/><path d="M250 46 Q268 30 286 46" stroke-width=".8"/></g><g data-obj="boxes-top"><rect x="470" y="52" width="70" height="18" rx="2" fill="var(--paper)"/><rect x="480" y="38" width="52" height="14" rx="2" fill="var(--paper)"/></g><g data-obj="o12"><rect x="224" y="121.56" width="18" height="38.44" rx="4" fill="var(--paper)"/><rect x="229.4" y="106" width="7.2" height="15.56" rx="0" fill="var(--paper)"/><rect x="228.5" y="98" width="9" height="8" rx="2" fill="var(--paper)"/><rect x="227" y="131.56" width="12" height="15.376" rx="1" fill="var(--paper)" stroke-width=".7"/></g><g data-obj="o13"><rect x="250" y="125.28" width="18" height="34.72" rx="4" fill="var(--paper)"/><rect x="255.4" y="112" width="7.2" height="13.28" rx="0" fill="var(--paper)"/><rect x="254.5" y="104" width="9" height="8" rx="2" fill="var(--paper)"/><rect x="253" y="135.28" width="12" height="13.888" rx="1" fill="var(--paper)" stroke-width=".7"/></g><g data-obj="o14"><rect x="276" y="121.56" width="18" height="38.44" rx="4" fill="var(--paper)"/><rect x="281.4" y="106" width="7.2" height="15.56" rx="0" fill="var(--paper)"/><rect x="280.5" y="98" width="9" height="8" rx="2" fill="var(--paper)"/><rect x="279" y="131.56" width="12" height="15.376" rx="1" fill="var(--paper)" stroke-width=".7"/></g><g data-obj="o15"><rect x="302" y="127.76" width="18" height="32.24" rx="4" fill="var(--paper)"/><rect x="307.4" y="116" width="7.2" height="11.76" rx="0" fill="var(--paper)"/><rect x="306.5" y="108" width="9" height="8" rx="2" fill="var(--paper)"/><rect x="305" y="137.76" width="12" height="12.896" rx="1" fill="var(--paper)" stroke-width=".7"/></g><g data-obj="o16"><path d="M342 160 V112 Q342 98 355 98 Q368 98 368 112 V160 Z" fill="var(--paper)"/><path d="M342 116 H368" stroke-width=".7"/><rect x="351" y="92" width="8" height="6" rx="2" fill="var(--paper)"/></g><g data-obj="o17"><path d="M376 160 V120 Q376 106 388 106 Q400 106 400 120 V160 Z" fill="var(--paper)"/><path d="M376 124 H400" stroke-width=".7"/><rect x="384" y="100" width="8" height="6" rx="2" fill="var(--paper)"/></g><g data-obj="o18"><path d="M414 160 H434 M424 160 V142 M424 142 Q414 138 414 120 Q434 120 434 138 Z" fill="var(--paper)"/></g><g data-obj="o19"><rect x="460" y="124.04" width="20" height="35.96" rx="4" fill="var(--paper)"/><rect x="466" y="110" width="8" height="14.04" rx="0" fill="var(--paper)"/><rect x="465" y="102" width="10" height="8" rx="2" fill="var(--paper)"/><rect x="463" y="134.04" width="14" height="14.384" rx="1" fill="var(--paper)" stroke-width=".7"/></g><g data-obj="o20"><rect x="488" y="120.32" width="18" height="39.68" rx="4" fill="var(--paper)"/><rect x="493.4" y="104" width="7.2" height="16.32" rx="0" fill="var(--paper)"/><rect x="492.5" y="96" width="9" height="8" rx="2" fill="var(--paper)"/><rect x="491" y="130.32" width="12" height="15.872" rx="1" fill="var(--paper)" stroke-width=".7"/></g><g data-obj="o21"><rect x="516" y="133" width="28" height="27" rx="5" fill="var(--paper)"/><rect x="518" y="126" width="24" height="7" rx="2" fill="var(--paper)"/><rect x="521" y="139" width="18" height="10" rx="1" fill="var(--paper)" stroke-width=".7"/></g><g data-obj="o22"><path d="M224 250 H244 M234 250 V232 M234 232 Q224 228 224 210 Q244 210 244 228 Z" fill="var(--paper)"/></g><g data-obj="o23"><path d="M252 250 H272 M262 250 V232 M262 232 Q252 228 252 210 Q272 210 272 228 Z" fill="var(--paper)"/></g><g data-obj="o24"><path d="M280 250 H300 M290 250 V232 M290 232 Q280 228 280 210 Q300 210 300 228 Z" fill="var(--paper)"/></g><g data-obj="o25"><rect x="306" y="220" width="16" height="30" rx="3" fill="var(--paper)"/><path d="M306 225 H322" stroke-width=".7"/></g><g data-obj="o26"><rect x="342" y="188" width="40" height="62" rx="2" fill="var(--paper)"/><path d="M346 196 H378 M346 238 H378" stroke-width=".7"/></g><g data-obj="o27"><rect x="388" y="200" width="14" height="50" rx="2" fill="var(--paper)"/><path d="M392 208 H398 M392 238 H398" stroke-width=".7"/></g><g data-obj="o28"><rect x="410" y="227" width="26" height="23" rx="5" fill="var(--paper)"/><rect x="412" y="220" width="22" height="7" rx="2" fill="var(--paper)"/><rect x="415" y="233" width="16" height="6" rx="1" fill="var(--paper)" stroke-width=".7"/></g><g data-obj="o29"><path d="M462 250 V194 Q467 188 472 194 V250" fill="var(--paper)"/><path d="M467 188 V182" stroke-width=".7"/><path d="M474 250 V194 Q479 188 484 194 V250" fill="var(--paper)"/><path d="M479 188 V182" stroke-width=".7"/><path d="M462 222 Q473 230 484 222" stroke-width=".8"/></g><g data-obj="o30"><rect x="498" y="234" width="40" height="16" rx="3" fill="var(--paper)"/><path d="M502 242 H534" stroke-width=".7"/><rect x="502" y="220" width="32" height="14" rx="3" fill="var(--paper)"/><path d="M506 227 H530" stroke-width=".7"/></g><g data-obj="o31"><rect x="222" y="317" width="26" height="23" rx="5" fill="var(--paper)"/><rect x="224" y="310" width="22" height="7" rx="2" fill="var(--paper)"/><rect x="227" y="323" width="16" height="6" rx="1" fill="var(--paper)" stroke-width=".7"/></g><g data-obj="o32"><rect x="256" y="321" width="24" height="19" rx="5" fill="var(--paper)"/><rect x="258" y="314" width="20" height="7" rx="2" fill="var(--paper)"/><rect x="261" y="327" width="14" height="2" rx="1" fill="var(--paper)" stroke-width=".7"/></g><g data-obj="o33"><rect x="288" y="313" width="30" height="27" rx="5" fill="var(--paper)"/><rect x="290" y="306" width="26" height="7" rx="2" fill="var(--paper)"/><rect x="293" y="319" width="20" height="10" rx="1" fill="var(--paper)" stroke-width=".7"/></g><g data-obj="o34"><rect x="342" y="324" width="34" height="16" rx="3" fill="var(--paper)"/><path d="M346 332 H372" stroke-width=".7"/><rect x="344" y="310" width="30" height="14" rx="3" fill="var(--paper)"/><path d="M348 317 H370" stroke-width=".7"/><rect x="346" y="298" width="26" height="12" rx="3" fill="var(--paper)"/><path d="M350 304 H368" stroke-width=".7"/></g><g data-obj="o35"><rect x="392" y="322" width="40" height="18" rx="3" fill="var(--paper)"/><path d="M396 331 H428" stroke-width=".7"/><rect x="396" y="308" width="32" height="14" rx="3" fill="var(--paper)"/><path d="M400 315 H424" stroke-width=".7"/></g><g data-obj="o36"><rect x="462" y="314" width="28" height="26" rx="4" fill="var(--paper)"/><path d="M468 314 L464 290 M476 314 V284 M484 314 L489 292" stroke-width=".8"/><circle cx="464" cy="286" r="4" stroke-width=".8"/><circle cx="476" cy="280" r="4" stroke-width=".8"/><circle cx="489" cy="288" r="4" stroke-width=".8"/></g><g data-obj="o37"><rect x="502" y="328" width="30" height="12" rx="3" fill="var(--paper)"/><rect x="505" y="316" width="24" height="12" rx="3" fill="var(--paper)"/></g><g data-obj="o38"><rect x="222" y="370" width="20" height="24" rx="3" fill="var(--paper)"/><path d="M222 375 H242" stroke-width=".7"/></g><g data-obj="o39"><rect x="250" y="370" width="20" height="24" rx="3" fill="var(--paper)"/><path d="M250 375 H270" stroke-width=".7"/></g><g data-obj="o40"><rect x="278" y="370" width="20" height="24" rx="3" fill="var(--paper)"/><path d="M278 375 H298" stroke-width=".7"/></g><g data-obj="o41"><rect x="306" y="370" width="20" height="24" rx="3" fill="var(--paper)"/><path d="M306 375 H326" stroke-width=".7"/></g><g data-obj="o42"><rect x="342" y="382" width="48" height="12" rx="2" fill="var(--paper)"/><rect x="346" y="370" width="40" height="12" rx="2" fill="var(--paper)"/></g><g data-obj="o43"><rect x="400" y="378" width="36" height="16" rx="2" fill="var(--paper)"/></g><g data-obj="o44"><rect x="460" y="371.68" width="14" height="22.32" rx="4" fill="var(--paper)"/><rect x="464.2" y="366" width="5.6" height="5.68" rx="0" fill="var(--paper)"/><rect x="463.5" y="358" width="7" height="8" rx="2" fill="var(--paper)"/><rect x="463" y="381.68" width="8" height="8.928" rx="1" fill="var(--paper)" stroke-width=".7"/></g><g data-obj="o45"><rect x="484" y="371.68" width="14" height="22.32" rx="4" fill="var(--paper)"/><rect x="488.2" y="366" width="5.6" height="5.68" rx="0" fill="var(--paper)"/><rect x="487.5" y="358" width="7" height="8" rx="2" fill="var(--paper)"/><rect x="487" y="381.68" width="8" height="8.928" rx="1" fill="var(--paper)" stroke-width=".7"/></g><g data-obj="o46"><rect x="508" y="371.68" width="14" height="22.32" rx="4" fill="var(--paper)"/><rect x="512.2" y="366" width="5.6" height="5.68" rx="0" fill="var(--paper)"/><rect x="511.5" y="358" width="7" height="8" rx="2" fill="var(--paper)"/><rect x="511" y="381.68" width="8" height="8.928" rx="1" fill="var(--paper)" stroke-width=".7"/></g><g data-obj="o47"><rect x="532" y="371.68" width="14" height="22.32" rx="4" fill="var(--paper)"/><rect x="536.2" y="366" width="5.6" height="5.68" rx="0" fill="var(--paper)"/><rect x="535.5" y="358" width="7" height="8" rx="2" fill="var(--paper)"/><rect x="535" y="381.68" width="8" height="8.928" rx="1" fill="var(--paper)" stroke-width=".7"/></g><g data-obj="wreath"><circle cx="710" cy="128" r="44"/><circle cx="710" cy="128" r="28"/><path d="M741.5 133.6 L748.5 142.2" stroke-width=".7"/><path d="M734.5 148.6 L736.2 159.6" stroke-width=".7"/><path d="M689.4 152.5 L678.4 154.2" stroke-width=".7"/><path d="M679.9 138.9 L669.6 134.9" stroke-width=".7"/><path d="M678.5 122.4 L671.5 113.8" stroke-width=".7"/><path d="M685.5 107.4 L683.8 96.4" stroke-width=".7"/><path d="M699.1 97.9 L703.1 87.6" stroke-width=".7"/><path d="M715.6 96.5 L724.2 89.5" stroke-width=".7"/><path d="M730.6 103.5 L741.6 101.8" stroke-width=".7"/><path d="M740.1 117.1 L750.4 121.1" stroke-width=".7"/><path d="M710 170 Q684 156 684 174 Q686 188 710 176 Z" fill="var(--paper)"/><path d="M710 170 Q736 156 736 174 Q734 188 710 176 Z" fill="var(--paper)"/><circle cx="710" cy="173" r="5" fill="var(--paper)"/><path d="M707 178 L700 196 M713 178 L720 196" stroke-width=".8"/></g><g data-obj="table"><path d="M598 310 H822 Q832 310 830 318 L826 324 H594 L590 318 Q588 310 598 310 Z" fill="var(--paper)"/><path d="M606 324 V470 M814 324 V470"/></g><g data-obj="crate1"><rect x="616" y="410" width="84" height="60" rx="2" fill="var(--paper)"/><path d="M616 430 H700 M616 450 H700" stroke-width=".7"/><rect x="624" y="396" width="20" height="14" rx="4" fill="var(--paper)"/><rect x="648" y="396" width="20" height="14" rx="4" fill="var(--paper)"/><rect x="672" y="396" width="20" height="14" rx="4" fill="var(--paper)"/></g><g data-obj="crate2"><rect x="720" y="410" width="84" height="60" rx="2" fill="var(--paper)"/><path d="M720 430 H804 M720 450 H804" stroke-width=".7"/><rect x="728" y="396" width="20" height="14" rx="4" fill="var(--paper)"/><rect x="752" y="396" width="20" height="14" rx="4" fill="var(--paper)"/><rect x="776" y="396" width="20" height="14" rx="4" fill="var(--paper)"/></g><g data-obj="counter"><rect x="850" y="330" width="160" height="140" rx="0" fill="var(--paper)"/><rect x="844" y="318" width="172" height="12" rx="0" fill="var(--paper)"/><path d="M890 340 V460 M930 340 V460 M970 340 V460" stroke-width=".6"/></g><g data-obj="register"><path d="M864 318 L872 270 H924 L932 318 Z" fill="var(--paper)"/><rect x="876" y="230" width="40" height="34" rx="5" fill="var(--paper)"/><path d="M896 264 V270"/><path d="M878 282 h40 M878 294 h40 M878 306 h40" stroke-width=".6" stroke-dasharray="4 6"/></g><g data-obj="reader"><rect x="942" y="290" width="22" height="28" rx="5" fill="var(--paper)"/><path d="M947 298 h12" stroke-width=".8"/></g><g data-obj="kraftbag"><path d="M972 318 L975 262 H1005 L1008 318 Z" fill="var(--paper)"/><path d="M982 262 Q982 246 990 246 Q998 246 998 262" stroke-width=".8"/><path d="M990 296 l-6 -6 a4 4 0 0 1 6 -5 a4 4 0 0 1 6 5 Z" stroke-width=".8"/></g><g data-obj="frame1"><rect x="872" y="104" width="60" height="76" rx="3" fill="var(--paper)"/><rect x="880" y="112" width="44" height="60" rx="2" fill="var(--paper)" stroke-width=".7"/><path d="M884 166 L896 148 L906 160 L912 152 L920 166" stroke-width=".7"/></g><g data-obj="frame2"><rect x="950" y="120" width="40" height="52" rx="3" fill="var(--paper)"/><circle cx="970" cy="142" r="8" stroke-width=".7"/><path d="M958 166 Q970 152 982 166" stroke-width=".7"/></g><g data-obj="pegs"><path d="M1032 96 H1194"/><path d="M1066 96 v10 M1132 96 v10 M1176 96 v10" stroke-width="1.3"/></g><g data-obj="cardigan"><path d="M1066 106 L1046 118 H1086 Z" stroke-width=".8"/><path d="M1048 118 H1084 L1098 136 L1092 140 V208 H1040 V140 L1034 136 Z" fill="var(--paper)"/><path d="M1066 118 V208" stroke-width=".7"/><circle cx="1070" cy="140" r="1.6" fill="currentColor"/><circle cx="1070" cy="162" r="1.6" fill="currentColor"/><circle cx="1070" cy="184" r="1.6" fill="currentColor"/></g><g data-obj="mittens"><path d="M1132 106 L1124 120 M1132 106 L1140 120" stroke-width=".7"/><path d="M1114 120 H1128 V160 Q1128 170 1120 170 Q1112 170 1112 160 V140 Q1106 138 1108 130 Z" fill="var(--paper)"/><path d="M1136 120 H1150 V160 Q1150 170 1142 170 Q1134 170 1134 160 V140 Q1128 138 1130 130 Z" fill="var(--paper)"/></g><g data-obj="tote"><path d="M1172 106 Q1176 98 1180 106" stroke-width=".8"/><path d="M1166 128 Q1166 106 1176 106 Q1186 106 1186 128" stroke-width=".8"/><rect x="1160" y="128" width="32" height="50" rx="3" fill="var(--paper)"/><path d="M1166 146 H1186 M1166 156 H1180" stroke-width=".7"/></g><g data-obj="mirror"><circle cx="1086" cy="270" r="38" fill="var(--paper)"/><circle cx="1086" cy="270" r="30" stroke-width=".7"/><path d="M1068 256 q8 -14 22 -12" stroke-width=".7"/><path d="M1086 232 V222" stroke-width=".8"/></g><g data-obj="baskets"><path d="M1040 470 L1036 424 H1112 L1108 470 Z" fill="var(--paper)"/><path d="M1038 440 H1110 M1037 456 H1110" stroke-width=".7"/><path d="M1054 424 Q1060 402 1074 402 Q1088 402 1094 424" stroke-width=".8"/><path d="M1044 412 L1042 386 H1104 L1102 412 Z" fill="var(--paper)"/><path d="M1043 399 H1103" stroke-width=".7"/><path d="M1060 386 Q1073 370 1086 386" stroke-width=".8"/></g><g data-obj="charms"><path d="M1160 470 V324 M1140 470 H1180"/><path d="M1160 352 Q1146 346 1140 332 M1160 380 Q1174 374 1180 360 M1160 410 Q1146 404 1140 392" stroke-width=".8"/><path d="M1140 332 v8" stroke-width=".7"/><circle cx="1140" cy="344.5" r="4.5" stroke-width=".8"/><path d="M1180 360 v8" stroke-width=".7"/><circle cx="1180" cy="372.5" r="4.5" stroke-width=".8"/><path d="M1140 392 v8" stroke-width=".7"/><circle cx="1140" cy="404.5" r="4.5" stroke-width=".8"/></g></g></svg>';
  var GS_TILL = '<svg class="doodle gs-draw" viewBox="0 0 300 420" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1.15" stroke-linecap="round" stroke-linejoin="round">' +
    '<path d="M20 250 H280 V400 H20 Z" fill="var(--paper)"/><path d="M14 244 H286 V256 H14 Z" fill="var(--paper)"/>' +
    '<path d="M70 244 L78 196 H160 L168 244 Z" fill="var(--paper)"/><rect x="92" y="152" width="58" height="40" rx="6" fill="var(--paper)"/><path d="M121 192 V196" /><path d="M100 164 h42 M100 174 h30" stroke-width=".8"/>' +
    '<rect x="188" y="214" width="34" height="28" rx="6" fill="var(--paper)"/><path d="M194 222 h22" stroke-width=".8"/>' +
    '<path d="M40 400 L46 300 H118 L124 400 Z" fill="var(--paper)"/><path d="M64 300 Q64 276 82 276 Q100 276 100 300"/>' +
    '<path d="M150 400 L156 318 H230 L236 400 Z" fill="var(--paper)"/><path d="M176 318 Q176 296 193 296 Q210 296 210 318"/><path d="M168 318 l6 -14 l8 14 M196 318 l10 -16 l6 16" stroke-width=".8"/>' +
    "</g></svg>";
  var GS_SHOP = '<svg class="doodle gs-draw" viewBox="20 60 780 540" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1.15" stroke-linecap="round" stroke-linejoin="round">' +
    // the cabinet: a rail of hanging clothes above, folded piles on the shelves below
    '<path d="M40 560 V120 Q40 100 60 100 H250 Q270 100 270 120 V560"/><path d="M40 330 H270 M40 446 H270" stroke-width=".9"/><path d="M60 140 H250" stroke-width=".9"/>' +
    [80, 124, 168, 212].map(function (x) { return '<path d="M' + x + ' 140 q0 -10 6 -10 q6 0 6 6 q0 6 -6 9 l-30 16 l6 70 h48 l6 -70 l-30 -16" fill="var(--paper)"/>'; }).join("") +
    [[70, 330], [140, 330], [205, 330], [70, 446], [140, 446], [205, 446]].map(function (p, n) { var o = ""; for (var k = 0; k < 3 + (n % 2); k++) o += '<rect x="' + (p[0] - 4 + (k % 2) * 3) + '" y="' + (p[1] - 18 - k * 16) + '" width="56" height="16" rx="5" fill="var(--paper)"/>'; return o; }).join("") +
    // the mannequin
    '<path d="M378 560 V470 M346 560 H410"/><path d="M350 330 Q340 300 356 284 Q378 272 400 284 Q416 300 406 330 Q414 400 398 470 H358 Q342 400 350 330 Z" fill="var(--paper)"/><path d="M370 276 Q378 262 386 276"/>' +
    // on the wall: a framed print over the mannequin, a little shelf with caps and a hanging tote over the book table
    '<rect x="318" y="104" width="120" height="140" rx="6" fill="var(--paper)"/><rect x="332" y="118" width="92" height="112" rx="3" stroke-width=".8"/><path d="M350 200 Q378 150 406 200" stroke-width=".8"/><circle cx="392" cy="150" r="9" stroke-width=".8"/>' +
    '<path d="M540 186 H764 M556 186 v10 M748 186 v10"/><path d="M566 186 Q566 160 590 158 Q614 160 614 186 M556 186 H620" stroke-width=".9"/><path d="M636 186 Q636 160 660 158 Q684 160 684 186 M630 186 H694" stroke-width=".9"/>' +
    '<path d="M720 104 V118"/><path d="M700 160 L704 118 H736 L740 160 Z" fill="var(--paper)"/><path d="M708 118 Q720 100 732 118" stroke-width=".9"/>' +
    // the table of books
    '<path d="M500 432 H760 Q770 432 768 442 L762 452 H498 L492 442 Q490 432 500 432 Z" fill="var(--paper)"/><path d="M512 452 V560 M748 452 V560"/>' +
    '<rect x="690" y="404" width="54" height="12" rx="3" fill="var(--paper)"/><rect x="694" y="392" width="48" height="12" rx="3" fill="var(--paper)"/><rect x="688" y="416" width="58" height="14" rx="3" fill="var(--paper)"/>' +
    "</g></svg>";
  var GS_SHOP2 = '<svg class="doodle gs-draw" viewBox="820 180 200 400" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1.15" stroke-linecap="round" stroke-linejoin="round">' +
    // the mirror, a little stand for the bag, a charm tree
    '<ellipse cx="900" cy="300" rx="58" ry="110" fill="var(--paper)"/><path d="M872 230 q14 -16 30 -6" stroke-width=".8"/><path d="M900 410 V560 M870 560 H930"/>' +
    '<path d="M840 446 H912 V470 H840 Z" fill="var(--paper)"/><path d="M850 470 V560 M902 470 V560"/>' +
    '<path d="M972 560 V380 M948 560 H996 M972 410 Q952 400 946 384 M972 430 Q994 420 1000 402 M972 456 Q950 448 944 432"/>' +
    // a corner of airport seats, a book left on one
    '<path d="M1030 470 H1190 M1040 470 V560 M1180 470 V560"/>' + [1034, 1086, 1138].map(function (x) { return '<path d="M' + x + ' 470 V420 Q' + x + ' 404 ' + (x + 16) + ' 404 H' + (x + 34) + ' Q' + (x + 48) + ' 404 ' + (x + 48) + ' 420 V470" fill="var(--paper)"/>'; }).join("") +
    '<rect x="1070" y="300" width="110" height="56" rx="8"/><path d="M1084 318 h40 M1084 330 h60 M1084 342 h30" stroke-width=".8"/><path d="M1150 318 l12 -4 l-4 8 z" stroke-width=".8"/>' +
    "</g></svg>";

  // the gallery's hall, drawn once: far arch on two columns, a small arched door, half-moon windows along both walls, benches
  var LV_HALL = '<svg class="doodle lv-hall" viewBox="0 0 1000 440" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1.15" stroke-linecap="round" stroke-linejoin="round">' +
    "</g></svg>";
  /* ---------- Concept: the launch hall — screen, turntable and spotlight, a camera, the audience ---------- */
  var KEYNOTE = '<svg class="doodle kn-draw" viewBox="0 0 1000 624" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1.15" stroke-linecap="round" stroke-linejoin="round">' +
    // the wide, gently curved screen of a launch hall
    '<path d="M70 44 Q500 14 930 44 V304 Q500 334 70 304 Z"/>' +
    // the stage and the little turntable at its centre
    '<path d="M40 404 Q500 362 960 404"/><path d="M40 404 V420 Q500 378 960 420 V404" stroke-width=".9"/>' +
    '<path d="M424 392 V402 Q500 414 576 402 V392"/><ellipse cx="500" cy="392" rx="76" ry="12" fill="var(--paper)"/>' +
    // the audience, row upon row, the nearest the largest
    '<path d="M92 500 Q94 482 120 482 Q145 482 148 500" fill="var(--paper)"/><circle cx="120" cy="470" r="14" fill="var(--paper)"/>' +
    '<path d="M162 503 Q164 485 190 485 Q215 485 218 503" fill="var(--paper)"/><circle cx="190" cy="473" r="14" fill="var(--paper)"/>' +
    '<path d="M232 500 Q234 482 260 482 Q285 482 288 500" fill="var(--paper)"/><circle cx="260" cy="470" r="14" fill="var(--paper)"/>' +
    '<path d="M302 503 Q304 485 330 485 Q355 485 358 503" fill="var(--paper)"/><circle cx="330" cy="473" r="14" fill="var(--paper)"/>' +
    '<path d="M372 500 Q374 482 400 482 Q425 482 428 500" fill="var(--paper)"/><circle cx="400" cy="470" r="14" fill="var(--paper)"/>' +
    '<path d="M442 503 Q444 485 470 485 Q495 485 498 503" fill="var(--paper)"/><circle cx="470" cy="473" r="14" fill="var(--paper)"/>' +
    '<path d="M512 500 Q514 482 540 482 Q565 482 568 500" fill="var(--paper)"/><circle cx="540" cy="470" r="14" fill="var(--paper)"/>' +
    '<path d="M582 503 Q584 485 610 485 Q635 485 638 503" fill="var(--paper)"/><circle cx="610" cy="473" r="14" fill="var(--paper)"/>' +
    '<path d="M652 500 Q654 482 680 482 Q705 482 708 500" fill="var(--paper)"/><circle cx="680" cy="470" r="14" fill="var(--paper)"/>' +
    '<path d="M722 503 Q724 485 750 485 Q775 485 778 503" fill="var(--paper)"/><circle cx="750" cy="473" r="14" fill="var(--paper)"/>' +
    '<path d="M792 500 Q794 482 820 482 Q845 482 848 500" fill="var(--paper)"/><circle cx="820" cy="470" r="14" fill="var(--paper)"/>' +
    '<path d="M862 503 Q864 485 890 485 Q915 485 918 503" fill="var(--paper)"/><circle cx="890" cy="473" r="14" fill="var(--paper)"/>' +
    '<path d="M54 554 Q57 531 90 531 Q122 531 126 554" fill="var(--paper)"/><circle cx="90" cy="515" r="18" fill="var(--paper)"/>' +
    '<path d="M134 557 Q137 534 170 534 Q202 534 206 557" fill="var(--paper)"/><circle cx="170" cy="518" r="18" fill="var(--paper)"/>' +
    '<path d="M214 554 Q217 531 250 531 Q282 531 286 554" fill="var(--paper)"/><circle cx="250" cy="515" r="18" fill="var(--paper)"/>' +
    '<path d="M294 557 Q297 534 330 534 Q362 534 366 557" fill="var(--paper)"/><circle cx="330" cy="518" r="18" fill="var(--paper)"/>' +
    '<path d="M374 554 Q377 531 410 531 Q442 531 446 554" fill="var(--paper)"/><circle cx="410" cy="515" r="18" fill="var(--paper)"/>' +
    '<path d="M454 557 Q457 534 490 534 Q522 534 526 557" fill="var(--paper)"/><circle cx="490" cy="518" r="18" fill="var(--paper)"/>' +
    '<path d="M534 554 Q537 531 570 531 Q602 531 606 554" fill="var(--paper)"/><circle cx="570" cy="515" r="18" fill="var(--paper)"/>' +
    '<path d="M614 557 Q617 534 650 534 Q682 534 686 557" fill="var(--paper)"/><circle cx="650" cy="518" r="18" fill="var(--paper)"/>' +
    '<path d="M694 554 Q697 531 730 531 Q762 531 766 554" fill="var(--paper)"/><circle cx="730" cy="515" r="18" fill="var(--paper)"/>' +
    '<path d="M774 557 Q777 534 810 534 Q842 534 846 557" fill="var(--paper)"/><circle cx="810" cy="518" r="18" fill="var(--paper)"/>' +
    '<path d="M854 554 Q857 531 890 531 Q922 531 926 554" fill="var(--paper)"/><circle cx="890" cy="515" r="18" fill="var(--paper)"/>' +
    '<path d="M82 620 Q86 589 130 589 Q173 589 178 620" fill="var(--paper)"/><circle cx="130" cy="568" r="24" fill="var(--paper)"/>' +
    '<path d="M192 623 Q196 592 240 592 Q283 592 288 623" fill="var(--paper)"/><circle cx="240" cy="571" r="24" fill="var(--paper)"/>' +
    '<path d="M302 620 Q306 589 350 589 Q393 589 398 620" fill="var(--paper)"/><circle cx="350" cy="568" r="24" fill="var(--paper)"/>' +
    '<path d="M412 623 Q416 592 460 592 Q503 592 508 623" fill="var(--paper)"/><circle cx="460" cy="571" r="24" fill="var(--paper)"/>' +
    '<path d="M522 620 Q526 589 570 589 Q613 589 618 620" fill="var(--paper)"/><circle cx="570" cy="568" r="24" fill="var(--paper)"/>' +
    '<path d="M632 623 Q636 592 680 592 Q723 592 728 623" fill="var(--paper)"/><circle cx="680" cy="571" r="24" fill="var(--paper)"/>' +
    '<path d="M742 620 Q746 589 790 589 Q833 589 838 620" fill="var(--paper)"/><circle cx="790" cy="568" r="24" fill="var(--paper)"/>' +
    '<path d="M852 623 Q856 592 900 592 Q943 592 948 623" fill="var(--paper)"/><circle cx="900" cy="571" r="24" fill="var(--paper)"/>' +
    "</g></svg>";
  var KN_TIMER = 0;
  var KN_FEED = 0;
  function keynoteRun(root) {
    clearInterval(KN_FEED);
    var feed = root.querySelector(".kn-feed");
    if (feed && feed.children.length > 4) KN_FEED = setInterval(function () { if (!document.body.contains(feed)) return clearInterval(KN_FEED); if (feed.matches(":hover")) return; feed.appendChild(feed.firstElementChild); }, 2600);
    clearInterval(KN_TIMER);
    var sc = root.querySelector(".kn-screen"); if (!sc) return;
    var sl = sc.querySelectorAll(".kn-slide"); if (sl.length < 2) return;
    var n = 0;
    var say = root.querySelector(".kn-say-now");
    KN_TIMER = setInterval(function () { if (!document.body.contains(sc)) return clearInterval(KN_TIMER); sl[n].classList.remove("on"); n = (n + 1) % sl.length; sl[n].classList.add("on");
      if (say && sl[n].getAttribute("data-say")) say.textContent = sl[n].getAttribute("data-say"); }, 4200);
  }

  /* ---------- one screen: on a computer, a page's first picture is sized so the logo, the page name and the whole
     picture fit in the window without scrolling ---------- */

  // outlines the page draws itself (calendar page, book spines, picture frames, the museum card) are drawn with the same
  // pen as the pictures: one continuous, slightly clumsy line — never a ruler edge, never a shaky one
  var HAND = [[".desk-sheet", 0, 9, "page"], [".vr-pic-in", 0, 0, "notch"], [".lib-room2 .lib-book > a", 0, 4], [".lib-room2 .lib-book > .lib-spine", 0, 4], [".lv5-main .frame-in", 0, 0, "notch"], [".lv5-h0 .frame-in", 0, 0, "soft"], [".lv5-h1 .frame-in", 0, 0, "soft"], [".lv2:not(.lv5) .frame-in", 0, 0, "notch"],  [".kt", 0, 14, "thin"], [".lib-draft a", 0, 3]];
  var HB_T = 0, HB_RO = window.ResizeObserver ? new ResizeObserver(function () { clearTimeout(HB_T); HB_T = setTimeout(handBox, 60); }) : null;
  function handBox() {
    if (!window.rough) return;
    var gen = window.rough.generator(), NS = "http://www.w3.org/2000/svg", n = 0;
    HAND.forEach(function (h) {
      Array.prototype.forEach.call(document.querySelectorAll("#main " + h[0] + ", .bk-modal " + h[0]), function (el) {
        var key = "hb" + HAND.indexOf(h), old = el.querySelector(":scope > svg." + key); if (old) old.remove();
        var w = el.offsetWidth, ht = el.offsetHeight; if (!w || !ht) return;
        var cw = (el.closest(".lv2") || el).offsetWidth, pad = h[1] < 0 ? -h[1] * cw : h[1], r = h[2], x = -pad, y = -pad, W2 = w + 2 * pad, H2 = ht + 2 * pad;
        var o = { roughness: 0.55, bowing: 0.8, strokeWidth: h[3] === "thin" ? 1.1 : 1.6, seed: 11 + (n++ * 17) % 500, disableMultiStroke: true, preserveVertices: true };
        var d = "M" + (x + r) + " " + y + " H" + (x + W2 - r) + " Q" + (x + W2) + " " + y + " " + (x + W2) + " " + (y + r) + " V" + (y + H2 - r) + " Q" + (x + W2) + " " + (y + H2) + " " + (x + W2 - r) + " " + (y + H2) +
          " H" + (x + r) + " Q" + x + " " + (y + H2) + " " + x + " " + (y + H2 - r) + " V" + (y + r) + " Q" + x + " " + y + " " + (x + r) + " " + y + " Z";
        var paths = gen.toPaths(gen.path(d, o));
        // a frame as a real thing on the wall, drawn like the mailbox and the calendar: its face, and a little of its depth
        // showing along the right and the bottom
        if (h[3] === "deep") {
          var dp = Math.max(4, Math.min(w, ht) * 0.045), q2 = Object.assign({}, o, { roughness: 0.45, bowing: 0.6 });
          paths = gen.toPaths(gen.path(d, q2)).concat(gen.toPaths(gen.path("M" + (w - 1) + " " + (r + 1) + " L" + (w + dp) + " " + (r + dp) + " L" + (w + dp) + " " + (ht + dp) + " L" + (r + dp) + " " + (ht + dp) + " L" + (r + 1) + " " + (ht - 1), Object.assign({}, q2, { strokeWidth: 1.2 }))));
        }
        // playful frame shapes, each one easy line: a classic frame with its corners cut in, an arched frame, an oval cameo
        if (h[3] === "notch" || h[3] === "arch" || h[3] === "oval") {
          var po = Object.assign({}, o, { roughness: 0.7, bowing: 1.2, strokeWidth: 1.9 }), m2 = Math.min(w, ht);
          if (h[3] === "oval") paths = gen.toPaths(gen.ellipse(w / 2, ht / 2, w, ht, po));
          else if (h[3] === "arch") paths = gen.toPaths(gen.path("M0 " + ht + " L0 " + (w * 0.5) + " C0 " + (-w * 0.16) + " " + w + " " + (-w * 0.16) + " " + w + " " + (w * 0.5) + " L" + w + " " + ht + " Z", po));
          else { var rn = Math.max(6, m2 * 0.085);
            paths = gen.toPaths(gen.path("M" + rn + " 0 L" + (w - rn) + " 0 Q" + (w - rn) + " " + rn + " " + w + " " + rn + " L" + w + " " + (ht - rn) + " Q" + (w - rn) + " " + (ht - rn) + " " + (w - rn) + " " + ht +
              " L" + rn + " " + ht + " Q" + rn + " " + (ht - rn) + " 0 " + (ht - rn) + " L0 " + rn + " Q" + rn + " " + rn + " " + rn + " 0 Z", po)); }
        }
        // a friendly hand-drawn frame, like the Gaegu letters: soft round corners, each side gently bellied, one easy line
        if (h[3] === "soft") {
          var rr = Math.max(5, Math.min(w, ht) * 0.07), sd = o.seed, bz = function (k) { var v = Math.sin(sd * 12.9898 + k * 78.233) * 43758.5453; return (v - Math.floor(v)) * 2 - 1; };
          var bu = Math.max(1.5, Math.min(w, ht) * 0.012);
          var sp = "M" + rr + " 0 Q" + (w / 2) + " " + (bz(1) * bu) + " " + (w - rr) + " " + (bz(2) * bu * 0.4) +
            " Q" + w + " 0 " + w + " " + rr + " Q" + (w + bz(3) * bu) + " " + (ht / 2) + " " + w + " " + (ht - rr) +
            " Q" + w + " " + ht + " " + (w - rr) + " " + ht + " Q" + (w / 2) + " " + (ht + bz(4) * bu) + " " + rr + " " + ht +
            " Q0 " + ht + " 0 " + (ht - rr) + " Q" + (bz(5) * bu) + " " + (ht / 2) + " 0 " + rr + " Q0 0 " + rr + " 0 Z";
          paths = gen.toPaths(gen.path(sp, Object.assign({}, o, { roughness: 0.75, bowing: 1.3, strokeWidth: 1.9 })));
        }
        // a loosely sketched frame: four free lines that run a little past each other at the corners, like a quick drawing
        if (h[3] === "sketch") {
          var ov = Math.max(4, Math.min(w, ht) * 0.035), k = Object.assign({}, o, { roughness: 0.9, bowing: 1.4, strokeWidth: 1.4 });
          paths = [];
          [["M" + (-ov) + " 0 L" + (w + ov * 0.6) + " " + (ov * 0.15)], ["M" + w + " " + (-ov * 0.7) + " L" + (w - ov * 0.1) + " " + (ht + ov)], ["M" + (w + ov * 0.8) + " " + ht + " L" + (-ov * 0.5) + " " + (ht - ov * 0.1)], ["M" + (ov * 0.1) + " " + (ht + ov * 0.6) + " L0 " + (-ov * 0.8)]]
            .forEach(function (q, i) { k.seed = o.seed + i * 7; paths = paths.concat(gen.toPaths(gen.path(q[0], k))); });
        }
        // a picture frame: the moulding's outer and inner edge, joined at the corners by the mitre cuts
        if (h[3] === "frame") {
          var m = Math.max(5, Math.min(W2, H2) * 0.05), t = Object.assign({}, o, { strokeWidth: 1.05 });
          paths = paths.concat(gen.toPaths(gen.path("M" + m + " " + m + " H" + (w - m) + " V" + (ht - m) + " H" + m + " Z", t)));
          [[0, 0, m, m], [w, 0, w - m, m], [w, ht, w - m, ht - m], [0, ht, m, ht - m]].forEach(function (q) { paths = paths.concat(gen.toPaths(gen.path("M" + q[0] + " " + q[1] + " L" + q[2] + " " + q[3], t))); });
        }
        if (h[3] === "page") paths = paths.concat(gen.toPaths(gen.path("M" + 3 + " " + (ht - 4) + " V" + (ht + 9) + " H" + (w - 3) + " V" + (ht - 4), o)));
        var svg = document.createElementNS(NS, "svg"); svg.setAttribute("class", "hand-box " + key); svg.setAttribute("aria-hidden", "true");
        svg.setAttribute("viewBox", "0 0 " + w + " " + ht); svg.style.width = w + "px"; svg.style.height = ht + "px";
        if (HB_RO && !el.__hb) { el.__hb = 1; HB_RO.observe(el); }
        paths.forEach(function (p) { var e = document.createElementNS(NS, "path"); e.setAttribute("d", p.d); e.setAttribute("fill", "none"); e.setAttribute("stroke", "currentColor"); e.setAttribute("stroke-width", o.strokeWidth); e.setAttribute("stroke-linecap", "round"); e.setAttribute("stroke-linejoin", "round"); svg.appendChild(e); });
        el.appendChild(svg);
      });
    });
  }
  function fitScreen(early) {
    deskStand(); handBox();
    // sized by its width (never by squeezing), worked out from its natural size, once — the same every time
    var el = document.querySelector("#main .sc-house, #main .vw, #main .gs-first, #main .contact-scene, #main .lv, #main .kn-wrap, #main .lib, #main .rooms, #main .in-room");
    if (!el) return;
    // pictures inside (covers, frames) change the height once they arrive: measure only after they have, or 1.5s
    var waiting = Array.prototype.filter.call(el.querySelectorAll("img"), function (im) { return !im.complete; });
    if (waiting.length && fitScreen.for !== el) {
      if (fitScreen.pending === el) return;
      fitScreen.pending = el;
      Promise.race([Promise.all(waiting.map(function (im) { return new Promise(function (r) { im.addEventListener("load", r); im.addEventListener("error", r); }); })), new Promise(function (r) { setTimeout(r, 1500); })])
        .then(function () { fitScreen.pending = null; fitScreen.for = el; fitScreen(); });
      return;
    }
    el.style.transform = ""; el.style.marginBottom = ""; el.style.maxWidth = ""; el.style.marginLeft = ""; el.style.marginRight = "";
    if (window.innerWidth < 760) { el.classList.add("fitted"); return; }
    var r = el.getBoundingClientRect(), top = r.top + window.scrollY;
    var room = window.innerHeight - top - 16;
    // measured to the lowest thing drawn inside; a grid doesn't shrink in step with its width, so try a few times
    var low = function () { var b = el.getBoundingClientRect().bottom; Array.prototype.forEach.call(el.children, function (c) { var cb = c.getBoundingClientRect(); if (cb.height) b = Math.max(b, cb.bottom); }); return b + window.scrollY - top; };
    for (var k = 0, h = low(); k < 5 && h > room + 2 && room > 160; k++, h = low()) {
      el.style.maxWidth = Math.floor(el.getBoundingClientRect().width * room / h) + "px";
      el.style.marginLeft = "auto"; el.style.marginRight = "auto";
    }
    // the first try comes before every font and picture has settled: look again a moment later before showing it
    el.classList.add("fitted");
    if (early === "first") setTimeout(fitScreen, 350);
  }
  window.addEventListener("resize", function () { clearTimeout(fitScreen.t); fitScreen.t = setTimeout(fitScreen, 150); });
  window.addEventListener("load", function () { fitScreen(); });
  window.AlyxFit = fitScreen;
  window.AlyxLayout = function (root) { applyLayout(root || document.getElementById("main")); drawSpots(root || document.getElementById("main")); };
  document.addEventListener("keydown", function (e) {
    if ((e.key !== "ArrowLeft" && e.key !== "ArrowRight") || (e.target.closest && e.target.closest("input, textarea, [contenteditable]"))) return;
    var b = document.querySelector('.vr-step[data-dir="' + (e.key === "ArrowLeft" ? -1 : 1) + '"]'); if (b) b.click();
    var pstep = document.querySelector('#main .rdv-pic-step[data-d="' + (e.key === "ArrowLeft" ? -1 : 1) + '"]');
    if (pstep) pstep.click(); else if (document.querySelector(".rdv > .rdv-dev")) rdvTurn(e.key === "ArrowLeft" ? -1 : 1);
  });
  // the wobble that makes outlines drawn by the page look drawn by hand (used through CSS: filter: url(#wob))
  (function () {
    if (document.getElementById("wob")) return;
    var d = document.createElement("div"); d.className = "wob-src"; d.setAttribute("aria-hidden", "true");
    d.innerHTML = '<svg width="0" height="0"><filter id="wob" x="-5%" y="-5%" width="110%" height="110%"><feTurbulence type="fractalNoise" baseFrequency="0.035" numOctaves="2" seed="7"/><feDisplacementMap in="SourceGraphic" scale="2.6" xChannelSelector="R" yChannelSelector="G"/></filter></svg>';
    (document.body || document.documentElement).appendChild(d);
  })();

  /* ---------- arranging the pictures (only you): every piece of a drawing, every cover and pin can be dragged to a new
     place or hidden; what you change is kept in data/layout.json, per page and picture ---------- */
  function layKey(sc) { return PAGE + "/" + sc.getAttribute("data-scene"); }
  // a drawing that holds words or dates inside it (the home page's speech bubble, the desk calendar) moves and sizes as one
  // piece, so what's written in it always goes with it
  var WHOLE = ".bubble, .desk-cal";
  function layPieces(sc) { if (sc.matches(WHOLE)) return []; return Array.prototype.slice.call(sc.querySelectorAll("svg.doodle [data-part], svg.doodle [data-k]:not([data-part] [data-k]), .gs-item, .sc-book, .kn-hero, .spot, .frame, .lv-card, .lib-book, .kt, .lay-txt, .lib-draft")); }
  function pieceKey(el, sc) {
    if (el.getAttribute("data-part")) return el.getAttribute("data-part");
    if (el.getAttribute("data-k")) return el.getAttribute("data-k");
    if (el.getAttribute("data-pk")) return "k-" + el.getAttribute("data-pk");
    return "h" + Array.prototype.indexOf.call(sc.querySelectorAll(".gs-item, .sc-book, .kn-hero, .spot, .frame, .lv-card, .lib-book, .kt, .lay-txt, .lib-draft"), el);
  }
  // a piece's place and size inside its drawing: moved by dx/dy, scaled about its own middle
  function follow(el, o) {
    var sc = el.closest("[data-scene]"), name = el.getAttribute("data-part"), svg = el.ownerSVGElement; if (!sc || !name || !svg) return;
    var fs = sc.querySelectorAll('[data-follow="' + name + '"]'); if (!fs.length) return;
    var vb = svg.viewBox.baseVal, sr = svg.getBoundingClientRect(), kx = sr.width / vb.width, ky = sr.height / vb.height, scR = sc.getBoundingClientRect();
    var s = o.s && o.s !== 1 ? o.s : 1, cc = (el.getAttribute("data-c") || "").split(" ");
    if (s !== 1 && cc.length < 2) { var b = el.getBBox(); cc = [b.x + b.width / 2, b.y + b.height / 2]; el.setAttribute("data-c", cc.join(" ")); }
    Array.prototype.forEach.call(fs, function (f) {
      f.style.translate = ((o.dx || 0) * kx) + "px " + ((o.dy || 0) * ky) + "px";
      if (s !== 1) { var fl = f.offsetLeft, ft = f.offsetTop; f.style.transformOrigin = (sr.left - scR.left + cc[0] * kx - fl) + "px " + (sr.top - scR.top + cc[1] * ky - ft) + "px"; f.style.scale = String(s); }
      else f.style.scale = "";
    });
  }
  function pieceT(el, o) {
    setTimeout(function () { follow(el, o); }, 0);
    var t0 = el.getAttribute("data-t0") || "", sc = o.s && o.s !== 1 ? o.s : 0, c = "";
    if (sc) { if (!el.hasAttribute("data-c")) { var b = el.getBBox(); el.setAttribute("data-c", (b.x + b.width / 2) + " " + (b.y + b.height / 2)); } var cc = el.getAttribute("data-c").split(" "); c = " translate(" + cc[0] + " " + cc[1] + ") scale(" + sc + ") translate(" + (-cc[0]) + " " + (-cc[1]) + ")"; }
    return "translate(" + (o.dx || 0) + " " + (o.dy || 0) + ")" + c + " " + t0;
  }
  // make one piece bigger or smaller: drag the round handle; ✓ or a click outside to finish
  function pieceSize(el, sc) {
    var old = document.querySelector(".lay-box"); if (old) old.remove();
    var key = layKey(sc), k = el.getAttribute("data-lk"), b = document.createElement("div"); b.className = "lay-box lay-box-piece";
    b.innerHTML = '<span class="lay-grip" title="Drag to resize"></span><button type="button" class="lay-done" title="Done" aria-label="Done"><svg viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' + MENU_ICON.Done + "</g></svg></button>";
    document.body.appendChild(b);
    var place = function () { var r = el.getBoundingClientRect(); b.style.left = r.left + window.scrollX - 6 + "px"; b.style.top = r.top + window.scrollY - 6 + "px"; b.style.width = r.width + 12 + "px"; b.style.height = r.height + 12 + "px"; };
    place();
    var M = Object.assign({}, (((D.layout || {}).scenes || {})[key]) || {}), o = Object.assign({ dx: 0, dy: 0, s: 1 }, M[k] || {}), drag = null, svg = el.namespaceURI === "http://www.w3.org/2000/svg";
    if (svg && !el.hasAttribute("data-t0")) el.setAttribute("data-t0", el.getAttribute("transform") || "");
    var show = function () { if (svg) el.setAttribute("transform", pieceT(el, o)); else el.style.scale = String(o.s); place(); };
    // drag the round handle to make it bigger or smaller; drag anywhere else in the box to move it
    var unit = function () {
      if (svg) { var sv = el.ownerSVGElement, vb = sv.viewBox.baseVal, rr = sv.getBoundingClientRect(); return [vb.width / rr.width, vb.height / rr.height]; }
      var sw = sc.getBoundingClientRect().width; return [100 / sw, 100 / sw];
    };
    b.addEventListener("pointerdown", function (e) {
      if (e.target.closest(".lay-done")) return; e.preventDefault(); e.stopPropagation();
      drag = { x: e.clientX, y: e.clientY, s0: o.s, w: el.getBoundingClientRect().width / o.s, move: !e.target.closest(".lay-grip"), dx0: o.dx || 0, dy0: o.dy || 0, u: unit() };
      b.setPointerCapture(e.pointerId);
    });
    b.addEventListener("pointermove", function (e) {
      if (!drag) return;
      if (drag.move) {
        o.dx = Math.round((drag.dx0 + (e.clientX - drag.x) * drag.u[0]) * 10) / 10; o.dy = Math.round((drag.dy0 + (e.clientY - drag.y) * drag.u[1]) * 10) / 10;
        if (svg) el.setAttribute("transform", pieceT(el, o)); else { var sw = sc.getBoundingClientRect().width; el.style.translate = (o.dx * sw / 100) + "px " + (o.dy * sw / 100) + "px"; }
        place(); return;
      }
      o.s = Math.max(.3, Math.min(3, Math.round(drag.s0 * (1 + 2 * (e.clientX - drag.x) / Math.max(40, drag.w * drag.s0)) * 100) / 100)); show();
    });
    b.addEventListener("pointerup", function () { drag = null; });
    var done = function () { document.removeEventListener("pointerdown", outside, true); b.remove(); var N = Object.assign({}, (((D.layout || {}).scenes || {})[key]) || {}); N[k] = o; saveLayout(key, N); };
    var outside = function (e) { if (!b.contains(e.target)) done(); };
    b.querySelector(".lay-done").addEventListener("click", function (e) { e.stopPropagation(); done(); });
    setTimeout(function () { document.addEventListener("pointerdown", outside, true); }, 0);
  }
  // the piece whose outline holds this point (the smallest one), for drawings that are mostly empty inside
  function pieceAt(sc, x, y) {
    var best = null, area = Infinity;
    Array.prototype.forEach.call(sc.querySelectorAll("[data-lk]"), function (p) {
      if (p.classList.contains("lay-hidden") || p.classList.contains("lay-deleted")) return;
      var r = p.getBoundingClientRect(); if (x < r.left || x > r.right || y < r.top || y > r.bottom) return;
      var a = r.width * r.height; if (a < area) { area = a; best = p; }
    });
    return best;
  }
  function applyLayout(root) {
    tidySoon(1200);
    var all = ((D.layout || {}).scenes) || {};
    Array.prototype.forEach.call(root.querySelectorAll("[data-scene]"), function (sc) {
      var L = all[layKey(sc)] || {};
      layPieces(sc).forEach(function (el) {
        var k = pieceKey(el, sc), o = L[k];
        el.setAttribute("data-lk", k);
        if (!o) return;
        if (o.del) { el.classList.add("lay-deleted"); return; }
        if (o.hide) { el.classList.add("lay-hidden"); return; }
        if (el.namespaceURI === "http://www.w3.org/2000/svg") {
          if (!el.hasAttribute("data-t0")) el.setAttribute("data-t0", el.getAttribute("transform") || "");
          el.setAttribute("transform", pieceT(el, o));
        } else { var sw = sc.getBoundingClientRect().width; el.style.translate = ((o.dx || 0) * sw / 100) + "px " + ((o.dy || 0) * sw / 100) + "px"; el.style.scale = o.s ? String(o.s) : ""; }   // % of the picture's width, both ways
      });
      var bx = L.__box; sc.style.transform = bx ? "translate(" + (bx.dx || 0) + "%, " + (bx.dy || 0) + "%) scale(" + (bx.s || 1) + ")" : ""; sc.style.transformOrigin = bx ? "50% 0" : "";
      sc.classList.toggle("arranging", !!STATE.arrange && EDIT);
      // a page's main picture is never hidden whole (only the old extra scenes can be)
      sc.classList.toggle("lay-off", !!L.__hide && !sc.matches(".gs-first, .lib-hall, .lv2, .vw, .sc-house, .kn-wrap, .desk-cal, .bubble, .cs-mailbox-wrap, .cs-phone, .room-wrap"));
      if (EDIT && !sc.querySelector(":scope > .lay-whole")) {
        var b = document.createElement("button"); b.type = "button"; b.className = "mini-btn lay-whole";
        b.textContent = L.__hide ? "Show this picture again" : "Hide this whole picture";
        var rb = document.createElement("button"); rb.type = "button"; rb.className = "mini-btn lay-whole lay-reset"; rb.textContent = "Put it back as it was";
        rb.addEventListener("pointerdown", function (e) { e.stopPropagation(); });
        rb.addEventListener("click", function (e) { e.preventDefault(); e.stopPropagation(); saveLayout(layKey(sc), {}); draw(true); });
        sc.appendChild(rb);
        b.addEventListener("pointerdown", function (e) { e.stopPropagation(); });
        b.addEventListener("click", function (e) {
          e.preventDefault(); e.stopPropagation();
          var key = layKey(sc), M = Object.assign({}, (((D.layout || {}).scenes || {})[key]) || {});
          if (M.__hide) delete M.__hide; else M.__hide = true;
          saveLayout(key, M); draw(true);
        });
        sc.appendChild(b);
      }
    });
  }
  function placePiece(el, sc, o) {
    if (el.namespaceURI === "http://www.w3.org/2000/svg") { if (!el.hasAttribute("data-t0")) el.setAttribute("data-t0", el.getAttribute("transform") || ""); el.setAttribute("transform", pieceT(el, o)); }
    else { var sw = sc.getBoundingClientRect().width; el.style.translate = ((o.dx || 0) * sw / 100) + "px " + ((o.dy || 0) * sw / 100) + "px"; el.style.scale = o.s ? String(o.s) : ""; }
  }
  function tidyScene(sc) {
    var key = layKey(sc), L0 = (((D.layout || {}).scenes || {})[key]); if (!L0) return false;
    var L = JSON.parse(JSON.stringify(L0)), S = sc.getBoundingClientRect(); if (!S.width || !S.height) return false;
    var ps = layPieces(sc).filter(function (el) { return !el.classList.contains("lay-deleted") && !el.classList.contains("lay-hidden") && el.getClientRects().length; });
    ps = ps.filter(function (el) { return !ps.some(function (o) { return o !== el && o.contains(el); }); });
    if (ps.length < 1) return false;
    var px = function (el) {   // screen px per stored unit
      if (el.namespaceURI === "http://www.w3.org/2000/svg") { var sv = el.ownerSVGElement, vb = sv.viewBox.baseVal, r = sv.getBoundingClientRect(); return vb && vb.width ? [r.width / vb.width, r.height / vb.height] : [1, 1]; }
      return [S.width / 100, S.width / 100];
    };
    var info = ps.map(function (el) {
      var o = L[el.getAttribute("data-lk")] || {}, r = el.getBoundingClientRect(), k = px(el), s = o.s || 1;
      var cx = (r.left + r.right) / 2 - (o.dx || 0) * k[0], cy = (r.top + r.bottom) / 2 - (o.dy || 0) * k[1], w = r.width / s, h = r.height / s;
      return { el: el, o: o, k: k, moved: !!(o.dx || o.dy || (o.s && o.s !== 1)), r: { l: r.left, t: r.top, r: r.right, b: r.bottom }, r0: { l: cx - w / 2, t: cy - h / 2, r: cx + w / 2, b: cy + h / 2 } };
    });
    var hit = function (a, b, g) { return a.l < b.r + g && b.l < a.r + g && a.t < b.b + g && b.t < a.b + g; };
    var shift = function (p, x, y) { p.r.l += x; p.r.r += x; p.r.t += y; p.r.b += y; p.o.dx = Math.round(((p.o.dx || 0) + x / p.k[0]) * 10) / 10; p.o.dy = Math.round(((p.o.dy || 0) + y / p.k[1]) * 10) / 10; p.fixed = true; };
    // the room a picture has: its own box, or as far as its pieces reached as drawn (some drawings run past their box on purpose)
    var U0 = info.reduce(function (u, p) { return { l: Math.min(u.l, p.r0.l), r: Math.max(u.r, p.r0.r), t: Math.min(u.t, p.r0.t), b: Math.max(u.b, p.r0.b) }; }, { l: 1e9, r: -1e9, t: 1e9, b: -1e9 });
    var B = { l: Math.min(S.left, U0.l), r: Math.max(S.right, U0.r), t: Math.min(S.top, U0.t), b: Math.max(S.bottom, U0.b) }, BW = B.r - B.l, BH = B.b - B.t;
    var G = 8, changed = false;
    for (var round = 0; round < 6; round++) {
      var any = false;
      info.forEach(function (p) {
        if (!p.moved) return;
        // too big for its picture: smaller, about its middle
        var W = p.r.r - p.r.l, H = p.r.b - p.r.t;
        if (W > BW * 0.98 || H > BH * 1.02) {
          var f = Math.min(BW * 0.9 / W, BH * 0.95 / H), cx = (p.r.l + p.r.r) / 2, cy = (p.r.t + p.r.b) / 2;
          p.o.s = Math.max(0.3, Math.round((p.o.s || 1) * f * 100) / 100); W *= f; H *= f;
          p.r = { l: cx - W / 2, r: cx + W / 2, t: cy - H / 2, b: cy + H / 2 }; p.fixed = true; any = true;
        }
        // run out of its picture: back inside
        var ox = p.r.l < B.l ? B.l - p.r.l : p.r.r > B.r ? B.r - p.r.r : 0;
        var oy = p.r.t < B.t - 4 ? B.t - p.r.t : p.r.b > B.b + 4 ? B.b - p.r.b : 0;
        if (Math.abs(ox) > 1 || Math.abs(oy) > 1) { shift(p, ox, oy); any = true; }
        // now covering (or crowding) something it was clear of where it was drawn: step aside the shorter way
        info.forEach(function (q) {
          if (q === p || !hit(p.r, q.r, 0) || hit(p.r0, q.r0, G + 4)) return;
          if (q.moved && q.fixed && info.indexOf(q) < info.indexOf(p)) return;
          var right = q.r.r + G - p.r.l, left = p.r.r + G - q.r.l, down = q.r.b + G - p.r.t, up = p.r.b + G - q.r.t;
          var m = Math.min(right, left, down, up);
          if (m > BW * 0.3) return;
          if (m === right) shift(p, right, 0); else if (m === left) shift(p, -left, 0); else if (m === down) shift(p, 0, down); else shift(p, 0, -up);
          any = true;
        });
      });
      if (!any) break; changed = true;
    }
    // the whole picture leaning left or right more than it did as drawn: bring it back to the middle
    var U = info.reduce(function (u, p) { return { l: Math.min(u.l, p.r.l), r: Math.max(u.r, p.r.r) }; }, { l: 1e9, r: -1e9 });
    var mid = (S.left + S.right) / 2, dNow = (U.l + U.r) / 2 - mid, d0 = (U0.l + U0.r) / 2 - mid;
    if (Object.keys(L).some(function (k) { return k.indexOf("__") !== 0; }) && Math.abs(dNow) > S.width * 0.06 && Math.abs(dNow) > Math.abs(d0) + S.width * 0.03) {
      info.forEach(function (p) { shift(p, -dNow, 0); });
      changed = true;
    }
    if (!changed) return false;
    info.forEach(function (p) { if (p.fixed) { L[p.el.getAttribute("data-lk")] = { dx: p.o.dx || 0, dy: p.o.dy || 0, s: p.o.s && p.o.s !== 1 ? p.o.s : undefined }; placePiece(p.el, sc, p.o); } });
    if (JSON.stringify(L) === JSON.stringify(L0)) return false;
    (window.__tidied = window.__tidied || []).push(key);
    if (OWNER && EDIT) saveLayout(key, L); else { D.layout.scenes[key] = L; }
    return true;
  }
  function tidyAll() {
    if (LAY || document.querySelector(".lay-box, .lay-size")) return;
    Array.prototype.forEach.call(document.querySelectorAll("#main [data-scene]"), function (sc) { try { if (tidyScene(sc)) follow && Array.prototype.forEach.call(sc.querySelectorAll("[data-lk]"), function () {}); } catch (e) {} });
  }
  var TIDY_T = 0;
  function tidySoon() { /* no automatic tidying: you arrange things yourself, then press ✓ */ }
  // move or resize a whole picture (or a block on the home page): drag inside the dashed box to move it, drag its corner
  // to make it bigger or smaller; ✓ or a click outside to finish. Kept in layout.json as __box
  function boxMode(sc) {
    var old = document.querySelector(".lay-box"); if (old) old.remove();
    var key = layKey(sc), b = document.createElement("div"); b.className = "lay-box";
    b.innerHTML = '<span class="lay-grip" title="Drag to resize"></span><button type="button" class="lay-done" title="Done" aria-label="Done"><svg viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' + MENU_ICON.Done + "</g></svg></button>";
    document.body.appendChild(b);
    var place = function () { var r = sc.getBoundingClientRect(); b.style.left = r.left + window.scrollX + "px"; b.style.top = r.top + window.scrollY + "px"; b.style.width = r.width + "px"; b.style.height = r.height + "px"; };
    place();
    var M = Object.assign({}, (((D.layout || {}).scenes || {})[key]) || {}), bx = Object.assign({ dx: 0, dy: 0, s: 1 }, M.__box || {}), start = JSON.stringify(M);
    var show = function () { sc.style.transform = "translate(" + bx.dx + "%, " + bx.dy + "%) scale(" + bx.s + ")"; sc.style.transformOrigin = "50% 0"; place(); };
    var drag = null;
    b.addEventListener("pointerdown", function (e) {
      if (e.target.closest(".lay-done")) return;
      e.preventDefault(); e.stopPropagation();
      var w = sc.offsetWidth, h = sc.offsetHeight;
      drag = { x: e.clientX, y: e.clientY, grip: !!e.target.closest(".lay-grip"), b0: Object.assign({}, bx), w: w, h: h };
      b.setPointerCapture(e.pointerId);
    });
    b.addEventListener("pointermove", function (e) {
      if (!drag) return;
      var dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (drag.grip) bx.s = Math.max(.4, Math.min(1.8, Math.round((drag.b0.s * (1 + dx / (drag.w * drag.b0.s / 2))) * 100) / 100));
      else { bx.dx = Math.round((drag.b0.dx + dx / drag.w * 100) * 10) / 10; bx.dy = Math.round((drag.b0.dy + dy / drag.h * 100) * 10) / 10; }
      show();
    });
    var finish = function () { drag = null; };
    b.addEventListener("pointerup", finish);
    var done = function () {
      document.removeEventListener("pointerdown", outside, true); b.remove();
      var N = Object.assign({}, (((D.layout || {}).scenes || {})[key]) || {}); N.__box = bx;
      if (JSON.stringify(N) !== start) saveLayout(key, N);
    };
    var outside = function (e) { if (!b.contains(e.target)) done(); };
    b.querySelector(".lay-done").addEventListener("click", function (e) { e.stopPropagation(); done(); });
    setTimeout(function () { document.addEventListener("pointerdown", outside, true); }, 0);
  }
  var UNDO = [], REDO = [];
  // arranging is kept on this computer only until you press ✓ at the top right: then everything is saved together.
  // ✕ puts the page back as it was before. A refresh never loses what you haven't saved yet
  function layPend() { try { return JSON.parse(localStorage.getItem("alyx-lay-pending") || "{}"); } catch (e) { return {}; } }
  function layPendSet(p) { try { localStorage.setItem("alyx-lay-pending", JSON.stringify(p)); } catch (e) {} }
  function saveLayout(key, L, noHist) {
    var before = (((D.layout || {}).scenes || {})[key]) || {};
    if (JSON.stringify(L || {}) === JSON.stringify(before)) return;   // nothing really changed: no save button
    if (!noHist) { UNDO.push([key, JSON.stringify(before)]); REDO = []; }
    D.layout = D.layout || { scenes: {} }; D.layout.scenes = D.layout.scenes || {}; D.layout.scenes[key] = L;
    var p = layPend(), cur = p[key];
    if (!cur || cur.sent) p[key] = { L: L, t: Date.now(), base: before, prevSent: cur && cur.sent ? cur.L : null };
    else { cur.L = L; cur.t = Date.now(); }
    layPendSet(p); saveBar.touched = true; saveBar();
  }
  function saveBar() {
    // only on the page you changed (and only after you changed something in this visit)
    var p = layPend(), keys = Object.keys(p).filter(function (k) { return !p[k].sent && (k.indexOf(PAGE + "/") === 0 || k === "site/back") && JSON.stringify(p[k].L || {}) !== JSON.stringify(p[k].base || {}); });
    var bar = document.querySelector(".lay-save");
    if (!EDIT || !keys.length || !saveBar.touched) { if (bar) bar.remove(); return; }
    if (!bar) {
      bar = document.createElement("div"); bar.className = "lay-save";
      bar.innerHTML = '<span class="lay-save-n"></span>' +
        '<button type="button" class="lay-save-no" title="Undo all unsaved changes" aria-label="Undo all unsaved changes"><svg viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6 L18 18 M18 6 L6 18"/></g></svg></button>' +
        '<button type="button" class="lay-save-ok" title="Save everything" aria-label="Save everything"><svg viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5 L10 17 L19 7"/></g></svg></button>';
      document.body.appendChild(bar);
      bar.querySelector(".lay-save-ok").addEventListener("click", function () {
        var q = layPend(), map = {}; Object.keys(q).forEach(function (k) { if (!q[k].sent) map[k] = q[k].L; });
        bar.classList.add("busy");
        withEditor(function () {
          window.AlyxEditor.saveLayouts(map, editorCtx()).then(function () {
            var r = layPend(); Object.keys(map).forEach(function (k) { if (r[k] && JSON.stringify(r[k].L) === JSON.stringify(map[k])) r[k].sent = true; });
            layPendSet(r); bar.classList.remove("busy"); saveBar();
          }).catch(function () { bar.classList.remove("busy"); toast("Couldn't save just now — nothing is lost; press ✓ again in a moment."); });
        });
      });
      bar.querySelector(".lay-save-no").addEventListener("click", function () {
        var q = layPend();
        Object.keys(q).forEach(function (k) {
          if (q[k].sent) return;
          if (q[k].prevSent) { D.layout.scenes[k] = q[k].prevSent; q[k] = { L: q[k].prevSent, t: Date.now(), sent: true }; }
          else { D.layout.scenes[k] = q[k].base || {}; delete q[k]; }
        });
        layPendSet(q); UNDO = []; REDO = []; draw(true);
      });
    }
    bar.querySelector(".lay-save-n").textContent = "Not saved yet";
  }
  var LAY = null, PB = null, PBel = null, PBt = 0;
  function pieceBar() {
    if (PB) return PB;
    PB = document.createElement("div"); PB.className = "piece-bar"; PB.hidden = true;
    PB.innerHTML = '<button type="button" class="pb-move" title="Drag to move">✥</button><button type="button" class="pb-hide" title="Hide this">Hide</button>';
    document.body.appendChild(PB);
    PB.addEventListener("mouseenter", function () { clearTimeout(PBt); });
    PB.addEventListener("mouseleave", function () { PBt = setTimeout(function () { PB.hidden = true; }, 400); });
    PB.querySelector(".pb-move").addEventListener("pointerdown", function (e) { if (PBel) { e.preventDefault(); startLay(PBel, e); } });
    PB.querySelector(".pb-hide").addEventListener("click", function () {
      if (!PBel) return; var sc = PBel.closest("[data-scene]"), key = layKey(sc), L = Object.assign({}, (((D.layout || {}).scenes || {})[key]) || {});
      L[PBel.getAttribute("data-lk")] = { hide: true }; PBel.classList.add("lay-hidden"); saveLayout(key, L); PB.hidden = true;
    });
    return PB;
  }
  app.addEventListener("mouseover", function (e) {
    if (true || !EDIT || LAY) return;
    var el = e.target.closest && e.target.closest("[data-scene] [data-lk]"); if (!el) return;
    clearTimeout(PBt); PBel = el; var r = el.getBoundingClientRect(), b = pieceBar();
    b.hidden = false; b.style.left = Math.max(4, r.right - 6) + "px"; b.style.top = Math.max(4, r.top - 30) + "px";
    Array.prototype.forEach.call(app.querySelectorAll(".lay-sel"), function (x) { x.classList.remove("lay-sel"); }); el.classList.add("lay-sel");
  });
  app.addEventListener("mouseout", function (e) {
    var el = e.target.closest && e.target.closest("[data-scene] [data-lk]"); if (!el || !PB) return;
    PBt = setTimeout(function () { PB.hidden = true; el.classList.remove("lay-sel"); }, 500);
  });
  window.addEventListener("scroll", function () { if (PB) PB.hidden = true; }, { passive: true });
  app.addEventListener("click", function (e) {
    var k = e.target.closest && e.target.closest(".cs-room .ph-k"); if (!k) return;
    STATE.dialed = ((STATE.dialed || "") + k.getAttribute("data-d")).slice(-14);
    var sc = document.querySelector(".cs-room .ph-screen"); if (sc) sc.innerHTML = esc(STATE.dialed) + '<span class="ph-cur">_</span>';
    k.classList.add("down"); setTimeout(function () { k.classList.remove("down"); }, 160);
  });
  app.addEventListener("dragstart", function (e) { if (EDIT && e.target.closest && e.target.closest("[data-scene]")) e.preventDefault(); });
  function startLay(el, e) {
    var sc = el.closest("[data-scene]"), svg = el.ownerSVGElement, r = (svg || sc).getBoundingClientRect(), vb = svg && svg.viewBox.baseVal;
    var L = (((D.layout || {}).scenes || {})[layKey(sc)]) || {}, o = L[el.getAttribute("data-lk")] || {};
    LAY = { el: el, sc: sc, x: e.clientX, y: e.clientY, moved: false, svg: svg, kx: svg ? vb.width / r.width : 100 / sc.getBoundingClientRect().width,
      ky: svg ? vb.height / r.height : 100 / sc.getBoundingClientRect().width, dx0: o.dx || 0, dy0: o.dy || 0, s: o.s };
    if (PB) PB.hidden = true;
  }
  var WD = null;
  app.addEventListener("pointerdown", function (e) {
    if (!EDIT || e.button !== 0 || !e.target.closest) return;
    var wsc = e.target.closest(WHOLE);
    if (!wsc || !wsc.hasAttribute("data-scene") || e.target.closest("input, textarea, button, a, select, [contenteditable], .dbl-menu")) return;
    var bx = ((((D.layout || {}).scenes || {})[layKey(wsc)]) || {}).__box || {}, r = wsc.getBoundingClientRect(), s0 = bx.s || 1;
    WD = { sc: wsc, x: e.clientX, y: e.clientY, dx0: bx.dx || 0, dy0: bx.dy || 0, s: s0, w: r.width / s0, h: r.height / s0, go: false };
  });
  window.addEventListener("pointermove", function (e) {
    if (!WD) return;
    var mx = e.clientX - WD.x, my = e.clientY - WD.y;
    if (!WD.go && Math.abs(mx) + Math.abs(my) < 7) return; WD.go = true;
    WD.dx = Math.round((WD.dx0 + mx / WD.w * 100) * 10) / 10; WD.dy = Math.round((WD.dy0 + my / WD.h * 100) * 10) / 10;
    WD.sc.style.transform = "translate(" + WD.dx + "%, " + WD.dy + "%) scale(" + WD.s + ")"; WD.sc.style.transformOrigin = "50% 0";
  });
  window.addEventListener("pointerup", function () {
    if (!WD) return; var d = WD; WD = null; if (!d.go) return;
    CLK.drag = Date.now();
    var key = layKey(d.sc), L = Object.assign({}, (((D.layout || {}).scenes || {})[key]) || {});
    L.__box = { dx: d.dx, dy: d.dy, s: d.s }; saveLayout(key, L);
  });
  app.addEventListener("pointerdown", function (e) {
    if (!EDIT || e.button !== 0) return;
    var pc = e.target.closest && e.target.closest("[data-scene] [data-lk]");
    if (!pc && e.target.closest) {
      var sc0 = e.target.closest("[data-scene]"), fz = e.target.closest("[data-follow]");
      if (sc0 && fz) pc = sc0.querySelector('[data-part="' + fz.getAttribute("data-follow") + '"]');
      else if (sc0 && !e.target.closest("a[href], button, input, textarea, .lib-shelf, .dv-screen, iframe")) pc = pieceAt(sc0, e.clientX, e.clientY);
    }
    if (pc && !e.target.closest(".dbl-menu")) { startLay(pc, e); LAY.soft = true; }
  });
  app.addEventListener("pointerdown", function (e) {
    if (!EDIT || !STATE.arrange) return;
    var sc = e.target.closest && e.target.closest("[data-scene]"); if (!sc) return;
    var el = e.target.closest("[data-lk]"); if (!el || !sc.contains(el)) return;
    e.preventDefault();
    var svg = el.ownerSVGElement, r = (svg || sc).getBoundingClientRect(), vb = svg && svg.viewBox.baseVal;
    var L = (((D.layout || {}).scenes || {})[layKey(sc)]) || {}, o = L[el.getAttribute("data-lk")] || {};
    LAY = { el: el, sc: sc, x: e.clientX, y: e.clientY, moved: false, svg: svg, kx: svg ? vb.width / r.width : 100 / sc.getBoundingClientRect().width,
      ky: svg ? vb.height / r.height : 100 / sc.getBoundingClientRect().width, dx0: o.dx || 0, dy0: o.dy || 0 };
    Array.prototype.forEach.call(app.querySelectorAll(".lay-sel"), function (x) { x.classList.remove("lay-sel"); });
    el.classList.add("lay-sel"); layBar(el, sc);
  });
  window.addEventListener("pointermove", function (e) {
    if (!LAY) return;
    var dx = (e.clientX - LAY.x) * LAY.kx, dy = (e.clientY - LAY.y) * LAY.ky;
    if (!LAY.moved && Math.abs(e.clientX - LAY.x) + Math.abs(e.clientY - LAY.y) < (LAY.soft ? 7 : 4)) return;
    LAY.moved = true; LAY.dx = LAY.dx0 + dx; LAY.dy = LAY.dy0 + dy;
    var el = LAY.el;
    if (LAY.svg) { if (!el.hasAttribute("data-t0")) el.setAttribute("data-t0", el.getAttribute("transform") || ""); el.setAttribute("transform", pieceT(el, { dx: LAY.dx, dy: LAY.dy, s: LAY.s })); }
    else { var sw = LAY.sc.getBoundingClientRect().width; el.style.translate = (LAY.dx * sw / 100) + "px " + (LAY.dy * sw / 100) + "px"; }
  });
  // while arranging, tapping a picture's pieces doesn't open anything
  app.addEventListener("click", function (e) { if (EDIT && STATE.arrange && e.target.closest && e.target.closest("[data-scene] [data-lk]")) { e.preventDefault(); e.stopPropagation(); } }, true);
  window.addEventListener("pointerup", function () {
    if (!LAY) return; var d = LAY; LAY = null;
    if (!d.moved) return;
    CLK.drag = Date.now();
    var key = layKey(d.sc), L = Object.assign({}, (((D.layout || {}).scenes || {})[key]) || {});
    L[d.el.getAttribute("data-lk")] = { dx: Math.round(d.dx * 10) / 10, dy: Math.round(d.dy * 10) / 10, s: d.s || undefined };
    saveLayout(key, L);
    tidySoon(1500);
  });
  // a small bar by the piece you picked: hide it, or put everything in this picture back
  function layBar(el, sc) {
    var old = document.querySelector(".lay-bar"); if (old) old.remove();
    var b = document.createElement("div"); b.className = "lay-bar";
    b.innerHTML = '<button type="button" class="mini-btn" data-lay="hide">Hide this</button><button type="button" class="mini-btn" data-lay="reset">Put this picture back as it was</button>';
    sc.appendChild(b);
    b.addEventListener("pointerdown", function (e) { e.stopPropagation(); });
    b.addEventListener("click", function (e) {
      var w = e.target.getAttribute("data-lay"), key = layKey(sc), L = Object.assign({}, (((D.layout || {}).scenes || {})[key]) || {});
      if (w === "hide") { L[el.getAttribute("data-lk")] = { hide: true }; el.classList.add("lay-hidden"); }
      if (w === "reset") { L = {}; }
      saveLayout(key, L); if (w === "reset") draw(true);
      b.remove();
    });
  }

  /* ---------- Gift Shop: a train table, a station bench, a canvas tote, the shop's rail ---------- */
  var GS = (function () {
    var W = function (body) { return '<svg class="doodle gs-draw" viewBox="0 0 600 420" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1.15" stroke-linecap="round" stroke-linejoin="round">' + body + "</g></svg>"; };
    return {
      // a British train: a big window with hills going by, a little table, a coffee
      train: W('<rect x="90" y="40" width="420" height="190" rx="40"/><path d="M110 190 Q180 140 250 176 Q330 120 420 168 Q460 150 490 170" stroke-width=".9"/>' +
        '<path d="M150 150 V116"/><circle cx="150" cy="104" r="16" stroke-width=".9"/><path d="M380 120 l40 -8 M396 128 l30 -6" stroke-width=".7"/>' +
        '<path d="M60 280 Q60 250 90 250 H120 V380"/><path d="M540 280 Q540 250 510 250 H480 V380"/>' +
        '<path d="M150 292 H450 Q458 292 456 300 L452 306 H148 L144 300 Q142 292 150 292 Z" fill="var(--paper)"/><path d="M300 306 V400 M260 400 H340"/>' +
        '<path d="M188 290 l-3 -26 h22 l-3 26" fill="var(--paper)"/><path d="M207 270 q10 0 8 8 q-2 6 -10 4"/><path d="M190 256 q-4 -8 0 -14 M198 256 q-4 -8 0 -14" stroke-width=".7"/>'),
      // a station: the big arched roof, the clock, a bench
      station: W('<path d="M30 230 Q30 30 300 30 Q570 30 570 230"/><path d="M90 230 Q90 80 300 80 Q510 80 510 230" stroke-width=".8"/>' +
        '<path d="M300 30 V230 M160 52 V230 M440 52 V230" stroke-width=".6"/><path d="M300 92 V110"/><circle cx="300" cy="134" r="24" fill="var(--paper)"/><path d="M300 134 V120 M300 134 L310 140" stroke-width=".9"/>' +
        '<path d="M110 300 Q110 290 120 290 H480 Q490 290 490 300 V312 H110 Z" fill="var(--paper)"/><path d="M120 262 H480 V290 H120 Z" fill="var(--paper)"/>' +
        '<path d="M140 312 V398 M460 312 V398 M300 312 V398" />'),
      // a canvas tote bag
      tote: W('<path d="M150 190 L130 392 Q130 400 140 400 H460 Q470 400 470 392 L450 190 Z" fill="var(--paper)"/>' +
        '<path d="M210 190 Q210 70 300 70 Q390 70 390 190"/><path d="M228 190 Q228 88 300 88 Q372 88 372 190" stroke-width=".8"/>' +
        '<path d="M150 214 H450" stroke-width=".7" stroke-dasharray="4 6"/>'),
      // an airport gate: a big window with a plane going by, a row of steel seats
      airport: W('<rect x="60" y="40" width="480" height="160" rx="18"/><path d="M60 120 H540" stroke-width=".6"/><path d="M200 96 Q250 86 330 88 L356 70 H368 L360 90 Q392 92 400 98 Q392 104 360 106 L368 124 H356 L330 108 Q250 108 200 100 Z" fill="var(--paper)" stroke-width=".9"/>' +
        [92, 196, 300, 404].map(function (x) { return '<rect x="' + x + '" y="246" width="96" height="52" rx="14" fill="var(--paper)"/><path d="M' + (x + 14) + ' 262 h68 M' + (x + 14) + ' 274 h68 M' + (x + 14) + ' 286 h68" stroke-width=".6" stroke-dasharray="1 7"/><rect x="' + (x + 2) + '" y="300" width="92" height="16" rx="7" fill="var(--paper)"/>'; }).join("") +
        '<path d="M84 330 H516" stroke-width="1.4"/><path d="M120 330 V398 M480 330 V398 M100 398 H140 M460 398 H500"/>'),
      // the Underground: a tiled tunnel, the sign, a bench with a backpack on it
      tube: W('<path d="M40 340 V200 Q40 40 300 40 Q560 40 560 200 V340"/><path d="M76 340 V204 Q76 76 300 76 Q524 76 524 204 V340" stroke-width=".6" stroke-dasharray="14 10"/>' +
        '<rect x="200" y="112" width="200" height="40" rx="20" fill="var(--paper)"/><path d="M226 132 H374" stroke-width="2.2"/><circle cx="300" cy="132" r="14" stroke-width="1.6"/>' +
        '<path d="M60 340 H540" stroke-width="1.3"/><path d="M60 352 H540" stroke-width=".6" stroke-dasharray="4 8"/>' +
        '<path d="M120 300 H300 M134 300 V336 M286 300 V336" /><path d="M118 300 Q118 290 128 290 H292 Q302 290 302 300" fill="var(--paper)"/>' +
        '<path d="M170 290 Q160 236 186 222 Q210 212 234 222 Q256 236 248 290 Z" fill="var(--paper)"/><path d="M186 224 Q210 200 234 224" stroke-width=".9"/><rect x="186" y="254" width="46" height="26" rx="8" stroke-width=".9"/><path d="M176 240 Q164 262 172 288" stroke-width=".8"/>'),
      // the shop's rail: hangers, a shelf for hats and bags
      rail: W('<path d="M60 70 H540 M80 70 V400 M520 70 V400"/>' +
        [150, 246, 342, 438].map(function (x) { return '<path d="M' + x + ' 70 q0 -12 8 -12 q8 0 8 8 q0 8 -8 12 l-46 22 h92 l-46 -22"/>'; }).join("") +
        '<path d="M100 330 H500 M100 330 V400 M500 330 V400"/>' +
        '<path d="M140 330 Q140 300 170 300 Q200 300 200 330 M128 330 H212" stroke-width=".9"/><path d="M380 330 l6 -34 h44 l6 34 z M396 296 q12 -18 24 0" stroke-width=".9"/>')
    };
  })();

  /* ---------- Serial: the white house — a sunny study on the left, a bedroom at night on the right ---------- */
  var SERIAL_HOUSE = '<svg class="doodle sc-draw" viewBox="0 0 1200 560" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1.15" stroke-linecap="round" stroke-linejoin="round">' +
    // day: a floor-to-ceiling window onto a lovely garden — far hills, a tree, birds, the smiling sun, white double lilies
    '<path d="M30 512 V100 Q30 24 165 24 Q300 24 300 100 V512"/><path d="M165 24 V512 M30 210 H300" stroke-width=".9"/>' +
    '<path d="M30 318 Q90 286 150 304 Q214 280 300 312" stroke-width=".9"/><path d="M30 346 Q120 328 210 344 Q260 336 300 344" stroke-width=".8"/>' +
    '<path d="M88 316 Q86 292 90 262"/><path d="M52 236 Q48 214 66 206 Q70 186 92 188 Q110 180 122 196 Q140 200 136 222 Q142 240 124 248 Q116 262 96 258 Q76 266 64 254 Q48 252 52 236 Z" fill="var(--paper)"/>' +
    '<circle cx="246" cy="104" r="20"/><circle cx="239" cy="100" r="1.8" fill="currentColor"/><circle cx="253" cy="100" r="1.8" fill="currentColor"/><path d="M237 109 q9 8 18 0" stroke-width=".9"/>' +
    '<path d="M214 72 l-8 -6 M246 66 v-10 M278 72 l8 -6 M286 104 h10 M206 104 h-10" stroke-width=".9"/>' +
    '<path d="M196 150 q6 -6 12 0 q6 -6 12 0 M226 172 q5 -5 10 0 q5 -5 10 0" stroke-width=".9"/>' +
    '<path d="M92 512 Q98 461 92 418"/><path d="M94 470 Q70 454 62 440 Q78 450 94 470" fill="var(--paper)" stroke-width=".8"/><path d="M92.0 410.0 Q105.9 389.6 117.6 405.5 Q112.0 424.5 92.0 410.0 M92.0 410.0 Q116.6 411.8 108.7 429.9 Q89.5 434.6 92.0 410.0 M92.0 410.0 Q102.8 432.2 83.1 434.4 Q69.5 420.1 92.0 410.0 M92.0 410.0 Q78.1 430.4 66.4 414.5 Q72.0 395.5 92.0 410.0 M92.0 410.0 Q67.4 408.2 75.3 390.1 Q94.5 385.4 92.0 410.0 M92.0 410.0 Q81.2 387.8 100.9 385.6 Q114.5 399.9 92.0 410.0" fill="var(--paper)"/><path d="M92.0 410.0 Q99.6 408.1 104.2 414.4 Q96.5 416.3 92.0 410.0 M92.0 410.0 Q96.2 416.6 91.5 423.0 Q87.4 416.3 92.0 410.0 M92.0 410.0 Q87.0 416.0 79.5 413.6 Q84.6 407.5 92.0 410.0 M92.0 410.0 Q84.7 407.1 84.7 399.2 Q92.1 402.2 92.0 410.0 M92.0 410.0 Q92.5 402.2 100.0 399.8 Q99.4 407.6 92.0 410.0" fill="var(--paper)" stroke-width=".8"/><circle cx="102.9" cy="409.6" r="1.1" fill="currentColor"/><circle cx="97.8" cy="419.3" r="1.1" fill="currentColor"/><circle cx="86.9" cy="419.6" r="1.1" fill="currentColor"/><circle cx="81.1" cy="410.4" r="1.1" fill="currentColor"/><circle cx="86.2" cy="400.7" r="1.1" fill="currentColor"/><circle cx="97.1" cy="400.4" r="1.1" fill="currentColor"/><circle cx="107.1" cy="404.5" r="1" fill="currentColor"/><circle cx="104.3" cy="420.4" r="1" fill="currentColor"/><circle cx="89.2" cy="425.9" r="1" fill="currentColor"/><circle cx="76.9" cy="415.5" r="1" fill="currentColor"/><circle cx="79.7" cy="399.6" r="1" fill="currentColor"/><circle cx="94.8" cy="394.1" r="1" fill="currentColor"/><path d="M170 512 Q174 448 168 392"/><path d="M170 444 Q146 428 138 414 Q154 424 170 444" fill="var(--paper)" stroke-width=".8"/><path d="M168.0 384.0 Q191.7 368.1 197.3 390.2 Q183.2 408.1 168.0 384.0 M168.0 384.0 Q193.6 396.6 177.3 412.5 Q154.7 409.2 168.0 384.0 M168.0 384.0 Q169.9 412.4 147.9 406.3 Q139.5 385.1 168.0 384.0 M168.0 384.0 Q144.3 399.9 138.7 377.8 Q152.8 359.9 168.0 384.0 M168.0 384.0 Q142.4 371.4 158.7 355.5 Q181.3 358.8 168.0 384.0 M168.0 384.0 Q166.1 355.6 188.1 361.7 Q196.5 382.9 168.0 384.0" fill="var(--paper)"/><path d="M168.0 384.0 Q176.9 385.2 179.1 394.0 Q170.1 392.7 168.0 384.0 M168.0 384.0 Q169.6 392.9 161.9 397.7 Q160.3 388.7 168.0 384.0 M168.0 384.0 Q160.1 388.3 153.1 382.4 Q161.1 378.2 168.0 384.0 M168.0 384.0 Q161.5 377.8 164.9 369.3 Q171.4 375.7 168.0 384.0 M168.0 384.0 Q171.9 375.9 181.0 376.5 Q177.0 384.7 168.0 384.0" fill="var(--paper)" stroke-width=".8"/><circle cx="179.8" cy="388.3" r="1.1" fill="currentColor"/><circle cx="170.2" cy="396.4" r="1.1" fill="currentColor"/><circle cx="158.3" cy="392.1" r="1.1" fill="currentColor"/><circle cx="156.2" cy="379.7" r="1.1" fill="currentColor"/><circle cx="165.8" cy="371.6" r="1.1" fill="currentColor"/><circle cx="177.7" cy="375.9" r="1.1" fill="currentColor"/><circle cx="186.6" cy="384.6" r="1" fill="currentColor"/><circle cx="176.7" cy="400.4" r="1" fill="currentColor"/><circle cx="158.1" cy="399.8" r="1" fill="currentColor"/><circle cx="149.4" cy="383.4" r="1" fill="currentColor"/><circle cx="159.3" cy="367.6" r="1" fill="currentColor"/><circle cx="177.9" cy="368.2" r="1" fill="currentColor"/><path d="M242 512 Q250 466 244 428"/><path d="M246 480 Q222 464 214 450 Q230 460 246 480" fill="var(--paper)" stroke-width=".8"/><path d="M244.0 420.0 Q258.7 402.6 267.9 418.3 Q261.0 435.2 244.0 420.0 M244.0 420.0 Q266.4 424.0 257.4 439.9 Q239.3 442.3 244.0 420.0 M244.0 420.0 Q251.7 441.4 233.5 441.6 Q222.3 427.1 244.0 420.0 M244.0 420.0 Q229.3 437.4 220.1 421.7 Q227.0 404.8 244.0 420.0 M244.0 420.0 Q221.6 416.0 230.6 400.1 Q248.7 397.7 244.0 420.0 M244.0 420.0 Q236.3 398.6 254.5 398.4 Q265.7 412.9 244.0 420.0" fill="var(--paper)"/><path d="M244.0 420.0 Q251.1 419.0 254.8 425.3 Q247.6 426.3 244.0 420.0 M244.0 420.0 Q247.2 426.5 242.3 431.9 Q239.1 425.3 244.0 420.0 M244.0 420.0 Q238.9 425.0 232.2 422.1 Q237.4 417.0 244.0 420.0 M244.0 420.0 Q237.6 416.7 238.4 409.4 Q244.8 412.8 244.0 420.0 M244.0 420.0 Q245.2 412.9 252.3 411.4 Q251.1 418.5 244.0 420.0" fill="var(--paper)" stroke-width=".8"/><circle cx="254.1" cy="420.7" r="1.1" fill="currentColor"/><circle cx="248.4" cy="429.1" r="1.1" fill="currentColor"/><circle cx="238.4" cy="428.4" r="1.1" fill="currentColor"/><circle cx="233.9" cy="419.3" r="1.1" fill="currentColor"/><circle cx="239.6" cy="410.9" r="1.1" fill="currentColor"/><circle cx="249.6" cy="411.6" r="1.1" fill="currentColor"/><circle cx="258.4" cy="416.4" r="1" fill="currentColor"/><circle cx="254.3" cy="430.7" r="1" fill="currentColor"/><circle cx="239.9" cy="434.3" r="1" fill="currentColor"/><circle cx="229.6" cy="423.6" r="1" fill="currentColor"/><circle cx="233.7" cy="409.3" r="1" fill="currentColor"/><circle cx="248.1" cy="405.7" r="1" fill="currentColor"/>' +
    // the armchair
    '<g transform="translate(24 0)"><path d="M316 452 Q306 340 336 330 H432 Q462 340 452 452" fill="var(--paper)"/><path d="M300 470 Q290 420 318 420 Q336 420 336 446 V470 Z" fill="var(--paper)"/><path d="M468 470 Q478 420 450 420 Q432 420 432 446 V470 Z" fill="var(--paper)"/>' +
    '<path d="M300 470 H468 Q474 490 460 492 H308 Q294 490 300 470 Z" fill="var(--paper)"/><path d="M318 492 l-4 20 M450 492 l4 20"/></g>' +
    // the little round table: milk tea, coffee, lemon tea, a slice of cake
    '<ellipse cx="546" cy="404" rx="70" ry="11" fill="var(--paper)"/><path d="M598 398 h14 M605 398 V374"/><path d="M594 374 L599 356 H611 L616 374 Z" fill="var(--paper)"/><path d="M540 415 V506 M512 510 Q540 498 568 510"/>' +
    '<path d="M500 398 l3 -26 h16 l3 26 z" fill="var(--paper)"/><path d="M513 372 l6 -16" stroke-width=".9"/><circle cx="507" cy="392" r="1.5"/><circle cx="514" cy="389" r="1.5"/><circle cx="511" cy="395" r="1.5"/>' +
    '<path d="M530 400 q0 -16 0 -16 h18 q0 16 -2 16 z" fill="var(--paper)"/><path d="M548 388 q8 0 6 6 q-2 4 -7 3"/><path d="M526 401 h26" stroke-width=".9"/><path d="M536 378 q-3 -6 0 -10 M542 378 q-3 -6 0 -10" stroke-width=".8"/>' +
    '<path d="M562 400 l2 -24 h14 l2 24 z" fill="var(--paper)"/><circle cx="578" cy="378" r="6" stroke-width=".9"/>' +
    '<path d="M552 404 l16 -10 l16 6 l-16 8 z" stroke-width=".9"/>' +
    // night: a small window with the moon and stars
    '<rect x="660" y="70" width="120" height="140" rx="60"/><path d="M736 110 q-30 12 -18 44 q12 22 40 12 q-32 -6 -22 -56 z"/>' +
    '<path d="M692 112 l2.5 5 l5 .8 l-3.8 3.4 l1 5 l-4.7 -2.6 l-4.7 2.6 l1 -5 l-3.8 -3.4 l5 -.8 z" stroke-width=".8"/><path d="M756 178 l2 4 l4 .6 l-3 2.7 l.8 4 l-3.8 -2 l-3.8 2 l.8 -4 l-3 -2.7 l4 -.6 z" stroke-width=".8"/>' +
    // the fireplace beside the bed, a little fire
    '<path d="M700 512 V334 H782 V512" fill="var(--paper)"/><path d="M692 334 H790"/><path d="M712 512 V420 Q712 384 741 384 Q770 384 770 420 V512" stroke-width=".9"/>' +
    '<path d="M726 500 q-12 -22 8 -40 q0 14 8 18 q4 -16 -2 -30 q24 16 14 52" /><path d="M722 506 l40 -8 M722 498 l40 8" stroke-width=".9"/>' +
    // the princess bed: canopy, ruffles, a pillow
    '<g transform="translate(-24 0)">' +
    '<path d="M930 40 Q874 44 846 70 Q862 150 830 260 M930 40 Q986 44 1014 70 Q998 150 1030 260"/><path d="M846 70 Q930 96 1014 70" stroke-width=".9"/><circle cx="930" cy="36" r="6"/>' +
    '<path d="M836 384 V300 Q836 262 930 262 Q1024 262 1024 300 V384" fill="var(--paper)"/>' +
    '<path d="M818 384 H1042 V430 H818 Z" fill="var(--paper)"/><path d="M818 430 q14 14 28 0 q14 14 28 0 q14 14 28 0 q14 14 28 0 q14 14 28 0 q14 14 28 0 q14 14 28 0 q14 14 28 0" />' +
    '<path d="M856 382 q0 -26 36 -26 q36 0 36 26" fill="var(--paper)"/><path d="M826 444 v62 M1034 444 v62"/>' +
    '</g>' +
    // the bath with candles on its rim, bath bombs on the floor, an aroma bottle on a stool of its own
    '<path d="M1030 404 H1150 Q1152 470 1108 478 H1072 Q1030 470 1030 404 Z" fill="var(--paper)"/><path d="M1024 404 H1156"/><path d="M1050 478 l-8 26 M1130 478 l8 26"/>' +
    [[1036, 382], [1050, 374]].map(function (p) { return '<rect x="' + p[0] + '" y="' + p[1] + '" width="9" height="' + (404 - p[1]) + '" rx="2" fill="var(--paper)"/><path d="M' + (p[0] + 4.5) + ' ' + (p[1] - 3) + ' q-4 -6 0 -12 q4 6 0 12" stroke-width=".8"/>'; }).join("") +
    '<path d="M1168 512 V480 H1196 V512"/><path d="M1173 480 Q1171 460 1182 454 Q1193 460 1191 480" fill="var(--paper)"/><path d="M1179 454 L1174 432 M1185 454 L1190 430" stroke-width=".8"/>' +
    '<circle cx="1082" cy="504" r="7"/><circle cx="1100" cy="506" r="6"/>' +
"</g></svg>";

  /* ---------- Connect: little drawn signs for each place (my own simple doodles, not the companies' logos) ---------- */
  function platformIcon(label) {
    var L = String(label).toLowerCase(), p;
    if (/^phone$|call|tel/.test(L)) p = '<path d="M9 6 Q6 6 6 9 Q7 19 16 25 Q20 27 23 26 Q26 25 26 22 L22 19 Q20 18 18 20 Q13 17 11 12 Q13 10 12 8 Z"/>';
    else if (/kindle/.test(L)) p = '<rect x="8" y="4" width="16" height="24" rx="3"/><rect x="11" y="7" width="10" height="13" rx="1"/><path d="M13 11 h6 M13 14 h6 M13 17 h4" stroke-width=".8"/><path d="M14 24 h4"/>';
    else if (/tiktok|douyin|抖音/.test(L)) p = '<path d="M14 6 V21 Q14 26 9 26 Q5 26 5 22 Q5 18 10 18 M14 6 Q16 11 22 12"/>';
    else if (/linkedin/.test(L)) p = '<rect x="5" y="5" width="22" height="22" rx="5"/><path d="M11 14 V22 M11 10 v.5 M16 22 V14 M16 17 Q16 14 19 14 Q22 14 22 17 V22"/>';
    else if (/pinterest/.test(L)) p = '<circle cx="16" cy="13" r="8"/><path d="M15 12 L12 27"/>';
    else if (/facebook/.test(L)) p = '<rect x="5" y="5" width="22" height="22" rx="5"/><path d="M19 27 V15 Q19 11 23 11 M15 17 H23"/>';
    else if (/wechat|微信/.test(L)) p = '<ellipse cx="13" cy="13" rx="9" ry="7"/><path d="M9 19 l-2 4 l5 -3"/><ellipse cx="21" cy="20" rx="7" ry="5.5"/>';
    else if (/substack|newsletter|blog/.test(L)) p = '<path d="M8 7 H24 M8 12 H24 M8 17 V27 L16 22 L24 27 V17 Z"/>';
    else if (/goodreads/.test(L)) p = '<path d="M16 10 q-5 -3 -10 -1 v14 q5 -2 10 1 q5 -3 10 -1 V9 q-5 -2 -10 1 v14"/><circle cx="21" cy="15" r="2" stroke-width=".9"/>';
    else if (/insta/.test(L)) p = '<rect x="5" y="7" width="22" height="18" rx="5"/><circle cx="16" cy="16" r="5"/><path d="M21 10 h2"/>';
    else if (/thread/.test(L)) p = '<path d="M8 22 q0 -12 9 -12 q7 0 7 6 q0 6 -7 6 q-4 0 -4 -3 q0 -3 5 -3 q6 0 6 4"/>';
    else if (/^x$|twitter/.test(L)) p = '<path d="M9 9 L23 23 M23 9 L9 23"/>';
    else if (/rednote|小红书/.test(L)) p = '<rect x="8" y="6" width="16" height="20" rx="3"/><path d="M12 12 h8 M12 16 h8 M12 20 h5"/>';
    else if (/weibo|微博/.test(L)) p = '<ellipse cx="15" cy="19" rx="9" ry="6"/><circle cx="14" cy="19" r="2"/><path d="M21 8 q4 1 4 5 M21 11 q2 0 2 2"/>';
    else if (/youtube/.test(L)) p = '<rect x="5" y="9" width="22" height="15" rx="5"/><path d="M14 13 v7 l6 -3.5 z"/>';
    else if (/bili/.test(L)) p = '<rect x="6" y="11" width="20" height="14" rx="4"/><path d="M11 6 l3 5 M21 6 l-3 5 M12 17 v2 M20 17 v2"/>';
    else if (/spotify|music/.test(L)) p = '<circle cx="16" cy="16" r="10"/><path d="M10 13 q6 -2 12 1 M11 17 q5 -1.5 9 1 M12 20.5 q4 -1 6 .5"/>';
    else if (/podcast/.test(L)) p = '<rect x="12" y="5" width="8" height="13" rx="4"/><path d="M8 15 q0 7 8 7 q8 0 8 -7 M16 22 v5 M12 27 h8"/>';
    else if (/宇宙|xiaoyuzhou|universe/.test(L)) p = '<circle cx="16" cy="16" r="6"/><ellipse cx="16" cy="16" rx="12" ry="4" transform="rotate(-20 16 16)"/>';
    else if (/amazon|shop|store/.test(L)) p = '<path d="M5 8 h4 l3 12 h12 l2 -8 H11"/><circle cx="13" cy="24" r="1.5"/><circle cx="22" cy="24" r="1.5"/>';
    else if (/book/.test(L)) p = '<path d="M16 10 q-5 -3 -10 -1 v14 q5 -2 10 1 q5 -3 10 -1 V9 q-5 -2 -10 1 v14"/>';
    else if (/mail|email/.test(L)) p = '<rect x="5" y="9" width="22" height="15" rx="3"/><path d="M6 10 l10 8 l10 -8"/>';
    else p = '<circle cx="16" cy="16" r="9"/><path d="M7 16 h18 M16 7 q-5 9 0 18 q5 -9 0 -18"/>';
    return '<svg viewBox="0 0 32 32" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round">' + p + "</g></svg>";
  }

  /* ---------- Gallery: the museum walls, and inside an album, a photo-app grid by month ---------- */
  var MUSEUM_TOP = '<svg class="wall-top" viewBox="0 0 900 50" preserveAspectRatio="none" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round">' +
    [180, 450, 720].map(function (x) { return '<path d="M' + x + ' 0 V14"/><path d="M' + (x - 22) + ' 30 Q' + x + ' 6 ' + (x + 22) + ' 30 Z" fill="var(--paper)"/>'; }).join("") + "</g></svg>";
  var MUSEUM_FLOOR = '<svg class="wall-floor" viewBox="0 0 900 70" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round">' +
    '<path d="M0 60 H900"/><rect x="360" y="22" width="180" height="12" rx="6" fill="var(--paper)"/><path d="M380 34 V60 M520 34 V60"/>' +
    '<path d="M110 60 V30 M790 60 V30"/><circle cx="110" cy="26" r="4" fill="var(--paper)"/><circle cx="790" cy="26" r="4" fill="var(--paper)"/><path d="M114 28 Q200 46 300 30" stroke-width="1.2"/><path d="M786 28 Q700 46 600 30" stroke-width="1.2"/></g></svg>';
  function photoGrid(s, imgs) {
    if (!imgs.length) return emptyNote(EDIT ? "Tap + Add images to hang the first pictures." : "");
    var groups = [], by = {};
    imgs.forEach(function (im, i) {
      var d = String(im.date || s.date || "").slice(0, 7), k = /^\d{4}-\d{2}$/.test(d) ? d : "";
      if (!by[k]) { by[k] = []; groups.push(k); }
      by[k].push(i);
    });
    groups.sort().reverse();
    return groups.map(function (k) {
      return (k ? '<h3 class="ph-month">' + esc(fmtMonth(k)) + "</h3>" : "") + '<div class="ph-grid">' + by[k].map(function (i) {
        var im = imgs[i];
        return '<div class="ph-cell"><button type="button" class="ph" data-act="lightbox" data-src="visual:' + esc(s.id) + '" data-i="' + i + '" aria-label="' + esc(im.title || "Picture " + (i + 1)) + '">' +
          '<img src="' + esc(asset(im.image)) + '" alt="" loading="lazy"></button>' +
          (EDIT ? '<button type="button" class="ph-ed" data-act="sheet" data-sheet="vimage" data-id="' + esc(s.id) + '" data-i="' + i + '" aria-label="Edit">✎</button>' : "") + "</div>";
      }).join("") + "</div>";
    }).join("");
  }

  var render = {
    home: function () {
      var s = D.settings || {};
      var blocks = s.home_blocks && s.home_blocks.length ? s.home_blocks : [{ type: "hero" }, { type: "daily" }, { type: "ongoing" }, { type: "visual" }, { type: "store" }, { type: "follow" }];
      var hasCal = blocks.some(function (b) { return b && b.type === "updates"; });
      return (EDIT && !hasCal ? '<section class="block updates"><div class="u-wrap"><div class="u-cal-col"><div id="agent-day"></div></div><div class="u-side"><div class="cal-head ag-row"><h3 class="cal-title ag-ghost" aria-hidden="true">&#8203;</h3><div id="agent-ask"></div></div><div class="j-day ag-box"><div id="agent-notes"></div></div></div></div></section>' : "") + blocks.map(function (b, i) {
        var fn = b && BLOCK[b.type], html = fn ? fn(b, s, i) : "";
        if (!EDIT) return html;
        return '<div class="blk" data-blk="' + i + '" data-type="' + esc(b.type) + '">' +
          (html || '<p class="blk-empty">' + esc(BLOCK_NAMES[b.type] || b.type) + " · nothing to show yet</p>") + "</div>";
      }).join("") + (EDIT ? '<div class="blk-add-end"></div>' : "");
    },

    daily: function () {
      var h = hash(), byDay = postsByDay();
      var single = h.indexOf("p-") === 0 ? posts().filter(function (p) { return "p-" + p.id === h; })[0] : null;
      if (!single) { location.replace(href("home")); return ""; }   // the old feed page is gone: the home page is the feed
      if (single) {
        return '<p class="reader-back"><a href="' + esc(href("home")) + '">← ' + esc(fmtDay(single.day)) + "</a></p>" + savedLine("content/daily/" + single.id + ".json") +
          '<div class="single-post">' + postCard(single, { showDay: true }) + "</div>";
      }
      var view = h === "list" ? "list" : "calendar";
      var tools = '<div class="view-switch">' +
        '<a class="pill' + (view === "calendar" ? " on" : "") + '" href="#">Calendar</a>' +
        '<a class="pill' + (view === "list" ? " on" : "") + '" href="#list">All posts</a></div>';
      var dl = OWNER ? downloadBar("daily", ["zip", "epub", "pdf"], "Download all posts") : "";
      if (!posts().length && !EDIT) return pageHead("daily", tools) + emptyNote("First post soon.");

      if (view === "list") {
        var limit = STATE.dailyLimit || 30, shown = posts().slice(0, limit), lastDay = "";
        var html = shown.map(function (p) {
          var head = p.day !== lastDay ? '<h2 class="day-head">' + esc(fmtDay(p.day)) + "</h2>" : "";
          lastDay = p.day;
          return head + postCard(p);
        }).join("");
        var more = posts().length > limit ? '<p class="center"><button type="button" class="pill" data-act="more-posts">Show more</button></p>' : "";
        return pageHead("daily", tools) + dl + '<div class="timeline">' + html + "</div>" + more;
      }

      var sel = /^\d{4}-\d{2}-\d{2}$/.test(h) ? h : (STATE.selDay || (posts()[0] || {}).day || today());
      STATE.selDay = sel;
      var month = STATE.month && !/^\d{4}-\d{2}-\d{2}$/.test(h) ? STATE.month : sel.slice(0, 7);
      STATE.month = month;
      var ms = monthsWithPosts(), mi = ms.indexOf(month);
      var nav = '<div class="cal-head">' +
        '<button type="button" class="cal-arrow" data-act="month" data-dir="-1" aria-label="Previous month">‹</button>' +
        '<h2 class="cal-title">' + esc(fmtMonth(month)) + "</h2>" +
        '<button type="button" class="cal-arrow" data-act="month" data-dir="1" aria-label="Next month">›</button></div>';
      var dayPosts = byDay[sel] || [];
      var panel = '<section class="day-panel" aria-live="polite"><h2 class="day-head">' + esc(fmtDay(sel)) + "</h2>" +
        (EDIT ? '<div id="journal-day"></div><h3 class="block-title j-pub">Public posts · everyone can see</h3>' : "") +
        (dayPosts.length ? dayPosts.map(function (p) { return postCard(p); }).join("") : emptyNote(EDIT ? "No public post this day." : "Nothing posted this day.")) +
        (EDIT ? '<p class="owner-tools"><button type="button" class="pill" data-act="new" data-kind="daily" data-day="' + sel + '">+ Public post for this day</button></p>' : "") + "</section>";
      return pageHead("daily", tools) + dl + (EDIT ? '<div id="journal-month"></div>' : "") +
        '<div class="daily-wrap"><div class="cal-col">' + nav + calendar(month, byDay, sel) + "</div>" + panel + "</div>";
    },

    ongoing: function () {
      var h = hash(), parts = h.split("/"), pid = parts[0];
      var projects = (D.ongoing || {}).projects || [];
      if (pid && projects.some(function (p) { return p.id === pid; })) {
        if (!D.project || D.project.project.id !== pid) {
          loadProject(pid).then(function () { draw(); });
          return pageHead("ongoing") + '<p class="empty">Loading…</p>';
        }
        return projectView(D.project, parts[1]);
      }
      var all = OWNER ? '<div class="dl-bar"><span class="dl-label">Owner</span><button type="button" class="pill" data-act="export-all">Download everything</button></div>' : "";
      // a white house: on the left a sunny afternoon study, on the right a little bedroom late at night. My serials lie
      // about the rooms — on the armchair, on the bed, by the bath — as small covers; tap one to open it.
      var spots = [[408, 416, -8], [858, 372, 6], [1090, 398, -5], [640, 506, 4], [944, 392, -3], [330, 506, 8]];
      var covers = projects.slice(0, spots.length).map(function (p, i) {
        var sp = spots[i];
        // some lie there as paper books, some on an e-reader showing the cover — both live side by side
        return '<a class="sc-book' + (i % 2 === 0 ? " kd" : "") + '" data-edit-spec="' + esc(JSON.stringify({ mode: "sheet", sheet: "project", id: p.id })) + '" href="' + esc(href("ongoing", p.id)) + '" title="' + esc(p.title) + '" style="left:' + (sp[0] / 12) + "%;top:" + (sp[1] / 5.6) + "%;--tilt:" + sp[2] + 'deg">' +
          (i % 2 === 0 ? '<span class="kd-screen">' + (p.cover ? '<img src="' + esc(asset(p.cover)) + '" alt="' + esc(p.title) + '">' : "") + '</span><span class="kd-name">kindle</span>'
            : p.cover ? '<img src="' + esc(asset(p.cover)) + '" alt="' + esc(p.title) + '">' : '<span class="sc-blank"></span>') + "</a>";
      }).join("");
      var owner = EDIT ? '<p class="owner-tools sc-owner">' + projects.map(function (p) {
        return '<button type="button" class="mini-btn" data-act="sheet" data-sheet="project" data-id="' + esc(p.id) + '">' + esc(p.title) + " · settings</button>";
      }).join("") + '<button type="button" class="mini-btn" data-act="new" data-kind="project">+ New collection</button></p>' : "";
      return pageHead("ongoing") + all + '<div class="sc-house" data-scene="house">' + '<span class="sc-glow" style="left:50.4%;top:66%;width:9%"></span><span class="sc-glow fire" style="left:61.8%;top:84%"></span>' + SERIAL_HOUSE + covers + "</div>" + owner;
    },
    ongoing_old: function () {
      var projects = (D.ongoing || {}).projects || [];
      return pageHead("ongoing") + addButton("+ New collection", 'data-act="new" data-kind="project"') +
        (projects.length ? tiles(projects.map(projectTile), "books shelf", 3, EDIT ? function (it) {
          var pr = ((D.ongoing || {}).projects || []).filter(function (x) { return x.id === it.pid; })[0];
          return '<p class="tile-more"><button type="button" class="mini-btn" data-act="sheet" data-sheet="project" data-id="' + esc(it.pid) + '">Settings</button>' + hiddenBtn("content/projects/" + it.pid + ".json", pr) + "</p>";
        } : null) : emptyNote());
    },

    watch: function () {
      // three little drawings instead of words: a phone (short, tall videos), a TV (YouTube-size), a home cinema (long ones).
      // Each shows your works shrunk onto its screen; tap one to go in and watch there.
      var vids = mediaOn("watch"), rooms = { phone: [], tv: [], ipad: [], laptop: [], cinema: [] };
      vids.forEach(function (i) { rooms[roomOf(i)].push(i); });
      var r = hash();
      if (!rooms[r]) {
        // one scene: a phone on its stand (tall videos), a low console with a TV, an iPad and a laptop (anything you watch
        // sideways), and next door a little theatre with its lit sign (long films). Tap any of them to go in.
        var zone = function (k, l, t, w, h) { return '<a class="vz vz-' + k + '" href="#' + k + '" aria-label="' + ROOM_NAME[k] + '" title="' + ROOM_NAME[k] + '" style="left:' + l + "%;top:" + t + "%;width:" + w + "%;height:" + h + '%"></a>' + (EDIT ? '<button type="button" class="room-plus" style="left:' + (l + w) + "%;top:" + t + '%;right:auto" data-act="new" data-kind="media" data-shelf="watch" data-room="' + k + '" aria-label="Add to ' + ROOM_NAME[k] + '">+</button>' : ""); };
        // the tap zones and the little screens go wherever their device is dragged (data-follow names its piece)
        var FOL = { tv: "tv", ipad: "ipad", laptop: "laptop", phone: "phone", cinema: "stage", "vw-tv": "tv", "vw-ipad": "ipad", "vw-laptop": "laptop", "vw-phone": "phone", "vw-stage": "stage" };
        var Z = function (k, l, t, w, h, tip) { return '<a class="vz vz-' + k + '" data-follow="' + FOL[k] + '" data-add-shelf="watch" data-add-room="' + k + '" href="#' + k + '" aria-label="' + (tip || ROOM_NAME[k]) + '" style="left:' + l + "%;top:" + t + "%;width:" + w + "%;height:" + h + '%"></a>'; };
        var S = function (cls, l, t, w, h, inner) { return '<span class="scr vws ' + cls + '" data-follow="' + FOL[cls] + '" style="left:' + l + "%;top:" + t + "%;width:" + w + "%;height:" + h + '%">' + inner + "</span>"; };
        return pageHead("watch") + '<div class="vw" data-scene="watch">' + VIDEO_ROOM +
          S("vw-tv", 4.5, 28, 15.67, 27.2, screenThumbs("tv", rooms.tv)) + S("vw-phone", 83.92, 11.6, 5.33, 22.4, screenThumbs("phone", rooms.phone)) +
          S("vw-stage", 38.5, 22.4, 23, 28, "") +
          Z("tv", 2.5, 8, 24, 54, "Videos") + Z("phone", 78, 0, 18, 62, "Short videos") + Z("cinema", 31, 2, 38, 62, "Long films") +
          (EDIT ? ["phone", "tv", "cinema"].map(function (k) { return roomPlus("watch", k).replace('class="room-plus"', 'class="room-plus vw-plus vw-plus-' + k + '"'); }).join("") : "") + "</div>";
      }
      // inside: the device itself, as big as the screen allows without scrolling, its own screen and controls; the video
      // plays in it at its own shape. Beside it, what's playing and the others to pick from. (The iPad and the laptop show
      // the TV's videos until they have their own.)
      var list = rooms[r].length || (r !== "ipad" && r !== "laptop") ? rooms[r] : rooms.tv;
      var at = Math.min(STATE["room_" + r] || 0, Math.max(0, list.length - 1)), cur = list[at];
      var scr = cur ? player(cur, { auto: false }) : '<span class="scr-empty"></span>';
      var I = function (body, vb) { return '<svg class="dv-ico" viewBox="' + (vb || "0 0 24 24") + '" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">' + body + "</g></svg>"; };
      var dev = {
        tv: '<div class="dv-tv"><svg class="doodle dv-ant" viewBox="0 0 200 60" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1.15" stroke-linecap="round"><path d="M100 58 L58 8 M100 58 L146 12"/><circle cx="56" cy="6" r="4"/><circle cx="148" cy="10" r="4"/></g></svg>' +
          '<div class="dv-body"><div class="dv-screen">' + scr + '</div><div class="dv-panel"><span class="dv-knob"></span><span class="dv-knob"></span><span class="dv-grille"></span></div></div>' +
          '<svg class="doodle dv-legs" viewBox="0 0 200 20" preserveAspectRatio="none" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1.15" stroke-linecap="round"><path d="M30 0 L20 18 M170 0 L180 18"/></g></svg></div>',
        ipad: '<div class="dv-ipad"><div class="dv-glass"><div class="dv-status"><span>9:41</span><span>' + I('<path d="M4 10 Q12 3 20 10 M7 13 Q12 9 17 13 M10 16 Q12 14.5 14 16"/>') + I('<rect x="2" y="8" width="17" height="9" rx="2.5"/><path d="M21 11 V14"/><rect x="4" y="10" width="11" height="5" rx="1" fill="currentColor"/>') + "</span></div>" +
          '<div class="dv-screen">' + scr + '</div><span class="dv-home"></span></div><span class="dv-cam"></span><span class="dv-pencil"></span></div>',
        laptop: '<div class="dv-laptop"><div class="dv-lid"><span class="dv-notch"></span><div class="dv-glass"><div class="dv-chrome"><i></i><i></i><i></i><span class="dv-url"></span></div><div class="dv-screen">' + scr + "</div></div></div>" +
          '<div class="dv-base"><span></span></div></div>',
        phone: '<div class="dv-phone"><div class="dv-glass"><span class="dv-island"></span><div class="dv-screen">' + scr + '</div><div class="dv-side">' +
          I('<path d="M12 20 Q3 13 4 8 Q5 4 9 4 Q11 4 12 7 Q13 4 15 4 Q19 4 20 8 Q21 13 12 20 Z"/>') + I('<path d="M4 6 H20 V16 H10 L6 20 V16 H4 Z"/>') + I('<path d="M14 5 L20 11 L14 17 M20 11 H10 Q4 11 4 19"/>') +
          '</div><span class="dv-home"></span></div></div>',
        cinema: '<div class="dv-cinema"><svg class="doodle dv-curtL" viewBox="0 0 60 300" preserveAspectRatio="none" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1.15"><path d="M4 0 Q22 150 6 296 Q34 298 46 276 Q34 150 56 0" fill="var(--paper)"/></g></svg>' +
          '<div class="dv-screen">' + scr + '</div><svg class="doodle dv-curtR" viewBox="0 0 60 300" preserveAspectRatio="none" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1.15"><path d="M56 0 Q38 150 54 296 Q26 298 14 276 Q26 150 4 0" fill="var(--paper)"/></g></svg>' +
          '<svg class="doodle dv-seats" viewBox="0 0 600 40" preserveAspectRatio="none" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1.15">' +
          [20, 90, 160, 230, 300, 370, 440, 510].map(function (x) { return '<path d="M' + x + " 40 V20 Q" + x + " 8 " + (x + 25) + " 8 Q" + (x + 50) + " 8 " + (x + 50) + ' 20 V40"/>'; }).join("") + "</g></svg></div>"
      }[r];
      return '<p class="reader-back"><a href="#">← ' + esc(title("watch")) + "</a></p>" +
        '<div class="in-room in-dv in-' + r + '"><div class="dv" data-scene="in-' + r + '" data-add-shelf="watch" data-add-room="' + r + '">' + dev + roomPlus("watch", r) + "</div>" +
          '<aside class="dv-aside" data-scene="aside">' + (cur ? '<div class="in-cap lay-txt" data-pk="cap">' + mediaCaption(cur, true) + "</div>" : emptyNote(EDIT ? "Nothing here yet — double-click to add a video." : "Nothing here yet.")) +
          (list.length > 1 ? '<div class="room-strip lay-txt" data-pk="strip">' + list.map(function (i, k) {
            return '<button type="button" class="room-pick' + (k === at ? " on" : "") + '" data-act="room-pick" data-room="' + r + '" data-i="' + k + '" aria-label="' + esc(i.title || "Video " + (k + 1)) + '">' +
              (i.cover ? '<img src="' + esc(asset(i.cover)) + '" alt="" loading="lazy">' : "<span></span>") + "</button>";
          }).join("") + "</div>" : "") + "</aside></div>" +
        nbr(at > 0 ? 'data-act="room-pick" data-room="' + r + '" data-i="' + (at - 1) + '"' : "", at < list.length - 1 ? 'data-act="room-pick" data-room="' + r + '" data-i="' + (at + 1) + '"' : "");
    },

    watch_old: function () {
      var all = mediaOn("watch"), plats = [];
      all.forEach(function (i) { if (i.platform && plats.indexOf(i.platform) < 0) plats.push(i.platform); });
      var cur = plats.indexOf(STATE.watchPlat) > -1 ? STATE.watchPlat : "All";
      var shown = all.filter(function (i) { return cur === "All" || i.platform === cur; });
      return pageHead("watch") + chips(plats, cur, "watch-plat") + addButton("+ Add a video", 'data-act="new" data-kind="media" data-shelf="watch"') + (shown.length ? watchGrid(shown, { feature: true }) : emptyNote());
    },

    listen: function () {
      // three little scenes, no people: a stage mic (our own music), a podcast mic (one voice), a round table (two or more)
      var all = mediaOn("listen"), rooms = { stage: [], mic: [] };
      all.forEach(function (i) { rooms[audioRoomOf(i)].push(i); });
      var r = hash();
      // one device: it on the left, playing; on the right what plays on it — the cover, the name, a few words, the player
      // right here (YouTube, Apple Podcasts, Spotify, an uploaded file), and the others to pick from
      var AU = { ipod: ["stage", "100 80 104 162"], app: ["stage", "10 10 82 82"], headphones: ["stage", "182 6 124 106"], "case": ["stage", "8 184 84 74"], earbuds: ["stage", "176 214 132 80"],
        sign: ["mic", "78 3 144 144"], mic: ["mic", "10 159 108 124"], radio: ["mic", "98 179 188 92"], minimic: ["mic", "220 23 58 74"] };
      var am = /^au-([a-z]+)$/.exec(r);
      if (am && AU[am[1]]) {
        var dk = am[1], room = AU[dk][0], lst = rooms[room], at = Math.min(STATE["room_" + room] || 0, Math.max(0, lst.length - 1)), cur = lst[at];
        var art = device(room).replace('viewBox="0 0 300 300"', 'viewBox="' + AU[dk][1] + '"');
        var side = '<aside class="au-aside" data-scene="au-side">' + (cur ?
            '<div class="au-head lay-txt" data-pk="head">' + (cur.cover ? '<img class="au-cover" src="' + esc(asset(cur.cover)) + '" alt="">' : "") + '<div class="au-ht"><p class="au-t">' + esc(cur.title || "") + '</p><p class="au-m">' + esc([cur.platform, cur.date ? String(cur.date).slice(0, 10) : ""].filter(Boolean).join(" · ")) + "</p></div></div>" +
            '<div class="au-play lay-txt" data-pk="play">' + player(cur, { auto: false }) + "</div>" + (cur.note ? '<p class="au-note lay-txt" data-pk="note">' + esc(cur.note) + "</p>" : "") +
            (lst.length > 1 ? '<ol class="au-list lay-txt" data-pk="list">' + lst.map(function (i, k) { return '<li><button type="button" class="au-ep' + (k === at ? " on" : "") + '" data-act="room-pick" data-room="' + room + '" data-i="' + k + '">' + (i.cover ? '<img src="' + esc(asset(i.cover)) + '" alt="">' : "<span></span>") + "<b>" + esc(i.title || "Untitled") + "</b></button></li>"; }).join("") + "</ol>" : "")
          : emptyNote(EDIT ? "Nothing here yet — double-click to add a song, an episode or a link." : "Nothing here yet.")) + "</aside>";
        return '<div class="au-room"><div class="au-dev-big au-live au-only-' + dk + '" data-scene="au-' + dk + '" data-add-shelf="listen" data-add-room="' + room + '">' + art + roomPlus("listen", room) + "</div>" + side + "</div>" +
          nbr(at > 0 ? 'data-act="room-pick" data-room="' + room + '" data-i="' + (at - 1) + '"' : "", at < lst.length - 1 ? 'data-act="room-pick" data-room="' + room + '" data-i="' + (at + 1) + '"' : "");
      }
      if (!rooms[r]) {
        return pageHead("listen") + '<div class="rooms rooms-audio">' + ["stage", "mic"].map(function (k) {
          return '<div class="room-wrap room-' + k + '" data-scene="' + k + '"><a class="room" data-add-shelf="listen" data-add-room="' + k + '" href="#' + k + '" aria-label="' + ROOM_NAME[k] + '">' + device(k) + "</a>" + roomPlus("listen", k) + "</div>";
        }).join("") + "</div>";
      }
      return '<p class="reader-back"><a href="#">← ' + esc(title("listen")) + "</a></p>" +
        '<div class="in-room in-' + r + '"><div class="room-wrap" data-scene="in-' + r + '">' + device(r) + roomPlus("listen", r) + "</div></div>" +
        (rooms[r].length ? listenList(rooms[r], "listen:" + r) : emptyNote(EDIT ? "Nothing here yet — tap + to add a song, an episode or a link." : "Nothing here yet."));
    },

    listen_old: function () {
      var all = mediaOn("listen"), cats = [];
      all.forEach(function (i) { if (i.category && cats.indexOf(i.category) < 0) cats.push(i.category); });
      var cur = cats.indexOf(STATE.listenCat) > -1 ? STATE.listenCat : "All";
      var shown = all.filter(function (i) { return cur === "All" || i.category === cur; });
      return pageHead("listen") + chips(cats, cur, "listen-cat") + addButton("+ Add music or a podcast", 'data-act="new" data-kind="media" data-shelf="listen"') + (shown.length ? listenList(shown, "listen:" + cur) : emptyNote());
    },

    books: function () {
      var its = (D.books || {}).items || [];
      // one book: cover, about, links and the PDF
      var bm = hash().match(/^b-(\d+)$/), book = bm ? its[+bm[1]] : null;
      if (book) {
        var bi = +bm[1], canPdf = book.pdf && (book.pdf_access !== "private" || OWNER);
        return '<p class="reader-back"><a href="' + esc(href("store", "books")) + '">← ' + esc(title("books")) + "</a></p>" + savedLine("data/books.json") +
          // like a book shop's page: the cover stands on a little hand-drawn shelf; beside it the title, the words about it, and where to buy, with prices
          '<article class="bk2" data-scene="book-' + bi + '"' + (EDIT ? ' data-edit-spec="' + esc(JSON.stringify({ mode: "item", file: "books", i: String(bi) })) + '"' : "") + ">" +
          // tap the cover and the book lies open at the same size: two pages of its beginning (its preview), then "buy to read on"
          (function () {
            // first the closed book standing on its shelf; tap it and it lies open there (two pages of its beginning);
            // tap the open pages and a "look inside" window opens to read them large; ‹ closes the book again
            var pv = book.preview || book.about || "", isOpen = STATE.bkOpen === bi;
            var lines = function (n) { var o = ""; for (var k = 0; k < n; k++) o += '<span class="bk2-ln" style="width:' + [92, 86, 95, 78, 90, 60, 0, 88, 94, 82, 91, 70][k % 12] + '%"></span>'; return o; };
            var cover = '<div class="bk2-book can-open" data-act="bk-open" data-i="' + bi + '" title="Open the book">' + (book.image ? '<img src="' + esc(asset(book.image)) + '" alt="' + esc(book.title) + '">' : '<span class="bk2-blank">' + esc(book.title || "") + "</span>") + "</div>";
            var spread = '<div class="bk2-spread"><button type="button" class="bk2-turn bk2-back" data-act="bk-open" data-i="-1" aria-label="Close the book">‹</button>' +
              '<div class="bk2-pages" data-act="bk-look" data-i="' + bi + '" title="Look inside">' + OPEN_BOOK + '<div class="bk-text"><div class="bk2-flow prose">' + (pv ? md(pv) : '<div class="bk2-lines">' + lines(30) + "</div>") + "</div></div></div>" +
              '<button type="button" class="bk2-turn bk2-fwd" data-act="bk-look" data-i="' + bi + '" aria-label="Look inside">›</button></div>';
            return '<div class="bk2-stage lay-txt" data-pk="cover">' + (isOpen ? spread : cover);
          })() +
            '<svg class="doodle bk2-shelf" viewBox="0 0 300 26" preserveAspectRatio="none" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"><path d="M6 6 L294 6"/><path d="M14 6 L22 22 L278 22 L286 6"/></g></svg></div>' +
          '<div class="bk2-info">' + (book.category ? '<p class="series-meta lay-txt" data-pk="cat">' + esc(book.category) + "</p>" : "") +
            '<h1 class="lay-txt" data-pk="title">' + esc(book.title || "") + "</h1>" +
            (book.author ? '<p class="bk2-by lay-txt" data-pk="by">by ' + esc(book.author) + "</p>" : "") +
            (book.note ? '<p class="intro lay-txt" data-pk="note">' + esc(book.note) + "</p>" : "") +
            (book.about ? '<div class="prose bk2-about lay-txt" data-pk="about">' + md(book.about) + "</div>" : "") +
            (function () {
              var opts = list(book.links).filter(function (l) { return l && l.label && (l.url || OWNER); });
              if (canPdf) opts.push({ label: "PDF", url: asset(book.pdf), price: book.pdf_access === "private" ? "only you" : "Read free" });
              if (!opts.length) return "";
              return '<div class="bk2-buy lay-txt" data-pk="buy">' + opts.map(function (l) {
                var inner = '<span class="bk2-f">' + platformIcon(l.label) + esc(l.label) + '</span><span class="bk2-p">' + esc(l.price || (l.url ? "" : "Soon")) + "</span>";
                return a(l.url, inner, "bk2-opt");
              }).join("") + "</div>";
            })() +
            listTools("books", bi, its.length) + "</div></article>" + nbr(bi > 0 ? "#b-" + (bi - 1) : "", bi < its.length - 1 ? "#b-" + (bi + 1) : "");
      }
      var cats = []; its.forEach(function (i) { if (i.category && cats.indexOf(i.category) < 0) cats.push(i.category); });
      var cur = STATE.bookCat || "All";
      var shown = its.filter(function (i) { return cur === "All" || i.category === cur; });
      // the books stand on simple shelves, five to a shelf, with room round them; more books, more shelves (they scroll)
      var rows = []; shown.forEach(function (it, k) { (rows[Math.floor(k / 5)] = rows[Math.floor(k / 5)] || []).push(it); });
      var SHELF = '<svg class="doodle bks-shelf" viewBox="0 0 600 20" preserveAspectRatio="none" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"><path d="M4 4 L596 4"/><path d="M16 4 L20 16 M584 4 L580 16"/></g></svg>';
      return pageHead("books") + (cats.length > 1 ? chips(cats, cur, "book-cat", "books") : "") + addButton("+ New book", 'data-act="item" data-file="books"') +
        (shown.length ? '<div class="bks" data-scene="shelves">' + rows.map(function (row) {
          return '<div class="bks-row"><div class="bks-books">' + row.map(function (it) {
            var i = its.indexOf(it);
            return '<a class="bks-book lay-txt" data-pk="b' + i + '" href="' + esc(href("books", "b-" + i)) + '" aria-label="' + esc(it.title || "Book") + '">' +
              (it.image ? '<img src="' + esc(asset(it.image)) + '" alt="">' : '<span class="bks-blank">' + esc(it.title || "") + "</span>") + "</a>";
          }).join("") + "</div>" + SHELF + "</div>";
        }).join("") + "</div>" : emptyNote());
    },

    visual: function () {
      // a museum: each kind of picture is a wall (scroll from wall to wall); each series hangs there as a framed picture.
      // The inspiration board (only you) hangs on its own wall. Tap a frame to step in — then it opens like a photo app.
      var series = (D.visual || {}).series || [], h = hash();
      var back = '<p class="reader-back"><a href="#">← ' + esc(sec("visual").title || "Gallery") + "</a></p>";
      if (EDIT && h === "inspiration") return back + '<h2 class="shop-h">Inspiration · only you</h2><div id="inspo" class="inspo"></div>';
      var open = (h.match(/^s-(.+)$/) || [])[1], album = open && series.filter(function (x) { return x.id === open; })[0];
      if (!album) {
        // one hall, like standing before the Mona Lisa: the first series hangs alone on the far wall behind a rope, the
        // others line the walls to the left and right, all around you. Tap a frame to step into that series.
        var fr = series.map(function (s) {
          var imgs = list(s.images);
          return { href: "#s-" + s.id, cover: s.cover || (imgs[0] || {}).image, title: s.title + (s.hidden ? " · hidden" : ""), year: String(s.date || "").slice(0, 4), note: s.note || "", id: s.id };
        });
        if (EDIT) fr.push({ href: "#inspiration", cover: "", title: "Inspiration · only you", cork: true });
        var frame = function (x, big, side, n) {
          // each frame keeps its place by where it hangs (the middle, or left/right wall, 1st, 2nd…), not by which series it shows
          var spec = ' data-pk="' + (big ? "main" : (side || "w") + (n || 0)) + '"' + (x.id ? ' data-edit-spec="' + esc(JSON.stringify({ mode: "sheet", sheet: "series", id: x.id })) + '"' : "");
          var open = big ? '<a class="frame big' + (x.cork ? " frame-cork" : "") + (STATE.lvFrom ? " lv-in-" + STATE.lvFrom : "") + '"' + spec + ' href="' + x.href + '">'
            : '<button type="button" class="frame' + (x.cork ? " frame-cork" : "") + '"' + spec + ' data-act="lv-pick" data-key="' + esc(x.href) + '" data-from="' + (side || "back") + '" title="' + esc(x.title) + '">';
          return open + '<span class="frame-in">' +
            (x.cover ? '<img src="' + esc(asset(x.cover)) + '" alt="" loading="lazy">' : '<span class="frame-blank"></span>') + '</span><span class="frame-label">' + esc(x.title) + "</span>" + (big ? "</a>" : "</button>");
        };
        // the little card beside a picture, as in a museum: its name, who made it and when, and a few lines of its story
        // (you write these in the series' settings: name, date, a line about it)
        var wallLabel = function (x) {
          return '<div class="lv-card" data-pk="card"' + (x.id ? ' data-edit-spec="' + esc(JSON.stringify({ mode: "sheet", sheet: "series", id: x.id })) + '"' : "") + '><p class="lv-t">' + esc(x.title) + '</p><p class="lv-a">' + esc(((D.settings || {}).author || "Alyx") + (x.year ? ", " + x.year : "")) + "</p>" +
            (x.note ? '<p class="lv-n">' + esc(x.note) + "</p>" : (EDIT && x.id ? '<p class="lv-n"><button type="button" class="mini-btn" data-act="sheet" data-sheet="series" data-id="' + esc(x.id) + '">Write its story</button></p>' : "")) + "</div>";
        };
        // the picture you tapped comes to the middle; the others take their places round the walls
        var pick = fr.filter(function (x) { return x.href === STATE.lvMain; })[0];
        if (pick) fr = [pick].concat(fr.filter(function (x) { return x !== pick; }));
        var main = fr[0], rest = fr.slice(1), L = [], R = [], B = [];
        rest.forEach(function (x, n) { (n % 2 ? R : L).length < 4 && (n % 2 ? R : L).push(x) || B.push(x); });
        var add = EDIT ? '<button type="button" class="frame frame-new" data-act="new" data-kind="visual" data-id="__new" aria-label="New series"><span class="frame-in"><span>+</span></span></button>' : "";
        // a long hall seen from its middle, like the Raphael court at the V&A: the main picture under the far arch with its
        // card beside it, the others hung along the two side walls running away from you, half-moon windows high up, a door
        // at the back, two curved benches on the floor. Only lines, nothing touching
        // a gallery wall: the chosen work large in the middle with its label, two works either side, all on one eye line
        // with easy space between; below, a visitor stands looking up at it (tap them and they lean in for a closer look)
        // like the V&A: large works hung on one line with wall between, and beside each a small label — that's all
        var label = function (x) { return x.title ? '<p class="lv5-lab"><span>' + esc(x.title) + "</span>" + (x.year ? "<br>" + esc(String(x.year)) : "") + "</p>" : ""; };
        var side = function (arr, k) { return '<div class="lv5-side lv5-' + k + '">' + arr.slice(0, 2).map(function (x, n) { return '<div class="lv5-h lv5-h' + n + '">' + frame(x, false, k, n) + label(x) + "</div>"; }).join("") + (k === "right" ? add : "") + "</div>"; };
        var Ls = L.concat(B.filter(function (x, n) { return n % 2 === 0; })), Rs = R.concat(B.filter(function (x, n) { return n % 2 === 1; }));
        return pageHead("visual") + '<div class="lv lv2 lv5" data-scene="hall"><div class="lv5-row">' +
          side(Ls, "left") + '<div class="lv5-main">' +
            // the V&A's great arch at the end of the hall, in one easy line, with the chosen work hung under it
            (main ? '<svg class="doodle lv5-arch" viewBox="0 0 280 360" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round">' +
              OB("arch", '<path d="M14 358 L14 140 C14 -22 266 -22 266 140 L266 358"/><path d="M4 140 L28 140 M252 140 L276 140"/>') + "</g></svg>" : "") +
            (main ? frame(main, true) + wallLabel(main) : "") + "</div>" + side(Rs, "right") +
          "</div></div>";
      }
      // one series, as in a museum room: the picture in the middle in its frame; on the left, plainly, its name, year, when it
      // was added and a few words; on the right, its story. ‹ › (or the arrow keys) move through the series. No scrolling
      var imgs = list(album.images), at = Math.min(STATE.vimg && STATE.vimg.id === album.id ? STATE.vimg.i : 0, Math.max(0, imgs.length - 1)), im = imgs[at] || null;
      var can = album.download === "public" || OWNER, vp = "content/visual/" + album.id + ".json#";
      var year = String(album.date || "").slice(0, 4), added = im && im.date ? fmtDay(String(im.date).slice(0, 10)) : album.date ? fmtDay(String(album.date).slice(0, 10)) : "";
      var left = '<div class="vr-info" data-scene="info"' + (EDIT ? ' data-edit-spec="' + esc(JSON.stringify({ mode: "sheet", sheet: "series", id: album.id })) + '"' : "") + '><div class="lay-txt" data-pk="info">' +
        '<p class="vr-name">' + esc(album.title || "") + "</p>" + (im && im.title ? '<p class="vr-sub">' + esc(im.title) + "</p>" : "") +
        '<dl class="vr-facts">' + (year ? "<dt>Year</dt><dd>" + esc(year) + "</dd>" : "") + (album.kind ? "<dt>Kind</dt><dd>" + esc(album.kind) + "</dd>" : "") + (added ? "<dt>Added</dt><dd>" + esc(added) + "</dd>" : "") +
          "</dl>" +
        (album.note ? '<p class="vr-note">' + esc(album.note) + "</p>" : "") +
        (can && imgs.length ? '<p class="vr-dl"><button type="button" class="linkish" data-act="export" data-col="visual:' + esc(album.id) + '" data-fmt="zip">Download the series</button></p>' : "") + "</div></div>";
      var mid = '<div class="vr-mid">' + (im ? '<button type="button" class="vr-pic" data-act="lightbox" data-src="visual:' + esc(album.id) + '" data-i="' + at + '"' + (EDIT ? ' data-edit-spec="' + esc(JSON.stringify({ mode: "sheet", sheet: "vimage", id: album.id, i: String(at) })) + '"' : "") + '><span class="vr-pic-in"><img src="' + esc(asset(im.image)) + '" alt="' + esc(im.title || album.title || "") + '"></span></button>'
          : '<div class="vr-pic vr-empty"></div>') +
        "</div>";
      var right = '<div class="vr-story" data-scene="story"' + (EDIT ? ' data-edit-spec="' + esc(JSON.stringify({ mode: "sheet", sheet: "series", id: album.id })) + '"' : "") + ">" + (album.story || (im && im.note) ? '<div class="lay-txt" data-pk="story">' + (album.story ? md(album.story) : "<p>" + esc(im.note) + "</p>") + "</div>" : "") + "</div>";
      var tools = EDIT ? '<p class="owner-tools"><button type="button" class="pill solid" data-act="new" data-kind="visual" data-id="' + esc(album.id) + '">+ Add images</button>' + hiddenBtn(vp.replace("#", ""), album) + "</p>" : "";
      var vis = series.filter(function (x) { return !x.hidden || OWNER; }), si = vis.indexOf(album);
      var vstep = function (d) { return 'data-act="v-step" data-id="' + esc(album.id) + '" data-n="' + imgs.length + '" data-dir="' + d + '"'; };
      // one picture only: no turning, no sliding (it stuttered); tap it to see it large
      return '<div class="vroom">' + left + mid + right + "</div>" + tools;
    },

    design: function () {
      // a launch event: one wide curved screen playing the slides (with a news line running along its foot and LIVE in its
      // corner), the thing turning on a small stage, the hall full of seats — and beside it a live chat where visitors can
      // leave a word. Below, the line-up; tap one to put it on stage.
      var its = (D.design || {}).items || [];
      var at = Math.min(STATE.conceptI || 0, Math.max(0, its.length - 1)), it = its[at] || null, imgs = it ? list(it.images) : [];
      var paras = it && it.note ? String(it.note).split(/\n\s*\n/) : [];
      var slides = imgs.length ? imgs.map(function (im, n) { return '<img class="kn-slide' + (n ? "" : " on") + '" src="' + esc(asset(im)) + '" alt="" data-say="' + esc(paras[n] || "") + '">'; }).join("") : '<span class="kn-blank"></span>';
      var ticker = it ? [it.title, it.note, it.price].filter(Boolean).join("  ·  ") : "Coming soon";
      var screen = '<div class="kn-screen">' + slides + '<span class="kn-live"><i></i>LIVE</span>' + (it && it.video ? '<a class="kn-replay" href="' + esc(it.video) + '" target="_blank" rel="noopener">REPLAY</a>' : "") +
        '<div class="kn-ticker"><span>' + esc(ticker) + "  ·  " + esc(ticker) + "  ·  " + esc(ticker) + "</span></div></div>";
      var hero = '<div class="kn-hero">' + (imgs[0] ? '<img src="' + esc(asset(imgs[0])) + '" alt="">' : "") + "</div>";
      var cs = ((D.comments || {}).items || []).filter(function (c) { return !it || !c.item || c.item === it.id; });
      var chat = '<aside class="kn-chat" data-scene="chat"><p class="kn-chat-h"><i></i>Live chat</p><div class="kn-feed">' +
        (cs.length ? cs.map(function (c, n) { return '<p class="kn-c"><b>' + esc(c.name || "Guest") + "</b> " + esc(c.text) + (EDIT ? ' <button type="button" class="kn-x" data-act="item" data-file="comments" data-i="' + ((D.comments.items || []).indexOf(c)) + '" aria-label="Edit">✎</button>' : "") + "</p>"; }).join("")
          : '<p class="kn-c kn-empty">Say something — your words show up here.</p>') + "</div>" +
        '<form class="kn-say" data-item="' + esc(it ? it.id : "") + '"><input class="ed-input" name="name" maxlength="40" placeholder="Name"><input class="ed-input" name="text" maxlength="400" placeholder="Say something…" required><button type="submit" class="pill solid">Send</button></form></aside>';
      var lineup = its.map(function (x, n) {
        var im = list(x.images)[0];
        return '<button type="button" class="kn-pick' + (n === at ? " on" : "") + '" data-act="kn-pick" data-i="' + n + '" title="' + esc(x.title || "") + '">' + (im ? '<img src="' + esc(asset(im)) + '" alt="">' : "<span></span>") + "</button>";
      }).join("") + (EDIT ? '<button type="button" class="kn-pick kn-add" data-act="new" data-kind="design" aria-label="New">+</button>' : "");
      var knn = nbr(at > 0 ? 'data-act="kn-pick" data-i="' + (at - 1) + '"' : "", at < its.length - 1 ? 'data-act="kn-pick" data-i="' + (at + 1) + '"' : "");
      return knn + pageHead("design") + '<div class="kn-wrap"><div class="kn" data-scene="stage">' + KEYNOTE + screen + hero + "</div>" + chat + "</div>" +
        (it ? '<div class="kn-talk"><p class="kn-title">' + esc(it.title || "") + "</p>" + (it.note ? '<p class="kn-note kn-say-now">' + esc(paras.length > 1 ? paras[0] : it.note) + "</p>" : "") +
          (EDIT ? '<p class="owner-tools"><button type="button" class="mini-btn" data-act="edit" data-kind="design" data-id="' + esc(it.id) + '">Edit</button></p>' : "") + "</div>" : "") +
        '<div class="kn-lineup">' + lineup + "</div>";
    },
    design_old: function () {
      var its = (D.design || {}).items || [];
      return pageHead("design") + (its.length ? tiles(its.map(function (x) {
        var n = list(x.images).length;
        return { id: x.id, src: x, title: x.title, note: [fmtDay(x.date), n > 1 ? n + " images" : ""].filter(Boolean).join(" · "), image: list(x.images)[0],
                 act: 'data-act="lightbox" data-src="design:' + esc(x.id) + '" data-i="0"' };
      }), shape("design", "4 / 5"), cols("design", 3), ownerEdit("design")) : emptyNote());
    },

    store: function () {
      // a museum gift shop, drawn like a greeting card: a striped awning, a bookcase with my published books, a table of
      // things. Tap the bookcase for the books (each opens its own page, as before); tap the table for everything else.
      var r = hash(), books = (D.books || {}).items || [];
      if (r !== "books" && r !== "things") {
        // one shop you can see end to end, like a museum's gift shop: a cabinet of folded and hanging clothes, a mannequin,
        // a table of my books (paper ones and e-readers), a mirror with a bag before it, little charms, and in the corner a
        // row of airport seats where someone left a book. Everything wrapped like a present. Tap a thing to open it.
        var bk = books.map(function (b, i) { return { b: b, i: i }; }).filter(function (x) { return x.b.image; });
        var its = (D.store || {}).items || [];
        var kind = function (re) { return its.filter(function (x) { return re.test((x.category || "") + " " + (x.title || "")); }); };
        var clothes = kind(/cloth|tee|shirt|hood|top|dress|wear|衣/i), bags = kind(/bag|tote|包/i), charms = kind(/charm|pin|key|挂|饰/i);
        var at = function (l, t, w, tilt) { return ' style="left:' + l + "%;top:" + t + "%;width:" + w + "%;--tilt:" + (tilt || 0) + 'deg"'; };
        var book = function (x, l, t, w, tilt, kindle) {
          if (!x) return "";
          var img = '<img src="' + esc(asset(x.b.image)) + '" alt="' + esc(x.b.title || "") + '">';
          return '<a class="gs-item gift' + (kindle ? " kd" : "") + '" data-edit-spec="' + esc(JSON.stringify({ mode: "item", file: "books", i: String(x.i) })) + '" href="' + esc(href("books", "b-" + x.i)) + '" title="' + esc(x.b.title || "") + '"' + at(l, t, w, tilt) + ">" +
            (kindle ? '<span class="kd-screen">' + img + '</span><span class="kd-name">kindle</span>' : img) + "</a>";
        };
        var thing = function (x, l, t, w, tilt) {
          if (!x) return "";
          return '<a class="gs-item gift thing" data-edit-spec="' + esc(JSON.stringify({ mode: "item", file: "store", i: String(its.indexOf(x)) })) + '" href="' + esc(x.url || "#things") + '"' + (x.url ? ' target="_blank" rel="noopener"' : "") + ' title="' + esc(x.title || "") + '"' + at(l, t, w, tilt) + ">" +
            (x.image ? '<img src="' + esc(asset(x.image)) + '" alt="">' : "") + "</a>";
        };
        var put = function (x, left, top, w, tilt, kindle) {
          if (!x) return "";
          var img = '<img src="' + esc(asset(x.b.image)) + '" alt="' + esc(x.b.title || "") + '">';
          return '<a class="gs-item gift' + (kindle ? " kd" : "") + '" data-edit-spec="' + esc(JSON.stringify({ mode: "item", file: "books", i: String(x.i) })) + '" href="' + esc(href("books", "b-" + x.i)) + '" title="' + esc(x.b.title || "") + '" style="left:' + left + "%;top:" + top + "%;width:" + w + "%;--tilt:" + tilt + 'deg">' +
            (kindle ? '<span class="kd-screen">' + img + '</span><span class="kd-name">kindle</span>' : img) + "</a>";
        };
        var sc = function (key, svg, items) { return '<div class="gs-scene gs-' + key + '" data-scene="' + key + '">' + svg + items + "</div>"; };
        var onTable = function (x, l, kindle) {
          if (!x) return "";
          var img = '<img src="' + esc(asset(x.b.image)) + '" alt="' + esc(x.b.title || "") + '">';
          return '<a class="gs-item gift on-table' + (kindle ? " kd" : "") + '" data-edit-spec="' + esc(JSON.stringify({ mode: "item", file: "books", i: String(x.i) })) + '" href="' + esc(href("books", "b-" + x.i)) + '" title="' + esc(x.b.title || "") + '" style="left:' + l + '%;bottom:35.42%;width:4.2%;--tilt:0deg">' +
            (kindle ? '<span class="kd-screen">' + img + '</span><span class="kd-name">kindle</span>' : img) + "</a>";
        };
        return pageHead("store") + '<div class="gs-first gs-store" data-scene="shop">' + GS_STORE +
          (function () { var n = Math.min(3, bk.length), w = 4.2, g = 3, x0 = 59.17 - (n * w + (n - 1) * g) / 2; return bk.slice(0, 3).map(function (x, k) { return onTable(x, (x0 + k * (w + g)).toFixed(2), k === 0); }).join(""); })() +
          thing(clothes[0], 86.5, 25, 5) + thing(clothes[1], 92.7, 25, 3) + thing(bags[0], 87.2, 82, 5) + thing(charms[0], 96, 70, 3) +
          (EDIT ? '<button type="button" class="room-plus gs-plus" data-act="item" data-file="store" aria-label="Add a thing to sell">+</button>' : "") +
          '</div><p class="gs-more"><a class="mini-btn" href="#things">Everything in the shop</a> <a class="mini-btn" href="#books">' + esc(title("books")) + "</a></p>";
      }
      if (r === "books") {
        return '<p class="reader-back"><a href="#">← ' + esc(title("store")) + "</a></p>" + '<h2 class="shop-h">' + esc(title("books")) + "</h2>" +
          (books.length ? tiles(books.map(function (it, i) { return Object.assign({}, it, { url: href("books", "b-" + i) }); }), "books shelf", cols("books", 4)) : emptyNote());
      }
      var its = (D.store || {}).items || [];
      var cats = []; its.forEach(function (i) { if (i.category && cats.indexOf(i.category) < 0) cats.push(i.category); });
      var cur = STATE.storeCat || "All";
      var shown = its.filter(function (i) { return cur === "All" || i.category === cur; });
      return '<p class="reader-back"><a href="#">← ' + esc(title("store")) + "</a></p>" + chips(cats, cur, "store-cat", "store") + addButton("+ New item", 'data-act="item" data-file="store"') +
        (shown.length ? tiles(shown, shape("store", "4 / 5"), cols("store", 4), function (it) { return storeAction(it) + listTools("store", its.indexOf(it), its.length); }) : emptyNote());
    },

    traces: function () {
      var t = D.traces || {}, its = t.items || [];
      var ORDER = ["Published", "Shown", "Talks", "Collaborations", "Memberships", "Mentions"];
      var groups = {};
      its.forEach(function (i) { var k = i.kind || "Mentions"; (groups[k] = groups[k] || []).push(i); });
      var kinds = ORDER.filter(function (k) { return groups[k]; }).concat(Object.keys(groups).filter(function (k) { return ORDER.indexOf(k) < 0; }));
      var summary = kinds.length ? '<p class="trace-sum">' + kinds.map(function (k) { return esc(k) + " " + groups[k].length; }).join(" · ") + "</p>" : "";
      var body = kinds.map(function (k) {
        var rows = groups[k].slice().sort(function (a, b) { return String(b.year || "").localeCompare(String(a.year || "")); });
        return '<section class="trace-group"><h2 class="block-title">' + esc(k) + '</h2><ol class="rows">' + rows.map(function (r) {
          return '<li class="row"><span class="row-date">' + esc(r.year || "") + '</span><span class="row-main">' +
            a(r.url, esc(r.title) + arrow(r.url), "row-title") + (r.where ? '<span class="row-note">' + esc(r.where) + "</span>" : "") + "</span>" +
            (EDIT ? '<span class="row-end"><button type="button" class="mini-btn" data-act="item" data-file="traces" data-i="' + its.indexOf(r) + '">Edit</button></span>' : "") + "</li>";
        }).join("") + "</ol></section>";
      }).join("");
      return (STATE.inShop ? "" : pageHead("traces")) +
        (t.note ? '<div class="prose trace-note"' + (EDIT ? ' data-act="sheet" data-sheet="traces-note" title="Click to edit"' : "") + ">" + md(t.note) + "</div>"
          : EDIT ? '<p class="blk-hint" data-act="sheet" data-sheet="traces-note">Click to write a few lines at the top (optional)</p>' : "") +
        addButton("+ Add a trace", 'data-act="item" data-file="traces"') + summary + (body || emptyNote());
    },

    follow: function () {
      // a mailbox and a phone. Come near the mailbox and its door folds open, the flag goes up, a letter slips in; tap it
      // and you're at the mailbox, writing — the letter on the right, nothing to close by accident. Come near the phone and
      // it lights up, the handset lifts; tap it and it's dialling, with the ways to keep in touch beside it: follow,
      // subscribe, find the books. All on one screen.
      var s = D.settings || {}, r = hash(), all = [];
      var T = function (key, def, cls, ph) { var v = key in s ? s[key] : def; if (!v && !EDIT) return ""; return '<p class="' + cls + ' lay-txt" data-pk="' + key + '"' + ed("data/settings.json#" + key, s, key, ph || def) + ">" + esc(v || "") + "</p>"; };
      ((D.follow || {}).groups || []).forEach(function (g, gi) { (g.links || []).forEach(function (l) { if (l && l.label && (l.url || EDIT)) all.push({ l: l, gi: gi }); }); });
      var tile = function (x) {
        var inner = '<span class="kt-ic">' + platformIcon(x.l.label) + '</span><span class="kt-t"><b>' + esc(x.l.label) + "</b><i>" + esc(x.l.handle || (x.l.url ? hostOf(x.l.url).replace(/^www\./, "") : "add a link")) + "</i></span>";
        var spec = EDIT ? ' data-edit-spec="' + esc(JSON.stringify({ mode: "item", file: "follow", i: String(x.gi) })) + '"' : "";
        return x.l.url ? '<a class="kt" href="' + esc(x.l.url) + '" target="_blank" rel="noopener"' + spec + ">" + inner + "</a>" : '<span class="kt off"' + spec + ">" + inner + "</span>";
      };
      var shop = all.filter(function (x) { return /kindle|amazon|apple books|books|shop|store|gumroad|etsy/i.test(x.l.label); }), follow = all.filter(function (x) { return shop.indexOf(x) < 0; });
      var mailbox = '<div class="cs-mailbox-wrap" data-scene="mailbox"><a class="room cs-mailbox' + (r === "mail" ? " open" : "") + '" href="#mail" aria-label="Send me a letter">' + device("mailbox") + "</a></div>";
      var phone = '<div class="cs-phone' + (r === "phone" ? " lifted dialing" : "") + '" data-scene="phone"><a class="ph-tap" href="#phone" aria-label="Keep in touch"></a>' +
        device("phone2", '<span class="ph-screen">' + (r === "phone" ? esc(STATE.dialed || "") + '<span class="ph-cur">_</span>' : "") + "</span>") + "</div>";
      if (r === "mail") {
        return '<div class="cs-room">' + mailbox + '<div class="cs-side" data-scene="letter">' + T("connect_mail_h", "Send me a letter", "cs-h") +
          '<form class="mail-form" data-form="message">' +
          '<div class="mail-two"><label class="ed-field"><span class="ed-label">Name</span><input class="ed-input" name="name" maxlength="120" required></label>' +
          '<label class="ed-field"><span class="ed-label">Email</span><input class="ed-input" name="email" type="email" maxlength="200" required></label></div>' +
          '<label class="ed-field"><span class="ed-label">Other ways to reach you (optional)</span><input class="ed-input" name="contact" maxlength="200"></label>' +
          '<label class="ed-field"><span class="ed-label">Message</span><textarea class="ed-input" name="text" rows="6" maxlength="10000" required></textarea></label>' +
          '<p class="mail-row"><span class="j-hint mail-count">0 / 10,000</span><button type="submit" class="pill solid">Send</button></p></form></div></div>';
      }
      if (r === "phone") {
        return '<div class="cs-room">' + phone + '<div class="cs-side" data-scene="keep">' + T("connect_keep_h", "Keep in touch", "cs-h") + T("connect_lead", "", "cs-lead", "A line under it (optional)") +
          (follow.length ? T("connect_follow", "Follow & subscribe", "cs-sub") + '<div class="kt-grid">' + follow.map(tile).join("") + "</div>" : "") +
          (shop.length ? T("connect_books", "Books", "cs-sub") + '<div class="kt-grid">' + shop.map(tile).join("") + "</div>" : "") +
          (EDIT ? '<p class="owner-tools"><button type="button" class="pill" data-act="item" data-file="follow">+ Add a place</button></p>' : "") + "</div></div>";
      }
      return pageHead("follow") + '<div class="contact-scene cs-grid" data-scene="connect">' +
        T("connect_w1", "Send me a letter", "cs-word cs-w1") + T("connect_w2", "Keep in touch", "cs-word cs-w2") + mailbox + phone + "</div>";
    },

    write: function () {
      if (!EDIT) return '<div class="page-head"><h1>Private</h1><p class="intro">This page is only for the studio\'s owner.</p></div>';
      // the library: my articles on the bookcase (drawn by writer.js), and below it what has come out — published papers, talks, press
      return '<div id="writer" class="writer"></div>';
    },
    _unused_press: function () {
      // ...on the same kind of bookcase: each published paper, talk or mention a book standing on the shelf
      var tr = ((D.traces || {}).items || []).map(function (t, i) { return { t: t, i: i }; })
        .sort(function (a, b) { return String(b.t.year || "").localeCompare(String(a.t.year || "")); });
      var spines = tr.map(function (x, n) {
        var t = x.t, h = [176, 188, 168, 182, 194, 172][n % 6], w = 40 + (String(t.title || "").length % 4) * 6;
        var inner = '<span class="lib-spine-t">' + esc(t.title || t.where || "") + '</span><span class="lib-spine-n">' + esc(t.year || "") + "</span>";
        var st = ' style="--w:' + w + "px;--h:" + h + 'px"', tip = ' title="' + esc([t.kind, t.title, t.where, t.year].filter(Boolean).join(" · ")) + '"';
        return '<li class="lib-book"' + st + ">" + (EDIT ? '<button type="button" class="lib-spine" data-act="item" data-file="traces" data-i="' + x.i + '"' + tip + ">" + inner + "</button>"
          : t.url ? '<a href="' + esc(t.url) + '" target="_blank" rel="noopener"' + tip + ">" + inner + "</a>" : '<span class="lib-spine"' + tip + ">" + inner + "</span>") + "</li>";
      }).join("") + (EDIT ? '<li class="lib-book lib-new" style="--w:44px;--h:170px"><button type="button" data-act="item" data-file="traces" aria-label="Add">+</button></li>' : "");
      return spines;
    },

    locked: function () {
      var s = D.settings || {};
      return '<section class="curtain"><img class="curtain-logo" src="' + esc(asset(s.logo_large || "assets/img/logo.png")) + '" alt="' + esc(s.name) + '">' +
        '<p class="curtain-line">' + esc(s.locked_note || "Private for now. Back soon.") + "</p>" +
        (s.email ? '<p class="curtain-mail">' + esc(s.email) + "</p>" : "") + "</section>";
    },

    notfound: function () {
      return '<div class="page-head"><h1>Not here</h1><p class="intro">This page doesn\'t exist.</p></div>' +
        '<p class="links"><a class="pill" href="' + esc(href("home")) + '">Back to the studio</a></p>';
    }
  };

  /* ---------- ongoing projects ---------- */
  var SORT_LABEL = { "date-asc": "Oldest first", "date-desc": "Newest first", title: "A–Z", number: "By number" };
  function loadProject(id) {
    return getJSON("data/gen/ongoing-" + id + ".json").then(function (j) {
      D.project = localize(j || { project: { id: id }, entries: [] });
      mergeDraftsInto("project");
    });
  }
  function entryLabel(e, i) {
    return e.number !== "" && e.number != null ? "No. " + e.number : "No. " + (i + 1);
  }
  /* English / 中文 / side by side, for text written in Chinese */
  function readerTools(e) {
    var tools = "";
    if (hasEnglish(e) && (OWNER || (D.settings || {}).language_switch)) {
      var m = STATE.readMode || "main";
      tools += '<div class="read-modes" role="tablist">' +
        [["main", LANG === "zh" ? "中文" : "English"], ["other", LANG === "zh" ? "English" : "中文"], ["both", "对照 · Side by side"]].map(function (x) {
          return '<button type="button" role="tab" aria-selected="' + (m === x[0]) + '" class="chip' + (m === x[0] ? " on" : "") + '" data-act="readmode" data-val="' + x[0] + '">' + x[1] + "</button>";
        }).join("") + "</div>";
    }
    if (OWNER && !PREVIEW) tools += '<p class="owner-tools"><button type="button" class="pill" data-act="edit" data-kind="entry" data-id="' + esc(e.id) + '">Edit</button>' +
      deskBtn("content/entries/" + e.id + ".json", e, e.title_zh || e.title) + "</p>";
    return tools;
  }
  function readerBody(e) {
    var m = STATE.readMode || "main";
    var other = LANG === "zh" ? (e.text_en || null) : e.text_zh;
    // when the page shows Chinese, the English is the field the build wrote before localize() swapped it
    if (LANG === "zh" && e.text_zh) other = e.__en || null;
    if (m === "other" && other) return '<div class="prose">' + md(other) + "</div>";
    if (m === "both" && other) {
      var a = String(e.text || "").split(/\n{2,}/), b = String(other).split(/\n{2,}/);
      if (a.length === b.length) {
        return '<div class="bilingual">' + a.map(function (pa, i) {
          return '<div class="bi-row"><div class="prose">' + md(pa) + '</div><div class="prose alt">' + md(b[i]) + "</div></div>";
        }).join("") + "</div>";
      }
      return '<div class="bilingual cols"><div class="prose">' + md(e.text) + '</div><div class="prose alt">' + md(other) + "</div></div>";
    }
    return '<div class="prose">' + md(e.text) + "</div>";
  }
  // a Kindle or an iPad drawn as a picture; its screen holds the cover, the title page and every chapter, and scrolls.
  // On a collection's front page the whole device is the way in: tap it to read in it.
  // turn the device's screen a page left or right (it also scrolls up and down): the next page is the next picture or
  // chapter start, or one screenful further inside a long chapter
  function rdvTurn(d) {
    var g = document.querySelector(".rdv > .rdv-dev .rdv-glass"); if (!g) return;
    var top = g.scrollTop, h = g.clientHeight, gt = g.getBoundingClientRect().top - top, stops = [];
    Array.prototype.forEach.call(g.querySelectorAll(".rdv-cover, .rdv-tp, .rdv-ch, .rdv-ch img"), function (el) { stops.push(Math.round(el.getBoundingClientRect().top - gt)); });
    stops.sort(function (x, y) { return x - y; });
    var to;
    if (d > 0) { to = top + h; stops.forEach(function (y) { if (y > top + 4 && y < to) to = y; }); }
    else { to = Math.max(0, top - h); stops.forEach(function (y) { if (y < top - 4 && y > to) to = y; }); }
    g.scrollTo({ top: to, behavior: "smooth" });
  }
  var RDV_SW = { x: 0, t: 0 };
  document.addEventListener("wheel", function (e) {
    var g = e.target.closest && e.target.closest(".rdv > .rdv-dev .rdv-glass");
    if (!g || Math.abs(e.deltaX) < 30 || Math.abs(e.deltaX) < Math.abs(e.deltaY) * 1.5 || Date.now() - RDV_SW.t < 600) return;
    e.preventDefault(); RDV_SW.t = Date.now(); rdvTurn(e.deltaX > 0 ? 1 : -1);
  }, { passive: false });
  document.addEventListener("touchstart", function (e) { if (e.target.closest && e.target.closest(".rdv-glass")) RDV_SW.x = e.touches[0].clientX; }, { passive: true });
  document.addEventListener("touchend", function (e) {
    if (!(e.target.closest && e.target.closest(".rdv > .rdv-dev .rdv-glass")) || !RDV_SW.x) return;
    var dx = e.changedTouches[0].clientX - RDV_SW.x; RDV_SW.x = 0;
    if (Math.abs(dx) > 50) rdvTurn(dx < 0 ? 1 : -1);
  }, { passive: true });
  // the next and the previous work on an inner page, for scrolling or swiping past the end (see the gestures below).
  // Each is a hash ("#s-x") or the attributes of a button that already does it ('data-act="room-pick" …')
  function nbr(prev, next) {
    var one = function (x, d) {
      if (!x) return "";
      return x.charAt(0) === "#" ? '<a hidden data-nbr="' + d + '" href="' + esc(x) + '"></a>' : '<button type="button" hidden data-nbr="' + d + '" ' + x + "></button>";
    };
    return '<span class="nbr" hidden>' + one(prev, -1) + one(next, 1) + "</span>";
  }
  window.AlyxNbr = nbr;
  var NB = { acc: 0, last: 0, lock: 0, x: 0, y: 0 };
  function nbrGo(d) {
    var b = document.querySelector('#main .rdv-pic-step[data-d="' + d + '"]') || document.querySelector('#main [data-nbr="' + d + '"]'); if (!b) return false;
    NB.lock = Date.now() + 900; NB.acc = 0; b.click(); return true;
  }
  // can something under the pointer still scroll this way? then the scroll is its own
  function canScroll(el, dx, dy) {
    for (; el && el !== document.body && el.nodeType === 1; el = el.parentElement) {
      var cs = getComputedStyle(el);
      if (dy && /(auto|scroll)/.test(cs.overflowY) && el.scrollHeight > el.clientHeight + 2) {
        if (dy > 0 ? el.scrollTop + el.clientHeight < el.scrollHeight - 2 : el.scrollTop > 2) return true;
      }
      if (dx && /(auto|scroll)/.test(cs.overflowX) && el.scrollWidth > el.clientWidth + 2) {
        if (dx > 0 ? el.scrollLeft + el.clientWidth < el.scrollWidth - 2 : el.scrollLeft > 2) return true;
      }
    }
    var de = document.scrollingElement || document.documentElement;
    if (dy && (dy > 0 ? window.scrollY + window.innerHeight < de.scrollHeight - 2 : window.scrollY > 2)) return true;
    return false;
  }
  document.addEventListener("wheel", function (e) {
    if (e.defaultPrevented || e.ctrlKey || !document.querySelector("#main .nbr") || (e.target.closest && e.target.closest(".dbl-menu, .ed-sheet, .lightbox"))) return;
    var now = Date.now(), dx = e.deltaX, dy = e.deltaY, hor = Math.abs(dx) > Math.abs(dy);
    if (now < NB.lock) { NB.lock = Math.max(NB.lock, now + 250); return; }   // let a fling die out before the next turn
    if (canScroll(e.target, hor ? dx : 0, hor ? 0 : dy)) { NB.acc = 0; return; }
    if (now - NB.last > 300) NB.acc = 0;
    NB.last = now; NB.acc += hor ? dx : dy;
    if (Math.abs(NB.acc) > 140) nbrGo(NB.acc > 0 ? 1 : -1);
  }, { passive: true });
  document.addEventListener("touchstart", function (e) { NB.x = e.touches[0].clientX; NB.y = e.touches[0].clientY; NB.t0 = e.target; }, { passive: true });
  document.addEventListener("touchend", function (e) {
    if (!document.querySelector("#main .nbr") || !NB.t0 || (NB.t0.closest && NB.t0.closest(".rdv-glass, .dbl-menu, .ed-sheet, .lightbox"))) return;
    var dx = e.changedTouches[0].clientX - NB.x, dy = e.changedTouches[0].clientY - NB.y, hor = Math.abs(dx) > Math.abs(dy);
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 60 || Date.now() < NB.lock) return;
    if (!hor && canScroll(NB.t0, 0, -dy)) return;
    nbrGo((hor ? dx : dy) < 0 ? 1 : -1);
  }, { passive: true });
  document.addEventListener("keydown", function (e) {
    if (!document.querySelector("#main .nbr") || (e.target.closest && e.target.closest("input, textarea, select, [contenteditable], .ed-sheet, .lightbox"))) return;
    var k = e.key, d = k === "ArrowDown" || k === "PageDown" ? 1 : k === "ArrowUp" || k === "PageUp" ? -1 : 0;
    if (!d && (k === "ArrowRight" || k === "ArrowLeft") && !document.querySelector("#main .vr-step, .rdv > .rdv-dev")) d = k === "ArrowRight" ? 1 : -1;
    if (!d || (k.indexOf("Arrow") < 0 ? false : canScroll(document.activeElement && document.activeElement !== document.body ? document.activeElement : document.querySelector("#main"), 0, d))) return;
    if (nbrGo(d)) e.preventDefault();
  });
  // inside any section (a device, a series, a chapter, a book): a little curled arrow under the logo goes back up one step
  function backArrow(page) {
    var old = document.querySelector(".go-back"); if (old) old.remove();
    if (!hash() || page === "home") return;
    var b = document.createElement("button"); b.type = "button"; b.className = "go-back"; b.setAttribute("aria-label", "Back");
    b.innerHTML = '<svg class="doodle" viewBox="0 0 40 28" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">' +
      '<path d="M34 23 Q35 9 20 9 L7 9"/><path d="M13 3 L6 9 L13 15"/></g></svg>';
    var goBack = function () { var a = document.querySelector("#main .reader-back a, #main .rdv-back"); if (a) a.click(); else location.hash = ""; };
    // where you put it and how big (yours: drag it; double-click for bigger, smaller or back to where it was)
    var BK = "site/back", lo = function () { return Object.assign({}, (((D.layout || {}).scenes || {})[BK]) || {}); };
    var put = function (o) { b.style.translate = (o.dx || 0) + "px " + (o.dy || 0) + "px"; b.style.scale = o.s ? String(o.s) : ""; };
    put(lo());
    var drag = null, moved = 0, tm = 0;
    b.addEventListener("click", function (e) {
      if (Date.now() - moved < 400) return;
      if (!EDIT) return goBack();
      if (e.detail > 1) { clearTimeout(tm); return; }
      tm = setTimeout(goBack, 280);
    });
    if (EDIT) {
      b.addEventListener("pointerdown", function (e) { var o = lo(); drag = { x: e.clientX, y: e.clientY, dx: o.dx || 0, dy: o.dy || 0, s: o.s, go: false }; b.setPointerCapture(e.pointerId); });
      b.addEventListener("pointermove", function (e) {
        if (!drag) return; var mx = e.clientX - drag.x, my = e.clientY - drag.y;
        if (!drag.go && Math.abs(mx) + Math.abs(my) < 6) return; drag.go = true;
        put({ dx: drag.dx + mx, dy: drag.dy + my, s: drag.s });
      });
      b.addEventListener("pointerup", function (e) {
        if (!drag) return; var d = drag; drag = null; if (!d.go) return;
        moved = Date.now();
        saveLayout(BK, { dx: Math.round(d.dx + e.clientX - d.x), dy: Math.round(d.dy + e.clientY - d.y), s: d.s });
      });
      b.addEventListener("dblclick", function (e) {
        e.preventDefault(); e.stopPropagation(); clearTimeout(tm);
        var o = lo();
        ownerMenu(e.clientX + 6, e.clientY + 6, [
          ["Make this bigger", function () { o.s = Math.min(3, Math.round(((o.s || 1) * 1.2) * 100) / 100); saveLayout(BK, o); put(o); }],
          ["Make this smaller", function () { o.s = Math.max(0.5, Math.round(((o.s || 1) / 1.2) * 100) / 100); saveLayout(BK, o); put(o); }],
          ["Put this picture back as it was", function () { saveLayout(BK, {}); put({}); }]
        ]);
      });
    }
    var brand = document.querySelector(".brand");
    if (!brand) return;
    brand.parentElement.appendChild(b);
    doodle(b);
  }
  // "Look inside" a book: a window with the book open on two pages of its preview; › turns the page, and after the sample a
  // page asks the reader to buy it (with the shops); ‹ goes back; ✕, Esc or a tap outside closes it
  var OPEN_BOOK = '<svg class="doodle bk-art" viewBox="0 0 400 300" preserveAspectRatio="none" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round">' +
    '<path d="M20 46 L20 280 L194 290 Q200 296 206 290 L380 280 L380 46"/>' +                     // the cover boards behind
    '<path d="M28 40 L28 272 Q112 264 196 284"/><path d="M372 40 L372 272 Q288 264 204 284"/>' +   // the page block's outer edge
    '<path d="M34 36 L34 268"/><path d="M366 36 L366 268"/>' +                                      // a few page edges
    '<path d="M40 30 Q120 8 200 42 Q280 8 360 30"/>' +                                              // the top of the pages, dipping to the spine
    '<path d="M40 30 L40 262"/><path d="M360 30 L360 262"/>' +
    '<path d="M40 262 Q120 252 200 276 Q280 252 360 262"/>' +                                      // the bottom of the pages
    '<path d="M200 42 L200 276"/></g></svg>';
  window.AlyxOpenBook = OPEN_BOOK;
  function bookLook(bi, pg) {
    var book = (((D.books || {}).items) || [])[bi]; if (!book) return;
    var old = document.querySelector(".bk-modal"); if (old) old.remove();
    var pv = book.preview || book.about || "", shops = list(book.links).filter(function (l) { return l && l.label && l.url; });
    var lines = function (n) { var o = ""; for (var k = 0; k < n; k++) o += '<span class="bk2-ln" style="width:' + [92, 86, 95, 78, 90, 60, 0, 88, 94, 82, 91, 70][k % 12] + '%"></span>'; return o; };
    var inner = pg === 0
      ? '<div class="bkm-flow prose">' + (pv ? md(pv) : '<div class="bk2-lines">' + lines(52) + "</div>") + "</div>"
      : '<div class="bkm-two"><div class="bkm-pg"><p>That is where the sample ends.</p></div><div class="bkm-pg"><p>To keep reading, choose where to buy it.</p>' +
          (shops.length ? '<p class="bkm-shops">' + shops.map(function (l) { return a(l.url, esc(l.label) + arrow(l.url), "pill"); }).join(" ") + "</p>" : '<p class="bkm-soon">Coming soon.</p>') + "</div></div>";
    var m = document.createElement("div"); m.className = "bk-modal"; m.setAttribute("role", "dialog"); m.setAttribute("aria-label", "Look inside");
    m.innerHTML = '<button type="button" class="bkm-x" aria-label="Close">✕</button>' +
      '<button type="button" class="bkm-turn" data-d="-1" aria-label="Turn back"' + (pg === 0 ? " disabled" : "") + '>‹</button>' +
      '<div class="bkm-book"><div class="bkm-pages">' + OPEN_BOOK + '<div class="bk-text">' + inner + "</div></div></div>" +
      '<button type="button" class="bkm-turn" data-d="1" aria-label="Turn the page"' + (pg > 0 ? " disabled" : "") + '>›</button>';
    document.body.appendChild(m); doodle(m);
    var close = function () { m.remove(); document.removeEventListener("keydown", key); };
    var key = function (e) { if (e.key === "Escape") close(); if (e.key === "ArrowRight" && pg === 0) { close(); bookLook(bi, 1); } if (e.key === "ArrowLeft" && pg > 0) { close(); bookLook(bi, 0); } };
    document.addEventListener("keydown", key);
    m.addEventListener("click", function (e) {
      if (e.target.closest("a")) return;
      var tb = e.target.closest(".bkm-turn"); if (tb) { if (tb.disabled) return; close(); bookLook(bi, pg + +tb.getAttribute("data-d")); return; }
      if (e.target.closest(".bkm-x") || e.target === m) { close(); return; }
      if (e.target.closest(".bkm-pages") && pg === 0) { close(); bookLook(bi, 1); }
    });
    var sx = 0; m.addEventListener("touchstart", function (e) { sx = e.touches[0].clientX; }, { passive: true });
    m.addEventListener("touchend", function (e) { var dx = e.changedTouches[0].clientX - sx; if (Math.abs(dx) < 50) return; if (dx < 0 && pg === 0) { close(); bookLook(bi, 1); } else if (dx > 0 && pg > 0) { close(); bookLook(bi, 0); } }, { passive: true });
    handBox();
  }
  function rdvDevice(p, es, dev, pk, door) {
    var who = (D.settings || {}).name || "";
    var inner = '<div class="rdv-cover">' + (p.cover ? '<img src="' + esc(asset(p.cover)) + '" alt="">' : '<p class="rdv-ct">' + esc(p.title) + "</p>") + "</div>" +
      '<div class="rdv-tp"><p class="rdv-tp-t">' + esc(p.title) + "</p>" + (p.note ? '<p class="rdv-tp-n">' + esc(p.note) + "</p>" : "") + (who ? '<p class="rdv-tp-a">' + esc(who) + "</p>" : "") + "</div>" +
      (door ? "" : es.map(function (e, i) {
        return '<section class="rdv-ch"><p class="rdv-no">' + esc(entryLabel(e, i)) + "</p>" + (e.title ? '<p class="rdv-ch-t">' + esc(e.title) + "</p>" : "") +
          list(e.images).map(function (src) { return pic(src, ""); }).join("") + (e.text ? '<div class="rdv-ch-x">' + md(e.text) + "</div>" : "") + "</section>";
      }).join(""));
    var body = '<div class="rdv-glass">' + inner + "</div>" + (dev === "kindle" ? '<span class="rdv-brand">kindle</span>' : '<span class="dv-cam"></span>');
    if (!door) body += '<button type="button" class="rdv-turn rdv-prev" data-act="rdv-turn" data-d="-1" aria-label="Page back">‹</button><button type="button" class="rdv-turn rdv-next" data-act="rdv-turn" data-d="1" aria-label="Next page">›</button>';
    var cls = "rdv-dev rdv-" + dev + (door ? " rdv-mini" : "") + " lay-txt";
    if (door && es.length) return '<a class="' + cls + '" data-pk="' + pk + '" href="#' + esc(p.id + "/" + es[0].id) + '" data-act="read-in" data-dev="' + dev + '" aria-label="Read in ' + (dev === "kindle" ? "Kindle" : "iPad") + '">' + body + "</a>";
    return '<div class="' + cls + '" data-pk="' + pk + '">' + body + "</div>";
  }
  function projectView(data, entryId) {
    var p = data.project, es = data.entries || [];
    var can = p.download === "public" || OWNER;
    var kind = p.kind || "mixed";
    var formats = kind === "image" ? ["pdf", "epub", "zip"] : ["epub", "pdf", "zip"];
    var head = '<p class="reader-back"><a href="' + esc(href("ongoing")) + '">← ' + esc(title("ongoing")) + "</a></p>" + (entryId ? "" : savedLine("content/projects/" + p.id + ".json")) +
      '<div class="page-head"><h1' + ed("content/projects/" + p.id + ".json#title", p, "title", "Collection name") + ">" + esc(p.title) + "</h1>" +
      (p.note || EDIT ? '<p class="intro"' + ed("content/projects/" + p.id + ".json#note", p, "note", "A line about this collection (optional)", true) + ">" + esc(p.note || "") + "</p>" : "") +
      '<p class="series-meta">' + esc([es.length + (es.length === 1 ? " entry" : " entries"), SORT_LABEL[p.sort] || "", p.status === "finished" ? "Finished" : "Ongoing"].filter(Boolean).join(" · ")) + "</p>" +
      (can && es.length ? downloadBar("project:" + p.id, formats, "Download") : "") +
      (EDIT ? '<p class="owner-tools"><button type="button" class="pill solid" data-act="new" data-kind="entry" data-project="' + esc(p.id) + '">+ New entry</button> ' +
        '<button type="button" class="mini-btn" data-act="sheet" data-sheet="project" data-id="' + esc(p.id) + '">Collection settings</button>' + deskBtn("content/projects/" + p.id + ".json", p) + hiddenBtn("content/projects/" + p.id + ".json", p) + "</p>" : "") + "</div>";

    if (entryId) {
      var idx = -1; es.forEach(function (e, i) { if (e.id === entryId) idx = i; });
      if (idx > -1) {
        var e = es[idx];
        var prev = es[idx - 1] ? '<a href="#' + esc(p.id + "/" + es[idx - 1].id) + '">← ' + esc(es[idx - 1].title || entryLabel(es[idx - 1], idx - 1)) + "</a>" : "<span></span>";
        var next = es[idx + 1] ? '<a href="#' + esc(p.id + "/" + es[idx + 1].id) + '">' + esc(es[idx + 1].title || entryLabel(es[idx + 1], idx + 1)) + " →</a>" : "<span></span>";
        var dvk = STATE.readDev === "ipad" ? "ipad" : "kindle";
        var swap = '<p class="rdv-swap"><button type="button" class="rdv-b' + (dvk === "kindle" ? " on" : "") + '" data-act="read-dev" data-dev="kindle">Kindle</button><button type="button" class="rdv-b' + (dvk === "ipad" ? " on" : "") + '" data-act="read-dev" data-dev="ipad">iPad</button></p>';
        // left: the Kindle or iPad as a picture whose screen really scrolls — cover, title page, then the whole collection
        // right: this chapter, to read straight away
        var pics = list(e.images);
        if (kind === "image" && pics.length) {
          // a picture book: on the right one picture at a time, turned left and right (‹ › at its sides, arrow keys, a sideways swipe)
          var pk = STATE.rpic && STATE.rpic.id === e.id ? Math.min(STATE.rpic.i, pics.length - 1) : 0;
          var step = function (d, ch) { return '<button type="button" class="rdv-pic-step" data-act="rpic" data-id="' + esc(e.id) + '" data-n="' + pics.length + '" data-at="' + pk + '" data-d="' + d + '" aria-label="' + (d < 0 ? "Previous" : "Next") + '">' + ch + "</button>"; };
          return '<div class="rdv rdv-' + dvk + '" data-scene="reader">' + rdvDevice(p, es, dvk, "dev") +
            '<div class="rdv-read rdv-pics lay-txt" data-pk="text"><div class="rdv-top"><a class="rdv-back" href="#' + esc(p.id) + '">← ' + esc(p.title) + "</a>" + swap + "</div>" +
            '<div class="rdv-stage">' + step(-1, "‹") + '<figure class="rdv-pic">' + pic(pics[pk], e.title) + "</figure>" + step(1, "›") + "</div>" +
            '<p class="rdv-pic-cap">' + esc([entryLabel(e, idx), e.title || "", pics.length > 1 ? (pk + 1) + " / " + pics.length : ""].filter(Boolean).join(" · ")) + "</p>" +
            (e.text ? '<div class="prose rdv-pic-note">' + md(e.text) + "</div>" : "") + readerTools(e) + "</div></div>" +
            nbr(es[idx - 1] ? "#" + p.id + "/" + es[idx - 1].id : "", es[idx + 1] ? "#" + p.id + "/" + es[idx + 1].id : "");
        }
        return '<div class="rdv rdv-' + dvk + '" data-scene="reader">' + rdvDevice(p, es, dvk, "dev") +
          '<div class="rdv-read lay-txt" data-pk="text"><div class="rdv-top"><a class="rdv-back" href="#' + esc(p.id) + '">← ' + esc(p.title) + "</a>" + swap + "</div>" +
          '<article class="reader rdv-text"><header class="reader-head"><p class="reader-kicker">' + esc(entryLabel(e, idx)) + "</p><h1>" + esc(e.title || "") + "</h1>" +
          (STATE.readMode === "both" && e.title_zh && e.title_zh !== e.title ? '<p class="reader-alt">' + esc(LANG === "zh" ? e.title_en || "" : e.title_zh) + "</p>" : "") +
          '<p class="reader-meta">' + esc(fmtDay(e.date)) + "</p>" + readerTools(e) + "</header>" +
          list(e.images).map(function (src) { return '<figure class="reader-fig">' + pic(src, e.title) + "</figure>"; }).join("") +
          (e.audio ? '<audio class="player" controls preload="none" src="' + esc(asset(e.audio)) + '"></audio>' : "") +
          readerBody(e) + '<nav class="pager" aria-label="Entries">' + prev + next + "</nav>" + savedLine("content/entries/" + e.id + ".json") + "</article></div></div>" +
          nbr(es[idx - 1] ? "#" + p.id + "/" + es[idx - 1].id : "", es[idx + 1] ? "#" + p.id + "/" + es[idx + 1].id : "");
      }
    }
    if (!es.length) return head + emptyNote("First entry soon.");
    {
      return '<div class="rdv-pick" data-scene="contents">' +
        '<div class="rdv-info lay-txt" data-pk="info"><p class="reader-back"><a href="' + esc(href("ongoing")) + '">← ' + esc(title("ongoing")) + "</a></p>" +
          "<h1" + ed("content/projects/" + p.id + ".json#title", p, "title", "Collection name") + ">" + esc(p.title) + "</h1>" +
          (p.note || EDIT ? '<p class="intro"' + ed("content/projects/" + p.id + ".json#note", p, "note", "A line about this collection (optional)", true) + ">" + esc(p.note || "") + "</p>" : "") +
          '<p class="series-meta">' + esc([es.length + (es.length === 1 ? " entry" : " entries"), p.status === "finished" ? "Finished" : "Ongoing"].join(" · ")) + "</p>" +
          (EDIT ? '<p class="owner-tools"><button type="button" class="pill solid" data-act="new" data-kind="entry" data-project="' + esc(p.id) + '">+ New entry</button> ' +
            '<button type="button" class="mini-btn" data-act="sheet" data-sheet="project" data-id="' + esc(p.id) + '">Collection settings</button>' + deskBtn("content/projects/" + p.id + ".json", p) + hiddenBtn("content/projects/" + p.id + ".json", p) + "</p>" : "") + "</div>" +
        '<div class="rdv-pair">' + rdvDevice(p, es, "kindle", "kindle", true) + rdvDevice(p, es, "ipad", "ipad", true) + "</div>" +
        '<div class="rdv-dl lay-txt" data-pk="dl">' + (can ? downloadBar("project:" + p.id, formats, "Download") : "") + savedLine("content/projects/" + p.id + ".json") + "</div></div>";
    }
    if (kind === "text") {
      return head + '<ol class="rows">' + es.map(function (e, i) {
        return '<li class="row"><span class="row-date">' + esc(fmtDay(e.date)) + '</span><span class="row-main">' +
          '<a class="row-title" href="#' + esc(p.id + "/" + e.id) + '">' + esc(e.title || entryLabel(e, i)) + "</a></span>" +
          '<span class="row-end">' + esc(entryLabel(e, i)) +
          (OWNER && !PREVIEW ? ' <button type="button" class="mini-btn" data-act="edit" data-kind="entry" data-id="' + esc(e.id) + '">Edit</button>' : "") + "</span></li>";
      }).join("") + "</ol>";
    }
    if (kind === "image") {
      return head + tiles(es.map(function (e, i) {
        return { id: e.id, src: e, title: e.title, note: cut(plain(e.text), 80), image: list(e.images)[0], act: 'data-act="lightbox" data-src="project:' + esc(p.id) + '" data-i="' + i + '"' };
      }), "1 / 1", cols("visual", 4), ownerEdit("entry"));
    }
    return head + '<div class="entry-list">' + es.map(function (e, i) {
      return '<article class="post"><p class="post-meta"><a href="#' + esc(p.id + "/" + e.id) + '">' + esc(entryLabel(e, i)) + " · " + esc(fmtDay(e.date)) + "</a>" +
        (OWNER && !PREVIEW ? ' <button type="button" class="mini-btn" data-act="edit" data-kind="entry" data-id="' + esc(e.id) + '">Edit</button>' : "") + "</p>" +
        (e.title ? '<h2 class="text-title">' + esc(e.title) + "</h2>" : "") +
        (list(e.images).length ? '<div class="post-images n' + Math.min(list(e.images).length, 4) + '">' + list(e.images).map(function (src, k) {
          return '<button type="button" class="post-img" data-act="lightbox" data-src="entry:' + esc(e.id) + '" data-i="' + k + '">' + pic(src, "") + "</button>";
        }).join("") + "</div>" : "") +
        (e.text ? '<div class="prose">' + md(e.text) + "</div>" : "") +
        (e.audio ? '<audio class="player" controls preload="none" src="' + esc(asset(e.audio)) + '"></audio>' : "") + "</article>";
    }).join("") + "</div>";
  }

  /* ---------- collections for downloads ---------- */
  function collectionFor(key) {
    var s = D.settings || {}, author = s.name || "Alyx's Studio";
    if (key === "daily") {
      return { slug: "daily", title: title("daily"), author: author, items: posts().slice().reverse().map(function (p) {
        return { title: fmtDay(p.day) + (timeOf(p.date) ? " · " + timeOf(p.date) : ""), date: p.date, text: p.text || "", images: list(p.images), audio: p.audio || "",
                 link: p.link && p.link.url ? p.link : null };
      }) };
    }
    if (key === "design") {
      return { slug: "design", title: title("design"), author: author, items: ((D.design || {}).items || []).map(function (x) {
        return { title: x.title, date: x.date, text: x.note || "", images: list(x.images) };
      }) };
    }
    if (key.indexOf("project:") === 0 && D.project) {
      var p = D.project.project;
      return { slug: p.id, title: p.title, author: author, note: p.note || "", kind: p.kind, cover: p.cover, items: (D.project.entries || []).map(function (e, i) {
        return { title: e.title || entryLabel(e, i), label: entryLabel(e, i), date: e.date, text: e.text || "", images: list(e.images), audio: e.audio || "" };
      }) };
    }
    if (key.indexOf("visual:") === 0) {
      var id = key.slice(7), ser = ((D.visual || {}).series || []).filter(function (x) { return x.id === id; })[0] || {};
      return { slug: id, title: ser.title || id, author: author, items: list(ser.images).map(function (im) {
        return { title: im.title || "", images: [im.image, im.phone, im.desktop].filter(Boolean), text: "" };
      }) };
    }
    return null;
  }
  function runExport(fn, arg) {
    var go = function () { window.AlyxExport[fn](arg, { root: ROOT, getJSON: getJSON, absUrl: absUrl, settings: D.settings || {} }); };
    if (window.AlyxExport) return go();
    loadScript(ROOT + "assets/js/export.js?v=5").then(go);
  }

  /* ---------- sharing ---------- */
  function postById(id) { return posts().filter(function (p) { return p.id === id; })[0]; }
  function share(to, id, btn) {
    var p = postById(id); if (!p) return;
    var url = new URL(ROOT + "daily/#p-" + p.id, location.href).href;
    var text = cut(plain(p.text) || (p.link && p.link.title) || title("daily"), 200);
    if (to === "x") window.open("https://x.com/intent/post?text=" + encodeURIComponent(text) + "&url=" + encodeURIComponent(url), "_blank", "noopener");
    if (to === "threads") window.open("https://www.threads.net/intent/post?text=" + encodeURIComponent(text + " " + url), "_blank", "noopener");
    if (to === "copy") {
      var done = function () { btn.textContent = "Copied"; setTimeout(function () { btn.textContent = "Copy link"; }, 1600); };
      if (navigator.clipboard) navigator.clipboard.writeText(url).then(done, function () { window.prompt("Copy this link", url); });
      else window.prompt("Copy this link", url);
    }
    if (to === "story") storyImage(p, url, btn);
  }
  function loadImg(src) {
    return new Promise(function (res) {
      if (!src) return res(null);
      var im = new Image(); im.crossOrigin = "anonymous";
      im.onload = function () { res(im); }; im.onerror = function () { res(null); };
      im.src = asset(src);
    });
  }
  function wrapLines(ctx, text, maxW, maxLines) {
    var out = [], line = "", chars = Array.from ? Array.from(text) : text.split("");
    var words = /[　-鿿가-힯]/.test(text) ? chars : text.split(/(\s+)/);
    words.forEach(function (w) {
      var t = line + w;
      if (ctx.measureText(t).width > maxW && line) { out.push(line.trim()); line = w.trim() ? w : ""; } else line = t;
    });
    if (line.trim()) out.push(line.trim());
    if (out.length > maxLines) { out = out.slice(0, maxLines); out[maxLines - 1] = out[maxLines - 1].replace(/.{1,2}$/, "…"); }
    return out;
  }
  function storyImage(p, url, btn) {
    storyCard({ image: list(p.images)[0], text: plain(p.text) || (p.link && p.link.title) || "", meta: fmtDay(p.day), name: "story-" + p.id, url: url }, btn);
  }
  /* A 1080×1920 card for Instagram Story / Threads: a post, or a quote picked from any text */
  function storyCard(o, btn) {
    var label = btn ? btn.textContent : "";
    if (btn) btn.textContent = "Making…";
    var css = getComputedStyle(document.documentElement);
    var ink = css.getPropertyValue("--ink").trim() || "#111", paper = css.getPropertyValue("--paper").trim() || "#fff",
        mute = css.getPropertyValue("--mute").trim() || "#888", sun = css.getPropertyValue("--sun").trim() || "#f5e47c";
    var font = '"' + (STATE.fontBody || "Geist") + '", ' + FALLBACK[FONTS[STATE.fontBody] || "sans"];
    Promise.all([loadImg(o.image), loadImg((D.settings || {}).logo || "assets/img/logo-sm.png"), document.fonts ? document.fonts.ready : null]).then(function (r) {
      var photo = r[0], logo = r[1];
      var c = document.createElement("canvas"); c.width = 1080; c.height = 1920;
      var x = c.getContext("2d");
      x.fillStyle = paper; x.fillRect(0, 0, 1080, 1920);
      x.textBaseline = "top";
      if (o.quote) {
        // big quotation mark, the selected words, and where they come from
        var size = o.text.length > 160 ? 52 : o.text.length > 70 ? 64 : 78;
        x.font = size + "px " + font;
        var lines = wrapLines(x, o.text, 860, 14);
        var lh = Math.round(size * 1.42), block = lines.length * lh;
        var y0 = Math.max(330, (1920 - block) / 2 - 80);
        x.fillStyle = sun; x.font = "260px Georgia, serif"; x.fillText("\u201C", 92, y0 - 210);
        x.fillStyle = ink; x.font = size + "px " + font;
        lines.forEach(function (l, i) { x.fillText(l, 110, y0 + i * lh); });
        x.fillStyle = mute; x.font = "36px " + font;
        if (o.source) wrapLines(x, "— " + o.source, 860, 2).forEach(function (l, i) { x.fillText(l, 110, y0 + block + 60 + i * 50); });
      } else {
        var y = 200;
        if (photo) {
          var s2 = Math.min(900 / photo.width, 980 / photo.height), w = photo.width * s2, h = photo.height * s2;
          x.drawImage(photo, (1080 - w) / 2, y, w, h); y += h + 80;
        } else { y = 420; }
        x.fillStyle = ink; x.font = (photo ? 46 : 64) + "px " + font;
        wrapLines(x, o.text || "", 880, photo ? 6 : 12).forEach(function (l) { x.fillText(l, 100, y); y += photo ? 66 : 92; });
      }
      x.fillStyle = mute; x.font = "34px " + font;
      if (o.meta) x.fillText(o.meta, 100, 1700);
      x.fillText(location.host || "alyxsstudio.com", 100, 1750);
      if (logo) { var lw = 150, lhh = logo.height * (lw / logo.width); x.drawImage(logo, 1080 - 100 - lw, 1790 - lhh, lw, lhh); }
      c.toBlob(function (blob) {
        if (btn) btn.textContent = label;
        if (!blob) return;
        var file = new File([blob], (o.name || "story") + ".png", { type: "image/png" });
        if (navigator.canShare && navigator.canShare({ files: [file] })) {
          navigator.share({ files: [file], title: (D.settings || {}).name || "", url: o.url }).catch(function () {});
        } else {
          var aEl = document.createElement("a"); aEl.href = URL.createObjectURL(blob); aEl.download = file.name;
          document.body.appendChild(aEl); aEl.click(); setTimeout(function () { URL.revokeObjectURL(aEl.href); aEl.remove(); }, 1000);
        }
      }, "image/png");
    });
  }

  /* ---------- select any words in a post or chapter → quote card ---------- */
  var quoteBtn = null;
  function hideQuoteBtn() { if (quoteBtn) quoteBtn.hidden = true; }
  function onSelect() {
    var sel = window.getSelection && window.getSelection();
    var text = sel && !sel.isCollapsed ? String(sel).replace(/\s+/g, " ").trim() : "";
    if (!text || text.length < 4) return hideQuoteBtn();
    var node = sel.anchorNode && (sel.anchorNode.nodeType === 1 ? sel.anchorNode : sel.anchorNode.parentElement);
    var prose = node && node.closest && node.closest("main .prose, main .lb-text");
    if (!prose) return hideQuoteBtn();
    var rect = sel.getRangeAt(0).getBoundingClientRect();
    if (!quoteBtn) {
      quoteBtn = document.createElement("button");
      quoteBtn.type = "button"; quoteBtn.className = "quote-btn"; quoteBtn.textContent = "Quote card";
      quoteBtn.addEventListener("mousedown", function (e) { e.preventDefault(); });
      quoteBtn.addEventListener("click", function () {
        var src = quoteBtn.getAttribute("data-source") || "";
        storyCard({ quote: true, text: cut(quoteBtn.getAttribute("data-text"), 420), source: src, meta: "", name: "quote" }, quoteBtn);
      });
      document.body.appendChild(quoteBtn);
    }
    var article = prose.closest("article, .reader, .post");
    var h = article && article.querySelector("h1, h2");
    var src = (h ? h.textContent + " · " : "") + ((D.settings || {}).name || "");
    quoteBtn.setAttribute("data-text", text);
    quoteBtn.setAttribute("data-source", src);
    quoteBtn.style.left = Math.max(8, Math.min(window.innerWidth - 130, rect.left + rect.width / 2 - 60)) + "px";
    quoteBtn.style.top = Math.max(8, rect.top - 44) + "px";
    quoteBtn.hidden = false;
  }
  document.addEventListener("selectionchange", function () { clearTimeout(onSelect.t); onSelect.t = setTimeout(onSelect, 250); });
  window.addEventListener("scroll", hideQuoteBtn, { passive: true });

  /* ---------- clicks ---------- */
  function lightboxItems(src) {
    var kind = src.split(":")[0], id = src.slice(kind.length + 1);
    if (kind === "post") { var p = postById(id); return list(p && p.images).map(function (s) { return { src: s, text: cut(plain(p.text), 140) }; }); }
    if (kind === "visual") {
      var ser = ((D.visual || {}).series || []).filter(function (x) { return x.id === id; })[0] || {};
      var can = ser.download === "public" || OWNER;
      return list(ser.images).map(function (im) {
        return { src: im.image, title: im.title, downloads: can ? [{ label: "Download", url: im.image }, { label: "Phone", url: im.phone }, { label: "Desktop", url: im.desktop }] : [] };
      });
    }
    if (kind === "design") {
      var x = ((D.design || {}).items || []).filter(function (i) { return i.id === id; })[0] || {};
      var imgs = list(x.images);
      return (imgs.length ? imgs : [""]).map(function (s) { return { src: s, title: x.title, text: [fmtDay(x.date), x.note].filter(Boolean).join(" · "), link: x.link }; });
    }
    if (kind === "project" && D.project) {
      return (D.project.entries || []).map(function (e) { return { src: list(e.images)[0], title: e.title, text: cut(plain(e.text), 200) }; });
    }
    if (kind === "entry" && D.project) {
      var en = (D.project.entries || []).filter(function (e) { return e.id === id; })[0] || {};
      return list(en.images).map(function (s) { return { src: s, title: en.title }; });
    }
    return [];
  }
  /* the mailbox's message: counted as you type; sent to the studio's message inbox if one is set up
     (settings: message_endpoint), otherwise it opens your email app with the message ready */
  app.addEventListener("input", function (e) {
    var f = e.target.closest && e.target.closest(".mail-form"); if (!f || e.target.name !== "text") return;
    var c = f.querySelector(".mail-count"); if (c) c.textContent = e.target.value.length.toLocaleString() + " / 10,000";
  });
  app.addEventListener("submit", function (e) {
    var k = e.target; if (!k.matches || !k.matches(".kn-say")) return;
    e.preventDefault();
    var c = { item: k.getAttribute("data-item"), name: k.name.value.trim() || "Guest", text: k.text.value.trim().slice(0, 400), at: new Date().toISOString() };
    if (!c.text) return;
    var feed = app.querySelector(".kn-feed"), p = document.createElement("p"); p.className = "kn-c"; p.innerHTML = "<b>" + esc(c.name) + "</b> " + esc(c.text);
    var empty = feed.querySelector(".kn-empty"); if (empty) empty.remove(); feed.appendChild(p); feed.scrollTop = feed.scrollHeight; k.text.value = "";
    if (EDIT) withEditor(function () { window.AlyxEditor.addComment(c, editorCtx()); });
    else if ((D.settings || {}).message_endpoint) fetch(D.settings.message_endpoint, { method: "POST", mode: "no-cors", headers: { "Content-Type": "text/plain" }, body: JSON.stringify({ kind: "comment", comment: c }) }).catch(function () {});
  });
  app.addEventListener("submit", function (e) {
    var f = e.target; if (!f.matches || !f.matches(".mail-form")) return;
    e.preventDefault();
    var s = D.settings || {}, msg = { name: f.name.value.trim(), email: f.email.value.trim(), contact: f.contact.value.trim(), text: f.text.value.slice(0, 10000), page: location.href, at: new Date().toISOString() };
    var btn = f.querySelector("button[type=submit]");
    var done = function (txt) { f.innerHTML = '<p class="mail-done">' + esc(txt) + "</p>"; var mb = document.querySelector(".cs-mailbox"); if (mb) mb.classList.add("sent"); };
    if (s.message_endpoint) {
      btn.disabled = true; btn.textContent = "Sending…";
      fetch(s.message_endpoint, { method: "POST", mode: "no-cors", headers: { "Content-Type": "text/plain" }, body: JSON.stringify({ kind: "message", message: msg }) })
        .then(function () { done("Thank you — your message is in the mailbox."); })
        .catch(function () { btn.disabled = false; btn.textContent = "Didn’t go through — try again"; });
    } else if (s.email) {
      location.href = "mailto:" + s.email + "?subject=" + encodeURIComponent("Message from " + msg.name) + "&body=" + encodeURIComponent(msg.text + "\n\n— " + msg.name + " · " + msg.email + (msg.contact ? " · " + msg.contact : ""));
      done("Your email app opened with the message — just press send there.");
    }
  });
  app.addEventListener("click", function (e) {
    var bd = e.target.classList && e.target.classList.contains("mail-modal") ? e.target.getAttribute("data-close") : "";
    if (bd === "phone") { STATE.phoneOpen = false; draw(true); return; }
    if (bd === "mailbox") { STATE.mailOpen = false; draw(true); return; }
    var t = e.target.closest("[data-act]");
    if (!t) return;
    var act = t.getAttribute("data-act");
    if (act === "lightbox") { e.preventDefault(); var items = lightboxItems(t.getAttribute("data-src")); if (items.length) openLightbox(items, +t.getAttribute("data-i") || 0); }
    if (act === "share") { e.preventDefault(); share(t.getAttribute("data-to"), t.getAttribute("data-id"), t); }
    if (act === "month") {
      // any month, past or future
      var pm2 = String(STATE.month || today().slice(0, 7)).split("-"), nd2 = new Date(+pm2[0], +pm2[1] - 1 + (+t.getAttribute("data-dir")), 1);
      STATE.month = nd2.getFullYear() + "-" + (nd2.getMonth() < 9 ? "0" : "") + (nd2.getMonth() + 1);
      history.replaceState(null, "", location.pathname + location.search); draw(true);
    }
    if (act === "more-posts") { STATE.dailyLimit = (STATE.dailyLimit || 30) + 30; draw(true); }
    if (act === "book-cat") { STATE.bookCat = t.getAttribute("data-val"); draw(true); }
    if (act === "store-cat") { STATE.storeCat = t.getAttribute("data-val"); draw(true); }
    if (act === "visual-kind") { STATE.visualKind = t.getAttribute("data-val"); draw(true); }
    // a day opens below the calendar; the same day again (or the logo) closes it
    if (act === "u-day") { var dd = t.getAttribute("data-day"); STATE.uDay = STATE.uDay === dd ? "" : dd; draw(true); }
    if (act === "u-month") {   // a month back or forward, as far as you like
      var cur2 = /^\d{4}-\d{2}$/.test(STATE.uMonth || "") ? STATE.uMonth : today().slice(0, 7), pm = cur2.split("-");
      var nd = new Date(+pm[0], +pm[1] - 1 + (+t.getAttribute("data-dir")), 1);
      STATE.uMonth = nd.getFullYear() + "-" + (nd.getMonth() < 9 ? "0" : "") + (nd.getMonth() + 1); STATE.uDay = ""; draw(true);
    }
    if (act === "phone-key") { STATE.phoneKey = +t.getAttribute("data-i"); draw(true); }
    if (act === "mailbox") { STATE.mailOpen = !STATE.mailOpen; STATE.phoneOpen = false; draw(true); var mf = document.querySelector(".mail-form input"); if (mf) mf.focus(); }
    if (act === "phone") { STATE.phoneOpen = !STATE.phoneOpen; STATE.mailOpen = false; draw(true); }
    if (act === "wall") { var mu = document.querySelector(".museum"); if (mu) mu.scrollBy({ left: (+t.getAttribute("data-dir")) * mu.clientWidth, behavior: "smooth" }); }
    if (act === "lv-pick") {
      // only the hall changes, in place: the picture you tapped glides to the middle, nothing blinks
      STATE.lvMain = t.getAttribute("data-key"); STATE.lvFrom = t.getAttribute("data-from");
      var hall = document.querySelector("#main .lv2"), tmp = document.createElement("div");
      tmp.innerHTML = render.visual(); var nu = tmp.querySelector(".lv2");
      if (hall && nu) {
        var keep = hall.querySelector("svg.lv-hall");
        Array.prototype.slice.call(hall.children).forEach(function (c) { if (c !== keep) c.remove(); });
        Array.prototype.slice.call(nu.children).forEach(function (c) { if (!c.matches("svg.lv-hall")) hall.appendChild(c); });
        applyLayout(document.getElementById("main")); drawSpots(document.getElementById("main")); handBox();
      } else draw(true);
      STATE.lvFrom = ""; return;
    }
    if (act === "arrange") { STATE.arrange = !STATE.arrange; draw(true); return; }
    if (act === "kn-pick") { STATE.conceptI = +t.getAttribute("data-i"); draw(true); }
    if (act === "bk-look") { e.preventDefault(); bookLook(+t.getAttribute("data-i"), 0); return; }
    if (act === "bk-open") { e.preventDefault(); var bo = +t.getAttribute("data-i"); STATE.bkOpen = bo < 0 ? null : bo; STATE.bkPage = 0; draw(true); return; }
    if (act === "bk-turn") {
      if (e.target.closest("a")) return;
      e.preventDefault(); var bd = +t.getAttribute("data-d"), bp = STATE.bkPage || 0;
      if (bd < 0) { if (bp > 0) STATE.bkPage = 0; else STATE.bkOpen = null; } else if (bp === 0) STATE.bkPage = 1; else return;
      draw(true); return;
    }
    if (act === "lv-look") { var vv = document.querySelector(".lv5-people"); if (vv) { vv.classList.remove("look"); void vv.offsetWidth; vv.classList.add("look"); } return; }
    if (act === "rpic") {
      var pn = +t.getAttribute("data-n"), pi = +t.getAttribute("data-at") + +t.getAttribute("data-d");
      if (pi < 0 || pi >= pn) { var nb = document.querySelector('#main [data-nbr="' + (pi < 0 ? -1 : 1) + '"]'); if (nb) { STATE.rpic = null; nb.click(); } return; }
      STATE.rpic = { id: t.getAttribute("data-id"), i: pi }; draw(true); return;
    }
    if (act === "rdv-turn") { rdvTurn(+t.getAttribute("data-d")); return; }
    if (act === "read-in") STATE.readDev = t.getAttribute("data-dev");
    if (act === "read-dev") { STATE.readDev = t.getAttribute("data-dev"); draw(true); return; }
    if (act === "v-step") {
      var vid = t.getAttribute("data-id"), vn = +t.getAttribute("data-n"), vc = STATE.vimg && STATE.vimg.id === vid ? STATE.vimg.i : 0;
      STATE.vimg = { id: vid, i: (vc + +t.getAttribute("data-dir") + vn) % vn };
      var room = document.querySelector("#main .vroom"), pic0 = room && room.querySelector(".vr-pic img");
      if (!room || !pic0) { draw(true); return; }
      var tmp = document.createElement("div"); tmp.innerHTML = render.visual();
      var nuImg = tmp.querySelector(".vr-pic img"), nuPic = tmp.querySelector(".vr-pic");
      ["vr-info", "vr-story"].forEach(function (c) { var a = room.querySelector("." + c), b = tmp.querySelector("." + c); if (a && b) a.replaceWith(b); });
      var oldN = document.querySelector("#main .nbr"), nuN = tmp.querySelector(".nbr"); if (oldN && nuN) oldN.replaceWith(nuN);
      var pb = room.querySelector(".vr-pic"); if (pb && nuPic) { pb.setAttribute("data-i", nuPic.getAttribute("data-i") || "0"); if (nuPic.hasAttribute("data-edit-spec")) pb.setAttribute("data-edit-spec", nuPic.getAttribute("data-edit-spec")); }
      if (nuImg) {
        var pre = new Image();
        pre.onload = pre.onerror = function () { pic0.classList.add("swap"); setTimeout(function () { pic0.src = nuImg.getAttribute("src"); pic0.alt = nuImg.alt; pic0.classList.remove("swap"); }, 160); };
        pre.src = nuImg.getAttribute("src");
      }
      applyLayout(document.getElementById("main"));
      return;
    }
    if (act === "room-pick") { STATE["room_" + t.getAttribute("data-room")] = +t.getAttribute("data-i"); draw(true); }
    if (act === "watch-plat") { STATE.watchPlat = t.getAttribute("data-val"); draw(true); }
    if (act === "listen-cat") { STATE.listenCat = t.getAttribute("data-val"); draw(true); }
    if (act === "mplay") { e.preventDefault(); if (AUTO.el === t) AUTO.el = null; startVideo(t, false); }
    if (act === "track") { e.preventDefault(); playTrack(t.getAttribute("data-q"), +t.getAttribute("data-i") || 0); }
    if (act === "export") {
      e.preventDefault();
      var col = collectionFor(t.getAttribute("data-col"));
      if (col) runExport(t.getAttribute("data-fmt"), col);
    }
    if (act === "export-all") { e.preventDefault(); runExport("all", null); }
    if (act === "lang") { try { localStorage.setItem("alyx-lang", t.getAttribute("data-val")); } catch (x) {} location.reload(); }
    if (act === "readmode") { STATE.readMode = t.getAttribute("data-val"); draw(true); }
    if (act === "orig") {
      var post = postById(t.getAttribute("data-id")), box = t.closest(".post").querySelector(".post-text");
      if (post && box) {
        var showing = t.getAttribute("data-on") === "1";
        var alt = LANG === "zh" ? post.__en : post.text_zh;
        box.innerHTML = md(showing ? post.text : alt);
        t.setAttribute("data-on", showing ? "0" : "1");
        t.textContent = showing ? (LANG === "zh" ? "English" : "原文") : (LANG === "zh" ? "中文" : "English");
      }
    }
    if (["sheet", "item", "item-move", "vimage-move", "rename-cat", "block", "desk", "unhide"].indexOf(act) > -1) {
      e.preventDefault();
      openEditor({ mode: act, sheet: t.getAttribute("data-sheet"), file: t.getAttribute("data-file"), i: t.getAttribute("data-i"), preset: t.getAttribute("data-preset") ? JSON.parse(t.getAttribute("data-preset")) : null,
                   dir: +t.getAttribute("data-dir") || 0, id: t.getAttribute("data-id"), val: t.getAttribute("data-val") });
      return;
    }
    if (act === "edit" || act === "new") {
      e.preventDefault();
      openEditor({ mode: act, kind: t.getAttribute("data-kind"), id: t.getAttribute("data-id"), project: t.getAttribute("data-project"), shelf: t.getAttribute("data-shelf"), room: t.getAttribute("data-room"), day: t.getAttribute("data-day") });
    }
  });
  app.addEventListener("keydown", function (e) {
    var t = e.target.closest && e.target.closest('.mplay[data-act="mplay"]');
    if (t && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); startVideo(t, false); }
  });

  /* ---------- editing on the page (owner) ---------- */
  function sortEntries(arr, how) {
    arr.sort(function (a, b) {
      if (how === "date-desc") return String(b.date).localeCompare(String(a.date));
      if (how === "title") return String(a.title || "").localeCompare(String(b.title || ""), undefined, { numeric: true, sensitivity: "base" });
      if (how === "number") return (+a.number || 0) - (+b.number || 0);
      return String(a.date).localeCompare(String(b.date));
    });
  }
  function onSaved(kind, item, removed) {
    var drop = function (arr) { return (arr || []).filter(function (x) { return x.id !== item.id; }); };
    item.images = list(item.images);
    if (kind === "daily") {
      D.daily = D.daily || { posts: [] };
      D.daily.posts = drop(D.daily.posts);
      if (!removed) { item.day = String(item.date || "").slice(0, 10); D.daily.posts.push(item); STATE.selDay = item.day; STATE.month = item.day.slice(0, 7); }
      D.daily.posts.sort(function (a, b) { return String(b.date || "").localeCompare(String(a.date || "")); });
    }
    if (kind === "entry" && D.project && D.project.project.id === item.project) {
      D.project.entries = drop(D.project.entries);
      if (!removed) D.project.entries.push(item);
      sortEntries(D.project.entries, D.project.project.sort || "date-asc");
    }
    if (kind === "project") {
      D.ongoing = D.ongoing || { projects: [] };
      D.ongoing.projects = drop(D.ongoing.projects);
      if (!removed) D.ongoing.projects.unshift(Object.assign({ count: 0, updated: item.date }, item));
    }
    if (kind === "design") {
      D.design = D.design || { items: [] };
      D.design.items = drop(D.design.items);
      if (!removed) D.design.items.unshift(item);
    }
    if (kind === "media") {
      D.media = D.media || { items: [] };
      D.media.items = drop(D.media.items);
      if (!removed) { D.media.items.push(item); D.media.items.sort(function (a, b) { return String(b.date || "").localeCompare(String(a.date || "")); }); }
    }
    if (kind === "visual") {
      D.visual = D.visual || { series: [] };
      var i = -1; D.visual.series.forEach(function (x, k) { if (x.id === item.id) i = k; });
      if (removed) D.visual.series = drop(D.visual.series); else if (i > -1) D.visual.series[i] = item; else D.visual.series.unshift(item);
    }
    draw(true);
  }
  function editorCtx() {
    return {
      root: ROOT, D: D, RAW: RAW, asset: asset, md: md, onSaved: onSaved, page: PAGE, lang: LANG,
      project: D.project ? D.project.project : null, sections: sections, blockNames: BLOCK_NAMES, fonts: Object.keys(FONTS),
      posts: posts, fmtDay: fmtDay, player: player, mediaInfo: mediaInfo, applyTheme: applyTheme,
      redraw: function () { draw(true); },
      setLang: function (l) { try { localStorage.setItem("alyx-lang", l); } catch (x) {} location.reload(); }
    };
  }
  function withEditor(fn) {
    if (window.AlyxEditor) return fn();
    loadScript(ROOT + "assets/js/editor.js?v=38").then(function () { if (window.AlyxEditor) fn(); });
  }
  function withJournal(fn) {
    withEditor(function () {
      if (window.AlyxJournal) return fn();
      loadScript(ROOT + "assets/js/journal.js?v=6").then(function () { if (window.AlyxJournal) fn(); });
    });
  }
  // the AI notebook at the top of your home page (only for you)
  function withAgent(fn) {
    withJournal(function () {
      if (window.AlyxAgent) return fn();
      loadScript(ROOT + "assets/js/agent.js?v=19").then(function () { if (window.AlyxAgent) fn(); });
    });
  }
  function withWriter(fn) {
    withEditor(function () {
      if (window.AlyxWriter && window.AlyxAnalyze) return fn();
      Promise.all([loadScript(ROOT + "assets/js/analyze.js?v=6"), loadScript(ROOT + "assets/js/writer.js?v=43")]).then(function () { if (window.AlyxWriter) fn(); });
    });
  }
  function withInspo(fn) {
    withEditor(function () {
      if (window.AlyxInspo) return fn();
      loadScript(ROOT + "assets/js/inspo.js?v=1").then(function () { if (window.AlyxInspo) fn(); });
    });
  }
  function openEditor(spec) { withEditor(function () { window.AlyxEditor.open(spec, editorCtx()); }); }

  /* ---------- drawing ---------- */
  function draw(keepScroll) {
    var y = window.scrollY;
    var page = render[PAGE] ? PAGE : "notfound";
    var s = D.settings || {}, bar = "";
    // the lock: while the studio is private, visitors only see a closed page
    if (s.locked && !OWNER && !OFFLINE) {
      QUEUES = {};
      app.innerHTML = '<main id="main" class="page page-locked">' + render.locked() + "</main>";
      document.title = s.name || "Alyx's Studio";
      if (!document.querySelector('meta[name="robots"]')) { var mr = document.createElement("meta"); mr.name = "robots"; mr.content = "noindex"; document.head.appendChild(mr); }
      return;
    }
    if (s.announcement && s.announcement.text) {
      bar = '<div class="notice">' + (s.announcement.url ? a(s.announcement.url, esc(s.announcement.text) + arrow(s.announcement.url), "") : esc(s.announcement.text)) + "</div>";
    }
    QUEUES = {};
    app.innerHTML = bar + header(page) + '<main id="main" class="page page-' + page + '">' + render[page]() + "</main>" + footer() +
      (PREVIEW ? '<p class="preview-badge">Preview · not saved yet</p>' : "") + fab();
    var name = s.name || "Alyx's Studio";
    var h1 = app.querySelector("main h1");
    document.title = page === "home" ? name : (h1 ? h1.textContent : title(page)) + " — " + name;
    var btn = document.getElementById("menu-btn"), nav = document.getElementById("site-nav");
    btn.addEventListener("click", function () {
      var open = btn.getAttribute("aria-expanded") === "true";
      btn.setAttribute("aria-expanded", String(!open));
      btn.textContent = open ? "Menu" : "Close";
      nav.classList.toggle("open", !open);
    });
    wireMedia(); markTracks(); backArrow(page); saveBar();
    // for you: the page's own tools (name, downloads, "+ New …") gathered in one ⋯ menu beside the page name
    var main = app.querySelector("#main"), headRow = main && main.querySelector(".page-head .head-row");
    if (EDIT && headRow && !headRow.querySelector(".page-tools")) {
      var menu = document.createElement("details"); menu.className = "page-tools";
      menu.innerHTML = '<summary aria-label="Page tools">⋯</summary><div class="page-tools-list"></div>';
      var list = menu.querySelector(".page-tools-list");
      Array.prototype.forEach.call(headRow.querySelectorAll(".mini-btn"), function (b) { list.appendChild(b); });
      Array.prototype.forEach.call(main.children, function (el) {
        if (el.classList.contains("dl-bar")) {
          var label = (el.querySelector(".dl-label") || {}).textContent || "Download";
          Array.prototype.forEach.call(el.querySelectorAll("button, a"), function (b) { b.className = "mini-btn"; b.textContent = label + " · " + b.textContent; list.appendChild(b); });
          el.remove();
        } else if (el.classList.contains("owner-tools") && el.querySelector(".pill")) {
          Array.prototype.forEach.call(el.querySelectorAll("button, a"), function (b) { b.className = "mini-btn"; list.appendChild(b); });
          el.remove();
        }
      });
      if (app.querySelector("[data-scene]")) {
        var ar = document.createElement("button"); ar.type = "button"; ar.className = "mini-btn"; ar.setAttribute("data-act", "arrange");
        ar.textContent = STATE.arrange ? "Done arranging" : "Arrange pictures (move · hide)"; list.appendChild(ar);
      }
      if (list.children.length) headRow.appendChild(menu);
      if (!window.__alyxToolsClose) { window.__alyxToolsClose = true; document.addEventListener("click", function (e) { var m = document.querySelector(".page-tools[open]"); if (m && !m.contains(e.target)) m.open = false; }); }
    }
    doodle(app);
    drawSpots(app);
    var ab = document.querySelector(".own-arrange"), hasPics = EDIT && app.querySelector("[data-scene]");
    if (false && hasPics && !ab) {
      ab = document.createElement("button"); ab.type = "button"; ab.className = "own-arrange";
      ab.addEventListener("click", function () { STATE.arrange = !STATE.arrange; draw(true); });
      document.body.appendChild(ab);
    }
    if (ab) { ab.hidden = true; ab.textContent = STATE.arrange ? "✓ Done" : "✥ Move · hide"; ab.classList.toggle("on", !!STATE.arrange); }
    (document.fonts && document.fonts.ready ? document.fonts.ready : Promise.resolve()).then(function () { requestAnimationFrame(function () { fitScreen("first"); }); });
    applyLayout(app);
    keynoteRun(app);
    if (EDIT) Array.prototype.forEach.call(app.querySelectorAll(".owner-tools"), function (tools) {
      var h = tools.previousElementSibling;
      if (!h || !/^H[1-4]$/.test(h.tagName) || h.parentNode.classList.contains("head-row")) return;
      var row = document.createElement("div"); row.className = "head-row";
      h.parentNode.insertBefore(row, h); row.appendChild(h); row.appendChild(tools);
    });
    if (OFFLINE) Array.prototype.forEach.call(app.querySelectorAll('[src^="/"],[href^="/"]'), function (el) {
      ["src", "href"].forEach(function (k) { var v = el.getAttribute(k); if (v && v.charAt(0) === "/" && v.charAt(1) !== "/") el.setAttribute(k, ROOT + v.slice(1)); });
    });
    if (EDIT) withEditor(function () { window.AlyxEditor.decorate(editorCtx()); });
    if (EDIT && page === "write") withWriter(function () {
      window.AlyxWriter.mount({ el: app.querySelector("#writer"), hash: hash(), title: title("write"), root: ROOT, setHash: function (h) { location.hash = h; }, moreBooks: pressBooks });
    });
    if (EDIT && page === "visual" && app.querySelector("#inspo")) withInspo(function () {
      window.AlyxInspo.mount({ el: app.querySelector("#inspo"), root: ROOT });
    });
    if (EDIT && page === "home" && app.querySelector("#agent-notes")) withAgent(function () {
      window.AlyxAgent.mount({ notesEl: app.querySelector("#agent-notes"), askEl: app.querySelector("#agent-ask"), dayEl: app.querySelector("#agent-day"),
        day: STATE.uDay || "", root: ROOT, redraw: function () { draw(true); } });
    });
    if (EDIT && page === "daily" && app.querySelector("#journal-day")) withJournal(function () {
      window.AlyxJournal.mount({ app: app, day: STATE.selDay, month: STATE.month, redraw: function () { draw(true); } });
    });
    if (keepScroll) window.scrollTo(0, y);
    else {
      var h = hash(), target = h && document.getElementById(h);
      if (target && PAGE !== "daily") target.scrollIntoView(); else window.scrollTo(0, 0);
    }
  }

  /* ---------- loading ---------- */
  function getJSON(path) {
    if (OFFLINE) return Promise.resolve(OFFLINE[path] ? JSON.parse(JSON.stringify(OFFLINE[path])) : null);
    return fetch(ROOT + path, { cache: "no-cache" }).then(function (r) { if (!r.ok) throw new Error(path); return r.json(); }).catch(function () { return null; });
  }
  function loadScript(src) {
    return new Promise(function (res) {
      var s = document.createElement("script"); s.src = src; s.onload = res; s.onerror = res; document.head.appendChild(s);
    });
  }
  var FILES = ["settings", "theme", "sections", "follow", "books", "store", "traces", "spots", "layout", "comments"];
  var GEN = ["daily", "ongoing", "visual", "design", "media"];

  /* drafts from the editor's preview (unsaved changes) */
  var COLLECTION_TARGET = { daily: "daily", projects: "ongoing", visual: "visual", design: "design", media: "watch" };
  function upsert(arr, item) {
    var i = -1; arr.forEach(function (x, k) { if (x.id === item.id) i = k; });
    if (i > -1) arr[i] = item; else arr.unshift(item);
  }
  function applyDraft(m) {
    if (!m.collection) { D[m.file] = m.data || {}; if (m.file === "theme") applyTheme(D.theme); return; }
    var item = Object.assign({}, m.data || {}, { id: m.id || "draft" });
    item.images = list(item.images);
    if (m.collection === "daily") {
      item.day = String(item.date || "").slice(0, 10);
      D.daily = D.daily || { posts: [] }; upsert(D.daily.posts, item);
      D.daily.posts.sort(function (a, b) { return String(b.date || "").localeCompare(String(a.date || "")); });
      if (item.day) { STATE.selDay = item.day; STATE.month = item.day.slice(0, 7); }
    } else if (m.collection === "projects") {
      D.ongoing = D.ongoing || { projects: [] }; upsert(D.ongoing.projects, Object.assign({ count: 0, updated: item.date }, item));
      if (D.project && D.project.project.id === item.id) D.project.project = Object.assign({}, D.project.project, item);
    } else if (m.collection === "entries") {
      if (D.project && D.project.project.id === item.project) {
        upsert(D.project.entries, item);
        var how = D.project.project.sort || "date-asc";
        D.project.entries.sort(function (a, b) {
          if (how === "date-desc") return String(b.date).localeCompare(String(a.date));
          if (how === "title") return String(a.title || "").localeCompare(String(b.title || ""), undefined, { numeric: true, sensitivity: "base" });
          if (how === "number") return (+a.number || 0) - (+b.number || 0);
          return String(a.date).localeCompare(String(b.date));
        });
      }
    } else if (m.collection === "visual") {
      D.visual = D.visual || { series: [] }; upsert(D.visual.series, item);
    } else if (m.collection === "design") {
      D.design = D.design || { items: [] }; upsert(D.design.items, item);
    } else if (m.collection === "media") {
      D.media = D.media || { items: [] }; upsert(D.media.items, item);
      D.media.items.sort(function (a, b) { return String(b.date || "").localeCompare(String(a.date || "")); });
    }
  }
  function mergeDraftsInto(which) {
    if (!PREVIEW) return;
    var d = readDrafts();
    Object.keys(d).forEach(function (k) {
      var m = d[k];
      if (which === "project" ? m.collection === "entries" || m.collection === "projects" : true) applyDraft(m);
    });
  }

  /* ---------- private for now ----------
     While the repository is private, the public website is only the empty frame: the content is fetched
     for you alone by sw.js, with this browser's sign-in. A visitor gets a page that says the studio is
     private. When the repository is public again and published as before, the website has the content
     itself and everything shows to everyone as it used to — nothing here needs to change. */
  function vault() {
    if (OFFLINE) return Promise.resolve();
    var tk = ghToken(), sw = "serviceWorker" in navigator ? navigator.serviceWorker : null;
    if (!sw) return Promise.resolve();
    if (!tk) { if (sw.controller) sw.controller.postMessage({ type: "alyx-token", token: "" }); return Promise.resolve(); }
    return sw.register(ROOT + "sw.js").then(function () { return sw.ready; }).then(function (reg) {
      return new Promise(function (res) {
        var ch = new MessageChannel(); ch.port1.onmessage = function () { res(); };
        reg.active.postMessage({ type: "alyx-token", token: tk }, [ch.port2]);
        setTimeout(res, 3000);
      });
    }).then(function () {
      if (sw.controller) return;
      return new Promise(function (res) { sw.addEventListener("controllerchange", function () { res(); }); setTimeout(res, 3000); });
    }).catch(function () {});
  }
  // a visitor sees your own closed page ("Private for now. Back soon."), in your fonts and colours
  function privatePage() {
    var app = document.getElementById("app");
    Promise.all([getJSON("data/theme.json"), getJSON("data/curtain.json")]).then(function (r) {
      D.theme = r[0] || {}; D.settings = r[1] || {};
      applyTheme(D.theme);
      document.title = D.settings.name || "Alyx's Studio";
      app.innerHTML = '<main id="main" class="page page-locked">' + render.locked() + "</main>";
      if (NEEDS_SIGNIN) withEditor(function () { window.AlyxEditor.signIn(function () { location.reload(); }, editorCtx()); });
    });
  }

  vault().then(function () { return getJSON("data/settings.json"); }).then(function (probe) {
  if (!probe && !PREVIEW) {
    // nothing came: the studio is private and this browser isn't signed in (or the worker isn't ready yet)
    // (a hard refresh skips the worker that fetches your content: load the page again normally)
    var last = +sessionStorage.getItem("alyx-sw-reload") || 0;
    if (ghToken() && navigator.serviceWorker && Date.now() - last > 15000) { sessionStorage.setItem("alyx-sw-reload", String(Date.now())); location.reload(); return; }
    return privatePage();
  }
  Promise.all(
    FILES.map(function (f) { return getJSON("data/" + f + ".json").then(function (j) { D[f] = j || {}; }); })
      .concat(GEN.map(function (f) { return getJSON("data/gen/" + f + ".json").then(function (j) { D[f] = j || {}; }); }))
      .concat([loadScript(ROOT + "assets/js/vendor/marked.min.js"), loadScript(ROOT + "assets/js/media.js?v=5")])
  ).then(function () {
    mergeDraftsInto("all");
    if (OWNER) {
      // arrangements you made that the published site doesn't show yet (saved less than a minute ago, or not saved at all)
      try {
        if (!localStorage.getItem("alyx-lay-clean-147")) { localStorage.removeItem("alyx-lay-pending"); localStorage.setItem("alyx-lay-clean-147", "1"); }
        var pend = layPend(), sc0 = ((D.layout = D.layout || {}).scenes = D.layout.scenes || {});
        Object.keys(pend).forEach(function (k) {
          var mine = JSON.stringify(pend[k].L || {}), there = JSON.stringify(sc0[k] || {});
          if ((pend[k].sent && mine === there) || Date.now() - pend[k].t > 14 * 864e5) { delete pend[k]; return; }
          sc0[k] = pend[k].L;
        });
        layPendSet(pend);
      } catch (e) {}
    }
    if (!OWNER && !OFFLINE) dropHidden();
    if (EDIT) { try { RAW = JSON.parse(JSON.stringify(D)); } catch (e) { RAW = {}; } }
    localize(D);
    applyTheme(D.theme);
    draw();
    if (VISITOR && localStorage.getItem("alyx-me") === "1") {
      var vb = document.createElement("a");
      vb.className = "visitor-badge"; vb.href = location.pathname + "?visitor=0" + location.hash;
      vb.textContent = "Seeing it as a visitor · back to editing";
      document.body.appendChild(vb);
    }
    if (NEEDS_SIGNIN) withEditor(function () { window.AlyxEditor.signIn(function () { location.reload(); }, editorCtx()); });
    if (NEEDS_CHECK) {
      // make sure this sign-in can really change the site before showing the editing tools
      var tk = ghToken();
      fetch("https://api.github.com/repos/alyxsstudio/alyxsstudio", { headers: { Authorization: "Bearer " + tk, Accept: "application/vnd.github+json" }, cache: "no-store" })
        .then(function (r) { return r.ok ? r.json() : { status: r.status }; })
        .then(function (j) {
          if (j && j.permissions && j.permissions.push) {
            try { localStorage.setItem("alyx-ok", JSON.stringify({ m: tokenMark(tk), t: Date.now() })); } catch (e) {}
            location.reload();
          } else if (j && (j.status === 401 || j.status === 403 || j.permissions)) {
            withEditor(function () { window.AlyxEditor.signIn(function () { location.reload(); }, editorCtx(), "Your sign-in has expired or can't change this site. Sign in again to edit."); });
          }
        }).catch(function () {});
    }
    // moving between sections stays on this page: the menu, the logo and every link inside the site change what's drawn
    // instead of loading a new page, so nothing goes blank in between
    if (!OFFLINE && /^https?:/.test(location.protocol)) {
      ROOT = "/";
      var keyOf = function (u) {
        var seg = u.pathname.replace(/^\/+|\/+$/g, "").split("/")[0].replace(/index\.html$/, "");
        var k = seg === "" ? "home" : seg;
        return render[k] ? k : null;
      };
      var go = function (u, push) {
        var k = keyOf(u); if (!k) return false;
        var samePage = k === PAGE;
        PAGE = k; app.setAttribute("data-page", k); app.setAttribute("data-root", "/");
        if (push) history.pushState(null, "", u.pathname + u.search + u.hash);
        if (!samePage || push) { window.scrollTo(0, 0); draw(); }
        return true;
      };
      document.addEventListener("click", function (e) {
        if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        var a = e.target.closest && e.target.closest("a[href]"); if (!a || a.target === "_blank" || a.hasAttribute("download")) return;
        var u = new URL(a.getAttribute("href"), location.href);
        if (u.origin !== location.origin || /\.(pdf|zip|epub|xml|json|png|jpe?g|webp)$/i.test(u.pathname) || /^\/(admin|assets|content|data)\//.test(u.pathname)) return;
        if (u.pathname === location.pathname && u.search === location.search) return;   // only the # changes: the page handles that itself
        if (go(u, true)) e.preventDefault();
      });
      window.addEventListener("popstate", function () { var k = keyOf(new URL(location.href)); if (!k) { location.reload(); return; } PAGE = k; app.setAttribute("data-page", k); draw(); });
    }
    window.addEventListener("hashchange", function () {
      if (hash() === "main") return;
      draw(PAGE === "daily" && /^\d{4}-\d{2}-\d{2}$/.test(hash()));
    });
    if (PREVIEW) {
      window.addEventListener("message", function (e) {
        if (e.origin !== location.origin) return;
        var m = e.data;
        if (!m || m.type !== "alyx-preview") return;
        applyDraft(m);
        saveDraft((m.collection || "file") + ":" + (m.id || m.file), m);
        draw(true);
      });
      try { window.parent.postMessage({ type: "alyx-preview-ready" }, location.origin); } catch (e) {}
    }
  });
  });
})();
