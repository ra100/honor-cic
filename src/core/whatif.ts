import { TECH } from './tech';
import { EventZ, eventTimeRefs, eventUnitRefs, type ScenarioPack, type TimelineEvent, type TimeRef } from './schema';

/** Added to every fire and beam seed per extra roll; far apart so rolls never share a seed. */
const ROLL_STRIDE = 7919;

const refId = (r: TimeRef): string | null => (typeof r === 'number' ? null : r.ref);

const canCarry = (classId: string, equipment: string[]): boolean => {
  const allowed = TECH.classes[classId]?.keyhole_allowed ?? 'none';
  return equipment.every((eq) => (eq === 'keyhole-ii' ? allowed === 'keyhole-ii' : allowed !== 'none'));
};

/** The pack with one variation applied. Everything that hung on a removed event or unit goes with it. */
export function applyWhatIf(pack: ScenarioPack, id: string, roll = 0): ScenarioPack | null {
  const w = pack.whatIfs.find((x) => x.id === id);
  if (!w) return null;
  // Canon's own seeds are picked to fit canon, so a what-if about chance never uses them.
  const draw = w.reroll ? roll + 1 : roll;
  const end = w.end_s ?? pack.meta.duration_s;
  const beforeEnd = (r: TimeRef): boolean => typeof r !== 'number' || r < end;
  const units = pack.units.filter((u) => !w.remove_units.includes(u.id) && (u.present.from === null || beforeEnd(u.present.from)))
    .map((u) => (u.kind === 'fleet' && w.equip[u.id]
      ? { ...u, ships: u.ships.map((s) => (canCarry(s.class_id, w.equip[u.id]) ? { ...s, equipment: w.equip[u.id], equipment_evidence: 'S' as const } : s)) }
      : u));
  const unitIds = new Set(units.map((u) => u.id));

  let events: TimelineEvent[] = pack.events
    .filter((ev) => !w.remove.includes(ev.id))
    .map((ev) => {
      const change = w.change[ev.id];
      const next = change ? changed(ev, change) : ev;
      return draw && (next.type === 'fire_plan' || next.type === 'beam_attack') ? { ...next, seed: next.seed + draw * ROLL_STRIDE } : next;
    })
    .concat(w.add)
    .filter((ev) => beforeEnd(ev.t) && eventUnitRefs(ev).every((u) => unitIds.has(u)));
  for (let n = -1; n !== events.length;) {
    n = events.length;
    const ids = new Set(events.map((ev) => ev.id));
    events = events.filter((ev) => [...eventTimeRefs(ev).map(refId), 'reacts_to' in ev && ev.reacts_to ? ev.reacts_to.ref : null]
      .every((r) => r === null || ids.has(r)));
  }

  const ids = new Set(events.map((ev) => ev.id));
  const stands = (r: TimeRef): boolean => beforeEnd(r) && (refId(r) === null || ids.has(refId(r)!));
  // An authored shot describes what canon shows, so one tied to a changed event is left to the director.
  const describes = (r: TimeRef): boolean => stands(r) && !(refId(r)! in w.change);
  return {
    ...pack,
    meta: {
      ...pack.meta,
      duration_s: end,
      phases: pack.meta.phases.filter((p) => stands(p.t0)).map((p) => (w.phases[p.id] ? { ...p, short: undefined, ...w.phases[p.id] } : p)),
      shots: pack.meta.shots.filter((s) => describes(s.t0) && s.subject.every((x) => unitIds.has(x) || pack.bodies.some((b) => b.id === x))),
    },
    units, events,
    whatIf: { id: w.id, title: w.title, text: w.text, basis: w.basis, from: w.from, reroll: w.reroll, roll },
  };
}

/** A changed event is a reconstruction: its canon label, share and arrival window no longer hold. */
function changed(ev: TimelineEvent, change: Record<string, unknown>): TimelineEvent {
  const totals = ev.type === 'fire_plan' && change.totals ? { totals: { ...ev.totals, ...(change.totals as object) } } : {};
  const loose = ev.type === 'fire_plan' ? { canon_intercept_share: null, arrival_window: null } : {};
  return EventZ.parse({ ...ev, ...loose, evidence: 'S', source_id: 'honor-cic', ...change, ...totals });
}
