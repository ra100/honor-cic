import { EVIDENCE_TEXT, type EvidenceLabel } from '../../core/evidence';
import type { Frame, Replay } from '../../core/replay';
import type { Canon } from '../../core/worker/protocol';
import type { ScenarioPack } from '../../core/schema';
import type { TechRegistry } from '../../core/tech';
import { directorSpeed, followSubjects, type DirectorShot } from '../../render/director';
import type { PlotInsets, PlotRect } from '../../render/framing';
import { LAYER_TEXT, LAYERS, type ScaleId, type SystemFocus } from '../../render/scales/types';
import { clear, h } from '../dom';
import { fmtClock } from '../format';
import { GLOSSARY, glossaryTips, term, type TermId } from '../glossary';
import { renderNotes, safeNoteUrl } from '../notes';
import { battleHref, whatIfHref, CATALOG_HREF } from '../router';
import { ChartsPanel } from './charts';
import type { Store } from '../store';
import { CAPTION as SHIP_CAPTION } from '../../render/ship/site-b';
import {
  cycleFollow, debrief, ewReadout, followGroups, followLabel, monthYear, phaseAt, phaseSpans, salvoTicks, scaleBar, shotNumbers, speedChip, tallies,
  type Debrief, type FollowGroup,
} from './hud-model';
import { bubbleLeft, occupiedPlotInsets, sliderFraction, type PlotOccupancy } from './layout';
import { absence, DENSITIES, endsIntro, following, followUnitPatch, knownSide, nextPhase, prevPhase, scaleSelection, setFollowing, shipClassId, SPEEDS, viewpoint, viewpointPatch, type PhaseMark, type Speed, type Viewpoint, type ViewerState } from './model';
import { momentHref } from './link';
import { ForcesPanel, InspectorPanel, LogPanel, ShipPanel } from './panels';

export interface HudDeps {
  pack: ScenarioPack;
  tech: TechRegistry;
  replay: Replay; canon: Canon | null;
  store: Store<ViewerState>;
  marks: PhaseMark[];
  shots: DirectorShot[];
  onResetView(): void;
  onFullscreen(): void;
  onLayoutChange(): void;
}

export interface Live { frame: Frame; samplingText: string | null; scaleNote: string; notice: string | null; rate?: number; kmPerPx?: number | null }

export interface Hud {
  root: HTMLElement;
  canvas: HTMLCanvasElement;
  labels: HTMLElement;
  render(s: ViewerState, live: Live): void;
  /** Narrow screens, where panels open as sheets. */
  sheets(): boolean;
  plotInsets(): PlotInsets;
  /** Canvas-relative boxes of HUD pieces floating over the plot, for the label layer to avoid. */
  labelObstacles(): PlotRect[];
  dispose(): void;
}

