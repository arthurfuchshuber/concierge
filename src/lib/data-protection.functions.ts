// PROTEÇÃO DE DADOS NO PAINEL (Fase 48, 13/12/2026): trilha de auditoria das ações de privacidade feitas na tela.
// O `user_id` vem sempre do servidor (`context.userId`); a tela só diz O QUE foi revelado, nunca o valor.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const RevealInput = z.object({
  entityType: z.string().trim().min(1).max(60).regex(/^[a-z0-9_.:-]+$/i),
  entityId: z.string().trim().min(1).max(120),
  field: z.string().trim().min(1).max(60).regex(/^[a-z0-9_.:-]+$/i),
});

/** Grava `pii.reveal` (quem revelou qual campo de qual registro) antes de a tela mostrar o dado inteiro. */
export const auditPiiReveal = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => RevealInput.parse(i))
  .handler(async ({ data, context }) => {
    const { writeAuditLog } = await import("@/lib/audit-log.server");
    const ok = await writeAuditLog("pii-reveal", {
      action: "pii.reveal",
      user_id: context.userId,
      table_name: data.entityType,
      record_id: data.entityId,
      metadata: { field: data.field },
    });
    return { ok };
  });

/** Grava `auth.revoke_other_sessions` depois que a tela encerrou as outras sessões da pessoa. */
export const auditRevokeOtherSessions = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { writeAuditLog } = await import("@/lib/audit-log.server");
    const ok = await writeAuditLog("revoke-sessions", {
      action: "auth.revoke_other_sessions",
      user_id: context.userId,
      table_name: "auth.sessions",
      record_id: context.userId,
      metadata: { user_id: context.userId, scope: "others" },
    });
    return { ok };
  });
