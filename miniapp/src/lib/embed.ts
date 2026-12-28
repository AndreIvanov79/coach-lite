// The analyzer inside the Mini App (SPEC 6.5): both are published on one site, so it opens in a frame of this page and talks
// by messages of the same origin. The other end is sport-coach-browser/src/handoff/embed.ts.
import { ANALYZER_BASE, type Sport } from "../../../shared/handoff.ts";
import { validateSummary, type Summary } from "../../../shared/summary.ts";

const HOME = new URL(ANALYZER_BASE);
/** Elsewhere (Telegram's own hosting) the analyzer is another site: then it opens in the browser as before. */
export const canEmbed = (at: Pick<Location, "origin" | "hostname"> = location): boolean => at.origin === HOME.origin || at.hostname === "127.0.0.1" || at.hostname === "localhost";
export function embedUrl(sport: Sport, o: { camera: boolean; exercise: string; lang: string }): string {
  return HOME.pathname + sport + "/#" + new URLSearchParams({ embed: "1", act: o.camera ? "camera" : "video", e: o.exercise, l: o.lang });
}
export type FromAnalyzer = { type: "ready" } | { type: "failed" } | { type: "busy"; busy: boolean } | { type: "result"; summary: Summary };
export function readMessage(data: unknown): FromAnalyzer | null {
  const m = data as { from?: string; type?: string; busy?: unknown; summary?: unknown } | null;
  if (m?.from !== "analyzer") return null;
  if (m.type === "ready" || m.type === "failed") return { type: m.type };
  if (m.type === "busy") return { type: "busy", busy: m.busy === true };
  const summary = m.type === "result" ? validateSummary(m.summary) : null;
  return summary && { type: "result", summary };
}
