# Taking part

There is nothing to install or build. Change a file, reload the page.

```bash
npm run demo        # an office full of made-up agents, http://localhost:4528
npm test            # about 20 seconds
```

Node 20 or newer. `npm test` opens one terminal window on Windows for a moment and closes it again.

## How it is laid out

Claude Code and Codex write down everything their agents do. The server reads those logs once a second, makes a short summary of every agent, and sends it to the page. The page turns that list into an office.

| Where | What |
|---|---|
| `server.js`, `launch.js` | The server, and what a click on the icon runs |
| `lib/watch.js` | Finds and follows the logs, and says what each agent is doing |
| `lib/logs/` | Reading Claude Code's and Codex's log formats |
| `lib/state.js`, `lib/http.js` | The summary, and the page's small API |
| `lib/firing.js`, `lib/stop/` | Fire, for each tool and system |
| `lib/swarm/` | The instructions for a swarm, opening a terminal, and rehearsals |
| `public/app.js` | Starts the page and moves it on for each picture |
| `public/crowd.js` | From the list of agents to desks |
| `public/state.js` | What the parts of the page share |
| `public/logic/` | Plain functions without a page: floor plan, routes, roles, lines, swarms |
| `public/desk/` | One desk and whoever sits there |
| `public/scene/` | The room, the lounge, the camera, light and effects |
| `public/ui/` | The bar, the panel, the windows, icons and sound |
| `install/` | The installers |

**Another robot?** `public/scene/characters.js` is the only file that draws them in the office. The icon and the pictures on GitHub come from `node tools/make-icon.js` and `node tools/make-banner.js`.

**Something new they can say?** `public/logic/lines.js`.

## Please keep

- No packages. three.js is the only one, and it is in `public/vendor` (`node tools/update-three.js` gets another version).
- Watching stays free: no tokens, nothing sent anywhere.
- Draw only while something moves. Call `kick()` when something changes, and return `true` from a `tick` only while it still moves.
- Things move by elapsed time, not per picture, and stand still for people who asked their system for less motion (`office.reduceMotion`).
- Fire never guesses. If a process can't be identified for sure, it says so and stops nothing.
- Add a test when you fix a bug or add something.

## Checks in a real window

These click through the office like a person would, in a demo office, and save pictures. They need Playwright:

```bash
npm install --no-save playwright && npx playwright install chromium
node tools/check-ui.js pictures       # hammer and fire
node tools/check-fun.js pictures      # cat, coffee, party, tests, sounds, day and night
node tools/check-swarm.js pictures    # Codex, swarms, zerging, the burn meter
node tools/measure.js                 # frame times, with the demo running
```

`node tools/say.js claude hire "zerg it"` plays a made-up chat into the running demo.
