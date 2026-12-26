// Generated from miniapp/src/lib/coach.ts by scripts/cloud.mjs. Do not edit.
// The coach's rules as code: levels, what a workout may hold, choosing one without a model, exercises for faults.
// The same file runs in the Mini App and, as JavaScript, in Telegram Serverless (scripts/cloud.mjs), where it checks
// what the model has written. No React and no Telegram here.
import { LIMIT, PREPARE, PROGRAMS, tireSeconds, totalSeconds, validateWorkout,              } from "./workout.js";

export const LEVELS = ["amateur", "advanced", "professional"]         ;

/**
 * Longest combination, most punches in it, moves already taught, length of a round and of rest.
 * Amateur is the basic set of the England Boxing Coaching Handbook part 1: straights to head and body, lead hook, rear
 * uppercut, defenses, two or three punches in a combination, short rounds; the USA Boxing Development Model asks the same
 * of its early stages: sound mechanics first and times that suit the boxer.
 */
export const RULES                                                                                                = {
  amateur: { moves: "1236abosdlr", length: 4, punches: 3, work: 120, rest: 60 },
  advanced: { moves: "12356abhosdlrp", length: 5, punches: 5, work: 120, rest: 60 },
  professional: { moves: "123456abhiosdlrp", length: 8, punches: 8, work: 180, rest: 60 }
};
export const GOALS = ["jab", "straight", "defense", "hook", "body", "uppercut", "footwork"]         ;

const HITS                       = { jab: /^(?:[1aosdlrp])+$/, straight: /2/, defense: /[sdo]/, hook: /[34]/, body: /[abhi]/, uppercut: /[56]/, footwork: /[olrp]/ };
const punches = (c        ) => c.replace(/[sdolrp]/g, "").length;
export const MINUTES = [5, 60]         ;

export function validateWish(v         )              {
  const o = v               ;
  if (!o || typeof o !== "object" || !LEVELS.includes(o.level) || !Number.isInteger(o.minutes) || o.minutes < MINUTES[0] || o.minutes > MINUTES[1] || !Array.isArray(o.goals)) return null;
  return { level: o.level, minutes: o.minutes, goals: GOALS.filter(g => o.goals.includes(g)) };
}

/** Everything wrong with a workout for this wish, in English (the model reads it too); empty when it is fine. */
export function check(raw         , wish      )           {
  const w = validateWorkout(raw), r = RULES[wish.level], bad           = [];
  if (!w) return [`Not a valid workout: rounds ${LIMIT.rounds.join("-")}, work ${LIMIT.work.join("-")} s, rest ${LIMIT.rest.join("-")} s, pace slow|medium|fast, up to ${LIMIT.combos} combinations of 1-${LIMIT.length} known move characters.`];
  if (w.combos.length < 4 || w.combos.length > 12) bad.push("Give 4 to 12 combinations.");
  if (new Set(w.combos).size !== w.combos.length) bad.push("The same combination is listed twice.");
  if (w.work > r.work) bad.push(`A round must not be longer than ${r.work} s at this level.`);
  if (w.rest < 60 && w.work >= 120 && wish.level !== "professional") bad.push("Rest shorter than 60 s is only for the professional level: add rounds or intensity instead.");
  if (w.rest < 30) bad.push("Rest must be at least 30 s.");
  if (w.tire && wish.level === "amateur") bad.push("No work to exhaustion before the first round (tire) for an amateur.");
  if (totalSeconds(w) > wish.minutes * 60 + 30) bad.push(`The workout lasts ${Math.round(totalSeconds(w) / 60)} min, only ${wish.minutes} are available.`);
  if (totalSeconds(w) < wish.minutes * 60 * .6 && w.rounds < LIMIT.rounds[1]) bad.push(`The workout lasts only ${Math.round(totalSeconds(w) / 60)} of the ${wish.minutes} min available.`);
  for (const c of w.combos) {
    if (c.length > r.length) bad.push(`"${c}" is too long: at most ${r.length} moves at this level.`);
    if (punches(c) > r.punches) bad.push(`"${c}" has more than ${r.punches} punches.`);
    const extra = [...c].filter(m => !r.moves.includes(m));
    if (extra.length) bad.push(`"${c}" uses ${[...new Set(extra)].join(", ")}, not taught at this level.`);
    if (/^[sdolrp]+$/.test(c)) bad.push(`"${c}" has no punch.`);
    else if (/[sd][olrp]*$/.test(c)) bad.push(`"${c}" ends with a slip or a duck: always answer it with a punch.`);
    if (/(.)\1\1\1/.test(c)) bad.push(`"${c}" repeats one move more than three times.`);
  }
  const half = Math.floor(w.combos.length / 2), mean = (l          ) => l.reduce((n, c) => n + c.length, 0) / Math.max(1, l.length);
  if (w.grow && mean(w.combos.slice(0, half)) > mean(w.combos.slice(half))) bad.push("Order the combinations from simple to complex.");
  for (const g of wish.goals) if (w.combos.filter(c => HITS[g].test(c)).length < Math.max(2, Math.floor(w.combos.length / (wish.goals.length + 2)))) bad.push(`Too few combinations work on the goal "${g}".`);
  return bad;
}

