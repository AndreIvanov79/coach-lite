// The composing agent in Telegram Serverless. It answers only when the Mini App itself is served by Telegram (*.tgcloud.ai);
// elsewhere, and whenever it fails, the workout is chosen on the phone by the same rules (coach.ts).
import { check, compose, type Tweaks, type Wish } from "./coach.ts";
import { understand } from "./wish.ts";
import { validateWorkout, type Workout } from "./workout.ts";
import { webApp } from "./telegram.ts";

type Call = (name: string, input: object, cb: (err: { type?: string; parameters?: { code?: string } } | null, result?: unknown) => void) => void;
const api = () => (webApp() as unknown as { Serverless?: { call?: Call } } | null)?.Serverless;
export const hasAgent = (): boolean => typeof api()?.call === "function" && /(^|\.)tgcloud\.ai$/.test(location.hostname);

export type Found = { w: Workout; title: string; why: string; note: "limit" | "rules" | "words" | null; understood?: { wish: Wish; tweaks: Tweaks } };
export async function findWorkout(wish: Wish, text: string, lang: string, agent = hasAgent()): Promise<Found> {
  const own = (note: Found["note"]): Found => {
    const u = understand(text, wish);
    return { w: compose(u.wish, Math.random, u.tweaks), title: "", why: "", note: note ?? (text && !u.any ? "words" : null), ...(text && u.any ? { understood: { wish: u.wish, tweaks: u.tweaks } } : {}) };
  };
  if (!agent) return own(null);
  try {
    const answer = await new Promise<unknown>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("timeout")), 40000);
      api()!.call!("compose", { ...wish, text, lang }, (err, result) => { clearTimeout(timer); if (err) reject(err); else resolve(result); });
    });
    const o = answer as { by?: string; workout?: unknown; title?: unknown; why?: unknown }, w = validateWorkout(o?.workout);
    if (!w || check(w, wish).length || o.by !== "model") return own("rules");
    return { w, title: typeof o.title === "string" ? o.title.slice(0, 40) : "", why: typeof o.why === "string" ? o.why.slice(0, 300) : "", note: null };
  } catch (e) { return own((e as { parameters?: { code?: string } })?.parameters?.code === "LIMIT" ? "limit" : "rules"); }
}
