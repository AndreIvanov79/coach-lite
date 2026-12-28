// The whole loop with the real analyzer inside the Mini App: film or pick a video → analysis → the line in the diary → advice.
// Both apps are served from one address as on GitHub Pages; the camera is a video file.
// node scripts/qa-loop.mjs --analyzer ../sport-coach-browser/dist --gym set.webm --gymcam set.mjpeg --box round.webm --boxcam round.mjpeg --rg element.webm [--chrome path]
import http from "node:http"; import fs from "node:fs/promises"; import path from "node:path"; import assert from "node:assert/strict"; import { chromium } from "playwright";
const arg = (n, d) => { const i = process.argv.indexOf("--" + n); return i > 0 ? process.argv[i + 1] : d; };
const mini = path.resolve("miniapp/dist"), analyzer = path.resolve(arg("analyzer")), out = path.resolve("artifacts/loop"); await fs.mkdir(out, { recursive: true });
const types = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".png": "image/png", ".svg": "image/svg+xml", ".mp3": "audio/mpeg", ".wasm": "application/wasm", ".json": "application/json", ".webmanifest": "application/manifest+json" };
const server = http.createServer(async (req, res) => { try {
  const url = new URL(req.url, "http://x"), p = decodeURIComponent(url.pathname);
  // Without a graphics card the test runs the analyzer on the processor; the fragment survives a redirect.
  if (/^\/Sport-coach-browser\/\w+\/$/.test(p) && !url.search && process.argv.includes("--cpu")) { res.writeHead(302, { location: p + "?cpu&e2e" }); res.end(); return; }
  const m = p.match(/^\/Sport-coach-browser\/(\w+)\/(.*)$/); let f = m ? path.join(analyzer, m[1], "pwa", m[2]) : path.join(mini, p.replace(/^\/coach-lite/, ""));
  if ((await fs.stat(f)).isDirectory()) f = path.join(f, "index.html"); const body = await fs.readFile(f); res.writeHead(200, { "content-type": types[path.extname(f)] ?? "application/octet-stream" }); res.end(body);
} catch { res.writeHead(404); res.end(); } });
await new Promise(r => server.listen(0, "127.0.0.1", r)); const base = "http://127.0.0.1:" + server.address().port + "/coach-lite/", mock = await fs.readFile("miniapp/test/telegram-mock.js", "utf8"), errors = [];
const launch = cam => chromium.launch({ executablePath: arg("chrome"), args: ["--autoplay-policy=no-user-gesture-required", "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", ...(cam ? ["--use-file-for-fake-video-capture=" + path.resolve(cam)] : [])] });
async function start(browser, app, user) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 780 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, permissions: ["camera"], serviceWorkers: "block" });
  await ctx.route("https://telegram.org/**", r => r.fulfill({ status: 200, contentType: "text/javascript", body: "" })); await ctx.addInitScript({ content: "if (window.parent === window) {" + mock + "}" });
  await ctx.addInitScript(() => setInterval(() => document.querySelector("#who:not([hidden]) #who-skip")?.click(), 300));
  await ctx.addInitScript(() => { const w = navigator.wakeLock, ask = w?.request.bind(w); if (w) w.request = k => { window.top.__awake = (window.top.__awake ?? 0) + 1; return ask(k); }; });
  const p = await ctx.newPage(); p.on("pageerror", e => errors.push(String(e))); p.on("console", m => { if (m.type() === "error") errors.push(m.text()); });
  await p.goto(base + app + "/?mock&lang=ru&platform=android&user=" + user); await p.click("role=radio[name='Русский']"); await p.click("button:has-text('Принимаю')"); await p.click(".mode-card >> text=Self-training"); return p;
}
const shot = (p, n) => p.screenshot({ path: path.join(out, n + ".png") }), cloud = async (p, k) => Object.entries(await p.evaluate(() => window.__tg.cloud())).filter(([x]) => x.startsWith(k)).flatMap(([, v]) => JSON.parse(v).items), LONG = { timeout: 600000 };
const only = arg("only", "");

