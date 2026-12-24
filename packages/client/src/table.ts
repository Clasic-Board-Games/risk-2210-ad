import type { Room } from 'colyseus.js';
import {
  BOT_LEVELS, CMDS, CMD_NAME, CMD_ROLE, G, LANDING, MODES, NEUTRAL, T, WHEN_LABEL, rulesSummary,
  type BotLevel, type CardView, type Cmd, type GameEvent, type GameView,
} from '@orbitfall/rules';
import { Board, ICON, TILT, icon, unitSvg } from './board.js';
import { dice, gameLook, onLooksChange, shade, wantLooks } from './cosmetics.js';
import { forget, net, remember, type ChatLine, type TableInfo } from './net.js';
import { $, $$, ask, closeModal, esc, initials, toast } from './ui.js';
import { voice } from './voice.js';
import { bridge } from './launcher-bridge.js';
import { app } from './state.js';
import { turnAlerts } from './launcher-turn.js';
import { rankDelta, rankTag } from './rank-badge.js';

let room: Room | null = null;
let TI: TableInfo | null = null;
let chat: ChatLine[] = [];
let ratings: any = null;
let result: any = null;
let resultShown = '';
let voiceTried = '';
let lastLogN = 0;
let board: Board | null = null;

const DECKCOL: Record<Cmd, string> = { land: '#ff8a4c', naval: '#3dc8ff', space: '#b98bff', nuclear: '#ffd23f', diplomat: '#2fe08a' };
const GCOL: Record<string, string> = { N: '#e9cf4c', S: '#cf7a3a', E: '#b65ad9', F: '#a6dde6', A: '#6fd04a', U: '#ee7a68', P: '#38d6ff', NA: '#ff3b4a', SA: '#3fe05a', I: '#ff8a1f', AP: '#ffe23b', MS: '#8be04e', MC: '#ff8a3d', MD: '#b47cff' };
const IC = {
  swords: 'M14 4l6 0 0 6-9 9-3-3zM4 20l4-4M10 4H4v6l3 3M17 17l3 3',
  globe: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18',
  lock: 'M6 11h12v10H6zM8 11V7a4 4 0 0 1 8 0v4',
  bolt: 'M13 2L4 14h7l-1 8 9-12h-7z',
  flag: 'M5 21V4h11l-2 4 2 4H5',
  mic: 'M12 3a3 3 0 0 1 3 3v6a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3zM5 11a7 7 0 0 0 14 0M12 18v3',
};

/** Local choices. Nothing is sent until the player confirms. */
const ui = {
  sel: null as string | null,
  tgt: null as string | null,
  dice: 3,
  d8: true,
  bid: 0,
  bidYear: 0,
  keyOpen: false,
  report: false,
  seenN: 0,
  seenMatch: '',
  /** Battles and cards waiting to be shown, one after another. */
  queue: [] as GameEvent[],
  playing: false,
  /** Setup: MODs tapped but not yet sent, and Commander/station spots chosen. */
  plan: [] as string[],
  cmd: { land: null as string | null, diplomat: null as string | null, station: null as string | null },
  planKey: '',
};

const V = () => TI?.view ?? null;
const you = () => (TI?.you ?? null) as number | null;
const me = () => you() ?? -1;
type SetupView = Extract<GameView['phase'], { k: 'setup' }>;
const setupPh = (): SetupView | null => { const v = V(); return v && v.phase.k === 'setup' ? v.phase : null; };
const setupMine = () => { const ph = setupPh(); return !!ph && ph.p === you(); };
const myTurn = () => { const v = V(); return !!v && v.phase.k === 'turns' && !!v.turn && v.turn.p === you() && !v.waitingOn && !v.you?.move; };
const motionOk = () => !(typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches);
const wait = (ms: number) => new Promise(r => setTimeout(r, motionOk() ? ms : Math.min(ms, 250)));
function put(sel: string, html: string) { const el = $(sel); if (el.dataset.html !== html) { el.innerHTML = html; el.dataset.html = html; } }
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;
const colorOf = (o: number | null) => { const v = V(); return o === null ? null : o === NEUTRAL ? '#8a94a6' : v?.players[o]?.color ?? '#8a94a6'; };
// ---- Locker looks: each commander's Orbitfall units and dice.
const seatId = (o: number | null) => (o === null || o === NEUTRAL ? null : TI?.seats[o] && !TI.seats[o].bot ? TI.seats[o].id : null);
const unitOf = (o: number | null): [string, string] | null => { const g = gameLook(seatId(o)); return g && g.a.length >= 3 ? [String(g.a[2]), String(g.a[1])] : null; };
const diceStyle = (o: number | null) => { const d = dice(seatId(o)); return d ? `background:linear-gradient(160deg, ${d.face}, ${shade(d.face, -0.3)});color:${d.pip};box-shadow:0 0 0 2px ${d.edge}, 0 0 12px ${d.edge}88` : ''; };
const pname = (o: number | null) => { const v = V(); return o === null ? 'Unclaimed' : o === NEUTRAL ? 'Neutral' : o === you() ? 'You' : v?.players[o]?.name ?? '?'; };
const units = (v: GameView, t: string) => v.t[t].m + v.t[t].c.length;
const has = (v: GameView, p: number, c: Cmd) => Object.keys(v.t).some(i => v.t[i].o === p && v.t[i].c.includes(c));
const stationsOf = (v: GameView, p: number) => Object.keys(v.t).filter(i => v.t[i].o === p && v.t[i].st).length;

export const currentRoom = () => room;
export const inTable = () => !!room;

/* ------------------------------------------------------------------ rules mirrored for highlighting (the server decides) */

function canAttack(v: GameView, from: string, to: string) {
  const tu = v.turn; if (!tu) return false;
  const p = tu.p, a = v.t[from], b = v.t[to];
  if (a.o !== p || b.o === p || b.dev || units(v, from) < 2) return false;
  const tf = T[from].type, tt = T[to].type;
  if (tf === 'moon' && tt === 'land') return tu.descent === to && !b.st && has(v, p, 'space');
  if (tf === 'land' && tt === 'moon') return a.st && !!T[to].landing && has(v, p, 'space');
  if (!T[from].adj.includes(to)) return false;
  if ((tf === 'water' || tt === 'water') && !has(v, p, 'naval')) return false;
  if ((tf === 'moon' || tt === 'moon') && !has(v, p, 'space')) return false;
  return true;
}
function neighbors(v: GameView, tid: string, p: number) {
  const n = T[tid].adj.slice();
  if (T[tid].type === 'land' && v.t[tid].st && v.t[tid].o === p) n.push(...LANDING);
  if (T[tid].landing) for (const i of Object.keys(T)) if (v.t[i].st && v.t[i].o === p && T[i].type === 'land') n.push(i);
  return n;
}
function reach(v: GameView, from: string, p: number) {
  const seen = new Set([from]), st = [from];
  while (st.length) { const x = st.pop()!; for (const y of neighbors(v, x, p)) if (!seen.has(y) && v.t[y].o === p && !v.t[y].dev) { seen.add(y); st.push(y); } }
  seen.delete(from); return [...seen];
}
const d8count = (v: GameView, from: string, to: string) => {
  const tf = T[from].type, tt = T[to].type;
  return v.t[from].c.filter(c => c === 'nuclear' || (c === 'land' && (tf === 'land' || tt === 'land')) || (c === 'naval' && (tf === 'water' || tt === 'water')) || (c === 'space' && (tf === 'moon' || tt === 'moon'))).length;
};

/* ------------------------------------------------------------------ joining */

export async function enter(r: Room) {
  if (room && room !== r) await leave(false);
  room = r; TI = null; chat = []; ratings = null; result = null; resultShown = ''; voiceTried = ''; lastLogN = 0;
  resetUi();
  remember(r);
  r.onMessage('table', (t: TableInfo) => { TI = t; render(); });
  r.onMessage('chat', (l: ChatLine) => { chat.push(l); chat = chat.slice(-200); renderChat(); });
  r.onMessage('chatHistory', (ls: ChatLine[]) => { chat = ls; renderChat(); });
  r.onMessage('error', (m: string) => { toast(m); render(); });
  r.onMessage('notice', (m: string) => toast(m));
  r.onMessage('result', (res: any) => { result = res; maybeResult(); });
  r.onMessage('ratings', (rr: any) => { ratings = rr; if (resultShown) showResult(true); });
  r.onMessage('pong', () => {});
  r.onLeave(code => {
    if (room !== r) return;
    room = null; TI = null; forget(); bridge.setTable(null); void voice.leave();
    if (code === 4001) toast('The host removed you from the table.');
    else if (code > 1000) toast('Disconnected from the table.');
    renderEmpty();
  });
  location.hash = 'play';
}

export async function leave(goLobby = true) {
  turnAlerts.report(null);
  const r = room;
  room = null; TI = null; forget(); bridge.setTable(null);
  await voice.leave();
  closeModal();
  if (r) await r.leave(true).catch(() => {});
  renderEmpty();
  if (goLobby) location.hash = 'lobby';
}

export async function tryResume() {
  const r = await net.resume();
  if (r) await enter(r);
  return !!r;
}

