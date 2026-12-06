import { Room, updateLobby, type Client, type AuthContext } from '@colyseus/core';
import {
  BOT_LEVELS, MAX_PLAYERS, MIN_PLAYERS, PRESETS, apply, botAction, canAct, createGame, ladderFor, rulesSummary, sanitizeTable, viewFor,
  type Action, type BotLevel, type GameState, type LadderId, type TableSettings,
} from '@orbitfall/rules';
import { randomUUID } from 'node:crypto';
import { verifyPlayerToken, type Player } from '../auth.js';
import { config } from '../config.js';
import { outbox, type DeliveryReply } from '../outbox.js';
import { seatRegistry } from '../registry.js';
import { buildResult } from '../results.js';

const BOT_NAMES = ['Kestrel', 'Draven', 'Vega', 'Marshal Ione', 'Corvin', 'Halcyon', 'Sable', 'Oriel'];
/** Pause after a battle or a card so everyone sees the full dice and card animations. */
const SHOW_MS = 2900;
const RECONNECT_SECONDS = 90;

interface Seat {
  id: string;
  name: string;
  bot: boolean;
  level: BotLevel;
  sessionId: string | null;
  connected: boolean;
  /** A bot is playing for this person (they left or were kicked). */
  autopilot: boolean;
  left: boolean;
}

interface ChatLine { at: number; id: string; name: string; text: string; sys?: boolean }

export interface TableMeta {
  name: string;
  ladder: string | null;
  ranked: boolean;
  status: 'waiting' | 'playing' | 'over';
  players: number;
  seated: { name: string; bot: boolean }[];
  host: string;
  summary: string[];
  year: number;
  quick: boolean;
}

export interface CreateOptions { settings?: Partial<TableSettings>; quickLadder?: string; botLevel?: BotLevel | 'mix' }

const LEVELS = [1, 2, 3, 4];
const asLevel = (v: unknown): BotLevel | null => (LEVELS.includes(Number(v)) ? (Number(v) as BotLevel) : null);

export class TableRoom extends Room {
  settings!: TableSettings;
  seats: Seat[] = [];
  hostId = '';
  status: TableMeta['status'] = 'waiting';
  game: GameState | null = null;
  matchId = '';
  chat: ChatLine[] = [];
  kicked = new Set<string>();
  private lastMeta = '';
  botLevel: BotLevel | 'mix' = 2;
  quick = false;
  private turnTimer: { clear(): void } | null = null;
  private shownN = 0;
  private lastChat = new Map<string, number>();
  private onDelivered = (r: DeliveryReply) => { if (r.matchId === this.matchId) this.broadcast('ratings', r); };

  onCreate(options: CreateOptions) {
    const q = options.quickLadder && options.quickLadder in PRESETS ? (options.quickLadder as LadderId) : null;
    if (q) {
      const want = Math.round(Number(options.settings?.players));
      const players = q === 'duel' ? 2 : want >= 3 && want <= MAX_PLAYERS ? want : PRESETS.ffa.players;
      this.settings = { ...PRESETS[q].rules, name: `${PRESETS[q].label} quick match`, players, ranked: true };
    } else this.settings = sanitizeTable(options.settings ?? {});
    this.settings.players = Math.max(MIN_PLAYERS, Math.min(MAX_PLAYERS, this.settings.players));
    this.quick = !!q;
    if (this.settings.ranked && !ladderFor(this.settings, this.settings.players)) this.settings.ranked = false;
    this.botLevel = options.botLevel === 'mix' ? 'mix' : asLevel(options.botLevel) ?? 2;
    this.maxClients = this.settings.players;
    this.autoDispose = true;
    outbox.on('delivered', this.onDelivered);

    this.onMessage('start', client => this.hostOnly(client, () => this.start()));
    this.onMessage('addBot', (client, m: { level?: number }) => this.hostOnly(client, () => this.addBot(m?.level)));
    this.onMessage('removeSeat', (client, m: { seat: number }) => this.hostOnly(client, () => this.removeSeat(m?.seat)));
    this.onMessage('kick', (client, m: { playerId: string }) => this.hostOnly(client, () => this.kick(m?.playerId)));
    this.onMessage('rematch', client => this.hostOnly(client, () => this.rematch()));
    this.onMessage('act', (client, a: Action) => this.act(client, a));
    this.onMessage('chat', (client, m: { text: string }) => this.say(client, m?.text));
    this.onMessage('report', (client, m: { playerId: string; reason?: string }) => this.report(client, m));
    this.onMessage('ping', client => client.send('pong', Date.now()));

    void this.publishMeta();
  }

