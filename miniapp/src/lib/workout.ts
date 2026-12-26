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
export type Workout = { rounds: number; work: number; rest: number; pace: Pace; combos: string[]; grow?: boolean };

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
  return { rounds: o.rounds as number, work: o.work as number, rest: o.rest as number, pace: o.pace as Pace, combos: [...o.combos] as string[], ...(o.grow === true ? { grow: true } : {}) };
}

/** w1_<rounds>-<work>-<rest>-<pace>[-1 when "grow"]_<combo>-<combo>…; at most about 200 characters (Telegram allows 512). */
export const encodeWorkout = (w: Workout) => `w1_${w.rounds}-${w.work}-${w.rest}-${PACES.indexOf(w.pace)}${w.grow ? "-1" : ""}_${w.combos.join("-")}`;
export const isWorkoutParam = (p: string | null | undefined): p is string => !!p && p.startsWith("w1_");
export function decodeWorkout(param: string): Workout | null {
  const m = param.length <= 512 ? param.match(/^w1_(\d{1,3})-(\d{1,3})-(\d{1,3})-([0-2])(-1)?_([1-6a-z-]*)$/) : null;
  return m && validateWorkout({ rounds: Number(m[1]), work: Number(m[2]), rest: Number(m[3]), pace: PACES[Number(m[4])], grow: !!m[5], combos: m[6] ? m[6].split("-") : [] });
}

/**
 * Our own programs. What they are built on (README, "Programs"): straight punches before hooks, hooks before uppercuts,
 * a defense only next to a punch already practised, one task per round, from simple to complex, everything in the last round.
 */
export const PROGRAMS = {
  first: { level: "amateur", rounds: 4, work: 90, rest: 60, pace: "slow", combos: ["1", "2", "11", "12", "1o", "112"], grow: true },
  jab: { level: "amateur", rounds: 5, work: 120, rest: 60, pace: "medium", combos: ["1", "11", "1a", "s1", "1o1", "11a", "1s1", "d1a"], grow: true },
  straight: { level: "amateur", rounds: 6, work: 120, rest: 60, pace: "medium", combos: ["12", "21", "o12", "112", "121", "212"], grow: true },
  defense: { level: "advanced", rounds: 6, work: 120, rest: 60, pace: "medium", combos: ["s2", "o12", "1s2", "d3", "12o2", "12d32", "1s23", "1s212"], grow: true },
  hook: { level: "advanced", rounds: 6, work: 120, rest: 60, pace: "medium", combos: ["3", "13", "23", "123", "1132", "d32", "1h3", "12312"], grow: true },
  body: { level: "advanced", rounds: 6, work: 120, rest: 60, pace: "medium", combos: ["a", "a2", "1b", "a12", "12b", "2h", "1b3", "12h3"], grow: true },
  uppercut: { level: "advanced", rounds: 6, work: 120, rest: 60, pace: "medium", combos: ["6", "16", "63", "126", "d63", "253", "1263", "56312"], grow: true },
  bag: { level: "professional", rounds: 8, work: 180, rest: 60, pace: "fast", combos: ["1123", "12h3", "2323", "1b32", "11263", "h3212", "12d323", "1232h3"], grow: true },
  fight: { level: "professional", rounds: 3, work: 180, rest: 60, pace: "fast", combos: ["1", "12", "11a", "1s2", "o12", "123", "12d32", "1b3", "s23", "1126"] },
  timer: { rounds: 6, work: 180, rest: 60, pace: "medium", combos: [] }
} as const satisfies Record<string, { rounds: number; work: number; rest: number; pace: Pace; combos: readonly string[]; grow?: true; level?: "amateur" | "advanced" | "professional" }>;
export type ProgramId = keyof typeof PROGRAMS;
export function program(id: ProgramId): Workout {
  const { rounds, work, rest, pace, combos, grow } = PROGRAMS[id] as { rounds: number; work: number; rest: number; pace: Pace; combos: readonly string[]; grow?: true };
  return { rounds, work, rest, pace, combos: [...combos], ...(grow ? { grow } : {}) };
}
export const levelOf = (id: ProgramId) => (PROGRAMS[id] as { level?: "amateur" | "advanced" | "professional" }).level ?? null;

/** What is called in this round. "grow": the list is learnt in order, a round adds the next ones to the latest; the last round has them all. */
export function roundCombos(w: Workout, round: number): string[] {
  if (!w.grow || round >= w.rounds) return w.combos;
  const end = Math.max(1, Math.ceil(w.combos.length * round / (w.rounds - 1)));
  return w.combos.slice(Math.max(0, end - 3), end);
}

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
  const combos = roundCombos(w, phase.round);
  let t = phase.start + FIRST, bag: string[] = [], last = "";
  while (true) {
    if (!bag.length) {
      bag = [...combos];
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
