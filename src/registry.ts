import { evidenceScore, type EvidenceLabel } from './core/evidence';
import { parsePack, type RawPack, type ScenarioPack } from './core/schema';
import { applyWhatIf } from './core/whatif';
import { TECH, allSourceValues } from './core/tech';
import { formatIssues, validateStatic } from './core/validate';

const jsonFiles = import.meta.glob('/scenarios/*/*.json', { eager: true, import: 'default' }) as Record<string, unknown>;
const noteFiles = import.meta.glob('/scenarios/*/notes.md', { eager: true, query: '?raw', import: 'default' }) as Record<string, string>;

/** Optional catalog picture: scenarios/<id>/cover.jpg, 16:9. */
const coverFiles = import.meta.glob('/scenarios/*/cover.jpg', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;

type FileKey = 'meta' | 'bodies' | 'forces' | 'timeline' | 'whatif';

export function rawPacks(): Record<string, RawPack> {
  const found: Record<string, Partial<Record<FileKey, unknown>> & { notes?: string }> = {};
  for (const [path, data] of Object.entries(jsonFiles)) {
    const m = /\/scenarios\/([^/]+)\/(meta|bodies|forces|timeline|whatif)\.json$/.exec(path);
    if (m) (found[m[1]] ??= {})[m[2] as FileKey] = data;
  }
  for (const [path, text] of Object.entries(noteFiles)) {
    const m = /\/scenarios\/([^/]+)\/notes\.md$/.exec(path);
    if (m) (found[m[1]] ??= {}).notes = text;
  }
  return Object.fromEntries(
    Object.entries(found).map(([id, f]) => [id, { meta: f.meta, bodies: f.bodies, forces: f.forces, timeline: f.timeline, notes: f.notes ?? '', whatif: f.whatif }]),
  );
}

export interface CatalogEntry {
  id: string;
  title: string;
  date: string | null;
  dateEvidence: EvidenceLabel | null;
  year_pd: number | null;
  location: string;
  summary: string;
  stub: boolean;
  starter: boolean;
  cover: string | null;
  sides: Array<{ id: string; name: string; color: string }>;
  whatIfs: Array<{ id: string; title: string }>;
  /** Share of P and W labels across the pack's values and events, 0..1. */
  evidence: number;
  ok: boolean;
  errors: string[];
}

function brokenEntry(id: string, raw: RawPack, errors: string[]): CatalogEntry {
  const meta = (raw.meta ?? {}) as Record<string, unknown>;
  return {
    id,
    title: typeof meta.title === 'string' ? meta.title : id,
    date: null, dateEvidence: null,
    year_pd: typeof meta.year_pd === 'number' ? meta.year_pd : null,
    location: typeof meta.location === 'string' ? meta.location : '',
    summary: '', stub: false, starter: false, cover: null, sides: [], whatIfs: [], evidence: 0, ok: false, errors,
  };
}

export function listScenarios(): CatalogEntry[] {
  return Object.entries(rawPacks())
    .map(([id, raw]): CatalogEntry => {
      const r = parsePack(raw);
      if (!r.ok) return brokenEntry(id, raw, r.errors);
      const p = r.pack;
      const errors = validateStatic(p, TECH).filter((i) => i.severity === 'error');
      if (errors.length) return brokenEntry(id, raw, formatIssues(errors).split('\n'));
      const labels: EvidenceLabel[] = [
        ...allSourceValues({ bodies: p.bodies, units: p.units, events: p.events }).map((x) => x.v.evidence),
        ...p.events.map((e) => e.evidence),
      ];
      return {
        id, title: p.meta.title, date: p.meta.date.value, dateEvidence: p.meta.date.evidence, year_pd: p.meta.year_pd,
        location: p.meta.location, summary: p.meta.summary, stub: p.meta.stub, starter: p.meta.starter,
        cover: coverFiles[`/scenarios/${id}/cover.jpg`] ?? null, sides: p.meta.sides,
        whatIfs: p.whatIfs.map((w) => ({ id: w.id, title: w.title })),
        evidence: evidenceScore(labels), ok: true, errors: [],
      };
    })
    .sort((a, b) => (a.year_pd ?? 9999) - (b.year_pd ?? 9999) || a.title.localeCompare(b.title));
}

/** A pack, or one of its non-canon variations. */
export function getBattle(id: string, whatIf: string | null, roll = 0): ScenarioPack | null {
  const pack = getPack(id);
  return pack && whatIf !== null ? applyWhatIf(pack, whatIf, roll) : pack;
}

export function getPack(id: string): ScenarioPack | null {
  const raw = rawPacks()[id];
  if (!raw) return null;
  const r = parsePack(raw);
  return r.ok ? r.pack : null;
}