function resetUi() {
  ui.sel = null; ui.tgt = null; ui.dice = 3; ui.d8 = true; ui.queue = []; ui.playing = false; ui.seenN = 0; ui.seenMatch = ''; ui.report = false;
  $('#battle').hidden = true; $('#cast').hidden = true; $('#dice').hidden = true; $('#report').hidden = true;
}

function renderEmpty() {
  turnAlerts.report(null);
  $('#empty').hidden = false; $('#waiting').hidden = true; $('#ovl').hidden = true; $('#game').classList.add('idle');
  document.body.classList.remove('talk');
}

/* ------------------------------------------------------------------ voice and cameras */

let voiceErr = '';
let voiceBusy = false;

async function joinVoice(manual: boolean) {
  if (!TI || TI.you === null || voiceBusy) return;
  const key = `table:${TI.roomId}`;
  voiceBusy = true; renderMedia();
  try { await voice.join(key, { mic: true, cam: true }); voiceErr = ''; }
  catch (e: any) {
    voiceErr = e?.message ?? 'Voice is unavailable';
    if (manual || !voiceErr.includes('Permission')) toast(`Voice and cameras couldn't connect: ${voiceErr}. Tap MIC or CAM to try again.`);
  }
  voiceBusy = false; renderMedia();
}

async function syncVoice() {
  if (!TI || TI.you === null) { if (voice.key.startsWith('table:')) await voice.leave(); renderMedia(); return; }
  const key = `table:${TI.roomId}`;
  if (TI.status === 'playing' && voice.key !== key && voiceTried !== key) {
    voiceTried = key; // one automatic try per table; the MIC and CAM buttons try again
    await joinVoice(false);
  }
  renderMedia();
}

function renderMedia() {
  const seated = !!TI && TI.you !== null && TI.status === 'playing';
  const live = seated && !!voice.room && voice.key === `table:${TI!.roomId}`;
  const mic = $<HTMLButtonElement>('#micBtn'), cam = $<HTMLButtonElement>('#camBtn');
  mic.hidden = cam.hidden = !seated;
  const set = (b: HTMLButtonElement, on: boolean, what: string) => {
    b.classList.toggle('on', live && on); b.classList.toggle('down', !live);
    b.setAttribute('aria-pressed', String(live && on));
    (b.querySelector('span') as HTMLElement).textContent = voiceBusy ? '…' : !live ? `${what} OFF` : on ? `${what} ON` : `${what} OFF`;
    b.title = !live ? (voiceErr ? `Not connected (${voiceErr}). Tap to try again.` : 'Not connected. Tap to connect voice and cameras.') : `${what === 'MIC' ? 'Microphone' : 'Camera'} is ${on ? 'on' : 'off'}. Tap to turn it ${on ? 'off' : 'on'}.`;
  };
  set(mic, voice.micOn, 'MIC'); set(cam, voice.camOn, 'CAM');
  placeVideos();
}

/** Move each player's camera <video> into their commander tile (it lives in a hidden box until then). */
function placeVideos() {
  const v = V(); if (!v || !TI) return;
  TI.seats.forEach((s, i) => {
    const box = document.querySelector<HTMLElement>(`#seats [data-cam="${i}"]`);
    if (!box) return;
    const el = i === you() ? voice.localVideo : voice.videos.get(s.id) ?? null;
    const cur = box.querySelector('video');
    if (cur && cur !== el) cur.remove();
    el?.classList.toggle('me', i === you());
    if (el && el.parentElement !== box) { box.appendChild(el); void el.play().catch(() => {}); }
    box.classList.toggle('onair', !!el);
    const talk = !s.bot && voice.room ? voice.isTalking(s.id, i === you()) : false;
    box.parentElement?.classList.toggle('talking', talk);
  });
}

/* ------------------------------------------------------------------ render */

function ensureBoard() {
  if (board) return;
  board = new Board($('#boardHost'));
  board.onTap = tapTerr;
  board.onView = () => { $('#zoomPct').textContent = `${Math.round((board?.zoom ?? 1) * 100)}%`; };
  board.setZoom(document.body.classList.contains('lay-phone') ? 1.6 : 1.4);
}

function render() {
  if (!TI) return;
  $('#empty').hidden = true;
  $('#game').classList.remove('idle');
  renderWaiting();
  void syncVoice();
  const v = TI.view;
  if (!v) { $('#ovl').hidden = true; return; }
  ensureBoard();
  if (ui.seenMatch !== TI.matchId) {
    // A new match (or a rematch): don't replay what happened before we arrived.
    ui.seenMatch = TI.matchId; ui.queue = []; ui.sel = null; ui.tgt = null;
    ui.seenN = v.events.length ? v.events[v.events.length - 1].n : 0;
    // A war that is just starting: show the opening dice roll.
    const roll = v.events.find(e => e.k === 'roll');
    if (roll && v.phase.k === 'setup' && v.phase.step === 'claim' && !Object.values(v.t).some(x => x.o !== null && x.o !== NEUTRAL)) ui.seenN = roll.n - 1;
  }
  const sp = v.phase.k === 'setup' ? `${v.phase.step}:${v.phase.at}` : '';
  if (sp !== ui.planKey) { ui.planKey = sp; ui.plan = []; ui.cmd = { land: null, diplomat: null, station: null }; }
  queueEvents(v);
  if (ui.sel && v.t[ui.sel] && !myTurn() && v.turn?.p === you()) { /* keep */ }
  if (ui.tgt && (!myTurn() || v.turn?.step !== 'invade' && v.turn?.step !== 'fortify')) ui.tgt = null;
  if (v.phase.k === 'bid' && ui.bidYear !== v.year) { ui.bidYear = v.year; ui.bid = Math.min(v.players[me()]?.energy ?? 0, v.year === 1 ? 1 : 2); }
  renderTop(v);
  renderSeats(v);
  renderBoard(v);
  renderPanel(v);
  renderOverlay(v);
  renderLog(v);
  if (ui.report) renderReport(v);
  renderKey();
  maybeResult();
}

function renderTop(v: GameView) {
  put('#years', `<span class="lbl">YEAR</span>` + Array.from({ length: v.rules.mode === 'endless' ? Math.min(v.years, Math.max(5, v.year + 1)) : v.years }, (_, i) => i + 1).map(y => `<i class="${y === v.year ? 'now' : y < v.year ? 'past' : ''}">${y}</i>`).join(''));
  const p = v.players[me()];
  $('#energy').innerHTML = p ? `${icon(IC.bolt, 16, '#ffb547')}<b>${p.energy}</b>` : '';
  const pill = $('#turnPill');
  const cur = v.turn ? v.players[v.turn.p] : null;
  let text = '', col = '#5fe1ff';
  if (v.phase.k === 'setup') {
    const ph = v.phase, who = v.players[ph.p];
    const what = ph.step === 'claim' ? 'claim a territory' : ph.step === 'mods' ? `place ${ph.need} MOD${ph.need === 1 ? '' : 's'}` : 'set down Commanders';
    text = ph.p === you() ? `Setup · ${what}` : `Setup · ${who?.name ?? ''} is placing`;
    col = ph.p === you() ? '#5fe1ff' : who?.color ?? col;
  } else if (v.phase.k === 'bid') text = v.players[me()]?.bid === 'waiting' ? 'Place your secret bid' : 'Waiting for bids';
  else if (v.phase.k === 'pick') { const who = v.phase.list[v.phase.pick]?.p; text = who === you() ? 'Choose your turn' : `${v.players[who!]?.name ?? ''} is choosing`; }
  else if (v.phase.k === 'over') text = 'The war is over';
  else if (v.waitingOn !== null) text = v.waitingOn === you() ? 'You are being invaded' : `${v.players[v.waitingOn].name} may react…`;
  else if (cur) { text = v.turn!.p === you() ? `Your turn · ${stepLabel(v.turn!.step)}` : `${cur.name}'s turn`; col = cur.color; }
  pill.textContent = text;
  pill.style.setProperty('--c', col);
  pill.classList.toggle('go', !!v.you?.canAct);
  // Turn alerts: setup placing, choosing turn order and the main turns each count as a turn.
  {
    const tp = v.phase;
    const tt = tp.k === 'setup' ? { key: `s:${tp.p}`, p: tp.p }
      : tp.k === 'pick' ? { key: `k:${v.year}:${tp.pick}`, p: tp.list[tp.pick]?.p }
      : tp.k === 'turns' && v.turn ? { key: `t:${v.year}:${v.ti}`, p: v.turn.p } : null;
    const twho = tt && tt.p != null ? v.players[tt.p] : null;
    turnAlerts.report(TI?.status === 'playing' && tt && twho ? { key: tt.key, isMe: tt.p === you(), name: twho.name } : null);
  }
}
const stepLabel = (s: string) => ({ deploy: 'deploy', buy: 'hire & buy', cards: 'cards', invade: 'invade', fortify: 'fortify' } as Record<string, string>)[s] ?? s;