if (!only || only === "gym") {
  const b = await launch(arg("gymcam")), p = await start(b, "gym", 31);
  await p.click("button:has-text('Начать подход')"); await shot(p, "1-exercises"); await p.click("button.row:text-is('Приседания до параллели›') , button.row:has-text('Приседания до параллели')");
  await p.waitForSelector("text=Какая у вас цель?"); await shot(p, "2-goal"); await p.click(".chip:text-is('Мышцы')"); await p.waitForTimeout(300); assert.equal(await p.locator("text=Какая у вас цель?").count(), 0, "asked once"); assert.equal(JSON.parse((await p.evaluate(() => window.__tg.cloud())).profile).goal, "muscle");
  await p.fill("#kg", "60"); await shot(p, "2-set"); await p.setInputFiles("input[type=file]", arg("gym"));
  await p.frameLocator(".analyzer iframe").locator("text=Не закрывайте приложение").waitFor({ timeout: 60000 }); await p.waitForTimeout(6000); await shot(p, "3-analysing"); assert.ok(await p.evaluate(() => window.__awake > 0), "the screen stays on"); await p.waitForSelector("text=Записано", LONG); await p.waitForTimeout(500); await shot(p, "4-written");
  const [line] = await cloud(p, "log_"), [sum] = await cloud(p, "self_"); assert.equal(line.w, 60); assert.equal(line.n, 10); assert.equal(line.e, "squat"); assert.equal(line.a, sum.id); assert.equal(line.g, 1); assert.equal(sum.k.steadyReps, 10); assert.equal(sum.k.deepReps, 100);
  await p.waitForSelector("text=Можно попробовать 62,5 кг"); assert.equal(await p.locator(".rest").count(), 0, "a picked video starts no rest");
  await p.click("role=radio[name='2']"); await p.waitForSelector("text=попробуйте повторов: 11"); await p.waitForTimeout(400); assert.equal((await cloud(p, "log_"))[0].l, 2); await shot(p, "4b-left"); await p.click("role=radio[name='2']"); await p.waitForSelector("text=Можно попробовать 62,5 кг"); await p.waitForTimeout(400); assert.equal((await cloud(p, "log_"))[0].l, undefined);
  await p.click("button[aria-label='Вес, кг +']"); await p.waitForTimeout(300); assert.equal((await cloud(p, "log_"))[0].w, 62.5); await p.click("button[aria-label='Вес, кг −']");
  await p.click("button:has-text('Видео со скелетом')"); await p.waitForTimeout(1500); await shot(p, "5-skeleton");
  { const f = p.frameLocator(".analyzer iframe"), size = async () => { const b = await f.locator("#player-section").boundingBox(); return [Math.round(b.width), Math.round(b.height)]; }, native = () => p.evaluate(() => !!document.fullscreenElement || !!document.querySelector(".analyzer iframe").contentDocument.fullscreenElement);
    await f.locator("#fullscreen").click(); assert.deepEqual(await size(), [390, 780], "the video covers the screen"); assert.equal(await native(), false, "without the phone's own fullscreen"); await shot(p, "5b-fullscreen");
    await f.locator("#fullscreen-close").click(); assert.ok((await size())[1] < 700, "the cross brings it back");
    await f.locator("#fullscreen").click(); await p.evaluate(() => window.__tg.back()); await p.waitForTimeout(200); assert.ok((await size())[1] < 700, "Back leaves only the full screen"); }
  await p.evaluate(() => window.__tg.back()); await p.waitForSelector("text=Записано");
  await p.click("button:has-text('Ещё подход')"); await p.waitForSelector("text=В прошлый раз"); await shot(p, "6-next-set"); await p.click("button:has-text('Поставить 62,5 кг')");
  // Without a video: the rest starts by itself.
  await p.click("button:has-text('Записать без видео')"); await p.waitForSelector(".rest"); await p.waitForSelector("text=Новый рекорд"); await shot(p, "7-manual");
  // Filmed with the camera, analysed from the recording.
  await p.click("button:has-text('Ещё подход')"); await p.click("button:has-text('Снять')"); const f = p.frameLocator(".analyzer iframe"); await f.locator("#live-start:enabled").waitFor(LONG); await p.waitForTimeout(3000); await shot(p, "8-camera");
  await f.locator("#live-start").click(); await p.waitForTimeout(24000); await f.locator("#live-stop").click(); await p.waitForSelector("text=Записано", LONG); await p.waitForTimeout(300); await shot(p, "9-filmed");
  if (arg("dump")) await fs.writeFile(arg("dump"), await p.frames().find(f => f.url().includes("Sport-coach-browser")).evaluate(() => JSON.stringify(window.__sportCoach.report())));
  const lines = await cloud(p, "log_"); console.log("filmed:", JSON.stringify(lines.at(-1))); assert.equal(lines.length, 3); assert.ok(lines.at(-1).a); assert.ok(lines.at(-1).n >= 7, "reps of the filmed set: " + lines.at(-1).n);
  await p.evaluate(() => window.__tg.back()); await p.waitForSelector("text=Дальше"); await p.waitForTimeout(300); await shot(p, "10-home"); assert.equal(await p.locator(".analyzer").count(), 0, "the analyzer is closed"); assert.equal(await p.locator("button.item").count(), 3);
  await p.reload(); await p.waitForSelector("button.item"); assert.equal(await p.locator("button.item").count(), 3, "after a restart");
  await b.close(); console.log("gym: picked and filmed sets write themselves down; weight, advice, record, rest");
}
if (!only || only === "boxing") {
  const b = await launch(arg("boxcam")), p = await start(b, "boxing", 32);
  await p.click("button.train-card"); await p.click("button.row:has-text('Первые шаги')"); await p.click("role=radio[name='Первый']"); for (let i = 0; i < 3; i++) await p.click("button[aria-label='Раунды −']"); for (let i = 0; i < 2; i++) await p.click("button[aria-label='Раунд −']"); await p.locator("text=Снять раунд").scrollIntoViewIfNeeded(); await shot(p, "11-film-on");
  await p.click("button:text-is('Начать')"); await p.waitForTimeout(3000); await shot(p, "12-stand"); await p.waitForSelector("text=● Запись", { timeout: 20000 }); await p.waitForTimeout(2000); await shot(p, "13-recording");
  await p.waitForSelector("button:has-text('Разобрать снятое видео')", { timeout: 60000 }); await shot(p, "14-done"); await p.click("button:has-text('Разобрать снятое видео')"); await p.waitForSelector(".findings, text=Повторяющихся ошибок не найдено", LONG).catch(() => p.waitForSelector(".summary", LONG)); await p.waitForTimeout(500); await shot(p, "15-round-analysed");
  // A moment of the report: the player spent the end of the analysis in a hidden frame and must still show the place and play.
  { await p.click("button:has-text('Видео со скелетом')"); const f = p.frameLocator(".analyzer iframe"); await f.locator("#report-button").click(); await f.locator("#report-section").evaluate(x => x.querySelectorAll("details").forEach(d => { d.open = true; }));
    const link = f.locator("#report-section [data-time]:visible").last(), at = Number(await link.getAttribute("data-time")); await link.click(); await p.waitForTimeout(1500);
    const v = await f.locator("#player-section video").evaluate(x => ({ t: x.currentTime, paused: x.paused, ready: x.readyState, ended: x.ended })); assert.ok((!v.paused || v.ended) && v.ready >= 2 && v.t >= at - .6 && v.t < at + 3, "the moment " + at + " " + JSON.stringify(v)); await shot(p, "15b-moment"); await p.evaluate(() => window.__tg.back()); await p.waitForTimeout(300); }
  const [line] = await cloud(p, "log_"), [sum] = await cloud(p, "self_"); console.log("round:", JSON.stringify(line), JSON.stringify(sum)); assert.equal(line.e, "first"); assert.equal(line.n, 1); assert.equal(line.ok, undefined, "clean or not is for the person to say"); assert.equal(line.a, sum.id); assert.ok(sum.d >= 250 && sum.d <= 320, "30 s were filmed: " + sum.d);
  await p.evaluate(() => window.__tg.back()); await p.waitForSelector("h1:text('Дневник')"); await p.waitForTimeout(300); await shot(p, "16-home-boxing"); assert.equal(await p.locator("button.item").count(), 1, "one line: the workout with its analysis");
  await p.click("button.train-card"); await p.click("button.row:has-text('Первые шаги')"); await p.waitForSelector("text=В прошлый раз");
  await b.close(); console.log("boxing: the round is filmed during the workout, analysed and linked to it");
}
if (!only || only === "rg") {
  const b = await launch(), p = await start(b, "rg", 33); await p.click("button:has-text('Начать подход')"); await p.click("button.row:has-text('Элемент')"); await p.setInputFiles("input[type=file]", arg("rg")); await p.waitForSelector("text=Записано", LONG); await p.waitForTimeout(500); await shot(p, "17-rg");
  const [line] = await cloud(p, "log_"); assert.equal(line.s, "r"); assert.equal(line.e, "element"); assert.equal(line.n, 1); await p.click("button[aria-label='Попытки +']"); await p.click("button[aria-label='Попытки +']"); await p.waitForTimeout(300); assert.equal((await cloud(p, "log_"))[0].n, 3);
  await p.evaluate(() => window.__tg.back()); await p.waitForSelector("h1:text('Дневник')"); await shot(p, "18-home-rg"); await b.close(); console.log("gymnastics: an attempt writes itself down");
}
assert.deepEqual(errors.filter(e => !/WebGL|GPU|INFO|delegate|gl_context|OpenGL/.test(e)), []); server.close(); console.log("Loop: all checks passed. Screenshots in artifacts/loop"); process.exit(0);
