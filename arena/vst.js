/* Leá Monde — a FAN-MADE set, not a Wizards of the Coast product. Unofficial cards inspired by Square's Vagrant Story (2000),
   designed in github.com/delwynnlee/vagrant-story-mtg (data/cards.json is the authoritative text). Nothing here is
   official Magic: The Gathering content: the cards are for playtesting and AI evaluation only.
   Rules for the fan cards whose text the engine's reader can't handle on its own. Same shape as core.js and built from msh.js's
   shared helpers, so this file loads after msh.js. Where a card is approximated, the comment says how. */
(function (root, factory) {
  const A = typeof module === 'object' && module.exports ? require('./engine.js') : root.Arena;
  if (typeof module === 'object' && module.exports) require('./msh.js');
  const S = factory(A);
  A.registerScripts(S);
  if (typeof module === 'object' && module.exports) module.exports = S;
})(typeof self !== 'undefined' ? self : this, function (A) {
'use strict';
const L = A.lib;
const { isCreature, isLand, isArtifact, pow, tou, has, hasSub, ctrCount, equipmentOn, attach, emit, dirty, onBf, byId, cv, pv, other, allCreatures,
  addCounters, sacrifice, destroyPermanent, bounceCard, gainControl, searchLibrary, yesNo, chooseMode, isHuman, pickCards, handValue, discardChoice,
  diedThisTurn, attackedThisTurn, scryChoice, surveil, investigate, exileUntil, castNow, fire, ANY } = L;
const { C, T, fn, tg, YOU, OPP, drawN, gain, grantKw, hit, hitOpp, loseLife, mk, pickOne, pump, say, tcs, untap, discardE, holdUntilLeaves } = L.mshKit;
const fx = (s) => L.fx(s);
const S = {};

/* ---------- Shared pieces ---------- */
const tok = (name, p, t, colors, sub, kw = []) => ({ id: `vst-${name.toLowerCase()}-${p}-${t}`, name, p, t, colors, sub, kw });
const SOLDIER_W = tok('Soldier', 1, 1, ['W'], ['Soldier']);
const SOLDIER_R = Object.assign(tok('Soldier', 1, 1, ['R'], ['Soldier']), { id: 'vst-soldier-red-1-1' });
const WOLF = tok('Wolf', 2, 2, ['G'], ['Wolf']);
const equipped = (G, c) => !!c && equipmentOn(G, c).length > 0;
const hostOf = (G, eq) => (eq.att != null ? byId(G, eq.att) : null);
const creGy = (P) => P.gy.filter((c) => c.def.types.includes('Creature'));
const selfStatic = (p, t, kw, cond) => ({ who: 'self', p, t, kw, cond });
const tapOpp = () => fx('Tap target creature an opponent controls.'); // "tap up to one target creature": the AI never taps its own
// "When you do, ...": a reflexive ability that chooses its targets as it goes on the stack
const reflex = (G, X, eff, label) => { if (G.pending) G.pending.unshift({ src: X.src, P: X.P, t: { eff, label }, ev: X.ev || {} }); };
// The cheapest creature to give up: tokens first, then the least valuable
const fodder = (G, cs) => cs.slice().sort((a, b) => (b.token ? 1 : 0) - (a.token ? 1 : 0) || pv(G, a) - pv(G, b) || a.id - b.id)[0];
// A creature that combat is about to kill: a blocked attacker facing enough power, or a blocker in front of one
function doomed(G, c) {
  if (!G.combat || !onBf(G, c)) return false;
  const left = tou(c) - c.dmg;
  if (c.attacking && c.blockedBy && c.blockedBy.length) return c.blockedBy.reduce((t, b) => t + Math.max(0, pow(b)), 0) >= left || c.blockedBy.some((b) => has(b, 'deathtouch'));
  if (c.blocking) { const a = byId(G, c.blocking); return !!a && (Math.max(0, pow(a)) >= left || has(a, 'deathtouch')); }
  return false;
}
// Sacrifice outlets: the AI gives up a creature that's dying anyway in combat, or a token after combat
function outletPick(G, P, src, when, f) {
  const cs = P.bf.filter((x) => x !== src && isCreature(x) && (!f || f(x)));
  if (!cs.length) return null;
  if (when === 'blocks') return cs.filter((x) => doomed(G, x)).sort((a, b) => pv(G, a) - pv(G, b))[0] || null;
  const x = fodder(G, cs);
  return (when === 'end' || when === 'main2') && x.token && pow(x) <= 2 ? x : null;
}
const preferDoomed = (G, x) => (doomed(G, x) ? 10 : 0) + (x.token ? 1 : 0);
function sacOne(G, P, src, cs, label) {
  if (!cs.length) return null;
  const c = isHuman(G, P) ? pickOne(G, P, cs, label, (x) => -pv(G, x), 'sacrifice') : fodder(G, cs);
  if (!c) return null;
  emit(G, 'sac', `${P.name} sacrifices ${c.def.name}${src ? ` (${src.def.name})` : ''}.`, { who: P.i, cards: [c.id] });
  sacrifice(G, P, c, true);
  return c;
}

/* ---------- Exert ----------
   "You may exert this creature as it attacks": it won't untap during your next untap step. The engine has no exert step, so
   the choice is made as the attack trigger resolves (before blockers), which is when it matters. */
function exertAi(G, P, c) {
  const O = other(G, P);
  const threat = O.bf.filter((x) => isCreature(x) && !x.tapped).reduce((s, x) => s + Math.max(0, pow(x)), 0);
  return P.life > threat + 3 || O.life <= 6; // don't strand a blocker when their counterattack would hurt
}
function exert(G, P, c) {
  if (!onBf(G, c)) return false;
  c.stun = true; // skips its next untap
  c.mem.exerted = G.turn;
  emit(G, 'info', `${P.name} exerts ${c.def.name} (it won't untap during their next untap step).`, { who: P.i, cards: [c.id] });
  if (G.pending) fire(G, 'exert', { c, P });
  return true;
}
// T('attack') trigger: ask (or decide), exert, then run `then`
const exertT = (then, o = {}) => T('attack', Object.assign({ self: true, run: (G, X) => {
  const P = X.P, c = X.src;
  const want = isHuman(G, P) ? yesNo(G, P, c, `Exert ${c.def.name}?${o.ask ? ` (${o.ask})` : ''}`, true) : (o.ai ? o.ai(G, P, c) : exertAi(G, P, c));
  if (want && exert(G, P, c) && then) then(G, X);
} }, o.t || {}));

/* ============================ White ============================ */
S['Graylands Outrider'] = (d) => { d.statics.push(selfStatic(0, 0, ['first strike'], (G, s) => !!s.attacking)); return d; };
S['Dovecote Harrier'] = (d) => { d.etb.push(...tapOpp()); return d; };
// Approximation: "attacked with an equipped creature" is checked against creatures that attacked and are still equipped
S['Rearguard Recruiter'] = (d) => {
  d.etb.push(fn((G, X) => { if (attackedThisTurn(G, X.P).some((c) => equipped(G, c))) mk(G, X.P, SOLDIER_W, 1); },
    { score: (G, P) => (attackedThisTurn(G, P).some((c) => equipped(G, c)) ? 1.2 : 0), value: 0.6 }));
  return d;
};
S['Crimson Blade Standard-Bearer'] = (d) => {
  d.trig.push(T('attack', { self: true, eff: [fn((G, X, t) => untap(G, t && t.c, X.P),
    { tgt: tg({ side: 'you', attacking: true, other: true }, { min: 0 }), val: (G, P, c) => (c.tapped && !has(c, 'vigilance') ? 0.5 + pow(c) * 0.1 : 0), label: 'Untap another attacking creature' })] }));
  return d;
};
S['Cantor of the Bell Tower'] = (d) => {
  d.trig.push(T('hitPlayer', { you: true, f: { flying: true }, once: true, run: (G, X) => addCounters(G, X.src, 1) }));
  return d;
};
const equipAttack = (G, s, ev) => (ev.cs || []).some((c) => equipped(G, c));
S['Blademaster of the Close'] = (d) => {
  d.trig.push(T('attacks', { you: true, cond: equipAttack,
    eff: [{ k: 'pump', p: 1, t: 1, kw: ['first strike'], f: { side: 'you', attacking: true, fn: (G, c) => !equipped(G, c) } }] }));
  return d;
};
S['The Bell Before Dawn'] = (d) => {
  d.trig.push(T('combatStart', { you: true, run: (G, X) => {
    const P = X.P, O = X.O;
    const mine = P.bf.filter((c) => isCreature(c) && !c.tapped);
    const theirs = O.bf.filter((c) => isCreature(c) && !c.tapped);
    if (!mine.length || !theirs.length) return;
    let c;
    if (isHuman(G, P)) { if (!yesNo(G, P, X.src, `${X.src.def.name}: tap an untapped creature you control to tap one of theirs?`, false)) return; c = pickOne(G, P, mine, 'Tap a creature you control', (x) => -cv(x)); }
    else {
      // Tap a creature that wasn't going to attack (summoning sick or no power) to remove their best blocker
      const idle = mine.filter((x) => (x.sick && !has(x, 'haste')) || pow(x) <= 0).sort((a, b) => cv(a) - cv(b));
      const best = theirs.sort((a, b) => cv(b) - cv(a))[0];
      if (!idle.length || cv(best) < 1.5) return;
      c = idle[0];
    }
    c.tapped = true; dirty(G);
    emit(G, 'tapfx', `${P.name} taps ${c.def.name} (${X.src.def.name}).`, { who: P.i, cards: [c.id] });
    reflex(G, X, tapOpp(), 'Tap target creature an opponent controls');
  } }));
  return d;
};

/* ============================ Blue ============================ */
S['Cellar Tallyman'] = (d) => { d.etb.push(Object.assign(fx('Draw a card, then discard a card.')[0], { may: true })); return d; };
S['Keeper of the Floodgates'] = (d) => { d.etb.push(...tapOpp()); return d; };
S['Rush of Backwater'] = (d) => {
  d.spell = [fn((G, X, t) => {
    const c = t && t.c;
    if (!c || !onBf(G, c)) return;
    const wasAttacking = !!c.attacking;
    bounceCard(G, X.P, c);
    if (wasAttacking) surveil(G, X.P, 1);
  }, { tgt: tg({}), val: (G, P, c) => (c.ctrl === P.i ? -1 : cv(c) * 0.6 + (c.attacking ? 1 : 0) + (c.token ? 1.5 : 0)), score: () => 0, value: 1.8, label: 'Return a creature to its owner\'s hand' })];
  return d;
};
S['Unseal the Depositions'] = (d) => {
  d.spell = [fn((G, X) => {
    const P = X.P;
    drawN(G, P, 2);
    if (!P.hand.length) return;
    const worst = P.hand.slice().sort((a, b) => handValue(G, P, a) - handValue(G, P, b))[0];
    const go = isHuman(G, P) ? yesNo(G, P, X.src, 'Put a card from your hand on the bottom of your library to draw a card?', false) : handValue(G, P, worst) < 2;
    if (!go) return;
    const c = isHuman(G, P) ? pickOne(G, P, P.hand.slice(), 'Put a card on the bottom of your library', (x) => -handValue(G, P, x), 'bottom') : worst;
    P.hand.splice(P.hand.indexOf(c), 1); P.library.unshift(c); dirty(G);
    emit(G, 'info', `${P.name} puts a card on the bottom of their library.`, { who: P.i });
    drawN(G, P, 1);
  }, { score: () => 2.6, value: 2.8 })];
  return d;
};
S['Mist-Veil Observer'] = (d) => { d.trig.push(T('blocks', { self: true, eff: fx('Scry 1.') })); return d; };
S['Gallery Bellringer'] = (d) => {
  d.trig.push(T('hitPlayer', { you: true, once: true, eff: [fn((G, X, t) => { if (t && t.c) addCounters(G, t.c, 1, 'stun'); },
    { tgt: tg({ side: 'opp', tapped: true }, { min: 0 }), val: (G, P, c) => 0.4 + cv(c) * 0.25, label: 'Put a stun counter on a tapped creature' })] }));
  return d;
};
S['Keeper of Lost Testimony'] = (d) => {
  d.etb.push(fn((G, X, t) => {
    const c = t && t.c, P = X.P;
    if (!c || !P.gy.includes(c)) return;
    P.gy.splice(P.gy.indexOf(c), 1); P.library.push(c); dirty(G);
    emit(G, 'info', `${P.name} puts ${c.def.name} on top of their library.`, { who: P.i, cards: [c.id] });
  }, { tgt: { what: 'gy', mine: true, f: { types: ['Instant', 'Sorcery'] }, min: 0 }, val: (G, P, c) => c.def.value - 2, label: 'Put an instant or sorcery on top of your library' }));
  return d;
};
S['Close the Sluices'] = (d) => {
  d.spell = null;
  d.modes = [
    { label: 'Counter target noncreature spell unless its controller pays {2}', eff: [{ k: 'counter', what: 'noncreature spell', unless: 2 }] },
    { label: 'Tap up to two target creatures', eff: [fn((G, X, t) => { for (const c of tcs(t)) if (onBf(G, c) && !c.tapped) { c.tapped = true; dirty(G); emit(G, 'tapfx', `${c.def.name} becomes tapped.`, { who: X.P.i, cards: [c.id] }); } },
      { tgt: tg(OPP, { n: 2, min: 0 }), val: (G, P, c) => (c.tapped ? 0 : 0.4 + cv(c) * 0.15), label: 'Tap up to two creatures' })] },
  ];
  return d;
};

/* ============================ Black ============================ */
S['Ossuary Beetle'] = (d) => {
  d.gyActs = [{ cost: { m: C('{B}'), exileSelf: true }, label: 'Each opponent loses 1 life and you gain 1 life',
    run: (G, X) => { loseLife(G, X.O, 1, X.P.i); gain(G, X.P, 1); },
    ai: (G, P, c, when) => (other(G, P).life <= 1 ? { score: 9 } : when === 'end' || when === 'main2' ? { score: 0.7 } : null) }];
  return d;
};
S['Shrouded Pallbearer'] = (d) => {
  d.gyActs = [{ cost: { m: C('{2}{B}'), exileSelf: true }, sorcery: true, label: 'Return another creature card from your graveyard to your hand',
    eff: fx('Return target creature card from your graveyard to your hand.'),
    ai: (G, P, c) => { const b = creGy(P).filter((x) => x !== c).sort((a, x) => x.def.value - a.def.value)[0]; return b && b.def.value >= 2.5 ? { score: 0.8 + b.def.value * 0.2 } : null; } }];
  return d;
};
S['Tollgate Carrion Crow'] = (d) => {
  d.trig.push(T('endStep', { you: true, cond: (G, s, ev) => ev.nth === 1 && diedThisTurn(G, G.players[s.ctrl], (x) => x.card !== s) > 0, run: (G, X) => addCounters(G, X.src, 1) }));
  return d;
};
S['Vault-Door Revenant'] = (d) => {
  d.wardCost = (G, P, c) => {
    if (P.life <= 2 || !yesNo(G, P, c, `Pay 2 life for ${c.def.name}'s ward?`, P.life > 6)) return false;
    P.life -= 2;
    emit(G, 'life', `${P.name} pays 2 life for ward.`, { who: P.i, target: `p${P.i}`, amount: 2 });
    return true;
  };
  return d;
};
S['Terms of Surrender'] = (d) => {
  d.spell = [fn((G, X) => {
    const P = X.P;
    drawN(G, P, 2);
    const cs = P.bf.filter(isCreature);
    const worst = P.hand.slice().sort((a, b) => handValue(G, P, a) - handValue(G, P, b))[0];
    const cheap = cs.length ? fodder(G, cs) : null;
    let sac;
    if (isHuman(G, P)) sac = cs.length && P.hand.length ? yesNo(G, P, X.src, 'Sacrifice a creature instead of discarding a card?', false) : cs.length > 0;
    else sac = !!cheap && (!worst || pv(G, cheap) < handValue(G, P, worst) || cheap.token);
    if (sac && cs.length) sacOne(G, P, X.src, cs, 'Sacrifice a creature');
    else discardE(G, P, 1);
  }, { score: () => 2.2, value: 2.4 })];
  return d;
};
S['Ossuary Tithekeeper'] = (d) => {
  d.acts.push({ cost: { tap: true, sac: { f: { types: ['Creature'] }, other: true } }, label: 'Scry 1 and gain 2 life',
    eff: fx('Scry 1.').concat(fx('You gain 2 life.')),
    when: ['main1', 'main2', 'end', 'blocks'],
    ai: (G, P, c, when) => (outletPick(G, P, c, when) || (P.life <= 4 && when === 'end' && P.bf.some((x) => x !== c && isCreature(x) && x.token)) ? { score: 0.9 } : null) });
  d.acts[d.acts.length - 1].cost.sac.prefer = preferDoomed;
  return d;
};
S['Procession of Echoes'] = (d) => { d.statics.push(selfStatic(1, 1, ['menace'], (G, s) => creGy(G.players[s.ctrl]).length >= 3)); return d; };
S['Crypt Bellringer'] = (d) => { d.trig.push(T('die', { you: true, other: true, f: { types: ['Creature'] }, once: true, run: (G, X) => loseLife(G, X.O, 2, X.P.i) })); return d; };
S['Silence the Witness'] = (d) => {
  d.spell = [{ k: 'destroy', f: { fn: (G, c) => G.players[c.ctrl].lostTurn === G.turn } }];
  return d;
};
S['Vow in the Dark'] = (d) => {
  d.trig.push(T('endStep', { you: true, cond: (G, s, ev) => ev.nth === 1 && diedThisTurn(G, G.players[s.ctrl]) > 0, run: (G, X) => {
    const P = X.P;
    if (P.life <= 2 || !yesNo(G, P, X.src, `${X.src.def.name}: pay 2 life to draw a card?`, P.life > 7)) return;
    loseLife(G, P, 2);
    drawN(G, P, 1);
  } }));
  return d;
};

/* ============================ Red ============================ */
S['Manor Door-Kicker'] = (d) => { d.statics.push(selfStatic(1, 0, [], (G, s) => !!s.attacking)); return d; };
S['Graylands Pursuer'] = (d) => { d.trig.push(exertT((G, X) => pump(G, X.src, 2, 0), { ask: 'it gets +2/+0' })); return d; };
S['Portcullis Rammer'] = (d) => {
  d.trig.push(exertT((G, X) => reflex(G, X, [{ k: 'noBlock', f: { side: 'opp', fn: (G2, c) => pow(c) <= 2 } }], 'Target creature with power 2 or less can\'t block this turn'),
    { ask: 'a creature with power 2 or less can\'t block', ai: (G, P, c) => exertAi(G, P, c) && other(G, P).bf.some((x) => isCreature(x) && !x.tapped && pow(x) <= 2) }));
  return d;
};
S['Furnace Salamander'] = (d) => { d.trig.push(T('upkeep', { you: true, cond: (G, s) => s.cnt <= 0, run: (G, X) => addCounters(G, X.src, 1) })); return d; };
S['Torchline Forerunner'] = (d) => {
  d.trig.push(T('attack', { self: true, run: (G, X) => {
    const P = X.P, c = X.src;
    const others = ((G.combat && G.combat.attackers) || []).filter((x) => x !== c && onBf(G, x) && x.ctrl === P.i);
    if (!others.length) return;
    let s;
    if (isHuman(G, P)) { if (!yesNo(G, P, c, `${c.def.name}: sacrifice another attacking creature for +2/+0 and trample?`, false)) return; s = pickOne(G, P, others, 'Sacrifice an attacking creature', (x) => -pv(G, x)); }
    else {
      const blockers = other(G, P).bf.filter((x) => isCreature(x) && !x.tapped).length;
      const f = fodder(G, others);
      if (!f.token || pow(f) > 1 || !blockers) return; // trade a 1/1 token that would just be blocked for trample damage
      s = f;
    }
    sacOne(G, P, c, [s], '');
    pump(G, c, 2, 0, ['trample']);
  } }));
  return d;
};
S['Relay-Court Sergeant'] = (d) => { d.trig.push(exertT((G, X) => mk(G, X.P, SOLDIER_R, 1), { ask: 'create a 1/1 Soldier' })); return d; };
// "At the beginning of your postcombat main phase": the engine marks it as combat ends
S['Last-Gate Bombardier'] = (d) => {
  d.trig.push(T('combatEnd', { cond: (G, s, ev) => ev.P && ev.P.i === s.ctrl, run: (G, X) => {
    const P = X.P;
    const atk = attackedThisTurn(G, P).filter((c) => onBf(G, c) && c.ctrl === P.i);
    if (!atk.length) return;
    let c;
    if (isHuman(G, P)) { if (!yesNo(G, P, X.src, `${X.src.def.name}: sacrifice a creature that attacked this turn to deal 2 damage to an opponent?`, false)) return; c = pickOne(G, P, atk, 'Sacrifice a creature that attacked', (x) => -pv(G, x)); }
    else { const f = fodder(G, atk); if (!(X.O.life <= 2 || (f.token && pow(f) <= 1) || (X.O.life <= 6 && pv(G, f) < 1.5))) return; c = f; }
    sacOne(G, P, X.src, [c], '');
    reflex(G, X, fx('~ deals 2 damage to target opponent.'), 'Deal 2 damage to target opponent');
  } }));
  return d;
};
S['Splinter the Barricade'] = (d) => {
  d.spell = [{ k: 'dmgX', nFn: () => 5, excess: true, tgt: { f: { fn: (G, c) => !!c.blocking } } }];
  return d;
};
S['Seize the Opening'] = (d) => {
  d.costMod = (G, P) => (attackedThisTurn(G, P).length ? 1 : 0);
  d.spell = [fn((G, X) => {
    const P = X.P;
    const got = [];
    for (let k = 0; k < 2; k++) { const c = P.library.pop(); if (!c) break; P.exile.push(c); P.xcast.push({ card: c, until: G.turn }); got.push(c); }
    dirty(G);
    if (got.length) emit(G, 'exile', `${P.name} exiles ${got.map((c) => c.def.name).join(' and ')} from the top of their library and may play them this turn.`, { who: P.i, cards: got.map((c) => c.id) });
  }, { score: (G, P) => (P.bf.filter((c) => isLand(c) && !c.tapped).length >= 3 ? 1.8 : 0.6), value: 1.8 })];
  return d;
};

/* ============================ Green ============================ */
S['Snowfly Tusker'] = (d) => { d.trig.push(exertT((G, X) => pump(G, X.src, 2, 2), { ask: 'it gets +2/+2' })); return d; };
S['Splitlog Axebearer'] = (d) => { d.statics.push(selfStatic(1, 1, ['trample'], (G, s) => equipped(G, s))); return d; };
S['Tracks Through the Vines'] = (d) => {
  d.spell = [fn((G, X) => {
    const P = X.P;
    const top = P.library.splice(Math.max(0, P.library.length - 5)).reverse();
    if (!top.length) return;
    const pick = (pred, label) => { const cs = top.filter(pred); if (!cs.length) return null; return isHuman(G, P) ? pickCards(G, { type: 'choose', reason: 'look', n: 1, min: 0, max: 1, zone: 'library', cards: cs.map((c) => c.id), label }, cs, null)[0] || null : cs.sort((a, b) => b.def.value - a.def.value)[0]; };
    const cre = pick((c) => c.def.types.includes('Creature'), 'Reveal a creature card');
    const lands = P.bf.filter(isLand).length + P.hand.filter((c) => isLand(c)).length;
    const land = isHuman(G, P) || lands < 7 ? pick((c) => isLand(c) && c.def.supertypes.includes('Basic'), 'Reveal a basic land card') : null;
    const take = [cre, land].filter(Boolean);
    const rest = top.filter((c) => !take.includes(c));
    P.hand.push(...take);
    G.rng.shuffle(rest); P.library.unshift(...rest);
    dirty(G);
    emit(G, 'search', `${P.name} looks at the top ${top.length} cards${take.length ? ` and reveals ${take.map((c) => c.def.name).join(' and ')}` : ''}.`, { who: P.i, cards: take.map((c) => c.id) });
  }, { score: () => 1.6, value: 1.7 })];
  return d;
};
S['Vineyard Trailbreaker'] = (d) => { d.trig.push(T('hitPlayer', { self: true, cond: (G, s) => pow(s) >= 4, run: (G, X) => drawN(G, X.P, 1) })); return d; };
S['Workshop Blade Tutor'] = (d) => {
  d.trig.push(T('attack', { you: true, cond: (G, s, ev) => equipped(G, ev.c) && ev.c.cnt <= 0, run: (G, X) => addCounters(G, X.ev.c, 1) }));
  return d;
};
S['Ridgeback Bull'] = (d) => {
  d.trig.push(exertT((G, X) => reflex(G, X, [fn((G2, X2, t) => {
    const c = t && t.c, me = X2.src;
    if (!c || !onBf(G2, c) || !onBf(G2, me)) return;
    me.tf.forceBlock = c.id;
    emit(G2, 'info', `${c.def.name} blocks ${me.def.name} this combat if able.`, { who: X2.P.i, cards: [c.id, me.id] });
  }, { tgt: tg(OPP), val: (G2, P, c) => (c.tapped ? 0 : pow(X.src) >= tou(c) - c.dmg ? cv(c) : 0.2), label: 'Choose a creature that must block it' })], 'Target creature blocks it this combat if able'),
  { ask: 'a creature they control must block it', ai: (G, P, c) => exertAi(G, P, c) && other(G, P).bf.some((x) => isCreature(x) && !x.tapped && tou(x) <= pow(c)) }));
  return d;
};
S['Bring Down the Vault'] = (d) => {
  d.spell = fx('Target creature you control deals damage equal to its power to target creature you don\'t control.')
    .concat(fn((G, X) => { if (X.excess > 0) drawN(G, X.P, 1); }, { score: () => 0.3, value: 0.6 }));
  return d;
};

/* ============================ Multicolour uncommons ============================ */
S['Belfry Bellwether'] = (d) => { d.etb.push(...tapOpp()); return d; };
S['Catacomb Namekeeper'] = (d) => {
  d.etb.push(fn((G, X) => {
    const P = X.P;
    surveil(G, P, 2);
    const cs = creGy(P).filter((c) => c.def.mv <= 2);
    if (!cs.length) return;
    const c = isHuman(G, P) ? (yesNo(G, P, X.src, 'Return a creature card with mana value 2 or less from your graveyard to your hand?', true) ? pickOne(G, P, cs, 'Return a creature card', (x) => x.def.value, 'return') : null) : cs.sort((a, b) => b.def.value - a.def.value)[0];
    if (!c) return;
    P.gy.splice(P.gy.indexOf(c), 1); P.hand.push(c); dirty(G);
    emit(G, 'raise', `${P.name} returns ${c.def.name} to their hand.`, { who: P.i, cards: [c.id] });
  }, { score: () => 1.4, value: 1.6 }));
  return d;
};
S['Pyre Detail Captain'] = (d) => {
  d.acts.push({ cost: { sac: { f: { types: ['Creature'], tapped: true }, other: true } }, once: true, label: 'Deal 1 damage to each opponent',
    run: (G, X) => hitOpp(G, X, 1),
    when: ['main1', 'main2', 'end', 'blocks'],
    ai: (G, P, c, when) => { if (other(G, P).life <= 1 && P.bf.some((x) => x !== c && isCreature(x) && x.tapped)) return { score: 9 }; return outletPick(G, P, c, when, (x) => x.tapped) ? { score: 0.9 } : null; } });
  d.acts[d.acts.length - 1].cost.sac.prefer = preferDoomed;
  return d;
};
S['Snowfly Packleader'] = (d) => {
  d.trig.push(exertT(null, { ask: 'no bonus, but it feeds the Wolf trigger' , ai: (G, P, c) => exertAi(G, P, c) && !P.bf.some((x) => x !== c && x.mem && x.mem.exerted === G.turn) }));
  d.trig.push(T('exert', { you: true, once: true, run: (G, X) => mk(G, X.P, WOLF, 1) }));
  return d;
};
S['Courtyard Armsmaster'] = (d) => {
  d.trig.push(T('attacks', { you: true, cond: equipAttack, eff: [{ k: 'pump', p: 1, t: 1, kw: ['trample'], f: { side: 'you', attacking: true } }] }));
  return d;
};

/* ============================ Equipment and lands ============================ */
S['Spy\'s Wristbow'] = (d) => { d.trig.push(T('hitPlayer', { hostOnly: true, eff: fx('Scry 1.') })); return d; };
S['Surveyor\'s Prism'] = (d) => {
  d.manaAbs = [{ colors: ANY, conv: 1 }];
  d.acts.push({ cost: { m: C('{2}'), tap: true, sacSelf: true }, label: 'Draw a card', eff: fx('Draw a card.'),
    ai: (G, P, c, when) => (when === 'end' && P.bf.filter(isLand).length >= 5 ? { score: 0.9 } : null) });
  return d;
};
S['Graylands Coach Road'] = (d) => {
  d.acts.push({ cost: { tap: true, sacSelf: true }, label: 'Search for a basic land, tapped',
    run: (G, X) => { searchLibrary(G, X.P, (c) => isLand(c) && c.def.supertypes.includes('Basic'), 1, 'bfTapped', X.src.def.name); },
    ai: (G, P, c, when) => (when === 'main1' || when === 'end' ? { score: 1.5 } : null) });
  return d;
};
S['Sealed Armory'] = (d) => {
  d.manaAbs = [{ colors: ['C'] }, { colors: ANY, cond: (G, c, P) => P.bf.some((x) => isCreature(x) && equipped(G, x)) }];
  return d;
};
S['Mirrorglass Buckler'] = (d) => { d.statics.push({ who: 'equipped', p: 0, t: 2, kw: [], ward: 2 }); return d; };
S['Vanguard\'s Boar Spear'] = (d) => {
  d.statics.push({ who: 'equipped', p: 2, t: 0, kw: ['first strike'], cond: (G, s) => { const h = hostOf(G, s); return !!(h && h.attacking); } });
  return d;
};
S['Mourning Bell Mace'] = (d) => {
  d.trig.push(T('die', { cond: (G, s, ev) => (ev.eqs || []).includes(s), run: (G, X) => loseLife(G, X.O, 2, X.P.i) }));
  return d;
};
// Granting "{1}, {T}: Draw a card, then discard a card." to the creature: the Loupe carries the ability and taps the creature
S['Gemsetter\'s Loupe'] = (d) => {
  d.statics.push({ who: 'equipped', p: 0, t: 1, kw: [] });
  const ready = (G, P, c) => { const h = hostOf(G, c); return !!(h && !h.tapped && (!h.sick || has(h, 'haste'))); };
  d.acts.push({ cost: { m: C('{1}') }, label: 'Equipped creature: {1}, {T}: Draw a card, then discard a card', cond: ready,
    run: (G, X) => { const h = hostOf(G, X.src); if (!h) return; h.tapped = true; dirty(G); drawN(G, X.P, 1); discardE(G, X.P, 1); },
    ai: (G, P, c, when) => (when === 'end' ? { score: 0.8 } : null) });
  return d;
};
S['Crossroads of the Undercity'] = (d) => {
  d.etbTapped = true;
  d.etb.push(fn((G, X) => {
    const P = X.P, want = {};
    for (const c of P.hand.concat(P.library, P.bf)) for (const col of ANY) want[col] = (want[col] || 0) + (c.def.cost[col] || 0);
    let cols = ANY.slice().sort((a, b) => want[b] - want[a]).slice(0, 2);
    if (isHuman(G, P)) {
      const names = { W: 'White', U: 'Blue', B: 'Black', R: 'Red', G: 'Green' };
      const a = ANY[chooseMode(G, P, X.src, `${X.src.def.name}: choose the first color`, ANY.map((x) => names[x]), ANY.indexOf(cols[0]))];
      const rest = ANY.filter((x) => x !== a);
      const b = rest[chooseMode(G, P, X.src, `${X.src.def.name}: choose the second color`, rest.map((x) => names[x]), Math.max(0, rest.indexOf(cols[1])))];
      cols = [a, b];
    }
    X.src.mem.cols = cols;
    say(G, P, `${X.src.def.name}: ${cols.join(' and ')} are chosen.`, [X.src.id]);
  }, { score: () => 1, value: 0.5 }));
  d.manaAbs = [{ colors: ANY, colorsFn: (G, c) => (c.mem && c.mem.cols) || [] }];
  return d;
};
S['Winchhouse Landing'] = (d) => {
  d.manaAbs = [{ colors: ['C'] }];
  d.acts.push({ cost: { m: C('{2}'), tap: true }, label: 'Untap target equipped creature',
    eff: [fn((G, X, t) => untap(G, t && t.c, X.P), { tgt: tg({ side: 'you', tapped: true, fn: (G, c) => equipped(G, c) }), val: (G, P, c) => 0.5 + cv(c) * 0.2, label: 'Untap an equipped creature' })],
    ai: (G, P, c, when) => (when === 'end' && G.active === P.i && P.bf.some((x) => isCreature(x) && x.tapped && equipped(G, x)) ? { score: 0.8, targets: [{ c: P.bf.filter((x) => isCreature(x) && x.tapped && equipped(G, x)).sort((a, b) => cv(b) - cv(a))[0] }] } : null) });
  return d;
};

/* ============================ Rares ============================ */
S['Lady Neesa, Crimson Blade'] = (d) => {
  d.trig.push(T('attacks', { you: true, cond: (G, s, ev) => (ev.cs || []).length === 2 && ev.cs.includes(s),
    run: (G, X) => { const c = X.ev.cs.find((x) => x !== X.src); if (c) grantKw(G, c, ['first strike']); } }));
  return d;
};
S['Sound the Evacuation'] = (d) => {
  d.spell = [fn((G, X) => {
    const keep = new Set();
    for (const Q of G.players) {
      const cs = Q.bf.filter(isCreature);
      if (!cs.length) continue;
      const c = isHuman(G, Q) ? pickOne(G, Q, cs, 'Choose a creature to keep', (x) => cv(x), 'keep') : cs.slice().sort((a, b) => cv(b) - cv(a) || a.id - b.id)[0];
      keep.add(c);
      emit(G, 'info', `${Q.name} chooses ${c.def.name}.`, { who: Q.i, cards: [c.id] });
    }
    for (const c of allCreatures(G).filter((x) => !keep.has(x))) destroyPermanent(G, X.P, c, `to ${X.src.def.name}`);
    for (const Q of G.players) if (!Q.bf.some(isCreature)) drawN(G, Q, 1);
  }, { score: (G, P) => { const O = other(G, P); const theirs = O.bf.filter(isCreature).map(cv).sort((a, b) => b - a).slice(1).reduce((s, v) => s + v, 0); const mine = P.bf.filter(isCreature).map(cv).sort((a, b) => b - a).slice(1).reduce((s, v) => s + v, 0); return theirs - mine - 1; }, value: 3 })];
  return d;
};
S['Quarry Water Phantom'] = (d) => {
  d.trig.push(T('hitPlayer', { self: true, run: (G, X) => {
    const P = X.P, c = X.src;
    if (!yesNo(G, P, c, `Return ${c.def.name} to your hand to draw two cards, then discard a card?`, P.hand.length <= 2)) return;
    bounceCard(G, P, c);
    emit(G, 'bounce', `${c.def.name} returns to ${P.name}'s hand.`, { who: P.i, cards: [c.id] });
    drawN(G, P, 2); discardE(G, P, 1);
  } }));
  return d;
};
S['Seal the Testimony'] = (d) => {
  d.spell = [{ k: 'counter', what: 'spell' }, fn((G, X) => {
    const P = X.P;
    if (P.gy.length < 2) return;
    if (!yesNo(G, P, X.src, 'Exile two cards from your graveyard to draw two cards, then discard a card?', true)) return;
    const cs = isHuman(G, P) ? pickCards(G, { type: 'choose', reason: 'exile-cost', n: 2, min: 2, max: 2, zone: 'graveyard', cards: P.gy.map((c) => c.id), label: 'Exile two cards' }, P.gy.slice(), 2) : P.gy.slice().sort((a, b) => a.def.value - b.def.value).slice(0, 2);
    for (const c of cs) { P.gy.splice(P.gy.indexOf(c), 1); P.exile.push(c); }
    dirty(G);
    drawN(G, P, 2); discardE(G, P, 1);
  }, { score: () => 0.8 })];
  return d;
};
S['Soul-Tithe Collector'] = (d) => {
  d.acts.push({ cost: { m: C('{1}{B}') }, once: true, label: 'Sacrifice another creature: put a +1/+1 counter on it', cond: (G, P, c) => P.bf.some((x) => x !== c && isCreature(x)),
    run: (G, X) => {
      const P = X.P, cs = P.bf.filter((x) => x !== X.src && isCreature(x));
      const s = isHuman(G, P) ? pickOne(G, P, cs, 'Sacrifice another creature', (x) => -pv(G, x), 'sacrifice') : outletPick(G, P, X.src, G.combat ? 'blocks' : 'end') || fodder(G, cs);
      if (!s) return;
      const was = !!s.attacking;
      sacOne(G, P, X.src, [s], '');
      addCounters(G, X.src, 1);
      if (was) drawN(G, P, 1);
    },
    when: ['main1', 'main2', 'end', 'blocks'],
    ai: (G, P, c, when) => (outletPick(G, P, c, when) ? { score: 1 } : null) });
  return d;
};
S['Climb from the Catacombs'] = (d) => {
  d.addCost = { sac: { types: ['Creature'] }, discard: 1, sacWord: 'a creature' };
  d.spell = [fn((G, X, t) => {
    const c = t && t.c;
    if (!c) return;
    const Q = G.players.find((p) => p.gy.includes(c));
    if (!Q) return;
    Q.gy.splice(Q.gy.indexOf(c), 1);
    emit(G, 'raise', `${c.def.name} returns under ${X.P.name}'s control.`, { who: X.P.i, cards: [c.id] });
    L.putOntoBattlefield(G, X.P, c, {});
    if (onBf(G, c)) addCounters(G, c, 1);
  }, { tgt: { what: 'gy', f: { types: ['Creature'] } }, val: (G, P, c) => c.def.value, score: () => 0, value: 3, label: 'Choose a creature card in a graveyard' })];
  return d;
};
S['Jan Rosencrantz, Riskbreaker'] = (d) => {
  d.trig.push(exertT((G, X) => reflex(G, X, [{ k: 'pump', p: 0, t: 0, kw: ['double strike'], f: { side: 'you', attacking: true, other: true } }], 'Another attacking creature gains double strike'),
    { ask: 'another attacker gains double strike', ai: (G, P, c) => exertAi(G, P, c) && ((G.combat && G.combat.attackers) || []).some((x) => x !== c && pow(x) >= 2) }));
  return d;
};
S['Ignite the Powder Stores'] = (d) => {
  d.spell = [fn((G, X, t) => {
    const P = X.P;
    let n = 0;
    if (P.hand.length) {
      let cs;
      if (isHuman(G, P)) cs = pickCards(G, { type: 'choose', reason: 'discard', n: P.hand.length, min: 0, max: P.hand.length, zone: 'hand', cards: P.hand.map((c) => c.id), label: 'Discard any number of cards' }, P.hand.slice(), null);
      else { const lands = P.bf.filter(isLand).length; cs = P.hand.filter((c) => (isLand(c) && lands >= 5) || handValue(G, P, c) < 1.5); if (cs.length === 1 && P.hand.length > 1) cs.push(P.hand.filter((c) => !cs.includes(c)).sort((a, b) => handValue(G, P, a) - handValue(G, P, b))[0]); }
      for (const c of cs) { P.hand.splice(P.hand.indexOf(c), 1); P.gy.push(c); L.noteDiscard(G, P, c); }
      n = cs.length;
      dirty(G);
      if (n) { emit(G, 'discard', `${P.name} discards ${n === 1 ? 'a card' : `${n} cards`}.`, { who: P.i, cards: cs.map((c) => c.id) }); drawN(G, P, n); }
    }
    const dmg = n >= 2 ? 6 : 3;
    if (t) hit(G, X, t.c ? { c: t.c } : { p: t.p }, dmg);
  }, { tgt: { what: 'any', f: { types: ['Creature'] } }, val: (G, P, x) => (x.def ? (x.ctrl === P.i ? -1 : tou(x) - x.dmg <= 6 ? cv(x) : 0) : x.p === P.i ? -1 : 1 + (G.players[x.p].life <= 6 ? 4 : 0)), score: () => 0.4, value: 3, label: 'Any target' })];
  return d;
};
S['Snowfly Packmother'] = (d) => {
  d.trig.push(T('attacks', { you: true, cond: (G, s, ev) => (ev.cs || []).some((c) => pow(c) >= 5),
    run: (G, X) => { for (const c of X.ev.cs) if (onBf(G, c) && c.attacking) pump(G, c, 1, 1); } }));
  return d;
};
S['Damascus Crab'] = (d) => { d.trig.push(T('blocked', { self: true, run: (G, X) => addCounters(G, X.src, (X.ev.by || []).length) })); return d; };
S['Callo Merlose, VKP Inquisitor'] = (d) => {
  d.trig.push(T('attacks', { you: true, cond: (G, s, ev) => (ev.cs || []).length === 2, run: (G, X) => investigate(G, X.P, 1) }));
  d.trig.push(T('sac', { you: true, f: { types: ['Clue'] }, eff: tapOpp() }));
  return d;
};
S['Duke Bardorba of Graylands'] = (d) => {
  d.etb.push(...fx('Surveil 3.'));
  d.acts.push({ cost: { m: C('{2}'), tap: true }, label: 'Exile two cards from your graveyard: return a creature card to your hand',
    cond: (G, P) => creGy(P).length >= 1 && P.gy.length >= 3,
    run: (G, X) => {
      const P = X.P;
      const back = isHuman(G, P) ? pickOne(G, P, creGy(P), 'Return a creature card', (x) => x.def.value, 'return') : creGy(P).sort((a, b) => b.def.value - a.def.value)[0];
      const rest = P.gy.filter((c) => c !== back);
      const cs = isHuman(G, P) ? pickCards(G, { type: 'choose', reason: 'exile-cost', n: 2, min: 2, max: 2, zone: 'graveyard', cards: rest.map((c) => c.id), label: 'Exile two other cards' }, rest, 2) : rest.sort((a, b) => a.def.value - b.def.value).slice(0, 2);
      for (const c of cs) { P.gy.splice(P.gy.indexOf(c), 1); P.exile.push(c); }
      P.gy.splice(P.gy.indexOf(back), 1); P.hand.push(back);
      dirty(G);
      emit(G, 'raise', `${P.name} exiles ${cs.map((c) => c.def.name).join(' and ')} and returns ${back.def.name} to their hand.`, { who: P.i, cards: [back.id] });
    },
    ai: (G, P, c, when) => { const b = creGy(P).sort((a, x) => x.def.value - a.def.value)[0]; return b && b.def.value >= 2.5 && (when === 'end' || when === 'main2') ? { score: 0.8 + b.def.value * 0.2 } : null; } });
  return d;
};
S['Father Grissom, Blade Commander'] = (d) => {
  d.trig.push(T('combatStart', { you: true, run: (G, X) => {
    const P = X.P, O = X.O;
    const mine = P.bf.filter((c) => c !== X.src && isCreature(c));
    const theirs = O.bf.filter((c) => isCreature(c) && pow(c) <= 3);
    if (!mine.length || !theirs.length) return;
    let s;
    if (isHuman(G, P)) { if (!yesNo(G, P, X.src, `${X.src.def.name}: sacrifice another creature to borrow one of theirs with power 3 or less?`, false)) return; s = pickOne(G, P, mine, 'Sacrifice a creature', (x) => -pv(G, x), 'sacrifice'); }
    else { const f = fodder(G, mine); const best = theirs.sort((a, b) => cv(b) - cv(a))[0]; if (!(cv(best) >= pv(G, f) + 1.5)) return; s = f; }
    sacOne(G, P, X.src, [s], '');
    reflex(G, X, [fn((G2, X2, t) => {
      const c = t && t.c;
      if (!c || !onBf(G2, c)) return;
      gainControl(G2, X2.P, c, 'eot', X2.src);
      c.tapped = false;
      if (!c.tkw.includes('haste')) c.tkw.push('haste');
      dirty(G2);
      emit(G2, 'control', `${X2.P.name} gains control of ${c.def.name} until end of turn; it untaps and gains haste.`, { who: X2.P.i, cards: [c.id] });
    }, { tgt: tg({ side: 'opp', fn: (G2, c) => pow(c) <= 3 }), val: (G2, P2, c) => cv(c) + Math.max(0, pow(c)) * 0.4, label: 'Gain control of a creature with power 3 or less' })], 'Gain control of target creature');
  } }));
  return d;
};
S['Minotaur of the Gallows'] = (d) => {
  d.trig.push(exertT((G, X) => {
    const c = X.src;
    if (G.combat) { const k = G.combat.attackers.indexOf(c); if (k >= 0) G.combat.attackers.splice(k, 1); }
    c.attacking = false; dirty(G);
    emit(G, 'info', `${c.def.name} is removed from combat.`, { who: X.P.i, cards: [c.id] });
    reflex(G, X, [fn((G2, X2, t) => {
      const o = t && t.c, m = X2.src;
      if (!o || !onBf(G2, o) || !onBf(G2, m)) return;
      emit(G2, 'fight', `${m.def.name} fights ${o.def.name}.`, { who: X2.P.i, cards: [m.id, o.id] });
      const a = pow(m), b = pow(o);
      hit(G2, X2, { c: o }, a, m);
      hit(G2, Object.assign({}, X2, { P: G2.players[o.ctrl], O: X2.P }), { c: m }, b, o);
    }, { tgt: tg(OPP), val: (G2, P, o) => (pow(X.src) >= tou(o) - o.dmg ? cv(o) - (pow(o) >= tou(X.src) ? cv(X.src) * 0.8 : 0) : -1), label: 'Fight a creature defending player controls' })], 'It fights target creature');
  }, { ask: 'remove it from combat; it fights a creature', ai: (G, P, c) => other(G, P).bf.some((o) => isCreature(o) && pow(c) >= tou(o) && pow(o) < tou(c) && cv(o) >= 2) }));
  return d;
};
S['Sir Tieger, Shield Companion'] = (d) => {
  d.trig.push(T('attacks', { you: true, cond: equipAttack, eff: [fn((G, X, t) => { if (t && t.c) addCounters(G, t.c, 1); },
    { tgt: tg({ side: 'you', fn: (G, c) => !equipped(G, c) }, { min: 0 }), val: (G, P, c) => 0.5 + (c.attacking ? 0.3 : 0), label: 'Put a +1/+1 counter on an unequipped creature you control' })] }));
  return d;
};
S['Fandango'] = (d) => {
  d.etb.push(fn((G, X) => addCounters(G, X.src, 1, 'charge'), { score: () => 0.5, value: 0.5 }));
  d.statics.push({ who: 'equipped', p: 0, t: 0, kw: [], pFn: (G, s) => ctrCount(s, 'charge'), tFn: (G, s) => ctrCount(s, 'charge') });
  d.trig.push(T('hitPlayer', { hostOnly: true, run: (G, X) => addCounters(G, X.src, 1, 'charge') }));
  return d;
};
S['Twin-Gem Harness'] = (d) => {
  d.etb.push(fn((G, X) => {
    const P = X.P;
    const k = isHuman(G, P) ? chooseMode(G, P, X.src, `${X.src.def.name}: choose an ability`, ['Flying', 'Lifelink'], 0) : (P.life <= 8 ? 1 : 0);
    X.src.mem.kw = k ? 'lifelink' : 'flying';
    say(G, P, `${X.src.def.name}: ${X.src.mem.kw} is chosen.`, [X.src.id]);
  }, { score: () => 0.5, value: 0.5 }));
  d.statics.push({ who: 'equipped', p: 2, t: 2, kw: [] });
  d.statics.push({ who: 'equipped', p: 0, t: 0, kw: ['flying'], cond: (G, s) => !!s.mem && s.mem.kw === 'flying' });
  d.statics.push({ who: 'equipped', p: 0, t: 0, kw: ['lifelink'], cond: (G, s) => !!s.mem && s.mem.kw === 'lifelink' });
  return d;
};
S['Grimoire of Tithes'] = (d) => {
  d.acts.push({ cost: { m: C('{2}'), tap: true, life: 2, sac: { f: { types: ['Creature'] } } }, sorcery: true, label: 'Draw two cards', eff: fx('Draw two cards.'),
    ai: (G, P, c, when) => { const cs = P.bf.filter(isCreature); if (!cs.length || P.life <= 6 || when !== 'main2') return null; const x = fodder(G, cs); return x.token || pv(G, x) < 2.5 ? { score: 1.2 } : null; } });
  return d;
};
S['The Great Cathedral'] = (d) => {
  d.mana = ANY.slice();
  d.etb.push(fn((G, X) => { if (X.P.bf.filter((c) => isLand(c) && c !== X.src).length < 2 && onBf(G, X.src)) { X.src.tapped = true; dirty(G); emit(G, 'info', `${X.src.def.name} enters tapped.`, { who: X.P.i, cards: [X.src.id] }); } }, { score: () => 0, value: 0 }));
  return d;
};
// Approximation: it becomes a 5/5 Golem creature with trample (the engine doesn't make it an artifact for the turn)
S['Limestone Quarry'] = (d) => {
  d.manaAbs = [{ colors: ['C'], only: (purpose, c) => !(purpose.ability && purpose.src === c) }]; // it can't tap to animate itself
  d.acts.push({ cost: { m: C('{5}') }, sorcery: true, label: 'Becomes a 5/5 Golem artifact creature with trample until end of turn',
    cond: (G, P, c) => !(c.mem && c.mem.anim && G.turn < c.mem.anim.until),
    run: (G, X) => { const c = X.src; c.mem.anim = { p: 5, t: 5, until: G.turn + 1 }; if (!c.tkw.includes('trample')) c.tkw.push('trample'); dirty(G); emit(G, 'pump', `${c.def.name} becomes a 5/5 Golem artifact creature with trample until end of turn.`, { who: X.P.i, cards: [c.id] }); },
    ai: (G, P, c, when) => (when === 'main1' && !c.tapped && P.bf.filter((x) => isLand(x) && !x.tapped && x !== c).length >= 5 && !P.hand.some((x) => !isLand(x) && x.def.mv <= P.bf.filter(isLand).length - 1) ? { score: 1.2 } : null) });
  return d;
};

/* ============================ Mythics ============================ */
S['Ashley Riot, Riskbreaker'] = (d) => {
  d.etb.push(fn((G, X) => {
    if (!yesNo(G, X.P, X.src, 'Search your library for an Equipment card?', true)) return;
    searchLibrary(G, X.P, (c) => c.def.sub.includes('Equipment'), 1, 'hand', X.src.def.name);
  }, { score: () => 1.5, value: 1.5 }));
  d.trig.push(T('attack', { self: true, cond: (G, s) => equipped(G, s), run: (G, X) => {
    const P = X.P, me = X.src;
    const mine = equipmentOn(G, me);
    const cands = P.bf.filter((c) => hasSub(c, 'Equipment') && c.att !== me.id);
    if (!cands.length) return;
    const now = mine.reduce((s, e) => s + L.equipGain(G, P, e, me), 0);
    let e;
    if (isHuman(G, P)) { if (!yesNo(G, P, me, `${me.def.name}: swap another Equipment onto him (unattaching the rest)?`, false)) return; e = pickOne(G, P, cands, 'Choose an Equipment', (x) => x.def.value); }
    else { e = cands.sort((a, b) => L.equipGain(G, P, b, me) - L.equipGain(G, P, a, me))[0]; if (L.equipGain(G, P, e, me) <= now + 0.3) return; }
    attach(G, e, me);
    for (const x of mine) { x.att = null; }
    dirty(G);
    emit(G, 'info', `${me.def.name} takes up ${e.def.name}${mine.length ? ` and sets down ${mine.map((x) => x.def.name).join(' and ')}` : ''}.`, { who: P.i, cards: [me.id, e.id] });
  } }));
  return d;
};
S['Sydney Losstarot, Voice of Müllenkamp'] = (d) => {
  d.etb.push(fn((G, X) => {
    const P = X.P, O = X.O;
    emit(G, 'info', `${O.name} reveals their hand${O.hand.length ? `: ${O.hand.map((c) => c.def.name).join(', ')}` : ' (empty)'}.`, { who: O.i, cards: O.hand.map((c) => c.id) });
    const cs = O.hand.filter((c) => !isLand(c));
    if (!cs.length || !onBf(G, X.src)) return;
    const c = isHuman(G, P) ? pickOne(G, P, cs, 'Choose a nonland card to exile', (x) => x.def.value, 'choose') : cs.sort((a, b) => b.def.value - a.def.value || b.def.mv - a.def.mv)[0];
    O.hand.splice(O.hand.indexOf(c), 1); O.exile.push(c);
    X.src.mem.held = (X.src.mem.held || []).concat(c);
    X.src.mem.heldHand = c.id;
    dirty(G);
    emit(G, 'exile', `${c.def.name} is exiled until ${X.src.def.name} leaves the battlefield.`, { who: P.i, cards: [c.id] });
  }, { score: (G, P) => (other(G, P).hand.length ? 2 : 0.2), value: 2 }));
  // Leaves: the card returns to its owner's hand (it came from a hand), unless Sydney already cast it
  d.trig.push(T('leave', { self: true, run: (G, X) => {
    const m = X.ev.mem || (X.src && X.src.mem) || {};
    for (const c of m.held || []) { const O = G.players[c.owner]; const k = O.exile.indexOf(c); if (k < 0) continue; O.exile.splice(k, 1); O.hand.push(c); dirty(G); emit(G, 'info', `${c.def.name} returns to ${O.name}'s hand.`, { who: O.i, cards: [c.id] }); }
  } }));
  d.trig.push(T('hitPlayer', { self: true, run: (G, X) => {
    const P = X.P, held = (X.src.mem.held || []).filter((c) => G.players[c.owner].exile.includes(c));
    if (!held.length) return;
    const c = held[0];
    if (!yesNo(G, P, X.src, `Cast ${c.def.name} without paying its mana cost?`, true)) return;
    X.src.mem.held = X.src.mem.held.filter((x) => x !== c);
    castNow(G, P, c, { free: true });
  } }));
  return d;
};
S['Romeo Guildenstern, Crimson Commander'] = (d) => {
  d.etb.push(fn((G, X) => {
    const P = X.P, O = X.O;
    const mine = P.bf.filter((c) => c !== X.src && isCreature(c));
    const theirs = O.bf.filter(isCreature);
    if (!mine.length || !theirs.length) return;
    let s;
    if (isHuman(G, P)) { if (!yesNo(G, P, X.src, `${X.src.def.name}: sacrifice another creature to destroy one of theirs?`, false)) return; s = pickOne(G, P, mine, 'Sacrifice a creature', (x) => -pv(G, x), 'sacrifice'); }
    else { const f = fodder(G, mine); const best = theirs.sort((a, b) => cv(b) - cv(a))[0]; if (!(cv(best) > pv(G, f) + 0.5)) return; s = f; }
    const n = Math.max(0, pow(s));
    sacOne(G, P, X.src, [s], '');
    reflex(G, X, [{ k: 'destroy', f: { side: 'opp' } }, fn((G2, X2) => { if (n > 0) addCounters(G2, X2.src, n); }, { score: () => n * 0.8 })], 'Destroy target creature an opponent controls');
  }, { score: (G, P) => (P.bf.some(isCreature) && other(G, P).bf.some(isCreature) ? 2.5 : 0), value: 2.5 }));
  return d;
};
S['Damascus Golem'] = (d) => {
  d.trig.push(T('attack', { self: true, run: (G, X) => {
    const P = X.P, O = X.O, me = X.src;
    const crew = P.bf.filter((c) => c !== me && isCreature(c) && !c.tapped && !c.attacking);
    const theirs = O.bf.filter(isCreature);
    if (!crew.length || !theirs.length) return;
    let pick;
    if (isHuman(G, P)) {
      if (!yesNo(G, P, me, `${me.def.name}: tap one or two untapped creatures to deal damage equal to their total power?`, false)) return;
      pick = pickCards(G, { type: 'choose', reason: 'tap-cost', n: 2, min: 1, max: Math.min(2, crew.length), zone: 'battlefield', cards: crew.map((c) => c.id), label: 'Tap one or two creatures' }, crew, null).slice(0, 2);
    } else {
      // Spend blockers only when it kills something worth it and enough stay home
      const ranked = crew.slice().sort((a, b) => pow(b) - pow(a));
      const two = ranked.slice(0, 2), total = two.reduce((s, c) => s + Math.max(0, pow(c)), 0);
      const kill = theirs.filter((o) => tou(o) - o.dmg <= total).sort((a, b) => cv(b) - cv(a))[0];
      if (!kill || cv(kill) < 2) return;
      pick = ranked.filter((c, k) => k < 2 && (k === 0 || Math.max(0, pow(ranked[0])) < tou(kill) - kill.dmg));
    }
    if (!pick.length) return;
    const total = pick.reduce((s, c) => s + Math.max(0, pow(c)), 0);
    for (const c of pick) c.tapped = true;
    dirty(G);
    emit(G, 'tapfx', `${P.name} taps ${pick.map((c) => c.def.name).join(' and ')} (${me.def.name}).`, { who: P.i, cards: pick.map((c) => c.id) });
    reflex(G, X, [fn((G2, X2, t) => { if (t && t.c) hit(G2, X2, { c: t.c }, total); },
      { tgt: tg(OPP), val: (G2, P2, o) => (tou(o) - o.dmg <= total ? cv(o) : 0.1), label: `Deal ${total} damage to a creature defending player controls` })], `Deal ${total} damage to target creature`);
  } }));
  return d;
};

return S;
});
