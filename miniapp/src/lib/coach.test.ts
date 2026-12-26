import test from "node:test";
import assert from "node:assert/strict";
import { DRILLS, GOALS, LEVELS, RULES, check, compose, drill, drillsFor, validateWish, type DrillId, type Wish } from "./coach.ts";
import { PROGRAMS, levelOf, program, totalSeconds, validateWorkout, type ProgramId } from "./workout.ts";

test("every composed workout passes the coach's check", () => {
  for (const level of LEVELS) for (const minutes of [5, 10, 20, 35, 60]) for (const goals of [[], ...GOALS.map(g => [g]), GOALS.slice(0, 3)]) for (let n = 0; n < 15; n++) {
    const wish: Wish = { level, minutes, goals }, w = compose(wish);
    assert.deepEqual(check(w, wish), [], JSON.stringify([wish, w]));
  }
});
test("the check catches what a model may get wrong", () => {
  const wish: Wish = { level: "amateur", minutes: 20, goals: ["defense"] };
  const w = { rounds: 6, work: 120, rest: 60, pace: "slow", combos: ["1", "2", "s2", "12", "o12", "1s2"], grow: true };
  assert.deepEqual(check(w, wish), []);
  const has = (part: object, re: RegExp) => assert.match(check({ ...w, ...part }, wish).join("\n"), re);
  has({ combos: ["1", "2", "s2", "12", "125", "1s2"] }, /"125" uses 5/); has({ combos: ["1", "s2", "12", "12s12"] }, /too long/); has({ combos: ["1", "s2", "12", "1212"] }, /more than 3 punches/);
  has({ rest: 40 }, /only for the professional/); has({ tire: true }, /exhaustion/); assert.ok(!check({ ...w, rest: 40 }, { ...wish, level: "professional" }).some(x => /Rest/.test(x))); has({ rounds: 10 }, /only 20 are available/);
  has({ rounds: 2 }, /lasts only/); has({ combos: ["1", "2", "11", "12", "112", "121"] }, /goal "defense"/); has({ combos: ["1", "s", "s2", "12"] }, /no punch/); has({ combos: ["1", "s2", "12", "12s"] }, /always answer/);
  has({ combos: ["1s2", "o12", "121", "1", "2", "s2"] }, /simple to complex/); has({ combos: "12" }, /Not a valid workout/); has({ work: 180 }, /longer than 120/); has({ combos: ["1", "1", "s2", "o2"] }, /twice/);
});
test("programs keep to their level; drills are within an amateur's reach", () => {
  for (const id of Object.keys(PROGRAMS) as ProgramId[]) { const level = levelOf(id); if (!level) continue; const r = RULES[level]; for (const c of program(id).combos) assert.ok(c.length <= r.length && [...c].every(m => r.moves.includes(m)), id + " " + c); assert.ok(program(id).work <= r.work); }
  for (const id of Object.keys(DRILLS) as DrillId[]) { const w = drill(id); assert.deepEqual(validateWorkout(w), w); assert.ok(w.combos.every(c => c.length <= 3 && [...c].every(m => RULES.amateur.moves.includes(m)))); assert.ok(totalSeconds(w) < 600); }
  assert.deepEqual(drillsFor(["guard_drop", "guard_low", "elbow_open", "strong_rotation"]), ["guard", "elbow"]);
});
test("a wish from outside is checked", () => {
  assert.deepEqual(validateWish({ level: "amateur", minutes: 20, goals: ["hook", "jab", "x"], extra: 1 }), { level: "amateur", minutes: 20, goals: ["jab", "hook"] });
  for (const v of [null, {}, { level: "pro", minutes: 20, goals: [] }, { level: "amateur", minutes: 500, goals: [] }, { level: "amateur", minutes: 20 }]) assert.equal(validateWish(v), null);
  assert.equal(GOALS.length, 7);
});
