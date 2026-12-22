/* Alyx's Studio — Thesis: a private place to write an article chapter by chapter, like a serial.
   1 Write      the article is a row of chapters (one topic each). The page shows every chapter with its
                full text; click one to write in it. “Copy all chapters” copies the whole
                text without numbers or titles; “Copy for Gemini” copies a chapter with the request to write
                what you pasted in into it.
   2 Translate  the chapters put together as one article, paragraph by paragraph with DeepL.
   3 Sources    the whole article: sentences that need a citation, published matches, AI-sounding writing.
   4 Format     the whole article as an MLA 9 page and a Word file.
   Everything is saved to your private repository (studio-drafts → papers/), never to the website. */
(function () {
  "use strict";
  var A = function () { return window.AlyxAnalyze; };
  var E = function () { return window.AlyxEditor; };
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function stamp() { var d = new Date(), p = function (n) { return (n < 10 ? "0" : "") + n; }; return d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + "-" + p(d.getHours()) + p(d.getMinutes()) + p(d.getSeconds()); }
  function uid() { return "b" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
  function toast(m) { if (E() && E().toast) E().toast(m); }
  function fmtN(n) { return Number(n || 0).toLocaleString(); }
  function hashText(t) { var h = 0; t = String(t).replace(/\s+/g, ""); for (var i = 0; i < t.length; i++) h = (h * 31 + t.charCodeAt(i)) | 0; return "h" + (h >>> 0).toString(36) + t.length; }
  var CJK = /[㐀-鿿]/;

  var W = { ctx: null, list: null, listSha: null, paper: null, step: 1, history: [], status: "", ai: null, aiSha: null, timers: {}, job: null, cloudErr: "" };

  /* ---------- storage: on this device first (instant, survives refresh), then your private repository ---------- */
  var DB = null;
  function db() {
    if (DB) return DB;
    DB = new Promise(function (res) {
      try {
        var r = indexedDB.open("alyx-thesis", 1);
        r.onupgradeneeded = function () { r.result.createObjectStore("kv"); };
        r.onsuccess = function () { res(r.result); };
        r.onerror = function () { res(null); };
      } catch (e) { res(null); }
    });
    return DB;
  }
  function lget(k) {
    return db().then(function (d) {
      if (!d) { try { return JSON.parse(localStorage.getItem("alyx-thesis:" + k) || "null"); } catch (e) { return null; } }
      return new Promise(function (res) { try { var q = d.transaction("kv").objectStore("kv").get(k); q.onsuccess = function () { res(q.result || null); }; q.onerror = function () { res(null); }; } catch (e) { res(null); } });
    });
  }
  function lput(k, v) {
    return db().then(function (d) {
      var copy = JSON.parse(JSON.stringify(v));
      if (!d) { try { localStorage.setItem("alyx-thesis:" + k, JSON.stringify(copy)); return true; } catch (e) { return false; } }
      return new Promise(function (res) { try { var t = d.transaction("kv", "readwrite"); t.objectStore("kv").put(copy, k); t.oncomplete = function () { res(true); }; t.onerror = function () { res(false); }; } catch (e) { res(false); } });
    });
  }
  function priv() { return E().priv; }
  function cloudFail(e) {
    var m = (e && e.message) || String(e);
    W.cloudErr = /unavailable/.test(m) ? "private storage isn't reachable — open /admin once to sign in" : /401|403/.test(m) ? "your sign-in has expired — open /admin and sign in again" : m.slice(0, 120);
  }
  function mergeLists(a, b) {
    var by = {};
    (a || []).concat(b || []).forEach(function (x) { if (!x || !x.id) return; if (!by[x.id] || (x.updated || 0) > (by[x.id].updated || 0)) by[x.id] = x; });
    return Object.keys(by).map(function (k) { return by[k]; }).filter(function (x) { return !x.removed; });
  }
  function loadList() {
    return Promise.all([
      lget("list").catch(function () { return null; }),
      priv().read("papers/index.json").then(function (r) { W.listSha = r && r.sha; W.cloudErr = ""; return (r && r.data && r.data.papers) || []; }).catch(function (e) { cloudFail(e); W.failed = true; return null; })
    ]).then(function (r) {
      W.removed = ((r[0] || {}).removed) || []; W.list = mergeLists((r[0] || {}).papers, r[1]).filter(function (x) { return W.removed.indexOf(x.id) < 0; });
      // an article that is newer here than in the cloud's list (or missing from it) has not been sent up
      if (r[1]) {
        var up = {}; r[1].forEach(function (x) { up[x.id] = x.updated || 0; });
        ((r[0] || {}).papers || []).forEach(function (x) { if (W.removed.indexOf(x.id) < 0 && !x.removed && (!(x.id in up) || (x.updated || 0) > up[x.id] + 1000)) { dirty(x.id, x.updated || 1); dirty("__list", x.updated || 1); } });
      }
      return syncLoad();
    });
  }
  function saveList() {
    lput("list", { papers: W.list, removed: W.removed || [] });
    clearTimeout(W.timers.list);
    var t = Date.now(); dirty("__list", t);
    W.timers.list = setTimeout(function () { priv().write("papers/index.json", { papers: W.list }, W.listSha).then(function (sha) { W.listSha = sha; clean("__list", t); }).catch(function (e) { cloudFail(e); syncBar(); }); }, 1500);
  }

  /* ---------- is everything in the cloud? ----------
     "sync" (kept in this browser) names every article whose newest version is only on this device. Each name
     is crossed off when that version reaches the private repository. While a name stays on it for more than a
     minute, or the cloud can't be reached, a red bar says so, with a button to send everything up now; it also
     retries by itself every minute and whenever the internet comes back. */
  var SYNC = null;
  function syncLoad() { if (SYNC) return Promise.resolve(SYNC); return lget("sync").then(function (s) { SYNC = SYNC || s || {}; return SYNC; }); }
  function dirty(id, t) { syncLoad().then(function (s) { if ((s[id] || 0) < t) { s[id] = t; lput("sync", s); } }); }
  function clean(id, t) { syncLoad().then(function (s) { if (s[id] && s[id] <= t) { delete s[id]; lput("sync", s); } syncBar(); }); }
  function zhErr(m) {
    m = String(m || "");
    if (/sign in|sign-in|unavailable|reachable/.test(m)) return "this browser isn't signed in, or the sign-in has expired: open /admin and sign in once";
    if (/Failed to fetch|NetworkError|network/i.test(m)) return "GitHub can't be reached (no internet, or a VPN is needed where you are)";
    return m;
  }
  function unsynced() {
    var s = SYNC || {}, now = Date.now();
    return Object.keys(s).filter(function (id) { return W.cloudErr || W.failed || now - s[id] > 6e4; });
  }
  function syncBar() {
    if (!W.ctx) return;
    var ids = unsynced(), bad = W.cloudErr || W.failed;
    var ok = $(".wr-cloud");
    if (ok) { var n = (W.list || []).length; ok.hidden = !!(ids.length || bad || !n); ok.textContent = "✓ All " + n + (n === 1 ? " article is" : " articles are") + " saved to the cloud; they open on any computer you sign in on."; }
    if (window.AlyxCloud) window.AlyxCloud.set("thesis", ids.length || bad ? "error" : "ok", ids.length || bad ? "Thesis: an article isn't in the cloud yet" : "");
    var bar = $(".wr-sync");
    if (!ids.length && !bad) { if (bar) bar.remove(); return; }
    if (!bar) { bar = document.createElement("div"); bar.className = "wr-sync"; bar.setAttribute("role", "alert"); document.body.appendChild(bar); }
    var names = ids.filter(function (id) { return id !== "__list"; }).map(function (id) {
      var x = (W.list || []).filter(function (y) { return y.id === id; })[0];
      return "“" + ((x && x.title) || (W.paper && W.paper.id === id && W.paper.title) || "Untitled").trim() + "”";
    });
    var what = names.length ? names.length + (names.length === 1 ? " article isn't" : " articles aren't") + " fully in the cloud yet: " + names.join(", ") + ". The newest changes are only on this computer — don't clear this browser's data."
      : ids.length ? "The list of articles isn't in the cloud yet." : "The cloud can't be reached right now. Changes are kept on this computer and sent up when it's back.";
    bar.innerHTML = '<span>⚠ ' + esc(what) + (W.cloudErr ? "<small>Why: " + esc(zhErr(W.cloudErr)) + "</small>" : W.failed ? "<small>Why: " + esc(zhErr("unavailable")) + "</small>" : "") +
      '</span><button type="button"' + (W.pushing ? " disabled" : "") + ">" + (W.pushing ? "Uploading…" : ids.length ? "Upload now" : "Try again") + "</button>";
    $("button", bar).onclick = function () { pushAll(); };
  }
  // send every article still marked as only-on-this-device (never over a newer copy in the cloud)
  function pushAll() {
    if (W.pushing) return W.pushing;
    W.cloudErr = ""; W.failed = false;
    W.pushing = syncLoad().then(function (s) {
      return Object.keys(s).reduce(function (chain, id) {
        return chain.then(function () {
          if (id === "__list") { var t = s[id]; return priv().write("papers/index.json", { papers: W.list || [] }, W.listSha).then(function (sha) { W.listSha = sha; clean(id, t); }); }
          return (W.paper && W.paper.id === id ? Promise.resolve(W.paper) : lget("paper:" + id)).then(function (q) {
            if (!q) { clean(id, Infinity); return; }
            var t = q.updated || 0;
            return priv().read("papers/" + id + ".json").then(function (r) {
              W.shas = W.shas || {}; W.shas[id] = r && r.sha;
              if (r && r.data && (r.data.updated || 0) >= t) { clean(id, t); return; }
              return priv().write("papers/" + id + ".json", q, W.shas[id]).then(function (sha) { W.shas[id] = sha; clean(id, t); });
            });
          });
        });
      }, Promise.resolve());
    }).then(function () { W.cloudErr = ""; }, function (e) { console.error(e); cloudFail(e); })
      .then(function () { W.pushing = null; syncBar(); if (W.paper && !W.cloudErr && !(SYNC || {})[W.paper.id]) setStatus("✓ Saved"); });
    syncBar();
    return W.pushing;
  }
  setInterval(function () {
    if (!W.ctx || !SYNC) return;
    var stuck = unsynced().length || W.cloudErr || W.failed;
    if (stuck && !W.pushing && !Object.keys(W.pending || {}).length && navigator.onLine !== false) pushAll(); else syncBar();
  }, 6e4);
  window.addEventListener("online", function () { if (W.ctx && SYNC && Object.keys(SYNC).length) pushAll(); });
  // closing the page while something exists only here and the cloud is failing: the browser asks first
  window.addEventListener("beforeunload", function (e) { if (SYNC && Object.keys(SYNC).length && (W.cloudErr || W.failed)) { e.preventDefault(); e.returnValue = ""; } });
  function loadAI() {
    if (W.ai) return Promise.resolve(W.ai);
    return Promise.all([lget("ai"), priv().read("journal/settings.json").then(function (r) { W.aiSha = r && r.sha; return (r && r.data) || {}; }).catch(function () { return null; })]).then(function (r) {
      W.ai = Object.assign({}, r[0] || {}, r[1] || {});
      if (!W.ai.gemini_key && r[0] && r[0].gemini_key) W.ai.gemini_key = r[0].gemini_key;
      return W.ai;
    });
  }
  function saveAI() {
    lput("ai", { gemini_key: W.ai.gemini_key || "", ai_model: W.ai.ai_model || "" });
    priv().read("journal/settings.json").then(function (r) {   // the journal keeps its own settings in the same file
      var cur = (r && r.data) || {}; cur.gemini_key = W.ai.gemini_key || ""; cur.ai_model = W.ai.ai_model || "";
      return priv().write("journal/settings.json", cur, r && r.sha);
    }).then(function (sha) { W.aiSha = sha; }).catch(function () {});
  }
  function upgrade(p) {
    p = p || {};
    if (!p.blocks) {   // papers from the first version: one text and "alternatives"
      p.blocks = A().paragraphs(p.body || "").map(function (t) { return { id: uid(), text: t, by: "paste", src: [] }; });
      p.aside = (p.alternatives || []).map(function (a) { return { text: a.text, at: a.at, why: "version" }; });
      delete p.body; delete p.alternatives; p.english = {};
    }
    p.title = p.title || "Untitled"; p.aside = p.aside || []; p.deleted = p.deleted || []; p.english = p.english || {};
    p.thesis = p.thesis || ""; p.keywords = p.keywords || ""; p.readers = p.readers || ""; p.samples = p.samples || "";
    p.sources = p.sources || {}; p.mla = p.mla || {}; p.worksCited = p.worksCited || ""; p.pt = p.pt || "pt-PT"; p.version = 2;
    p.checks = p.checks || {}; p.sugg = p.sugg || {}; p.materials = p.materials || [];
    p.materials.forEach(function (m) { if (m.state === "working") m.state = "new"; });
    // articles from before chapters: each heading starts a chapter; without headings, it is one chapter
    if (!p.blocks.some(function (b) { return b.chap; })) {
      p.blocks.forEach(function (b) { if (!isRef(b) && (b.head || isHead(b.text))) { b.chap = true; b.head = true; b.text = chapTitle(b) ? "## " + chapTitle(b) : ""; } });
    }
    normalize(p);
    return p;
  }
  function openPaper(id) {
    W.paper = null; W.history = []; W.gone = null; W.step = W.step || 1;
    render();
    var old = null; try { old = JSON.parse(localStorage.getItem("alyx-paper:" + id) || "null"); } catch (e) {}   // from the earlier version
    return Promise.all([
      lget("paper:" + id),
      priv().read("papers/" + id + ".json").then(function (r) { W.shas = W.shas || {}; W.shas[id] = r && r.sha; W.cloudErr = ""; return r && r.data; }).catch(function (e) { cloudFail(e); return null; })
    ]).then(function (r) {
      var cands = [r[1], r[0], old].filter(Boolean).sort(function (a, b) { return (b.updated || 0) - (a.updated || 0); });
      W.paper = upgrade(cands[0] || { id: id, title: "Untitled", blocks: [] });
      W.paper.id = id;
      if (cands[0] && cands[0] !== r[1]) save();   // the newest copy was on this device: send it up
      else setStatus(W.cloudErr ? "Saved on this device" : "✓ Saved");
      render();
    });
  }
  function statusLabel(t) { return { "✓ Saved": "✓ Saved to the cloud", "Saved on this device": "⚠ Only on this device" }[t] || t; }
  function setStatus(t) {
    W.status = t;
    var ws = W.writer && $(".ew-status", W.writer); if (ws) ws.textContent = t;
    var el = $(".wr-status"); if (!el) return;
    el.textContent = statusLabel(t);
    el.title = W.cloudErr ? "Not yet in your private repository: " + W.cloudErr + ". It is kept safely in this browser meanwhile." : "";
    el.classList.toggle("warn", !!W.cloudErr && /device/.test(t));
  }
  // every change is kept in this browser at once, and sent to your private repository a moment later
  function save(now) {
    var p = W.paper; if (!p) return;
    p.updated = Date.now();
    var id = p.id, key = "save:" + id;
    dirty(id, p.updated);
    W.shas = W.shas || {}; W.chain = W.chain || {}; W.pending = W.pending || {};
    clearTimeout(W.timers["local:" + id]);
    W.timers["local:" + id] = setTimeout(function () { lput("paper:" + id, p).then(function (ok) { if (W.paper === p && W.status !== "✓ Saved") setStatus(ok ? "Saved on this device" : "Not saved — this browser blocks storage"); }); }, now ? 0 : 250);
    setStatus("Saving…");
    if (window.AlyxCloud && !(W.cloudErr || W.failed)) window.AlyxCloud.set("thesis", "saving");
    var entry = (W.list || []).filter(function (x) { return x.id === id; })[0];
    if (!entry) { entry = { id: id }; (W.list = W.list || []).unshift(entry); }
    var words = A().count(text(p.blocks.filter(function (b) { return !isRef(b); }))).total;
    var nch = chapters(p).length, ready = !!(p.meta && p.meta.ready);
    if (entry.ready !== ready) { entry.ready = ready; entry.updated = 0; }
    if (entry.title !== p.title || entry.words !== words || entry.chapters !== nch || Date.now() - (entry.updated || 0) > 6e4) { entry.title = p.title; entry.words = words; entry.chapters = nch; entry.updated = Date.now(); saveList(); }
    clearTimeout(W.timers[key]);
    var run = function () {
      clearTimeout(W.timers[key]); delete W.pending[id];
      W.chain[id] = (W.chain[id] || Promise.resolve()).then(function () {
        var t = p.updated;
        return priv().write("papers/" + id + ".json", p, W.shas[id]).then(function (sha) {
          W.shas[id] = sha; W.cloudErr = ""; clean(id, t);
          if (W.paper === p) setStatus("✓ Saved");
          try { localStorage.removeItem("alyx-paper:" + id); } catch (e) {}
        }).catch(function (e) { console.error(e); cloudFail(e); if (W.paper === p) setStatus("Saved on this device"); syncBar(); });
      });
    };
    W.pending[id] = run;
    // a very long article is sent up less often while you type (it is always kept in this browser at once)
    var big = (p.units || []).length > 400 || (p.blocks || []).length > 400;
    W.timers[key] = setTimeout(run, now ? 0 : big ? 9000 : 2500);
  }
  function saveNow() {
    if (W.paper) lput("paper:" + W.paper.id, W.paper);
    Object.keys(W.pending || {}).forEach(function (id) { W.pending[id](); });
  }
  function text(blocks) { return (blocks || W.paper.blocks).map(function (b) { return b.text; }).join("\n\n"); }

  /* ---------- the article: chapters, one after another ---------- */
  var REF = /^\s*#*\s*(works cited|参考文献|引用文献|bibliography)\s*$/i;
  function isRef(b) { return b.ref || REF.test(b.text); }
  function isHead(t) { return /^#/.test(t); }
  /* A chapter starts with a heading block marked "chap" (its title, which may be empty) and runs until the
     next chapter or the Works Cited list. The article is simply all chapters in order, so steps 2–4 read
     it as one text, and whatever you change there is changed in the chapter too. */
  function nowLocal() { var d = new Date(), p = function (n) { return (n < 10 ? "0" : "") + n; }; return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate()) + "T" + p(d.getHours()) + ":" + p(d.getMinutes()); }
  function fmtDate(s) { if (!s) return ""; var d = new Date(s); return isNaN(d) ? String(s).slice(0, 10) : d.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" }); }
  function newHead(title, date) { return { id: "c" + uid().slice(1), text: title ? "## " + title : "", head: true, chap: true, by: "me", date: date || nowLocal() }; }
  function chapTitle(h) { return String((h && h.text) || "").replace(/^#+\s*/, "").trim(); }
  function setTitle(h, t) { t = String(t || "").trim(); h.text = t ? "## " + t : ""; }
  // every paragraph belongs to a chapter; the Works Cited list stays at the end
  function normalize(p) {
    var refAt = p.blocks.findIndex(function (b) { return REF.test(b.text); });
    var body = [], refs = [];
    p.blocks.forEach(function (b, i) { if (b.ref || (refAt > -1 && i >= refAt)) { b.ref = true; refs.push(b); } else body.push(b); });
    if (body.length && !body[0].chap) body.unshift(newHead(""));
    p.blocks = body.concat(refs);
  }
  function chapters(p) {
    p = p || W.paper; var out = [], cur = null;
    p.blocks.forEach(function (b) {
      if (isRef(b)) { cur = null; return; }
      if (b.chap) { cur = { id: b.id, head: b, blocks: [] }; out.push(cur); return; }
      if (cur) cur.blocks.push(b);
    });
    return out;
  }
  function chapterById(id) { return chapters().filter(function (c) { return c.id === id; })[0] || null; }
  function chapText(c) { return c.blocks.map(function (b) { return b.text; }).join("\n"); }
  /* ---------- a short name for what each chapter is about (when it has no title of its own) ---------- */
  // from its words: a year, and the names, quoted terms and phrases that are its own (not common to all chapters)
  var FUNCH = "的了是在和与也而就都被把这那他她它们个之其为以及于对从着过上下中不有一二三四五六七八九十百千年月日时后前里将所再又并或但如若即因此其更最已还很能会要可让使给向由到得地来去说并非等";
  var CN = { "一": 1, "二": 2, "三": 3, "四": 4, "五": 5, "六": 6, "七": 7, "八": 8, "九": 9, "〇": 0, "零": 0, "○": 0 };
  function yearOf(t) {
    var m = t.match(/1[5-9]\d\d(?=\s*年|\D)/), c = t.match(/[一][五六七八九][一二三四五六七八九〇零○]{2}(?=年)/);
    var cy = c ? c[0].split("").map(function (x) { return CN[x]; }).join("") : null;
    if (m && c) return t.indexOf(m[0]) < t.indexOf(c[0]) ? m[0] : cy;
    return m ? m[0] : cy;
  }
  function cands(t) {
    var out = {};
    var add = function (k, w) { k = k.trim(); if (k.length < 2) return; out[k] = (out[k] || 0) + w; };
    (t.match(/[“「]([㐀-鿿]{2,8})[”」]/g) || []).forEach(function (q) { add(q.slice(1, -1), 3); });
    (t.match(/《[^》]{1,12}》/g) || []).forEach(function (q) { add(q, 3); });
    (t.match(/[㐀-鿿]{1,8}(?:·[㐀-鿿]{1,8})+/g) || []).forEach(function (n) { var parts = n.split("·"); add(n.length <= 7 ? n : parts[parts.length - 1], 2.5); });
    (t.match(/[㐀-鿿]+/g) || []).forEach(function (run) {
      for (var L = 2; L <= 4; L++) for (var i = 0; i + L <= run.length; i++) {
        var g = run.substr(i, L);
        if (FUNCH.indexOf(g.charAt(0)) > -1 || FUNCH.indexOf(g.charAt(L - 1)) > -1) continue;
        add(g, L === 2 ? 0.6 : L === 3 ? 1 : 1.2);
      }
    });
    return out;
  }
  function localLabels(texts) {
    var cs = texts.map(cands), N = texts.length, df = {};
    cs.forEach(function (c) { Object.keys(c).forEach(function (k) { df[k] = (df[k] || 0) + 1; }); });
    return texts.map(function (t, i) {
      var c = cs[i];
      // a phrase the chapter quotes, a name or a title counts at once; other words must come back at least twice
      var sc = Object.keys(c).map(function (k) { var d = df[k]; if (N > 3 && d > N * 0.5) return null; if (c[k] < 2) return null; return { k: k, s: c[k] * Math.log(1 + N / d) }; }).filter(Boolean);
      sc.sort(function (a, b) { return b.s - a.s || b.k.length - a.k.length; });
      var pick = [];
      sc.forEach(function (x) {
        if (pick.length >= 2) return;
        if (pick.some(function (p) { return p.indexOf(x.k) > -1 || x.k.indexOf(p) > -1; })) return;
        pick.push(x.k);
      });
      var y = yearOf(t);
      // too little to go on: the first clause, cut short
      if (pick.length < 2 && t.replace(/\s/g, "").length < 400) { var first = (t.replace(/\s+/g, " ").match(/^[^。；！？.;!?]{2,}/) || [""])[0].trim(); return first.length > 14 ? first.slice(0, 13) + "…" : first; }
      return [y].concat(pick).filter(Boolean).join(" · ");
    });
  }
  // Gemini's label when there is a key (kept until the chapter changes), otherwise the words' label
  function autoLabels() {
    var p = W.paper, cs = chapters(), key = cs.map(function (c) { return c.id + ":" + c.head.text + ":" + chapText(c).length; }).join("|") + JSON.stringify(p.labels || {}).length;
    if (W._labKey === key && W._labP === p) return W._labVal;
    var loc = localLabels(cs.map(chapText)), out = {};
    p.labels = p.labels || {};
    cs.forEach(function (c, i) { var g = p.labels[c.id]; out[c.id] = g && g.h === hashText(chapText(c)) ? g.t : loc[i]; });
    W._labKey = key; W._labP = p; W._labVal = out;
    return out;
  }
  function chapName(c, labels) { return chapTitle(c.head) || (labels || autoLabels())[c.id] || "Untitled"; }
  function refreshLabels() {
    var p = W.paper; if (!aiKey() || W.labeling || !p) return;
    p.labels = p.labels || {};
    var cs = chapters(), stale = cs.filter(function (c) { var g = p.labels[c.id]; return !chapTitle(c.head) && c.blocks.length && (!g || g.h !== hashText(chapText(c))); });
    if (!stale.length) return;
    W.labeling = true;
    var prompt = "Below are chapters of a literary-studies article in Chinese. For each, write a label saying what the chapter is about — its subject and its point — in at most 10 Chinese characters (a name or a year may be part of it). Not its first words; no punctuation at the end.\n" +
      'Answer JSON only: {"1": "label", "2": "…"} with exactly these keys.\n\n' +
      stale.map(function (c, i) { return "[" + (i + 1) + "]\n" + chapText(c).slice(0, 3000); }).join("\n\n");
    gemini(prompt, { json: true, temp: 0.2, max: 2048, tier: "flash" }).then(function (r) {
      var j = parseJSON(r.text) || {};
      stale.forEach(function (c, i) { var t = String(j[String(i + 1)] || "").trim(); if (t) p.labels[c.id] = { h: hashText(chapText(c)), t: t.slice(0, 16) }; });
      save();
      if (W.paper === p && W.step === 1 && !W.writer) { var y = window.scrollY; render(); window.scrollTo(0, y); }
    }).catch(function () {}).then(function () { W.labeling = false; });
  }
  function cut1(t, n) { t = String(t || "").replace(/\s+/g, " ").trim(); return t.length > n ? t.slice(0, n) + "…" : t; }
  // in steps 2–4 a chapter without a title just flows on; titles can also be left out of the article altogether
  function skip(b) { return !!b.chap && (!chapTitle(b) || W.paper.chapTitles === "hide"); }
  function putChapter(id, blocks) {
    var p = W.paper, start = p.blocks.findIndex(function (b) { return b.id === id; }); if (start < 0) return;
    var end = start + 1; while (end < p.blocks.length && !p.blocks[end].chap && !isRef(p.blocks[end])) end++;
    p.blocks.splice.apply(p.blocks, [start + 1, end - start - 1].concat(blocks));
  }
  function addChapter(title, texts, opts) {
    opts = opts || {};
    var p = W.paper, h = newHead(title, opts.date);
    var bs = (texts || []).map(function (t) { var b = { id: uid(), text: t, by: "paste", src: [] }; if (opts.isNew) b.added = Date.now(); return b; });
    var at = p.blocks.findIndex(isRef); if (at < 0) at = p.blocks.length;
    if (opts.first) { var c0 = chapters()[0]; if (c0) at = p.blocks.indexOf(c0.head); }
    if (opts.after) { var c = chapterById(opts.after); if (c) at = p.blocks.indexOf(c.blocks.length ? c.blocks[c.blocks.length - 1] : c.head) + 1; }
    p.blocks.splice.apply(p.blocks, [at, 0, h].concat(bs));
    return h;
  }
  function moveChapter(id, dir) {
    var cs = chapters(), i = cs.findIndex(function (c) { return c.id === id; }), j = i + dir;
    if (i < 0 || j < 0 || j >= cs.length) return;
    var segs = cs.map(function (c) { return [c.head].concat(c.blocks); }), t = segs[i];
    segs[i] = segs[j]; segs[j] = t;
    W.paper.blocks = [].concat.apply([], segs).concat(W.paper.blocks.filter(isRef));
  }
  function removeChapter(id) {
    var c = chapterById(id); if (!c) return;
    var p = W.paper, gone = [c.head].concat(c.blocks);
    // its materials move beside the chapter before it (or the next one)
    var cs = chapters(), i = cs.findIndex(function (x) { return x.id === id; }), to = cs[i - 1] || cs[i + 1];
    (p.materials || []).forEach(function (m) { if (m.ch === id) m.ch = to ? to.id : null; });
    if (c.blocks.length) p.aside.push({ text: c.blocks.map(function (b) { return b.text; }).join("\n\n"), title: chapTitle(c.head), at: Date.now(), why: "chapter" });
    p.blocks = p.blocks.filter(function (b) { return gone.indexOf(b) < 0; });
    if (p.sugg) delete p.sugg[id];
  }
  // pasted text → paragraphs. Blank lines always separate paragraphs; a run of short lines (a poem, a list)
  // stays together as one passage with its line breaks; long lines (Word, Google Docs) are paragraphs each.
  function splitPasted(t) {
    var out = [];
    String(t || "").replace(/\r\n?/g, "\n").split(/\n[ \t]*\n+/).forEach(function (chunk) {
      var lines = chunk.split("\n").map(function (l) { return l.replace(/\s+$/, ""); }).filter(function (l) { return l.trim(); });
      var group = [];
      var flushG = function () { if (group.length) out.push(group.join("\n").trim()); group = []; };
      lines.forEach(function (l) {
        if (A().count(l).total >= 40 || l.length >= 80) { flushG(); out.push(l.trim()); }
        else group.push(l.trim());
      });
      flushG();
    });
    return out.filter(Boolean);
  }
  // text as it was written in Novel → paragraphs exactly as there (single line breaks stay inside the paragraph)
  function splitMarkdown(t) {
    return String(t || "").replace(/\r\n?/g, "\n").split(/\n[ \t]*\n+/).map(function (x) { return x.split("\n").map(function (l) { return l.replace(/\s+$/, ""); }).join("\n").trim(); }).filter(Boolean);
  }

  /* ---------- Gemini ---------- */
  function aiKey() { return (W.ai || {}).gemini_key; }
  function context() {
    var p = W.paper, c = "You are helping a scholar of literature and film (her field: how knowledge of the East is produced and how East and West are written, in the Lusophone world — Brazil, Portugal, Portuguese Asia) finish an academic article. Treat it as literary and film analysis, not as history.\n";
    if (p.brief) c += "\nAbout this article (from the author):\n" + p.brief.slice(0, 8000) + "\n";
    if (p.thesis) c += "\nThesis of the article: " + p.thesis;
    if (p.keywords) c += "\nKey names and terms: " + p.keywords;
    if (p.readers) c += "\nReaders: " + p.readers;
    if (p.samples) c += "\n\nPassages whose style she wants to keep (match their voice, rhythm and vocabulary, not their content):\n\"\"\"\n" + p.samples.slice(0, 6000) + "\n\"\"\"";
    return c + "\n";
  }
  /* models: the first one your key may use is taken; Pro falls back to Flash */
  var MODELS = {
    pro: ["gemini-3.1-pro-preview", "gemini-pro-latest", "gemini-2.5-pro", "gemini-flash-latest", "gemini-3.8-flash", "gemini-3.6-flash", "gemini-2.5-flash"],
    flash: ["gemini-flash-latest", "gemini-3.8-flash", "gemini-3.6-flash", "gemini-3-flash-preview", "gemini-2.5-flash"]
  };
  function pref() { var m = (W.ai || {}).ai_model || "flash"; return /pro/.test(m) ? "pro" : "flash"; }
  function wait(ms) { return new Promise(function (res) { setTimeout(res, ms); }); }
  function gemini(prompt, opts) {
    opts = opts || {};
    var key = aiKey(), chain = MODELS[opts.tier || pref()].slice();
    W.skip = W.skip || {};
    chain = chain.filter(function (m) { return !W.skip[m]; });
    if (!chain.length) chain = MODELS.flash.slice();
    var body = JSON.stringify({ contents: [{ parts: [{ text: prompt }] }],
      generationConfig: Object.assign({ temperature: opts.temp == null ? 0.6 : opts.temp, maxOutputTokens: opts.max || 16384 }, opts.json ? { responseMimeType: "application/json" } : {}),
      tools: opts.search ? [{ google_search: {} }] : undefined });
    var call = function (i, tries) {
      var m = chain[i];
      if (!m) return Promise.reject(new Error(W.lastErr || "Gemini didn't answer"));
      return fetch("https://generativelanguage.googleapis.com/v1beta/models/" + m + ":generateContent", { method: "POST", headers: { "Content-Type": "application/json", "x-goog-api-key": key }, body: body })
        .then(function (r) { return r.json().then(function (j) { if (!r.ok) { var e = new Error((j.error && j.error.message) || ("Error " + r.status)); e.status = r.status; e.details = (j.error && j.error.details) || []; throw e; } j.model = m; return j; }); })
        .catch(function (e) {
          W.lastErr = e.message;
          if (opts.job && opts.job.stop) throw e;
          if (e.status === 401 || (e.status === 400 && /api key/i.test(e.message))) throw new Error("The Gemini key isn't valid. Check it in Thesis & style.");
          if (e.status === 404 || e.status === 403 || (e.status === 400 && /model|not found|not supported/i.test(e.message))) { W.skip[m] = 1; return call(i + 1, 0); }
          if (e.status === 429) {
            if (/limit:\s*0\b/.test(e.message) || /free.?tier.*not|not available/i.test(e.message)) { W.skip[m] = 1; note(m); return call(i + 1, 0); }
            var d = (e.details || []).map(function (x) { return x.retryDelay; }).filter(Boolean)[0], ms = d ? Math.min(65, parseFloat(d) + 1) * 1000 : 20000;
            if (tries < 2) { if (opts.onWait) opts.onWait(Math.round(ms / 1000)); return wait(ms).then(function () { return call(i, tries + 1); }); }
            return call(i + 1, 0);
          }
          if ((e.status >= 500 || !e.status) && tries < 2) return wait(4000 * (tries + 1)).then(function () { return call(i, tries + 1); });
          if (e.status >= 500) return call(i + 1, 0);
          throw e;
        });
    };
    return call(0, 0).then(function (j) {
      var cand = (j.candidates || [])[0] || {}, out = ((cand.content || {}).parts || []).filter(function (p) { return !p.thought; }).map(function (p) { return p.text || ""; }).join("");
      var src = (((cand.groundingMetadata || {}).groundingChunks) || []).map(function (g) { return g.web; }).filter(Boolean);
      return { text: out, sources: src, model: j.model, cut: cand.finishReason === "MAX_TOKENS" };
    });
  }
  function note(m) { if (/pro/.test(m) && !W.notedPro) { W.notedPro = true; toast("Gemini Pro isn't open to your key's free plan, so Flash is writing instead."); } }
  function parseJSON(t) { try { return JSON.parse(t); } catch (e) {} try { return JSON.parse((String(t).match(/[\[{][\s\S]*[\]}]/) || [t])[0]); } catch (e) { return null; } }
  // copy at once, inside the click (the way every browser allows), with the clipboard API as a second try
  function copyNow(text) {
    var ok = false, active = document.activeElement;
    try {
      var ta = document.createElement("textarea");
      ta.value = text; ta.setAttribute("readonly", ""); ta.style.cssText = "position:fixed;top:0;left:0;width:1px;height:1px;opacity:0;";
      document.body.appendChild(ta); ta.focus(); ta.select(); ta.setSelectionRange(0, text.length);
      ok = document.execCommand("copy"); ta.remove();
    } catch (e) { ok = false; }
    if (!ok && navigator.clipboard && navigator.clipboard.writeText) { try { navigator.clipboard.writeText(text); ok = true; } catch (e) { ok = false; } }
    try { if (active && active.focus) active.focus({ preventScroll: true }); } catch (e) {}
    return ok;
  }
  // copies the request and opens Gemini in a new tab, both straight from your click; if the browser stops either,
  // the text is shown ready to copy, with a link that opens Gemini
  function copyPrompt(prompt, after) {
    var ok = copyNow(prompt), win = null;
    try { win = window.open("https://gemini.google.com/app", "_blank"); if (win) win.opener = null; } catch (e) { win = null; }
    if (ok && win) { toast(after || "Copied. Paste it into Gemini."); return; }
    var w = sheet("Send to Gemini", '<p class="j-hint">' + (ok ? "Copied. " : "Your browser didn't let the page copy: the text below is selected — press ⌘C (Ctrl+C). ") + "Then open Gemini and paste it (⌘V / Ctrl+V).</p>" +
      '<textarea class="ed-input" rows="12" readonly data-pt>' + esc(prompt) + "</textarea>" +
      '<p class="wm-btns"><a class="pill solid" href="https://gemini.google.com/app" target="_blank" rel="noopener">Open Gemini ↗</a><button type="button" class="mini-btn" data-cp>Copy again</button></p>');
    var ta = $("[data-pt]", w); ta.focus(); ta.select();
    $("[data-cp]", w).addEventListener("click", function () { ta.focus(); ta.select(); toast(copyNow(prompt) ? "Copied." : "Press ⌘C (Ctrl+C) to copy."); });
  }


  // what is happening now, or what just happened
  function progress() {
    var el = $(".wr-job"); if (!el) return;
    var j = W.job, n = W.note;
    el.hidden = !j && !n;
    el.classList.toggle("note", !j && !!n); el.classList.toggle("warn", !j && !!(n && n.warn));
    if (j) el.innerHTML = '<span class="wr-spin" aria-hidden="true"></span><span class="wr-job-bar"><span style="width:' + Math.round(j.done / Math.max(1, j.total) * 100) + '%"></span></span>' +
      '<span class="wr-job-label">' + esc(j.label || "Gemini is writing…") + "</span>" + '<button type="button" class="mini-btn" data-w="stop">Stop</button>';
    else if (n) el.innerHTML = '<span class="wr-job-label">' + n.html + "</span>" + (W.history.length && !n.noUndo ? '<button type="button" class="mini-btn" data-w="undo">Undo</button>' : "") + '<button type="button" class="mini-btn" data-w="close" aria-label="Close">×</button>';
  }

  /* ---------- mounting ---------- */
  function mount(ctx) {
    W.ctx = ctx;
    var em = ctx.hash.match(/^e=(.+)$/), id = em ? em[1] : (ctx.hash.match(/^p=(.+)$/) || [])[1];
    if (W.list == null) { ctx.el.innerHTML = '<p class="empty">Opening…</p>'; loadList().then(loadAI).then(function () { return moveFromNovel(); }).then(function () { mount(ctx); }); return; }
    if (id && (!W.paper || W.paper.id !== id)) { W.mode = em ? "edit" : "read"; return openPaper(id); }
    if (id && em) W.mode = "edit";
    if (!id) { closeWriter(true); W.paper = null; }
    render();
  }
  function render() {
    var el = W.ctx && W.ctx.el; if (!el) return;
    if (!W.paper) return renderList(el);
    if (W.mode !== "edit") return renderRead(el);
    if (W.writer && W.writer._ch && !chapterById(W.writer._ch)) closeWriter(true);
    var p = W.paper, c = A().count(text(p.blocks.filter(function (b) { return !isRef(b); })));
    var steps = [[1, "Write"], [2, "Translate"], [3, "Sources & checks"], [4, "Format"]];
    el.innerHTML =
      '<div class="wr-top"><a class="wr-back" href="#">← Read</a>' +
        '<input class="wr-title" value="' + esc(p.title) + '" aria-label="Title">' +
        '<span class="wr-count">' + fmtN(c.total) + " 字 / words</span>" +
        '<span class="wr-status">' + esc(statusLabel(W.status)) + "</span>" +
        '<button type="button" class="mini-btn" data-w="ready">' + (p.meta && p.meta.ready ? "Finished — on the shelf" : "Draft — mark finished") + "</button>" +
        '<button type="button" class="mini-btn" data-w="settings" title="Thesis, readers, style, Gemini">Thesis & style</button>' +
        '<button type="button" class="mini-btn wr-remove">Take off the shelf</button></div>' +
      '<nav class="wr-steps">' + steps.map(function (s) {
        return '<button type="button" class="wr-step' + (W.step === s[0] ? " on" : "") + '" data-w="step" data-v="' + s[0] + '"><b>' + s[0] + "</b> " + s[1] + "</button>";
      }).join('<span class="wr-arrow">→</span>') + "</nav>" +
      '<div class="wr-job" hidden></div><div class="wr-body"></div>';
    var body = $(".wr-body", el);
    [null, stepWrite, stepTranslate, stepSources, stepFormat][W.step](body);
    progress();
    syncBar();
    var t = $(".wr-title", el);
    t.addEventListener("input", function () { W.paper.title = t.value; save(); });
    $(".wr-back", el).addEventListener("click", function (e) { e.preventDefault(); flush(); saveNow(); W.mode = "read"; render(); });
    // taking an article off the shelf (it is kept in the cloud's history, just no longer on the shelf)
    $(".wr-remove", el).addEventListener("click", function (e) {
      var b = e.currentTarget; if (!twice(b, "Click again to take it off")) return;
      var did = W.paper.id; flush(); saveNow();
      W.list = W.list.filter(function (x) { return x.id !== did; }); (W.removed = W.removed || []).push(did); saveList();
      W.paper = null; W.ctx.setHash("");
    });
    el.onclick = function (e) {
      var b = e.target.closest("[data-w]"); if (!b) return;
      var k = b.getAttribute("data-w");
      if (k === "step") { W.gone = null; flush(); closePop(); if (!W.job) W.note = null; W.step = +b.getAttribute("data-v"); render(); }
      if (k === "settings") settings();
      if (k === "ready") { W.paper.meta = W.paper.meta || {}; W.paper.meta.ready = !W.paper.meta.ready; save(); render(); }
      if (k === "stop" && W.job) { W.job.stop = true; W.job.label = "Stopping after this part…"; progress(); }
      if (k === "close") { W.note = null; progress(); }
      if (k === "undo" && W.history.length) { W.note = null; undo(); }
    };
  }


  /* ---------- reading: the laptop shows the paper's card (title, author, year, where it appeared, DOI, a few lines
     about it); the text itself sits beside it. A single click on a book opens this; double-click the text or the laptop
     to go to the workbench and keep writing. A paper is a Draft until you mark it Ready. ---------- */
  function renderRead(el) {
    var p = W.paper, m = p.meta = p.meta || {}, plain = function (t) { return esc(String(t || "").replace(/^#+\s*/, "")); };
    var body = p.blocks.filter(function (b) { return !isRef(b); }).map(function (b) { return isHead(b.text) ? "<h3>" + plain(b.text) + "</h3>" : "<p>" + esc(b.text) + "</p>"; }).join("");
    var year = m.year || (p.updated ? new Date(p.updated).getFullYear() : "");
    var line = function (k, v, ph) { return '<p class="rd-' + k + '" contenteditable="true" spellcheck="false" data-meta="' + k + '" data-ph="' + esc(ph) + '">' + esc(v || "") + "</p>"; };
    el.innerHTML = '<div class="rd" data-scene="read">' +
      '<button type="button" class="rd-go-edit" hidden></button><div class="rd-laptop lay-txt" data-pk="laptop"><div class="dv-laptop"><div class="dv-lid"><span class="dv-notch"></span><div class="dv-glass"><div class="rd-card">' +
        '<p class="rd-state' + (m.ready ? " ready" : "") + '" data-w="ready">' + (m.ready ? "Ready" : "Draft") + "</p>" +
        '<p class="rd-title">' + esc(p.title || "Untitled") + "</p>" + line("author", m.author, "Author") +
        '<p class="rd-row">' + line("year", year, "Year").replace("<p ", "<span ").replace("</p>", "</span>") + " · " + line("venue", m.venue, "Journal / publisher").replace("<p ", "<span ").replace("</p>", "</span>") + "</p>" +
        line("doi", m.doi, "DOI") + line("abstract", m.abstract, "A few lines about it") +
      '</div></div></div><div class="dv-base"><span></span></div></div></div>' +
      '<article class="rd-text lay-txt" data-pk="text">' + (body || '<p class="empty">Nothing written yet.</p>') + "</article></div>" +
      (function () {
        var L = (W.list || []).filter(function (x) { return x && x.id; }), i = -1; L.forEach(function (x, k) { if (x.id === p.id) i = k; });
        return window.AlyxNbr && i > -1 ? window.AlyxNbr(L[i - 1] ? "#p=" + L[i - 1].id : "", L[i + 1] ? "#p=" + L[i + 1].id : "") : "";
      })();
    Array.prototype.forEach.call(el.querySelectorAll("[data-meta]"), function (n) {
      n.addEventListener("input", function () { m[n.getAttribute("data-meta")] = n.textContent.trim(); save(); });
      n.addEventListener("dblclick", function (e) { e.stopPropagation(); });
    });
    el.querySelector(".rd-state").addEventListener("click", function () { m.ready = !m.ready; save(); renderRead(el); });
    var toEdit = function (e) { if (e.target.closest("[data-meta], .rd-state")) return; e.preventDefault(); e.stopPropagation(); W.mode = "edit"; render(); };
    // double-click gives the menu (its first button opens the workbench); this hidden button is what it presses
    el.querySelector(".rd-go-edit").addEventListener("click", function () { W.mode = "edit"; render(); });
    el.onclick = null;
    if (window.AlyxDoodle) window.AlyxDoodle(el); if (window.AlyxLayout) window.AlyxLayout(el); if (window.AlyxFit) window.AlyxFit();
  }

  /* ---------- the list: an old library's stacks — your articles stand on the shelves as books ---------- */
  function sketch(vb, body) {
    return '<svg class="doodle" viewBox="' + vb + '" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1.15" stroke-linecap="round" stroke-linejoin="round">' + body + "</g></svg>";
  }

  function candle(x, y) { return '<path d="M' + x + " " + y + " v18 h8 v-18 z" + '"/><path d="M' + (x + 4) + " " + (y - 2) + " q-4 -6 0 -12 q4 6 0 12" + '"/>'; }
  // above the shelves: three tall pointed windows, candles floating at different heights, a far-off balcony of more shelves
  var LIB_ROOM = '<div class="lib-room">' + sketch("0 0 900 200",
    [250, 400, 550].map(function (x, n) { var top = n === 1 ? 20 : 40; return '<path d="M' + x + ' 196 V' + (top + 70) + ' Q' + x + " " + (top + 20) + " " + (x + 50) + " " + top + " Q" + (x + 100) + " " + (top + 20) + " " + (x + 100) + " " + (top + 70) + ' V196"/><path d="M' + (x + 50) + " " + top + ' V196 M' + x + ' 130 H' + (x + 100) + '"/>' + '<circle cx="' + (x + 50) + '" cy="' + (top + 46) + '" r="12" stroke-width=".8"/>'; }).join("") +
    candle(120, 60) + candle(190, 100) + candle(720, 70) + candle(790, 40) + candle(680, 120) + candle(210, 30) +
    '<path d="M0 196 H900"/><path d="M20 196 V150 H200 V196 M20 170 H200"/><path d="M700 196 V150 H880 V196 M700 170 H880"/>' +
    [30, 40, 52, 60, 74, 86, 96, 110, 122, 136, 150, 162, 176, 186].map(function (x, n) { return '<path d="M' + x + ' 170 V' + (154 + n % 3 * 3) + '"/><path d="M' + (x + 680) + ' 170 V' + (155 + n % 4 * 2) + '"/>'; }).join(""), "libr") + "</div>";
  // the rolling ladder leaning on the side of the bookcase
  var LIB_LADDER = '<div class="lib-ladder">' + sketch("0 0 80 600", '<path d="M10 596 L50 4 M40 600 L78 8"/>' + [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13].map(function (n) { var y = 40 + n * 40, t = (596 - y) / 592; return '<path d="M' + (10 + 40 * (1 - t)).toFixed(1) + " " + y + " L" + (40 + 38 * (1 - t)).toFixed(1) + " " + (y + 2) + '"/>'; }).join("") + '<circle cx="12" cy="594" r="4"/><circle cx="42" cy="596" r="4"/>', "libl") + "</div>";
  var LIB_LEGS = '';

  // the library, like a quiet reading room: one carved bookcase in the middle holds your articles — only them, a few
  // proud spines — between two tall arched windows; empty shelves run away along both side walls; in front, a reading
  // table with two banker's lamps and an open book. Everything apart, nothing stacked
  function OBj(k, s) { return '<g data-obj="' + k + '">' + s + "</g>"; }
  var LIB_ROOM2 = sketch("0 0 1200 470",
    OBj("case", '<path d="M440 60 Q440 22 600 20 Q760 22 760 60"/><circle cx="600" cy="42" r="7" stroke-width=".9"/>' +
      '<rect x="404" y="60" width="392" height="14"/><rect x="410" y="74" width="18" height="276"/><rect x="772" y="74" width="18" height="276"/>' +
      '<path d="M410 88 H428 M772 88 H790 M410 336 H428 M772 336 H790" stroke-width=".8"/>' +
      '<rect x="428" y="254" width="344" height="8"/><rect x="428" y="338" width="344" height="12"/><rect x="404" y="350" width="392" height="12"/>') +
    OBj("winL", '<path d="M270 340 V140 Q270 90 320 90 Q370 90 370 140 V340 Z"/><path d="M320 90 V340 M270 190 H370 M270 265 H370" stroke-width=".7"/>') +
    OBj("winR", '<path d="M830 340 V140 Q830 90 880 90 Q930 90 930 140 V340 Z"/><path d="M880 90 V340 M830 190 H930 M830 265 H930" stroke-width=".7"/>') +
    OBj("wallL", '<path d="M18 30 L236 112 V372 L18 452 Z"/>' + [114, 198, 282, 366].map(function (y, k) { var y2 = 112 + (k + 1) * 52; return '<path d="M18 ' + y + " L236 " + y2 + '" stroke-width=".8"/>'; }).join("") + '<path d="M127 71 V412" stroke-width=".7"/>') +
    OBj("wallR", '<path d="M1182 30 L964 112 V372 L1182 452 Z"/>' + [114, 198, 282, 366].map(function (y, k) { var y2 = 112 + (k + 1) * 52; return '<path d="M1182 ' + y + " L964 " + y2 + '" stroke-width=".8"/>'; }).join("") + '<path d="M1073 71 V412" stroke-width=".7"/>') +
    OBj("table", '<rect x="360" y="420" width="480" height="10" rx="2"/><path d="M380 430 V470 M820 430 V470"/>') +
    OBj("lampL", '<path d="M426 394 L436 376 H476 L486 394 Z"/><path d="M456 394 V416"/><ellipse cx="456" cy="418" rx="16" ry="2.5"/>') +
    OBj("lampR", '<path d="M714 394 L724 376 H764 L774 394 Z"/><path d="M744 394 V416"/><ellipse cx="744" cy="418" rx="16" ry="2.5"/>') +
    "");
  function libHall(list) {
    var arts = list.map(function (x, i) {
      var w = Math.max(34, Math.min(66, 26 + Math.round(Math.log((x.words || 100) + 1) * 3.4))) * 0.9, h = [86, 92, 82, 90, 95, 84][i % 6];
      return { u: Math.round(w), html: '<li class="lib-book" data-pk="' + esc(x.id) + '" style="--w:' + (w / 12).toFixed(2) + "cqw;--h:" + h + '%"><a href="#p=' + esc(x.id) + '" title="' + esc(x.title || "Untitled") + '">' +
        '<span class="lib-spine-t">' + esc(x.title || "Untitled") + '</span><span class="lib-spine-n">' + (x.ready ? "" : "draft · ") + fmtN(x.words || 0) + "</span></a></li>" };
    });
    var press = String(W.ctx.moreBooks ? W.ctx.moreBooks() : "").split(/(?=<li )/).filter(Boolean).map(function (li) {
      var m = /--w:(\d+)px;--h:(\d+)px/.exec(li) || [0, 44, 180], w = +m[1] * 0.62;
      return { u: Math.round(w), html: li.replace(m[0], "--w:" + (w / 12).toFixed(2) + "cqw;--h:" + Math.round(+m[2] / 2) + "%") };
    });
    var plus = '<li class="lib-book lib-new" style="--w:1.7cqw;--h:70%"><button type="button" data-l="new" aria-label="New article">+</button></li>';
    // what doesn't fit on the top shelf goes down to the one below
    var top = [], low = [], used = 0, drafts = [];
    arts.forEach(function (b, k) { if (!list[k].ready) { drafts.push(list[k]); return; } if (used + b.u + 6 <= 320) { top.push(b.html); used += b.u + 6; } else low.push(b.html); });
    press.forEach(function (b) { low.push(b.html); });
    var shelf = function (items, y, h, cls) { return '<ul class="lib-shelf ' + cls + '" style="left:' + (430 / 12).toFixed(3) + "%;top:" + (y / 4.7).toFixed(3) + "%;width:" + (340 / 12).toFixed(3) + "%;height:" + (h / 4.7).toFixed(3) + '%">' + items.join("") + "</ul>"; };
    // the drafts: lying in a stack on the reading table — a click opens the workbench; finished papers stand on the shelf
    // one stack lying on the table, the newest on top; if there are more than fit, the stack scrolls up and down
    var desk = '<div class="lib-drafts" data-follow="table" style="left:' + (480 / 12).toFixed(3) + "%;top:" + (262 / 4.7).toFixed(3) + "%;width:" + (240 / 12).toFixed(3) + "%;height:" + (158 / 4.7).toFixed(3) + '%">' +
      '<ul class="lib-stack">' + drafts.map(function (x, k) { return '<li class="lib-draft" data-pk="' + esc(x.id) + '" style="--sh:' + [0, 3, -2, 4, -3, 1][k % 6] + '%;--bw:' + [90, 84, 94, 86, 92, 88][k % 6] + '%"><a href="#p=' + esc(x.id) + '" title="' + esc(x.title || "Untitled") + '"><span>' + esc(x.title || "Untitled") + "</span></a></li>"; }).join("") + "</ul></div>";
    return '<div class="lib lib-hall lib-room2" data-scene="lib">' + LIB_ROOM2 + shelf(top.concat([plus]), 84, 170, "lib-top") + shelf(low, 262, 76, "lib-low") + desk + "</div>";
  }
  function renderList(el) {
    var list = (W.list || []).slice().sort(function (a, b) { return (b.updated || 0) - (a.updated || 0); });
    el.innerHTML = '<div class="page-head sec-head"><h1>' + esc(W.ctx.title || "Thesis") + "</h1></div>" +
      (W.movedNote ? '<p class="wr-moved">' + esc(W.movedNote) + "</p>" : "") +
      missingMoved().map(function (m) { return '<p class="wr-moved">“' + esc(m.title) + '” from Novel isn\'t here yet' + (W.moveErr ? " (" + esc(W.moveErr) + ")" : "") + '. <button type="button" class="pill solid" data-l="move">Bring “' + esc(m.title) + '” here</button></p>'; }).join("") +
      // a reading room like an old university library: arched windows, shelves, a lamp — and a long desk with your
      // articles lying on it as sheets of paper; tap one to sit down and work on it
      libHall(list) + '<p class="j-hint wr-cloud lib-foot" hidden></p>';
    syncBar();
    if (window.AlyxDoodle) window.AlyxDoodle(el);
    if (window.AlyxLayout) window.AlyxLayout(el);
    if (window.AlyxFit) window.AlyxFit();
    el.onclick = function (e) {
      var b = e.target.closest("[data-l]"); if (!b) return;
      if (b.getAttribute("data-l") === "move") { b.disabled = true; b.textContent = "Bringing it…"; moveFromNovel(true).then(function () { renderList(el); }); return; }
      if (b.getAttribute("data-l") === "new") {
        var id = "paper-" + stamp();
        W.paper = upgrade({ id: id, title: "Untitled", blocks: [], created: Date.now() });
        (W.list = W.list || []).unshift({ id: id, title: "Untitled", words: 0, updated: Date.now() });
        saveList(); save(); W.step = 1;
        W.ctx.setHash("p=" + id);
      }
      if (b.getAttribute("data-l") === "del") {
        var did = b.getAttribute("data-id");
        if (!twice(b, "Click again to remove")) return;
        W.list = W.list.filter(function (x) { return x.id !== did; }); (W.removed = W.removed || []).push(did); saveList(); renderList(el);
      }
    };
  }


  function flush() {
    if (!W.paper) return;
    if (W.writer && W.writer._flush) W.writer._flush();
    if ($(".wr-check")) readCheck($(".wr-check"));
    if ($(".mla-page")) readFormat($(".mla-page"), fmtLang());
  }

  /* ---------- files ---------- */
  function root() { return (W.ctx && W.ctx.root) || "../"; }
  function loadJS(src) { return new Promise(function (res, rej) { var s = document.createElement("script"); s.src = src; s.onload = res; s.onerror = function () { rej(new Error("couldn't load " + src)); }; document.head.appendChild(s); }); }
  /* files: .txt .md .docx .pdf → text */
  function readFile(f) {
    var name = (f.name || "").toLowerCase();
    if (/\.(txt|md|markdown|text)$/.test(name) || /^text\//.test(f.type)) return f.text();
    if (/\.docx$/.test(name)) {
      return (window.JSZip ? Promise.resolve() : loadJS(root() + "assets/js/vendor/jszip.min.js")).then(function () { return window.JSZip.loadAsync(f); })
        .then(function (z) { return z.file("word/document.xml").async("string"); }).then(function (xml) {
          var d = new DOMParser().parseFromString(xml, "application/xml"), W_NS = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
          return Array.prototype.map.call(d.getElementsByTagNameNS(W_NS, "p"), function (p) {
            var t = "";
            Array.prototype.forEach.call(p.getElementsByTagNameNS(W_NS, "*"), function (n) { if (n.localName === "t") t += n.textContent; else if (n.localName === "tab") t += " "; else if (n.localName === "br") t += "\n"; });
            return t.trim();
          }).filter(Boolean).join("\n\n");
        });
    }
    if (/\.pdf$/.test(name) || f.type === "application/pdf") {
      var V = "3.11.174", base = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/" + V + "/";
      return (window.pdfjsLib ? Promise.resolve() : loadJS(base + "pdf.min.js")).then(function () {
        window.pdfjsLib.GlobalWorkerOptions.workerSrc = base + "pdf.worker.min.js";
        return f.arrayBuffer();
      }).then(function (buf) { return window.pdfjsLib.getDocument({ data: buf }).promise; }).then(function (pdf) {
        var pages = [];
        for (var i = 1; i <= pdf.numPages; i++) pages.push(i);
        return pages.reduce(function (pr, i) {
          return pr.then(function (acc) {
            return pdf.getPage(i).then(function (pg) { return pg.getTextContent(); }).then(function (tc) {
              // lines from positions; a paragraph ends after a short line that closes a sentence, or a wide gap
              var lines = [], cur = null;
              tc.items.forEach(function (it) {
                var y = Math.round(it.transform[5]), x = it.transform[4];
                if (!cur || Math.abs(cur.y - y) > 2) { cur = { y: y, x: x, s: "", w: 0, h: Math.abs(it.transform[3]) || 10 }; lines.push(cur); }
                cur.s += it.str; cur.w = Math.max(cur.w, x + (it.width || 0) - cur.x);
              });
              var maxW = Math.max.apply(null, lines.map(function (l) { return l.w; }).concat([1]));
              var out = "", prev = null;
              lines.forEach(function (l) {
                var t = l.s.trim(); if (!t) return;
                if (/^\d{1,4}$/.test(t)) return;   // page numbers
                if (prev) {
                  var gap = prev.y - l.y, ends = /[。！？.!?”"』」:：]$/.test(prev.s.trim());
                  out += (gap > prev.h * 1.9 || (ends && prev.w < maxW * 0.85)) ? "\n\n" : (/[A-Za-zÀ-ÿ,;]$/.test(prev.s.trim()) ? " " : "");
                }
                out += t; prev = l;
              });
              return acc.concat(out);
            });
          });
        }, Promise.resolve([])).then(function (ps) { return ps.join("\n\n"); });
      });
    }
    return Promise.reject(new Error((f.name || "This file") + ": use .docx, .pdf, .txt or .md (save .doc and .pages as .docx)."));
  }
  function readFiles(files) {
    files = Array.prototype.slice.call(files || []);
    if (!files.length) return Promise.resolve("");
    setStatus("Reading " + files.length + (files.length === 1 ? " file…" : " files…"));
    return files.reduce(function (pr, f) {
      return pr.then(function (acc) { return readFile(f).then(function (t) { return acc.concat(t); }, function (e) { toast(e.message); return acc; }); });
    }, Promise.resolve([])).then(function (ts) { setStatus(""); return ts.join("\n\n"); });
  }
  function wireDrop(el, after) {
    el.addEventListener("dragover", function (e) { if (e.dataTransfer && Array.prototype.some.call(e.dataTransfer.types || [], function (t) { return t === "Files"; })) { e.preventDefault(); el.classList.add("wr-drop"); } });
    el.addEventListener("dragleave", function () { el.classList.remove("wr-drop"); });
    el.addEventListener("drop", function (e) {
      if (!e.dataTransfer || !e.dataTransfer.files.length) return;
      e.preventDefault(); el.classList.remove("wr-drop");
      after(e.dataTransfer.files);
    });
  }

  var FILES = ".docx,.pdf,.txt,.md,text/plain,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document";


  /* ================= 1 · WRITE: the chapters, each with its full text ================= */
  function paraHTML(b) {
    if (isHead(b.text)) return '<h3 class="wc-sub" data-b="' + b.id + '">' + richHTML(b.text.replace(/^#+\s*/, "")) + "</h3>";
    return '<p data-b="' + b.id + '"' + ">" + richHTML(b.text) + "</p>";
  }
  // a deleted chapter leaves a line in its place, with Undo
  function deleteChapter(id) {
    var cs = chapters(), i = cs.findIndex(function (x) { return x.id === id; }); if (i < 0) return false;
    remember(); removeChapter(id); save();
    W.gone = { id: id, after: i ? cs[i - 1].id : "", no: i + 1, text: cs[i].blocks.length > 0 };
    if (W.step === 1 && !W.writer) render();
    return true;
  }
  function goneBar(after) {
    var g = W.gone; if (!g || g.after !== after) return "";
    return '<div class="wc-gone">No. ' + g.no + " deleted." + (g.text ? " (Its text is also kept in Thesis & style → Kept aside.)" : "") + ' <button type="button" class="mini-btn" data-c="ungone">Undo</button></div>';
  }
  function insertHere(after, label) {
    return '<div class="wc-ins"><button type="button" data-c="insert" data-after="' + esc(after) + '" title="' + esc(label) + '"><span>+</span> ' + esc(label) + "</button></div>";
  }
  // the paragraph and the place in it under the mouse, so the chapter opens right there
  function spotAt(e) {
    var r = null;
    if (document.caretRangeFromPoint) r = document.caretRangeFromPoint(e.clientX, e.clientY);
    else if (document.caretPositionFromPoint) { var cp = document.caretPositionFromPoint(e.clientX, e.clientY); if (cp) { r = document.createRange(); r.setStart(cp.offsetNode, cp.offset); } }
    var el = e.target.closest("[data-b]");
    if (!el) return null;
    var off = 0;
    if (r && el.contains(r.startContainer)) { var pre = document.createRange(); pre.selectNodeContents(el); pre.setEnd(r.startContainer, r.startOffset); off = pre.toString().length; }
    return { b: el.getAttribute("data-b"), off: off, y: el.getBoundingClientRect().top };
  }
  function chapCount(c) { return A().count(c.blocks.map(function (b) { return b.text; }).join("\n")).total; }
  function stepWrite(body) {
    var cs = chapters(), labels = autoLabels();
    body.innerHTML =
      '<div class="wr-tools">' +
        '<button type="button" class="pill solid" data-c="new">+ New chapter</button>' +
        (cs.length ? '<button type="button" class="pill" data-c="copyall" title="All chapters as one text: no numbers, titles or dates">Copy all chapters</button>' : "") +
        (cs.length ? '<button type="button" class="pill" data-c="mats" title="Findings, details and quotations to add — each written for its place">Materials' + (function () { var n = mats().filter(isOpen).length; return n ? " (" + n + ")" : ""; })() + "</button>" : "") +
        '<label class="pill wr-file">Add a file as a chapter<input type="file" accept="' + FILES + '" multiple hidden data-c="file"></label>' +
        '<span class="wr-key">' + cs.length + (cs.length === 1 ? " chapter" : " chapters") + " · Translate, Sources and Format put them together as one article</span></div>" +
      (cs.length > 1 ? '<nav class="wc-toc" aria-label="Chapters">' + cs.map(function (c, i) {
        return '<a href="#ch-' + esc(c.id) + '" data-c="goto" data-id="' + esc(c.id) + '"><b>' + (i + 1) + "</b> " + esc(chapName(c, labels)) + "</a>";
      }).join("") + "</nav>" : "") +
      (cs.length || W.gone ? '<div class="wc-list">' + insertHere("", "Insert a chapter at the beginning") + goneBar("") + cs.map(function (c, i) {
        var t = chapTitle(c.head);
        return '<article class="wc-ch" id="ch-' + esc(c.id) + '" data-id="' + esc(c.id) + '">' +
          '<header class="wc-head"><span class="wc-no">No. ' + (i + 1) + "</span>" +
            (t ? '<h2 class="wc-title">' + esc(t) + "</h2>" : labels[c.id] ? '<span class="wc-auto" title="What this chapter is about (give it a title to change this)">' + esc(labels[c.id]) + "</span>" : "") +
            '<span class="wc-meta">' + esc(fmtDate(c.head.date)) + " · " + fmtN(chapCount(c)) + " 字" +
              (matsFor(c.id).length ? ' · <button type="button" class="wc-mchip" data-c="openmats" data-id="' + esc(c.id) + '">✦ ' + matsFor(c.id).length + (matsFor(c.id).length === 1 ? " material" : " materials") + "</button>" : "") +
              "</span>" +
            '<span class="wc-btns">' +
              '<button type="button" class="mini-btn" data-c="up" data-id="' + esc(c.id) + '" title="Move up"' + (i ? "" : " disabled") + ">↑</button>" +
              '<button type="button" class="mini-btn" data-c="down" data-id="' + esc(c.id) + '" title="Move down"' + (i < cs.length - 1 ? "" : " disabled") + ">↓</button>" +
              '<button type="button" class="mini-btn danger" data-c="del" data-id="' + esc(c.id) + '" title="Delete this chapter">Delete</button>' +
              '<button type="button" class="pill" data-c="edit" data-id="' + esc(c.id) + '">Write</button></span></header>' +
          '<div class="wc-text" data-c="edit" data-id="' + esc(c.id) + '">' + (c.blocks.length ? c.blocks.map(paraHTML).join("") : '<p class="empty">Empty — click to write.</p>') + "</div></article>" +
          insertHere(c.id, i < cs.length - 1 ? "Insert a chapter between No. " + (i + 1) + " and No. " + (i + 2) : "Add a chapter at the end") + goneBar(c.id);
      }).join("") + "</div>" :
      '<div class="wr-empty"><p>Write the article one chapter at a time — one topic each, in any order; you can move them later.</p><p class="j-hint">You can also drop .docx, .pdf, .md or .txt files here: each becomes a chapter.</p></div>');
    wireDrop(body, function (files) { addFiles(files); });
    clearTimeout(W.timers.labels); W.timers.labels = setTimeout(refreshLabels, 600);
    body.onchange = function (e) {
      if (e.target.matches("input[type=file][data-c=file]")) { addFiles(e.target.files); e.target.value = ""; }
    };

    body.onclick = function (e) {
      var b = e.target.closest("[data-c]"); if (!b || b.tagName === "INPUT") return;
      var k = b.getAttribute("data-c"), id = b.getAttribute("data-id");
      if (k !== "ungone" && k !== "del") W.gone = null;
      if (k === "copyall") { copyAll(); return; }
      if (k === "mats") { matSheet(); return; }
      if (k === "openmats") { W.openMats = true; writeChapter(id); return; }
      if (k === "del") {
        // no browser pop-up (some browsers silently block them): it goes at once, a line stays in its place
        // with Undo, and the page does not move
        var art = b.closest(".wc-ch"), y = art ? art.getBoundingClientRect().top : 0;
        if (!deleteChapter(id)) return;
        var bar = $(".wc-gone");
        if (bar) { window.scrollBy(0, bar.getBoundingClientRect().top - y); var bt = bar.getBoundingClientRect().top; if (bt < 60) window.scrollBy(0, bt - 60); }
        return;
      }
      if (k === "ungone") {
        var gid = W.gone && W.gone.id, y2 = b.closest(".wc-gone").getBoundingClientRect().top;
        W.gone = null; if (W.history.length) undo();
        var back = gid && document.getElementById("ch-" + gid); if (back) window.scrollBy(0, back.getBoundingClientRect().top - y2);
        return;
      }
      if (k === "goto") { e.preventDefault(); var el = document.getElementById("ch-" + id); if (el) el.scrollIntoView({ behavior: "smooth", block: "start" }); }
      if (k === "new") { remember(); var h = addChapter("", []); save(); writeChapter(h.id); }
      if (k === "insert") { remember(); var after = b.getAttribute("data-after"), h2 = addChapter("", [], after ? { after: after } : { first: true }); save(); writeChapter(h2.id); }
      if (k === "up" || k === "down") { remember(); moveChapter(id, k === "up" ? -1 : 1); save(); render(); var el2 = document.getElementById("ch-" + id); if (el2) el2.scrollIntoView({ block: "center" }); }
      if (k === "edit") { if (String(window.getSelection() || "").length > 1) return; writeChapter(id, b.classList.contains("wc-text") ? spotAt(e) : null); }   // selecting text to copy doesn't open it
    };
  }
  // every chapter's text, one after another — no numbers, titles or dates; italics stay italics where pasted as formatted text
  function copyAll() {
    var paras = [];
    chapters().forEach(function (c) { c.blocks.forEach(function (b) { var t = b.text.replace(/^#+\s*/, "").trim(); if (t) paras.push(t); }); });
    var plain = paras.map(function (t) { return t.replace(/\*([^*\n]+)\*/g, "$1"); }).join("\n\n");
    var html = paras.map(function (t) { return "<p>" + richHTML(t) + "</p>"; }).join("");
    var done = function () { toast("All " + chapters().length + " chapters copied — " + fmtN(A().count(plain).total) + " 字."); };
    var fallback = function () { navigator.clipboard.writeText(plain).then(done, function () { window.prompt("Copy the text", plain); }); };
    try {
      if (window.ClipboardItem && navigator.clipboard.write) navigator.clipboard.write([new ClipboardItem({ "text/plain": new Blob([plain], { type: "text/plain" }), "text/html": new Blob([html], { type: "text/html" }) })]).then(done, fallback);
      else fallback();
    } catch (e) { fallback(); }
  }
  // a second click within a few seconds confirms (instead of a browser pop-up, which some browsers block)
  function twice(b, label) {
    if (b.dataset.armed) { clearTimeout(+b.dataset.armed); delete b.dataset.armed; return true; }
    var old = b.textContent; b.textContent = label; b.classList.add("armed");
    b.dataset.armed = setTimeout(function () { delete b.dataset.armed; b.textContent = old; b.classList.remove("armed"); }, 4000);
    return false;
  }
  // each file becomes a chapter named after it
  function addFiles(files) {
    files = Array.prototype.slice.call(files || []); if (!files.length) return;
    setStatus("Reading " + files.length + (files.length === 1 ? " file…" : " files…"));
    files.reduce(function (pr, f) {
      return pr.then(function (n) {
        return readFile(f).then(function (t) {
          var ps = splitPasted(t); if (!ps.length) return n;
          if (!n) remember();
          addChapter(f.name.replace(/\.[^.]+$/, ""), ps); return n + 1;
        }, function (er) { toast(er.message); return n; });
      });
    }, Promise.resolve(0)).then(function (n) { if (n) { save(); render(); toast(n + (n === 1 ? " chapter added." : " chapters added.")); } else setStatus(""); });
  }

  /* ---------- writing one chapter: a quiet full page, saved as you type ---------- */
  function bodyHTML(c) {
    return c.blocks.map(function (b) {
      if (isHead(b.text)) return '<h3 data-id="' + b.id + '">' + richHTML(b.text.replace(/^#+\s*/, "")) + "</h3>";
      return '<p data-id="' + b.id + '">' + richHTML(b.text) + "</p>";
    }).join("");
  }
  function writeChapter(id, spot) {
    var c = chapterById(id); if (!c) return;
    closeWriter(true);
    var p = W.paper, cs = chapters(), idx = cs.findIndex(function (x) { return x.id === id; });
    var w = document.createElement("div");
    w.className = "ed-write wc-write"; w._ch = id; w._base = snapshot(c); w._order = c.blocks.map(function (b) { return b.id; }); w._del = null;
    w.innerHTML =
      '<header class="ew-bar"><button type="button" class="pill" data-x="close">← ' + esc(cut1(p.title, 28)) + "</button>" +
        '<span class="ew-where">No. ' + (idx + 1) + " of " + cs.length + "</span>" +
        '<button type="button" class="mini-btn" data-x="prev"' + (idx ? "" : " disabled") + ">← Previous</button>" +
        '<button type="button" class="mini-btn" data-x="next"' + (idx < cs.length - 1 ? "" : " disabled") + ">Next →</button>" +
        '<span class="ew-status" aria-live="polite">' + esc(W.status) + "</span>" +
        '<button type="button" class="pill" data-x="mats" title="Your materials: findings and details to add, written for their place">Materials</button>' +
        '<button type="button" class="pill" data-x="gemini" title="Select a passage first to send just that; otherwise the whole chapter with its ticked materials">Send to Gemini</button>' +
        '<button type="button" class="pill danger" data-x="del">Delete</button></header>' +
      '<div class="ew-tools" role="toolbar">' +
        '<button type="button" data-cmd="italic" title="Italic — titles of works (⌘I)"><i>I</i></button>' +
        '<button type="button" data-cmd="h" title="Subheading inside the chapter">H</button>' +
        '<span class="ew-hint">Paste anything anywhere. Shift+Enter keeps lines of a poem together.</span>' +
        '<span class="ew-count"></span></div>' +
      '<div class="wc-split"><div class="ew-page">' +
        '<div class="ew-meta"><input class="ew-date" type="datetime-local" value="' + esc(c.head.date || "") + '"></div>' +
        '<input class="ew-title" placeholder="Chapter title 章节名 (optional)" value="' + esc(chapTitle(c.head)) + '">' +
        '<div class="ew-body" contenteditable="true" spellcheck="true" data-placeholder="开始写… Start writing, or paste."></div></div>' +
        '<aside class="wc-side" hidden></aside></div>';
    document.body.appendChild(w);
    document.documentElement.classList.add("lb-open");
    W.writer = w;
    var body = $(".ew-body", w);
    try { document.execCommand("defaultParagraphSeparator", false, "p"); } catch (e) {}
    body.innerHTML = bodyHTML(c);
    var count = function () { $(".ew-count", w).textContent = fmtN(A().count(body.innerText).total) + " 字"; };
    var timer;
    var changed = function () { count(); clearTimeout(timer); setStatus("Typing…"); timer = setTimeout(function () { readChapter(w); }, 700); };
    w._flush = function () { clearTimeout(timer); readChapter(w); };
    body.addEventListener("input", changed);
    $(".ew-title", w).addEventListener("input", changed);
    $(".ew-date", w).addEventListener("change", changed);
    count();
    $(".ew-tools", w).addEventListener("click", function (ev) {
      var b = ev.target.closest("[data-cmd]"); if (!b) return;
      body.focus();
      if (b.getAttribute("data-cmd") === "italic") document.execCommand("italic");
      else document.execCommand("formatBlock", false, /^h/i.test(document.queryCommandValue("formatBlock")) ? "p" : "h3");
      changed();
    });
    // pasted text comes in as plain paragraphs; a passage (not just a few words) is remembered as new, for Gemini
    body.addEventListener("paste", function (ev) {
      var t = ev.clipboardData && ev.clipboardData.getData("text/plain"); if (t == null) return;
      ev.preventDefault();
      var ps = splitPasted(t);
      if (!ps.length) return;
      // a few words, or one passage dropped into the middle of a sentence, go into that sentence
      var at = caretPlace(body);
      if (ps.length === 1 && ps[0].indexOf("\n") < 0 && (A().count(ps[0]).total < 30 || at === "middle")) document.execCommand("insertText", false, ps[0]);
      else insertParas(body, ps);
      changed();
    });
    body.addEventListener("dragover", function (e) { if (e.dataTransfer && Array.prototype.indexOf.call(e.dataTransfer.types || [], "Files") > -1) e.preventDefault(); });
    body.addEventListener("drop", function (e) {
      if (!e.dataTransfer || !e.dataTransfer.files.length) return;
      e.preventDefault();
      readFiles(e.dataTransfer.files).then(function (t) {
        var ps = splitPasted(t); if (!ps.length) return;
        body.insertAdjacentHTML("beforeend", ps.map(function (x) { return '<p data-new="1">' + richHTML(x) + "</p>"; }).join(""));
        changed();
      });
    });
    w.addEventListener("click", function (ev) {
      var b = ev.target.closest("[data-x]"); if (!b) return;
      var k = b.getAttribute("data-x");
      if (k === "close") closeWriter();
      if (k === "prev" || k === "next") { readChapter(w); var cs2 = chapters(), i2 = cs2.findIndex(function (x) { return x.id === w._ch; }) + (k === "prev" ? -1 : 1); if (cs2[i2]) writeChapter(cs2[i2].id); }
      if (k === "gemini") {
        readChapter(w); var cg = chapterById(w._ch); if (!cg) return;
        var sel = (w._sel || "").trim(), allM = matsFor(w._ch), tk = allM.filter(function (m) { return m.pick !== false; }), picked = tk.length ? tk : allM;
        if (sel) copyPrompt(selPrompt(cg, sel, W.paper.gemReq), "The marked passage is copied with its context. Paste it into Gemini, then paste its text in place of the passage.");
        else if (picked.length) copyPrompt(sendPrompt(cg, picked, W.paper.gemReq), "Copied with your requirement. Paste it into Gemini, then paste its text into the chapter.");
        else copyPrompt(writePrompt(cg, W.paper.gemReq, true), "The chapter is copied. Paste it into Gemini; bring back what you want to keep.");
      }
      if (k === "mats") { readChapter(w); var sd = $(".wc-side", w); if (sd.hidden) matPanel(w); else { sd.hidden = true; w.classList.remove("with-side"); } }
      if (k === "del") { readChapter(w); deleteChapter(w._ch); closeWriter(); }
    });
    var onSel = function () {
      if (!document.body.contains(w)) { document.removeEventListener("selectionchange", onSel); return; }
      var sl = window.getSelection(), inBody = sl.rangeCount && body.contains(sl.anchorNode);
      if (!inBody) return;
      w._sel = sl.isCollapsed ? "" : String(sl);
      var gb = $("[data-x=gemini]", w); if (gb) { var on = !!w._sel.trim(); gb.classList.toggle("solid", on); gb.title = on ? "Sends the selected passage, with its context" : "Sends this chapter's materials (or the chapter)"; }
    };
    document.addEventListener("selectionchange", onSel);
    w.addEventListener("keydown", function (k) {
      if ((k.metaKey || k.ctrlKey) && k.key === "s") { k.preventDefault(); readChapter(w); saveNow(); }
      if (k.key === "Escape" && !$(".wr-pop")) closeWriter();
    });
    (chapTitle(c.head) || c.blocks.length ? body : $(".ew-title", w)).focus({ preventScroll: true });
    if (c.blocks.length) placeCaret(w, spot);
    if (window.innerWidth >= 900 || W.openMats) matPanel(w); else updateMatBtn(w);
    W.openMats = false;
  }
  // where the cursor is in its paragraph: "start", "middle", "end" or "" (outside / empty paragraph)
  function caretPlace(body) {
    var sel = window.getSelection(); if (!sel.rangeCount) return "";
    var r = sel.getRangeAt(0), n = r.startContainer, cur = (n.nodeType === 1 ? n : n.parentElement).closest(".ew-body > *");
    if (!cur || !body.contains(cur) || !cur.textContent.trim()) return "";
    var before = document.createRange(); before.selectNodeContents(cur); before.setEnd(r.startContainer, r.startOffset);
    var after = document.createRange(); after.selectNodeContents(cur); after.setStart(r.endContainer, r.endOffset);
    var b = before.toString().trim(), a = after.toString().trim();
    return !b ? "start" : !a ? "end" : "middle";
  }
  // pasted passages become paragraphs of their own, between paragraphs (a paragraph is split where the cursor is)
  function insertParas(body, ps) {
    var sel = window.getSelection(), r = sel.rangeCount ? sel.getRangeAt(0) : null;
    var nodes = ps.map(function (x) { var el = document.createElement("p"); el.setAttribute("data-new", "1"); el.innerHTML = richHTML(x); return el; });
    var cur = r && body.contains(r.startContainer) ? (r.startContainer.nodeType === 1 ? r.startContainer : r.startContainer.parentElement).closest(".ew-body > *") : null;
    if (r && !r.collapsed && cur) r.deleteContents();
    if (!cur) nodes.forEach(function (el) { body.appendChild(el); });
    else {
      var tailR = document.createRange(); tailR.setStart(r.startContainer, r.startOffset); tailR.setEnd(cur, cur.childNodes.length);
      var tail = document.createElement(cur.nodeName === "H3" ? "h3" : "p"); tail.appendChild(tailR.extractContents());
      var ref = cur.nextSibling;
      nodes.forEach(function (el) { body.insertBefore(el, ref); });
      if (tail.textContent.trim()) {
        body.insertBefore(tail, ref);
        if (!cur.textContent.trim()) { if (cur.getAttribute("data-id")) tail.setAttribute("data-id", cur.getAttribute("data-id")); tail.className = cur.className; cur.remove(); }
      } else if (!cur.textContent.trim()) cur.remove();
    }
    var last = nodes[nodes.length - 1], rr = document.createRange(); rr.selectNodeContents(last); rr.collapse(false); sel.removeAllRanges(); sel.addRange(rr);
  }
  // the cursor goes where you clicked in the chapter (or at its end), and that place is shown
  function placeCaret(w, spot) {
    var body = $(".ew-body", w), sel = window.getSelection(), r = document.createRange();
    var el = spot && spot.b ? body.querySelector('[data-id="' + spot.b + '"]') : null;
    if (!el) { r.selectNodeContents(body); r.collapse(false); sel.removeAllRanges(); sel.addRange(r); return; }
    var left = spot.off || 0, walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT), n, done = false;
    while ((n = walker.nextNode())) { if (left <= n.nodeValue.length) { r.setStart(n, left); done = true; break; } left -= n.nodeValue.length; }
    if (!done) { r.selectNodeContents(el); r.collapse(false); } else r.collapse(true);
    sel.removeAllRanges(); sel.addRange(r);
    // the paragraph stays at the same height on the screen as where you clicked it
    var page = $(".ew-page", w), y = spot.y != null ? spot.y : page.getBoundingClientRect().top + 120;
    page.scrollTop += el.getBoundingClientRect().top - y;
  }
  function closeWriter(quiet) {
    var w = W.writer; if (!w) return;
    if (w._flush) w._flush();
    w._dead = true;
    saveNow();
    var id = w._ch, ec = chapterById(id);
    if (ec && !ec.blocks.length && !chapTitle(ec.head)) { removeChapter(id); save(); }
    w.remove(); W.writer = null;
    if (!$(".ed-sheet")) document.documentElement.classList.remove("lb-open");
    if (quiet) return;
    if (W.step === 1) { render(); var el = document.getElementById("ch-" + id) || $(".wc-gone"); if (el) el.scrollIntoView({ block: el.id ? "start" : "center" }); }
  }
  // one passage, as typed: italics → *…*, line breaks kept
  function readLines(el) {
    var out = "";
    (function walk(n) {
      Array.prototype.forEach.call(n.childNodes, function (c) {
        if (c.nodeType === 3) out += c.nodeValue;
        else if (/^(I|EM)$/.test(c.nodeName)) out += "*" + c.textContent + "*";
        else if (c.nodeName === "BR") out += "\n";
        else if (/^(P|DIV|LI|H\d|BLOCKQUOTE)$/.test(c.nodeName)) { out += "\n"; walk(c); out += "\n"; }
        else walk(c);
      });
    })(el);
    return out.replace(/ /g, " ").replace(/\*\*/g, "").split("\n").map(function (l) { return l.replace(/[ \t]+/g, " ").trim(); }).join("\n").replace(/\n{2,}/g, "\n").trim();
  }
  function readChapter(w) {
    if (w._dead) return;   // a page already replaced must not write its old text back
    var p = W.paper, id = w._ch, c = chapterById(id); if (!c) return;
    var body = $(".ew-body", w), by = {}, seen = {}, out = [], changed = false;
    c.blocks.forEach(function (b) { by[b.id] = b; });
    // loose text typed straight into the page becomes a paragraph (the cursor stays where it was)
    Array.prototype.slice.call(body.childNodes).forEach(function (n) {
      if (n.nodeType !== 3 || !n.nodeValue.trim()) return;
      var sel = window.getSelection(), inside = sel.anchorNode === n, off = sel.anchorOffset;
      var pe = document.createElement("p"); body.insertBefore(pe, n); pe.appendChild(n);
      if (inside) { var r = document.createRange(); r.setStart(n, Math.min(off, n.length)); r.collapse(true); sel.removeAllRanges(); sel.addRange(r); }
    });
    Array.prototype.forEach.call(body.children, function (n) {
      var t = readLines(n); if (!t) return;
      if (/^H\d$/.test(n.nodeName)) t = "### " + t.replace(/\n/g, " ");
      var bid = n.getAttribute("data-id");
      if (!bid || seen[bid]) { bid = uid(); n.setAttribute("data-id", bid); }
      seen[bid] = 1;
      var old = by[bid];
      if (old) { if (old.text !== t) { old.text = t; old.by = "me"; changed = true; } out.push(old); return; }
      var nb = { id: bid, text: t, by: "me", src: [] };
      if (n.hasAttribute("data-new")) { nb.by = "paste"; nb.added = Date.now(); n.removeAttribute("data-new"); }
      out.push(nb); changed = true;
    });
    // a paragraph that disappeared and whose words are not elsewhere in the chapter is kept aside
    c.blocks.forEach(function (b) {
      if (seen[b.id]) return;
      changed = true;
      var key = b.text.replace(/\s/g, "");
      if (key.length > 12 && !out.some(function (x) { return x.text.replace(/\s/g, "").indexOf(key) > -1; })) p.aside.push({ text: b.text, at: Date.now(), why: "deleted" });
    });
    if (!changed && out.some(function (b, i) { return c.blocks[i] !== b; })) changed = true;
    var tv = $(".ew-title", w).value, dv = $(".ew-date", w).value;
    if (chapTitle(c.head) !== tv.trim()) { setTitle(c.head, tv); changed = true; }
    if ((c.head.date || "") !== dv && dv) { c.head.date = dv; changed = true; }
    if (changed) {
      var moved = trackDeleted(w, out);
      putChapter(id, out); save();
      if (moved) { var sd = $(".wc-side", w); if (sd && !sd.hidden) matPanel(w); else updateMatBtn(w); }
    } else setStatus(W.status === "Typing…" ? "✓ Saved" : W.status);
    var st = $(".ew-status", w); if (st) st.textContent = W.status;
  }

  /* ---------- Copy for Gemini: the chapter with the request to write the new material in ---------- */
  // what must survive a rewrite: years and numbers, words in other languages, titles of works
  function writePrompt(c, extra, plain) {
    var cs = chapters(), no = cs.indexOf(c) + 1, total = 0;
    var others = cs.map(function (o, i) {
      if (o === c) return "";
      var t = o.blocks.map(function (b) { return b.text; }).join("\n"); total += t.length;
      return "No. " + (i + 1) + (chapTitle(o.head) ? " 《" + chapTitle(o.head) + "》" : "") + "\n" + t;
    }).filter(Boolean);
    if (total > 60000) others = cs.filter(function (o) { return o !== c; }).map(function (o) { return "No. " + (cs.indexOf(o) + 1) + (chapTitle(o.head) ? " 《" + chapTitle(o.head) + "》" : "") + "\n" + o.blocks.map(function (b) { return cut1(b.text, 120); }).join("\n"); });
    var hasNew = c.blocks.some(function (b) { return b.added; });
    return context() +
      "\nShe writes this article chapter by chapter, one topic per chapter. " + (hasNew ? "She has just pasted new material into the CURRENT chapter (marked [NEW]): new findings, sources, quotations she wants to keep, notes. It does not fit yet." : "The CURRENT chapter was written in pieces and does not read as one yet.") + "\n" +
      "Write the CURRENT chapter again as one finished piece of her article" + (hasNew ? ", with the new material worked in" : "") + ":\n" +
      "- Put every piece where it belongs in the line of the argument (how his life shows in the choices he made in the novel), and write the transitions so nothing clashes.\n" +
      "- Frame each quotation: who wrote it, in what work, when, and what exactly it shows. Copy quotations exactly, in their original language, with their line breaks.\n" +
      "- Explain, briefly and clearly inside the sentence, any name, term, institution or event a reader without background needs.\n" +
      "- Explain mechanisms (the law, institution, religion, economy behind a fact), not one phenomenon by another.\n" +
      "- Keep EVERY fact, name, date, number, quotation, citation, example and image from all paragraphs, old and new. Do not summarise and do not shorten: the result is at least as long as her text. Where two paragraphs say the same thing, merge them into one that keeps the details of both.\n" +
      "- Keep her wording wherever it already works; change only what is needed for the chapter to read as one.\n" +
      "- Speculation stays marked as speculation. Never add facts, sources or quotations that are not in the material.\n" +
      "- A note she wrote to herself or to an AI (an instruction, a to-do, a question) is not part of the article: leave it out of the text and list it under notes.\n" +
      "- Same language as her text (Chinese). Literary analysis, not history. Well-built, flowing sentences with high information density; no stock phrases.\n" +
      (extra ? "- Her instruction for this chapter: " + extra + "\n" : "") +
      (plain ? "Answer with the chapter only: paragraphs separated by a blank line (lines of a poem on their own lines inside the paragraph). Then, if there are notes, a line '---NOTES---' and the notes.\n"
             : 'Answer JSON only: {"paragraphs": ["paragraph", "…"], "notes": ["…"]} (inside a paragraph, \\n keeps lines of a poem apart).\n') +
      (others.length ? "\nThe other chapters, for context only (do not repeat what they already say; keep dates and names consistent with them):\n\n" + others.join("\n\n") + "\n" : "") +
      "\nCURRENT — No. " + no + (chapTitle(c.head) ? " 《" + chapTitle(c.head) + "》" : "") + ":\n" +
      c.blocks.map(function (b, i) { return "[" + (i + 1) + "]" + (b.added ? " [NEW]" : "") + " " + b.text; }).join("\n\n");
  }
  /* ================= materials: beside the chapter, everything not (yet) in the text =================
     - what you paste into the Materials column: findings, details, quotations, background;
     - what you delete from the chapter: any word or more (not a single character) is gathered here by itself,
       with where it was, because you deleted it to have it rewritten so it connects — not because it is bad.
     Nothing is rewritten on this site: tick what you want, and one click copies it with your requirement and
     its context for Gemini, and opens Gemini. You paste Gemini's text back into the chapter yourself. */
  var SEND_RULES =
    "She is writing this article chapter by chapter. Below: the chapter she is working on, the end of the chapter before it, and pieces of MATERIAL for this chapter.\n" +
    "Some pieces are new findings, details, quotations or background she wants in. Others she DELETED from the text — not because they are bad, but because they must be rewritten so they connect with what comes before them: the end of the previous chapter, or the paragraphs above them in this chapter. For a deleted piece you are told where it was.\n" +
    "Write the material into the chapter:\n" +
    "- Each piece goes where it belongs (a deleted piece near where it was). It continues from the text just before it and leads into the text after it, so the chapter reads as one; the same voice, the same images, the same facts as the text around it.\n" +
    "- Keep every fact, name, date and quotation of the material (quotations exactly, in their original language, with their line breaks). Explain briefly whatever a reader needs. Never invent anything; speculation stays marked as speculation.\n" +
    "- Vivid and concrete, dense, no padding, no stock phrases. Same language as the article (Chinese). Literary analysis, not history.\n" +
    "Answer with the passages ready to paste, each under a line saying where it goes: “After the paragraph that begins «…»”. If a passage replaces a paragraph of the chapter, say “Replaces the paragraph that begins «…»”.";
  var SEL_RULES =
    "She is writing this article chapter by chapter. In the chapter below she has marked a passage with ⟦ ⟧. Write that passage again so it connects with what comes before it (the paragraphs above it, and the end of the previous chapter if it is near the start) and leads into what follows; the same voice, images and facts as the text around it. Keep every fact, name, date and quotation (exactly, in the original language). Never invent anything; speculation stays marked as speculation. Vivid, concrete, dense, no stock phrases. Same language (Chinese). Literary analysis, not history.\n" +
    "Answer with the new passage only, ready to paste in place of the marked one.";
  function mats(p) { p = p || W.paper; return (p.materials = p.materials || []); }
  function isOpen(m) { return m.state !== "done" && m.state !== "aside" && m.state !== "used"; }
  function matsFor(id) { return mats().filter(function (m) { return m.ch === id && isOpen(m); }); }
  // which chapter a pasted piece belongs beside, by its words (you can change it)
  function placeByWords(text) {
    var cs = chapters(); if (!cs.length) return null;
    var docs = cs.map(chapText).concat([text]), vs = A().weigh(docs.map(function (t) { return A().terms(t); })), mv = vs.pop(), best = 0, bs = -1;
    vs.forEach(function (v, i) { var s = A().cosine(mv, v); if (s > bs) { bs = s; best = i; } });
    return cs[best].id;
  }
  function addMats(text, ch) {
    var t = String(text || "").replace(/\r\n?/g, "\n").trim(); if (!t) return;
    mats().push({ id: "m" + uid().slice(1), kind: "added", text: t, at: Date.now(), state: "open", ch: ch || placeByWords(t), pick: true });
    save();
  }
  /* ---------- what you delete is kept ---------- */
  function normT(t) { return String(t).replace(/\s+/g, ""); }
  // the stretches of a that are missing from b (a few characters kept between two deletions count as deleted too)
  function removedParts(a, b) {
    var s = 0; while (s < a.length && s < b.length && a[s] === b[s]) s++;
    var e = 0; while (e < a.length - s && e < b.length - s && a[a.length - 1 - e] === b[b.length - 1 - e]) e++;
    var x = a.slice(s, a.length - e), y = b.slice(s, b.length - e);
    if (!x) return [];
    if (!y) return [x];
    if (x.length * y.length > 4e6) return [x];   // a very big change: the whole changed stretch
    var n = x.length, m = y.length, dp = [], i, j;
    for (i = 0; i <= n; i++) dp.push(new Uint16Array(m + 1));
    for (i = n - 1; i >= 0; i--) for (j = m - 1; j >= 0; j--) dp[i][j] = x[i] === y[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    var runs = [], cur = null, gap = "";
    i = 0; j = 0;
    while (i < n) {
      if (j < m && x[i] === y[j]) { if (cur !== null) gap += x[i]; i++; j++; if (gap.length > 2) { runs.push(cur); cur = null; gap = ""; } }
      else if (j < m && dp[i][j + 1] >= dp[i + 1][j]) j++;
      else { cur = (cur === null ? "" : cur + gap) + x[i]; gap = ""; i++; }
    }
    if (cur !== null) runs.push(cur);
    return runs.map(function (r) { return r.trim(); }).filter(Boolean);
  }
  // compares the chapter with how it was when you opened it; the session's deletions live in one item, kept up to date.
  // Paragraphs are matched by their text, not by the page's markers (the browser sometimes moves those when you delete).
  function bigrams(t) { t = normT(t); var o = {}; for (var i = 0; i < t.length - 1; i++) o[t.substr(i, 2)] = 1; return o; }
  function overlap(a, b) { var n = 0, m = 0; for (var k in a) { m++; if (b[k]) n++; } return m ? n / m : 0; }
  function trackDeleted(w, cur) {
    var base = w._base; if (!base) return false;
    var p = W.paper, all = normT(cur.map(function (b) { return b.text; }).join("")), nowSet = {}, baseSet = {};
    cur.forEach(function (b) { nowSet[normT(b.text)] = 1; });
    w._order.forEach(function (id) { if (base[id]) baseSet[normT(base[id])] = 1; });
    var changed = cur.filter(function (b) { return !baseSet[normT(b.text)]; }), cg = changed.map(function (b) { return bigrams(b.text); });
    var pieces = [];
    w._order.forEach(function (id, k) {
      var was = base[id]; if (!was || nowSet[normT(was)]) return;   // still there as it was
      var bg = bigrams(was), best = -1, bs = 0;
      changed.forEach(function (b, i) { var sc = overlap(bg, cg[i]) + (b.id === id ? 0.05 : 0); if (sc > bs) { bs = sc; best = i; } });
      if (best > -1 && bs >= 0.5) removedParts(was, changed[best].text).forEach(function (t) { pieces.push({ text: t, inside: changed[best].id, ctx: cut1(was, 400) }); });
      else pieces.push({ text: was, after: k ? w._order[k - 1] : null, whole: true });
    });
    // not a single character; and not text you only moved elsewhere in the chapter
    pieces = pieces.filter(function (x) { return A().count(x.text).total >= 2 && all.indexOf(normT(x.text)) < 0; });
    var item = w._del && mats().filter(function (m) { return m.id === w._del; })[0];
    if (!pieces.length) { if (item) { p.materials = mats().filter(function (m) { return m !== item; }); w._del = null; return true; } return false; }
    if (!item) { item = { id: "m" + uid().slice(1), kind: "deleted", at: Date.now(), state: "open", ch: w._ch, pick: true }; mats().push(item); w._del = item.id; }
    var nt = pieces.map(function (x) { return x.text; }).join("\n\n");
    if (item.text === nt) return false;
    item.pieces = pieces; item.text = nt; item.at = Date.now();
    return true;
  }
  /* ---------- to Gemini, in one click ---------- */
  function prevChapterEnd(c) {
    var cs = chapters(), i = cs.findIndex(function (x) { return x.id === c.id; }), pc = i > 0 ? cs[i - 1] : null;
    if (!pc || !pc.blocks.length) return "";
    var t = pc.blocks.slice(-2).map(function (b) { return b.text; }).join("\n\n");
    return "The end of the chapter before it (No. " + i + "):\n…" + t.slice(-1500) + "\n\n";
  }
  function whereWas(x, c) {
    var bl = function (id) { return c.blocks.filter(function (b) { return b.id === id; })[0]; };
    if (x.inside) { var b = bl(x.inside); return b ? "deleted from inside the paragraph that now reads: «" + cut1(b.text, 160) + "»" + (x.ctx ? " (before, it read: «" + x.ctx + "»)" : "") : "deleted from a paragraph of this chapter"; }
    if (x.after) { var a = bl(x.after), k = a ? c.blocks.indexOf(a) : -1, nx = k > -1 ? c.blocks[k + 1] : null; return a ? "a paragraph deleted after «…" + a.text.slice(-80) + "»" + (nx ? " and before «" + nx.text.slice(0, 60) + "…»" : " (at the end of the chapter)") : "a paragraph deleted from this chapter"; }
    return "a paragraph deleted from the start of the chapter" + (c.blocks[0] ? ", before «" + c.blocks[0].text.slice(0, 60) + "…»" : "");
  }
  function sendPrompt(c, items, extra) {
    var cs = chapters(), no = cs.findIndex(function (x) { return x.id === c.id; }) + 1, k = 0;
    var list = items.map(function (m) {
      if (m.kind === "deleted") return (m.pieces || [{ text: m.text }]).map(function (x) { k++; return "(" + k + ") DELETED — " + whereWas(x, c) + ":\n" + x.text; }).join("\n\n");
      k++; return "(" + k + ") NEW MATERIAL:\n" + m.text;
    }).join("\n\n");
    return context() + "\n" + SEND_RULES + (extra ? "\nHer requirement: " + extra : "") + "\n\n" + prevChapterEnd(c) +
      "The chapter she is working on (No. " + no + (chapTitle(c.head) ? " 《" + chapTitle(c.head) + "》" : "") + "):\n" + c.blocks.map(function (b) { return b.text; }).join("\n\n") +
      "\n\nThe material:\n\n" + list;
  }
  function selPrompt(c, sel, extra) {
    var t = c.blocks.map(function (b) { return b.text; }).join("\n\n"), at = t.indexOf(sel);
    var marked = at > -1 ? t.slice(0, at) + "⟦" + sel + "⟧" + t.slice(at + sel.length) : t + "\n\n⟦" + sel + "⟧";
    return context() + "\n" + SEL_RULES + (extra ? "\nHer requirement: " + extra : "") + "\n\n" + prevChapterEnd(c) + "The chapter:\n" + marked;
  }
  /* ---------- the column beside the chapter ---------- */
  function matItemHTML(m, c) {
    var label = m.kind === "deleted" ? "Deleted " + (m.pieces ? "(" + m.pieces.length + (m.pieces.length === 1 ? " piece" : " pieces") + ")" : "") + " · " + new Date(m.at).toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" }) : "Added · " + fmtDate(m.at);
    var cs = chapters(), opts = cs.map(function (x, i) { return '<option value="' + esc(x.id) + '"' + (x.id === m.ch ? " selected" : "") + ">No. " + (i + 1) + " " + esc(cut1(chapName(x), 12)) + "</option>"; }).join("");
    return '<div class="wm-card' + (m.kind === "deleted" ? " del" : "") + '" data-m="' + esc(m.id) + '">' +
      '<label class="wm-top"><input type="checkbox" data-y="pick"' + (m.pick !== false ? " checked" : "") + "> " + esc(label) + "</label>" +
      '<div class="wm-draft">' + (m.kind === "deleted" && m.pieces ? m.pieces.map(function (x) { return "<p>" + richHTML(x.text) + "</p>"; }).join("") : splitMarkdown(m.text).map(function (t) { return "<p>" + richHTML(t) + "</p>"; }).join("")) + "</div>" +
      '<p class="wm-btns"><button type="button" class="mini-btn" data-y="copy">Copy</button><button type="button" class="mini-btn" data-y="done" title="It is in the text now: hide it">✓ Done</button>' +
        '<select class="wm-move" data-y="move" title="Belongs beside another chapter">' + opts + '</select><button type="button" class="mini-btn danger" data-y="drop">Delete</button></p></div>';
  }
  function matPanel(w) {
    var side = $(".wc-side", w), id = w._ch, c = chapterById(id); if (!side || !c) return;
    var old = $(".wm-paste", side), keepText = old ? old.value : "", hadFocus = old && document.activeElement === old, st = side.scrollTop;
    var here = matsFor(id), picked = here.filter(function (m) { return m.pick !== false; }), done = mats().filter(function (m) { return m.ch === id && (m.state === "done" || m.state === "used"); });
    var others = mats().filter(function (m) { return m.ch !== id && isOpen(m); }).length;
    side.hidden = false; w.classList.add("with-side");
    side.innerHTML = '<div class="wc-side-head"><b>Materials</b><button type="button" class="ed-x" data-y="hide" aria-label="Close">×</button></div>' +
      '<textarea class="ed-input wm-paste" rows="3" placeholder="Paste new material here — 新发现、细节、引文。It stays here, not in the text."></textarea>' +
      '<p class="wm-btns"><button type="button" class="pill" data-y="add">Add</button><span class="j-hint">What you delete from the chapter (a word or more) comes here by itself.</span></p>' +
      '<div class="wm-send">' +
        '<textarea class="ed-input wm-req" rows="2" placeholder="Your requirement for Gemini (optional) — 例如：衔接上一章的结尾；开头用画面">' + esc(W.paper.gemReq || "") + "</textarea>" +
        '<p class="wm-btns"><button type="button" class="pill solid" data-y="send">Send to Gemini' + (here.length ? " (" + (picked.length || here.length) + ")" : "") + "</button>" +
        (here.length ? '<button type="button" class="mini-btn" data-y="copyall">Copy ' + (picked.length && picked.length < here.length ? "ticked" : "all") + "</button>" +
          '<button type="button" class="mini-btn" data-y="donepicked">✓ ' + (picked.length && picked.length < here.length ? "Ticked" : "All") + " done</button>" : "") + "</p>" +
        '<p class="j-hint">' + (here.length ? "Copies everything here (or only what is ticked) — what you deleted, with where it was, and what you added — with the chapter, the end of the chapter before and your requirement, and opens Gemini." : "Nothing here yet, so it sends the whole chapter.") + " Paste Gemini's text back into the chapter.</p></div>" +
      (here.length ? here.map(function (m) { return matItemHTML(m, c); }).join("") : '<p class="empty">Nothing here yet.</p>') +
      (done.length ? '<details class="wm-aside"><summary>Done (' + done.length + ")</summary>" + done.map(function (m) { return '<div class="wm-card quiet" data-m="' + esc(m.id) + '"><div class="wm-draft orig"><p>' + richHTML(cut1(m.text, 240)) + '</p></div><p class="wm-btns"><button type="button" class="mini-btn" data-y="back">Bring back</button></p></div>'; }).join("") + "</details>" : "") +
      (others ? '<p><button type="button" class="mini-btn" data-y="all">' + others + " more beside other chapters →</button></p>" : "");
    var box = $(".wm-paste", side);
    box.value = keepText; side.scrollTop = st; if (hadFocus) box.focus();
    box.addEventListener("paste", function (e) { var t = e.clipboardData && e.clipboardData.getData("text/plain"); if (!t) return; e.preventDefault(); addMats(t, id); toast("Kept in Materials."); matPanel(w); });
    $(".wm-req", side).addEventListener("input", function (e) { W.paper.gemReq = e.target.value; clearTimeout(W.timers.req); W.timers.req = setTimeout(save, 800); });
    side.onclick = function (e) {
      var b = e.target.closest("[data-y]"); if (!b || b.tagName === "SELECT" || b.tagName === "TEXTAREA") return;
      var k = b.getAttribute("data-y");
      if (k === "hide") { side.hidden = true; w.classList.remove("with-side"); return; }
      if (k === "add") { if (box.value.trim()) { addMats(box.value, id); box.value = ""; matPanel(w); } return; }
      if (k === "all") { matSheet(); return; }
      if (k === "send" || k === "copyall" || k === "donepicked") {
        readChapter(w);
        var cc = chapterById(id), all = matsFor(id), ticked = all.filter(function (m) { return m.pick !== false; }), items = ticked.length ? ticked : all;
        if (k === "send") { if (items.length) copyPrompt(sendPrompt(cc, items, W.paper.gemReq), "Copied, and Gemini is opening: paste it there (⌘V / Ctrl+V), then paste its text into the chapter."); else copyPrompt(writePrompt(cc, W.paper.gemReq, true), "The chapter is copied, and Gemini is opening: paste it there."); return; }
        if (!items.length) return;
        if (k === "copyall") { var tx = items.map(function (m) { return m.text; }).join("\n\n"); if (copyNow(tx)) toast("Copied."); else copyPrompt(tx); }
        if (k === "donepicked") { items.forEach(function (m) { m.state = "done"; if (m.id === w._del) { w._del = null; rebase(w); } }); save(); matPanel(w); }
        return;
      }
      var card = b.closest("[data-m]"), m = card && mats().filter(function (x) { return x.id === card.getAttribute("data-m"); })[0]; if (!m) return;
      if (k === "pick") { m.pick = b.checked; save(); matPanel(w); return; }
      if (k === "copy") navigator.clipboard.writeText(m.text).then(function () { toast("Copied."); });
      if (k === "done") { m.state = "done"; if (m.id === w._del) { w._del = null; rebase(w); } save(); matPanel(w); }
      if (k === "back") { m.state = "open"; save(); matPanel(w); }
      if (k === "drop") { if (!twice(b, "Click again to delete")) return; p0().materials = mats().filter(function (x) { return x !== m; }); if (m.id === w._del) { w._del = null; rebase(w); } save(); matPanel(w); }
    };
    side.onchange = function (e) {
      var t = e.target, card = t.closest("[data-m]"), m = card && mats().filter(function (x) { return x.id === card.getAttribute("data-m"); })[0]; if (!m) return;
      if (t.getAttribute("data-y") === "pick") { m.pick = t.checked; save(); matPanel(w); }
      if (t.getAttribute("data-y") === "move") { m.ch = t.value; if (m.id === w._del) { w._del = null; rebase(w); } save(); matPanel(w); }
    };
    updateMatBtn(w);
  }
  function p0() { return W.paper; }
  function rebase(w) { var c = chapterById(w._ch); w._base = snapshot(c); w._order = c ? c.blocks.map(function (b) { return b.id; }) : []; }
  function snapshot(c) { var o = {}; (c ? c.blocks : []).forEach(function (b) { o[b.id] = b.text; }); return o; }
  function updateMatBtn(w) { var b = $("[data-x=mats]", w); if (b) { var n = matsFor(w._ch).length; b.textContent = "Materials" + (n ? " (" + n + ")" : ""); } }
  // all materials, chapter by chapter (from the chapter list)
  function matSheet() {
    var w = sheet("Materials", '<div class="wm-sheet"></div>');
    $(".ed-panel", w).classList.add("wide");
    matSheetFill($(".wm-sheet", w));
  }
  function matSheetFill(box) {
    var cs = chapters(), open = mats().filter(isOpen);
    box.innerHTML = '<textarea class="ed-input wm-paste" rows="3" placeholder="Paste new material here — it goes beside the chapter it belongs with"></textarea><p class="wm-btns"><button type="button" class="pill" data-y="add">Add</button><button type="button" class="mini-btn" data-y="copyall"' + (open.length ? "" : " disabled") + ">Copy all</button></p>" +
      (open.length ? cs.map(function (c, i) {
        var ms = open.filter(function (m) { return m.ch === c.id; }); if (!ms.length) return "";
        return '<h4 class="wr-sub">No. ' + (i + 1) + " " + esc(chapName(c)) + " (" + ms.length + ') <button type="button" class="mini-btn" data-y="open" data-ch="' + esc(c.id) + '">Open</button></h4>' + ms.map(function (m) { return matItemHTML(m, c); }).join("");
      }).join("") : '<p class="empty">No materials yet.</p>');
    var ta = $(".wm-paste", box);
    ta.addEventListener("paste", function (e) { var t = e.clipboardData && e.clipboardData.getData("text/plain"); if (!t) return; e.preventDefault(); addMats(t, null); matSheetFill(box); W.needRender = true; });
    box.onclick = function (e) {
      var b = e.target.closest("[data-y]"); if (!b || b.tagName === "SELECT" || b.tagName === "TEXTAREA") return;
      var k = b.getAttribute("data-y");
      if (k === "add") { if (ta.value.trim()) { addMats(ta.value, null); matSheetFill(box); W.needRender = true; } return; }
      if (k === "copyall") { navigator.clipboard.writeText(open.map(function (m) { return m.text; }).join("\n\n")).then(function () { toast("Copied."); }); return; }
      if (k === "open") { closeSheet(); W.openMats = true; writeChapter(b.getAttribute("data-ch")); return; }
      var card = b.closest("[data-m]"), m = card && mats().filter(function (x) { return x.id === card.getAttribute("data-m"); })[0]; if (!m) return;
      if (k === "copy") navigator.clipboard.writeText(m.text).then(function () { toast("Copied."); });
      if (k === "done") { m.state = "done"; save(); matSheetFill(box); W.needRender = true; }
      if (k === "drop") { if (!twice(b, "Click again to delete")) return; W.paper.materials = mats().filter(function (x) { return x !== m; }); save(); matSheetFill(box); W.needRender = true; }
    };
    box.onchange = function (e) {
      var t = e.target, card = t.closest("[data-m]"), m = card && mats().filter(function (x) { return x.id === card.getAttribute("data-m"); })[0]; if (!m) return;
      if (t.getAttribute("data-y") === "pick") { m.pick = t.checked; save(); }
      if (t.getAttribute("data-y") === "move") { m.ch = t.value; save(); matSheetFill(box); W.needRender = true; }
    };
  }

  /* ---------- a serial moved here from Novel: its chapters become this article's chapters ---------- */
  // where the chapters were when they left the public site (so no GitHub search is needed)
  var MOVED = [{ project: "brazil-oriental", id: "lucas", title: "Lucas", commit: "8de0f37f354103fc86d0b467d5f046d63d0ce0b7",
    files: ["015041", "015128", "015952", "020036", "020057", "020141", "020223", "020348", "020604", "020657", "021247", "023811"].map(function (t) { return "brazil-oriental-20261011-" + t; }) }];
  function missingMoved() { return MOVED.filter(function (m) { return !(W.list || []).some(function (x) { return x.id === m.id; }); }); }
  function moveFromNovel(force) {
    if (W.moving) return W.moving;
    var todo = missingMoved().filter(function (m) { return force || (W.removed || []).indexOf(m.id) < 0; });
    if (!todo.length) return Promise.resolve();
    W.moveErr = "";
    W.moving = todo.reduce(function (pr, m) {
      return pr.then(function () {
        return lget("paper:" + m.id).then(function (have) {
          // already on this device (or in your private repository): just list it again
          var known = have && have.blocks ? Promise.resolve(have) : W.failed ? Promise.resolve(null) : priv().read("papers/" + m.id + ".json").then(function (r) { return r && r.data; }).catch(function () { return null; });
          return known.then(function (paper) {
            if (paper && paper.blocks && paper.blocks.length) return paper;
            return fetchSerial(m).then(function (got) {
              if (!got || !got.entries.length) throw new Error("the chapters couldn't be found on GitHub");
              var p = upgrade({ id: m.id, title: got.title || m.title, blocks: [], created: Date.now(), from: "Novel · " + m.project });
              var keep = W.paper; W.paper = p;
              got.entries.forEach(function (e) { addChapter(e.title || "", splitMarkdown(e.text), { date: e.date }); });
              W.paper = keep;
              p.updated = 1;   // a copy already in your private repository (written elsewhere) always wins over this one
              W.movedNote = "“" + p.title + "” is here: " + got.entries.length + " chapters" + (got.drafts ? " (with your unpublished " + (got.drafts === 1 ? "draft" : got.drafts + " drafts") + ")" : "") + ". Click it to keep writing.";
              return lput("paper:" + m.id, p).then(function () {
                if (!W.failed) priv().write("papers/" + m.id + ".json", p).then(function (sha) { W.shas = W.shas || {}; W.shas[m.id] = sha; }).catch(cloudFail);
                return p;
              });
            });
          }).then(function (paper) {
            W.removed = (W.removed || []).filter(function (x) { return x !== m.id; });
            if (!(W.list || []).some(function (x) { return x.id === m.id; })) (W.list = W.list || []).unshift({ id: m.id, title: paper.title, words: A().count(text((paper.blocks || []).filter(function (b) { return !isRef(b); }))).total, chapters: chapters(paper).length, updated: Date.now() });
            saveList();
          });
        });
      });
    }, Promise.resolve()).catch(function (e) { console.error(e); W.moveErr = e.message || String(e); }).then(function () { W.moving = null; });
    return W.moving;
  }
  // the chapters as they were last published, with any newer unpublished drafts from the writing page
  function fetchSerial(m) {
    var project = m.project;
    var REPO = "alyxsstudio/alyxsstudio", API = "https://api.github.com/repos/" + REPO, BASE = "alyxs-studio/content/";
    var getJ = function (u) { return fetch(u, { cache: "no-store" }).then(function (r) { if (!r.ok) throw new Error("GitHub " + r.status); return r.json(); }); };
    var list = function (ref) { return getJ(API + "/contents/" + BASE + "entries?ref=" + ref).then(function (a) { return (a || []).filter(function (f) { return f.name.indexOf(project + "-") === 0; }); }); };
    var known = m.commit ? Promise.resolve({ ref: m.commit, files: m.files.map(function (n) { return { name: n + ".json", path: BASE + "entries/" + n + ".json" }; }) }) : null;
    return (known || list("main").then(function (files) {
      if (files.length) return { ref: "main", files: files };
      // already removed from the site: read them from the commit before
      return getJ(API + "/commits?path=" + BASE + "projects/" + project + ".json&per_page=1").then(function (cs) {
        var parent = cs && cs[0] && cs[0].parents && cs[0].parents[0] && cs[0].parents[0].sha; if (!parent) return { files: [] };
        return list(parent).then(function (f2) { return { ref: parent, files: f2 }; });
      });
    })).then(function (o) {
      if (!o.files.length) return null;
      var raw = "https://raw.githubusercontent.com/" + REPO + "/" + o.ref + "/";
      return Promise.all([getJ(raw + BASE + "projects/" + project + ".json").catch(function () { return {}; })].concat(o.files.map(function (f) {
        var eid = f.name.replace(/\.json$/, "");
        return getJ(raw + f.path).then(function (e) {
          e.id = eid;
          var local = null; try { local = JSON.parse(localStorage.getItem("alyx-draft:" + eid) || "null"); } catch (x) {}
          return priv().read("drafts/write_" + eid + ".json").catch(function () { return null; }).then(function (r) {
            var d = [local, r && r.data].filter(function (x) { return x && x.text != null; }).sort(function (a, b) { return (b.saved || 0) - (a.saved || 0); })[0];
            if (d && d.text !== e.text) { e.text = d.text; e.title = d.title != null ? d.title : e.title; e.draft = true; }
            return e;
          });
        });
      }))).then(function (all) {
        var proj = all.shift() || {};
        // a chapter started there but never published
        var nl = null; try { nl = JSON.parse(localStorage.getItem("alyx-draft:new:" + project) || "null"); } catch (x) {}
        return priv().read("drafts/write_new_" + project + ".json").catch(function () { return null; }).then(function (r) {
          var nd = [nl, r && r.data].filter(function (x) { return x && x.text; }).sort(function (a, b) { return (b.saved || 0) - (a.saved || 0); })[0];
          all.sort(function (a, b) { return String(a.date).localeCompare(String(b.date)) || (+a.number || 0) - (+b.number || 0); });
          if (nd) all.push({ title: nd.title || "", text: nd.text, date: nowLocal(), draft: true });
          return { title: proj.title, entries: all, drafts: all.filter(function (e) { return e.draft; }).length };
        });
      });
    });
  }

  function remember() {
    var p = W.paper; if (!p) return;
    var snap = JSON.stringify({ blocks: p.blocks, aside: p.aside, deleted: p.deleted, sugg: p.sugg || {} });
    W.history.push(snap);
    while (W.history.length > 15) W.history.shift();
  }
  function undo() {
    var s = JSON.parse(W.history.pop()), p = W.paper;
    p.blocks = s.blocks; p.aside = s.aside; p.deleted = s.deleted; p.sugg = s.sugg;
    save(); render(); toast("Undone.");
  }

  /* ================= 2 · TRANSLATE ================= */
  // quotations in Portuguese or English are kept as they are: replaced by [Q1]… for DeepL and put back after
  function segments(t) {
    var quotes = [], k = 0;
    var keep = function (m) { quotes.push(m); k++; return "[Q" + k + "]"; };
    var out = String(t)
      .replace(/[“"「『]([^”"」』]*[A-Za-zÀ-ÿ]{3,}[^”"」』]*)[”"」』]/g, function (m, inner) { return CJK.test(inner) ? m : keep(m); })
      .replace(/[（(]([^（）()]*[A-Za-zÀ-ÿ]{3,}[^（）()]*)[）)]/g, function (m, inner) { return CJK.test(inner) ? m : keep(m); })
      .replace(/\*[^*\n]*[A-Za-zÀ-ÿ]{3,}[^*\n]*\*/g, function (m) { return CJK.test(m) ? m : keep(m); })
      .replace(/《([^《》]*[A-Za-zÀ-ÿ]{3,}[^《》]*)》/g, function (m, inner) { return CJK.test(inner) ? m : keep(m); });
    return { text: out, quotes: quotes };
  }
  function restoreQuotes(en, quotes) {
    return String(en).replace(/\[\s*Q\s*(\d+)\s*\]/gi, function (m, n) {
      var q = quotes[+n - 1]; if (!q) return m;
      // Chinese brackets become English ones
      return q.replace(/^《([\s\S]*)》$/, "*$1*").replace(/^（/, "(").replace(/）$/, ")").replace(/^[「『]/, "“").replace(/[」』]$/, "”");
    });
  }
  function deeplURL(t) { return "https://www.deepl.com/translator#zh/en-us/" + encodeURIComponent(t).replace(/%2F/g, "%5C%2F"); }
  function stepTranslate(body) {
    var p = W.paper, bs = p.blocks.filter(function (b) { return !b.ref && !REF.test(b.text) && !skip(b); });   // Works Cited stays as written
    var done = bs.filter(function (b) { return (p.english[b.id] || {}).en; }).length;
    body.innerHTML = '<div class="wr-tools"><span class="wr-key">' + done + " of " + bs.length + " paragraphs in English</span>" +
      '<button type="button" class="pill" data-t="paste">Paste DeepL\'s whole translation</button>' +
      '<button type="button" class="pill" data-t="copyzh">Copy Chinese for DeepL</button>' +
      '<button type="button" class="pill" data-t="copy">Copy all English</button>' +
      '<button type="button" class="pill" data-t="docx">Download English .docx</button></div>' +
      '<p class="j-hint">Click <b>DeepL ↗</b> beside a paragraph, copy DeepL\'s English and paste it into the box; or translate the whole text on deepl.com and use “Paste DeepL\'s whole translation”. Quotations in Portuguese or English are kept aside as [Q1], [Q2]… and put back automatically, so DeepL never translates them.</p>' +
      '<div class="wr-tr">' + bs.map(function (b) {
        var seg = segments(b.text), en = p.english[b.id] || {}, stale = en.en && en.zh && en.zh !== b.text;
        var zhShown = esc(b.text);
        seg.quotes.forEach(function (q) { zhShown = zhShown.split(esc(q)).join('<span class="wr-q">' + esc(q) + "</span>"); });
        return '<div class="desk-row"><div class="desk-zh">' + zhShown + "</div>" +
          '<div class="desk-en"><textarea data-b="' + b.id + '" rows="3" placeholder="English…">' + esc(en.en || "") + "</textarea>" +
          '<div class="desk-tools"><a class="mini-btn" href="' + esc(deeplURL(seg.text)) + '" target="_blank" rel="noopener">DeepL ↗</a>' +
          (stale ? '<span class="wr-stale">The Chinese changed after this was translated</span>' : "") + "</div></div></div>";
      }).join("") + "</div>";
    $$("textarea[data-b]", body).forEach(function (ta) {
      var grow = function () { ta.style.height = "auto"; ta.style.height = (ta.scrollHeight + 2) + "px"; };
      ta.addEventListener("input", function () {
        var b = p.blocks.filter(function (x) { return x.id === ta.getAttribute("data-b"); })[0];
        var seg = segments(b.text), v = restoreQuotes(ta.value, seg.quotes);
        if (v !== ta.value) { var pos = ta.selectionStart + (v.length - ta.value.length); ta.value = v; ta.setSelectionRange(pos, pos); }
        p.english[b.id] = { en: ta.value, zh: b.text, by: "me" };
        grow(); clearTimeout(W.timers.tr); W.timers.tr = setTimeout(save, 700);
      });
    });
    // size all boxes at once (one layout, not one per box)
    setTimeout(function () {
      var tas = $$("textarea[data-b]", body);
      tas.forEach(function (ta) { ta.style.height = "auto"; });
      var hs = tas.map(function (ta) { return ta.scrollHeight; });
      tas.forEach(function (ta, i) { ta.style.height = (hs[i] + 2) + "px"; });
    }, 0);
    body.onclick = function (e) {
      var b = e.target.closest("[data-t]"); if (!b) return;
      var k = b.getAttribute("data-t");
      if (k === "copy") navigator.clipboard.writeText(englishText().replace(/^#+\s*/gm, "")).then(function () { toast("English copied."); });
      if (k === "copyzh") navigator.clipboard.writeText(bs.map(function (x) { return segments(x.text).text; }).join("\n\n")).then(function () { window.open("https://www.deepl.com/translator#zh/en-us/", "_blank", "noopener"); toast("Chinese copied with [Q] markers. Paste it into DeepL, then bring the English back with “Paste DeepL's whole translation”."); });
      if (k === "docx") docx(false, "en");
      if (k === "paste") {
        var w = sheet("DeepL's translation", '<p class="j-hint">Paste the whole English text. Paragraphs are matched in order.</p><textarea class="ed-input" rows="14" data-in></textarea>' +
          '<label class="ed-check"><input type="checkbox" data-over> Also replace paragraphs that already have English</label>');
        var foot = $(".ed-actions", w); foot.innerHTML = '<button type="button" class="pill solid" data-go>Match paragraphs</button>';
        $("[data-go]", w).addEventListener("click", function () {
          var ens = A().paragraphs($("[data-in]", w).value), over = $("[data-over]", w).checked, n = 0;
          if (ens.length !== bs.length && !window.confirm("DeepL's text has " + ens.length + " paragraphs and your draft has " + bs.length + ". Match them in order anyway?")) return;
          bs.forEach(function (x, i) {
            if (!ens[i]) return;
            if ((p.english[x.id] || {}).en && !over) return;
            p.english[x.id] = { en: restoreQuotes(ens[i], segments(x.text).quotes), zh: x.text, by: "deepl" }; n++;
          });
          save(); closeSheet(); render(); toast(n + " paragraphs filled. Read them through beside the Chinese.");
        });
      }
    };
  }
  function englishText() {
    var p = W.paper;
    return p.blocks.filter(function (b) { return !skip(b); }).map(function (b) { var en = (p.english[b.id] || {}).en || ""; return isRef(b) ? b.text : en && (b.head || isHead(b.text)) ? "## " + en.replace(/^#+\s*/, "") : en; }).filter(Boolean).join("\n\n");
  }

  /* ================= shared: a document you edit in place, with marks that are only on screen ================= */
  // *Title* in the text shows as italics; reading the page back turns italics into *Title* again
  function richHTML(t) { return esc(t).replace(/\*([^*\n]+)\*/g, "<i>$1</i>").replace(/\n/g, "<br>"); }
  function readRich(el) {
    var out = "";
    (function walk(n) {
      Array.prototype.forEach.call(n.childNodes, function (c) {
        if (c.nodeType === 3) out += c.nodeValue;
        else if (/^(I|EM)$/.test(c.nodeName)) out += "*" + c.textContent + "*";
        else if (c.nodeName === "BR") out += "\n";
        else walk(c);
      });
    })(el);
    // line breaks (lines of a poem) are kept; other runs of space become one
    return out.replace(/\u00a0/g, " ").replace(/\*\*/g, "").split("\n").map(function (l) { return l.replace(/\s+/g, " ").trim(); }).filter(Boolean).join("\n");
  }
  // wrap the given sentences in marks; the text itself is unchanged
  function markHTML(t, marks) {
    var spans = [];
    marks.forEach(function (m) {
      if (!m.s) return;
      var from = 0, at;
      while ((at = t.indexOf(m.s, from)) > -1) {
        var end = at + m.s.length;
        if (!spans.some(function (x) { return at < x.end && end > x.at; })) { spans.push({ at: at, end: end, m: m }); break; }
        from = at + 1;
      }
    });
    spans.sort(function (a, b) { return a.at - b.at; });
    var html = "", pos = 0;
    spans.forEach(function (x) {
      html += richHTML(t.slice(pos, x.at)) + '<mark class="ck ck-' + x.m.kind + '" data-ck="' + x.m.kind + '" data-h="' + esc(x.m.h) + '">' + richHTML(t.slice(x.at, x.end)) + "</mark>";
      pos = x.end;
    });
    return html + richHTML(t.slice(pos));
  }
  // a little box next to a mark, with what it means and what to do
  function pop(target, html) {
    closePop();
    var r = target.getBoundingClientRect(), d = document.createElement("div");
    d.className = "wr-pop"; d.innerHTML = html + '<button type="button" class="wr-pop-x" aria-label="Close">×</button>';
    document.body.appendChild(d);
    var top = window.scrollY + r.bottom + 8, left = Math.max(12, Math.min(window.scrollX + r.left, window.scrollX + document.documentElement.clientWidth - d.offsetWidth - 12));
    d.style.top = top + "px"; d.style.left = left + "px";
    setTimeout(function () { document.addEventListener("mousedown", outside); document.addEventListener("keydown", escKey); }, 0);
    d.querySelector(".wr-pop-x").onclick = closePop;
    return d;
  }
  function outside(e) { var d = $(".wr-pop"); if (d && !d.contains(e.target) && !e.target.closest("mark.ck")) closePop(); }
  function escKey(e) { if (e.key === "Escape") closePop(); }
  function closePop() { var d = $(".wr-pop"); if (d) d.remove(); document.removeEventListener("mousedown", outside); document.removeEventListener("keydown", escKey); }

  /* ================= 3 · SOURCES & CHECKS ================= */
  var AITELLS = ["值得注意的是", "总而言之", "综上所述", "总的来说", "不难看出", "由此可见", "在某种程度上", "具有重要意义", "丰富的内涵", "深刻地反映", "独特的视角", "不可忽视", "起到了重要作用", "发挥着重要作用", "毋庸置疑", "众所周知", "让我们", "无疑是", "可以说是", "彰显了", "深远的影响", "宝贵的", "这不仅", "更是", "不仅仅是", "旨在", "交相辉映", "引人深思",
    "delve", "tapestry", "intricate", "underscore", "pivotal", "multifaceted", "testament to", "in the realm of", "it is worth noting", "it is important to note", "navigate the", "serves as a", "a rich", "plays a crucial role", "in conclusion", "furthermore", "moreover", "nuanced", "shed light on", "landscape of"];
  function aiTell(s) {
    var low = s.toLowerCase(), hits = AITELLS.filter(function (w) { return low.indexOf(w) > -1; });
    var fill = A().fillerIn(s);
    hits = hits.concat(fill.filter(function (f) { return hits.indexOf(f) < 0; }));
    return hits.length >= 2 || (hits.length === 1 && A().count(s).total < 40) ? hits : null;
  }
  function checkLang() { var p = W.paper; return p.checkLang === "en" && hasEnglish() ? "en" : "zh"; }
  function hasEnglish() { var p = W.paper; return p.blocks.some(function (b) { return !isRef(b) && ((p.english[b.id] || {}).en || "").trim(); }); }
  function fmtLang() { var p = W.paper; return p.formatLang === "zh" || !hasEnglish() ? "zh" : "en"; }
  function checkText(b) { return checkLang() === "en" ? ((W.paper.english[b.id] || {}).en || "") : b.text; }
  function marksFor(t) {
    var p = W.paper, ck = p.checks, ig = ck.ignore || {}, out = [];
    var sents = [];
    A().analyze(t).paragraphs.forEach(function (an) { sents = sents.concat(an.sentences); });
    sents.forEach(function (s) {
      var st = s.text.trim(), h = hashText(st); if (!st || ig[h]) return;
      if ((ck.match || {})[h]) out.push({ s: st, kind: "match", h: h });
      else if (s.needsCite || (A().years(st).length && /[A-ZÀ-Ý][a-zà-ÿ]{2,}/.test(st) && s.score >= 70 && !/\(\s*[A-ZÀ-Ý][^()]*\d+[^()]*\)/.test(st))) out.push({ s: st, kind: "cite", h: h });
      else if ((ck.ai || {})[h] || aiTell(st)) out.push({ s: st, kind: "ai", h: h });
    });
    // matches Gemini found that are not whole sentences
    Object.keys(ck.match || {}).forEach(function (h) { var m = ck.match[h]; if (!ig[h] && t.indexOf(m.sentence) > -1 && !out.some(function (x) { return x.h === h; })) out.push({ s: m.sentence, kind: "match", h: h }); });
    return out;
  }
  function stepSources(body) {
    var p = W.paper, lang = checkLang(), hasEn = hasEnglish();
    var bs = p.blocks.filter(function (b) { return !isRef(b) && !skip(b) && (lang === "zh" || (p.english[b.id] || {}).en); });
    var counts = { cite: 0, match: 0, ai: 0 };
    var paras = bs.map(function (b) {
      var t = checkText(b), head = b.head || isHead(b.text);
      var ms = head ? [] : marksFor(t.replace(/^#+\s*/, ""));
      ms.forEach(function (m) { counts[m.kind]++; });
      return '<p data-id="' + b.id + '"' + (head ? ' class="head"' : "") + ">" + (head ? esc(t.replace(/^#+\s*/, "")) : markHTML(t, ms)) + "</p>";
    }).join("");
    body.innerHTML = '<div class="wr-tools">' +
        (hasEn ? '<span class="ed-tabs"><button type="button" class="chip' + (lang === "zh" ? " on" : "") + '" data-c="lang" data-v="zh">中文</button><button type="button" class="chip' + (lang === "en" ? " on" : "") + '" data-c="lang" data-v="en">English</button></span>' : "") +
        '<button type="button" class="pill" data-c="web">Compare with published texts</button>' +
        '<button type="button" class="pill" data-c="aicheck">Look for AI-sounding writing</button>' +
        '<span class="wr-key"><i class="ln cite"></i> needs a citation <i class="ln match"></i> close to a published text <i class="ln ai"></i> reads like AI</span></div>' +
      '<p class="wr-sum">' + [counts.cite + (counts.cite === 1 ? " sentence needs" : " sentences need") + " a citation", counts.match + " close to published texts" + (p.checks.matchAt ? "" : " (not checked yet)"), counts.ai + " read like AI"].join(" · ") +
        ". Click a marked passage for what to do. The marks are only on screen — copying gives plain text.</p>" +
      '<div class="wr-docwrap"><div class="wr-doc wr-check" contenteditable="true" spellcheck="true">' + paras + "</div></div>";
    var doc = $(".wr-doc", body), timer;
    doc.addEventListener("input", function () { clearTimeout(timer); setStatus("Typing…"); timer = setTimeout(function () { readCheck(doc); }, 600); });
    doc.addEventListener("focusout", function () {   // when you click away, edited paragraphs get their marks again
      clearTimeout(timer); readCheck(doc);
      Array.prototype.forEach.call(doc.children, function (el) { if (el.dataset.edited) remark(el); });
    });
    doc.addEventListener("paste", function (e) { var t = e.clipboardData && e.clipboardData.getData("text/plain"); if (t == null) return; e.preventDefault(); document.execCommand("insertText", false, t.replace(/\s*\n+\s*/g, " ")); });
    body.onclick = function (e) {
      var mk = e.target.closest("mark.ck"); if (mk) return markPop(mk);
      var b = e.target.closest("[data-c]"); if (!b) return;
      var k = b.getAttribute("data-c");
      if (k === "lang") { p.checkLang = b.getAttribute("data-v"); save(); render(); }
      if (k === "web") webCheck();
      if (k === "aicheck") aiCheck();
    };
  }
  function readCheck(doc) {
    var p = W.paper, lang = checkLang(), changed = false;
    Array.prototype.forEach.call(doc.children, function (el) {
      var b = p.blocks.filter(function (x) { return x.id === el.getAttribute("data-id"); })[0]; if (!b) return;
      var head = b.head || isHead(b.text), t = readRich(el);
      if (head) t = (b.text.match(/^#+\s*/) || ["## "])[0] + t;
      if (lang === "en") { var en = p.english[b.id] || {}; if ((en.en || "") !== t) { p.english[b.id] = { en: t, zh: b.text, by: "me" }; changed = true; el.dataset.edited = 1; } }
      else if (b.text !== t) { b.text = t; b.by = "me"; changed = true; el.dataset.edited = 1; }
    });
    if (changed) save(); else setStatus(W.status === "Typing…" ? "✓ Saved" : W.status);
  }
  function remark(el) {
    var b = W.paper.blocks.filter(function (x) { return x.id === el.getAttribute("data-id"); })[0]; if (!b || b.head) return;
    var t = checkText(b); el.innerHTML = markHTML(t, marksFor(t)); delete el.dataset.edited;
  }
  function searchLinks(s) {
    var p = W.paper, quote = (s.match(/[“"]([^”"]{8,})[”"]/) || [])[1];
    var q = encodeURIComponent((quote ? '"' + quote.slice(0, 140) + '"' : s.replace(/\([^)]*\)/g, "").slice(0, 220)) + (p.keywords ? " " + p.keywords.split(/[,，]/)[0] : ""));
    return '<p class="desk-tools"><a class="mini-btn" target="_blank" rel="noopener" href="https://www.google.com/search?udm=50&q=' + q + '">Google AI Mode ↗</a>' +
      '<a class="mini-btn" target="_blank" rel="noopener" href="https://scholar.google.com/scholar?q=' + q + '">Google Scholar ↗</a>' +
      '<a class="mini-btn" target="_blank" rel="noopener" href="https://www.google.com/search?q=' + q + '+filetype%3Apdf">PDFs ↗</a></p>';
  }
  function markPop(mk) {
    var p = W.paper, kind = mk.getAttribute("data-ck"), h = mk.getAttribute("data-h"), s = mk.textContent, el = mk.closest("p[data-id]");
    var b = p.blocks.filter(function (x) { return x.id === el.getAttribute("data-id"); })[0];
    var html = "";
    if (kind === "cite") html = "<p><b>Needs a citation.</b> It quotes, attributes an idea or states a specific fact without a source.</p>" + searchLinks(s) +
      (aiKey() ? '<p><button type="button" class="pill" data-p="find">Find the source with Gemini</button></p>' : "") + '<div class="wr-pop-res"></div>';
    if (kind === "match") { var m = (p.checks.match || {})[h] || {}; html = "<p><b>Close to a published text.</b> " + esc(m.why || "") + "</p><ul>" + (m.items || []).map(function (x) { return '<li><a href="' + esc(x.url) + '" target="_blank" rel="noopener">' + esc(x.source || x.url) + "</a>" + (x.why ? " — " + esc(x.why) : "") + "</li>"; }).join("") + "</ul>" +
      '<p class="j-hint">Quote it with a citation, or say it in your own words.</p>' + (aiKey() ? '<p><button type="button" class="pill" data-p="own">Say it in my own words</button></p>' : "") + searchLinks(s); }
    if (kind === "ai") { var a = (p.checks.ai || {})[h], tells = aiTell(s) || []; html = "<p><b>Reads like AI.</b> " + esc(a && a.why ? a.why : "Stock phrases readers and detectors notice: " + tells.join(", ")) + "</p>" +
      (a && a.rewrite ? '<p class="wr-pop-sug">' + esc(a.rewrite) + '</p><p><button type="button" class="pill" data-p="use">Use this</button></p>' : aiKey() ? '<p><button type="button" class="pill" data-p="own">Rewrite in my voice</button></p>' : "") +
      '<p class="j-hint">No tool can tell for sure whether a text was written by AI; this only marks the patterns people and detectors notice.</p>'; }
    html += '<p><button type="button" class="mini-btn" data-p="ignore">Ignore</button></p>';
    var d = pop(mk, html);
    var replaceSentence = function (nt) {
      remember();
      if (checkLang() === "en") { var en = p.english[b.id]; en.en = en.en.replace(s, nt); en.by = "ai"; }
      else { if (!b.src || !b.src.length) b.src = [b.text]; b.text = b.text.replace(s, nt); b.by = "ai"; b.ai = b.text; }
      save(); closePop(); remark(el);
    };
    d.onclick = function (e) {
      var x = e.target.closest("[data-p]"); if (!x) return;
      var k = x.getAttribute("data-p"), res = $(".wr-pop-res", d);
      if (k === "ignore") { (p.checks.ignore = p.checks.ignore || {})[h] = 1; save(); closePop(); remark(el); }
      if (k === "use") replaceSentence(((p.checks.ai || {})[h] || {}).rewrite || s);
      if (k === "own") {
        x.disabled = true; x.textContent = "Writing…";
        gemini(context() + "\nRewrite this sentence so it says exactly the same thing in the author's own natural voice — not close to any published wording, no stock phrases, no AI-sounding words. Same language. Keep facts, names, quotations and citations. Output only the sentence.\n\nParagraph (context):\n" + checkText(b) + "\n\nSentence:\n" + s)
          .then(function (r) { replaceSentence(r.text.trim().replace(/^["“]|["”]$/g, "")); }, function (er) { x.textContent = er.message; });
      }
      if (k === "find") {
        x.disabled = true; x.textContent = "Searching…";
        gemini(context() + "\nUsing Google Search, find who made this claim or wrote this quotation: the scholar, the work and, if possible, the page. Prefer a PDF of the work. If you cannot verify it, say so — never guess.\nAnswer with JSON only (no other text): {\"found\":true|false,\"note\":\"one or two sentences\",\"cite\":\"MLA 9 in-text citation like (Author page)\",\"entry\":\"MLA 9 Works Cited entry, *italics* for titles\",\"url\":\"…\"}\n\nSentence:\n" + s + "\n\nParagraph:\n" + checkText(b), { search: true, temp: 0.2 })
          .then(function (r) {
            var j = parseJSON(r.text) || { note: r.text };
            res.innerHTML = '<p>' + esc(j.note || "") + "</p>" + (j.url ? '<p><a href="' + esc(j.url) + '" target="_blank" rel="noopener">' + esc(j.url) + "</a></p>" : "") +
              (r.sources || []).slice(0, 4).map(function (w) { return '<p><a href="' + esc(w.uri) + '" target="_blank" rel="noopener">' + esc(w.title || w.uri) + "</a></p>"; }).join("") +
              (j.found && j.cite ? '<p><code>' + esc(j.cite) + "</code><br><code>" + esc(j.entry || "") + '</code></p><p><button type="button" class="pill solid" data-p="insert">Insert the citation</button></p>' : "");
            d._cite = j; x.remove();
          }, function (er) { res.innerHTML = '<p class="j-hint">Gemini didn\'t answer: ' + esc(er.message) + "</p>"; });
      }
      if (k === "insert" && d._cite) {
        var j = d._cite, withCite = s.replace(/([。．.!?！？”"]*)$/, " " + j.cite + "$1");
        if (j.entry) { var wc = worksCited(); if (!wc.some(function (x) { return wcKey(x) === wcKey(j.entry); })) { wc.push(j.entry); p.worksCited = sortWC(wc).join("\n"); syncRefs(); } }
        (p.checks.ignore = p.checks.ignore || {})[hashText(withCite.trim())] = 1;
        replaceSentence(withCite); toast("Citation added; the entry is in Works Cited (step 4).");
      }
    };
  }
  // compare every paragraph with what is published (Gemini searching Google)
  function webCheck() {
    if (!aiKey()) return toast("This needs your Gemini key (Thesis & style).");
    var p = W.paper, bs = p.blocks.filter(function (b) { return !isRef(b) && !b.head && !isHead(b.text) && checkText(b).length > 30; });
    var batches = [], cur = [], size = 0;
    bs.forEach(function (b) { var t = checkText(b); if (cur.length && (size + t.length > 3500 || cur.length >= 5)) { batches.push(cur); cur = []; size = 0; } cur.push(b); size += t.length; });
    if (cur.length) batches.push(cur);
    var job = W.job = { total: batches.length, done: 0, stop: false, label: "Comparing with published texts (Gemini is searching Google)…" }; W.note = null; progress();
    p.checks.match = {}; var found = 0;
    batches.reduce(function (pr, batch, bi) {
      return pr.then(function () {
        if (job.stop) return;
        job.label = "Comparing with published texts… part " + (bi + 1) + " of " + batches.length; progress();
        var prompt = "Using Google Search, check whether any of these passages closely matches published writing: the same or nearly the same wording (also translated from another language), or a distinctive argument or formulation taken from a specific published source. Search for their most distinctive phrases. Report only matches you actually found in the search results, with the real URL; never invent sources. Ordinary facts and common phrases are not matches.\n" +
          "Answer with JSON only (no other text): [{\"p\":passage number,\"sentence\":\"the exact sentence from the passage, copied character for character\",\"source\":\"title and author\",\"url\":\"…\",\"why\":\"same wording / close paraphrase / same distinctive idea\"}] — or [] if nothing matches.\n\n" +
          batch.map(function (b, i) { return "[" + (i + 1) + "] " + checkText(b); }).join("\n\n");
        return gemini(prompt, { search: true, temp: 0.1, job: job }).then(function (r) {
          var arr = parseJSON(r.text); if (!Array.isArray(arr)) arr = [];
          arr.forEach(function (m) {
            var b = batch[+m.p - 1]; if (!b || !m.sentence || !m.url) return;
            var t = checkText(b); if (t.indexOf(m.sentence) < 0) return;
            var h = hashText(m.sentence.trim()), e = p.checks.match[h] = p.checks.match[h] || { sentence: m.sentence.trim(), why: m.why, items: [] };
            e.items.push({ source: m.source, url: m.url, why: m.why }); found++;
          });
        }).catch(function (e) { job.error = e.message; }).then(function () { job.done++; progress(); });
      });
    }, Promise.resolve()).then(function () {
      p.checks.matchAt = Date.now(); W.job = null; save();
      W.note = job.error ? { warn: true, html: "The comparison stopped part way: " + esc(job.error) } : { html: "<b>Compared with published texts:</b> " + (found ? found + " passages are close to something published — marked in orange." : "nothing close to a published text was found.") + " This uses Google Search through Gemini; it is not a full plagiarism database such as Turnitin.", noUndo: true };
      render();
    });
  }
  function aiCheck() {
    var p = W.paper;
    if (!aiKey()) { W.note = { html: "Sentences with stock phrases are already marked in purple. With your Gemini key, a closer reading also suggests rewrites in your voice.", noUndo: true }; progress(); return; }
    var bs = p.blocks.filter(function (b) { return !isRef(b) && !b.head && !isHead(b.text) && checkText(b).length > 30; });
    var batches = [], cur = [], size = 0;
    bs.forEach(function (b) { var t = checkText(b); if (cur.length && size + t.length > 6000) { batches.push(cur); cur = []; size = 0; } cur.push(b); size += t.length; });
    if (cur.length) batches.push(cur);
    var job = W.job = { total: batches.length, done: 0, stop: false, label: "Reading for AI-sounding writing…" }; W.note = null; progress();
    p.checks.ai = {}; var n = 0;
    batches.reduce(function (pr, batch) {
      return pr.then(function () {
        if (job.stop) return;
        return gemini(context() + "\nRead these paragraphs the way an experienced editor and an AI detector would. Mark sentences that read as machine-written: stock phrases, empty intensifiers, formulaic transitions, generic abstractions, rhythm that is too even, 'not only… but also' patterns, vague grand claims. Do not mark sentences that are specific and natural.\nAnswer JSON only: [{\"sentence\":\"exact sentence copied character for character\",\"why\":\"short reason\",\"rewrite\":\"the same meaning in the author's own natural voice, same language, keeping facts, quotations and citations\"}]\n\n" +
          batch.map(function (b) { return checkText(b); }).join("\n\n"), { json: true, temp: 0.3, job: job }).then(function (r) {
          var arr = parseJSON(r.text); if (!Array.isArray(arr)) arr = [];
          arr.forEach(function (a) { if (!a.sentence) return; p.checks.ai[hashText(a.sentence.trim())] = { why: a.why, rewrite: a.rewrite }; n++; });
        }).catch(function (e) { job.error = e.message; }).then(function () { job.done++; progress(); });
      });
    }, Promise.resolve()).then(function () {
      W.job = null; save();
      W.note = { html: "<b>Read for AI-sounding writing:</b> " + n + " sentences marked in purple, each with a rewrite in your voice. No tool can say for certain whether text was written by AI — this marks what readers and detectors notice.", noUndo: true };
      render();
    });
  }

  /* ================= 4 · FORMAT: the page as it will print ================= */
  function mlaDate() { var d = new Date(); return d.getDate() + " " + ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"][d.getMonth()] + " " + d.getFullYear(); }
  function worksCited() {
    var p = W.paper, inText = [], at = p.blocks.findIndex(function (b) { return REF.test(b.text); });
    if (at > -1) inText = p.blocks.slice(at + 1).map(function (b) { return b.text; });
    var list = (p.worksCited || "").split(/\n+/).map(function (x) { return x.trim(); }).filter(Boolean);
    return list.length ? list : inText;
  }
  // the Works Cited list lives in one place: the end of the article and step 4 always show the same entries
  function syncRefs() {
    var p = W.paper, list = sortWC(worksCited()), old = p.blocks.filter(isRef), byText = {};
    old.forEach(function (b) { byText[b.text] = b; });
    var refs = list.length ? [byText["Works Cited"] || { id: uid(), text: "Works Cited", by: "paste", ref: true }].concat(list.map(function (t) { return byText[t] || { id: uid(), text: t, by: "paste", ref: true }; })) : [];
    refs.forEach(function (b) { b.ref = true; });
    p.blocks = p.blocks.filter(function (b) { return !isRef(b); }).concat(refs);
  }
  function wcKey(t) { return String(t).replace(/[*"“”]/g, "").replace(/\s+/g, " ").trim().toLowerCase(); }
  function sortWC(list) { return list.slice().sort(function (a, c) { return a.replace(/^[*"“]/, "").localeCompare(c.replace(/^[*"“]/, ""), "en", { sensitivity: "base" }); }); }
  function stepFormat(body) {
    var p = W.paper, m = p.mla, hasEn = hasEnglish();
    var lang = fmtLang();
    var bs = p.blocks.filter(function (b) { return !isRef(b) && !skip(b) && (lang === "zh" || (p.english[b.id] || {}).en); });
    var tx = function (b) { return lang === "en" ? p.english[b.id].en : b.text; };
    var full = bs.map(tx).join("\n\n");
    var issues = A().mlaIssues(full + "\n\nWorks Cited\n" + worksCited().join("\n")).issues.filter(function (x) { return x.fix; });
    var ig = (p.checks.mlaIgnore = p.checks.mlaIgnore || {});
    issues = issues.filter(function (x) { return !ig[hashText(x.found)]; });
    var mk = function (t) { var ms = issues.filter(function (x) { return t.indexOf(x.found) > -1; }).map(function (x) { return { s: x.found, kind: "mla", h: hashText(x.found) }; }); return markHTML(t, ms); };
    var name = (m.name || "").trim(), title = lang === "en" ? (p.title_en || "") : p.title;
    var line = function (k, ph, v) { return '<div class="mla-line" contenteditable="true" data-m="' + k + '" data-ph="' + ph + '">' + esc(v || "") + "</div>"; };
    body.innerHTML = '<div class="wr-tools">' +
        '<span class="ed-tabs"><button type="button" class="chip' + (lang === "en" ? " on" : "") + '" data-f="lang" data-v="en"' + (hasEn ? "" : " disabled") + '>English</button><button type="button" class="chip' + (lang === "zh" ? " on" : "") + '" data-f="lang" data-v="zh">中文</button></span>' +
        '<button type="button" class="pill solid" data-f="docx">Download .docx</button><button type="button" class="pill" data-f="copy">Copy</button>' +
        '<details class="wr-menu"><summary class="pill">More</summary><div class="wr-menu-list">' +
          (aiKey() ? '<button type="button" class="wr-mi" data-f="ai">Ask Gemini to check the citations (MLA 9)</button>' : "") +
          '<button type="button" class="wr-mi" data-f="chapt">' + (p.chapTitles === "hide" ? "Show chapter titles as headings" : "Leave chapter titles out of the article") + "</button>" +
          '<button type="button" class="wr-mi" data-f="pt">Check Portuguese spelling (Portugal)</button><button type="button" class="wr-mi" data-f="ptbr">Check Portuguese spelling (Brazil)</button></div></details>' +
        (issues.length ? '<span class="wr-key">' + issues.length + " MLA " + (issues.length === 1 ? "slip" : "slips") + ' marked in yellow <button type="button" class="mini-btn" data-f="fixall">Fix all</button></span>' : '<span class="wr-key">MLA 9 · no slips found</span>') + "</div>" +
      '<div class="mla-page" lang="' + (lang === "en" ? "en" : "zh") + '">' +
        '<div class="mla-runhead">' + esc(name.split(/\s+/).pop() || "") + " 1</div>" +
        line("name", "Your name", m.name) + line("instructor", "Instructor", m.instructor) + line("course", "Course", m.course) + line("date", "Date", m.date || mlaDate()) +
        '<div class="mla-title" contenteditable="true" data-t data-ph="' + (lang === "en" ? "Title in English" : "标题") + '">' + esc(title || "") + "</div>" +
        '<div class="mla-body" contenteditable="true" spellcheck="true">' + bs.map(function (b) { var t = tx(b), head = b.head || isHead(b.text); return '<p data-id="' + b.id + '"' + (head ? ' class="head"' : "") + ">" + (head ? esc(t.replace(/^#+\s*/, "")) : mk(t)) + "</p>"; }).join("") + "</div>" +
        '<div class="mla-wc-title">Works Cited</div>' +
        '<div class="mla-wc" contenteditable="true" spellcheck="false" data-ph="Type one source per line; they are put in A–Z order for you.">' + sortWC(worksCited()).map(function (e) { return "<p>" + mk(e) + "</p>"; }).join("") + "</div>" +
      "</div>" +
      '<p class="j-hint">This is the page as it will print: Times New Roman 12, double spaced, 1-inch margins, your last name and the page number at the top right, the heading, a centred title, indented paragraphs, Works Cited on a new page with hanging indents. Type anywhere; *stars* or italics become italics.</p>';
    var page = $(".mla-page", body), t1;
    try { document.execCommand("defaultParagraphSeparator", false, "p"); } catch (e) {}
    page.addEventListener("input", function (e) {
      clearTimeout(t1); setStatus("Typing…");
      t1 = setTimeout(function () { readFormat(page, lang); }, 600);
    });
    page.addEventListener("focusout", function (e) {
      readFormat(page, lang);
      if (e.target.classList && e.target.classList.contains("mla-wc")) { var wc = $(".mla-wc", page); var sorted = sortWC(worksCited()); p.worksCited = sorted.join("\n"); syncRefs(); wc.innerHTML = sorted.map(function (x) { return "<p>" + richHTML(x) + "</p>"; }).join(""); save(); }
    });
    page.addEventListener("paste", function (e) { var t = e.clipboardData && e.clipboardData.getData("text/plain"); if (t == null) return; e.preventDefault(); document.execCommand("insertText", false, e.target.closest(".mla-wc") ? t : t.replace(/\s*\n+\s*/g, " ")); });
    body.onclick = function (e) {
      var mkd = e.target.closest("mark.ck-mla");
      if (mkd) {
        var x = issues.filter(function (i) { return hashText(i.found) === mkd.getAttribute("data-h"); })[0]; if (!x) return;
        var d = pop(mkd, "<p><b>MLA 9:</b> " + esc(x.why) + "</p><p><code>" + esc(x.found) + "</code> → <code>" + esc(x.fix) + '</code></p><p><button type="button" class="pill solid" data-x="fix">Fix</button> <button type="button" class="mini-btn" data-x="ig">Ignore</button></p>');
        d.onclick = function (ev) { var bt = ev.target.closest("[data-x]"); if (!bt) return; if (bt.getAttribute("data-x") === "fix") applyFixes([x], lang); else { ig[hashText(x.found)] = 1; save(); } closePop(); render(); };
        return;
      }
      var b = e.target.closest("[data-f]"); if (!b) return;
      var k = b.getAttribute("data-f"), menu = $(".wr-menu", body); if (menu) menu.open = false;
      readFormat(page, lang);
      if (k === "lang") { p.formatLang = b.getAttribute("data-v"); save(); render(); }
      if (k === "chapt") { p.chapTitles = p.chapTitles === "hide" ? "" : "hide"; save(); render(); toast(p.chapTitles === "hide" ? "Chapter titles are left out of the article (they stay in Write)." : "Chapter titles are headings in the article."); }
      if (k === "fixall") { applyFixes(issues, lang); render(); toast(issues.length + " fixed."); }
      if (k === "docx") docx(true, lang);
      if (k === "copy") navigator.clipboard.writeText(bs.map(tx).join("\n\n").replace(/^#+\s*/gm, "") + "\n\nWorks Cited\n\n" + sortWC(worksCited()).join("\n")).then(function () { toast("Copied."); });
      if (k === "pt" || k === "ptbr") { p.pt = k === "pt" ? "pt-PT" : "pt-BR"; save(); var w = sheet("Portuguese spelling", '<div class="wr-ptres"></div>'); portuguese($(".wr-ptres", w)); }
      if (k === "ai") {
        var w2 = sheet("Gemini · MLA 9", '<p class="j-hint">Checking…</p>');
        gemini("Check these in-text citations and this Works Cited list against MLA 9 (MLA Handbook, 9th edition). List each problem and its correction; then give the corrected Works Cited list after a line '---WORKS CITED---', one entry per line, *italics* for titles. Never invent missing information; mark it [missing].\n\nText:\n" + full + "\n\nWorks Cited:\n" + worksCited().join("\n"))
          .then(function (r) {
            var parts = r.text.split(/---WORKS CITED---/);
            $(".ed-body", w2).innerHTML = '<div class="wr-answer">' + esc(parts[0]).replace(/\n/g, "<br>") + "</div>";
            if (parts[1]) { var f = $(".ed-actions", w2); f.innerHTML = '<button type="button" class="pill solid" data-use>Use the corrected Works Cited</button>'; $("[data-use]", w2).addEventListener("click", function () { p.worksCited = sortWC(parts[1].split(/\n+/).map(function (x) { return x.trim(); }).filter(Boolean)).join("\n"); syncRefs(); save(); closeSheet(); render(); }); }
          }).catch(function (er) { $(".ed-body", w2).innerHTML = '<p class="j-hint">Gemini didn\'t answer: ' + esc(er.message) + "</p>"; });
      }
    };
  }
  function readFormat(page, lang) {
    var p = W.paper, changed = false;
    $$(".mla-line", page).forEach(function (el) { var k = el.getAttribute("data-m"), v = el.textContent.trim(); if ((p.mla[k] || "") !== v) { p.mla[k] = v; changed = true; } });
    var rh = $(".mla-runhead", page); if (rh) rh.textContent = ((p.mla.name || "").trim().split(/\s+/).pop() || "") + " 1";
    var tt = $(".mla-title", page), tv = tt.textContent.trim();
    if (lang === "en") { if ((p.title_en || "") !== tv) { p.title_en = tv; changed = true; } } else if (tv && p.title !== tv) { p.title = tv; changed = true; var ti = $(".wr-title"); if (ti) ti.value = tv; }
    $$(".mla-body p[data-id]", page).forEach(function (el) {
      var b = p.blocks.filter(function (x) { return x.id === el.getAttribute("data-id"); })[0]; if (!b) return;
      var head = b.head || isHead(b.text), t = readRich(el); if (head) t = (b.text.match(/^#+\s*/) || ["## "])[0] + t;
      if (lang === "en") { var en = p.english[b.id] || {}; if (en.en !== t) { p.english[b.id] = { en: t, zh: b.text, by: "me" }; changed = true; } }
      else if (b.text !== t) { b.text = t; b.by = "me"; changed = true; }
    });
    var wc = $$(".mla-wc p", page).map(readRich).filter(Boolean);
    if (!wc.length) { var raw = $(".mla-wc", page).innerText || ""; wc = raw.split(/\n+/).map(function (x) { return x.trim(); }).filter(Boolean); }
    if (wc.join("\n") !== (p.worksCited || worksCited().join("\n"))) { p.worksCited = wc.join("\n"); syncRefs(); changed = true; }
    if (changed) save(); else setStatus(W.status === "Typing…" ? "✓ Saved" : W.status);
  }
  function applyFixes(fixes, lang) {
    var p = W.paper; remember();
    p.blocks.forEach(function (bl) {
      fixes.forEach(function (x) {
        if (lang === "en") { var en = p.english[bl.id]; if (en && en.en && en.en.indexOf(x.found) > -1) en.en = en.en.split(x.found).join(x.fix); }
        else if (bl.text.indexOf(x.found) > -1) bl.text = bl.text.split(x.found).join(x.fix);
      });
    });
    p.worksCited = worksCited().map(function (l) { fixes.forEach(function (x) { if (l === x.found) l = x.fix; else if (l.indexOf(x.found) > -1) l = l.split(x.found).join(x.fix); }); return l; }).join("\n");
    syncRefs(); save();
  }
  function portuguese(box) {
    var src = W.paper.blocks.map(function (b) { return b.text; }).join("\n") + "\n" + worksCited().join("\n");
    var list = A().portuguese(src);
    if (!list.length) { box.innerHTML = '<p class="empty">No Portuguese found.</p>'; return; }
    box.innerHTML = '<p class="j-hint">Checking…</p>';
    var t = list.join("\n");
    fetch("https://api.languagetool.org/v2/check", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: "language=" + encodeURIComponent(W.paper.pt || "pt-PT") + "&text=" + encodeURIComponent(t) })
      .then(function (r) { return r.json(); }).then(function (j) {
        var ms = (j.matches || []).filter(function (m) { return m.replacements && m.replacements.length; });
        box.innerHTML = ms.length ? '<ol class="wr-olist">' + ms.map(function (m, k) {
          return "<li><code>" + esc(t.substr(m.offset, m.length)) + "</code> → " + m.replacements.slice(0, 3).map(function (r, ri) { return '<button type="button" class="mini-btn" data-pt="' + k + '" data-r="' + ri + '">' + esc(r.value) + "</button>"; }).join("") + ' <span class="j-hint">' + esc(m.message) + "</span></li>";
        }).join("") + '</ol><p class="j-hint">Spelling from the 1820s may be flagged as old-fashioned — keep it in quotations.</p>' : '<p class="empty">No spelling problems found.</p>';
        box.onclick = function (e) {
          var b = e.target.closest("[data-pt]"); if (!b) return;
          var m = ms[+b.getAttribute("data-pt")], wrong = t.substr(m.offset, m.length), right = m.replacements[+b.getAttribute("data-r")].value;
          var line = t.slice(t.lastIndexOf("\n", m.offset) + 1, (t.indexOf("\n", m.offset) + 1 || t.length + 1) - 1), fixed = line.replace(wrong, right);
          remember();
          W.paper.blocks.forEach(function (bl) { if (bl.text.indexOf(line) > -1) bl.text = bl.text.split(line).join(fixed); });
          W.paper.worksCited = worksCited().map(function (l) { return l.split(line).join(fixed); }).join("\n");
          save(); b.closest("li").remove(); toast("“" + wrong + "” → “" + right + "”");
        };
      }).catch(function () { box.innerHTML = '<p class="j-hint">LanguageTool didn\'t answer. Try again in a minute.</p>'; });
  }

  /* ---------- Word file ---------- */
  function docx(mla, lang) {
    var p = W.paper;
    var paragraphs = p.blocks.filter(function (b) { return !b.ref && !REF.test(b.text) && !skip(b) && !(worksCited().indexOf(b.text) > -1 && p.blocks.findIndex(function (x) { return REF.test(x.text); }) > -1 && p.blocks.indexOf(b) > p.blocks.findIndex(function (x) { return REF.test(x.text); })); })
      .map(function (b) { return lang === "en" ? ((p.english[b.id] || {}).en || "") : b.text; }).filter(Boolean);
    var go = function () {
      var name = (p.mla.name || "").trim();
      window.AlyxDocx.build({ title: lang === "en" && p.title_en ? p.title_en : p.title, paragraphs: paragraphs, mla: mla ? { name: name, lastName: name.split(/\s+/).pop(), instructor: p.mla.instructor, course: p.mla.course, date: p.mla.date || mlaDate() } : null,
        worksCited: mla ? worksCited() : null }).then(function (blob) {
        var a = document.createElement("a"); a.href = URL.createObjectURL(blob);
        a.download = (p.title || "article").replace(/[\\/:*?"<>|]+/g, " ") + (lang === "en" ? " (English)" : "") + (mla ? " MLA" : "") + ".docx";
        document.body.appendChild(a); a.click(); setTimeout(function () { a.remove(); }, 800);
      });
    };
    var root = (W.ctx && W.ctx.root) || "../";
    var need = [];
    if (!window.JSZip) need.push(root + "assets/js/vendor/jszip.min.js");
    if (!window.AlyxDocx) need.push(root + "assets/js/docx.js?v=2");
    need.reduce(function (pr, src) { return pr.then(function () { return new Promise(function (res) { var s = document.createElement("script"); s.src = src; s.onload = res; s.onerror = res; document.head.appendChild(s); }); }); }, Promise.resolve()).then(go);
  }

  /* ---------- Thesis & style ---------- */
  function settings() {
    var p = W.paper, ai = W.ai || {};
    var w = sheet("Thesis & style",
      '<label class="ed-field"><span class="ed-label">About this article — what it argues, who the people are, the key terms and what is new. Gemini reads this before every step.</span><textarea class="ed-input" data-s="brief" rows="9">' + esc(p.brief || "") + "</textarea></label>" +
      '<label class="ed-field"><span class="ed-label">Thesis — the argument everything serves</span><textarea class="ed-input" data-s="thesis" rows="3">' + esc(p.thesis) + "</textarea></label>" +
      '<label class="ed-field"><span class="ed-label">Key names and terms</span><input class="ed-input" data-s="keywords" value="' + esc(p.keywords) + '"></label>' +
      '<label class="ed-field"><span class="ed-label">Who reads it, and what they already know</span><input class="ed-input" data-s="readers" value="' + esc(p.readers) + '"></label>' +
      '<label class="ed-field"><span class="ed-label">Writing you like — passages whose style Gemini should keep (even if the content is old)</span><textarea class="ed-input" data-s="samples" rows="7">' + esc(p.samples) + "</textarea></label>" +
      '<div class="ed-row2"><label class="ed-field"><span class="ed-label">Gemini key (free at aistudio.google.com; kept privately)</span><input class="ed-input" type="password" data-a="gemini_key" value="' + esc(ai.gemini_key || "") + '"></label>' +
      '<label class="ed-field"><span class="ed-label">Gemini model</span><select class="ed-input" data-a="ai_model"><option value="pro"' + (pref() === "pro" ? " selected" : "") + '>Gemini Pro — best writing (falls back to Flash if your key can\'t use it)</option><option value="flash"' + (pref() !== "pro" ? " selected" : "") + ">Gemini Flash — faster</option></select></label></div>" +
      (p.aside.length ? '<h4 class="wr-sub">Kept aside (' + p.aside.length + ")</h4><p class=\"j-hint\">Chapters and paragraphs you deleted. Tap one to put it back.</p>" +
        p.aside.slice(-30).reverse().map(function (a, k) { return '<button type="button" class="wr-salt" data-back="' + (p.aside.length - 1 - k) + '">' + (a.why === "chapter" ? "<b>Chapter" + (a.title ? " · " + esc(a.title) : "") + "</b> " : "") + esc(a.text.slice(0, 140)) + (a.text.length > 140 ? "…" : "") + "</button>"; }).join("") : ""));
    w.addEventListener("input", function (e) {
      var s = e.target.getAttribute("data-s"), a = e.target.getAttribute("data-a");
      if (s) { p[s] = e.target.value; save(); }
      if (a) { W.ai[a] = e.target.value.trim(); W.skip = {}; W.notedPro = false; clearTimeout(W.timers.ai); W.timers.ai = setTimeout(saveAI, 700); }
    });
    w.addEventListener("change", function (e) { var a = e.target.getAttribute("data-a"); if (a) { W.ai[a] = e.target.value.trim(); W.skip = {}; W.notedPro = false; saveAI(); } });
    w.addEventListener("click", function (e) {
      var b = e.target.closest("[data-back]"); if (!b) return;
      var a = p.aside.splice(+b.getAttribute("data-back"), 1)[0];
      p.deleted = p.deleted.filter(function (h) { return h !== hashText(a.text); });
      remember();
      if (a.why === "chapter") addChapter(a.title || "", splitMarkdown(a.text));
      else { var cs = chapters(), last = cs[cs.length - 1]; if (!last) last = { id: addChapter("", []).id, blocks: [] }; putChapter(last.id, last.blocks.concat([{ id: uid(), text: a.text, by: "paste", src: [], added: Date.now() }])); }
      save(); closeSheet(); W.step = 1; render(); toast(a.why === "chapter" ? "Chapter put back at the end." : "Put back at the end of the last chapter.");
    });
  }

  /* ---------- sheet ---------- */
  function sheet(title, html) {
    closeSheet();
    var wrap = document.createElement("div");
    wrap.className = "ed-sheet wr-sheet"; wrap.setAttribute("role", "dialog");
    wrap.innerHTML = '<div class="ed-panel"><header class="ed-head"><h2>' + esc(title) + '</h2><button type="button" class="ed-x" aria-label="Close">×</button></header><div class="ed-body">' + html +
      '</div><footer class="ed-foot"><span class="ed-status"></span><span class="ed-actions"></span></footer></div>';
    document.body.appendChild(wrap);
    document.documentElement.classList.add("lb-open");
    wrap.addEventListener("click", function (e) { if (e.target === wrap || e.target.classList.contains("ed-x")) closeSheet(); });
    return wrap;
  }
  function closeSheet() {
    var s = $(".wr-sheet"); if (s) s.remove();
    if (!$(".ed-sheet") && !$(".ed-write")) document.documentElement.classList.remove("lb-open");
    if (W.needRender) { W.needRender = false; render(); }
  }

  // leaving or hiding the page: everything is written down at once
  window.addEventListener("beforeunload", function () { if (W.paper) { flush(); W.paper.updated = Date.now(); saveNow(); try { localStorage.setItem("alyx-paper:" + W.paper.id, JSON.stringify(W.paper)); } catch (e) {} } });
  document.addEventListener("visibilitychange", function () { if (document.visibilityState === "hidden" && W.paper) { flush(); saveNow(); } });
  window.AlyxWriter = { mount: mount, _W: W, _chapters: chapters, _split: splitPasted, _segments: segments, _restore: restoreQuotes };
})();
