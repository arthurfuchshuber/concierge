// M7.5.61 (etapa 3): o leitor de ocorrências lê a conversa conferida com o cadastro. Valores fictícios.
import { describe, expect, it, vi } from "vitest";
import { SECRET_MARKER as X } from "@/lib/guest-ai/secret-scrub";
import { runIncidentDetector } from "../detector.server";
import { memoryDb, type Row } from "./helpers/memory-db";

const HOUSE = { address: "Rua das Flores, 60", city: "Foz do Iguaçu", archived_at: null };
const PROPS: Row[] = [
  { ...HOUSE, id: "p1", owner_id: "t1", name: "Studio 101", lock_code: "4821" },
  { ...HOUSE, id: "p2", owner_id: "t1", name: "Studio 102", gate_code: "7391" },
  { ...HOUSE, id: "p9", owner_id: "t9", name: "De outra conta", lock_code: "geladeira" },
];
const said = (id: string, minute: string, who: "guest" | "human", content: string): Row => ({
  id, conversation_id: "c1", role: who === "guest" ? "user" : "assistant", sender_type: who, channel: "airbnb",
  is_internal_note: false, content, created_at: `2026-12-26T19:${minute}:00Z`,
});

async function read(messages: Row[], properties: Row[] = PROPS, reason = "Hóspede não entra") {
  let prompt = "";
  const db = memoryDb({
    properties,
    property_playbook_entries: [],
    property_chat_conversations: [{ id: "c1", property_id: "p1", reservation_id: "r1", resolved_at: null, properties: { owner_id: "t1" }, status: "needs_human", assigned_to: null, handoff_reason: reason, handoff_at: "2026-12-26T18:00:01Z", handoff_urgency: "high" }],
    property_chat_messages: messages,
    guest_ai_incidents: [{ id: "i1", conversation_id: "c1", reservation_id: "r1", property_id: "p1", status: "open", severity: "normal", summary: "Não consegue entrar", opened_at: "2026-12-26T18:00:00Z", reopened_count: 0 }],
    guest_ai_human_decisions: [],
    guest_arrival_status: [],
    ai_system_events: [],
  });
  const outcome = await runIncidentDetector({ conversationId: "c1", trigger: "guest" }, {
    db,
    enabled: true,
    now: () => Date.parse("2026-12-26T20:01:00Z"),
    llm: async (m) => {
      prompt = m.map((x) => String(x.content)).join("\n");
      return { ok: true, finishReason: "stop", text: JSON.stringify({ action: "none" }) } as never;
    },
  });
  return { outcome, prompt };
}

describe("leitor de ocorrências", () => {
  it("valor do imóvel e do mesmo endereço não chega ao modelo, nem pelo motivo da fila; o relato chega", async () => {
    const { outcome, prompt } = await read(
      [said("a", "00", "human", "Aperte 4821 e gire."), said("b", "01", "guest", "Tentei 7391 e a geladeira apitou.")],
      PROPS,
      "Aperta 4821 e nada",
    );
    expect(outcome).toEqual({ status: "none" });
    expect(prompt).not.toMatch(/4821|7391/);
    for (const t of [`Aperte ${X} e gire.`, `Tentei ${X} e a geladeira apitou.`, `Aperta ${X} e nada`]) expect(prompt).toContain(t);
  });
  it("valor partido em duas falas seguidas da mesma pessoa também sai", async () => {
    const { prompt } = await read([said("a", "00", "human", "aperte 48"), said("b", "01", "human", "21 e gire"), said("c", "02", "guest", "Não abriu.")]);
    expect(prompt).toContain(`aperte ${X}`);
    expect(prompt).toContain(`${X} e gire`);
  });
  it("cadastro que não pôde ser lido: a leitura segue com o filtro de sempre", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { outcome, prompt } = await read([said("a", "00", "human", "A senha da porta é 4821."), said("b", "01", "guest", "O chuveiro parou.")], []);
    expect(outcome).toEqual({ status: "none" });
    expect(prompt).toContain("O chuveiro parou.");
    expect(prompt).not.toContain("4821");
    expect(warn).toHaveBeenCalledWith("[guest-ai] text_conference_unavailable", "ocorrencias");
    warn.mockRestore();
  });
});
