// Resultado REAL de uma ação confirmada no Assistente do Painel (M5.1/M5.5 e H6 F3-03, 25/12/2026). Puro, sem rede.
// Antes a tela dizia "feito" para tudo: também quando outra pessoa já tinha concluído a etapa, e um lote que falhava
// no meio não deixava registro do que chegou a ser criado.
import type { PendingAction } from "@/lib/assistant-types";

export const ACTION_RESULTS = ["done", "already_done", "partial"] as const;
export type ActionOutcome = {
  result: (typeof ACTION_RESULTS)[number];
  // Ids dos registros devolvidos pelo servidor (até 50).
  recordIds: string[];
  // Só em lote: quantos entraram, de quantos, e o que faltou (nomes, para a pessoa).
  done?: number;
  total?: number;
  failed?: string[];
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Lê o que a função da tela devolveu. Sem sinal de "já estava", é feito.
export function outcomeOf(response: unknown): ActionOutcome {
  const r = (response && typeof response === "object" ? response : {}) as { id?: unknown; alreadyDone?: unknown };
  return {
    result: r.alreadyDone === true ? "already_done" : "done",
    recordIds: typeof r.id === "string" && UUID.test(r.id) ? [r.id] : [],
  };
}

// Lote: nada entrou ⇒ `null` (é erro, a pessoa pode repetir); entrou parte ⇒ parcial.
export function batchOutcome(ids: string[], total: number, failed: string[]): ActionOutcome | null {
  const done = total - failed.length;
  if (total > 0 && done <= 0) return null;
  return {
    result: failed.length ? "partial" : "done",
    recordIds: ids.filter((id) => UUID.test(id)).slice(0, 50),
    done,
    total,
    failed,
  };
}

// Frase para a pessoa e para o histórico.
export function outcomeText(label: string, o: ActionOutcome): string {
  if (o.result === "partial")
    return `Criei em ${o.done} de ${o.total}. Não consegui em: ${(o.failed ?? []).join(", ")}.`;
  if (o.result === "already_done") return label ? `${label}: já estava concluído.` : "Já estava concluído.";
  return label ? `${label} — feito.` : "Feito.";
}

// Registro que já existia e foi alterado: o id vem da própria ação confirmada.
function targetIds(p: PendingAction): string[] {
  const x = p.action.payload as Record<string, unknown>;
  const many = Array.isArray(x["taskIds"]) ? (x["taskIds"] as unknown[]) : [];
  return [x["taskId"], x["blockId"], x["logId"], x["reservationId"], ...many]
    .filter((v): v is string => typeof v === "string" && UUID.test(v))
    .slice(0, 50);
}

// O que segue para o registro: tipo, resultado e ids. Nunca os nomes nem o conteúdo da ação.
export function outcomeRecord(p: PendingAction, o: ActionOutcome) {
  return {
    actionId: p.actionId ?? null,
    kind: p.action.kind,
    result: o.result,
    recordIds: o.recordIds.length ? o.recordIds : targetIds(p),
    ...(o.total !== undefined ? { done: o.done, total: o.total } : {}),
  };
}
