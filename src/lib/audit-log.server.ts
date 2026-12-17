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
 * ação, tabela e id do registro; nunca o conteúdo).
 */

export type AuditRow = {
  action: string;
  user_id: string | null;
  /** Tabela afetada (vira `entity_type`). */
  table_name?: string | null;
  /** Id do registro afetado (vira `entity_id`). */
  record_id?: string | null;
  old_data?: Record<string, unknown> | null;
  new_data?: Record<string, unknown> | null;
  /** Contexto extra (conta, imóvel...). */
  metadata?: Record<string, unknown> | null;
};

type InsertResult = { error: { message?: string } | null } | null | undefined;
type AuditClient = { from: (t: string) => { insert: (row: unknown) => PromiseLike<InsertResult> } };

/** Traduz o formato de chamada para as colunas reais de `audit_logs`. */
export function toAuditLogInsert(row: AuditRow) {
  const metadata: Record<string, unknown> = { ...(row.metadata ?? {}) };
  if (row.old_data != null) metadata.old_data = row.old_data;
  if (row.new_data != null) metadata.new_data = row.new_data;
  return {
    action: row.action,
    user_id: row.user_id,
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
        error: res.error.message ?? "erro",
      });
      return false;
    }
    return true;
  } catch (err) {
    console.warn(`[${tag}] falha ao registrar auditoria`, {
      ...where,
      error: err instanceof Error ? err.message : String(err),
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
