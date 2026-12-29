// Finished workouts (key train_<yyyymm>) and the person's own workouts (key workouts) in CloudStorage.
import { LIMITS, type Store } from "./cloud.ts";
import { validateWorkout, type Workout } from "./workout.ts";

export type Session = { t: number; r: number; s: number }; // minutes since 1970 UTC, whole rounds, working seconds
const KEY = /^train_\d{6}$/;
const monthKey = (d: Date) => "train_" + d.getFullYear() + String(d.getMonth() + 1).padStart(2, "0");
const valid = (x: unknown): x is Session => { const o = x as Session; return !!o && [o.t, o.r, o.s].every(v => Number.isInteger(v) && v >= 0); };

export function parseSessions(text: string | null): Session[] {
  try { const o = JSON.parse(text ?? "null"); return o?.v === 1 && Array.isArray(o.items) ? o.items.filter(valid) : []; } catch { return []; }
}
export async function addSession(store: Store, r: number, s: number, now = new Date()): Promise<void> {
  const key = monthKey(now);
  let items = [...parseSessions(await store.read(key)), { t: Math.floor(now.getTime() / 60000), r, s }];
  while (JSON.stringify({ v: 1, items }).length > LIMITS.valueLength) items = items.slice(1);
  await store.writeJSON(key, { v: 1, items });
}
/** Sessions of a copy, month by month; the same minute is the same workout. */
export async function addSessions(store: Store, from: Store): Promise<number> {
  let added = 0;
  for (const key of (await from.keys()).filter(k => KEY.test(k))) {
    const own = parseSessions(await store.read(key)), fresh = parseSessions(await from.read(key)).filter(x => !own.some(o => o.t === x.t));
    if (!fresh.length) continue;
    let items = [...own, ...fresh].sort((a, b) => a.t - b.t);
    while (JSON.stringify({ v: 1, items }).length > LIMITS.valueLength) items = items.slice(1);
    await store.writeJSON(key, { v: 1, items }); added += fresh.length;
  }
  return added;
}
export async function loadSessions(store: Store): Promise<Session[]> {
  const keys = (await store.keys()).filter(k => KEY.test(k)).slice(-3); // sorted by month
  if (!keys.length) return [];
  return Object.values(await store.readMany(keys)).flatMap(parseSessions).sort((a, b) => b.t - a.t);
}
/** This calendar week, from Monday. */
export function week(items: Session[], now = new Date()): { count: number; minutes: number } {
  const from = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (now.getDay() + 6) % 7).getTime() / 60000;
  const list = items.filter(x => x.t >= from);
  return { count: list.length, minutes: Math.round(list.reduce((n, x) => n + x.s, 0) / 60) };
}

export type Saved = { name: string; w: Workout };
export const MAX_SAVED = 10;
export async function loadSaved(store: Store): Promise<Saved[]> {
  const o = await store.readJSON<{ v: number; items: unknown[] }>("workouts");
  if (o?.v !== 1 || !Array.isArray(o.items)) return [];
  return o.items.flatMap(x => { const i = x as Saved, w = validateWorkout(i?.w); return w && typeof i.name === "string" && i.name ? [{ name: i.name.slice(0, 40), w }] : []; }).slice(0, MAX_SAVED);
}
/** The same name replaces the old one. */
export async function saveWorkout(store: Store, item: Saved): Promise<Saved[]> {
  const items = [item, ...(await loadSaved(store)).filter(x => x.name !== item.name)].slice(0, MAX_SAVED);
  await store.writeJSON("workouts", { v: 1, items });
  return items;
}
export async function removeWorkout(store: Store, name: string): Promise<Saved[]> {
  const items = (await loadSaved(store)).filter(x => x.name !== name);
  await store.write("workouts", items.length ? JSON.stringify({ v: 1, items }) : null);
  return items;
}
