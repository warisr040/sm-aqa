#!/usr/bin/env node
/* v4 game table · a target that lies in a pile (Revise#448, the report on A3-07 1102 コール・スピリット)

     python3 build.py && node tests/pile_target_ui.js

   Call Spirit's target is a named card in your own Damage Pile. Checks: the pile is blue, the hint says which pile to open,
   the card inside it can be clicked, and the card comes to the hand. */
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
    const all = TB.db.all(), pick = (f, t, n) => all.filter(c => c.faction === f && c.type === t).slice(0, n);
    const named = all.filter(c => c.type === "Character" && c.name && c.faction === "WIZ-DOM").slice(0, 3);
    const mk = (name, f, proj) => ({ name, cols: { Character: named.map(c => ({ k: c.key, n: 4 })).concat(pick(f, "Character", 12).map(c => ({ k: c.key, n: 2 }))), Break: pick(f, "Break", 5).map(c => ({ k: c.key, n: 2 })), Fast: pick(f, "Fast", 2).map(c => ({ k: c.key, n: 2 })), Project: [{ k: "A3-07 1102", n: 4 }], Permanent: pick(f, "Permanent", 2).map(c => ({ k: c.key, n: 2 })) } });
    localStorage.setItem("aa-decks", JSON.stringify([mk("CS test", "WIZ-DOM"), mk("CS test 2", "WIZ-DOM")])); localStorage.setItem("aa-autoskip", "false");
  });
  await p.reload(); await p.waitForTimeout(300);
  await p.click("[data-act=solo2]"); await p.waitForTimeout(300); await p.click("[data-act=keep]"); await p.waitForTimeout(200); await p.click("[data-act=keep]"); await p.waitForTimeout(300);
  const set = await p.evaluate(() => {
    const st = () => TB.ui.log.state, me = TB.viewSeat(), inf = id => TB.db.card(st().cards[id].key);
    const from = f => { const z = st().players[me].zones; return z.hand.concat(z.deck).find(f); };
    for (let i = 0; i < 2; i++) { const c = from(id => inf(id).type === "Character" && !inf(id).name); TB.send({ t: "move", seat: me, card: c, to: { z: "back" } }); }
    const cs = from(id => st().cards[id].key === "A3-07 1102"); if (st().cards[cs].place.z !== "hand") TB.send({ t: "move", seat: me, card: cs, to: { z: "hand" } });
    const nm = from(id => !!inf(id).name); TB.send({ t: "move", seat: me, card: nm, to: { z: "damage" } });
    const d = st().players[me].zones.deck; TB.send({ t: "move", seat: me, card: d.find(id => !inf(id).name), to: { z: "damage" } });   // a card without a name: not a target
    return { me, cs, nm, dmg: st().players[me].zones.damage.map(id => [id, st().cards[id].key, st().cards[id].faceUp]) };
  });
  const fails = [], check = (ok, msg) => { if (!ok) fails.push(msg); console.log((ok ? "  ✓ " : "  ✗ ") + msg); };
  for (let i = 0; i < 4 && await p.evaluate(() => TB.ui.log.state.turn.phase) !== "main"; i++) { await p.click("[data-act=next]"); await p.waitForTimeout(250); }
  await p.evaluate(cs => TB.send({ t: "declare", seat: TB.viewSeat(), kind: "set", card: cs }), set.cs); await p.waitForTimeout(400);
  const d = await p.evaluate(() => { const x = TB.ui.log.state.draft; return x && x.step; });
  check(d === "target", "Call Spirit is declared and waits for its target: " + d);
  check(await p.evaluate(me => document.querySelector(`.pile.damage[data-seat="${me}"]`).classList.contains("tgt"), set.me) && !(await p.evaluate(me => document.querySelector(`.pile.discard[data-seat="${me}"]`).classList.contains("tgt"), set.me)), "the Damage Pile that holds the card is blue; the Discard Pile is not");
  const hint = await p.$$eval(".hint", hs => hs.map(x => x.textContent).join(" | "));
  check(/open Player 1's Damage Pile \(blue border\) and click the card/.test(hint), "the hint says which pile to open: " + hint.slice(0, 160));
  await p.click(`.pile.damage[data-seat="${set.me}"]`); await p.waitForTimeout(400);
  const inside = await p.$$eval(".modal .opts.cards button", bs => bs.map(x => [x.dataset.id, x.dataset.act]));
  check(inside.filter(x => x[1] === "pileTarget").length === 1 && inside.find(x => x[1] === "pileTarget")[0] === set.nm && /blue border = click to choose/.test(await p.textContent(".modal")), "inside the pile only the named card has “Choose”: " + JSON.stringify(inside));
  await p.click(".modal [data-act=pileTarget]"); await p.waitForTimeout(500);
  check(await p.evaluate(() => !TB.ui.log.state.draft) && !(await p.$(".modal [data-act=pileTarget]")), "the click inside the pile chose the target (it used to open the card's details)");
  for (let k = 0; k < 8 && await p.evaluate(() => TB.ui.log.state.stack.length > 0); k++) { await p.evaluate(() => { const S = TB.ui.log.state, s = AA4.priorityNow(S); if (S.decisions.length) TB.send({ t: "choose", seat: S.decisions[0].seat, decision: S.decisions[0].id, pick: [] }); else if (s != null) TB.send({ t: "pass", seat: s }); }); await p.waitForTimeout(250); }
  check(await p.evaluate(nm => TB.ui.log.state.cards[nm].place.z, set.nm) === "hand", "the named card is in the hand");
  check(errs.length === 0, "no page errors" + (errs.length ? ": " + errs.join(" | ") : ""));
  console.log(fails.length ? fails.length + " failed" : "all passed");
  await b.close(); server.close(); process.exit(fails.length ? 1 : 0);

});
