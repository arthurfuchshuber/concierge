import { beforeEach, describe, expect, it, vi } from "vitest";
import { callAs, effectiveWrites, reset, state, type Row } from "./support/h1-memdb";
import { baseTables, ID, P } from "./support/h1-profiles";

/**
 * H1-N1 — CARACTERIZAÇÃO (07/12/2026) de `upsertArrivalStatus` (dashboard.functions.ts). CORRIGIDO na H3-a: a função
 * não muda mais etapa (itens 1 e 2 abaixo); previsão, observação e silenciamento seguem iguais (itens 3 e 4).
 *
 * A mesma server function faz TRÊS coisas diferentes, e a autorização futura precisa separá-las:
 *  1. REVERSÃO de etapa (`status: "pending"` sobre um cartão concluído) — deve seguir a regra de `revertArrival`
 *     (hoje operation_edit; a janela de "desfazer o próprio toque" é a decisão D-F1-C);
 *  2. AVANÇO operacional (`status: "done"`) — deve seguir a regra do avanço (D-F1-A) e as MESMAS travas de negócio
 *     de `runAdvanceArrival` (ex.: não comparecimento bloqueia o check-in);
 *  3. EDIÇÃO de previsão/observação/silenciamento (sem `status`) — não é mudança de etapa e NÃO deve exigir
 *     operation_edit. Aplicar operation_edit à função inteira tiraria da equipe a previsão do dia a dia.
 *
 * `it` = contrato que já vale; `it.fails` = contrato esperado que hoje não vale (gap com ID); `it.todo` = decisão.
 */

vi.mock("@tanstack/react-start", async () => (await import("./support/h1-memdb")).serverFnMock());
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/integrations/supabase/client.server", async () => ({
  supabaseAdmin: (await import("./support/h1-memdb")).client("admin", null),
}));

const D = await import("@/lib/dashboard.functions");

beforeEach(() => reset(baseTables()));

const row = (id: string) => state.tables.guest_arrival_status!.find((r) => r.id === id) as Row;
const upsert = (uid: string, data: Row) => callAs(D.upsertArrivalStatus, data, uid);
const WITH_ACCESS = [P.OWNER_A, P.AGENT_EDIT, P.AGENT_NONE, P.AGENT_PROVIDER] as const;
const NO_ACCESS = [P.OUTSIDER, P.OWNER_B, P.AGENT_INACTIVE] as const;
const NAME: Record<string, string> = {
  [P.OWNER_A]: "titular",
  [P.AGENT_EDIT]: "membro com operation_edit",
  [P.AGENT_NONE]: "membro sem permissão",
  [P.AGENT_PROVIDER]: "prestador",
  [P.OUTSIDER]: "sem vínculo",
  [P.OWNER_B]: "outra conta",
  [P.AGENT_INACTIVE]: "membro inativo",
};

// ---------------------------------------------------------------------------------------------------------------
// H3-a (07/12/2026): upsertArrivalStatus deixou de mudar etapa. `status` saiu do contrato: o validador REAL recusa o
// pedido e, mesmo que alguém chame o handler sem o validador, nada muda de etapa. Reverter é `revertArrival`
// (operation_edit), avançar é `advanceArrival` (com as travas de `runAdvanceArrival`) — os dois têm testes próprios
// em h1-funnel-authz.test.ts e h3a-funnel-server-authz.test.ts. Mudança de contrato pedida na H3-a: antes o titular
// e o membro com operation_edit também revertiam/avançavam por aqui.
const EVERYONE_WITH_ACCESS = [P.OWNER_A, P.AGENT_EDIT, P.AGENT_NONE, P.AGENT_PROVIDER] as const;

describe("H1-N1 · 1. reversão done → pending", () => {
  const revert = { reservationId: ID.RES_A1_DONE, kind: "checkin", status: "pending" };

  it("H3-a · o validador real recusa `status` (qualquer valor), para todos", () => {
    for (const status of ["pending", "done", "no_show", undefined, null])
      expect(() => D.parseUpsertArrivalInput({ ...revert, status }), String(status)).toThrow(
        /A etapa do card não muda por aqui/,
      );
    expect(
      D.parseUpsertArrivalInput({ reservationId: ID.RES_A1_DONE, kind: "checkin", note: "x" }),
    ).toMatchObject({ note: "x" });
  });

  for (const uid of EVERYONE_WITH_ACCESS)
    it(`H1-N1 · ${NAME[uid]} NÃO reverte um check-in concluído por aqui (nem chamando o handler direto)`, async () => {
      expect(() => D.parseUpsertArrivalInput(revert)).toThrow(/etapa/);
      await upsert(uid, revert).catch(() => undefined);
      expect(row("gas-a1-done")).toMatchObject({ status: "done", done_at: "2026-12-05T15:00:00Z" });
    });

  for (const uid of NO_ACCESS)
    it(`${NAME[uid]} não alcança a reserva`, async () => {
      await expect(upsert(uid, revert)).rejects.toThrow(/Reserva não encontrada/);
      expect(effectiveWrites("guest_arrival_status")).toEqual([]);
    });
});

