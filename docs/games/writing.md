[← Theme games](../games.md)

# Writing a game

A game is one self-contained file that registers itself under its theme name.
`themes/breakout/game.js` is the reference implementation; read it first.

```js
(function () {
    'use strict';
    var G = window.SnoGame;

    function init(level) { return { /* fresh state for this level */ }; }
    function update(s, dt) { /* advance one tick; call G.win() / G.die() */ }
    function draw(s, ctx) { /* paint the whole 960x540 frame */ }

    G.register('mytheme', {
        title: 'MY GAME',
        blurb: 'One line that says what to do.',
        controls: ['← → move', 'SPACE jump'],          // 1-4 short lines
        levelNames: ['…', '…', '…'],                     // exactly three
        colors: { bg: '#000', fg: '#fff', accent: '#0ff', dim: '#888' },
        lives: 3,
        music: { /* see Music */ },
        init: init, update: update, draw: draw,
        hud: function (s) { return 'FUEL 80'; },       // optional, right side of the HUD
        cursor: 'none',                                // optional CSS cursor during a level
                                                       // (menus always show the pointer)
        touch: { a: 'JUMP', hide: ['up', 'down', 'b'] }, // optional touch pad setup (see Touch)
        ending: { title: 'CASE CLOSED', colors: ['#f33', '#fff'] } // optional (see The ending)
    });
})();
```

## Rules

1. **Three levels that differ.** `init(level)` gets 1..3: an introduction, a
   development and a finale. Each must add something (new enemy, hazard,
   layout, mechanic), not only raise a speed; the game's signature late
   mechanic or boss belongs in level 3. Build layouts from `G.rng(seed)` so a
   level is the same on every visit.
2. **Winnable and losable through play.** Every level needs a reachable goal
   that calls `G.win(bonus)`, and a way to fail that calls `G.die()` or
   `G.loseLife()`. Level 1 should take a new player about a minute; level 3
   should be a satisfying finale a casual player can still finish. Aim for
   1-3 minutes per level: the point of three levels is that people finish.
3. **Action first.** The player must be doing something every second.
4. **Sound.** Give every meaningful event a sound (`G.sfx` presets or your own
   `G.tone` / `G.noise`), and compose a `music` track that suits the theme.
5. **Physics where it fits**: gravity, inertia, bounce, momentum — integrate
   with `dt`, do not move things by fixed pixel steps per frame.
6. **Look like the theme.** Use the theme's palette (see its `theme.css`) and
   draw with canvas primitives; there are no image assets. Text uses the
   theme's own font through `G.text`.
7. **Always animate.** Something on screen must change every half second even
   if the player does nothing (the e2e test checks this).
8. **No state outside `s`.** `init` may be called at any time (title screen
   preview, every move of the level select, restart after death), so it must
   not play sounds or change the score. `draw` is also called on a state that
   `update` has never seen (title and intro screens). Module-level variables
   may only hold constants. Never touch the DOM, cookies, timers or `window`
   events.
9. **Keep the top 30 px clear** (`y < G.HUD`): the engine draws the HUD there.
10. **House style**: functions of about 30 lines (never above 50), comments that
    explain why, no dead code. Reserved keys: `Esc`, `Enter`, `P`, `M`.
