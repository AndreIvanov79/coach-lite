import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { DEFAULT, LanguageContext, useT, type Language } from "./i18n/index.ts";
import { translate } from "./i18n/strings.ts";
import { StoreError, type Store, type StoreState } from "./lib/cloud.ts";
import { flatten, loadBatches, previous, putSelf, removeSelf, saveSelf } from "./lib/progress.ts";
import { PROFILE_KEY, accept, needsConsent, parseProfile, type Mode, type Profile } from "./lib/profile.ts";
import { OldTelegramError, openStore } from "./lib/session.ts";
import { SPORT, WEB } from "./lib/app.ts";
import { askToKeep } from "./lib/browser.ts";
import { BackButton } from "./components/BackButton.tsx";
import { backButton, confirmDialog, guardClosing, haptic, inTelegram, initTelegram, onThemeChange, startParam, webApp } from "./lib/telegram.ts";
import { decodeSummary, isSummaryParam, type Summary } from "../../shared/summary.ts";
import { SPORT_CODE, SPORT_NAME } from "../../shared/summary.ts";
import type { Sport } from "../../shared/handoff.ts";
import { entryFrom, lastEntry, loadDiary, newId, nowMinutes, putEntry, removeEntry, type Entry } from "./lib/diary.ts";
import { analyzerExercise } from "./lib/dictionary.ts";
import { entryValue } from "./lib/words.ts";
import type { Film } from "./lib/film.ts";
import { AnalyzerFrame } from "./components/AnalyzerFrame.tsx";
import { RestBar, restLength, type Rest } from "./components/RestBar.tsx";
import { Exercises } from "./screens/Exercises.tsx";
import { SetScreen } from "./screens/SetScreen.tsx";
import { Video } from "./screens/Video.tsx";
import { Consent } from "./screens/Consent.tsx";
import { Detail } from "./screens/Detail.tsx";
import { Find, foundNote } from "./screens/Find.tsx";
import { Home } from "./screens/Home.tsx";
import { ModeSelect } from "./screens/ModeSelect.tsx";
import { Outside } from "./screens/Outside.tsx";
import { Received, type SaveResult } from "./screens/Received.tsx";
import { Done, Run, Train, WorkoutSetup } from "./screens/Train.tsx";
import { addSession, loadSaved, loadSessions, type Saved, type Session } from "./lib/trainlog.ts";
import { decodeWorkout, doneBy, isWorkoutParam, type Workout } from "./lib/workout.ts";
import { Settings } from "./screens/Settings.tsx";
import { SportPick } from "./screens/SportPick.tsx";

type Boot =
  | { kind: "loading" }
  | { kind: "outside" }
  | { kind: "error"; message: string; retry: boolean }
  | { kind: "ready"; store: Store };

/** A stack of screens; "back" is Telegram's BackButton or, in a browser, our own (SPEC 9). */
type Screen =
  | { name: "consent" }
  | { name: "mode" }
  | { name: "home" }
  | { name: "sport" }
  | { name: "settings" }
  | { name: "received"; summary: Summary | null }
  | { name: "detail"; id: string }
  | { name: "train" }
  | { name: "video"; sport: Sport }
  | { name: "exercises"; s: "f" | "r"; /** Names this line instead of starting a set. */ entry?: string }
  | { name: "set"; s: "f" | "r"; e: string; entry?: string }
  | { name: "workout"; w: Workout | null; title: string | null; from: "train" | "link"; e?: string; note?: string; back?: Screen }
  | { name: "find" }
  | { name: "run"; w: Workout; style: "names" | "numbers"; southpaw: boolean; e: string; film: number | null }
  | { name: "done"; w: Workout; rounds: number; seconds: number; entry: string | null; film: Film | null };

/** One video on its way through the analyzer, and which line of the diary it belongs to. */
type Shot = { key: number; sport: Sport; camera: boolean; file: File | null; duration?: number; exercise: string; given: Partial<Entry>; entry?: string; result?: string };

