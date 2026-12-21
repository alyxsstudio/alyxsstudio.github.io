/* Alyx's Studio — your notebook on the home page. Only for you; never on the website.
   Notes (right of the calendar): what you type or say is kept word for word, at the time you enter it — no
   answer, no rewriting. In the background Gemini only picks the little pictures for the calendar (🩸 when
   your period comes, 🥩 for steak, 🤧 for a cold…), so a day shows at a glance what it held.
   Ask (under the calendar): a private place to ask anything; it answers. The questions stay out of sight:
   pick a day on the calendar to see a short summary of what you asked and worked on that day, and open it
   to read the questions and answers. Everything is kept in your private repository (studio-drafts → journal/). */
(function () {
  "use strict";
  var J = function () { return window.AlyxJournal.api; };
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function pad(n) { return (n < 10 ? "0" : "") + n; }
  function nowTime() { var d = new Date(); return pad(d.getHours()) + ":" + pad(d.getMinutes()); }
  var MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"], WD = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  function en(day) { var p = String(day).split("-"); return MON[+p[1] - 1] + " " + (+p[2]); }
  var FLOWS = ["", "spotting", "light", "medium", "heavy"], PAINS = ["none", "mild", "moderate", "severe"];

  /* ---------- Gemini: tried in order; when one is busy or doesn't answer within 12 seconds, the next ---------- */
  var MODELS = ["gemini-flash-latest", "gemini-flash-lite-latest"];
  function gemini(k, body, i) {
    i = i || 0;
    var ctl = window.AbortController ? new AbortController() : null, timer = ctl && setTimeout(function () { ctl.abort(); }, 12000);
    return fetch("https://generativelanguage.googleapis.com/v1beta/models/" + MODELS[i] + ":generateContent", {
      method: "POST", headers: { "Content-Type": "application/json", "x-goog-api-key": k }, body: JSON.stringify(body), signal: ctl && ctl.signal
    }).then(function (r) {
      clearTimeout(timer);
      return r.json().catch(function () { return {}; }).then(function (j) {
        if (r.ok) return j;
        var e = new Error((j.error && j.error.message) || String(r.status)); e.status = r.status; throw e;
      });
    }, function (e) { clearTimeout(timer); e.status = e.status || 0; throw e; })
      .catch(function (e) {
        var busy = !e.status || e.status === 429 || e.status >= 500 || e.status === 404;
        if (busy && i + 1 < MODELS.length) return gemini(k, body, i + 1);
        throw e;
      });
  }
  function textOf(j) { return ((((j.candidates || [])[0] || {}).content || { parts: [] }).parts || []).map(function (p) { return p.text || ""; }).join("").trim(); }
  function jsonOf(j) { return JSON.parse(textOf(j).match(/\{[\s\S]*\}/)[0]); }

  var A = { ctx: null, ready: false, keyOpen: false, last: null,
    notes: { text: "", busy: false, status: "" }, ask: { text: "", busy: false, status: "" }, mic: null };

  /* ---------- the Gemini key: kept with the journal settings, in your private repository ---------- */
  function key() { return ((J().settings() || {}).gemini_key) || ""; }
  // the Thesis keeps a copy of the key in this browser; use it when the journal has none (never creates that store)
  function borrowKey() {
    if (key() || !indexedDB.databases) return Promise.resolve(key());
    return indexedDB.databases().then(function (list) {
      if (!list.some(function (d) { return d.name === "alyx-thesis"; })) return "";
      return new Promise(function (res) {
        var r = indexedDB.open("alyx-thesis");
        r.onsuccess = function () {
          try {
            var q = r.result.transaction("kv").objectStore("kv").get("ai");
            q.onsuccess = function () { var k = q.result && q.result.gemini_key; if (k) { J().settings().gemini_key = k; J().saveSettings(); } res(k || ""); };
            q.onerror = function () { res(""); };
          } catch (e) { res(""); }
        };
        r.onerror = function () { res(""); };
      });
    }).catch(function () { return ""; });
  }
  function months(back) {
    var out = [], t = new Date();
    for (var i = 0; i <= back; i++) { var d = new Date(t.getFullYear(), t.getMonth() - i, 1); out.push(d.getFullYear() + "-" + pad(d.getMonth() + 1)); }
    return out;
  }
  function load() {
    return J().loadSettings().then(function () { return Promise.all(months(6).map(J().loadMonth)); }).then(borrowKey).then(function () { A.ready = true; });
  }

  /* ---------- what your mail and calendar say (from the mini-program in your Google account) ----------
     journal/sources/YYYY-MM.json: per day, per account { mail: { received, sent, min }, events: [{ t, title, kind, where }] } */
  var SRC = {};
  function loadSources() {
    var out = [], t = new Date();
    for (var i = -1; i <= 3; i++) { var d = new Date(t.getFullYear(), t.getMonth() + i, 1); out.push(d.getFullYear() + "-" + pad(d.getMonth() + 1)); }
    return Promise.all(out.map(function (m) {
      return window.AlyxEditor.priv.read("journal/sources/" + m + ".json").then(function (r) { SRC[m] = (r && r.data && r.data.days) || {}; }).catch(function () { SRC[m] = {}; });
    }));
  }
  var KIND = { flight: "✈️", stay: "🏨", meeting: "💻", event: "📅" };
  function srcDay(d) {
    var x = (SRC[d.slice(0, 7)] || {})[d] || {}, ev = [], mail = { received: 0, sent: 0, min: 0 }, any = false;
    Object.keys(x).forEach(function (acct) {
      (x[acct].events || []).forEach(function (e) { ev.push(e); });
      if (x[acct].mail) { any = true; ["received", "sent", "min"].forEach(function (k) { mail[k] += +x[acct].mail[k] || 0; }); }
    });
    ev.sort(function (a, b) { return (a.t || "") < (b.t || "") ? -1 : 1; });
    return { events: ev, mail: any ? mail : null };
  }
  function srcMarks(d) {
    var seen = {}, out = "";
    srcDay(d).events.forEach(function (e) { var m = KIND[e.kind] || "📅"; if (!seen[m] && Object.keys(seen).length < 2) { seen[m] = 1; out += '<span class="j-m" title="' + esc(e.title) + '">' + m + "</span>"; } });
    return out;
  }
  function eventLine(e) {
    return '<li><span class="j-time">' + esc(e.t || "") + "</span><span>" + (KIND[e.kind] || "📅") + " " + esc(e.title) + (e.where ? ' <span class="j-hint">· ' + esc(e.where) + "</span>" : "") + '</span><span class="j-num"></span><span></span></li>';
  }
  function srcHTML(d) {
    var s = srcDay(d), html = "";
    if (s.events.length) html += '<h4>Calendar</h4><ul class="j-list">' + s.events.map(eventLine).join("") + "</ul>";
    if (s.mail && (s.mail.sent || s.mail.received)) html += '<p class="j-hint">Email · ' + s.mail.sent + " sent · " + s.mail.received + " received · about " + (s.mail.min >= 60 ? Math.round(s.mail.min / 30) / 2 + " h" : s.mail.min + " min") + "</p>";
    return html;
  }
  // in the notes box: what is coming in the next seven days
  function comingHTML() {
    var t = J().today(), rows = [];
    for (var i = 0; i < 7 && rows.length < 3; i++) {
      var d = J().addDays(t, i);
      srcDay(d).events.forEach(function (e) { if (rows.length < 3) rows.push((i === 0 ? "Today" : i === 1 ? "Tomorrow" : WD[new Date(d + "T12:00").getDay()]) + (e.t ? " " + e.t : "") + " · " + (KIND[e.kind] || "📅") + " " + e.title); });
    }
    return rows.length ? '<div class="j-row"><span class="j-c-l">Coming up</span><span class="j-hint">' + rows.map(esc).join("<br>") + "</span></div>" : "";
  }

  /* ---------- notes (right of the calendar) ---------- */
  function cycleHTML() {
    var t = J().today(), p = J().periodInfo(t), add = J().addDays;
    if (!p.last) return "";
    var ov = add(p.next, -14), from = add(ov, -5), to = add(ov, 1), parts = [];
    if (p.inPeriod) parts.push("Period day " + p.dayN);
    else parts.push((p.dayN - 1) + " days since your last period (" + en(p.last) + ")");
    if (p.late <= 0) {
      if (t === ov) parts.push("ovulation may be today");
      else if (t >= from && t <= to) parts.push("likely fertile now (" + en(from) + "–" + en(to) + ")");
      else if (t < from) parts.push("fertile window around " + en(from) + "–" + en(to));
      parts.push("next period around " + en(p.next) + ", in " + (-p.late) + " days");
    } else parts.push(p.late + " days later than expected (" + en(p.next) + ")");
    return '<div class="j-row"><span class="j-c-l">🩸 Cycle</span><span class="j-hint j-period">' + esc(parts.join(" · ")) +
      " · " + (p.cycles ? "based on your average of " + p.avg + " days" : "counted as 28 days until more are noted") + "; an estimate only</span></div>";
  }
  // how you have been over the last week, from what you mentioned (a cold, a headache…)
  function bodyHTML() {
    var t = J().today(), seen = {}, out = [];
    for (var i = 0; i < 7; i++) {
      var d = J().addDays(t, -i), x = J().day(d) || {};
      (x.health || []).forEach(function (h) {
        if (!h.label || seen[h.label]) return; seen[h.label] = 1;
        out.push(esc((h.emoji ? h.emoji + " " : "") + h.label) + " (" + (i === 0 ? "today" : i === 1 ? "yesterday" : en(d)) + ")");
      });
    }
    return out.length ? '<div class="j-row"><span class="j-c-l">Body</span><span class="j-hint">' + out.slice(0, 4).join(" · ") + "</span></div>" : "";
  }
  function noteLine(l, i, canDelete, d) {
    var pics = (l.emojis || (l.emoji ? [l.emoji] : [])).join("");
    return '<li><span class="j-time">' + esc(l.t || "") + "</span><span>" + esc(l.text || "") + (pics ? " " + esc(pics) : "") +
      '</span><span class="j-num"></span>' + (canDelete ? '<button type="button" class="j-x" data-a="del" data-i="' + i + '"' + (d ? ' data-d="' + d + '"' : "") + ' aria-label="Remove">×</button>' : "<span></span>") + "</li>";
  }
  function micBtn(box) {
    var on = A.mic && A.mic.box === box;
    return '<button type="button" class="pill ag-mic' + (on ? " rec" : "") + '" data-a="mic" data-box="' + box + '">' + (on ? "■ Done" : "🎙 Speak") + "</button>";
  }
  // the writing box, with Speak in its bottom-right corner
  function field(box, rows, ph) {
    return '<div class="ag-field"><textarea class="ed-input ag-text" rows="' + rows + '" data-box="' + box + '" placeholder="' + ph + '">' + esc(A[box].text) + "</textarea>" + micBtn(box) + "</div>";
  }
  function keyHTML() {
    return "<h4>Gemini key</h4>" +
      '<p class="j-hint">From <a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener">aistudio.google.com/apikey</a>. Kept in your private repository.</p>' +
      '<div class="j-add"><input class="ed-input" type="password" data-a-f="key" placeholder="Paste your Gemini key" autocomplete="off"><button type="button" class="pill solid" data-a="savekey">Save</button></div>';
  }
  function notesHTML() {
    var t = J().today(), d = new Date(), N = A.notes;
    if (!A.ready) return '<p class="j-hint">Opening your notes…</p>';
    if (J().failed()) return '<p class="j-hint">Your notes couldn\'t open. Check that you are signed in (open /admin once in this browser).</p>';
    var x = J().day(t) || {}, log = x.log || [];
    return '<section class="ag-part" aria-label="Notes">' +
      '<div class="j-head"><h3>' + WD[d.getDay()] + ", " + en(t) + '</h3><span class="j-status" data-st="notes">' + esc(N.status) + "</span></div>" +
      comingHTML() + cycleHTML() + bodyHTML() +
      '<div class="ag-write">' + field("notes", 3, "Note…") +
        '<button type="button" class="pill solid" data-a="send" data-box="notes"' + (N.busy ? " disabled" : "") + ">Save</button></div>" +
      (A.keyOpen || !key() ? keyHTML() : "") + "</section>";
  }

  /* ---------- ask (under the calendar): only the answer you just got shows here ---------- */
  function fmt(t) {   // the answer as simple paragraphs, lists and bold (escaped first)
    return esc(t).split(/\n{2,}/).map(function (p) {
      p = p.replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>");
      if (/^\s*([-*•]|\d+[.、])\s/m.test(p) && p.split("\n").length > 1) return "<ul>" + p.split("\n").map(function (l) { return "<li>" + l.replace(/^\s*([-*•]|\d+[.、])\s*/, "") + "</li>"; }).join("") + "</ul>";
      return "<p>" + p.replace(/\n/g, "<br>") + "</p>";
    }).join("");
  }
  function qaLine(m) {
    return '<li><span class="j-time">' + esc(m.t || "") + '</span><span class="ag-qa"><b>' + esc(m.q || "") + "</b>" + (m.a ? '<span class="ag-a">' + fmt(m.a) + "</span>" : "") +
      '</span><span class="j-num"></span><span></span></li>';
  }
  function askHTML() {
    if (!A.ready || J().failed()) return "";
    return '<button type="button" class="ag-bar" data-a="chat" aria-label="Ask your assistant">' +
      '<img src="' + esc(A.ctx.root) + 'assets/img/smiley.png" alt="" width="36" height="36"><span>Ask anything…</span></button>';
  }
  // the chat: full screen, today's questions and answers, nothing else
  function chatHTML() {
    var Q = A.ask, h = (J().day(J().today()) || {}).hollow || [];
    var me = esc(A.ctx.root) + "assets/img/smiley.png";
    return '<div class="ag-chat-in" role="dialog" aria-modal="true" aria-label="Assistant">' +
      '<header class="ag-chat-head"><img src="' + me + '" alt="" width="32" height="32"><b>Assistant</b><span class="j-status" data-st="ask">' + esc(Q.status) + '</span>' +
        '<button type="button" class="chip-ed" data-a="keyopen">Key</button><button type="button" class="ag-chat-x" data-a="chatclose" aria-label="Close">×</button></header>' +
      '<div class="ag-chat-body">' + h.map(function (m) {
        return '<div class="ag-msg me"><div class="ag-bub">' + esc(m.q || "") + '</div></div>' +
          (m.a ? '<div class="ag-msg"><img src="' + me + '" alt="" width="28" height="28"><div class="ag-bub">' + fmt(m.a) + "</div></div>" : "");
      }).join("") + (Q.busy && Q.pending ? '<div class="ag-msg me"><div class="ag-bub">' + esc(Q.pending) + "</div></div>" : "") + (Q.busy ? '<div class="ag-msg"><img src="' + me + '" alt="" width="28" height="28"><div class="ag-bub ag-dots">…</div></div>' : "") + "</div>" +
      (A.keyOpen || !key() ? '<div class="ag-chat-key">' + keyHTML() + "</div>" : "") +
      '<div class="ag-chat-bar">' + field("ask", 2, "Ask…") +
        '<button type="button" class="pill solid" data-a="send" data-box="ask"' + (Q.busy ? " disabled" : "") + ">Send</button></div></div>";
  }
  function openChat() {
    var c = document.getElementById("ag-chat");
    if (!c) { c = document.createElement("div"); c.id = "ag-chat"; c.className = "ag-chat"; document.body.appendChild(c); }
    c.hidden = false; document.documentElement.classList.add("lb-open");
    paintChat(true);
  }
  function closeChat() { var c = document.getElementById("ag-chat"); if (c) c.hidden = true; document.documentElement.classList.remove("lb-open"); if (A.mic && A.mic.box === "ask") stopMic(); }
  function paintChat(focus) {
    var c = document.getElementById("ag-chat"); if (!c || c.hidden) return;
    var ta = c.querySelector(".ag-text"), had = focus || (ta && document.activeElement === ta);
    c.innerHTML = chatHTML(); wire(c);
    var body = c.querySelector(".ag-chat-body"); if (body) body.scrollTop = body.scrollHeight;
    if (had) { var n = c.querySelector(".ag-text"); if (n) { n.focus(); n.selectionStart = n.selectionEnd = n.value.length; } }
  }

  /* ---------- the day you picked on the calendar ---------- */
  /* ---------- the day you picked: a little notebook you leaf through ----------
     Pages, in order, only those the day has: the day written as a diary entry; notes and food; what you asked
     (keywords — tap one to read it); where you went (the map); work (calendar, email, computer time).
     Tap the page (or the arrows) to turn it. */
  var NB = { day: "", page: 0, open: -1, nomap: {} };
  function pagesOf(d) {
    var x = J().day(d) || {}, s = srcDay(d), act = J().activity(d), out = [];
    var hasNotes = (x.log || []).length || (x.food || []).length || (x.health || []).length || x.period || x.mood;
    var hasAsk = (x.hollow || []).length, hasWork = s.events.length || s.mail || act;
    if (hasNotes || hasAsk || hasWork || x.diary) out.push("diary");
    if (hasNotes) out.push("notes");
    if (hasAsk) out.push("asked");
    if (!NB.nomap[d]) out.push("where");   // dropped once we know the day has no map
    if (hasWork) out.push("work");
    return out;
  }
  function pageHTML(d, p) {
    var x = J().day(d) || {}, s = srcDay(d);
    if (p === "diary") {
      var dy = x.diary && x.diary.text;
      return "<h4>The day</h4>" + (dy ? '<div class="nb-diary">' + fmt(dy) + "</div>" : '<p class="j-hint nb-wait">' + (key() ? "Writing the day…" : "Add a Gemini key to have the day written out.") + "</p>");
    }
    if (p === "notes") {
      var body = (x.health || []).map(function (h) { return esc((h.emoji ? h.emoji + " " : "") + h.label); }).join(" · ");
      return "<h4>Notes</h4>" + (x.period ? '<p class="j-hint">🩸 Period' + (x.pain ? " · cramps " + esc(x.pain) : "") + "</p>" : "") + (body ? '<p class="j-hint">' + body + "</p>" : "") +
        ((x.log || []).length ? '<ul class="j-list">' + x.log.map(function (l, i) { return noteLine(l, i, true, d); }).join("") + "</ul>" : "");
    }
    if (p === "asked") {
      var h = x.hollow || [], keys = (x.asksum && x.asksum.keys) || [];
      return "<h4>Asked</h4>" + sumHTML(x.asksum) + '<div class="nb-keys">' + h.map(function (m, i) {
        var k = keys[i] || String(m.q || "").slice(0, 14) + (String(m.q || "").length > 14 ? "…" : "");
        return '<button type="button" class="chip' + (NB.open === i ? " on" : "") + '" data-a="nbq" data-i="' + i + '">' + esc(k) + "</button>";
      }).join("") + "</div>" + (NB.open > -1 && h[NB.open] ? '<ul class="j-list ag-thread">' + qaLine(h[NB.open]) + "</ul>" : "");
    }
    if (p === "where") return '<h4>Where</h4><div class="pl-day"></div>';
    if (p === "work") {
      var act = J().activity(d);
      return "<h4>Work</h4>" + srcHTML(d).replace("<h4>Calendar</h4>", "") + (act ? J().activityHTML(act) : "");
    }
    return "";
  }
  function sumHTML(s) {
    if (!s) return "";
    var row = function (label, list) { return list && list.length ? '<div class="j-row"><span class="j-c-l">' + label + '</span><span class="j-hint">' + esc(list.join(" · ")) + "</span></div>" : ""; };
    return row("Work", s.work) + row("Life", s.life) + row("On your mind", s.mind);
  }
  function dayHTML(d) {
    var pages = pagesOf(d);
    if (NB.day !== d) { NB.day = d; NB.page = 0; NB.open = -1; }
    if (NB.page >= pages.length) NB.page = 0;
    var p = pages[NB.page];
    if (!p) return '<div class="nb"><div class="nb-rings" aria-hidden="true"></div><div class="nb-page"><p class="j-hint">Nothing kept on this day.</p></div></div>';
    return '<div class="nb" data-p="' + p + '"><div class="nb-rings" aria-hidden="true"></div>' +
      '<div class="nb-page" data-a="nbnext" title="Turn the page">' + pageHTML(d, p) + "</div>" +
      (pages.length > 1 ? '<div class="nb-turn"><button type="button" class="nb-arrow" data-a="nbprev" aria-label="Previous page">‹</button><button type="button" class="nb-arrow" data-a="nbnext" aria-label="Next page">›</button></div>' : "") + "</div>";
  }
  // the day written out, once its notes, questions and places are in (written again only when they change)
  var writing = {};
  function diary(d) {
    var x = J().day(d) || {}, s = srcDay(d), act = J().activity(d), k = key();
    if (!k || writing[d]) return;
    var facts = {
      notes: (x.log || []).map(function (l) { return (l.t ? l.t + " " : "") + l.text; }),
      food: (x.food || []).map(function (f) { return f.name; }), body: (x.health || []).map(function (h) { return h.label; }),
      period: x.period || "", mood: x.mood || "", asked: (x.asksum && x.asksum.keys) || (x.hollow || []).map(function (m) { return String(m.q).slice(0, 40); }),
      calendar: s.events.map(function (e) { return (e.t ? e.t + " " : "") + e.title + (e.where ? " (" + e.where + ")" : ""); }),
      email: s.mail, computer: act && act.kinds ? { workMin: act.kinds.work, restMin: act.kinds.rest, apps: (act.apps || []).slice(0, 5).map(function (a) { return a.name + " " + a.minutes + "m"; }) } : null
    };
    var sig = JSON.stringify(facts).length + ":" + (x.log || []).length + ":" + (x.hollow || []).length + ":" + s.events.length;
    if (x.diary && x.diary.sig === sig) return;
    if (!facts.notes.length && !facts.asked.length && !facts.calendar.length && !facts.email && !facts.computer) return;
    writing[d] = true;
    var p = "Write Alyx's diary entry for " + d + ", in Chinese, in her own voice (first person), 3 to 6 plain, warm sentences, like a page in a notebook. " +
      "Use only these facts; invent nothing; don't quote her questions word for word, only what they were about; numbers rounded. " +
      "The times in front of notes are when she wrote them, not when things happened: don't mention a time unless the note itself says one. Write dates the usual Chinese way (1月31日). No title, no date line.\n" + JSON.stringify(facts);
    gemini(k, { contents: [{ role: "user", parts: [{ text: p }] }], generationConfig: { temperature: 0.6 } }).then(function (j) {
      var t = textOf(j); if (!t) return;
      return J().loadMonth(d.slice(0, 7)).then(function () { J().dayW(d).diary = { sig: sig, text: t.slice(0, 2000) }; J().save(d); NB.day = ""; paint(); });
    }).catch(function () {}).then(function () { writing[d] = false; });
  }

  /* ---------- drawing ---------- */
  function paint() {
    var c = A.ctx; if (!c) return;
    [["notesEl", notesHTML], ["askEl", askHTML]].forEach(function (p) {
      var el = c[p[0]]; if (!el || !el.isConnected) return;
      var ta = el.querySelector(".ag-text"), focus = ta && document.activeElement === ta;
      el.innerHTML = p[1]();
      wire(el);
      if (focus) { var n = el.querySelector(".ag-text"); if (n) { n.focus(); n.selectionStart = n.selectionEnd = n.value.length; } }
    });
    if (c.dayEl && c.dayEl.isConnected && A.ready) {
      var dh = dayHTML(c.day);
      if (c.dayEl.getAttribute("data-shown") !== c.day + "|" + dh.length) {   // draw the day (and its map) only when it changed
        c.dayEl.innerHTML = dh; c.dayEl.setAttribute("data-shown", c.day + "|" + dh.length); wire(c.dayEl);
        var pl = c.dayEl.querySelector(".pl-day");
        if (pl && c.day) placesJS().then(function () { window.AlyxPlaces.dayInto(pl, c.day, c.root, function (has) { if (!has) { NB.nomap[c.day] = true; redrawDay(); } }); }).catch(function () {});
        if (c.day && c.dayEl.querySelector(".nb-wait")) diary(c.day);
        // a day asked before keywords existed: make them when its page is open
        var ax = J().day(c.day) || {};
        if (c.day && c.dayEl.querySelector('.nb[data-p="asked"]') && (ax.hollow || []).length && !(ax.asksum && ax.asksum.keys && ax.asksum.keys.length) && !writing["k" + c.day]) {
          writing["k" + c.day] = true; summarize(c.day).then(function () { NB.day = ""; redrawDay(); });
        }
        if (c.day && !J().activity(c.day)) J().loadActivity(c.day).then(function (a) { if (a) { NB.day = ""; c.dayEl.removeAttribute("data-shown"); paint(); } });
      }
    }
    paintChat();
  }
  function placesJS() {
    if (window.AlyxPlaces) return Promise.resolve();
    return new Promise(function (res, rej) { var s = document.createElement("script"); s.src = A.ctx.root + "assets/js/places.js?v=4"; s.onload = res; s.onerror = rej; document.head.appendChild(s); });
  }
  function redrawDay() { var c = A.ctx; if (c && c.dayEl) { c.dayEl.removeAttribute("data-shown"); paint(); } }
  function turn(n) {
    var c = A.ctx; if (!c || !c.day) return;
    var pages = pagesOf(c.day); NB.page = (NB.page + n + pages.length) % pages.length; NB.open = -1;
    var nb = c.dayEl && c.dayEl.querySelector(".nb"); if (nb) nb.classList.add(n > 0 ? "turn-next" : "turn-prev");
    setTimeout(redrawDay, 160);
  }
  function status(box, t) { A[box].status = t; var s = document.querySelector('[data-st="' + box + '"]'); if (s) s.textContent = t; }
  function redrawCalendar() { if (A.ctx && A.ctx.redraw) A.ctx.redraw(); }
  function wire(el) {
    var ta = el.querySelector(".ag-text");
    if (ta) {
      var box = ta.getAttribute("data-box");
      ta.oninput = function () { A[box].text = ta.value; };
      ta.onkeydown = function (e) {
        if (e.key === "Enter" && (e.metaKey || e.ctrlKey || (box === "ask" && !e.shiftKey && !e.isComposing))) { e.preventDefault(); send(box); }
        if (e.key === "Escape" && box === "ask") closeChat();
      };
    }
    el.onclick = function (e) {
      var b = e.target.closest("[data-a]"); if (!b) return;
      var k = b.getAttribute("data-a"), bx = b.getAttribute("data-box");
      if (k === "mic") toggleMic(bx);
      if (k === "send") send(bx);
      if (k === "keyopen") { A.keyOpen = !A.keyOpen; paint(); }
      if (k === "chat") openChat();
      if (k === "chatclose") closeChat();
      if (k === "savekey") {
        var v = (el.querySelector('[data-a-f="key"]') || {}).value || "";
        if (!v.trim()) return;
        J().settings().gemini_key = v.trim(); J().saveSettings(); A.keyOpen = false; status("notes", "✓ Key saved"); paint();
      }
      if (k === "nbnext" || k === "nbprev") { e.stopPropagation(); turn(k === "nbnext" ? 1 : -1); return; }
      if (k === "nbq") { e.stopPropagation(); var qi = +b.getAttribute("data-i"); NB.open = NB.open === qi ? -1 : qi; redrawDay(); return; }
      if (k === "del") { e.stopPropagation(); var dd = b.getAttribute("data-d") || J().today(), x = J().dayW(dd); (x.log || []).splice(+b.getAttribute("data-i"), 1); J().save(dd); NB.day = ""; redrawDay(); redrawCalendar(); }
    };
  }

  /* ---------- listening: the browser writes down what you say; without that, a recording goes to Gemini ---------- */
  function toggleMic(box) {
    if (A.mic) { var same = A.mic.box === box; stopMic(); if (same) return; }
    var Speech = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (Speech) {
      var r = new Speech(), S = A[box], base = S.text ? S.text.replace(/\s*$/, "") + " " : "";
      r.lang = (J().settings() || {}).voice_lang || "zh-CN"; r.continuous = true; r.interimResults = true;
      r.onresult = function (e) {
        var all = "";
        for (var i = 0; i < e.results.length; i++) all += e.results[i][0].transcript;
        S.text = base + all;
        var ta = document.querySelector('.ag-text[data-box="' + box + '"]'); if (ta) ta.value = S.text;
      };
      r.onerror = function (e) { if (e.error === "not-allowed") status(box, "Please allow the microphone for this site"); };
      r.onend = function () { var was = A.mic && A.mic.box === box; A.mic = null; paint(); if (was && S.text.trim()) send(box); };
      try { r.start(); A.mic = { box: box, rec: r }; status(box, "Listening… tap Done when you finish"); paint(); } catch (e) { status(box, "The microphone didn't open"); }
      return;
    }
    if (!window.MediaRecorder || !navigator.mediaDevices) { status(box, "This browser can't record; please type"); return; }
    navigator.mediaDevices.getUserMedia({ audio: true }).then(function (stream) {
      var m = new MediaRecorder(stream), chunks = [];
      m.ondataavailable = function (e) { if (e.data.size) chunks.push(e.data); };
      m.onstop = function () {
        stream.getTracks().forEach(function (t) { t.stop(); });
        A.mic = null; paint();
        var fr = new FileReader();
        fr.onload = function () { send(box, { mime: (m.mimeType || "audio/webm").split(";")[0], data: String(fr.result).split(",")[1] }); };
        fr.readAsDataURL(new Blob(chunks, { type: m.mimeType || "audio/webm" }));
      };
      m.start(); A.mic = { box: box, media: m }; status(box, "Recording… tap Done when you finish"); paint();
    }).catch(function () { status(box, "Please allow the microphone for this site"); });
  }
  function stopMic() {
    var m = A.mic; if (!m) return;
    if (m.rec) { try { m.rec.stop(); } catch (e) {} return; }   // onend saves it
    if (m.media) { try { m.media.stop(); } catch (e) {} }
  }

  /* ---------- saving a note: word for word now; the pictures for the calendar a moment later ---------- */
  function okDay(d) {
    var t = J().today();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d || "")) return t;
    var diff = J().diffDays(d, t);
    return diff >= 0 && diff <= 60 ? d : t;
  }
  function marksPrompt(text) {
    return [
      "Alyx wrote this note in her private diary (today is " + J().today() + "). Don't rewrite or answer it. Only return what the calendar needs:",
      "emojis: 1 to 3 emojis that show what the note is about (the food itself, e.g. 🥩 🥦 🍚; 🤧 for a cold; 😴 for sleep; ✈️ for a trip…).",
      "period: if she says her period came or is on, {day, flow: spotting|light|medium|heavy (medium if not said), pain: none|mild|moderate|severe (only if said)}; if she says it ended, flow \"\"; otherwise null.",
      "mood: only if she clearly expresses one, one of 😄 🙂 😐 😔 😢 😠 😴 🤒; otherwise null.",
      "health: anything about her body or health — a cold, fever, cough, headache, stomach ache, cramps, allergies, feeling better — as [{day, emoji, label}], label a few words in the note's language (e.g. 感冒, 嗓子疼); otherwise [].",
      "Dates such as 昨天 are counted from today.",
      'JSON only: {"emojis": [], "period": null, "mood": null, "health": []}',
      "The note: " + text
    ].join("\n");
  }
  function saveNote(said) {
    var t = J().today(), entry = { t: nowTime(), text: said.slice(0, 5000) };
    return J().loadMonth(t.slice(0, 7)).then(function () {
      var x = J().dayW(t); (x.log = x.log || []).push(entry); J().save(t);
      A.notes.text = ""; status("notes", "✓ Saved"); paint(); redrawCalendar();
      var k = key(); if (!k) return;
      // the little pictures, the period and how you feel: only for the calendar
      return gemini(k, { contents: [{ role: "user", parts: [{ text: marksPrompt(said) }] }], generationConfig: { temperature: 0.2, responseMimeType: "application/json" } })
        .then(function (j) {
          var res = jsonOf(j), days = {};
          days[t] = 1;
          entry.emojis = (res.emojis || []).filter(function (e) { return typeof e === "string" && e.length <= 8; }).slice(0, 3);
          var need = {}; [].concat(res.period ? [res.period] : [], res.mood ? [res.mood] : [], res.health || []).forEach(function (o) { need[okDay(o && o.day).slice(0, 7)] = 1; });
          return Promise.all(Object.keys(need).map(J().loadMonth)).then(function () {
            if (res.period && FLOWS.indexOf(res.period.flow == null ? "" : res.period.flow) > -1) {
              var pd = okDay(res.period.day), px = J().dayW(pd); days[pd] = 1; px.period = res.period.flow || "";
              if (PAINS.indexOf(res.period.pain) > -1) px.pain = res.period.pain;
            }
            if (res.mood && J().MOODS.indexOf(res.mood.emoji) > -1) { var md = okDay(res.mood.day); days[md] = 1; J().dayW(md).mood = res.mood.emoji; }
            (res.health || []).forEach(function (h) {
              if (!h || !h.label) return;
              var hd = okDay(h.day), hx = J().dayW(hd); days[hd] = 1;
              hx.health = (hx.health || []).filter(function (o) { return o.label !== h.label; }).concat([{ emoji: h.emoji || "", label: String(h.label).slice(0, 40) }]);
            });
            Object.keys(days).forEach(function (d) { J().save(d); });
            paint(); redrawCalendar();
          });
        }).catch(function (e) { console.warn("calendar pictures skipped", e); });
    });
  }

  /* ---------- asking ---------- */
  function history() {
    var out = [], t = J().today();
    for (var i = 7; i >= 0; i--) { var d = J().addDays(t, -i), x = J().day(d); ((x && x.hollow) || []).forEach(function (m) { out.push({ d: d, q: m.q, a: m.a }); }); }
    return out.slice(-12);
  }
  // a few keywords for the day: what you worked on, what you asked about life, what is on your mind
  function summarize(d) {
    var x = J().day(d), h = (x && x.hollow) || [];
    if (!h.length || !key()) return Promise.resolve();
    var p = "These are the questions Alyx asked an assistant on " + d + ". Group what they are about into keywords (2–6 words each, in the language of the questions), " +
      "without repeating the questions: work (her research, writing, academic or professional tasks), life (practical daily matters), mind (what she worries about or cares about). " +
      "Also give keys: one short keyword (2–6 words) for each question, in the same order. " +
      'Leave a group empty if nothing fits. JSON only: {"work": [], "life": [], "mind": [], "keys": []}\n\n' + h.map(function (m) { return "- " + m.q; }).join("\n");
    return gemini(key(), { contents: [{ role: "user", parts: [{ text: p }] }], generationConfig: { temperature: 0.2, responseMimeType: "application/json" } })
      .then(function (j) {
        var s = jsonOf(j), clean = function (l) { return (l || []).filter(function (v) { return typeof v === "string" && v.trim(); }).map(function (v) { return v.trim().slice(0, 60); }).slice(0, 6); };
        J().dayW(d).asksum = { work: clean(s.work), life: clean(s.life), mind: clean(s.mind), keys: (s.keys || []).map(function (v) { return String(v || "").trim().slice(0, 40); }) };
        J().save(d); paint();
      }).catch(function () {});
  }
  function ask(said, audio) {
    var k = key(), Q = A.ask;
    Q.busy = true; Q.pending = audio ? "🎙 …" : said; Q.text = ""; status("ask", "Thinking…"); paint();
    var past = history().map(function (m) { return [{ role: "user", parts: [{ text: "(" + m.d + ") " + m.q }] }, { role: "model", parts: [{ text: m.a || "" }] }]; }).reduce(function (a, b) { return a.concat(b); }, []);
    var sys = "You are Alyx's private, thoughtful companion — a tree hollow (树洞) she can ask anything, from her research and writing to daily life. She is a literary scholar who writes fiction and lives a full, travelling life. " +
      "Answer in the language she uses (usually Chinese), honestly and warmly, like a wise friend who knows a lot: give real substance, say plainly when you are unsure, and don't flatter. " +
      "Answer as a few short bullet points (usually 3 to 6, one line each), the most useful first; put any date or deadline at the front of its point (for example '1月5日起可以开始…'). No introduction and no closing remarks; write more only if she asks for detail. " +
      "If what she says suggests she may be in danger or in crisis, gently encourage her to reach someone she trusts or local emergency help. Today is " + J().today() + ".";
    var mine = audio ? { role: "user", parts: [{ text: "(Spoken; first write out what she asked on the first line as 'Q: …', then answer.)" }, { inline_data: { mime_type: audio.mime, data: audio.data } }] } : { role: "user", parts: [{ text: said }] };
    gemini(k, { systemInstruction: { parts: [{ text: sys }] }, contents: past.concat([mine]), generationConfig: { temperature: 0.7 } })
      .then(function (j) {
        var ans = textOf(j), q = said, t = J().today();
        if (audio) { var m = /^Q:\s*(.+)\n/.exec(ans); if (m) { q = m[1].trim(); ans = ans.slice(m[0].length).trim(); } else q = "(spoken)"; }
        return J().loadMonth(t.slice(0, 7)).then(function () {
          var item = { t: nowTime(), q: q.slice(0, 4000), a: ans.slice(0, 20000) }, x = J().dayW(t);
          (x.hollow = x.hollow || []).push(item); J().save(t); A.last = item;
          summarize(t);
        });
      })
      .then(function () { Q.busy = false; Q.pending = ""; status("ask", "✓ Kept privately"); paint(); redrawCalendar(); })
      .catch(function (e) {
        console.error(e); Q.busy = false;
        if (!audio && Q.pending && !Q.text) Q.text = Q.pending;   // not answered: your question goes back in the box
        Q.pending = "";
        status("ask", e.status === 400 || e.status === 403 ? "The Gemini key didn't work: change it in Notes" : "Gemini is busy right now. Your question is still here; try Ask again in a moment");
        paint();
      });
  }
  function send(box, audio) {
    var S = A[box], said = (S.text || "").trim();
    if (S.busy || (!said && !audio)) return;
    if (box === "ask") { if (!key()) { A.keyOpen = true; paint(); return; } return ask(said, audio); }
    if (audio) {   // a recording without the browser's own speech-to-text: Gemini writes it out, word for word
      if (!key()) { status("notes", "Recording needs a Gemini key; please type"); return; }
      S.busy = true; status("notes", "Writing it down…"); paint();
      return gemini(key(), { contents: [{ role: "user", parts: [{ text: "Write out exactly what is said, word for word, nothing else." }, { inline_data: { mime_type: audio.mime, data: audio.data } }] }] })
        .then(function (j) { S.busy = false; return saveNote(textOf(j)); })
        .catch(function () { S.busy = false; status("notes", "The recording couldn't be written out; please type"); paint(); });
    }
    saveNote(said);
  }

  function mount(ctx) {
    A.ctx = ctx;
    if (A.ready) return paint();
    if (ctx.notesEl) ctx.notesEl.innerHTML = notesHTML();
    // once your notes are loaded, the calendar is drawn again so their little pictures show on it
    load().then(loadSources).then(function () { paint(); redrawCalendar(); }).catch(function () { A.ready = true; paint(); });
  }
  window.AlyxAgent = { mount: mount, marks: function (d) { return A.ready ? srcMarks(d) : ""; } };
})();
