// Builds shared/dictionary.json from the analyzer (sport-coach-browser): names of exercises, figures and findings in
// RU/EN/RO, units and display precision of figures, tone of findings. The Mini App shows summaries with it; the summary
// itself carries only ids and numbers (SPEC 6.2, 11.1). Run again when the analyzer gains figures or findings.
// Usage: node scripts/dictionary.mjs [--analyzer ../../sport-coach-browser]
import fs from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";

const arg = (name, fallback) => { const i = process.argv.indexOf("--" + name); return i > 0 ? process.argv[i + 1] : fallback; };
const root = path.resolve(arg("analyzer", process.env.ANALYZER_DIR ?? "../../sport-coach-browser"));
const LANGS = ["ru", "en", "ro"];
const dict = {};
for (const lang of LANGS) dict[lang] = (await import(pathToFileURL(path.join(root, "src/i18n", lang + ".ts")).href))[lang];

async function sources(dir) {
  const out = [];
  for (const e of await fs.readdir(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { if (e.name !== "i18n") out.push(...await sources(p)); }
    else if (p.endsWith(".ts")) out.push(await fs.readFile(p, "utf8"));
  }
  return out;
}
const code = (await sources(path.join(root, "src"))).join("\n");
const pick = key => Object.fromEntries(LANGS.map(l => [l, dict[l][key] ?? dict.en[key]]));

// Figures: scalar("id", value, "unit", digits)
const scalars = {};
for (const m of code.matchAll(/scalar\("([A-Za-z]+)",[^;]*?,\s*"([a-z]+)"(?:,\s*(\d))?/g)) {
  const [, id, unit, digits] = m;
  if (scalars[id] || !dict.en["s." + id]) continue;
  scalars[id] = { unit, digits: digits === undefined ? 1 : Number(digits), name: pick("s." + id) };
}
// The figures people work with, in this order, with the way to go and the change worth naming; the rest stays in the report.
const { KEY_FIGURES: key } = await import(pathToFileURL(path.join(root, "src/core/keys.ts")).href);
const units = {};
for (const u of new Set(Object.values(scalars).map(s => s.unit))) units[u] = pick("u." + u);

// Exercises: the one picked (ex.<sport>.<id>) or recognised (exn.<id>).
const exercises = {};
for (const key of Object.keys(dict.en)) {
  const m = key.match(/^ex\.(fitness|boxing|rg)\.([a-z_]+)$/) ?? key.match(/^exn\.([a-z_]+)$/);
  if (m) exercises[key.startsWith("exn.") ? m[1] : m[1] + "." + m[2]] = pick(key);
}

// Findings: title in three languages and tone. Titles with {placeholders} get a generic title here,
// because a summary carries the code without its numbers.
const GENERIC = {
  hold: ["Удержание позы", "Hold", "Menținere"],
  set_fades: ["К концу подхода движение короче", "The movement gets shorter by the end", "Mișcarea se scurtează spre final"],
  rg_split_small: ["Шпагат: малый недотяг", "Split: slightly short", "Sfoară: abatere mică"],
  rg_split_medium: ["Шпагат: средний недотяг", "Split: moderately short", "Sfoară: abatere medie"],
  rg_split_large: ["Шпагат: большой недотяг", "Split: well short", "Sfoară: abatere mare"],
  rg_balance_short: ["Равновесие меньше 1 с", "Balance held under 1 s", "Echilibru sub 1 s"],
  rg_balance_held: ["Равновесие зафиксировано", "Balance fixed", "Echilibru fixat"],
  rg_rotation: ["Вращения", "Rotations", "Rotiri"],
  rg_static: ["Статичная гимнастка", "Static gymnast", "Gimnastă statică"],
  rg_missing_group: ["Нет трудностей одной из групп", "A difficulty group is missing", "Lipsește o grupă de dificultăți"],
  rg_max_split: ["Максимальное раскрытие ног", "Maximum leg opening", "Deschidere maximă"]
};
const tones = {};
for (const m of code.matchAll(/systematicFault\("([a-z0-9_]+)"/g)) tones[m[1]] = "attention";
// Observations: found like a fault, shown as a fact.
for (const m of code.matchAll(/observed\(systematicFault\("([a-z0-9_]+)"/g)) tones[m[1]] = "info";
for (const m of code.matchAll(/consistentStrength\("([a-z0-9_]+)"/g)) tones[m[1]] = "good";
for (const m of code.matchAll(/code:\s*["']([a-z0-9_]+)["'],\s*tone:\s*["']([a-z]+)["']/g)) tones[m[1]] ??= m[2];
// Tone chosen at run time in the analyzer (by size of the deviation): fixed here for the summary.
Object.assign(tones, { rg_split_small: "attention", rg_split_medium: "attention", rg_split_large: "attention", rg_balance_short: "attention",
  guard_drop: "attention", elbow_open: "attention", guard_held: "good", elbow_closed: "good" }, { ...tones });
const findings = {}, unnamed = [];
for (const key of Object.keys(dict.en)) {
  const m = key.match(/^f\.([a-z0-9_]+)\.t$/);
  if (!m) continue;
  const c = m[1];
  const title = GENERIC[c] ? Object.fromEntries(LANGS.map((l, i) => [l, GENERIC[c][i]])) : pick(key);
  if (Object.values(title).some(t => /\{\w+\}/.test(t))) { unnamed.push(c); continue; } // counts and meta: never in a summary
  findings[c] = { title, tone: tones[c] ?? "info" };
}

// What to do about a finding, in words that need no numbers: the Mini App shows it before the next set.
const ADVICE = {
  hip_sag: ["Таз провисает. Напрягите живот и ягодицы, тело в одну линию.", "The hips sag. Tighten the belly and glutes, the body in one line.", "Bazinul coboară. Încordează abdomenul și fesierii, corpul într-o linie."],
  hip_sag_hold: ["Таз провисает. Держите корпус прямой линией и закончите, когда не получается.", "The hips sag. Keep the body in one line and stop when you cannot.", "Bazinul coboară. Ține corpul drept și oprește-te când nu mai poți."],
  asymmetry: ["Одна сторона сгибается глубже. Снимите ещё раз ровно спереди и сравните.", "One side bends deeper. Film again straight from the front and compare.", "O parte se îndoaie mai mult. Filmează din nou drept din față și compară."],
  set_fades: ["К концу подхода движение короче: вы устали. Для роста мышц это нормально, для силы заканчивайте раньше.", "The movement gets shorter by the end: you are tired. Normal for muscle growth; for strength, stop earlier.", "Mișcarea se scurtează spre final: ai obosit. Normal pentru creșterea musculară; pentru forță, oprește-te mai devreme."],
  arms_not_stretched: ["Дайте рукам вытянуться: растянутая часть движения полезна для мышц.", "Let the arms stretch out: the stretched part of the movement is good for the muscles.", "Lasă brațele să se întindă: partea întinsă a mișcării este utilă pentru mușchi."],
  press_not_locked: ["Для роста мышц это не ошибка. Для силы и соревнований выпрямляйте руки полностью.", "Not a mistake for muscle growth. For strength and competition, straighten the arms fully.", "Nu e o greșeală pentru creșterea musculară. Pentru forță și competiții, întinde brațele complet."],
  guard_low: ["После каждого удара возвращайте кулак к лицу.", "Bring the fist back to the face after every punch.", "Adu pumnul înapoi la față după fiecare lovitură."],
  rg_split_small: ["Ноги немного не дошли до шпагата. Проверьте момент по видео: угол зависит от камеры.", "The legs are slightly short of a split. Check the moment in the video: the angle depends on the camera.", "Picioarele sunt puțin sub sfoară. Verifică momentul în video: unghiul depinde de cameră."],
  rg_split_medium: ["Ноги заметно не дошли до шпагата. Раскройте их раньше, до высшей точки прыжка.", "The legs are clearly short of a split. Open them earlier, before the top of the leap.", "Picioarele sunt clar sub sfoară. Deschide-le mai devreme, înainte de punctul maxim."],
  rg_split_large: ["Ноги далеко от шпагата. Сначала добейтесь раскрытия у опоры, потом в прыжке.", "The legs are far from a split. Get the opening at a support first, then in the leap.", "Picioarele sunt departe de sfoară. Obține deschiderea la sprijin, apoi în săritură."],
  rg_balance_short: ["Форма держится меньше секунды. Зафиксируйте её и только потом выходите.", "The shape is held for less than a second. Fix it before you leave it.", "Forma ține mai puțin de o secundă. Fixeaz-o înainte de a ieși."]
};
for (const c of Object.keys(findings)) {
  const detail = ADVICE[c] ? Object.fromEntries(LANGS.map((l, i) => [l, ADVICE[c][i]])) : dict.en[`f.${c}.d`] ? pick(`f.${c}.d`) : null;
  if (detail && !Object.values(detail).some(t => /\{\w+\}/.test(t))) findings[c].detail = detail;
}
// Which exercise of the analyzer's list looks for a recognised movement: the diary names a bench press, the analyzer is told "press".
const { profiles } = await import(pathToFileURL(path.join(root, "src/profiles.ts")).href);
const groups = { wall_sit: "hold", leg_press: "leg" };
for (const e of profiles.fitness.exercises) for (const c of e.candidates ?? []) groups[c] ??= e.id;
groups.squat_full = "squat_full";

// Summaries saved earlier may carry figures and findings the analyzer no longer has: their names stay.
const file = new URL("../shared/dictionary.json", import.meta.url);
const old = JSON.parse(await fs.readFile(file, "utf8").catch(() => "{}"));
const out = { source: "sport-coach-browser", key, groups, exercises: { ...old.exercises, ...exercises }, scalars: { ...old.scalars, ...scalars }, units: { ...old.units, ...units }, findings: { ...old.findings, ...findings } };
await fs.writeFile(file, JSON.stringify(out, null, 1) + "\n");
console.log(`shared/dictionary.json: ${Object.keys(exercises).length} exercises, ${Object.keys(scalars).length} figures, ${Object.keys(findings).length} findings` +
  (unnamed.length ? `; left out (titles need numbers): ${unnamed.join(", ")}` : ""));
const noTone = Object.keys(findings).filter(c => !tones[c]);
if (noTone.length) console.log("findings without a known tone (shown as info): " + noTone.join(", "));
