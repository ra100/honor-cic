import { shipStatusAt, ShipStatus, type Replay } from './replay';
import type { OutcomeEvent, ScenarioPack } from './schema';

/** How a force stands at one moment. For a LAC group only canon outcomes are known, which tell destroyed from captured. */
export interface ForceResult { destroyed: number; crippled: number; captured: number; escaped: number }

export function forceResults(pack: ScenarioPack, r: Replay, t = r.duration_s): Record<string, ForceResult> {
  return Object.fromEntries(r.units.map((u): [string, ForceResult] => {
    if (u.kind === 'lac') {
      const outcomes = pack.events.filter((e): e is OutcomeEvent => e.type === 'outcome' && e.unit === u.id && r.resolvedTimes[e.id] <= t);
      const sum = (f: (c: OutcomeEvent['counts']) => number) => outcomes.reduce((a, e) => a + f(e.counts), 0);
      return [u.id, { destroyed: sum((c) => c.destroyed), crippled: 0, captured: sum((c) => c.captured + c.abandoned), escaped: 0 }];
    }
    const status = u.shipIdx.map((i) => shipStatusAt(r, r.ships[i], t));
    const count = (st: ShipStatus) => status.filter((x) => x === st).length;
    return [u.id, {
      destroyed: count(ShipStatus.Destroyed), crippled: count(ShipStatus.MissionKill),
      captured: count(ShipStatus.Captured), escaped: count(ShipStatus.Escaped),
    }];
  }));
}
