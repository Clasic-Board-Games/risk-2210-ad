import { CMD_NAME, T, type Cmd, type GameView } from '@orbitfall/rules';
import { EARTH_NAMES, EARTH_SVG, GEO, MOON_NAMES, MOON_SVG } from './geo.js';

/*
 * The war table: one CSS 3D plane tilted back, with the Earth board and the Moon board lying on it side by side.
 * Territory names are printed flat (drawn at 2x so they stay sharp). Armies stand up as billboards.
 * Drag to pan, wheel or pinch to zoom. Clicks land on the territory shapes or on the pieces.
 */

export const TILT = 28;
const GAP = 26;
const W = GEO.W, H = GEO.H, MW = GEO.MW, MH = GEO.MH;
const MX = W * 0.6 - MW / 2, MY = H + GAP;
const PH = H + GAP + MH;

export const ICON: Record<Cmd, string> = {
  land: 'M12 2l3 4h-6zM7 7h10v5l-2 2h-6l-2-2zM9 15h6l1 7h-8z',
  naval: 'M12 2v12M6 9h12M5 14c2 5 12 5 14 0zM12 14v8',
  space: 'M12 2c4 3 5 8 3 13h-6c-2-5-1-10 3-13zM9 15l-3 5h4M15 15l3 5h-4M12 8a1.5 1.5 0 1 0 .01 0z',
  nuclear: 'M12 12m-2 0a2 2 0 1 0 4 0a2 2 0 1 0-4 0M12 4a8 8 0 0 1 7 4l-5 3M5 8a8 8 0 0 1 7-4M5 8l5 3M12 20a8 8 0 0 1-7-4l5-3M19 16a8 8 0 0 1-7 4M19 16l-5-3',
  diplomat: 'M12 3a3 3 0 1 0 .01 0zM6 21v-5a6 6 0 0 1 12 0v5zM9 10l3 3 3-3',
};

