import { describe, expect, it } from 'vitest';
import { parsePack } from '../src/core/schema';
import { TECH } from '../src/core/tech';
import { formatIssues, validateStatic } from '../src/core/validate';
import { getPack, listScenarios, rawPacks } from '../src/registry';
import { ShipStatus } from '../src/core/replay';
import { solve } from '../src/core/solver/solve';
import { validateReplay } from '../src/core/validate';
import { unitPosition, unitVelocity } from '../src/core/replay';
import { bodyPosition } from '../src/core/solver/orbits';
import { shotsFor } from '../src/render/director';
import { systemCatalog } from '../src/render/system/catalog';
import { LS_KM } from '../src/core/units';
import { dist, len, sub } from '../src/core/vec';

describe('scenario packs', () => {
  const packs = rawPacks();

  it('finds the Basilisk, Hancock, Manticore and training packs', () => {
    expect(Object.keys(packs).sort()).toEqual(['basilisk', 'hancock', 'manticore', 'training']);
  });

  for (const [id, raw] of Object.entries(packs)) {
    it(`${id}: parses`, () => {
      const r = parsePack(raw);
      expect(r.ok ? [] : r.errors).toEqual([]);
    });
    it(`${id}: passes static validation with zero errors`, () => {
      const pack = getPack(id);
      expect(pack).not.toBeNull();
      const errors = validateStatic(pack!, TECH).filter((i) => i.severity === 'error');
      expect(formatIssues(errors)).toBe('');
    });
  }

  it('lists the catalog with titles and an evidence score', () => {
    const m = listScenarios().find((e) => e.id === 'manticore');
    expect(m?.title).toBe('Battle of Manticore');
    expect(m?.ok).toBe(true);
    expect(m?.evidence).toBeGreaterThan(0);
    expect(m?.evidence).toBeLessThan(1);
  });

  it('never calls it the Eighth Battle of Manticore (MTS §10.1)', () => {
    expect(JSON.stringify(packs['manticore'])).not.toMatch(/Eighth Battle of Manticore/i);
  });

  it('keeps the Apollo strike counts exact (MTS §10.2)', () => {
    const ev = getPack('manticore')!.events.find((e) => e.id === 'fp-apollo-5f');
    if (ev?.type !== 'fire_plan') throw new Error('fp-apollo-5f missing');
    expect(ev.pods).toBe(7776);
    expect(ev.totals.attack + ev.totals.ew).toBe(62208);
    expect(ev.totals.controller).toBe(7776);
  });
});

describe('scenario replays', () => {
  for (const id of Object.keys(rawPacks())) {
    it(`${id}: solves with zero replay errors`, () => {
      const pack = getPack(id)!;
      const t0 = performance.now();
      const replay = solve(pack, TECH);
      const ms = performance.now() - t0;
      const errors = validateReplay(pack, TECH, replay).filter((i) => i.severity === 'error');
      expect(formatIssues(errors)).toBe('');
      expect(ms).toBeLessThan(20_000);
    }, 60_000);
  }

  it('Manticore: canon losses hold exactly', () => {
    const r = solve(getPack('manticore')!, TECH);
    const final = (i: number) => r.ships[i].status[r.ships[i].status.length - 1].status;
    const shipsOf = (unit: string) => r.units.find((u) => u.id === unit)!.shipIdx;
    const count = (unit: string, st: ShipStatus) => shipsOf(unit).filter((i) => final(i) === st).length;
    expect(count('home-fleet', ShipStatus.Destroyed)).toBe(147);
    expect(count('fifth-fleet', ShipStatus.Escaped)).toBe(17);
    expect(count('fifth-fleet', ShipStatus.Destroyed)).toBe(79);
    expect(count('third-fleet', ShipStatus.Destroyed)).toBe(62);
    expect(count('diamato', ShipStatus.Escaped)).toBe(32);
    const wall = shipsOf('second-fleet').filter((i) => r.ships[i].role === 'wall');
    expect(wall.filter((i) => final(i) === ShipStatus.Destroyed)).toHaveLength(172);
    expect(wall.filter((i) => final(i) === ShipStatus.Captured)).toHaveLength(68);
    expect(final(r.ships.find((s) => s.name === 'RHNS Canonnade')!.idx)).toBe(ShipStatus.Escaped);
  }, 60_000);
});

