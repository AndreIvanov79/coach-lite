import { useState } from "react";
import { useLanguage, useT, type Language, type StringKey } from "../i18n/index.ts";
import { translate } from "../i18n/strings.ts";
import { LEVELS, MINUTES, goalsFor, drill, drillsFor, type Goal, type Level } from "../lib/coach.ts";
import { findWorkout, hasAgent, type Found } from "../lib/cloudfn.ts";
import type { Summary } from "../../../shared/summary.ts";
import type { Workout } from "../lib/workout.ts";

// What was chosen last time: a habit of this device.
const PREF = "cdl_find";
type Pref = { level: Level; minutes: number };
function readPref(): Pref { try { const o = JSON.parse(localStorage.getItem(PREF) ?? "{}"); return { level: LEVELS.includes(o.level) ? o.level : "amateur", minutes: Number.isInteger(o.minutes) && o.minutes >= MINUTES[0] && o.minutes <= MINUTES[1] ? o.minutes : 20 }; } catch { return { level: "amateur", minutes: 20 }; } }

/** What stands above the workout: the coach's words from the model, or what the dictionary understood. */
export function foundNote(f: Found, lang: Language): string | undefined {
  const t = (k: string, p?: Record<string, string | number>) => translate(lang, k as StringKey, p), out = [f.why], u = f.understood;
  if (u) out.push(t("find.understood", { list: [t("level." + u.wish.level), t("find.min", { n: u.wish.minutes }), ...u.wish.goals.map(g => t("goal." + g).toLowerCase())].join(", ") }));
  if (u?.later.length) out.push(t("find.later", { list: u.later.map(g => t("goal." + g).toLowerCase()).join(", ") }));
  if (f.note) out.push(t(f.note === "limit" ? "find.limit" : f.note === "words" ? "find.notUnderstood" : "find.rules"));
  return out.filter(Boolean).join(" ") || undefined;
}

/** Level, time and goals → a workout; with the agent, also a wish in plain words. */
export function Find({ onFound }: { onFound: (f: Found) => void }) {
  const t = useT(), lang = useLanguage(), agent = hasAgent();
  const [pref, setPref] = useState<Pref>(readPref), [goals, setGoals] = useState<Goal[]>([]), [text, setText] = useState(""), [busy, setBusy] = useState(false);
  const allowed = goalsFor(pref.level);
  const choose = (p: Partial<Pref>) => { const next = { ...pref, ...p }; setPref(next); setGoals(g => g.filter(x => goalsFor(next.level).includes(x))); try { localStorage.setItem(PREF, JSON.stringify(next)); } catch { /* private mode */ } };
  const go = async () => { setBusy(true); const found = await findWorkout({ ...pref, goals }, text.trim().slice(0, 300), lang); setBusy(false); onFound(found); };
  return (
    <div className="screen">
      <h1>{t("find.title")}</h1>
      <section className="group"><h3>{t("find.level")}</h3>
        <div className="segmented" role="radiogroup">{LEVELS.map(l => <button key={l} role="radio" aria-checked={pref.level === l} className={pref.level === l ? "on" : ""} onClick={() => choose({ level: l })}>{t(("level." + l) as StringKey)}</button>)}</div>
        <p className="hint">{t(("level." + pref.level + ".hint") as StringKey)}</p>
      </section>
      <div className="list"><div className="row stepper">
        <span className="row__title">{t("find.minutes")}</span>
        <button className="stepper__button" aria-label={t("find.minutes") + " −"} disabled={pref.minutes <= MINUTES[0]} onClick={() => choose({ minutes: pref.minutes - 5 })}>−</button>
        <span className="stepper__value">{pref.minutes}</span>
        <button className="stepper__button" aria-label={t("find.minutes") + " +"} disabled={pref.minutes >= MINUTES[1]} onClick={() => choose({ minutes: pref.minutes + 5 })}>+</button>
      </div></div>
      <section className="group"><h3>{t("find.goals")}</h3>
        <div className="chips">{allowed.map(g => <button key={g} className={"chip" + (goals.includes(g) ? " chip--on" : "")} aria-pressed={goals.includes(g)} onClick={() => setGoals(l => l.includes(g) ? l.filter(x => x !== g) : [...l, g])}>{t(("goal." + g) as StringKey)}</button>)}</div>
        <p className="hint">{t("find.goalsHint")}</p>
      </section>
        <section className="group"><h3>{t("find.words")}</h3>
          <textarea className="input" rows={3} maxLength={300} value={text} placeholder={t("find.example")} aria-label={t("find.words")} onChange={e => setText(e.target.value)} />
          <p className="hint">{t(agent ? "find.privacy" : "find.wordsHint")}</p>
        </section>
      <div className="spacer" />
      <button className="button button--wide sticky" disabled={busy} onClick={() => void go()}>{t(busy ? "find.busy" : "find.go")}</button>
    </div>
  );
}

/** Under a boxing analysis: what to do about each fault, with a short workout. */
export function Drills({ summary, onDrill }: { summary: Summary; onDrill: (w: Workout, title: string, note: string) => void }) {
  const t = useT(), list = summary.s === "b" ? drillsFor(summary.f) : [];
  if (!list.length) return null;
  return (
    <section className="group"><h3>{t("drill.title")}</h3>
      {list.map(id => { const name = t(("drill." + id) as StringKey), tip = t(("drill." + id + ".tip") as StringKey); return (
        <div key={id} className="card"><b>{name}</b><p>{tip}</p><button className="button button--soft" onClick={() => onDrill(drill(id), name, tip)}>{t("drill.start")}</button></div>
      ); })}
    </section>
  );
}
