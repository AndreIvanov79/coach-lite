import { useLanguage, useT } from "../i18n/index.ts";
import type { Entry } from "../lib/diary.ts";
import { exerciseGroups, exerciseName } from "../lib/dictionary.ts";
import { isWorkout } from "../lib/words.ts";

/** What will be done: the recent ones first, then everything the analyzer knows, or let the video tell. */
export function Exercises({ s, diary, auto, onPick }: { s: "f" | "r"; diary: Entry[]; auto: boolean; onPick: (e: string) => void }) {
  const t = useT(), lang = useLanguage();
  const recent = [...new Set(diary.filter(e => e.s === s && !isWorkout(e) && e.e !== "auto").map(e => e.e))].slice(0, 5);
  const row = (id: string, name = exerciseName({ s, e: id }, lang) ?? id) => <button key={id} className="row" onClick={() => onPick(id)}><span className="row__title">{name}</span><span className="row__chevron" aria-hidden="true">›</span></button>;
  return (
    <div className="screen">
      <h1>{t("set.pick")}</h1>
      {auto && <div className="list">{row("auto", t("set.auto"))}</div>}
      {recent.length > 0 && <section className="group"><h3>{t("set.recent")}</h3><div className="list">{recent.map(id => row(id))}</div></section>}
      {exerciseGroups(s).map(g => <section key={g.group ?? "all"} className="group">{g.group && <h3>{t(("group." + g.group) as "group.squat")}</h3>}<div className="list">{g.ids.map(id => row(id))}</div></section>)}
    </div>
  );
}
