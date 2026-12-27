import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { DEFAULT, LanguageContext, useT, type Language } from "./i18n/index.ts";
import { translate } from "./i18n/strings.ts";
import { StoreError, type Store, type StoreState } from "./lib/cloud.ts";
import { flatten, loadBatches, removeSelf, saveSelf } from "./lib/progress.ts";
import { PROFILE_KEY, accept, needsConsent, parseProfile, type Mode, type Profile } from "./lib/profile.ts";
import { OldTelegramError, openStore } from "./lib/session.ts";
import { SPORT } from "./lib/app.ts";
import { backButton, haptic, inTelegram, initTelegram, openAnalyzer, onThemeChange, startParam, webApp } from "./lib/telegram.ts";
import { decodeSummary, isSummaryParam, type Summary } from "../../shared/summary.ts";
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

/** A stack of screens; "back" is Telegram's BackButton (SPEC 9). */
type Screen =
  | { name: "consent" }
  | { name: "mode" }
  | { name: "home" }
  | { name: "sport" }
  | { name: "settings" }
  | { name: "received"; summary: Summary | null }
  | { name: "detail"; id: string }
  | { name: "train" }
  | { name: "workout"; w: Workout | null; title: string | null; from: "train" | "link"; note?: string; back?: Screen }
  | { name: "find" }
  | { name: "run"; w: Workout; style: "names" | "numbers"; southpaw: boolean }
  | { name: "done"; w: Workout; rounds: number; seconds: number };

