import { ShipStatus, type Replay } from '../../core/replay';

/** What can be heard. These are console sounds for events on the plot, not sounds from space. */
export type CueKind = 'launch' | 'intercept' | 'hit' | 'beam' | 'loss' | 'transit' | 'signal';
export interface Cue { kind: CueKind; side: string | null; n: number }

interface TimedCue extends Cue { t: number }

/** Longest stretch of battle played as sound in one frame; a longer one is a jump, which stays silent. */
export const MAX_CUE_SPAN_S = 90;
/** Wall-clock gap between two sounds of one kind, s, so fast playback ticks instead of roaring. */
const GAP_S: Record<CueKind, number> = { launch: 0.16, intercept: 0.07, hit: 0.09, beam: 0.09, loss: 0.18, transit: 0.5, signal: 0.35 };

/** Every audible event of a replay in time order. `side` is who fired, who arrived or who lost the ship. */
export function cueTrack(r: Replay): TimedCue[] {
  const out: TimedCue[] = [];
  const salvos = new Map<string, TimedCue>();
  for (const p of r.packets) {
    const n = p.launched.attack + p.launched.ew;
    const cue = salvos.get(p.salvoId);
    if (cue) cue.n += n;
    else salvos.set(p.salvoId, { t: p.tLaunch, kind: 'launch', side: p.side, n });
  }
  out.push(...salvos.values());
  for (const b of r.beams) {
    const kind = b.kind === 'laserhead' ? 'hit' : b.kind === 'cm-kill' || b.kind === 'pd-kill' ? 'intercept' : b.kind === 'transit' ? 'transit' : 'beam';
    out.push({ t: b.t, kind, side: b.side, n: 1 });
  }
  for (const s of r.ships) for (const x of s.status) if (x.status === ShipStatus.Destroyed) out.push({ t: x.t, kind: 'loss', side: s.side, n: 1 });
  for (const e of r.log) if (e.kind === 'signal') out.push({ t: e.t, kind: 'signal', side: e.side, n: 1 });
  return out.filter((c) => c.t > 0).sort((a, b) => a.t - b.t);
}

/** Cues in (from, to], one per kind and side. A commander hears only what their own side does and loses. */
export function cuesBetween(track: TimedCue[], from: number, to: number, only: string | null = null): Cue[] {
  if (!(to > from) || to - from > MAX_CUE_SPAN_S) return [];
  let lo = 0, hi = track.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (track[mid].t <= from) lo = mid + 1;
    else hi = mid;
  }
  const sums = new Map<string, Cue>();
  for (let i = lo; i < track.length && track[i].t <= to; i++) {
    const { kind, side, n } = track[i];
    if (only !== null && side !== only) continue;
    const key = `${kind}|${side}`;
    const sum = sums.get(key);
    if (sum) sum.n += n;
    else sums.set(key, { kind, side, n });
  }
  return [...sums.values()];
}

/** Loudness 0..1 from how many: one missile is a tick, tens of thousands a surge. */
export const cueLevel = (n: number): number => Math.min(1, 0.25 + Math.log10(Math.max(1, n)) * 0.16);

/** Synthesised sound for the replay; no audio files. Call `start` from a click or key press, as browsers require. */
export class Soundscape {
  private ctx: AudioContext | null = null;
  private out!: AudioNode;
  private hum!: GainNode;
  private noise!: AudioBuffer;
  private readonly track: TimedCue[];
  private readonly last = new Map<CueKind, number>();

  constructor(replay: Replay, private readonly firstSide: string) {
    this.track = cueTrack(replay);
  }

  start(): void {
    if (!this.ctx) this.build();
    void this.ctx?.resume();
  }

  stop(): void {
    void this.ctx?.suspend();
  }

