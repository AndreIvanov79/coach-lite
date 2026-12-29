// A copy of the diary as text: a file in the browser, the clipboard inside Telegram (its window cannot save files).
// Bringing a copy in only adds what is missing here, so the same copy twice changes nothing. It is also the way to move
// a diary between Telegram and the browser: the two are separate places. No React and no Telegram: tested in Node.
import { Store, StoreError, browserKV, memoryKV } from "./cloud.ts";
import { addEntries, loadDiary } from "./diary.ts";
import { PROFILE_KEY, parseProfile, type Profile } from "./profile.ts";
import { addSummaries, flatten, loadBatches } from "./progress.ts";
import { addSessions, loadSaved, saveWorkout, MAX_SAVED } from "./trainlog.ts";

export const MARK = "coach-lite-diary";
export const MAX_TEXT = 8_000_000;
type Copy = { is: typeof MARK; v: 1; app: string; at: string; data: Record<string, string> };

export async function exportCopy(store: Store, app: string, now = new Date()): Promise<string> {
  const data: Record<string, string> = {};
  for (const [k, v] of Object.entries(await store.readMany(await store.keys()))) if (v !== null) data[k] = v;
  return JSON.stringify({ is: MARK, v: 1, app, at: now.toISOString(), data } satisfies Copy);
}
export const copyName = (app: string, now = new Date()) => `coach-${app}-${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}.json`;

export class CopyError extends Error {
  readonly code: "bad" | "other" | "full"; readonly app?: string;
  constructor(code: CopyError["code"], app?: string) { super("copy: " + code); this.code = code; this.app = app; }
}
export type Added = { lines: number; analyses: number; workouts: number };

export async function importCopy(store: Store, app: string, text: string): Promise<Added> {
  let copy: Copy | null = null;
  if (text.length <= MAX_TEXT) try { copy = JSON.parse(text.trim()) as Copy; } catch { /* not ours */ }
  if (copy?.is !== MARK || copy.v !== 1 || !copy.data || typeof copy.data !== "object") throw new CopyError("bad");
  if (copy.app !== app) throw new CopyError("other", String(copy.app));
  // Read by the same code as a real diary: whatever is damaged or unknown is left out.
  const from = new Store(memoryKV(new Map(Object.entries(copy.data).filter((x): x is [string, string] => typeof x[1] === "string"))), browserKV(null), { maxKeys: Infinity });
  const lines = await loadDiary(from), analyses = flatten(await loadBatches(from));
  try {
    const out: Added = { analyses: await addSummaries(store, analyses), lines: await addEntries(store, lines), workouts: await addSessions(store, from) };
    const own = await loadSaved(store), more = (await loadSaved(from)).filter(x => !own.some(o => o.name === x.name)).slice(0, MAX_SAVED - own.length);
    for (const x of more.reverse()) await saveWorkout(store, x);
    const mine = parseProfile(await store.readJSON(PROFILE_KEY)), theirs = parseProfile(await from.readJSON(PROFILE_KEY));
    // Language, mode and the acceptance of the terms are chosen here; only a goal nobody has chosen yet comes along.
    if (!mine.goal && theirs.goal) await store.writeJSON(PROFILE_KEY, { ...mine, goal: theirs.goal } satisfies Profile);
    return out;
  } catch (e) { if (e instanceof StoreError && e.code === "full") throw new CopyError("full"); throw e; }
}
