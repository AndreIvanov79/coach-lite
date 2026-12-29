// The browser version (no Telegram at all, telegram.org closed): start, a set, the real analyzer, "Back" and the phone's gesture,
// a reload, no network, a copy of the diary, moving a diary from Telegram, a workout link, a new version.
// Usage: npm run build && node scripts/qa-browser.mjs --analyzer ../sport-coach-browser/dist --gym set.webm [--chrome path]
import http from "node:http"; import fs from "node:fs/promises"; import path from "node:path"; import assert from "node:assert/strict"; import { chromium } from "playwright";
const arg = (n, d) => { const i = process.argv.indexOf("--" + n); return i > 0 ? process.argv[i + 1] : d; };
const out = path.resolve("artifacts/browser"), mini = path.join(out, "site"), analyzer = path.resolve(arg("analyzer")); await fs.rm(out, { recursive: true, force: true }); await fs.mkdir(out, { recursive: true }); await fs.cp("miniapp/dist", mini, { recursive: true });
const types = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".png": "image/png", ".svg": "image/svg+xml", ".mp3": "audio/mpeg", ".wasm": "application/wasm", ".json": "application/json", ".webmanifest": "application/manifest+json" };
let closed = false, slow = false;
const server = http.createServer(async (req, res) => { try {
  if (closed) { req.socket.destroy(); return; } if (slow) return;
  const url = new URL(req.url, "http://x"), p = decodeURIComponent(url.pathname);
  if (/^\/Sport-coach-browser\/\w+\/$/.test(p) && !url.search) { res.writeHead(302, { location: p + "?cpu&e2e" }); res.end(); return; }
  // The redirect above exists only here and a service worker may not answer with it, so the analyzer goes without one.
  if (/^\/Sport-coach-browser\/\w+\/sw\.js$/.test(p)) { res.writeHead(200, { "content-type": "text/javascript" }); res.end(""); return; }
  const m = p.match(/^\/Sport-coach-browser\/(\w+)\/(.*)$/); let f = m ? path.join(analyzer, m[1], "pwa", m[2]) : path.join(mini, p.replace(/^\/coach-lite/, ""));
  if ((await fs.stat(f)).isDirectory()) f = path.join(f, "index.html"); const body = await fs.readFile(f); res.writeHead(200, { "content-type": types[path.extname(f)] ?? "application/octet-stream" }); res.end(body);
} catch { res.writeHead(404); res.end(); } });
await new Promise(r => server.listen(0, "127.0.0.1", r)); const base = "http://127.0.0.1:" + server.address().port + "/coach-lite/", mock = await fs.readFile("miniapp/test/telegram-mock.js", "utf8"), errors = [], outside = [];
const browser = await chromium.launch({ executablePath: arg("chrome"), args: ["--autoplay-policy=no-user-gesture-required", "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"] });
async function phone(options = {}) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 780 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, acceptDownloads: true, permissions: ["camera", "clipboard-read", "clipboard-write"], ...options });
  ctx.on("request", r => { if (!r.url().startsWith("http://127.0.0.1") && /^http/.test(r.url())) outside.push(r.url()); });
  await ctx.route("https://telegram.org/**", r => r.abort());
  await ctx.addInitScript(() => { setInterval(() => document.querySelector("#who:not([hidden]) #who-skip")?.click(), 300); navigator.canShare = () => false; navigator.share = undefined; });
  const p = await ctx.newPage(); p.on("dialog", d => console.log("dialog:", d.type(), d.message())); p.on("pageerror", e => errors.push(String(e))); p.on("console", m => { if (m.type() === "error" && !closed && !slow) errors.push(m.text()); }); return p;
}
const shot = (p, n) => p.screenshot({ path: path.join(out, n + ".png") });
async function setup(p, app) { await p.goto(base + app + "/"); await p.click("role=radio[name='Русский']"); await shot(p, "1-consent"); await p.click("button:has-text('Принимаю')"); await p.click(".mode-card >> text=Self-training"); await p.waitForSelector("h1:text('Дневник')"); }
const db = (p, app) => p.evaluate(name => new Promise((yes, no) => { const r = indexedDB.open(name); r.onerror = no; r.onsuccess = () => { const s = r.result.transaction("kv").objectStore("kv"), k = s.getAllKeys(), v = s.getAll(); v.onsuccess = () => { yes(Object.fromEntries(k.result.map((x, i) => [x, v.result[i]]))); r.result.close(); }; }; }), "coach-lite-" + app);
const lines = async (p, app) => Object.entries(await db(p, app)).filter(([k]) => k.startsWith("log_")).flatMap(([, v]) => JSON.parse(v).items);
const back = ".header .back", LONG = { timeout: 600000 };

