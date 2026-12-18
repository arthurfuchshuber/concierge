import { beforeEach, describe, expect, it, vi } from "vitest";
import { client, reset, state } from "./support/h1-memdb";
import { baseTables, P } from "./support/h1-profiles";

/**
 * H1-N2 — CARACTERIZAÇÃO (07/12/2026) de `requireMemberPermission` (member-permissions.server.ts).
 *
 * Duas fontes decidem a mesma pergunta:
 *  - RPC `has_member_permission` (produção, Q5): titular sempre; membro só ATIVO e com linha `granted = true`;
 *    sem linha = false, para TODA permissão;
 *  - caminho de reserva (quando a RPC devolve erro): lê account_members / account_member_permissions com service
 *    role e, sem linha, usa MEMBER_PERMISSION_DEFAULTS — onde library_view, ai_view, chat_view, operation_view e
 *    guests_view são `true`.
 * A solução futura precisa ter UMA fonte de verdade e nunca conceder autoridade por falha de infraestrutura.
 *
 * `it` = contrato que já vale; `it.fails` = contrato esperado que hoje não vale (gap com ID).
 */

vi.mock("@/integrations/supabase/client.server", async () => ({
  supabaseAdmin: (await import("./support/h1-memdb")).client("admin", null),
}));

const { requireMemberPermission } = await import("@/lib/member-permissions.server");

const RPC_DOWN = "permission denied for function has_member_permission";
const DEFAULT_TRUE = [
  "library_view",
  "ai_view",
  "chat_view",
  "operation_view",
  "guests_view",
] as const;
const DEFAULT_FALSE = [
  "library_edit",
  "ai_train",
  "chat_respond",
  "operation_edit",
  "guests_edit",
  "clients_manage",
  "trial_manage",
  "pricing_override",
] as const;

const check = (uid: string, perm: string) =>
  requireMemberPermission(client("user", uid) as never, uid, P.OWNER_A, perm as never);

beforeEach(() => reset(baseTables()));

describe("H1-N2 · RPC funcionando", () => {
  it("permissão ausente ⇒ negada, inclusive as de visualização", async () => {
    for (const perm of [...DEFAULT_TRUE, ...DEFAULT_FALSE])
      await expect(check(P.AGENT_NONE, perm), perm).rejects.toThrow(/Sem permissão/);
  });
  it("concedida ⇒ passa; negada explicitamente ⇒ recusa", async () => {
    await expect(check(P.AGENT_EDIT, "operation_edit")).resolves.toBeUndefined();
    await expect(check(P.AGENT_DENIED, "operation_edit")).rejects.toThrow(/Sem permissão/);
    await expect(check(P.AGENT_DENIED, "operation_view")).rejects.toThrow(/Sem permissão/);
  });
  it("inativo e sem vínculo ⇒ recusa mesmo com linha gravada", async () => {
    await expect(check(P.AGENT_INACTIVE, "operation_edit")).rejects.toThrow(/Sem permissão/);
    await expect(check(P.OUTSIDER, "operation_view")).rejects.toThrow(/Sem permissão/);
  });
  it("titular passa sem consultar nada", async () => {
    state.rpcError = RPC_DOWN;
    state.failSelect = [{ table: "account_members", client: "*" }];
    await expect(check(P.OWNER_A, "operation_edit")).resolves.toBeUndefined();
  });
});

describe("H1-N2 · RPC falhando (caminho de reserva)", () => {
  beforeEach(() => {
    state.rpcError = RPC_DOWN;
  });

  it("permissão ausente, padrão false ⇒ negada", async () => {
    for (const perm of DEFAULT_FALSE)
      await expect(check(P.AGENT_NONE, perm), perm).rejects.toThrow(/Sem permissão/);
  });
  // Fase 53 (18/12/2026): o caminho de reserva passou a usar a mesma regra da função SQL
  // (member-permission-resolver.ts). Membro de papel desconhecido (as fixtures H1 não gravam `role`) só vale
  // linha gravada: o antigo padrão "ver tudo" do caminho de reserva deixou de existir (gap H1-N2 fechado).
  for (const perm of DEFAULT_TRUE)
    it(
      `H1-N2 · permissão ausente (${perm}) ⇒ negada, como na RPC (papel desconhecido não ganha padrão)`,
      async () => {
        await expect(check(P.AGENT_NONE, perm)).rejects.toThrow(/Sem permissão/);
      },
    );
  it("concedida explicitamente ⇒ passa", async () => {
    await expect(check(P.AGENT_EDIT, "operation_edit")).resolves.toBeUndefined();
    await expect(check(P.AGENT_EDIT, "operation_view")).resolves.toBeUndefined();
  });
  it("negada explicitamente ⇒ recusa, inclusive permissão de padrão true", async () => {
    await expect(check(P.AGENT_DENIED, "operation_edit")).rejects.toThrow(/Sem permissão/);
    await expect(check(P.AGENT_DENIED, "operation_view")).rejects.toThrow(/Sem permissão/);
  });
  it("membro inativo ⇒ recusa (a linha gravada não vale)", async () => {
    await expect(check(P.AGENT_INACTIVE, "operation_edit")).rejects.toThrow(/Sem permissão/);
    await expect(check(P.AGENT_INACTIVE, "operation_view")).rejects.toThrow(/Sem permissão/);
  });
  it("usuário sem vínculo ⇒ recusa, inclusive permissão de padrão true", async () => {
    for (const perm of DEFAULT_TRUE)
      await expect(check(P.OUTSIDER, perm), perm).rejects.toThrow(/Sem permissão/);
  });
  it("falha ao ler account_members ⇒ recusa (falha fechada)", async () => {
    state.failSelect = [{ table: "account_members", client: "admin" }];
    await expect(check(P.AGENT_EDIT, "operation_edit")).rejects.toThrow(/Não foi possível validar/);
    await expect(check(P.AGENT_NONE, "operation_view")).rejects.toThrow(/Não foi possível validar/);
  });
  it("falha ao ler account_member_permissions ⇒ recusa (falha fechada)", async () => {
    state.failSelect = [{ table: "account_member_permissions", client: "admin" }];
    await expect(check(P.AGENT_EDIT, "operation_edit")).rejects.toThrow(/Não foi possível validar/);
    await expect(check(P.AGENT_NONE, "operation_view")).rejects.toThrow(/Não foi possível validar/);
  });
  it.todo(
    "H1-N2 · uma única fonte de verdade: o caminho de reserva não pode decidir diferente da RPC",
  );
});