function renderSeats(v: GameView) {
  const box = $('#seats');
  // Tiles are built once per seat list, then patched, so camera videos inside them keep playing.
  const sig = TI!.seats.map(s => s.id).join(',');
  if (box.dataset.sig !== sig) {
    box.dataset.sig = sig;
    box.innerHTML = TI!.seats.map((_, i) => `<div class="seat" data-seat="${i}"><div class="cam" data-cam="${i}"><svg viewBox="0 0 120 92" class="sil" aria-hidden="true"><circle cx="60" cy="38" r="17"/><path d="M24 92c0-22 16-32 36-32s36 10 36 32z"/></svg><div class="camname"></div><div class="ord"></div></div><div class="srow"></div><div class="cmds"></div></div>`).join('');
  }
  TI!.seats.forEach((s, i) => {
    const el = box.querySelector<HTMLElement>(`[data-seat="${i}"]`)!, p = v.players[i];
    if (!p) return;
    const cur = v.phase.k === 'setup' ? v.phase.p === i : v.turn?.p === i;
    el.style.setProperty('--c', p.color);
    el.classList.toggle('cur', cur); el.classList.toggle('out', p.out);
    const ord = v.order.indexOf(i);
    (el.querySelector('.camname') as HTMLElement).innerHTML = `<i></i>${rankTag(s.bot ? null : s.id)}<b>${esc(i === you() ? `${p.name} (you)` : p.name)}</b>`;
    (el.querySelector('.ord') as HTMLElement).textContent = p.out ? 'OUT' : v.phase.k === 'setup' ? `${v.phase.left[i]} LEFT` : v.phase.k === 'bid' ? (p.bid === 'locked' ? 'BID ✓' : 'BIDDING') : ord >= 0 && v.phase.k === 'turns' ? `#${ord + 1}` : '–';
    (el.querySelector('.srow') as HTMLElement).innerHTML = `<span>${s.bot ? `${s.level ?? ''} bot` : s.autopilot ? 'autopilot' : s.connected ? '' : 'away'}</span><span class="nums"><b class="en">${icon(IC.bolt, 11, '#ffb547')}${p.energy}</b><span title="Territories">${icon(IC.flag, 11)}${p.terr}</span><span title="Cards in hand">▮ ${p.cards}</span></span>`;
    (el.querySelector('.cmds') as HTMLElement).innerHTML = CMDS.filter(c => has(v, i, c)).map(c => `<span title="${CMD_NAME[c]}">${icon(ICON[c], 13)}</span>`).join('');
  });
  placeVideos();
}

function legalSet(v: GameView): Set<string> {
  const out = new Set<string>();
  const ph = setupPh();
  if (ph) {
    if (ph.p !== you()) return out;
    Object.keys(v.t).forEach(i => {
      if (ph.step === 'claim' ? T[i].type === 'land' && v.t[i].o === null && !v.t[i].dev : v.t[i].o === me()) out.add(i);
    });
    return out;
  }
  if (!myTurn()) return out;
  const tu = v.turn!, p = tu.p;
  if (tu.step === 'deploy') Object.keys(v.t).forEach(i => { if (v.t[i].o === p) out.add(i); });
  else if (tu.step === 'invade' && ui.sel && v.t[ui.sel]?.o === p) Object.keys(T).forEach(i => { if (canAttack(v, ui.sel!, i)) out.add(i); });
  else if (tu.step === 'fortify' && ui.sel && v.t[ui.sel]?.o === p && tu.fort > 0) reach(v, ui.sel, p).forEach(i => out.add(i));
  return out;
}

function renderBoard(v: GameView) {
  wantLooks(TI?.seats.filter(s => s && !s.bot).map(s => s.id) ?? []);
  board!.render(v, { sel: ui.sel, tgt: ui.tgt, legal: legalSet(v), colorOf, unitOf, ownerName: pname });
}

/* ------------------------------------------------------------------ action panel */

function cardHtml(c: CardView, can: boolean, i: number) {
  const col = DECKCOL[c.deck];
  return `<div class="card3" style="--c:${col};transform:rotateY(${(i % 2 ? 1 : -1) * 6}deg) rotateX(6deg)"><div class="face${can ? ' can' : ''}">
    <div class="shine"></div><div class="gem">${c.costNow}</div>
    <div class="deck">${CMD_NAME[c.deck].toUpperCase()}</div>
    <div class="art">${icon(ICON[c.deck], 30, col, 1.8)}</div>
    <b>${esc(c.name)}</b><div class="txt">${esc(c.text)}</div><div class="when">${WHEN_LABEL[c.when]}</div>
    ${can ? `<button data-play="${c.uid}">PLAY</button>` : ''}</div></div>`;
}

function handHtml(v: GameView, step: string) {
  const hand = v.you?.hand ?? [];
  if (!hand.length) return '<p class="small">No Command cards in hand.</p>';
  return `<div class="hand">${hand.map((c, i) => cardHtml(c, myTurn() && v.turn!.step === step && c.playable, i)).join('')}</div>`;
}

function renderPanel(v: GameView) {
  // Selection
  let sel = '';
  if (ui.sel && v.t[ui.sel]) {
    const x = v.t[ui.sel], t = T[ui.sel];
    sel = `<div class="selbox"><b>${esc(t.name)}</b> <span>· ${t.type === 'water' ? 'Water' : t.type === 'moon' ? 'Moon' : 'Land'} · ${esc(G[t.group].name)} (+${G[t.group].bonus})</span><br><span>${esc(pname(x.o))} · ${plural(x.m + x.c.length, 'unit')}${x.st ? ' · Space Station' : ''}${x.dev ? ' · devastated' : ''}</span>${x.c.length ? `<br><span>${x.c.map(c => CMD_NAME[c]).join(', ')}</span>` : ''}</div>`;
  }
  put('#selInfo', sel);
  const tu = v.turn;
  let h = '';
  if (v.phase.k === 'setup') h = setupPanel(v, v.phase);
  else if (v.phase.k === 'over') h = `<h4>The war is over</h4><p class="small">${esc(v.phase.reason)}</p><button class="pri" data-a="results">See results</button>`;
  else if (v.phase.k !== 'turns' || !tu) h = `<h4>${v.phase.k === 'bid' ? `Year ${v.year}: bidding` : 'Choosing turn order'}</h4><p class="small">Every year starts with a secret energy bid. The highest bid picks a place in the turn order first. All bids are paid.</p>${handHtml(v, '-')}`;
  else if (!myTurn()) {
    const who = v.players[tu.p];
    h = `<h4>${v.waitingOn !== null ? `${esc(v.players[v.waitingOn].name)} may react` : `${esc(who.name)} · ${stepLabel(tu.step)}`}</h4><p class="small">Watch the board. You'll be asked if you can react to an invasion.</p>${handHtml(v, '-')}`;
  } else if (tu.step === 'deploy') {
    h = `<h4>Deploy reinforcements</h4>
      <div class="pair"><div class="big amber"><b>${tu.place}</b><span>MODs to place</span></div><div class="big"><b>${tu.inc.terr}</b><span>territories</span></div></div>
      <p class="small">Base ${tu.inc.base} (territories ÷ 3, at least 3) + bonus ${tu.inc.bonus}${tu.inc.list.length ? ` · ${esc(tu.inc.list.join(', '))}` : ''}${tu.stMods ? ` · ${tu.stMods} already placed by your stations` : ''}.</p>
      <p class="small">Tap your territories to place one MOD each.</p>
      <div class="row2"><button data-a="dropAll">Place all here</button><button class="pri" data-a="autoDeploy">Auto deploy</button></div>`;
  } else if (tu.step === 'buy' || tu.step === 'cards') {
    const p = v.players[me()];
    h = `<h4>Hire, build and buy</h4><p class="small">Commanders 3 energy · Space Station 5 · cards 1 each (4 a turn, ${tu.bought} bought). Hires and stations go on the selected territory.</p>
      <div class="grid5">${CMDS.map(c => { const got = has(v, me(), c); return `<button class="hire${got ? ' got' : ''}" data-hire="${c}" ${got || p.energy < 3 ? 'disabled' : ''} title="${esc(CMD_ROLE[c])}">${icon(ICON[c], 20)}<span>${CMD_NAME[c]}</span></button>`; }).join('')}</div>
      <button data-a="station" ${p.energy < 5 || stationsOf(v, me()) >= 4 ? 'disabled' : ''}>${icon(IC.globe, 16)} Build station (${stationsOf(v, me())}/4)</button>
      <div class="lbl">COMMAND CARDS · BUY BLIND</div>
      <div class="grid5">${CMDS.map(c => `<button class="deckbtn" style="--c:${DECKCOL[c]}" data-buy="${c}" ${!has(v, me(), c) || tu.bought >= 4 || p.energy < 1 || !v.decks[c] ? 'disabled' : ''}>${CMD_NAME[c]}<small>${v.decks[c]} left</small></button>`).join('')}</div>
      ${handHtml(v, tu.step)}
      <button class="amber" data-a="goInvade">${icon(IC.swords, 16)} Start invading</button>`;
  } else if (tu.step === 'invade') {
    const from = ui.sel && v.t[ui.sel]?.o === me() ? ui.sel : null;
    const maxD = from ? Math.min(3, units(v, from) - 1) : 0;
    const nd = Math.max(1, Math.min(ui.dice, maxD || 1));
    const tg = ui.tgt && from && canAttack(v, from, ui.tgt) ? ui.tgt : null;
    const k8 = tg ? Math.min(nd, d8count(v, from!, tg)) : 0;
    h = `<h4>Invade</h4><p class="small">Pick one of your territories, then a highlighted target. Contested captures this turn: ${tu.taken}/3 for the bonus.${tu.descent ? ` Orbital Descent target: ${esc(T[tu.descent].name)}.` : ''}${tu.scout ? ` Scout Drop zone: ${esc(T[tu.scout].name)}.` : ''}</p>
      ${tg ? `<div class="tgtbox">Target <b>${esc(T[tg].name)}</b><br><span>${esc(pname(v.t[tg].o))} · ${units(v, tg)} defending${v.t[tg].st ? ' · station: all defenders roll d8' : ''}</span></div>
        <div class="lbl">ATTACK DICE · ${k8} COMMANDER d8</div>
        <div class="row3">${[1, 2, 3].map(n => `<button class="die${n === nd ? ' on' : ''}" data-dice="${n}" ${n > maxD ? 'disabled' : ''}>${n}</button>`).join('')}</div>
        <label class="chk small"><input type="checkbox" id="holdD8" ${ui.d8 ? '' : 'checked'}> Roll d6 only (keep Commanders back)</label>
        <button class="amber" data-a="engage" ${maxD < 1 ? 'disabled' : ''}>${icon(IC.swords, 16)} Engage</button>` : `<p class="small">${from ? (legalSet(v).size ? 'Now tap a highlighted target.' : `No targets from ${esc(T[from].name)}. Water needs a Tidecaller, the Moon an Astral and a station.`) : 'Select one of your territories with 2 or more units.'}</p>`}
      ${(v.you?.hand ?? []).some(c => c.when === 'end' && c.playable) ? handHtml(v, 'invade') : ''}
      <button data-a="goFort">End invasions</button>`;
  } else if (tu.step === 'fortify') {
    const from = ui.sel && v.t[ui.sel]?.o === me() ? ui.sel : null;
    const tg = from && ui.tgt && reach(v, from, me()).includes(ui.tgt) ? ui.tgt : null;
    const fmax = from ? units(v, from) - 1 : 0;
    h = `<h4>Fortify</h4><p class="small">One free move along a chain of your territories (through Water with a Tidecaller, to the Moon through your stations). Moves left: ${tu.fort}.</p>
      ${tg && fmax > 0 && tu.fort > 0 ? `<div class="tgtbox">Move from <b>${esc(T[from!].name)}</b> to <b>${esc(T[tg].name)}</b></div><div class="row3"><button data-fort="1">1</button><button data-fort="${Math.max(1, Math.ceil(fmax / 2))}">Half</button><button class="pri" data-fort="${fmax}">All ${fmax}</button></div>` : `<p class="small">${tu.fort > 0 ? (from ? 'Tap a highlighted territory to move to.' : 'Select the territory to move from.') : 'No moves left.'}</p>`}
      ${handHtml(v, 'fortify')}
      <button class="amber" data-a="endTurn">End turn</button>`;
  }
  put('#act', h);
}

