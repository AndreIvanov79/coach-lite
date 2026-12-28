import test from "node:test";
import assert from "node:assert/strict";
import { Store, browserKV, memoryKV } from "./cloud.ts";
import { advise, days, entryFrom, isRecord, lastEntry, loadDiary, putEntry, record, removeEntry, validateEntry, type Entry } from "./diary.ts";
import { analyzerExercise, exerciseGroups, exerciseName, findingAdvice, findingTone } from "./dictionary.ts";
import { embedUrl, readMessage } from "./embed.ts";
import { putSelf, loadBatches, flatten } from "./progress.ts";
import type { Summary } from "../../../shared/summary.ts";

const T = 29_900_000;
const set = (i: number, o: Partial<Entry> = {}): Entry => ({ id: "e" + i, t: T + i, s: "f", e: "bench_press", w: 60, n: 8, ...o });
const seen = (o: Partial<Summary> = {}): Summary => ({ v: 1, id: "sum1", s: "f", e: "bench_press", t: T, d: 200, c: 95, n: 8, k: { reps: 8, steadyReps: 8 }, f: ["full_elbow_rom"], ...o });
const open = async () => { const s = new Store(memoryKV(), browserKV(null)); await s.init(); return s; };

test("lines are added, changed, removed and split over keys", async () => {
  const store = await open();
  for (let i = 0; i < 90; i++) await putEntry(store, set(i, { a: "analysis-" + i, g: 1 }));
  assert.ok((await store.keys()).length > 1, "more than one key"); let all = await loadDiary(store);
  assert.equal(all.length, 90); assert.equal(all[0].id, "e89");
  await putEntry(store, set(5, { w: 62.5 })); await removeEntry(store, "e6"); all = await loadDiary(store);
  assert.equal(all.length, 89); assert.equal(all.find(e => e.id === "e5")?.w, 62.5);
  assert.equal(validateEntry({ ...set(1), w: -5, n: 1.5, extra: 1 })?.w, undefined); assert.equal(validateEntry({ ...set(1), s: "x" }), null);
});
test("a video fills the line: its reps, the weight of the last such set", () => {
  const diary = [set(2, { w: 62.5 }), set(1)], e = entryFrom(seen({ n: 10 }), diary);
  assert.equal(e.n, 10); assert.equal(e.w, 62.5); assert.equal(e.a, "sum1"); assert.equal(e.g, 1);
  assert.equal(entryFrom(seen({ f: ["asymmetry"] }), diary, { w: 40 }).w, 40); assert.equal(entryFrom(seen({ f: ["arms_not_stretched"] }), diary).g, undefined);
  assert.equal(entryFrom(seen({ e: "plank", n: null, k: { hold: 42.4 }, f: [] }), []).q, 42);
});
test("advice: more weight only for even reps without mistakes", () => {
  assert.deepEqual(advise(set(1), seen()), { key: "heavier", w: 62.5 }); assert.deepEqual(advise(set(1, { w: 10 }), seen()), { key: "heavier", w: 11 });
  assert.deepEqual(advise(set(1, { w: undefined }), seen()), { key: "reps", n: 9 });
  assert.deepEqual(advise(set(1), seen({ k: { steadyReps: 6 }, f: ["set_fades"] })), { key: "hold", n: 6, of: 8 });
  assert.deepEqual(advise(set(1), seen({ k: { steadyReps: 3 }, f: ["set_fades"] })), { key: "lighter", n: 3, of: 8, w: 52.5 });
  assert.deepEqual(advise(set(1), seen({ f: ["shallow_squat"] })), { key: "technique", fault: "shallow_squat", w: 60 });
  assert.equal(advise(set(1), seen({ f: ["set_slows"] }))?.key, "hard"); assert.equal(advise(set(1), null)?.key, "film"); assert.equal(advise(set(1), seen({ c: 40 }))?.key, "unsure");
  assert.equal(advise(set(1), seen({ k: { deepReps: 50, steadyReps: 8 } }))?.key, "keep", "half of the squats shallow: no more weight"); assert.equal(advise(null, null), null);
  assert.deepEqual(advise(set(1, { s: "r", e: "balance", w: undefined }), seen({ s: "r", f: ["rg_balance_short"] })), { key: "technique", fault: "rg_balance_short" });
});
test("advice depends on the goal and on the reps left", () => {
  const faded = seen({ k: { steadyReps: 3 }, f: ["set_fades"] });
  assert.deepEqual(advise(set(1), faded, "muscle"), { key: "tired", n: 3, of: 8 }); assert.deepEqual(advise(set(1), faded, "strength"), { key: "earlier", n: 3, of: 8 }); assert.equal(advise(set(1), faded, "health")?.key, "lighter"); assert.equal(advise(set(1), faded, "none")?.key, "lighter");
  assert.equal(advise(set(1, { l: 0 }), seen())?.key, "limit"); assert.deepEqual(advise(set(1, { l: 2 }), seen()), { key: "close", n: 9 }); assert.equal(advise(set(1, { l: 4 }), seen())?.key, "heavier");
  assert.equal(validateEntry(set(1, { l: 3 }))?.l, 3); assert.equal(validateEntry(set(1, { l: 9 }))?.l, undefined);
  assert.equal(findingTone("asymmetry"), "info"); assert.equal(findingTone("press_not_locked"), "info"); assert.equal(findingTone("arms_not_stretched"), "attention"); assert.equal(findingTone("squat_above_parallel"), "info");
});
test("records: clean ones apart, the first set is none", () => {
  const diary = [set(4, { w: 80, n: 3 }), set(3, { w: 70, n: 5, g: 1 }), set(2, { w: 60, n: 8, g: 1 }), set(1, { w: 50, n: 10 })];
  assert.equal(record(diary, "bench_press", false)?.id, "e4"); assert.equal(record(diary, "bench_press", true)?.id, "e3");
  assert.ok(isRecord(diary, diary[0])); assert.ok(!isRecord([set(1)], set(1))); assert.ok(!isRecord(diary, set(5, { w: 60, n: 8 })));
  const pull = [set(2, { e: "pullup", w: undefined, n: 9 }), set(1, { e: "pullup", w: undefined, n: 8 })]; assert.ok(isRecord(pull, pull[0]));
  assert.equal(lastEntry(diary, "f", "bench_press")?.id, "e4"); assert.equal(days([set(1), set(2), set(3 + 3000)]).length, 2);
});
test("every exercise of the diary has a name and something the analyzer looks for", () => {
  const all = [...exerciseGroups("f").flatMap(g => g.ids.map(id => ["f", id] as const)), ...exerciseGroups("r").flatMap(g => g.ids.map(id => ["r", id] as const))];
  assert.ok(all.length > 40); assert.equal(new Set(all.map(x => x.join())).size, all.length);
  for (const [s, id] of all) { for (const l of ["ru", "en", "ro"] as const) assert.ok(exerciseName({ s, e: id }, l), id); assert.notEqual(analyzerExercise(s, id), "auto", id); }
  assert.equal(analyzerExercise("f", "bench_press"), "press"); assert.equal(analyzerExercise("f", "auto"), "auto"); assert.equal(analyzerExercise("b", "jab"), "auto");
  for (const c of ["shallow_squat", "guard_low", "set_fades", "rg_balance_short", "hip_sag"]) assert.ok(findingAdvice(c, "ru"), c);
});
test("the analyzer in a frame: address, messages, the same report again replaces the saved one", async () => {
  assert.equal(embedUrl("fitness", { camera: true, exercise: "press", lang: "ru" }), "/Sport-coach-browser/fitness/#embed=1&act=camera&e=press&l=ru");
  assert.equal(readMessage({ type: "ready" }), null); assert.equal(readMessage({ from: "analyzer", type: "result", summary: { v: 1 } }), null);
  assert.deepEqual(readMessage({ from: "analyzer", type: "result", summary: seen() }), { type: "result", summary: seen() });
  const store = await open(); await putSelf(store, seen()); await putSelf(store, seen({ n: 9 })); const all = flatten(await loadBatches(store)); assert.equal(all.length, 1); assert.equal(all[0].n, 9);
});
