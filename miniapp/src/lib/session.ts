// Builds the storage. In a browser: a database of this browser. For a Telegram user: CloudStorage for data, DeviceStorage (or localStorage) for the outbox.
import { Store, browserKV, deviceKV, indexedKV, telegramKV } from "./cloud.ts";
import { APP, WEB } from "./app.ts";
import { atLeast, tgUser, webApp } from "./telegram.ts";

export class OldTelegramError extends Error {}

export async function openStore(): Promise<Store> {
  if (WEB) {
    const kv = indexedKV("coach-lite-" + (APP ?? "general"));
    await kv.keys(); // a browser that forbids storage says so here, not after the first set
    const own = new Store(kv, browserKV(null), { maxKeys: Infinity });
    await own.init();
    return own;
  }
  const app = webApp();
  if (!app?.CloudStorage || !atLeast("6.9", app)) throw new OldTelegramError("CloudStorage needs Bot API 6.9");
  const local = app.DeviceStorage && atLeast("9.0", app) ? deviceKV(app.DeviceStorage) : browserKV((() => { try { return localStorage; } catch { return null; } })());
  // One outbox per Telegram account and bot: the Mini Apps share this site's localStorage, but each bot has a cloud of its own.
  const store = new Store(telegramKV(app.CloudStorage), local, { outboxKey: "cdl_outbox_" + (APP ? APP + "_" : "") + (tgUser()?.id ?? 0) });
  await store.init();
  return store;
}
