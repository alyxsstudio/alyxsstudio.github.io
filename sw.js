/* Alyx's Studio — the content is private.
   Everything written, drawn or uploaded lives in the private repository alyxsstudio/alyxsstudio (branch
   "site-data", rebuilt after every save). The public website is only the empty frame. This worker runs in
   the owner's browser: when the website doesn't have a file under /data/… or /assets/uploads/…, it fetches it
   from the private repository with this browser's GitHub sign-in. Nobody without that sign-in can see it.
   If the repository is made public again (and published as before), the website has the files itself and
   this worker simply passes them through. Pictures are kept in this browser after the first view. */
var REPO = "alyxsstudio/alyxsstudio", REF = "site-data", API = "https://api.github.com";
var CACHE = "alyx-private-v1";
var TOKEN = null;
var TYPES = { json: "application/json", webp: "image/webp", jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", gif: "image/gif",
  svg: "image/svg+xml", avif: "image/avif", pdf: "application/pdf", mp3: "audio/mpeg", m4a: "audio/mp4", wav: "audio/wav", ogg: "audio/ogg",
  mp4: "video/mp4", webm: "video/webm", mov: "video/quicktime", txt: "text/plain; charset=utf-8", md: "text/plain; charset=utf-8", vtt: "text/vtt" };

function db() {
  return new Promise(function (res) {
    try {
      var r = indexedDB.open("alyx-sw", 1);
      r.onupgradeneeded = function () { r.result.createObjectStore("kv"); };
      r.onsuccess = function () { res(r.result); };
      r.onerror = function () { res(null); };
    } catch (e) { res(null); }
  });
}
function getToken() {
  if (TOKEN !== null) return Promise.resolve(TOKEN);
  return db().then(function (d) {
    if (!d) return "";
    return new Promise(function (res) {
      try { var q = d.transaction("kv").objectStore("kv").get("token"); q.onsuccess = function () { TOKEN = q.result || ""; res(TOKEN); }; q.onerror = function () { res(""); }; }
      catch (e) { res(""); }
    });
  });
}
function setToken(t) {
  TOKEN = t || "";
  return db().then(function (d) {
    if (!d) return;
    return new Promise(function (res) {
      try { var tx = d.transaction("kv", "readwrite"); tx.objectStore("kv").put(TOKEN, "token"); tx.oncomplete = res; tx.onerror = res; } catch (e) { res(); }
    });
  }).then(function () { if (!TOKEN) return caches.delete(CACHE); });   // signed out: forget the pictures too
}

self.addEventListener("install", function () { self.skipWaiting(); });
self.addEventListener("activate", function (e) { e.waitUntil(self.clients.claim()); });
self.addEventListener("message", function (e) {
  var m = e.data || {};
  if (m.type !== "alyx-token") return;
  e.waitUntil(setToken(m.token).then(function () { if (e.ports && e.ports[0]) e.ports[0].postMessage("ok"); }));
});

function relPath(url) {
  var scope = new URL(self.registration.scope).pathname;
  if (url.pathname.indexOf(scope) !== 0) return null;
  var rel = url.pathname.slice(scope.length);
  return /^(data\/|assets\/uploads\/)/.test(rel) ? rel : null;
}
function typeOf(rel) { var m = /\.([a-z0-9]+)$/i.exec(rel); return (m && TYPES[m[1].toLowerCase()]) || "application/octet-stream"; }
function fromRepo(rel, token) {
  var path = rel.split("/").map(function (s) { try { s = decodeURIComponent(s); } catch (e) {} return encodeURIComponent(s); }).join("/");
  return fetch(API + "/repos/" + REPO + "/contents/" + path + "?ref=" + REF, {
    headers: { Authorization: "Bearer " + token, Accept: "application/vnd.github.raw+json" }, cache: "no-store"
  }).then(function (r) {
    if (!r.ok) return null;
    return r.blob().then(function (b) { return new Response(b, { status: 200, headers: { "Content-Type": typeOf(rel) } }); });
  });
}
// audio and video ask for parts of a file
function ranged(req, res) {
  var range = req.headers.get("range");
  if (!range || !res) return res;
  return res.blob().then(function (b) {
    var m = /bytes=(\d*)-(\d*)/.exec(range) || [], size = b.size;
    var start = m[1] ? +m[1] : 0, end = m[2] ? Math.min(+m[2], size - 1) : size - 1;
    return new Response(b.slice(start, end + 1), { status: 206, headers: {
      "Content-Type": res.headers.get("Content-Type"), "Content-Range": "bytes " + start + "-" + end + "/" + size, "Content-Length": String(end - start + 1), "Accept-Ranges": "bytes" } });
  });
}
function notFound() { return new Response("Not found", { status: 404, headers: { "Content-Type": "text/plain" } }); }

function serve(req, rel) {
  return getToken().then(function (token) {
    if (!token) return fetch(req);   // not signed in: only what the website itself has (nothing, while it is private)
    var key = new Request(self.registration.scope + rel);
    var keep = /^assets\/uploads\//.test(rel);   // pictures don't change: keep them; the data is always fetched fresh
    return caches.open(CACHE).then(function (cache) {
      var net = function () {
        return fromRepo(rel, token).then(function (res) {
          if (!res) return null;
          cache.put(key, res.clone());
          return res;
        }).catch(function () { return null; });
      };
      // when the site is public again, the files are simply on the website: use them as they are
      var site = function () { return fetch(req.clone ? req.clone() : req).then(function (r) { return r.ok ? r : null; }).catch(function () { return null; }); };
      // your own copy in the private repository comes first; the website's file only if that fails
      var first = keep ? cache.match(key).then(function (hit) { return hit || net().then(function (r) { return r || site(); }); })
        : net().then(function (r) { return r || site(); }).then(function (res) { return res || cache.match(key); });   // offline: the last copy
      return first.then(function (res) { return res ? ranged(req, res) : notFound(); });
    });
  });
}

self.addEventListener("fetch", function (e) {
  if (e.request.method !== "GET") return;
  var url = new URL(e.request.url);
  if (url.origin !== self.location.origin) return;
  var rel = relPath(url);
  if (rel) e.respondWith(serve(e.request, rel));
});
