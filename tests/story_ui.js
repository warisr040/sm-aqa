/* Story (Pack, Revise#453 – #456): the button, the Home banner and the Home card are shown to every visitor; story.html opens at once for everybody,
   without the login service or the database. python3 build.py && node tests/story_ui.js */
const { chromium } = require("playwright"); const http = require("http"), fs = require("fs"), path = require("path");
const root = path.join(__dirname, "..", "dist", "aquarian-age-helper");
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".jpg": "image/jpeg", ".png": "image/png" };
const server = http.createServer((q, r) => { const u = decodeURIComponent(q.url.split("?")[0]), p = path.join(root, u === "/" ? "index.html" : u); fs.readFile(p, (e, d) => { if (e) { r.writeHead(404); r.end(); } else { r.writeHead(200, { "content-type": TYPES[path.extname(p)] || "application/octet-stream" }); r.end(d); } }); });
let fails = 0; const ok = (c, m) => { console.log((c ? "  ✓ " : "  ✗ ") + m); if (!c) fails++; };
/* who: none (logged out) · ok (approved) · pending (a login without an account: the rules refuse it) */
const FAKE = who => `(() => {
  const user = ${who === "none" ? "null" : '{ uid: "u1", email: "u1@users.example.com", providerData: [{ providerId: "password" }] }'};
  const val = p => p === "users/u1" ? ${who === "pending" ? "null" : '{ id: "tester", playerName: "Tester", avatar: "p1", slots: {} }'} : null;
  const once = p => Promise.resolve({ val: () => val(p), exists: () => val(p) != null });
  const ref = p => ({ once: () => once(p), get: () => once(p), on() {}, off() {}, set: () => Promise.resolve(), update: () => Promise.resolve(), child: c => ref(p + "/" + c) });
  const auth = { currentUser: user, onAuthStateChanged(f) { setTimeout(() => f(user), 30); }, signOut: () => Promise.resolve() };
  window.firebase = { apps: [], initializeApp() { this.apps.push(1); return this; }, auth: () => auth, database: () => ({ ref }) };
})();`;
server.listen(0, async () => {
  const b = await chromium.launch(), base = `http://localhost:${server.address().port}/`;
  const open = async (who, page, size) => {
    const ctx = await b.newContext({ viewport: size || { width: 1280, height: 860 }, reducedMotion: "reduce" });
    if (who !== "none") await ctx.addInitScript(() => localStorage.setItem("aa-acct", JSON.stringify({ id: "tester", name: "Tester", avatar: "p1", email: "" })));
    await ctx.route(/drive\.google|googleusercontent|fonts\.|cdnjs|pages\.dev/, r => r.abort());
    await ctx.route(/firebasejs\//, r => r.fulfill({ contentType: "text/javascript", body: /app-compat/.test(r.request().url()) ? FAKE(who) : "" }));
    await ctx.route(/assets\/firebase-config\.js/, r => r.fulfill({ contentType: "text/javascript", body: 'window.AA_FIREBASE = { databaseURL: "https://example.invalid" };' }));
    const q = await ctx.newPage(), errs = [], asked = []; q.asked = asked; q.on("request", r => { if (/firebase/.test(r.url())) asked.push(r.url()); }); q.on("pageerror", e => errs.push(String(e))); q.errs = errs;
    await q.goto(base + page); await q.waitForTimeout(1200); return q;
  };
  const seen = q => q.evaluate(() => ["hdrStory", "homeStoryTop", "homeStory"].map(i => { const e = document.getElementById(i); return !!(e && e.offsetParent); }).join());
  const shown = q => q.evaluate(() => [...document.querySelectorAll("section.pg")].filter(x => x.offsetParent).map(x => x.id).join());

  let q = await open("none", "index.html");
  ok(await seen(q) === "true,true,true", "logged out: the Story button, the Home banner and the Home card are shown");
  await q.click("#homeStoryTop"); await q.waitForURL(/story\.html/); await q.waitForTimeout(500); ok(await shown(q) === "home", "logged out: the Home banner opens the story");
  ok(!q.errs.length, "no page error" + (q.errs[0] ? ": " + q.errs[0] : ""));
  q = await open("pending", "index.html");
  ok(await seen(q) === "true,true,true", "a login without an account: Story is shown too");
  q = await open("ok", "index.html");
  ok(await seen(q) === "true,true,true", "logged in: Story is shown");
  ok(await q.evaluate(() => [...document.querySelectorAll(".tabs [data-tab]")].map(x => x.dataset.tab).join()) === "home,cards,rules,deck,table,changelog", "the six tabs are unchanged");
  for (const t of ["cards", "rules", "deck", "changelog", "home"]) { await q.click(`.tabs [data-tab="${t}"]`); await q.waitForTimeout(250); ok(await q.evaluate(t => !document.getElementById("p-" + t).hidden, t), "tab opens: " + t); }
  ok(await q.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "no sideways scrolling on a computer");
  ok(!q.errs.length, "no page error" + (q.errs[0] ? ": " + q.errs[0] : ""));
  await q.click("#hdrStory"); await q.waitForURL(/story\.html/); await q.waitForTimeout(700);
  ok(await shown(q) === "home", "the Story button opens the story");
  q = await open("none", "index.html", { width: 390, height: 844 });
  ok(await q.evaluate(() => document.getElementById("homeStoryTop").getBoundingClientRect().bottom <= innerHeight), "phone: the Story banner is on the first screen");
  ok(await seen(q) === "true,true,true" && await q.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "phone: Story is shown and the page does not scroll sideways");
  if (process.env.SHOTS) await q.screenshot({ path: path.join(process.env.SHOTS, "home-phone.png") });
  await q.click("#homeStory a"); await q.waitForURL(/story\.html/); await q.waitForTimeout(500);
  ok(await shown(q) === "home", "phone: the Home card opens the story");

  q = await open("none", "story.html"); ok(await shown(q) === "home", "story.html opens for a visitor who is not logged in");
  ok(!q.asked.length, "it asks nothing of the login service or the database"); ok(!q.errs.length, "no page error" + (q.errs[0] ? ": " + q.errs[0] : ""));
  const n = await q.evaluate(() => document.querySelectorAll("section.pg").length); ok(n > 300, "all pages are there: " + n);
  ok(await q.evaluate(() => [...document.querySelectorAll(".pg.on a[href^='#']")].every(a => document.getElementById(a.getAttribute("href").slice(1)))), "the links of the first page lead somewhere");
  ok(await q.evaluate(() => !document.querySelector("meta[name=robots]") && document.querySelectorAll("link[rel=canonical][href='https://sm-aqa.netlify.app/story']").length === 1 && document.querySelector("meta[name=description]").content.length > 60), "search engines may list it: description and one address");
  await q.fill("#q", "aika"); await q.waitForTimeout(200); ok(await q.evaluate(() => document.querySelectorAll("#qr a").length > 0), "the character search works");
  await q.goto(base + "story.html#saga3"); await q.waitForTimeout(500); ok(await shown(q) === "saga3", "a direct link opens its page only");
  /* Revise#455: Japanese above English, buttons to the saved official pages, chapter list */
  const two = await q.evaluate(() => { const L = [...document.querySelectorAll(".bi li")], ja = /[\u3040-\u30ff\u4e00-\u9fff]/; return { n: L.length, bad: L.filter(l => l.children.length !== 2 || l.children[0].lang !== "ja" || !ja.test(l.children[0].textContent) || l.children[1].lang || ja.test(l.children[1].textContent)).length }; });
  ok(two.n > 600 && !two.bad, "every point is in Japanese, then in English: " + JSON.stringify(two));
  ok(await q.evaluate(() => [1, 2, 3, 4].every(k => [...document.querySelectorAll("#saga" + k + " .ev")].every(e => e.querySelector(".bi li")))), "no chapter of the four Sagas is empty");
  const ro = await q.evaluate(() => { const L = [...document.querySelectorAll("a.ro")]; return { n: new Set(L.map(a => a.href)).size, bad: L.filter(a => !/^https:\/\/web\.archive\.org\/web\/\d{14}\/https?:\/\/www\.aquarian-age\.org\//.test(a.href) || a.target !== "_blank" || a.rel !== "noopener").length }; });
  ok(ro.n === 44 && !ro.bad, "the buttons open the saved official pages in a new tab: " + JSON.stringify(ro));
  await q.click(".pg.on .jump summary"); await q.click('.pg.on .jump a[href="#e-s3-tower-of-will"]'); await q.waitForTimeout(400);
  ok(await shown(q) === "saga3" && await q.evaluate(() => { const y = document.getElementById("e-s3-tower-of-will").getBoundingClientRect().top; return y > 40 && y < 140; }), "the chapter list jumps to the chapter on the same page");
  ok(await q.evaluate(() => [...document.querySelectorAll("a[href^='#']")].every(a => document.getElementById(decodeURIComponent(a.getAttribute("href").slice(1))))), "every link inside the story leads somewhere");
  await q.click(".bar a.back"); await q.waitForTimeout(800); ok(await q.evaluate(() => !!document.getElementById("p-home")), "“← Main page” leads back to the site");
  if (process.env.SHOTS) { q = await open("none", "story.html", { width: 390, height: 844 }); await q.screenshot({ path: path.join(process.env.SHOTS, "story-phone.png") }); }
  if (process.env.SHOTS) { q = await open("ok", "index.html"); await q.evaluate(() => scrollTo(0, 260)); await q.waitForTimeout(300); await q.screenshot({ path: path.join(process.env.SHOTS, "home.png") }); }
  await b.close(); server.close(); console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
});
