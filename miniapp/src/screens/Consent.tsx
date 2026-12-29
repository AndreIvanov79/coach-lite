import { InstallCard } from "../components/InstallCard.tsx";
import { ROOT } from "../lib/app.ts";
import { LANGUAGES, LANGUAGE_NAMES, useLanguage, useT, type Language } from "../i18n/index.ts";
import { openExternal } from "../lib/telegram.ts";

export const documentUrl = (name: "terms" | "privacy", lang: string) => new URL(ROOT + name + ".html#" + lang, location.href).href;

/** The only step before using the app (SPEC 10.4): one screen, one button. */
export function Consent({ onAccept, onLanguage }: { onAccept: () => void; onLanguage: (l: Language) => void }) {
  const t = useT(), lang = useLanguage();
  return (
    <div className="screen">
      <div className="segmented" role="radiogroup" aria-label={t("settings.language")}>
        {LANGUAGES.map(l => <button key={l} role="radio" aria-checked={lang === l} className={lang === l ? "on" : ""} onClick={() => onLanguage(l)}>{LANGUAGE_NAMES[l]}</button>)}
      </div>
      <div className="logo" aria-hidden="true">CD</div>
      <h1>{t("consent.title")}</h1>
      <div className="card prose">
        <p>{t("consent.p1")}</p>
        <p>{t("consent.p2")}</p>
        <p className="links">
          <button className="link" onClick={() => openExternal(documentUrl("terms", lang))}>{t("consent.terms")}</button>
          <button className="link" onClick={() => openExternal(documentUrl("privacy", lang))}>{t("consent.privacy")}</button>
        </p>
      </div>
      <InstallCard first />
      <div className="spacer" />
      <button className="button button--wide" onClick={onAccept}>{t("consent.accept")}</button>
    </div>
  );
}