function setupPanel(v: GameView, ph: SetupView) {
  const who = v.players[ph.p];
  const order = `<div class="who">${ph.order.map(p => `<span style="--c:${v.players[p].color}" class="${p === ph.p ? 'ok' : ''}"><i></i>${esc(p === you() ? 'You' : v.players[p].name)} · ${ph.left[p]}</span>`).join('')}</div>`;
  const step = ph.step === 'claim' ? 1 : ph.step === 'mods' ? 2 : 3;
  const steps = `<div class="lbl">SETUP ${step} OF 3 · ${['CLAIM LAND', 'PLACE ARMIES', 'COMMANDERS & STATION'][step - 1]}</div>`;
  if (ph.p !== you()) {
    return `${steps}<h4>${esc(who?.name ?? '')} is ${ph.step === 'claim' ? 'claiming a territory' : ph.step === 'mods' ? 'placing MODs' : 'setting down Commanders'}</h4>
      <p class="small">${ph.step === 'claim' ? `Everyone takes turns claiming one empty land territory. ${ph.open} left to claim.` : ph.step === 'mods' ? 'Everyone places 3 MODs at a time on their own territories until all starting armies are down.' : 'In turn order, each commander places a Land Commander, a Diplomat and a Space Station.'}</p>
      <div class="lbl">MODS LEFT TO PLACE</div>${order}`;
  }
  if (ph.step === 'claim') {
    return `${steps}<h4>Claim a territory</h4>
      <div class="pair"><div class="big amber"><b>${ph.left[me()]}</b><span>MODs left</span></div><div class="big"><b>${ph.open}</b><span>lands open</span></div></div>
      <p class="small">Tap an empty land territory (highlighted) to put 1 MOD on it. Water and the Moon can't be claimed at the start.</p>
      <button class="pri" data-a="autoClaim">Pick one for me</button><div class="lbl">MODS LEFT TO PLACE</div>${order}`;
  }
  if (ph.step === 'mods') {
    const done = ui.plan.length;
    const list = Object.entries(ui.plan.reduce((m, t) => ({ ...m, [t]: (m[t] ?? 0) + 1 }), {} as Record<string, number>)).map(([t, n]) => `${esc(T[t].name)} +${n}`).join(', ');
    return `${steps}<h4>Place ${ph.need} MOD${ph.need === 1 ? '' : 's'}</h4>
      <div class="pair"><div class="big amber"><b>${ph.need - done}</b><span>to place now</span></div><div class="big"><b>${ph.left[me()]}</b><span>MODs left in all</span></div></div>
      <p class="small">Tap your territories: one MOD per tap, the same territory more than once if you like.${list ? ` Placing: ${list}.` : ''}</p>
      <div class="row2"><button data-a="planUndo" ${done ? '' : 'disabled'}>Undo</button><button data-a="planAll" ${ui.sel && v.t[ui.sel]?.o === me() ? '' : 'disabled'}>All ${ph.need} on selected</button></div>
      <button class="pri" data-a="autoMods">Place them for me</button><div class="lbl">MODS LEFT TO PLACE</div>${order}`;
  }
  const c = ui.cmd, nm = (t: string | null) => (t ? esc(T[t].name) : '<em>tap a territory</em>');
  const next = !c.land ? 'land' : !c.diplomat ? 'diplomat' : !c.station ? 'station' : null;
  return `${steps}<h4>Commanders and station</h4>
    <p class="small">Tap your territories to set down each piece in order. Tap a row to change it.</p>
    <button class="pick${next === 'land' ? ' on' : ''}" data-cmdslot="land">${icon(ICON.land, 18)} <b>${CMD_NAME.land}</b> (Land Commander) · ${nm(c.land)}</button>
    <button class="pick${next === 'diplomat' ? ' on' : ''}" data-cmdslot="diplomat">${icon(ICON.diplomat, 18)} <b>${CMD_NAME.diplomat}</b> (Diplomat) · ${nm(c.diplomat)}</button>
    <button class="pick${next === 'station' ? ' on' : ''}" data-cmdslot="station">${icon(IC.globe, 18)} <b>Space Station</b> · ${nm(c.station)}</button>
    <div class="row2"><button data-a="autoCmds">Choose for me</button><button class="amber" data-a="sendCmds" ${next ? 'disabled' : ''}>Deploy</button></div>`;
}

/* ------------------------------------------------------------------ overlays: bids, turn order, reactions, moving in */

