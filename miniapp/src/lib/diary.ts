// The diary: one line per set, series of attempts or workout, the same for all three sports (keys log_1, log_2, … in
// CloudStorage). A video fills the line in; its analysis is linked by id. No React and no Telegram here: tested in Node.
import { LIMITS, StoreError, type Store } from "./cloud.ts";
import type { SportCode, Summary } from "../../../shared/summary.ts";
import { mainFault } from "./dictionary.ts";
import type { FitnessGoal } from "./profile.ts";

export type Entry = {
  id: string;
  /** Minutes since 1970 UTC. */ t: number;
  s: SportCode;
  /** Exercise; for workouts the program ("jab"), "drill_…", "int_…" or "own". */ e: string;
  /** Kilograms. */ w?: number;
  /** Reps, attempts or rounds. */ n?: number;
  /** Clean attempts (gymnastics). */ ok?: number;
  /** Seconds of work. */ q?: number;
  /** Analysis (Summary.id). */ a?: string;
  /** Reps the person felt were left in the tank, 0-4 (4 = four or more). */ l?: number;
  /** The video showed no mistakes. */ g?: 1;
};
const KEY = /^log_(\d+)$/, ID = /^[A-Za-z0-9_-]{1,40}$/, EX = /^[a-z0-9_]{1,40}$/;
export const WEIGHT_MAX = 500, REPS_MAX = 500;
const num = (v: unknown, max: number, whole = true): v is number => typeof v === "number" && v >= 0 && v <= max && (whole ? Number.isInteger(v) : Number.isFinite(v));

export function validateEntry(x: unknown): Entry | null {
  const o = x as Entry | null;
  if (!o || typeof o !== "object" || !ID.test(o.id) || !num(o.t, 1e9) || !["f", "b", "r"].includes(o.s) || !EX.test(o.e)) return null;
  const out: Entry = { id: o.id, t: o.t, s: o.s, e: o.e };
  if (num(o.w, WEIGHT_MAX, false) && o.w > 0) out.w = Math.round(o.w * 100) / 100;
  if (num(o.n, REPS_MAX)) out.n = o.n;
  if (num(o.ok, REPS_MAX)) out.ok = Math.min(o.ok, out.n ?? o.ok);
  if (num(o.q, 86400)) out.q = o.q;
  if (typeof o.a === "string" && ID.test(o.a)) out.a = o.a;
  if (num(o.l, 4)) out.l = o.l;
  if (o.g === 1) out.g = 1;
  return out;
}

type Batch = { key: string; n: number; items: Entry[] };
const pack = (items: Entry[]) => JSON.stringify({ v: 1, items });
async function batches(store: Store): Promise<Batch[]> {
  const keys = (await store.keys()).filter(k => KEY.test(k)); if (!keys.length) return [];
  const values = await store.readMany(keys);
  return keys.map(key => {
    let items: unknown[] = []; try { const o = JSON.parse(values[key] ?? "null"); if (o?.v === 1 && Array.isArray(o.items)) items = o.items; } catch { /* damaged: empty */ }
    return { key, n: Number(key.match(KEY)![1]), items: items.map(validateEntry).filter((e): e is Entry => !!e) };
  }).sort((a, b) => a.n - b.n);
}
/** Newest first. */
export const loadDiary = async (store: Store): Promise<Entry[]> => (await batches(store)).flatMap(b => b.items).reverse().sort((a, b) => b.t - a.t);
/** Adds the line or, with a known id, replaces it. */
export async function putEntry(store: Store, entry: Entry): Promise<void> {
  const list = await batches(store), known = list.find(b => b.items.some(e => e.id === entry.id)), last = list.at(-1);
  if (known) { const text = pack(known.items.map(e => e.id === entry.id ? entry : e)); if (text.length <= LIMITS.valueLength) return store.write(known.key, text); await removeEntry(store, entry.id); return putEntry(store, entry); }
  if (last && pack([...last.items, entry]).length <= LIMITS.valueLength) return store.write(last.key, pack([...last.items, entry]));
  if (await store.full()) throw new StoreError("full", "the storage is full");
  return store.write("log_" + ((last?.n ?? 0) + 1), pack([entry]));
}
/** Many lines at once (a copy brought from another place): those with a known id are skipped. Returns how many were added. */
export async function addEntries(store: Store, entries: Entry[]): Promise<number> {
  const list = await batches(store), known = new Set(list.flatMap(b => b.items.map(e => e.id))), last = list.at(-1);
  return appendAll(store, "log_", last, entries.filter(e => !known.has(e.id)).sort((a, b) => a.t - b.t));
}
/** Fills the last key, then new ones; nothing is written when there is no room for all of it. */
export async function appendAll<T extends { id: string }>(store: Store, prefix: string, last: { n: number; items: T[] } | undefined, items: T[]): Promise<number> {
  if (!items.length) return 0;
  const text = (x: T[]) => JSON.stringify({ v: 1, items: x }), out: { n: number; items: T[] }[] = [];
  let now = { n: last?.n ?? 1, items: [...last?.items ?? []] };
  for (const x of items) { if (now.items.length && text([...now.items, x]).length > LIMITS.valueLength) { out.push(now); now = { n: now.n + 1, items: [] }; } now.items.push(x); }
  out.push(now);
  if (await store.full(out.length - (last ? 1 : 0))) throw new StoreError("full", "the storage is full");
  for (const b of out) await store.write(prefix + b.n, text(b.items));
  return items.length;
}
export async function removeEntry(store: Store, id: string): Promise<void> {
  for (const b of await batches(store)) if (b.items.some(e => e.id === id)) { const rest = b.items.filter(e => e.id !== id); await store.write(b.key, rest.length ? pack(rest) : null); }
}
export const newId = (): string => Array.from(crypto.getRandomValues(new Uint8Array(9)), b => "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789-_012345"[b % 64]).join("");
export const nowMinutes = (now = Date.now()) => Math.floor(now / 60000);

