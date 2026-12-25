/**
 * GRAVADOR ÚNICO DA TRILHA DE AUDITORIA (Fase 5, 08/12/2026).
 *
 * Por que existe: as gravações espalhadas em `audit_logs` falhavam SEMPRE, sem ninguém saber.
 *
 *   1. Usavam colunas que a tabela não tem (`table_name`, `record_id`, `old_data`, `new_data`). As colunas reais
 *      são `entity_type`, `entity_id` e `metadata` (migration 20260628152257).
 *   2. Gravavam com a sessão da pessoa, mas `authenticated` só tem SELECT em `audit_logs` (escrita só pelo
 *      service role; ver o comentário em `properties.functions.ts`).
 *   3. O supabase-js não lança erro de banco: devolve `{ error }`. Um `try/catch` sozinho nunca via a falha.
 *
 * Aqui o formato de chamada continua o de sempre (`table_name`, `record_id`, `old_data`, `new_data`) e é
 * traduzido para as colunas reais; a gravação usa o service role DEPOIS que a ação já foi autorizada e gravada
 * pela sessão da pessoa. `user_id` vem sempre do servidor (`context.userId`), nunca do navegador.
 *
 * Melhor esforço: nunca lança nem aborta a ação do usuário. Falha vira `console.warn` estruturado (etiqueta,
 * ação, tabela, id do registro e código do erro; nunca o conteúdo nem a mensagem do banco, que pode citá-lo).
 */

export type AuditRow = {
  action: string;
  user_id: string | null;
  // E-mail de quem agiu, quando a sessão informa (painel do administrador).
  user_email?: string | null;
  /** Tabela afetada (vira `entity_type`). */
  table_name?: string | null;
  /** Id do registro afetado (vira `entity_id`). */
  record_id?: string | null;
  old_data?: Record<string, unknown> | null;
  new_data?: Record<string, unknown> | null;
  /** Contexto extra (conta, imóvel...). */
  metadata?: Record<string, unknown> | null;
};

type InsertResult = { error: { code?: string; message?: string } | null } | null | undefined;
type AuditClient = { from: (t: string) => { insert: (row: unknown) => PromiseLike<InsertResult> } };

/** Traduz o formato de chamada para as colunas reais de `audit_logs`. */
export function toAuditLogInsert(row: AuditRow) {
  const metadata: Record<string, unknown> = { ...(row.metadata ?? {}) };
  if (row.old_data != null) metadata.old_data = row.old_data;
  if (row.new_data != null) metadata.new_data = row.new_data;
  return {
    action: row.action,
    user_id: row.user_id,
    ...(row.user_email != null ? { user_email: row.user_email } : {}),
    entity_type: row.table_name ?? null,
    entity_id: row.record_id ?? null,
    metadata,
  };
}

/**
 * Grava uma linha de auditoria. Devolve `true` quando gravou; `false` (com aviso no log) quando não.
 * `client` só existe para teste; em produção usa o service role.
 */