function renderOverlay(v: GameView) {
  const o = $('#ovl');
  let h = '';
  const busy = ui.playing || ui.queue.length > 0;
  const mine = v.players[me()];
  if (v.phase.k === 'bid' && mine && mine.bid === 'waiting' && !mine.out) {
    const e = mine.energy;
    ui.bid = Math.max(0, Math.min(ui.bid, e));
    h = `<div class="mcard"><div class="kick">YEAR ${v.year} OF ${v.years}</div><h3>Bid energy for turn order</h3>
      <p class="small">Bids are secret and revealed together. The highest bidder picks their place first. ${v.year === v.years ? 'Final year: going last means nobody can strike back before scoring.' : v.year === 1 ? 'Going early lets you grab empty seas before anyone else.' : 'All bids are paid, win or lose.'}</p>
      <div class="bidrow"><button data-bid="-1" aria-label="Lower bid">−</button><div><b>${ui.bid}</b><span>of ${e} energy</span></div><button data-bid="1" aria-label="Raise bid">+</button></div>
      <button class="amber" data-a="lockBid">${icon(IC.lock, 16)} Lock in secret bid</button>
      <div class="who">${v.players.map(p => `<span style="--c:${p.color}" class="${p.bid === 'locked' ? 'ok' : ''}"><i></i>${esc(p.name)} ${p.bid === 'locked' ? '✓' : '…'}</span>`).join('')}</div></div>`;
  } else if (v.phase.k === 'pick' && !busy) {
    const ph = v.phase, myPick = ph.list[ph.pick]?.p === you();
    h = `<div class="mcard"><div class="kick">BIDS REVEALED · YEAR ${v.year}</div>
      <div class="bids">${ph.list.map((x, i) => `<div class="${i === ph.pick ? 'now' : ''}" style="--c:${v.players[x.p].color}"><i></i><span>${esc(v.players[x.p].name)}</span><b>${x.b}</b></div>`).join('')}</div>
      <p class="pickt">${myPick ? 'Your pick: choose a place in the turn order' : `${esc(v.players[ph.list[ph.pick]?.p]?.name ?? '')} is choosing…`}</p>
      <div class="slots">${ph.slots.map((x, i) => `<button data-slot="${i}" ${x !== null || !myPick ? 'disabled' : ''} style="--c:${x !== null ? v.players[x].color : '#5fe1ff'}" class="${x !== null ? 'taken' : ''}"><b>#${i + 1}</b><small>${x !== null ? esc(v.players[x].name) : 'Open'}</small></button>`).join('')}</div></div>`;
  } else if (v.you?.react && !busy) {
    const r = v.you.react;
    h = `<div class="mcard red"><div class="kick">INVASION INCOMING</div><h3>${esc(v.players[r.att].name)} attacks ${esc(T[r.to].name)}</h3>
      <p class="small">${units(v, r.from)} units from ${esc(T[r.from].name)} against your ${units(v, r.to)}. You may play a reaction card.</p>
      <div class="ropts">${r.opts.map(c => `<button data-react="${c.uid}"><b>${esc(c.name)}</b> <em>· ${c.costNow} energy</em><br><small>${esc(c.text)}</small></button>`).join('')}</div>
      <button data-react="none">Let it happen</button></div>`;
  } else if (v.you?.move && !busy) {
    const m = v.you.move, half = Math.max(m.min, Math.ceil(m.max / 2));
    h = `<div class="mcard green"><div class="kick">TERRITORY CAPTURED</div><h3>Move into ${esc(T[m.to].name)}</h3>
      <p class="small">At least ${m.min} (the dice you rolled). Commanders that rolled a d8 advance first.</p>
      <div class="row3"><button data-move="${m.min}">Min ${m.min}</button><button data-move="${half}">Half ${half}</button><button class="pri" data-move="${m.max}">All ${m.max}</button></div></div>`;
  }
  o.hidden = !h;
  put('#ovl', h);
}

/* ------------------------------------------------------------------ battles and cards, played in order */

function queueEvents(v: GameView) {
  const fresh = v.events.filter(e => e.n > ui.seenN);
  if (!fresh.length) return;
  ui.seenN = fresh[fresh.length - 1].n;
  ui.queue.push(...fresh.filter(e => e.k === 'battle' || e.k === 'card' || e.k === 'bids' || e.k === 'year' || e.k === 'roll'));
  void playQueue();
}

async function playQueue() {
  if (ui.playing) return;
  ui.playing = true;
  while (ui.queue.length) {
    const e = ui.queue.shift()!;
    try {
      if (e.k === 'battle') await showBattle(e);
      else if (e.k === 'card') await showCast(e);
      else if (e.k === 'roll') await showRoll(e);
      else if (e.k === 'year') banner(`YEAR ${e.year}`, 'Place your bids');
      else if (e.k === 'bids') banner('BIDS REVEALED', e.list.map(x => `${V()?.players[x.p]?.name ?? ''} ${x.b}`).join(' · '));
    } catch { /* never let an animation stop the game */ }
  }
  ui.playing = false;
  const v = V(); if (v) renderOverlay(v);
}

/** The opening roll: every commander rolls a d6, ties for highest roll again, the high roller places first. */
async function showRoll(e: Extract<GameEvent, { k: 'roll' }>) {
  const v = V(); if (!v) return;
  const el = $('#cast');
  const rounds = Math.max(...e.list.map(x => x.v.length));
  const draw = (rolling: boolean, upto: number) => {
    el.innerHTML = `<div class="rollbox${upto > 0 || !rolling ? ' still' : ''}"><div class="kick">WHO PLACES FIRST?</div><h3>Everyone rolls a d6</h3><div class="rolls">${e.list.map(x => {
      const p = v.players[x.p], shown = x.v.slice(0, upto + 1);
      return `<div class="rollrow${!rolling && x.p === e.first ? ' win' : ''}" style="--c:${p.color}"><i></i><span>${esc(x.p === you() ? 'You' : p.name)}</span><div class="dset">${shown.map((d, k) => `<div class="dd d6${rolling && k === upto ? ' roll' : ''}${!rolling && k < shown.length - 1 ? ' lose' : ''}">${rolling && k === upto ? '' : d}</div>`).join('')}</div></div>`;
    }).join('')}</div>${rolling ? '' : `<p class="pickt">${esc(e.first === you() ? 'You roll highest and claim first' : `${v.players[e.first].name} rolls highest and claims first`)}${rounds > 1 ? ' (after a tie)' : ''}. Then clockwise.</p>`}</div>`;
  };
  el.classList.remove('go'); el.hidden = false;
  for (let r = 0; r < rounds; r++) { draw(true, r); await wait(900); }
  draw(false, rounds - 1);
  await wait(2000);
  el.hidden = true; el.innerHTML = '';
}

function banner(text: string, sub = '') {
  const b = $('#banner');
  b.className = '';
  void b.offsetWidth;
  b.className = 'show';
  b.innerHTML = `${esc(text)}${sub ? `<small>${esc(sub)}</small>` : ''}`;
}

const FX_KIND: Record<string, 'blast' | 'drop' | 'station' | 'energy' | 'shield'> = { assemble: 'drop', reinf: 'drop', scout: 'drop', shadow: 'drop', rocket: 'blast', scatter: 'blast', storm: 'blast', assassin: 'blast', doomsday: 'blast', trap: 'blast', tstation: 'station', sstation: 'station', siphon: 'energy', cache: 'energy', extract: 'energy' };

async function showCast(e: Extract<GameEvent, { k: 'card' }>) {
  const v = V(); if (!v) return;
  const col = DECKCOL[e.deck], who = v.players[e.p];
  const el = $('#cast');
  el.innerHTML = `<div class="rays" style="--c:${col}"></div><div class="burst" style="--c:${col}"></div>
    <div class="castcard" style="--c:${col}"><div class="deck">${CMD_NAME[e.deck].toUpperCase()}${e.react ? ' · REACTION' : ''}</div><div class="art">${icon(ICON[e.deck], 56, col, 1.6)}</div><b>${esc(e.name)}</b><small>${esc(e.msg)}</small></div>
    <div class="castwho" style="--c:${who?.color ?? '#fff'}">${esc(e.p === you() ? 'You play' : `${who?.name ?? ''} plays`)}</div>`;
  el.hidden = false;
  el.classList.remove('go'); void el.offsetWidth; el.classList.add('go');
  if (e.tid) { board?.focus(e.tid); board?.fx(e.tid, FX_KIND[e.ck] ?? 'shield'); }
  await wait(1750);
  el.hidden = true;
}

