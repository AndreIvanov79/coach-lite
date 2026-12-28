// Mini App QA in Chromium with a stand-in for Telegram (miniapp/test/telegram-mock.js): outside Telegram, an old
// Telegram, first launch (Accept → mode), the analyzer link, BackButton, settings that survive a restart, a summary
// from the analyzer, and the offline outbox. telegram.org is never contacted.
// Usage: npm run build && node scripts/qa-miniapp.mjs [--chrome /path/to/chrome] [--out artifacts/miniapp]
import http from "node:http";
import fs from "node:fs/promises";
import path from "node:path";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { toSummary, encodeSummary } from "../shared/summary.ts";
const bots = JSON.parse(await fs.readFile("shared/bots.json", "utf8"));

const arg = (name, fallback) => { const i = process.argv.indexOf("--" + name); return i > 0 ? process.argv[i + 1] : fallback; };
const dist = path.resolve("miniapp/dist"), out = path.resolve(arg("out", "artifacts/miniapp"));
await fs.mkdir(out, { recursive: true });
const mock = await fs.readFile("miniapp/test/telegram-mock.js", "utf8");
const types = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".svg": "image/svg+xml", ".mp3": "audio/mpeg" };
const server = http.createServer(async (req, res) => { try { let f = path.join(dist, decodeURIComponent(new URL(req.url, "http://x").pathname)); if (!f.startsWith(dist)) throw 0; if ((await fs.stat(f)).isDirectory()) f = path.join(f, "index.html"); res.writeHead(200, { "Content-Type": types[path.extname(f)] ?? "application/octet-stream" }).end(await fs.readFile(f)); } catch { res.writeHead(404).end(); } });
await new Promise(r => server.listen(0, "127.0.0.1", r));
const base = "http://127.0.0.1:" + server.address().port + "/";
const browser = await chromium.launch({ executablePath: arg("chrome", undefined), args: ["--autoplay-policy=no-user-gesture-required"] });
const errors = [];
// The analyzer itself is checked with this app in qa-loop.mjs; here its frame stays empty.
const EMPTY = r => r.fulfill({ status: 200, contentType: "text/html", body: "<!doctype html>" });

async function phone({ telegram = true } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 780 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  // The real script would overwrite the stand-in; answer it with nothing.
  await ctx.route("https://telegram.org/**", r => r.fulfill({ status: 200, contentType: "text/javascript", body: "" }));
  await ctx.route("**/Sport-coach-browser/**", EMPTY);
  if (telegram) await ctx.addInitScript(mock);
  const page = await ctx.newPage();
  page.on("pageerror", e => errors.push(String(e)));
  page.on("console", m => { if (m.type() === "error") errors.push(m.text()); });
  return page;
}
const shot = (page, name) => page.screenshot({ path: path.join(out, name + ".png") });
const cloud = page => page.evaluate(() => window.__tg.cloud());
const opened = page => page.evaluate(() => window.__tg.opened);
const backVisible = page => page.evaluate(() => document.documentElement.dataset.back === "1");

// Outside Telegram: explains itself and links to the bot.
{
  const page = await phone({ telegram: false });
  await page.goto(base);
  await page.waitForSelector("text=Open in Telegram");
  assert.equal(await page.getAttribute("a.button", "href"), "https://t.me/coach_desk_lite_bot?startapp");
  await page.context().close();
  console.log("outside Telegram: link to the bot");
}

// Telegram without CloudStorage (Bot API < 6.9).
{
  const page = await phone();
  await page.goto(base + "?mock&lang=ru&version=6.4");
  await page.waitForSelector("text=Update Telegram");
  await page.context().close();
  console.log("old Telegram: asks to update");
}

