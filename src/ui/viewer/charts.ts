import { DrivePhase, lacCountAt, packetAliveAt, packetPhaseAt, ShipStatus, shipStatusAt, type Replay } from '../../core/replay';
import { fmtCount } from '../../core/units';
import { clear, h } from '../dom';
import { fmtClock } from '../format';
import type { Store } from '../store';
import { phaseAt } from './hud-model';
import type { PhaseMark, ViewerState } from './model';

export type ChartId = 'missiles' | 'ships' | 'lacs';
export interface ChartSeries {
  id: ChartId;
  title: string;
  /** One line per side, in the replay's side order. */
  values: Array<{ side: string; at: number[] }>;
  max: number;
}
export interface ChartData { times: number[]; series: ChartSeries[] }

const SAMPLES = 360;
const TITLE: Record<ChartId, string> = { missiles: 'Missiles in space', ships: 'Ships lost', lacs: 'LACs lost or captured' };

/** Sampled at even steps plus both sides of every launch, arrival and loss, so no peak or drop falls between two samples. */
export function chartData(r: Replay): ChartData {
  const ts = new Set<number>();
  const edge = (t: number) => { if (t > 0 && t <= r.duration_s) { ts.add(Math.max(0, t - 1e-3)); ts.add(t); } };
  for (let i = 0; i <= SAMPLES; i++) ts.add((r.duration_s * i) / SAMPLES);
  for (const p of r.packets) { edge(p.tLaunch); edge(p.tArrive); }
  for (const s of r.ships) for (const st of s.status) if (st.status === ShipStatus.Destroyed) edge(st.t);
  for (const u of r.units) if (u.kind === 'lac') for (const step of u.lacCount) edge(step.t);
  const times = [...ts].sort((a, b) => a - b);
  const count: Record<ChartId, (side: string, t: number) => number> = {
    missiles: (side, t) => r.packets.reduce((n, p) => {
      if (p.side !== side || packetPhaseAt(p, t) === DrivePhase.Gone) return n;
      const alive = packetAliveAt(p, t);
      return n + alive.attack + alive.ew;
    }, 0),
    ships: (side, t) => r.ships.reduce((n, s) => (s.side === side && shipStatusAt(r, s, t) === ShipStatus.Destroyed ? n + 1 : n), 0),
    lacs: (side, t) => r.units.reduce((n, u) => (u.kind === 'lac' && u.side === side ? n + (u.lacCount[0]?.count ?? 0) - lacCountAt(u, Math.max(t, u.lacCount[0]?.t ?? 0)) : n), 0),
  };
  const series = (Object.keys(count) as ChartId[]).map((id): ChartSeries => {
    const values = r.sides.map((s) => ({ side: s.id, at: times.map((t) => count[id](s.id, t)) }));
    return { id, title: TITLE[id], values, max: values.reduce((m, v) => v.at.reduce((a, b) => Math.max(a, b), m), 0) };
  });
  return { times, series: series.filter((s) => s.max > 0 || s.id === 'missiles') };
}

