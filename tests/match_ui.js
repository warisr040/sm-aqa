#!/usr/bin/env node
/* v4 game table · Open rooms and Quick match (Pack, Revise#438)

     python3 build.py && node tests/match_ui.js [screenshot folder]

   The Firebase SDK is replaced by a small stand-in that keeps the database in localStorage (shared by the tabs of this
   test), so no network is used. Checks: a created room shows in every lobby's "Open rooms" with a Join button; joining
   fills it and takes it off the list; Quick match opens a room when none waits and joins the waiting one otherwise;
   the creator leaving takes the room off the list. */
"use strict";
const http = require("http"), fs = require("fs"), path = require("path");
const { chromium } = require("playwright");
const ROOT = path.join(__dirname, "..", "dist", "aquarian-age-helper");
const SHOTS = process.argv[2] || path.join(require("os").tmpdir(), "aa4-shots-match");
fs.mkdirSync(SHOTS, { recursive: true });
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".jpg": "image/jpeg" };
const server = http.createServer((req, res) => {
  const f = path.join(ROOT, decodeURIComponent(req.url.split("?")[0]));
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { "content-type": TYPES[path.extname(f)] || "application/octet-stream" }); fs.createReadStream(f).pipe(res);
});
const FAKE = `(function () {
  const KEY = "__fbdb", read = () => JSON.parse(localStorage.getItem(KEY) || "{}"), subs = [], fire = () => subs.slice().forEach(f => f());
  const write = t => { localStorage.setItem(KEY, JSON.stringify(t)); fire(); };
  const ks = p => p.split("/").filter(Boolean), get = (t, p) => ks(p).reduce((o, k) => (o == null ? undefined : o[k]), t);
  const setp = (t, p, v) => { const k = ks(p); let o = t; for (let i = 0; i < k.length - 1; i++) o = o[k[i]] = o[k[i]] && typeof o[k[i]] === "object" ? o[k[i]] : {}; if (v == null) delete o[k[k.length - 1]]; else o[k[k.length - 1]] = v; };
  const stamp = v => JSON.parse(JSON.stringify(v, (k, x) => (x && x[".sv"] ? Date.now() : x)));
  addEventListener("storage", e => { if (e.key === KEY) fire(); });
  function ref(p) {
    const r = { key: ks(p).pop(),
      on(ev, cb) { if (ev === "value") { let last = "?"; const f = () => { const v = get(read(), p), j = JSON.stringify(v === undefined ? null : v); if (j !== last) { last = j; cb({ key: r.key, val: () => (v === undefined ? null : v) }); } }; subs.push(f); setTimeout(f, 0); }
        else { const seen = new Set(), f = () => { const v = get(read(), p) || {}; for (const k of Object.keys(v).sort()) if (!seen.has(k)) { seen.add(k); cb({ key: k, val: () => v[k] }); } }; subs.push(f); setTimeout(f, 0); } },
      off() {}, once() { const v = get(read(), p); return Promise.resolve({ val: () => (v === undefined ? null : v) }); },
      push(v) { const t = read(), n = (+localStorage.getItem("__fbseq") || 0) + 1; localStorage.setItem("__fbseq", n); const k = "-" + String(n).padStart(8, "0"); setp(t, p + "/" + k, v); write(t); return Promise.resolve({ key: k }); },
      set(v) { if (p.indexOf("open/") === 0 && localStorage.getItem("__fbdeny")) return Promise.reject({ code: "PERMISSION_DENIED" }); const t = read(); setp(t, p, stamp(v)); write(t); return Promise.resolve(); },
      update(v) { const t = read(); for (const k in v) setp(t, p + "/" + k, v[k]); write(t); return Promise.resolve(); },
      remove() { const t = read(); setp(t, p, null); write(t); return Promise.resolve(); },
      onDisconnect() { let on = true; addEventListener("pagehide", () => { if (!on) return; const t = read(); setp(t, p, null); localStorage.setItem(KEY, JSON.stringify(t)); }); return { remove: () => Promise.resolve(), cancel: () => { on = false; return Promise.resolve(); } }; },
      orderByChild() { return r; }, limitToLast() { return r; } };
    return r;
  }
  window.firebase = { apps: [], initializeApp() { this.apps.push(1); }, database: Object.assign(() => ({ ref }), { ServerValue: { TIMESTAMP: { ".sv": "timestamp" } } }) };
})();`;
const fails = [];
const check = (ok, msg) => { if (!ok) fails.push(msg); console.log((ok ? "  ✓ " : "  ✗ ") + msg); };
server.listen(0, async () => {
  const URL = `http://localhost:${server.address().port}/table.html`;
  const errs = [];
  let b;
  try {
    b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 1280, height: 860 }, reducedMotion: "reduce" });
    await ctx.route(/firebasejs\/.*app-compat\.js/, r => r.fulfill({ contentType: "text/javascript", body: FAKE }));
    await ctx.route(/firebasejs\/.*database-compat\.js/, r => r.fulfill({ contentType: "text/javascript", body: "" }));
    await ctx.route(/assets\/firebase-config\.js/, r => r.fulfill({ contentType: "text/javascript", body: 'window.AA_FIREBASE = { databaseURL: "https://example.invalid" };' }));
    await ctx.route(/drive\.google|googleusercontent|fonts\.|pages\.dev/, r => r.abort());
    const open = async name => { const p = await ctx.newPage(); p.on("pageerror", e => errs.push(String(e))); await p.goto(URL); await p.waitForTimeout(500); await p.fill("#lName", name); return p; };
    const first = await ctx.newPage(); await first.goto(URL);
    await first.evaluate(() => { const all = TB.db.all(), pick = (f, t, n) => all.filter(c => c.faction === f && c.type === t).slice(0, n);
      const mk = (name, f) => ({ name, cols: { Character: pick(f, "Character", 14).map(c => ({ k: c.key, n: 2 })), Break: pick(f, "Break", 6).map(c => ({ k: c.key, n: 2 })), Fast: pick(f, "Fast", 4).map(c => ({ k: c.key, n: 2 })), Project: pick(f, "Project", 2).map(c => ({ k: c.key, n: 2 })), Permanent: pick(f, "Permanent", 2).map(c => ({ k: c.key, n: 2 })) } });
      localStorage.setItem("aa-decks", JSON.stringify([mk("E.G.O. test", "E.G.O."), mk("Darklore test", "Darklore")])); });
    await first.close();
    const A = await open("Alice"), B = await open("Bob");
    const rows = p => p.$$eval("#openRooms .orrow", rs => rs.map(r => r.textContent.replace(/\s+/g, " ").trim()));
    check(/No room now/.test(await A.textContent("#openRooms")) && await A.isVisible("[data-act=quickMatch]"), "lobby: “Open rooms” says that no room is waiting; Quick match is there");
    await A.screenshot({ path: SHOTS + "/1-empty.png" });
    // Alice creates a room → Bob sees it at once
    await A.click("[data-act=create]"); await A.waitForTimeout(600);
    const code = await A.evaluate(() => TB.ui.room);
    check(/^4[A-Z0-9]{5}$/.test(code) && await A.evaluate(() => TB.match.mine === TB.ui.room), "Alice creates a room: it is put on the list (" + code + ")");
    check(/listed in “Rooms”/.test(await A.textContent(".resolve")), "her waiting screen says the room is listed");
    await B.waitForTimeout(400);
    let r = await rows(B);
    check(r.length === 1 && /Alice/.test(r[0]) && /1 \/ 2 players · waiting/.test(r[0]) && /Player/.test(r[0]) && /Viewer/.test(r[0]) && await B.textContent(".lmhead h3") === "Rooms", "Bob's lobby lists it under “Rooms” without a reload, with Player and Viewer: " + JSON.stringify(r));
    check(await B.inputValue("#lName") === "Bob", "the list was redrawn without touching what Bob typed");
    await B.screenshot({ path: SHOTS + "/2-listed.png" });
    // Bob joins from the list
    await B.click("#openRooms [data-act=joinOpen]"); await B.waitForTimeout(700);
    check(await B.evaluate(() => TB.ui.room) === code && await A.evaluate(() => TB.ui.log.state.players.map(p => p.name).join()) === "Alice,Bob", "Join: Bob is in Alice's room with his name and deck");
    const C = await open("Carol");
    r = await rows(C);
    check(r.length === 1 && /Alice/.test(r[0]) && /2 \/ 2 players · playing/.test(r[0]) && await C.isDisabled("#openRooms [data-act=joinOpen]") && await C.isEnabled("#openRooms [data-act=watchOpen]"), "the room is full and playing: still listed; Player is off, Viewer is on: " + JSON.stringify(r));
    // Viewer: Vera comes in without a deck and watches
    const V = await open("Vera"); await V.click("#openRooms [data-act=watchOpen]"); await V.waitForTimeout(700);
    check(await V.evaluate(() => TB.ui.room) === code && await A.evaluate(() => Object.values(TB.ui.log.state.spectators).join()) === "Vera" && await V.evaluate(() => TB.viewSeat()) === -1 && await A.evaluate(() => TB.ui.log.state.players.length) === 2, "Viewer: Vera is in Alice's room as a viewer, not a player");
    // Quick match: no room → Carol opens one; Dave's Quick match joins it
    await C.click("[data-act=quickMatch]"); await C.waitForTimeout(700);
    const code2 = await C.evaluate(() => TB.ui.room);
    check(/^4[A-Z0-9]{5}$/.test(code2) && code2 !== code && await C.evaluate(() => TB.ui.log.state.seatsWanted) === 2, "Quick match with no open room: Carol gets a 2-player room of her own");
    const D = await open("Dave");
    r = await rows(D);
    check(r.length === 2 && /Carol/.test(r[0]) && /Alice/.test(r[1]), "Dave sees Carol's room first (the latest created), then Alice's: " + JSON.stringify(r));
    await D.click("[data-act=quickMatch]"); await D.waitForTimeout(700);
    check(await D.evaluate(() => TB.ui.room) === code2 && await C.evaluate(() => TB.ui.log.state.players.map(p => p.name).join()) === "Carol,Dave", "Quick match with an open room: Dave joins Carol");
    // a 3-player room stays listed with 2 / 3, and leaves the list when its creator leaves
    const E = await open("Eve"); await E.selectOption("#lSeats", "3"); await E.click("[data-act=create]"); await E.waitForTimeout(600);
    const F = await open("Frank"); await F.click("#openRooms [data-act=joinOpen]"); await F.waitForTimeout(700);
    const G = await open("Gina");
    r = await rows(G);
    check(/Eve/.test(r[0]) && /2 \/ 3 players · waiting/.test(r[0]) && await G.isEnabled("#openRooms .orrow:first-child [data-act=joinOpen]"), "a 3-player room with 2 players is listed first, Player still on: " + JSON.stringify(r));
    await E.click("[data-act=leave]").catch(() => {}); await E.waitForTimeout(300);
    if (await E.$("[data-act=leaveYes]")) await E.click("[data-act=leaveYes]");
    await E.evaluate(() => { if (TB.ui.room) TB.leave(); }); await G.waitForTimeout(500);
    check(!(await rows(G)).some(x => /Eve/.test(x)), "its creator leaves: the room is off the list");
    // a test room is never listed
    const H = await open("Hana"); await H.click("[data-act=createTest]"); await H.waitForTimeout(500);
    check(!(await rows(G)).some(x => /Hana/.test(x)) && await H.evaluate(() => TB.match.mine === null), "a test room on this computer is not listed");
    // Revise#442: a refused write is shown to the creator and tried again; a dropped connection puts the room back on the list
    await G.evaluate(() => localStorage.setItem("__fbdeny", "1"));
    const I = await open("Ivy"); await I.click("[data-act=create]"); await I.waitForTimeout(700);
    const code3 = await I.evaluate(() => TB.ui.room);
    check(/not listed in “Rooms” \(PERMISSION_DENIED\)/.test(await I.textContent(".resolve")) && !(await rows(G)).some(x => /Ivy/.test(x)), "a refused write: the creator reads “not listed … (PERMISSION_DENIED)”");
    await I.screenshot({ path: SHOTS + "/3-not-listed.png" });
    await G.evaluate(() => localStorage.removeItem("__fbdeny")); await I.waitForTimeout(21000);
    r = await rows(G);
    check(/· listed in “Rooms”/.test(await I.textContent(".resolve")) && /Ivy/.test(r[0]), "it is tried again by itself (20 s): now listed: " + JSON.stringify(r));
    const poke = (page, fn, arg) => page.evaluate(([f, a]) => { const t = JSON.parse(localStorage.getItem("__fbdb")); new Function("t", "a", f)(t, a); localStorage.setItem("__fbdb", JSON.stringify(t)); }, [fn, arg]);
    await A.close(); await C.close(); await I.waitForTimeout(300);   // the other creators would write at the same moment (the stand-in has no transactions)
    await poke(G, 't[".info"] = { connected: false }; delete t.open[a];', code3); await I.waitForTimeout(400);
    await poke(G, 't[".info"] = { connected: true };'); await I.waitForTimeout(600);
    check(await G.evaluate(c => !!JSON.parse(localStorage.getItem("__fbdb")).open[c], code3), "the connection drops (the database removes the record) and comes back: the room is listed again");
    // a stale record (older than 2 hours) is hidden
    await G.evaluate(() => { const t = JSON.parse(localStorage.getItem("__fbdb")); t.open = { "4OLDXX": { name: "Ghost", seats: 2, joined: 1, at: Date.now() - 3 * 3600 * 1000 }, "4NEWXX": { name: "Fresh", seats: 2, joined: 1, at: Date.now() - 60 * 1000 } }; localStorage.setItem("__fbdb", JSON.stringify(t)); dispatchEvent(new StorageEvent("storage", { key: "__fbdb" })); }); await G.waitForTimeout(300);
    r = await rows(G);
    check(r.length === 1 && /Fresh/.test(r[0]) && /1 min ago/.test(r[0]), "a record older than 2 hours is not shown: " + JSON.stringify(r));
    // Revise#444: only the 5 latest created rooms are shown, the latest first
    await G.evaluate(() => { const t = JSON.parse(localStorage.getItem("__fbdb")); t.open = {}; for (let i = 1; i <= 7; i++) t.open["4ROOM" + i] = { name: "Host" + i, seats: 2, joined: 1, at: Date.now() - i * 60 * 1000, st: i === 2 ? "play" : "lobby" }; localStorage.setItem("__fbdb", JSON.stringify(t)); });
    const J = await open("Jun"); r = await rows(J);
    check(r.length === 5 && r.map(x => (x.match(/Host\d/) || [""])[0]).join() === "Host1,Host2,Host3,Host4,Host5" && /playing/.test(r[1]), "7 rooms: only the 5 latest created are shown, the latest first: " + JSON.stringify(r.map(x => x.slice(0, 5))));
    await J.screenshot({ path: SHOTS + "/4-rooms.png" });
  } catch (e) { fails.push(String(e && e.stack || e)); console.log(e); }
  check(errs.length === 0, "no page errors" + (errs.length ? ": " + errs.join(" | ") : ""));
  console.log(`\nscreenshots: ${SHOTS}\n${fails.length ? fails.length + " failed" : "all passed"}`);
  if (b) await b.close(); server.close(); process.exit(fails.length ? 1 : 0);
});