11. **Playable on a phone.** Every game must be winnable with the touch pad
    and taps alone; see [Touch](#touch).

## The ending

Clearing level 3 does not show a plain banner: the engine opens the ending
scene. The game's `update` stops, its last frame stays behind (dimmed), and
fireworks go up over the title, the score and two buttons, **PLAY AGAIN**
(a new run from level 1) and **LEVELS** (the title screen). `← →` pick,
`ENTER` confirms, a tap on a button picks and confirms; for its first 1.2
seconds the scene ignores input so a held fire button cannot skip it. `Esc`
or `✕` quits as anywhere else. Pause, mute and the hidden-tab pause work as
on every screen, and quitting or relaunching leaves nothing of it behind.

A game gives the scene its own character with `def.ending`; every field is
optional and a game that declares nothing gets the fireworks in its colours.

```js
ending: {
    title: 'CASE CLOSED',        // the big line (default 'YOU WIN')
    text: 'The city sleeps.',    // a line under it
    colors: ['#f33', '#fff'],    // the firework palette (default: accent, fg, gold, pink)
    fireworks: true,             // false switches the engine's fireworks off
    draw: function (e, ctx, G) { // the theme's own scene, behind the fireworks
        // e.t: seconds since the scene opened; e.score, e.level;
        // e.data: a scratch object kept for the scene's lifetime;
        // e.rng: a seeded 0..1 generator
    }
}
```

`draw` is called every frame on top of the dimmed last frame of level 3 and
under the fireworks and the text, so keep it to the middle band (y 210-370
is covered by text less than the rest) or to large shapes. It runs only
after the real third-level goal; the same rules as `draw` apply (no sounds,
no state outside `e.data`, a few hundred canvas calls at most).

## Saves

The save is one cookie per game: `unlocked.hiscore.lastLevel.won`. A save
from the old ten-level campaigns is migrated, not thrown away: levels above 3
are capped at 3 (so a player who had got past level 3 finds all three open)
and the high score and the completed star stay. Anything malformed falls
back to a fresh save.

## The API

State and flow:

| | |
|---|---|
| `G.W`, `G.H`, `G.HUD`, `G.STEP`, `G.LEVELS` | 960, 540, 30, 1/60, 3 |
| `G.level`, `G.lives`, `G.score`, `G.t` | current level, lives left, run score, seconds played since the level's last `init` (it restarts after `G.die()`) |
| `G.win(bonus)` | level cleared; `bonus` is added to the score |
| `G.die()` | lose a life and restart the level from `init` (after a one-second freeze) |
| `G.loseLife()` | lose a life but keep playing; returns lives left (0 means the engine already showed game over) |
| `G.isTouch()` | true when the player is on the touch pad (see Touch) |
| `G.gameOver()` | end the run at once, whatever lives are left (a clock that ran out, a trace that completed) |
| `G.addScore(n)` | add to the score |
| `G.addLife(max)` | one extra life unless that would exceed `max` (default 5); never removes one; do not write `G.lives` yourself |

Lives are reset to `def.lives` at the start of each level. Set `lives: 1` for
one-hit games.

Input (logical buttons work with keyboard and the touch pad):

| | |
|---|---|
| `G.key.left/right/up/down` | held: arrows or WASD |
| `G.key.a` | held: Space, Z or J |
| `G.key.b` | held: X, K or Shift |
| `G.hit.left` … `G.hit.b` | true only on the tick the button went down |
| `G.down(code)`, `G.pressed(code)` | raw `KeyboardEvent.code`, e.g. `'KeyW'` vs `'ArrowUp'` for twin-stick games |
| `G.mouse.x/y` | pointer in canvas coordinates |
| `G.mouse.down`, `G.mouse.hit` | left button held / just pressed |
| `G.mouse.rdown`, `G.mouse.rhit` | right button |

A game that uses the mouse must still be fully playable with the keyboard.

## Touch

On a phone the engine goes
fullscreen and asks for landscape where the browser allows it, and adds an
on-screen pad. The pad never covers the playfield: in landscape the canvas
shrinks to leave a gutter on each side (direction pad left, action buttons
right), in portrait the canvas sits at the top with the pad below it. The
`✕` button quits. A tap anywhere but on the pad or `✕` confirms every menu
screen; on the title screen a tap on a level box (or ◀ ▶ on the pad) picks
that level, and a tap that only just misses a box does nothing.

A phone is any device whose main pointer is coarse, and also any visitor
whose last action was a finger on the screen (some phone browsers report a
fine pointer; a touch-screen laptop gets the pad when it is touched and
loses it for the next game once a key or mouse button is used).
`G.isTouch()` tells a game which it is: ask it in `init` if the game has a
slimmer phone variant, and never query `(pointer: coarse)` yourself. The HUD
and the title screen's small print are drawn larger on a phone.

While a game is open the page's own `requestAnimationFrame` callbacks (the
theme's animated backdrop) are parked and handed back on quit, so the
backdrop costs the game nothing.

The pad holds keys, so a game needs no touch code of its own:

| Pad | Sends | The game reads |
|---|---|---|
| direction pad | `ArrowLeft` `ArrowRight` `ArrowUp` `ArrowDown` | `G.key.left` … `G.key.down`, `G.hit.*` |
| **A** | `Space` | `G.key.a`, `G.hit.a` |
| **B** | `KeyX` | `G.key.b`, `G.hit.b` |

The direction pad is an 8-way stick: its corners give diagonals (two
directions held at once) and a thumb can slide from one direction to the next.
Each part of the pad follows its own finger, so holding a direction while
pressing A or B works. Buttons are at least 48 CSS px; only on a very small
phone held sideways (or with a `twin` pad on a small one) do they shrink, to 40
at the least, so that the canvas stays about 280 px wide.

`def.touch` tunes the pad; every field is optional, and a game that declares
nothing gets the full pad above.

```js
touch: {
    a: 'JUMP', b: 'BOMB',     // labels for the action buttons (keep them to ~5 letters)
    hide: ['up', 'down'],     // buttons this game does not use: left right up down a b
    dirs: 4,                  // one direction at a time instead of eight with diagonals
    twin: true                // twin-stick: see below
}
```

- **`hide`** every button the game ignores: fewer buttons are bigger targets
  and leave more room for the canvas. With `up` and `down` hidden the pad is
  two buttons side by side. A game played by taps on the canvas alone may
  hide all six: it then gets only the `✕` button and the largest canvas.
- **`dirs: 4`** is for grid and maze games. The default stick has eight 45°
  sectors, so a thumb a little off axis holds two directions at once; with
  `dirs: 4` each direction owns a full quarter and exactly one is held.
- **`twin: true`** is for twin-stick games that read the two halves of the
  keyboard apart. The left pad then sends `KeyW` `KeyA` `KeyS` `KeyD` (move)
  and a second direction pad on the right sends the arrow keys (fire); read
  them with `G.down('KeyW')` / `G.down('ArrowUp')`. `G.key.left` and friends
  are true for either pad, exactly as on the keyboard. A and B stay (above the
  right pad) unless hidden. Two pads cost canvas width in landscape, so hide
  A and B when the game can do without them.

A finger on the canvas is the mouse: `G.mouse.x/y` jump to it, `G.mouse.down`
is true while it rests and `G.mouse.hit` on the tick it lands. What a phone
does not have:

- **No hover.** `G.mouse.x/y` only change while a finger is down, and they
  jump rather than glide. Do not require the pointer to be moved somewhere
  before a click; a tap must aim and act at once.
- **No right button.** `G.mouse.rdown` / `G.mouse.rhit` never fire. Anything
  on the right button must also be on A or B.
- **No other keys.** Only the codes in the table (plus W A S D with `twin`)
  exist. `P` and `M` are missing too; a game paused by a hidden tab resumes
  on a tap.
- **Less room.** The canvas is about 580x326 CSS px on a phone held sideways
  and as small as 390x219 on one held upright, where everything is drawn at
  40% size. Anything the player must read during play should be 20 px or
  more in canvas units, and nothing should hinge on a one-pixel detail.

The `controls` lines on the title screen are the only instructions a player
gets, so name the pad buttons there next to the keys (`SPACE / A jump`), using
the labels given in `def.touch`. The engine's own hints already say `TAP`
instead of `ENTER` on a phone.

Helpers:

| | |
|---|---|
| `G.clamp(v, lo, hi)`, `G.lerp(a, b, t)`, `G.dist(ax, ay, bx, by)` | math |
| `G.rnd(a, b)`, `G.pick(arr)` | unseeded random (effects, AI jitter) |
| `G.rng(seed)` | returns a seeded `() => 0..1` generator (level layouts) |
| `G.aabb(a, b)` | overlap of two `{x, y, w, h}` rectangles |
| `G.circ(ax, ay, ar, bx, by, br)` | overlap of two circles |
| `G.circRect(cx, cy, r, rx, ry, rw, rh)` | circle against rectangle |
| `G.closestOnSeg(px, py, ax, ay, bx, by)` | `{x, y, t}` nearest point on a segment |
| `G.tileMove(body, dt, tileSize, solid)` | moves `{x, y, w, h, vx, vy}` against a tile grid; `solid(tx, ty)` returns whether a tile blocks; sets `body.ground`, `body.ceil`, `body.wall` (-1/0/1) |

Notes on `G.tileMove`: `solid` is called with negative and out-of-range tile
indices, so bounds-check inside it. `body.ground` is true whenever the body
stands on a tile; `ceil` and `wall` only on the tick it ran into one. Never
place a body inside a solid tile (spawning, tiles that turn solid): it is
pushed out by its leading edge and will jump. The helper knows only solid
tiles — one-way and moving platforms are the game's own job (move the body
with the platform, and treat a one-way tile as solid only while the body is
falling and its feet were above the tile's top on the previous tick).

Effects (all in world coordinates; set `G.cam.x/y` if your world scrolls and
subtract it yourself when drawing):

| | |
|---|---|
| `G.burst(x, y, {n, color, speed, life, size, gravity, angle, spread, drag})` | particles |
| `G.popup(x, y, text, color)` | floating score text |
| `G.shake(magnitude, seconds)`, `G.flash(color, seconds)` | screen shake / flash |
| `G.text(str, x, y, {size, color, align, bold, glow, max, baseline})` | text in the theme font |
| `G.font(px, bold)` | CSS font string, for `ctx.font` |

Sound:

| | |
|---|---|
| `G.sfx(name)` | presets: `shoot laser boom bigboom jump coin power hit hurt bounce blip click alarm splash thrust win over` |
| `G.tone(freq, dur, {type, vol, slide, delay, attack})` | one oscillator note; `slide` glides to that frequency |
| `G.noise(dur, {vol, freq, slide, filter, q, delay})` | filtered noise: explosions, wind, engines |

The engine already plays `hurt` on a lost life, `win` on a cleared level and
`over` on game over. Do not call a sound every tick: gate continuous sounds
(engines, alarms) with a timer.

## Music

Sixteen steps make a bar. `prog` gives one chord root (a scale degree) per bar;
the pattern strings loop on their own length.

```js
music: {
    bpm: 126,                 // later levels play 2% faster each
    root: 45,                 // MIDI note of the bass register (45 = A2)
    scale: 'mixolydian',      // major minor dorian phrygian lydian mixolydian
                              // harmonic pentatonic majorpenta blues whole
    prog: [0, 3, 4, 0],
    bass: 'x..x..x.x..x.o..', // x = chord root, o = octave above, 5 = perfect fifth
    lead: ['4.4.7.4.2...4...', '5.5.7.5.3...2...'],   // scale degrees in base 36
                              // (0-9, a-z), '.' = rest, '-' = hold the note
    arp:  '0121',             // chord tones 0-3 on every step ('.' = rest)
    drums: { k: 'x...x...x...x...', s: '....x.......x...', h: 'x.x.x.x.x.x.x.x.' },
    leadWave: 'square', bassWave: 'triangle', arpWave: 'square', leadOct: 2
}
```

The bass and the arp follow `prog`; the lead does not — its degrees are
absolute in the scale, so write it to fit the chords. Arp tones are stacked
thirds (root, third, fifth, octave) in seven-note scales and neighbouring
scale tones in the five- and six-note ones. The tune starts on the title
screen and restarts with each level.

Write a tune that fits: the lead should be at least four bars and must not be
a copy of another game's.
