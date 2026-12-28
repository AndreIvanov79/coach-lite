import { useT } from "../i18n/index.ts";
import type { Sport } from "../../../shared/handoff.ts";
import { VideoButtons } from "../components/VideoButtons.tsx";

/** An analysis outside a workout: film now or pick a video. */
export function Video({ sport, onCamera, onFile }: { sport: Sport; onCamera: () => void; onFile: (f: File) => void }) {
  const t = useT();
  return <div className="screen"><h1>{t("home.newAnalysis")}</h1><div className="card"><p>{t("video.how")}</p><p className="hint">{t("video.private")}</p></div><VideoButtons sport={sport} onCamera={onCamera} onFile={onFile} /></div>;
}
