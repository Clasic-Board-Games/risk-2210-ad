import { BOT_BLURB, MAX_PLAYERS, MIN_PLAYERS, MODES, ladderFor, rulesSummary, sanitizeTable, type BotLevel, type ModeId, type TableSettings } from '@orbitfall/rules';
import { MODE_ART, joinRoom } from './lobby.js';
import { net } from './net.js';
import { $, esc } from './ui.js';

let S: TableSettings = sanitizeTable({ mode: 'standard', deal: 'book', players: 4, name: '' });
let ranked = true;
let bots: BotLevel | 'mix' = 2;

function render() {
  const M = MODES[S.mode];
  $('#modeCards').innerHTML = (Object.keys(MODES) as ModeId[]).map(k => `<button type="button" class="mode${k === S.mode ? ' on' : ''}" data-mode="${k}" role="radio" aria-checked="${k === S.mode}" style="--mc:${MODE_ART[k]}"><b>${MODES[k].label}</b><small>${esc(MODES[k].blurb)}</small><span class="meta">${MODES[k].minutes} min · ${MODES[k].rankable ? 'can be ranked' : 'casual'}</span></button>`).join('');
  const lad = ladderFor(S, S.players);
  const f: string[] = [];
  const sizes = Array.from({ length: MAX_PLAYERS - MIN_PLAYERS + 1 }, (_, i) => i + MIN_PLAYERS);
  f.push(`<div class="field"><span>Commanders at the table</span><div class="seg" id="sizeSeg">${sizes.map(n => `<button type="button" data-n="${n}" class="${S.players === n ? 'on' : ''}">${n}</button>`).join('')}</div></div>`);
  f.push(`<div class="field"><span>Table type</span><div class="seg">${(['ranked', 'casual'] as const).map(k => `<button type="button" data-rk="${k}" class="${(k === 'ranked') === (ranked && !!lad) ? 'on' : ''}" ${k === 'ranked' && !lad ? 'disabled' : ''}>${k === 'ranked' ? 'Ranked' : 'Casual'}</button>`).join('')}</div></div>`);
  f.push(`<div class="field"><span>Starting the war</span><div class="seg">${(['book', 'quick'] as const).map(k => `<button type="button" data-deal="${k}" class="${S.deal === k ? 'on' : ''}">${k === 'book' ? 'Rulebook setup' : 'Quick deal (casual)'}</button>`).join('')}</div></div>`);
  f.push(`<label class="field"><span>Bots fill empty seats</span><select id="setDiff"><option value="mix" ${bots === 'mix' ? 'selected' : ''}>Mixed squad (one of each)</option>${([1, 2, 3, 4] as BotLevel[]).map(l => `<option value="${l}" ${l === bots ? 'selected' : ''}>${BOT_BLURB[l]}</option>`).join('')}</select></label>`);
  f.push(`<label class="field"><span>Table name</span><input id="setName" maxlength="40" value="${esc(S.name)}" placeholder="${esc(M.label)}"></label>`);
  $('#form').innerHTML = f.join('');
  const isRanked = ranked && !!lad;
  $('#sumStatus').innerHTML = isRanked
    ? `<span class="tag rk">Ranked · ${lad === 'duel' ? 'Duel' : 'Free-for-all'} ladder</span>`
    : `<span class="tag">Casual</span> <span class="note">${!M.rankable ? 'Only The Five Year War can be ranked.' : S.deal === 'quick' ? 'Quick deal tables are casual.' : "Wins count, ratings don't move."}</span>`;
  $('#sumList').innerHTML = rulesSummary(S, S.players).map(x => `<li>${esc(x)}</li>`).join('');
}

export function renderPresets() { render(); }

export function initSetup() {
  $('#modeCards').addEventListener('click', e => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-mode]');
    if (b) { S = sanitizeTable({ ...S, mode: b.dataset.mode }); render(); }
  });
  $('#form').addEventListener('click', e => {
    const t = e.target as HTMLElement;
    const n = t.closest<HTMLElement>('[data-n]');
    const rk = t.closest<HTMLElement>('[data-rk]');
    const dl = t.closest<HTMLElement>('[data-deal]');
    if (dl) S = sanitizeTable({ ...S, deal: dl.dataset.deal });
    else if (n) S = sanitizeTable({ ...S, players: +n.dataset.n! });
    else if (rk) ranked = rk.dataset.rk === 'ranked';
    else return;
    render();
  });
  $('#form').addEventListener('change', e => {
    const t = e.target as HTMLInputElement;
    if (t.id === 'setDiff') bots = t.value === 'mix' ? 'mix' : (+t.value as BotLevel);
  });
  $('#form').addEventListener('input', e => {
    const t = e.target as HTMLInputElement;
    if (t.id === 'setName') S = { ...S, name: t.value.slice(0, 40) };
  });
  $('#create').addEventListener('click', () => {
    const settings = { ...S, name: S.name.trim() || MODES[S.mode].label, ranked: ranked && !!ladderFor(S, S.players) };
    void joinRoom(net.createTable(settings, bots));
  });
  render();
}
