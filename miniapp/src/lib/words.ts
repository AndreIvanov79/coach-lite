// Lines of the diary and advice as text. No React: used by several screens and by tests.
import type { Translate, StringKey } from "../i18n/index.ts";
import type { Language } from "../i18n/strings.ts";
import type { Advice, Entry } from "./diary.ts";
import { exerciseName, findingTitle } from "./dictionary.ts";
import { clock } from "./workout.ts";

/** A workout with the clock, not a set: its rounds are not reps. */
export const isWorkout = (e: Pick<Entry, "s" | "e">) => e.s === "b" || e.e === "own" || /^(int|drill)_/.test(e.e);
export function entryName(e: Pick<Entry, "s" | "e">, t: Translate, lang: Language): string {
  if (e.e === "own") return t("diary.own");
  if (e.e.startsWith("int_")) return t(("interval." + e.e.slice(4)) as StringKey);
  if (e.e.startsWith("drill_")) return t(("drill." + e.e.slice(6)) as StringKey);
  if (e.s === "b") return t(("program." + e.e) as StringKey);
  return exerciseName(e, lang) ?? t("diary.unnamed");
}
export const kg = (w: number, lang: Language) => w.toLocaleString(lang, { maximumFractionDigits: 2 });
export function entryValue(e: Entry, t: Translate, lang: Language): string {
  if (isWorkout(e)) return t("diary.rounds", { n: e.n ?? 0, t: clock(e.q ?? 0) });
  if (e.s === "r") return e.n === undefined ? "" : e.ok === undefined ? t("diary.attempts", { n: e.n }) : t("diary.clean", { ok: e.ok, n: e.n });
  const what = e.n !== undefined ? (e.w ? String(e.n) : t("diary.reps", { n: e.n })) : e.q !== undefined ? clock(e.q) : "";
  return e.w ? t("diary.kg", { w: kg(e.w, lang) }) + (what ? " × " + what : "") : what;
}
export function adviceText(a: Advice, t: Translate, lang: Language): string {
  return t(("next." + a.key + (a.key === "technique" && a.w ? "W" : "")) as StringKey, { n: a.n ?? "", of: a.of ?? "", w: a.w === undefined ? "" : kg(a.w, lang), fault: a.fault ? findingTitle(a.fault, lang) : "" });
}
