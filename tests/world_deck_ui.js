#!/usr/bin/env node
/* v4 game table · 世界 ×4: a WIZ-DOM card declared from the deck (Pack, Revise#449)

     python3 build.py && node tests/world_deck_ui.js

   Four Worlds are played through the engine. Checks: the deck is marked, a click on it lists the deck by card name with
   "Use" on the WIZ-DOM cards, a click declares the card from the deck, and the deck offers nothing more that turn. */
"use strict";
const http = require("http"), fs = require("fs"), path = require("path"); const { chromium } = require("playwright");
const ROOT = path.join(__dirname, "..", "dist", "aquarian-age-helper");
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".jpg": "image/jpeg" };
const server = http.createServer((req, res) => { const f = path.join(ROOT, decodeURIComponent(req.url.split("?")[0])); if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end(); } res.writeHead(200, { "content-type": TYPES[path.extname(f)] || "application/octet-stream" }); fs.createReadStream(f).pipe(res); });
server.listen(0, async () => {
  const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });
  await ctx.route(/drive\.google|googleusercontent|fonts\.|pages\.dev|firebase|gstatic/, r => r.abort());
  const p = await ctx.newPage(); const errs = []; p.on("pageerror", e => errs.push(String(e)));
  await p.goto(`http://localhost:${server.address().port}/table.html`);
  await p.evaluate(() => {
    const all = TB.db.all(), pick = (f, t, n) => all.filter(c => c.faction === f && c.type === t && !c.name).slice(0, n);
    const fast = all.find(c => c.type === "Fast" && c.faction === "WIZ-DOM" && c.status === "auto" && c.cost === 0 && c.play && !c.play.target && !c.play.declIcon && Object.values(c.factor || {}).reduce((x, y) => x + y, 0) <= 2 && !c.play.playIf && !c.play.declCond);
    window.__fast = fast.key;
    const mk = name => ({ name, cols: { Character: pick("WIZ-DOM", "Character", 9).map(c => ({ k: c.key, n: 4 })), Break: [], Fast: [{ k: fast.key, n: 4 }], Project: [{ k: "A3-25 3693", n: 4 }], Permanent: [] } });
    localStorage.setItem("aa-decks", JSON.stringify([mk("World test"), mk("World test 2")])); localStorage.setItem("aa-autoskip", "false"); localStorage.setItem("aa-fast", JSON.stringify(fast.key));
  });
  await p.reload(); await p.waitForTimeout(300);
  await p.click("[data-act=solo2]"); await p.waitForTimeout(300); await p.click("[data-act=keep]"); await p.waitForTimeout(200); await p.click("[data-act=keep]"); await p.waitForTimeout(300);
  const fails = [], check = (ok, msg) => { if (!ok) fails.push(msg); console.log((ok ? "  ✓ " : "  ✗ ") + msg); };
  const fastKey = await p.evaluate(() => JSON.parse(localStorage.getItem("aa-fast")));
  // by hand: 10 WIZ-DOM characters with power cards; the Worlds in the hand, the Fast cards in the deck
  const me = await p.evaluate(fk => {
    const st = () => TB.ui.log.state, me = TB.viewSeat(), inf = id => TB.db.card(st().cards[id].key), mine = f => Object.values(st().cards).filter(c => c.owner === me && f(c)).map(c => c.id);
    for (const id of mine(c => c.key === "A3-25 3693" || c.key === fk)) if (st().cards[id].place.z !== "hand") TB.send({ t: "move", seat: me, card: id, to: { z: "hand" } });
    for (let i = 0; i < 10; i++) { const c = mine(c => inf(c.id).type === "Character" && (c.place.z === "deck" || c.place.z === "hand"))[0]; TB.send({ t: "move", seat: me, card: c, to: { z: "back" } }); }
    for (const ch of AA4.controlledOf(st(), me)) for (let k = 0; k < Math.min(2, AA4.charStats(st(), TB.db, ch).se || 1); k++) { const d = st().players[me].zones.deck; TB.send({ t: "move", seat: me, card: d[d.length - 1], to: { z: "char", ch, role: "power" } }); }
    for (const id of mine(c => c.key === fk)) TB.send({ t: "move", seat: me, card: id, to: { z: "deck", pos: "bottom" } });
    return me;
  }, fastKey);
  for (let i = 0; i < 4 && await p.evaluate(() => TB.ui.log.state.turn.phase) !== "main"; i++) { await p.click("[data-act=next]"); await p.waitForTimeout(250); }
  const settle = () => p.evaluate(async () => { const st = () => TB.ui.log.state; for (let k = 0; k < 20 && (st().stack.length || st().decisions.length || st().draft); k++) { const S = st();
      if (S.decisions.length) { const d = S.decisions[0]; TB.send({ t: "choose", seat: d.seat, decision: d.id, pick: d.options.slice(0, Math.max(1, d.min || 0)) }); }
      else if (S.draft && S.draft.step === "pay") { const d = S.draft; TB.send({ t: "pay", seat: d.seat, cards: d.payFrom.flatMap(c => S.chars[c].power).slice(0, d.cost) }); }
      else if (S.draft) break; else { const s = AA4.priorityNow(S); if (s == null) break; TB.send({ t: "pass", seat: s }); }
      await new Promise(r => setTimeout(r, 60)); } });
  check(!(await p.evaluate(m => document.querySelector(`.pile.deck[data-seat="${m}"]`).classList.contains("worlduse"), me)), "before the Worlds: the deck is not marked");
  for (let n = 0; n < 4; n++) { await p.evaluate(m => { const S = TB.ui.log.state, c = S.players[m].zones.hand.find(id => S.cards[id].key === "A3-25 3693"); TB.send({ t: "declare", seat: m, kind: "set", card: c }); }, me); await p.waitForTimeout(150); await settle(); await p.waitForTimeout(150); }
  const nW = await p.evaluate(m => Object.values(TB.ui.log.state.cards).filter(c => c.owner === m && c.key === "A3-25 3693" && c.place.z === "special").length, me);
  check(nW === 4, "four Worlds are in effect: " + nW);
  check(await p.evaluate(m => document.querySelector(`.pile.deck[data-seat="${m}"]`).classList.contains("worlduse") && /World: click to declare/.test(document.querySelector(`.pile.deck[data-seat="${m}"]`).title), me), "the deck is marked and its tooltip says what a click does");
  await p.click(`.pile.deck[data-seat="${me}"]`); await p.waitForTimeout(400);
  const list = await p.evaluate(() => { const box = document.getElementById("deckUse"); return box && { n: box.querySelectorAll(".opts.cards button").length, use: [...box.querySelectorAll("[data-act=pileUse]")].map(x => TB.ui.log.state.cards[x.dataset.id].key), deck: TB.ui.log.state.players[TB.viewSeat()].zones.deck.length }; });
  check(list && list.n === list.deck && list.use.includes(fastKey), "a click on the deck lists the whole deck, with “Use” on the cards that can be declared: " + JSON.stringify(list && [list.n, list.deck, list.use.length]));
  check(await p.evaluate(u => u.every(k => TB.db.card(k).faction === "WIZ-DOM"), (list && list.use) || []), "only WIZ-DOM cards have “Use”");
  await p.screenshot({ path: "/tmp/world-deck.png" });
  const d0 = list ? list.deck : 0;
  await p.evaluate(fk => { const b = [...document.querySelectorAll("#deckUse [data-act=pileUse]")].find(x => TB.ui.log.state.cards[x.dataset.id].key === fk); b.click(); }, fastKey); await p.waitForTimeout(300);
  const menu = await p.$$eval(".menu button", bs => bs.map(x => x.textContent));
  check(menu.length >= 1, "the card's own menu opens, as for a hand card: " + JSON.stringify(menu));
  await p.click(".menu button"); await p.waitForTimeout(300); await settle(); await p.waitForTimeout(200);
  const after = await p.evaluate(m => { const S = TB.ui.log.state; return { deck: S.players[m].zones.deck.length, used: S.players[m].deckPlayTurn === S.turn.number, on: AA4.deckPlayOn(S, TB.db, m), marked: document.querySelector(`.pile.deck[data-seat="${m}"]`).classList.contains("worlduse") }; }, me);
  check(after.deck === d0 - 1 && after.used && !after.on && !after.marked, "the card is declared from the deck; nothing more from the deck this turn: " + JSON.stringify(after));
  check(errs.length === 0, "no page errors" + (errs.length ? ": " + errs.join(" | ") : ""));
  console.log(fails.length ? fails.length + " failed" : "all passed");
  await b.close(); server.close(); process.exit(fails.length ? 1 : 0);

});
