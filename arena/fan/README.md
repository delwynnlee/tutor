# Fan sets in the Arena

> **Fan-made, unofficial cards.** Leá Monde is a fan set inspired by *Vagrant Story*. It is not Magic: The Gathering
> content and is not affiliated with, endorsed or approved by Wizards of the Coast or Square Enix. Magic: The Gathering is
> a trademark of Wizards of the Coast. Vagrant Story is a trademark of Square Enix. The cards are here for playtesting and
> AI evaluation only.

The Arena can play **Leá Monde** (code `VST`, playtest build v0.3): 120 cards and six 40-card playtest decks from
[delwynnlee/vagrant-story-mtg](https://github.com/delwynnlee/vagrant-story-mtg).

The fan cards are kept apart from the official ones and marked everywhere they appear:

- They are only in their own card pool (the **Leá Monde · Fan** chip in the Arena's *Cards* row). They are never in *All cards*, and you can't use them in Commander.
- Set chips, deck tiles, the deck library (**Fan** filter), the card inspector and the game screen all carry an orange **Fan** tag. The set note shows the disclaimer.
- The card inspector links to the fan repository instead of Tutor's Scryfall search, because Scryfall has no fan cards.

## Files

| File | What it is |
| --- | --- |
| `vst.json` | Card text in Oracle style, rarity and collector number, and the six playtest decks. **Generated; don't edit by hand.** |
| `vst/<ID>.webp`, `vst/<ID>-art.webp` | Card fronts (488 px wide) and illustration crops, made from the fan repository's built fronts. |
| `build_vst.py` | Rebuilds `vst.json` and the images from a checkout of the fan repository. |
| `run-matches.js` | Headless AI vs AI matches with the fan decks, logged for evaluation. |
| `../vst.js` | Rules for the 80 cards whose text the engine can't read on its own. The other 40 compile from their text. |
| `../matchlog.js` | The match-log format (JSON, JSON Lines, CSV), shared by the browser and Node. |

### Rebuilding after a new fan build

```sh
python3 arena/fan/build_vst.py ../vagrant-story-mtg   # needs Pillow
```

After rebuilding:

1. Run `node arena/fan/run-matches.js -n 2 --quiet` to check that every card still compiles and the games run.
2. If a card's text changed, update its entry in `vst.js`.
3. Bump `fan/vst.json?v=` in `arena/index.html` so browsers fetch the new file.

## Watching AI matches

1. In the Arena, pick **Leá Monde · Fan** under *Cards*.
2. Choose two playtest decks, or use *Build one* for decks generated from the set.
3. Press **Watch AI vs AI** to watch one game, or **Simulate 100 games** to see win rates. Any square in the results opens that game.

You can also link to a matchup directly, for example `arena/#a=s.vst.c.gw&b=s.vst.c.br`. The deck keys are
`s.vst.c.gw`, `s.vst.c.rg`, `s.vst.c.wu`, `s.vst.c.br`, `s.vst.c.br-c` and `s.vst.c.ub`.

## Exporting logs for evaluation

| Where | Button | You get |
| --- | --- | --- |
| Game log panel (watching or playing) | **JSON** | One game as an `arena-match-log/1` record. |
| Game log panel (watching or playing) | **Text** | The log as text. |
| Game log panel (watching or playing) | **Copy** | The log, copied to the clipboard. |
| After *Simulate 100 games* | **Games (CSV)** | One row per game. |
| After *Simulate 100 games* | **Full logs (JSONL)** | One full record per line. |
| After *Simulate 100 games* | **Card stats (CSV)** | Each card's games, wins and win rate when cast. |

The simulation runs without logs to stay fast. To export, each game is replayed from its seed, which gives the same game,
with the log on.

From the command line:

```sh
node arena/fan/run-matches.js                        # every pairing of the six decks, 10 games each, seats alternating
node arena/fan/run-matches.js --a gw --b br -n 100   # one pairing
node arena/fan/run-matches.js --seed 7 --text        # fixed seeds (repeatable runs) plus one .txt log per game
```

This writes `games.jsonl`, `games.csv`, `cards.csv` and `summary.json` to `match-logs/<date-time>/`, or to the folder you
give with `--out`.

### Record format (`arena-match-log/1`)

| Field | Contents |
| --- | --- |
| `seed`, `first`, `format` | Everything needed to replay the game. The engine is deterministic: `Arena.createGame({ decks, seed })` with the same two lists plays the same game. |
| `winner`, `winnerName`, `reason`, `turns` | Who won, how (`life`, `decked`, …), and on which turn. Both players' turns are counted. |
| `fan` | `true` when either deck has fan cards. |
| `decks[]` | `key`, `name`, `archetype` (the AI persona), `colors`, `fan`, `set`, and `cards` as `[[count, name], …]`. |
| `players[]` | `persona`, final `life`, `mulligans`, `kept`, `stats` (`cast`, `damage`, `kills`, `gained`, `landsPlayed`), and `cards`: each card's casts, land drops and ability activations. |
| `log[]` | Every event: `turn`, `who` (seat), `k` (kind: `cast`, `attack`, `block`, `damage`, `die`, …) and `text`. |
| `extra` | In the browser: the page `url` that reopens the game. A game against the AI also records your answers. |

## How the engine plays the fan mechanics

Most cards play exactly as written. A few are approximated where the engine has no matching rule; `vst.js` notes each one.

| Card or mechanic | How the engine plays it |
| --- | --- |
| **Exert** | You choose as the creature's attack trigger resolves, which is still before blockers. An exerted creature skips its controller's next untap step. The AI exerts when it can afford to lose that creature as a blocker. |
| **"Tap up to one target creature"** | Only an opponent's creature can be targeted. |
| **Rearguard Recruiter** | Checks for a creature that attacked this turn and is still equipped. |
| **Last-Gate Bombardier** | "At the beginning of your postcombat main phase" triggers as combat ends. |
| **Cantor of the Bell Tower** and **Gallery Bellringer** | "Whenever one or more creatures … deal combat damage" triggers once per turn. |
| **Gemsetter's Loupe** | The granted "{1}, {T}: loot" is activated from the Loupe and taps the equipped creature. |
| **Limestone Quarry** | Becomes a 5/5 Golem creature with trample, but not an artifact. Its own mana can't pay to animate it. |

One engine change came with the fan set: `forcedBlocks` in `engine.js` now supports "target creature blocks this creature this combat if able" (`a.tf.forceBlock`), for Ridgeback Bull.

### AI limits worth knowing when you read the logs

- Equipment with small static bonuses is often left unequipped: the AI judges equipment only by its static bonus. Gemsetter's Loupe, for example, looks like a +0/+1.
- The sacrifice outlets (Ossuary Tithekeeper, Pyre Detail Captain, Soul-Tithe Collector) are used on creatures that are about to die in combat, and on small tokens after combat. Grimoire of Tithes is used on spare tokens and cheap creatures in the second main phase.
