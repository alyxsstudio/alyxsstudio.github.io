/* Alyx's Studio — where you went, day by day. Only for you; never on the website.
   Google Maps on your iPhone keeps a Timeline of the places you visit and the ways you go between them. It keeps
   it only on the phone, so from time to time you export it there (profile picture → Settings → Personal content →
   Export Timeline data) and bring the file here. This page reads it in your browser and keeps, per day, the lines
   you travelled, the places you stayed and how you moved, in your private repository (studio-drafts →
   journal/places/YYYY-MM.json). Pick a day on the home calendar to see its map. */
(function () {
  "use strict";
  var E = function () { return window.AlyxEditor; };
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  var MONTHS = {};   // "YYYY-MM" → { days: {...} } once read

  /* ---------- reading Google's file (the iPhone's list and the Android-style "semanticSegments") ---------- */
  function ll(v) {
    if (!v) return null;
    if (typeof v === "object") v = v.latLng || v.LatLng || v.point || "";
    var m = /(-?\d+(?:\.\d+)?)\s*°?\s*,\s*(-?\d+(?:\.\d+)?)/.exec(String(v));
    return m ? [Math.round(+m[1] * 1e4) / 1e4, Math.round(+m[2] * 1e4) / 1e4] : null;   // about 10 m: enough for a street
  }
  function dayOf(t) { return String(t || "").slice(0, 10); }
  function mins(a, b) { var x = (Date.parse(b) - Date.parse(a)) / 60000; return isFinite(x) && x > 0 ? Math.round(x) : 0; }
  function hhmm(t) { var m = /T(\d\d:\d\d)/.exec(String(t || "")); return m ? m[1] : ""; }
  function parse(json) {
    var segs = Array.isArray(json) ? json : (json.semanticSegments || json.timelineObjects || []);
    var days = {};
    var D = function (d) { return days[d] || (days[d] = { paths: [], visits: [], moves: [] }); };
    segs.forEach(function (s) {
      var d = dayOf(s.startTime); if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return;
      if (s.timelinePath && s.timelinePath.length) {
        var line = s.timelinePath.map(function (p) { return ll(p.point || p); }).filter(Boolean);
        if (line.length > 1) D(d).paths.push(line);
      }
      if (s.visit) {
        var c = s.visit.topCandidate || {}, at = ll(c.placeLocation);
        if (at) D(d).visits.push({ at: at, from: hhmm(s.startTime), to: hhmm(s.endTime), min: mins(s.startTime, s.endTime), kind: String(c.semanticType || "").toLowerCase() });
      }
      if (s.activity) {
        var a = s.activity, t = (a.topCandidate || {}).type || "", st = ll(a.start), en = ll(a.end);
        D(d).moves.push({ type: String(t).toLowerCase().replace(/\s+/g, "_").replace(/^in_/, ""), km: Math.round((+a.distanceMeters || 0) / 100) / 10, min: mins(s.startTime, s.endTime) });
        if (st && en && !(s.timelinePath && s.timelinePath.length)) D(d).paths.push([st, en]);
      }
    });
    return days;
  }

  /* ---------- keeping it: one file per month in the private repository ---------- */
  function path(m) { return "journal/places/" + m + ".json"; }
  function loadMonth(m) {
    if (MONTHS[m]) return Promise.resolve(MONTHS[m]);
    return E().priv.read(path(m)).then(function (r) { MONTHS[m] = r ? r.data : { days: {} }; MONTHS[m]._sha = r && r.sha; return MONTHS[m]; })
      .catch(function () { return { days: {} }; });
  }
  function save(days, say) {
    var byMonth = {};
    Object.keys(days).forEach(function (d) { (byMonth[d.slice(0, 7)] = byMonth[d.slice(0, 7)] || {})[d] = days[d]; });
    var months = Object.keys(byMonth).sort(), done = 0;
    return months.reduce(function (chain, m) {
      return chain.then(function () { return loadMonth(m); }).then(function (cur) {
        Object.keys(byMonth[m]).forEach(function (d) { cur.days[d] = byMonth[m][d]; });   // a newer export replaces those days
        var sha = cur._sha; delete cur._sha;
        return E().priv.write(path(m), cur, sha).then(function (s) { cur._sha = s; say("Saved " + (++done) + " of " + months.length + " months…"); });
      });
    }, Promise.resolve()).then(function () { return { months: months.length, days: Object.keys(days).length }; });
  }

  /* ---------- the import sheet (Owner tools → Places) ---------- */
  function importInto(el, onDone) {
    el.innerHTML = '<p class="ed-text">On your iPhone: Google Maps → your profile picture → Settings → Personal content → <b>Export Timeline data</b>. Save the file (it is called location-history.json or Timeline.json) to iCloud Drive or AirDrop it to this computer, then choose it here. It is read on this computer and kept only in your private repository; doing it again later simply adds the newer days.</p>' +
      '<p><input type="file" accept=".json,application/json" class="pl-file"></p><p class="ed-text pl-say"></p>';
    var say = function (t) { el.querySelector(".pl-say").textContent = t; };
    el.querySelector(".pl-file").onchange = function (e) {
      var f = e.target.files && e.target.files[0]; if (!f) return;
      say("Reading " + f.name + "…");
      f.text().then(function (t) {
        var days = parse(JSON.parse(t)), n = Object.keys(days).length;
        if (!n) { say("That file has no days of Timeline in it. Check that it is the exported Timeline file."); return; }
        say("Found " + n + " days. Saving…");
        return save(days, say).then(function (r) { say("✓ " + r.days + " days kept privately. Pick a day on the home calendar to see its map."); if (onDone) onDone(); });
      }).catch(function (er) { console.error(er); say("That file couldn't be read: " + (er && er.message || "") ); });
    };
  }

  /* ---------- one day: a short line and a light map ---------- */
  var NAMES = { walking: "on foot", on_foot: "on foot", running: "running", cycling: "by bike", in_passenger_vehicle: "by car", passenger_vehicle: "by car", driving: "by car",
    bus: "by bus", in_bus: "by bus", subway: "by subway", train: "by train", tram: "by tram", flying: "by plane", ferry: "by boat", motorcycling: "by motorbike" };
  function summary(x) {
    var by = {}, out = 0, stops = 0;
    (x.moves || []).forEach(function (m) { var k = NAMES[m.type] || "moving"; by[k] = (by[k] || 0) + m.km; out += m.min; });
    (x.visits || []).forEach(function (v) { if (v.kind !== "home" && v.kind !== "inferred_home") { out += v.min; stops++; } });
    var parts = [];
    if (out) parts.push("Out about " + (out >= 60 ? Math.round(out / 30) / 2 + " h" : out + " min"));
    Object.keys(by).forEach(function (k) { if (by[k] >= 0.1) parts.push(Math.round(by[k] * 10) / 10 + " km " + k); });
    if (stops) parts.push(stops + (stops === 1 ? " stop" : " stops"));
    return parts.join(" · ");
  }
  function loadLeaflet(root) {
    if (window.L) return Promise.resolve();
    return new Promise(function (res, rej) {
      var css = document.createElement("link"); css.rel = "stylesheet"; css.href = root + "assets/js/vendor/leaflet/leaflet.css"; document.head.appendChild(css);
      var s = document.createElement("script"); s.src = root + "assets/js/vendor/leaflet/leaflet.js"; s.onload = res; s.onerror = rej; document.head.appendChild(s);
    });
  }
  function dayInto(el, day, root) {
    if (!el || !day) return;
    loadMonth(day.slice(0, 7)).then(function (m) {
      var x = m.days && m.days[day];
      if (!el.isConnected) return;
      if (!x || (!x.paths.length && !x.visits.length)) { el.innerHTML = ""; return; }
      el.innerHTML = '<h4>Where you went</h4><p class="j-hint">' + esc(summary(x)) + '</p><div class="pl-map" role="img" aria-label="Map of where you went"></div>';
      return loadLeaflet(root).then(function () {
        var box = el.querySelector(".pl-map"); if (!box) return;
        var map = window.L.map(box, { zoomControl: false, attributionControl: true, scrollWheelZoom: false });
        // OpenStreetMap, made pale and grey by the page's style so it sits quietly like the calendar
        window.L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19,
          attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' }).addTo(map);
        var ink = getComputedStyle(document.documentElement).getPropertyValue("--ink").trim() || "#111";
        var layers = [];
        x.paths.forEach(function (p) { layers.push(window.L.polyline(p, { color: ink, weight: 3, opacity: .7 })); });
        x.visits.forEach(function (v) { layers.push(window.L.circleMarker(v.at, { radius: 5, color: ink, weight: 1.5, fillColor: "#fff", fillOpacity: 1 }).bindTooltip((v.from && v.to ? v.from + "–" + v.to : "") + (v.min ? " · " + v.min + " min" : ""))); });
        var g = window.L.featureGroup(layers).addTo(map);
        map.fitBounds(g.getBounds().pad(0.15), { maxZoom: 15 });
      });
    }).catch(function () {});
  }

  window.AlyxPlaces = { importInto: importInto, dayInto: dayInto, parse: parse, summary: summary };
})();
