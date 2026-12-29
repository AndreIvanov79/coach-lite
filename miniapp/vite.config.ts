import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";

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
const NAME = "Coach Desk Lite", APPS = { boxing: "Boxing Coach", gym: "Fitness Coach", rg: "Rhythm Coach" };
const linked = (html: string, title: string, icons: string) => html.replace(/(apple-mobile-web-app-title" content=")[^"]*/, "$1" + title)
  .replace("</head>", `  <link rel="manifest" href="./manifest.webmanifest" />\n    <link rel="icon" type="image/png" sizes="192x192" href="${icons}icon-192.png" />\n    <link rel="apple-touch-icon" href="${icons}apple-touch-icon.png" />\n  </head>`);
const manifest = (name: string, icons: string) => JSON.stringify({
  id: "./", name, short_name: name, start_url: "./", scope: "./", display: "standalone", background_color: "#17212b", theme_color: "#17212b", categories: ["sports", "health", "fitness"],
  icons: [[192, "icon", "any"], [512, "icon", "any"], [512, "maskable", "maskable"]].map(([size, file, purpose]) => ({ src: `${icons}${file}-${size}.png`, sizes: `${size}x${size}`, type: "image/png", purpose }))
}, null, 2);
const sports: Plugin = {
  name: "sports",
  apply: "build",
  closeBundle() {
    const dist = new URL("dist/", import.meta.url), html = readFileSync(new URL("index.html", dist), "utf8");
    for (const [app, title] of Object.entries(APPS)) {
      mkdirSync(new URL(app + "/", dist), { recursive: true });
      writeFileSync(new URL(app + "/index.html", dist), linked(html, title, `../icons/${app}/`).replace("<html", `<html data-app="${app}" data-root="../"`).replace(/<title>.*?<\/title>/, `<title>${title}</title>`).replaceAll('="./assets', '="../assets'));
      writeFileSync(new URL(app + "/manifest.webmanifest", dist), manifest(title, `../icons/${app}/`));
    }
    writeFileSync(new URL("index.html", dist), linked(html, NAME, "./icons/general/"));
    writeFileSync(new URL("manifest.webmanifest", dist), manifest(NAME, "./icons/general/"));
    // The browser version works without a network (src/sw.js): everything but the icons, under the name of its contents.
    const files = readdirSync(dist, { recursive: true, withFileTypes: true }).filter(f => f.isFile()).map(f => (f.parentPath + "/" + f.name).slice(dist.pathname.length).replace(/^\//, "")).filter(f => !f.startsWith("icons/")).sort();
    const hash = createHash("sha256"); for (const f of files) hash.update(f).update(readFileSync(new URL(f, dist)));
    writeFileSync(new URL("sw.js", dist), readFileSync(new URL("src/sw.js", import.meta.url), "utf8").replace("VERSION,", JSON.stringify(hash.digest("hex").slice(0, 12)) + ",").replace("FILES.map", JSON.stringify(files) + ".map"));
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
