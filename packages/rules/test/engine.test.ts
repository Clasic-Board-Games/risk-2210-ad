import { describe, expect, it } from 'vitest';
import {
  G, IDS, MAP, NEUTRAL, T, apply, botAction, canAct, canAttack, createGame, income, ladderFor, rulesSummary, sanitizeTable, units, viewFor,
  type BotLevel, type GameState, type ModeId,
} from '../src/index.js';

function fresh(n: number, mode: ModeId = 'standard', seed = 7, levels: BotLevel[] = [4, 3, 2, 1, 4], deal: 'book' | 'quick' = 'book') {
  return createGame({ rules: { mode, deal }, ladder: null, seed, now: 0, players: Array.from({ length: n }, (_, i) => ({ id: `p${i}`, name: `P${i}`, bot: true, level: levels[i % levels.length] })) });
}
/** Bots play the rulebook setup (claiming, placing, Commanders) so the game is at Year 1 bidding. */
function finishSetup(s: GameState) {
  for (let k = 0; k < 500 && s.phase.k === 'setup'; k++) {
    const p = s.players.findIndex((_, i) => canAct(s, i));
    const r = apply(s, p, botAction(s, s.players[p].level, p)!);
    if (!r.ok) throw new Error(r.error);
  }
  expect(s.phase.k).toBe('bid');
  return s;
}
function game(n: number, mode: ModeId = 'standard', seed = 7, levels: BotLevel[] = [4, 3, 2, 1, 4]) {
  return finishSetup(fresh(n, mode, seed, levels));
}

/** Run bots until the game ends; checks the board stays consistent after every move. */
function playOut(s: GameState, maxMoves = 40000) {
  let moves = 0;
  while (s.phase.k !== 'over' && moves < maxMoves) {
    const seat = s.players.findIndex((_, i) => canAct(s, i));
    expect(seat).toBeGreaterThanOrEqual(0);
    const a = botAction(s, s.players[seat].level, seat)!;
    expect(a).toBeTruthy();
    const r = apply(s, seat, a, moves);
    if (!r.ok) throw new Error(`bot move rejected: ${r.error} ${JSON.stringify(a)}`);
    moves++;
    for (const i of IDS) {
      const x = s.t[i];
      expect(x.m).toBeGreaterThanOrEqual(0);
      if (x.o === null) expect(x.m + x.c.length).toBe(0);
      if (x.dev) expect(x.o).toBeNull();
    }
    for (let p = 0; p < s.players.length; p++) {
      expect(s.players[p].energy).toBeGreaterThanOrEqual(0);
      // At most one of each Commander.
      for (const c of ['land', 'naval', 'space', 'nuclear', 'diplomat']) expect(IDS.filter(i => s.t[i].o === p && s.t[i].c.includes(c as any)).reduce((k, i) => k + s.t[i].c.filter(x => x === c).length, 0)).toBeLessThanOrEqual(1);
      expect(IDS.filter(i => s.t[i].o === p && s.t[i].st).length).toBeLessThanOrEqual(4);
    }
  }
  return moves;
}

describe('map', () => {
  it('has the real board: 42 land, 13 water, 14 moon territories', () => {
    const count = (t: string) => IDS.filter(i => T[i].type === t).length;
    expect(count('land')).toBe(42);
    expect(count('water')).toBe(13);
    expect(count('moon')).toBe(14);
  });
  it('borders go both ways and every territory is in its group', () => {
    for (const i of IDS) for (const j of T[i].adj) expect(T[j].adj, `${i}-${j}`).toContain(i);
    for (const [g, d] of Object.entries(G)) for (const m of d.members) expect(T[m].group).toBe(g);
    expect(MAP.terr.m1.landing && MAP.terr.m7.landing && MAP.terr.m11.landing).toBe(true);
  });
  it('colony bonuses match the printed board', () => {
    expect(G.MS.bonus).toBe(4); expect(G.MC.bonus).toBe(2); expect(G.MD.bonus).toBe(2);
    expect([G.P, G.NA, G.SA, G.I, G.AP].map(g => g.members.length)).toEqual([3, 3, 2, 3, 2]);
  });
});

