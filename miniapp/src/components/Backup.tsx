import { useRef, useState } from "react";
import { useT, type StringKey } from "../i18n/index.ts";
import { APP, WEB } from "../lib/app.ts";
import { CopyError, copyName, exportCopy, importCopy } from "../lib/backup.ts";
import { copyText, saveFile } from "../lib/browser.ts";
import type { Store } from "../lib/cloud.ts";
import { haptic } from "../lib/telegram.ts";

/** A copy of the diary: a file in the browser, text for the clipboard in Telegram (its window cannot save files). */
export function Backup({ store, onImported }: { store: Store; onImported: () => void }) {
  const t = useT(), input = useRef<HTMLInputElement>(null), app = APP ?? "general";
  const [said, setSaid] = useState<{ text: string; bad?: boolean } | null>(null), [open, setOpen] = useState(false), [busy, setBusy] = useState(false), [text, setText] = useState("");
  const work = async (job: () => Promise<string | null>) => {
    setBusy(true); setSaid(null);
    try { const s = await job(); if (s) { haptic("success"); setSaid({ text: s }); } }
    catch (e) { haptic("error"); setSaid({ bad: true, text: e instanceof CopyError ? t(("backup." + e.code) as StringKey) : t("backup.failed") }); }
    setBusy(false);
  };
  const save = () => work(async () => {
    const copy = await exportCopy(store, app);
    if (WEB) { await saveFile(copyName(app), copy); return null; }
    await copyText(copy); return t("backup.copied");
  });
  const bring = (from: () => Promise<string>) => work(async () => {
    const n = await importCopy(store, app, await from()); setText(""); setOpen(false); onImported();
    return n.lines + n.analyses + n.workouts ? t("backup.added", { lines: n.lines, analyses: n.analyses }) : t("backup.nothing");
  });
  return (
    <section className="group">
      <h3>{t("backup.title")}</h3>
      <p className="hint">{t("backup.text")}</p>
      <button className="button button--soft" disabled={busy} onClick={() => void save()}>{t("backup.save")}</button>
      <button className="button button--soft" disabled={busy} aria-expanded={open} onClick={() => setOpen(x => !x)}>{t("backup.bring")}</button>
      {open && <div className="card">
        <p className="hint">{t("backup.bringText")}</p>
        <button className="button button--soft" disabled={busy} onClick={() => input.current?.click()}>{t("backup.file")}</button>
        <input ref={input} type="file" accept=".json,application/json,text/plain" hidden onChange={e => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void bring(() => f.text()); }} />
        <textarea className="input" rows={3} value={text} placeholder={t("backup.paste")} aria-label={t("backup.paste")} onChange={e => setText(e.target.value)} />
        <button className="button" disabled={busy || !text.trim()} onClick={() => void bring(async () => text)}>{t("backup.add")}</button>
      </div>}
      {said && <p className={said.bad ? "error" : "hint"} role="status">{said.text}</p>}
    </section>
  );
}
