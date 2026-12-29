import { useEffect, useState } from "react";
import { LANGUAGES, LANGUAGE_NAMES, useLanguage, useT } from "../i18n/index.ts";
import { Backup } from "../components/Backup.tsx";
import { InstallCard } from "../components/InstallCard.tsx";
import { LIMITS, type Store, type StoreState } from "../lib/cloud.ts";
import { GOALS, type Mode, type Profile } from "../lib/profile.ts";
import { BOT, SPORT, WEB } from "../lib/app.ts";
import { isKept } from "../lib/browser.ts";
import { openExternal } from "../lib/telegram.ts";
import { VERSION } from "../version.ts";
import { documentUrl } from "./Consent.tsx";

export function Settings({ store, profile, sync, onChange, onImported }: { store: Store; profile: Profile; sync: StoreState; onChange: (p: Profile) => void; onImported: () => void }) {
  const t = useT(), lang = useLanguage();
  const [keys, setKeys] = useState<number | null>(null), [kept, setKept] = useState<boolean | null>(null);
  useEffect(() => { if (WEB) void isKept().then(setKept); }, []);
  useEffect(() => { store.keys().then(k => setKeys(k.length), () => setKeys(null)); }, [store, sync.pending]);
  const accepted = profile.accepted ? new Date(profile.accepted.at).toLocaleDateString(lang, { day: "numeric", month: "long", year: "numeric" }) : null;
  return (
    <div className="screen">
      <h1>{t("settings.title")}</h1>
      <section className="group">
        <h3>{t("settings.language")}</h3>
        <div className="segmented" role="radiogroup">
          {LANGUAGES.map(l => <button key={l} role="radio" aria-checked={lang === l} className={lang === l ? "on" : ""} onClick={() => onChange({ ...profile, lang: l })}>{LANGUAGE_NAMES[l]}</button>)}
        </div>
      </section>
      <section className="group">
        <h3>{t("settings.mode")}</h3>
        <div className="segmented" role="radiogroup">
          {(["self", "coach"] as Mode[]).map(m => <button key={m} role="radio" aria-checked={profile.mode === m} className={profile.mode === m ? "on" : ""} onClick={() => onChange({ ...profile, mode: m })}>{t(m === "self" ? "mode.self" : "mode.coach")}</button>)}
        </div>
      </section>
      {SPORT === "fitness" && <section className="group">
        <h3>{t("goal.ask")}</h3>
        <div className="segmented" role="radiogroup">
          {GOALS.map(g => <button key={g} role="radio" aria-checked={profile.goal === g} className={profile.goal === g ? "on" : ""} onClick={() => onChange({ ...profile, goal: g })}>{t(`goal.${g}`)}</button>)}
        </div>
      </section>}
      <Backup store={store} onImported={onImported} />
      <InstallCard always />
      <section className="group">
        <h3>{t("settings.documents")}</h3>
        <div className="list">
          <button className="row" onClick={() => openExternal(documentUrl("terms", lang))}><span className="row__title">{t("consent.terms")}</span><span className="row__chevron">↗</span></button>
          <button className="row" onClick={() => openExternal(documentUrl("privacy", lang))}><span className="row__title">{t("consent.privacy")}</span><span className="row__chevron">↗</span></button>
          {WEB && <button className="row" onClick={() => openExternal("https://t.me/" + BOT + "?startapp")}><span className="row__title">{t("outside.open")}</span><span className="row__chevron">↗</span></button>}
        </div>
        {accepted && <p className="hint">{t("settings.accepted", { date: accepted })}</p>}
      </section>
      <section className="group">
        <p className="hint">{sync.pending && (!WEB || sync.error) ? t("settings.pending", { n: sync.pending }) : t("settings.synced")}</p>
        {WEB ? kept !== null && <p className="hint">{t(kept ? "settings.kept" : "settings.notKept")}</p> : keys !== null && <p className="hint">{t("settings.storage", { keys, max: LIMITS.keys })}</p>}
        <p className="hint">{t("settings.about", { version: VERSION })}</p>
      </section>
    </div>
  );
}
