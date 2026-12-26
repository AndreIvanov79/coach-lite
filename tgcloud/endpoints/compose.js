// Called by the Mini App: Serverless.call("compose", { level, minutes, goals, text, lang }). Telegram has checked who asks.
// Nothing about the person is stored or sent to the model: only a counter per day, which expires by itself.
import { EndpointError, kv } from "sdk";
import { validateWish } from "../lib/coach.js";
import { run } from "../lib/agent.js";
import { ask } from "../lib/claude.js";

const PER_PERSON = 10, PER_DAY = 300; // together a ceiling on what the model can cost in a day
export default async function (input, ctx) {
  const wish = validateWish(input);
  if (!wish) throw new EndpointError("Bad request", { code: "BAD_REQUEST" });
  const day = new Date().toISOString().slice(0, 10), ttl = 172800;
  if (await kv.incr(`compose:${day}:${ctx.initData.user.id}`, 1, { ttl }) > PER_PERSON) throw new EndpointError("Daily limit", { code: "LIMIT" });
  if (await kv.incr(`compose:${day}:all`, 1, { ttl }) > PER_DAY) throw new EndpointError("Daily limit", { code: "LIMIT" });
  const text = typeof input.text === "string" ? input.text.slice(0, 300) : "", lang = ["en", "ru", "ro"].includes(input.lang) ? input.lang : "en";
  return run(wish, text, lang, ask);
}
