// "I fade in round three, 30 minutes, more footwork, no hooks" → level, minutes, goals. A dictionary, not a model: it works
// at once, offline, inside Telegram, in Russian, English and Romanian; what it understood is shown to the person.
import { MINUTES, type Goal, type Level, type Tweaks, type Wish } from "./coach.ts";
import { NUM } from "./dictate.ts";
import { TIRE_DEFAULT } from "./workout.ts";

const B = "(?<![\\p{L}\\d])";
const WORDS: Record<Goal, string> = {
  jab: "джеб|jab|jeb", straight: "прямы|прямой|кросс|двойк|straight|cross|direct", defense: "защит|уклон|ныр|пропуска|defen|slip|duck|dodg|apara|eschiv",
  hook: "хук|боков|hook|croseu|crosee", body: "корпус|печен|живот|body|liver|corp|ficat|abdomen", uppercut: "ап+еркот|upper|upercut", footwork: "ног|передвиж|перемещ|шаг|челнок|foot|feet|legs|steps?|movement|picio|deplas|pasi|pasul|угол|углы|углам|развор|angle|pivot|unghi"
};
const LEVEL: Record<Level, string> = { amateur: "нович|начина|любител|beginner|amateur|novice|incepator|amator", advanced: "продвинут|средн|advanced|intermediate|avansat|mediu", professional: "профес|профи|соревн|professional|pro(?![\\p{L}])|compet|profesionist" };
const NO = "(?:без|не надо|не хочу|не нужн[а-я]*|кроме|no|not|without|except|don't want|fara|nu vreau)";
const TIRED = "уста[юеёл]|выдыха|выносл|дыхал|кардио|не хватает сил|tired|fade|gas out|stamina|endurance|conditioning|cardio|obos|rezisten";
const HANDS = "рук[аиу]? (?:всё время |все время |постоянно |часто )?(?:опуска|пада|низко)|(?:опуска|роня)\\p{L}* рук|(?:drop|lower)\\p{L}* (?:my |the )?(?:hand|guard)|hands? (?:are |is )?(?:down|drop|low)|mainile? (?:cad|jos)|cobor (?:mana|mainile)";

export type Understood = { wish: Wish; tweaks: Tweaks; /** Something in the text was understood. */ any: boolean; };
export function understand(text: string, base: Wish): Understood {
  const s = " " + text.toLowerCase().normalize("NFD").replace(/[\u0300-\u0305\u0307-\u036f]/g, "").normalize("NFC").replace(/ă/g, "a").replace(/ё/g, "е").replace(/\s+/g, " ") + " ";
  const has = (re: string) => new RegExp(B + "(?:" + re + ")", "u").test(s), tweaks: Tweaks = {};
  const level = (Object.keys(LEVEL) as Level[]).find(l => has(LEVEL[l])), avoid: Goal[] = [], wanted: Goal[] = [];
  for (const g of Object.keys(WORDS) as Goal[]) {
    if (!has(WORDS[g])) continue;
    if (new RegExp(`${B}${NO} (?:[\\p{L}]+ )?(?:${WORDS[g]})`, "u").test(s)) avoid.push(g); else wanted.push(g);
  }
  let minutes: number | undefined;
  const n = Object.keys(NUM).sort((a, b) => b.length - a.length).join("|"), m = [...s.matchAll(new RegExp(`${B}(\\d{1,3}|${n})[ -]?(?:de )?(?:мин|min)`, "gu"))].map(x => /^\d/.test(x[1]) ? Number(x[1]) : NUM[x[1]]).filter(x => x >= MINUTES[0]);
  if (m.length) minutes = m[0]; else if (has("полчас|пол часа|half an hour|half hour|jumatate de ora")) minutes = 30; else if (has("час(?![\\p{L}])|an hour|one hour|o ora")) minutes = 60;
  const next = level ?? base.level;
  // Endurance (the owner's rule): more rounds, more work inside a round, starting tired. Rest is cut for professionals only.
  if (has(TIRED)) {
    tweaks.stamina = true; tweaks.push = true; tweaks.pace = "medium";
    if (next !== "amateur") tweaks.tire = TIRE_DEFAULT;
    if (next === "professional") tweaks.rest = 40;
    if (!minutes && base.minutes < MINUTES[1]) { minutes = base.minutes + (next === "amateur" ? 5 : 10); tweaks.more = true; }
  }
  if (has("быстр|взрыв|fast|speed|explosive|rapid|vitez")) tweaks.pace = "fast";
  if (has("медлен|спокойн|легк|slow|easy|light|lent|usor")) tweaks.pace = "slow";
  if (has(HANDS)) { tweaks.pace = "slow"; if (!wanted.length) wanted.push("jab", "straight"); }
  if (avoid.length) tweaks.avoid = avoid;
  const goals = [...new Set([...base.goals, ...wanted])].filter(g => !avoid.includes(g));
  return {
    wish: { level: next, minutes: minutes ? Math.min(MINUTES[1], Math.max(MINUTES[0], Math.round(minutes / 5) * 5)) : base.minutes, goals },
    tweaks, any: !!level || !!minutes || wanted.length > 0 || Object.keys(tweaks).length > 0
  };
}
