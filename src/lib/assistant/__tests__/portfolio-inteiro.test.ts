// Portfólio inteiro à vista (01/01/2027): conversas, aprendizados e distância de qualquer imóvel do turno.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PLAN_KEY } from "@/lib/billing/plan";
import { requiresExplicitConfirmation, tapRequired, type PendingAction } from "@/lib/assistant-types";
import { straightLineMeters } from "../tools-portfolio-sight.server";
import { buildAssistantTools, type AssistantToolContext } from "../tools.server";

const plan = vi.hoisted(() => ({ ok: true }));
vi.mock("@/lib/permissions/permission.resolve.server", () => ({
  resolveSubjectSnapshot: async () => ({ subject: { plan: plan.ok ? PLAN_KEY : null } }),
}));

type Row = Record<string, any>;
const conv = (id: string, property_id: string, guest_name: string): Row => ({ id, property_id, guest_name, status: "ai", last_message_at: "2026-12-30T12:00:00Z" });
const msg = (id: string, conversation_id: string, content: string, extra: Row = {}): Row => ({
  id, conversation_id, content, role: "user", sender_type: "guest", is_internal_note: false, created_at: `2026-12-30T12:00:0${id.slice(1)}Z`, ...extra,
});
const learning = (id: string, property_id: string, statement: string, extra: Row = {}): Row => ({
  id, property_id, statement, category: "equipamentos", source: "team_instruction", evidence_refs: [], status: "approved", decided_at: "2026-12-01T00:00:00Z", ...extra,
});
const DATA: Record<string, Row[]> = {
  properties: [
    { id: "p1", name: "Studio 101", owner_id: "dono", lat: -25.5, lng: -54.58 },
    { id: "p2", name: "Casa Aconchegante", owner_id: "dono", lat: -25.51, lng: -54.58 },
    { id: "x9", name: "De outra conta", owner_id: "outro", lat: -25.5, lng: -54.5 },
  ],
  property_chat_conversations: [conv("c1", "p1", "Ana"), conv("c2", "p2", "Bruno"), conv("c9", "x9", "Carla")],
  property_chat_messages: [
    msg("m1", "c1", "Faltou água à noite"),
    msg("m2", "c2", "A água voltou. Meu telefone é 45 99999-8888", { sender_type: "human", role: "assistant" }),
    msg("m3", "c9", "água em outra conta"),
  ],
  guest_ai_learning_entries: [
    learning("l1", "p2", "O portão da garagem é manual."),
    learning("l2", "p2", "Rascunho ainda não aprovado.", { status: "pending" }),
    learning("l3", "x9", "Aprendizado de outra conta."),
    learning("l4", "p2", "Ainda estamos sem energia no prédio.", { evidence_refs: ["decision:9"] }),
  ],
};

const written: string[] = [];
let externalText = { read: false };
function tool(name: string, args: Row, o: { userId?: string; rpc?: Row; fail?: string; omit?: string } = {}): Promise<any> {
  const supabase = {
    rpc: async () => o.rpc ?? { data: true, error: null },
    from(t: string) {
      const join = (r: Row) => (t === "property_chat_messages" ? { ...r, property_chat_conversations: DATA["property_chat_conversations"]!.find((c) => c.id === r.conversation_id) } : r);
      let rows = (DATA[t] ?? []).map(join);
      // `omit`: a conferência das senhas responde sem erro, mas sem um dos imóveis
      const val = (r: Row, c: string) => c.split(".").reduce<any>((a, k) => a?.[k], r);
      let max = Infinity;
      let from = 0;
      const error = t === o.fail ? { message: "x" } : null;
      const out = () => rows.slice(from, Math.min(rows.length, from + max));
      const q: Row = {
        select: (c: string) => {
          if (o.omit && t === "properties" && c.includes("lock_code")) rows = rows.filter((r) => r.id !== o.omit);
          return q;
        },
        order: () => q,
        gte: () => q,
        lte: () => q,
        eq: (c: string, v: unknown) => ((rows = rows.filter((r) => val(r, c) === v)), q),
        in: (c: string, v: unknown[]) => ((rows = rows.filter((r) => v.includes(val(r, c)))), q),
        ilike: (c: string, v: string) => {
          const needle = v.slice(1, -1).toLowerCase();
          rows = rows.filter((r) => String(val(r, c) ?? "").toLowerCase().includes(needle));
          return q;
        },
        like: () => q,
        limit: (n: number) => ((max = n), q),
        range: (a: number, b: number) => ((from = a), (max = b - a + 1), q),
        maybeSingle: async () => ({ data: out()[0] ?? null, error }),
        then: (res: (v: unknown) => unknown) => res({ data: error ? null : out(), error }),
      };
      for (const w of ["insert", "update", "upsert", "delete"]) q[w] = () => (written.push(`${t}:${w}`), q);
      return q;
    },
  };
  const ctx = { supabase, userId: o.userId ?? "dono", propertyIds: ["p1", "p2"], prepared: { current: null }, externalText };
  return buildAssistantTools(ctx as unknown as AssistantToolContext).find((x) => x.name === name)!.execute(args) as Promise<any>;
}

const SEARCH = { termos: ["água"], imovel_ids: null, hospede: null, de: null, ate: null, a_partir_de: null };

