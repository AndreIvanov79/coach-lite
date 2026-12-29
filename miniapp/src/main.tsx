import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App.tsx";
import { setWeb } from "./lib/app.ts";
import { startBrowser } from "./lib/browser.ts";
import { launchedByTelegram, loadTelegram } from "./lib/telegram.ts";
import "./index.css";

async function start() {
  // Dev server only: ?mock stands in for Telegram (miniapp/test/telegram-mock.js). Removed from the built app.
  if (import.meta.env.DEV && new URLSearchParams(location.search).has("mock")) await import("../test/telegram-mock.js");
  // One app, two entrances: opened by Telegram or in a plain browser (lib/browser.ts).
  if (launchedByTelegram()) await loadTelegram(); else { setWeb(true); startBrowser(); }
  createRoot(document.getElementById("root")!).render(<StrictMode><App /></StrictMode>);
}
void start();
