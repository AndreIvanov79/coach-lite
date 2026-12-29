import { useState, useSyncExternalStore } from "react";
import { useT } from "../i18n/index.ts";
import { install, installWay, watchInstall } from "../lib/browser.ts";

const CLOSED = "cdl_install_closed";
const closed = () => { try { return localStorage.getItem(CLOSED) === "1"; } catch { return false; } };
/** The icon on the home screen, only in the browser version. On an iPhone the icon has a diary of its own, so there it is offered before the start. */
export function InstallCard({ first = false, always = false }: { first?: boolean; always?: boolean }) {
  const t = useT(), way = useSyncExternalStore(watchInstall, installWay), [gone, setGone] = useState(closed);
  if (!way || (first && way !== "apple") || (!first && !always && gone)) return null;
  const close = () => { setGone(true); try { localStorage.setItem(CLOSED, "1"); } catch { /* private mode */ } };
  return (
    <div className="card install">
      <b>{t("install.title")}</b>
      <p className="hint">{t(way === "apple" ? "install.apple" : "install.text")}</p>
      {(way === "button" || (!first && !always)) && <div className="install__actions">
        {way === "button" && <button className="button" onClick={() => void install()}>{t("install.go")}</button>}
        {!first && !always && <button className="button button--soft" onClick={close}>{t("install.later")}</button>}
      </div>}
    </div>
  );
}
