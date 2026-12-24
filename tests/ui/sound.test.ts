import { describe, expect, it } from 'vitest';
import { solve } from '../../src/core/solver/solve';
import { TECH } from '../../src/core/tech';
import { getPack } from '../../src/registry';
import { cueLevel, cuesBetween, cueTrack, MAX_CUE_SPAN_S } from '../../src/ui/viewer/sound';

describe('sound cues', () => {
  const replay = solve(getPack('basilisk')!, TECH);
  const track = cueTrack(replay);

  it('hears each salvo once, with its missiles, in the frame it launches', () => {
    expect(cuesBetween(track, 4679.9, 4680)).toContainEqual({ kind: 'launch', side: 'haven', n: 2 });
    expect(cuesBetween(track, 4680, 4680.1).some((c) => c.kind === 'launch')).toBe(false);
  });
  it('covers every event exactly once however the frames fall', () => {
    const launches = (step: number) => {
      let n = 0;
      for (let t = 4600; t < 5600; t += step) n += cuesBetween(track, t, t + step).filter((c) => c.kind === 'launch').reduce((a, c) => a + c.n, 0);
      return n;
    };
    expect(launches(0.5)).toBe(launches(40));
  });
  it('stays silent for jumps, for stepping back and for what a commander does not know', () => {
    expect(cuesBetween(track, 4600, 4600 + MAX_CUE_SPAN_S + 1)).toEqual([]);
    expect(cuesBetween(track, 4700, 4600)).toEqual([]);
    expect(cuesBetween(track, 4679, 4681, 'manticore').some((c) => c.side === 'haven')).toBe(false);
  });
  it('grows with the salvo and never past full', () => {
    expect(cueLevel(1)).toBeLessThan(cueLevel(100));
    expect(cueLevel(1e6)).toBe(1);
  });
});