/** Index of the last sample at or before t. */
export function sampleAt(times: number[], t: number): number {
  let lo = 0;
  let hi = times.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (times[mid] <= t) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

const SVG_NS = 'http://www.w3.org/2000/svg';
const HALF = 50;
function svgEl(tag: string, attrs: Record<string, string | number>): SVGElement {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  return el;
}

/**
 * Battle charts: my side grows upward from the centre line and the enemy downward on the same scale, so the two compare
 * without relying on colour. Hover reads a moment, a click or drag moves the replay there.
 */
export class ChartsPanel {
  readonly el = h('div', { class: 'charts' });
  private data: ChartData | null = null;
  private heads: HTMLElement[] = [];
  private cross: HTMLElement[] = [];
  private readouts: Array<{ s: ChartSeries; cells: Array<{ side: string; el: HTMLElement }> }> = [];
  private readonly when = h('p', { class: 'charts-when' });
  private hover: number | null = null;
  private only: string | null | undefined;
  private t = 0;

  constructor(private readonly replay: Replay, private readonly marks: PhaseMark[], private readonly store: Store<ViewerState>) {}

  private build(only: string | null): void {
    const data = (this.data ??= chartData(this.replay));
    this.only = only;
    this.heads = [];
    this.cross = [];
    this.readouts = [];
    clear(this.el);
    this.el.append(h('p', { class: 'help' }, 'Point at a moment to read it. Click or drag to take the replay there.'), this.when);
    for (const s of data.series) this.el.append(this.chart(s, data.times, only));
    this.el.append(this.table(data, only));
  }

  private sides(only: string | null) {
    return this.replay.sides.map((side, i) => ({ ...side, up: i === 0 })).filter((side) => only === null || side.id === only);
  }

  private chart(s: ChartSeries, times: number[], only: string | null): HTMLElement {
    const dur = this.replay.duration_s;
    const max = Math.max(1, s.max);
    const svg = svgEl('svg', { viewBox: `0 0 1000 ${HALF * 2}`, preserveAspectRatio: 'none', 'aria-hidden': 'true' });
    for (const m of this.marks) if (m.t > 0) svg.append(svgEl('line', { class: 'mark', x1: (m.t / dur) * 1000, x2: (m.t / dur) * 1000, y1: 0, y2: HALF * 2 }));
    const cells: Array<{ side: string; el: HTMLElement }> = [];
    for (const side of this.sides(only)) {
      const v = s.values.find((x) => x.side === side.id)!.at;
      const y = (n: number) => HALF + (side.up ? -1 : 1) * (n / max) * (HALF - 3);
      // Counts hold until the next sample, so the line steps.
      const line = v.map((n, i) => `${i ? 'H' : 'M'}${((times[i] / dur) * 1000).toFixed(2)}${i ? 'V' : ' '}${y(n).toFixed(2)}`).join('');
      const cls = side.up ? 'up' : 'down';
      svg.append(svgEl('path', { class: `area ${cls}`, d: `${line}V${HALF}H0Z` }), svgEl('path', { class: `line ${cls}`, d: line }));
      cells.push({ side: side.id, el: h('b', null) });
    }
    svg.append(svgEl('line', { class: 'axis', x1: 0, x2: 1000, y1: HALF, y2: HALF }));
    const head = h('i', { class: 'chart-head' });
    const cross = h('i', { class: 'chart-cross', hidden: true });
    this.heads.push(head);
    this.cross.push(cross);
    this.readouts.push({ s, cells });
    const plot = h('div', { class: 'chart-plot' }, h('span', { class: 'chart-max' }, fmtCount(max)), head, cross);
    plot.prepend(svg);
    const timeAt = (e: PointerEvent) => {
      const box = plot.getBoundingClientRect();
      return Math.min(1, Math.max(0, (e.clientX - box.left) / Math.max(1, box.width))) * dur;
    };
    plot.addEventListener('pointerdown', (e) => { plot.setPointerCapture(e.pointerId); this.store.set({ t: timeAt(e) }); });
    plot.addEventListener('pointermove', (e) => {
      const t = timeAt(e);
      this.point(t);
      if (plot.hasPointerCapture(e.pointerId)) this.store.set({ t });
    });
    plot.addEventListener('pointerleave', () => this.point(null));
    return h('figure', { class: 'chart', 'data-chart': s.id },
      h('figcaption', null, h('span', { class: 'chart-title' }, s.title), h('span', { class: 'chart-now' }, cells.map((c) => {
        const side = this.replay.sides.find((x) => x.id === c.side)!;
        const up = side.id === this.replay.sides[0].id;
        return h('span', null, h('i', { class: up ? 'up' : 'down', 'aria-hidden': 'true' }), `${side.name} `, c.el);
      }))), plot);
  }

  /** The same numbers without a pointer: the state at the start of each phase and at the end. */
  private table(data: ChartData, only: string | null): HTMLElement {
    const sides = this.sides(only);
    const rows = [...this.marks.map((m) => ({ label: m.label, t: m.t })), { label: 'End', t: this.replay.duration_s }];
    return h('details', { class: 'class-details' }, h('summary', null, 'As a table'),
      h('div', { class: 'chart-table' }, h('table', null,
        h('thead', null,
          h('tr', null, h('th', { rowspan: '2' }, 'At the start of'), data.series.map((s) => h('th', { colspan: String(sides.length) }, s.title))),
          h('tr', null, data.series.map(() => sides.map((x) => h('th', null, x.name))))),
        h('tbody', null, rows.map((r) => {
          const i = sampleAt(data.times, r.t);
          return h('tr', null, h('th', null, r.label, h('span', { class: 'num' }, ` ${fmtClock(r.t)}`)),
            data.series.map((s) => sides.map((x) => h('td', null, fmtCount(s.values.find((v) => v.side === x.id)!.at[i])))));
        })))));
  }

  private point(t: number | null): void {
    this.hover = t;
    for (const c of this.cross) {
      c.hidden = t === null;
      if (t !== null) c.style.left = `${(t / this.replay.duration_s) * 100}%`;
    }
    this.readout();
  }

  private readout(): void {
    if (!this.data) return;
    const t = this.hover ?? this.t;
    const i = sampleAt(this.data.times, t);
    const when = `${fmtClock(t)} · ${phaseAt(this.marks, t)?.label ?? ''}`;
    if (this.when.textContent !== when) this.when.textContent = when;
    for (const { s, cells } of this.readouts) {
      for (const c of cells) {
        const text = fmtCount(s.values.find((v) => v.side === c.side)!.at[i]);
        if (c.el.textContent !== text) c.el.textContent = text;
      }
    }
  }

  /** `only` keeps a commander's picture to that side's own numbers. Built on first showing. */
  render(t: number, only: string | null): void {
    if (this.only !== only) this.build(only);
    this.t = t;
    const left = `${(t / this.replay.duration_s) * 100}%`;
    for (const el of this.heads) el.style.left = left;
    this.readout();
  }
}
