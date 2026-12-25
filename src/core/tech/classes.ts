import { sv } from '../evidence';
import type { Unit } from '../units';
import { DER, MTS, REC, mtsMounts, recMounts } from './sv-helpers';
import type { Hull, MountKey, Mounts, Navy, Role, ShipClass, SV } from './types';

const WEDGE_WHY = 'stress-band geometry is not published; sized for formation clearance (MTS §3.1, §6.1)';
function wedge(offset: number, length: number, width: number, sidewall: number): ShipClass['wedge'] {
  return {
    band_offset: REC(offset, 'km', WEDGE_WHY),
    band_length: REC(length, 'km', WEDGE_WHY),
    band_width: REC(width, 'km', WEDGE_WHY),
    sidewall_offset: REC(sidewall, 'km', 'Weber FAQ 10 km example scaled by hull size (MTS §4.6)'),
  };
}
const WEDGE: Record<'SD' | 'BC' | 'CA' | 'CL' | 'CLAC' | 'LAC', () => ShipClass['wedge']> = {
  SD: () => wedge(12, 40, 30, 10), BC: () => wedge(8, 26, 20, 7), CA: () => wedge(6, 18, 14, 5),
  CL: () => wedge(5, 14, 10, 4), CLAC: () => wedge(12, 36, 28, 9), LAC: () => wedge(2, 6, 4, 1),
};

const DEF_WHY = 'defense constants are not published; calibrated so Fifth Fleet stops about 30% of the Apollo strike (wiki, Battle of Manticore)';
function defense(cmWaves: number, pkCm: number, pdShots: number, pkPd: number): ShipClass['defense'] {
  return {
    cm_waves: REC(cmWaves, 'count', DEF_WHY),
    pk_cm: REC(pkCm, 'ratio', DEF_WHY),
    pd_shots: REC(pdShots, 'count', DEF_WHY),
    pk_pd: REC(pkPd, 'ratio', DEF_WHY),
    control_links: REC(null, 'count', 'telemetry link count not established (MTS Appendix B removes the 128-link claim)'),
  };
}
const RMN_DEF = () => defense(4, 0.6, 6, 0.6);
const RHN_DEF = () => defense(5, 0.62, 7, 0.58);
const LAC_DEF = () => defense(2, 0.4, 4, 0.4);

const DUR = (n: number) => REC(n, 'ratio', 'abstract durability used only to rank damage; scaled from Site A hit points');
const ERA = (y: number, why = 'introduction year not in the MTS; set no later than the scenario year') => REC(y, 'count', why);
const UNK = (unit: Unit, why = 'not established in the MTS') => REC(null, unit, why);
const CYCLE = {
  SD: () => REC(240, 's', 'MTS §3.5 representative 8-Mt SD cycle from standby, applied to this class'),
  MID: () => REC(90, 's', 'assumed between the MTS §3.5 SD and Saganami-C examples'),
  CRUISER: () => REC(60, 's', 'assumed near the MTS §3.5 Saganami-C example'),
  LAC: () => REC(30, 's', 'MTS §3.5 small military vessel minimum, applied'),
};
const NO_PODS = (): [SV, SV, SV] => [DER(0, 'count', 'not a pod-layer hull'), DER(0, 'count', 'not a pod-layer hull'), DER(0, 's', 'not a pod-layer hull')];

interface Spec {
  id: string; name: string; navy: Navy; hull: Hull; role: Role;
  era: SV; mass: SV; dims: [SV, SV, SV]; accel: [SV, SV];
  broadside: Mounts; fore: Mounts; aft: Mounts;
  magazine?: [SV, string | null]; pods?: [SV, SV, SV];
  hyper: SV; wedge: ShipClass['wedge']; walls?: [ShipClass['bow_wall'], ShipClass['stern_wall']];
  defense: ShipClass['defense']; durability: SV;
  keyhole?: ShipClass['keyhole_allowed']; crew?: SV; lacBays?: SV; note: string;
}

function ship(s: Spec): ShipClass {
  const pods = s.pods ?? NO_PODS();
  return {
    id: s.id, name: s.name, navy: s.navy, hull: s.hull, role: s.role,
    era_from: s.era, mass: s.mass, length: s.dims[0], beam: s.dims[1], height: s.dims[2],
    accel_max: s.accel[0], accel_normal: s.accel[1],
    broadside: s.broadside, fore: s.fore, aft: s.aft,
    magazine: s.magazine?.[0] ?? UNK('count'), magazine_model: s.magazine?.[1] ?? null,
    pod_capacity: pods[0], pod_eject_count: pods[1], pod_eject_cycle: pods[2],
    hyper_cycle: s.hyper, wedge: s.wedge,
    bow_wall: s.walls?.[0] ?? 'none', stern_wall: s.walls?.[1] ?? 'none',
    defense: s.defense, durability: s.durability,
    keyhole_allowed: s.keyhole ?? 'none',
    crew: s.crew ?? UNK('count'),
    lac_bays: s.lacBays ?? DER(0, 'count', 'no LAC bays'),
    note: s.note,
  };
}

/** On Basilisk Station (P) and the Honorverse wiki (W), quoted directly rather than through the MTS. */
const OBS = (value: number, unit: Unit, locator: string): SV => sv(value, unit, 'P', 'obs', { locator });
const HVW = (value: number, unit: Unit, locator: string): SV => sv(value, unit, 'W', 'wiki-hv', { locator });
const BASILISK_DEF = 'not published; set so the replay follows On Basilisk Station: no hits from the first ninety-odd missiles, then a few laserheads leak through';
function basiliskDefense(cmWaves: number, pkCm: number, pdShots: number, pkPd: number, why = BASILISK_DEF): ShipClass['defense'] {
  return {
    cm_waves: REC(cmWaves, 'count', why), pk_cm: REC(pkCm, 'ratio', why),
    pd_shots: REC(pdShots, 'count', why), pk_pd: REC(pkPd, 'ratio', why),
    control_links: REC(null, 'count', 'telemetry link count not established'),
  };
}
/** The Short Victorious War (P), quoted directly. */
const SVW = (value: number, unit: Unit, locator: string): SV => sv(value, unit, 'P', 'svw', { locator });
const HANCOCK_DEF = 'not published; set so the replay follows The Short Victorious War: about 22 of 258 missiles get through Task Group Hancock 001, and at least ten of a few dozen reach Malik';
const RMN_1905_DEF = () => basiliskDefense(4, 0.8, 6, 0.55, HANCOCK_DEF);
const PN_1905_DEF = () => basiliskDefense(3, 0.5, 5, 0.4, HANCOCK_DEF);
/** One end's or side's mounts from the wiki's class table; keys the table leaves out are 0. */
const wikiMounts = (locator: string, m: Partial<Record<MountKey, number>>): Mounts =>
  Object.fromEntries((['missile', 'graser', 'laser', 'energy_torpedo', 'cm', 'pd', 'pod_lanes'] as MountKey[]).map((k) => [k, HVW(m[k] ?? 0, 'count', locator)])) as Mounts;