  async onAuth(_client: Client, _options: any, context: AuthContext): Promise<Player> {
    const player = await verifyPlayerToken(context.token);
    if (this.kicked.has(player.id)) throw new Error('The host removed you from this table');
    return player;
  }

  onJoin(client: Client, options: { spectate?: boolean }, player: Player) {
    void options;
    const existing = this.seats.find(s => s.id === player.id && !s.bot);
    if (existing && (!existing.left || this.status !== 'over')) {
      // Same person rejoining (new tab, or after a drop): take the seat back from autopilot.
      existing.sessionId = client.sessionId;
      existing.connected = true;
      existing.autopilot = false;
      existing.left = false;
      this.system(`${existing.name} is back at the table.`);
    } else if (options?.spectate || this.status !== 'waiting') {
      // Decision: no spectators. Only seated commanders see the war.
      throw new Error(this.status === 'waiting' ? 'Watching is not allowed in Orbitfall' : 'This war has already started');
    } else {
      if (this.seats.filter(s => !s.bot).length >= this.settings.players) throw new Error('This table is full');
      if (this.seats.length >= this.settings.players) this.seats.splice(this.seats.findIndex(s => s.bot), 1);
      this.seats.push({ id: player.id, name: this.uniqueName(player.name), bot: false, level: 2, sessionId: client.sessionId, connected: true, autopilot: false, left: false });
      if (!this.hostId) this.hostId = player.id;
      this.system(`${player.name} sat down.`);
    }
    client.send('chatHistory', this.chat.slice(-100));
    this.changed();
  }

  async onLeave(client: Client, consented: boolean) {
    const seat = this.seats.find(s => s.sessionId === client.sessionId);
    if (!seat) return;
    seat.connected = false;
    if (this.status === 'waiting') {
      this.seats.splice(this.seats.indexOf(seat), 1);
      this.system(`${seat.name} left.`);
      if (seat.id === this.hostId) this.hostId = this.seats.find(s => !s.bot)?.id ?? '';
      return this.changed();
    }
    if (this.status === 'playing' && !consented) {
      this.system(`${seat.name} lost connection. Holding the seat for ${RECONNECT_SECONDS} seconds.`);
      this.changed();
      try {
        const back = await this.allowReconnection(client, RECONNECT_SECONDS);
        seat.sessionId = back.sessionId;
        seat.connected = true;
        this.system(`${seat.name} reconnected.`);
        return this.changed();
      } catch { /* timed out */ }
    }
    if (this.status === 'playing') {
      seat.autopilot = true;
      seat.left = true;
      this.system(`${seat.name} left. A Recruit bot takes over their armies.`);
    }
    if (seat.id === this.hostId) this.hostId = this.seats.find(s => !s.bot && s.connected)?.id ?? this.hostId;
    this.changed();
  }

  onDispose() {
    outbox.off('delivered', this.onDelivered);
    seatRegistry.remove(this.roomId);
    this.turnTimer?.clear();
  }

  /* ---------------------------------------------------------------- host actions */

  private hostOnly(client: Client, fn: () => void) {
    const seat = this.seats.find(s => s.sessionId === client.sessionId);
    if (!seat || seat.id !== this.hostId) return client.send('error', 'Only the host can do that');
    fn();
  }

  private uniqueName(name: string) {
    let n = name, k = 2;
    while (this.seats.some(s => s.name === n)) n = `${name} ${k++}`;
    return n;
  }

  private nextBotLevel(): BotLevel {
    if (this.botLevel !== 'mix') return this.botLevel;
    return ([4, 3, 2, 1] as BotLevel[])[this.seats.filter(s => s.bot).length % 4];
  }

  private addBot(level?: number) {
    if (this.status !== 'waiting' || this.seats.length >= this.settings.players) return;
    const lv = asLevel(level) ?? this.nextBotLevel();
    const used = new Set(this.seats.map(s => s.name));
    const base = BOT_NAMES.find(n => !used.has(n)) ?? 'Bot';
    this.seats.push({ id: `bot-${randomUUID().slice(0, 8)}`, name: this.uniqueName(base), bot: true, level: lv, sessionId: null, connected: true, autopilot: false, left: false });
    this.changed();
  }

  private removeSeat(i: number) {
    const s = this.seats[i];
    if (this.status !== 'waiting' || !s || !s.bot) return;
    this.seats.splice(i, 1);
    this.changed();
  }