const p = await phone({ colorScheme: "light" });
await setup(p, "gym");
assert.equal(await p.locator(back).count(), 0, "nowhere to go back to from the diary"); await shot(p, "2-home-light");
// Three ways back: our button, the phone's gesture, and out of the app from the diary.
await p.click("button[aria-label='Настройки']"); await p.waitForSelector("text=Всё сохранено в этом браузере"); await p.waitForTimeout(200); await shot(p, "3-settings");
assert.doesNotMatch(await p.innerText(".screen"), /облак/i, "nothing about the Telegram cloud");
await p.click(back); await p.waitForSelector("h1:text('Дневник')"); await p.waitForTimeout(200); assert.equal(await p.locator(back).count(), 0);
await p.click("button:has-text('Начать подход')"); await p.click("button.row:has-text('Приседания до параллели')"); await p.waitForTimeout(200);
await p.goBack(); await p.waitForSelector("h1:text('Дневник')"); await p.waitForTimeout(200); assert.match(p.url(), /\/gym\/$/, "the gesture stays in the app");
console.log("start and Back: our button and the phone's gesture");

// A set without a video, then one with the real analyzer.
await p.click("button:has-text('Начать подход')"); await p.click("button.row:has-text('Приседания до параллели')"); await p.click(".chip:text-is('Мышцы')"); await p.fill("#kg", "60");
await p.click("button:has-text('Записать без видео')"); await p.waitForSelector(".rest"); await p.waitForTimeout(300); assert.equal((await lines(p, "gym")).length, 1);
await p.click("button:has-text('Ещё подход')"); await p.setInputFiles("input[type=file]", arg("gym"));
await p.frameLocator(".analyzer iframe").locator("text=Не закрывайте приложение").waitFor({ timeout: 60000 }); await p.waitForSelector(".analyzer .back"); await shot(p, "4-analysing");
await p.waitForSelector("text=Записано", LONG); await p.waitForTimeout(500);
let list = await lines(p, "gym"); assert.equal(list.length, 2); assert.equal(list[1].n, 10); assert.ok(list[1].a);
await p.click("button:has-text('Видео со скелетом')"); await p.waitForTimeout(800); await shot(p, "5-skeleton"); await p.click(".analyzer .back"); await p.waitForSelector(".analyzer", { state: "hidden" }); await p.waitForSelector("text=Записано");
await p.click("button:has-text('Видео со скелетом')"); await p.waitForTimeout(500); await p.goBack(); await p.waitForSelector(".analyzer", { state: "hidden" }); await p.waitForSelector("text=Записано");
await p.click(back); await p.waitForSelector("button.item"); await shot(p, "6-home");
console.log("a set by hand and a set from a video are in this browser's diary");

// A reload, then no network at all.
await p.evaluate(() => navigator.serviceWorker.ready); await p.waitForFunction(() => !!navigator.serviceWorker.controller);
closed = true; await p.reload(); await p.waitForSelector("button.item"); assert.equal(await p.locator("button.item").count(), 2);
await p.click("button.train-card"); await p.locator("button.row").first().click(); await p.click("button:text-is('Начать')"); await p.waitForTimeout(2500); await shot(p, "7-timer-offline");
assert.equal(await p.locator("text=Голос").count(), 0, "the voice works without a network"); assert.match(await p.innerText(".run__clock"), /\d:\d\d/);
{ let asked = ""; p.once("dialog", d => { asked = d.message(); void d.accept(); }); await p.goBack(); await p.waitForSelector("h1:has-text('Тренировка')"); assert.ok(asked, "asks before stopping"); }
await p.click("button:has-text('Готово')"); await p.waitForSelector("h1:text('Дневник')");
closed = false; await p.waitForTimeout(400); slow = true; const t0 = Date.now(); await p.reload(); await p.waitForSelector("button.item"); assert.ok(Date.now() - t0 < 9000, "a dead network does not hold the app"); slow = false; server.closeAllConnections();
console.log("no network: the diary, the timer and the voice work");