/** Mounts split between broadside and chase when a source gives only the whole ship's total. */
const splitMounts = (from: string, m: Partial<Record<MountKey, number>>): Mounts =>
  Object.fromEntries(Object.entries(recMounts('', {})).map(([k]) => [k, DER(m[k as MountKey] ?? 0, 'count', `${from}; the split between broadsides and ends is assumed`)])) as Mounts;
const RUN_503 = 'ch. 30: the task group runs at 4.93 KPS², 503 g';
const PN_SPLIT = 'average Havenite tonnage from the appendix; armament not published';
const NOT_NAMED = 'class not named in the sources';

const FEARLESS_FIT = 'Fearless\'s refit fit is not tabulated; the wiki says most of the conventional broadside was removed for the grav lance and fourteen small energy torpedo launchers';
const SIRIUS_FIT = 'Q-ship armament not tabulated; the extract calls it a battlecruiser-equivalent broadside with chase batteries, and chapter 30 says her chase fire is twice as heavy as anything Fearless can reply with';

const INVICTUS_SIDE = 'mount counts not in the MTS; Invictus per-side figures assumed';

const LIST: ShipClass[] = [
  ship({
    id: 'invictus', name: 'Invictus-class SD(P)', navy: 'RMN', hull: 'SD(P)', role: 'wall',
    era: MTS(1919, 'count', '§5.2 introduction'), mass: MTS(8_768_500, 't', '§5.2'),
    dims: [MTS(1394, 'm', '§5.2'), MTS(202, 'm', '§5.2'), MTS(188, 'm', '§5.2')],
    accel: [MTS(562.6, 'g', '§5.2 maximum'), MTS(450.1, 'g', '§5.2 normal')],
    broadside: mtsMounts('§5.2 each broadside', { graser: 18, cm: 84, pd: 62 }),
    fore: mtsMounts('§5.2 fore', { graser: 10, cm: 24, pd: 22 }),
    aft: mtsMounts('§5.2 aft', { pod_lanes: 6, graser: 10, cm: 14, pd: 24 }),
    pods: [MTS(1074, 'count', '§5.2 pod stowage'), MTS(6, 'count', '§5.2 ejection cycle'), MTS(12, 's', '§5.2 ejection cycle')],
    hyper: CYCLE.SD(), wedge: WEDGE.SD(), defense: RMN_DEF(), durability: DUR(100), keyhole: 'keyhole-ii',
    note: 'Pod superdreadnought with no broadside missile tubes. Keyhole II fit varies by ship (MTS §5.2): set it on the ship entry. Endwall fit not in the MTS.',
  }),
  ship({
    id: 'medusa', name: 'Medusa-class SD(P)', navy: 'RMN', hull: 'SD(P)', role: 'wall',
    era: ERA(1914, 'Medusa class is not in the MTS; early RMN pod superdreadnought'),
    mass: REC(8_550_000, 't', 'Site A figure, not in the MTS'),
    dims: [UNK('m'), UNK('m'), UNK('m')],
    accel: [REC(502.8, 'g', 'Site A figure, not in the MTS'), DER(402.2, 'g', '80% of the maximum (MTS §3.2 convention)')],
    broadside: recMounts(INVICTUS_SIDE, { graser: 18, cm: 84, pd: 62 }),
    fore: recMounts(INVICTUS_SIDE, { graser: 10, cm: 24, pd: 22 }),
    aft: recMounts(INVICTUS_SIDE, { pod_lanes: 6, graser: 10, cm: 14, pd: 24 }),
    pods: [REC(492, 'count', 'Site A figure, not in the MTS'), REC(6, 'count', 'Invictus rate assumed'), REC(12, 's', 'Invictus rate assumed')],
    hyper: CYCLE.SD(), wedge: WEDGE.SD(), defense: RMN_DEF(), durability: DUR(100), keyhole: 'keyhole',
    note: 'Earlier RMN pod superdreadnought; every figure is a labelled assumption.',
  }),
  ship({
    id: 'sd-conventional', name: 'Conventional SD (Gryphon figures)', navy: 'RMN', hull: 'SD', role: 'wall',
    era: ERA(1905), mass: MTS(8_339_000, 't', '§5.7 Gryphon'),
    dims: [MTS(1371, 'm', '§5.7 Gryphon'), MTS(199, 'm', '§5.7 Gryphon'), MTS(185, 'm', '§5.7 Gryphon')],
    accel: [MTS(402.1, 'g', '§5.7 Gryphon listed', 'setting not established; treated as maximum'), DER(321.7, 'g', '80% of the listed acceleration (MTS §3.2)')],
    broadside: mtsMounts('§5.7 Gryphon per broadside', { missile: 37, laser: 19, graser: 22, energy_torpedo: 8, cm: 28, pd: 30 }),
    fore: recMounts('chase armament not in the MTS', { missile: 4, graser: 4, cm: 8, pd: 10 }),
    aft: recMounts('chase armament not in the MTS', { missile: 2, graser: 4, cm: 8, pd: 10 }),
    hyper: CYCLE.SD(), wedge: WEDGE.SD(), defense: RMN_DEF(), durability: DUR(96),
    note: 'Stands in for Home Fleet\'s 48 conventional SDs; their individual classes are not established.',
  }),
  ship({
    id: 'agamemnon', name: 'Agamemnon-class BC(P)', navy: 'RMN', hull: 'BC(P)', role: 'screen',
    era: ERA(1918), mass: MTS(1_750_750, 't', '§5.7'),
    dims: [MTS(815, 'm', '§5.7'), MTS(118, 'm', '§5.7'), MTS(110, 'm', '§5.7')],
    accel: [DER(692.6, 'g', 'normal 554.1 g taken as 80% of maximum (MTS §3.2)'), MTS(554.1, 'g', '§5.7 normal')],
    broadside: mtsMounts('§5.7 Agamemnon per broadside', { graser: 10, cm: 30, pd: 30 }),
    fore: recMounts('chase armament not in the MTS', { graser: 2, cm: 6, pd: 8 }),
    aft: { ...recMounts('chase armament not in the MTS', { graser: 2, cm: 6, pd: 8 }), pod_lanes: MTS(4, 'count', '§5.7 four ejection lanes') },
    pods: [MTS(360, 'count', '§5.7'), REC(4, 'count', 'one pod per lane per cycle assumed'), REC(12, 's', 'Invictus cycle assumed')],
    hyper: CYCLE.MID(), wedge: WEDGE.BC(), defense: RMN_DEF(), durability: DUR(40), keyhole: 'keyhole',
    note: 'Pod battlecruiser with a typical fourteen-Mk16 pod load (MTS §5.7).',
  }),
  ship({
    id: 'nike', name: 'Nike-class BC', navy: 'RMN', hull: 'BC', role: 'screen',
    era: ERA(1920), mass: MTS(2_519_750, 't', '§5.3'),
    dims: [MTS(1012, 'm', '§5.3'), MTS(129, 'm', '§5.3'), MTS(114, 'm', '§5.3')],
    accel: [MTS(674.3, 'g', '§5.3 maximum'), MTS(539.4, 'g', '§5.3 normal')],
    broadside: mtsMounts('§5.3 each broadside', { missile: 25, graser: 12, cm: 32, pd: 30 }),
    fore: mtsMounts('§5.3 chase entry', { graser: 4, pd: 12 }),
    aft: recMounts('§5.3 chase entry assumed to apply to each end; the MTS asks to confirm', { graser: 4, pd: 12 }),
    magazine: [MTS(6000, 'count', '§5.3'), 'mk16-ddm'],
    hyper: CYCLE.MID(), wedge: WEDGE.BC(), defense: RMN_DEF(), durability: DUR(46), keyhole: 'keyhole',
    crew: MTS(750, 'count', '§5.3'),
    note: 'Conventional large battlecruiser, not a BC(P): 25 tubes and 12 grasers per side (MTS §5.3, Appendix B).',
  }),
  ship({
    id: 'saganami-c', name: 'Edward Saganami-C-class CA', navy: 'RMN', hull: 'CA', role: 'screen',
    era: MTS(1920, 'count', '§5.4 introduction'), mass: MTS(483_000, 't', '§5.4'),
    dims: [MTS(610, 'm', '§5.4'), MTS(74, 'm', '§5.4'), MTS(62, 'm', '§5.4')],
    accel: [MTS(726.2, 'g', '§5.4 maximum'), MTS(580.9, 'g', '§5.4 normal')],
    broadside: mtsMounts('§5.4 each broadside', { missile: 20, graser: 8, cm: 20, pd: 24 }),
    fore: mtsMounts('§5.4 chase entry', { laser: 3, graser: 2, pd: 8 }),
    aft: recMounts('§5.4 chase entry assumed to apply to each end', { laser: 3, graser: 2, pd: 8 }),
    magazine: [MTS(1200, 'count', '§5.4 internal magazine'), 'mk16-ddm'],
    pods: [MTS(40, 'count', '§5.4 external Mk23 flatpack provision'), REC(40, 'count', 'external pods released together'), REC(18, 's', 'one off-bore salvo cycle (MTS §5.4)')],
    hyper: MTS(44.6, 's', '§3.5 Saganami-C'), wedge: WEDGE.CA(), defense: RMN_DEF(), durability: DUR(22),
    crew: MTS(355, 'count', '§5.4 including 140 Marines'),
    note: 'Forty tubes combined, twenty per side. The "128 Apollo links" claim is removed as unverified (MTS Appendix B).',
  }),
  ship({
    id: 'rmn-clac', name: 'RMN CLAC (Covington figures)', navy: 'RMN', hull: 'CLAC', role: 'carrier',
    era: ERA(1915), mass: MTS(6_244_250, 't', '§5.7 Covington'),
    dims: [MTS(1135, 'm', '§5.7 Covington'), MTS(189, 'm', '§5.7 Covington'), MTS(175, 'm', '§5.7 Covington')],
    accel: [MTS(476.7, 'g', '§5.7 Covington maximum'), MTS(381.4, 'g', '§5.7 Covington normal')],
    broadside: recMounts('carrier armament not in the MTS', { cm: 20, pd: 24 }),
    fore: recMounts('carrier armament not in the MTS', { cm: 6, pd: 8 }),
    aft: recMounts('carrier armament not in the MTS', { cm: 6, pd: 8 }),
    hyper: REC(200, 's', 'assumed from the MTS §3.5 SD example scaled by mass'), wedge: WEDGE.CLAC(), defense: RMN_DEF(), durability: DUR(60),
    lacBays: MTS(124, 'count', '§5.7 Covington'),
    note: 'Representative Alliance CLAC; Covington figures stand in for the classes present.',
  }),
  ship({
    id: 'cl-rmn', name: 'RMN light cruiser (representative)', navy: 'RMN', hull: 'CL', role: 'screen',
    era: ERA(1910), mass: UNK('t'), dims: [UNK('m'), UNK('m'), UNK('m')],
    accel: [REC(600, 'g', 'assumed'), DER(480, 'g', '80% of the assumed maximum')],
    broadside: recMounts('light cruiser fit not in the MTS', { missile: 8, laser: 4, cm: 8, pd: 8 }),
    fore: recMounts('light cruiser fit not in the MTS', { cm: 2, pd: 4 }),
    aft: recMounts('light cruiser fit not in the MTS', { cm: 2, pd: 4 }),
    magazine: [REC(300, 'count', 'assumed'), 'mk16-ddm'],
    hyper: CYCLE.CRUISER(), wedge: WEDGE.CL(), defense: RMN_DEF(), durability: DUR(13),
    note: 'Stands in for Home Fleet\'s 26 light cruisers.',
  }),
  ship({
    id: 'harrington-ii', name: 'Honor Harrington II-class SD(P) (GSN)', navy: 'GSN', hull: 'SD(P)', role: 'wall',
    era: ERA(1920), mass: UNK('t'), dims: [UNK('m'), UNK('m'), UNK('m')],
    accel: [REC(560, 'g', 'assumed close to Invictus'), DER(448, 'g', '80% of the assumed maximum')],
    broadside: recMounts('Grayson keeps broadside tubes at the cost of pod volume (MTS §5.7); counts assumed', { missile: 10, graser: 16, cm: 60, pd: 50 }),
    fore: recMounts('counts assumed', { graser: 8, cm: 20, pd: 20 }),
    aft: recMounts('counts assumed', { pod_lanes: 6, graser: 8, cm: 12, pd: 20 }),
    pods: [REC(800, 'count', 'less pod volume than Invictus (MTS §5.7); size assumed'), REC(6, 'count', 'Invictus rate assumed'), REC(12, 's', 'Invictus rate assumed')],
    magazine: [REC(1000, 'count', 'assumed internal magazine for broadside tubes'), 'mk23'],
    hyper: CYCLE.SD(), wedge: WEDGE.SD(), defense: RMN_DEF(), durability: DUR(100), keyhole: 'keyhole-ii',
    note: 'Detailed dimensions are not established (MTS §5.7). Do not copy the Invictus layout beyond the stated assumptions.',
  }),
  ship({
    id: 'ian-sdp', name: 'IAN SD(P) (representative)', navy: 'IAN', hull: 'SD(P)', role: 'wall',
    era: ERA(1920), mass: UNK('t'), dims: [UNK('m'), UNK('m'), UNK('m')],
    accel: [REC(540, 'g', 'assumed'), DER(432, 'g', '80% of the assumed maximum')],
    broadside: recMounts(INVICTUS_SIDE, { graser: 18, cm: 84, pd: 62 }),
    fore: recMounts(INVICTUS_SIDE, { graser: 10, cm: 24, pd: 22 }),
    aft: recMounts(INVICTUS_SIDE, { pod_lanes: 6, graser: 10, cm: 14, pd: 24 }),
    pods: [REC(900, 'count', 'assumed'), REC(6, 'count', 'Invictus rate assumed'), REC(12, 's', 'Invictus rate assumed')],
    hyper: CYCLE.SD(), wedge: WEDGE.SD(), defense: RMN_DEF(), durability: DUR(100), keyhole: 'keyhole',
    note: 'Andermani task force 16 ships; class not established.',
  }),
  ship({
    id: 'shrike-b', name: 'Shrike-B LAC', navy: 'RMN', hull: 'LAC', role: 'lac',
    era: MTS(1915, 'count', '§5.5 new construction from 1915'), mass: MTS(21_250, 't', '§5.5'),
    dims: [MTS(72, 'm', '§5.5'), MTS(20, 'm', '§5.5'), MTS(20, 'm', '§5.5')],
    accel: [MTS(635, 'g', '§5.5 maximum'), MTS(508.4, 'g', '§5.5 normal')],
    broadside: mtsMounts('§5.5 (no broadside weapons)', {}),
    fore: mtsMounts('§5.5 forward', { missile: 4, graser: 1, cm: 4, pd: 6 }),
    aft: mtsMounts('§5.5 aft', { cm: 4, pd: 6 }),
    magazine: [MTS(20, 'count', '§5.5 attack missiles'), 'mk16-ddm'],
    hyper: CYCLE.LAC(), wedge: WEDGE.LAC(), walls: ['none', 'full'], defense: LAC_DEF(), durability: DUR(3),
    note: 'Stern wall fitted from 1915; power does not allow bow and stern walls together (MTS §5.5). 1.5 m graser aperture.',
  }),
  ship({
    id: 'ferret', name: 'Ferret missile LAC (reconstruction)', navy: 'RMN', hull: 'LAC', role: 'lac',
    era: ERA(1918, 'Ferret is not in the MTS'), mass: UNK('t'), dims: [UNK('m'), UNK('m'), UNK('m')],
    accel: [REC(635, 'g', 'Shrike-B hull assumed'), REC(508.4, 'g', 'Shrike-B hull assumed')],
    broadside: recMounts('Ferret fit not in the MTS', {}),
    fore: recMounts('Ferret fit not in the MTS', { missile: 4, cm: 4, pd: 6 }),
    aft: recMounts('Ferret fit not in the MTS', { cm: 4, pd: 6 }),
    magazine: [DER(54, 'count', '16,000 missiles flushed by 300 Ferrets (wiki, Battle of Manticore), rounded up'), 'mk16-ddm'],
    hyper: CYCLE.LAC(), wedge: WEDGE.LAC(), defense: LAC_DEF(), durability: DUR(3),
    note: 'Missile-armed LAC. Only the magazine is derived from canon counts.',
  }),
  ship({
    id: 'katana', name: 'Katana space-superiority LAC', navy: 'GSN', hull: 'LAC', role: 'lac',
    era: ERA(1920), mass: REC(19_500, 't', 'MTS Appendix A provisional'),
    dims: [REC(71, 'm', 'MTS Appendix A provisional'), REC(20, 'm', 'MTS Appendix A provisional'), REC(20, 'm', 'MTS Appendix A provisional')],
    accel: [REC(640.4, 'g', 'MTS Appendix A provisional'), DER(512.3, 'g', '80% of the provisional maximum')],
    broadside: mtsMounts('§5.6 (no broadside weapons)', {}),
    fore: mtsMounts('§5.6 five off-bore Mk31/Mk9 launchers, three heavy PD clusters', { cm: 5, pd: 3 }),
    aft: recMounts('light aft PD; six clusters from MTS Appendix A provisional', { pd: 6 }),
    hyper: CYCLE.LAC(), wedge: WEDGE.LAC(), walls: ['buckler', 'none'], defense: defense(3, 0.5, 6, 0.5), durability: DUR(3),
    note: 'Anti-LAC and fleet missile defense; no anti-ship missiles (MTS §5.6). Two-phase bow buckler.',
  }),
  ship({
    id: 'sovereign-of-space', name: 'Sovereign of Space-class SD(P)', navy: 'RHN', hull: 'SD(P)', role: 'wall',
    era: ERA(1918), mass: MTS(8_750_000, 't', '§5.7'), dims: [UNK('m'), UNK('m'), UNK('m')],
    accel: [MTS(529, 'g', '§5.7 listed', 'setting not established; treated as maximum'), DER(423.2, 'g', '80% of the listed acceleration')],
    broadside: recMounts('defensive mounts not in the MTS; sized for the 30% interception calibration', { graser: 18, cm: 60, pd: 40 }),
    fore: recMounts('mounts not in the MTS', { graser: 10, cm: 12, pd: 12 }),
    aft: { ...recMounts('mounts not in the MTS', { graser: 10, cm: 10, pd: 12 }), pod_lanes: REC(6, 'count', 'lane count assumed from the six-pod cycle') },
    pods: [UNK('count', 'pod stowage not in the MTS'), MTS(6, 'count', '§5.7 six pods per twelve seconds'), MTS(12, 's', '§5.7')],
    hyper: CYCLE.SD(), wedge: WEDGE.SD(), defense: RHN_DEF(), durability: DUR(100),
    note: 'Havenite pod-layer with no broadside attack tubes (MTS §5.7). Second Fleet also towed Donkey pod arrays (wiki).',
  }),
  ship({
    id: 'rhn-bc', name: 'RHN battlecruiser (representative)', navy: 'RHN', hull: 'BC', role: 'screen',
    era: ERA(1915), mass: UNK('t'), dims: [UNK('m'), UNK('m'), UNK('m')],
    accel: [REC(620, 'g', 'assumed'), DER(496, 'g', '80% of the assumed maximum')],
    broadside: recMounts('Havenite BC fit not in the MTS', { missile: 12, graser: 8, cm: 20, pd: 18 }),
    fore: recMounts('Havenite BC fit not in the MTS', { graser: 2, cm: 4, pd: 6 }),
    aft: recMounts('Havenite BC fit not in the MTS', { graser: 2, cm: 4, pd: 6 }),
    magazine: [REC(1500, 'count', 'assumed'), 'mk16-ddm'],
    hyper: CYCLE.MID(), wedge: WEDGE.BC(), defense: RHN_DEF(), durability: DUR(40),
    note: 'Stands in for Second Fleet and Diamato\'s battlecruisers.',
  }),
  ship({
    id: 'rhn-ca', name: 'RHN heavy cruiser (representative)', navy: 'RHN', hull: 'CA', role: 'screen',
    era: ERA(1915), mass: UNK('t'), dims: [UNK('m'), UNK('m'), UNK('m')],
    accel: [REC(650, 'g', 'assumed'), DER(520, 'g', '80% of the assumed maximum')],
    broadside: recMounts('Havenite CA fit not in the MTS', { missile: 10, graser: 4, cm: 12, pd: 12 }),
    fore: recMounts('Havenite CA fit not in the MTS', { cm: 2, pd: 4 }),
    aft: recMounts('Havenite CA fit not in the MTS', { cm: 2, pd: 4 }),
    magazine: [REC(400, 'count', 'assumed'), 'mk16-ddm'],
    hyper: CYCLE.CRUISER(), wedge: WEDGE.CA(), defense: RHN_DEF(), durability: DUR(20),
    note: 'Stands in for Second Fleet\'s heavy cruisers.',
  }),
  ship({
    id: 'rhn-clac', name: 'RHN CLAC (representative)', navy: 'RHN', hull: 'CLAC', role: 'carrier',
    era: ERA(1915), mass: UNK('t'), dims: [UNK('m'), UNK('m'), UNK('m')],
    accel: [REC(450, 'g', 'assumed'), DER(360, 'g', '80% of the assumed maximum')],
    broadside: recMounts('carrier armament not in the MTS', { cm: 16, pd: 20 }),
    fore: recMounts('carrier armament not in the MTS', { cm: 4, pd: 6 }),
    aft: recMounts('carrier armament not in the MTS', { cm: 4, pd: 6 }),
    hyper: REC(200, 's', 'assumed from the MTS §3.5 SD example scaled by mass'), wedge: WEDGE.CLAC(), defense: RHN_DEF(), durability: DUR(55),
    lacBays: DER(200, 'count', 'about 3,200 LACs across 16 CLACs (wiki, Battle of Manticore)'),
    note: 'Stands in for Havenite CLACs.',
  }),
  ship({
    id: 'cimeterre', name: 'Cimeterre LAC', navy: 'RHN', hull: 'LAC', role: 'lac',
    era: ERA(1918), mass: UNK('t'), dims: [UNK('m'), UNK('m'), UNK('m')],
    accel: [REC(600, 'g', 'assumed'), DER(480, 'g', '80% of the assumed maximum')],
    broadside: recMounts('Cimeterre fit not in the MTS', {}),
    fore: recMounts('Cimeterre fit not in the MTS', { missile: 2, graser: 1, cm: 2, pd: 4 }),
    aft: recMounts('Cimeterre fit not in the MTS', { cm: 2, pd: 4 }),
    hyper: CYCLE.LAC(), wedge: WEDGE.LAC(), defense: LAC_DEF(), durability: DUR(2),
    crew: MTS(15, 'count', '§5.7 crew 13 to 15', 'upper bound of the published range'),
    note: 'Fleet-defense LAC; Alpha and Beta variants differ in power, walls and weapons (MTS §5.7).',
  }),
  ship({
    id: 'courageous-gl', name: 'Courageous-class CL, grav lance refit (HMS Fearless)', navy: 'RMN', hull: 'CL', role: 'screen',
    era: HVW(1820, 'count', 'HMS Fearless (CL-56): in service 1820 to 1901 PD'), mass: HVW(88_000, 't', 'Courageous class'),
    dims: [HVW(389, 'm', 'Courageous class'), UNK('m'), UNK('m')],
    accel: [OBS(520, 'g', 'ch. 27 and 29: full emergency power, a steady 520 gravities'), OBS(503, 'g', 'ch. 3: 503 gravities at full military power')],
    broadside: {
      ...recMounts(FEARLESS_FIT, { missile: 2, laser: 2, cm: 2, pd: 4 }),
      energy_torpedo: DER(7, 'count', 'fourteen energy torpedo launchers (W, HMS Fearless) split between the broadsides'),
    },
    fore: recMounts('Courageous chase battery (W: two missile tubes and a 60 cm spinal laser), unchanged by the refit', { missile: 2, laser: 1, cm: 1, pd: 2 }),
    aft: recMounts('the Courageous chase battery is assumed at each end', { missile: 2, laser: 1, cm: 1, pd: 2 }),
    magazine: [REC(60, 'count', 'the extract says fewer than 60 missiles; the wiki says the refit left her short of missiles'), 'rmn-1900'],
    hyper: CYCLE.CRUISER(), wedge: WEDGE.CL(), defense: basiliskDefense(4, 0.8, 6, 0.8), durability: DUR(13),
    crew: REC(null, 'count', 'not established; the 107 dead were more than a third of those aboard (On Basilisk Station ch. 32)'),
    note: 'Experimental test bed: one grav lance (no mount key; it fires as a beam attack) and fourteen energy torpedo launchers in place of most of the broadside. The lance reaches barely 100,000 km under ideal conditions (On Basilisk Station ch. 31).',
  }),
  ship({
    id: 'astra-q', name: 'Q-ship on an Astra-class freighter hull (PMSS Sirius)', navy: 'PN', hull: 'Q', role: 'wall',
    era: ERA(1895, 'Q-ship conversions predate the battle; year not established'),
    mass: REC(null, 't', 'not established; the extract says about 8 million tons, and chapter 30 says a Trumball-class Q-ship was over a million and a half tons smaller'),
    dims: [UNK('m'), UNK('m'), UNK('m')],
    accel: [OBS(410, 'g', 'ch. 27: underway at 410 gravities, impossibly fast for a freighter'), DER(328, 'g', '80% of the observed acceleration (MTS §3.2 convention)')],
    broadside: recMounts(SIRIUS_FIT, { missile: 10, graser: 4, laser: 6, cm: 8, pd: 10 }),
    fore: recMounts(SIRIUS_FIT, { missile: 2, graser: 1, cm: 2, pd: 4 }),
    aft: recMounts(SIRIUS_FIT, { missile: 6, graser: 1, cm: 2, pd: 4 }),
    magazine: [REC(400, 'count', 'Q-ship magazines not established; the extract speaks of extensive reserves'), 'pn-1900'],
    hyper: CYCLE.MID(), wedge: WEDGE.BC(), defense: basiliskDefense(4, 0.75, 6, 0.75), durability: DUR(40),
    note: 'Built as a warship and disguised as an Astra-class freighter (W, PMSS Sirius). Military impellers give her 410 g. Weapon counts are labelled assumptions.',
  }),
  ship({
    id: 'pn-courier', name: 'Havenite embassy courier boat', navy: 'PN', hull: 'CB', role: 'screen',
    era: ERA(1890, 'year not established'), mass: UNK('t'), dims: [UNK('m'), UNK('m'), UNK('m')],
    accel: [REC(500, 'g', 'not given in the novel; a small courier\'s figure assumed'), DER(400, 'g', '80% of the assumed maximum')],
    broadside: recMounts('unarmed courier', {}), fore: recMounts('unarmed courier', {}), aft: recMounts('unarmed courier', {}),
    hyper: CYCLE.LAC(), wedge: WEDGE.LAC(), defense: basiliskDefense(0, 0, 0, 0, 'unarmed courier'), durability: DUR(2),
    note: 'Unarmed. Fearless brushed its wedge in Medusa orbit and wrecked its impeller nodes before the chase (On Basilisk Station ch. 27).',
  }),
  ship({
    id: 'reliant', name: 'Reliant-class BC', navy: 'RMN', hull: 'BC', role: 'screen',
    era: ERA(1902, 'HMS Nike is the newest of the class in 1904; year not established'), mass: SVW(879_000, 't', 'appendix, HMS Nike'),
    dims: [HVW(713, 'm', 'Reliant class'), HVW(91, 'm', 'Reliant class'), HVW(81, 'm', 'Reliant class')],
    accel: [HVW(515.5, 'g', 'Reliant class, maximum'), HVW(488.6, 'g', 'Reliant class, normal')],
    broadside: { ...splitMounts('32 counter-missile tubes and 32 point defense clusters in all (W, Reliant class)', { cm: 13, pd: 13 }),
      missile: SVW(25, 'count', 'appendix'), laser: SVW(8, 'count', 'appendix'), graser: SVW(10, 'count', 'appendix'), energy_torpedo: SVW(2, 'count', 'appendix') },
    fore: { ...splitMounts('32 counter-missile tubes and 32 point defense clusters in all (W, Reliant class)', { cm: 3, pd: 3 }),
      missile: SVW(4, 'count', 'appendix'), laser: SVW(1, 'count', 'appendix'), graser: SVW(2, 'count', 'appendix') },
    aft: { ...splitMounts('32 counter-missile tubes and 32 point defense clusters in all (W, Reliant class)', { cm: 3, pd: 3 }),
      missile: SVW(4, 'count', 'appendix'), laser: SVW(1, 'count', 'appendix'), graser: SVW(2, 'count', 'appendix') },
    magazine: [REC(1500, 'count', 'about 50 missiles a tube assumed'), 'rmn-1900'],
    hyper: CYCLE.MID(), wedge: WEDGE.BC(), defense: RMN_1905_DEF(), durability: DUR(40), crew: HVW(2105, 'count', 'Reliant class'),
    note: 'HMS Nike and her sisters. Her improved compensator let her tow seven missile pods where a Homer managed six (The Short Victorious War ch. 29).',
  }),
  ship({
    id: 'homer', name: 'Homer-class BC', navy: 'RMN', hull: 'BC', role: 'screen',
    era: ERA(1870, 'older than the Reliants; year not established'), mass: HVW(834_000, 't', 'Homer class'),
    dims: [HVW(700, 'm', 'Homer class'), HVW(89, 'm', 'Homer class'), HVW(79, 'm', 'Homer class')],
    accel: [SVW(503, 'g', RUN_503), HVW(490, 'g', 'Homer class, listed')],
    broadside: splitMounts('48 missile tubes, 16 lasers, 20 grasers, 26 counter-missile tubes and 30 point defense clusters in all (W, Homer class)', { missile: 20, laser: 6, graser: 8, cm: 10, pd: 11 }),
    fore: splitMounts('totals from the wiki, Homer class', { missile: 4, laser: 2, graser: 2, cm: 3, pd: 4 }),
    aft: splitMounts('totals from the wiki, Homer class', { missile: 4, laser: 2, graser: 2, cm: 3, pd: 4 }),
    magazine: [REC(1400, 'count', 'about 50 missiles a tube assumed'), 'rmn-1900'],
    hyper: CYCLE.MID(), wedge: WEDGE.BC(), defense: RMN_1905_DEF(), durability: DUR(38), crew: HVW(2013, 'count', 'Homer class'),
    note: 'Achilles, Agamemnon and Cassandra at Hancock. They tow six missile pods each (The Short Victorious War ch. 29).',
  }),
  ship({
    id: 'redoubtable', name: 'Redoubtable-class BC', navy: 'RMN', hull: 'BC', role: 'screen',
    era: ERA(1850, 'the oldest battlecruisers in the squadron; year not established'), mass: HVW(784_750, 't', 'Redoubtable class'),
    dims: [HVW(686, 'm', 'Redoubtable class'), HVW(87, 'm', 'Redoubtable class'), HVW(78, 'm', 'Redoubtable class')],
    accel: [SVW(503, 'g', RUN_503), HVW(491.5, 'g', 'Redoubtable class, listed')],
    broadside: splitMounts('48 missile tubes, 16 lasers, 14 grasers, 30 counter-missile tubes and 26 point defense clusters in all (W, Redoubtable class)', { missile: 20, laser: 6, graser: 5, cm: 12, pd: 10 }),
    fore: splitMounts('totals from the wiki, Redoubtable class', { missile: 4, laser: 2, graser: 2, cm: 3, pd: 3 }),
    aft: splitMounts('totals from the wiki, Redoubtable class', { missile: 4, laser: 2, graser: 2, cm: 3, pd: 3 }),
    magazine: [REC(1400, 'count', 'about 50 missiles a tube assumed'), 'rmn-1900'],
    hyper: CYCLE.MID(), wedge: WEDGE.BC(), defense: RMN_1905_DEF(), durability: DUR(35), crew: HVW(1970, 'count', 'Redoubtable class'),
    note: 'Older and smaller than the Homers: five missile pods is all one can tow (The Short Victorious War ch. 29).',
  }),
  ship({
    id: 'star-knight', name: 'Star Knight-class CA', navy: 'RMN', hull: 'CA', role: 'screen',
    era: HVW(1893, 'count', 'Star Knight class'), mass: HVW(305_250, 't', 'Star Knight class'),
    dims: [HVW(523, 'm', 'Star Knight class'), HVW(63, 'm', 'Star Knight class'), HVW(53, 'm', 'Star Knight class')],
    accel: [HVW(510, 'g', 'Star Knight class, listed'), REC(503, 'g', 'she keeps up with the task group\'s 503 g; the wiki lists one figure, 510 g')],
    broadside: wikiMounts('Star Knight class, broadside', { missile: 12, laser: 6, graser: 4, cm: 8, pd: 8 }),
    fore: wikiMounts('Star Knight class, chase', { missile: 2, graser: 1, cm: 5, pd: 5 }),
    aft: wikiMounts('Star Knight class, chase', { missile: 2, graser: 1, cm: 5, pd: 5 }),
    magazine: [HVW(400, 'count', 'Star Knight class: 400 Mk13 missiles'), 'rmn-1900'],
    hyper: CYCLE.CRUISER(), wedge: WEDGE.CA(), defense: RMN_1905_DEF(), durability: DUR(20), crew: HVW(925, 'count', 'Star Knight class'),
    note: 'Seven of the eight heavy cruisers of Cruiser Squadron 17.',
  }),
  ship({
    id: 'crusader', name: 'Crusader-class CA', navy: 'RMN', hull: 'CA', role: 'screen',
    era: ERA(1850, 'replaced by the Star Knights from 1893; year not established'), mass: HVW(246_500, 't', 'Crusader class'),
    dims: [HVW(487, 'm', 'Crusader class'), HVW(59, 'm', 'Crusader class'), HVW(49, 'm', 'Crusader class')],
    accel: [DER(511.6, 'g', 'the listed 409.3 g taken as 80% of the maximum (MTS §3.2)'), HVW(409.3, 'g', 'Crusader class, listed')],
    broadside: wikiMounts('Crusader and Prince Consort classes, broadside', { missile: 8, laser: 3, graser: 2, cm: 5, pd: 4 }),
    fore: wikiMounts('Crusader class, chase', { missile: 2, laser: 1, cm: 3, pd: 2 }),
    aft: wikiMounts('Crusader class, chase', { missile: 2, laser: 1, cm: 3, pd: 2 }),
    magazine: [REC(400, 'count', 'the Star Knight figure assumed'), 'rmn-1900'],
    hyper: CYCLE.CRUISER(), wedge: WEDGE.CA(), defense: RMN_1905_DEF(), durability: DUR(17), crew: HVW(897, 'count', 'Crusader class'),
    note: 'HMS Crusader leads Cruiser Squadron 17 at Hancock.',
  }),
  ship({
    id: 'apollo-cl', name: 'Apollo-class CL', navy: 'RMN', hull: 'CL', role: 'screen',
    era: ERA(1890, 'in service before 1905; year not established'), mass: HVW(126_000, 't', 'Apollo class'),
    dims: [HVW(438, 'm', 'Apollo class'), HVW(46, 'm', 'Apollo class'), HVW(35, 'm', 'Apollo class')],
    accel: [HVW(517.8, 'g', 'Apollo class, maximum'), HVW(414.2, 'g', 'Apollo class, normal')],
    broadside: wikiMounts('Apollo class, broadside', { missile: 5, laser: 6, cm: 4, pd: 4 }),
    fore: wikiMounts('Apollo class, chase', { missile: 2, laser: 1, cm: 3, pd: 3 }),
    aft: wikiMounts('Apollo class, chase', { missile: 2, laser: 1, cm: 3, pd: 3 }),
    magazine: [REC(250, 'count', 'not established'), 'rmn-1900'],
    hyper: CYCLE.CRUISER(), wedge: WEDGE.CL(), defense: RMN_1905_DEF(), durability: DUR(13), crew: HVW(493, 'count', 'Apollo class'),
    note: 'Arethusa and Anubis were of this class; it stands in for all ten light cruisers at Hancock.',
  }),
  ship({
    id: 'erebus', name: 'Erebus-class minelayer', navy: 'RMN', hull: 'ML', role: 'screen',
    era: ERA(1890, 'in service in 1904 (W); year not established'), mass: UNK('t', 'not published'), dims: [UNK('m', 'not published'), UNK('m', 'not published'), UNK('m', 'not published')],
    accel: [SVW(500, 'g', 'ch. 29: about 4.9 KPS²'), DER(400, 'g', '80% of the observed acceleration (MTS §3.2 convention)')],
    broadside: recMounts('armament not published; light defenses assumed', { cm: 4, pd: 4 }),
    fore: recMounts('armament not published; light defenses assumed', { cm: 2, pd: 2 }),
    aft: recMounts('armament not published; light defenses assumed', { cm: 2, pd: 2 }),
    hyper: CYCLE.CRUISER(), wedge: WEDGE.CA(), defense: RMN_1905_DEF(), durability: DUR(15),
    note: 'Built to lay mines fast, and almost as quick as a battlecruiser (W, Erebus class).',
  }),
  ship({
    id: 'bellerophon', name: 'Bellerophon-class DN', navy: 'RMN', hull: 'DN', role: 'wall',
    era: ERA(1890, 'in service before 1905; year not established'), mass: HVW(6_985_250, 't', 'Bellerophon class'),
    dims: [HVW(1293, 'm', 'Bellerophon class'), HVW(187, 'm', 'Bellerophon class'), HVW(175, 'm', 'Bellerophon class')],
    accel: [SVW(430, 'g', 'ch. 31: Danislav\'s ships accelerate at 430 gravities; the wiki gives the class a maximum of 420.1 g'), HVW(336.1, 'g', 'Bellerophon class, normal')],
    broadside: wikiMounts('Bellerophon class, broadside', { missile: 33, laser: 15, graser: 18, cm: 24, pd: 24 }),
    fore: wikiMounts('Bellerophon class, chase', { missile: 7, laser: 2, graser: 3, cm: 8, pd: 8 }),
    aft: wikiMounts('Bellerophon class, chase', { missile: 7, laser: 2, graser: 3, cm: 8, pd: 8 }),
    magazine: [REC(3000, 'count', 'not established'), 'rmn-1900'],
    hyper: CYCLE.SD(), wedge: WEDGE.SD(), defense: RMN_1905_DEF(), durability: DUR(90),
    note: 'Assumed for Danislav\'s ten dreadnoughts; the novel does not name their class.',
  }),
  ship({
    id: 'rmn-sd-drone', name: 'EW drone imitating a Sphinx-class SD', navy: 'RMN', hull: 'EW', role: 'screen',
    era: ERA(1905, 'first seen at Hancock'), mass: UNK('t', 'not published'), dims: [UNK('m', 'not published'), UNK('m', 'not published'), UNK('m', 'not published')],
    accel: [DER(438.5, 'g', 'ch. 30: 4.3 KPS²'), DER(438.5, 'g', 'ch. 30: 4.3 KPS²')],
    broadside: recMounts('an unarmed drone', {}), fore: recMounts('an unarmed drone', {}), aft: recMounts('an unarmed drone', {}),
    hyper: CYCLE.LAC(), wedge: WEDGE.LAC(), defense: basiliskDefense(0, 0, 0, 0, 'an unarmed drone'), durability: DUR(1),
    note: 'Not a ship. Its emissions and impeller strength match a superdreadnought\'s, so that is what Chin\'s sensors report (The Short Victorious War ch. 30).',
  }),
  ship({
    id: 'nouveau-paris', name: 'Nouveau Paris-class DN', navy: 'PN', hull: 'DN', role: 'wall',
    era: ERA(1880, 'year not established'), mass: SVW(6_331_818, 't', 'appendix: average Havenite dreadnought'),
    dims: [UNK('m', 'not published'), UNK('m', 'not published'), UNK('m', 'not published')],
    accel: [DER(461, 'g', 'ch. 30: 9.45 KPS² of combined change less the task group\'s 4.93 leaves 4.52 KPS²'), DER(368.8, 'g', '80% of the maximum (MTS §3.2 convention)')],
    broadside: recMounts('class armament not published; sized a little under the Bellerophon class', { missile: 30, laser: 14, graser: 16, cm: 20, pd: 20 }),
    fore: recMounts('class armament not published', { missile: 6, laser: 2, graser: 3, cm: 6, pd: 6 }),
    aft: recMounts('class armament not published', { missile: 6, laser: 2, graser: 3, cm: 6, pd: 6 }),
    magazine: [REC(3000, 'count', 'not established'), 'pn-1900'],
    hyper: CYCLE.SD(), wedge: WEDGE.SD(), defense: PN_1905_DEF(), durability: DUR(85),
    note: 'Used for all seven of Chin\'s dreadnoughts. The class name comes from the lead ship; no figures for it are published.',
  }),
  ship({
    id: 'pn-sd', name: 'Havenite SD (average, 1905)', navy: 'PN', hull: 'SD', role: 'wall',
    era: ERA(1880, NOT_NAMED), mass: SVW(8_000_000, 't', 'appendix: average Havenite superdreadnought'), dims: [UNK('m', NOT_NAMED), UNK('m', NOT_NAMED), UNK('m', NOT_NAMED)],
    accel: [REC(400, 'g', 'the RMN\'s Gryphon figure assumed'), DER(320, 'g', '80% of the assumed maximum')],
    broadside: recMounts(PN_SPLIT, { missile: 35, laser: 18, graser: 20, cm: 24, pd: 26 }),
    fore: recMounts(PN_SPLIT, { missile: 6, laser: 2, graser: 4, cm: 8, pd: 8 }),
    aft: recMounts(PN_SPLIT, { missile: 6, laser: 2, graser: 4, cm: 8, pd: 8 }),
    magazine: [REC(3500, 'count', 'not established'), 'pn-1900'],
    hyper: CYCLE.SD(), wedge: WEDGE.SD(), defense: PN_1905_DEF(), durability: DUR(96),
    note: 'Stands in for Rollins\'s 22 superdreadnoughts.',
  }),
  ship({
    id: 'sultan', name: 'Sultan-class BC', navy: 'PN', hull: 'BC', role: 'screen',
    era: ERA(1885, 'later than the Homers (P); year not established'), mass: HVW(859_250, 't', 'Sultan class'),
    dims: [HVW(707, 'm', 'Sultan class'), HVW(90, 'm', 'Sultan class'), HVW(80, 'm', 'Sultan class')],
    accel: [HVW(489.2, 'g', 'Sultan class, listed'), DER(391.4, 'g', '80% of the listed acceleration (MTS §3.2)')],
    broadside: { ...splitMounts('40 counter-missile tubes and 36 point defense clusters in all (W, Sultan class)', { cm: 16, pd: 14 }),
      missile: SVW(20, 'count', 'appendix'), laser: SVW(9, 'count', 'appendix'), graser: SVW(6, 'count', 'appendix') },
    fore: { ...splitMounts('totals from the wiki, Sultan class', { cm: 4, pd: 4 }), missile: SVW(5, 'count', 'appendix'), laser: SVW(2, 'count', 'appendix') },
    aft: { ...splitMounts('totals from the wiki, Sultan class', { cm: 4, pd: 4 }), missile: SVW(5, 'count', 'appendix'), laser: SVW(2, 'count', 'appendix') },
    magazine: [REC(1400, 'count', 'not established'), 'pn-1900'],
    hyper: CYCLE.MID(), wedge: WEDGE.BC(), defense: PN_1905_DEF(), durability: DUR(40),
    note: 'Walid, Sulieman, Malik and Alp Arslan at Hancock.',
  }),
  ship({
    id: 'tiger-pn', name: 'Tiger-class BC', navy: 'PN', hull: 'BC', role: 'screen',
    era: ERA(1870, 'older than the Sultans; year not established'), mass: HVW(770_000, 't', 'Tiger class'),
    dims: [UNK('m', 'not published'), UNK('m', 'not published'), UNK('m', 'not published')],
    accel: [REC(489, 'g', 'the Sultan figure assumed'), DER(391.2, 'g', '80% of the assumed maximum')],
    broadside: recMounts('Tiger fit not published; scaled from the Sultan class by mass', { missile: 18, laser: 8, graser: 5, cm: 14, pd: 12 }),
    fore: recMounts('Tiger fit not published', { missile: 4, laser: 2, cm: 4, pd: 4 }),
    aft: recMounts('Tiger fit not published', { missile: 4, laser: 2, cm: 4, pd: 4 }),
    magazine: [REC(1300, 'count', 'not established'), 'pn-1900'],
    hyper: CYCLE.MID(), wedge: WEDGE.BC(), defense: PN_1905_DEF(), durability: DUR(36),
    note: 'Two of these unnamed ships served with Chin.',
  }),
  ship({
    id: 'sword-ca', name: 'Scimitar-class CA', navy: 'PN', hull: 'CA', role: 'screen',
    era: ERA(1885, 'year not established'), mass: HVW(286_250, 't', 'Sword class'),
    dims: [HVW(512, 'm', 'Sword class'), HVW(62, 'm', 'Sword class'), HVW(52, 'm', 'Sword class')],
    accel: [HVW(510.2, 'g', 'Sword class, listed'), DER(408.2, 'g', '80% of the listed acceleration (MTS §3.2)')],
    broadside: splitMounts('18 missile tubes, 12 lasers, 18 counter-missile tubes and 22 point defense clusters in all (W, Sword class)', { missile: 7, laser: 5, cm: 6, pd: 8 }),
    fore: splitMounts('totals from the wiki, Sword class', { missile: 2, laser: 1, cm: 3, pd: 3 }),
    aft: splitMounts('totals from the wiki, Sword class', { missile: 2, laser: 1, cm: 3, pd: 3 }),
    magazine: [REC(400, 'count', 'not established'), 'pn-1900'],
    hyper: CYCLE.CRUISER(), wedge: WEDGE.CA(), defense: PN_1905_DEF(), durability: DUR(18), crew: HVW(960, 'count', 'Sword class'),
    note: 'Scimitar, Drusus and Khopesh were lost in the minefield. Figures are the Sword class\'s, which the wiki gives for this family.',
  }),
  ship({
    id: 'pn-cl', name: 'Havenite light cruiser (average, 1905)', navy: 'PN', hull: 'CL', role: 'screen',
    era: ERA(1880, NOT_NAMED), mass: SVW(98_870, 't', 'appendix: average Havenite light cruiser'), dims: [UNK('m', NOT_NAMED), UNK('m', NOT_NAMED), UNK('m', NOT_NAMED)],
    accel: [REC(515, 'g', 'close to the RMN\'s Apollo class assumed'), DER(412, 'g', '80% of the assumed maximum')],
    broadside: recMounts(PN_SPLIT, { missile: 5, laser: 4, cm: 4, pd: 4 }),
    fore: recMounts(PN_SPLIT, { missile: 2, laser: 1, cm: 2, pd: 2 }),
    aft: recMounts(PN_SPLIT, { missile: 2, laser: 1, cm: 2, pd: 2 }),
    magazine: [REC(240, 'count', 'not established'), 'pn-1900'],
    hyper: CYCLE.CRUISER(), wedge: WEDGE.CL(), defense: PN_1905_DEF(), durability: DUR(12),
    note: 'Stands in for the light cruisers of both Havenite forces.',
  }),
  ship({
    id: 'pn-dd', name: 'Havenite destroyer (average, 1905)', navy: 'PN', hull: 'DD', role: 'screen',
    era: ERA(1880, NOT_NAMED), mass: SVW(76_400, 't', 'appendix: average Havenite destroyer'), dims: [UNK('m', NOT_NAMED), UNK('m', NOT_NAMED), UNK('m', NOT_NAMED)],
    accel: [REC(520, 'g', 'assumed'), DER(416, 'g', '80% of the assumed maximum')],
    broadside: recMounts(PN_SPLIT, { missile: 4, laser: 3, cm: 3, pd: 3 }),
    fore: recMounts(PN_SPLIT, { missile: 1, laser: 1, cm: 1, pd: 2 }),
    aft: recMounts(PN_SPLIT, { missile: 1, laser: 1, cm: 1, pd: 2 }),
    magazine: [REC(180, 'count', 'not established'), 'pn-1900'],
    hyper: CYCLE.CRUISER(), wedge: WEDGE.CL(), defense: PN_1905_DEF(), durability: DUR(9),
    note: 'Stands in for the destroyers of both Havenite forces.',
  }),
];

export const CLASSES: Record<string, ShipClass> = Object.fromEntries(LIST.map((c) => [c.id, c]));
