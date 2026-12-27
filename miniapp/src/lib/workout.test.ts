import test from "node:test";
import assert from "node:assert/strict";
import { INTERVALS, MOVE_KEYS, PROGRAMS, TIRES, TIRE_KEYS, WARNING, clock, decodeWorkout, doneBy, encodeWorkout, interval, phases, program, roundCalls, roundCombos, tireAt, totalSeconds, type ProgramId, type Workout, validateWorkout } from "./workout.ts";
import { word } from "./player.ts";
import { addSession, loadSaved, loadSessions, saveWorkout, removeWorkout, week } from "./trainlog.ts";
import { LIMITS, Store, browserKV, memoryKV } from "./cloud.ts";
import voices from "./voices.json" with { type: "json" };

const ids = Object.keys(PROGRAMS) as ProgramId[];
test("a workout survives the link and fits Telegram's startapp", () => {
  for (const id of ids) { const p = encodeWorkout(program(id)); assert.match(p, /^[A-Za-z0-9_-]{1,512}$/); assert.deepEqual(decodeWorkout(p), program(id)); }
  const big: Workout = { rounds: 15, work: 300, rest: 120, pace: "fast", combos: Array.from({ length: 20 }, () => "12345612") };
  assert.ok(encodeWorkout(big).length <= 512); assert.deepEqual(decodeWorkout(encodeWorkout(big)), big);
});
test("handmade links are refused", () => {
  for (const p of ["w1_", "w1_99-120-60-1_12", "w1_6-120-60-1_12z", "w1_6-120-60-1_123456123", "w1_6-120-60-1_12-", "w1_6-5-60-1_", "w1_6-120-60-3_12", "w1_6-120-60-1_" + "12-".repeat(300) + "1"]) assert.equal(decodeWorkout(p), null, p);
  assert.equal(validateWorkout({ rounds: 1.5, work: 60, rest: 30, pace: "fast", combos: [] }), null);
});
test("phases: get ready, rounds with rest between them, no rest at the end", () => {
  const w = { ...program("timer"), rounds: 3, work: 60, rest: 30 };
  assert.deepEqual(phases(w).map(p => p.kind), ["prepare", "work", "rest", "work", "rest", "work"]);
  assert.equal(totalSeconds(w), 10 + 180 + 60);
  const hard = { ...w, push: true, tire: "qf" };
  assert.deepEqual(phases(hard).map(p => p.kind), ["prepare", "tire", "work", "rest", "work", "rest", "work"]); assert.deepEqual(decodeWorkout(encodeWorkout(hard)), hard);
  // The words follow the exercises of this very workout, in its order; nothing is fixed.
  assert.deepEqual([0, 29.9, 30, 59, 75].map(t => tireAt(hard, t)), ["squats", "squats", "fastStraights", "fastStraights", "fastStraights"]);
  assert.equal(tireAt({ ...hard, tire: "b" }, 45), "burpees"); assert.equal(phases({ ...hard, tire: "qfb" })[1].end, 10 + 90);
  assert.equal(decodeWorkout("w1_3-60-30-1-4_12")!.tire, "fu", "links of the first version"); assert.equal(validateWorkout({ ...w, tire: "zz" })!.tire, undefined); assert.equal(validateWorkout({ ...w, tire: "ff" })!.tire, undefined);
  assert.deepEqual(doneBy(hard, 70), { rounds: 0, seconds: 0 });
  assert.deepEqual(doneBy(w, 5), { rounds: 0, seconds: 0 });
  assert.deepEqual(doneBy(w, 100 + 15), { rounds: 1, seconds: 75 });
  assert.deepEqual(doneBy(w, 250), { rounds: 3, seconds: 180 });
  assert.equal(clock(61), "1:01"); assert.equal(clock(.2), "0:01"); assert.equal(clock(0), "0:00");
});
test("calls: inside the round, one at a time, no repeats in a row, quiet for the ten-second warning", () => {
  const spoken = (c: string) => c.length * .6;
  for (const id of ids) for (let n = 0; n < 50; n++) {
    const w = program(id), p = phases(w)[1], calls = roundCalls(w, p, spoken);
    if (!w.combos.length) { assert.equal(calls.length, 0); continue; }
    assert.ok(calls.length >= 8, id + " " + calls.length);
    calls.forEach((c, i) => {
      assert.ok(c.at >= p.start + 1.5 && c.until <= p.end - .5);
      const says = c.at + spoken(c.combo), warn = p.end - WARNING;
      assert.ok(says <= warn || c.at >= warn + 1.5, "over the warning");
      if (i) { assert.ok(c.at >= calls[i - 1].until + 1); if (roundCombos(w, p.round).length > 1) assert.notEqual(c.combo, calls[i - 1].combo); }
    });
  }
  // The push: more calls in the last 30 seconds, short ones, and its own word is not covered.
  const w = { ...program("bag"), push: true, pace: "medium" as const, grow: undefined }, p = phases(w)[1]; let last = 0, before = 0;
  for (let n = 0; n < 50; n++) for (const c of roundCalls(w, p, spoken)) { const at = p.end - 30; assert.ok(c.at + spoken(c.combo) <= at || c.at >= at + 1.5); if (c.at >= at) last++; else if (c.at >= at - 30) before++; }
  assert.ok(last > before, `${last} > ${before}`);
  const one = { ...program("jab"), combos: ["1"], grow: undefined };
  assert.ok(roundCalls(one, phases(one)[1], spoken).length > 5, "a single combination repeats");
});
test("our programs: valid, no combination twice, simple before complex", () => {
  for (const id of ids) {
    const w = program(id); assert.deepEqual(validateWorkout(w), w, id); assert.equal(new Set(w.combos).size, w.combos.length, id);
    if (w.grow) assert.ok(w.combos[0].length < w.combos.at(-1)!.length, id);
  }
  // A beginner meets straight punches only.
  assert.ok(program("first").combos.every(c => /^[12o]+$/.test(c))); assert.ok(program("straight").combos.every(c => /^[12o]+$/.test(c)));
  assert.ok(MOVE_KEYS.every(m => ids.some(id => program(id).combos.some(c => c.includes(m))) || m === "4" || m === "i"));
});
test("after a slip or a duck there is always an answer; steps and pivots mirror for a southpaw", () => {
  for (const id of ids) for (const c of program(id).combos) assert.doesNotMatch(c, /[sd][olrp]*$/, id + " " + c);
  assert.equal(word("l", "names", false), "leftStep"); assert.equal(word("l", "names", true), "rightStep"); assert.equal(word("p", "numbers", true), "pivot");
});
test("grow: each round adds the next combinations, the last one has all of them", () => {
  for (const id of ids) {
    const w = program(id); if (!w.grow) continue;
    const seen = new Set<string>();
    for (let r = 1; r < w.rounds; r++) { const now = roundCombos(w, r); assert.ok(now.length >= 1 && now.length <= 3); now.forEach(c => seen.add(c)); }
    assert.equal(seen.size, w.combos.length, id + ": everything was practised before the last round");
    assert.deepEqual(roundCombos(w, w.rounds), w.combos);
  }
  assert.deepEqual(roundCombos({ ...program("jab"), rounds: 1 }, 1), program("jab").combos);
  assert.deepEqual(roundCombos({ ...program("jab"), grow: undefined }, 1), program("jab").combos);
});
test("a southpaw hears the other hand; every word is recorded in every language", () => {
  assert.equal(word("3", "names", false), "leftHook"); assert.equal(word("3", "names", true), "rightHook"); assert.equal(word("6", "names", true), "leftUppercut");
  assert.equal(word("3", "numbers", true), "n3"); assert.equal(word("s", "numbers", false), "slip");
  for (const [lang, places] of Object.entries(voices as Record<string, Record<string, number[]>>)) {
    for (const m of "123456abhisdolrp") for (const style of ["names", "numbers"] as const) for (const south of [false, true]) assert.ok(places[word(m as "1", style, south)]?.[1] > .1, lang + " " + m);
    for (const id of ["ready", "work", "rest", "ten", "done", "push", ...TIRE_KEYS.map(k => TIRES[k])]) assert.ok(places[id]?.[1] > .1, lang + " " + id);
  }
});
test("finished workouts: added up by calendar week, old ones give way when the key is full", async () => {
  const store = new Store(memoryKV(), browserKV(null)); await store.init();
  const sat = new Date(2026, 11, 26, 12);
  await addSession(store, 6, 720, new Date(2026, 11, 20, 20)); // Sunday of the week before
  await addSession(store, 6, 720, new Date(2026, 11, 21, 8));
  await addSession(store, 2, 300, sat);
  const all = await loadSessions(store);
  assert.equal(all.length, 3); assert.equal(all[0].r, 2);
  assert.deepEqual(week(all, sat), { count: 2, minutes: 17 });
  for (let i = 0; i < 200; i++) await addSession(store, 6, 1080, sat);
  assert.ok((await store.read("train_202612"))!.length <= LIMITS.valueLength);
});
test("own workouts: the same name replaces, delete removes the key", async () => {
  const store = new Store(memoryKV(), browserKV(null)); await store.init();
  await saveWorkout(store, { name: "А", w: program("jab") }); await saveWorkout(store, { name: "А", w: program("bag") });
  const list = await loadSaved(store);
  assert.equal(list.length, 1); assert.deepEqual(list[0].w, program("bag"));
  await removeWorkout(store, "А"); assert.deepEqual(await store.keys(), []);
  const full = Array.from({ length: 10 }, (_, i) => ({ name: "Очень длинное название тренировки номер" + i, w: { rounds: 15, work: 300, rest: 120, pace: "medium" as const, combos: Array.from({ length: 20 }, (_, k) => "1234561" + (k % 6 + 1)) } }));
  for (const x of full) await saveWorkout(store, x);
  assert.equal((await loadSaved(store)).length, 10);
});

test("interval timer: short pieces are fine without combinations, a boxing workout keeps its limits", () => {
  for (const list of Object.values(INTERVALS)) for (const v of Object.values(list)) { const w = interval(v); assert.deepEqual(decodeWorkout(encodeWorkout(w)), w); }
  assert.equal(phases(interval([8, 20, 10])).filter(p => p.kind === "work").length, 8);
  assert.equal(validateWorkout({ ...interval([8, 20, 10]), combos: ["12"] }), null); assert.equal(validateWorkout({ ...interval([8, 5, 10]) }), null);
});
