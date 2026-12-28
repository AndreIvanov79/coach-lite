import { useState } from "react";
import { useLanguage, useT } from "../i18n/index.ts";
import { SPORT_NAME, type Summary } from "../../../shared/summary.ts";
import { REPS_MAX, WEIGHT_MAX, advise, isRecord, lastEntry, newId, nowMinutes, record, type Entry } from "../lib/diary.ts";
import { findingAdvice, findingTitle, findingTone, mainFault } from "../lib/dictionary.ts";
import { adviceText, entryName, entryValue, kg } from "../lib/words.ts";
import { confirmDialog, haptic } from "../lib/telegram.ts";
import { GOALS, type FitnessGoal } from "../lib/profile.ts";
import { VideoButtons } from "../components/VideoButtons.tsx";

type Values = { w: string; n: number; ok: number };
const weight = (text: string) => { const v = Number(text.replace(",", ".")); return text.trim() && Number.isFinite(v) && v > 0 && v <= WEIGHT_MAX ? Math.round(v * 100) / 100 : undefined; };

/**
 * One set (fitness) or one series of attempts (gymnastics): what was done last time, what to try now, film it, and it is
 * written down. With `entry` the line exists already and the same fields correct it.
 */
export function SetScreen({ s, e, diary, items, entry, videoOpen, onCamera, onFile, onSave, onDelete, onRename, onOpen, onVideo, onAgain, goal, onGoal }: {
  s: "f" | "r"; e: string; diary: Entry[]; items: Summary[]; entry: Entry | null; videoOpen: boolean;
  onCamera: (given: Partial<Entry>) => void; onFile: (f: File, given: Partial<Entry>) => void; onSave: (x: Entry, fresh: boolean) => void; onDelete: (x: Entry) => void;
  onRename: () => void; onOpen: (id: string) => void; onVideo: () => void; onAgain: (entry: Entry | null) => void;
  goal?: FitnessGoal | "none"; onGoal: (g: FitnessGoal | "none") => void;
}) {
  const t = useT(), lang = useLanguage();
  const last = lastEntry(diary, s, e, entry ?? undefined), from = entry ?? last;
  const analysis = (x: Entry | null) => x?.a ? items.find(i => i.id === x.a) ?? null : null;
  const seen = analysis(entry), advice = advise(entry ?? last, analysis(entry ?? last), s === "f" ? goal : undefined);
  const [v, setV] = useState<Values>({ w: from?.w ? kg(from.w, lang) : "", n: entry ? entry.n ?? 0 : from?.n ?? (s === "f" ? 8 : 5), ok: from?.ok ?? 0 });
  const best = s === "f" ? record(diary, e, true) : null, today = diary.filter(x => x.s === s && x.e === e && x.id !== entry?.id && new Date(x.t * 60000).toDateString() === new Date().toDateString());
  const fields = (x: Values): Partial<Entry> => s === "f" ? { w: weight(x.w) } : {};
  const change = (part: Partial<Values>) => {
    const x = { ...v, ...part }; if (x.ok > x.n) x.ok = x.n; setV(x); if (!entry) return;
    const next: Entry = { ...entry, ...("n" in part || entry.n !== undefined ? { n: x.n } : {}) }; if (s === "f") { const w = weight(x.w); if (w) next.w = w; else delete next.w; } else if ("ok" in part || entry.ok !== undefined) next.ok = x.ok;
    onSave(next, false);
  };
  const write = () => { const x: Entry = { id: newId(), t: nowMinutes(), s, e, n: v.n, ...fields(v) }; if (x.w === undefined) delete x.w; if (s === "r") x.ok = v.ok; haptic("success"); onSave(x, true); };
  const step = weight(v.w) === undefined || weight(v.w)! >= 25 ? 2.5 : 1, bump = (d: number) => change({ w: (x => x > 0 ? kg(Math.min(WEIGHT_MAX, x), lang) : "")(Math.round(((weight(v.w) ?? 0) + d) * 100) / 100) });
  const count = (label: string, value: number, max: number, set: (n: number) => void) => (
    <div className="row stepper"><span className="row__title">{label}</span>
      <button className="stepper__button" aria-label={label + " −"} disabled={value <= 0} onClick={() => set(value - 1)}>−</button><span className="stepper__value">{value}</span>
      <button className="stepper__button" aria-label={label + " +"} disabled={value >= max} onClick={() => set(value + 1)}>+</button></div>
  );
  const faults = seen ? seen.f.filter(c => findingTone(c) !== "info") : [], focus = !entry && analysis(last) ? mainFault(analysis(last)!) : null;
  return (
    <div className="screen">
      <div className="title-row"><h1>{e === "auto" ? t("set.auto") : entryName({ s, e }, t, lang)}</h1><button className="chip" onClick={onRename}>{t(e === "auto" && entry ? "set.name" : "set.change")}</button></div>
      {entry && <div className="card done-card"><span className="hint">{t("set.saved")}</span><p className="summary__count">{entryValue(entry, t, lang) || "—"}</p>{isRecord(diary, entry) && <p>{t(entry.g ? "set.recordClean" : "set.record")}</p>}{s === "f" && entry.n === undefined && entry.q === undefined ? <p>{t("set.noReps")}</p> : s === "f" && !entry.w && <p className="hint">{t("set.addWeight")}</p>}</div>}
      {s === "f" && goal === undefined && !entry && <div className="card"><b>{t("goal.ask")}</b><p className="hint">{t("goal.why")}</p>
        <div className="chips">{GOALS.map(g => <button key={g} className="chip" onClick={() => onGoal(g)}>{t(`goal.${g}`)}</button>)}<button className="chip" onClick={() => onGoal("none")}>{t("goal.none")}</button></div></div>}
      {entry && s === "f" && !!entry.n && <div className="card"><b>{t("left.ask")}</b>
        <div className="chips" role="radiogroup" aria-label={t("left.ask")}>{[0, 1, 2, 3, 4].map(l => <button key={l} role="radio" aria-checked={entry.l === l} className={"chip" + (entry.l === l ? " chip--on" : "")} onClick={() => { const { l: old, ...x } = entry; onSave(old === l ? x : { ...x, l }, false); }}>{l === 4 ? "4+" : l}</button>)}</div>
        <p className="hint">{t("left.note")}</p></div>}
      {!entry && last && <div className="card"><span className="hint">{t("set.last", { d: new Date(last.t * 60000).toLocaleDateString(lang, { day: "numeric", month: "long" }) })}</span><p className="summary__count">{entryValue(last, t, lang)}</p>{focus && <p>{findingTitle(focus, lang)}</p>}</div>}
      {entry && faults.length > 0 && <ul className="findings">{faults.map(c => <li key={c} className={"finding finding--" + findingTone(c)}><span className="dot" aria-hidden="true" /><span>{findingTitle(c, lang)}{findingTone(c) === "attention" && findingAdvice(c, lang) && <small className="finding__do">{findingAdvice(c, lang)}</small>}</span></li>)}</ul>}
      {advice && !(entry && advice.key === "film") && <div className="card next"><span className="hint">{t(entry ? "next.after" : "next.now")}</span><p>{adviceText(advice, t, lang)}</p>
        {focus && findingAdvice(focus, lang) && <p className="hint">{findingAdvice(focus, lang)}</p>}
        {s === "f" && !entry && goal && goal !== "none" && <p className="hint">{t(`goal.${goal}.tip`)}</p>}
        {advice.key === "heavier" && <p className="hint">{t("next.pain")}</p>}
        {!entry && advice.w !== undefined && weight(v.w) !== advice.w && <button className="button button--soft" onClick={() => change({ w: kg(advice.w!, lang) })}>{t("next.use", { w: kg(advice.w, lang) })}</button>}</div>}
      <div className="list">
        {s === "f" && <div className="row stepper"><label className="row__title" htmlFor="kg">{t("set.weight")}</label>
          <button className="stepper__button" aria-label={t("set.weight") + " −"} disabled={!weight(v.w)} onClick={() => bump(-step)}>−</button>
          <input id="kg" className="stepper__input" inputMode="decimal" value={v.w} placeholder="0" onChange={x => change({ w: x.target.value.replace(/[^\d.,]/g, "").slice(0, 6) })} />
          <button className="stepper__button" aria-label={t("set.weight") + " +"} onClick={() => bump(step)}>+</button></div>}
        {(s === "r" || !entry || entry.q === undefined) && count(t(s === "f" ? "set.reps" : "set.attempts"), v.n, REPS_MAX, n => change({ n }))}
        {s === "r" && count(t("set.clean"), v.ok, v.n, ok => change({ ok }))}
      </div>
      {entry ? <>
        {seen && <div className="video-buttons"><button className="button button--soft" onClick={() => onOpen(seen.id)}>{t("set.details")}</button>{videoOpen && <button className="button button--soft" onClick={onVideo}>{t("set.video")}</button>}</div>}
      </> : <>
        <VideoButtons sport={SPORT_NAME[s]} onCamera={() => onCamera(fields(v))} onFile={f => onFile(f, fields(v))} />
        <p className="hint">{t(s === "f" ? "set.filmHint" : "set.filmHint.r")}</p>
        {e !== "auto" && <button className="link link--center" onClick={write}>{t("set.manual")}</button>}
      </>}
      {today.length > 0 && <section className="group"><h3>{t("set.today")}</h3><div className="list">{today.map(x => <button key={x.id} className="row" onClick={() => onAgain(x)}><span className="row__title">{entryValue(x, t, lang)}</span>{x.g && <span className="dot dot--good" />}<span className="row__chevron" aria-hidden="true">›</span></button>)}</div></section>}
      {best && !entry && <p className="hint">{t("set.best", { v: entryValue(best, t, lang) })}</p>}
      {entry && <button className="button button--ghost-danger" onClick={() => void confirmDialog(t(entry.a ? "set.deleteBoth" : "set.deleteConfirm")).then(ok => { if (ok) onDelete(entry); })}>{t("set.delete")}</button>}
      <div className="spacer" />
      {entry && <button className="button button--wide sticky" onClick={() => onAgain(null)}>{t("set.again")}</button>}
    </div>
  );
}
