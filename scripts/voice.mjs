// Records the spoken commands into miniapp/public/voice/<lang>.mp3 (all words in one file) and their places in
// miniapp/src/lib/voices.json. Telegram's Android WebView has no speech synthesis, so the words ship with the app.
// Needs RHVoice (voices aleksandr-hq, bdl), espeak-ng and ffmpeg. Licences: miniapp/public/voice/LICENSES.txt.
// Usage: node scripts/voice.mjs
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
const L = {
  ru: { say: (t, f) => execFileSync("RHVoice-test", ["-p", "aleksandr-hq", "-o", f], { input: t }), tempo: 1.12, words: {
    jab: "джеб", cross: "кросс", leftHook: "левый хук", rightHook: "правый хук", leftUppercut: "левый апперкот", rightUppercut: "правый апперкот",
    jabBody: "джеб в корпус", crossBody: "кросс в корпус", leftHookBody: "левый хук в корпус", rightHookBody: "правый хук в корпус", slip: "уклон", duck: "нырок", stepBack: "назад", leftStep: "шаг влево", rightStep: "шаг вправо", pivot: "разворот",
    n1: "один", n2: "два", n3: "три", n4: "четыре", n5: "пять", n6: "шесть", ready: "Приготовьтесь!", work: "Работаем!", rest: "Отдых!", ten: "Десять секунд!", done: "Тренировка окончена!", push: "Ускорились!", fastStraights: "Быстрые прямые! Без остановки!", fastUppercuts: "Апперкоты! Без остановки!", fastHooks: "Хуки! Без остановки!", squats: "Приседания!", pushUps: "Отжимания!", ropeSkips: "Прыжки!", burpees: "Бёрпи!" } },
  en: { say: (t, f) => execFileSync("RHVoice-test", ["-p", "bdl", "-o", f], { input: t }), tempo: 1.05, words: {
    jab: "jab", cross: "cross", leftHook: "left hook", rightHook: "right hook", leftUppercut: "left uppercut", rightUppercut: "right uppercut",
    jabBody: "jab to the body", crossBody: "cross to the body", leftHookBody: "left hook to the body", rightHookBody: "right hook to the body", slip: "slip", duck: "duck", stepBack: "step back", leftStep: "step left", rightStep: "step right", pivot: "pivot",
    n1: "one", n2: "two", n3: "three", n4: "four", n5: "five", n6: "six", ready: "Get ready!", work: "Work!", rest: "Rest!", ten: "Ten seconds!", done: "Workout complete!", push: "Push!", fastStraights: "Fast straights! Non-stop!", fastUppercuts: "Uppercuts! Non-stop!", fastHooks: "Hooks! Non-stop!", squats: "Squats!", pushUps: "Push-ups!", ropeSkips: "Jumps!", burpees: "Burpees!" } },
  ro: { say: (t, f) => execFileSync("espeak-ng", ["-v", "ro", "-s", "160", "-w", f, t]), tempo: 1, words: {
    jab: "jeb", cross: "cros", leftHook: "croșeu stânga", rightHook: "croșeu dreapta", leftUppercut: "upercut stânga", rightUppercut: "upercut dreapta",
    jabBody: "jeb la corp", crossBody: "cros la corp", leftHookBody: "croșeu stânga la corp", rightHookBody: "croșeu dreapta la corp", slip: "eschivă", duck: "jos", stepBack: "înapoi", leftStep: "pas stânga", rightStep: "pas dreapta", pivot: "pivot",
    n1: "unu", n2: "doi", n3: "trei", n4: "patru", n5: "cinci", n6: "șase", ready: "Pregătește-te!", work: "Lucrăm!", rest: "Pauză!", ten: "Zece secunde!", done: "Antrenament încheiat!", push: "Mai repede!", fastStraights: "Directe rapide! Fără oprire!", fastUppercuts: "Upercuturi! Fără oprire!", fastHooks: "Croșee! Fără oprire!", squats: "Genuflexiuni!", pushUps: "Flotări!", ropeSkips: "Sărituri!", burpees: "Burpees!" } }
};
const RATE = 24000, GUARD = .2, dir = fs.mkdtempSync(path.join(os.tmpdir(), "voice-")), out = {};
fs.mkdirSync("miniapp/public/voice", { recursive: true });
for (const [lang, { say, tempo, words }] of Object.entries(L)) {
  const gap = Buffer.alloc(Math.round(GUARD * RATE) * 2), parts = [gap]; let t = GUARD; out[lang] = {};
  for (const [id, text] of Object.entries(words)) {
    const wav = path.join(dir, lang + id + ".wav"); say(text, wav);
    const cut = "silenceremove=start_periods=1:start_threshold=-45dB,areverse,silenceremove=start_periods=1:start_threshold=-45dB,areverse";
    const pcm = execFileSync("ffmpeg", ["-v", "error", "-i", wav, "-af", `${cut},atempo=${tempo},loudnorm=I=-14:TP=-1,aresample=${RATE}`, "-ac", "1", "-f", "s16le", "-"]);
    const d = pcm.length / 2 / RATE; out[lang][id] = [+t.toFixed(3), +d.toFixed(3)]; parts.push(pcm, gap); t += d + GUARD;
  }
  execFileSync("ffmpeg", ["-v", "error", "-y", "-f", "s16le", "-ar", String(RATE), "-ac", "1", "-i", "-", "-b:a", "48k", `miniapp/public/voice/${lang}.mp3`], { input: Buffer.concat(parts) });
  console.log(lang, t.toFixed(1) + " s", Math.round(fs.statSync(`miniapp/public/voice/${lang}.mp3`).size / 1024) + " KB");
}
fs.writeFileSync("miniapp/src/lib/voices.json", JSON.stringify(out) + "\n");
