import { useEffect, useRef, useState } from "react";
import { useLanguage, useT, type StringKey, type Translate } from "../i18n/index.ts";
import type { Store } from "../lib/cloud.ts";
import { Player, word, type Style } from "../lib/player.ts";
import { APP, BOXING, SPORT } from "../lib/app.ts";
import { ShareButton } from "../components/ShareButton.tsx";
import { backButton, confirmDialog, guardClosing, haptic } from "../lib/telegram.ts";
import { removeWorkout, saveWorkout, week, type Saved, type Session } from "../lib/trainlog.ts";
import { INTERVAL, INTERVALS, LIMIT, PUSH, TIRE, TIRES, TIRE_DEFAULT, TIRE_KEYS, TIRE_MAX, tireAt, MOVE_KEYS, PACES, PROGRAMS, clock, encodeWorkout, interval, levelOf, program, totalSeconds, type Move, type ProgramId, type Tire, type Workout } from "../lib/workout.ts";
import { dictate, recognition } from "../lib/dictate.ts";
import { canEmbed } from "../lib/embed.ts";
import { FILM_MAX, Filmer, canFilm, keepFacing, readFacing, type Facing, type Film } from "../lib/film.ts";
import type { Summary } from "../../../shared/summary.ts";
import { SummaryView } from "../components/SummaryView.tsx";
import { VideoButtons } from "../components/VideoButtons.tsx";
import { Drills } from "./Find.tsx";

const moveName = (m: Move, t: Translate, southpaw: boolean) => t(("move." + word(m, "names", southpaw)) as StringKey);
const comboText = (combo: string, t: Translate, style: Style, southpaw: boolean) =>
  [...combo].map(m => style === "numbers" && m >= "1" && m <= "6" ? m : moveName(m as Move, t, southpaw)).join(" – ");
const plan = (w: Workout, t: Translate) => t("train.plan", { r: w.rounds, w: clock(w.work), p: clock(w.rest), m: Math.round(totalSeconds(w) / 60) });

// How the person hears calls: a habit of this device, not worth a key in the cloud.
const PREF = "cdl_calls";
type Pref = { style: Style; southpaw: boolean };
function readPref(): Pref { try { const o = JSON.parse(localStorage.getItem(PREF) ?? "{}"); return { style: o.style === "numbers" ? "numbers" : "names", southpaw: o.southpaw === true }; } catch { return { style: "names", southpaw: false }; } }
function writePref(p: Pref) { try { localStorage.setItem(PREF, JSON.stringify(p)); } catch { /* private mode */ } }

/** Programs, the person's own workouts and a new one. */
export function Train({ saved, sessions, onFind, onPick }: { onFind: () => void; saved: Saved[]; sessions: Session[]; onPick: (w: Workout, title: string | null, e: string) => void }) {
  const t = useT(), now = week(sessions);
  const row = (key: string, title: string, w: Workout, level: string | null = null, e = "own") => (
    <button key={key} className="row" onClick={() => onPick(w, title, e)}>
      <span className="item__body"><span className="row__title">{title}</span><span className="hint item__meta">{level ? t(("level." + level) as StringKey) + " · " : ""}{plan(w, t)}</span></span>
      <span className="row__chevron" aria-hidden="true">›</span>
    </button>
  );
  return (
    <div className="screen">
      <h1>{t("train.title")}</h1>
      {now.count > 0 && <p className="hint">{t("train.week", { n: now.count, m: now.minutes })}</p>}
      {BOXING && <button className="mode-card train-card" onClick={onFind}>
        <span className="mode-card__icon" aria-hidden="true">🎯</span>
        <span className="mode-card__text"><span className="mode-card__title">{t("find.title")}</span><span className="hint">{t("find.hint")}</span></span>
      </button>}
      {saved.length > 0 && <section className="group"><h3>{t("train.mine")}</h3><div className="list">{saved.map(s => row("s" + s.name, s.name, s.w))}</div></section>}
      <section className="group"><h3>{t("train.programs")}</h3>
        <div className="list">{BOXING ? (Object.keys(PROGRAMS) as ProgramId[]).map(id => row(id, t(("program." + id) as StringKey), program(id), levelOf(id), id))
          : Object.entries(INTERVALS[APP as "gym" | "rg"]).map(([id, v]) => row(id, t(("interval." + id) as StringKey), interval(v), null, "int_" + id))}</div>
      </section>
      <div className="spacer" />
      <button className="button button--wide sticky" onClick={() => onPick(BOXING ? program("timer") : interval([8, 40, 20]), null, "own")}>{t("train.new")}</button>
    </div>
  );
}

