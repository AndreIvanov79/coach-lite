// Films one round while the timer runs. The phone stands facing the athlete, so the front camera is the usual one: the clock
// stays visible. The film stays in memory and goes only to the analyzer on this phone.
export const FILM_MAX = 60;
export type Film = { file: File; duration: number };
const TYPES = ["video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm", "video/mp4"];
export const canFilm = () => typeof MediaRecorder !== "undefined" && !!navigator.mediaDevices?.getUserMedia;

export type Facing = "user" | "environment";
const CAMERA = "cdl_camera";
/** The camera chosen last time. Telegram asks for permission at every opening of a camera, so the right one must open first. */
export const readFacing = (): Facing => { try { return localStorage.getItem(CAMERA) === "environment" ? "environment" : "user"; } catch { return "user"; } };
export const keepFacing = (f: Facing): Facing => { try { localStorage.setItem(CAMERA, f); } catch { /* private mode */ } return f; };

export class Filmer {
  stream: MediaStream | null = null;
  private recorder: MediaRecorder | null = null;
  private chunks: BlobPart[] = [];
  private seconds = 0; private since = 0;
  film: Film | null = null;
  private saving: Promise<void> | null = null;
  async open(facing: Facing): Promise<MediaStream> {
    this.stream?.getTracks().forEach(t => t.stop());
    const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: facing, width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } }, audio: false });
    return this.stream = s;
  }
  get recording() { return this.recorder?.state === "recording"; }
  get length() { return this.seconds + (this.recording ? (performance.now() - this.since) / 1000 : 0); }
  start() {
    if (this.recorder || this.film || !this.stream) return;
    const mimeType = TYPES.find(t => MediaRecorder.isTypeSupported(t)), r = this.recorder = new MediaRecorder(this.stream, { ...(mimeType ? { mimeType } : {}), videoBitsPerSecond: 5_000_000 });
    r.ondataavailable = e => { if (e.data.size) this.chunks.push(e.data); };
    r.start(1000); this.since = performance.now();
  }
  hold(on: boolean) {
    const r = this.recorder; if (!r) return;
    if (on && r.state === "recording") { this.seconds = this.length; r.pause(); } else if (!on && r.state === "paused") { this.since = performance.now(); r.resume(); }
  }
  /** The film is ready when this resolves; null when nothing was filmed. */
  async stop(): Promise<Film | null> {
    const r = this.recorder;
    if (r) {
      const duration = this.length; this.recorder = null;
      this.saving = new Promise(done => { r.onstop = () => { const type = r.mimeType || "video/webm"; if (this.chunks.length && duration >= 3) this.film = { file: new File(this.chunks, "round" + (type.includes("mp4") ? ".mp4" : ".webm"), { type }), duration }; done(); }; r.stop(); });
    }
    await this.saving; return this.film;
  }
  close() { if (this.recorder && this.recorder.state !== "inactive") { this.recorder.ondataavailable = null; this.recorder.stop(); } this.recorder = null; this.stream?.getTracks().forEach(t => t.stop()); this.stream = null; }
}