describe('setup', () => {
  it('deals the board, devastates four territories and gives each player two Commanders and a station', () => {
    for (const n of [2, 3, 4, 5]) {
      const s = game(n);
      expect(IDS.filter(i => s.t[i].dev)).toHaveLength(4);
      for (let p = 0; p < n; p++) {
        const mine = IDS.filter(i => s.t[i].o === p);
        expect(mine.length).toBeGreaterThan(0);
        expect(mine.some(i => s.t[i].c.includes('land'))).toBe(true);
        expect(mine.some(i => s.t[i].c.includes('diplomat'))).toBe(true);
        expect(mine.filter(i => s.t[i].st)).toHaveLength(1);
        expect(s.players[p].energy).toBe(3);
      }
      if (n === 2) expect(IDS.filter(i => s.t[i].o === NEUTRAL).length).toBe(28);
    }
  });
  it('follows the rulebook: roll for first, claim one land at a time, then 3 MODs at a time, then Commanders', () => {
    const s = fresh(4, 'standard', 11);
    expect(s.phase.k).toBe('setup');
    const roll = s.events.find(e => e.k === 'roll') as any;
    expect(roll).toBeTruthy();
    const last = (p: number) => roll.list[p].v[roll.list[p].v.length - 1];
    const ph = s.phase as any;
    expect(ph.order[0]).toBe(roll.first);
    expect(ph.order).toEqual([0, 1, 2, 3].map(i => (roll.first + i) % 4));
    for (let p = 0; p < 4; p++) if (p !== roll.first && roll.list[p].v.length === roll.list[roll.first].v.length) expect(last(p)).toBeLessThan(last(roll.first));
    // Nothing is placed yet except devastation, and nobody has Commanders.
    expect(IDS.filter(i => s.t[i].o !== null)).toHaveLength(0);
    const first = roll.first, second = ph.order[1];
    expect(apply(s, second, { t: 'claim', tid: IDS.find(i => T[i].type === 'land' && !s.t[i].dev)! }).ok).toBe(false); // not your turn
    expect(apply(s, first, { t: 'claim', tid: 'w1' }).ok).toBe(false); // water can't be claimed
    expect(apply(s, first, { t: 'claim', tid: IDS.find(i => s.t[i].dev)! }).ok).toBe(false); // devastated
    const pick = IDS.find(i => T[i].type === 'land' && !s.t[i].dev)!;
    expect(apply(s, first, { t: 'claim', tid: pick }).ok).toBe(true);
    expect(apply(s, second, { t: 'claim', tid: pick }).ok).toBe(false); // taken
    // Bots finish claiming; every open land ends up owned before any extra MODs.
    while ((s.phase as any).step === 'claim') { const p = s.players.findIndex((_, i) => canAct(s, i)); apply(s, p, botAction(s, 2, p)!); }
    expect(IDS.filter(i => T[i].type === 'land' && !s.t[i].dev && s.t[i].o === null)).toHaveLength(0);
    expect(IDS.filter(i => T[i].type !== 'land' && s.t[i].o !== null)).toHaveLength(0);
    // 3 at a time: 2 or 4 is refused.
    const p = s.players.findIndex((_, i) => canAct(s, i)), mine = IDS.find(i => s.t[i].o === p)!;
    expect(apply(s, p, { t: 'setupMods', items: [{ tid: mine, n: 2 }] }).ok).toBe(false);
    expect(apply(s, p, { t: 'setupMods', items: [{ tid: mine, n: 1 }, { tid: mine, n: 2 }] }).ok).toBe(true);
    finishSetup(s);
    for (let q = 0; q < 4; q++) {
      const own = IDS.filter(i => s.t[i].o === q);
      expect(own.reduce((k, i) => k + s.t[i].m, 0)).toBe(30);
      expect(own.filter(i => s.t[i].c.includes('land'))).toHaveLength(1);
      expect(own.filter(i => s.t[i].c.includes('diplomat'))).toHaveLength(1);
      expect(own.filter(i => s.t[i].st)).toHaveLength(1);
    }
    expect(s.events.some(e => e.k === 'year')).toBe(true);
  });

  it('starting armies: 35 / 30 / 25 for 3 / 4 / 5 players, 30 each plus neutrals for 2', () => {
    for (const [n, want] of [[2, 30], [3, 35], [5, 25]] as const) {
      const s = game(n, 'standard', 5);
      for (let q = 0; q < n; q++) expect(IDS.filter(i => s.t[i].o === q).reduce((k, i) => k + s.t[i].m, 0)).toBe(want);
    }
  });

  it('quick deal is casual only and starts straight at the bids', () => {
    const s = fresh(3, 'standard', 4, [2, 2, 2], 'quick');
    expect(s.phase.k).toBe('bid');
    expect(ladderFor({ mode: 'standard', deal: 'quick' }, 3)).toBeNull();
    expect(ladderFor({ mode: 'standard', deal: 'book' }, 3)).toBe('ffa');
  });

  it('income is territories / 3 (at least 3) plus bonuses', () => {
    const s = game(4);
    const inc = income(s, 0);
    expect(inc.base).toBe(Math.max(3, Math.floor(inc.terr / 3)));
  });
});

