import { useEffect, useRef, useState } from "react";
import { useT } from "../i18n/index.ts";
import { haptic } from "../lib/telegram.ts";
import { clock } from "../lib/workout.ts";

const KEY = "cdl_rest";
export const restLength = (): number => { try { const v = Number(localStorage.getItem(KEY)); return v >= 15 && v <= 600 ? v : 90; } catch { return 90; } };
const keep = (s: number) => { try { localStorage.setItem(KEY, String(s)); } catch { /* private mode */ } };
export type Rest = { from: number; length: number };

function beep() {
  try {
    const ctx = new AudioContext(), at = ctx.currentTime;
    for (let i = 0; i < 3; i++) { const o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.value = 880; g.gain.setValueAtTime(.3, at + i * .35); g.gain.exponentialRampToValueAtTime(.001, at + i * .35 + .25); o.connect(g); g.connect(ctx.destination); o.start(at + i * .35); o.stop(at + i * .35 + .3); }
    setTimeout(() => void ctx.close(), 2000);
  } catch { /* no sound: the bar and the vibration are enough */ }
}

/** Rest after a set: starts by itself, the length is remembered. */
export function RestBar({ rest, onChange }: { rest: Rest; onChange: (r: Rest | null) => void }) {
  const t = useT(), [, tick] = useState(0), left = rest.length - (Date.now() - rest.from) / 1000, rang = useRef(left <= 0);
  useEffect(() => { const id = setInterval(() => tick(n => n + 1), 250); return () => clearInterval(id); }, []);
  useEffect(() => { if (left <= 0 && !rang.current) { rang.current = true; if (left > -5) { beep(); haptic("success"); } } if (left > 0) rang.current = false; if (left < -30) onChange(null); });
  const set = (d: number) => { const length = Math.min(600, Math.max(15, rest.length + d)); keep(length); onChange({ ...rest, length }); };
  return (
    <div className={"rest" + (left <= 0 ? " rest--over" : "")} role="timer">
      <span className="rest__text">{left > 0 ? t("rest.on") : t("rest.over")}</span>
      {left > 0 && <b className="rest__clock">{clock(left)}</b>}
      {left > 0 && <><button className="chip" aria-label={t("train.rest") + " −15"} onClick={() => set(-15)}>−15</button><button className="chip" aria-label={t("train.rest") + " +15"} onClick={() => set(15)}>+15</button></>}
      <button className="chip" aria-label={t("rest.close")} onClick={() => onChange(null)}>×</button>
    </div>
  );
}
