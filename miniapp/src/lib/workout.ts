// Workouts: rounds, rest and called combinations. A workout fits into a link (startapp=w1_…), so a coach or a friend
// sends it as an ordinary Telegram message; no server is involved. No React and no Telegram here: tested in Node.

/** Lead/rear, not left/right: a southpaw hears the other hand. One character each, as in the link. */
export const MOVES = {
  "1": "jab", "2": "cross", "3": "leadHook", "4": "rearHook", "5": "leadUppercut", "6": "rearUppercut",
  a: "jabBody", b: "crossBody", h: "leadHookBody", i: "rearHookBody", s: "slip", d: "duck", o: "stepBack", l: "leadStep", r: "rearStep", p: "pivot"
} as const;
export type Move = keyof typeof MOVES;
export const MOVE_KEYS = Object.keys(MOVES) as Move[];
export const PACES = ["slow", "medium", "fast"] as const;
export type Pace = (typeof PACES)[number];
export type Workout = { rounds: number; work: number; rest: number; pace: Pace; combos: string[];
  /** Combinations come step by step, round after round. */ grow?: boolean;
  /** The last PUSH seconds of each round are faster. */ push?: boolean;
  /** Exercises before the first round, so that it starts tired: characters of TIRES, in order, TIRE seconds each. */ tire?: string };

/**
 * What may be done before round one. The screen and the voice both take the exercise from the workout through tireAt(),
 * so the words are always about what is being done. Texts are "tire.<name>", recorded words have the same names.
 */
export const TIRES = { f: "fastStraights", u: "fastUppercuts", k: "fastHooks", q: "squats", h: "pushUps", j: "ropeSkips", b: "burpees" } as const;
export type Tire = keyof typeof TIRES;
export const TIRE_KEYS = Object.keys(TIRES) as Tire[];
export const TIRE = 30, TIRE_MAX = 4, TIRE_DEFAULT = "fu";
/** true is what links and saved workouts of the first version carry. */
const tireOf = (v: unknown): string => v === true ? TIRE_DEFAULT : typeof v === "string" && v.length <= TIRE_MAX && [...v].every(c => c in TIRES) && new Set(v).size === v.length ? v : "";
export const tireSeconds = (w: Pick<Workout, "tire">) => (w.tire?.length ?? 0) * TIRE;
/** The exercise at this moment of the "tire" phase. */
export const tireAt = (w: Workout, sincePhaseStart: number): (typeof TIRES)[Tire] | null => { const c = w.tire?.[Math.min(w.tire.length - 1, Math.max(0, Math.floor(sincePhaseStart / TIRE)))] as Tire | undefined; return c ? TIRES[c] : null; };

export const LIMIT = { rounds: [1, 15], work: [30, 300], rest: [10, 120], combos: 20, length: 8 } as const;
/** Without combinations and pre-fatigue it is an interval timer: shorter and longer pieces than a boxing round. */
export const INTERVAL = { rounds: [1, 30], work: [10, 900], rest: [5, 300] } as const;
const clamp = (v: number, [lo, hi]: readonly [number, number]) => Math.min(hi, Math.max(lo, v));
const COMBO = new RegExp(`^[${MOVE_KEYS.join("")}]{1,${LIMIT.length}}$`);

/** Anything out of range is refused (null): links can be made by hand. */
export function validateWorkout(v: unknown): Workout | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  const limit = Array.isArray(o.combos) && !o.combos.length && !o.push && !o.tire ? INTERVAL : LIMIT;
  for (const k of ["rounds", "work", "rest"] as const) if (!Number.isInteger(o[k]) || clamp(o[k] as number, limit[k]) !== o[k]) return null;
  if (!PACES.includes(o.pace as Pace) || !Array.isArray(o.combos) || o.combos.length > LIMIT.combos) return null;
  if (!o.combos.every(c => typeof c === "string" && COMBO.test(c))) return null;
  return { rounds: o.rounds as number, work: o.work as number, rest: o.rest as number, pace: o.pace as Pace, combos: [...o.combos] as string[], ...(o.grow === true ? { grow: true } : {}), ...(o.push === true ? { push: true } : {}), ...(tireOf(o.tire) ? { tire: tireOf(o.tire) } : {}) };
}

const flags = (w: Workout) => (w.grow ? 1 : 0) + (w.push ? 2 : 0) + (w.tire ? 4 : 0);
/** w1_<rounds>-<work>-<rest>-<pace>[-<flags><exercises>]_<combo>-<combo>…; at most about 200 characters (Telegram allows 512). */
export const encodeWorkout = (w: Workout) => `w1_${w.rounds}-${w.work}-${w.rest}-${PACES.indexOf(w.pace)}${flags(w) ? "-" + flags(w) + (w.tire ?? "") : ""}_${w.combos.join("-")}`;
export const isWorkoutParam = (p: string | null | undefined): p is string => !!p && p.startsWith("w1_");
export function decodeWorkout(param: string): Workout | null {
  const m = param.length <= 512 ? param.match(/^w1_(\d{1,3})-(\d{1,3})-(\d{1,3})-([0-2])(?:-([1-7])([a-z]{0,8}))?_([1-6a-z-]*)$/) : null;
  return m && validateWorkout({ rounds: Number(m[1]), work: Number(m[2]), rest: Number(m[3]), pace: PACES[Number(m[4])], grow: !!(Number(m[5] ?? 0) & 1), push: !!(Number(m[5] ?? 0) & 2), tire: Number(m[5] ?? 0) & 4 ? m[6] || true : undefined, combos: m[7] ? m[7].split("-") : [] });
}

