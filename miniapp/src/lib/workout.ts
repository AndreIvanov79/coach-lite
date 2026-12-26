// Workouts: rounds, rest and called combinations. A workout fits into a link (startapp=w1_…), so a coach or a friend
// sends it as an ordinary Telegram message; no server is involved. No React and no Telegram here: tested in Node.

/** Lead/rear, not left/right: a southpaw hears the other hand. One character each, as in the link. */
export const MOVES = {
  "1": "jab", "2": "cross", "3": "leadHook", "4": "rearHook", "5": "leadUppercut", "6": "rearUppercut",
  a: "jabBody", b: "crossBody", h: "leadHookBody", i: "rearHookBody", s: "slip", d: "duck", o: "stepBack"
} as const;
export type Move = keyof typeof MOVES;
export const MOVE_KEYS = Object.keys(MOVES) as Move[];
export const PACES = ["slow", "medium", "fast"] as const;
export type Pace = (typeof PACES)[number];
export type Workout = { rounds: number; work: number; rest: number; pace: Pace; combos: string[] };

export const LIMIT = { rounds: [1, 15], work: [30, 300], rest: [10, 120], combos: 20, length: 8 } as const;
const clamp = (v: number, [lo, hi]: readonly [number, number]) => Math.min(hi, Math.max(lo, v));
const COMBO = new RegExp(`^[${MOVE_KEYS.join("")}]{1,${LIMIT.length}}$`);

/** Anything out of range is refused (null): links can be made by hand. */
export function validateWorkout(v: unknown): Workout | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  for (const k of ["rounds", "work", "rest"] as const) if (!Number.isInteger(o[k]) || clamp(o[k] as number, LIMIT[k]) !== o[k]) return null;
  if (!PACES.includes(o.pace as Pace) || !Array.isArray(o.combos) || o.combos.length > LIMIT.combos) return null;
  if (!o.combos.every(c => typeof c === "string" && COMBO.test(c))) return null;
  return { rounds: o.rounds as number, work: o.work as number, rest: o.rest as number, pace: o.pace as Pace, combos: [...o.combos] as string[] };
}

/** w1_<rounds>-<work>-<rest>-<pace>_<combo>-<combo>…; at most about 200 characters (Telegram allows 512). */
export const encodeWorkout = (w: Workout) => `w1_${w.rounds}-${w.work}-${w.rest}-${PACES.indexOf(w.pace)}_${w.combos.join("-")}`;
export const isWorkoutParam = (p: string | null | undefined): p is string => !!p && p.startsWith("w1_");
export function decodeWorkout(param: string): Workout | null {
  const m = param.length <= 512 ? param.match(/^w1_(\d{1,3})-(\d{1,3})-(\d{1,3})-([0-2])_([1-6a-z-]*)$/) : null;
  return m && validateWorkout({ rounds: Number(m[1]), work: Number(m[2]), rest: Number(m[3]), pace: PACES[Number(m[4])], combos: m[5] ? m[5].split("-") : [] });
}

