import type { Replay } from '../replay';
import type { ScenarioPack } from '../schema';
import { forceResults, type ForceResult } from '../results';
import { solve } from '../solver/solve';
import { TECH } from '../tech';
import { hasErrors, validateReplay, validateStatic, type Issue } from '../validate';

export type SolveRequest = { type: 'solve'; id: string; whatIf: string | null; roll: number };
/** How each force stood in canon at the moment a what-if ends, to set its losses against. */
export type Canon = Record<string, ForceResult>;
export type SolveMessage =
  | { type: 'progress'; phase: string; fraction: number }
  | { type: 'done'; replay: Replay; issues: Issue[]; canon: Canon | null }
  | { type: 'failed'; issues: Issue[]; message: string };

export function handleSolve(pack: ScenarioPack | null, id: string, post: (m: SolveMessage) => void, canonPack: ScenarioPack | null = null): void {
  if (!pack) {
    post({ type: 'failed', issues: [], message: `Scenario "${id}" was not found or does not parse.` });
    return;
  }
  const staticIssues = validateStatic(pack, TECH);
  if (hasErrors(staticIssues)) {
    post({ type: 'failed', issues: staticIssues, message: 'The scenario pack failed validation.' });
    return;
  }
  try {
    const replay = solve(pack, TECH, (phase, fraction) => post({ type: 'progress', phase, fraction }));
    const issues = [...staticIssues, ...validateReplay(pack, TECH, replay)];
    if (hasErrors(issues)) post({ type: 'failed', issues, message: 'The solved replay failed validation.' });
    else {
      const canon = canonPack && forceResults(canonPack, solve(canonPack, TECH), pack.meta.duration_s);
      post({ type: 'done', replay, issues, canon });
    }
  } catch (e) {
    post({ type: 'failed', issues: staticIssues, message: e instanceof Error ? e.message : String(e) });
  }
}