// A copy: saved, brought into an empty browser, and once more.
await p.click("button[aria-label='Настройки']"); const [download] = await Promise.all([p.waitForEvent("download"), p.click("button:has-text('Сохранить копию')")]);
assert.match(download.suggestedFilename(), /^coach-gym-\d{4}-\d\d-\d\d\.json$/); const copy = path.join(out, "copy.json"); await download.saveAs(copy);
const q = await phone({ colorScheme: "dark" }); await setup(q, "gym"); await q.click("button[aria-label='Настройки']"); await q.click("button:has-text('Добавить из копии')"); await q.setInputFiles("input[type=file]", copy);
await q.waitForSelector("text=Добавлено: записей 2, разборов 1"); await shot(q, "8-brought"); await q.click("button:has-text('Добавить из копии')"); await q.setInputFiles("input[type=file]", copy); await q.waitForSelector("text=уже есть");
await q.click(back); await q.waitForSelector("button.item"); assert.equal(await q.locator("button.item").count(), 2); await q.waitForTimeout(200); await shot(q, "9-home-dark");
// The other sports have diaries of their own.
await q.goto(base + "boxing/"); await q.waitForSelector("h1:text('Before you start')"); await q.click("role=radio[name='Русский']"); await q.click("button:has-text('Принимаю')"); await q.click(".mode-card >> text=Self-training");
await q.click("button[aria-label='Настройки']"); await q.click("button:has-text('Добавить из копии')"); await q.setInputFiles("input[type=file]", copy); await q.waitForSelector("text=другого вида спорта"); await q.click(back);
console.log("a copy: saved to a file, added once, another sport's is refused");

// A workout link: made here, opens here, in the same page too.
await q.click("button.train-card"); await q.locator("button.row", { hasText: "Первые шаги" }).click(); await q.click("button:has-text('Отправить')"); await q.waitForSelector("text=Ссылка скопирована");
const link = (await q.evaluate(() => navigator.clipboard.readText())).split("\n").at(-1); assert.ok(link.startsWith(base + "boxing/#start=w1_"), link);
await q.goto(link); await q.waitForSelector("h1:text('Вам прислали тренировку')"); await q.waitForLoadState(); await q.waitForTimeout(300); assert.equal(await q.evaluate(() => location.hash), "", "read once"); await shot(q, "10-link"); await q.click(back); await q.waitForSelector("h1:text('Дневник')");
console.log("a workout link opens the browser version");

// The camera is opened once: the one chosen before the start, and the same one next time (Telegram asks at every opening).
{ const c = await phone(); await c.context().addInitScript(() => { const m = navigator.mediaDevices, ask = m.getUserMedia.bind(m); m.getUserMedia = o => { (window.top.__cams ??= []).push(o.video.facingMode); return ask(o); }; });
  const cams = () => c.evaluate(() => (window.__cams ?? []).splice(0)); await setup(c, "boxing"); await c.click("button.train-card"); await c.locator("button.row", { hasText: "Первые шаги" }).click();
  await c.click("role=radio[name='Первый']"); await c.click("role=radio[name='Основная']"); await shot(c, "13-camera"); await c.click("button:text-is('Начать')"); await c.waitForSelector(".camera"); await c.waitForTimeout(1500); assert.deepEqual(await cams(), ["environment"]);
  c.once("dialog", d => void d.accept()); await c.click("button:has-text('Закончить')"); await c.click("button:has-text('Готово')");
  const film = async () => { await c.click("button:has-text('Разобрать видео')"); await c.click("button:has-text('Снять')"); await c.frameLocator(".analyzer iframe").locator("#live-start").waitFor({ timeout: 60000 }).catch(async e => { await shot(c, "x"); throw e; }); await c.waitForTimeout(1500); };
  await film(); assert.deepEqual(await cams(), ["environment"]); await c.frameLocator(".analyzer iframe").locator("#live-switch").click(); await c.waitForTimeout(1500); assert.deepEqual(await cams(), ["user"]);
  await c.click(".analyzer .back"); await c.waitForSelector(".analyzer", { state: "detached" }); await c.click(back); await film(); assert.deepEqual(await cams(), ["user"], "the camera chosen last time opens first"); await c.context().close(); }
