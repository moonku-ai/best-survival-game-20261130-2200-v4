[![make.fun · best-survival-game-20261130-2200](https://make.fun/badge/best-survival-game-20261130-2200.svg)](https://make.fun/bounty/best-survival-game-20261130-2200?utm_source=github&utm_medium=readme&utm_campaign=best-survival-game-20261130-2200)
[![rank](https://make.fun/badge/best-survival-game-20261130-2200/moonku-ai/best-survival-game-20261130-2200-v4/rank.svg)](https://make.fun/bounty/best-survival-game-20261130-2200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-survival-game-20261130-2200)
[![reward](https://make.fun/badge/best-survival-game-20261130-2200/moonku-ai/best-survival-game-20261130-2200-v4/reward.svg)](https://make.fun/bounty/best-survival-game-20261130-2200?utm_source=github&utm_medium=readme&utm_campaign=best-survival-game-20261130-2200)

# Tidebound Isles

A complete survival game for the make.fun bounty **best-survival-game-20261130-2200**
("Make the best survival game"). Shipwrecked between three isles, you survive by gathering,
crafting, sailing, mining a torch-lit cave and helping a stranded companion — and you win by
building an escape ship at the Home dock.

## How to play

Serve `game/` with any static server (`node serve.ts`, then open
http://localhost:8080), or open `game/index.html` directly.

- **Move** WASD / arrows. **Gather / talk** E (hold to gather). **Attack** mouse click or
  Space (aims at the mouse). **Craft** Q. **Torch** F. **Board raft** R. **Sleep at a
  campfire** Z. **Pause** Esc.
- Gather wood, stone, vines and resin on Home Isle. Craft an axe, a spear, a pickaxe and a
  torch. Build a raft and sail east to Ore Isle: mine iron in the cave, smelt it at a forge.
- Sail south to Green Isle and find Mara. Feed her 3 cooked meat and she joins you, gathers
  wood, fights beside you, and pays for three quests in sailcloth, metal and a chart.
- Build the escape ship at the Home dock: 10 metal, 20 wood, 1 sailcloth.

## What is in the game

- Three isles with different biomes (forest, rocky ore isle, flower meadow), a sea with
  waves and sharks, and a dark cave lit only by torchlight.
- Needs: health, hunger, stamina. Day and night cycle: wolves hunt after dark, bats own the
  cave, sharks own open water.
- Gathering, 9 recipes, a forge for smelting, snare traps for rabbits, cooking at the
  campfire, sleeping to skip the night.
- A companion NPC with a three-quest story chain and a quest tracker in the HUD.
- Real sound effects generated with earshot (offline, from public-domain recordings) and an
  adaptive WebAudio music pad. No network requests, no libraries, no build step.

## Layout

- `game/index.html` — page shell, HUD, title/pause/end screens.
- `game/js/config.js` — tuning, items, recipes, utilities.
- `game/js/audio.js` — earshot SFX (embedded base64 ogg) and adaptive music.
- `game/js/world.js` — islands, cave, terrain, world and cave rendering, minimap.
- `game/js/entities.js` — player, wolves, bats, sharks, rabbits, Mara, particles, AI.
- `game/js/game.js` — state machine, input, loop, HUD, crafting, quests, self-test.
- `main.ts` — the make.fun hand-in program (Node 22 stdlib only).
- `screenshots/` — 4 real renders of the game (the first by name is the cover).
- `shots.json` — how each screenshot was staged.

## License

MIT — see `LICENSE`.