function Stepper({ label, value, text, onChange, step, range }: { label: string; value: number; text: string; onChange: (v: number) => void; step: number; range: readonly [number, number] }) {
  return (
    <div className="row stepper">
      <span className="row__title">{label}</span>
      <button className="stepper__button" aria-label={label + " −"} disabled={value <= range[0]} onClick={() => onChange(Math.max(range[0], value - step))}>−</button>
      <span className="stepper__value">{text}</span>
      <button className="stepper__button" aria-label={label + " +"} disabled={value >= range[1]} onClick={() => onChange(Math.min(range[1], value + step))}>+</button>
    </div>
  );
}

/** Say or type the whole workout. On phones the keyboard's own microphone writes the text; Telegram Web can listen itself. */
function Dictation({ southpaw, onApply }: { southpaw: boolean; onApply: (d: ReturnType<typeof dictate>) => void }) {
  const t = useT(), lang = useLanguage();
  const [text, setText] = useState(""), [note, setNote] = useState<string | null>(null), [listening, setListening] = useState(false), [can, setCan] = useState(() => !!recognition("en"));
  const session = useRef<ReturnType<typeof recognition>>(null);
  useEffect(() => () => { const r = session.current; if (r) { r.onend = r.onresult = r.onerror = null; r.stop(); } }, []);
  const listen = () => {
    if (listening) { session.current?.stop(); return; }
    const r = recognition(lang), before = text; if (!r) { setCan(false); return; }
    session.current = r; setNote(null);
    r.onresult = e => setText([before, ...Array.from(e.results, x => x[0].transcript.trim())].filter(Boolean).join(". "));
    r.onerror = e => { if (e.error !== "no-speech" && e.error !== "aborted") { setCan(false); setNote(t("say.noMic")); } };
    r.onend = () => { setListening(false); session.current = null; };
    try { r.start(); setListening(true); haptic(); } catch { setCan(false); }
  };
  const apply = () => {
    session.current?.stop();
    const d = dictate(text, southpaw), settings = ["rounds", "work", "rest", "pace"].some(k => k in d);
    if (!d.combos.length && !settings) { setNote(t("say.nothing")); haptic("error"); return; }
    onApply(d); setText(""); haptic("success");
    setNote([d.combos.length ? t("say.added", { n: d.combos.length }) : t("say.settings"), d.unknown.length ? t("say.unknown", { words: d.unknown.slice(0, 6).join(", ") }) : ""].filter(Boolean).join(" "));
  };
  return (
    <section className="group">
      <h3>{t("say.title")}</h3>
      <textarea className="input" rows={3} value={text} placeholder={t("say.example")} aria-label={t("say.title")} onChange={e => { setText(e.target.value); setNote(null); }} />
      <div className="save">
        {can && <button className={"chip" + (listening ? " chip--live" : "")} aria-pressed={listening} onClick={listen}>{t(listening ? "say.stop" : "say.listen")}</button>}
        <button className="chip chip--on say__apply" disabled={!text.trim()} onClick={apply}>{t("say.apply")}</button>
      </div>
      <p className="hint" role="status">{note ?? t(can ? "say.hintListen" : "say.hint")}</p>
    </section>
  );
}

