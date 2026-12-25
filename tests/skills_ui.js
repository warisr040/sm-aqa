#!/usr/bin/env node
/* v4 game table · skills one by one, "played as", and the class named at a declaration (Pack, Revise#429 / #431 / #432)

     python3 build.py && node tests/skills_ui.js [screenshot folder]

   Solo two decks; the field is set up by hand. Checks what a player sees: "2 × Bind 1" on the character and two Bind 1
   chips in its details; the "Played as" note of A3-PR PR328; the class picker of A4-04 0711 when it is declared. */
"use strict";
const http = require("http"), fs = require("fs"), path = require("path");
const { chromium } = require("playwright");
const ROOT = path.join(__dirname, "..", "dist", "aquarian-age-helper");
const SHOTS = process.argv[2] || path.join(require("os").tmpdir(), "aa4-shots-sk");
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
      const all = TB.db.all(), pick = (f, t, n) => all.filter(c => c.faction === f && c.type === t && !c.name).slice(0, n);
      const mk = (name, f, chars, extra) => ({ name, cols: { Character: chars.map(k => ({ k, n: 4 })).concat(pick(f, "Character", 10).map(c => ({ k: c.key, n: 2 }))), Break: (extra.Break || []).map(k => ({ k, n: 4 })).concat(pick(f, "Break", 4).map(c => ({ k: c.key, n: 2 }))), Fast: (extra.Fast || []).map(k => ({ k, n: 4 })).concat(pick(f, "Fast", 2).map(c => ({ k: c.key, n: 2 }))), Project: pick(f, "Project", 2).map(c => ({ k: c.key, n: 2 })), Permanent: (extra.Permanent || []).map(k => ({ k, n: 4 })).concat(pick(f, "Permanent", 1).map(c => ({ k: c.key, n: 2 }))) } });
      localStorage.setItem("aa-decks", JSON.stringify([mk("Skills test", "Darklore", ["A3-01 0040"], { Break: ["A3-PR PR328"], Permanent: ["A3-03 0555"], Fast: ["A4-04 0711"] }), mk("E.G.O. test", "E.G.O.", [], {})]));
      localStorage.setItem("aa-autoskip", "false");
    });
    await p.reload(); await p.waitForTimeout(300);
    await p.click("[data-act=solo2]"); await p.waitForTimeout(300); await p.click("[data-act=keep]"); await p.waitForTimeout(200); await p.click("[data-act=keep]"); await p.waitForTimeout(300);
    const set = await p.evaluate(() => {
      const st = () => TB.ui.log.state, me = TB.viewSeat(), key = id => st().cards[id].key;
      const from = (k, zs) => { const z = st().players[me].zones; return (zs || ["hand", "deck"]).flatMap(n => z[n]).find(id => key(id) === k); };
      const c = from("A3-01 0040"); TB.send({ t: "move", seat: me, card: c, to: { z: "front" } });
      const ch = AA4.charOfCard(st(), c).id;
      TB.send({ t: "move", seat: me, card: from("A3-03 0555"), to: { z: "char", ch, role: "perm" } });
      const d = st().players[me].zones.deck; TB.send({ t: "move", seat: me, card: d[d.length - 1], to: { z: "char", ch, role: "power" } });
      // three plain Darklore characters (the factor of A4-04 0711) with a power card each
      const plain = []; for (let i = 0; i < 3; i++) { const z = st().players[me].zones, x = z.hand.concat(z.deck).find(id => { const inf = TB.db.card(key(id)); return inf.type === "Character" && inf.faction === "Darklore" && key(id) !== "A3-01 0040"; }); TB.send({ t: "move", seat: me, card: x, to: { z: "back" } }); const id = AA4.charOfCard(st(), x).id; plain.push(id); const dd = st().players[me].zones.deck; TB.send({ t: "move", seat: me, card: dd[dd.length - 1], to: { z: "char", ch: id, role: "power" } }); }
      const pr = from("A3-PR PR328"); if (st().cards[pr].place.z !== "hand") TB.send({ t: "move", seat: me, card: pr, to: { z: "hand" } });
      const terr = from("A4-04 0711"); if (st().cards[terr].place.z !== "hand") TB.send({ t: "move", seat: me, card: terr, to: { z: "hand" } });
      return { me, ch, plain, pr, terr };
    });
    await p.waitForTimeout(300);
    // 1. the skill line of the character: every Bind by itself
    const line = await p.textContent(`.ch[data-ch="${set.ch}"] .sk`);
    check(/2 × Bind 1/.test(line) && !/Bind 2/.test(line), "the character shows “2 × Bind 1”, not “Bind 2”: " + line);
    await p.evaluate(ch => { TB.ui.modal = { kind: "card", id: AA4.topOf(TB.ui.log.state.chars[ch]), ch }; TB.render(); }, set.ch); await p.waitForTimeout(200);
    const chips = await p.$$eval(".card-details .cur-skill .chip", xs => xs.map(x => [x.textContent.trim(), x.className]));
    const binds = chips.filter(x => /^Bind 1/.test(x[0]));
    check(binds.length === 2 && binds.filter(x => / gain/.test(x[1])).length === 1, "card details: two Bind 1 chips, one printed and one gained: " + JSON.stringify(chips.map(x => x[0])));
    await p.screenshot({ path: SHOTS + "/1-bind.png" });
    // 2. PR328 is played as another card: the note says so
    await p.evaluate(id => { TB.ui.modal = { kind: "card", id, ch: null }; TB.render(); }, set.pr); await p.waitForTimeout(200);
    const note = await p.isVisible("#sameAsNote") ? await p.textContent("#sameAsNote") : "";
    check(/Played as “/.test(note) && /A3-05 0834/.test(note), "PR328: “Played as …” with the card it is: " + note.slice(0, 90));
    await p.screenshot({ path: SHOTS + "/2-played-as.png" });
    await p.evaluate(() => { TB.ui.modal = null; TB.render(); });
    // 3. A4-04 0711: the class is named when the card is declared
    for (let i = 0; i < 4 && await p.evaluate(() => TB.ui.log.state.turn.phase) !== "main"; i++) { await p.click("[data-act=next]"); await p.waitForTimeout(250); }
    await p.evaluate(s => TB.send({ t: "declare", seat: s.me, kind: "set", card: s.terr }), set); await p.waitForTimeout(300);
    const dec = await p.evaluate(() => { const d = TB.ui.log.state.decisions[0]; return d ? { reason: d.reason, n: d.options.length, first: (d.labels || [])[0] } : null; });
    check(dec && /name a class/.test(dec.reason) && dec.n >= 1 && / of your Controlled Characters/.test(dec.first || ""), "0711: the class is asked at the declaration, your own classes first: " + JSON.stringify(dec));
    const btns = await p.$$eval('[data-act=choose]', bs => bs.map(x => x.textContent));
    check(btns.length === (dec ? dec.n : -1), "the class buttons are on the screen: " + btns.length);
    await p.screenshot({ path: SHOTS + "/3-class.png" });
    await p.click('[data-act=choose]'); await p.waitForTimeout(300);
    const dr = await p.evaluate(() => { const d = TB.ui.log.state.draft; return d ? { icon: d.icon, step: d.step } : null; });
    check(dr && dr.icon && (dr.step === "pay" || dr.step === "target"), "the class is named; the cost and the target follow: " + JSON.stringify(dr));
    const blue = await p.evaluate(() => { const S = TB.ui.log.state, d = S.draft; return d && d.step === "target" ? [...TB.ctx().tgt].every(k => { const id = k.replace("ch:", ""); return S.chars[id] && AA4.charStats(S, TB.db, id).icons.includes(d.icon); }) : null; });
    check(blue !== false, "only characters with the named class may be the target" + (blue == null ? " (pay step first)" : ""));
    await b.close();
  } catch (e) { fails.push(String(e && e.stack || e)); console.log(e); }
  check(errs.length === 0, "no page errors" + (errs.length ? ": " + errs.join(" | ") : ""));
  console.log(`\nscreenshots: ${SHOTS}\n${fails.length ? fails.length + " failed" : "all passed"}`);
  server.close(); process.exit(fails.length ? 1 : 0);
});