  private kick(playerId: string) {
    const seat = this.seats.find(s => s.id === playerId && !s.bot);
    if (!seat || seat.id === this.hostId) return;
    this.kicked.add(playerId);
    const client = this.clients.find(c => c.sessionId === seat.sessionId);
    if (this.status === 'waiting') this.seats.splice(this.seats.indexOf(seat), 1);
    else { seat.autopilot = true; seat.left = true; seat.sessionId = null; seat.connected = false; }
    this.system(`The host removed ${seat.name}${this.status === 'playing' ? '. A Recruit bot takes over their armies' : ''}.`);
    client?.leave(4001, 'The host removed you from this table');
    this.changed();
  }

  private start() {
    if (this.status !== 'waiting') return;
    while (this.seats.length < this.settings.players) this.addBot();
    const ladder = this.settings.ranked ? ladderFor(this.settings, this.seats.length) : null;
    this.matchId = randomUUID();
    this.game = createGame({
      rules: { mode: this.settings.mode, deal: ladder ? 'book' : this.settings.deal }, ladder,
      players: this.seats.map(s => ({ id: s.id, name: s.name, bot: s.bot, level: s.bot ? s.level : 2 })),
    });
    this.shownN = 0; // the opening dice roll plays on everyone's screen before the first bot claims
    this.status = 'playing';
    seatRegistry.set(this.roomId, this.seats.filter(s => !s.bot).map(s => s.id));
    this.system(`The war begins. ${rulesSummary(this.settings, this.seats.length)[0]}`);
    this.changed();
  }

  private rematch() {
    if (this.status !== 'over') return;
    this.seats = this.seats.filter(s => s.bot || (s.connected && !s.left));
    this.seats.forEach(s => { s.autopilot = false; });
    this.game = null;
    this.status = 'waiting';
    this.system('The host set up a rematch.');
    this.changed();
  }

  /* ---------------------------------------------------------------- play */

  private seatOf(client: Client) {
    const i = this.seats.findIndex(s => s.sessionId === client.sessionId);
    return i;
  }

  private act(client: Client, a: Action) {
    if (!this.game || this.status !== 'playing') return client.send('error', 'The game has not started');
    const seat = this.seatOf(client);
    if (seat < 0) return client.send('error', 'You are not seated at this table');
    if (!canAct(this.game, seat)) return client.send('error', 'It is not your turn');
    const r = apply(this.game, seat, a, Date.now());
    if (!r.ok) return client.send('error', r.error);
    this.changed();
  }

  private botMove() {
    if (!this.game || this.status !== 'playing') return;
    const i = this.autoSeat();
    if (i < 0) return;
    const seat = this.seats[i];
    const level: BotLevel = seat.bot ? seat.level : 1;
    const a = botAction(this.game, level, i);
    if (a) {
      const r = apply(this.game, i, a, Date.now());
      if (!r.ok) {
        console.error(`[table ${this.roomId}] bot move rejected: ${r.error}`, a);
        const b = botAction(this.game, 1, i);
        if (b) apply(this.game, i, b, Date.now());
      }
    }
    this.changed();
  }

  /** A bot or autopilot seat that may move now (several can during the setup choices), or -1. */
  private autoSeat() {
    const g = this.game!;
    return this.seats.findIndex((s, i) => (s.bot || s.autopilot) && canAct(g, i));
  }

  /** Called after every change: schedule the next bot move, finish the game, push views. */
  private changed() {
    this.turnTimer?.clear();
    this.turnTimer = null;
    const g = this.game;
    if (g && this.status === 'playing') {
      // Battles and cards always play out in full on everyone's screen before the next bot move.
      const fresh = g.events.filter(e => e.n > this.shownN && (e.k === 'battle' || e.k === 'card' || e.k === 'bids' || e.k === 'roll'));
      if (g.events.length) this.shownN = Math.max(this.shownN, g.events[g.events.length - 1].n);
      const show = fresh.length && config.botDelayMs > 0 ? SHOW_MS : 0;
      if (g.phase.k === 'over') this.turnTimer = this.clock.setTimeout(() => this.finish(), show);
      else {
        const i = this.autoSeat();
        // Bots and autopilot seats move on their own. People take as long as they like (no turn timers).
        if (i >= 0) {
          const seat = this.seats[i], quick = g.phase.k === 'bid' || g.phase.k === 'pick' || g.phase.k === 'setup';
          const wait = quick ? config.botDelayMs / 2 : seat.bot ? config.botDelayMs * (1 + Math.random() * 0.5) : config.botDelayMs / 2;
          this.turnTimer = this.clock.setTimeout(() => this.botMove(), Math.max(show, wait));
        }
      }
    }
    this.pushViews();
    void this.publishMeta();
  }

