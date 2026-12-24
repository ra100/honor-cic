import { describe, expect, it } from 'vitest';
import { createFrame, sampleFrame } from '../../src/core/replay';
import { solve } from '../../src/core/solver/solve';
import { TECH } from '../../src/core/tech';
import { getPack } from '../../src/registry';
import { chartData, sampleAt } from '../../src/ui/viewer/charts';
import { debrief, tallies } from '../../src/ui/viewer/hud-model';

describe('battle charts', () => {
  const pack = getPack('manticore')!;
  const replay = solve(pack, TECH);
  const data = chartData(replay);
  const value = (id: string, side: string, t: number) =>
    data.series.find((s) => s.id === id)!.values.find((v) => v.side === side)!.at[sampleAt(data.times, t)];

  it('agrees with the tallies at every phase', () => {
    for (const t of [0, 300, 700, 1860, 3700, replay.duration_s]) {
      const i = data.times[sampleAt(data.times, t)];
      const tl = tallies(replay, sampleFrame(replay, i, createFrame(replay)));
      for (const s of tl.inSpaceBySide) expect(value('missiles', s.id, t)).toBe(s.n);
      expect(value('ships', 'alliance', t)).toBe(tl.lost.ally);
      expect(value('ships', 'haven', t)).toBe(tl.lost.hostile);
    }
  });

  it('catches the peak the debrief reports', () => {
    const { peak } = debrief(pack, replay);
    expect(replay.sides.reduce((n, s) => n + value('missiles', s.id, peak.t), 0)).toBe(peak.n);
  });

  it('leaves out a chart with nothing in it', () => {
    const small = chartData(solve(getPack('basilisk')!, TECH));
    expect(small.series.map((s) => s.id)).toEqual(['missiles', 'ships']);
  });

  it('finds the sample at or before a time', () => {
    expect([-1, 0, 5, 10, 99].map((t) => sampleAt([0, 10, 20], t))).toEqual([0, 0, 0, 1, 2]);
  });
});
