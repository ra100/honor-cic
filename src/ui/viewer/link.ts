import type { Replay } from '../../core/replay';
import type { ScenarioPack } from '../../core/schema';
import type { ScaleId } from '../../render/scales/types';
import { battleHref } from '../router';
import { followUnitPatch, setFollowing, type ViewerState } from './model';

const SCALE_IDS: readonly ScaleId[] = ['system', 'engagement', 'ship'];

/** The address of what is on screen: the moment, who holds the camera, the view and whose picture it is. */
export function momentHref(pack: ScenarioPack, replay: Replay, s: ViewerState): string {
  const q = new URLSearchParams();
  if (pack.whatIf) q.set('what', pack.whatIf.id);
  if (pack.whatIf?.roll) q.set('roll', String(pack.whatIf.roll));
  if (s.t > 0) q.set('t', String(Math.round(s.t * 10) / 10));
  if (s.camera === 'free') {
    q.set('view', s.scale);
    if (pack.meta.theaters.length > 1) q.set('place', s.theater);
    if (s.scale !== 'ship' && !(s.scale === 'system' ? s.systemFollow : s.follow)) q.set('follow', 'off');
    else if (s.scale !== 'ship' && s.followUnit) q.set('follow', s.followUnit);
    else if (s.scale === 'system') q.set('follow', 'auto');
  }
  if (s.selectedShip !== null) q.set('ship', replay.ships[s.selectedShip].name);
  if (s.perceived.enabled || s.layers.commander) q.set(s.perceived.enabled ? 'sees' : 'compare', s.perceived.side);
  const text = q.toString();
  return battleHref(pack.meta.id) + (text ? `?${text}` : '');
}

/** Reads a moment back from an address. Anything this pack does not know is ignored; null means there is nothing to restore. */
export function momentState(pack: ScenarioPack, replay: Replay, query: string, base: ViewerState): Partial<ViewerState> | null {
  const q = new URLSearchParams(query);
  const out: Partial<ViewerState> = {};
  const t = Number(q.get('t') ?? NaN);
  if (Number.isFinite(t)) out.t = Math.min(replay.duration_s, Math.max(0, t));
  const scale = SCALE_IDS.find((id) => id === q.get('view'));
  if (scale) {
    Object.assign(out, { camera: 'free', scale });
    const follow = q.get('follow');
    const unit = replay.units.find((u) => u.id === follow);
    if (unit) Object.assign(out, followUnitPatch(scale, unit, true));
    else if (follow === 'off' || follow === 'auto') Object.assign(out, setFollowing(scale, follow === 'auto'));
    const place = pack.meta.theaters.find((th) => th.id === q.get('place'));
    if (place) out.theater = place.id;
  }
  const ship = replay.ships.findIndex((s) => s.name === q.get('ship'));
  if (ship >= 0) out.selectedShip = ship;
  const side = pack.meta.sides.find((s) => s.id === (q.get('sees') ?? q.get('compare')));
  if (side) {
    out.perceived = { enabled: q.has('sees'), side: side.id };
    out.layers = { ...base.layers, commander: !q.has('sees') };
  }
  return Object.keys(out).length ? { ...out, intro: false } : null;
}
