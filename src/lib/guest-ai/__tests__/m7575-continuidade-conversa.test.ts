/**
 * M7.5.7.5 GUEST-CONVERSATION-CONTINUITY (17/12/2026): oráculo de regressão do que JÁ existe (sem mudança de código).
 * Cobre só as lacunas apontadas pelo GPT; o resto é referenciado:
 *  - união cronológica de irmãs, mistura recusada, posse humana: central-chat-incident-context.test.ts
 *  - teto de 500 linhas (over_limit), lookup_failed, scope_mismatch no histórico do turno: b21-history-loader.test.ts
 *  - reserva emendada em bloco separado, teto de 12 conversas, nunca por nome: m7571-continuidade-reservas.test.ts
 *  - pendência e retomada depois da equipe: m75-pendencia-validade.test.ts e prompt-principios.test.ts (M7.5.7.4)
 */
import { describe, expect, it } from "vitest";
import type { GuestAiDb } from "@/lib/guest-ai/data/client.server";
import { fetchConversationHistory } from "@/lib/guest-ai/data/history.server";
import { issue } from "@/lib/guest-ai/trust";
import type { ValidatedTurn } from "@/lib/guest-ai/types";
import { CONV, MSG, OTHER_CONV, row } from "./helpers/b21-fixtures";

const SIB = "33333333-3333-4333-8333-333333333333";
const turnOf = (reservationId: string | null) =>
  issue("turn", { surface: "airbnb", conversationId: CONV, messageId: MSG, propertyId: "p1", tenantId: "t1", guestSessionId: "airbnb:1", conversationStatus: "ai", reservationId, guestName: null, messageCreatedAt: null }) as ValidatedTurn;

type Q = { table: string; eq: Array<[string, unknown]>; in: Array<[string, unknown[]]>; limit?: number };
function fakeDb(sib: { data?: unknown; error?: unknown } | "throw", msgs: { data?: unknown; error?: unknown }) {
  const calls: Q[] = [];
  const db: GuestAiDb = {
    from(table: string) {
      const c: Q = { table, eq: [], in: [] };
      calls.push(c);
      const res = () => (table === "property_chat_conversations" ? sib : msgs);
      const q: Record<string, unknown> = {
        select() { return q; },
        abortSignal() { return q; },
        eq(k: string, v: unknown) { c.eq.push([k, v]); return q; },
        in(k: string, v: unknown[]) { c.in.push([k, v]); return q; },
        order() { return q; },
        limit(n: number) {
          c.limit = n;
          const r = res();
          if (r === "throw") return Promise.reject(new Error("rede"));
          return Promise.resolve({ data: r.data ?? null, error: r.error ?? null });
        },
      };
      // a consulta de mensagens com `.in(...)` termina em `.limit`; a de irmãs também
      return q;
    },
  };
  return { db, calls };
}

describe("M7.5.7.5 · continuidade entre conversas da mesma reserva (Chat Central)", () => {
  it("C1 irmãs: só a MESMA reserva e o MESMO imóvel, teto de 12, e o histórico lê turno + irmãs", async () => {
    const { db, calls } = fakeDb({ data: [{ id: CONV }, { id: SIB }] }, { data: [row({ id: MSG }), row({ id: "44444444-4444-4444-8444-444444444444", conversation_id: SIB })] });
    const r = await fetchConversationHistory(turnOf("r1"), { db });
    expect(r.status).toBe("available");
    expect(calls[0]!.table).toBe("property_chat_conversations");
    expect(calls[0]!.eq).toEqual([["reservation_id", "r1"], ["property_id", "p1"]]);
    expect(calls[0]!.limit).toBe(12);
    expect(calls[1]!.in).toEqual([["conversation_id", [CONV, SIB]]]);
    expect(calls[1]!.eq).toContainEqual(["is_internal_note", false]);
  });

  it("C2 sem reserva vinculada: nem consulta irmãs; vale só a conversa do turno (consulta, sem nome nem telefone)", async () => {
    const { db, calls } = fakeDb({ data: [{ id: SIB }] }, { data: [row({ id: MSG })] });
    const r = await fetchConversationHistory(turnOf(null), { db });
    expect(r.status).toBe("available");
    expect(calls.map((c) => c.table)).toEqual(["property_chat_messages"]);
    expect(calls[0]!.eq).toContainEqual(["conversation_id", CONV]);
    expect(calls[0]!.in).toEqual([]);
  });

  it("C3 falha ou erro ao achar irmãs: segue só com a conversa do turno (nunca inventa vínculo)", async () => {
    for (const sib of ["throw", { error: { message: "x" } }, { data: { a: 1 } }] as const) {
      const { db, calls } = fakeDb(sib, { data: [row({ id: MSG })] });
      const r = await fetchConversationHistory(turnOf("r1"), { db });
      expect(r.status).toBe("available");
      expect(calls[1]!.in).toEqual([]);
      expect(calls[1]!.eq).toContainEqual(["conversation_id", CONV]);
    }
  });

  it("C4 mensagem de conversa fora do conjunto (outra reserva ou imóvel) ⇒ scope_mismatch, nunca mistura", async () => {
    const { db } = fakeDb({ data: [{ id: SIB }] }, { data: [row({ id: MSG }), row({ conversation_id: OTHER_CONV })] });
    await expect(fetchConversationHistory(turnOf("r1"), { db })).resolves.toEqual({ status: "unavailable", reason: "scope_mismatch" });
  });

  it("C5 falha ao ler as mensagens do conjunto ⇒ histórico indisponível (fail-closed, sem lista parcial)", async () => {
    const { db } = fakeDb({ data: [{ id: SIB }] }, { error: { message: "x" } });
    await expect(fetchConversationHistory(turnOf("r1"), { db })).resolves.toEqual({ status: "unavailable", reason: "lookup_failed" });
  });

  it("C6 histórico combinado (reserva + irmãs) acima de 500 linhas ⇒ over_limit, sem lista parcial", async () => {
    const rows = Array.from({ length: 501 }, (_, i) => row({ id: i === 0 ? MSG : undefined, conversation_id: i % 2 === 0 ? CONV : SIB, created_at: new Date(Date.UTC(2026, 10, 3, 0, 0, i)).toISOString() }));
    const { db, calls } = fakeDb({ data: [{ id: SIB }] }, { data: rows });
    const r = await fetchConversationHistory(turnOf("r1"), { db });
    expect(r).toEqual({ status: "unavailable", reason: "over_limit" });
    expect(calls[1]!.in).toEqual([["conversation_id", [CONV, SIB]]]);
    expect(calls[1]!.limit).toBe(501);
  });
});
