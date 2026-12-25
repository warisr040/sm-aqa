/* Story for logged-in players (Pack, Revise#453), with a stand-in for Firebase: python3 build.py && node tests/story_ui.js
   Optional: STORY=path/to/story-content.json node tests/story_ui.js — also opens the real text (kept outside this repository). */
const { chromium } = require("playwright"); const http = require("http"), fs = require("fs"), path = require("path");
const root = path.join(__dirname, "..", "dist", "aquarian-age-helper");
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".jpg": "image/jpeg", ".png": "image/png" };
const server = http.createServer((q, r) => { const p = path.join(root, decodeURIComponent(q.url.split("?")[0])); fs.readFile(p, (e, d) => { if (e) { r.writeHead(404); r.end(); } else { r.writeHead(200, { "content-type": TYPES[path.extname(p)] || "application/octet-stream" }); r.end(d); } }); });
let fails = 0; const ok = (c, m) => { console.log((c ? "  ✓ " : "  ✗ ") + m); if (!c) fails++; };
const real = process.env.STORY ? JSON.parse(fs.readFileSync(process.env.STORY, "utf8")) : null;
const small = { v: 1, main: '<section class="pg" id="home" data-t="Directory"><h1>Story test page</h1></section>', idx: "[]" };
/* who: none (logged out) · ok (approved) · pending (a login without an account: the rules refuse it) · empty (approved, no text uploaded) · norule (approved, the database rule for story/ is not there yet) */
const FAKE = (who, story) => `(() => {
  const user = ${who === "none" ? "null" : '{ uid: "u1", email: "u1@users.example.com", providerData: [{ providerId: "password" }] }'};
  const val = p => p === "users/u1" ? ${who === "pending" ? "null" : '{ id: "tester", playerName: "Tester", avatar: "p1", slots: {} }'} : p === "story" ? ${who === "ok" ? JSON.stringify(story) : "null"} : null;
  const once = p => (p === "story" && ${who === "pending" || who === "norule"} ? Promise.reject(Object.assign(new Error("permission_denied at /story"), { code: "PERMISSION_DENIED" })) : Promise.resolve({ val: () => val(p), exists: () => val(p) != null }));
  const ref = p => ({ once: () => once(p), get: () => once(p), on() {}, off() {}, set: () => Promise.resolve(), update: () => Promise.resolve(), child: c => ref(p + "/" + c) });
  const auth = { currentUser: user, onAuthStateChanged(f) { setTimeout(() => f(user), 30); }, signOut: () => Promise.resolve() };
  window.firebase = { apps: [], initializeApp() { this.apps.push(1); return this; }, auth: () => auth, database: () => ({ ref }) };
})();`;
server.listen(0, async () => {
  const b = await chromium.launch(), base = `http://localhost:${server.address().port}/`;
  const open = async (who, page, size, story) => {
    const ctx = await b.newContext({ viewport: size || { width: 1280, height: 860 }, reducedMotion: "reduce" });
    if (who !== "none") await ctx.addInitScript(() => localStorage.setItem("aa-acct", JSON.stringify({ id: "tester", name: "Tester", avatar: "p1", email: "" })));
    await ctx.route(/drive\.google|googleusercontent|fonts\.|cdnjs|pages\.dev/, r => r.abort());
    await ctx.route(/firebasejs\//, r => r.fulfill({ contentType: "text/javascript", body: /app-compat/.test(r.request().url()) ? FAKE(who, story || small) : "" }));
    await ctx.route(/assets\/firebase-config\.js/, r => r.fulfill({ contentType: "text/javascript", body: 'window.AA_FIREBASE = { databaseURL: "https://example.invalid" };' }));
    const q = await ctx.newPage(), errs = []; q.on("pageerror", e => errs.push(String(e))); q.errs = errs;
    await q.goto(base + page); await q.waitForTimeout(1200); return q;
  };
  const seen = q => q.evaluate(() => ["hdrStory", "homeStory"].map(i => { const e = document.getElementById(i); return !!(e && e.offsetParent); }).join());
  const gate = q => q.evaluate(() => (document.getElementById("gm") || {}).textContent || "");

  let q = await open("none", "index.html");
  ok(await seen(q) === "false,false", "logged out: no Story button and no Story card");
  ok(!q.errs.length, "no page error" + (q.errs[0] ? ": " + q.errs[0] : ""));
  q = await open("pending", "index.html");
  ok(await seen(q) === "false,false", "a login without an account: no Story button and no Story card");
  q = await open("ok", "index.html");
  ok(await seen(q) === "true,true", "logged in: the Story button and the Home card are shown");
  ok(await q.evaluate(() => [...document.querySelectorAll(".tabs [data-tab]")].map(x => x.dataset.tab).join()) === "home,cards,rules,deck,table,changelog", "the six tabs are unchanged");
  for (const t of ["cards", "rules", "deck", "changelog", "home"]) { await q.click(`.tabs [data-tab="${t}"]`); await q.waitForTimeout(250); ok(await q.evaluate(t => !document.getElementById("p-" + t).hidden, t), "tab opens: " + t); }
  ok(await q.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "no sideways scrolling on a computer");
  ok(!q.errs.length, "no page error" + (q.errs[0] ? ": " + q.errs[0] : ""));
  await q.click("#hdrStory"); await q.waitForURL(/story\.html/); await q.waitForTimeout(700);
  ok(await q.evaluate(() => document.body.classList.contains("in") && !document.getElementById("gm")), "the Story button opens the story");
  q = await open("ok", "index.html", { width: 390, height: 844 });
  ok(await seen(q) === "true,true" && await q.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "phone: Story is shown and the page does not scroll sideways");
  if (process.env.SHOTS) await q.screenshot({ path: path.join(process.env.SHOTS, "home-phone.png") });
  await q.click("#homeStory a"); await q.waitForURL(/story\.html/); await q.waitForTimeout(500);
  ok(await q.evaluate(() => document.body.classList.contains("in")), "phone: the Home card opens the story");

  q = await open("none", "story.html"); ok(/for logged-in users/.test(await gate(q)), "story.html logged out: asks to log in");
  q = await open("pending", "story.html"); ok(/not approved yet/.test(await gate(q)), "story.html without an approved account: closed");
  for (const w of ["empty", "norule"]) { q = await open(w, "story.html"); ok(/being prepared/.test(await gate(q)), "story.html before the text or the rule is there (" + w + "): being prepared"); }
  const page = fs.readFileSync(path.join(root, "story.html"), "utf8");
  ok(page.length < 60000 && !fs.existsSync(path.join(root, "story-content.json")), "the story text is not in the site's files");
  if (real) {
    ok(!real.main.match(/<p[^>]*>[^<]{60,}/g).some(x => page.includes(x)), "no paragraph of the real story is in story.html");
    q = await open("ok", "story.html", null, real); const n = await q.evaluate(() => document.querySelectorAll("section.pg").length);
    ok(n > 300, "the real story opens: " + n + " pages"); ok(!q.errs.length, "no page error" + (q.errs[0] ? ": " + q.errs[0] : ""));
    ok(await q.evaluate(() => [...document.querySelectorAll('a[href="./"],a[href="index.html"]')].some(a => a.offsetParent)), "the story has a way back to the main page");
    if (process.env.SHOTS) await q.screenshot({ path: path.join(process.env.SHOTS, "story.png") });
  }
  if (process.env.SHOTS) { q = await open("ok", "index.html"); await q.evaluate(() => scrollTo(0, 260)); await q.waitForTimeout(300); await q.screenshot({ path: path.join(process.env.SHOTS, "home.png") }); }
  await b.close(); server.close(); console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
});
