#!/usr/bin/env node
/* Headless AI vs AI matches with the Leá Monde FAN decks (unofficial cards, not Magic: The Gathering content), logged for evaluation.

     node arena/fan/run-matches.js                       every pairing of the six fan decks, 10 games each (both seats)
     node arena/fan/run-matches.js --a gw --b br -n 50   one pairing, 50 games
     node arena/fan/run-matches.js --seed 7 --out logs   a fixed base seed (the same games every run) and an output folder
     node arena/fan/run-matches.js --mirror --text       include mirror matches; also write each game's log as text

   Writes, in --out (default match-logs/<date-time>):
     games.jsonl   one full record per game (arena-match-log/1: seed, both lists, personas, result, totals, card activity, every log line)
     games.csv     one row per game
     cards.csv     each card: games where it was cast, and its player's win rate in those games
     summary.json  wins for each pairing, and the command that made the run
   Any game can be replayed in Node with Arena.createGame({ decks, seed }) or watched in the browser from its seed. */
'use strict';
const fs = require('fs');
const path = require('path');

const AR = path.resolve(__dirname, '..');
global.self = global;
const A = require(path.join(AR, 'engine.js'));
global.Arena = A;
require(path.join(AR, 'msh.js'));
require(path.join(AR, 'vst.js'));
const LOG = require(path.join(AR, 'matchlog.js'));

