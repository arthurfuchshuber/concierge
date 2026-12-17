/**
 * M7.5.2 ACCESS-METHOD · ESCRITA da pendência "cadastrar o código de acesso" (17/12/2026). Só servidor; nunca lança.
 *
 * Fica FORA de `src/lib/guest-ai/` de propósito (aquele módulo é somente leitura); a decisão é da política pura
 * `guest-ai/ops/access-setup.ts`. Grava na mesma tabela das pendências do painel (`tasks`), prioridade ALTA, presa à
 * reserva, com prazo na data do check-in. Nada de push, prestador ou texto ao hóspede.
 * Idempotente por reserva: já existindo a pendência com o mesmo título para esta reserva, em QUALQUER estado
 * (pendente, feita ou cancelada pela equipe), não cria outra ⇒ `exists`. Assim a equipe que concluiu ou dispensou
 * a pendência não a vê renascer a cada mensagem do hóspede.
 */
import type { AccessSetupWriteRequest, AccessSetupWriteResult } from "@/lib/guest-ai/ops/executor.server";

interface Db {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  from(table: string): any;
}

export async function writeAccessSetupTask(
  req: AccessSetupWriteRequest,
  deps: { db?: Db } = {},
): Promise<AccessSetupWriteResult> {
  try {
    const db =
      deps.db ?? ((await import("@/integrations/supabase/client.server")).supabaseAdmin as unknown as Db);
    const { task } = req;
    const existing = await db
      .from("tasks")
      .select("id")
      .eq("account_owner_id", req.accountOwnerId)
      .eq("property_id", req.propertyId)
      .eq("reservation_id", task.reservationId)
      .eq("title", task.title)
      .limit(1);
    if (existing.error) return { ok: false, code: "read_failed" };
    if ((existing.data ?? []).length > 0) return { ok: true, status: "exists" };
    const ins = await db.from("tasks").insert({
      account_owner_id: req.accountOwnerId,
      property_id: req.propertyId,
      reservation_id: task.reservationId,
      auto_link_checkout: false,
      title: task.title,
      description: task.description,
      category: "other",
      priority: "high",
      due_date: task.dueDate,
      show_in_cleaning: false,
      created_by: null,
    });
    if (ins.error) return { ok: false, code: "insert_failed" };
    return { ok: true, status: "created" };
  } catch {
    return { ok: false, code: "write_failed" };
  }
}