async function showBattle(e: Extract<GameEvent, { k: 'battle' }>) {
  const v = V(); if (!v) return;
  if (e.empty) { board?.fx(e.to, 'drop'); return; }
  board?.focus(e.to);
  const aCol = colorOf(e.p) ?? '#ff4d5e', dCol = colorOf(e.q) ?? '#8a94a6';
  const tf = T[e.from].type, tt = T[e.to].type;
  const ter = tt === 'land' && tf !== 'land' ? tf : tt;
  // Forces before the volley (the view already shows the result).
  const aNow = v.t[e.from], dNow = v.t[e.to];
  const aCm = aNow.o === e.p ? aNow.c.slice() : [];
  const preA = { m: (aNow.o === e.p ? aNow.m : 0) + e.aLoss, c: aCm };
  const dOwnedStill = dNow.o === e.q;
  const preD = { m: (dOwnedStill ? dNow.m : 0) + e.dLoss, c: dOwnedStill ? dNow.c.slice() : [], st: dNow.st };
  const el = $('#battle');
  const figs = (sn: { m: number; c: Cmd[] }, side: 'a' | 'd', col: string, loss: number, phase: string) => {
    const ul = unitOf(side === 'a' ? e.p : e.q), fig = (st: string) => unitSvg(ul?.[0], col, st, ul?.[1]);
    const out: string[] = [], dir = side === 'a' ? -1 : 1, mods = Math.min(sn.m, 12);
    const dieM = Math.min(loss, mods), dieC = Math.max(0, loss - sn.m);
    sn.c.forEach((t, j) => {
      const x = 50 + dir * (9 + j * 7), dying = phase !== 'clash' && j >= sn.c.length - dieC;
      const anim = phase === 'clash' ? (t === 'land' && side === 'a' ? `ofCharge${side} 1.4s ease-in-out infinite` : `ofFire${side} .5s ease-in-out infinite alternate`) : dying ? 'ofDie 1s ease-in forwards' : 'none';
      out.push(`<div class="fig cm" style="left:${x}%;top:80%;--s:${side === 'a' ? 1 : -1};animation:${anim}">${fig('width:100%;height:100%')}<span style="--c:${col}">${icon(ICON[t], 14, col, 2.4)}</span></div>`);
    });
    for (let i = 0; i < mods; i++) {
      const row = i % 3, colm = Math.floor(i / 3), x2 = 50 + dir * (12 + colm * 7.5 + row * 2.5), y2 = 46 + row * 10, sc = 0.8 + row * 0.15, dy = phase !== 'clash' && i >= mods - dieM;
      const an = phase === 'clash' ? `ofFire${side} .${4 + (i % 3)}s ease-in-out infinite alternate` : dy ? 'ofDie 1s ease-in forwards' : 'none';
      out.push(`<div class="fig" style="left:${x2}%;top:${y2}%;--s:${side === 'a' ? 1 : -1};--k:${sc};z-index:${y2 | 0};animation:${an};filter:drop-shadow(0 0 6px ${col})">${fig('width:100%;height:100%')}</div>`);
    }
    return out.join('');
  };
  const dieHtml = (d: { v: number; d8: boolean; win?: boolean }, side: string, rolling: boolean) =>
    `<div style="${d.d8 ? '' : diceStyle(side === 'a' ? e.p : e.q)}" class="dd ${side}${d.d8 ? ' d8' : ''}${rolling ? ' roll' : ''}${!rolling && d.win === false ? ' lose' : ''}${!rolling && d.win ? ' win' : ''}">${rolling ? '' : d.v}</div>`;
  const fx = (phase: string) => {
    if (phase !== 'clash') return '';
    let f = '';
    for (let i = 0; i < e.a.length + 1; i++) f += `<div class="bolt r" style="--c:${aCol};top:${40 + i * 9}%;animation-delay:${i * 0.17}s"></div>`;
    for (let i = 0; i < e.d.length + 1; i++) f += `<div class="bolt l" style="--c:${dCol};top:${43 + i * 10}%;animation-delay:${0.1 + i * 0.2}s"></div>`;
    if (aCm.includes('nuclear')) f += '<div class="missile"></div>';
    if (aCm.includes('space')) f += '<div class="orbital"></div>';
    if (aCm.includes('naval') && ter === 'water') f += '<div class="torp"></div>';
    return f;
  };
  const draw = (phase: 'clash' | 'result' | 'won') => {
    const title = phase === 'won' ? `${T[e.to].name} captured` : `Battle for ${T[e.to].name}`;
    const bannerText = phase === 'won' ? 'TERRITORY CAPTURED' : phase === 'clash' ? 'ENGAGED' : e.dLoss > e.aLoss ? 'DEFENDERS FALL' : e.dLoss === e.aLoss ? 'TRADED BLOWS' : 'ATTACK BROKEN';
    const shield = (preD.st || preD.c.length > 0) && phase !== 'won';
    el.innerHTML = `<div class="bg ${ter}"><div class="floor"></div></div>
      <div class="bhead"><div class="side" style="--c:${aCol}"><i></i>${esc(pname(e.p))}<b>${preA.m + preA.c.length - (phase === 'clash' ? 0 : e.aLoss)}</b></div>
        <div class="bt"><b>${esc(title)}</b><small>from ${esc(T[e.from].name)} · ${ter === 'water' ? 'naval battle' : ter === 'moon' ? 'lunar battle' : 'ground battle'}</small></div>
        <div class="side r" style="--c:${dCol}"><b>${preD.m + preD.c.length - (phase === 'clash' ? 0 : e.dLoss)}</b>${esc(pname(e.q))}<i></i></div></div>
      ${shield ? `<div class="dome" style="--c:${dCol}"><span>${preD.st ? 'STATION SHIELD · ALL d8' : 'COMMANDER d8'}</span></div>` : ''}
      ${figs(preA, 'a', aCol, e.aLoss, phase)}${figs(preD, 'd', dCol, e.dLoss, phase)}${fx(phase)}
      <div class="bban ${phase}">${bannerText}</div>
      <div class="tray"><div class="dset">${e.a.map(d => dieHtml(d, 'a', phase === 'clash')).join('')}</div><div class="vs">VS<br><span>${phase === 'clash' ? 'Rolling…' : `Attacker −${e.aLoss} · Defender −${e.dLoss}`}</span></div><div class="dset">${e.d.map(d => dieHtml(d, 'd', phase === 'clash')).join('')}</div></div>`;
  };
  el.hidden = false;
  draw('clash');
  await wait(1500);
  draw('result');
  await wait(1200);
  if (e.captured) { draw('won'); await wait(700); }
  el.hidden = true;
}

/* ------------------------------------------------------------------ Army Status Report and colony key */

function renderReport(v: GameView) {
  const el = $('#report');
  const gold = (n: number) => [4, 6, 8, 10, 12].includes(n) || (n >= 15 && n % 5 === 0);
  const cells = Array.from({ length: 70 }, (_, k) => k + 1).map(n => {
    const who = v.players.map((p, i) => ({ p, i })).filter(x => !x.p.out && x.p.terr === n);
    return `<div class="rc${gold(n) ? ' g' : ''}"><b>${n}</b><small>${Math.max(3, Math.floor(n / 3))}</small>${who.map(x => `<i style="--c:${x.p.color}" title="${esc(x.p.name)}"></i>`).join('')}</div>`;
  }).join('');
  const colony = (g: string) => {
    const mem = G[g].members, owners = new Set(mem.map(i => v.t[i].o));
    const own = owners.size === 1 ? [...owners][0] : null;
    return `<div class="col"><span class="sw" style="background:${GCOL[g]}"></span>${esc(G[g].name)} <em>+${G[g].bonus}</em>${own !== null && own !== undefined ? `<b style="color:${colorOf(own)}">${esc(pname(own))}</b>` : ''}</div>`;
  };
  el.innerHTML = `<div class="rep" role="dialog" aria-label="Army Status Report"><div class="repl">
      <h3>ARMY STATUS REPORT</h3><p class="small">Territories held → MODs each turn (÷3, at least 3). Gold squares are the printed milestones.</p>
      <div class="yrs">${Array.from({ length: Math.min(v.years, 12) }, (_, i) => `<i class="${i + 1 === v.year ? 'now' : i + 1 < v.year ? 'past' : ''}">${i + 1}</i>`).join('')}</div>
      <div class="cols2"><div><div class="lbl">LUNAR COLONIES</div>${['MS', 'MC', 'MD'].map(colony).join('')}</div><div><div class="lbl">OCEAN COLONIES</div>${['P', 'NA', 'SA', 'I', 'AP'].map(colony).join('')}</div></div>
      <div class="who">${v.players.map(p => `<span style="--c:${p.color}"><i></i>${esc(p.name)} · ${p.terr} terr · ${p.mods} MODs · ${p.score} pts</span>`).join('')}</div>
      <button class="pri" data-a="closeReport">Close</button></div>
    <div class="grid70">${cells}</div></div>`;
  el.hidden = false;
}

function renderKey() {
  const box = $('#keyBox');
  box.hidden = !ui.keyOpen;
  if (!ui.keyOpen) return;
  const row = (g: string) => `<div><span class="sw" style="background:${GCOL[g]}"></span>${esc(G[g].name)}<em>+${G[g].bonus}</em></div>`;
  put('#keyBox', `<div class="lbl">CONTINENTS</div>${['N', 'S', 'E', 'F', 'A', 'U'].map(row).join('')}<div class="lbl">OCEAN COLONIES</div>${['P', 'NA', 'SA', 'I', 'AP'].map(row).join('')}<div class="lbl">LUNAR COLONIES</div>${['MS', 'MC', 'MD'].map(row).join('')}`);
}

/* ------------------------------------------------------------------ chat, log, waiting room */

function renderLog(v: GameView) {
  const last = v.log[v.log.length - 1]?.n ?? 0;
  if (last === lastLogN) return;
  lastLogN = last;
  $('#log').innerHTML = v.log.map(l => `<div${l.seat < 0 ? ' class="sys"' : ` style="--c:${v.players[l.seat]?.color ?? '#94a8c6'}"`}>${esc(l.text)}</div>`).join('');
  $('#log').scrollTop = 1e6;
}

function renderChat() {
  const f = $('#gchat');
  f.innerHTML = chat.map(m => m.sys ? `<div class="sys">${esc(m.text)}</div>` : voice.blocked.has(m.id) ? '<div class="sys">Message from a blocked player hidden.</div>' : `<div><b>${esc(m.name)}</b> ${esc(m.text)}</div>`).join('');
  f.scrollTop = f.scrollHeight;
}

function reportTable() {
  const t = TI;
  if (!t || t.you === null) { bridge.setTable(null); return; }
  const people = t.seats.filter(s => !s.bot).length;
  bridge.setTable({ id: t.roomId, name: t.settings.name, status: t.status === 'waiting' ? 'waiting' : 'playing', openSeats: t.status === 'waiting' ? Math.max(0, t.settings.players - people) : 0 });
}

