import { describe, expect, it } from 'vitest';
import { ShipStatus } from '../../src/core/replay';
import { forceResults } from '../../src/core/results';
import { parsePack } from '../../src/core/schema';
import { solve } from '../../src/core/solver/solve';
import { TECH } from '../../src/core/tech';
import { hasErrors, validateReplay, validateStatic } from '../../src/core/validate';
import { applyWhatIf } from '../../src/core/whatif';
import { handleSolve, type SolveMessage } from '../../src/core/worker/protocol';
import { getBattle, getPack, rawPacks } from '../../src/registry';

describe('what-ifs', () => {
  const canonPack = getPack('manticore')!;
  const canon = solve(canonPack, TECH);

  it('leaves canon alone', () => {
    expect(canonPack.whatIf).toBeUndefined();
    expect(applyWhatIf(canonPack, 'nope')).toBeNull();
    applyWhatIf(canonPack, 'no-apollo');
    expect(solve(canonPack, TECH).hash).toBe(canon.hash);
  });

  it.each(Object.keys(rawPacks()).flatMap((id) => getPack(id)!.whatIfs.map((w) => [id, w.id] as const)))('%s: %s solves without errors', (id, w) => {
    const pack = getBattle(id, w)!;
    const replay = solve(pack, TECH);
    expect(hasErrors([...validateStatic(pack, TECH), ...validateReplay(pack, TECH, replay)])).toBe(false);
    expect(pack.meta.phases.length).toBeGreaterThan(1);
  });

  it('keeps everything before the turning point and lets the model decide after it', () => {
    const pack = getBattle('manticore', 'no-apollo')!;
    const replay = solve(pack, TECH);
    const before = replay.resolvedTimes['fp-apollo-5f'];
    expect(forceResults(pack, replay, before)).toEqual(forceResults(canonPack, canon, before));
    const end = forceResults(pack, replay);
    // Third Fleet's loss is still listed, so it stays canon; Fifth Fleet's is not.
    expect(end['third-fleet']).toEqual(forceResults(canonPack, canon)['third-fleet']);
    expect(end['fifth-fleet'].destroyed).toBeLessThan(79);
    expect(pack.events.some((e) => e.type === 'surrender')).toBe(false);
  });

  it('drops what hung on a removed event or unit, and stops at its end', () => {
    const pack = getBattle('manticore', 'no-fifth-fleet')!;
    expect(pack.units.map((u) => u.id)).not.toContain('fifth-fleet');
    expect(pack.events.map((e) => e.id)).not.toContain('out-3f-wall');
    expect(pack.meta.phases.map((p) => p.id)).not.toContain('apollo');
    expect(solve(pack, TECH).duration_s).toBe(4500);
  });

  it('rolls the same dice for the same roll and others for the next', () => {
    const hash = (roll: number) => solve(getBattle('basilisk', 'new-dice', roll)!, TECH).hash;
    expect(hash(1)).toBe(hash(1));
    expect(new Set([1, 2, 3].map(hash)).size).toBeGreaterThan(1);
  });

  it('silences a ship that is gone', () => {
    for (let roll = 1; roll < 12; roll++) {
      const replay = solve(getBattle('basilisk', 'new-dice', roll)!, TECH);
      const gone = replay.ships.find((s) => s.name.includes('Fearless'))!.status.find((s) => s.cause === 'modeled damage' && s.status === ShipStatus.Destroyed)?.t ?? Infinity;
      const shooter = replay.units.findIndex((u) => u.id === 'fearless');
      expect(replay.packets.filter((p) => p.fromUnit === shooter && p.tLaunch > gone)).toEqual([]);
    }
  });

  it('sends canon results along with a what-if only', () => {
    const run = (what: string | null) => {
      const out: SolveMessage[] = [];
      handleSolve(getBattle('basilisk', what), 'basilisk', (m) => out.push(m), what ? getPack('basilisk') : null);
      return out.at(-1)!;
    };
    expect(run(null)).toMatchObject({ type: 'done', canon: null });
    expect(run('new-dice')).toMatchObject({ type: 'done', canon: { fearless: { crippled: 1 } } });
  });

  it('refuses a what-if that names something the pack lacks', () => {
    const raw = structuredClone(rawPacks().basilisk) as { whatif: { what_ifs: Array<{ remove: string[] }> } };
    raw.whatif.what_ifs[0].remove.push('ghost');
    const r = parsePack(raw as never);
    expect(!r.ok && r.errors.join()).toContain('"ghost" is not an event id');
  });
});
