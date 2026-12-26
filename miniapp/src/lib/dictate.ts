// "6 rounds of 2 minutes, rest one minute. Jab, cross, then left hook, cross" → a workout. The text comes from the
// phone keyboard's microphone, from the browser's speech recognition or from typing. Russian, English and Romanian are
// understood at once: the app's language and the language a person speaks may differ. Rules only, nothing is sent anywhere.
import { LIMIT, type Move, type Pace, type Workout } from "./workout.ts";

export type Dictated = Partial<Pick<Workout, "rounds" | "work" | "rest" | "pace">> & { combos: string[]; unknown: string[] };
export const NUM: Record<string, number> = {};
const nums = (value: number, words: string) => { for (const w of words.split(" ")) NUM[w] = value; };
nums(1, "один одна одну раз one un unu o"); nums(2, "два две two doi doua"); nums(3, "три three trei"); nums(4, "четыре four patru"); nums(5, "пять five cinci"); nums(6, "шесть six sase");
nums(7, "семь seven sapte"); nums(8, "восемь eight opt"); nums(9, "девять nine noua"); nums(10, "десять ten zece"); nums(11, "одиннадцать eleven unsprezece"); nums(12, "двенадцать twelve doisprezece");
nums(15, "пятнадцать fifteen cincisprezece"); nums(20, "двадцать twenty douazeci"); nums(30, "тридцать thirty treizeci"); nums(40, "сорок forty patruzeci"); nums(45, "сорок_пять forty_five"); nums(50, "пятьдесят fifty cincizeci"); nums(60, "шестьдесят sixty saizeci"); nums(90, "девяносто ninety nouazeci");
const N = "(?:\\d+|" + Object.keys(NUM).sort((a, b) => b.length - a.length).join("|") + ")";
const num = (s: string) => /^\d+$/.test(s) ? Number(s) : NUM[s];
const HALF_MORE = "полторы минуты|полторы минут|(?:one|a|1) minute and a half|one and a half minutes?|un minut si jumatate", HALF = "полминуты|пол минуты|half a minute|half minute|jumatate de minut";
const MIN = "(?:минут[а-я]*|мин|minutes?|mins?|minute|minut)", SEC = "(?:секунд[а-я]*|сек|seconds?|secs?|secunde|secunda)";
const TIME = `(?:${HALF_MORE}|${HALF}|\\d{1,2}:\\d{2}|${N} (?:de )?${MIN}(?: (?:и |and |si )?${N} (?:de )?${SEC})?|${N} (?:de )?${SEC}|${MIN})`;
function seconds(s: string): number {
  if (new RegExp(`^(?:${HALF_MORE})$`).test(s)) return 90;
  if (new RegExp(`^(?:${HALF})$`).test(s)) return 30;
  const c = s.match(/^(\d+):(\d+)$/); if (c) return Number(c[1]) * 60 + Number(c[2]);
  const m = s.match(new RegExp(`(${N}) (?:de )?${MIN}`)), k = s.match(new RegExp(`(${N}) (?:de )?${SEC}`));
  return m || k ? (m ? num(m[1]) * 60 : 0) + (k ? num(k[1]) : 0) : 60; // "a minute" without a number
}
const REST = "(?:отдых[а-я]*|перерыв[а-я]*|пауз[а-я]*|rest|break|pauza|pauze)", ROUND = "(?:раунд[а-я]*|rounds?|runde|runda|reprize)", OF = "(?:по |of |de |cu |на |for |за )?";
const L = "(?<![\\p{L}\\d])", R = "(?![\\p{L}\\d])"; // \b knows only Latin letters
const fit = (v: number, [lo, hi]: readonly [number, number]) => Math.min(hi, Math.max(lo, v));