// First launch, Russian, Android.
const page = await phone();
await page.goto(base + "?mock&lang=ru&platform=android");
// English whatever Telegram's language is; the choice is on this very screen.
await page.waitForSelector("h1:text('Before you start')");
await page.click("role=radio[name='Русский']");
await page.waitForSelector("text=Перед началом");
assert.ok(!(await backVisible(page)), "no way back from the consent screen");
await shot(page, "1-consent");
await page.click("text=Политика конфиденциальности");
assert.match((await opened(page)).at(-1).url, /\/privacy\.html#ru$/);
await page.click("role=radio[name='Русский']"); await page.click("button:has-text('Принимаю')");
await page.waitForSelector("text=Как будете работать?");
assert.ok(!(await backVisible(page)));
await shot(page, "2-mode");
await page.click(".mode-card >> text=Self-training");
await page.waitForSelector("h1:text('Дневник')");
await page.waitForTimeout(200);
let profile = JSON.parse((await cloud(page)).profile);
assert.equal(profile.mode, "self"); assert.equal(profile.accepted.version, 0); assert.equal(profile.lang, "ru", "the chosen language is kept");
await shot(page, "3-home-self");

// New analysis → the analyzer in Chrome with the Self-training context.
await page.click("button:has-text('Разобрать видео')");
await page.waitForSelector("text=Что разбираем?");
assert.ok(await backVisible(page), "BackButton on inner screens");
await shot(page, "4-sport");
await page.click("button.row:has-text('Бокс')");
await page.waitForSelector("text=никуда не отправляется"); await page.click("button:has-text('Снять')");
assert.equal(await page.getAttribute(".analyzer iframe", "src"), "/Sport-coach-browser/boxing/#embed=1&act=camera&e=auto&l=ru", "the analyzer opens inside the app");
await page.evaluate(() => window.__tg.back()); await page.waitForSelector(".analyzer", { state: "detached" });
await page.evaluate(() => window.__tg.back());
await page.waitForSelector("h1:text('Дневник')");
assert.ok(!(await backVisible(page)));
console.log("first launch: consent → mode → home → the analyzer inside the app");

// Settings: language and mode, kept in the cloud across a restart.
await page.click("button[aria-label='Настройки']");
await page.waitForSelector("h1:text('Настройки')");
await page.waitForSelector("text=Облако Telegram: занято ключей 1 из 1024");
await shot(page, "5-settings");
await page.click("role=radio[name='Română']");
await page.waitForSelector("h1:text('Setări')");
await page.click("role=radio[name='Coach']");
await page.waitForTimeout(200);
profile = JSON.parse((await cloud(page)).profile);
assert.equal(profile.lang, "ro"); assert.equal(profile.mode, "coach");
await page.reload();
await page.waitForSelector("h1:text('Sportivi')");
console.log("settings: Romanian + Coach survive a restart");

// Offline: the change waits on the device and goes out when the network is back.
await page.evaluate(() => window.__tg.offline(true));
await page.click("button.chip");
await page.click(".mode-card >> text=Self-training");
await page.waitForSelector(".sync-bar");
assert.match(await page.textContent(".sync-bar"), /Netrimise în cloud: 1/);
await shot(page, "6-offline");
assert.equal(JSON.parse((await cloud(page)).profile).mode, "coach", "not in the cloud yet");
await page.evaluate(() => window.__tg.offline(false));
await page.waitForSelector(".sync-bar", { state: "detached" });
assert.equal(JSON.parse((await cloud(page)).profile).mode, "self");
// Offline, then the app is closed: the outbox survives and is sent on the next start.
await page.evaluate(() => window.__tg.offline(true));
await page.click("button.chip");
await page.click(".mode-card >> text=Coach");
await page.waitForSelector(".sync-bar");
await page.reload();
await page.waitForSelector("h1:text('Sportivi')");
await page.waitForFunction(() => JSON.parse(window.__tg.cloud().profile).mode === "coach");
console.log("offline: queued, shown, sent when back online and after a restart");

// A summary from the analyzer arrives in the Romanian Coach session: preview, nothing saved without a tap.
const boxing = (id, minute, values) => encodeSummary(toSummary({ id, sport: "boxing", exercise: "bag", createdAt: new Date(Date.UTC(2026, 10, 11, 10, minute)), duration: 20.9, coverage: 1, count: values[0],
  scalars: [{ id: "guardDrops", value: values[1], digits: 0 }, { id: "fullStraights", value: values[2], digits: 0 }, { id: "rotationBest", value: 50, digits: 0 }],
  findings: [{ code: "guard_drop", kind: "fault", tone: "attention", focus: true }, { code: "strong_rotation", kind: "strength", tone: "good" }] }, values[3] ? { athlete: values[3] } : {})).then(e => e.param);
await page.goto(base + "?mock&lang=ru&platform=android&startapp=" + await boxing("3f2a9c4e-8b1d-4e6f-9a2b-7c5d1e0f4a6b", 33, [24, 35, 90]));
await page.waitForSelector("h1:text('Analiză primită')");
assert.doesNotMatch(await page.textContent(".summary"), /Lovituri: 24/, "punches are not counted for the person");
assert.ok(await backVisible(page));
await page.evaluate(() => window.__tg.back());
await page.waitForSelector("h1:text('Sportivi')");
assert.ok(!Object.keys(await cloud(page)).some(k => k.startsWith("self_")), "nothing saved without the tap");
await page.goto(base + "?mock&lang=ru&startapp=r1_AAAA");
await page.waitForSelector("text=deteriorat");
console.log("summary from the analyzer: preview only; damaged link refused");

// My progress (new user, Russian): the first summary arrives before setup, is saved, a second one makes a chart.
{
  const p = await phone();
  const first = await boxing("a1111111-1111-4111-8111-111111111111", 10, [18, 52, 58]);
  await p.goto(base + "?mock&lang=ru&platform=android&user=3&startapp=" + first);
  await p.click("role=radio[name='Русский']"); await p.click("button:has-text('Принимаю')");
  await p.click(".mode-card >> text=Self-training");
  await p.waitForSelector("h1:text('Получен разбор')");
  const text = await p.textContent(".screen");
  for (const s of ["Работа на мешке", "Вторая рука опускается при ударе", "Корпус вкладывается в удар", "Рука падает, когда бьёт другая", "52%", "58%"]) assert.ok(text.includes(s), "shows " + s);
  await shot(p, "7-received");
  await p.click("button:has-text('Сохранить в «Мой прогресс»')");
  await p.click("button:has-text('Открыть')");
  await p.waitForSelector("text=График появится, когда будет хотя бы два разбора");
  await p.goto(base + "?mock&lang=ru&platform=android&user=3&startapp=" + await boxing("b2222222-2222-4222-8222-222222222222", 50, [26, 21, 60]));
  await p.click("button:has-text('Сохранить в «Мой прогресс»')");
  await p.click("button:has-text('Открыть')");
  await p.waitForSelector("svg.chart");
  assert.equal(await p.locator("svg.chart circle").count(), 2);
  assert.match(await p.textContent(".chart-card h3"), /Рука падает, когда бьёт другая/);
  assert.match(await p.textContent(".summary ~ .group .list, .list"), /лучше, было 52%/); assert.match(await p.textContent(".screen"), /как раньше/); assert.doesNotMatch(await p.textContent(".screen"), /Разворот плеч/);
  await p.click("button.figure:has-text('Прямые до конца')");
  assert.match(await p.textContent(".chart-card h3"), /Прямые до конца/);
  await p.evaluate(() => scrollTo(0, 0));
  await shot(p, "8-detail-chart");
  await p.evaluate(() => window.__tg.back());
  assert.equal(await p.locator("button.item").count(), 2);
  await shot(p, "9-progress");
  // The same link again: already saved. An athlete's summary: not saved until athletes exist.
  await p.goto(base + "?mock&lang=ru&user=3&startapp=" + first);
  await p.waitForSelector("text=Этот разбор уже сохранён.");
  await p.goto(base + "?mock&lang=ru&user=3&startapp=" + await boxing("c3333333-3333-4333-8333-333333333333", 55, [20, 30, 65, "Ab12Cd34"]));
  await p.waitForSelector("text=Это разбор для ученика");
  assert.equal(await p.locator("button:has-text('Сохранить')").count(), 0);
  // Delete one.
  await p.evaluate(() => window.__tg.back());
  await p.click("button.item >> nth=0");
  await p.click("button:has-text('Удалить разбор')");
  await p.waitForSelector("h1:text('Дневник')"); await p.waitForFunction(() => document.querySelectorAll("button.item").length === 1);
  const keys = await cloud(p);
  assert.deepEqual(Object.keys(keys).filter(k => k.startsWith("self_")), ["self_1"]);
  assert.equal(JSON.parse(keys.self_1).items.length, 1);
  assert.ok(!keys.self_1.includes("Ab12Cd34"));
  await p.context().close();
  console.log("My progress: saved after the tap, once; chart of any figure; athlete summaries wait; delete");
}

// Telegram Desktop: the analyzer opens in the default browser (no try_browser).
{
  const desk = await phone();
  await desk.goto(base + "?mock&lang=en&platform=tdesktop&user=7&theme=light");
  await desk.click("button:has-text('I accept')");
  await desk.click(".mode-card >> text=Self-training");
  await desk.click("button:has-text('Analyse a video')");
  await desk.click("button.row:has-text('Rhythmic gymnastics')");
  await desk.waitForSelector("h1:text('What are we doing?')"); await desk.click("button.row:has-text('Balances')"); await desk.waitForSelector("button:has-text('Film')");
  await shot(desk, "10-light-en");
  await desk.context().close();
  console.log("Telegram Desktop: gymnastics; light theme");
}

// Workout: a program, own combinations, the real run with voice and pause, the log, links to a chat and back.
{
  const p = await phone();
  await p.addInitScript(() => {
    window.__words = [];
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (when, from, length) { window.__words.push([when, from, length]); return start.call(this, when, from, length); };
  });
  await p.goto(base + "?mock&lang=ru&platform=android&user=5");
  await p.click("role=radio[name='Русский']"); await p.click("button:has-text('Принимаю')");
  await p.click(".mode-card >> text=Self-training");
  await p.click("button.train-card");
  await p.waitForSelector("h1:text('Тренировка')");
  await shot(p, "11-train");
  // Dictation: the text as a phone keyboard would write it; nonsense is refused, unknown words are shown.
  await p.click("button:text-is('Новая тренировка')");
  await p.fill("textarea", "просто болтаем");
  await p.click("button:has-text('Собрать тренировку')");
  await p.waitForSelector("text=Не нашёл ни ударов");
  await p.fill("textarea", "четыре раунда по три минуты отдых сорок секунд джеб кросс затем джеб вертушка левый хук");
  await shot(p, "17-dictation");
  await p.click("button:has-text('Собрать тренировку')");
  await p.waitForSelector("text=Добавлено комбинаций: 2");
  await p.waitForSelector("text=Не понял: вертушка.");
  await p.waitForSelector("text=4 × 3:00 · отдых 0:40");
  await p.waitForSelector(".combo:has-text('джеб – левый хук')");
  await shot(p, "18-dictated");
  await p.evaluate(() => window.__tg.back());
  await p.click("button.row:has-text('Как в бою')");
  await p.waitForSelector("text=джеб – кросс – левый хук");
  await p.click("role=radio[name='От простого к сложному']");
  await p.click("button[aria-label='Раунды +']");
  for (const k of ["джеб", "кросс", "уклон", "кросс"]) await p.click(`.builder__keys button:has(span:text-is('${k}'))`);
  await shot(p, "12-setup");
  await p.click("button:has-text('Добавить комбинацию')");
  await p.waitForSelector(".combo:has-text('джеб – кросс – уклон – кросс')");
  await p.click("role=radio[name='Левша']");
  await p.waitForSelector("text=джеб – кросс – правый хук");
  await p.click("role=radio[name='Правша']");
  await p.fill("input", "Моя первая");
  await p.click("button:text-is('Сохранить')");
  await p.waitForSelector("button:text-is('Сохранено')");
  await p.click("button:has-text('Отправить в чат')");
  const share = new URL((await opened(p)).at(-1).url), link = share.searchParams.get("url");
  assert.equal(share.origin + share.pathname, "https://t.me/share/url");
  assert.match(link, /^https:\/\/t\.me\/coach_desk_lite_bot\?startapp=w1_4-180-60-2-1_1-12-11a-1s2-o12-123-12d32-1b3-s23-1126-12s2$/);
  await p.evaluate(() => window.__tg.back());
  await p.waitForSelector("button.row:has-text('Моя первая')");

  // A friend opens such a link on the very first launch: consent and mode first, then the workout.
  const f = await phone();
  await f.addInitScript(() => { window.__words = []; const s = AudioBufferSourceNode.prototype.start; AudioBufferSourceNode.prototype.start = function (...a) { window.__words.push(a); return s.apply(this, a); }; });
  await f.goto(base + "?mock&lang=ru&user=6&startapp=w1_1-30-10-2-4qk_12-3");
  await f.click("role=radio[name='Русский']"); await f.click("button:has-text('Принимаю')");
  await f.click(".mode-card >> text=Self-training");
  await f.waitForSelector("h1:text('Вам прислали тренировку')");
  await shot(f, "13-from-link");
  await f.waitForSelector("text=по 30 секунд: приседания, хуки."); await f.locator("text=по 30 секунд").scrollIntoViewIfNeeded(); await shot(f, "26-tire-setup");
  await f.click("button:text-is('Начать')");
  await f.waitForSelector("text=Приготовьтесь");
  await f.waitForSelector(".run--tire", { timeout: 15000 }); await f.waitForSelector("text=приседания"); await shot(f, "25-tire");
  await f.waitForSelector(".run__combo:text-is('хуки')", { timeout: 35000 });
  await f.waitForSelector(".run--work", { timeout: 40000 });
  await f.waitForFunction(() => /джеб – кросс|левый хук/.test(document.querySelector(".run__combo").textContent), null, { timeout: 8000 });
  await shot(f, "14-run");
  await f.click("button:text-is('Пауза')");
  await f.waitForTimeout(300);
  const at = await f.textContent(".run__clock");
  await f.waitForTimeout(1500);
  assert.equal(await f.textContent(".run__clock"), at, "the clock stands still on pause");
  await f.click("button:text-is('Продолжить')");
  await f.waitForSelector("h1:text('Тренировка пройдена')", { timeout: 45000 });
  await shot(f, "15-done");
  const words = await f.evaluate(() => window.__words);
  assert.ok(words.length >= 12, "words were spoken: " + words.length);
  await f.waitForTimeout(200);
  const log = Object.entries(await cloud(f)).filter(([k]) => k.startsWith("train_"));
  assert.equal(log.length, 1);
  assert.deepEqual(JSON.parse(log[0][1]).items.map(x => [x.r, x.s]), [[1, 30]]);
  await f.click("button:has-text('Отправить результат')");
  assert.match(new URL((await opened(f)).at(-1).url).searchParams.get("text"), /раунды 1 из 1, время работы 0:30/);
  await f.click("button:text-is('Готово')");
  await f.waitForSelector("text=тренировок — 1, минут работы — 1");
  // Leaving in the middle with BackButton: asks, then shows what was done; under 30 s nothing is logged.
  await f.click("button.train-card"); await f.click("button.row:has-text('Только таймер')"); await f.click("button:text-is('Начать')");
  await f.waitForSelector("text=Приготовьтесь"); await f.waitForTimeout(300);
  await f.evaluate(() => window.__tg.back());
  await f.waitForSelector("h1:text('Тренировка закончена')");
  await f.goto(base + "?mock&lang=ru&user=6&startapp=w1_77-1-1-1_zz");
  await f.waitForSelector("text=Ссылка на тренировку повреждена");
  await f.context().close();
  // Coach: the same builder, addressed to an athlete. English and Romanian voices load.
  for (const lang of ["en", "ro"]) {
    const c = await phone(); const got = [];
    c.on("response", r => { if (r.url().endsWith(".mp3")) got.push([r.url().split("/").pop(), r.status()]); });
    await c.goto(base + "?mock&lang=" + lang + "&user=" + (lang === "en" ? 8 : 9));
    if (lang === "ro") await c.click("role=radio[name='Română']"); await c.click(".button"); await c.click(".mode-card >> text=Coach");
    await c.click("button.train-card"); await c.click("button.row >> nth=0");
    await c.waitForSelector(lang === "en" ? "text=Send to an athlete" : "text=Trimite sportivului");
    if (lang === "ro") await shot(c, "16-coach-ro");
    await c.click("button.sticky"); await c.waitForTimeout(600);
    assert.deepEqual(got, [[lang + ".mp3", 200]]);
    assert.equal(await c.locator(".run .hint:has-text('voice did not')").count(), 0);
    await c.context().close();
  }
  await p.context().close();
  console.log("workout: programs, own combinations, voice, pause, log, links to a chat and back");
}

// One app per sport: its name, no question about the sport, the way to its analyzer; a plain interval timer outside boxing.
for (const [app, sport, name] of [["gym", "fitness", "Fitness Coach"], ["rg", "rg", "Rhythm Coach"], ["boxing", "boxing", "Boxing Coach"]]) {
  const p = await phone(), got = []; p.on("response", r => { if (r.url().endsWith(".mp3")) got.push(r.status()); });
  await p.goto(base + app + "/?mock&lang=ru&platform=android&user=2" + app.length);
  await p.click("role=radio[name='Русский']"); await p.waitForSelector("text=" + name + " хранит ваши данные");
  await p.click("text=Политика конфиденциальности"); assert.equal(new URL((await opened(p)).at(-1).url).pathname, "/privacy.html");
  await p.click("button:has-text('Принимаю')"); await p.click(".mode-card >> text=Self-training");
  await p.waitForSelector(".header__title:text-is('" + name + "')"); assert.match(bots[app], /^[a-z][a-z0-9_]{1,28}bot$/); await p.waitForTimeout(250); await shot(p, "30-home-" + app);
  if (app === "boxing") await p.click("button:text-is('Разобрать видео')"); else { await p.click("button:text-is('Начать подход')"); await p.waitForSelector("h1:text('Что делаем?')"); await p.click("button.row:has-text('" + (app === "gym" ? "Жим лёжа" : "Равновесия") + "')"); await shot(p, "34-set-" + app); }
  await p.click("button:has-text('Снять')");
  assert.equal(await p.getAttribute(".analyzer iframe", "src"), "/Sport-coach-browser/" + sport + "/#embed=1&act=camera&e=" + { gym: "press", rg: "balance", boxing: "auto" }[app] + "&l=ru", "its own analyzer, told what to look for");
  await p.evaluate(() => window.__tg.back()); await p.waitForSelector(".analyzer", { state: "detached" }); await p.evaluate(() => window.__tg.back());
  await p.click("button.train-card");
  if (app === "boxing") { await p.waitForSelector("text=Как в бою"); await p.context().close(); continue; }
  await p.waitForSelector("h1:text('Интервальный таймер')"); assert.equal(await p.locator("text=/джеб|бокс|раунд/i").count(), 0, "nothing of boxing"); await shot(p, "31-train-" + app);
  await p.click("button:text-is('Свои интервалы')"); await p.waitForSelector("text=8 × 0:40 · отдых 0:20");
  assert.equal(await p.locator("textarea, .builder").count() + await p.locator("text=/джеб|раунд|ускор/i").count(), 0);
  for (let i = 0; i < 6; i++) await p.click("button[aria-label='Работа −']"); for (let i = 0; i < 2; i++) await p.click("button[aria-label='Отдых −']"); for (let i = 0; i < 6; i++) await p.click("button[aria-label='Подходы −']");
  await p.waitForSelector("text=2 × 0:10 · отдых 0:10"); await shot(p, "32-setup-" + app);
  await p.click("button:has-text('Отправить в чат')"); assert.equal(new URL((await opened(p)).at(-1).url).searchParams.get("url"), "https://t.me/" + (bots[app] ?? bots.general) + "?startapp=w1_2-10-10-1_");
  await p.click("button:text-is('Начать')"); await p.waitForSelector(".run--work", { timeout: 15000 }); await p.waitForSelector("text=Подход 1 из 2"); await shot(p, "33-run-" + app);
  await p.waitForSelector(".run--rest", { timeout: 15000 }); await p.waitForSelector("h1:text('Тренировка пройдена')", { timeout: 40000 }); await p.waitForSelector("text=Подходы: 2 из 2");
  await p.waitForSelector("button:has-text('Выбрать видео')");
  assert.deepEqual(got, [200], "the voice is found from the sport's folder"); await p.context().close();
}
console.log("sport apps: /boxing/, /gym/, /rg/ with their analyzers; interval timer");

// Finding a workout: by rules here, with the agent when Telegram serves the app; drills under a boxing analysis.
{
  const p = await phone();
  await p.goto(base + "?mock&lang=ru&user=11&startapp=" + await boxing("d4444444-4444-4444-8444-444444444444", 5, [18, -0.52, 158]));
  await p.click("role=radio[name='Русский']"); await p.click("button:has-text('Принимаю')"); await p.click(".mode-card >> text=Self-training");
  await p.waitForSelector("b:text('Рука у лица')");
  await p.locator("text=Что с этим делать").scrollIntoViewIfNeeded(); await shot(p, "19-drill");
  await p.click("button:has-text('Тренировка на это')");
  await p.waitForSelector("h1:text('Рука у лица')"); await p.waitForSelector("text=Проверяйте себя в зеркале"); await p.waitForSelector("text=4 × 1:30 · отдых 1:00");
  await p.evaluate(() => window.__tg.back()); await p.waitForSelector("h1:text('Получен разбор')"); await p.evaluate(() => window.__tg.back());
  await p.click("button.train-card"); await p.click("button.train-card:has-text('Подобрать')");
  await p.click("role=radio[name='Продвинутый']"); await p.click("button.chip:has-text('Хуки')"); await shot(p, "20-find");
  await p.click("button:text-is('Подобрать')");
  await p.waitForSelector("h1:text('Подобранная тренировка')"); assert.equal(await p.locator(".combo").count(), 8);
  assert.ok(await p.locator(".combo:has-text('хук')").count() >= 2);
  await p.evaluate(() => window.__tg.back()); await p.waitForSelector("h1:text('Подобрать тренировку')");
  await p.fill("textarea", "устаю в третьем раунде, хочу больше ног, 30 минут, без апперкотов"); await shot(p, "23-words");
  await p.click("button:text-is('Подобрать')");
  await p.waitForSelector("text=Понял так: Продвинутый, 30 мин, работа ног."); await p.waitForSelector("text=/отдых 1:00/"); await p.waitForSelector("text=Отдых не сокращаем");
  await p.waitForSelector("button.chip--on:has-text('Предварительное утомление')");
  assert.equal(await p.locator(".combo:has-text('апперкот')").count(), 0); assert.ok(await p.locator(".combo").filter({ hasText: /назад|шаг|разворот/ }).count() >= 3); await shot(p, "24-words-result");
  await p.evaluate(() => window.__tg.back()); await p.fill("textarea", "просто так"); await p.click("button:text-is('Подобрать')"); await p.waitForSelector("text=Текст не понял");
  await p.context().close();

  const c = await phone(), host = "https://app1.tgcloud.ai/";
  await c.context().route(host + "**", async r => { const f = path.join(dist, new URL(r.request().url()).pathname.replace(/\/$/, "/index.html")); await r.fulfill({ status: 200, contentType: types[path.extname(f)] ?? "application/octet-stream", body: await fs.readFile(f) }); });
  await c.addInitScript(() => { window.__asked = []; window.Telegram.WebApp.Serverless = { call(name, input, cb) { window.__asked.push([name, input]); setTimeout(() => window.__asked.length === 1
    ? cb(null, { by: "model", title: "Ноги в третьем раунде", why: "Учит отходить и отвечать.", workout: { rounds: 6, work: 120, rest: 60, pace: "slow", grow: true, combos: ["1", "o1", "o2", "12", "o12", "1o1"] } })
    : cb({ type: "ENDPOINT_ERROR", parameters: { code: "LIMIT" } }), 50); } }; });
  await c.goto(host + "?mock&lang=ru&user=12");
  await c.click("role=radio[name='Русский']"); await c.click("button:has-text('Принимаю')"); await c.click(".mode-card >> text=Self-training");
  await c.click("button:has-text('Разобрать видео')"); await c.click("button.row:has-text('Бокс')"); await c.click("button:has-text('Открыть разбор в браузере')");
  assert.equal((await opened(c)).at(-1).url, "https://andreivanov79.github.io/Sport-coach-browser/boxing/#coach=1&ret=coach_desk_lite_bot&l=ru", "another site: the analyzer opens in the browser"); await c.evaluate(() => window.__tg.back());
  await c.click("button.train-card"); await c.click("button.train-card:has-text('Подобрать')");
  await c.fill("textarea", "устаю в третьем раунде"); await shot(c, "21-agent");
  await c.click("button:text-is('Подобрать')");
  await c.waitForSelector("h1:text('Ноги в третьем раунде')"); await c.waitForSelector("text=Учит отходить и отвечать."); await shot(c, "22-agent-result");
  assert.deepEqual(await c.evaluate(() => window.__asked[0]), ["compose", { level: "amateur", minutes: 20, goals: [], text: "устаю в третьем раунде", lang: "ru" }]);
  await c.evaluate(() => window.__tg.back()); await c.click("button:text-is('Подобрать')");
  await c.waitForSelector("text=На сегодня запросы к модели закончились"); assert.ok(await c.locator(".combo").count() >= 4);
  await c.context().close();
  console.log("finding a workout: rules, agent, limit; drills for faults");
}

assert.deepEqual(errors, [], "no page errors");
await browser.close(); server.close();
console.log("Mini App: all checks passed. Screenshots in " + path.relative(process.cwd(), out));
