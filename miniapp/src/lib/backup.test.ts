import test from "node:test";
import assert from "node:assert/strict";
import { Store, StoreError, browserKV, memoryKV } from "./cloud.ts";
import { CopyError, MARK, copyName, exportCopy, importCopy } from "./backup.ts";
import { addEntries, loadDiary, putEntry, type Entry } from "./diary.ts";
import { flatten, loadBatches, saveSelf } from "./progress.ts";
import { addSession, loadSaved, loadSessions, saveWorkout } from "./trainlog.ts";
import { program } from "./workout.ts";
import type { Summary } from "../../../shared/summary.ts";

const make = (maxKeys?: number) => { const kv = memoryKV(); return { kv, store: new Store(kv, browserKV(null), { maxKeys }) }; };
const line = (i: number, x: Partial<Entry> = {}): Entry => ({ id: "e" + i, t: 29_000_000 + i, s: "f", e: "squat", w: 60, n: 8, ...x });
const summary = (i: number): Summary => ({ v: 1, id: "a" + i, t: 29_000_000 + i, s: "f", e: "squat", d: 40, n: 8, c: 90, f: [], k: {} });
const DAY = new Date(2026, 11, 20, 12);

test("a copy brings everything over, and the same copy twice changes nothing", async () => {
  const a = make(), b = make(Infinity);
  for (let i = 0; i < 90; i++) await putEntry(a.store, line(i));
  await saveSelf(a.store, summary(1)); await addSession(a.store, 3, 540, DAY); await saveWorkout(a.store, { name: "Mine", w: program("jab") });
  await a.store.writeJSON("profile", { v: 1, lang: "ro", mode: "coach", goal: "strength" });
  await b.store.writeJSON("profile", { v: 1, lang: "ru", mode: "self" });
  await putEntry(b.store, line(500));
  const text = await exportCopy(a.store, "gym");
  assert.deepEqual(await importCopy(b.store, "gym", text), { lines: 90, analyses: 1, workouts: 1 });
  assert.equal((await loadDiary(b.store)).length, 91);
  assert.equal(flatten(await loadBatches(b.store)).length, 1);
  assert.deepEqual(await loadSessions(b.store), await loadSessions(a.store));
  assert.equal((await loadSaved(b.store))[0].name, "Mine");
  assert.deepEqual(await b.store.readJSON("profile"), { v: 1, lang: "ru", mode: "self", goal: "strength" }, "language and mode stay as chosen here");
  const before = JSON.stringify([...b.kv.data]);
  assert.deepEqual(await importCopy(b.store, "gym", text), { lines: 0, analyses: 0, workouts: 0 });
  assert.equal(JSON.stringify([...b.kv.data]), before);
  for (const v of b.kv.data.values()) assert.ok(v.length <= 4096, "keys stay small enough for Telegram, so the diary can go back");
});

test("foreign and damaged text is refused, another sport's copy too", async () => {
  const { store, kv } = make();
  for (const bad of ["", "hello", "{}", "[]", "null", JSON.stringify({ is: MARK, v: 2, app: "gym", data: {} }), JSON.stringify({ is: MARK, v: 1, app: "gym" })])
    await assert.rejects(importCopy(store, "gym", bad), (e: CopyError) => e.code === "bad", bad);
  await assert.rejects(importCopy(store, "gym", JSON.stringify({ is: MARK, v: 1, app: "boxing", data: {} })), (e: CopyError) => e.code === "other");
  assert.deepEqual(await importCopy(store, "gym", JSON.stringify({ is: MARK, v: 1, app: "gym", data: { log_1: "{broken", self_1: 5, other: "x" } })), { lines: 0, analyses: 0, workouts: 0 });
  assert.equal(kv.data.size, 0);
  assert.equal(copyName("gym", DAY), "coach-gym-2026-12-20.json");
});

test("the browser has no limit of keys; Telegram's is respected before anything is written", async () => {
  const many = Array.from({ length: 200 }, (_, i) => line(i)), small = make(2), free = make(Infinity);
  await assert.rejects(addEntries(small.store, many), (e: StoreError) => e.code === "full");
  assert.equal(small.kv.data.size, 0);
  assert.equal(await addEntries(free.store, many), 200);
  assert.ok(free.kv.data.size > 2);
  assert.deepEqual((await loadDiary(free.store)).map(e => e.id), many.map(e => e.id).reverse());
});