/** One word → what it means. Speech recognition often writes "джип" for "джеб" and glues "1 2 3" into "123". */
type Token = { move: Move } | { hit: "hook" | "upper" | "straight" } | { side: "left" | "right" | "lead" | "rear" } | { step: "left" | "right" } | "body" | "double" | "pair" | "skip" | null;
const LEX: [RegExp, Token][] = [
  [/^(джеб|джэб|джеп|джип|jab|jeb)/, { move: "1" }], [/^(кросс?|cross?$|crosul)/, { move: "2" }], [/^(двоечк|двойк)/, "pair"], [/^(двойн|дабл|double|dublu)/, "double"],
  [/^(хук|боков|hook|croseu)/, { hit: "hook" }], [/^(ап+ерко[тд]|upper|upercut)/, { hit: "upper" }], [/^(прям|straight|hand|direct)/, { hit: "straight" }],
  [/^(уклон|slip|eschiv)/, { move: "s" }], [/^(ныр|duck|roll|weave|bob|jos$|cobo[ar])/, { move: "d" }], [/^(назад|отскок|отход|back|inapoi)/, { move: "o" }], [/^(через|оверх|overhand)/, { move: "4" }],
  [/^(влево|налево|stepleft)/, { step: "left" }], [/^(вправо|направо|stepright)/, { step: "right" }], [/^(развор|разверн|поворот|пивот|pivot)/, { move: "p" }],
  [/^(лев|слева|left|stanga)/, { side: "left" }], [/^(прав|справа|right|dreapta)/, { side: "right" }], [/^(передн|lead|front)/, { side: "lead" }], [/^(задн|дальн|rear)/, { side: "rear" }],
  [/^(корпус|печен|живот|туловищ|body|liver|corp|ficat)/, "body"],
  [/^(и|в|по|на|с|из|удар|рук|шаг|голов|раз$|the|a|an|to|at|and|with|hand|step|round|rund|раунд|сдела|дай|мне|кажд|each|give|me|punch|head|please|la|de|si|cu|pas|lovitur|cap|потом|combo)[а-яa-z]{0,3}$/, "skip"]
];
const read = (w: string): Token => LEX.find(([r]) => r.test(w))?.[1] ?? null;

function combo(text: string, southpaw: boolean, unknown: string[]): string {
  // English homophones, only among numbers: "one to three" is 1-2-3, but "jab to the body" is not.
  // "Step left" is one move, not a step and a left hand.
  text = text.replace(/(?<!\p{L})(?:шаг\p{L}*|step|pas) (?:to the |to |la )?(?:влево|налево|left|stanga)(?!\p{L})/gu, "stepleft").replace(/(?<!\p{L})(?:шаг\p{L}*|step|pas) (?:to the |to |la )?(?:вправо|направо|right|dreapta)(?!\p{L})/gu, "stepright");
  let words = text.split(/[^\p{L}\d]+/u).filter(Boolean);
  const numeric = (w?: string) => !!w && (/^[1-6]+$/.test(w) || NUM[w] <= 6 && w !== "o" && w !== "un");
  words = words.map((w, i) => (w === "to" || w === "too" || w === "for") && (numeric(words[i - 1]) || i === 0) && (numeric(words[i + 1]) || i === words.length - 1) && words.length > 1 ? (w === "for" ? "4" : "2") : w);
  const out: Move[] = []; let side: "lead" | "rear" | null = null, sided = false, twice = false;
  const lead = southpaw ? "right" : "left";
  const put = (m: Move) => { out.push(m); if (twice) out.push(m); twice = false; side = null; };
  const hand = (s: "left" | "right" | "lead" | "rear") => s === "lead" || s === "rear" ? s : s === lead ? "lead" : "rear";
  words.forEach((w, i) => {
    if (numeric(w)) { for (const d of /^\d+$/.test(w) ? w : String(NUM[w])) put(d as Move); return; }
    const k = read(w), next = i + 1 < words.length ? read(words[i + 1]) : null;
    if (k === null) { unknown.push(w); return; }
    if (k === "skip") return;
    if (k === "double") { twice = true; return; }
    if (k === "pair") { put("1"); put("2"); return; }
    if (k === "body") {
      if (side) { put(side === "lead" ? "h" : "i"); return; }
      const last = out.at(-1), low = last && ({ "1": "a", "2": "b", "3": "h", "4": "i" } as Partial<Record<Move, Move>>)[last];
      if (low) out[out.length - 1] = low; else if (!last) unknown.push(w);
      return;
    }
    if ("step" in k) { put(k.step === lead ? "l" : "r"); return; }
    if ("side" in k) { if (sided) sided = false; else side = hand(k.side); return; }
    if ("move" in k) { put(k.move); return; }
    // The hand may come after the punch: "хук слева", "croșeu stânga".
    if (!side && next && typeof next === "object" && "side" in next && /^(слева|справа|stanga|dreapta)/.test(words[i + 1])) { side = hand(next.side); sided = true; }
    const last = out.at(-1), rear = last === "2" || last === "4" || last === "6" || last === "b" || last === "i";
    if (k.hit === "hook") put(side === "rear" ? "4" : "3");
    else if (k.hit === "upper") put((side ?? (rear ? "lead" : "rear")) === "lead" ? "5" : "6"); // no hand said: the other one
    else put((side ?? "rear") === "lead" ? "1" : "2");
  });
  return out.join("");
}

