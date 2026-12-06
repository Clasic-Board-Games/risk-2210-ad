import { MAP } from './map.js';
import { ENDLESS_CAP, type LadderId, type Rules, yearsFor } from './modes.js';
import { CMDS, CMD_NAME, PLAYER_COLORS, type BotLevel, type Card, type CardWhen, type Cmd, type TerrDef, type TerrType } from './types.js';

export const T: Record<string, TerrDef> = MAP.terr;
export const G = MAP.groups;
export const IDS = Object.keys(T);
export const LANDING = IDS.filter(i => T[i].landing);
/** Owner value for the neutral armies of a two-player game. */
export const NEUTRAL = 9;

/* ------------------------------------------------------------------ Command cards */

type DeckRow = [k: string, name: string, count: number, cost: number, when: CardWhen, ter?: TerrType];
const TERRAIN: Partial<Record<Cmd, TerrType>> = { land: 'land', naval: 'water', space: 'moon' };

/** 100 Command cards: 20 per Commander. */
export const DECKS: Record<Cmd, DeckRow[]> = {
  diplomat: [['legacy', 'Legacy Claim', 4, 0, 'game'], ['redeploy', 'Second Wind', 3, 0, 'end'], ['tstation', 'Orbital Charter', 3, 1, 'pre'], ['cease', 'Ceasefire Accord', 2, 2, 'react'], ['decoys', 'Decoy Shuffle', 2, 0, 'pre'], ['siphon', 'Energy Siphon', 2, 0, 'pre'], ['evac', 'Emergency Evac', 2, 0, 'react'], ['reduce', 'Disarmament Pact', 2, 2, 'pre']],
  land: [['shadow', 'Shadow Battalion', 5, 0, 'react'], ['assemble', 'Rapid Assembly', 3, 1, 'pre'], ['reinf', 'Field Reinforcements', 3, 0, 'pre'], ['scout', 'Scout Drop', 3, 0, 'pre'], ['legacy', 'Legacy Claim', 2, 0, 'game'], ['jam', 'Signal Jam', 2, 0, 'pre'], ['trap', 'Minefield', 1, 3, 'react'], ['sstation', 'Hidden Station', 1, 0, 'react']],
  naval: [['cache', 'Deep Cache', 5, 0, 'pre'], ['shadow', 'Tide Phantoms', 5, 0, 'react'], ['assemble', 'Dock Assembly', 3, 1, 'pre'], ['reinf', 'Fleet Reinforcements', 2, 0, 'pre'], ['legacy', 'Legacy Claim', 2, 0, 'game'], ['jam', 'Signal Jam', 2, 0, 'pre'], ['trap', 'Riptide Trap', 1, 3, 'react']],
  space: [['shadow', 'Void Cloak', 4, 0, 'react'], ['assemble', 'Lunar Assembly', 3, 1, 'pre'], ['descent', 'Orbital Descent', 3, 0, 'pre'], ['reinf', 'Lunar Reinforcements', 3, 0, 'pre'], ['legacy', 'Legacy Claim', 2, 0, 'game'], ['jam', 'Signal Jam', 2, 0, 'pre'], ['trap', 'Gravity Mines', 2, 2, 'react'], ['extract', 'Helium Harvest', 1, 1, 'pre']],
  nuclear: [['assassin', 'Assassin Drone', 3, 1, 'pre'], ['scatter', 'Cluster Strike', 3, 1, 'pre', 'land'], ['scatter', 'Depth Charges', 2, 1, 'pre', 'water'], ['scatter', 'Crater Burst', 2, 1, 'pre', 'moon'], ['rocket', 'Railgun Strike', 2, 2, 'pre', 'land'], ['rocket', 'Torpedo Salvo', 2, 2, 'pre', 'water'], ['rocket', 'Orbital Lance', 2, 2, 'pre', 'moon'], ['storm', 'Continental Storm', 1, 3, 'pre', 'land'], ['storm', 'Tidal Storm', 1, 3, 'pre', 'water'], ['storm', 'Lunar Storm', 1, 3, 'pre', 'moon'], ['doomsday', 'Doomsday Protocol', 1, 4, 'pre']],
};

export const CARD_TEXT: Record<string, string> = {
  legacy: 'End of game: +3 points if this Commander is alive.', redeploy: 'End of turn: one extra free move.', tstation: 'Place a Space Station on a land territory you hold.',
  cease: 'When invaded: cancel it. That player cannot invade you again this turn.', decoys: 'Move all your Commanders to the selected territory.', siphon: 'Take 1 energy from each opponent.',
  evac: 'When invaded: move all units out to your largest territory.', reduce: 'Each opponent removes 4 MODs, then you remove 2.',
  shadow: 'When invaded: +3 defending MODs.', assemble: '+3 MODs on the selected territory.', reinf: '+1 MOD on 3 different territories.', scout: 'Secret drop zone: 5 MODs land when you take it this turn.',
  jam: 'The opponent with the most cards cannot play cards during your turn.', trap: 'When invaded: attacker loses half the invading force.', sstation: 'When invaded: place a Space Station there.',
  cache: 'Secret target: +4 energy if you hold it at end of turn.', descent: 'Reveals a land target you may invade from the Moon this turn.', extract: '+7 energy if you hold a whole lunar colony at end of turn.',
  assassin: 'Roll a d8 at an enemy Commander in the selected territory: 3 or more destroys it.', scatter: 'Strike random territories: enemies there lose half their units.', rocket: 'Roll a d6 at the selected enemy territory: it loses that many.',
  storm: 'Roll for a zone: every territory there loses 1 unit.', doomsday: 'Every Warhead card is free for the rest of your turn.',
};
export const NEEDS_TARGET = ['assemble', 'tstation', 'decoys', 'rocket', 'assassin'];
export const WHEN_LABEL: Record<CardWhen, string> = { pre: 'Before invading', react: 'Reaction', end: 'End of turn', game: 'End of game' };

/* ------------------------------------------------------------------ state */

export interface Terr { o: number | null; m: number; c: Cmd[]; st: boolean; dev: boolean }

export interface PlayerStats { captured: number; attacks: number; battlesWon: number; cardsPlayed: number; eliminated: number; energySpent: number }

export interface PlayerState {
  id: string; name: string; color: string; bot: boolean; level: BotLevel;
  energy: number; cards: Card[]; out: boolean;
  stats: PlayerStats;
}

export interface Income { terr: number; base: number; bonus: number; list: string[]; st: number; mods: number; energy: number }

