import { useRef } from "react";
import { useLanguage, useT } from "../i18n/index.ts";
import type { Sport } from "../../../shared/handoff.ts";
import { canEmbed } from "../lib/embed.ts";
import { haptic, openAnalyzer } from "../lib/telegram.ts";

/** "Film" and "Pick a video": the analysis opens right here and comes back by itself. */
export function VideoButtons({ sport, onCamera, onFile, film = true }: { sport: Sport; onCamera: () => void; onFile: (f: File) => void; film?: boolean }) {
  const t = useT(), lang = useLanguage(), input = useRef<HTMLInputElement>(null);
  if (!canEmbed()) return <><button className="button button--wide" onClick={() => { haptic(); openAnalyzer(sport, lang); }}>{t("video.browser")}</button><p className="hint">{t("home.analyzerNote")}</p></>;
  return (
    <div className="video-buttons">
      {film && <button className="button" onClick={() => { haptic(); onCamera(); }}>{t("video.film")}</button>}
      <button className="button button--soft" onClick={() => input.current?.click()}>{t("video.pick")}</button>
      <input ref={input} type="file" accept="video/*" hidden onChange={e => { const f = e.target.files?.[0]; e.target.value = ""; if (f) onFile(f); }} />
    </div>
  );
}
