import { type GameState, type LadderId, type Rules } from '@orbitfall/rules';

/** One finished match, as sent to the launcher. Schema documented in docs/launcher-sync.md. */
export interface MatchResult {
  schema: 1;
  matchId: string;
  game: string;
  ranked: boolean;
  ladder: LadderId | null;
  tableName: string;
  rules: Rules;
  startedAt: string;
  endedAt: string;
  endReason: string;
  /** Years played. */
  rounds: number;
  seed: number;
  seats: SeatResult[];
}

export interface SeatResult {
  seat: number;
  /** Launcher player id, or null for a bot seat. */
  playerId: string | null;
  displayName: string;
  bot: boolean;
  botLevel: number | null;
  /** 1 = winner. Eliminated commanders finish below everyone still standing. */
  place: number;
  /** Final points (territories + bonuses + Legacy Claims): the launcher's shared score field. */
  finalCash: number;
  /** Always 0: Orbitfall has no turn timer. */
  timedOutTurns: number;
  /** The player left or dropped and a bot finished the game for them. */
  leftEarly: boolean;
  /** Extra per-seat stats. The launcher stores every numeric key; its manifest decides which it shows. */
  stats: {
    won: number; points: number; territories: number; bonus: number; legacy: number; units: number; energyLeft: number;
    captured: number; attacks: number; battlesWon: number; cardsPlayed: number; eliminated: number; knockedOut: number;
  };
}

export interface SeatMeta { left: boolean }

export function buildResult(opts: { matchId: string; game: string; tableName: string; state: GameState; seats: SeatMeta[] }): MatchResult {
  const { state: s } = opts;
  if (s.phase.k !== 'over' || !s.final) throw new Error('Game is not over');
  return {
    schema: 1,
    matchId: opts.matchId,
    game: opts.game,
    ranked: s.ladder !== null,
    ladder: s.ladder,
    tableName: opts.tableName,
    rules: s.rules,
    startedAt: new Date(s.startedAt).toISOString(),
    endedAt: new Date(s.endedAt ?? Date.now()).toISOString(),
    endReason: s.phase.reason,
    rounds: s.year,
    seed: s.seed,
    seats: s.final.map(f => {
      const p = s.players[f.seat], m = opts.seats[f.seat];
      return {
        seat: f.seat, playerId: p.bot ? null : p.id, displayName: p.name, bot: p.bot, botLevel: p.bot ? p.level : null,
        place: f.place, finalCash: f.total, timedOutTurns: 0, leftEarly: m?.left ?? false,
        stats: {
          won: f.place === 1 ? 1 : 0, points: f.total, territories: f.terr, bonus: f.bonus, legacy: f.legacy, units: f.units, energyLeft: f.energy,
          captured: p.stats.captured, attacks: p.stats.attacks, battlesWon: p.stats.battlesWon, cardsPlayed: p.stats.cardsPlayed,
          eliminated: p.stats.eliminated, knockedOut: f.out ? 1 : 0,
        },
      };
    }).sort((a, b) => a.seat - b.seat),
  };
}
