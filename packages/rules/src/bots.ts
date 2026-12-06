import {
  G, IDS, NEEDS_TARGET, NEUTRAL, T, canAttack, openLand, setupNeed, cardTargetOk, cmdAt, owned, playable, reach, reactions, stations, targets, units,
  type Action, type GameState,
} from './engine.js';
import { CMDS, type BotLevel, type Cmd } from './types.js';

/* Bots see only what a player at the table sees, except that they act on their own hand. Each call returns one move. */

function threat(s: GameState, p: number, tid: string) {
  let th = 0;
  for (const n of T[tid].adj) { const o = s.t[n].o; if (o !== null && o !== p && o !== NEUTRAL) th += units(s, n); }
  return th;
}
const border = (s: GameState, p: number, tid: string) => T[tid].adj.some(n => s.t[n].o !== p && !s.t[n].dev);
function groupNeed(s: GameState, p: number, tid: string) {
  const mem = G[T[tid].group].members.filter(i => !s.t[i].dev);
  return mem.length ? mem.filter(i => s.t[i].o === p).length / mem.length : 0;
}
/** A small deterministic "coin" so bot choices don't need their own random source. */
const coin = (s: GameState, salt: number) => ((s.seq * 7919 + salt * 104729 + s.year * 31) % 1000) / 1000;

export function botBid(s: GameState, p: number, L: BotLevel) {
  const e = s.players[p].energy;
  if (L === 1) return Math.min(e, Math.floor(coin(s, p) * 3));
  if (s.year === s.years) return Math.min(e, Math.floor(e * (L >= 4 ? 0.35 : 0.45)));
  if (s.year === s.years - 1 && L >= 4) return Math.min(e, 1);
  if (s.year === 1 && L >= 3) return Math.min(e, 2);
  return Math.min(e, (coin(s, p + 5) < 0.5 ? 0 : 1) + (L >= 3 ? 1 : 0));
}

function botSlot(s: GameState, L: BotLevel) {
  const ph = s.phase;
  if (ph.k !== 'pick') return 0;
  const free = ph.slots.map((x, i) => (x === null ? i : -1)).filter(i => i >= 0);
  if (L === 1) return free[Math.floor(coin(s, 3) * free.length)];
  if (s.year === s.years) return free[free.length - 1];
  if (s.year === 1 && L >= 3) return free[0];
  return L >= 3 ? free[free.length - 1] : free[0];
}

function deployPlan(s: GameState, p: number, L: BotLevel) {
  const mine = owned(s, p);
  let b = mine.filter(i => border(s, p, i));
  if (!b.length) b = mine;
  let left = s.turn!.place;
  const items: { tid: string; n: number }[] = [];
  if (L === 1) {
    let k = 0;
    while (left > 0) { items.push({ tid: b[(k * 7 + s.seq) % b.length], n: 1 }); left--; k++; }
    return items;
  }
  const val = (x: string) => {
    let att = 0;
    for (const n of T[x].adj) { const o = s.t[n].o; if (o !== p && !s.t[n].dev) att = Math.max(att, groupNeed(s, p, n) * 6 + 4 - units(s, n) * 0.7 + (o === null ? 2 : 0)); }
    return (L >= 3 ? att : 0) + (threat(s, p, x) - units(s, x)) * (L >= 3 ? 0.4 : 1) + groupNeed(s, p, x) * 4 * Math.min(L - 1, 2);
  };
  b = b.slice().sort((x, y) => val(y) - val(x));
  const spots = b.slice(0, L >= 3 ? 2 : 3);
  let k = 0;
  while (left > 0) { const n = L >= 3 && k === 0 ? Math.max(1, Math.ceil(left * 0.75)) : 1; items.push({ tid: spots[k % spots.length], n: Math.min(n, left) }); left -= Math.min(n, left); k++; }
  return items;
}

function buyMove(s: GameState, p: number, L: BotLevel): Action | null {
  const pl = s.players[p], tu = s.turn!, mine = owned(s, p);
  const best = mine.slice().sort((a, b) => units(s, b) - units(s, a));
  const afford = (n: number) => pl.energy - n >= 0;
  const coastal = best.filter(i => T[i].adj.some(n => T[n].type === 'water'));
  if (L >= 2 && !cmdAt(s, p, 'naval') && afford(3) && coastal.length && (s.year <= 2 || L >= 3)) return { t: 'hire', cmd: 'naval', tid: coastal[0] };
  if (L >= 4 && !cmdAt(s, p, 'nuclear') && afford(6) && s.year >= 3) return { t: 'hire', cmd: 'nuclear', tid: best[0] };
  if (L >= 2 && !cmdAt(s, p, 'land') && afford(3)) return { t: 'hire', cmd: 'land', tid: best[0] };
  const landSafe = best.filter(i => T[i].type === 'land' && !s.t[i].st);
  if (L >= 3 && s.year < s.years && stations(s, p) < 3 && afford(5) && landSafe.length && !tu.asked.includes('built')) { tu.asked.push('built'); return { t: 'build', tid: landSafe[0] }; }
  if (L >= 3 && !cmdAt(s, p, 'space') && stations(s, p) && afford(3) && s.year >= 2) { const stt = best.find(i => s.t[i].st && T[i].type === 'land'); if (stt) return { t: 'hire', cmd: 'space', tid: stt }; }
  const want = L === 1 ? s.year % 2 : L === 2 ? 1 : 4;
  const decks = CMDS.filter(k => cmdAt(s, p, k) && s.decks[k].length);
  if (tu.bought < want && decks.length && afford(1)) return { t: 'buy', deck: decks[(tu.bought + s.year) % decks.length] as Cmd };
  return null;
}

