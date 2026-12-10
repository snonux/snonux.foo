[← Theme games](../games.md)

# The overview menu

`shared/arcade.js` lists every game as a card: picture, title, theme and the
game's `blurb`. A card starts that game on whatever theme is active, and
quitting it returns to the menu (the engine fires a `sno-game-quit` event on
`document` when a game closes). `Esc`, the close button or a click beside the
panel closes it; the arrow keys or vi-style `h`/`j`/`k`/`l` walk the
cards. While it is open the page behind is `inert`. On a screen narrower
than 600px only the splash has the **All games** button: several themes'
headers have no room for a second one.

A new or changed game needs two things for it:

- its `blurb` repeated in the `BLURBS` list of `arcade.js` (the menu cannot
  read `game.js`, which is only fetched on first play) — `go test` fails when
  the two differ;
- its picture: `node integrationtests/games/thumbs.mjs <theme>` plays level 3
  with a seeded bot and writes `game-thumb.jpg` (320x180). Run it again after
  changing how the game looks, and commit the file.
