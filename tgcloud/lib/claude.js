// One call to Claude with a forced tool. The key is in lib/secrets.js, which is deployed but never committed.
import { fetch } from "sdk";
import { TOOL } from "./agent.js";
import { ANTHROPIC_API_KEY } from "./secrets.js";

export const MODEL = "claude-haiku-5-5";
export async function ask(system, messages) {
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "content-type": "application/json", "x-api-key": ANTHROPIC_API_KEY, "anthropic-version": "2023-06-01" },
    body: JSON.stringify({ model: MODEL, max_tokens: 1500, thinking: { type: "disabled" }, system, messages, tools: [TOOL], tool_choice: { type: "tool", name: TOOL.name } })
  });
  if (!res.ok) throw new Error("HTTP " + res.status);
  const block = ((await res.json()).content ?? []).find(b => b.type === "tool_use" && b.name === TOOL.name);
  return block ? { id: block.id, input: block.input } : null;
}