export function App() {
  const [boot, setBoot] = useState<Boot>({ kind: "loading" });
  const [profile, setProfile] = useState<Profile>({ v: 1 });
  const [screen, setScreen] = useState<Screen>({ name: "home" });
  const [arrived, setArrived] = useState<Screen | null>(null);
  const [sessions, setSessions] = useState<Session[]>([]);
  const [saved, setSaved] = useState<Saved[]>([]);
  const [sync, setSync] = useState<StoreState>({ pending: 0, error: null });
  const [items, setItems] = useState<Summary[] | null>(null);
  const [diary, setDiary] = useState<Entry[]>([]);
  const [rest, setRest] = useState<Rest | null>(null);
  const [shot, setShot] = useState<Shot | null>(null);
  const [shotShown, setShotShown] = useState(false);
  const busy = useRef(false);
  const lang: Language = profile.lang ?? DEFAULT;

  const start = useCallback(async () => {
    setBoot({ kind: "loading" });
    initTelegram();
    if (!WEB && !inTelegram()) { setBoot({ kind: "outside" }); return; }
    try {
      const store = await openStore();
      const loaded = parseProfile(await store.readJSON(PROFILE_KEY));
      setProfile(loaded);
      // A summary from the analyzer arrives as startapp=r1_… (SPEC 6.4). Nothing is saved without the coach's tap.
      const param = startParam();
      // A workout from a coach or a friend arrives as startapp=w1_…; it opens as a preview too.
      const incoming: Screen | null = isSummaryParam(param) ? { name: "received", summary: await decodeSummary(param) }
        : isWorkoutParam(param) ? { name: "workout", w: decodeWorkout(param), title: null, from: "link" } : null;
      const setupDone = !needsConsent(loaded) && !!loaded.mode;
      // Kept until setup is finished when it arrives on the very first launch.
      setArrived(setupDone ? null : incoming);
      setScreen(needsConsent(loaded) ? { name: "consent" } : !loaded.mode ? { name: "mode" } : incoming ?? { name: "home" });
      setSync(store.state());
      store.subscribe(setSync);
      setBoot({ kind: "ready", store });
      setItems(flatten(await loadBatches(store).catch(() => [])));
      setDiary(await loadDiary(store).catch(() => []));
      setSessions(await loadSessions(store).catch(() => []));
      setSaved(await loadSaved(store).catch(() => []));
    } catch (e) {
      const old = e instanceof OldTelegramError;
      setBoot({ kind: "error", retry: !old, message: old ? translate(DEFAULT, "error.oldTelegram") : translate(DEFAULT, "error.load", { reason: e instanceof Error ? e.message : String(e) }) });
    }
  }, []);

  // Once per page (StrictMode runs effects twice in development).
  const started = useRef(false);
  useEffect(() => { if (!started.current) { started.current = true; void start(); } }, [start]);

  // Send what is waiting when the network or the app comes back.
  useEffect(() => {
    if (boot.kind !== "ready") return;
    const flush = () => { void boot.store.flush(); };
    const visible = () => { if (document.visibilityState === "visible") flush(); };
    window.addEventListener("online", flush);
    document.addEventListener("visibilitychange", visible);
    webApp()?.onEvent?.("activated", flush);
    return () => { window.removeEventListener("online", flush); document.removeEventListener("visibilitychange", visible); webApp()?.offEvent?.("activated", flush); };
  }, [boot]);

  // Telegram changes theme variables itself; re-render so inline colours follow.
  const [, setThemeTick] = useState(0);
  useEffect(() => onThemeChange(() => setThemeTick(n => n + 1)), []);

  useEffect(() => { document.documentElement.lang = lang; }, [lang]);

  const save = useCallback(async (next: Profile) => {
    setProfile(next);
    if (boot.kind === "ready") await boot.store.writeJSON(PROFILE_KEY, next);
  }, [boot]);

  const reloadItems = useCallback(async () => {
    if (boot.kind === "ready") setItems(flatten(await loadBatches(boot.store).catch(() => [])));
  }, [boot]);

  /** After a copy was brought in. */
  const reloadAll = useCallback(async () => {
    if (boot.kind !== "ready") return;
    setProfile(parseProfile(await boot.store.readJSON(PROFILE_KEY))); await reloadItems();
    setDiary(await loadDiary(boot.store)); setSessions(await loadSessions(boot.store)); setSaved(await loadSaved(boot.store));
  }, [boot, reloadItems]);

  /** One line of the diary: on the screen at once, in the cloud right after. */
  const putLine = useCallback(async (x: Entry) => {
    setDiary(list => (list.some(e => e.id === x.id) ? list.map(e => e.id === x.id ? x : e) : [x, ...list]).sort((a, b) => b.t - a.t));
    if (boot.kind === "ready") await putEntry(boot.store, x).catch(() => haptic("error"));
  }, [boot]);

  const saveSummary = useCallback(async (summary: Summary): Promise<SaveResult> => {
    if (boot.kind !== "ready") return "exists";
    try {
      const result = await saveSelf(boot.store, summary);
      if (result === "saved" && summary.s !== "b" && !diary.some(e => e.a === summary.id)) await putLine(entryFrom(summary, diary));
      await reloadItems();
      haptic("success");
      return result;
    } catch (e) {
      if (e instanceof StoreError && e.code === "full") { haptic("error"); return "full"; }
      throw e;
    }
  }, [boot, reloadItems, diary, putLine]);

  const deleteSummary = useCallback(async (id: string) => {
    if (boot.kind !== "ready") return;
    await removeSelf(boot.store, id);
    for (const e of diary.filter(x => x.a === id)) { const { a: _, g: __, ...rest } = e; await putLine(rest); }
    await reloadItems();
    setScreen({ name: "home" });
  }, [boot, reloadItems, diary, putLine]);

  // ---- video: filmed or picked → the analyzer over this screen → the result in the diary, for every sport ----
  const film = useCallback((s: Omit<Shot, "key">) => { busy.current = false; setShot({ ...s, key: Date.now() }); setShotShown(true); }, []);
  const analyzing = useCallback((on: boolean) => {
    // The camera has just stopped: the rest after the set starts now, not when the numbers are ready.
    if (on && !busy.current && shot?.camera && shot.sport !== "boxing") setRest({ from: Date.now(), length: restLength() });
    busy.current = on;
  }, [shot]);
  const gotResult = useCallback(async (raw: Summary) => {
    if (boot.kind !== "ready" || !shot) return;
    const known = diary.find(e => e.a === raw.id), pick = known?.e ?? (shot.sport !== "boxing" && shot.exercise !== "auto" ? shot.exercise : raw.e), summary: Summary = raw.s === "b" || known?.s === "b" ? raw : { ...raw, e: pick.startsWith("int_") || pick.startsWith("drill_") || pick === "own" ? raw.e : pick };
    setItems(list => [summary, ...(list ?? []).filter(x => x.id !== summary.id)].sort((a, b) => b.t - a.t));
    setShot(x => x && { ...x, result: summary.id });
    void putSelf(boot.store, summary).catch(() => haptic("error"));
    haptic("success"); setShotShown(false);
    const line = known ?? diary.find(e => e.id === shot.entry), filled = entryFrom(summary, diary, line ?? shot.given);
    if (line) { if (screen.name === "done") { const { n, q, w, ...link } = filled; void putLine({ ...line, a: link.a, ...(link.g ? { g: 1 as const } : {}) }); } else void putLine(filled); }
    else if (raw.s !== "b") { if (raw.s === "r") filled.n ??= 1; void putLine(filled); setScreen({ name: "set", s: raw.s, e: filled.e, entry: filled.id }); }
    else setScreen({ name: "detail", id: summary.id });
  }, [boot, shot, diary, screen, putLine]);
  const closeShot = useCallback(async () => {
    // Back first leaves the full-screen video (the analyzer is a page of this same site).
    const full = document.querySelector<HTMLIFrameElement>(".analyzer iframe")?.contentDocument?.querySelector<HTMLButtonElement>("#fullscreen-close:not([hidden])");
    if (full) { full.click(); return; }
    if (busy.current && !await confirmDialog(translate(lang, "frame.stop"))) return;
    busy.current = false; setShotShown(false); if (!shot?.result) setShot(null);
  }, [lang, shot]);
  useEffect(() => { if (shotShown) { guardClosing(true); return () => guardClosing(false); } }, [shotShown]);
  // Leaving the result closes the analyzer and frees the phone's memory.
  useEffect(() => { if (shot && !shotShown && !["set", "detail", "done"].includes(screen.name)) setShot(null); }, [screen.name, shot, shotShown]);
  const removeLine = useCallback(async (x: Entry) => {
    if (boot.kind !== "ready") return;
    setDiary(list => list.filter(e => e.id !== x.id)); setScreen({ name: "home" });
    await removeEntry(boot.store, x.id); if (x.a) { await removeSelf(boot.store, x.a); await reloadItems(); }
  }, [boot, reloadItems]);
  const rename = useCallback((line: Entry, e: string) => {
    void putLine({ ...line, e }); setScreen({ name: "set", s: line.s as "f" | "r", e, entry: line.id });
    const summary = items?.find(i => i.id === line.a); if (summary && boot.kind === "ready") { const next = { ...summary, e }; setItems(list => list!.map(i => i.id === next.id ? next : i)); void putSelf(boot.store, next); }
  }, [boot, items, putLine]);
  const openSet = (x: Entry | null, again = false) => x ? setScreen({ name: "set", s: x.s as "f" | "r", e: x.e, entry: again ? undefined : x.id }) : setScreen({ name: "exercises", s: SPORT === "rg" ? "r" : "f" });

  const afterSetup = useCallback((p: Profile) => {
    if (needsConsent(p)) return setScreen({ name: "consent" });
    if (!p.mode) return setScreen({ name: "mode" });
    if (arrived) { setScreen(arrived); setArrived(null); return; }
    setScreen({ name: "home" });
  }, [arrived]);

  const finish = useCallback((w: Workout, e: string, at: number, filmed: Film | null) => {
    const done = doneBy(w, at), logged = boot.kind === "ready" && done.seconds >= 30, id = newId();
    setScreen({ name: "done", w, ...done, film: filmed, entry: logged ? id : null });
    if (boot.kind !== "ready" || !logged) return;
    const store = boot.store;
    void putLine({ id, t: nowMinutes(), s: SPORT === "fitness" ? "f" : SPORT === "rg" ? "r" : "b", e, n: done.rounds, q: done.seconds });
    void addSession(store, done.rounds, done.seconds).then(() => loadSessions(store)).then(setSessions).catch(() => {});
  }, [boot, putLine]);

  // Where Telegram's BackButton leads from each screen; consent and the first mode choice have no way back.
  useEffect(() => {
    if (boot.kind !== "ready") return;
    if (shotShown) return backButton(() => void closeShot());
    const back: Partial<Record<Screen["name"], () => void>> = {
      sport: () => setScreen({ name: "home" }),
      settings: () => setScreen({ name: "home" }),
      received: () => setScreen({ name: "home" }),
      detail: () => setScreen({ name: "home" }),
      video: () => setScreen({ name: "home" }),
      exercises: () => setScreen({ name: "home" }),
      set: () => setScreen({ name: "home" }),
      train: () => setScreen({ name: "home" }),
      find: () => setScreen({ name: "train" }),
      workout: () => setScreen(screen.name !== "workout" || screen.from === "link" ? { name: "home" } : screen.back ?? { name: "train" }),
      done: () => setScreen({ name: "home" }),
      mode: profile.mode ? () => setScreen({ name: "home" }) : undefined
    };
    if (screen.name === "run") return; // the workout screen asks first
    return backButton(back[screen.name] ?? null);
  }, [boot, screen, profile.mode, shotShown, closeShot]);

  const content = useMemo(() => {
    if (boot.kind === "loading") return <div className="screen screen--center"><p className="hint">{translate(lang, "app.loading")}</p></div>;
    if (boot.kind === "outside") return <Outside />;
    if (boot.kind === "error") return (
      <div className="screen screen--center">
        <p className="error">{boot.message}</p>
        {boot.retry && <button className="button" onClick={() => void start()}>{translate(lang, "app.retry")}</button>}
      </div>
    );
    switch (screen.name) {
      case "consent": return <Consent onLanguage={l => void save({ ...profile, lang: l })} onAccept={() => { haptic("success"); if (WEB) void askToKeep(); const next = accept(profile); void save(next); afterSetup(next); }} />;
      case "mode": return <ModeSelect current={profile.mode} onPick={(mode: Mode) => { const next = { ...profile, mode }; void save(next); afterSetup(next); }} />;
      case "sport": return <SportPick onPick={sport => setScreen(sport === "boxing" ? { name: "video", sport } : { name: "exercises", s: sport === "rg" ? "r" : "f" })} />;
      case "video": return <Video sport={screen.sport} onCamera={() => film({ sport: screen.sport, camera: true, file: null, exercise: "auto", given: {} })} onFile={file => film({ sport: screen.sport, camera: false, file, exercise: "auto", given: {} })} />;
      case "exercises": return <Exercises s={screen.s} diary={diary} auto={!screen.entry} onPick={e => { const line = diary.find(x => x.id === screen.entry); if (line) rename(line, e); else setScreen({ name: "set", s: screen.s, e }); }} />;
      case "set": {
        const entry = diary.find(x => x.id === screen.entry) ?? null, sport = SPORT_NAME[screen.s];
        return <SetScreen goal={profile.goal} onGoal={goal => void save({ ...profile, goal })} key={screen.e + (screen.entry ?? "") + (entry?.a ?? "")} s={screen.s} e={screen.e} diary={diary} items={items ?? []} entry={entry} videoOpen={!!shot?.result && shot.result === entry?.a}
          onCamera={given => film({ sport, camera: true, file: null, exercise: screen.e, given })} onFile={(file, given) => film({ sport, camera: false, file, exercise: screen.e, given })}
          onSave={(x, fresh) => { void putLine(x); if (fresh) { setRest({ from: Date.now(), length: restLength() }); setScreen({ ...screen, entry: x.id }); } }} onDelete={x => void removeLine(x)}
          onRename={() => setScreen({ name: "exercises", s: screen.s, entry: screen.entry })} onOpen={id => setScreen({ name: "detail", id })} onVideo={() => setShotShown(true)}
          onAgain={x => setScreen({ name: "set", s: screen.s, e: screen.e, entry: x?.id })} />;
      }
      case "settings": return <Settings store={boot.store} profile={profile} sync={sync} onChange={next => void save(next)} onImported={() => void reloadAll()} />;
      case "received": return <Received onDrill={(w, title, note, e) => setScreen({ name: "workout", w, title, note, e, from: "train", back: screen })} summary={screen.summary} saved={!!screen.summary && !!items?.some(x => x.id === screen.summary!.id)}
        onSave={saveSummary} onOpen={id => setScreen({ name: "detail", id })} onDone={() => setScreen({ name: "home" })} />;
      case "find": return <Find onFound={f => setScreen({ name: "workout", w: f.w, title: f.title || translate(lang, "find.result"), from: "train", back: { name: "find" },
        note: foundNote(f, lang) })} />;
      case "train": return <Train onFind={() => setScreen({ name: "find" })} saved={saved} sessions={sessions} onPick={(w, title, e) => setScreen({ name: "workout", w, title, e, from: "train" })} />;
      case "workout": return <WorkoutSetup last={(x => x && entryValue(x, (key, params) => translate(lang, key, params), lang))(screen.e && screen.e !== "own" ? lastEntry(diary, SPORT === "fitness" ? "f" : SPORT === "rg" ? "r" : "b", screen.e) : null)} store={boot.store} initial={screen.w} title={screen.title} note={screen.note} fromLink={screen.from === "link"} saved={saved} coach={profile.mode === "coach"} onSaved={setSaved}
        onStart={(w, style, southpaw, round) => setScreen({ name: "run", w, style, southpaw, film: round, e: screen.e ?? "own" })} onHome={() => setScreen({ name: "home" })} />;
      case "run": return <Run workout={screen.w} style={screen.style} southpaw={screen.southpaw} film={screen.film} onFinish={(at, filmed) => finish(screen.w, screen.e, at, filmed)} />;
      case "done": {
        const line = diary.find(x => x.id === screen.entry), summary = items?.find(i => i.id === (line?.a ?? shot?.result)) ?? null, sport: Sport = SPORT ?? "boxing";
        const send = (file: File, duration?: number) => film({ sport, camera: false, file, duration, exercise: "auto", given: {}, entry: screen.entry ?? undefined });
        return <Done workout={screen.w} rounds={screen.rounds} seconds={screen.seconds} film={screen.film} summary={summary} before={summary && items ? previous(items, summary) : null} videoOpen={!!shot?.result}
          onFilm={() => screen.film && send(screen.film.file, screen.film.duration)} onFile={f => send(f)} onVideo={() => setShotShown(true)}
          onDrill={(w, title, note, e) => setScreen({ name: "workout", w, title, note, e, from: "train", back: screen })} onHome={() => setScreen({ name: "home" })} />;
      }
      case "detail": {
        const summary = items?.find(x => x.id === screen.id);
        if (summary) return <Detail onVideo={shot?.result === summary.id ? () => setShotShown(true) : undefined} onDrill={(w, title, note, e) => setScreen({ name: "workout", w, title, note, e, from: "train", back: screen })} summary={summary} items={items!} onDelete={id => void deleteSummary(id)} />;
      }
      // falls through: the analysis was deleted on another device
      default: return <Home mode={profile.mode ?? "self"} items={items} diary={diary} onSet={openSet} onDrill={(w, title, note, e) => setScreen({ name: "workout", w, title, note, e, from: "train", back: { name: "home" } })} sessions={sessions} onTrain={() => setScreen({ name: "train" })} onNewAnalysis={() => setScreen(!SPORT ? { name: "sport" } : { name: "video", sport: SPORT })} onOpen={id => setScreen({ name: "detail", id })} />;
    }
  }, [boot, screen, profile, sync, lang, items, save, afterSetup, start, saveSummary, deleteSummary, saved, sessions, finish, diary, shot, film, putLine, removeLine, rename, reloadAll]);

  const showHeader = boot.kind === "ready" && screen.name !== "run" && screen.name !== "consent" && !(screen.name === "mode" && !profile.mode);
  return (
    <LanguageContext.Provider value={lang}>
      <div className="app">
        {showHeader && <Header mode={profile.mode ?? "self"} onMode={() => setScreen({ name: "mode" })} onSettings={() => setScreen({ name: "settings" })} />}
        {boot.kind === "ready" && sync.pending > 0 && (!WEB || sync.error) && <SyncBar pending={sync.pending} />}
        {rest && boot.kind === "ready" && screen.name !== "run" && <RestBar rest={rest} onChange={setRest} />}
        {content}
        {shot && <AnalyzerFrame key={shot.key} sport={shot.sport} camera={shot.camera} file={shot.file} duration={shot.duration} shown={shotShown}
          exercise={analyzerExercise(SPORT_CODE[shot.sport], shot.exercise)} onBusy={analyzing} onResult={s => void gotResult(s)} onClose={() => { setShotShown(false); setShot(null); }} />}
      </div>
    </LanguageContext.Provider>
  );
}