/** Where a program's combinations come from. Only the punch sequences are taken, never texts or videos; rounds are ours. */
export type Source = { by: string; url: string };
const EXPERT: Source = { by: "Johnny N, ExpertBoxing", url: "https://expertboxing.com/johnnys-punching-combinations" };
export const PROGRAMS = {
  jab: { rounds: 4, work: 120, rest: 60, pace: "medium", combos: ["1", "11", "1a", "111", "o1", "s1", "11a"] },
  basics: { rounds: 6, work: 120, rest: 60, pace: "medium", combos: ["12", "112", "123", "1232", "12b", "32"] },
  defense: { rounds: 6, work: 120, rest: 60, pace: "medium", combos: ["12s2", "1s12", "d32", "12d3", "s2", "o12", "123d"] },
  power: { rounds: 8, work: 180, rest: 60, pace: "fast", combos: ["1234", "1h3", "5632", "12h3", "3232", "1b3", "6323"] },
  common: { rounds: 6, work: 120, rest: 60, pace: "medium", combos: ["11", "112", "12", "121", "1212", "1232", "1632"], source: EXPERT },
  starters: { rounds: 6, work: 120, rest: 60, pace: "medium", combos: ["132", "a2", "1b", "1b3", "4a", "i632", "o2", "62", "22"], source: EXPERT },
  evasive: { rounds: 6, work: 180, rest: 60, pace: "medium", combos: ["12s2", "12s232", "12d2", "12d323", "123d32", "1s211", "1s232"], source: EXPERT },
  inside: { rounds: 4, work: 120, rest: 60, pace: "medium", combos: ["63", "ih212", "1ih61"], source: EXPERT },
  timer: { rounds: 6, work: 180, rest: 60, pace: "medium", combos: [] }
} as const satisfies Record<string, { rounds: number; work: number; rest: number; pace: Pace; combos: readonly string[]; source?: Source }>;
export type ProgramId = keyof typeof PROGRAMS;
export function program(id: ProgramId): Workout {
  const { rounds, work, rest, pace, combos } = PROGRAMS[id];
  return { rounds, work, rest, pace, combos: [...combos] };
}
export const sourceOf = (id: ProgramId): Source | null => (PROGRAMS[id] as { source?: Source }).source ?? null;

export const PREPARE = 10, WARNING = 10;
export type Phase = { kind: "prepare" | "work" | "rest"; round: number; start: number; end: number };
export function phases(w: Workout): Phase[] {
  const out: Phase[] = [{ kind: "prepare", round: 1, start: 0, end: PREPARE }];
  let t = PREPARE;
  for (let round = 1; round <= w.rounds; round++) {
    out.push({ kind: "work", round, start: t, end: t += w.work });
    if (round < w.rounds) out.push({ kind: "rest", round, start: t, end: t += w.rest });
  }
  return out;
}

/** Quiet time after the combination has been called and thrown. */
const GAP: Record<Pace, number> = { slow: 4, medium: 2.4, fast: 1.2 };
const PER_MOVE = .4, FIRST = 1.6;
export type Call = { at: number; until: number; combo: string };
/** Calls of one round: random order, no combination twice in a row, nothing over the ten-second warning or the bell. */
export function roundCalls(w: Workout, phase: Phase, spoken: (combo: string) => number, random: () => number = Math.random): Call[] {
  const out: Call[] = [];
  if (!w.combos.length || phase.kind !== "work") return out;
  const warn = phase.end - WARNING;
  let t = phase.start + FIRST, bag: string[] = [], last = "";
  while (true) {
    if (!bag.length) {
      bag = [...w.combos];
      for (let i = bag.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [bag[i], bag[j]] = [bag[j], bag[i]]; }
      if (bag.length > 1 && bag[0] === last) bag.push(bag.shift()!);
    }
    const combo = bag[0], says = spoken(combo);
    if (t < warn + 1.8 && t + says > warn - .2) t = warn + 1.8;
    const until = t + says + combo.length * PER_MOVE;
    if (until > phase.end - .5) return out;
    out.push({ at: t, until, combo }); last = bag.shift()!;
    t = until + GAP[w.pace];
  }
}

/** Whole rounds and working seconds done by time t. */
export function doneBy(w: Workout, t: number): { rounds: number; seconds: number } {
  let rounds = 0, seconds = 0;
  for (const p of phases(w)) if (p.kind === "work") { seconds += Math.max(0, Math.min(t, p.end) - p.start); if (t >= p.end) rounds++; }
  return { rounds, seconds: Math.round(seconds) };
}
export const totalSeconds = (w: Workout) => phases(w).at(-1)!.end;
export const clock = (s: number) => { const v = Math.max(0, Math.ceil(s - 1e-6)); return Math.floor(v / 60) + ":" + String(v % 60).padStart(2, "0"); };