describe('turn flow', () => {
  it('bids are secret until everyone has bid, then the highest bidder picks first', () => {
    const s = createGame({ rules: { mode: 'standard', deal: 'quick' }, ladder: 'ffa', seed: 3, now: 0, players: [{ id: 'a', name: 'A', bot: false }, { id: 'b', name: 'B', bot: false }, { id: 'c', name: 'C', bot: false }] });
    expect(canAct(s, 0) && canAct(s, 1) && canAct(s, 2)).toBe(true);
    expect(apply(s, 0, { t: 'bid', n: 9 }).ok).toBe(false); // more than you have
    expect(apply(s, 0, { t: 'bid', n: 3 }).ok).toBe(true);
    expect(apply(s, 0, { t: 'bid', n: 1 }).ok).toBe(false); // already bid
    const v1 = viewFor(s, 1);
    expect(v1.players[0].bid).toBe('locked');
    expect(JSON.stringify(v1)).not.toContain('"bids"');
    apply(s, 1, { t: 'bid', n: 1 });
    apply(s, 2, { t: 'bid', n: 0 });
    expect(s.phase.k).toBe('pick');
    expect(s.players[0].energy).toBe(0);
    expect(canAct(s, 0)).toBe(true);
    expect(apply(s, 1, { t: 'pick', slot: 0 }).ok).toBe(false);
    expect(apply(s, 0, { t: 'pick', slot: 2 }).ok).toBe(true);
    expect(apply(s, 1, { t: 'pick', slot: 0 }).ok).toBe(true);
    // The last player's place is taken for them.
    expect(s.phase.k).toBe('turns');
    expect(s.order).toEqual([1, 2, 0]);
    expect(s.turn!.p).toBe(1);
    expect(s.turn!.step).toBe('deploy');
  });

  it('rejects moves out of turn and illegal invasions', () => {
    const s = game(3);
    for (let p = 0; p < 3; p++) apply(s, p, { t: 'bid', n: 0 });
    while (s.phase.k === 'pick') { const p = s.players.findIndex((_, i) => canAct(s, i)); apply(s, p, botAction(s, 2, p)!); }
    const p = s.turn!.p, other = (p + 1) % 3;
    expect(apply(s, other, { t: 'end' }).ok).toBe(false);
    expect(apply(s, p, { t: 'end' }).ok).toBe(false); // must deploy first
    const mine = IDS.find(i => s.t[i].o === p)!;
    expect(apply(s, p, { t: 'place', tid: IDS.find(i => s.t[i].o === other)!, n: 1 }).ok).toBe(false);
    expect(apply(s, p, { t: 'place', tid: mine, n: 99 }).ok).toBe(true);
    expect(s.turn!.step).toBe('buy');
    apply(s, p, { t: 'step', to: 'invade' });
    // Water needs a Tidecaller.
    const coast = IDS.find(i => s.t[i].o === p && T[i].type === 'land' && units(s, i) > 1 && T[i].adj.some(n => T[n].type === 'water' && s.t[n].o !== p));
    if (coast) { const sea = T[coast].adj.find(n => T[n].type === 'water' && s.t[n].o !== p)!; expect(canAttack(s, coast, sea)).toBe(false); }
    // The Moon needs an Astral.
    for (const i of IDS) if (s.t[i].o === p && T[i].type === 'land') expect(canAttack(s, i, 'm1')).toBe(false);
  });

  it('hides other players\' cards and secret targets', () => {
    const s = game(4);
    playOutUntil(s, () => s.players.some(p => p.cards.length > 0) && s.phase.k === 'turns');
    const holder = s.players.findIndex(p => p.cards.length > 0);
    const spy = (holder + 1) % 4;
    const v = viewFor(s, spy);
    expect(v.you!.hand).toHaveLength(s.players[spy].cards.length);
    expect(v.players[holder].cards).toBe(s.players[holder].cards.length);
    expect(JSON.stringify(v.you)).not.toContain(`"uid":${s.players[holder].cards[0].uid},`);
  });
});

