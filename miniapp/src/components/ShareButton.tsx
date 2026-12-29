import { useState } from "react";
import { useT } from "../i18n/index.ts";
import { shareToChat, workoutLink } from "../lib/telegram.ts";

export function ShareButton({ label, make }: { label: string; make: () => { text: string; param: string } }) {
  const t = useT(), [said, setSaid] = useState<"copied" | "failed" | null>(null);
  const say = (x: "copied" | "failed" | null) => { setSaid(x); if (x) setTimeout(() => setSaid(null), 2500); };
  const go = () => { const { text, param } = make(); shareToChat(text, workoutLink(param)).then(say, () => say("failed")); };
  return <button className="button button--soft" onClick={go}>{said ? t(said === "copied" ? "share.copied" : "share.failed") : label}</button>;
}
