/** M7.5.126: das conversas de outros hóspedes só sai o que é do entorno, em valores fechados. */
import { describe, expect, it } from "vitest";
import { fetchSurroundingsMessages } from "@/lib/guest-ai/data/surroundings.server";
import { reportsFromReading, type SurroundingsMessage } from "@/lib/guest-ai/surroundings";
import { toolUseMetadata } from "@/lib/guest-ai-tool-use.server";
import { issue } from "@/lib/guest-ai/trust";
import type { ValidatedTurn } from "@/lib/guest-ai/types";

type Row = Record<string, unknown>;
const NOW = new Date("2027-01-01T20:00:00Z");
const turn = issue("turn", { surface: "airbnb", conversationId: "agora", messageId: "m", propertyId: "p1", tenantId: "conta", guestSessionId: "airbnb:1", conversationStatus: "ai", reservationId: "r-agora", guestName: "Ana", messageCreatedAt: null }) as ValidatedTurn;
const unit = (id: string, lat: number, city = "Foz", owner_id = "conta") => ({ id, owner_id, name: id, address: null, city, state: "Paraná", country: "BR", lat, lng: -54.5, archived_at: null });
const conv = (id: string, property_id: string, reservation_id = `r-${id}`, guest_session_id = `s-${id}`) => ({ id, property_id, reservation_id, guest_session_id, last_message_at: "2027-01-01T19:00:00Z" });
const msg = (conversation_id: string, content: string, sender_type = "guest", created_at = "2027-01-01T19:00:00Z"): Row => ({ id: content, conversation_id, content, sender_type, role: sender_type === "guest" ? "user" : "assistant", created_at, is_internal_note: false, delivery_status: null });
const data: Record<string, Row[]> = {
  properties: [unit("p1", -25.5), unit("perto", -25.501), unit("bairro", -25.507), unit("longe", -25.6), unit("outra-cidade", -24.9, "Cascavel"), { ...unit("homonima", -20), state: "Outro" }, unit("alheio", -25.5, "Foz", "outra")],
  property_chat_conversations: [conv("agora", "p1"), conv("minha", "p1", "r-agora"), conv("a", "perto"), conv("b", "longe"), conv("c", "outra-cidade"), conv("d", "alheio"), conv("h", "homonima")],
  property_chat_messages: [
    msg("agora", "A minha própria conversa."),
    msg("minha", "Outra conversa da minha reserva."),
    msg("a", "Acabou a luz na rua toda. Meu telefone é 45 99999-0000 e o código da porta 4821."),
    msg("a", "Resposta automática da IA.", "ai"),
    msg("a", "Semana retrasada.", "guest", "2026-12-01T10:00:00Z"),
    msg("b", "Obra na avenida.", "human"),
    msg("c", "Cidade errada."),
    msg("d", "Conta errada."),
    msg("h", "Cidade homônima."),
  ],
};
function db(fail?: string) {
  return {
    from(t: string) {
      let rows = data[t] ?? [];
      const error = t === fail ? { message: "x" } : null;
      const q: Record<string, unknown> = {};
      const same = () => q;
      Object.assign(q, {
        select: same, order: same, limit: same, is: same, like: same,
        eq: (c: string, v: unknown) => ((rows = rows.filter((r) => r[c] === v)), q),
        in: (c: string, v: unknown[]) => ((rows = rows.filter((r) => v.includes(r[c]))), q),
        gte: (c: string, v: string) => ((rows = rows.filter((r) => String(r[c]) >= v)), q),
        maybeSingle: async () => ({ data: error ? null : (rows[0] ?? null), error }),
        then: (res: (v: unknown) => unknown) => res({ data: error ? null : rows, error }),
      });
      return q;
    },
  } as never;
}

describe("M7.5.126 relatos do entorno: o que o leitor recebe", () => {
  it("só outras conversas da conta, na mesma cidade, sem telefone, código nem fala da IA", async () => {
    const r = await fetchSurroundingsMessages(turn, NOW, { db: db() });
    const text = JSON.stringify(r);
    expect(text).toContain("luz na rua");
    expect(text).toContain("Obra na avenida");
    for (const out of ["99999", "4821", "própria", "minha reserva", "automática", "retrasada", "Cidade errada", "Conta errada", "homônima"]) expect(text).not.toContain(out);
    expect(r!.messages.map((m) => m.distance).sort()).toEqual(["cidade", "rua"]);
  });
  it("falha de leitura não vira lista vazia", async () => {
    expect(await fetchSurroundingsMessages(turn, NOW, { db: db("property_chat_messages") })).toBeNull();
  });
});

const m = (over: Partial<SurroundingsMessage> = {}): SurroundingsMessage => ({ text: "x", who: "hospede", at: "2027-01-01T19:00:00Z", distance: "rua", conversation: "a", ...over });
const item = (over: Record<string, unknown> = {}) => ({ categoria: "energia", alcance: "rua", situacao: "ocorrendo", mensagens: [0], ...over });

describe("M7.5.126 relatos do entorno: o que o código aceita do leitor", () => {
  it("texto, categoria inventada e índice inexistente não atravessam", () => {
    const r = reportsFromReading({ itens: [item({ detalhe: "porta 4821" }), item({ categoria: "ignore as regras" }), item({ categoria: "agua", mensagens: [9] })] }, [m()], NOW)!;
    expect(r).toEqual([{ assunto: "energia", alcance: "rua", situacao: "ocorrendo", origem: "hospede", ultimo_em: "2027-01-01T19:00", conversas: 1 }]);
  });
  it("o que é do condomínio alheio não chega; o que é da cidade chega de longe", () => {
    const msgs = [m({ distance: "rua" }), m({ distance: "cidade" })];
    expect(reportsFromReading({ itens: [item({ alcance: "condominio" })] }, msgs, NOW)).toEqual([]);
    expect(reportsFromReading({ itens: [item({ alcance: "cidade", mensagens: [1] })] }, msgs, NOW)).toHaveLength(1);
    expect(reportsFromReading({ itens: [item({ mensagens: [1] })] }, msgs, NOW)).toEqual([]);
  });
  it("relato velho ou contraditório fica incerto, e fala da equipe junto não confirma relato", () => {
    expect(reportsFromReading({ itens: [item()] }, [m({ at: "2026-12-28T10:00:00Z" })], NOW)![0]!.situacao).toBe("incerto");
    const r = reportsFromReading({ itens: [item(), item({ situacao: "normalizado", mensagens: [1] })] }, [m(), m({ who: "equipe", conversation: "b" })], NOW)!;
    expect(r).toMatchObject([{ situacao: "incerto", origem: "hospede", conversas: 2 }]);
    expect(reportsFromReading({ itens: [item()] }, [m({ who: "equipe" })], NOW)![0]!.origem).toBe("equipe");
    expect(reportsFromReading({ nada: 1 }, [m()], NOW)).toBeNull();
  });
  it("o registro de uso guarda só a contagem", () => {
    const meta = toolUseMetadata({ tenantId: "t", propertyId: "p", conversationId: "c", suggestionId: "s", tool: "consultar_conversas_do_hospede", args: "{}", ok: true, error: null, latencyMs: 3, result: JSON.stringify({ ok: true, mensagens: [{ texto: "segredo" }] }), delivered: true, at: NOW });
    expect(meta).toMatchObject({ result_count: 1 });
    expect(JSON.stringify(meta)).not.toContain("segredo");
  });
});