  private finish() {
    if (this.status !== 'playing') return;
    this.status = 'over';
    const result = buildResult({ matchId: this.matchId, game: config.gameId, tableName: this.settings.name, state: this.game!, seats: this.seats });
    void outbox.enqueue(result).catch(err => console.error('[outbox] enqueue failed', err));
    this.broadcast('result', result);
    seatRegistry.remove(this.roomId);
  }

  private tableInfo() {
    return {
      roomId: this.roomId, matchId: this.matchId, status: this.status, hostId: this.hostId, settings: this.settings,
      ladder: this.game ? this.game.ladder : this.settings.ranked ? ladderFor(this.settings, this.settings.players) : null, summary: rulesSummary(this.settings, this.settings.players),
      botLevel: this.botLevel,
      seats: this.seats.map(s => ({ id: s.id, name: s.name, bot: s.bot, level: s.bot ? BOT_LEVELS[s.level] : null, connected: s.connected, autopilot: s.autopilot, host: s.id === this.hostId })),
    };
  }

  private pushViews() {
    const info = this.tableInfo();
    for (const c of this.clients) {
      const seat = this.seatOf(c);
      c.send('table', { ...info, you: seat >= 0 ? seat : null, view: this.game ? viewFor(this.game, seat >= 0 ? seat : null) : null });
    }
  }

  private async publishMeta() {
    const meta: TableMeta = {
      name: this.settings.name, ladder: this.settings.ranked ? ladderFor(this.settings, this.settings.players) : null, ranked: this.settings.ranked, status: this.status,
      players: this.settings.players, seated: this.seats.map(s => ({ name: s.name, bot: s.bot })),
      host: this.seats.find(s => s.id === this.hostId)?.name ?? '', summary: rulesSummary(this.settings, this.settings.players), year: this.game?.year ?? 0,
      quick: this.quick,
    };
    const key = JSON.stringify(meta);
    if (key === this.lastMeta) return;
    this.lastMeta = key;
    await this.setMetadata(meta);
    updateLobby(this); // setMetadata alone does not refresh the lobby list
  }

  /* ---------------------------------------------------------------- chat and safety */

  private system(text: string) {
    const line: ChatLine = { at: Date.now(), id: '', name: '', text, sys: true };
    this.chat.push(line);
    if (this.chat.length > 300) this.chat.shift();
    this.broadcast('chat', line);
  }

  private say(client: Client, raw: unknown) {
    const text = String(raw ?? '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 300);
    if (!text) return;
    const now = Date.now();
    if (now - (this.lastChat.get(client.sessionId) ?? 0) < 700) return client.send('error', 'Slow down a little');
    this.lastChat.set(client.sessionId, now);
    const seat = this.seats.find(s => s.sessionId === client.sessionId);
    if (!seat) return;
    const line: ChatLine = { at: now, id: seat.id, name: seat.name, text };
    this.chat.push(line);
    if (this.chat.length > 300) this.chat.shift();
    this.broadcast('chat', line);
  }

  private report(client: Client, m: { playerId: string; reason?: string }) {
    const from = this.seats.find(s => s.sessionId === client.sessionId);
    if (!from || !m?.playerId) return;
    const entry = { at: new Date().toISOString(), room: this.roomId, matchId: this.matchId, from: from.id, about: m.playerId, reason: String(m.reason ?? '').slice(0, 500), recentChat: this.chat.filter(c => c.id === m.playerId).slice(-20) };
    console.warn('[report]', JSON.stringify(entry));
    void reportToLauncher(entry);
    client.send('notice', 'Thanks. The report was sent to the family admins.');
  }
}

async function reportToLauncher(entry: object) {
  const { apiUrl, resultSecret } = config.launcher;
  const fs = await import('node:fs/promises');
  await fs.mkdir(config.dataDir, { recursive: true });
  await fs.appendFile(`${config.dataDir}/reports.jsonl`, JSON.stringify(entry) + '\n');
  if (!apiUrl || !resultSecret) return;
  const { signBody } = await import('../outbox.js');
  const body = JSON.stringify(entry);
  await fetch(`${apiUrl.replace(/\/$/, '')}/v1/reports`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-game-id': config.gameId, 'x-game-signature': signBody(body, resultSecret) }, body }).catch(() => {});
}
