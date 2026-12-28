import { useLanguage, useT } from "../i18n/index.ts";
import { SPORT_NAME, type Summary } from "../../../shared/summary.ts";
import { findingAdvice, exerciseName, figureName, findingTitle, findingTone, change, formatFigure, keyFigures } from "../lib/dictionary.ts";

export function summaryTitle(s: Summary, lang: ReturnType<typeof useLanguage>, t: ReturnType<typeof useT>): string {
  return exerciseName(s, lang) ?? t(("sport." + SPORT_NAME[s.s]) as "sport.fitness");
}
export const summaryDate = (s: Summary, lang: string, withTime = true) =>
  new Date(s.t * 60000).toLocaleString(lang, withTime ? { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" } : { day: "numeric", month: "short" });

/** One analysis: what, when, what to work on, and the key figures against the previous analysis (tap to chart one). */
export function SummaryView({ summary, before, selected, onSelect }: { summary: Summary; before?: Summary | null; selected?: string | null; onSelect?: (figure: string) => void }) {
  const t = useT(), lang = useLanguage();
  // Punches are not counted for the person: the analyzer looks only at the clearly visible ones.
  const boxing = summary.s === "b";
  const figures = keyFigures(summary);
  const exercise = exerciseName(summary, lang);
  return (
    <>
      <div className="card summary">
        <span className="hint">{t(("sport." + SPORT_NAME[summary.s]) as "sport.fitness")}</span>
        <h2>{exercise ?? t(("sport." + SPORT_NAME[summary.s]) as "sport.fitness")}</h2>
        <p className="hint">{summaryDate(summary, lang)} · {(summary.d / 10).toLocaleString(lang, { maximumFractionDigits: 1 })} {t("unit.seconds")}</p>
        {summary.c < 60 && <p className="hint">{t("summary.coverage", { c: summary.c })}</p>}
        {summary.n !== null && !boxing && !figures.some(([id]) => id === "reps") && <p className="summary__count">{t(("received.count." + summary.s) as "received.count.f", { n: summary.n })}</p>}
      </div>
      {summary.f.length > 0 ? (
        <section className="group">
          <h3>{t("summary.findings")}</h3>
          <ul className="findings">
            {summary.f.map(code => <li key={code} className={"finding finding--" + findingTone(code)}><span className="dot" aria-hidden="true" /><span>{findingTitle(code, lang)}{!boxing && findingTone(code) === "attention" && findingAdvice(code, lang) && <small className="finding__do">{findingAdvice(code, lang)}</small>}</span></li>)}
          </ul>
        </section>
      ) : <p className="hint">{t("summary.noFindings")}</p>}
      {figures.length > 0 && (
        <section className="group">
          <h3>{t("summary.figures")}</h3>
          <div className="list">
            {figures.map(([id, value]) => {
              const old = before?.k[id], how = typeof old === "number" ? change(summary.s, id, old, value) : null;
              return (
                <button key={id} className={"row figure" + (selected === id ? " figure--on" : "")} disabled={!onSelect} onClick={() => onSelect?.(id)} aria-pressed={selected === id}>
                  <span className="row__title">{figureName(id, lang)}</span>
                  <span className="figure__side">
                    <span className="figure__value">{formatFigure(id, value, lang)}</span>
                    {how && <span className={"figure__change figure__change--" + how}>{how === "same" ? t("change.same") : t(("change." + how) as "change.better", { v: formatFigure(id, old!, lang) })}</span>}
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      )}
    </>
  );
}
