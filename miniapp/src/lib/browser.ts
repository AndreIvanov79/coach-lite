// What Telegram gives a Mini App and a plain browser does not: "Back" with the phone's own gesture, sending a link,
// a storage the browser does not clean up, installing on the home screen, opening without a network.
import { ROOT, WEB } from "./app.ts";

// ---- Back: one extra step in the browser's history while there is somewhere to go back to ----
type Handler = () => void;
let handler: Handler | null = null, armed = false, dropping = false, planned = false;
const watchers = new Set<() => void>();
function settle() {
  planned = false;
  if (dropping) return; // popstate will call again
  if (handler && !armed) { history.pushState({ back: 1 }, ""); armed = true; }
  else if (!handler && armed) { armed = false; dropping = true; history.back(); }
}
const plan = () => { if (!planned) { planned = true; setTimeout(settle, 0); } };
export function setBack(next: Handler | null): void { handler = next; for (const w of watchers) w(); plan(); }
export const hasBack = (): boolean => WEB && !!handler;
export const watchBack = (cb: () => void): (() => void) => { watchers.add(cb); return () => watchers.delete(cb); };
/** The button on the screen; the phone's gesture ends in the same place. */
export const goBack = (): void => handler?.();
export function listenBack(): void {
  // After a reload the extra step may still be there.
  armed = (history.state as { back?: number } | null)?.back === 1;
  window.addEventListener("popstate", () => {
    // Not "back" but a link to a workout tapped on this very page: it is about to load again.
    if (location.hash.startsWith("#start=")) { handler = null; armed = false; dropping = true; return; }
    if (dropping) { dropping = false; plan(); return; }
    if ((history.state as { back?: number } | null)?.back === 1) { armed = true; plan(); return; } // "forward"
    armed = false; handler?.(); plan();
  });
}

// ---- a link to a workout: opens this same page; after "#" nothing goes to the server ----
export const webLink = (param: string): string => location.origin + location.pathname + "#start=" + param;
export function takeStart(): string | null {
  const value = new URLSearchParams(location.hash.slice(1)).get("start");
  if (value) history.replaceState(history.state, "", location.pathname + location.search);
  return value;
}
/** The phone's own "share" window; where there is none, the text goes to the clipboard. */
export async function share(text: string, url: string): Promise<"copied" | null> {
  if (navigator.share) try { await navigator.share({ text, url }); return null; } catch (e) { if ((e as Error).name === "AbortError") return null; }
  await copyText(text + "\n" + url); return "copied";
}
/** Some web views refuse the clipboard interface but still obey the old command. */
export async function copyText(text: string): Promise<void> {
  try { await navigator.clipboard.writeText(text); return; } catch { /* below */ }
  const x = document.createElement("textarea"); x.value = text; x.style.cssText = "position:fixed;opacity:0"; document.body.append(x); x.select();
  const ok = document.execCommand("copy"); x.remove(); if (!ok) throw new Error("the clipboard is closed");
}
/** To "Files", a messenger, a cloud drive on a phone; to Downloads on a computer. */
export async function saveFile(name: string, text: string): Promise<void> {
  const file = new File([text], name, { type: "application/json" });
  if (matchMedia("(pointer: coarse)").matches && navigator.canShare?.({ files: [file] })) try { await navigator.share({ files: [file] }); return; } catch (e) { if ((e as Error).name === "AbortError") return; }
  const a = document.createElement("a"); a.href = URL.createObjectURL(file); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
}

// ---- the diary must outlive the browser's cleaning ----
export const askToKeep = async (): Promise<boolean> => { try { return await navigator.storage.persist(); } catch { return false; } };
export const isKept = async (): Promise<boolean> => { try { return await navigator.storage.persisted(); } catch { return false; } };

// ---- the icon on the home screen ----
type Prompt = Event & { prompt(): Promise<unknown>; userChoice?: Promise<{ outcome: string }> };
let prompt: Prompt | null = null;
const installers = new Set<() => void>(), told = () => { for (const w of installers) w(); };
export const installed = (): boolean => matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
export const isApple = (): boolean => /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
/** "button": the browser can do it from our button; "apple": only through Safari's menu; null: nothing to offer. */
export const installWay = (): "button" | "apple" | null => !WEB || installed() ? null : prompt ? "button" : isApple() ? "apple" : null;
export const watchInstall = (cb: () => void): (() => void) => { installers.add(cb); return () => installers.delete(cb); };
export async function install(): Promise<void> { const p = prompt; if (!p) return; prompt = null; await p.prompt(); told(); }

export function startBrowser(): void {
  listenBack();
  window.addEventListener("beforeinstallprompt", e => { e.preventDefault(); prompt = e as Prompt; told(); });
  window.addEventListener("appinstalled", () => { prompt = null; told(); void askToKeep(); });
  // A link to a workout tapped while the page is open changes only the part after "#".
  window.addEventListener("hashchange", () => { if (location.hash.startsWith("#start=")) location.reload(); });
  // The page is always asked from the network first (scripts/sw.js), so a new version shows from its first opening.
  if (import.meta.env.PROD && "serviceWorker" in navigator) void navigator.serviceWorker.register(ROOT + "sw.js").catch(() => {});
}
