import { useEffect, useRef, useState } from "react";
import { useLanguage, useT } from "../i18n/index.ts";
import type { Sport } from "../../../shared/handoff.ts";
import type { Summary } from "../../../shared/summary.ts";
import { embedUrl, readMessage } from "../lib/embed.ts";
import { BackButton } from "./BackButton.tsx";
import { openAnalyzer } from "../lib/telegram.ts";

const PATIENCE = 25_000;
/** The analyzer over the whole screen. Hidden, not removed, after the result: the video with the skeleton stays one tap away. */
export function AnalyzerFrame({ sport, exercise, camera, file, duration, shown, onBusy, onResult, onClose }: {
  sport: Sport; exercise: string; camera: boolean; file: File | null; duration?: number; shown: boolean;
  onBusy: (busy: boolean) => void; onResult: (s: Summary) => void; onClose: () => void;
}) {
  const t = useT(), lang = useLanguage(), frame = useRef<HTMLIFrameElement>(null);
  const [state, setState] = useState<"loading" | "ready" | "late">("loading");
  const hooks = useRef({ onBusy, onResult }); hooks.current = { onBusy, onResult };
  const [url] = useState(() => embedUrl(sport, { camera, exercise, lang }));
  useEffect(() => {
    const late = setTimeout(() => setState(s => s === "loading" ? "late" : s), PATIENCE);
    const hear = (e: MessageEvent) => {
      if (e.origin !== location.origin || !frame.current || e.source !== frame.current.contentWindow) return;
      const m = readMessage(e.data); if (!m) return;
      if (m.type === "ready") { setState("ready"); if (file) frame.current.contentWindow!.postMessage({ from: "miniapp", type: "video", file, duration }, location.origin); }
      if (m.type === "busy") hooks.current.onBusy(m.busy);
      if (m.type === "result") hooks.current.onResult(m.summary);
    };
    window.addEventListener("message", hear);
    return () => { clearTimeout(late); window.removeEventListener("message", hear); };
  }, []); // one video per mount
  return (
    <div className="analyzer" hidden={!shown}>
      <BackButton words />
      {state !== "ready" && (
        <div className="analyzer__wait">
          <p className={state === "late" ? "error" : "hint"}>{t(state === "late" ? "frame.late" : "frame.loading")}</p>
          {state === "late" && <button className="button" onClick={() => { openAnalyzer(sport, lang); onClose(); }}>{t("video.browser")}</button>}
        </div>
      )}
      <iframe ref={frame} src={url} title={t("home.newAnalysis")} allow="camera; autoplay; fullscreen" />
    </div>
  );
}
