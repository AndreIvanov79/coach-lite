// The only place that knows about Telegram.WebApp (adapted from coach-tg/frontend/src/lib/telegram.ts).
// In a plain browser (WEB) the same calls are answered by lib/browser.ts.

import { BOT, WEB } from "./app.ts";
import { setBack, share, takeStart, webLink } from "./browser.ts";
import { analyzerUrl, openLinkOptions, type Sport } from "../../../shared/handoff.ts";

export type TelegramUser = { id: number; first_name?: string; username?: string; language_code?: string };

type Callback<T> = (error: string | null, result?: T) => void;
export type CloudStorageApi = {
  setItem(key: string, value: string, cb?: Callback<boolean>): void;
  getItem(key: string, cb: Callback<string>): void;
  getItems(keys: string[], cb: Callback<Record<string, string>>): void;
  removeItem(key: string, cb?: Callback<boolean>): void;
  removeItems(keys: string[], cb?: Callback<boolean>): void;
  getKeys(cb: Callback<string[]>): void;
};
export type DeviceStorageApi = {
  setItem(key: string, value: string, cb?: Callback<boolean>): void;
  getItem(key: string, cb: Callback<string | null>): void;
  removeItem(key: string, cb?: Callback<boolean>): void;
};
type Button = { show(): void; hide(): void; onClick(cb: () => void): void; offClick(cb: () => void): void };

export type WebApp = {
  initData: string;
  initDataUnsafe?: { user?: TelegramUser; start_param?: string };
  platform?: string;
  version?: string;
  colorScheme?: "light" | "dark";
  isVersionAtLeast?(version: string): boolean;
  ready(): void;
  expand(): void;
  openLink(url: string, options?: { try_instant_view?: boolean; try_browser?: string }): void;
  openTelegramLink(url: string): void;
  showConfirm?(message: string, cb: (ok: boolean) => void): void;
  showAlert?(message: string, cb?: () => void): void;
  setHeaderColor?(color: string): void;
  setBackgroundColor?(color: string): void;
  enableClosingConfirmation?(): void;
  disableClosingConfirmation?(): void;
  enableVerticalSwipes?(): void;
  disableVerticalSwipes?(): void;
  onEvent?(event: string, cb: () => void): void;
  offEvent?(event: string, cb: () => void): void;
  HapticFeedback?: { impactOccurred(style: string): void; notificationOccurred?(type: string): void };
  BackButton?: Button;
  SettingsButton?: Button;
  CloudStorage?: CloudStorageApi;
  DeviceStorage?: DeviceStorageApi;
};


export function webApp(): WebApp | null {
  return typeof window === "undefined" ? null : ((window as unknown as { Telegram?: { WebApp?: WebApp } }).Telegram?.WebApp ?? null);
}

/** Opened as a Mini App: Telegram passed signed launch data. A plain browser has the script but no initData. */
export function inTelegram(app: WebApp | null = webApp()): boolean {
  return !!(app && (app.initData || app.initDataUnsafe?.user?.id));
}