const MORE = ["11o", "1o2", "o11", "12o3", "o123", "o1", "o2", "2", "21", "1b", "a1", "s3", "d6", "s6", "162", "116", "1s3", "1d3", "s2", "o2", "d2", "1s2", "2s2", "1d2", "2o1", "l2", "r2", "2l", "1r1", "l123", "12r12", "1p12", "23p", "32p", "sh3", "d23", "s63", "1sh", "1s6", "3", "13", "23", "d3", "s3", "32", "6", "16", "26", "63", "52", "5", "h3", "1h", "26", "1163", "2563", "12s23", "d3212", "1a2h3", "1236", "12652", "1bh32", "12o123", "1s2d32", "12i", "124", "1265312"];
const BANK = [...new Set([...Object.values(PROGRAMS).flatMap(p => p.combos                     ), ...MORE])];
/** How many rounds of this length fit into the time. */
export function roundsFor(minutes        , work        , rest        , tire = "")         {
  return Math.min(LIMIT.rounds[1], Math.max(LIMIT.rounds[0], Math.floor((minutes * 60 - PREPARE - tireSeconds({ tire }) + rest) / (work + rest))));
}
/** A workout for the wish without any model: most combinations work on the goals, the rest is the base; simple ones first. */
/** What the words of a wish add to the buttons (wish.ts). */

export function compose(wish      , random               = Math.random, tweaks         = {})          {
  const r = RULES[wish.level], known = BANK.filter(c => c.length <= r.length && punches(c) <= r.punches && [...c].every(m => r.moves.includes(m)) && (wish.level === "amateur" || c.length > 1) && !(tweaks.avoid ?? []).some(g => g !== "jab" && g !== "straight" && HITS[g].test(c)));
  const shuffled = (l          ) => { const a = [...l]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const picked = new Set        (), size = 8, each = wish.goals.length ? Math.max(1, Math.floor(6 / wish.goals.length)) : 0;
  for (const g of wish.goals) { let n = 0; for (const c of shuffled(known.filter(x => HITS[g].test(x)))) { if (n >= each) break; if (!picked.has(c)) { picked.add(c); n++; } } }
  for (const c of shuffled(known.filter(x => /^[12]/.test(x)))) { if (picked.size >= size) break; picked.add(c); }
  const work = Math.min(r.work, wish.minutes < 10 ? 90 : r.work), combos = [...picked].sort((a, b) => a.length - b.length);
  const rest = tweaks.rest ?? r.rest;
  return { rounds: roundsFor(wish.minutes, work, rest, tweaks.tire), work, rest, pace: tweaks.pace ?? (wish.level === "amateur" ? "slow" : "medium"), combos, grow: true, ...(tweaks.push ? { push: true } : {}), ...(tweaks.tire ? { tire: tweaks.tire } : {}) };
}

/** Exercises for what the video analysis found: a short, slow workout on just that. Texts are "drill.<id>" and "drill.<id>.tip". */
const slow = (combos          , rounds = 4)          => ({ rounds, work: 90, rest: 60, pace: "slow", combos, grow: true });
export const DRILLS = {
  guard: slow(["1", "2", "11", "12"]),
  elbow: slow(["2", "1", "12", "1b"]),
  reach: slow(["1", "2", "11", "12", "121"]),
  stance: slow(["1o", "o1", "1o1", "o12"]),
  head: slow(["s1", "s2", "1s1", "1s2", "1d2"])
}                                           ;

const FOR                          = { guard_drop: "guard", guard_low: "guard", elbow_open: "elbow", incomplete_extension: "reach", stance_too_wide: "stance", stance_too_narrow: "stance", head_static: "head" };
export const drillsFor = (codes                   )            => [...new Set(codes.map(c => FOR[c]).filter((d)               => !!d))];
export const drill = (id         )          => ({ ...DRILLS[id], combos: [...DRILLS[id].combos] });