// ---------------------------------------------------------------------------------------------------------------
describe("H1-N1 · 2. avanço pending → done", () => {
  const advance = { reservationId: ID.RES_A1_PENDING, kind: "checkin", status: "done" };

  for (const uid of EVERYONE_WITH_ACCESS)
    it(`H1-N1 · ${NAME[uid]} NÃO conclui o check-in por aqui (avanço é advanceArrival)`, async () => {
      expect(() => D.parseUpsertArrivalInput(advance)).toThrow(/etapa/);
      await upsert(uid, advance).catch(() => undefined);
      expect(row("gas-a1-pending").status).toBe("pending");
      expect(row("gas-a1-pending").done_at).toBeUndefined();
    });

  it("controle: o cartão de não comparecimento existe e é visível ao titular", async () => {
    expect(row("gas-a1-noshow").status).toBe("no_show");
  });
  it("H1-N1 · nem o titular conclui por upsert um check-in marcado como não compareceu (trava do avanço)", async () => {
    const noShow = { reservationId: ID.RES_A1_NOSHOW, kind: "checkin", status: "done" };
    expect(() => D.parseUpsertArrivalInput(noShow)).toThrow(/etapa/);
    await upsert(P.OWNER_A, noShow).catch(() => undefined);
    expect(row("gas-a1-noshow").status).toBe("no_show");
    expect(row("gas-a1-noshow").concluded_at).toBe("2026-12-06T23:00:00Z");
  });

  for (const uid of NO_ACCESS)
    it(`${NAME[uid]} não alcança a reserva`, async () => {
      await expect(upsert(uid, advance)).rejects.toThrow(/Reserva não encontrada/);
      expect(row("gas-a1-pending").status).toBe("pending");
    });
});

// ---------------------------------------------------------------------------------------------------------------
describe("H1-N1 · 3. previsão sem mudança de etapa", () => {
  for (const uid of WITH_ACCESS) {
    it(`${NAME[uid]}: previsão de chegada não muda a etapa nem o done_at, e registra origem/autor`, async () => {
      await expect(
        upsert(uid, {
          reservationId: ID.RES_A1_PENDING,
          kind: "checkin",
          arrivalTimeOverride: "16:30",
          arrivalDateOverride: "2026-12-07",
        }),
      ).resolves.toEqual({ ok: true });
      expect(row("gas-a1-pending")).toMatchObject({
        status: "pending",
        arrival_time_override: "16:30",
        arrival_date_override: "2026-12-07",
        arrival_date_base: "2026-12-07",
        arrival_time_source: "staff",
        manual_created_by: uid,
      });
      expect(row("gas-a1-pending").done_at).toBeUndefined();
    });

    it(`${NAME[uid]}: previsão num cartão CONCLUÍDO não o reabre`, async () => {
      await upsert(uid, {
        reservationId: ID.RES_A1_DONE,
        kind: "checkin",
        arrivalTimeOverride: "18:00",
      });
      expect(row("gas-a1-done")).toMatchObject({ status: "done", done_at: "2026-12-05T15:00:00Z" });
    });
  }

  it("regra de data no servidor vale para todos: check-in previsto antes da reserva é recusado", async () => {
    for (const uid of WITH_ACCESS)
      await expect(
        upsert(uid, {
          reservationId: ID.RES_A1_PENDING,
          kind: "checkin",
          arrivalDateOverride: "2026-12-06",
        }),
      ).rejects.toThrow(/não pode ser antes da data confirmada/);
    expect(effectiveWrites("guest_arrival_status")).toEqual([]);
  });

  for (const uid of NO_ACCESS)
    it(`${NAME[uid]} não edita previsão`, async () => {
      await expect(
        upsert(uid, {
          reservationId: ID.RES_A1_PENDING,
          kind: "checkin",
          arrivalTimeOverride: "16:30",
        }),
      ).rejects.toThrow(/Reserva não encontrada/);
    });

  it.todo(
    "D-F1-A · qual permissão rege a edição de previsão (hoje: qualquer um que vê o imóvel); nunca operation_edit por atacado",
  );
});

// ---------------------------------------------------------------------------------------------------------------
describe("H1-N1 · 4. observação e silenciamento", () => {
  for (const uid of WITH_ACCESS)
    it(`${NAME[uid]}: observação e silenciamento não tocam a etapa`, async () => {
      await upsert(uid, {
        reservationId: ID.RES_A1_DONE,
        kind: "checkin",
        note: "Chave com o porteiro",
        mutedUntil: "2026-12-08T12:00:00.000Z",
      });
      expect(row("gas-a1-done")).toMatchObject({
        status: "done",
        done_at: "2026-12-05T15:00:00Z",
        note: "Chave com o porteiro",
        muted_until: "2026-12-08T12:00:00.000Z",
      });
      // observação sozinha não marca autor/origem de previsão
      expect(row("gas-a1-done").arrival_time_source).toBeUndefined();
    });

  for (const uid of NO_ACCESS)
    it(`${NAME[uid]} não grava observação`, async () => {
      await expect(
        upsert(uid, { reservationId: ID.RES_A1_DONE, kind: "checkin", note: "x" }),
      ).rejects.toThrow(/Reserva não encontrada/);
      expect(row("gas-a1-done").note).toBeUndefined();
    });
});