export function App() {
  const [boot, setBoot] = useState<Boot>({ kind: "loading" });
  const [profile, setProfile] = useState<Profile>({ v: 1 });
  const [screen, setScreen] = useState<Screen>({ name: "home" });
  const [arrived, setArrived] = useState<Screen | null>(null);
  const [sessions, setSessions] = useState<Session[]>([]);
  const [saved, setSaved] = useState<Saved[]>([]);
  const [sync, setSync] = useState<StoreState>({ pending: 0, error: null });
  const [items, setItems] = useState<Summary[] | null>(null);
  const lang: Language = profile.lang ?? DEFAULT;

  const start = useCallback(async () => {
    setBoot({ kind: "loading" });
    initTelegram();
    if (!inTelegram()) { setBoot({ kind: "outside" }); return; }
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

  const saveSummary = useCallback(async (summary: Summary): Promise<SaveResult> => {
    if (boot.kind !== "ready") return "exists";
    try {
      const result = await saveSelf(boot.store, summary);
      await reloadItems();
      haptic("success");
      return result;
    } catch (e) {
      if (e instanceof StoreError && e.code === "full") { haptic("error"); return "full"; }
      throw e;
    }
  }, [boot, reloadItems]);

  const deleteSummary = useCallback(async (id: string) => {
    if (boot.kind !== "ready") return;
    await removeSelf(boot.store, id);
    await reloadItems();
    setScreen({ name: "home" });
  }, [boot, reloadItems]);

  const afterSetup = useCallback((p: Profile) => {
    if (needsConsent(p)) return setScreen({ name: "consent" });
    if (!p.mode) return setScreen({ name: "mode" });
    if (arrived) { setScreen(arrived); setArrived(null); return; }
    setScreen({ name: "home" });
  }, [arrived]);

  const finish = useCallback((w: Workout, at: number) => {
    const done = doneBy(w, at);
    setScreen({ name: "done", w, ...done });
    if (boot.kind !== "ready" || done.seconds < 30) return;
    const store = boot.store;
    void addSession(store, done.rounds, done.seconds).then(() => loadSessions(store)).then(setSessions).catch(() => {});
  }, [boot]);

  // Where Telegram's BackButton leads from each screen; consent and the first mode choice have no way back.
  useEffect(() => {
    if (boot.kind !== "ready") return;
    const back: Partial<Record<Screen["name"], () => void>> = {
      sport: () => setScreen({ name: "home" }),
      settings: () => setScreen({ name: "home" }),
      received: () => setScreen({ name: "home" }),
      detail: () => setScreen({ name: "home" }),
      train: () => setScreen({ name: "home" }),
      find: () => setScreen({ name: "train" }),
      workout: () => setScreen(screen.name !== "workout" || screen.from === "link" ? { name: "home" } : screen.back ?? { name: "train" }),
      done: () => setScreen({ name: "home" }),
      mode: profile.mode ? () => setScreen({ name: "home" }) : undefined
    };
    if (screen.name === "run") return; // the workout screen asks first
    return backButton(back[screen.name] ?? null);
  }, [boot, screen, profile.mode]);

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
      case "consent": return <Consent onLanguage={l => void save({ ...profile, lang: l })} onAccept={() => { haptic("success"); const next = accept(profile); void save(next); afterSetup(next); }} />;
      case "mode": return <ModeSelect current={profile.mode} onPick={(mode: Mode) => { const next = { ...profile, mode }; void save(next); afterSetup(next); }} />;
      case "sport": return <SportPick />;
      case "settings": return <Settings store={boot.store} profile={profile} sync={sync} onChange={next => void save(next)} />;
      case "received": return <Received onDrill={(w, title, note) => setScreen({ name: "workout", w, title, note, from: "train", back: screen })} summary={screen.summary} saved={!!screen.summary && !!items?.some(x => x.id === screen.summary!.id)}
        onSave={saveSummary} onOpen={id => setScreen({ name: "detail", id })} onDone={() => setScreen({ name: "home" })} />;
      case "find": return <Find onFound={f => setScreen({ name: "workout", w: f.w, title: f.title || translate(lang, "find.result"), from: "train", back: { name: "find" },
        note: foundNote(f, lang) })} />;
      case "train": return <Train onFind={() => setScreen({ name: "find" })} saved={saved} sessions={sessions} onPick={(w, title) => setScreen({ name: "workout", w, title, from: "train" })} />;
      case "workout": return <WorkoutSetup store={boot.store} initial={screen.w} title={screen.title} note={screen.note} fromLink={screen.from === "link"} saved={saved} coach={profile.mode === "coach"} onSaved={setSaved}
        onStart={(w, style, southpaw) => setScreen({ name: "run", w, style, southpaw })} onHome={() => setScreen({ name: "home" })} />;
      case "run": return <Run workout={screen.w} style={screen.style} southpaw={screen.southpaw} onFinish={at => finish(screen.w, at)} />;
      case "done": return <Done workout={screen.w} rounds={screen.rounds} seconds={screen.seconds} onHome={() => setScreen({ name: "home" })} />;
      case "detail": {
        const summary = items?.find(x => x.id === screen.id);
        if (summary) return <Detail onDrill={(w, title, note) => setScreen({ name: "workout", w, title, note, from: "train", back: screen })} summary={summary} items={items!} onDelete={id => void deleteSummary(id)} />;
      }
      // falls through: the analysis was deleted on another device
      default: return <Home mode={profile.mode ?? "self"} items={items} sessions={sessions} onTrain={() => setScreen({ name: "train" })} onNewAnalysis={() => { if (!SPORT) return setScreen({ name: "sport" }); haptic(); openAnalyzer(SPORT, lang); }} onOpen={id => setScreen({ name: "detail", id })} />;
    }
  }, [boot, screen, profile, sync, lang, items, save, afterSetup, start, saveSummary, deleteSummary, saved, sessions, finish]);

  const showHeader = boot.kind === "ready" && screen.name !== "run" && screen.name !== "consent" && !(screen.name === "mode" && !profile.mode);
  return (
    <LanguageContext.Provider value={lang}>
      <div className="app">
        {showHeader && <Header mode={profile.mode ?? "self"} onMode={() => setScreen({ name: "mode" })} onSettings={() => setScreen({ name: "settings" })} />}
        {boot.kind === "ready" && sync.pending > 0 && <SyncBar pending={sync.pending} />}
        {content}
      </div>
    </LanguageContext.Provider>
  );
}

function Header({ mode, onMode, onSettings }: { mode: Mode; onMode: () => void; onSettings: () => void }) {
  const t = useT();
  return (
    <header className="header">
      <span className="header__title">{t("app.name.own")}</span>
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