/** A long run without pauses becomes several combinations: a new one starts at a jab. */
function cut(c: string): string[] {
  if (c.length <= LIMIT.length) return c ? [c] : [];
  return c.split(/(?<=[^1])(?=1)/).flatMap(p => p.match(new RegExp(`.{1,${LIMIT.length}}`, "g")) ?? []);
}

export function dictate(source: string, southpaw = false): Dictated {
  let s = source.toLowerCase().normalize("NFD").replace(/[\u0300\u0302\u0306\u0326\u0327\u0308]/g, m => m === "\u0306" ? "\u0306" : "").normalize("NFC").replace(/ă/g, "a").replace(/ё/g, "е")
    .replace(/сорок пять/g, "сорок_пять").replace(/forty[ -]five/g, "forty_five").replace(/[ \t]+/g, " ");
  const out: Dictated = { combos: [], unknown: [] };
  const take = (re: string, use: (m: RegExpMatchArray) => void) => { const m = s.match(new RegExp(L + re + R, "u")); if (m) { use(m); s = s.replace(m[0], " . "); } };
  const T = `(${TIME})`;
  take(`${REST},? ${OF}${T}`, m => { out.rest = fit(seconds(m[1]), LIMIT.rest); });
  if (out.rest === undefined) take(`${T} (?:de )?${REST}`, m => { out.rest = fit(seconds(m[1]), LIMIT.rest); });
  take(`(${N}) (?:de )?${ROUND},? ${OF}${T}`, m => { out.rounds = fit(num(m[1]), LIMIT.rounds); out.work = fit(seconds(m[2]), LIMIT.work); });
  if (out.rounds === undefined) take(`(${N}) (?:de )?${ROUND}`, m => { out.rounds = fit(num(m[1]), LIMIT.rounds); });
  if (out.work === undefined) take(`(?:${ROUND} )?${OF}${T}(?: (?:каждый|each))?`, m => { out.work = fit(seconds(m[1]), LIMIT.work); });
  const pace = (words: string, value: Pace) => take(`(?:темп |pace |ritm )?(?:${words})(?: темп| pace)?`, () => { out.pace = value; });
  pace("медленн[а-я]*|slow|slowly|lent", "slow"); pace("средн[а-я]*|medium|mediu", "medium"); pace("быстр[а-я]*|fast|quick|rapid", "fast");
  // The steps the app itself offers: 30 s for a round, 10 s for rest.
  if (out.work !== undefined) out.work = Math.round(out.work / 30) * 30;
  if (out.rest !== undefined) out.rest = Math.round(out.rest / 10) * 10;
  const parts = s.split(new RegExp(`[.;\\n!?]+|${L}(?:затем|потом|дальше|далее|следующ[а-я]*|комбинаци[а-я]*|сери[а-я]*|then|next|combinations?|combos?|apoi|dupa aceea|urmatoarea|combinati[a-z]*)${R}`, "u"));
  // "Jab, cross, hook" is one combination, "1-2, 1-2-3" are two: commas divide only when there is a combination on each side.
  const found = parts.flatMap(p => { const by = p.split(",").filter(x => x.trim()); return by.length > 1 && by.every(x => combo(x, southpaw, []).length > 1) ? by : [p]; });
  for (const p of found) for (const c of cut(combo(p, southpaw, out.unknown))) if (!out.combos.includes(c)) out.combos.push(c);
  out.unknown = [...new Set(out.unknown)];
  return out;
}

type Recognition = { lang: string; interimResults: boolean; continuous: boolean; start(): void; stop(): void; onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null; onend: (() => void) | null; onerror: ((e: { error: string }) => void) | null };
/** The browser's own recognition: Telegram Web has it, the phone apps do not (the keyboard's microphone works there). */
export function recognition(lang: string): Recognition | null {
  const w = window as unknown as Record<string, new () => Recognition>, C = w.SpeechRecognition ?? w.webkitSpeechRecognition;
  if (!C) return null;
  try { const r = new C(); r.lang = ({ ru: "ru-RU", ro: "ro-RO" } as Record<string, string>)[lang] ?? "en-US"; r.interimResults = false; r.continuous = true; return r; } catch { return null; }
}
