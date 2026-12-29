// One build, four Mini Apps: the general one at / and one per sport at /boxing/, /gym/, /rg/ (vite.config.ts writes the
// folders). The page says which one it is; everything that differs between them is decided from here.
import bots from "../../../shared/bots.json" with { type: "json" };
import type { Sport } from "../../../shared/handoff.ts";

export const APPS = { boxing: { sport: "boxing", icon: "🥊" }, gym: { sport: "fitness", icon: "🏋️" }, rg: { sport: "rg", icon: "🤸" } } as const satisfies Record<string, { sport: Sport; icon: string }>;
export type AppId = keyof typeof APPS;
const page = typeof document === "undefined" ? null : document.documentElement.dataset;
export const APP: AppId | null = page?.app && page.app in APPS ? page.app as AppId : null;
export const SPORT: Sport | null = APP && APPS[APP].sport;
/** Spoken combinations, dictation and the boxing programs; elsewhere a plain interval timer. */
export const BOXING = APP === null || APP === "boxing";
/** The same pages opened in a plain browser: the diary lives in this browser, and "Back", colours and sharing are our own. */
export let WEB = false;
export function setWeb(on: boolean): void { WEB = on; if (page) { if (on) page.web = "1"; else delete page.web; } }
/** Files of the build (voices, documents) seen from this page. */
export const ROOT = page?.root ?? "./";
/** Until a sport has a bot of its own, its links lead to the general one, never to a name somebody else may own. */
export const BOT: string = (APP && bots[APP]) || bots.general;