function cardMove(s: GameState, p: number, L: BotLevel): Action | null {
  if (L === 1) return null;
  const pl = s.players[p], tu = s.turn!;
  for (let i = pl.cards.length - 1; i >= 0; i--) {
    const c = pl.cards[i];
    if (!playable(s, p, c, tu.step)) continue;
    const mine = owned(s, p);
    let tid: string | undefined;
    if (c.k === 'assemble') tid = mine.filter(x => T[x].type === c.ter && border(s, p, x)).sort((a, b) => threat(s, p, b) - threat(s, p, a))[0] ?? mine.find(x => T[x].type === c.ter);
    else if (c.k === 'tstation') tid = mine.find(x => T[x].type === 'land' && !s.t[x].st);
    else if (c.k === 'rocket') tid = IDS.filter(x => { const o = s.t[x].o; return o !== null && o !== p && o !== NEUTRAL && T[x].type === c.ter; }).sort((a, b) => units(s, b) - units(s, a))[0];
    else if (c.k === 'assassin') tid = IDS.find(x => { const o = s.t[x].o; return o !== null && o !== p && s.t[x].c.length > 0; });
    else if (['decoys', 'storm', 'doomsday', 'redeploy'].includes(c.k)) continue;
    if (NEEDS_TARGET.includes(c.k) && (!tid || !cardTargetOk(s, p, c, tid))) continue;
    return { t: 'play', uid: c.uid, tid: tid ?? null };
  }
  return null;
}

function attackMove(s: GameState, p: number, L: BotLevel): Action | null {
  const tu = s.turn!;
  if (tu.nAtt >= 40) return null;
  const last = s.year === s.years;
  // Keep hammering the last target while the odds still hold.
  if (tu.lastTarget) {
    const from = owned(s, p).filter(f => canAttack(s, f, tu.lastTarget!)).sort((a, b) => units(s, b) - units(s, a))[0];
    if (from && units(s, from) > units(s, tu.lastTarget) * 0.8 + 1 && units(s, from) >= 3) return { t: 'attack', from, to: tu.lastTarget, dice: 3, d8: true };
  }
  const ratio = [0, 2.2, 1.5, 1.4, 1.4][L] * (last ? 0.85 : 1);
  let best: { from: string; to: string } | null = null, bs = -1e9;
  for (const f of owned(s, p)) {
    if (units(s, f) < 3) continue;
    for (const t of targets(s, f)) {
      const a = units(s, f) - 1, dd = units(s, t);
      if (a < dd * ratio + (L === 1 ? (s.seq % 3) : 0)) continue;
      const sc = a - dd * 1.5 + (L >= 3 ? groupNeed(s, p, t) * 6 : 0) + (dd === 0 ? 2 : 0) + (L >= 4 && groupNeed(s, p, t) > 0.6 ? 3 : 0) + (s.t[t].st ? 3 : 0) + (T[t].type === 'moon' ? 1 : 0);
      if (sc > bs) { bs = sc; best = { from: f, to: t }; }
    }
  }
  return best ? { t: 'attack', from: best.from, to: best.to, dice: 3, d8: true } : null;
}

function moveCount(s: GameState, p: number, from: string, min: number, max: number) {
  const u = max;
  return border(s, p, from) ? Math.max(min, Math.ceil(u / 2)) : u;
}

function fortifyMove(s: GameState, p: number): Action | null {
  const tu = s.turn!;
  if (tu.fort <= 0) return null;
  const mine = owned(s, p);
  const inner = mine.filter(i => !border(s, p, i) && units(s, i) > 1).sort((a, b) => units(s, b) - units(s, a))[0];
  if (!inner) return null;
  const dest = reach(s, inner).filter(i => border(s, p, i)).sort((a, b) => threat(s, p, b) - threat(s, p, a))[0];
  if (!dest) return null;
  return { t: 'fortify', from: inner, to: dest, n: units(s, inner) - 1 };
}

