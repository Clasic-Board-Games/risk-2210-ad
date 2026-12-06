import { CARD_TEXT, IDS, openLand, setupNeed, cardCost, cardTargetOk, income, playable, reactions, score, type FinalSeat, type GameEvent, type GameState, type LogLine, type Terr } from './engine.js';
import type { LadderId, Rules } from './modes.js';
import { CMDS, type BotLevel, type Card, type Cmd } from './types.js';

export interface CardView extends Card { text: string; playable: boolean; needsTarget: boolean; costNow: number }

export interface SeatView {
  name: string; color: string; bot: boolean; level: BotLevel | null; out: boolean;
  energy: number; cards: number; terr: number; score: number; mods: number; bid: 'waiting' | 'locked' | null;
}

export type PhaseView =
  | { k: 'setup'; step: 'claim' | 'mods' | 'cmds'; order: number[]; at: number; p: number; left: number[]; need: number; open: number }
  | { k: 'bid' }
  | { k: 'pick'; list: { p: number; b: number }[]; slots: (number | null)[]; pick: number }
  | { k: 'turns' }
  | { k: 'over'; reason: string; winner: number };

export interface TurnView {
  p: number; step: string; place: number; inc: { terr: number; base: number; bonus: number; list: string[]; mods: number; st: number };
  stMods: number; bought: number; taken: number; bonus: boolean; fort: number; free: boolean; descent: string | null;
  /** Secret targets, shown only to the player whose turn it is. */
  scout: string | null; cache: string | null; extract: boolean;
  lastTarget: string | null; jammed: number[];
}

export interface YourView {
  seat: number; canAct: boolean; hand: CardView[];
  react: { from: string; to: string; att: number; opts: CardView[] } | null;
  move: { from: string; to: string; min: number; max: number } | null;
}

export interface GameView {
  rules: Rules; ladder: LadderId | null; year: number; years: number;
  phase: PhaseView; order: number[]; ti: number; turn: TurnView | null;
  /** Someone is deciding whether to react to an invasion (the attacker waits). */
  waitingOn: number | null;
  t: Record<string, Terr>; decks: Record<Cmd, number>;
  players: SeatView[]; you: YourView | null; events: GameEvent[]; log: LogLine[]; final: FinalSeat[] | null; startedAt: number;
}

function cardView(s: GameState, seat: number, c: Card, step: string, tid: string | null = null): CardView {
  return { ...c, text: CARD_TEXT[c.k] ?? '', playable: playable(s, seat, c, step), needsTarget: !cardTargetOk(s, seat, c, tid) || ['assemble', 'tstation', 'decoys', 'rocket', 'assassin'].includes(c.k), costNow: cardCost(s, c) };
}

export function viewFor(s: GameState, seat: number | null): GameView {
  const ph = s.phase, tu = s.turn;
  const players: SeatView[] = s.players.map((p, i) => {
    const inc = income(s, i);
    return {
      name: p.name, color: p.color, bot: p.bot, level: p.bot ? p.level : null, out: p.out, energy: p.energy, cards: p.cards.length,
      terr: inc.terr, score: score(s, i).total, mods: inc.mods, bid: ph.k === 'bid' ? (ph.bids[i] === null ? 'waiting' : 'locked') : null,
    };
  });
  const phase: PhaseView = ph.k === 'setup' ? { k: 'setup', step: ph.step, order: ph.order, at: ph.at, p: ph.order[ph.at], left: ph.left.slice(), need: setupNeed(s), open: openLand(s).length } : ph.k === 'bid' ? { k: 'bid' } : ph.k === 'pick' ? { k: 'pick', list: ph.list, slots: ph.slots, pick: ph.pick } : ph.k === 'turns' ? { k: 'turns' } : { ...ph };
  const mine = !!tu && tu.p === seat;
  const turn: TurnView | null = tu ? {
    p: tu.p, step: tu.step, place: tu.place, inc: { terr: tu.inc.terr, base: tu.inc.base, bonus: tu.inc.bonus, list: tu.inc.list, mods: tu.inc.mods, st: tu.inc.st },
    stMods: tu.stMods, bought: tu.bought, taken: tu.taken, bonus: tu.bonus, fort: tu.fort, free: tu.free, descent: tu.descent,
    scout: mine && tu.scout !== 'done' ? tu.scout : null, cache: mine ? tu.cache : null, extract: tu.extract, lastTarget: tu.lastTarget,
    jammed: Object.keys(tu.jam).map(Number),
  } : null;
  let you: YourView | null = null;
  if (seat !== null && seat >= 0 && s.players[seat]) {
    const step = tu && tu.p === seat ? tu.step : 'wait';
    const pend = s.pending;
    you = {
      seat, canAct: canActView(s, seat),
      hand: s.players[seat].cards.map(c => cardView(s, seat, c, step)),
      react: pend?.k === 'react' && pend.q === seat ? { from: pend.atk.from, to: pend.atk.to, att: tu!.p, opts: reactions(s, seat, pend.atk.to).map(c => cardView(s, seat, c, 'react')) } : null,
      move: pend?.k === 'move' && tu?.p === seat ? { from: pend.from, to: pend.to, min: pend.min, max: pend.max } : null,
    };
  }
  const t: Record<string, Terr> = {};
  for (const i of IDS) { const x = s.t[i]; t[i] = { o: x.o, m: x.m, c: x.c.slice(), st: x.st, dev: x.dev }; }
  const decks = Object.fromEntries(CMDS.map(k => [k, s.decks[k].length])) as Record<Cmd, number>;
  return {
    rules: s.rules, ladder: s.ladder, year: s.year, years: s.years, phase, order: s.order, ti: s.ti, turn,
    waitingOn: s.pending?.k === 'react' ? s.pending.q : null, t, decks, players, you,
    events: s.events.slice(-20), log: s.log.slice(-60), final: s.final, startedAt: s.startedAt,
  };
}

function canActView(s: GameState, seat: number) {
  const ph = s.phase;
  if (s.players[seat].out) return false;
  if (ph.k === 'setup') return ph.order[ph.at] === seat;
  if (ph.k === 'bid') return ph.bids[seat] === null;
  if (ph.k === 'pick') return ph.list[ph.pick]?.p === seat;
  if (ph.k !== 'turns' || !s.turn) return false;
  if (s.pending?.k === 'react') return s.pending.q === seat;
  return s.turn.p === seat;
}