/** One workout: change anything, start it, save it, send it to a student or a friend. */
type FilmPref = "off" | "first" | "last";
const FILM = "cdl_film";
const readFilm = (): FilmPref => { try { const v = localStorage.getItem(FILM); return v === "first" || v === "last" ? v : "off"; } catch { return "off"; } };
export function WorkoutSetup({ store, initial, title, note, last, fromLink, saved, coach, onSaved, onStart, onHome }: { /** The same workout last time, as text. */ last?: string | null;
  store: Store; initial: Workout | null; title: string | null; note?: string; fromLink: boolean; saved: Saved[]; coach: boolean;
  onSaved: (s: Saved[]) => void; onStart: (w: Workout, style: Style, southpaw: boolean, film: number | null) => void; onHome: () => void;
}) {
  const t = useT();
  const [w, setW] = useState<Workout>(initial ?? program("timer"));
  const [draft, setDraft] = useState("");
  const [pref, setPref] = useState<Pref>(readPref);
  const [name, setName] = useState(title && saved.some(s => s.name === title) ? title : "");
  const [stored, setStored] = useState(false);
  const [film, setFilm] = useState<FilmPref>(readFilm), [facing, setFacing] = useState<Facing>(readFacing), filming = !coach && canEmbed() && canFilm();
  const change = (part: Partial<Workout>) => { setW(old => ({ ...old, ...part })); setStored(false); };
  const choose = (p: Pref) => { setPref(p); writePref(p); };
  if (!initial) return (
    <div className="screen">
      <h1>{t("train.title")}</h1>
      <div className="card"><p className="error">{t("train.badLink")}</p></div>
      <button className="button button--wide" onClick={onHome}>{t("train.home")}</button>
    </div>
  );
  const add = () => { if (draft && !w.combos.includes(draft)) change({ combos: [...w.combos, draft] }); setDraft(""); };
  // A combination that is typed but not added yet still counts.
  const ready = (): Workout => draft && !w.combos.includes(draft) && w.combos.length < LIMIT.combos ? { ...w, combos: [...w.combos, draft] } : w;
  const own = saved.some(s => s.name === name.trim()), range = BOXING ? LIMIT : INTERVAL;
  return (
    <div className="screen">
      <h1>{fromLink ? t("train.fromLink") : title ?? t("train.new")}</h1>
      <p className="hint">{plan(w, t)}</p>
      {note && <div className="card"><p>{note}</p></div>}
      {last && <div className="card"><span className="hint">{t("train.last")}</span><p>{last}</p></div>}
      {filming && <section className="group"><h3>{t("film.title")}</h3>
        <div className="segmented" role="radiogroup" aria-label={t("film.title")}>{(["off", "first", "last"] as const).map(f => <button key={f} role="radio" aria-checked={film === f} className={film === f ? "on" : ""} onClick={() => { setFilm(f); try { localStorage.setItem(FILM, f); } catch { /* private mode */ } }}>{t(("film." + f) as StringKey)}</button>)}</div>
        {film !== "off" && <div className="segmented" role="radiogroup" aria-label={t("film.camera")}>{(["user", "environment"] as const).map(f => <button key={f} role="radio" aria-checked={facing === f} className={facing === f ? "on" : ""} onClick={() => setFacing(keepFacing(f))}>{t(f === "user" ? "film.user" : "film.environment")}</button>)}</div>}
        <p className="hint">{t(film === "off" ? "film.hintOff" : "film.hint")}</p></section>}
      {BOXING && <Dictation southpaw={pref.southpaw} onApply={d => {
        const { combos, unknown: _, ...settings } = d;
        change({ ...settings, combos: [...new Set([...w.combos, ...combos])].slice(0, LIMIT.combos) });
      }} />}
      <div className="list">
        <Stepper label={t("train.rounds")} value={w.rounds} text={String(w.rounds)} step={1} range={range.rounds} onChange={rounds => change({ rounds })} />
        <Stepper label={t("train.work")} value={w.work} text={clock(w.work)} step={BOXING || w.work >= 180 ? 30 : w.work >= 60 ? 10 : 5} range={range.work} onChange={work => change({ work })} />
        <Stepper label={t("train.rest")} value={w.rest} text={clock(w.rest)} step={BOXING || w.rest >= 60 ? 10 : 5} range={range.rest} onChange={rest => change({ rest })} />
      </div>

      {BOXING && <><section className="group">
        <h3>{t("harder.title")}</h3>
        <div className="chips">
          <button className={"chip" + (w.push ? " chip--on" : "")} aria-pressed={!!w.push} onClick={() => change({ push: w.push ? undefined : true })}>{t("harder.push")}</button>
          <button className={"chip" + (w.tire ? " chip--on" : "")} aria-pressed={!!w.tire} onClick={() => change({ tire: w.tire ? undefined : TIRE_DEFAULT })}>{t("harder.tire")}</button>
        </div>
        {w.push && <p className="hint">{t("harder.push.hint")}</p>}
        {w.tire && (
          <>
            <p className="hint">{t("harder.tire.hint", { s: TIRE, list: [...w.tire].map(k => t(("tire." + TIRES[k as Tire]) as StringKey)).join(", ") })}</p>
            <div className="chips">{TIRE_KEYS.map(k => { const on = w.tire!.includes(k); return (
              <button key={k} className={"chip chip--small" + (on ? " chip--on" : "")} aria-pressed={on} disabled={!on && w.tire!.length >= TIRE_MAX}
                onClick={() => change({ tire: (on ? w.tire!.replace(k, "") : w.tire! + k) || undefined })}>{t(("tire." + TIRES[k]) as StringKey)}</button>
            ); })}</div>
          </>
        )}
      </section>

      <section className="group">
        <h3>{t("train.combos")}</h3>
        {w.combos.length > 0 ? (
          <div className="list">
            {w.combos.map(c => (
              <div key={c} className="row combo">
                <span className="row__title">{comboText(c, t, pref.style, pref.southpaw)}</span>
                <button className="stepper__button" aria-label={t("train.removeCombo") + ": " + comboText(c, t, "names", pref.southpaw)} onClick={() => change({ combos: w.combos.filter(x => x !== c) })}>×</button>
              </div>
            ))}
          </div>
        ) : <p className="hint">{t("train.noCombos")}</p>}
        {w.combos.length < LIMIT.combos && (
          <div className="card builder">
            <p className="builder__draft" aria-live="polite">{draft ? comboText(draft, t, "names", pref.southpaw) : <span className="hint">{t("train.buildHint")}</span>}</p>
            <div className="builder__keys">
              {MOVE_KEYS.map(m => <button key={m} className="key" disabled={draft.length >= LIMIT.length} onClick={() => setDraft(d => d + m)}>{m >= "1" && m <= "6" && <b>{m}</b>}<span>{moveName(m, t, pref.southpaw)}</span></button>)}
            </div>
            <div className="builder__actions">
              <button className="chip" disabled={!draft} onClick={() => setDraft(d => d.slice(0, -1))}>{t("train.undo")}</button>
              <button className="chip chip--on" disabled={!draft} onClick={add}>{t("train.addCombo")}</button>
            </div>
          </div>
        )}
      </section>

      {(w.combos.length > 0 || draft) && (
        <section className="group">
          <h3>{t("train.calls")}</h3>
          <div className="segmented" role="radiogroup" aria-label={t("train.pace")}>{PACES.map(p => <button key={p} role="radio" aria-checked={w.pace === p} className={w.pace === p ? "on" : ""} onClick={() => change({ pace: p })}>{t(("pace." + p) as StringKey)}</button>)}</div>
          {w.combos.length > 1 && w.rounds > 1 && (
            <>
              <div className="segmented" role="radiogroup">{[true, false].map(g => <button key={String(g)} role="radio" aria-checked={!!w.grow === g} className={!!w.grow === g ? "on" : ""} onClick={() => change({ grow: g || undefined })}>{t(g ? "order.grow" : "order.mix")}</button>)}</div>
              <p className="hint">{t(w.grow ? "order.growHint" : "order.mixHint")}</p>
            </>
          )}
          <div className="segmented" role="radiogroup">{(["names", "numbers"] as Style[]).map(s => <button key={s} role="radio" aria-checked={pref.style === s} className={pref.style === s ? "on" : ""} onClick={() => choose({ ...pref, style: s })}>{t(("calls." + s) as StringKey)}</button>)}</div>
          <div className="segmented" role="radiogroup">{[false, true].map(s => <button key={String(s)} role="radio" aria-checked={pref.southpaw === s} className={pref.southpaw === s ? "on" : ""} onClick={() => choose({ ...pref, southpaw: s })}>{t(s ? "stance.southpaw" : "stance.orthodox")}</button>)}</div>
        </section>
      )}</>}

      <section className="group">
        <h3>{t(coach ? "train.sendStudent" : "train.sendFriend")}</h3>
        <p className="hint">{t("train.sendHint")}</p>
        <ShareButton label={t("train.send")} make={() => ({ text: t(coach ? "train.textStudent" : "train.textFriend", { plan: plan(ready(), t) }), param: encodeWorkout(ready()) })} />
      </section>

      <section className="group">
        <h3>{t("train.save")}</h3>
        <div className="save">
          <input className="input" value={name} maxLength={40} placeholder={t("train.name")} aria-label={t("train.name")} onChange={e => { setName(e.target.value); setStored(false); }} />
          <button className="chip chip--on" disabled={!name.trim() || stored} onClick={() => { const next = ready(); setW(next); setDraft(""); void saveWorkout(store, { name: name.trim(), w: next }).then(s => { onSaved(s); setStored(true); haptic("success"); }); }}>{t(stored ? "train.saved" : "train.saveButton")}</button>
        </div>
        {own && <button className="button--ghost-danger" onClick={() => void confirmDialog(t("train.deleteConfirm", { name: name.trim() })).then(ok => { if (ok) return removeWorkout(store, name.trim()).then(s => { onSaved(s); setName(""); setStored(false); }); })}>{t("train.delete")}</button>}
      </section>
      <div className="spacer" />
      <button className="button button--wide sticky" onClick={() => { const x = ready(); onStart(x, pref.style, pref.southpaw, !filming || film === "off" ? null : film === "first" ? 1 : x.rounds); }}>{t("train.start")}</button>
    </div>
  );
}