describe('Manticore LAC strike', () => {
  const pack = getPack('manticore')!;
  const r = solve(pack, TECH);

  it('lands the Ferret flush as the wing goes through, not after turning round', () => {
    const ferrets = r.packets.filter((p) => p.planId === 'lac-ferret-flush');
    expect(ferrets.length).toBeGreaterThan(0);
    for (const p of ferrets) {
      expect(p.infeasible).toBe(false);
      expect(p.tArrive - p.tLaunch).toBeLessThan(10);
    }
  });

  it('kills missiles with counter-missiles and point defence only while they fly', () => {
    for (const p of r.packets) {
      for (let i = 1; i < p.survivors.length; i++) expect(p.survivors[i].t).toBeGreaterThanOrEqual(p.survivors[i - 1].t);
      for (const s of p.survivors) {
        expect(s.t).toBeGreaterThanOrEqual(p.tLaunch);
        expect(s.t).toBeLessThanOrEqual(p.tArrive);
      }
    }
  });

  it('thins each LAC wing every two seconds or so over its fight, and books the surrender as captures', () => {
    const hf = r.units.find((u) => u.id === 'hf-lacs')!;
    for (let i = 1; i < hf.lacCount.length; i++) {
      expect(hf.lacCount[i].t).toBeGreaterThanOrEqual(hf.lacCount[i - 1].t);
      expect(hf.lacCount[i].count).toBeLessThanOrEqual(hf.lacCount[i - 1].count);
    }
    const steps = hf.lacCount.filter((s) => s.cause === 'destroyed');
    expect(steps.length).toBeGreaterThan(40);
    expect(Math.max(...steps.slice(1).map((s, i) => s.t - steps[i].t))).toBeLessThan(2.5);
    const sf = r.units.find((u) => u.id === 'sf-lacs')!;
    expect(sf.lacCount[sf.lacCount.length - 1].cause).toBe('captured');
  });

  it('accounts for every LAC in the casualty lists', () => {
    const lost = (side: string, cause: string) => r.units.filter((u) => u.kind === 'lac' && u.side === side)
      .reduce((n, u) => n + u.lacCount.reduce((m, s, i) => m + (s.cause === cause ? u.lacCount[i - 1].count - s.count : 0), 0), 0);
    expect(lost('alliance', 'destroyed')).toBe(2806);
    expect(lost('haven', 'destroyed')).toBe(4612);
    expect(lost('haven', 'captured')).toBe(3088);
    // The screen dies under Second Fleet's missiles, not before they arrive.
    const screen = r.units.find((u) => u.id === 'hf-screen-lacs')!;
    expect(screen.lacCount[1].t).toBeGreaterThan(Math.min(...r.packets.map((p) => p.tArrive)) - 1);
  });

  it('spreads the drawn shots of each energy attack over its whole window', () => {
    for (const id of ['lac-dogfight-a', 'lac-dogfight-b', 'lac-shrike-grasers']) {
      const ev = pack.events.find((e) => e.id === id);
      if (ev?.type !== 'beam_attack') throw new Error(`${id} missing`);
      const from = r.units.find((u) => u.id === ev.from)!.idx;
      const to = r.units.find((u) => u.id === ev.to)!.idx;
      const t0 = r.resolvedTimes[id];
      const t1 = typeof ev.until === 'number' ? ev.until : t0;
      const ts = r.beams.filter((b) => b.unit === from && b.toUnit === to && (b.kind === 'graser' || b.kind === 'laser')).map((b) => b.t);
      expect(ts.length).toBeGreaterThan(0);
      expect(Math.min(...ts)).toBeLessThan(t0 + 0.1 * (t1 - t0));
      expect(Math.max(...ts)).toBeGreaterThan(t1 - 0.1 * (t1 - t0));
    }
  });
}, 60_000);

describe('beam attack ranges (MTS §12.2 check 9)', () => {
  it('flags a beam attack fired from beyond its stated range', () => {
    const pack = getPack('manticore')!;
    const moved = { ...pack, events: pack.events.map((e) => (e.type === 'beam_attack' && e.id === 'lac-shrike-grasers' ? { ...e, t: 600, until: 610 } : e)) };
    const issues = validateReplay(moved, TECH, solve(moved, TECH)).filter((i) => i.check === 'geometry' && i.message.includes('lac-shrike-grasers'));
    expect(issues.length).toBe(1);
    expect(issues[0].severity).toBe('error');
  }, 60_000);

  it('Manticore: every beam attack is fired from within its stated range', () => {
    const pack = getPack('manticore')!;
    const issues = validateReplay(pack, TECH, solve(pack, TECH)).filter((i) => i.check === 'geometry' && i.message.includes('stated range'));
    expect(formatIssues(issues)).toBe('');
  }, 60_000);

  it('Basilisk: the chase reproduces the novel\'s ranges, flight times and closing speed', () => {
    const pack = getPack('basilisk')!;
    const r = solve(pack, TECH);
    const unit = (id: string) => r.units.find((u) => u.id === id)!;
    const range = (t: number) => dist(unitPosition(unit('fearless'), t), unitPosition(unit('sirius'), t));
    const at = (id: string) => r.resolvedTimes[id];
    expect(range(at('fp-warning')) / LS_KM).toBeCloseTo(25.62, 2);
    expect(len(unitVelocity(unit('fearless'), at('fp-warning')))).toBeGreaterThan(18_000);
    expect(range(at('fp-sirius-first')) / 1e6).toBeCloseTo(7.6, 1);
    const flight = (plan: string) => r.packets.filter((p) => p.planId === plan).map((p) => p.tArrive - p.tLaunch)[0];
    expect(flight('fp-warning')).toBeCloseTo(192.8, 0);
    expect(Math.abs(flight('fp-sirius-first') - 188)).toBeLessThan(1.5);
    const tClose = at('rng-lance-approach');
    expect(len(sub(unitVelocity(unit('fearless'), tClose), unitVelocity(unit('sirius'), tClose)))).toBeCloseTo(3392, -2);
    expect(range(at('ba-lance'))).toBeLessThan(100_000);
    const final = (unitId: string) => { const s = r.ships[unit(unitId).shipIdx[0]]; return s.status[s.status.length - 1].status; };
    expect(final('sirius')).toBe(ShipStatus.Destroyed);
    expect(final('fearless')).toBe(ShipStatus.MissionKill);
    const early = r.log.filter((l) => l.kind === 'arrival' && /HMS Fearless/.test(l.text) && l.t < at('man-fearless-half') - 10);
    expect(early.every((l) => /hits 0$/.test(l.text))).toBe(true);
  }, 60_000);
});