export interface Turn {
  p: number;
  step: 'deploy' | 'buy' | 'cards' | 'invade' | 'fortify';
  place: number; inc: Income; stMods: number; bought: number; taken: number; bonus: boolean; fort: number;
  cease: Record<number, true>; jam: Record<number, true>;
  /** Secret targets: only their owner sees them. */
  scout: string | null; cache: string | null; extract: boolean; descent: string | null;
  free: boolean; asked: string[]; nAtt: number; lastTarget: string | null; contested: boolean;
}

export interface Attack { from: string; to: string; dice: number; d8: boolean }

export type Pending =
  | { k: 'react'; q: number; atk: Attack; opts: number[] }
  | { k: 'move'; from: string; to: string; min: number; max: number; d8: number };

export type SetupStep = 'claim' | 'mods' | 'cmds';
export interface SetupPhase {
  k: 'setup'; step: SetupStep;
  /** Placement order: the high roller first, then clockwise (seat order). */
  order: number[];
  /** Index into order of whoever places now. */
  at: number;
  /** MODs each seat still has to place. */
  left: number[];
}
export type Phase =
  | SetupPhase
  | { k: 'bid'; bids: (number | null)[] }
  | { k: 'pick'; list: { p: number; b: number }[]; slots: (number | null)[]; pick: number }
  | { k: 'turns' }
  | { k: 'over'; reason: string; winner: number };

export interface Die { v: number; d8: boolean; win?: boolean }

export type GameEvent =
  | { n: number; k: 'battle'; p: number; q: number | null; from: string; to: string; a: Die[]; d: Die[]; aLoss: number; dLoss: number; captured: boolean; empty: boolean }
  | { n: number; k: 'card'; p: number; name: string; deck: Cmd; ck: string; tid: string | null; msg: string; react: boolean }
  | { n: number; k: 'bids'; list: { p: number; b: number }[] }
  | { n: number; k: 'year'; year: number }
  | { n: number; k: 'roll'; list: { p: number; v: number[] }[]; first: number };

export interface LogLine { n: number; seat: number; text: string }

export interface FinalSeat { seat: number; place: number; total: number; terr: number; bonus: number; legacy: number; energy: number; units: number; out: boolean }

export interface GameState {
  rules: Rules; ladder: LadderId | null; seed: number; rnd: number;
  years: number; year: number;
  players: PlayerState[]; t: Record<string, Terr>;
  decks: Record<Cmd, Card[]>;
  phase: Phase; order: number[]; ti: number; turn: Turn | null; pending: Pending | null;
  events: GameEvent[]; log: LogLine[]; seq: number; uid: number;
  startedAt: number; endedAt: number | null; final: FinalSeat[] | null;
}

export type Action =
  | { t: 'bid'; n: number }
  | { t: 'pick'; slot: number }
  | { t: 'place'; tid: string; n: number }
  | { t: 'placeMany'; items: { tid: string; n: number }[] }
  | { t: 'hire'; cmd: Cmd; tid: string }
  | { t: 'build'; tid: string }
  | { t: 'buy'; deck: Cmd }
  | { t: 'play'; uid: number; tid?: string | null }
  | { t: 'step'; to: 'cards' | 'invade' | 'fortify' }
  | { t: 'attack'; from: string; to: string; dice: number; d8: boolean }
  | { t: 'react'; uid: number | null }
  | { t: 'move'; n: number }
  | { t: 'fortify'; from: string; to: string; n: number }
  | { t: 'end' }
  | { t: 'claim'; tid: string }
  | { t: 'setupMods'; items: { tid: string; n: number }[] }
  | { t: 'setupCmds'; land: string; diplomat: string; station: string };

export type ApplyResult = { ok: true } | { ok: false; error: string };

/* ------------------------------------------------------------------ randomness (seeded, kept in the state) */

