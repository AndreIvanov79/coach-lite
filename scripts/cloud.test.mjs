// The Serverless part without Telegram: the generated files are fresh, the agent corrects itself and falls back to rules,
// the endpoint counts requests. "sdk" and the key are replaced by stand-ins.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { generate } from "./cloud.mjs";

test("tgcloud/lib has the current rules (npm run cloud)", () => { for (const n of ["workout", "coach"]) assert.equal(fs.readFileSync(new URL(`../tgcloud/lib/${n}.js`, import.meta.url), "utf8"), generate(n)); });

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tgcloud-"));
fs.cpSync(new URL("../tgcloud", import.meta.url), dir, { recursive: true });
fs.writeFileSync(path.join(dir, "package.json"), '{"type":"module"}');
fs.mkdirSync(path.join(dir, "node_modules/sdk"), { recursive: true });
fs.writeFileSync(path.join(dir, "node_modules/sdk/package.json"), '{"type":"module","main":"i.js"}');
fs.writeFileSync(path.join(dir, "node_modules/sdk/i.js"), `const m = globalThis.__sdk = { counts: new Map(), sent: [], answers: [] };
export class EndpointError extends Error { constructor(d, p) { super(d); this.parameters = p; } }
export const kv = { async incr(k, n) { const v = (m.counts.get(k) ?? 0) + n; m.counts.set(k, v); return v; } };
export const fetch = async (url, init) => { m.sent.push({ url, ...init, body: JSON.parse(init.body) }); const a = m.answers.shift(); if (!a) return { ok: false, status: 529 }; return { ok: true, status: 200, json: async () => ({ content: [{ type: "tool_use", id: "t" + m.sent.length, name: "workout", input: a }] }) }; };`);
fs.writeFileSync(path.join(dir, "lib/secrets.js"), 'export const ANTHROPIC_API_KEY = "test-key";');
const compose = (await import(pathToFileURL(path.join(dir, "endpoints/compose.js")).href)).default, { check } = await import(pathToFileURL(path.join(dir, "lib/coach.js")).href);
const sdk = globalThis.__sdk, ctx = id => ({ initData: { user: { id, first_name: "Иван" } } });
const wish = { level: "amateur", minutes: 20, goals: ["defense"] };
const good = { title: "Slip and answer", why: "Trains the slip.", rounds: 6, work: 120, rest: 60, pace: "slow", combos: ["1", "2", "s2", "12", "o12", "1s2"] };

test("a good answer goes through; the person's name and id do not reach the model", async () => {
  sdk.answers.push(good);
  const r = await compose({ ...wish, text: "tired <legs>", lang: "ru" }, ctx(77001));
  assert.equal(r.by, "model"); assert.equal(r.title, "Slip and answer"); assert.deepEqual(r.workout.combos, good.combos); assert.equal(r.workout.grow, true);
  const q = sdk.sent.at(-1); assert.equal(q.url, "https://api.anthropic.com/v1/messages"); assert.equal(q.headers["x-api-key"], "test-key"); assert.equal(q.body.tool_choice.name, "workout");
  const all = JSON.stringify(q.body); assert.ok(!all.includes("77001") && !all.includes("Иван")); assert.ok(all.includes("Russian") && all.includes("tired  legs"));
});
test("mistakes go back to the model once", async () => {
  const n = sdk.sent.length; sdk.answers.push({ ...good, combos: ["1", "2", "s2", "12", "123", "1s2"] }, good);
  const r = await compose(wish, ctx(2)); assert.equal(r.by, "model"); assert.equal(sdk.sent.length, n + 2);
  const back = sdk.sent.at(-1).body.messages; assert.equal(back.length, 3); assert.match(back[2].content[0].content, /"123" uses 3/); assert.equal(back[2].content[0].tool_use_id, back[1].content[0].id);
});
test("still wrong, or no answer: rules choose", async () => {
  const bad = { ...good, combos: ["123456"] }; sdk.answers.push(bad, bad);
  for (const id of [3, 4]) { const r = await compose(wish, ctx(id)); assert.equal(r.by, "rules"); assert.deepEqual(check(r.workout, wish), []); }
});
test("limits and bad requests", async () => {
  await assert.rejects(compose({ level: "x" }, ctx(5)), e => e.parameters.code === "BAD_REQUEST");
  for (let i = 0; i < 10; i++) await compose(wish, ctx(6));
  const n = sdk.sent.length; await assert.rejects(compose(wish, ctx(6)), e => e.parameters.code === "LIMIT"); assert.equal(sdk.sent.length, n, "nothing is spent over the limit");
});
