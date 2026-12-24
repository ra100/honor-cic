import { handleSolve, type SolveMessage, type SolveRequest } from '../core/worker/protocol';
import { getBattle, getPack } from '../registry';

const scope = self as unknown as { postMessage(m: SolveMessage): void; onmessage: ((e: MessageEvent<SolveRequest>) => void) | null };
scope.onmessage = (e) => {
  const { id, whatIf, roll } = e.data;
  handleSolve(getBattle(id, whatIf, roll), id, (m) => scope.postMessage(m), whatIf === null ? null : getPack(id));
};
