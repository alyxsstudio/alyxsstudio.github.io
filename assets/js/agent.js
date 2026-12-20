/* Alyx's Studio — the AI notebook at the top of the home page. Only for you; never on the website.
   Say (or type) whatever you feel like keeping — what you ate and how it tasted, your period and whether it
   hurts, your mood, a plan — and Gemini sorts it into your private journal (studio-drafts → journal/),
   one little picture per thing, so it shows on the Feed calendar too. What you said and what it answered
   are kept with the day. The card also tells you where you are in your cycle (an estimate). */
(function () {
  "use strict";
  var J = function () { return window.AlyxJournal.api; };
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function pad(n) { return (n < 10 ? "0" : "") + n; }
  function nowTime() { var d = new Date(); return pad(d.getHours()) + ":" + pad(d.getMinutes()); }
  var FLOWS = ["", "spotting", "light", "medium", "heavy"], PAINS = ["none", "mild", "moderate", "severe"];
  // tried in order: when one is busy or doesn't answer within 25 seconds, the next is asked
  var MODELS = ["gemini-flash-latest", "gemini-flash-lite-latest"];
  function gemini(k, body, i) {
    i = i || 0;
    var ctl = window.AbortController ? new AbortController() : null, timer = ctl && setTimeout(function () { ctl.abort(); }, 25000);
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
  var A = { ctx: null, ready: false, busy: false, rec: null, media: null, chunks: [], listening: false, text: "", reply: "", status: "", keyOpen: false, mode: "log" };
  try { A.mode = localStorage.getItem("alyx-agent-mode") === "hollow" ? "hollow" : "log"; } catch (e) {}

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

  /* ---------- loading: settings and the last six months (for the cycle) ---------- */
  function months() {
    var out = [], t = new Date();
    for (var i = 0; i <= 6; i++) { var d = new Date(t.getFullYear(), t.getMonth() - i, 1); out.push(d.getFullYear() + "-" + pad(d.getMonth() + 1)); }
    return out;
  }
  function load() {
    return J().loadSettings().then(function () { return Promise.all(months().map(J().loadMonth)); }).then(borrowKey).then(function () { A.ready = true; });
  }

  /* ---------- the card ---------- */
  var MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"], WD = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  function en(day) { var p = String(day).split("-"); return MON[+p[1] - 1] + " " + (+p[2]); }
  function cycleHTML() {
    var t = J().today(), p = J().periodInfo(t), add = J().addDays;
    if (!p.last) return bodyHTML() + '<p class="j-hint">Mention your period, a cold or anything about how you feel, and it is noted by itself; once a period is noted, your cycle shows here.</p>';
    var ov = add(p.next, -14), from = add(ov, -5), to = add(ov, 1), parts = [];
    if (p.inPeriod) parts.push("Period day " + p.dayN);
    else parts.push((p.dayN - 1) + " days since your last period (" + en(p.last) + ")");
    if (p.late <= 0) {
      if (t === ov) parts.push("ovulation may be today");
      else if (t >= from && t <= to) parts.push("likely fertile now (" + en(from) + "–" + en(to) + ")");
      else if (t < from) parts.push("fertile window around " + en(from) + "–" + en(to));
      parts.push("next period around " + en(p.next) + ", in " + (-p.late) + " days");
    } else parts.push(p.late + " days later than expected (" + en(p.next) + ")");
    return bodyHTML() + '<div class="j-row"><span class="j-c-l">🩸 Cycle</span><span class="j-hint j-period">' + esc(parts.join(" · ")) +
      " · " + (p.cycles ? "based on your average of " + p.avg + " days" : "counted as 28 days until more are noted") + "; an estimate only</span></div>";
  }
  // the body over the last week: being sick, pain, sleep… (whatever you mentioned)
  function bodyHTML() {
    var t = J().today(), seen = [], out = [];
    for (var i = 0; i < 7; i++) {
      var d = J().addDays(t, -i), x = J().day(d) || {};
      (x.log || []).forEach(function (l) {
        if (l.kind !== "body") return;
        var k = (l.emoji || "") + (l.text || "").slice(0, 6); if (seen.indexOf(k) > -1) return; seen.push(k);
        out.push(esc((l.emoji ? l.emoji + " " : "") + (l.text || "")) + " (" + (i === 0 ? "today" : i === 1 ? "yesterday" : en(d)) + ")");
      });
    }
    return out.length ? '<div class="j-row"><span class="j-c-l">Body</span><span class="j-hint">' + out.slice(0, 4).join(" · ") + "</span></div>" : "";
  }
  function todayHTML() {
    var x = J().day(J().today()) || {};
    var items = (x.log || []).map(function (l, i) {
      return '<li><span class="j-time">' + esc(l.t || "") + "</span><span>" + esc((l.emoji ? l.emoji + " " : "") + (l.text || "")) +
        '</span><span class="j-num"></span><button type="button" class="j-x" data-a="del" data-i="' + i + '" aria-label="Remove">×</button></li>';
    }).join("");
    return "<h4>Noted today</h4>" + (items ? '<ul class="j-list">' + items + "</ul>" : '<p class="j-hint">Nothing yet. Say whatever you feel like keeping; there is no need to note everything.</p>');
  }
  function keyHTML() {
    return "<h4>Gemini key</h4>" +
      '<p class="j-hint">To sort your notes, the notebook needs a Gemini key: make one for free at <a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener">aistudio.google.com/apikey</a> and paste it here. It is kept with your journal, in your private repository. With a free key, Google may use what you send to improve its models; with billing turned on for the key, it does not.</p>' +
      '<div class="j-add"><input class="ed-input" type="password" data-a-f="key" placeholder="Paste your Gemini key" autocomplete="off"><button type="button" class="pill solid" data-a="savekey">Save</button></div>';
  }
  function html() {
    var t = J().today(), d = new Date();
    if (!A.ready) return '<section class="j-day"><p class="j-hint">Opening your private notebook…</p></section>';
    if (J().failed()) return '<section class="j-day"><p class="j-hint">Your private notebook couldn\'t open. Check that you are signed in (open /admin once in this browser).</p></section>';
    var Speech = window.SpeechRecognition || window.webkitSpeechRecognition;
    var hollow = A.mode === "hollow";
    return '<section class="j-day ag" aria-label="Notebook">' +
      '<div class="j-head"><h3>' + WD[d.getDay()] + ", " + en(t) + ' · only you</h3><span class="j-status ag-status">' + esc(A.status) + "</span></div>" +
      '<div class="j-row"><button type="button" class="chip' + (hollow ? "" : " on") + '" data-a="mode" data-v="log">Notes</button>' +
        '<button type="button" class="chip' + (hollow ? " on" : "") + '" data-a="mode" data-v="hollow">Ask</button></div>' +
      (hollow ? '<p class="j-hint">Ask anything on your mind. Every question and answer is kept only in your private repository, apart from your notes; pick the day on the calendar to read them again.</p>' + hollowHTML() : cycleHTML()) +
      (key() && !A.keyOpen ? '<div class="j-add">' +
        '<button type="button" class="pill' + (A.listening ? " rec" : "") + '" data-a="mic">' + (A.listening ? "■ Done" : "🎙 Speak") + "</button>" +
        '<textarea class="ed-input ag-text" rows="2" data-a-f="text" placeholder="' + (hollow ? "Ask anything…" : "Say or type: lunch was Brazilian barbecue, three steaks, broccoli and rice, so good…") + '">' + esc(A.text) + "</textarea>" +
        '<button type="button" class="pill solid" data-a="send"' + (A.busy ? " disabled" : "") + ">" + (A.busy ? (hollow ? "Thinking…" : "Sorting…") : (hollow ? "Ask" : "Note it")) + "</button></div>" +
        (Speech || window.MediaRecorder ? "" : '<p class="j-hint">This browser can\'t record; you can type.</p>')
        : keyHTML()) +
      (!hollow && A.reply ? '<p class="ag-reply">' + esc(A.reply) + "</p>" : "") +
      (hollow ? "" : todayHTML()) +
      '<p class="j-hint"><a href="' + esc(A.ctx.root) + "daily/#" + t + '">See it on the calendar →</a>' + (key() ? ' · <button type="button" class="chip-ed" data-a="keyopen">Change key</button>' : "") + "</p></section>";
  }
  function paint() {
    var el = A.ctx && A.ctx.el; if (!el || !el.isConnected) return;
    var ta = el.querySelector(".ag-text"), focus = ta && document.activeElement === ta;
    el.innerHTML = html();
    wire(el);
    if (focus) { var n = el.querySelector(".ag-text"); if (n) { n.focus(); n.selectionStart = n.selectionEnd = n.value.length; } }
  }
  function status(t) { A.status = t; var s = A.ctx && A.ctx.el.querySelector(".ag-status"); if (s) s.textContent = t; }

  function wire(el) {
    var ta = el.querySelector(".ag-text");
    if (ta) {
      ta.oninput = function () { A.text = ta.value; };
      ta.onkeydown = function (e) { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); send(); } };
    }
    el.onclick = function (e) {
      var b = e.target.closest("[data-a]"); if (!b) return;
      var k = b.getAttribute("data-a");
      if (k === "mic") toggleMic();
      if (k === "mode") { A.mode = b.getAttribute("data-v"); try { localStorage.setItem("alyx-agent-mode", A.mode); } catch (x) {} A.status = ""; paint(); }
      if (k === "send") send();
      if (k === "keyopen") { A.keyOpen = true; paint(); }
      if (k === "savekey") {
        var v = (el.querySelector('[data-a-f="key"]') || {}).value || "";
        if (!v.trim()) return;
        J().settings().gemini_key = v.trim(); J().saveSettings(); A.keyOpen = false; status("✓ Key saved"); paint();
      }
      if (k === "delq") {
        var hx = J().dayW(J().today()); (hx.hollow || []).splice(+b.getAttribute("data-i"), 1); J().save(J().today()); paint(); redrawCalendar();
      }
      if (k === "del") {
        var x = J().dayW(J().today()); (x.log || []).splice(+b.getAttribute("data-i"), 1); J().save(J().today()); paint(); redrawCalendar();
      }
    };
  }
  function redrawCalendar() { if (A.ctx && A.ctx.redraw) A.ctx.redraw(); }

  /* ---------- listening: the browser writes down what you say; without that, a recording goes to Gemini ---------- */
  function toggleMic() {
    if (A.listening) return stopMic();
    var Speech = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (Speech) {
      var r = new Speech(), base = A.text ? A.text.replace(/\s*$/, "") + " " : "";
      r.lang = (J().settings() || {}).voice_lang || "zh-CN"; r.continuous = true; r.interimResults = true;
      r.onresult = function (e) {
        var done = "", now = "";
        for (var i = 0; i < e.results.length; i++) { if (e.results[i].isFinal) done += e.results[i][0].transcript; else now += e.results[i][0].transcript; }
        A.text = base + done + now;
        var ta = A.ctx.el.querySelector(".ag-text"); if (ta) ta.value = A.text;
      };
      r.onerror = function (e) { if (e.error === "not-allowed") status("Please allow the microphone for this site"); };
      r.onend = function () { var was = A.listening; A.listening = false; A.rec = null; paint(); if (was && A.text.trim()) send(); };
      try { r.start(); A.rec = r; A.listening = true; status("Listening… tap Done when you finish"); paint(); } catch (e) { status("The microphone didn't open"); }
      return;
    }
    if (!window.MediaRecorder || !navigator.mediaDevices) { status("This browser can't record; please type"); return; }
    navigator.mediaDevices.getUserMedia({ audio: true }).then(function (stream) {
      var m = new MediaRecorder(stream); A.chunks = [];
      m.ondataavailable = function (e) { if (e.data.size) A.chunks.push(e.data); };
      m.onstop = function () {
        stream.getTracks().forEach(function (t) { t.stop(); });
        var blob = new Blob(A.chunks, { type: m.mimeType || "audio/webm" });
        A.listening = false; A.media = null; paint();
        var fr = new FileReader();
        fr.onload = function () { send({ mime: (m.mimeType || "audio/webm").split(";")[0], data: String(fr.result).split(",")[1] }); };
        fr.readAsDataURL(blob);
      };
      m.start(); A.media = m; A.listening = true; status("Recording… tap Done when you finish"); paint();
    }).catch(function () { status("Please allow the microphone for this site"); });
  }
  function stopMic() {
    if (A.rec) { try { A.rec.stop(); } catch (e) {} return; }   // onend sends it
    if (A.media) { try { A.media.stop(); } catch (e) {} }
  }

  /* ---------- asking Gemini to sort it, then keeping it in the journal ---------- */
  function prompt() {
    var t = J().today(), x = J().day(t) || {}, p = J().periodInfo(t), set = J().settings() || {};
    return [
      "You keep Alyx's private daily notebook. She mostly speaks Chinese, sometimes English. Today is " + t + " (weekday " + new Date().getDay() + ", 0 = Sunday); the time now is " + nowTime() + ".",
      "Turn what she said into notebook entries. Keep her own words and details (what, how many, where, how it tasted or felt), written briefly in the language she used. Do not count calories, judge, or add advice she didn't ask for. Record only what she said.",
      "Each entry gets one fitting emoji (for food, the food itself, e.g. 🥩 for steak). kind is one of: food, drink, period, body, mood, plan, spend, note.",
      "Anything about her body or health — a cold, fever, cough, headache, stomach ache, cramps, allergies, feeling unwell or better again, sleep, bathroom — always becomes its own body entry, even when she mentions it in passing, with an emoji such as 🤧 🤒 🤕 😴 🚽. Say how it is (e.g. 感冒第二天，好多了).",
      "Dates such as 昨天 or 前天 are counted from today. If she says no time, leave time empty.",
      "Period: if she says it came or is on, set period with flow (spotting, light, medium or heavy; medium if she doesn't say) and pain (none, mild, moderate or severe) if she says. If she says it has ended, set flow to an empty string for that day.",
      "Mood: only if she expresses one, as one of 😄 🙂 😐 😔 😢 😠 😴 🤒.",
      "Spending: amount as a plain number; cat one of: " + (set.spend_cats || ["Other"]).join(", ") + ".",
      "Water: only if she says how many cups or glasses.",
      "reply: one or two short, warm sentences in the language she used. If she asks something, wants a summary or a plan, answer it there briefly and also add one plan entry that keeps the summary.",
      "Already noted today: " + JSON.stringify((x.log || []).map(function (l) { return l.text; })) + ". Her cycle (estimate): " + JSON.stringify({ last: p.last || null, avg: p.avg, next: p.next || null }) + ".",
      'Answer with JSON only: {"heard": "what she said, written out", "reply": "...", "items": [{"day": "YYYY-MM-DD", "time": "HH:MM or empty", "kind": "...", "emoji": "...", "text": "..."}], "period": null or {"day": "YYYY-MM-DD", "flow": "...", "pain": "..."}, "mood": null or {"day": "YYYY-MM-DD", "emoji": "..."}, "spend": [{"day": "YYYY-MM-DD", "amount": 0, "cat": "...", "note": "..."}], "water": null or {"day": "YYYY-MM-DD", "cups": 0}}'
    ].join("\n");
  }
  /* ---------- the tree hollow: ask anything; the conversation is kept with the day, apart from the notes ---------- */
  function fmt(t) {   // the answer as simple paragraphs, lists and bold (escaped first)
    return esc(t).split(/\n{2,}/).map(function (p) {
      p = p.replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>");
      if (/^\s*([-*•]|\d+[.、])\s/m.test(p) && p.split("\n").length > 1) return "<ul>" + p.split("\n").map(function (l) { return "<li>" + l.replace(/^\s*([-*•]|\d+[.、])\s*/, "") + "</li>"; }).join("") + "</ul>";
      return "<p>" + p.replace(/\n/g, "<br>") + "</p>";
    }).join("");
  }
  function hollowHTML() {
    var x = J().day(J().today()) || {}, h = x.hollow || [];
    if (!h.length) return '<p class="j-hint">Nothing asked today yet.</p>';
    return '<ul class="j-list ag-thread">' + h.map(function (m, i) {
      return '<li><span class="j-time">' + esc(m.t || "") + '</span><span class="ag-qa"><b>' + esc(m.q || "") + "</b>" + (m.a ? '<span class="ag-a">' + fmt(m.a) + "</span>" : "") +
        '</span><span class="j-num"></span><button type="button" class="j-x" data-a="delq" data-i="' + i + '" aria-label="Remove">×</button></li>';
    }).join("") + "</ul>";
  }
  // what was asked before (today first, then the last days), so it can follow the thread
  function history() {
    var out = [], t = J().today();
    for (var i = 7; i >= 0; i--) { var d = J().addDays(t, -i), x = J().day(d); ((x && x.hollow) || []).forEach(function (m) { out.push({ d: d, q: m.q, a: m.a }); }); }
    return out.slice(-12);
  }
  function ask(said, audio) {
    var k = key();
    A.busy = true; status("Thinking…"); paint();
    var past = history().map(function (m) { return [{ role: "user", parts: [{ text: "(" + m.d + ") " + m.q }] }, { role: "model", parts: [{ text: m.a || "" }] }]; }).reduce(function (a, b) { return a.concat(b); }, []);
    var sys = "You are Alyx's private, thoughtful companion — a tree hollow (树洞) she can ask anything. She is a literary scholar who writes fiction and lives a full, travelling life. " +
      "Answer in the language she uses (usually Chinese), honestly and warmly, like a wise friend who knows a lot: give real substance, say plainly when you are unsure, and don't flatter. " +
      "Keep it readable: short paragraphs, a short list when it helps. If what she says suggests she may be in danger or in crisis, gently encourage her to reach someone she trusts or local emergency help. Today is " + J().today() + ".";
    var mine = audio ? { role: "user", parts: [{ text: "(Spoken; first write out what she asked on the first line as 'Q: …', then answer.)" }, { inline_data: { mime_type: audio.mime, data: audio.data } }] } : { role: "user", parts: [{ text: said }] };
    gemini(k, { systemInstruction: { parts: [{ text: sys }] }, contents: past.concat([mine]), generationConfig: { temperature: 0.7 } })
      .then(function (j) {
        var ans = (((j.candidates || [])[0] || {}).content || { parts: [] }).parts.map(function (p) { return p.text || ""; }).join("").trim();
        var q = said;
        if (audio) { var m = /^Q:\s*(.+)\n/.exec(ans); if (m) { q = m[1].trim(); ans = ans.slice(m[0].length).trim(); } else q = "(spoken)"; }
        return J().loadMonth(J().today().slice(0, 7)).then(function () {
          var x = J().dayW(J().today()); (x.hollow = x.hollow || []).push({ t: nowTime(), q: q.slice(0, 4000), a: ans.slice(0, 20000) });
          J().save(J().today());
        });
      })
      .then(function () { A.text = ""; A.busy = false; status("✓ Kept privately"); paint(); redrawCalendar(); })
      .catch(function (e) {
        console.error(e); A.busy = false;
        status(e.status === 400 || e.status === 403 ? "The Gemini key didn't work: tap Change key" : "Gemini is busy right now. Your question is still here; try Ask again in a moment");
        paint();
      });
  }
  function send(audio) {
    var said = (A.text || "").trim();
    if (A.busy || (!said && !audio)) return;
    var k = key(); if (!k) { A.keyOpen = true; paint(); return; }
    if (A.mode === "hollow") return ask(said, audio);
    A.busy = true; status("Sorting…"); paint();
    var parts = [{ text: prompt() }, audio ? { inline_data: { mime_type: audio.mime, data: audio.data } } : { text: "She said: " + said }];
    gemini(k, { contents: [{ role: "user", parts: parts }], generationConfig: { temperature: 0.3, responseMimeType: "application/json" } })
      .then(function (j) {
        var txt = ((j.candidates || [])[0] || {}).content.parts.map(function (p) { return p.text || ""; }).join("");
        var res = JSON.parse(txt.match(/\{[\s\S]*\}/)[0]);
        return keep(res, said || res.heard || "");
      })
      .then(function (n) { A.text = ""; A.busy = false; status(n ? "✓ " + n + (n === 1 ? " note" : " notes") + " kept privately" : "✓ Saved"); paint(); redrawCalendar(); })
      .catch(function (e) {
        console.error(e); A.busy = false;
        status(e.status === 400 || e.status === 403 || /API key/.test(String(e.message)) ? "The Gemini key didn't work: tap Change key" : "Gemini is busy right now. Your words are still here; try Note it again in a moment");
        paint();
      });
  }
  function okDay(d) {
    var t = J().today();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d || "")) return t;
    var diff = J().diffDays(d, t);
    return diff >= 0 && diff <= 60 ? d : t;   // only today or the past two months
  }
  function keep(res, said) {
    var t = J().today(), now = nowTime(), days = {}, n = 0;
    var mark = function (d) { days[d] = 1; return J().dayW(d); };
    var all = [].concat(res.items || [], res.period ? [res.period] : [], res.mood ? [res.mood] : [], res.spend || [], res.water ? [res.water] : []);
    var need = {}; all.forEach(function (x) { need[okDay(x.day).slice(0, 7)] = 1; }); need[t.slice(0, 7)] = 1;
    return Promise.all(Object.keys(need).map(J().loadMonth)).then(function () {
      (res.items || []).forEach(function (it) {
        if (!it || !it.text) return;
        var d = okDay(it.day), x = mark(d);
        (x.log = x.log || []).push({ t: it.time || (d === t ? now : ""), kind: it.kind || "note", emoji: it.emoji || "", text: String(it.text).slice(0, 500) });
        n++;
      });
      if (res.period && FLOWS.indexOf(res.period.flow == null ? "" : res.period.flow) > -1) {
        var px = mark(okDay(res.period.day)); px.period = res.period.flow || "";
        if (PAINS.indexOf(res.period.pain) > -1) px.pain = res.period.pain;
      }
      if (res.mood && J().MOODS.indexOf(res.mood.emoji) > -1) mark(okDay(res.mood.day)).mood = res.mood.emoji;
      (res.spend || []).forEach(function (s) { var a = parseFloat(s.amount); if (!a) return; var x = mark(okDay(s.day)); (x.spend = x.spend || []).push({ amount: a, cat: s.cat || "Other", note: s.note || "" }); });
      if (res.water && +res.water.cups > 0) { var wx = mark(okDay(res.water.day)); wx.water = (wx.water || 0) + Math.round(+res.water.cups); }
      // what you said and what it answered stay with today
      var tx = mark(t); (tx.chat = tx.chat || []).push({ t: now, q: said.slice(0, 2000), a: String(res.reply || "").slice(0, 1000) });
      A.reply = res.reply || "";
      Object.keys(days).forEach(function (d) { J().save(d); });
      return n;
    });
  }

  function mount(ctx) {
    A.ctx = ctx;
    if (A.ready) return paint();
    ctx.el.innerHTML = html();
    load().then(paint).catch(function () { A.ready = true; paint(); });
  }
  window.AlyxAgent = { mount: mount };
})();