export const mech = (col: string, style = '') => `<svg viewBox="0 0 40 46" aria-hidden="true" style="${style}"><path d="M12 29l-3 15h7l3-12zM28 29l3 15h-7l-3-12z" fill="#0d1526" stroke="${col}" stroke-width="1.6"/><path d="M3 13h7v13H4zM30 13h7l-1 13h-6z" fill="${col}" stroke="#05080f" stroke-width="1.2"/><path d="M10 12h20l3 15-6 5H13l-6-5z" fill="${col}" stroke="#05080f" stroke-width="1.4"/><path d="M14 2h12l2 9H12z" fill="#0d1526" stroke="${col}" stroke-width="1.6"/><rect x="15" y="5.5" width="10" height="2.6" rx="1.3" fill="#bff3ff"/><circle cx="20" cy="20" r="3.4" fill="#05080f"/><circle cx="20" cy="20" r="1.8" fill="#bff3ff"/></svg>`;
/** A unit in its Locker look (Orbitfall units: Hover Tanks, Neon Fleet); the owner's colour stays on the body. */
export const unitSvg = (kind: string | null | undefined, col: string, style = '', acc = '#bff3ff') => {
  if (kind === 'tank') return `<svg viewBox="0 0 40 46" aria-hidden="true" style="${style}"><ellipse cx="20" cy="40" rx="16" ry="4" fill="${acc}" opacity=".45"/><path d="M4 30h32l-4 7H8z" fill="#0d1526" stroke="${col}" stroke-width="1.6"/><path d="M6 22h28l2 8H4z" fill="${col}" stroke="#05080f" stroke-width="1.4"/><path d="M13 14h14l3 8H10z" fill="${col}" stroke="#05080f" stroke-width="1.3"/><rect x="27" y="15.5" width="12" height="3" rx="1.5" fill="#0d1526" stroke="${col}" stroke-width="1"/><rect x="15" y="16.5" width="9" height="2.4" rx="1.2" fill="${acc}"/></svg>`;
  if (kind === 'ship') return `<svg viewBox="0 0 40 46" aria-hidden="true" style="${style}"><path d="M20 3l7 16 9 14-9 4H13l-9-4 9-14z" fill="${col}" stroke="#05080f" stroke-width="1.4"/><path d="M20 9l3 10h-6z" fill="${acc}"/><path d="M13 37l2 6h10l2-6" fill="#0d1526" stroke="${col}" stroke-width="1.4"/><circle cx="20" cy="41" r="2" fill="${acc}"/><path d="M4 33l-2 8 7-4M36 33l2 8-7-4" fill="${col}" stroke="#05080f" stroke-width="1"/></svg>`;
  return mech(col, style);
};
export const icon = (d: string, size = 16, col = 'currentColor', sw = 2) => `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="${col}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;

export interface Look {
  sel: string | null;
  tgt: string | null;
  /** Territories to outline as legal choices. */
  legal: Set<string>;
  colorOf: (o: number | null) => string | null;
  /** The owner's Orbitfall unit look from the launcher Locker: [kind, accent], or null for the normal mech. */
  unitOf?: (o: number | null) => [string, string] | null;
  ownerName: (o: number | null) => string;
}

export class Board {
  zoom = 1;
  px = 0;
  py = 0;
  names = true;
  private root: HTMLElement;
  private view: HTMLElement;
  private plane: HTMLElement;
  private namesEl: HTMLElement[] = [];
  private ov = new Map<string, SVGElement>();
  private pieces = new Map<string, { el: HTMLElement; key: string }>();
  private fit = 1;
  private ptrs = new Map<number, { x: number; y: number }>();
  private drag: { x: number; y: number; px: number; py: number; moved: boolean } | null = null;
  private pinch: { d: number; z: number } | null = null;
  private lastDrag = 0;
  onTap: (tid: string) => void = () => {};
  onView: () => void = () => {};

  constructor(host: HTMLElement) {
    host.innerHTML = `<div class="b3"><div class="b3view"><div class="b3plane" style="width:${W}px;height:${PH}px;margin:${-PH / 2}px 0 0 ${-W / 2}px;transform:rotateX(${TILT}deg)">
      <div class="b3table"></div>
      <div class="b3earth">${EARTH_SVG}<div class="names">${EARTH_NAMES}</div></div>
      <div class="b3moon" style="left:${MX}px;top:${MY}px;width:${MW}px;height:${MH}px"><div class="b3moonframe"></div>${MOON_SVG}<div class="names">${MOON_NAMES}</div></div>
      <div class="b3pieces"></div>
    </div></div></div>`;
    this.root = host.firstElementChild as HTMLElement;
    this.view = this.root.firstElementChild as HTMLElement;
    this.plane = this.view.firstElementChild as HTMLElement;
    this.namesEl = [...this.plane.querySelectorAll<HTMLElement>('.names')];
    this.plane.querySelectorAll<SVGElement>('[data-t]').forEach(p => this.ov.set(p.getAttribute('data-t')!, p));
    const layer = this.plane.querySelector('.b3pieces') as HTMLElement;
    for (const id of Object.keys(T)) {
      const t = T[id], moon = t.type === 'moon';
      const el = document.createElement('div');
      el.className = 'pc';
      el.style.left = `${(moon ? MX : 0) + t.cx}px`;
      el.style.top = `${(moon ? MY : 0) + t.cy}px`;
      layer.appendChild(el);
      this.pieces.set(id, { el, key: '' });
    }
    this.plane.addEventListener('click', e => {
      if (Date.now() - this.lastDrag < 300) return;
      const hit = (e.target as Element).closest('[data-t]');
      if (hit) this.onTap(hit.getAttribute('data-t')!);
    });
    const r = this.root;
    r.addEventListener('pointerdown', e => this.down(e));
    r.addEventListener('pointermove', e => this.move(e));
    for (const ev of ['pointerup', 'pointercancel', 'pointerleave'] as const) r.addEventListener(ev, e => this.up(e));
    r.addEventListener('wheel', e => { e.preventDefault(); this.setZoom(this.zoom * (e.deltaY > 0 ? 0.9 : 1.1)); }, { passive: false });
    new ResizeObserver(() => this.resize()).observe(host);
    this.resize();
  }

  private resize() {
    const w = this.root.clientWidth, h = this.root.clientHeight;
    if (!w || !h) return;
    // Fit the tilted table: its depth shrinks to about cos(tilt) on screen.
    this.fit = Math.min(w / (W + 70), h / (PH * Math.cos((TILT * Math.PI) / 180) + 90));
    this.apply();
  }

  private apply(animate = true) {
    const s = this.fit * this.zoom;
    this.view.style.transition = animate && !this.drag && !this.pinch ? 'transform .25s ease-out' : 'none';
    this.view.style.transform = `translate(${this.px}px,${this.py}px) scale(${s})`;
    this.onView();
  }

  setZoom(z: number) {
    z = Math.max(0.8, Math.min(4, Math.round(z * 100) / 100));
    const f = z / this.zoom, lim = 900 * z;
    this.zoom = z;
    this.px = Math.max(-lim, Math.min(lim, this.px * f));
    this.py = Math.max(-lim, Math.min(lim, this.py * f));
    this.apply();
  }
  pan(dx: number, dy: number) { const lim = 700 * this.zoom; this.px = Math.max(-lim, Math.min(lim, this.px + dx)); this.py = Math.max(-lim, Math.min(lim, this.py + dy)); this.apply(); }
  fitAll() { this.zoom = 1; this.px = 0; this.py = 0; this.apply(); }
  setNames(on: boolean) { this.names = on; this.namesEl.forEach(n => (n.style.opacity = on ? '1' : '0')); }

  private down(e: PointerEvent) {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    this.ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (this.ptrs.size === 2) { const [a, b] = [...this.ptrs.values()]; this.pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), z: this.zoom }; this.drag = null; }
    else this.drag = { x: e.clientX, y: e.clientY, px: this.px, py: this.py, moved: false };
  }
  private move(e: PointerEvent) {
    if (!this.ptrs.has(e.pointerId)) return;
    this.ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (this.pinch && this.ptrs.size === 2) { const [a, b] = [...this.ptrs.values()]; this.setZoom(this.pinch.z * Math.hypot(a.x - b.x, a.y - b.y) / (this.pinch.d || 1)); this.lastDrag = Date.now(); return; }
    const d = this.drag;
    if (!d) return;
    const dx = e.clientX - d.x, dy = e.clientY - d.y;
    // A tap that wobbles a little is still a tap.
    if (!d.moved && Math.abs(dx) + Math.abs(dy) < 8) return;
    d.moved = true; this.lastDrag = Date.now();
    this.root.classList.add('grabbing');
    const lim = 700 * this.zoom;
    this.px = Math.max(-lim, Math.min(lim, d.px + dx)); this.py = Math.max(-lim, Math.min(lim, d.py + dy));
    this.apply(false);
  }
  private up(e: PointerEvent) {
    this.ptrs.delete(e.pointerId);
    if (this.ptrs.size < 2) this.pinch = null;
    if (this.drag?.moved) this.lastDrag = Date.now();
    this.drag = null;
    this.root.classList.remove('grabbing');
  }

  /** Paint ownership, selection and pieces from the latest view. Only changed pieces are rebuilt. */
  render(v: GameView, look: Look) {
    for (const [id, path] of this.ov) {
      const x = v.t[id], c = look.colorOf(x.o), ty = T[id].type;
      let fill = c ? c + (ty === 'water' ? '77' : ty === 'moon' ? '80' : '6b') : 'transparent', stroke = c ?? 'transparent', sw = c ? 1.3 : 0;
      if (x.dev) { fill = 'url(#ofDev)'; stroke = '#ff6a3d'; sw = 1.4; }
      if (look.legal.has(id)) { stroke = '#ffffff'; sw = 2.4; }
      if (id === look.sel) { stroke = '#ffffff'; sw = 3.2; }
      if (id === look.tgt) { stroke = '#ffb547'; sw = 3.4; }
      path.setAttribute('fill', fill); path.setAttribute('stroke', stroke); path.setAttribute('stroke-width', String(sw));
      path.classList.toggle('legal', look.legal.has(id));
    }
    for (const [id, pc] of this.pieces) {
      const x = v.t[id], c = look.colorOf(x.o) ?? '#56627a', u = x.m + x.c.length;
      const sel = id === look.sel ? 's' : id === look.tgt ? 't' : '';
      const ul = look.unitOf?.(x.o) ?? null;
      const key = [x.o, x.m, x.c.join(','), x.st, x.dev, sel, c, ul?.join('/')].join('|');
      if (key === pc.key) continue;
      pc.key = key;
      const label = `${T[id].name}${x.o !== null ? `, ${look.ownerName(x.o)}, ${u} units` : ', empty'}${x.dev ? ', devastated' : ''}${x.st ? ', space station' : ''}${x.c.length ? `, Commanders: ${x.c.map(k => CMD_NAME[k]).join(', ')}` : ''}`;
      const big = u >= 10;
      let h = '';
      if (x.st) h += `<div class="ring" style="--c:${c}"></div><div class="beam" style="--c:${c};transform:rotateX(-${TILT}deg) translateY(-100%)"></div>`;
      if (sel) h += `<div class="halo ${sel}"></div>`;
      if (x.o !== null && u > 0) {
        h += `<div class="stand" style="transform:rotateX(-${TILT}deg) scale(.72) translate(-50%,-100%)">`;
        if (x.c.length) h += `<div class="cmrow">${x.c.map(k => `<span style="--c:${c}" title="${CMD_NAME[k]}">${icon(ICON[k], 11, c, 2.4)}</span>`).join('')}</div>`;
        h += unitSvg(ul?.[0], c, `width:${big ? 30 : 25}px;height:${Math.round((big ? 30 : 25) * 1.15)}px;filter:drop-shadow(0 0 6px ${c})`, ul?.[1]);
        h += `<div class="badge" style="--c:${c}">${u}</div></div>`;
      }
      h += `<button class="hit" data-t="${id}" aria-label="${label}"></button>`;
      pc.el.innerHTML = h;
    }
  }

  /** A short effect on a territory: a blast, a drop of reinforcements, a station rising, energy, a shield. */
  fx(tid: string, kind: 'blast' | 'drop' | 'station' | 'energy' | 'shield') {
    const pc = this.pieces.get(tid);
    if (!pc) return;
    const el = document.createElement('div');
    el.className = `fx fx-${kind}`;
    pc.el.appendChild(el);
    setTimeout(() => el.remove(), 2300);
  }

  /** Centre the view on a territory (used when a battle or card targets somewhere off screen). */
  focus(tid: string) {
    if (this.zoom <= 1.05) return;
    const t = T[tid], moon = t.type === 'moon';
    const x = (moon ? MX : 0) + t.cx - W / 2, y = ((moon ? MY : 0) + t.cy - PH / 2) * Math.cos((TILT * Math.PI) / 180);
    const s = this.fit * this.zoom;
    this.px = -x * s; this.py = -y * s;
    this.apply();
  }
}
