// Sound and time of a workout. The clock is the AudioContext's: calls are scheduled on it ahead of time, so they do not
// drift when the page is busy, and pause is suspend(). Words come from one file per language (scripts/voice.mjs).
import places from "./voices.json" with { type: "json" };
import type { Language } from "../i18n/strings.ts";
import { ROOT } from "./app.ts";
import { VERSION } from "../version.ts";
import { MOVES, PUSH, TIRE, WARNING, phases, roundCalls, tireAt, type Call, type Move, type Phase, type Workout } from "./workout.ts";

export type Style = "names" | "numbers";
type Places = Record<string, number[]>;
/** The recorded word for a move: numbers 1-6 or names; left and right change places for a southpaw. */
export function word(move: Move, style: Style, southpaw: boolean): string {
  if (style === "numbers" && move >= "1" && move <= "6") return "n" + move;
  const name = MOVES[move], lead = southpaw ? "right" : "left", rear = southpaw ? "left" : "right";
  return name.startsWith("lead") ? lead + name.slice(4) : name.startsWith("rear") ? rear + name.slice(4) : name;
}

const AHEAD = 12, BETWEEN = .04;
export class Player {
  readonly phases: Phase[];
  calls: Call[] = [];
  private readonly ctx: AudioContext;
  private voice: AudioBuffer | null = null;
  private origin = 0;
  private planned = 0;
  private queue: { at: number; play: (when: number) => void }[] = [];
  private readonly timer: ReturnType<typeof setInterval>;
  private readonly places: Places;
  private readonly workout: Workout; private readonly style: Style; private readonly southpaw: boolean;

  /** Call from a tap: phones allow sound only then. */
  constructor(workout: Workout, lang: Language, style: Style, southpaw: boolean) {
    this.workout = workout; this.style = style; this.southpaw = southpaw;
    this.places = (places as Record<Language, Places>)[lang];
    this.phases = phases(workout);
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    this.ctx = new Ctx();
    void this.ctx.resume();
    this.origin = this.ctx.currentTime;
    this.timer = setInterval(() => this.pump(), 250);
    // The version: an older file from the phone's cache would not match the places of the words.
    // The first word is due after a second; if the file is late, that word is skipped, not the workout.
    fetch(`${ROOT}voice/${lang}.mp3?v=${VERSION}`).then(r => { if (!r.ok) throw new Error(String(r.status)); return r.arrayBuffer(); })
      .then(b => this.ctx.decodeAudioData(b)).then(b => { this.voice = b; }).catch(() => { this.silent = true; });
  }
  silent = false;
  get time(): number { return this.ctx.currentTime - this.origin; }
  get running(): boolean { return this.ctx.state === "running"; }
  get end(): number { return this.phases[this.phases.length - 1].end; }
  phase(t = this.time): Phase | null { return this.phases.find(p => t < p.end) ?? null; }
  pause(): Promise<void> { return this.ctx.suspend(); }
  resume(): Promise<void> { return this.ctx.resume(); }
  close(): void { clearInterval(this.timer); void this.ctx.close().catch(() => {}); }

  private spoken = (combo: string) => [...combo].reduce((n, m) => n + this.places[word(m as Move, this.style, this.southpaw)][1] + BETWEEN, 0);
  private say(id: string, when: number) {
    if (!this.voice || when < this.ctx.currentTime - .05) return;
    const [from, length] = this.places[id], s = this.ctx.createBufferSource();
    s.buffer = this.voice; s.connect(this.ctx.destination); s.start(when, Math.max(0, from - .01), length + .03);
  }
  private bell(when: number, strokes: number) {
    for (let i = 0; i < strokes; i++) for (const [f, v] of [[830, .5], [1245, .25], [2080, .12]]) {
      const o = this.ctx.createOscillator(), g = this.ctx.createGain(), t = Math.max(when, this.ctx.currentTime) + i * .28;
      o.frequency.value = f; g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(.001, t + 1.1);
      o.connect(g); g.connect(this.ctx.destination); o.start(t); o.stop(t + 1.2);
    }
  }
  /** Plans each phase when it comes near and hands sounds to the audio clock a few seconds ahead. */
  private pump() {
    const now = this.time, put = (at: number, play: (when: number) => void) => this.queue.push({ at, play });
    while (this.planned < this.phases.length && this.phases[this.planned].start < now + AHEAD) {
      const p = this.phases[this.planned++], last = this.planned === this.phases.length;
      if (p.kind === "prepare") put(p.start + 1, w => this.say("ready", w));
      if (p.kind === "tire") { put(p.start, w => this.bell(w, 1)); for (let t = 0; t < p.end - p.start; t += TIRE) { const id = tireAt(this.workout, t); if (id) put(p.start + t + (t ? 0 : .55), w => this.say(id, w)); } }
      if (p.kind === "rest") put(p.start + 1, w => this.say("rest", w));
      if (p.kind === "work") {
        put(p.start, w => this.bell(w, 1));
        put(p.start + .55, w => this.say("work", w));
        if (this.workout.push && this.workout.work >= 2 * PUSH) put(p.end - PUSH, w => this.say("push", w));
        // "Ten seconds" in the middle of a short interval only disturbs.
        if (this.workout.work >= 3 * WARNING) put(p.end - WARNING, w => this.say("ten", w));
        put(p.end, w => this.bell(w, 3));
        if (last) put(p.end + 1.2, w => this.say("done", w));
        const calls = roundCalls(this.workout, p, this.spoken); this.calls.push(...calls);
        for (const c of calls) { let t = c.at; for (const m of c.combo) { const id = word(m as Move, this.style, this.southpaw); put(t, w => this.say(id, w)); t += this.places[id][1] + BETWEEN; } }
      } else if (p.end - p.start > 3) for (const k of [3, 2, 1]) put(p.end - k, w => this.beep(w));
    }
    // Short look-ahead for what is handed over: words wait for the file, and a pause keeps the rest.
    this.queue.sort((a, b) => a.at - b.at);
    while (this.queue.length && this.queue[0].at < now + 1.5) { const q = this.queue.shift()!; q.play(this.origin + q.at); }
  }
  private beep(when: number) {
    const o = this.ctx.createOscillator(), g = this.ctx.createGain(), t = Math.max(when, this.ctx.currentTime);
    o.frequency.value = 660; g.gain.setValueAtTime(.25, t); g.gain.exponentialRampToValueAtTime(.001, t + .15); o.connect(g); g.connect(this.ctx.destination); o.start(t); o.stop(t + .2);
  }
}