/**
 * Our own programs. What they are built on (README, "Programs"): straight punches before hooks, hooks before uppercuts,
 * a defense only next to a punch already practised, one task per round, from simple to complex, everything in the last round.
 */
export const PROGRAMS = {
  first: { level: "amateur", rounds: 4, work: 90, rest: 60, pace: "slow", combos: ["1", "2", "11", "12", "1o", "112"], grow: true },
  jab: { level: "amateur", rounds: 5, work: 120, rest: 60, pace: "medium", combos: ["1", "11", "1a", "s1", "1o1", "11a", "1s1", "d1a"], grow: true },
  straight: { level: "amateur", rounds: 6, work: 120, rest: 60, pace: "medium", combos: ["12", "21", "o12", "112", "121", "212"], grow: true },
  bent: { level: "amateur", rounds: 5, work: 120, rest: 60, pace: "slow", combos: ["3", "13", "23", "123", "6", "16", "126", "63"], grow: true },
  answer: { level: "amateur", rounds: 5, work: 120, rest: 60, pace: "slow", combos: ["o1", "s2", "d1", "d2", "1o1", "1s2", "1d2", "12o1"], grow: true },
  feet: { level: "amateur", rounds: 5, work: 120, rest: 60, pace: "slow", combos: ["l1", "r1", "1l", "1r", "1l1", "l12", "12r", "12l1"], grow: true },
  defense: { level: "advanced", rounds: 6, work: 120, rest: 60, pace: "medium", combos: ["o1", "d2", "sh", "s6", "1o12", "12d2", "1s23", "12sh3"], grow: true },
  hook: { level: "advanced", rounds: 6, work: 120, rest: 60, pace: "medium", combos: ["3", "13", "23", "123", "1132", "d32", "1h3", "12312"], grow: true },
  angle: { level: "advanced", rounds: 6, work: 120, rest: 60, pace: "medium", combos: ["3p", "1p", "p12", "12p", "1p2", "12l3", "123p", "12p23"], grow: true },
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

/** Ready intervals of the other sports: rounds, work, rest in seconds. Ours, plain work and rest. */
export const INTERVALS = {
  gym: { short: [8, 20, 10], even: [10, 30, 30], circuit: [6, 40, 20], long: [5, 180, 60] },
  rg: { jumps: [8, 20, 40], balance: [10, 20, 10], stretch: [8, 60, 15], run: [5, 90, 120] }
} as const satisfies Record<string, Record<string, readonly [number, number, number]>>;
export const interval = ([rounds, work, rest]: readonly [number, number, number]): Workout => ({ rounds, work, rest, pace: "medium", combos: [] });

/** What is called in this round. "grow": the list is learnt in order, a round adds the next ones to the latest; the last round has them all. */
export function roundCombos(w: Workout, round: number): string[] {
  if (!w.grow || round >= w.rounds) return w.combos;
  const end = Math.max(1, Math.ceil(w.combos.length * round / (w.rounds - 1)));
  return w.combos.slice(Math.max(0, end - 3), end);
}

export const PREPARE = 10, WARNING = 10, PUSH = 30;
export type Phase = { kind: "prepare" | "tire" | "work" | "rest"; round: number; start: number; end: number };
export function phases(w: Workout): Phase[] {
  const out: Phase[] = [{ kind: "prepare", round: 1, start: 0, end: PREPARE }];
  let t = PREPARE;
  if (w.tire) out.push({ kind: "tire", round: 1, start: t, end: t += tireSeconds(w) });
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
  // Moments when the coach speaks: no combination may cover them.
  const pushing = w.push && w.work >= 2 * PUSH ? phase.end - PUSH : Infinity, spokenAt = [pushing, phase.end - WARNING];
  const combos = roundCombos(w, phase.round), short = combos.filter(c => c.length <= 3);
  let t = phase.start + FIRST, bag: string[] = [], last = "";
  while (true) {
    const fast = t >= pushing - 2;
    if (!bag.length || (fast && short.length && bag[0].length > 3)) {
      bag = fast && short.length ? [...short] : [...combos];
      for (let i = bag.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [bag[i], bag[j]] = [bag[j], bag[i]]; }
      if (bag.length > 1 && bag[0] === last) bag.push(bag.shift()!);
    }
    const combo = bag[0], says = spoken(combo);
    for (const at of spokenAt) if (t < at + 1.8 && t + says > at - .2) t = at + 1.8;
    const until = t + says + combo.length * PER_MOVE;
    if (until > phase.end - .5) return out;
    out.push({ at: t, until, combo }); last = bag.shift()!;
    t = until + (until >= pushing ? Math.min(.7, GAP[w.pace]) : GAP[w.pace]);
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
