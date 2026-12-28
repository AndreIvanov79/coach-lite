import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";

const { version } = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as { version: string };

// Strict CSP only in the built app: the dev server injects inline scripts for hot reload.
// No network at all apart from Telegram's own script: the data goes through Telegram.WebApp.CloudStorage.
const csp: Plugin = {
  name: "csp",
  apply: "build",
  transformIndexHtml: html => html.replace("<head>", `<head>\n    <meta http-equiv="Content-Security-Policy" content="default-src 'self'; script-src 'self' https://telegram.org; media-src 'self' blob:; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; font-src 'self'; frame-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'">`)
};

// The same build for each sport's own bot: /boxing/, /gym/, /rg/ are pages that say which app they are (src/lib/app.ts)
// and take the files from the folder above. Nothing is copied, so all four are always of one version.
const APPS = { boxing: "Boxing Coach", gym: "Fitness Coach", rg: "Rhythm Coach" };
const sports: Plugin = {
  name: "sports",
  apply: "build",
  closeBundle() {
    const dist = new URL("dist/", import.meta.url), html = readFileSync(new URL("index.html", dist), "utf8");
    for (const [app, title] of Object.entries(APPS)) {
      mkdirSync(new URL(app + "/", dist), { recursive: true });
      writeFileSync(new URL(app + "/index.html", dist), html.replace("<html", `<html data-app="${app}" data-root="../"`).replace(/<title>.*?<\/title>/, `<title>${title}</title>`).replaceAll('="./', '="../'));
    }
  }
};

export default defineConfig({
  root: new URL(".", import.meta.url).pathname,
  // Relative paths: the same build works at /coach-lite/ on GitHub Pages and at any other path.
  base: "./",
  plugins: [react(), csp, sports],
  define: { __APP_VERSION__: JSON.stringify(version) },
  build: { outDir: "dist", emptyOutDir: true, target: "es2020", assetsInlineLimit: 0 },
  server: { host: true }
});