function playOutUntil(s: GameState, stop: () => boolean) {
  for (let k = 0; k < 20000 && !stop() && s.phase.k !== 'over'; k++) {
    const seat = s.players.findIndex((_, i) => canAct(s, i));
    const r = apply(s, seat, botAction(s, s.players[seat].level, seat)!);
    if (!r.ok) throw new Error(r.error);
  }
}

describe('full games between bots', () => {
  for (const n of [2, 3, 4, 5]) {
    it(`${n} players finish The Five Year War with final standings`, () => {
      const s = game(n, 'standard', 100 + n);
      playOut(s);
      expect(s.phase.k).toBe('over');
      expect(s.final).toHaveLength(n);
      expect(s.final!.map(f => f.place)).toEqual(Array.from({ length: n }, (_, i) => i + 1));
      expect(s.year).toBeLessThanOrEqual(5);
      const totals = s.final!.filter(f => !f.out).map(f => f.total);
      expect([...totals].sort((a, b) => b - a)).toEqual(totals);
    }, 60000);
  }
  it('Quick War lasts three years at most', () => {
    const s = game(3, 'quick', 9);
    playOut(s);
    expect(s.phase.k).toBe('over');
    expect(s.year).toBeLessThanOrEqual(3);
  }, 60000);
  it('many seeds play cleanly', () => {
    for (let seed = 1; seed <= 12; seed++) { const s = game(2 + (seed % 4), seed % 3 === 0 ? 'quick' : 'standard', seed); playOut(s); expect(s.phase.k).toBe('over'); }
  }, 120000);
  it('Warlords beat Recruits most of the time', () => {
    let wins = 0;
    for (let seed = 1; seed <= 8; seed++) {
      const s = createGame({ rules: { mode: 'standard', deal: 'book' }, ladder: null, seed, now: 0, players: [{ id: 'w', name: 'W', bot: true, level: 4 }, { id: 'r', name: 'R', bot: true, level: 1 }, { id: 'r2', name: 'R2', bot: true, level: 1 }] });
      playOut(s);
      if (s.final![0].seat === 0) wins++;
    }
    expect(wins).toBeGreaterThanOrEqual(5);
  }, 120000);
});

describe('tables', () => {
  it('only The Five Year War is ranked, on the Duel or Free-for-all ladder', () => {
    expect(ladderFor({ mode: 'standard', deal: 'book' }, 2)).toBe('duel');
    expect(ladderFor({ mode: 'standard', deal: 'book' }, 4)).toBe('ffa');
    expect(ladderFor({ mode: 'quick', deal: 'book' }, 4)).toBeNull();
    expect(ladderFor({ mode: 'endless', deal: 'book' }, 2)).toBeNull();
    expect(sanitizeTable({ players: 9, mode: 'nope', name: '  x ' })).toEqual({ mode: 'standard', deal: 'book', name: 'x', players: 4, ranked: true });
    expect(rulesSummary({ mode: 'standard', deal: 'book' }, 2).join(' ')).toContain('neutral');
  });
});