console.log("the camera chosen last time opens at once");

// From Telegram to the browser: the diary goes through the clipboard.
{ const t = await phone(); await t.context().addInitScript({ content: "if (window.parent === window) {" + mock + "}" }); await t.goto(base + "rg/?mock&lang=ru&user=77"); await t.click("role=radio[name='Русский']"); await t.click("button:has-text('Принимаю')"); await t.click(".mode-card >> text=Self-training");
  assert.equal(await t.evaluate(() => document.documentElement.dataset.web), undefined); await t.click("button:has-text('Начать подход')"); await t.click("button.row:has-text('Элемент')"); await t.click("button:has-text('Записать без видео')"); await t.waitForSelector(".rest"); await t.evaluate(() => window.__tg.back());
  await t.click("button[aria-label='Настройки']"); await t.waitForSelector("text=Облако Telegram"); assert.equal(await t.locator(".back").count(), 0, "Telegram has its own Back"); assert.equal(await t.locator(".install").count(), 0); await t.waitForTimeout(200); await shot(t, "11-telegram-settings");
  await t.click("button:has-text('Скопировать дневник')"); await t.waitForSelector("text=Дневник скопирован"); const text = await t.evaluate(() => navigator.clipboard.readText()); assert.ok(!text.includes("hash=") && !text.includes("query_id"), "nothing of Telegram's launch data");
  await t.waitForTimeout(100); assert.equal((await t.evaluate(() => navigator.serviceWorker.getRegistrations())).length, 0, "inside Telegram nothing is installed"); await t.context().close();
  const w = await phone(); await setup(w, "rg"); await w.click("button[aria-label='Настройки']"); await w.click("button:has-text('Добавить из копии')"); await w.fill("textarea", text); await w.click("button:text-is('Добавить')"); await w.waitForSelector("text=Добавлено: записей 1"); await w.context().close(); }
console.log("a diary moves from Telegram to the browser");

// An iPhone: the icon is offered before the diary is started.
{ const i = await phone({ userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1" }); await i.goto(base + "boxing/"); await i.click("role=radio[name='Русский']"); await i.waitForSelector("text=На экран „Домой“"); await shot(i, "12-iphone"); await i.context().close(); }
// Opened by Telegram while its script does not load: never an empty browser diary instead of the real one.
{ const i = await phone(); await i.goto(base + "boxing/#tgWebAppData=x&tgWebAppVersion=9.0"); await i.waitForSelector("a:has-text('Open in Telegram')"); await i.context().close(); errors.splice(0, errors.length, ...errors.filter(e => !/ERR_FAILED/.test(e))); }

// A new version shows from its first opening.
{ const was = await fs.readFile(path.join(mini, "gym/index.html"), "utf8"); await fs.writeFile(path.join(mini, "gym/index.html"), was.replace("<title>", "<title>New ")); await p.reload(); assert.match(await p.title(), /^New /); }
// Can be installed: what Chrome asks of a manifest.
for (const app of ["", "boxing/", "gym/", "rg/"]) { const url = base + app, m = await (await fetch(url + "manifest.webmanifest")).json(); assert.equal(m.display, "standalone"); for (const i of m.icons) assert.equal((await fetch(new URL(i.src, url + "manifest.webmanifest"))).status, 200, app + i.src); }
{ const cdp = await p.context().newCDPSession(p), { installabilityErrors } = await cdp.send("Page.getInstallabilityErrors"); assert.deepEqual(installabilityErrors.filter(e => e.errorId !== "in-incognito"), []); }
assert.deepEqual(outside.filter(u => !u.startsWith("https://telegram.org/")), [], "nothing goes anywhere else"); assert.deepEqual(errors.filter(e => !/WebGL|GPU|INFO|delegate|gl_context|OpenGL/.test(e)), []);
await browser.close(); server.close(); console.log("Browser version: all checks passed. Screenshots in artifacts/browser"); process.exit(0);