type WakeLock = { release(): Promise<void> };
/** Keeps the screen on where the phone allows it; false when it does not. */
function useScreenOn(): boolean {
  const [on, setOn] = useState(true);
  useEffect(() => {
    let lock: WakeLock | null = null, over = false;
    const api = (navigator as unknown as { wakeLock?: { request(kind: "screen"): Promise<WakeLock> } }).wakeLock;
    const ask = async () => {
      if (document.visibilityState !== "visible") return;
      try { if (!api) throw new Error("no wake lock"); const l = await api.request("screen"); if (over) void l.release(); else { lock = l; setOn(true); } } catch { if (!over) setOn(false); }
    };
    void ask(); document.addEventListener("visibilitychange", ask);
    return () => { over = true; document.removeEventListener("visibilitychange", ask); void lock?.release().catch(() => {}); };
  }, []);
  return on;
}

export function Run({ workout, style, southpaw, film, onFinish }: { workout: Workout; style: Style; southpaw: boolean; /** The round to film. */ film: number | null; onFinish: (at: number, film: Film | null) => void }) {
  const t = useT(), lang = useLanguage(), screenOn = useScreenOn();
  const filmer = useRef<Filmer | null>(null), view = useRef<HTMLVideoElement>(null), [facing, setFacing] = useState<Facing>(readFacing), [cam, setCam] = useState<"off" | "on" | "fail">("off");
  const player = useRef<Player | null>(null), finished = useRef(false), done = useRef(onFinish), asked = useRef<() => void>(() => {});
  done.current = onFinish;
  const [, tick] = useState(0);
  const [paused, setPaused] = useState(false);
  useEffect(() => {
    const p = new Player(workout, lang, style, southpaw); player.current = p; finished.current = false;
    const work = p.phases.find(x => x.kind === "work" && x.round === film), until = work ? Math.min(work.end, work.start + FILM_MAX) : 0;
    const f = work ? filmer.current = new Filmer() : null;
    let last = "";
    const timer = setInterval(() => {
      if (f && work) { if (!f.film && p.time >= until) void f.stop(); else if (p.time >= work.start && p.time < until) f.start(); }
      const now = p.phase(), key = now ? now.kind + now.round : "end";
      if (key !== last) { if (last) haptic("success"); last = key; }
      if (p.time >= p.end + 3 && !finished.current) { finished.current = true; end(p.end); }
      tick(n => n + 1);
    }, 100);
    guardClosing(true);
    return () => { clearInterval(timer); f?.close(); filmer.current = null; p.close(); player.current = null; guardClosing(false); };
  }, []); // one workout per mount
  const end = (at: number) => { const f = filmer.current; if (!f) { done.current(at, null); return; } void f.stop().then(x => done.current(at, x)); };
  useEffect(() => { const f = filmer.current; if (!f) return; let over = false; f.open(facing).then(s => { if (over) { s.getTracks().forEach(x => x.stop()); return; } setCam("on"); if (view.current) { view.current.srcObject = s; void view.current.play().catch(() => {}); } }).catch(() => { if (!over) setCam("fail"); }); return () => { over = true; }; }, [facing]);
  const pause = (value: boolean) => { const p = player.current; if (!p) return; setPaused(value); filmer.current?.hold(value); void (value ? p.pause() : p.resume()); };
  asked.current = () => {
    const p = player.current; if (!p || finished.current) return;
    if (p.time >= p.end) { finished.current = true; end(p.end); return; }
    pause(true);
    void confirmDialog(t("run.stopConfirm")).then(ok => { if (ok && !finished.current) { finished.current = true; end(p.time); } });
  };
  useEffect(() => backButton(() => asked.current()), []);

  const p = player.current, time = p?.time ?? 0, phase = p ? p.phase(time) : null;
  const call = phase?.kind === "work" ? p!.calls.find(c => time >= c.at - .05 && time < c.until + .6) : undefined;
  // A call or a lock screen can stop the sound (and the clock) without our button.
  const held = paused || (!!p && !p.running && time > 0);
  return (
    <div className={"run run--" + (phase?.kind ?? "over")}>
      <p className="run__round">{t("run.round", { n: phase?.round ?? workout.rounds, of: workout.rounds })}</p>
      <p className="run__phase">{t(held ? "run.paused" : ("run." + (phase?.kind === "rest" ? "rest" : phase?.kind === "tire" ? "tire" : phase?.kind === "work" ? (workout.push && workout.work >= 2 * PUSH && phase.end - time <= PUSH ? "push" : "work") : phase ? "prepare" : "over")) as StringKey)}</p>
      <p className="run__clock" role="timer">{clock(phase ? phase.end - time : 0)}</p>
      <p className="run__combo">{phase?.kind === "tire" ? t(("tire." + tireAt(workout, time - phase.start)) as StringKey) : call ? comboText(call.combo, t, style, southpaw) : " "}</p>
      {film !== null && cam !== "fail" && !filmer.current?.film && <div className={"camera" + (phase?.kind === "prepare" ? " camera--big" : "")}><video ref={view} muted playsInline className={facing === "user" ? "mirror" : ""} />{filmer.current?.recording ? <span className="camera__rec">{t("film.rec")}</span> : phase?.kind === "prepare" ? <button className="camera__flip" onClick={() => setFacing(keepFacing(facing === "user" ? "environment" : "user"))}>{t("film.flip")}</button> : null}</div>}
      {film !== null && cam === "on" && phase?.kind === "prepare" && <p className="hint">{t("film.stand")}</p>}
      {cam === "fail" && <p className="hint">{t("film.fail")}</p>}
      {filmer.current?.film && <p className="hint">{t("film.ready")}</p>}
      {p?.silent && <p className="hint">{t("run.noVoice")}</p>}
      {!screenOn && <p className="hint">{t("run.screen")}</p>}
      <div className="run__actions">
        <button className="button" onClick={() => pause(!held)}>{t(held ? "run.resume" : "run.pause")}</button>
        <button className="button button--soft" onClick={() => asked.current()}>{t("run.stop")}</button>
      </div>
    </div>
  );
}

