import type { BotLevel } from './types.js';

export type ModeId = 'standard' | 'quick' | 'endless';
export type LadderId = 'duel' | 'ffa';

/** Everything the host can set for a table. */
export interface Rules {
  mode: ModeId;
  /** book: players take turns claiming territories and placing armies (the rulebook setup). quick: dealt at random (casual only). */
  deal: 'book' | 'quick';
}

export interface TableSettings extends Rules { name: string; players: number; ranked: boolean }

export interface ModeDef { id: ModeId; label: string; blurb: string; years: number; minutes: string; rankable: boolean }

/** Endless wars still stop after this many years so a table can never run forever. */
export const ENDLESS_CAP = 12;

export const MODES: Record<ModeId, ModeDef> = {
  standard: { id: 'standard', label: 'The Five Year War', blurb: 'The official game: five years, then the most points wins.', years: 5, minutes: '60–120', rankable: true },
  quick: { id: 'quick', label: 'Quick War', blurb: 'Three years. Same rules, a shorter evening.', years: 3, minutes: '40–70', rankable: false },
  endless: { id: 'endless', label: 'Endless War', blurb: `Fight until one commander is left (stops after ${ENDLESS_CAP} years).`, years: ENDLESS_CAP, minutes: '90+', rankable: false },
};

export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 5;
export const BOT_LEVELS: Record<BotLevel, string> = { 1: 'Recruit', 2: 'Soldier', 3: 'Commander', 4: 'Warlord' };
export const BOT_BLURB: Record<BotLevel, string> = {
  1: 'Recruit: learning the ropes, attacks on a whim',
  2: 'Soldier: steady, hires a Tidecaller and pushes borders',
  3: 'Commander: goes for continents, builds stations, reaches the Moon',
  4: 'Warlord: plays the bidding, nukes your biggest stacks',
};

export const LADDERS: Record<LadderId, { label: string; desc: string; players: number }> = {
  duel: { label: 'Duel', desc: 'One on one, with neutral armies on the board (the official two-player rules).', players: 2 },
  ffa: { label: 'Free-for-all', desc: 'Three to five commanders, everyone for themselves.', players: 4 },
};

/** Ranked quick-match presets: always The Five Year War. */
export const PRESETS: Record<LadderId, { label: string; desc: string; rules: Rules; players: number }> = {
  duel: { label: LADDERS.duel.label, desc: LADDERS.duel.desc, rules: { mode: 'standard', deal: 'book' }, players: 2 },
  ffa: { label: LADDERS.ffa.label, desc: LADDERS.ffa.desc, rules: { mode: 'standard', deal: 'book' }, players: 4 },
};

export function sanitizeRules(input: any): Rules {
  const mode: ModeId = typeof input?.mode === 'string' && input.mode in MODES ? input.mode : 'standard';
  return { mode, deal: input?.deal === 'quick' ? 'quick' : 'book' };
}

export function sanitizeTable(input: any): TableSettings {
  const rules = sanitizeRules(input);
  const name = String(input?.name ?? 'My war').replace(/[\u0000-\u001f]/g, '').trim().slice(0, 40) || 'My war';
  const p = Math.round(Number(input?.players));
  const players = p >= MIN_PLAYERS && p <= MAX_PLAYERS ? p : 4;
  return { ...rules, name, players, ranked: input?.ranked !== false };
}

/** Only The Five Year War is ranked: two players on the Duel ladder, three to five on Free-for-all. */
export function ladderFor(r: Rules, players: number): LadderId | null {
  if (!MODES[r.mode].rankable || r.deal === 'quick') return null;
  return players === 2 ? 'duel' : 'ffa';
}

export function yearsFor(r: Rules) { return MODES[r.mode].years; }

/** Plain-language summary of the rules, shown before joining a table. */
export function rulesSummary(r: Rules, players = 4): string[] {
  const m = MODES[r.mode];
  const out = [`${m.label}: ${m.blurb}`];
  out.push(r.deal === 'quick'
    ? 'Quick deal: territories, armies, Commanders and stations are dealt out at random.'
    : 'Setup as in the rulebook: roll for first, take turns claiming land territories, place 3 MODs at a time, then set down your Land and Diplomat Commanders and a Space Station.');
  out.push('Each year, everyone secretly bids energy. The highest bid picks their place in the turn order first.');
  out.push('On your turn: collect MODs and energy, deploy, hire Commanders and build Space Stations, buy and play Command cards, invade, then make one free move.');
  out.push('Battles: attacker rolls up to 3 dice, defender up to 2, ties go to the defender. Commanders roll a d8 in their terrain; a Space Station makes every defender roll a d8.');
  out.push('Water needs a Tidecaller. The Moon needs an Astral and a Space Station.');
  if (players === 2) out.push('Two players: neutral armies hold part of the board and only defend.');
  out.push(r.mode === 'endless' ? 'Last commander standing wins. If the war reaches the year cap, points decide.' : 'At the end: 1 point per territory, plus continent and colony bonuses, plus Legacy Claims.');
  out.push('No turn timer. Battles always play out in full.');
  return out;
}
