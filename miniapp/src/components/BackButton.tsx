import { useSyncExternalStore } from "react";
import { useT } from "../i18n/index.ts";
import { goBack, hasBack, watchBack } from "../lib/browser.ts";

/** "Back" of the browser version; inside Telegram its own button does this and nothing is drawn. */
export function BackButton({ words = false }: { words?: boolean }) {
  const t = useT(), on = useSyncExternalStore(watchBack, hasBack);
  if (!on) return null;
  return <button className={"icon-button back" + (words ? " back--words" : "")} onClick={goBack} aria-label={t("app.back")}>
    <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" d="M15 5l-7 7 7 7" /></svg>{words && t("app.back")}
  </button>;
}
