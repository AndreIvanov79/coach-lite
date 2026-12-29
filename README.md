# Coach Desk Lite

Telegram Mini App for coaches (bot [@coach_desk_lite_bot](https://t.me/coach_desk_lite_bot)): athletes, groups,
schedule and progress, with technique analysis of training videos done on the coach's own device by
[sport-coach-browser](https://andreivanov79.github.io/Sport-coach-browser/). Almost no backend: data lives in the
coach's Telegram CloudStorage; the bot (Telegram Serverless, later) keeps only athlete ↔ coach links.

Everything about the product, decisions and the work plan is in [SPEC.md](SPEC.md).

## Mini App (`miniapp/`)

React + Vite, no backend. The coach's data is kept in Telegram CloudStorage; changes that could not be sent wait
in an outbox on the device (Telegram DeviceStorage, else localStorage) and go out when the network is back.
Done so far: "Accept" screen, Self-training / Coach, RU/EN/RO, Telegram theme and BackButton,
"New analysis" → analyzer in the browser; a summary that comes back is previewed with readable names and saved
to "My progress" after a tap (`self_<n>` keys, ~10 summaries per key), with a chart of any figure and "Delete".
Saving to an athlete's card comes with athletes (step 4).
English is the default language; it is chosen on the first screen and in Settings and goes to the analyzer (`l=` in the link).
A workout can be dictated or typed in plain words (`lib/dictate.ts`): the keyboard's microphone on phones, the browser's
own recognition in Telegram Web. Workouts: round timer with spoken combinations, programs, own combinations, a week's total, and links
(`startapp=w1_…`, `miniapp/src/lib/workout.ts`) that a coach or a friend sends in an ordinary chat; the result goes back
the same way. The clock and the sounds run on the AudioContext (`lib/player.ts`). The words are recorded files
(`npm run voice`, licences in `miniapp/public/voice/LICENSES.txt`): Telegram's Android WebView has no speech synthesis.
`miniapp/public/{privacy,terms}.html` are short drafts (`CONSENT_VERSION = 0`); step 7 replaces them.

```sh
npm run dev            # http://localhost:5173/?mock — with a stand-in for Telegram (miniapp/test/telegram-mock.js)
                       #   options: &lang=ro &platform=tdesktop &theme=light &startapp=<summary> &version=6.4
npm run build          # miniapp/dist, ~70 KB gzip, relative paths
npm run qa             # browser check of every screen with the stand-in; screenshots in artifacts/miniapp
npm run dictionary     # rebuild shared/dictionary.json (names, units, tones) from ../../sport-coach-browser
```

**One app per sport.** The build also writes `/boxing/`, `/gym/` and `/rg/` (`miniapp/vite.config.ts`): small pages that
use the same files and say which app they are (`miniapp/src/lib/app.ts`). Each has a bot of its own (@fighting_technique_analyzer_bot, @fitnessgymtechnique_analyzer_bot, @rhythmic_gymnastic_analyzer_bot): its name, no
question about the sport, its analyzer; combinations, dictation and programs only in boxing, a plain interval timer in the
others. Bot names are in `shared/bots.json`; while one is `null`, links and the way back from the analyzer use the general bot.
A new bot must also be added to `RETURN_TARGETS` in the analyzer (`src/handoff/targets.ts`). Data is separate for every bot.

Publishing: `deploy/github-pages.yml` (copy to `.github/workflows/pages.yml`) builds and publishes
`miniapp/dist` on GitHub Pages; that URL is the bot's Main Mini App in BotFather.

## Browser version

The same pages work without Telegram: https://andreivanov79.github.io/coach-lite/boxing/, `/gym/`, `/rg/`. One code and one
interface; the thin layer that differs is `lib/browser.ts` (Back, sharing, installing, offline), `indexedKV` in `lib/cloud.ts`
(the diary in this browser) and the `.web` lines of the dictionaries. The diary moves between Telegram and the browser with
Settings → Copy of the diary. Details: SPEC.md 9.1. Check: `node scripts/qa-browser.mjs --analyzer ../sport-coach-browser/dist --gym set.webm`.

## Finding a workout and the agent

`lib/coach.ts` holds the coach's rules: levels, allowed moves, a check of any workout, a choice by rules (no model), and
drills for the analyzer's findings. The same file, as JavaScript (`npm run cloud`), runs in Telegram Serverless (`tgcloud/`):
`endpoints/compose.js` → `lib/agent.js` asks Claude Haiku 5.5, code checks the answer, mistakes go back once, and if that
fails the rules choose. Without the agent `lib/wish.ts` reads the person's words with a dictionary. Limits: 10 requests a day per person, 300 in all. Telegram's endpoints answer only a Mini App that
Telegram serves itself, so `tgcloud.jsonc` publishes `miniapp/dist` there; on GitHub Pages the app works without the agent.

First time: BotFather → bot → Serverless → CLI Access; `npx tgcloud login`; `cp secrets.example.js tgcloud/lib/secrets.js`
and put the Anthropic key there (git ignores the file). Then `npm run cloud:push`; put the printed address into
BotFather → Main Mini App. Try without the app:
`npx tgcloud run endpoints/compose '{ level: "amateur", minutes: 20, goals: [] }' --ctx '{ initData: { user: { id: 1 } } }'`.

## Programs

The programs in `miniapp/src/lib/workout.ts` are ours; no page's list is copied. The rules they follow came from reading:
teach straight punches before hooks, then defense and counters, then longer combinations
([West Point trainer's manual](https://archive.org/download/MManuals/UsArmyWestPointBoxingTrainersManual.pdf),
[NCBA coach manual](https://www.ncbaboxing.org/_files/ugd/22b546_9157f9cf4cce442481d5906947bb271b.pdf)); one task per round,
the last round repeats ([JabMaxx](https://jabmaxx.com/blog/heavy-bag-workout/)); 60-120 s rounds with 60 s rest for beginners
([FightPlans](https://fightplans.com/guides/boxing-conditioning-rounds-rest-fight-fitness)). A coach should review changes.
Amateur is the basic set of the [England Boxing Coaching Handbook, part 1](https://www.englandboxing.org/wp-content/uploads/2022/03/EB_Boxing-Coaching-Handbook-Part-1_v8-002.pdf). Endurance (the owner's rule):
more rounds, a push inside the round, starting tired; shorter rest only at the professional level.

## What is here now

| Path | What |
|---|---|
| `shared/summary.ts` | The analysis summary that travels back from the analyzer in `startapp` (≤512 chars): `toSummary`, `encodeSummary`, `decodeSummary`. |
| `shared/handoff.ts` | Links between the Mini App and the analyzer: `analyzerUrl`, `parseFragment`, `returnLinks`, `openLinkOptions`. |
| `miniapp/` | The Mini App (see above). |
| `scripts/qa-miniapp.mjs` | Browser check of the Mini App. |
| `shared/dictionary.json` | Names of exercises, figures and findings in RU/EN/RO, units and tones, generated from the analyzer (`npm run dictionary`). |
| `shared/fixtures/reports.json` | Numbers and finding codes from 9 real analyses (fitness, boxing, rhythmic gymnastics) for the tests. |

The analyzer keeps byte-identical copies of `summary.ts` and `handoff.ts` in `src/handoff/`. After changing
either file, copy it there; the test `the analyzer's copies are identical` checks this when the analyzer is at
`~/Dev/sport-coach-browser` (or set `ANALYZER_DIR`).

## Commands

Node 22.18 or newer.

```sh
npm install     # React, Vite, TypeScript, Playwright (for the browser check)
npm test        # node --test: summary codec, hand-off links, storage queue, profile, languages
npm run check   # tsc --noEmit for shared/ and miniapp/
```
