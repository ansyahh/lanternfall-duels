# 🏮 Lanternfall Duels

[![make.fun](https://make.fun/badge/best-card-game-20261218-0000.svg)](https://make.fun/bounty/best-card-game-20261218-0000)
[![rank](https://make.fun/badge/best-card-game-20261218-0000/ansyahh/lanternfall-duels/rank.svg)](https://make.fun/bounty/best-card-game-20261218-0000)
[![reward](https://make.fun/badge/best-card-game-20261218-0000/ansyahh/lanternfall-duels/reward.svg)](https://make.fun/bounty/best-card-game-20261218-0000)

An original three-lane card battler that plays offline in a desktop browser
from its own static files — built for the
[make.fun "Make the best card game" bounty](https://make.fun/bounty/best-card-game-20261218-0000).

**Three lanes. Four suits. One bell.** Spend lanterns to place Ember, Tide,
Leaf and Star allies across the Harbour, the Rooftops and the Observatory,
chain same-suit combos, then ring the bell: the keeper answers, the lanes
clash, and whatever gets through burns the keeper on the other side. Beat
three keepers — Pell the Dockside Riddler, Sister Bramble and the Last
Lamplighter — choosing a boon after each victory, before your own light
goes out.

## How to play

| Input | Action |
| --- | --- |
| Click a card, then a glowing lane | Play an ally into that lane, or aim a spell at it |
| 🔔 Ring the Bell button / E | End your round — the keeper answers, then lanes clash |
| Keys 1–8 | Select a card from your hand |
| ← / → + Enter | Choose a lane and play the selected card |
| H / M / R | Help / mute / restart the night |

## The rules that make it a duel

- **Suit wheel**: Ember scorches Leaf, Leaf drinks Tide, Tide douses Ember —
  the winning suit clashes at **+2 power**. Star stands outside the wheel:
  never the bonus, but it arrives wrapped in 1 shield.
- **Combos**: chain cards of one suit in a round — chained allies arrive
  +1/+1, chained spells draw a replacement, and the score climbs.
- **Lanes matter**: Harbour clash survivors mend 2, hitting a keeper from
  the Rooftops draws a card, Observatory allies clash at +1 power.
- **Readable cards**: every card shows its lantern cost, suit, power (red
  disc), health (green disc), shield and rules text; the keeper's hand,
  both life totals, lanterns, combo and a duel log are always on screen.
- **A keeper that thinks**: the AI prices every affordable card in every
  lane — suit advantage, clean trades, unopposed burn and lethal — before
  it commits.
- **A campaign**: three keepers with rising life and shield, a choice of
  three boons after each win (Bright Wick, Deep Satchel, Gilded Edge,
  Warm Hearth), and full win and loss screens.
- **Feel**: synthesized plucks, clash bursts, floating damage, screen
  shake and swaying harbour lanterns — no image or audio assets at all,
  every portrait is drawn in code.

## Run it

Serve the folder with any static server and open `game/index.html`, or just
open that file in desktop Chrome. No network, no build step.

`node main.ts` hands the game in: it copies `game/` and `screenshots/` to
the output directory and writes `dossier.json` with the vendored make.fun
library (`MAKEFUN_OUTPUT_DIR` stands in for `/output` outside the grader).

## Layout

- `game/src/cards.js` — the 21-card pool, suit wheel, lanes, keepers, boons
- `game/src/main.js` — duel engine, keeper AI, clash resolution, canvas
  rendering, input, synthesized sound, screenshot staging
- `game/index.html`, `game/style.css` — the offline shell
- `main.ts` — the hand-in program; `vendor/makefun-game.ts` is the kit's
  library, unchanged
- `screenshots/` — title, mid-duel table, the clash, and the victory screen,
  all real renders of the game's own code

## License

MIT — see `LICENSE`.
