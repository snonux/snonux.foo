[← Theme games](../games.md)

# Testing

Requirements: node 22 or newer and Chrome or Chromium (found at the usual
paths, or set `CHROME=/path/to/chrome`). Nothing is npm-installed. A missing
browser is a failed test run, never a pass.

```sh
# Develop: launch your game, start a level, run a snippet, take a screenshot.
node integrationtests/games/play.mjs mytheme --level=3 --shot=/tmp/l3.jpg
node integrationtests/games/play.mjs mytheme --eval=/tmp/bot.js
node integrationtests/games/play.mjs mytheme --serve     # play it yourself

# Playability: the theme's bot plays the whole campaign by input only.
node integrationtests/games/campaign.mjs mytheme --shots=/tmp/shots
node integrationtests/games/campaign.mjs --touch mytheme            # phone, landscape
node integrationtests/games/campaign.mjs --touch=portrait mytheme
node integrationtests/games/campaign.mjs --levels=3 --seed=4 mytheme # one level, another seed

# Smoke tests of the engine flow, on desktop and on a phone.
node integrationtests/games/e2e.mjs mytheme --shots=/tmp/shots
node integrationtests/games/e2e.mjs --touch mytheme --shots=/tmp/shots

# The phone layout: an emulated phone (landscape, or --touch=portrait).
node integrationtests/games/play.mjs mytheme --touch --shot=/tmp/phone.jpg
```

Without theme names `campaign.mjs` and `e2e.mjs` run every game;
`campaign.mjs` then fails for any theme that has no bot (`--allow-missing`
skips those instead). `mage gamesE2E`, `mage gamesTouchE2E` and
`mage gamesCampaign` run them for all games.

## Smoke tests and playability tests

The two kinds prove different things, and a game needs both.

**`e2e.mjs` is a smoke test of the engine flow.** It plays each level with a
random bot for 15 seconds to shake out exceptions and, where that bot does
not win (it usually does not), forces the win with `debug.win()` to check the
clear, unlock, ending and save flow. A pass says nothing about whether a
level *can* be won.

**`campaign.mjs` is the playability test.** Each theme has a bot in
`integrationtests/games/bots/<theme>.js`, one expression:

```js
({
    // Called every tick of play; returns that tick's input, as debug.step takes it.
    play: function (s, G, mem) { return { right: s.ball.x > s.paddle.x, a: true }; },
    // Optional negative control (default: do nothing): must lose level 1.
    fail: function (s, G, mem) { return { a: true }; },
    budget: 300   // optional: game seconds a level may take (default 360)
})
```

