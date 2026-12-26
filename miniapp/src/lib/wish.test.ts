import test from "node:test";
import assert from "node:assert/strict";
import { understand } from "./wish.ts";
import { check, compose, type Goal, type Wish } from "./coach.ts";
const base: Wish = { level: "advanced", minutes: 20, goals: [] };
const goals = (text: string, want: Goal[]) => assert.deepEqual([...understand(text, base).wish.goals].sort(), [...want].sort(), text);

test("goals, time and level from plain words", () => {
  goals("устаю в третьем раунде, хочу больше ног", ["footwork"]); goals("слабая защита и удары в корпус", ["defense", "body"]); goals("I want more hooks and better footwork", ["hook", "footwork"]);
  goals("vreau apărare și croșeu", ["defense", "hook"]); goals("джеб и кросс", ["jab", "straight"]); goals("просто побоксировать", []);
  for (const [t, m] of [["30 минут", 30], ["полчаса", 30], ["есть час", 60], ["у меня двадцать минут", 20], ["45 min", 45], ["half an hour", 30], ["раунды по 3 минуты", 20], ["jumătate de oră", 30], ["23 минуты", 25]] as const) assert.equal(understand(t, base).wish.minutes, m, t);
  assert.equal(understand("я новичок", base).wish.level, "amateur"); assert.equal(understand("готовлюсь к соревнованиям", base).wish.level, "professional"); assert.equal(understand("I am a pro", base).wish.level, "professional");
});
test("tired, slow, dropped hands, and what not to do", () => {
  assert.deepEqual(understand("устаю в третьем раунде", base).tweaks, { rest: 40, pace: "medium" });
  const u = understand("рука опускается", base); assert.equal(u.tweaks.pace, "slow"); assert.deepEqual(u.wish.goals, ["jab", "straight"]);
  const n = understand("защита, без хуков", base); assert.deepEqual(n.wish.goals, ["defense"]); assert.deepEqual(n.tweaks.avoid, ["hook"]);
  for (let i = 0; i < 40; i++) assert.ok(compose(n.wish, Math.random, n.tweaks).combos.every(c => !/[34]/.test(c)));
  assert.deepEqual(understand("no uppercuts please, just body", base).tweaks.avoid, ["uppercut"]);
  const l = understand("новичок, хочу хуки", base); assert.deepEqual(l.later, ["hook"]); assert.deepEqual(l.wish.goals, []);
  assert.equal(understand("привет", base).any, false);
});
test("the buttons stay in force, and the result passes the check", () => {
  assert.deepEqual(understand("больше ног", { ...base, goals: ["body"] }).wish.goals.sort(), ["body", "footwork"]);
  for (const t of ["устаю, больше ног, 30 минут", "новичок полчаса защита без ног", "профессионал час быстро серии в корпус", "без уклонов, апперкоты"]) for (let i = 0; i < 30; i++) { const u = understand(t, base); assert.deepEqual(check(compose(u.wish, Math.random, u.tweaks), u.wish), [], t); }
});