/* ---------- Arguments ---------- */
const argv = process.argv.slice(2);
const opt = { n: 10, seed: null, out: null, a: null, b: null, mirror: false, text: false, quiet: false };
for (let k = 0; k < argv.length; k++) {
  const x = argv[k], next = () => argv[++k];
  if (x === '-n' || x === '--games') opt.n = Math.max(1, parseInt(next(), 10) || 1);
  else if (x === '--seed') opt.seed = parseInt(next(), 10) >>> 0;
  else if (x === '--out') opt.out = next();
  else if (x === '--a') opt.a = next();
  else if (x === '--b') opt.b = next();
  else if (x === '--mirror') opt.mirror = true;
  else if (x === '--text') opt.text = true;
  else if (x === '--quiet') opt.quiet = true;
  else if (x === '-h' || x === '--help') { console.log(fs.readFileSync(__filename, 'utf8').split('*/')[0].replace(/^#!.*\n\/\* ?/, '')); process.exit(0); }
  else { console.error(`Unknown option ${x} (try --help)`); process.exit(2); }
}

/* ---------- Cards and decks ---------- */
const BASICS = ['Plains', 'Island', 'Swamp', 'Mountain', 'Forest'];
const byName = new Map();
const base = JSON.parse(fs.readFileSync(path.join(AR, 'cards.json'), 'utf8'));
for (const [name, manaCost, type, text, power, toughness] of base.cards) if (BASICS.includes(name)) byName.set(name, A.compileCard({ name, manaCost, type, text, power, toughness }));
const VST = JSON.parse(fs.readFileSync(path.join(__dirname, 'vst.json'), 'utf8'));
for (const [name, manaCost, type, text, power, toughness] of VST.cards) {
  const def = A.compileCard({ name, manaCost, type, text, power, toughness });
  if (!def) { console.error(`The engine can't read ${name}`); process.exit(1); }
  def.fan = VST.code;
  byName.set(name, def);
}
A.lib.setLookup((n) => byName.get(n) || null);
const deckOf = (spec) => Object.assign(A.deckFromList(spec.name, spec.colors, spec.archetype, spec.cards.map(([n, nm]) => ({ def: byName.get(nm), n }))), { key: `s.vst.c.${spec.id}`, set: VST.code });
const DECKS = new Map(VST.decks.map((s) => [s.id, deckOf(s)]));
const pick = (id) => { const d = DECKS.get(String(id).toLowerCase()); if (!d) { console.error(`No fan deck "${id}". Decks: ${[...DECKS.keys()].join(', ')}`); process.exit(2); } return d; };

let pairs;
if (opt.a || opt.b) pairs = [[pick(opt.a || opt.b), pick(opt.b || opt.a)]];
else { const ids = [...DECKS.keys()]; pairs = []; ids.forEach((a, i) => ids.forEach((b, j) => { if (j > i || (opt.mirror && i === j)) pairs.push([DECKS.get(a), DECKS.get(b)]); })); }

/* ---------- Play ---------- */
const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
const out = path.resolve(opt.out || path.join('match-logs', stamp));
fs.mkdirSync(out, { recursive: true });
if (opt.text) fs.mkdirSync(path.join(out, 'games'), { recursive: true });
const baseSeed = opt.seed != null ? opt.seed : (Date.now() % 2147483647) >>> 0;
const jsonl = fs.createWriteStream(path.join(out, 'games.jsonl'));
const records = [];
const summary = { schema: 'arena-match-batch/1', fan: true, disclaimer: VST.disclaimer, set: { code: VST.code, build: VST.build, source: VST.source, commit: VST.commit },
  command: `node arena/fan/run-matches.js ${argv.join(' ')}`.trim(), baseSeed, gamesPerPairing: opt.n, pairings: [] };
const t0 = Date.now();
let game = 0;
for (const [d0, d1] of pairs) {
  const row = { a: d0.name, b: d1.name, games: 0, winsA: 0, winsB: 0, draws: 0, avgTurns: 0, onPlay: { games: 0, wins: 0 } };
  for (let k = 0; k < opt.n; k++) {
    game++;
    // Alternate seats so neither deck always sits first; a mirror match gets distinct names
    const seat = k % 2 === 0 ? [d0, d1] : [d1, d0];
    const decks = seat[0] === seat[1] ? [seat[0], Object.assign({}, seat[1], { name: `${seat[1].name} (mirror)` })] : seat;
    const seed = (baseSeed + game * 7919) >>> 0;
    const G = A.createGame({ decks, seed, record: true });
    A.playGame(G);
    const rec = LOG.record(A.replayOf(G), { decks, game, mode: 'ai-vs-ai', app: 'arena/fan/run-matches.js' });
    records.push(rec);
    jsonl.write(JSON.stringify(rec) + '\n');
    if (opt.text) fs.writeFileSync(path.join(out, 'games', `${String(game).padStart(4, '0')}-${seed}.txt`), LOG.toText(rec));
    const aSeat = seat[0] === d0 ? 0 : 1;
    row.games++; row.avgTurns += G.turn;
    if (G.winner == null) row.draws++; else if (G.winner === aSeat) row.winsA++; else row.winsB++;
    row.onPlay.games++; if (G.winner === G.first) row.onPlay.wins++;
  }
  row.avgTurns = +(row.avgTurns / row.games).toFixed(1);
  summary.pairings.push(row);
  if (!opt.quiet) console.log(`${d0.name.padEnd(48)} ${String(row.winsA).padStart(3)} – ${String(row.winsB).padEnd(3)} ${d1.name}${row.draws ? `  (${row.draws} drawn)` : ''}  · ${row.avgTurns} turns`);
}
jsonl.end();
fs.writeFileSync(path.join(out, 'games.csv'), LOG.toCSV(records));
fs.writeFileSync(path.join(out, 'cards.csv'), LOG.cardCSV(records));
summary.seconds = +((Date.now() - t0) / 1000).toFixed(1);
fs.writeFileSync(path.join(out, 'summary.json'), JSON.stringify(summary, null, 2) + '\n');
if (!opt.quiet) console.log(`\n${records.length} games in ${summary.seconds}s · logs in ${path.relative(process.cwd(), out) || '.'}/ (games.jsonl, games.csv, cards.csv, summary.json)\nFan-made cards: ${VST.name} is unofficial and not Magic: The Gathering content.`);