/** Telegram adds its launch data after "#"; its script keeps a copy for reloads. Says nothing about a page opened from a link in a chat. */
export function launchedByTelegram(): boolean {
  if (webApp() || /[#&]tgWebApp/.test(location.hash)) return true;
  try { return !!sessionStorage.getItem("__telegram__initParams") && sessionStorage.getItem("__telegram__initParams") !== "{}"; } catch { return false; }
}
/** Telegram's script is asked for only inside Telegram: the browser version must open where telegram.org does not. */
export const loadTelegram = (): Promise<void> => webApp() ? Promise.resolve() : new Promise(resolve => {
  const s = document.createElement("script"); s.src = "https://telegram.org/js/telegram-web-app.js"; s.onload = s.onerror = () => resolve(); document.head.append(s);
});

export const atLeast = (version: string, app: WebApp | null = webApp()) => !!app?.isVersionAtLeast?.(version);

export function initTelegram(): void {
  const app = webApp();
  if (!app) return;
  app.ready();
  app.expand();
  try { app.setHeaderColor?.("bg_color"); app.setBackgroundColor?.("bg_color"); } catch { /* old clients */ }
}

export const tgUser = (): TelegramUser | null => webApp()?.initDataUnsafe?.user ?? null;
export const platform = (): string => webApp()?.platform ?? "unknown";

/** `startapp` of the link that opened the Mini App (also passed as ?tgWebAppStartParam=). */
export function startParam(): string | null {
  if (WEB) return takeStart();
  const fromApp = webApp()?.initDataUnsafe?.start_param;
  if (fromApp) return fromApp;
  try { return new URLSearchParams(location.search).get("tgWebAppStartParam"); } catch { return null; }
}

export function haptic(kind: "light" | "success" | "error" = "light"): void {
  if (WEB) { try { navigator.vibrate?.(kind === "error" ? [40, 60, 40] : kind === "success" ? 30 : 10); } catch { /* not allowed before a tap */ } return; }
  const h = webApp()?.HapticFeedback;
  if (!h) return;
  if (kind === "light") h.impactOccurred("light");
  else h.notificationOccurred?.(kind);
}

/** Opens a page in the phone's browser (the analyzer, documents). Must be called from a tap. */
export function openExternal(url: string, options?: { try_browser?: "chrome" }): void {
  const app = webApp();
  if (app && inTelegram(app)) app.openLink(url, options);
  else window.open(url, "_blank", "noopener");
}

/** Telegram's "send to a chat" window, or the phone's own "share": the person picks the chat and sends the message themselves. */
export async function shareToChat(text: string, url: string): Promise<"copied" | null> {
  if (WEB) return share(text, url);
  webApp()?.openTelegramLink("https://t.me/share/url?url=" + encodeURIComponent(url) + "&text=" + encodeURIComponent(text));
  return null;
}
/** Opens where it was sent from: the bot from Telegram, this page from the browser. */
export const workoutLink = (param: string) => WEB ? webLink(param) : "https://t.me/" + BOT + "?startapp=" + param;

/** During a workout a swipe or a stray tap must not close the app. */
const stay = (e: BeforeUnloadEvent) => { e.preventDefault(); };
export function guardClosing(on: boolean): void {
  if (WEB) { if (on) window.addEventListener("beforeunload", stay); else window.removeEventListener("beforeunload", stay); return; }
  const app = webApp();
  if (!app) return;
  if (atLeast("6.2")) (on ? app.enableClosingConfirmation : app.disableClosingConfirmation)?.call(app);
  if (atLeast("7.7")) (on ? app.disableVerticalSwipes : app.enableVerticalSwipes)?.call(app);
}

/** Telegram's own BackButton (history in its WebView is unreliable); in a browser, our button and the phone's gesture. */
export function backButton(onClick: (() => void) | null): () => void {
  if (WEB) { setBack(onClick); return () => setBack(null); }
  const button = webApp()?.BackButton;
  if (!button || !atLeast("6.1")) return () => {};
  if (!onClick) { button.hide(); return () => {}; }
  button.onClick(onClick); button.show();
  return () => { button.offClick(onClick); button.hide(); };
}

/** Telegram's confirm dialog: window.confirm blocks the WebView's event loop. */
export function confirmDialog(message: string): Promise<boolean> {
  const app = webApp();
  if (!app?.showConfirm || !atLeast("6.2")) return Promise.resolve(window.confirm(message));
  return new Promise(resolve => app.showConfirm!(message, resolve));
}

export function onThemeChange(cb: () => void): () => void {
  const app = webApp();
  app?.onEvent?.("themeChanged", cb);
  return () => app?.offEvent?.("themeChanged", cb);
}

/** The analyzer in the phone's browser; the summary comes back to this bot via startapp. */
export const openAnalyzer = (sport: Sport, lang: "en" | "ru" | "ro") => openExternal(analyzerUrl(sport, { ret: { bot: BOT }, lang }), openLinkOptions(platform()));
