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
  exercises: Record<string, Names>;
  scalars: Record<string, { unit: string; digits: number; name: Names }>;
  units: Record<string, Names>;
  findings: Record<string, { title: Names; tone: string }>;
};
const dict = data as unknown as Dictionary;
export type Tone = "attention" | "good" | "info";

/** The exercise as the analyzer named it: the one picked, else the one recognised; null for an unrecognised "auto". */
export function exerciseName(s: Pick<Summary, "s" | "e">, lang: Language): string | null {
  if (s.e === "auto") return null;
  return (dict.exercises[SPORT_NAME[s.s] + "." + s.e] ?? dict.exercises[s.e])?.[lang] ?? null;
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
export const findingTone = (code: string): Tone => { const t = dict.findings[code]?.tone; return t === "attention" || t === "good" ? t : "info"; };