function renderWaiting() {
  const t = TI!;
  reportTable();
  const w = $('#waiting');
  w.hidden = t.status !== 'waiting';
  if (w.hidden) return;
  const invited = bridge.invited(t.roomId, t.seats.map(s => s.id)).filter(i => i.status !== 'declined').length;
  const host = t.seats[t.you ?? -1]?.host;
  $('#wTitle').textContent = `${t.settings.name}: waiting for commanders`;
  put('#wSeats', t.seats.map((s, i) => `<div class="seatrow"><span class="lb-who"><span class="dot ${s.connected ? '' : 'off'}"></span>${s.bot ? '' : bridge.avatarImg(s.id, s.name) + rankTag(s.id)}${esc(s.name)}${s.bot ? ` <span class="note">${s.level} bot</span>` : ''}${s.host ? ' <span class="tag">host</span>' : ''}</span>${host && s.bot ? `<button class="pm" data-rm="${i}">Remove</button>` : ''}</div>`).join('') +
    bridge.invitedHtml(t.roomId, t.seats.map(s => s.id)) +
    Array.from({ length: Math.max(0, t.settings.players - t.seats.length - invited) }, () => '<div class="seatrow note">Open seat: a bot takes it if you start now</div>').join(''));
  $('#wRules').innerHTML = t.summary.slice(0, 5).map(x => `<li>${esc(x)}</li>`).join('');
  $('#wHost').hidden = !host;
  put('#wInvite', bridge.inviteButtonHtml('Invite family'));
  $('#wNote').textContent = host ? 'Family members can join from the lobby. Start now to fill empty seats with bots.' : 'Waiting for the host to start the war.';
  const lad = t.ladder === 'duel' ? 'Duel' : t.ladder === 'ffa' ? 'Free-for-all' : null;
  $('#wRank').textContent = lad ? `Ranked on the ${lad} ladder. Ranks move only when two or more people play.` : `${MODES[t.settings.mode].label}: casual, ranks do not change.`;
}

/* ------------------------------------------------------------------ results */

function maybeResult() {
  const v = V();
  if (!result || !v || v.phase.k !== 'over' || resultShown === result.matchId) return;
  // Let the last battle finish first.
  if (ui.playing || ui.queue.length) { setTimeout(maybeResult, 600); return; }
  setTimeout(() => showResult(), motionOk() ? 900 : 0);
}

function showResult(update = false) {
  const v = V();
  if (!result || !TI || !v?.final) return;
  if (resultShown === result.matchId && !update) return;
  resultShown = result.matchId;
  const order = [...v.final].sort((a, b) => a.place - b.place);
  const mine = order.find(f => f.seat === TI!.you);
  const delta = (seat: number) => { const pid = result.seats.find((s: any) => s.seat === seat)?.playerId; const r = ratings?.ratings?.find((x: any) => x.playerId === pid); return rankDelta(r); };
  const win = mine?.place === 1;
  const note = result.ranked ? (!ratings ? 'Sending the result to your launcher…' : ratings.ratings?.length ? 'Ranks updated by your launcher.' : (result.seats.filter((x: any) => !x.bot).length < 2 ? 'Saved as a win or loss. Ranks only move when two or more people play.' : 'Saved by your launcher.')) : 'Casual war: wins and losses count, ranks do not change.';
  const rows = order.map(f => {
    const p = v.players[f.seat], d = delta(f.seat);
    return `<tr class="${f.seat === TI!.you ? 'me' : ''}"><td>${f.place === 1 ? '★ ' : ''}<span class="sw" style="background:${p.color}"></span>${rankTag(seatId(f.seat))}${esc(f.seat === TI!.you ? 'You' : p.name)}${p.bot ? ' <span class="note">bot</span>' : ''}${f.out ? ' <span class="note">eliminated</span>' : ''}</td><td class="num">${f.terr}</td><td class="num">+${f.bonus}</td><td class="num">+${f.legacy}</td><td class="num"><b>${f.total}</b></td>${result.ranked ? `<td class="num ${d === null ? '' : d >= 0 ? 'pos' : 'neg'}">${d === null ? '–' : (d >= 0 ? '+' : '') + d}</td>` : ''}</tr>`;
  }).join('');
  const host = TI.seats[TI.you ?? -1]?.host;
  void ask(`<span class="restitle ${win ? 'win' : 'lose'}">${win ? 'VICTORY' : `${order[0] ? esc(v.players[order[0].seat].name) : ''} WINS`}</span>`, `<p>${esc((v.phase as any).reason ?? result.endReason)}</p>
    <div class="scroll"><table class="res"><tr><th>Commander</th><th class="num">Territories</th><th class="num">Bonus</th><th class="num">Legacy</th><th class="num">Points</th>${result.ranked ? '<th class="num">Rank</th>' : ''}</tr>${rows}</table></div><p class="note">${note}</p>
    <div class="row">${host ? '<button class="pri" data-v="again">Rematch</button>' : ''}<button data-v="ranks">See rankings</button><button data-v="lobby">Back to lobby</button><button data-v="stay">Look at the board</button></div>`)
    .then(r => { if (r === 'again') room?.send('rematch'); else if (r === 'ranks') location.hash = 'ranks'; else if (r === 'lobby') void leave(); });
}

/* ------------------------------------------------------------------ input */

const act = (a: object) => room?.send('act', a);

function tapTerr(tid: string) {
  const v = V();
  if (!v) return;
  const ph = setupPh();
  if (ph) {
    ui.sel = tid; ui.tgt = null;
    if (ph.p === you()) {
      const mine = v.t[tid].o === me();
      if (ph.step === 'claim') {
        if (T[tid].type !== 'land') toast('Only land territories can be claimed at the start');
        else if (v.t[tid].dev) toast('That territory is devastated');
        else if (v.t[tid].o !== null) toast('That territory is taken');
        else act({ t: 'claim', tid });
      } else if (ph.step === 'mods') {
        if (!mine) toast('Place MODs on your own territories');
        else { ui.plan.push(tid); board?.fx(tid, 'drop'); if (ui.plan.length >= ph.need) sendPlan(); }
      } else if (mine) {
        const slot = !ui.cmd.land ? 'land' : !ui.cmd.diplomat ? 'diplomat' : !ui.cmd.station ? 'station' : null;
        if (slot) ui.cmd[slot] = tid;
      } else toast('Use your own territories');
    }
    render(); return;
  }
  if (!myTurn()) { ui.sel = tid; ui.tgt = null; render(); return; }
  const tu = v.turn!, mine = v.t[tid].o === me();
  if (tu.step === 'deploy') {
    if (mine) { ui.sel = tid; act({ t: 'place', tid, n: 1 }); } else toast('Deploy on your own territories');
  } else if (tu.step === 'invade') {
    if (mine) { ui.sel = tid; ui.tgt = null; ui.dice = Math.min(3, Math.max(1, units(v, tid) - 1)); }
    else if (ui.sel && canAttack(v, ui.sel, tid)) ui.tgt = tid;
    else { ui.tgt = null; toast(ui.sel ? `Not a legal target from ${T[ui.sel].name}` : 'Pick one of your territories first'); }
  } else if (tu.step === 'fortify') {
    if (ui.sel && ui.sel !== tid && mine && reach(v, ui.sel, me()).includes(tid)) ui.tgt = tid;
    else if (mine) { ui.sel = tid; ui.tgt = null; }
  } else { ui.sel = tid; ui.tgt = null; }
  render();
}

function sendPlan() {
  const items = Object.entries(ui.plan.reduce((m, t) => ({ ...m, [t]: (m[t] ?? 0) + 1 }), {} as Record<string, number>)).map(([tid, n]) => ({ tid, n }));
  ui.plan = [];
  act({ t: 'setupMods', items });
}
/** Helper picks for the setup buttons (the same simple ideas a Soldier bot uses). */
function autoClaim(v: GameView) {
  const p = me(), open = Object.keys(v.t).filter(i => T[i].type === 'land' && v.t[i].o === null && !v.t[i].dev);
  const sc = (i: string) => G[T[i].group].members.filter(m => v.t[m].o === p).length * 3 - G[T[i].group].members.filter(m => v.t[m].o !== null && v.t[m].o !== p).length * 1.5 + T[i].adj.filter(n => v.t[n].o === p).length * 1.5 + Math.random();
  return open.sort((a, b) => sc(b) - sc(a))[0];
}
function frontline(v: GameView) {
  const p = me();
  const th = (i: string) => T[i].adj.reduce((k, n) => k + (v.t[n].o !== null && v.t[n].o !== p && v.t[n].o !== NEUTRAL ? units(v, n) + 2 : v.t[n].o === null && !v.t[n].dev ? 1 : 0), 0);
  return Object.keys(v.t).filter(i => v.t[i].o === p).sort((a, b) => th(b) - units(v, b) * 0.5 - (th(a) - units(v, a) * 0.5));
}

function autoDeploy() {
  const v = V(); if (!v || !v.turn) return;
  const p = me();
  let mine = Object.keys(v.t).filter(i => v.t[i].o === p && T[i].adj.some(n => v.t[n].o !== p && !v.t[n].dev));
  if (!mine.length) mine = Object.keys(v.t).filter(i => v.t[i].o === p);
  const items: { tid: string; n: number }[] = [];
  for (let k = 0; k < v.turn.place; k++) items.push({ tid: mine[k % mine.length], n: 1 });
  act({ t: 'placeMany', items });
}