function Header({ mode, onMode, onSettings }: { mode: Mode; onMode: () => void; onSettings: () => void }) {
  const t = useT();
  return (
    <header className="header">
      <BackButton />
      <span className="header__title">{t("app.name.own")}{SPORT === "boxing" && <small>{t("sport.boxing")}</small>}</span>
      <button className="chip" onClick={onMode} aria-label={t("mode.switch")}>{t(mode === "coach" ? "mode.coach" : "mode.self")}<span aria-hidden="true"> ⇄</span></button>
      <button className="icon-button" onClick={onSettings} aria-label={t("app.settings")} title={t("app.settings")}>
        <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path fill="currentColor" d="M19.4 13a7.6 7.6 0 0 0 0-2l2.1-1.6-2-3.5-2.5 1a7.4 7.4 0 0 0-1.7-1L15 3.3h-4l-.4 2.6a7.4 7.4 0 0 0-1.7 1l-2.5-1-2 3.5L6.6 11a7.6 7.6 0 0 0 0 2l-2.1 1.6 2 3.5 2.5-1a7.4 7.4 0 0 0 1.7 1l.4 2.6h4l.4-2.6a7.4 7.4 0 0 0 1.7-1l2.5 1 2-3.5zM13 15.5a3.5 3.5 0 1 1 0-7 3.5 3.5 0 0 1 0 7z" transform="translate(-1 0)"/></svg>
      </button>
    </header>
  );
}

function SyncBar({ pending }: { pending: number }) {
  const t = useT();
  return <div className="sync-bar" role="status">{t("sync.pending", { n: pending })}</div>;
}