export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function rand(s: GameState) {
  s.rnd = (s.rnd + 0x6d2b79f5) >>> 0;
  let t = s.rnd;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const rnd = (s: GameState, n: number) => Math.floor(rand(s) * n);
const die = (s: GameState, n: number) => 1 + rnd(s, n);
function shuffle<X>(s: GameState, a: X[]): X[] { for (let i = a.length - 1; i > 0; i--) { const j = rnd(s, i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; }

/* ------------------------------------------------------------------ helpers */

export const units = (s: GameState, t: string) => s.t[t].m + s.t[t].c.length;
export const owned = (s: GameState, p: number) => IDS.filter(i => s.t[i].o === p);
export function cmdAt(s: GameState, p: number, c: Cmd): string | null { for (const i of IDS) { const x = s.t[i]; if (x.o === p && x.c.includes(c)) return i; } return null; }
export const stations = (s: GameState, p: number) => IDS.filter(i => s.t[i].o === p && s.t[i].st).length;
export const pname = (s: GameState, p: number | null | undefined) => (p === NEUTRAL ? 'Neutral' : p === null || p === undefined || !s.players[p] ? 'No one' : s.players[p].name);
export const alive = (s: GameState) => s.players.map((p, i) => i).filter(i => !s.players[i].out);

function log(s: GameState, text: string, seat = -1) { s.log.push({ n: ++s.seq, seat, text }); if (s.log.length > 80) s.log.shift(); }
function event(s: GameState, e: any) { s.events.push({ ...e, n: ++s.seq }); if (s.events.length > 30) s.events.shift(); }

function buildDecks(s: GameState): Record<Cmd, Card[]> {
  const out = {} as Record<Cmd, Card[]>;
  for (const k of CMDS) {
    const a: Card[] = [];
    for (const [ck, name, count, cost, when, ter] of DECKS[k]) for (let i = 0; i < count; i++) a.push({ k: ck, name, cost, when, ter: ter ?? TERRAIN[k] ?? null, deck: k, uid: ++s.uid });
    out[k] = shuffle(s, a);
  }
  return out;
}

/** Territories reachable in one step: borders, plus Earth stations to the Moon's landing zones and back. */
export function neighbors(s: GameState, tid: string, p: number) {
  const n = T[tid].adj.slice();
  if (T[tid].type === 'land' && s.t[tid].st && s.t[tid].o === p) n.push(...LANDING);
  if (T[tid].landing) for (const i of IDS) if (s.t[i].st && s.t[i].o === p && T[i].type === 'land') n.push(i);
  return n;
}

/* ------------------------------------------------------------------ setup */

export interface NewGameOpts { rules: Rules; ladder: LadderId | null; players: { id: string; name: string; bot: boolean; level?: BotLevel }[]; seed?: number; now?: number }

export function createGame(o: NewGameOpts): GameState {
  const seed = o.seed ?? Math.floor(Math.random() * 2 ** 31);
  const now = o.now ?? Date.now();
  const s: GameState = {
    rules: o.rules, ladder: o.ladder, seed, rnd: seed, years: yearsFor(o.rules), year: 1,
    players: o.players.map((x, i) => ({ id: x.id, name: x.name, color: PLAYER_COLORS[i % PLAYER_COLORS.length], bot: x.bot, level: x.level ?? 2, energy: 3, cards: [], out: false, stats: { captured: 0, attacks: 0, battlesWon: 0, cardsPlayed: 0, eliminated: 0, energySpent: 0 } })),
    t: {}, decks: {} as any, phase: { k: 'bid', bids: o.players.map(() => null) }, order: [], ti: 0, turn: null, pending: null,
    events: [], log: [], seq: 0, uid: 0, startedAt: now, endedAt: null, final: null,
  };
  s.decks = buildDecks(s);
  for (const i of IDS) s.t[i] = { o: null, m: 0, c: [], st: false, dev: false };
  const n = s.players.length;
  const land = shuffle(s, IDS.filter(i => T[i].type === 'land'));
  land.slice(0, 4).forEach(i => (s.t[i].dev = true));
  let open = land.slice(4);
  if (n === 2) {
    // Official two-player rules: neutral armies hold part of Earth, the seas and the Moon.
    const picks = [...open.slice(0, 16), ...shuffle(s, IDS.filter(i => T[i].type === 'water')).slice(0, 6), ...shuffle(s, IDS.filter(i => T[i].type === 'moon')).slice(0, 6)];
    picks.forEach(i => { s.t[i].o = NEUTRAL; s.t[i].m = 3; });
    open = open.slice(16);
  }
  const start = ({ 2: 30, 3: 35, 4: 30, 5: 25 } as Record<number, number>)[n] ?? 25;
  if (o.rules.deal === 'quick') {
    // Casual quick deal: territories, armies, Commanders and stations dealt out at random.
    const left = s.players.map(() => start);
    open.forEach((tid, k) => { const p = k % n; s.t[tid].o = p; s.t[tid].m = 1; left[p]--; });
    s.players.forEach((_, p) => {
      const mine = owned(s, p);
      while (left[p] > 0) { const t = mine[rnd(s, mine.length)], q = Math.min(3, left[p]); s.t[t].m += q; left[p] -= q; }
      mine.sort((a, b) => s.t[b].m - s.t[a].m);
      s.t[mine[0]].c.push('land');
      s.t[mine[1 % mine.length]].c.push('diplomat');
      const lands = mine.filter(i => T[i].type === 'land');
      s.t[lands[2 % lands.length]].st = true;
    });
    log(s, 'Four territories lie devastated. The armies are dealt out at random.');
    startYear(s);
    return s;
  }
  // Rulebook setup: everyone rolls a d6 (ties among the highest roll again); the high roller places first, then clockwise.
  const rolls: number[][] = s.players.map(() => []);
  let cands = s.players.map((_, i) => i);
  for (;;) {
    for (const p of cands) rolls[p].push(die(s, 6));
    const max = Math.max(...cands.map(p => rolls[p][rolls[p].length - 1]));
    cands = cands.filter(p => rolls[p][rolls[p].length - 1] === max);
    if (cands.length === 1) break;
  }
  const first = cands[0];
  s.phase = { k: 'setup', step: 'claim', order: s.players.map((_, i) => (first + i) % n), at: 0, left: s.players.map(() => start) };
  event(s, { k: 'roll', list: rolls.map((v, p) => ({ p, v })), first });
  log(s, `Four territories lie devastated. ${s.players[first].name} rolls highest and claims first.`);
  return s;
}

function startYear(s: GameState) {
  s.phase = { k: 'bid', bids: s.players.map(pl => (pl.out ? 0 : null)) };
  log(s, `Year ${s.year} begins: place your bids.`);
  event(s, { k: 'year', year: s.year });
}

/** Empty land territories that can still be claimed during setup. */
export const openLand = (s: GameState) => IDS.filter(i => T[i].type === 'land' && s.t[i].o === null && !s.t[i].dev);
/** Whose setup placement it is, or null outside setup. */
export const setupSeat = (s: GameState) => (s.phase.k === 'setup' ? s.phase.order[s.phase.at] : null);
/** How many MODs the seat must place in this setup step (1 while claiming, up to 3 after). */
export const setupNeed = (s: GameState) => { const ph = s.phase; if (ph.k !== 'setup') return 0; const p = ph.order[ph.at]; return ph.step === 'claim' ? 1 : ph.step === 'mods' ? Math.min(3, ph.left[p]) : 0; };

function advanceSetup(s: GameState, ph: SetupPhase) {
  const n = ph.order.length;
  if (ph.step === 'claim') {
    if (openLand(s).length) { ph.at = (ph.at + 1) % n; return; }
    ph.step = 'mods';
    log(s, 'Every land territory is claimed. Now place the rest of your armies, 3 at a time.');
    for (let k = 1; k <= n; k++) { const i = (ph.at + k) % n; if (ph.left[ph.order[i]] > 0) { ph.at = i; return; } }
  } else if (ph.step === 'mods') {
    for (let k = 1; k <= n; k++) { const i = (ph.at + k) % n; if (ph.left[ph.order[i]] > 0) { ph.at = i; return; } }
  } else if (ph.at + 1 < n) { ph.at++; return; } else { startYear(s); return; }
  ph.step = 'cmds'; ph.at = 0;
  log(s, 'All armies are on the board. Each commander now sets down a Land Commander, a Diplomat and a Space Station.');
}

function applySetup(s: GameState, ph: SetupPhase, seat: number, a: Action): ApplyResult {
  const pl = s.players[seat];
  if (ph.step === 'claim') {
    if (a.t !== 'claim') return { ok: false, error: 'Claim an empty land territory' };
    const x = s.t[a.tid];
    if (!x || T[a.tid].type !== 'land') return { ok: false, error: 'Only land territories can be claimed at the start' };
    if (x.dev) return { ok: false, error: 'That territory is devastated' };
    if (x.o !== null) return { ok: false, error: 'That territory is taken' };
    x.o = seat; x.m = 1; ph.left[seat]--;
    log(s, `${pl.name} claims ${T[a.tid].name}.`, seat);
  } else if (ph.step === 'mods') {
    if (a.t !== 'setupMods' || !Array.isArray(a.items)) return { ok: false, error: 'Place your MODs' };
    const need = Math.min(3, ph.left[seat]);
    let sum = 0;
    for (const it of a.items) {
      const k = Math.floor(Number(it?.n));
      if (!(k >= 1) || !s.t[it.tid] || s.t[it.tid].o !== seat) return { ok: false, error: 'Place MODs on your own territories' };
      sum += k;
    }
    if (sum !== need) return { ok: false, error: `Place exactly ${need} MOD${need === 1 ? '' : 's'}` };
    for (const it of a.items) s.t[it.tid].m += Math.floor(Number(it.n));
    ph.left[seat] -= need;
    log(s, `${pl.name} places ${need} MOD${need === 1 ? '' : 's'}.`, seat);
  } else {
    if (a.t !== 'setupCmds') return { ok: false, error: 'Set down your Commanders and Space Station' };
    for (const tid of [a.land, a.diplomat, a.station]) if (!s.t[tid] || s.t[tid].o !== seat) return { ok: false, error: 'Use your own territories' };
    if (T[a.station].type !== 'land') return { ok: false, error: 'Space Stations go on land' };
    s.t[a.land].c.push('land'); s.t[a.diplomat].c.push('diplomat'); s.t[a.station].st = true;
    log(s, `${pl.name} sets down a Land Commander in ${T[a.land].name}, a Diplomat in ${T[a.diplomat].name} and a Space Station in ${T[a.station].name}.`, seat);
  }
  advanceSetup(s, ph);
  return { ok: true };
}

/* ------------------------------------------------------------------ scoring */

export function income(s: GameState, p: number): Income {
  const mine = owned(s, p), n = mine.length, base = Math.max(3, Math.floor(n / 3));
  let bonus = 0; const list: string[] = [];
  for (const g of Object.keys(G)) {
    const mem = G[g].members.filter(i => !s.t[i].dev);
    if (mem.length && mem.every(i => s.t[i].o === p)) { bonus += G[g].bonus; list.push(`${G[g].name} +${G[g].bonus}`); }
  }
  return { terr: n, base, bonus, list, st: stations(s, p), mods: base + bonus, energy: base + bonus };
}

export function score(s: GameState, p: number) {
  const inc = income(s, p);
  let legacy = 0;
  for (const c of s.players[p].cards) if (c.k === 'legacy' && cmdAt(s, p, c.deck)) legacy += 3;
  let u = 0; for (const i of owned(s, p)) u += units(s, i);
  return { terr: inc.terr, bonus: inc.bonus, legacy, total: inc.terr + inc.bonus + legacy, energy: s.players[p].energy, units: u, list: inc.list };
}

export function standings(s: GameState): FinalSeat[] {
  const rows = s.players.map((pl, p) => ({ seat: p, ...score(s, p), out: pl.out }));
  rows.sort((a, b) => Number(a.out) - Number(b.out) || b.total - a.total || b.energy - a.energy || b.units - a.units || a.seat - b.seat);
  return rows.map((r, i) => ({ seat: r.seat, place: i + 1, total: r.total, terr: r.terr, bonus: r.bonus, legacy: r.legacy, energy: r.energy, units: r.units, out: r.out }));
}

function finish(s: GameState, reason: string, now: number) {
  s.final = standings(s);
  s.phase = { k: 'over', reason, winner: s.final[0].seat };
  s.turn = null; s.pending = null; s.endedAt = now;
  log(s, reason);
}

/* ------------------------------------------------------------------ bidding */

function resolveBids(s: GameState, bids: number[]) {
  const live = alive(s);
  const rank = live.map(p => ({ p, b: bids[p], tie: die(s, 6), r: rand(s) }));
  rank.forEach(x => { s.players[x.p].energy -= x.b; s.players[x.p].stats.energySpent += x.b; });
  rank.sort((a, b) => b.b - a.b || b.tie - a.tie || b.r - a.r);
  const list = rank.map(x => ({ p: x.p, b: x.b }));
  s.phase = { k: 'pick', list, slots: list.map(() => null), pick: 0 };
  log(s, 'Bids revealed: ' + list.map(x => `${pname(s, x.p)} ${x.b}`).join(', ') + '.');
  event(s, { k: 'bids', list });
  autoLastPick(s);
}

/** The last player to choose has only one place left: take it for them. */
function autoLastPick(s: GameState) {
  const ph = s.phase;
  if (ph.k !== 'pick') return;
  const free = ph.slots.map((x, i) => (x === null ? i : -1)).filter(i => i >= 0);
  if (free.length === 1 && ph.pick === ph.list.length - 1) takeSlot(s, ph.list[ph.pick].p, free[0]);
}

function takeSlot(s: GameState, p: number, slot: number) {
  const ph = s.phase;
  if (ph.k !== 'pick') return;
  ph.slots[slot] = p; ph.pick++;
  log(s, `${pname(s, p)} takes turn #${slot + 1}.`, p);
  if (ph.pick >= ph.list.length) {
    s.order = ph.slots.filter((x): x is number => x !== null);
    s.ti = 0; s.phase = { k: 'turns' };
    startTurn(s);
  } else autoLastPick(s);
}

/* ------------------------------------------------------------------ turn */

function startTurn(s: GameState) {
  const p = s.order[s.ti], inc = income(s, p);
  s.players[p].energy += inc.energy;
  let stMods = 0;
  for (const i of IDS) if (s.t[i].o === p && s.t[i].st) { s.t[i].m++; stMods++; }
  s.turn = { p, step: 'deploy', place: inc.mods, inc, stMods, bought: 0, taken: 0, bonus: false, fort: 1, cease: {}, jam: {}, scout: null, cache: null, extract: false, descent: null, free: false, asked: [], nAtt: 0, lastTarget: null, contested: false };
  log(s, `${pname(s, p)} collects ${inc.mods} MODs and ${inc.energy} energy${stMods ? ` (+${stMods} MOD${stMods > 1 ? 's' : ''} from stations)` : ''}.`, p);
}

function place(s: GameState, tid: string, n: number) {
  const tu = s.turn!;
  n = Math.min(Math.floor(n), tu.place);
  if (!T[tid] || n <= 0 || s.t[tid].o !== tu.p) return false;
  s.t[tid].m += n; tu.place -= n;
  if (tu.place === 0) tu.step = 'buy';
  return true;
}

function hire(s: GameState, type: Cmd, tid: string) {
  const p = s.turn!.p, pl = s.players[p];
  if (!CMDS.includes(type) || !T[tid] || cmdAt(s, p, type) || pl.energy < 3 || s.t[tid].o !== p) return false;
  pl.energy -= 3; pl.stats.energySpent += 3; s.t[tid].c.push(type);
  log(s, `${pname(s, p)} hires a ${CMD_NAME[type]} Commander in ${T[tid].name}.`, p);
  return true;
}

function build(s: GameState, tid: string) {
  const p = s.turn!.p, pl = s.players[p], x = s.t[tid];
  if (!x || pl.energy < 5 || x.o !== p || x.st || T[tid].type !== 'land' || stations(s, p) >= 4) return false;
  pl.energy -= 5; pl.stats.energySpent += 5; x.st = true;
  log(s, `${pname(s, p)} builds a Space Station in ${T[tid].name}.`, p);
  return true;
}

function buy(s: GameState, deck: Cmd) {
  const tu = s.turn!, p = tu.p, pl = s.players[p];
  if (!CMDS.includes(deck) || tu.bought >= 4 || pl.energy < 1 || !cmdAt(s, p, deck) || !s.decks[deck].length) return null;
  pl.energy -= 1; pl.stats.energySpent += 1; tu.bought++;
  const c = s.decks[deck].pop()!;
  pl.cards.push(c);
  log(s, `${pname(s, p)} buys a ${CMD_NAME[deck]} card.`, p);
  return c;
}

export function canAttack(s: GameState, from: string, to: string) {
  const tu = s.turn;
  if (!tu || !T[from] || !T[to]) return false;
  const p = tu.p, a = s.t[from], b = s.t[to];
  if (a.o !== p || b.o === p || b.dev || units(s, from) < 2 || (b.o !== null && tu.cease[b.o])) return false;
  const tf = T[from].type, tt = T[to].type;
  if (tf === 'moon' && tt === 'land') return tu.descent === to && !b.st && !!cmdAt(s, p, 'space');
  if (tf === 'land' && tt === 'moon') return a.st && !!T[to].landing && !!cmdAt(s, p, 'space');
  if (!T[from].adj.includes(to)) return false;
  if ((tf === 'water' || tt === 'water') && !cmdAt(s, p, 'naval')) return false;
  if ((tf === 'moon' || tt === 'moon') && !cmdAt(s, p, 'space')) return false;
  return true;
}
export const targets = (s: GameState, from: string) => IDS.filter(to => canAttack(s, from, to));

const fightsHere = (c: Cmd, tf: TerrType, tt: TerrType) => c === 'nuclear' || (c === 'land' && (tf === 'land' || tt === 'land')) || (c === 'naval' && (tf === 'water' || tt === 'water')) || (c === 'space' && (tf === 'moon' || tt === 'moon'));
/** How many of the attacker's Commanders roll a d8 in this battle. */
export function d8s(s: GameState, from: string, to: string) {
  const tf = T[from].type, tt = T[to].type;
  return s.t[from].c.filter(c => fightsHere(c, tf, tt)).length;
}

function lose(s: GameState, tid: string, n: number) {
  const x = s.t[tid];
  while (n > 0 && x.m + x.c.length > 0) { if (x.m > 0) x.m--; else x.c.pop(); n--; }
  if (x.m + x.c.length === 0 && !x.st) x.o = null;
}

function eliminate(s: GameState, by: number | null) {
  s.players.forEach((pl, q) => {
    if (!pl.out && owned(s, q).length === 0) {
      pl.out = true; pl.cards = [];
      if (by !== null && by !== q && s.players[by]) s.players[by].stats.eliminated++;
      log(s, `${pl.name} has been eliminated.`, q);
    }
  });
}

/** Roll one volley. Returns the dice; the territories are updated. */
function roll(s: GameState, atk: Attack) {
  const { from, to } = atk, tu = s.turn!, p = tu.p, b = s.t[to];
  const dice = Math.max(1, Math.min(Math.floor(atk.dice) || 3, 3, units(s, from) - 1));
  const defOwner = b.o;
  tu.contested = units(s, to) > 0 || (tu.lastTarget === to && tu.contested);
  tu.lastTarget = to;
  s.players[p].stats.attacks++;
  if (units(s, to) === 0) {
    event(s, { k: 'battle', p, q: defOwner, from, to, a: [], d: [], aLoss: 0, dLoss: 0, captured: true, empty: true });
    return { captured: true, min: 1, d8used: 0 };
  }
  const k8 = atk.d8 ? Math.min(dice, d8s(s, from, to)) : 0;
  const A: Die[] = []; for (let i = 0; i < dice; i++) { const e8 = i < k8; A.push({ v: die(s, e8 ? 8 : 6), d8: e8 }); }
  const nd = Math.min(2, units(s, to)), def8 = b.st ? nd : Math.min(nd, b.c.length), D: Die[] = [];
  for (let i = 0; i < nd; i++) { const f8 = i < def8; D.push({ v: die(s, f8 ? 8 : 6), d8: f8 }); }
  A.sort((x, y) => y.v - x.v); D.sort((x, y) => y.v - x.v);
  let aL = 0, dL = 0;
  for (let i = 0; i < Math.min(A.length, D.length); i++) {
    if (A[i].v > D[i].v) { dL++; A[i].win = true; D[i].win = false; } else { aL++; D[i].win = true; A[i].win = false; }
  }
  lose(s, from, aL); lose(s, to, dL);
  const captured = units(s, to) === 0;
  if (dL > aL) s.players[p].stats.battlesWon++;
  event(s, { k: 'battle', p, q: defOwner, from, to, a: A, d: D, aLoss: aL, dLoss: dL, captured, empty: false });
  log(s, `${pname(s, p)} attacks ${T[to].name} from ${T[from].name}: ${A.map(x => x.v).join('-')} vs ${D.map(x => x.v).join('-')}. ${aL ? `Attacker loses ${aL}. ` : ''}${dL ? `Defender loses ${dL}.` : ''}`.trim(), p);
  return { captured, min: dice, d8used: k8 };
}

function capture(s: GameState, from: string, to: string, count: number, d8used: number) {
  const a = s.t[from], b = s.t[to], tu = s.turn!, p = tu.p, prev = b.o;
  const tf = T[from].type, tt = T[to].type;
  let movers: Cmd[] = [];
  if (d8used) for (const c of a.c) { if (movers.length >= d8used) break; if (fightsHere(c, tf, tt)) movers.push(c); }
  const maxMove = units(s, from) - 1;
  count = Math.max(movers.length, Math.min(Math.floor(count), maxMove));
  movers = movers.slice(0, count);
  for (const c of movers) { a.c.splice(a.c.indexOf(c), 1); b.c.push(c); }
  const mm = Math.max(0, Math.min(count - movers.length, a.m - (a.c.length ? 0 : 1)));
  a.m -= mm; b.m += mm;
  if (b.m + b.c.length === 0) { b.m = 1; a.m = Math.max(0, a.m - 1); }
  if (b.st && prev !== p && stations(s, p) >= 4) { b.st = false; log(s, 'The captured station is scrapped (four is the limit).', p); }
  b.o = p;
  s.players[p].stats.captured++;
  if (prev !== null && prev !== p && tu.contested) tu.taken++;
  if (tu.taken >= 3 && !tu.bonus) {
    tu.bonus = true; s.players[p].energy += 1;
    const decks = CMDS.filter(k => cmdAt(s, p, k) && s.decks[k].length);
    if (decks.length) { const dk = decks[rnd(s, decks.length)]; s.players[p].cards.push(s.decks[dk].pop()!); }
    log(s, `${pname(s, p)} earns the 3-territory bonus: +1 energy and a card.`, p);
  }
  if (tu.scout === to) { b.m += 5; log(s, `Scout Drop lands 5 MODs in ${T[to].name}.`, p); tu.scout = 'done'; }
  log(s, `${pname(s, p)} takes ${T[to].name}${prev !== null && prev !== NEUTRAL && prev !== p ? ` from ${pname(s, prev)}` : ''}.`, p);
  eliminate(s, p);
}

export function reach(s: GameState, from: string) {
  const p = s.turn!.p, seen = new Set([from]), st = [from];
  while (st.length) { const x = st.pop()!; for (const y of neighbors(s, x, p)) if (!seen.has(y) && s.t[y].o === p && !s.t[y].dev) { seen.add(y); st.push(y); } }
  seen.delete(from);
  return [...seen];
}

function fortify(s: GameState, from: string, to: string, count: number) {
  const tu = s.turn!;
  if (tu.fort <= 0 || !T[from] || !T[to] || from === to || s.t[from].o !== tu.p || !reach(s, from).includes(to)) return false;
  const a = s.t[from], b = s.t[to];
  count = Math.min(Math.floor(count), units(s, from) - 1);
  if (count <= 0) return false;
  const mm = Math.min(count, Math.max(0, a.m - (a.c.length ? 0 : 1)));
  let rest = count - mm;
  a.m -= mm; b.m += mm;
  while (rest > 0 && a.c.length > 1) { b.c.push(a.c.pop()!); rest--; }
  if (rest > 0 && a.c.length === 1 && a.m > 0) { b.c.push(a.c.pop()!); rest--; }
  tu.fort--;
  log(s, `${pname(s, tu.p)} moves ${count} to ${T[to].name}.`, tu.p);
  return true;
}

function endTurn(s: GameState, now: number) {
  const tu = s.turn!, p = tu.p;
  if (tu.cache && s.t[tu.cache].o === p) { s.players[p].energy += 4; log(s, 'Deep Cache pays 4 energy.', p); }
  if (tu.extract && ['MS', 'MC', 'MD'].some(g => G[g].members.every(i => s.t[i].o === p))) { s.players[p].energy += 7; log(s, 'Helium Harvest pays 7 energy.', p); }
  s.ti++;
  while (s.ti < s.order.length && s.players[s.order[s.ti]].out) s.ti++;
  if (alive(s).length <= 1) return finish(s, `${pname(s, alive(s)[0] ?? null)} is the last commander standing.`, now);
  if (s.ti >= s.order.length) {
    if (s.year >= s.years) return finish(s, s.rules.mode === 'endless' ? `The war reached its ${ENDLESS_CAP}-year limit. Points decide.` : 'The war is over. Final scores are in.', now);
    s.year++; s.turn = null;
    s.phase = { k: 'bid', bids: s.players.map(pl => (pl.out ? 0 : null)) };
    log(s, `Year ${s.year} begins. Place your bids.`);
    event(s, { k: 'year', year: s.year });
    return;
  }
  startTurn(s);
}

/* ------------------------------------------------------------------ cards */

export function playable(s: GameState, p: number, c: Card, step: string) {
  const tu = s.turn;
  if (!cmdAt(s, p, c.deck) || s.players[p].energy < cardCost(s, c)) return false;
  if (tu && tu.jam[p]) return false;
  if (step === 'react') return c.when === 'react';
  if (c.when === 'pre') return step === 'buy' || step === 'cards';
  if (c.when === 'end') return step === 'fortify' || step === 'invade';
  return false;
}
export const cardCost = (s: GameState, c: Card) => (s.turn && s.turn.free && c.deck === 'nuclear' ? 0 : c.cost);

export function cardTargetOk(s: GameState, p: number, c: Card, tid: string | null | undefined) {
  if (!NEEDS_TARGET.includes(c.k)) return true;
  if (!tid || !T[tid]) return false;
  const x = s.t[tid], ty = T[tid].type;
  if (c.k === 'assemble') return x.o === p && ty === c.ter;
  if (c.k === 'tstation') return x.o === p && ty === 'land' && !x.st && stations(s, p) < 4;
  if (c.k === 'decoys') return x.o === p;
  if (c.k === 'rocket') return x.o !== null && x.o !== p && ty === c.ter;
  if (c.k === 'assassin') return x.o !== null && x.o !== p && x.c.length > 0;
  return true;
}

function playCard(s: GameState, p: number, uid: number, tid: string | null): ApplyResult {
  const pl = s.players[p], idx = pl.cards.findIndex(c => c.uid === uid), tu = s.turn!;
  if (idx < 0) return { ok: false, error: 'You do not hold that card' };
  const c = pl.cards[idx];
  if (!playable(s, p, c, tu.step)) return { ok: false, error: 'That card cannot be played now' };
  if (!cardTargetOk(s, p, c, tid)) return { ok: false, error: 'Select a valid territory for that card first' };
  const cost = cardCost(s, c);
  pl.energy -= cost; pl.stats.energySpent += cost; pl.cards.splice(idx, 1); pl.stats.cardsPlayed++;
  const mine = owned(s, p), zone = (ter: TerrType | null) => IDS.filter(i => T[i].type === ter);
  let msg = '', at: string | null = tid ?? null;
  switch (c.k) {
    case 'assemble': s.t[tid!].m += 3; msg = `+3 MODs in ${T[tid!].name}`; break;
    case 'reinf': { const ts = shuffle(s, mine.filter(i => T[i].type === c.ter)).slice(0, 3); ts.forEach(i => s.t[i].m++); msg = `+1 MOD on ${ts.length} territories`; at = ts[0] ?? null; break; }
    case 'tstation': s.t[tid!].st = true; msg = `Space Station raised in ${T[tid!].name}`; break;
    case 'decoys': for (const i of mine) if (i !== tid) { const x = s.t[i]; while (x.c.length && (x.m > 0 || x.c.length > 1)) s.t[tid!].c.push(x.c.pop()!); } msg = `Commanders regroup in ${T[tid!].name}`; break;
    case 'siphon': { let got = 0; s.players.forEach((q, k) => { if (k !== p && !q.out && q.energy > 0) { q.energy--; got++; } }); pl.energy += got; msg = `Siphoned ${got} energy`; break; }
    case 'reduce': {
      s.players.forEach((q, k) => { if (k !== p && !q.out) { let left = 4; for (const i of shuffle(s, owned(s, k))) while (left > 0 && s.t[i].m > 1) { s.t[i].m--; left--; } } });
      let l2 = 2; for (const i of mine) while (l2 > 0 && s.t[i].m > 1) { s.t[i].m--; l2--; }
      msg = 'Opponents lose 4 MODs each'; break;
    }
    case 'scout': {
      const cand = zone('land').filter(i => !s.t[i].dev); tu.scout = cand[rnd(s, cand.length)];
      if (s.t[tu.scout].o === p) { s.t[tu.scout].m += 5; at = tu.scout; tu.scout = 'done'; msg = 'Scouts land at once: +5 MODs'; } else { msg = 'Drop zone marked in secret'; at = null; }
      break;
    }
    case 'jam': { const opp = s.players.map((q, k) => ({ q, k })).filter(x => x.k !== p && !x.q.out).sort((a, b) => b.q.cards.length - a.q.cards.length)[0]; if (opp) { tu.jam[opp.k] = true; msg = `${opp.q.name} is jammed this turn`; } at = null; break; }
    case 'cache': { const w = zone('water'); tu.cache = w[rnd(s, w.length)]; msg = 'Cache target chosen in secret'; at = null; break; }
    case 'descent': { const lt = shuffle(s, zone('land').filter(i => s.t[i].o !== p && !s.t[i].dev && !s.t[i].st)); tu.descent = lt[0] ?? null; msg = tu.descent ? `Descent target: ${T[tu.descent].name}` : 'No descent target'; at = tu.descent; break; }
    case 'extract': tu.extract = true; msg = 'Harvest rigs deployed'; at = null; break;
    case 'redeploy': tu.fort++; msg = 'One extra move granted'; at = null; break;
    case 'assassin': { const r = die(s, 8); if (r >= 3) { const x = s.t[tid!], k = x.c.pop()!; msg = `Drone hits (${r}): ${CMD_NAME[k]} destroyed`; if (x.m + x.c.length === 0 && !x.st) x.o = null; } else msg = `Drone misses (${r})`; break; }
    case 'rocket': { const r = die(s, 6); lose(s, tid!, r); msg = `Strike rolls ${r} on ${T[tid!].name}`; break; }
    case 'scatter': {
      const z = shuffle(s, zone(c.ter).filter(i => !s.t[i].dev)).slice(0, c.ter === 'land' ? 3 : 2);
      for (const i of z) if (s.t[i].o !== null && s.t[i].o !== p) lose(s, i, Math.ceil(units(s, i) / 2));
      msg = 'Strikes ' + z.map(i => T[i].name).join(', '); at = z[0] ?? null; break;
    }
    case 'storm': {
      const tbl = c.ter === 'land' ? ['N', 'S', 'E', 'F', 'A', 'U'] : c.ter === 'water' ? ['P', 'AP', 'NA', 'SA', 'I', null] : ['MC', 'MC', 'MD', 'MD', 'MS', 'MS'];
      let g: string | null = null, rr = 0;
      while (!g) { rr = die(s, 6); g = tbl[rr - 1]; }
      for (const i of G[g].members) if (s.t[i].o !== null) lose(s, i, 1);
      msg = `Storm rolls ${rr}: ${G[g].name} is hit`; at = G[g].members[0]; break;
    }
    case 'doomsday': tu.free = true; msg = 'Warhead cards are free for the rest of this turn'; at = null; break;
    default: msg = `${c.name} played`;
  }
  log(s, `${pname(s, p)} plays ${c.name}: ${msg}.`, p);
  event(s, { k: 'card', p, name: c.name, deck: c.deck, ck: c.k, tid: at, msg, react: false });
  eliminate(s, p);
  return { ok: true };
}

export function reactions(s: GameState, q: number, to: string) {
  const ter = T[to].type;
  return s.players[q].cards.filter(c => {
    if (!playable(s, q, c, 'react')) return false;
    if (c.k === 'shadow' || c.k === 'trap') return c.ter === ter;
    if (c.k === 'sstation') return ter === 'land' && !s.t[to].st;
    return c.k === 'cease' || c.k === 'evac';
  });
}

function react(s: GameState, q: number, uid: number, atk: Attack) {
  const pl = s.players[q], idx = pl.cards.findIndex(c => c.uid === uid);
  if (idx < 0) return;
  const c = pl.cards[idx], { from, to } = atk;
  pl.energy -= c.cost; pl.stats.energySpent += c.cost; pl.cards.splice(idx, 1); pl.stats.cardsPlayed++;
  let msg = '';
  if (c.k === 'shadow') { s.t[to].m += 3; msg = '+3 defending MODs'; }
  if (c.k === 'trap') { const n = Math.ceil(units(s, from) / 2); lose(s, from, Math.min(n, units(s, from) - 1)); msg = `the invaders lose ${n}`; }
  if (c.k === 'sstation') { s.t[to].st = true; msg = 'a station rises'; }
  if (c.k === 'cease') { s.turn!.cease[q] = true; msg = 'the invasion is called off'; }
  if (c.k === 'evac') {
    const best = owned(s, q).filter(i => i !== to).sort((a, b) => units(s, b) - units(s, a))[0];
    if (best) { s.t[best].m += s.t[to].m; s.t[best].c.push(...s.t[to].c); s.t[to].m = 0; s.t[to].c = []; if (!s.t[to].st) s.t[to].o = null; }
    msg = 'units evacuated';
  }
  log(s, `${pname(s, q)} plays ${c.name}: ${msg}.`, q);
  event(s, { k: 'card', p: q, name: c.name, deck: c.deck, ck: c.k, tid: c.k === 'trap' ? from : to, msg, react: true });
}

/* ------------------------------------------------------------------ the one entry point */

/** Who may act right now (several players at once while bidding). */
export function canAct(s: GameState, seat: number): boolean {
  const ph = s.phase, pl = s.players[seat];
  if (!pl || pl.out) return false;
  if (ph.k === 'setup') return ph.order[ph.at] === seat;
  if (ph.k === 'bid') return ph.bids[seat] === null;
  if (ph.k === 'pick') return ph.list[ph.pick]?.p === seat;
  if (ph.k !== 'turns' || !s.turn) return false;
  if (s.pending?.k === 'react') return s.pending.q === seat;
  return s.turn.p === seat;
}

/** Resolve an attack after any reaction: roll, then ask the attacker how many move in if it fell. */
function resolveAttack(s: GameState, atk: Attack) {
  if (!canAttack(s, atk.from, atk.to)) return;
  const r = roll(s, atk);
  if (r.captured) {
    const max = units(s, atk.from) - 1;
    const min = Math.max(1, Math.min(r.min, max));
    if (max <= min) capture(s, atk.from, atk.to, max, r.d8used);
    else s.pending = { k: 'move', from: atk.from, to: atk.to, min, max, d8: r.d8used };
  }
}

export function apply(s: GameState, seat: number, a: Action, now = Date.now()): ApplyResult {
  const r = applyInner(s, seat, a, now);
  if (r.ok && s.phase.k === 'turns' && alive(s).length <= 1) finish(s, `${pname(s, alive(s)[0] ?? null)} is the last commander standing.`, now);
  return r;
}

function applyInner(s: GameState, seat: number, a: Action, now: number): ApplyResult {
  if (!a || typeof a !== 'object') return { ok: false, error: 'Bad move' };
  if (!canAct(s, seat)) return { ok: false, error: 'It is not your turn' };
  const ph = s.phase, pl = s.players[seat];
  if (ph.k === 'setup') return applySetup(s, ph, seat, a);
  if (ph.k === 'bid') {
    if (a.t !== 'bid') return { ok: false, error: 'Place your bid first' };
    const n = Math.floor(Number(a.n));
    if (!(n >= 0 && n <= pl.energy)) return { ok: false, error: `Bid between 0 and ${pl.energy}` };
    ph.bids[seat] = n;
    log(s, `${pl.name} locks in a secret bid.`, seat);
    if (ph.bids.every(b => b !== null)) resolveBids(s, ph.bids as number[]);
    return { ok: true };
  }
  if (ph.k === 'pick') {
    if (a.t !== 'pick') return { ok: false, error: 'Choose your place in the turn order' };
    if (ph.slots[a.slot] !== null || a.slot < 0 || a.slot >= ph.slots.length) return { ok: false, error: 'That place is taken' };
    takeSlot(s, seat, a.slot);
    return { ok: true };
  }
  const tu = s.turn!;
  const pend = s.pending;
  if (pend?.k === 'react') {
    if (a.t !== 'react') return { ok: false, error: 'Play a reaction or let the invasion happen' };
    if (a.uid !== null && !pend.opts.includes(a.uid)) return { ok: false, error: 'That card cannot react here' };
    s.pending = null;
    if (a.uid !== null) react(s, seat, a.uid, pend.atk);
    resolveAttack(s, pend.atk);
    return { ok: true };
  }
  if (pend?.k === 'move') {
    if (a.t !== 'move') return { ok: false, error: 'Choose how many units move in' };
    const n = Math.max(pend.min, Math.min(pend.max, Math.floor(Number(a.n)) || pend.min));
    s.pending = null;
    capture(s, pend.from, pend.to, n, pend.d8);
    return { ok: true };
  }
  switch (a.t) {
    case 'place':
      if (tu.step !== 'deploy') return { ok: false, error: 'All MODs are already deployed' };
      return place(s, a.tid, a.n) ? { ok: true } : { ok: false, error: 'Deploy on your own territories' };
    case 'placeMany': {
      if (tu.step !== 'deploy' || !Array.isArray(a.items)) return { ok: false, error: 'All MODs are already deployed' };
      for (const it of a.items) if (tu.step === 'deploy') place(s, it.tid, it.n);
      // Anything left over goes to your biggest territory so the turn can move on.
      if (tu.step === 'deploy') { const big = owned(s, seat).sort((x, y) => units(s, y) - units(s, x))[0]; if (big) place(s, big, tu.place); }
      return { ok: true };
    }
    case 'hire':
      if (tu.step !== 'buy') return { ok: false, error: 'Hire Commanders after deploying' };
      return hire(s, a.cmd, a.tid) ? { ok: true } : { ok: false, error: 'You need 3 energy, a territory of yours, and not already have that Commander' };
    case 'build':
      if (tu.step !== 'buy') return { ok: false, error: 'Build stations after deploying' };
      return build(s, a.tid) ? { ok: true } : { ok: false, error: 'Stations cost 5 energy and go on a land territory you hold (four at most)' };
    case 'buy':
      if (tu.step !== 'buy') return { ok: false, error: 'Buy cards after deploying' };
      return buy(s, a.deck) ? { ok: true } : { ok: false, error: 'You can buy 4 cards a turn, 1 energy each, from the decks of Commanders you have' };
    case 'play':
      return playCard(s, seat, a.uid, a.tid ?? null);
    case 'step': {
      const order = ['deploy', 'buy', 'cards', 'invade', 'fortify'];
      if (tu.step === 'deploy') return { ok: false, error: 'Deploy your MODs first' };
      if (order.indexOf(a.to) <= order.indexOf(tu.step)) return { ok: false, error: 'You cannot go back' };
      tu.step = a.to;
      return { ok: true };
    }
    case 'attack': {
      if (tu.step !== 'invade') return { ok: false, error: 'Invasions come after cards' };
      if (!canAttack(s, a.from, a.to)) return { ok: false, error: 'You cannot invade there' };
      const atk: Attack = { from: a.from, to: a.to, dice: a.dice, d8: a.d8 !== false };
      tu.nAtt++;
      const q = s.t[a.to].o;
      // The defender may react once per target per turn, before the first volley.
      if (q !== null && q !== NEUTRAL && !s.players[q].out && !tu.asked.includes(a.to)) {
        tu.asked.push(a.to);
        const opts = reactions(s, q, a.to);
        if (opts.length) { s.pending = { k: 'react', q, atk, opts: opts.map(c => c.uid) }; return { ok: true }; }
      }
      resolveAttack(s, atk);
      return { ok: true };
    }
    case 'fortify':
      if (tu.step !== 'invade' && tu.step !== 'fortify') return { ok: false, error: 'Fortify after invading' };
      tu.step = 'fortify';
      return fortify(s, a.from, a.to, a.n) ? { ok: true } : { ok: false, error: 'Move along a chain of your own territories, leaving one behind' };
    case 'end':
      if (tu.step === 'deploy') return { ok: false, error: 'Deploy your MODs first' };
      endTurn(s, now);
      return { ok: true };
    default:
      return { ok: false, error: 'Unknown move' };
  }
}