function onAct(b: HTMLElement) {
  const v = V(); if (!v) return;
  const d = b.dataset;
  if (d.a === 'results') { resultShown = ''; return showResult(); }
  if (d.a === 'closeReport') { ui.report = false; $('#report').hidden = true; return; }
  if (d.a === 'dropAll') { if (ui.sel && v.t[ui.sel].o === me()) act({ t: 'place', tid: ui.sel, n: v.turn!.place }); else toast('Select one of your territories first'); return; }
  if (d.a === 'autoDeploy') return autoDeploy();
  if (d.a === 'autoClaim') { const t = autoClaim(v); if (t) act({ t: 'claim', tid: t }); return; }
  if (d.a === 'planUndo') { ui.plan.pop(); renderPanel(v); return; }
  if (d.a === 'planAll') { const ph = setupPh(); if (ph && ui.sel) { ui.plan = Array(ph.need).fill(ui.sel); sendPlan(); } return; }
  if (d.a === 'autoMods') { const ph = setupPh(), f = frontline(v); if (ph && f.length) { ui.plan = Array.from({ length: ph.need }, (_, k) => f[k % Math.min(2, f.length)]); sendPlan(); } return; }
  if (d.a === 'autoCmds') { const f = frontline(v); const safe = f.slice().reverse(); ui.cmd = { land: f[0], diplomat: safe[0], station: safe.find(i => i !== safe[0]) ?? safe[0] }; renderPanel(v); return; }
  if (d.a === 'sendCmds') { const c = ui.cmd; if (c.land && c.diplomat && c.station) act({ t: 'setupCmds', land: c.land, diplomat: c.diplomat, station: c.station }); return; }
  if (d.cmdslot) { ui.cmd[d.cmdslot as 'land'] = null; renderPanel(v); return; }
  if (d.a === 'station') { if (ui.sel) act({ t: 'build', tid: ui.sel }); else toast('Select a land territory you hold'); return; }
  if (d.a === 'goInvade') { act({ t: 'step', to: 'invade' }); ui.tgt = null; return; }
  if (d.a === 'goFort') { act({ t: 'step', to: 'fortify' }); ui.tgt = null; return; }
  if (d.a === 'endTurn') { act({ t: 'end' }); ui.sel = null; ui.tgt = null; return; }
  if (d.a === 'engage') { if (ui.sel && ui.tgt) act({ t: 'attack', from: ui.sel, to: ui.tgt, dice: ui.dice, d8: ui.d8 }); return; }
  if (d.a === 'lockBid') { act({ t: 'bid', n: ui.bid }); return; }
  if (d.bid) { ui.bid = Math.max(0, Math.min(v.players[me()]?.energy ?? 0, ui.bid + +d.bid)); renderOverlay(v); return; }
  if (d.slot) { act({ t: 'pick', slot: +d.slot }); return; }
  if (d.react) { act({ t: 'react', uid: d.react === 'none' ? null : +d.react }); return; }
  if (d.move) { act({ t: 'move', n: +d.move }); ui.sel = v.you?.move?.to ?? ui.sel; ui.tgt = null; return; }
  if (d.hire) {
    let tid = ui.sel;
    if (!tid || v.t[tid].o !== me()) tid = Object.keys(v.t).filter(i => v.t[i].o === me()).sort((a, c) => units(v, c) - units(v, a))[0];
    act({ t: 'hire', cmd: d.hire, tid }); return;
  }
  if (d.buy) { act({ t: 'buy', deck: d.buy }); return; }
  if (d.play) { act({ t: 'play', uid: +d.play, tid: ui.sel }); return; }
  if (d.dice) { ui.dice = +d.dice; renderPanel(v); return; }
  if (d.fort) { if (ui.sel && ui.tgt) act({ t: 'fortify', from: ui.sel, to: ui.tgt, n: +d.fort }); ui.sel = ui.tgt; ui.tgt = null; return; }
}

export function initTable() {
  bridge.onChange(() => { if (TI && TI.status === 'waiting') renderWaiting(); });
  for (const id of ['#act', '#ovl', '#report']) $(id).addEventListener('click', e => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('button');
    if (b && !(b as HTMLButtonElement).disabled) onAct(b);
    else if (id === '#report' && e.target === $('#report').firstElementChild?.parentElement) { ui.report = false; $('#report').hidden = true; }
  });
  $('#act').addEventListener('change', e => { const t = e.target as HTMLInputElement; if (t.id === 'holdD8') { ui.d8 = !t.checked; const v = V(); if (v) renderPanel(v); } });
  $('#zoomUi').addEventListener('click', e => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-z]'); if (!b || !board) return;
    const z = b.dataset.z;
    if (z === 'in') board.setZoom(board.zoom * 1.25);
    else if (z === 'out') board.setZoom(board.zoom / 1.25);
    else if (z === 'fit') board.fitAll();
    else if (z === 'names') { board.setNames(!board.names); b.textContent = board.names ? 'HIDE NAMES' : 'SHOW NAMES'; }
    else board.pan(z === 'left' ? 120 : z === 'right' ? -120 : 0, z === 'up' ? 120 : z === 'down' ? -120 : 0);
  });
  $('#keyBtn').addEventListener('click', () => { ui.keyOpen = !ui.keyOpen; renderKey(); });
  $('#reportBtn').addEventListener('click', () => { const v = V(); if (!v) return; ui.report = !ui.report; if (ui.report) renderReport(v); else $('#report').hidden = true; });
  $('#chatBtn').addEventListener('click', () => document.body.classList.toggle('talk'));
  $('#talkClose').addEventListener('click', () => document.body.classList.remove('talk'));
  const avClick = async (cam: boolean) => {
    if (!TI || !voice.room || voice.key !== `table:${TI.roomId}`) { await joinVoice(true); return; }
    if (cam) { const want = !voice.camOn; await voice.setCamera(want); if (want && !voice.camOn) toast('Camera is off. If it should be on, allow camera access for this site in your browser.'); }
    else await voice.setMic(!voice.micOn);
    renderMedia();
  };
  $('#micBtn').addEventListener('click', () => void avClick(false));
  $('#camBtn').addEventListener('click', () => void avClick(true));
  $('#rulesBtn').addEventListener('click', () => {
    const r = V()?.rules ?? TI?.settings;
    if (r) void ask('Rules at this table', `<ul>${rulesSummary(r, TI?.seats.length ?? 4).map(x => `<li>${esc(x)}</li>`).join('')}</ul><div class="row"><button class="pri" data-v="x">Close</button></div>`);
  });
  $('#gsay').addEventListener('submit', e => { e.preventDefault(); const i = $<HTMLInputElement>('#gmsg'); if (i.value.trim()) room?.send('chat', { text: i.value }); i.value = ''; });
  $('#gemo').addEventListener('click', e => { const b = e.target as HTMLElement; if (b.tagName === 'BUTTON') room?.send('chat', { text: b.textContent }); });
  $('#talkTabs').addEventListener('click', e => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-t]'); if (!b) return;
    $$('#talkTabs button').forEach(x => x.classList.toggle('on', x === b));
    $('#chatPane').hidden = b.dataset.t !== 'chat'; $('#logPane').hidden = b.dataset.t !== 'log';
  });
  $('#leaveBtn').addEventListener('click', async () => {
    if (TI?.status === 'playing' && (await ask('Leave the war?', '<p>A Recruit bot takes over your armies. In a ranked war this counts as your result.</p><div class="row"><button class="pri" data-v="go">Leave</button><button data-v="x">Stay</button></div>')) !== 'go') return;
    void leave();
  });
  $<HTMLSelectElement>('#wLvl').innerHTML = ([1, 2, 3, 4] as BotLevel[]).map(l => `<option value="${l}" ${l === 2 ? 'selected' : ''}>${BOT_LEVELS[l]}</option>`).join('');
  $('#wLeave').addEventListener('click', () => void leave());
  $('#wStart').addEventListener('click', () => room?.send('start'));
  $('#wBot').addEventListener('click', () => room?.send('addBot', { level: +$<HTMLSelectElement>('#wLvl').value }));
  $('#wSeats').addEventListener('click', e => { const b = (e.target as HTMLElement).closest<HTMLElement>('[data-rm]'); if (b) room?.send('removeSeat', { seat: +b.dataset.rm! }); });
  document.addEventListener('keydown', e => {
    if (!$('#play').classList.contains('on') || (e.target as HTMLElement).tagName === 'INPUT') return;
    if (e.key === 'Escape') { document.body.classList.remove('talk'); ui.report = false; $('#report').hidden = true; }
    if (!board) return;
    if (e.key === '+' || e.key === '=') board.setZoom(board.zoom * 1.25);
    if (e.key === '-') board.setZoom(board.zoom / 1.25);
  });
  voice.onChange(renderMedia);
  void initials; void app; void TILT;
  renderEmpty();
}

onLooksChange(() => { const v = V(); if (v && board) renderBoard(v); });