function reactMove(s: GameState, q: number, L: BotLevel, from: string, to: string): number | null {
  if (L === 1 && coin(s, q) < 0.6) return null;
  const opts = reactions(s, q, to);
  if (!opts.length) return null;
  const a = units(s, from), dd = units(s, to);
  const pick = opts.find(c => c.k === 'trap' && a >= 6) ?? opts.find(c => c.k === 'shadow' && a > dd) ?? opts.find(c => c.k === 'cease' && a > dd * 2 && L >= 3) ?? opts.find(c => c.k === 'sstation');
  return pick ? pick.uid : null;
}

/** The next move for a bot (or a player on autopilot) in this seat, or null if it is not theirs to make. */
/* ------------------------------------------------------------------ setup: claiming, placing, Commanders */

function claimMove(s: GameState, p: number, L: BotLevel): string {
  const open = openLand(s);
  if (L === 1) return open[Math.floor(coin(s, 11) * open.length)];
  let best = open[0], bs = -1e9;
  for (const i of open) {
    const mem = G[T[i].group].members.filter(m => T[m].type === 'land' && !s.t[m].dev);
    let mine = 0, foes = 0;
    for (const m of mem) { const o = s.t[m].o; if (o === p) mine++; else if (o !== null) foes++; }
    const adjMine = T[i].adj.filter(n => s.t[n].o === p).length;
    // Small, valuable continents first (Commander bots and up), stay together, avoid crowded ones.
    const value = L >= 3 ? (G[T[i].group].bonus / Math.max(1, mem.length)) * 6 : 0;
    const sc = mine * 3 - foes * (L >= 3 ? 2.5 : 1.5) + adjMine * 1.5 + value + coin(s, i.length * 13 + i.charCodeAt(i.length - 1)) * 1.2;
    if (sc > bs) { bs = sc; best = i; }
  }
  return best;
}

function setupModsPlan(s: GameState, p: number, L: BotLevel): { tid: string; n: number }[] {
  const need = setupNeed(s), mine = owned(s, p);
  if (L === 1) return Array.from({ length: need }, (_, k) => ({ tid: mine[Math.floor(coin(s, 17 + k) * mine.length)], n: 1 }));
  // Strengthen the most threatened borders; stronger bots stack where they hold most of a continent.
  const rank = mine.map(i => ({ i, sc: (border(s, p, i) ? 5 : 0) + threat(s, p, i) * 0.6 + (L >= 3 ? groupNeed(s, p, i) * 6 : 0) - units(s, i) * (L >= 3 ? 0.25 : 0.5) }))
    .sort((a, b) => b.sc - a.sc);
  if (L >= 3) return [{ tid: rank[0].i, n: need }];
  return Array.from({ length: need }, (_, k) => ({ tid: rank[k % Math.min(rank.length, 2)].i, n: 1 }));
}

function setupCmdsMove(s: GameState, p: number): Action {
  const mine = owned(s, p).sort((a, b) => units(s, b) - units(s, a));
  const frontline = mine.filter(i => border(s, p, i));
  const land = (frontline[0] ?? mine[0]);
  const safe = mine.slice().sort((a, b) => threat(s, p, a) - threat(s, p, b) || units(s, b) - units(s, a));
  const diplomat = safe[0] ?? land;
  const station = safe.find(i => i !== diplomat) ?? diplomat;
  return { t: 'setupCmds', land, diplomat, station };
}

export function botAction(s: GameState, level: BotLevel, seat: number): Action | null {
  const L = level, ph = s.phase;
  if (ph.k === 'setup') {
    if (ph.order[ph.at] !== seat) return null;
    if (ph.step === 'claim') return { t: 'claim', tid: claimMove(s, seat, L) };
    if (ph.step === 'mods') return { t: 'setupMods', items: setupModsPlan(s, seat, L) };
    return setupCmdsMove(s, seat);
  }
  if (ph.k === 'bid') return ph.bids[seat] === null ? { t: 'bid', n: botBid(s, seat, L) } : null;
  if (ph.k === 'pick') return ph.list[ph.pick]?.p === seat ? { t: 'pick', slot: botSlot(s, L) } : null;
  if (ph.k !== 'turns' || !s.turn) return null;
  const pend = s.pending;
  if (pend?.k === 'react') return pend.q === seat ? { t: 'react', uid: reactMove(s, seat, L, pend.atk.from, pend.atk.to) } : null;
  if (s.turn.p !== seat) return null;
  if (pend?.k === 'move') return { t: 'move', n: moveCount(s, seat, pend.from, pend.min, pend.max) };
  const tu = s.turn;
  switch (tu.step) {
    case 'deploy': return { t: 'placeMany', items: deployPlan(s, seat, L) };
    case 'buy': return buyMove(s, seat, L) ?? cardMove(s, seat, L) ?? { t: 'step', to: 'invade' };
    case 'cards': return cardMove(s, seat, L) ?? { t: 'step', to: 'invade' };
    case 'invade': return attackMove(s, seat, L) ?? fortifyMove(s, seat) ?? { t: 'end' };
    case 'fortify': return fortifyMove(s, seat) ?? { t: 'end' };
  }
  return null;
}