`s` (the game's state) and `G` (the engine) are read-only views: the bot may
read anything to steer, but a write throws, and a bot that calls `G.win`,
`G.die`, `G.loseLife`, `G.gameOver`, `G.addScore`, `G.addLife` or any
`SnoGame.debug` hook fails the run. No forced wins, no invulnerability, no
teleports, no edits to the world: only the buttons, the mouse and taps a
player has. `mem` is the bot's own scratch object, fresh for each level.

The run, per theme: fresh cookies and a seeded `Math.random` (`--seed`), the
game launched, level 1 started from the title by a real `Enter` (a real tap
with `--touch`), each level played to its natural end, a real `Enter`/tap on
LEVEL CLEAR to go on, so levels 1 → 2 → 3 → ending run without any
`debug.start`. A game over is retried from its own screen (`--retries`,
default 2). The ending must appear, animate and hold; LEVELS on it must lead
to the title with the campaign saved, and the save must survive a reload.
Then the negative control plays level 1 with `fail` and must reach a natural
game over with lives lost. Each level prints its result, game seconds, lives
lost and retries (`--json=file` writes them); a level over its budget, a
stalled or throwing bot, an engine error or a page error fails the theme
with a screenshot, and the exit status is nonzero.

The bot drives the logical buttons through `debug.step`, which is what the
keyboard and the touch pad feed; `e2e.mjs` and `e2e.mjs --touch` prove that
real key presses and real touches reach those buttons, and `campaign.mjs
--touch` does every menu step with real taps on an emulated phone (the game
then also runs its `G.isTouch()` variant).

Before a game is done: the campaign passes on desktop and on a phone in both
orientations, `e2e.mjs` passes both ways, and you have looked at
screenshots of all three levels and the ending (`--shots`): nothing overlaps
the HUD and the goal is readable.

## What e2e.mjs checks

`e2e.mjs` checks in real Chrome: all four launchers, `Esc`, real key
presses, a canvas that draws and keeps changing with no input, pause, music,
sound effects made by the game itself (the engine's own jingles do not
count), a random bot on all three levels without exceptions, the unlock
cookie, the ending (it opens after level 3 only, animates, stops the game and
leads to the title), the level select and the cookie's survival across a
reload. Its engine checks cover save parsing and the migration of old
ten-level saves, `debug.start(4)` not starting a fourth level, Enter on level
2's clear opening level 3, the ending's input delay, PLAY AGAIN and LEVELS,
a theme's `def.ending`, and cleanup after quit and relaunch.

`e2e.mjs --touch` turns Chrome into a phone (844x390 landscape and 390x844
portrait, touch screen, coarse pointer) and uses real touch events: the game
launches from a tap on the splash button; the pad is visible, inside the
viewport, at least 48 px per button and nowhere on the canvas or the close
button; every pad button holds its key while touched and only then; two
fingers hold two buttons; a full direction pad gives diagonals and follows a
sliding thumb; a tap on the canvas starts the level and, in play, puts
`SnoGame.mouse` under the finger; `✕` quits. It checks the pad against the
game's `def.touch`, and tries the `def.touch` options themselves on a stand-in
game. It does not judge whether the game is *fun* on a phone: play a level
with `--touch` screenshots in front of you, and on a real phone if you can.

`GAMES_GPU=1 node integrationtests/games/cpu.mjs [theme…]` measures what a
game costs: frame rate, JS time per frame and Chrome's CPU use on levels 1
and 3. A game should hold 60 fps at well under one core. Its cost is mostly
the canvas calls the browser has to rasterise, not its JS: keep a frame to a
few hundred calls, draw static scenery (walls, mazes, backdrops) once into an
offscreen canvas and blit it, batch same-coloured shapes into one path, and
avoid `shadowBlur` on anything drawn many times.

`play.mjs --eval` evaluates one expression in the page. The test hooks:

| | |
|---|---|
| `SnoGame.debug.start(level)` | jump straight into play (1..3; a higher level starts level 3) |
| `SnoGame.debug.step(n, input)` | run `n` ticks synchronously; `input` is `{left, right, up, down, a, b, codes: {KeyW: true}, mouse: {x, y, down, rdown}}` or a function `(i, s, G) => input`. A button held at the end of one call and the start of the next stays held (one `G.hit` edge, not one per call); `debug.start` forgets what was held |
| `SnoGame.debug.state()` | `{screen, level, lives, score, …}`; `screen` is `play`, `clear`, `over`, `victory`, … |
| `SnoGame.debug.s()` | the game's own state object |
| `SnoGame.debug.hold(on)` | `true` stops real time from ticking the game (frames still draw), so only `step` moves it; quit releases it |
| `SnoGame.debug.ending()` | while the ending is on screen: `{t, choice, shells, sparks, fireworks, title}`, else `null` |
| `SnoGame.debug.errors` | exceptions thrown by `init` / `update` / `draw` |
| `SnoGame.debug.win()`, `.lose()` | force a win or a game over: engine-flow smoke tests only, never proof of playability |

Because `step` runs faster than real time, a scripted bot can play a whole
level in milliseconds; `campaign.mjs` uses exactly this, which is why a
campaign bot is the way to show a level can be won.
