#!/usr/bin/env node
/* v4 game table · the Resolve box is tinted after 1.5 s of waiting (Pack, Revise#439)

     python3 build.py && node tests/wait_tint_ui.js [screenshot folder]

   A test room in two tabs. Pastel red on the tab of the player the game waits for, pastel blue on the other tab; no tint
   in the first 1.5 s after an action; the 1.5 s start again with every action. */
"use strict";
const http = require("http"), fs = require("fs"), path = require("path");
const { chromium } = require("playwright");
const ROOT = path.join(__dirname, "..", "dist", "aquarian-age-helper");
const SHOTS = process.argv[2] || path.join(require("os").tmpdir(), "aa4-shots-wait");
fs.mkdirSync(SHOTS, { recursive: true });
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".jpg": "image/jpeg" };
const server = http.createServer((req, res) => {
  const f = path.join(ROOT, decodeURIComponent(req.url.split("?")[0]));
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { "content-type": TYPES[path.extname(f)] || "application/octet-stream" }); fs.createReadStream(f).pipe(res);
});
const fails = [];
const check = (ok, msg) => { if (!ok) fails.push(msg); console.log((ok ? "  ✓ " : "  ✗ ") + msg); };
server.listen(0, async () => {
  const URL = `http://localhost:${server.address().port}/table.html`;
  const errs = [];
  try {
    const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });
    await ctx.route(/drive\.google|googleusercontent|fonts\.|pages\.dev|firebase|gstatic/, r => r.abort());
    const p = await ctx.newPage(); p.on("pageerror", e => errs.push(String(e)));
    await p.goto(URL);
    await p.evaluate(() => {
      const all = TB.db.all(), pick = (f, t, n) => all.filter(c => c.faction === f && c.type === t).slice(0, n);
      const mk = (name, f) => ({ name, cols: { Character: pick(f, "Character", 14).map(c => ({ k: c.key, n: 2 })), Break: pick(f, "Break", 6).map(c => ({ k: c.key, n: 2 })), Fast: pick(f, "Fast", 4).map(c => ({ k: c.key, n: 2 })), Project: pick(f, "Project", 2).map(c => ({ k: c.key, n: 2 })), Permanent: pick(f, "Permanent", 2).map(c => ({ k: c.key, n: 2 })) } });
      localStorage.setItem("aa-decks", JSON.stringify([mk("E.G.O. test", "E.G.O."), mk("Darklore test", "Darklore")]));
      localStorage.setItem("aa-autoskip", "false");
    });
    await p.reload(); await p.waitForTimeout(300);
    await p.fill("#lName", "Alice"); await p.click("[data-act=createTest]"); await p.waitForTimeout(400);
    const code = await p.evaluate(() => TB.ui.room);
    const o = await ctx.newPage(); o.on("pageerror", e => errs.push(String(e)));
    await o.goto(URL); await o.waitForTimeout(300); await o.fill("#lName", "Bob"); await o.fill("#lCode", code); await o.click("[data-act=joinCode]"); await o.waitForTimeout(500);
    if (await p.$("[data-act=startNow]:not([disabled])")) { await p.click("[data-act=startNow]"); await p.waitForTimeout(400); }
    for (const t of [p, o]) for (let i = 0; i < 3 && await t.$("[data-act=keep]"); i++) { await t.click("[data-act=keep]"); await t.waitForTimeout(350); }
    check(await p.evaluate(() => TB.ui.log.state.stage) === "play", "the game is running in two tabs");
    const who = await p.evaluate(() => AA4.actingSeat(TB.ui.log.state)), mineP = await p.evaluate(() => TB.mySeats()[0]);
    const T = who === mineP ? p : o, O = who === mineP ? o : p;   // T: the tab the game waits for
    const look = t => t.evaluate(() => { const el = document.querySelector(".side > .resolve"), cs = getComputedStyle(el); return { cls: ["waiting", "wait-me", "wait-other"].filter(c => el.classList.contains(c)).join(" "), bg: cs.backgroundColor, tag: getComputedStyle(el.querySelector(".rh"), "::after").content }; });
    await T.waitForTimeout(1900);
    let a = await look(T), b2 = await look(O);
    check(a.cls === "waiting wait-me" && /255, 176, 186/.test(a.bg) && /waiting for you/.test(a.tag), "after 1.5 s, the tab of the player the game waits for: pastel red, “waiting for you”: " + JSON.stringify(a));
    check(b2.cls === "waiting wait-other" && /168, 208, 255/.test(b2.bg) && /waiting for the other player/.test(b2.tag), "the other tab: pastel blue, “waiting for the other player”: " + JSON.stringify(b2));
    await T.screenshot({ path: SHOTS + "/1-waiting-for-you.png" }); await O.screenshot({ path: SHOTS + "/2-waiting-for-other.png" });
    // a redraw that is not an action (a menu) keeps the tint
    await T.click("[data-act=optsMenu]"); await T.waitForTimeout(300);
    check((await look(T)).cls === "waiting wait-me", "opening a menu does not restart the 1.5 s");
    await T.keyboard.press("Escape"); await T.waitForTimeout(200);
    // an action: no tint at first, back after 1.5 s
    await T.click("[data-act=next]"); await T.waitForTimeout(500);
    a = await look(T); b2 = await look(O);
    check(a.cls === "" && b2.cls === "", "right after an action: no tint on either tab: " + JSON.stringify([a.cls, b2.cls]));
    await T.waitForTimeout(1500);
    const w2 = await T.evaluate(() => AA4.actingSeat(TB.ui.log.state)) === await T.evaluate(() => TB.mySeats()[0]);
    a = await look(T); b2 = await look(O);
    check(a.cls === (w2 ? "waiting wait-me" : "waiting wait-other") && b2.cls === (w2 ? "waiting wait-other" : "waiting wait-me"), "1.5 s later the tint is back, red for the player it waits for: " + JSON.stringify([a.cls, b2.cls]));
    await b.close();
  } catch (e) { fails.push(String(e && e.stack || e)); console.log(e); }
  check(errs.length === 0, "no page errors" + (errs.length ? ": " + errs.join(" | ") : ""));
  console.log(`\nscreenshots: ${SHOTS}\n${fails.length ? fails.length + " failed" : "all passed"}`);
  server.close(); process.exit(fails.length ? 1 : 0);
});
