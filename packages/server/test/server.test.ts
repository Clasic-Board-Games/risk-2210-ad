import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Client, type Room } from 'colyseus.js';
import { createServer } from 'node:http';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { config } from '../src/config.js';

let port = 0;
let shutdown: () => Promise<void>;
let launcherHits: any[] = [];

beforeAll(async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'orbitfall-'));
  // A fake launcher that records results.
  const fake = createServer((req, res) => {
    let body = '';
    req.on('data', c => (body += c));
    req.on('end', () => {
      launcherHits.push({ url: req.url, headers: req.headers, body: JSON.parse(body || '{}') });
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ ratings: [] }));
    });
  });
  await new Promise<void>(r => fake.listen(0, r));
  Object.assign(config, { devAuth: true, dataDir: dir, botDelayMs: 0 });
  Object.assign(config.launcher, { apiUrl: `http://127.0.0.1:${(fake.address() as any).port}`, resultSecret: 'test-secret' });
  const { Outbox } = await import('../src/outbox.js');
  const ob = await import('../src/outbox.js');
  // rebind the shared outbox to the test settings
  Object.assign((ob.outbox as any).opts, { dataDir: dir, apiUrl: config.launcher.apiUrl, secret: 'test-secret' });
  (ob.outbox as any).dir = path.join(dir, 'outbox');
  await ob.outbox.start(200);
  void Outbox;
  const { createApp } = await import('../src/app.js');
  const { gameServer } = createApp();
  port = 30000 + Math.floor(Math.random() * 20000);
  await gameServer.listen(port);
  shutdown = async () => { ob.outbox.stop(); await gameServer.gracefullyShutdown(false); fake.close(); };
});

afterAll(async () => { await shutdown?.(); });

function client(name: string) {
  const c = new Client(`ws://127.0.0.1:${port}`);
  c.auth.token = `dev:${name}`;
  return c;
}

/** Plays whatever is asked of this seat, simply: bid 0, take the first place, deploy everything on one territory, end the turn. */
function autoplay(room: Room, onView?: (t: any) => void) {
  let key = '';
  room.onMessage('error', () => {});
  room.onMessage('table', (t: any) => {
    onView?.(t);
    const v = t.view;
    if (!v || t.status !== 'playing' || !v.you?.canAct) return;
    const k = JSON.stringify([v.phase, v.turn?.step, v.turn?.p, v.year, v.you.react, v.you.move, v.log.length]);
    if (k === key) return;
    key = k;
    const me = v.you.seat;
    if (v.phase.k === 'setup') {
      const mine = Object.keys(v.t).filter(i => v.t[i].o === me);
      if (v.phase.step === 'claim') return room.send('act', { t: 'claim', tid: Object.keys(v.t).find(i => v.t[i].o === null && !v.t[i].dev && /^[nsefau]/.test(i)) });
      if (v.phase.step === 'mods') return room.send('act', { t: 'setupMods', items: [{ tid: mine[0], n: v.phase.need }] });
      return room.send('act', { t: 'setupCmds', land: mine[0], diplomat: mine[0], station: mine[0] });
    }
    if (v.phase.k === 'bid') return room.send('act', { t: 'bid', n: 0 });
    if (v.phase.k === 'pick') return room.send('act', { t: 'pick', slot: v.phase.slots.findIndex((x: any) => x === null) });
    if (v.you.react) return room.send('act', { t: 'react', uid: null });
    if (v.you.move) return room.send('act', { t: 'move', n: v.you.move.max });
    if (v.turn.step === 'deploy') { const tid = Object.keys(v.t).find(i => v.t[i].o === me); return room.send('act', { t: 'place', tid, n: v.turn.place }); }
    room.send('act', { t: 'end' });
  });
}

const quiet = (r: Room) => { for (const t of ['chat', 'chatHistory', 'ratings', 'result']) r.onMessage(t, () => {}); };

describe('table room', () => {
  it('rejects players without a token', async () => {
    const c = new Client(`ws://127.0.0.1:${port}`);
    await expect(c.create('table', {})).rejects.toBeTruthy();
  });

  it('plays a ranked Duel between two people, keeps hands secret, refuses spectators, and reports the result', async () => {
    const errors: string[] = [];
    let leaked = false;
    let lastA: any = null;
    const a = await client('Ana').create('table', { quickLadder: 'duel' });
    autoplay(a, t => { lastA = t; const v = t.view; if (v && v.you && v.players.some((p: any, i: number) => i !== v.you.seat && Array.isArray(p.cards))) leaked = true; });
    const b = await client('Ben').joinById(a.roomId);
    autoplay(b);
    [a, b].forEach(r => { quiet(r); r.onMessage('error', (e: string) => errors.push(e)); });
    await expect(client('Cy').joinById(a.roomId, { spectate: true })).rejects.toBeTruthy();
    const done = new Promise<any>(res => a.onMessage('result', res));
    await new Promise(r => setTimeout(r, 200));
    expect(lastA.hostId).toBe('dev-ana');
    b.send('start'); // not host: ignored
    await new Promise(r => setTimeout(r, 100));
    expect(errors).toContain('Only the host can do that');
    a.send('start');
    const result = await done;
    expect(result.ranked).toBe(true);
    expect(result.ladder).toBe('duel');
    expect(result.rounds).toBe(5);
    expect(result.seats).toHaveLength(2);
    expect(result.seats.every((s: any) => typeof s.finalCash === 'number' && typeof s.stats.territories === 'number')).toBe(true);
    expect(result.seats.filter((s: any) => s.bot)).toHaveLength(0);
    expect(result.seats.find((s: any) => s.playerId === 'dev-ben')).toBeTruthy();
    expect(leaked).toBe(false);
    // A late joiner is turned away: the war has started.
    await expect(client('Dot').joinById(a.roomId)).rejects.toBeTruthy();
    for (let i = 0; i < 50 && !launcherHits.length; i++) await new Promise(r => setTimeout(r, 100));
    const hit = launcherHits.find(h => h.url === '/v1/matches');
    expect(hit.body.matchId).toBe(result.matchId);
    expect(hit.headers['idempotency-key']).toBe(result.matchId);
    expect(hit.headers['x-game-signature']).toMatch(/^t=\d+,v1=[0-9a-f]{64}$/);
    await Promise.all([a.leave(), b.leave()]);
  }, 60000);

  it('plays a Quick War against three bots of mixed levels', async () => {
    const a = await client('Dee').create('table', { settings: { mode: 'quick', players: 4, name: 'Family war' }, botLevel: 'mix' });
    quiet(a);
    let view: any = null;
    autoplay(a, t => { if (t.view) view = t.view; });
    const done = new Promise<any>(res => a.onMessage('result', res));
    await new Promise(r => setTimeout(r, 100));
    a.send('start');
    const result = await done;
    expect(result.ranked).toBe(false);
    expect(result.seats).toHaveLength(4);
    expect(result.seats.filter((s: any) => s.bot)).toHaveLength(3);
    expect(result.rounds).toBeLessThanOrEqual(3);
    expect(result.seats.filter((s: any) => s.place === 1)).toHaveLength(1);
    expect(view.players.every((p: any) => typeof p.cards === 'number')).toBe(true);
    await a.leave();
  }, 60000);

  it('voice tokens are refused to players who are not seated', async () => {
    const res = await fetch(`http://127.0.0.1:${port}/api/voice-token`, { method: 'POST', headers: { authorization: 'Bearer dev:Zed', 'content-type': 'application/json' }, body: JSON.stringify({ room: 'table:nope' }) });
    expect([403, 503]).toContain(res.status);
  });
});
