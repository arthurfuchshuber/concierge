// Livro de custos em memória para os testes: guarda o que foi aberto e liquidado, na ordem, e permite forçar respostas.
import type {
  AiCostLedger,
  AttemptOpenInput,
  AttemptOpenResult,
  AttemptSettleInput,
} from "../ledger";

export interface RecordingLedger extends AiCostLedger {
  opened: AttemptOpenInput[];
  settled: AttemptSettleInput[];
}

export function recordingLedger(
  answer?: (i: AttemptOpenInput) => AttemptOpenResult | null,
): RecordingLedger {
  const opened: AttemptOpenInput[] = [];
  const settled: AttemptSettleInput[] = [];
  return {
    opened,
    settled,
    async open(i) {
      opened.push(i);
      return answer?.(i) ?? { kind: "opened", attemptId: `att-${opened.length}` };
    },
    async settle(i) {
      settled.push(i);
    },
  };
}
