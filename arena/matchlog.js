/* Match logs for evaluation: one game (or a batch) as JSON, JSON Lines or CSV, the same in the browser (window.ArenaLog)
   and in Node (require('./matchlog.js')). A record holds everything needed to judge a game and to replay it: the seed, both
   decklists, the AI personas, how it ended, each player's totals, what each card did, and every line of the game log.
   Replaying: the engine is deterministic, so createGame({ decks, seed }) with the same two lists gives the same game. */
(function (root, factory) {
  const M = factory();
  if (typeof module === 'object' && module.exports) module.exports = M;
  else root.ArenaLog = M;
})(typeof self !== 'undefined' ? self : this, function () {
'use strict';
const SCHEMA = 'arena-match-log/1';

// An engine deck as plain data: { key, name, archetype, colors, fan, set, cards: [[n, name]] }
function deckInfo(d) {
  const list = (d.list || []).map(({ def, n }) => [n, def.name]);
  const fan = (d.list || []).some(({ def }) => !!def.fan);
  return { key: d.key || null, name: d.name, archetype: d.archetype || 'midrange', colors: d.colors || [], fan, set: d.set || (fan ? 'VST' : null),
    ...(d.commander ? { commander: d.commander.name } : null), cards: list };
}

// Card ids in a replay → card names, from the board snapshots the frames carry
function idNames(rep) {
  const name = (did) => (rep.defs[did] ? rep.defs[did].name : did);
  const m = new Map();
  for (const f of rep.frames || []) {
    const s = f.s;
    if (!s) continue;
    for (const p of s.p || []) {
      for (const h of p.hand || []) if (Array.isArray(h) && !m.has(h[0])) m.set(h[0], name(h[1]));
      for (const c of p.bf || []) if (c && c.id != null && !m.has(c.id)) m.set(c.id, name(c.d));
      for (const c of p.gy || []) { if (Array.isArray(c) && !m.has(c[0])) m.set(c[0], name(c[1])); else if (c && c.id != null && !m.has(c.id)) m.set(c.id, name(c.d)); }
    }
    for (const x of s.stack || []) if (x && x.id != null && x.d && !m.has(x.id)) m.set(x.id, name(x.d));
  }
  return m;
}

// What each player's cards did: casts, land drops and activated abilities, by card name
function cardActivity(rep, names) {
  const out = rep.players.map(() => ({}));
  const bump = (who, id, key) => {
    if (who == null || id == null || !out[who]) return;
    const nm = names.get(id);
    if (!nm) return;
    const r = out[who][nm] || (out[who][nm] = { cast: 0, land: 0, ability: 0 });
    r[key]++;
  };
  for (const f of rep.frames || []) {
    if (f.k === 'cast') bump(f.who, f.card, 'cast');
    else if (f.k === 'land') bump(f.who, f.card, 'land');
    else if (f.k === 'ability') bump(f.who, f.card, 'ability');
  }
  return out;
}

/* One game. rep: Arena.replayOf(G). meta: { decks: [engine deck, engine deck] (or deckInfo results), mode, app, game, extra } */
function record(rep, meta = {}) {
  const decks = (meta.decks || []).map((d) => (d && d.list ? deckInfo(d) : d));
  const names = idNames(rep);
  const acts = cardActivity(rep, names);
  return {
    schema: SCHEMA,
    generated: new Date().toISOString(),
    app: meta.app || 'arena',
    mode: meta.mode || 'ai-vs-ai',
    game: meta.game != null ? meta.game : null,
    fan: decks.some((d) => d && d.fan),
    seed: rep.seed, first: rep.first, format: rep.format,
    winner: rep.winner, winnerName: rep.winner == null ? null : rep.players[rep.winner].name,
    reason: rep.reason || '', altWhy: rep.altWhy || null, turns: rep.turns,
    decks,
    players: rep.players.map((p, i) => ({ seat: i, name: p.name, persona: p.persona, colors: p.colors, life: p.life, mulligans: p.mulligans, kept: p.kept, stats: p.stats, cards: acts[i] })),
    log: (rep.frames || []).filter((f) => f.k !== 'ask').map((f, i) => ({ i, turn: f.turn, who: f.who == null ? null : f.who, k: f.k, text: f.text })),
    ...(meta.extra ? { extra: meta.extra } : null),
  };
}

const CSV_COLS = ['game', 'seed', 'format', 'fan', 'first', 'deck_a', 'deck_b', 'persona_a', 'persona_b', 'winner', 'winner_deck', 'reason', 'turns',
  'life_a', 'life_b', 'mulligans_a', 'mulligans_b', 'cast_a', 'cast_b', 'damage_a', 'damage_b', 'kills_a', 'kills_b', 'gained_a', 'gained_b', 'log_lines'];
const cell = (v) => { const s = v == null ? '' : String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
function csvRow(r) {
  const [a, b] = r.players;
  const st = (p, k) => (p && p.stats ? p.stats[k] : '');
  const v = { game: r.game, seed: r.seed, format: r.format, fan: r.fan ? 'yes' : 'no', first: r.players[r.first] ? r.players[r.first].name : r.first,
    deck_a: a && a.name, deck_b: b && b.name, persona_a: a && a.persona, persona_b: b && b.persona,
    winner: r.winner == null ? 'draw' : r.winner === 0 ? 'a' : 'b', winner_deck: r.winnerName || '', reason: r.reason, turns: r.turns,
    life_a: a && a.life, life_b: b && b.life, mulligans_a: a && a.mulligans, mulligans_b: b && b.mulligans,
    cast_a: st(a, 'cast'), cast_b: st(b, 'cast'), damage_a: st(a, 'damage'), damage_b: st(b, 'damage'), kills_a: st(a, 'kills'), kills_b: st(b, 'kills'),
    gained_a: st(a, 'gained'), gained_b: st(b, 'gained'), log_lines: (r.log || []).length };
  return CSV_COLS.map((k) => cell(v[k])).join(',');
}
const toCSV = (records) => [CSV_COLS.join(',')].concat(records.map(csvRow)).join('\n') + '\n';
const toJSONL = (records) => records.map((r) => JSON.stringify(r)).join('\n') + '\n';

// Per-card results over a batch: games where the card was cast, and how often its player won those games
function cardTable(records) {
  const t = new Map();
  for (const r of records) r.players.forEach((p, i) => {
    for (const [nm, a] of Object.entries(p.cards || {})) {
      if (!a.cast && !a.ability) continue;
      const row = t.get(nm) || { card: nm, games: 0, wins: 0, casts: 0, activations: 0 };
      row.games++; row.casts += a.cast; row.activations += a.ability;
      if (r.winner === i) row.wins++;
      t.set(nm, row);
    }
  });
  return [...t.values()].map((x) => Object.assign(x, { winRate: x.games ? +(x.wins / x.games).toFixed(3) : 0 })).sort((a, b) => b.games - a.games || a.card.localeCompare(b.card));
}
const cardCSV = (records) => ['card,games_cast,wins_when_cast,win_rate_when_cast,casts,activations']
  .concat(cardTable(records).map((x) => [cell(x.card), x.games, x.wins, x.winRate, x.casts, x.activations].join(','))).join('\n') + '\n';

// The game log as plain text, one line per event
const toText = (r) => [`${r.decks.map((d) => d.name).join(' vs ')} · seed ${r.seed} · ${r.winner == null ? 'draw' : `${r.winnerName} wins`} (${r.reason}) on turn ${r.turns}`]
  .concat(r.fan ? ['Includes fan-made cards (Leá Monde): unofficial, not Magic: The Gathering content.'] : [], '')
  .concat(r.log.map((l) => `T${l.turn}${l.who == null ? '' : ` P${l.who + 1}`} [${l.k}] ${l.text}`)).join('\n') + '\n';

return { SCHEMA, deckInfo, record, csvRow, toCSV, toJSONL, toText, cardTable, cardCSV, CSV_COLS };
});
