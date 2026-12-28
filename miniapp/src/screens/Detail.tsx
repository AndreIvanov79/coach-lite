import { useMemo, useRef, useState } from "react";
import { useLanguage, useT } from "../i18n/index.ts";
import type { Summary } from "../../../shared/summary.ts";
import { SummaryView } from "../components/SummaryView.tsx";
import { Drills } from "./Find.tsx";
import type { Workout } from "../lib/workout.ts";
import { Chart } from "../components/Chart.tsx";
import { figureName, keyFigures } from "../lib/dictionary.ts";
import { previous, series } from "../lib/progress.ts";
import { confirmDialog } from "../lib/telegram.ts";

/** One saved analysis: what to work on, the drills for it, and the progress chart of the chosen figure and "Delete". */
export function Detail({ summary, items, onDrill, onDelete, onVideo }: { /** The video with the skeleton is still open. */ onVideo?: () => void; onDrill: (w: Workout, title: string, note: string, e: string) => void; summary: Summary; items: Summary[]; onDelete: (id: string) => void }) {
  const t = useT(), lang = useLanguage();
  const first = keyFigures(summary)[0]?.[0] ?? null;
  const chart = useRef<HTMLElement>(null);
  const [figure, setFigure] = useState<string | null>(first);
  const points = useMemo(() => figure ? series(items, summary, figure) : [], [items, summary, figure]);
  return (
    <div className="screen">
      <SummaryView summary={summary} before={previous(items, summary)} selected={figure} onSelect={id => { setFigure(id); chart.current?.scrollIntoView({ behavior: "smooth", block: "center" }); }} />
      {onVideo && <button className="button button--soft" onClick={onVideo}>{t("set.video")}</button>}
      <Drills summary={summary} onDrill={onDrill} />
      {figure && (
        <section className="card chart-card" ref={chart}>
          <h3>{t("chart.title", { figure: figureName(figure, lang) })}</h3>
          {points.length >= 2 ? <Chart figure={figure} points={points} current={summary.id} /> : <p className="hint">{t("chart.needTwo")}</p>}
        </section>
      )}
      <button className="button button--ghost-danger" onClick={async () => { if (await confirmDialog(t("detail.deleteConfirm"))) onDelete(summary.id); }}>{t("detail.delete")}</button>
    </div>
  );
}
