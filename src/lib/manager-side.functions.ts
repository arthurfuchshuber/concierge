import { createServerFn, createServerOnlyFn } from "@tanstack/react-start";
import type { ScreenContext } from "@/lib/screen-routine";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { ManagerSide } from "@/lib/assistant/management-fee";

/**
 * LADO DO GESTOR POR PERFIL DO AIRBNB (19/12/2026, decisão do titular). Ninguém digita percentual: a taxa de gestão sai
 * da divisão real do Airbnb em cada reserva, e o lado do gestor é deduzido pelo sistema. Estas funções:
 *  - `listManagerSides`: perfis do Airbnb da conta, com o lado deduzido, o confirmado (quem/quando) e se está pendente.
 *  - `confirmManagerSide`: grava a confirmação (ou a troca) do lado em `manager_side_events` (só acréscimo).
 * Escrita: titular, membro com `clients_manage` ou admin SaaS membro (mesma regra do financeiro do proprietário),
 * conferida no servidor sobre a conta DO PERFIL lido do banco e de novo pela RLS. Auditoria em `audit_logs`.
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnySb = any;

export type ManagerSideRow = {
  airbnbAccountId: string;
  perfil: string;
  ladoDeduzido: ManagerSide | null;
  ladoVigente: ManagerSide | null;
  situacao: "confirmado" | "estimativa_aguardando_confirmacao" | "sem_deducao";
  confirmadoEm: string | null;
  pendente: boolean;
};

export const parseListManagerSides = (i: unknown) =>
  z.object({ ownerId: z.string().uuid().nullable().optional() }).parse(i ?? {});

export const listManagerSides = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseListManagerSides)
  .handler(async ({ data, context }) => runListManagerSides(data, context));

/** Corpo da função acima, fora do server function para a API do ConciergeIA chamar a MESMA rotina da tela. */
export const runListManagerSides = createServerOnlyFn(async (
    data: ReturnType<typeof parseListManagerSides>,
    context: ScreenContext,
  ): Promise<{ perfis: ManagerSideRow[]; pendentes: number }> => {
    const sb = context.supabase as AnySb;
    const { accessiblePropertyIds } = await import("@/lib/dashboard.functions");
    const ids = await accessiblePropertyIds(sb as never, data.ownerId ?? null, context.userId);
    const { loadManagerSides } = await import("@/lib/assistant/management-side.server");
    const out = await loadManagerSides(sb, ids);
    const perfis = out.perfis.map((p) => ({
      airbnbAccountId: p.airbnbAccountId,
      perfil: p.perfil,
      ladoDeduzido: p.status.deducao.side,
      ladoVigente: p.status.side,
      situacao: p.status.situacao,
      confirmadoEm: p.confirmadoEm,
      // pendente = há dedução e ninguém confirmou ainda (sem dedução não há o que confirmar: fica sem gestão)
      pendente: p.status.situacao === "estimativa_aguardando_confirmacao",
    }));
    return { perfis, pendentes: perfis.filter((p) => p.pendente).length };
  },
);

export const parseConfirmManagerSide = (i: unknown) =>
  z.object({ airbnbAccountId: z.string().uuid(), side: z.enum(["host", "cohost"]) }).parse(i);

export const confirmManagerSide = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseConfirmManagerSide)
  .handler(async ({ data, context }) => runConfirmManagerSide(data, context));

/** Corpo da função acima (mesma rotina para a tela e para a API). */
export const runConfirmManagerSide = createServerOnlyFn(async (data: ReturnType<typeof parseConfirmManagerSide>, context: ScreenContext) => {
    const sb = context.supabase as AnySb;
    const userId = context.userId;
    // a conta conferida é a do PERFIL lido do banco (RLS), nunca um valor vindo do navegador
    const { data: acc, error } = await sb
      .from("airbnb_accounts")
      .select("id, owner_id, channex_channel_id")
      .eq("id", data.airbnbAccountId)
      .maybeSingle();
    if (error)
      throw new Error("Não conseguimos conferir este perfil do Airbnb agora. Tente de novo.");
    if (!acc) throw new Error("Perfil do Airbnb não encontrado.");
    const { requireOwnerFinanceWrite } = await import("@/lib/owner-finance-authz.server");
    await requireOwnerFinanceWrite(sb, userId, String(acc.owner_id ?? ""));

    const { loadManagerSides } = await import("@/lib/assistant/management-side.server");
    const { data: lis } = await sb
      .from("property_listing_raw_data")
      .select("property_id")
      .eq("channex_channel_id", acc.channex_channel_id)
      .limit(2000);
    const props = [
      ...new Set(((lis ?? []) as Array<{ property_id: string }>).map((l) => l.property_id)),
    ];
    const atual = (await loadManagerSides(sb, props)).perfis.find(
      (p) => p.airbnbAccountId === acc.id,
    );
    const deduzido = atual?.status.deducao.side ?? null;
    const anterior = atual?.status.situacao === "confirmado" ? atual.status.side : deduzido;
    const action = anterior && anterior !== data.side ? "trocou" : "confirmou";

    const { error: insErr } = await sb.from("manager_side_events").insert({
      account_owner_id: acc.owner_id,
      airbnb_account_id: acc.id,
      side: data.side,
      deduced_side: deduzido,
      action,
      actor_id: userId,
    });
    if (insErr) throw new Error("Não conseguimos salvar a confirmação agora. Tente de novo.");
    const { writeAuditLog } = await import("@/lib/audit-log.server");
    await writeAuditLog("manager-side", {
      action: action === "trocou" ? "manager_side.change" : "manager_side.confirm",
      user_id: userId,
      table_name: "manager_side_events",
      record_id: acc.id,
      metadata: { side: data.side, deduced_side: deduzido, previous_side: anterior },
    });
    return { ok: true as const, action };
  },
);