export async function writeAuditLog(
  tag: string,
  row: AuditRow,
  client?: AuditClient,
): Promise<boolean> {
  const where = {
    action: row.action,
    table: row.table_name ?? null,
    recordId: row.record_id ?? null,
  };
  try {
    const db: AuditClient =
      client ??
      ((await import("@/integrations/supabase/client.server"))
        .supabaseAdmin as unknown as AuditClient);
    const res = await db.from("audit_logs").insert(toAuditLogInsert(row));
    if (res?.error) {
      console.warn(`[${tag}] falha ao registrar auditoria`, {
        ...where,
        error: res.error.code ?? "sem_codigo",
      });
      return false;
    }
    return true;
  } catch (err) {
    console.warn(`[${tag}] falha ao registrar auditoria`, {
      ...where,
      error: err instanceof Error ? err.name : "erro",
    });
    return false;
  }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type CountClient = { from: (t: string) => any };

/**
 * Quantas linhas de uma ação a PRÓPRIA pessoa tem na trilha numa janela recente (M7.5.10, 17/12/2026). Lê pelo
 * service role porque a política de leitura de `audit_logs` é só de admin: com a sessão de quem não é admin a
 * contagem seria sempre 0. `userId` vem sempre do servidor. Erro, contagem ausente ou exceção ⇒ `null` (quem usa
 * para limitar deve recusar). Uso: limite diário de imagens do Assistente.
 */
export async function countRecentAuditActions(
  userId: string,
  action: string,
  windowMs: number,
  client?: CountClient,
  nowMs: number = Date.now(),
): Promise<number | null> {
  try {
    const db: CountClient =
      client ?? ((await import("@/integrations/supabase/client.server")).supabaseAdmin as unknown as CountClient);
    const { count, error } = await db
      .from("audit_logs")
      .select("id", { count: "exact", head: true })
      .eq("user_id", userId)
      .eq("action", action)
      .gte("created_at", new Date(nowMs - windowMs).toISOString());
    return error || typeof count !== "number" ? null : count;
  } catch {
    return null;
  }
}

// ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────
// INTERFACE ESTREITA DO ASSISTENTE (Pilar 3.2, exceções (d) e (e); parecer do GPT de 17/12/2026, G6.4).
//
// O Assistente do Painel NÃO importa `writeAuditLog` nem `countRecentAuditActions` (a guarda transitiva
// `assistant-service-role-graph.test.ts` recusa). Ele só usa as duas funções abaixo, que:
//  - tiram a identidade do contexto autenticado do servidor (`who.userId`; o chamador não escolhe `user_id`);
//  - gravam só as ações do Assistente (lista fechada) e contam só as imagens geradas pela própria pessoa.
// ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────

/** Ações que o Assistente do Painel grava na trilha (exceção (d)). */
export const ASSISTANT_AUDIT_ACTIONS = [
  "assistant_action_prepared",
  "assistant_action_executed",
  "assistant_image_generated",
  "assistant_credentials_viewed",
  "data.export",
] as const;
export type AssistantAuditAction = (typeof ASSISTANT_AUDIT_ACTIONS)[number];
/** Contexto autenticado do servidor (`ctx` das ferramentas, `context` das server functions). */
export type AssistantAuditIdentity = { readonly userId: string };
export type AssistantAuditEntry = {
  action: AssistantAuditAction;
  table_name: string;
  record_id: string | null;
  metadata?: Record<string, unknown> | null;
};

/** Exceção (d): grava uma ação do Assistente em nome de quem está logado. Ação fora da lista ⇒ não grava. */
export async function writeAssistantAudit(
  who: AssistantAuditIdentity,
  tag: string,
  entry: AssistantAuditEntry,
  client?: AuditClient,
): Promise<boolean> {
  const userId = typeof who?.userId === "string" ? who.userId : "";
  if (!userId || !(ASSISTANT_AUDIT_ACTIONS as readonly string[]).includes(entry.action)) {
    console.warn(`[${tag}] auditoria do Assistente recusada`, { action: entry.action, motivo: userId ? "acao" : "identidade" });
    return false;
  }
  return writeAuditLog(
    tag,
    {
      action: entry.action,
      table_name: entry.table_name,
      record_id: entry.record_id,
      metadata: entry.metadata ?? null,
      user_id: userId,
    },
    client,
  );
}

/** Exceção (e): imagens geradas pela PRÓPRIA pessoa nas últimas 24 h (cota). Falha ⇒ `null` (quem usa recusa). */
export async function countOwnGeneratedImagesLast24h(
  who: AssistantAuditIdentity,
  client?: CountClient,
  nowMs: number = Date.now(),
): Promise<number | null> {
  const userId = typeof who?.userId === "string" ? who.userId : "";
  if (!userId) return null;
  return countRecentAuditActions(userId, "assistant_image_generated", 24 * 3600_000, client, nowMs);
}