describe("portfólio inteiro à vista no painel", () => {
  beforeEach(() => {
    plan.ok = true;
    externalText = { read: false };
    written.length = 0;
  });

  it("acha o que foi dito em qualquer imóvel do turno e nunca de outra conta, com telefone mascarado", async () => {
    const r = await tool("buscar_conversas_portfolio", SEARCH);
    expect(r.mensagens.map((m: Row) => m.imovel).sort()).toEqual(["Casa Aconchegante", "Studio 101"]);
    expect(JSON.stringify(r)).not.toContain("99999-8888");
    expect(JSON.stringify(r)).not.toContain("outra conta");
    expect(externalText.read).toBe(true);
    expect(written).toEqual([]);
  });

  it("imóvel de outra conta pedido pelo modelo não entra", async () => {
    const r = await tool("buscar_conversas_portfolio", { ...SEARCH, imovel_ids: ["x9", "p1"] });
    expect(r.mensagens.map((m: Row) => m.imovel)).toEqual(["Studio 101"]);
  });

  it.each([
    ["sem chat_view", { userId: "membro", rpc: { data: false, error: null } }, true],
    ["permissão não confirmada", { userId: "membro", rpc: { data: null, error: { message: "x" } } }, true],
    ["sem plano", {}, false],
  ])("%s: nenhum texto sai", async (_n, o, planOk) => {
    plan.ok = planOk;
    for (const [name, args] of [
      ["buscar_conversas_portfolio", SEARCH],
      ["ler_conversa_portfolio", { conversaId: "c1", a_partir_de: null }],
    ] as const) {
      const r = await tool(name, args, o);
      expect(r.erro).toBeTruthy();
      expect(JSON.stringify(r)).not.toContain("Faltou");
    }
    expect(externalText.read).toBe(false);
  });

  it("lê a conversa inteira com quem falou; a de outra conta dá a mesma resposta que a inexistente", async () => {
    const ok = await tool("ler_conversa_portfolio", { conversaId: "c2", a_partir_de: null });
    expect(ok.mensagens[0].quem).toBe("equipe");
    const alheia = await tool("ler_conversa_portfolio", { conversaId: "c9", a_partir_de: null });
    const nada = await tool("ler_conversa_portfolio", { conversaId: "zz", a_partir_de: null });
    expect(alheia).toEqual(nada);
  });

  it("aprendizados: só os aprovados e só dos imóveis do turno", async () => {
    const r = await tool("consultar_aprendizados_portfolio", { imovel_ids: null, contem: null, a_partir_de: null });
    expect(r.aprendizados.map((a: Row) => a.texto)).toEqual(["O portão da garagem é manual."]);
  });

  it("senha cadastrada em um imóvel some até da conversa de outro", async () => {
    DATA["properties"]![0]!.lock_code = "Girassol77";
    DATA["property_chat_messages"]!.push(msg("m4", "c2", "água: a senha da outra porta é Girassol77"));
    const r = await tool("ler_conversa_portfolio", { conversaId: "c2", a_partir_de: null });
    expect(JSON.stringify(r)).not.toContain("Girassol77");
    DATA["property_chat_messages"]!.pop();
    delete DATA["properties"]![0]!.lock_code;
  });

  it("sem conseguir conferir as senhas, o texto não sai", async () => {
    const r = await tool("buscar_conversas_portfolio", SEARCH, { fail: "property_playbook_entries" });
    expect(r.mensagens).toHaveLength(2);
    expect(JSON.stringify(r)).not.toContain("Faltou");
    const l = await tool("consultar_aprendizados_portfolio", { imovel_ids: null, contem: null, a_partir_de: null }, { fail: "property_playbook_entries" });
    expect(JSON.stringify(l)).not.toContain("portão");
  });

  it("conferência que volta faltando um imóvel também não solta texto", async () => {
    const r = await tool("buscar_conversas_portfolio", SEARCH, { omit: "p2" });
    expect(r.mensagens).toHaveLength(2);
    expect(JSON.stringify(r)).not.toContain("Faltou");
    expect(JSON.stringify(r)).not.toContain("voltou");
  });

  it("listar conversas e consultar aprendizados não travam as ações do turno", async () => {
    await tool("buscar_conversas_portfolio", { ...SEARCH, termos: null });
    await tool("consultar_aprendizados_portfolio", { imovel_ids: null, contem: null, a_partir_de: null });
    expect(externalText.read).toBe(false);
  });

  it("distância em linha reta entre imóveis", async () => {
    const r = await tool("distancia_entre_imoveis", { origemId: "p1", destino_ids: null });
    expect(r.destinos).toEqual([{ propertyId: "p2", imovel: "Casa Aconchegante", linhaRetaMetros: straightLineMeters({ lat: -25.5, lng: -54.58 }, { lat: -25.51, lng: -54.58 }) }]);
    expect(r.destinos[0].linhaRetaMetros).toBeGreaterThan(1000);
    expect(r.destinos[0].linhaRetaMetros).toBeLessThan(1200);
  });

  it("depois de ler mensagens, nada é gravado sem o toque e a confirmação automática não é ligada", async () => {
    externalText.read = true;
    const r = await tool("definir_confirmacao_automatica", { ativa: true });
    expect(r.erro).toBeTruthy();
    expect(written).toEqual([]);
    const card = { action: { kind: "create_task" } } as unknown as PendingAction;
    expect(requiresExplicitConfirmation(card)).toBe(false);
    expect(requiresExplicitConfirmation(tapRequired(card, true))).toBe(true);
  });
});
