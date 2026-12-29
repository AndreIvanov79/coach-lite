import { useState } from "react";
import { useLanguage, useT } from "../i18n/index.ts";
import { BOXING, SPORT } from "../lib/app.ts";
import type { Mode } from "../lib/profile.ts";
import type { Summary } from "../../../shared/summary.ts";
import { InstallCard } from "../components/InstallCard.tsx";
import { week, type Session } from "../lib/trainlog.ts";
import { findingTitle, findingTone, mainFault } from "../lib/dictionary.ts";
import { advise, days, type Entry } from "../lib/diary.ts";
import { adviceText, entryName, entryValue, isWorkout } from "../lib/words.ts";
import { drill, drillsFor, type DrillId } from "../lib/coach.ts";
import { PROGRAMS, program, type ProgramId, type Workout } from "../lib/workout.ts";
import type { StringKey } from "../i18n/index.ts";
import { summaryTitle } from "../components/SummaryView.tsx";

type Line = { t: number; entry?: Entry; summary?: Summary };
const PAGE = 40;

export function Home({ mode, items, diary, sessions, onTrain, onSet, onNewAnalysis, onOpen, onDrill }: {
  mode: Mode; items: Summary[] | null; diary: Entry[]; sessions: Session[]; onTrain: () => void; onSet: (e: Entry | null, again?: boolean) => void; onNewAnalysis: () => void; onOpen: (id: string) => void;
  onDrill: (w: Workout, title: string, note: string, e: string) => void;
}) {
  const t = useT(), lang = useLanguage(), [limit, setLimit] = useState(PAGE);
  const now = week(sessions);
  const train = (
    <button className="mode-card train-card" onClick={onTrain}>
      <span className="mode-card__icon" aria-hidden="true">{BOXING ? "🥊" : "⏱"}</span>
      <span className="mode-card__text">
        <span className="mode-card__title">{t(mode === "coach" ? "train.coachCard" : "train.title")}</span>
        <span className="hint">{mode === "self" && now.count ? t("train.week", { n: now.count, m: now.minutes }) : t(mode === "coach" ? "train.coachHint" : "train.hint")}</span>
      </span>
    </button>
  );
  if (mode === "coach") return (
    <div className="screen">
      {train}
      <h1>{t("home.coach.title")}</h1>
      <div className="card empty">
        <span className="badge">{t("home.soon")}</span>
        <p className="hint">{t("home.coach.empty")}</p>
      </div>
    </div>
  );
  const linked = new Set(diary.map(e => e.a)), lines: Line[] = [...diary.map(entry => ({ t: entry.t, entry })), ...(items ?? []).filter(s => !linked.has(s.id)).map(summary => ({ t: summary.t, summary }))].sort((a, b) => b.t - a.t);
  const seen = (l: Line) => l.summary ?? (l.entry?.a ? items?.find(s => s.id === l.entry!.a) : undefined);
  const row = (l: Line) => {
    const s = seen(l), main = s && (mainFault(s) ?? s.f[0]), tone = !s ? "info" : mainFault(s) ? "attention" : s.f.length ? findingTone(s.f[0]) : "info", e = l.entry;
    const value = e ? entryValue(e, t, lang) : s && s.n !== null && s.s !== "b" ? String(s.n) : "";
    return (
      <button key={e?.id ?? s!.id} className="row item" disabled={!!e && isWorkout(e) && !s} onClick={() => e && !isWorkout(e) ? onSet(e) : onOpen(s!.id)}>
        <span className={"dot dot--" + tone} aria-hidden="true" />
        <span className="item__body"><span className="row__title">{e ? entryName(e, t, lang) : summaryTitle(s!, lang, t)}</span>{(value || main) && <span className="hint item__meta">{[value, main && findingTitle(main, lang)].filter(Boolean).join(" · ")}</span>}</span>
        {(s || (e && !isWorkout(e))) && <span className="row__chevron" aria-hidden="true">›</span>}
      </button>
    );
  };
  return (
    <div className="screen">
      <InstallCard />
      <Next line={lines.find(l => seen(l) || (l.entry && !isWorkout(l.entry)))} summary={seen} onSet={onSet} onDrill={onDrill} />
      {train}
      <h1>{t("home.self.title")}</h1>
      {items === null ? <p className="hint">{t("app.loading")}</p>
        : lines.length === 0 ? <div className="card empty"><p className="hint">{t("home.self.empty")}</p></div>
        : days(lines.slice(0, limit)).map(d => <section key={d.day} className="group"><h3>{dayName(d.items[0].t, t, lang)}</h3><div className="list">{d.items.map(row)}</div></section>)}
      {lines.length > limit && <button className="link link--center" onClick={() => setLimit(n => n + PAGE)}>{t("home.more")}</button>}
      <div className="spacer" />
      <button className="button button--wide sticky" onClick={() => SPORT && !BOXING ? onSet(null) : onNewAnalysis()}>{t("home.start")}</button>
    </div>
  );
}

function dayName(minutes: number, t: ReturnType<typeof useT>, lang: string): string {
  const d = new Date(minutes * 60000), today = new Date(), before = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
  return d.toDateString() === today.toDateString() ? t("home.today") : d.toDateString() === before.toDateString() ? t("home.yesterday") : d.toLocaleDateString(lang, { day: "numeric", month: "long" });
}

/** The one next step from the latest video or set: a drill for the fault (boxing), a weight or a thing to watch (the others). */
function Next({ line, summary, onSet, onDrill }: { line?: Line; summary: (l: Line) => Summary | undefined; onSet: (e: Entry, again?: boolean) => void; onDrill: (w: Workout, title: string, note: string, e: string) => void }) {
  const t = useT(), lang = useLanguage(); if (!line) return null;
  const s = summary(line), sport = line.entry?.s ?? s!.s;
  if (sport === "b") {
    const id: DrillId | undefined = s && drillsFor(s.f)[0], again = line.entry?.e;
    // Nothing to correct: the same program again, to compare.
    if (!id) return s && again && again in PROGRAMS ? <div className="card next"><span className="hint">{t("next.title")}</span><b>{entryName(line.entry!, t, lang)}</b><p>{t("next.keep")}</p><button className="button" onClick={() => onDrill(program(again as ProgramId), entryName(line.entry!, t, lang), t("next.keep"), again)}>{t("next.go")}</button></div> : null;
    const name = t(("drill." + id) as StringKey), tip = t(("drill." + id + ".tip") as StringKey);
    return <div className="card next"><span className="hint">{t("next.title")}</span><b>{name}</b><p>{tip}</p><button className="button" onClick={() => onDrill(drill(id), name, tip, "drill_" + id)}>{t("drill.start")}</button></div>;
  }
  const e = line.entry; if (!e || isWorkout(e) || e.e === "auto") return null;
  const a = advise(e, s ?? null); if (!a) return null;
  return <div className="card next"><span className="hint">{t("next.title")}</span><b>{entryName(e, t, lang)}</b><p>{adviceText(a, t, lang)}</p><button className="button" onClick={() => onSet(e, true)}>{t("next.go")}</button></div>;
}
