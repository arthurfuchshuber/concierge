// CONTA (tenant) DE UM USUÁRIO DO PAINEL, para atribuir o custo de chamadas feitas por uma pessoa logada (assistente do
// painel, extração de contrato, transcrição). Regra SEM presunção: quem é dono de imóveis e não participa de outra
// conta ⇒ a própria conta; quem não é dono e participa de exatamente UMA conta ativa ⇒ essa conta; qualquer outro caso
// (várias contas, nenhuma) ⇒ `null`, e o custo fica registrado no nível de plataforma com o motivo explícito.

import type { AiCostContext } from "./ledger";
import type { AiCostOrigin } from "./origins";

type Row = Record<string, unknown>;
interface ReadClient {
  from(table: string): {
    select(cols: string): {
      eq(
        col: string,
        value: string,
      ): {
        eq(col: string, value: string): PromiseLike<{ data: Row[] | null }>;
        limit(n: number): PromiseLike<{ data: Row[] | null }>;
      };
    };
  };
}

const CACHE_MS = 5 * 60_000;
const cache = new Map<string, { at: number; tenant: string | null }>();

export async function tenantOfUser(
  userId: string,
  deps: { db?: ReadClient; now?: () => number } = {},
): Promise<string | null> {
  const now = (deps.now ?? Date.now)();
  const hit = cache.get(userId);
  if (!deps.db && hit && now - hit.at < CACHE_MS) return hit.tenant;
  const db =
    deps.db ??
    ((await import("@/integrations/supabase/client.server"))
      .supabaseAdmin as unknown as ReadClient);
  const [own, memberships] = await Promise.all([
    db.from("properties").select("id").eq("owner_id", userId).limit(1),
    db
      .from("account_members")
      .select("owner_id")
      .eq("member_user_id", userId)
      .eq("status", "active"),
  ]);
  const others = [...new Set((memberships.data ?? []).map((m) => String(m["owner_id"])))].filter(
    (id) => id !== userId,
  );
  const owner = (own.data ?? []).length > 0;
  const tenant =
    owner && others.length === 0 ? userId : !owner && others.length === 1 ? others[0]! : null;
  if (!deps.db) cache.set(userId, { at: now, tenant });
  return tenant;
}

/** Origem do custo de uma chamada feita por uma pessoa logada. Falha de leitura nunca vira atribuição presumida. */
export async function userCostContext(
  origin: AiCostOrigin,
  userId: string,
  deps: { db?: ReadClient } = {},
): Promise<AiCostContext> {
  try {
    const tenantId = await tenantOfUser(userId, deps);
    return tenantId
      ? { origin, tenantId }
      : { origin, unattributedReason: "user_account_not_single" };
  } catch {
    return { origin, unattributedReason: "user_account_lookup_failed" };
  }
}
