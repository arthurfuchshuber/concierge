// O QUE A PESSOA PODE FAZER (H6 F3-01, 25/12/2026). A IA preparava o cartão, a pessoa confirmava e só então o servidor
// recusava. Aqui a pergunta é feita antes, à PRÓPRIA trava da gravação: não existe segunda regra de permissão para
// divergir da primeira, e o servidor continua sendo a autoridade na hora de gravar.
//
// Só entram ações em que a trava nega por permissão da PESSOA: não comparecimento e lançamento no financeiro do
// proprietário. Avançar etapa fica de fora: check-in, checkout e limpeza são abertos a quem vê o imóvel (inclusive o
// prestador), e recusar tiraria um trabalho legítimo. Anúncio e calendário ficam de fora: a conferência deles é
// progressiva. Falha de leitura é `nao_confirmado`, nunca recusa: o cartão sai como sempre e a gravação decide.
// (Comentários de linha de propósito: bloco longo em `src/lib/` entra na base do Assistente do Painel.)
import type { SupabaseClient } from "@supabase/supabase-js";
import { requireOperationEditForProperty } from "@/lib/operation-authz.server";
import { requireOwnerFinanceWrite } from "@/lib/owner-finance-authz.server";
import { toolError, type ToolError } from "./tool-errors";

export type Capability = "pode" | "nao_pode" | "nao_confirmado";

// Texto com que as duas travas dizem "a permissão foi lida e é não"; qualquer outro erro é leitura que falhou.
const GATE_DENIED = "Sem permissão para esta ação.";

async function ask(gate: () => Promise<void>): Promise<Capability> {
  try {
    await gate();
    return "pode";
  } catch (e) {
    return e instanceof Error && e.message === GATE_DENIED ? "nao_pode" : "nao_confirmado";
  }
}

type Who = { supabase: unknown; userId: string };

export const canMarkNoShow = (who: Who, propertyId: string): Promise<Capability> =>
  ask(() =>
    requireOperationEditForProperty(who.supabase as SupabaseClient, who.userId, propertyId),
  );

export const canPostOwnerLedger = (who: Who, accountOwnerId: string): Promise<Capability> =>
  ask(() => requireOwnerFinanceWrite(who.supabase as SupabaseClient, who.userId, accountOwnerId));

export const noShowDenied = (): ToolError =>
  toolError(
    "sem_permissao",
    "Esta pessoa não tem permissão para marcar não comparecimento neste imóvel. Quem libera é o titular da conta.",
  );

export const ownerLedgerDenied = (): ToolError =>
  toolError(
    "sem_permissao",
    "Esta pessoa não tem permissão para lançar no financeiro do proprietário deste imóvel. Quem libera é o titular da conta.",
  );

// A trava do não comparecimento é por IMÓVEL; o contexto fala da CONTA inteira. Só dá para generalizar quando falta a
// permissão em si. Quem tem a permissão e não alcança um imóvel específico (administrador do SaaS que também é membro com
// imóveis limitados) não ganha a linha: a ferramenta responde imóvel por imóvel.
async function lacksOperationEdit(who: Who, accountOwnerId: string): Promise<boolean> {
  try {
    const { data, error } = await (who.supabase as SupabaseClient).rpc("has_member_permission", {
      _user_id: who.userId,
      _owner_id: accountOwnerId,
      _permission: "operation_edit",
    });
    return !error && data === false;
  } catch {
    return false;
  }
}

type ScopedProperty = { id: string; name: string | null; owner_id: string };
const MAX_NAMES = 10;

// Fatos para o contexto do turno: o que a pessoa NÃO pode, por conta. Lista vazia quando pode tudo ou quando não deu
// para confirmar, e então o contexto fica igual ao de antes.
export async function loadDeniedActions(
  who: Who,
  properties: readonly ScopedProperty[],
): Promise<string[]> {
  const byAccount = new Map<string, ScopedProperty[]>();
  for (const p of properties) {
    if (!p.owner_id || p.owner_id === who.userId) continue;
    byAccount.set(p.owner_id, [...(byAccount.get(p.owner_id) ?? []), p]);
  }
  const wholeScope =
    byAccount.size === 1 && [...byAccount.values()][0]!.length === properties.length;
  const lines = await Promise.all(
    [...byAccount].map(async ([accountId, props]) => {
      const [noShow, ledger] = await Promise.all([
        canMarkNoShow(who, props[0]!.id),
        canPostOwnerLedger(who, accountId),
      ]);
      const denied = [
        noShow === "nao_pode" && (await lacksOperationEdit(who, accountId))
          ? "marcar não comparecimento"
          : null,
        ledger === "nao_pode"
          ? "lançar despesa ou valor a receber no financeiro do proprietário"
          : null,
      ].filter(Boolean);
      if (!denied.length) return null;
      const names = props
        .slice(0, MAX_NAMES)
        .map((p) => p.name ?? "(sem nome)")
        .join(", ");
      const rest = props.length > MAX_NAMES ? ` e mais ${props.length - MAX_NAMES}` : "";
      const where = wholeScope ? "" : ` (imóveis: ${names}${rest})`;
      return `Sem permissão desta pessoa${where}: ${denied.join("; ")}. Quem libera é o titular da conta.`;
    }),
  );
  return lines.filter((l): l is string => l !== null);
}