const SCALES: Array<{ id: ScaleId; label: string }> = [
  { id: 'system', label: 'System' }, { id: 'engagement', label: 'Engagement' }, { id: 'ship', label: 'Ship detail' },
];
const KEYS: Array<[string, string]> = [
  ['Space', 'Play or pause'], ['Left / Right', 'Step 1 s, with Shift 60 s'], ['[ ]', 'Previous or next phase'],
  ['+ / -', 'Faster or slower'], ['1 2 3', 'System, Engagement or Ship detail'], ['D', 'Director camera'],
  ['F', 'Free camera'], ['G', 'Follow on or off'], ['N', 'Follow the next fleet or LAC group, with Shift the previous one'],
  ['P', 'Switch between what happened and what a commander sees'], ['Up / Down', 'In the log, move between entries; Enter jumps to one'], ['/', 'Search the log'], ['M', 'Sound on or off'], ['Esc', 'Close a menu, then clear the selection'],
];
const LAYER_SWATCH: Record<(typeof LAYERS)[number], string> = {
  celestial: '#7ab0ff', truth: '#00ff66', commander: '#ffb300', courses: '#5ae0f3', engagement: '#28ff80', ew: '#e6dcff', protection: '#00d2ff', comms: '#8a2be2', damage: '#c08060',
};
const ICON = {
  play: 'M4 2.5v11l9.5-5.5z', pause: 'M4 3h3v10H4zM9 3h3v10H9z', back: 'M8 3v3L3 8l5 2v3L1 8zM15 3v10L9 8z',
  sound: 'M2 6h3l4-3v10l-4-3H2zM11 6.2a2.6 2.6 0 0 1 0 3.6M12.8 4.2a5.4 5.4 0 0 1 0 7.6',
  link: 'M6.5 9.5l3-3M7 4.5l1.6-1.6a2.8 2.8 0 0 1 4 4L11 8.5M9 11.5l-1.6 1.6a2.8 2.8 0 0 1-4-4L5 7.5',
  full: 'M2 6V2h4M10 2h4v4M14 10v4h-4M6 14H2v-4',
};
const SVG_NS = 'http://www.w3.org/2000/svg';
function icon(d: string, stroke = false): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 16 16');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(SVG_NS, 'path');
  path.setAttribute('d', d);
  if (stroke) {
    path.setAttribute('fill', 'none');
    path.setAttribute('stroke', 'currentColor');
    path.setAttribute('stroke-width', '1.6');
  }
  svg.append(path);
  return svg;
}
const speedText = (s: number): string => (s === 0.25 ? '¼×' : s === 0.5 ? '½×' : `${s}×`);
const ACTIVATES = new Set(['BUTTON', 'A', 'SUMMARY']);
/** Shortcuts yield to typing, to a focused control's own Space or Enter, and to the scrubber's arrows. */
function keyBelongsToTarget(e: KeyboardEvent): boolean {
  const el = e.target as HTMLElement;
  const input = el instanceof HTMLInputElement ? el : null;
  if (el.isContentEditable || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT') return true;
  if (input && !['range', 'checkbox', 'radio', 'button'].includes(input.type)) return true;
  if ((ACTIVATES.has(el.tagName) || input) && (e.key === ' ' || e.key === 'Enter')) return true;
  return input?.type === 'range' && e.key.startsWith('Arrow');
}

function setText(el: HTMLElement, text: string): void {
  if (el.textContent !== text) el.textContent = text;
}
function setAttr(el: Element, k: string, v: string): void {
  if (el.getAttribute(k) !== v) el.setAttribute(k, v);
}
function toggleClass(el: Element, cls: string, on: boolean): void {
  if (el.classList.contains(cls) !== on) el.classList.toggle(cls, on);
}
function shiftSpeed(current: Speed, dir: 1 | -1): number {
  const i = current === 'auto' ? SPEEDS.indexOf(4) : Math.max(0, SPEEDS.findIndex((s) => s >= current));
  return SPEEDS[Math.min(SPEEDS.length - 1, Math.max(0, i + dir))];
}
const fmt = (n: number): string => Math.round(n).toLocaleString('en-US');

/** Site A's CIC overlay (A report §7) with Site B's scale tabs, context tools and ship panel (B report §5). */
export function buildHud(d: HudDeps): Hud {
  const { pack, replay, store } = d;
  const set = store.set;
  const touch = window.matchMedia('(pointer: coarse)').matches;
  const gestures = touch
    ? 'Drag to orbit, pinch to zoom, drag with two fingers to pan. Tap a ship to inspect it.'
    : 'Drag to orbit, scroll to zoom, right-drag to pan. Click a ship to inspect it, double-click to follow it.';
  const narrow = window.matchMedia('(max-width: 860px)');
  const togglePlay = () => {
    const s = store.get();
    if (!s.playing && s.t >= replay.duration_s) set({ t: 0, playing: true });
    else set({ playing: !s.playing });
  };
  const selectScale = (id: ScaleId) => set(scaleSelection(id));
  const canvas = h('canvas', { class: 'plot', tabindex: '0', 'aria-label': `${pack.meta.title}: 3D plot. Drag to orbit, scroll to zoom, right-drag to pan.` });
  const labels = h('div', { class: 'labels', 'aria-hidden': 'true' });
  const notice = h('div', { class: 'notice panel', role: 'status', hidden: true });

  // Top bar: identity and scale tabs | clock | tallies.
  const origin = pack.bodies.find((b) => b.id === pack.meta.frame.origin_body)?.name ?? pack.meta.location;
  const date = monthYear(pack);
  // Where the plot looks and whose picture it shows.
  const theater = h('select', { class: 'place', 'aria-label': 'Location', title: 'Where the plot looks', onchange: () => set({ theater: theater.value, camera: 'free' }) },
    pack.meta.theaters.map((item) => h('option', { value: item.id }, `${origin} · ${item.label}`)));
  const viewSel = h('select', { class: 'place', 'aria-label': 'Viewpoint', title: 'Whose picture you see (P)', onchange: () => set(viewpointPatch(store.get(), viewSel.value as Viewpoint)) },
    h('option', { value: 'actual' }, 'What happened'),
    pack.meta.sides.map((sd) => h('option', { value: `sees:${sd.id}` }, `As ${sd.name} sees it`)),
    pack.meta.sides.map((sd) => h('option', { value: `compare:${sd.id}` }, `With ${sd.name} contacts`)));
  const theaterLine = h('div', { class: 'theater' }, pack.meta.theaters.length > 1 ? theater : h('span', null, `${origin} · ${pack.meta.theaters[0].label}`), viewSel);
  const tabs = SCALES.map((sc, i) => h('button', {
    id: `scale-${sc.id}`, class: 'tab', type: 'button', role: 'tab', 'aria-selected': 'false', title: `${sc.label} (${i + 1})`, onclick: () => selectScale(sc.id),
  }, sc.label));
  const whatIf = pack.whatIf;
  const whatIfLine = whatIf ? h('p', { class: 'whatif-line' }, h('b', null, 'What if'), ` ${whatIf.title} `, h('a', { href: battleHref(pack.meta.id) }, 'Back to canon')) : null;
  const ident = h('div', { class: 'ident' },
    h('p', { class: 'eyebrow' }, h('a', { class: 'cat-link', href: CATALOG_HREF }, 'Catalog'),
      h('span', { class: 'eyebrow-rest' }, ` · CIC tactical plot · ${pack.meta.location}${date ? ` · ${date}` : ''}`)),
    h('h1', null, pack.meta.title), whatIfLine, theaterLine,
    h('nav', { class: 'tabs', role: 'tablist', 'aria-label': 'Scale' }, tabs));
  const clockT = h('div', { class: 'clock-t num' });
  const phaseName = h('span', null);
  const chip = h('span', { class: 'chip' });
  const clock = h('div', { class: 'clock panel', 'aria-label': 'Battle clock' }, clockT, h('div', { class: 'clock-phase' }, phaseName, chip));
  const tally = (k: string, id?: TermId) => {
    const v = h('div', { class: 'v' });
    const split = h('div', { class: 'split' });
    return { el: h('div', { class: 'tally' }, h('div', { class: 'k' }, id ? term(id, k) : k), v, split), v, split };
  };
  const tSpace = tally('Missiles in space');
  const tStopped = tally('Stopped by defenses', 'defenses');
  const tDetonated = tally('Laserheads detonated', 'laserhead');
  const tLost = tally('Ships lost');
  const tallyPanel = h('div', { class: 'tallies panel' }, tSpace.el, tStopped.el, tDetonated.el, tLost.el);
  const top = h('header', { id: 'top', class: 'hud' }, ident, clock, tallyPanel);

  // Panels.
  const forces = new ForcesPanel(pack, replay, store);
  const log = new LogPanel(replay, store);
  const inspector = new InspectorPanel(pack, d.tech, replay, store);
  const side = h('aside', { id: 'side', class: 'hud-panel panel', 'aria-label': 'Inspector and CIC log' }, inspector.el, log.el);
  const shipPanel = new ShipPanel(pack, d.tech, replay, store);

  // Caption (director shot or free camera) and the one-line readout.
  const numbers = shotNumbers(d.shots, d.marks);
  const shotNo = h('div', { class: 'shot-no' });
  const shotName = h('div', { class: 'shot-name' });
  const shotDesc = h('div', { class: 'shot-desc' });
  const resume = h('button', { class: 'ctx resume', type: 'button', onclick: () => set({ camera: 'director', menu: 'none' }) }, 'Resume Director');
  const caption = h('div', { id: 'caption' }, h('div', null, shotNo, shotName, shotDesc), resume);
  const absentText = h('span', null);
  const absentJump = h('button', { class: 'ctx', type: 'button', onclick: () => {
    const s = store.get();
    const unit = replay.units.find((u) => u.id === s.absentUnit);
    const jump = unit && absence(unit, s.t, replay.duration_s).jump;
    if (unit && jump !== null && jump !== undefined) set({ t: jump, selectedShip: unit.shipIdx[0] ?? null, selectedClass: null, ...followUnitPatch(s.scale, unit, true) });
  } });
  const absent = h('div', { id: 'absent', role: 'status', hidden: true }, absentText, absentJump,
    h('button', { class: 'x', type: 'button', 'aria-label': 'Dismiss', onclick: () => set({ absentUnit: null }) }, '×'));
  const readoutText = h('span', null);
  const readoutNote = h('div', { class: 'note' }, SHIP_CAPTION);
  const ewLine = h('div', { class: 'ew' });
  const readout = h('div', { id: 'readout', class: 'num' }, readoutText, ewLine, readoutNote);
  const scaleBarLine = h('i', null);
  const scaleBarText = h('span', null);
  const scaleBarEl = h('div', { id: 'scalebar', class: 'hud', 'aria-hidden': 'true' }, scaleBarLine, scaleBarText);
  let scaleBarWidth = '';

  // Site B context tools per scale.
  const stars = pack.bodies.filter((b) => b.kind === 'star');
  const primary = stars.find((b) => b.id === pack.meta.frame.origin_body) ?? stars[0];
  const secondary = stars.find((b) => b !== primary);
  const hasTerminus = pack.bodies.some((b) => b.kind === 'terminus');
  const presets: Array<{ id: SystemFocus; label: string }> = [
    { id: 'primary', label: primary?.name ?? 'Primary' },
    ...(secondary ? [{ id: 'secondary' as const, label: secondary.name }] : []),
    ...(secondary || hasTerminus ? [{ id: 'binary' as const, label: !secondary ? 'Junction' : hasTerminus ? 'Binary & junction' : 'Binary' }] : []),
    { id: 'outer', label: 'Outer orbits' },
  ];
  const presetButtons = presets.map((p) => ({ ...p, el: h('button', { class: 'ctx', type: 'button', onclick: () => set({ systemFocus: p.id, ...setFollowing('system', false) }) }, p.label) }));
  const followBtn = h('button', { class: 'ctx', type: 'button', title: 'Follow on or off (G)', onclick: () => toggleFollow() }, 'Follow');
  const toggleFollow = () => { const s = store.get(); set(setFollowing(s.scale, s.camera === 'director' || !following(s))); };
  const pickFollow = (id: string | null) => {
    const unit = id === null ? undefined : replay.units.find((u) => u.id === id);
    const scale = store.get().scale;
    set(unit ? followUnitPatch(scale, unit, true) : { ...setFollowing(scale, true), followUnit: null });
  };
  const followSel = h('select', {
    class: 'ctx-select', 'aria-label': 'Follow target', title: 'What the free camera follows (N, Shift+N)',
    onchange: () => pickFollow(followSel.value || null),
  });
  let followSig = '';
  let lastFrame: Frame | null = null;
  const renderFollowOptions = (groups: FollowGroup[]) => {
    const sig = JSON.stringify(groups.map((g) => [g.theater, g.choices.map((c) => [c.id, c.present])]));
    if (sig === followSig) return;
    followSig = sig;
    followSel.replaceChildren(
      h('option', { value: '' }, 'Selected fleet or engagement'),
      ...groups.map((g) => h('optgroup', { label: g.label }, g.choices.map((c) => h('option', { value: c.id, disabled: !c.present }, c.name)))),
    );
  };
  const resetBtn = h('button', { class: 'ctx', type: 'button', onclick: () => d.onResetView() }, 'Reset view');
  const classIds = [...new Set([...replay.ships.map((ship) => ship.classId)])].filter((id) => d.tech.classes[id]);
  const classSel = h('select', { class: 'ctx-select', 'aria-label': 'Ship class', onchange: () => set({ selectedClass: classSel.value || null, fireStartedAt: null }) },
    h('option', { value: '' }, 'Flagship class'),
    classIds.map((id) => h('option', { value: id }, d.tech.classes[id]?.name ?? id)));
  const rollBtn = h('button', { class: 'ctx', type: 'button', onclick: () => set({ shipRoll: !store.get().shipRoll }) }, 'Belly-up roll');
  const podsBtn = h('button', { class: 'ctx', type: 'button', onclick: () => set({ shipPods: !store.get().shipPods }) }, 'Pods');
  const sailsBtn = h('button', { class: 'ctx', type: 'button', onclick: () => set({ shipSails: !store.get().shipSails, fireStartedAt: null }) }, 'Transit sails');
  const fireBtn = h('button', { class: 'ctx', type: 'button', onclick: () => set({ fireStartedAt: performance.now(), shipSails: false }) }, 'Fire / defense demo');
  const contextSystem = h('div', { class: 'ctx-row' }, presetButtons.map((p) => p.el));
  const contextBattle = h('div', { class: 'ctx-row follow-row' }, followBtn, followSel, resetBtn);
  const contextShip = h('div', { class: 'ctx-row' }, classSel, rollBtn, podsBtn, sailsBtn, fireBtn);
  const context = h('div', { id: 'context' }, contextSystem, contextBattle, contextShip);
  // Bottom left, stacked so a longer caption or a second row of tools pushes the rest up instead of overlapping.
  const dock = h('div', { id: 'dock', class: 'hud' }, readout, absent, context, caption);

  // Transport (A report §7.7).
  const play = h('button', { class: 'tb icon', id: 'btnPlay', type: 'button', 'aria-label': 'Play', title: 'Play or pause (Space)', onclick: togglePlay }, icon(ICON.play));
  const back = h('button', { class: 'tb icon wide-only', type: 'button', 'aria-label': 'Back 30 seconds of battle time', onclick: () => set({ t: Math.max(0, store.get().t - 30) }) }, icon(ICON.back));
  const prev = h('button', { class: 'tb icon phone-hide', type: 'button', 'aria-label': 'Previous phase', title: 'Previous phase ([)', onclick: () => set({ t: prevPhase(d.marks, store.get().t) }) }, '‹');
  const next = h('button', { class: 'tb icon phone-hide', type: 'button', 'aria-label': 'Next phase', title: 'Next phase (])', onclick: () => { const t = nextPhase(d.marks, store.get().t); if (t !== null) set({ t }); } }, '›');
  const tclock = h('span', { class: 'tclock' });
  const phasesBar = h('div', { class: 'phases' }, phaseSpans(d.marks, replay.duration_s).map((span) =>
    h('div', { style: `width:${span.width}%` }, h('span', null, span.short))));
  const fill = h('div', { class: 'fill' });
  const ticks = h('div', { class: 'ticks' }, salvoTicks(replay).map((tk) => h('i', { class: tk.cls, style: `left:${tk.left}%` })));
  const head = h('div', { class: 'head' });
  let scrubbing = false;
  const scrubIn = h('input', {
    type: 'range', min: '0', max: String(replay.duration_s), step: '0.1', value: '0', 'aria-label': 'Battle time',
    oninput: () => set({ t: Number(scrubIn.value) }), onpointerdown: () => { scrubbing = true; },
    onpointerup: () => { scrubbing = false; }, onpointercancel: () => { scrubbing = false; }, onchange: () => { scrubbing = false; },
  });
  // The slider covers the phase labels, so what the pointer is over shows in a bubble above it.
  const bubbleName = h('b', null);
  const bubbleTime = h('span', { class: 'num' });
  const bubble = h('div', { class: 'bubble', 'aria-hidden': 'true', hidden: true }, bubbleName, bubbleTime);
  const showBubble = (e: PointerEvent) => {
    const r = scrubIn.getBoundingClientRect();
    const t = sliderFraction(e.clientX - r.left, r.width) * replay.duration_s;
    setText(bubbleName, phaseAt(d.marks, t)?.label ?? '');
    setText(bubbleTime, fmtClock(t));
    bubble.hidden = false;
    bubble.style.left = `${bubbleLeft(e.clientX, bubble.offsetWidth, window.innerWidth) - r.left}px`;
  };
  const hideBubble = () => { bubble.hidden = true; };
  scrubIn.addEventListener('pointerdown', showBubble);
  scrubIn.addEventListener('pointermove', showBubble);
  scrubIn.addEventListener('pointerleave', hideBubble);
  scrubIn.addEventListener('pointercancel', hideBubble);
  scrubIn.addEventListener('pointerup', (e) => { if (e.pointerType !== 'mouse') hideBubble(); });
  const scrub = h('div', { class: 'scrub' }, phasesBar, fill, ticks, head, scrubIn, bubble);
  const speed = h('select', { class: 'tb', 'aria-label': 'Replay speed', onchange: () => set({ speed: speed.value === 'auto' ? 'auto' : Number(speed.value) }) },
    h('option', { value: 'auto' }, 'Auto'), SPEEDS.map((rate) => h('option', { value: String(rate) }, speedText(rate))));
  const menuBtn = (id: Exclude<ViewerState['menu'], 'none'>, label: string, extra = '') => h('button', {
    class: `tb ${extra}`, type: 'button', 'aria-expanded': 'false', 'aria-controls': `menu-${id}`,
    onclick: () => set({ menu: store.get().menu === id ? 'none' : id }),
  }, label);
  const cameraBtn = (id: ViewerState['camera'], label: string, title: string, disabled = false) => h('button', {
    class: 'tb', type: 'button', title, disabled, 'aria-pressed': 'false', onclick: () => set({ camera: id, menu: 'none' }),
  }, label);
  const director = cameraBtn('director', 'Director', 'The camera follows the battle for you (D)', d.shots.length === 0);
  const free = cameraBtn('free', 'Free', 'You move the camera (F)');
  const cameraSwitch = h('div', { class: 'camera-switch', role: 'group', 'aria-label': 'Camera' }, director, free);
  const menuButtons = { shots: menuBtn('shots', 'Shots'), charts: menuBtn('charts', 'Charts', 'phone-hide'), layers: menuBtn('layers', 'Layers'), key: menuBtn('key', 'Key') };
  const fullscreen = h('button', { class: 'tb icon phone-hide', type: 'button', 'aria-label': 'Fullscreen', title: 'Fullscreen', onclick: () => d.onFullscreen() }, icon(ICON.full, true));
  const copyLink = (button: HTMLElement) => {
    const href = momentHref(pack, replay, store.get());
    window.history.replaceState(window.history.state, '', href);
    const say = (text: string) => {
      setText(copied, text);
      button.append(copied);
      copied.hidden = false;
      clearTimeout(copiedTimer);
      copiedTimer = setTimeout(() => { copied.hidden = true; }, 2500);
    };
    const write = navigator.clipboard?.writeText(window.location.href) ?? Promise.reject(new Error('no clipboard'));
    void write.then(() => say('Link copied'), () => say('Copy the link from the address bar'));
  };
  let copiedTimer: ReturnType<typeof setTimeout> | undefined;
  const copied = h('span', { class: 'copied', role: 'status', hidden: true });
  const linkBtn = h('button', { class: 'tb icon phone-hide', type: 'button', 'aria-label': 'Copy link to this moment', title: 'Copy link to this moment', onclick: () => copyLink(linkBtn) }, icon(ICON.link, true));
  const soundBtn = h('button', { class: 'tb icon phone-hide', type: 'button', 'aria-label': 'Sound', 'aria-pressed': 'false', title: 'Sound (M)', onclick: () => set({ sound: !store.get().sound }) }, icon(ICON.sound, true));
  const transport = h('footer', { id: 'transport', class: 'hud' },
    play, back, prev, next, tclock, scrub, speed, cameraSwitch, menuButtons.shots, menuButtons.charts, menuButtons.layers, menuButtons.key, soundBtn, linkBtn, fullscreen);

  // Narrow screens: Forces, Log and the ship's class data open as sheets.
  const sheetBtn = (id: Exclude<ViewerState['drawer'], 'none'>, label: string) => h('button', {
    class: 'tb', type: 'button', 'aria-expanded': 'false', onclick: () => set({ drawer: store.get().drawer === id ? 'none' : id, menu: 'none' }),
  }, label);
  const sheetButtons = { forces: sheetBtn('forces', 'Forces'), log: sheetBtn('log', 'Log'), ship: sheetBtn('ship', 'Class data') };
  const hudToggles = h('div', { id: 'hudToggles', class: 'hud' }, sheetButtons.forces, sheetButtons.log, sheetButtons.ship);

  // Menus (A report §7.8).
  const menu = (id: Exclude<ViewerState['menu'], 'none'>, title: string, ...content: Array<HTMLElement | HTMLElement[] | null>) =>
    h('section', { class: 'menu panel hud-panel', id: `menu-${id}`, 'aria-label': title, hidden: true },
      h('h2', null, h('span', null, title), h('button', { class: 'x', type: 'button', 'aria-label': `Close ${title}`, onclick: () => set({ menu: 'none' }) }, '×')),
      ...content);
  const shotItems = [...d.shots].sort((a, b) => a.t0 - b.t0).map((shot) => {
    const rate = directorSpeed(d.shots, shot.t0 + 0.5);
    const el = h('button', { class: 'mi', type: 'button', onclick: () => set({ t: shot.t0, camera: 'director', menu: 'none', playing: true }) },
      h('span', { class: 'no' }, numbers.get(shot.id)?.no ?? ''),
      h('span', null, h('span', { class: 'nm' }, shot.label), h('span', { class: 'ds' }, `${fmtClock(shot.t0)} · ${rate !== null && rate < 1 ? 'slow motion' : rate !== null ? `×${rate}` : 'auto'}`)));
    return { shot, el };
  });
  const sequences = new Map<string, typeof shotItems>();
  for (const item of shotItems) {
    const seq = numbers.get(item.shot.id)?.sequence ?? '';
    sequences.set(seq, [...(sequences.get(seq) ?? []), item]);
  }
  const shotGroups = [...sequences].map(([seq, items]) => ({
    items,
    el: h('details', { class: 'shots' }, h('summary', null, h('span', null, seq), h('span', { class: 'num' }, `${fmtClock(items[0].shot.t0)} · ${items.length} ${items.length === 1 ? 'shot' : 'shots'}`)), items.map((x) => x.el)),
  }));
  /** Opens the list at the shot running now. */
  const revealShot = (t: number) => {
    const now = [...shotItems].reverse().find((x) => x.shot.t0 <= t + 1e-6) ?? shotItems[0];
    for (const g of shotGroups) g.el.open = g.items.includes(now);
    now?.el.scrollIntoView({ block: 'center' });
  };
  const menuLink = h('button', { class: 'tb', type: 'button', onclick: () => copyLink(menuLink) }, 'Copy link to this moment');
  const shotsMenu = menu('shots', 'Shot list',
    h('p', { class: 'help' }, d.shots.length ? 'The Director plays these in order. Pick one to jump to it.' : 'This pack has no director shots. Use the free camera.'),
    menuLink, h('button', { class: 'tb phone-only', type: 'button', onclick: () => set({ menu: 'charts' }) }, 'Battle charts'), shotGroups.map((g) => g.el));
  const charts = new ChartsPanel(replay, d.marks, store);
  const chartsMenu = menu('charts', 'Battle charts', charts.el);
  // The commander's contacts belong to the Viewpoint choice in the top bar.
  const layerToggles = LAYERS.filter((id) => id !== 'commander').map((id) => {
    const box = h('input', { type: 'checkbox', onchange: () => set({ layers: { ...store.get().layers, [id]: box.checked } }) });
    return { id, box, el: h('label', { class: 'tog' }, h('span', null, h('i', { class: 'sw', style: `background:${LAYER_SWATCH[id]}` }), LAYER_TEXT[id].label, h('small', null, LAYER_TEXT[id].hint)), box) };
  });
  const densityButtons = DENSITIES.map((n) => ({ n, el: h('button', { type: 'button', onclick: () => set({ density: n }) }, `1 : ${n}`) }));
  const reduce = h('input', { type: 'checkbox', onchange: () => set({ reducedMotion: reduce.checked, motionOverride: reduce.checked }) });
  const soundBox = h('input', { type: 'checkbox', onchange: () => set({ sound: soundBox.checked }) });
  const layersMenu = menu('layers', 'Layers',
    layerToggles.map((t) => t.el),
    h('h3', null, 'Missile density'), h('div', { class: 'seg' }, densityButtons.map((b) => b.el)),
    h('p', { class: 'help' }, 'One streak stands for N missiles. Physical counts never change.'),
    h('h3', null, 'Comfort'), h('label', { class: 'tog' }, h('span', null, 'Reduce motion', h('small', null, 'Camera cuts instead of easing')), reduce),
    h('label', { class: 'tog' }, h('span', null, 'Sound', h('small', null, 'Quiet console sounds for launches, hits, losses and signals')), soundBox));
  const notesDlg = h('dialog', { class: 'dialog panel', 'aria-label': 'Notes and sources' });
  notesDlg.append(
    h('h2', null, `${pack.meta.title}: notes and sources`), renderNotes(pack.notes),
    h('h3', null, 'Sources'),
    h('ul', { class: 'sources' }, pack.meta.sources.map((source) => {
      const url = source.url ? safeNoteUrl(source.url) : null;
      return h('li', null, url ? h('a', { href: url, target: '_blank', rel: 'noopener noreferrer' }, source.title) : source.title, ` [${source.kind}]`);
    })),
    h('button', { class: 'tb', type: 'button', onclick: () => notesDlg.close() }, 'Close'));
  const legend = (svg: string, title: string, text: string) => {
    const wrap = h('span', { class: 'glyph', 'aria-hidden': 'true' });
    wrap.innerHTML = svg;
    return h('div', { class: 'legend-row' }, wrap, h('div', null, h('b', null, title), ' ', h('span', null, text)));
  };
  const svg = (body: string) => `<svg viewBox="0 0 18 18">${body}</svg>`;
  const keyMenu = menu('key', 'Key',
    h('h3', null, 'Ships and fleets'),
    legend(svg('<path d="M9 2 16 9 9 16 2 9z" fill="none" stroke="#00ff66" stroke-width="1.6"/>'), 'Allied ship', 'side colour; glyph shape by type'),
    legend(svg('<path d="M9 2 16 9 9 16 2 9z" fill="none" stroke="#ff4d6a" stroke-width="1.6"/>'), 'Hostile ship', 'side colour; glyph shape by type'),
    legend(svg('<g fill="#00ff66">' + [[2.5, 3.5], [9.5, 10.5]].map(([x0, y0]) => [0, 1, 2, 3].flatMap((c) => [0, 1, 2].map((r) => `<circle cx="${x0 + c * 1.7}" cy="${y0 + r * 1.6}" r="0.75"/>`)).join('')).join('') + '</g>'), 'LAC wing', 'every LAC a dot, in squadrons of twelve; a lost LAC flashes and goes out'),
    legend(svg('<ellipse cx="8" cy="10" rx="6.5" ry="3.5" fill="none" stroke="#ff4d6a" stroke-width="1.2"/><path d="M8 10 16 4M16 4l-3.4.4M16 4l-1.4 3" stroke="#00c2ee" stroke-width="1.3" fill="none"/>'), 'Fleet ring and course', 'ring around the formation; cyan arrow shows its velocity'),
    legend(svg('<path d="M2 15 7 10M9 8.2 11.5 6" stroke="#00ff66" stroke-width="1.4" stroke-dasharray="2 1.6" fill="none"/><path d="M8 7 10 9 8 11 6 9z" fill="none" stroke="#ffb300" stroke-width="1.1"/><circle cx="14" cy="4" r="2.6" fill="none" stroke="#00ff66" stroke-width="1.1"/><path d="M14 0.5v1.6M14 5.9v1.6M10.5 4h1.6M15.9 4h1.6" stroke="#00ff66" stroke-width="1"/>'), 'Projected course', 'where a fleet goes if it holds its present velocity and thrust, bent by the stars\' gravity; ticks mark equal times, the amber diamond is turnover, the reticle the estimated arrival, intercept or translation point, the cone one sigma of cross-track uncertainty [S]'),
    legend(svg('<circle cx="9" cy="9" r="6.5" fill="none" stroke="#8199b0" stroke-dasharray="2 2"/><path d="M9 6 12 9 9 12 6 9z" fill="#ff4d6a"/>'), 'Contact', 'perceived picture: ring = position uncertainty, label = age of the data'),
    legend(svg('<path d="M2 6h14M2 12h14" stroke="#00d2ff" stroke-width="1.6"/>'), 'Impeller wedge', 'stress bands above and below the hull'),
    h('h3', null, 'Weapons and effects'),
    legend(svg('<path d="M2 13 13 4" stroke="#7dffb0" stroke-width="1.6"/><path d="M5 16 16 7" stroke="#ff9db0" stroke-width="1.6"/><circle cx="13" cy="4" r="1.6" fill="#fff"/><circle cx="16" cy="7" r="1.6" fill="#fff"/>'), 'Missiles', 'streaks from the firing ships in their side\'s colour; bright head = drive burning, faint = coasting'),
    legend(svg('<path d="M2 3 9 9M16 3 9 9M2 15 9 9M16 15 9 9" stroke="#c3ffe1" stroke-width="1.2"/><circle cx="9" cy="9" r="2.2" fill="#ffe7ad"/>'), 'Laserhead', 'rods converge on the target from stand-off range'),
    legend(svg('<path d="M1 6h16" stroke="#cbfff4" stroke-width="2"/><path d="M1 12h16" stroke="#ff1f40" stroke-width="2"/>'), 'Graser or laser', 'beam at energy range: pale cyan from my side, red from the enemy'),
    legend(svg('<circle cx="5" cy="9" r="2.6" fill="#dcf8ff"/><circle cx="13" cy="9" r="2.6" fill="#ffdfad"/>'), 'Defensive kill', 'pale cyan: counter-missile; amber: point defense'),
    legend(svg('<circle cx="9" cy="9" r="3" fill="#ffad60"/><circle cx="9" cy="9" r="6.5" fill="none" stroke="#ffad60" stroke-opacity=".5"/>'), 'Hit and ship loss', 'hull hits spark orange; a destroyed ship leaves a fading glow and shock ring'),
    legend(svg('<path d="M2 15 15 3" stroke="#cb82ff" stroke-width="1.4" stroke-dasharray="2 2"/>'), 'Apollo telemetry', 'FTL control links to the missiles'),
    h('h3', null, 'Space'),
    legend(svg('<circle cx="9" cy="9" r="3" fill="none" stroke="#3aa6d8"/><circle cx="9" cy="9" r="6" fill="none" stroke="#3aa6d8"/><circle cx="9" cy="9" r="8.5" fill="none" stroke="#3aa6d8" stroke-width="1.6"/>'), 'Range rings', 'centred on my fleet, or on my force the camera follows, spaced to the zoom (5 million km at Site A\'s view), heavier every second ring, with 24 bearings'),
    legend(svg('<path d="M1 13 C5 7 13 7 17 13" fill="none" stroke="#c9a46a" stroke-width="1.6"/>'), 'Hyper limit', 'gold arc in Engagement, cyan globe in System; no hyper translation inside'),
    legend(svg('<path d="M2 4 16 9 2 14z" fill="#a77bff" fill-opacity=".35" stroke="#a77bff" stroke-opacity=".6"/>'), 'Resonance zone', 'cone toward the Junction where hyper translation is fatal [S]'),
    legend(svg('<circle cx="9" cy="9" r="6" fill="none" stroke="#b3daff" stroke-width="1.6"/>'), 'Hyper footprint', 'flash where a force translates in or out'),
    h('h3', null, 'Glossary'),
    h('dl', { class: 'glossary' }, Object.values(GLOSSARY).map(([name, text]) => [h('dt', null, name), h('dd', null, text)])),
    h('h3', null, 'Keyboard'),
    h('dl', { class: 'keys' }, KEYS.map(([k, v]) => [h('dt', null, h('kbd', null, k)), h('dd', null, v)])),
    h('h3', null, 'Evidence'),
    h('dl', { class: 'keys' }, (Object.keys(EVIDENCE_TEXT) as EvidenceLabel[]).map((k) => [h('dt', null, `[${k}]`), h('dd', null, EVIDENCE_TEXT[k])])),
    h('p', { class: 'help' }, 'Drag to orbit, scroll to zoom, right-drag to pan. Click a ship to inspect it, double-click to follow it. Symbols are screen-sized; distances are physical.'),
    h('button', { class: 'tb', type: 'button', onclick: () => { set({ menu: 'none' }); notesDlg.showModal(); } }, 'Notes and sources'));
  const menus = { shots: shotsMenu, charts: chartsMenu, layers: layersMenu, key: keyMenu };

  // Site A's after-action summary (JS:7597-7634), opened when playback reaches the end.
  const whatIfLinks = () => {
    const others = pack.whatIfs.filter((w) => w.id !== whatIf?.id);
    if (!others.length) return null;
    return h('div', { class: 'whatifs' }, h('h3', null, whatIf ? 'Other what-ifs' : 'What if (not canon)'),
      h('ul', null, others.map((w) => h('li', null, h('a', { href: whatIfHref(pack.meta.id, w.id) }, w.title)))));
  };
  const rollAgain = (cls: string) => (whatIf?.reroll ? h('a', { class: cls, href: whatIfHref(pack.meta.id, whatIf.id, whatIf.roll + 1) }, 'Roll again') : null);
  const debriefEl = h('section', { id: 'debrief', class: 'hud panel', 'aria-label': 'After-action summary' });
  debriefEl.hidden = true;
  let debriefData: Debrief | null = null;
  const openDebrief = () => {
    const db = (debriefData ??= debrief(pack, replay));
    const cell = (r: Debrief['rows'][number], k: 'destroyed' | 'crippled' | 'captured' | 'escaped') => {
      if (r.kind === 'lac' && (k === 'crippled' || k === 'escaped')) return h('td', null, '');
      const canon = d.canon?.[r.id]?.[k];
      return h('td', null, fmt(r[k]), canon !== undefined ? h('span', { class: 'cmd' }, `canon ${fmt(canon)}`) : null);
    };

    debriefEl.replaceChildren(...[
      h('h2', null, `Engagement terminated · ${fmtClock(replay.duration_s)}`),
      h('div', { class: 'dt' }, whatIf ? `What if: ${whatIf.title}` : `${pack.meta.title}: after-action summary`),
      h('table', null,
        h('thead', null, h('tr', null, ...['Force', 'Strength', 'Destroyed', 'Crippled', 'Surrendered', 'Escaped'].map((x) => h('th', null, x)))),
        h('tbody', null, ...db.rows.map((r) => h('tr', { class: r.ally ? 'a' : 'h' },
          h('td', null, r.name, r.commander ? h('span', { class: 'cmd' }, r.commander) : null),
          h('td', null, `${fmt(r.strength)}${r.kind === 'lac' ? ' LACs' : ''}`), cell(r, 'destroyed'), cell(r, 'crippled'), cell(r, 'captured'), cell(r, 'escaped'))))),
      h('p', { class: 'help' },
        `Missiles launched: ${db.launched.map((x) => `${x.name} ${fmt(x.n)}`).join(', ')}. `,
        `Peak in space: ${fmt(db.peak.n)} at ${fmtClock(db.peak.t)}. Laserheads detonated: ${fmt(db.detonated)}.`),
      whatIf ? h('p', { class: 'help' }, 'Not canon: a run of this viewer\'s combat model [S]. The small numbers are canon at the same moment. ', h('a', { href: battleHref(pack.meta.id) }, 'Back to canon')) : null,
      whatIfLinks(),
      h('div', { class: 'btns' }, rollAgain('tb'),
        h('button', { class: 'tb', type: 'button', onclick: () => { debriefEl.hidden = true; set({ camera: 'free' }); } }, 'Free look'),
        h('button', { class: 'tb', type: 'button', onclick: () => { debriefEl.hidden = true; set({ menu: 'charts' }); } }, 'Charts'),
        h('button', { class: 'tb on', type: 'button', onclick: () => { debriefEl.hidden = true; set({ t: 0, playing: true, menu: 'none', ...(d.shots.length ? { camera: 'director' as const } : {}) }); } }, 'Replay')),
    ].filter((x) => x !== null));
    debriefEl.hidden = false;
  };

  // The first thing a visitor sees: two ways in, and how to move around.
  const intro = h('section', { id: 'intro', class: 'hud panel', 'aria-label': 'Start' },
    whatIf ? h('p', { class: 'starter' }, 'What if · not canon') : null,
    h('h2', null, whatIf ? whatIf.title : pack.meta.title),
    whatIf
      ? [h('p', { class: 'summary' }, whatIf.text), h('details', { class: 'class-details' }, h('summary', null, 'How it is modeled'), h('p', { class: 'help' }, whatIf.basis, ' [S]'))]
      : pack.meta.summary ? h('p', { class: 'summary' }, pack.meta.summary) : null,
    h('div', { class: 'choices' },
      h('button', { class: 'choice primary', type: 'button', onclick: () => set({ intro: false, playing: true, ...(d.shots.length ? { camera: 'director' as const } : {}) }) },
        h('b', null, 'Watch the battle'), h('span', null, d.shots.length ? 'The Director moves the camera from one key moment to the next.' : 'Play the replay from the start.')),
      h('button', { class: 'choice', type: 'button', onclick: () => set({ ...scaleSelection('engagement'), intro: false }) },
        h('b', null, 'Take the controls'), h('span', null, 'Look around the opening positions, then press Play when you are ready.'))),
    h('p', { class: 'help' }, gestures),
    whatIf ? h('p', { class: 'help' }, h('a', { href: battleHref(pack.meta.id) }, 'Back to the canon battle'), whatIf.reroll ? [' · ', rollAgain('')] : null) : null,
    whatIfLinks());
  const unsubscribeIntro = store.subscribe((next, prev) => { if (endsIntro(next, prev)) set({ intro: false }); });

  const root = h('div', { class: 'viewer' }, canvas, labels, notice, top, forces.el, side, shipPanel.el, dock, scaleBarEl, hudToggles, transport,
    Object.values(menus), intro, debriefEl, notesDlg);
  const tips = glossaryTips(root);
  root.append(tips.el);

  const layoutObserver = new ResizeObserver(d.onLayoutChange);
  for (const element of [top, transport, forces.el, side, shipPanel.el]) layoutObserver.observe(element);
  narrow.addEventListener('change', d.onLayoutChange);

  const onKey = (e: KeyboardEvent) => {
    if (notesDlg.open) return;
    const s = store.get();
    if (e.key === 'Escape') {
      e.preventDefault();
      if (s.intro) set({ intro: false });
      else if (!debriefEl.hidden) debriefEl.hidden = true;
      else if (s.menu !== 'none' || s.drawer !== 'none') set({ menu: 'none', drawer: 'none' });
      else set({ selectedShip: null });
      return;
    }
    if (keyBelongsToTarget(e) || e.metaKey || e.ctrlKey || e.altKey) return;
    const step = e.shiftKey ? 60 : 1;
    switch (e.key) {
      case ' ': e.preventDefault(); togglePlay(); break;
      case 'ArrowLeft': e.preventDefault(); set({ t: Math.max(0, s.t - step) }); break;
      case 'ArrowRight': e.preventDefault(); set({ t: Math.min(replay.duration_s, s.t + step) }); break;
      case '[': set({ t: prevPhase(d.marks, s.t) }); break;
      case ']': { const t = nextPhase(d.marks, s.t); if (t !== null) set({ t }); break; }
      case '+': case '=': set({ speed: shiftSpeed(s.speed, 1) }); break;
      case '-': case '_': set({ speed: shiftSpeed(s.speed, -1) }); break;
      case '1': case '2': case '3': selectScale(SCALES[Number(e.key) - 1].id); break;
      case 'd': case 'D': if (d.shots.length) set({ camera: 'director', menu: 'none' }); break;
      case 'f': case 'F': set({ camera: 'free' }); break;
      case 'g': case 'G': if (s.scale !== 'ship') toggleFollow(); break;
      case 'n': case 'N': {
        if (s.scale === 'ship') break;
        const id = lastFrame ? cycleFollow(followGroups(pack, replay, lastFrame, knownSide(s)), s.theater, s.followUnit, e.shiftKey ? -1 : 1) : null;
        if (id !== null) pickFollow(id);
        break;
      }
      case 'p': case 'P': set(viewpointPatch(s, s.perceived.enabled ? 'actual' : `sees:${s.perceived.side}`)); break;
      case 'm': case 'M': set({ sound: !s.sound }); break;
      case '/': if (s.scale !== 'ship') { e.preventDefault(); log.startSearch(); } break;
      case '?': set({ menu: 'key' }); break;
    }
  };
  const onDown = (e: PointerEvent) => {
    const s = store.get();
    const target = e.target as Node;
    if (s.menu !== 'none' && !menus[s.menu].contains(target) && !menuButtons[s.menu].contains(target)) set({ menu: 'none' });
  };
  document.addEventListener('keydown', onKey);
  document.addEventListener('pointerdown', onDown);

  const plotInsets = (): PlotInsets => {
    const bounds = canvas.getBoundingClientRect();
    const occupied: PlotOccupancy[] = [];
    const add = (element: HTMLElement, edge: keyof PlotInsets) => {
      if (!element.hidden && element.getClientRects().length && getComputedStyle(element).display !== 'none') occupied.push({ edge, rect: element.getBoundingClientRect() });
    };
    add(top, 'top');
    add(transport, 'bottom');
    if (!narrow.matches) {
      add(forces.el, 'left');
      add(side, 'right');
      add(shipPanel.el, 'right');
    }
    const insets = occupiedPlotInsets(bounds, occupied);
    for (const [edge, value] of Object.entries(insets)) root.style.setProperty(`--plot-${edge}`, `${value}px`);
    return insets;
  };

  const labelObstacles = (): PlotRect[] => {
    const bounds = canvas.getBoundingClientRect();
    const floating = [readout, absent, context, caption, intro, scaleBarEl, hudToggles, forces.el, side, shipPanel.el, debriefEl, ...Object.values(menus)];
    return floating.flatMap((el) => {
      if (el.hidden || !el.getClientRects().length || getComputedStyle(el).display === 'none') return [];
      const r = el.getBoundingClientRect();
      return r.width && r.height ? [{ x: r.left - bounds.left, y: r.top - bounds.top, width: r.width, height: r.height }] : [];
    });
  };

  let lastTallyT = -1;
  let lastPlaying: boolean | null = null;
  return {
    root, canvas, labels, sheets: () => narrow.matches, plotInsets, labelObstacles,
    render(s, live) {
      lastFrame = live.frame;
      const t = live.frame.t;
      root.dataset.scale = s.scale;
      root.dataset.camera = s.camera;
      root.dataset.drawer = s.drawer;
      intro.hidden = !s.intro || !!live.notice;
      root.dataset.intro = String(!intro.hidden);
      const ship = s.scale === 'ship';
      // Top bar.
      setText(clockT, fmtClock(t));
      const phase = phaseAt(d.marks, t);
      setText(phaseName, phase?.label ?? '');
      setText(chip, speedChip(s.playing, s.speed, live.rate ?? (s.speed === 'auto' ? 1 : s.speed)));
      const seen = viewpoint(s);
      if (viewSel.value !== seen) viewSel.value = seen;
      toggleClass(viewSel, 'changed', seen !== 'actual');
      tabs.forEach((button, i) => {
        const active = SCALES[i].id === s.scale;
        setAttr(button, 'aria-selected', String(active));
        toggleClass(button, 'active', active);
      });
      if (Math.abs(t - lastTallyT) > 1e-3) {
        lastTallyT = t;
        const tl = tallies(replay, live.frame);
        setText(tSpace.v, fmt(tl.inSpace));
        clear(tSpace.split);
        tSpace.split.append(...tl.inSpaceBySide.map((x) => h('span', { class: x.ally ? 'a' : 'h' }, `${replay.sides.find((sd) => sd.id === x.id)?.name.split(' ').pop() ?? x.id} ${fmt(x.n)}`)));
        setText(tStopped.v, fmt(tl.stopped));
        setText(tStopped.split, `${fmt(tl.launched)} launched`);
        setText(tDetonated.v, fmt(tl.detonated));
        setText(tDetonated.split, 'reached attack range');
        clear(tLost.v);
        tLost.v.append(h('span', { class: 'a' }, fmt(tl.lost.ally)), h('span', { class: 'sep' }, ' / '), h('span', { class: 'h' }, fmt(tl.lost.hostile)));
        setText(tLost.split, `${replay.sides[0]?.name ?? 'Allied'} / ${replay.sides[1]?.name ?? 'Hostile'}`);
      }
      // Panels.
      const only = knownSide(s);
      forces.render(live.frame, only);
      log.render(t, s.logSide, only);
      inspector.render(s.selectedShip, t, live.frame);
      forces.el.hidden = ship;
      side.hidden = ship;
      shipPanel.el.hidden = !ship;
      if (ship) shipPanel.render(shipClassId(replay, s), s.selectedShip);
      // Caption and readout.
      const shot = s.camera === 'director' && !ship ? [...d.shots].reverse().find((x) => x.t0 <= t + 1e-6) ?? null : null;
      caption.hidden = ship;
      toggleClass(caption, 'free', !shot);
      if (shot) {
        const n = numbers.get(shot.id);
        setText(shotNo, `Shot ${n?.no ?? ''} · ${n?.sequence ?? ''}`);
        setText(shotName, shot.label);
        setText(shotDesc, shot.desc);
      } else {
        const inSystem = (id: string) => live.frame.unitCount[replay.units.findIndex((u) => u.id === id)] > 0;
        const followed = following(s)
          ? followLabel(replay, followSubjects(replay, d.shots, t, s.selectedShip, knownSide(s), s.followUnit, s.theater).filter(inSystem))
          : null;
        setText(shotNo, followed ? `Free camera · following ${followed}` : 'Free camera');
        setText(shotName, s.scale === 'system' ? 'System overview' : 'Engagement');
        setText(shotDesc, gestures);
      }
      resume.hidden = !!shot || d.shots.length === 0;
      const away = s.absentUnit === null || ship ? undefined : replay.units.find((u) => u.id === s.absentUnit);
      absent.hidden = !away || live.frame.unitCount[away.idx] > 0;
      if (away && !absent.hidden) {
        const why = absence(away, t, replay.duration_s);
        setText(absentText, why.text);
        absentJump.hidden = why.jump === null;
        if (why.jump !== null) setText(absentJump, `Jump to ${fmtClock(why.jump)}`);
      }
      const readoutLine = ship ? live.scaleNote : s.scale === 'engagement' ? live.samplingText ?? '' : '';
      setText(readoutText, readoutLine);
      const ewText = s.scale === 'engagement' && live.samplingText && s.layers.ew ? ewReadout(replay, t, s.theater) : null;
      ewLine.hidden = !ewText;
      setText(ewLine, ewText ?? '');
      readoutNote.hidden = !ship;
      readout.hidden = (!readoutLine && !ship) || !absent.hidden;
      const bar = live.kmPerPx ? scaleBar(live.kmPerPx) : null;
      scaleBarEl.hidden = !bar;
      if (bar) {
        const w = `${bar.widthPx}px`;
        if (w !== scaleBarWidth) scaleBarLine.style.width = scaleBarWidth = w;
        setText(scaleBarText, bar.label);
      }
      // Context tools.
      contextSystem.hidden = s.scale !== 'system';
      contextBattle.hidden = ship;
      contextShip.hidden = !ship;
      for (const p of presetButtons) toggleClass(p.el, 'active', s.systemFocus === p.id && s.camera === 'free' && !s.systemFollow);
      toggleClass(followBtn, 'active', following(s) && s.camera === 'free');
      if (!contextBattle.hidden) {
        renderFollowOptions(followGroups(pack, replay, live.frame, only));
        const value = s.followUnit ?? '';
        if (followSel.value !== value) followSel.value = value;
      }
      if (classSel.value !== (s.selectedClass ?? '')) classSel.value = s.selectedClass ?? '';
      toggleClass(rollBtn, 'active', s.shipRoll);
      toggleClass(podsBtn, 'active', s.shipPods);
      toggleClass(sailsBtn, 'active', s.shipSails);
      toggleClass(fireBtn, 'active', s.fireStartedAt !== null);
      // Debrief: open when playback runs out, close once the replay leaves the end.
      if (lastPlaying && !s.playing && t >= replay.duration_s - 1e-6) openDebrief();
      else if (!debriefEl.hidden && t < replay.duration_s - 0.01) debriefEl.hidden = true;
      // Transport.
      if (lastPlaying !== s.playing) {
        lastPlaying = s.playing;
        play.replaceChildren(icon(s.playing ? ICON.pause : ICON.play));
        setAttr(play, 'aria-label', s.playing ? 'Pause' : 'Play');
      }
      setText(tclock, fmtClock(t));
      const pct = Math.max(0, Math.min(100, (t / replay.duration_s) * 100));
      fill.style.width = `${pct}%`;
      head.style.left = `${pct}%`;
      if (!scrubbing) scrubIn.value = String(t);
      setAttr(scrubIn, 'aria-valuetext', fmtClock(t));
      prev.disabled = t <= 0;
      next.disabled = nextPhase(d.marks, t) === null;
      const speedValue = s.speed === 'auto' ? 'auto' : String(s.speed);
      if (speed.value !== speedValue) speed.value = speedValue;
      for (const [button, id] of [[director, 'director'], [free, 'free']] as const) {
        toggleClass(button, 'on', s.camera === id);
        setAttr(button, 'aria-pressed', String(s.camera === id));
      }
      for (const [id, button] of Object.entries(menuButtons)) {
        setAttr(button, 'aria-expanded', String(s.menu === id));
        toggleClass(button, 'on', s.menu === id);
      }
      const shotsOpening = s.menu === 'shots' && shotsMenu.hidden;
      for (const [id, element] of Object.entries(menus)) element.hidden = s.menu !== id;
      if (s.menu === 'charts') charts.render(t, only);
      if (s.menu === 'shots') {
        const now = [...shotItems].reverse().find((x) => x.shot.t0 <= t + 1e-6);
        for (const item of shotItems) toggleClass(item.el, 'cur', item === now);
        if (shotsOpening) revealShot(t);
      }
      for (const [id, button] of Object.entries(sheetButtons)) {
        toggleClass(button, 'on', s.drawer === id);
        setAttr(button, 'aria-expanded', String(s.drawer === id));
        button.hidden = (id === 'ship') !== ship;
      }
      // Layers menu state.
      toggleClass(soundBtn, 'on', s.sound);
      setAttr(soundBtn, 'aria-pressed', String(s.sound));
      soundBox.checked = s.sound;
      for (const layer of layerToggles) layer.box.checked = s.layers[layer.id];
      for (const b of densityButtons) toggleClass(b.el, 'on', b.n === s.density);
      if (theater.value !== s.theater) theater.value = s.theater;
      reduce.checked = s.reducedMotion;
      tips.refresh();
      notice.hidden = !live.notice;
      setText(notice, live.notice ?? '');
    },
    dispose() {
      layoutObserver.disconnect();
      unsubscribeIntro();
      clearTimeout(copiedTimer);
      narrow.removeEventListener('change', d.onLayoutChange);
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onDown);
      if (notesDlg.open) notesDlg.close();
      root.remove();
    },
  };
}
