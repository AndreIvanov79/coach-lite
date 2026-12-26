// Writes the shared rules as plain JavaScript for Telegram Serverless: it runs neither TypeScript nor npm packages.
// Usage: node scripts/cloud.mjs   (part of npm run cloud:push)
import fs from "node:fs";
import { stripTypeScriptTypes } from "node:module";
export function generate(name) {
  const source = fs.readFileSync(new URL(`../miniapp/src/lib/${name}.ts`, import.meta.url), "utf8");
  const code = stripTypeScriptTypes(source, { mode: "strip" }).replace(/from "\.\/(\w+)\.ts"/g, 'from "./$1.js"').replace(/[ \t]+$/gm, "").replace(/\n{3,}/g, "\n\n");
  return `// Generated from miniapp/src/lib/${name}.ts by scripts/cloud.mjs. Do not edit.\n` + code;
}
if (process.argv[1]?.endsWith("cloud.mjs")) for (const name of ["workout", "coach"]) fs.writeFileSync(new URL(`../tgcloud/lib/${name}.js`, import.meta.url), generate(name));
