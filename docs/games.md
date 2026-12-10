# Theme games

Every theme has its own small arcade game. Visitors start it from the **Play**
button on the splash screen, the button in the header, the `game` button in the
fx row, or the `a` key. `Esc` quits from any screen. The **All games** button
beside the splash and header buttons opens a menu of every theme's game (see
[The overview menu](games/menu.md)).

- `internal/generator/templates/shared/games.js` — **SnoGame**, the shared engine
- `internal/generator/templates/shared/arcade.js` — the menu of all games
- `internal/generator/templates/themes/<theme>/game.js` — one game per theme
- `internal/generator/templates/themes/<theme>/game-thumb.jpg` — its picture in the menu
- `integrationtests/games/` — the Chrome test tools (`e2e.mjs`, `campaign.mjs`, `play.mjs`)
- `integrationtests/games/bots/<theme>.js` — the bot that plays a game's campaign

The engine owns the overlay, the loop, input, audio, effects, menus, the
three-level flow, the ending scene and the save cookie. A game only
describes its own world.

## Parts

- [Writing a game](games/writing.md) — rules, the ending, saves, the API, touch and music
- [The overview menu](games/menu.md) — the All games menu, blurbs and thumbnails
- [Testing](games/testing.md) — the Chrome test tools, smoke and playability tests
- [The games](games/catalog.md) — one spec per theme, the contract for its game