export function Done({ workout, rounds, seconds, film, summary, before, videoOpen, onFilm, onFile, onVideo, onDrill, onHome }: { workout: Workout; rounds: number; seconds: number; film: Film | null; summary: Summary | null; before: Summary | null; videoOpen: boolean;
  onFilm: () => void; onFile: (f: File) => void; onVideo: () => void; onDrill: (w: Workout, title: string, note: string, e: string) => void; onHome: () => void }) {
  const t = useT();
  const all = rounds >= workout.rounds;
  return (
    <div className="screen">
      <h1>{t(all ? "done.all" : "done.part")}</h1>
      <div className="card"><p className="summary__count">{t("done.rounds", { n: rounds, of: workout.rounds })}</p><p className="hint">{t("done.time", { t: clock(seconds) })}</p></div>
      {summary ? <><SummaryView summary={summary} before={before} />{videoOpen && <button className="button button--soft" onClick={onVideo}>{t("set.video")}</button>}<Drills summary={summary} onDrill={onDrill} /></>
        : <section className="group">
          {film ? <><button className="button" onClick={onFilm}>{t("done.film")}</button><p className="hint">{t("done.filmHint")}</p></>
            : <><VideoButtons sport={SPORT ?? "boxing"} film={false} onCamera={() => {}} onFile={onFile} /><p className="hint">{t("done.analyzeHint")}</p></>}
        </section>}
      <section className="group">
        <ShareButton label={t("done.share")} make={() => ({ text: t("done.text", { n: rounds, of: workout.rounds, t: clock(seconds) }), param: encodeWorkout(workout) })} />
        <p className="hint">{t("done.shareHint")}</p>
      </section>
      <div className="spacer" />
      <button className="button button--wide sticky" onClick={onHome}>{t("received.done")}</button>
    </div>
  );
}
