// Languages and lookup without React (also used by tests). RU is the base set; EN and RO must have the same keys.
import { APP, BOT, BOXING, WEB } from "../lib/app.ts";
import { ru, type StringKey } from "./ru.ts";
import { en } from "./en.ts";
import { ro } from "./ro.ts";

export const LANGUAGES = ["en", "ru", "ro"] as const;
export type Language = (typeof LANGUAGES)[number];
export const BUNDLES: Record<Language, Record<StringKey, string>> = { ru, en, ro };
export const FALLBACK: Language = "en";
export type { StringKey };
/** Each in its own language, so it is found whatever the current one is. */
export const LANGUAGE_NAMES: Record<Language, string> = { en: "English", ru: "Русский", ro: "Română" };

/** The app starts in English for everyone; the language is chosen on the first screen and in Settings. */
export const DEFAULT: Language = "en";

/** Telegram sends codes like "ru-RU"; old Romanian clients may send "mo". */
export function resolveLanguage(...candidates: (string | null | undefined)[]): Language {
  for (const c of candidates) {
    if (!c) continue;
    let code = c.trim().toLowerCase().replace("_", "-").split("-")[0];
    if (code === "mo") code = "ro";
    if ((LANGUAGES as readonly string[]).includes(code)) return code as Language;
  }
  return FALLBACK;
}

const own = (lang: Language, key: string) => BUNDLES[lang][key as StringKey] as string | undefined;
/** {app} and {bot} are this Mini App's; a sport without combinations has its own wording of some lines, "<key>.plain"; so has the browser version, "<key>.web". */
export function translate(lang: Language, key: StringKey, params?: Record<string, string | number>): string {
  const raw = (WEB && own(lang, key + ".web")) || (!BOXING && own(lang, key + ".plain")) || BUNDLES[lang][key] || BUNDLES.en[key] || key;
  const all: Record<string, string | number> = { app: own(lang, "app.name" + (APP ? "." + APP : ""))!, bot: BOT, ...params };
  return raw.replace(/\{(\w+)\}/g, (m, name: string) => (name in all ? String(all[name]) : m));
}
