import { useT } from "../i18n/index.ts";
import type { Sport } from "../../../shared/handoff.ts";
import { haptic } from "../lib/telegram.ts";

const SPORTS: { id: Sport; icon: string }[] = [{ id: "fitness", icon: "🏋️" }, { id: "boxing", icon: "🥊" }, { id: "rg", icon: "🤸" }];

/** Only in the general app: a sport's own app knows the answer. */
export function SportPick({ onPick }: { onPick: (sport: Sport) => void }) {
  const t = useT();
  return (
    <div className="screen">
      <h1>{t("home.pickSport")}</h1>
      <div className="list">
        {SPORTS.map(s => (
          <button key={s.id} className="row" onClick={() => { haptic(); onPick(s.id); }}>
            <span className="row__icon" aria-hidden="true">{s.icon}</span>
            <span className="row__title">{t(("sport." + s.id) as "sport.fitness")}</span>
            <span className="row__chevron" aria-hidden="true">›</span>
          </button>
        ))}
      </div>
    </div>
  );
}