  /** One drawn frame of playback from `from` to `to`, seconds of battle. */
  play(from: number, to: number, only: string | null): void {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    // The hum lasts only while frames keep coming, so a pause or a hidden tab lets it fade.
    this.hum.gain.cancelScheduledValues(now);
    this.hum.gain.setTargetAtTime(0.05, now, 0.4);
    this.hum.gain.setTargetAtTime(0, now + 0.5, 0.25);
    for (const cue of cuesBetween(this.track, from, to, only)) {
      if (now - (this.last.get(cue.kind) ?? -1) < GAP_S[cue.kind]) continue;
      this.last.set(cue.kind, now);
      this.sound(cue, now);
    }
  }

  dispose(): void {
    void this.ctx?.close();
    this.ctx = null;
  }

  private build(): void {
    const ctx = new AudioContext();
    this.ctx = ctx;
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -16;
    limiter.ratio.value = 8;
    const master = ctx.createGain();
    master.gain.value = 0.5;
    master.connect(limiter).connect(ctx.destination);
    this.out = master;
    this.noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = this.noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    this.hum = ctx.createGain();
    this.hum.gain.value = 0;
    this.hum.connect(master);
    for (const hz of [55, 82.6]) {
      const o = ctx.createOscillator();
      o.frequency.value = hz;
      o.connect(this.hum);
      o.start();
    }
  }

  /** A gain that rises to `level` and dies away over `dur`, panned a little to the side it belongs to. */
  private voice(at: number, level: number, attack: number, dur: number, side: string | null): GainNode {
    const ctx = this.ctx!;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, level), at + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    const pan = ctx.createStereoPanner();
    pan.pan.value = side === null ? 0 : side === this.firstSide ? -0.4 : 0.4;
    g.connect(pan).connect(this.out);
    return g;
  }

  private tone(type: OscillatorType, from: number, to: number, at: number, dur: number, into: AudioNode): void {
    const o = this.ctx!.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(from, at);
    o.frequency.exponentialRampToValueAtTime(to, at + dur);
    o.connect(into);
    o.start(at);
    o.stop(at + dur);
  }

  private hiss(filter: BiquadFilterType, from: number, to: number, at: number, dur: number, into: AudioNode): void {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = filter;
    f.frequency.setValueAtTime(from, at);
    f.frequency.exponentialRampToValueAtTime(to, at + dur);
    src.connect(f).connect(into);
    src.start(at, Math.random());
    src.stop(at + dur);
  }

  private sound({ kind, side, n }: Cue, at: number): void {
    const level = cueLevel(n);
    switch (kind) {
      case 'launch':
        this.hiss('bandpass', 300, 1600, at, 0.9, this.voice(at, 0.5 * level, 0.08, 0.9, side));
        this.tone('sine', 90, 45, at, 0.5, this.voice(at, 0.5 * level, 0.02, 0.5, side));
        break;
      case 'intercept': this.tone('triangle', 1900, 1300, at, 0.05, this.voice(at, 0.07 * level, 0.004, 0.05, side)); break;
      case 'hit': this.hiss('highpass', 2600, 900, at, 0.16, this.voice(at, 0.28 * level, 0.004, 0.16, side)); break;
      case 'beam': this.tone('sawtooth', 720, 180, at, 0.22, this.voice(at, 0.14 * level, 0.006, 0.22, side)); break;
      case 'loss':
        this.hiss('lowpass', 700, 60, at, 1.5, this.voice(at, 0.8 * level, 0.01, 1.5, side));
        this.tone('sine', 70, 30, at, 1.2, this.voice(at, 0.8 * level, 0.01, 1.2, side));
        break;
      case 'transit': this.tone('sine', 130, 520, at, 1.4, this.voice(at, 0.22 * level, 0.7, 1.4, side)); break;
      case 'signal':
        for (const [i, hz] of [880, 1175].entries()) this.tone('sine', hz, hz, at + i * 0.13, 0.12, this.voice(at + i * 0.13, 0.12, 0.01, 0.12, null));
        break;
    }
  }
}