describe('First Hancock', () => {
  const pack = getPack('hancock')!;
  const r = solve(pack, TECH);
  const unit = (id: string) => r.units.find((u) => u.id === id)!;
  const ship = (name: string) => r.ships.find((s) => s.name === name)!;
  const last = (name: string) => ship(name).status.at(-1)!;
  const range = (a: string, b: string, t: number) => dist(unitPosition(unit(a), t), unitPosition(unit(b), t)) / 1e6;
  const open = r.resolvedTimes['fp-open-pods'];

  it('opens with 900 missiles at 7 million km, 5,594 km/s apart', () => {
    const first = pack.events.flatMap((e) => (e.type === 'fire_plan' && r.resolvedTimes[e.id] === open ? [e.totals.attack + e.totals.ew] : []));
    expect(first.reduce((a, n) => a + n, 0)).toBe(900);
    expect(range('task-group', 'chin', open)).toBeCloseTo(7, 1);
    expect(len(sub(unitVelocity(unit('chin'), open), unitVelocity(unit('task-group'), open)))).toBeCloseTo(5594, -1);
  });

  it('puts the decoys and the minefield where the novel times them', () => {
    expect(range('chin', 'sd-decoys', 805)).toBeCloseTo(106.9, 0);
    const field = bodyPosition(new Map(pack.bodies.map((b) => [b.id, b])), 'minefield', 0);
    expect(dist(unitPosition(unit('task-group'), r.resolvedTimes['man-chin-pursue'] + 2.96 * 60), field)).toBeLessThan(150_000);
    expect(dist(unitPosition(unit('chin'), r.resolvedTimes['ba-mines']), field)).toBeLessThan(250_000);
  });

  it('loses the ships the novel loses, in its order', () => {
    const order = ['PNS Nouveau Paris', 'PNS Malik', 'HMS Crusader', 'PNS Alp Arslan', 'HMS Achilles', 'HMS Defiant', 'HMS Circe', 'HMS Agamemnon'];
    for (const n of order) expect(last(n).status, n).toBe(ShipStatus.Destroyed);
    const times = order.map((n) => last(n).t);
    expect([...times].sort((a, b) => a - b)).toEqual(times);
    expect(last('PNS Waldensville').status).toBe(ShipStatus.MissionKill);
    expect(last('HMS Nike').status).toBe(ShipStatus.Degraded);
    const lost = (id: string) => unit(id).shipIdx.filter((i) => r.ships[i].status.at(-1)!.status === ShipStatus.Destroyed).length;
    expect([lost('task-group'), lost('cruron-17'), lost('warlock'), lost('chin')]).toEqual([6, 0, 0, 14]);
  });

  it('lets 22 of 258 and 2 of 24 missiles through', () => {
    const arrivals = r.log.filter((l) => l.kind === 'arrival' && /reach Task Group/.test(l.text)).map((l) => l.text);
    expect(arrivals.find((x) => x.startsWith('258 '))).toMatch(/hits 22$/);
    expect(arrivals.find((x) => x.startsWith('24 '))).toMatch(/hits 2$/);
  });

  it('aims only at the ships a fire plan names', () => {
    const named = r.beams.filter((b) => b.t > 1870 && b.t < 1876 && b.kind === 'laserhead').map((b) => r.ships[b.ship]?.name);
    expect(named.length).toBeGreaterThan(0);
    expect(named.every((n) => n === 'HMS Defiant' || n === 'HMS Achilles')).toBe(true);
  });

  it('says which ships a named loss is about, and lets the mines fire without their layers', () => {
    expect(r.log.some((l) => l.kind === 'loss' && l.text.endsWith('HMS Achilles destroyed'))).toBe(true);
    expect(r.log.some((l) => l.kind === 'beam' && /^The minefield fires on/.test(l.text))).toBe(true);
    const shot = shotsFor(pack, r).find((s) => s.focus?.eventId === 'ba-mines');
    expect(shot?.subject).toEqual(['chin']);
  });

  it('gives a station of its own and a minefield a place on the system plot, and leaves planet stations to their planet', () => {
    expect(systemCatalog(pack).outposts.map((b) => b.id).sort()).toEqual(['hancock-station', 'minefield']);
    expect(systemCatalog(getPack('manticore')!).outposts).toEqual([]);
  });
});
