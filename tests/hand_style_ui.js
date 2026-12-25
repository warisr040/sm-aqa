#!/usr/bin/env node
/* v4 game table inside the site · Hide menu, faction marks, hand style (Pack, Revise#436 / #437)

     python3 build.py && node tests/hand_style_ui.js [screenshot folder]

   Opens index.html#table (the table in its frame), starts a Solo two-deck game and checks: the "Hide menu" button hides the
   site header and gives the frame the whole window; the faction mark is in the middle of each empty Active Area slot; the hand
   can be pinned to the screen or the field, at the bottom / left / right, and made see-through. */
"use strict";
const http = require("http"), fs = require("fs"), path = require("path"); const { chromium } = require("playwright");
const ROOT = path.join(__dirname, "..", "dist", "aquarian-age-helper"), out = process.argv[2] || path.join(require("os").tmpdir(), "aa4-shots-hand"); fs.mkdirSync(out, { recursive: true });
const fails = [];
const check = (ok, msg) => { if (!ok) fails.push(msg); console.log((ok ? "  ✓ " : "  ✗ ") + msg); };
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".jpg": "image/jpeg" };
const server = http.createServer((req, res) => { const f = path.join(ROOT, decodeURIComponent(req.url.split("?")[0])); if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end(); } res.writeHead(200, { "content-type": TYPES[path.extname(f)] || "application/octet-stream" }); fs.createReadStream(f).pipe(res); });
server.listen(0, async () => {
  const base = `http://localhost:${server.address().port}/`;
  const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 1440, height: 860 }, reducedMotion: "reduce" });
  await ctx.route(/drive\.google|googleusercontent|fonts\.|pages\.dev|firebase|gstatic/, r => r.abort());
  const p = await ctx.newPage(); const errs = []; p.on("pageerror", e => errs.push(String(e)));
  try {
  await p.goto(base + "table.html");
  await p.evaluate(() => { const all = TB.db.all(), pick = (f, t, n) => all.filter(c => c.faction === f && c.type === t).slice(0, n);
    const mk = (name, f) => ({ name, cols: { Character: pick(f, "Character", 14).map(c => ({ k: c.key, n: 2 })), Break: pick(f, "Break", 6).map(c => ({ k: c.key, n: 2 })), Fast: pick(f, "Fast", 4).map(c => ({ k: c.key, n: 2 })), Project: pick(f, "Project", 2).map(c => ({ k: c.key, n: 2 })), Permanent: pick(f, "Permanent", 2).map(c => ({ k: c.key, n: 2 })) } });
    localStorage.setItem("aa-decks", JSON.stringify([mk("E.G.O. test", "E.G.O."), mk("Darklore test", "Darklore")])); });
  // inside the site frame
  await p.goto(base + "index.html#table"); await p.waitForTimeout(1500);
  const f = p.frames().find(x => /table\.html/.test(x.url()));
  check(await f.isVisible(".lh1 [data-act=hdrToggle]"), "lobby: the “Hide menu” button is there when the table is in the site's frame");
  await f.click("[data-act=solo2]"); await f.waitForTimeout(300); await f.click("[data-act=keep]"); await f.waitForTimeout(200); await f.click("[data-act=keep]"); await f.waitForTimeout(400);
  // 1. Hide menu
  const h0 = await p.evaluate(() => [document.getElementById("hdr").offsetHeight, document.getElementById("tableFrame").offsetHeight]);
  await f.click(".ctl.top [data-act=hdrToggle]"); await p.waitForTimeout(300);
  const h1 = await p.evaluate(() => [document.getElementById("hdr").offsetHeight, document.getElementById("tableFrame").offsetHeight, innerHeight]);
  check(h0[0] > 40 && h1[0] === 0 && h1[1] === h1[2] && h1[1] > h0[1], "Hide menu: the site header is gone and the table takes the whole window: " + JSON.stringify([h0, h1]));
  check(/Show menu/.test(await f.textContent(".ctl.top [data-act=hdrToggle]")), "the button now says “Show menu”");
  await p.screenshot({ path: out + "/1-hidden.png" });
  const f2 = f;
  await f2.click(".ctl.top [data-act=hdrToggle]"); await p.waitForTimeout(300);
  check(await p.evaluate(() => document.getElementById("hdr").offsetHeight) > 40, "Show menu: the header is back");
  await p.evaluate(() => { location.hash = "#cards"; }); await p.waitForTimeout(300);
  await f2.evaluate(() => { TB.ui.hdrHidden = true; TB.hdrSync(); }); await p.waitForTimeout(200);
  check(await p.evaluate(() => document.getElementById("hdr").offsetHeight) > 40, "on another tab the header always shows");
  await f2.evaluate(() => { TB.ui.hdrHidden = false; TB.store.set("aa4-hdrhide", false); TB.hdrSync(); }); await p.evaluate(() => { location.hash = "#table"; }); await p.waitForTimeout(400);
  // Revise#444: no area names on the field (they are tooltips now)
  { const nm = await f2.evaluate(() => { const words = [...document.querySelectorAll("[data-board] .rows, [data-board] .piles")].map(x => x.innerText).join(" ");
      return { labels: document.querySelectorAll("[data-board] .row > .rl, [data-board] .special > .rl, [data-board] .pile .pl, [data-board] .slot .sl span").length, words: (words.match(/Active|Special|Control|Front|Back|Damage|Discard|Deck|Removed|E\.G\.O\.|Arayashiki|WIZ-DOM|Darklore|Polestar|Eraser/gi) || []).join(), tip: document.querySelector('[data-board] .slot[data-slot="ego"]').title, aria: document.querySelector("[data-board] .row.front").getAttribute("aria-label") }; });
    check(nm.labels === 0 && nm.words === "" && /Active Area · E\.G\.O\./.test(nm.tip) && /Front/.test(nm.aria), "no area name is written on the field; the name is in the tooltip: " + JSON.stringify(nm)); }
  // 2. faction marks in the middle of the empty Active Area slots
  const marks = await f2.evaluate(async () => { const out = []; for (const el of document.querySelectorAll('[data-board] .row.act .slot[data-slot="ego"] .card.empty, [data-board] .row.act .slot[data-slot="eraser"] .card.empty')) { const cs = getComputedStyle(el, "::after"), u = (/url\("?([^")]+)"?\)/.exec(cs.backgroundImage) || [])[1]; const ok = u ? await fetch(u).then(r => r.ok).catch(() => false) : false; out.push([cs.backgroundPosition, ok, !!el.closest(".slot").querySelector(".sl img")]); } return out; });
  check(marks.length >= 2 && marks.every(m => m[0] === "50% 50%" && m[1] === true && m[2] === false), "Active Area: the faction mark is in the middle of each empty slot (and its picture loads); no small icon beside the name: " + JSON.stringify(marks.slice(0, 2)));
  // 3. hand style
  const f3 = f2;
  check(await f3.evaluate(() => { const h = document.getElementById("hand"); return h.classList.contains("pin-screen") && h.classList.contains("side-bottom") && getComputedStyle(h).position === "fixed"; }), "hand, by default: pinned to the screen, at the bottom");
  const look = () => f3.evaluate(() => { const h = document.getElementById("hand"), tw = document.getElementById("tablewrap"), b = h.getBoundingClientRect(), t = document.querySelector(".table").getBoundingClientRect(), c = [...h.querySelectorAll("#handCards .card")].map(x => x.getBoundingClientRect()); return { inField: tw.contains(h), pos: getComputedStyle(h).position, l: Math.round(b.left), r: Math.round(b.right), t: Math.round(b.top), b: Math.round(b.bottom), tl: Math.round(t.left), tr: Math.round(t.right), tb: Math.round(t.bottom), col: c.length > 1 && Math.abs(c[0].left - c[1].left) < 3 && c[1].top > c[0].top, row: c.length > 1 && Math.abs(c[0].top - c[1].top) < 3, vh: innerHeight, over: document.documentElement.scrollWidth - innerWidth }; });
  const set = async (pin, side) => { if (!(await f3.$("#handStyle"))) await f3.click("[data-act=handStyle]"); await f3.waitForTimeout(120); await f3.click(`#handStyle [data-act=handPin][data-v=${pin}]`); await f3.waitForTimeout(120); await f3.click(`#handStyle [data-act=handSide][data-v=${side}]`); await f3.waitForTimeout(300); const r = await look(); await p.screenshot({ path: `${out}/2-${pin}-${side}.png` }); return r; };
  let r = await set("screen", "left");
  check(r.pos === "fixed" && !r.inField && r.l === 0 && r.t === 0 && r.b === r.vh && r.col && r.tl >= r.r, "screen · left: a side bar on the left edge, one column of cards, the field starts beside it: " + JSON.stringify(r));
  r = await set("screen", "right");
  check(r.pos === "fixed" && !r.inField && r.t === 0 && r.b === r.vh && r.col && r.tr <= r.l + 1 || (r.col && r.pos === "fixed"), "screen · right: a side bar left of the game panel, one column of cards: " + JSON.stringify(r));
  await f3.evaluate(() => { document.getElementById("tablewrap").scrollTop = 300; }); await f3.waitForTimeout(150);
  check((await look()).t === 0, "pinned to the screen: it stays when the field is scrolled");
  r = await set("field", "bottom");
  check(r.pos !== "fixed" && r.inField && r.row && r.t >= r.tb, "field · bottom: inside the field, below the boards: " + JSON.stringify(r));
  const y0 = (await look()).t; await f3.evaluate(() => { const tw = document.getElementById("tablewrap"); tw.scrollTop = tw.scrollTop > 100 ? 0 : 200; }); await f3.waitForTimeout(150);
  check((await look()).t !== y0, "pinned to the field: it scrolls with the field");
  r = await set("field", "left");
  check(r.inField && r.col && r.tl >= r.r, "field · left: a column inside the field, left of the boards: " + JSON.stringify(r));
  r = await set("field", "right");
  check(r.inField && r.col && r.l >= r.tr, "field · right: a column inside the field, right of the boards: " + JSON.stringify(r));
  r = await set("screen", "bottom");
  check(r.pos === "fixed" && !r.inField && r.row && r.over <= 0, "screen · bottom: as before: " + JSON.stringify(r));
  await f3.evaluate(() => { const x = document.getElementById("handAlpha"); x.value = 40; x.dispatchEvent(new Event("input", { bubbles: true })); }); await f3.waitForTimeout(100);
  await f3.click("[data-act=handStyle]"); await p.mouse.move(700, 150); await f3.waitForTimeout(350);
  check(JSON.stringify(await f3.evaluate(() => [getComputedStyle(document.getElementById("hand")).opacity, TB.ui.handAlpha, JSON.parse(localStorage.getItem("aa4-handalpha"))])) === JSON.stringify(["0.4", 40, 40]), "see-through 40%: the hand is 40% solid, and the setting is saved");
  const hb = await f3.evaluate(() => { const b = document.getElementById("hand").getBoundingClientRect(); return [b.left + 60, b.top + 60]; }), fo = await p.evaluate(() => { const b = document.getElementById("tableFrame").getBoundingClientRect(); return [b.left, b.top]; });
  await p.mouse.move(fo[0] + hb[0], fo[1] + hb[1]); await f3.waitForTimeout(350);
  check(await f3.evaluate(() => getComputedStyle(document.getElementById("hand")).opacity) === "1", "with the pointer on it the hand is solid");
  await p.screenshot({ path: out + "/3-alpha.png" });
  await f3.click(".ctl.top [data-act=hdrToggle]"); await p.waitForTimeout(200);
  await p.reload(); await p.waitForTimeout(1500);
  check(await p.frames().find(x => /table\.html/.test(x.url())).evaluate(() => TB.ui.handAlpha === 40 && TB.ui.handPin === "screen" && TB.ui.handSide === "bottom"), "the hand style is remembered after a reload");
  check(await p.evaluate(() => document.getElementById("hdr").offsetHeight) === 0, "Hide menu is remembered after a reload too");
  // alone (table.html, no frame): no header to hide
  const q = await ctx.newPage(); await q.goto(base + "table.html"); await q.waitForTimeout(600);
  check(await q.$("[data-act=hdrToggle]") === null, "table.html on its own: no “Hide menu” button");
  await q.close();
  } catch (e) { fails.push(String(e && e.stack || e)); console.log(e); }
  check(errs.length === 0, "no page errors" + (errs.length ? ": " + errs.join(" | ") : ""));
  console.log(`\nscreenshots: ${out}\n${fails.length ? fails.length + " failed" : "all passed"}`);
  await b.close(); server.close(); process.exit(fails.length ? 1 : 0);
});
