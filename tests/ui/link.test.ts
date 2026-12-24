import { describe, expect, it } from 'vitest';
import { solve } from '../../src/core/solver/solve';
import { TECH } from '../../src/core/tech';
import { getPack } from '../../src/registry';
import { momentHref, momentState } from '../../src/ui/viewer/link';
import { initialState, viewpoint, viewpointPatch, type ViewerState } from '../../src/ui/viewer/model';

describe('links to a moment', () => {
  const pack = getPack('manticore')!;
  const replay = solve(pack, TECH);
  const start = initialState(pack, false);
  const back = (s: ViewerState): ViewerState => ({ ...start, ...momentState(pack, replay, momentHref(pack, replay, s).split('?')[1] ?? '', start) });

  it('keeps the plain address for the start of a battle', () => {
    expect(momentHref(pack, replay, start)).toBe('#/battle/manticore');
    expect(momentState(pack, replay, '', start)).toBeNull();
  });
  it('restores time, camera, view, follow, ship and viewpoint', () => {
    const s: ViewerState = {
      ...start, intro: false, t: 1260.5, camera: 'free', scale: 'engagement', followUnit: 'second-fleet', selectedShip: 5,
      ...viewpointPatch(start, 'compare:haven'),
    };
    const r = back(s);
    expect(r).toMatchObject({ intro: false, t: 1260.5, camera: 'free', scale: 'engagement', follow: true, followUnit: 'second-fleet', selectedShip: 5 });
    expect(viewpoint(r)).toBe('compare:haven');
    expect(back({ ...s, scale: 'system', followUnit: null, systemFollow: true })).toMatchObject({ scale: 'system', systemFollow: true });
    expect(back({ ...s, follow: false })).toMatchObject({ follow: false });
    expect(back({ ...start, t: 90 })).toMatchObject({ t: 90, camera: 'director' });
  });
  it('ignores what the pack does not know', () => {
    expect(momentState(pack, replay, 't=abc&view=nowhere&ship=nobody&sees=nobody', start)).toBeNull();
    expect(momentState(pack, replay, 't=9999999', start)?.t).toBe(replay.duration_s);
  });
});
