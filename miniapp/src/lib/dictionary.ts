// Readable names for what a summary carries as ids: exercises, figures (with unit and precision) and findings.
// shared/dictionary.json is generated from the analyzer (scripts/dictionary.mjs).
import data from "../../../shared/dictionary.json" with { type: "json" };
import type { Language } from "../i18n/strings.ts";
import type { Summary } from "../../../shared/summary.ts";
import { SPORT_NAME } from "../../../shared/summary.ts";

type Names = Record<Language, string>;
type KeyFigure = { better: "up" | "down" | null; step: number };
type Dictionary = {
  key: Record<string, Record<string, KeyFigure>>;
  /** Recognised movement → the item of the analyzer's list. */ groups: Record<string, string>;
  exercises: Record<string, Names>;
  scalars: Record<string, { unit: string; digits: number; name: Names }>;
  units: Record<string, Names>;
  findings: Record<string, { title: Names; tone: string; detail?: Names }>;
};
const dict = data as unknown as Dictionary;
export type Tone = "attention" | "good" | "info";

/** The exercise as the analyzer named it: the one picked, else the one recognised; null for an unrecognised "auto". */
export function exerciseName(s: Pick<Summary, "s" | "e">, lang: Language): string | null {
  if (s.e === "auto") return null;
  // A movement has a name of its own ("lunges"), the list item of the same id may be a group ("lunges and split squats").
  const own = dict.exercises[s.e], item = dict.exercises[SPORT_NAME[s.s] + "." + s.e];
  return (s.s === "f" && !s.e.startsWith("squat") ? own ?? item : item ?? own)?.[lang] ?? null;
}

export const figureName = (id: string, lang: Language) => dict.scalars[id]?.name[lang] ?? id;
/** The figures shown, in the analyzer's order. A summary saved by an older version carries more; those are left out. */
export const keyFigures = (s: Pick<Summary, "s" | "k">): [string, number][] =>
  Object.keys(dict.key[SPORT_NAME[s.s]] ?? {}).filter(id => typeof s.k[id] === "number").map(id => [id, s.k[id]]);
/** Better, worse, about the same; null when the figure has no good direction. */
export function change(sport: Summary["s"], id: string, before: number, after: number): "better" | "worse" | "same" | null {
  const f = dict.key[SPORT_NAME[sport]]?.[id], d = after - before;
  if (!f?.better) return null;
  return Math.abs(d) < f.step - 1e-9 ? "same" : (d > 0) === (f.better === "up") ? "better" : "worse";
}
export const isCount = (id: string) => dict.scalars[id]?.unit === "count";

/** "−0,35 × торс", "172°", "1,8 с": the analyzer's precision and units, the user's number format. */
export function formatFigure(id: string, value: number, lang: Language): string {
  const meta = dict.scalars[id];
  const number = value.toLocaleString(lang, { maximumFractionDigits: meta?.digits ?? 2, minimumFractionDigits: 0 }).replace("-", "−");
  const unit = meta ? dict.units[meta.unit]?.[lang] ?? "" : "";
  if (!unit) return number;
  return unit === "°" || unit === "%" ? number + unit : number + " " + unit;
}

export const findingTitle = (code: string, lang: Language) => dict.findings[code]?.title[lang] ?? code.replace(/_/g, " ");
/** What to do about it; null when the title says everything. */
export const findingAdvice = (code: string, lang: Language) => dict.findings[code]?.detail?.[lang] ?? null;
/** The first mistake of an analysis, the focus of the next set. */
export const mainFault = (s: Pick<Summary, "f">): string | null => s.f.find(c => findingTone(c) === "attention") ?? null;
/** What the analyzer is asked to look for. */
export const analyzerExercise = (sport: Summary["s"], e: string) => sport === "f" ? dict.groups[e] ?? "auto" : dict.exercises[SPORT_NAME[sport] + "." + e] ? e : "auto";
/** Exercises of the diary: single movements under the analyzer's group names; in gymnastics the analyzer's own list. */
export function exerciseGroups(sport: "f" | "r"): { group: string | null; ids: string[] }[] {
  if (sport === "r") return [{ group: null, ids: Object.keys(dict.exercises).filter(k => k.startsWith("rg.") && k !== "rg.auto").map(k => k.slice(3)) }];
  const out = new Map<string, string[]>();
  for (const [id, g] of Object.entries(dict.groups)) { const at = g === "squat_full" ? "squat" : g; out.set(at, [...out.get(at) ?? [], id]); }
  const order = Object.keys(dict.exercises).filter(k => k.startsWith("fitness.")).map(k => k.slice(8));
  return [...out].sort((a, b) => order.indexOf(a[0]) - order.indexOf(b[0])).map(([group, ids]) => ({ group, ids }));
}
export const findingTone = (code: string): Tone => { const t = dict.findings[code]?.tone; return t === "attention" || t === "good" ? t : "info"; };