/** The line an analysis writes: its reps, the weight of the last such set unless another is given. */
export function entryFrom(summary: Summary, diary: Entry[], given: Partial<Entry> = {}): Entry {
  const last = diary.find(e => e.s === summary.s && e.e === summary.e), e: Entry = { id: newId(), t: summary.t, s: summary.s, e: summary.e, ...given, a: summary.id };
  if (summary.s === "f") { if (e.w === undefined && last?.w) e.w = last.w; if (summary.n) e.n = summary.n; const hold = summary.k.hold; if (!summary.n && hold) e.q = Math.round(hold); }
  if (good(summary)) e.g = 1; else delete e.g;
  return e;
}
/** Seen well enough, and nothing to correct. */
export const good = (s: Summary): boolean => s.c >= 60 && !mainFault(s) && (s.s !== "f" || (s.n ?? 0) >= 3 && [s.k.deepReps, s.k.fullReps].every(v => v === undefined || v >= 80));

export const lastEntry = (diary: Entry[], s: SportCode, e: string, before?: Entry): Entry | null => diary.find(x => x.s === s && x.e === e && x.id !== before?.id && (!before || x.t <= before.t)) ?? null;

// ---- records ----
/** Different weights and reps on one scale (Epley); above twelve reps the formula says little, so they count as twelve. */
const strength = (e: Entry) => e.w ? e.w * (1 + Math.min(12, e.n ?? 0) / 30) : (e.n ?? 0) / 1000 + (e.q ?? 0) / 1e6;
const comparable = (e: Entry) => e.s === "f" && !!(e.n || e.q);
export function record(diary: Entry[], e: string, clean: boolean): Entry | null {
  return diary.filter(x => x.e === e && comparable(x) && (!clean || x.g === 1)).reduce<Entry | null>((a, b) => !a || strength(b) > strength(a) || strength(b) === strength(a) && b.t < a.t ? b : a, null);
}
/** Better than everything before it; the first set of an exercise is not a record. */
export function isRecord(diary: Entry[], entry: Entry): boolean {
  const others = diary.filter(x => x.e === entry.e && x.id !== entry.id && x.t <= entry.t && comparable(x));
  return comparable(entry) && others.length > 0 && others.every(x => strength(entry) > strength(x) + 1e-9);
}

// ---- what to do next ----
export type Advice = { key: "heavier" | "reps" | "hold" | "lighter" | "technique" | "hard" | "film" | "unsure" | "keep" | "tired" | "earlier" | "limit" | "close"; w?: number; n?: number; of?: number; fault?: string };
/** 2.5 kg from 25 kg up, 1 kg below: the plates and dumbbells a gym has. */
const step = (w: number) => w >= 25 ? 2.5 : 1;
/**
 * From the last set and its video. More weight only when every repetition was even and no mistake was seen; repetitions that get
 * shorter mean the weight stays or goes down. Without a video there is nothing to judge by.
 * What tiredness means depends on the goal: for muscle growth it is normal at the end of a set, strength is trained without it.
 * Reps left are the person's own estimate; the video cannot see them.
 */
export function advise(entry: Entry | null, summary: Summary | null, goal?: FitnessGoal | "none"): Advice | null {
  if (!entry) return null;
  if (!summary) return { key: "film" };
  if (summary.c < 60 || entry.s === "f" && !summary.n && !summary.k.hold) return { key: "unsure" };
  const fault = mainFault(summary), of = summary.n ?? 0, even = summary.k.steadyReps;
  if (entry.s === "f" && even !== undefined && even < of && goal === "muscle") return { key: "tired", n: even, of };
  if (entry.s === "f" && even !== undefined && even < of && goal === "strength") return { key: "earlier", n: even, of };
  if (entry.s === "f" && even !== undefined && even < of) return entry.w && even < of / 2 ? { key: "lighter", n: even, of, w: Math.max(step(entry.w), Math.floor(entry.w * .9 / step(entry.w)) * step(entry.w)) } : { key: "hold", n: even, of };
  if (fault) return { key: "technique", fault, ...(entry.w ? { w: entry.w } : {}) };
  if (entry.s !== "f") return { key: "keep" };
  if (!good(summary)) return { key: "keep" };
  if (entry.l === 0) return { key: "limit" };
  if (summary.f.includes("set_slows")) return { key: "hard" };
  if (entry.l !== undefined && entry.l <= 2 && entry.n) return { key: "close", n: entry.n + 1 };
  if (!entry.n) return { key: "keep" };
  return entry.w && entry.n >= 5 ? { key: "heavier", w: entry.w + step(entry.w) } : { key: "reps", n: entry.n + 1 };
}
/** By calendar day of this phone, newest first. */
export function days<T extends { t: number }>(items: T[]): { day: string; items: T[] }[] {
  const out: { day: string; items: T[] }[] = [];
  for (const x of [...items].sort((a, b) => b.t - a.t)) { const day = new Date(x.t * 60000).toDateString(), last = out.at(-1); if (last?.day === day) last.items.push(x); else out.push({ day, items: [x] }); }
  return out;
}
