import { describe, expect, it } from "vitest";
import { decisionRuleStatement, decisionOptionChosen } from "../guest-ai-decision-rule";

const opt = (id: string, ai_intent: string, label = id) => ({ id, label, variant: "secondary", ai_intent }) as never;
const base = { question_text: "O hóspede pediu **late check-out** às 14h.", status: "decided" as const };

describe("consolidação da decisão humana", () => {
  it("a regra descreve situação e conduta, sem negrito", () => {
    const s = decisionRuleStatement({ ...base, options: [opt("a", "charge", "Cobrar meia diária")], decided_option_id: "a" });
    expect(s).toContain("late check-out");
    expect(s).toContain("Cobrar meia diária");
    expect(s).not.toContain("**");
  });
  it("assumir a conversa, decisão pendente ou sem opção não geram regra", () => {
    expect(decisionRuleStatement({ ...base, options: [opt("assume", "assume")], decided_option_id: "assume" })).toBeNull();
    expect(decisionOptionChosen({ options: [opt("a", "charge")], decided_option_id: "a", status: "pending" })).toBeNull();
    expect(decisionRuleStatement({ ...base, options: [], decided_option_id: null })).toBeNull();
  });
});

// ─────────────── consolidação: pontual × regra e os 4 escopos (02/12/2026) ───────────────
import { consolidateDecision, type ConsolidateDeps } from "../guest-ai-decision-rule.server";
import { buildDecisionOptions } from "../guest-ai-decision";

function deps(opts: { approve?: boolean; owned?: string[] } = {}) {
  const audits: Array<Record<string, unknown>> = [];
  const proposed: string[] = [];
  const scoped: Array<{ entryId: string; scope: string }> = [];
  const decision = {
    id: "d1",
    property_id: "p1",
    conversation_id: "c1",
    trigger_message_id: "m1",
    kind: "guest_substitution",
    question_text: "**Troca de hóspede**: titular quer enviar o irmão no lugar dela.",
    options: buildDecisionOptions("guest_substitution", null),
    status: "decided",
    decided_option_id: "guide",
    decided_by: "u1",
    decided_at: "2026-12-02T20:00:00Z",
    ai_reply_status: "sent",
    ai_reply_message_id: "r1",
    created_at: "2026-12-02T19:59:00Z",
  };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const q = (table: string): any => {
    const b: Record<string, unknown> = {
      select: () => b,
      eq: () => b,
      in: () => b,
      maybeSingle: async () => ({ data: table === "guest_ai_human_decisions" ? decision : table === "properties" ? { id: "p1", owner_id: "dono", city: "Foz" } : null }),
      insert: async (r: Record<string, unknown>) => (audits.push(r), { error: null }),
      then: (res: (v: unknown) => unknown) => res({ data: (opts.owned ?? []).map((id) => ({ id })), error: null }),
    };
    return b;
  };
  const d: ConsolidateDeps = {
    db: { from: q },
    admin: {},
    requireChat: async () => undefined,
    canApprove: async () => opts.approve !== false,
    propose: async (c) => (proposed.push(c.propertyId), { ok: true, id: `e-${c.propertyId}` }),
    review: async () => true,
    setScope: async (i) => void scoped.push({ entryId: i.entryId, scope: i.scope }),
  };
  return { d, audits, proposed, scoped };
}

describe("consolidação: pontual × regra", () => {
  it("pontual: nada é aprendido, só a trilha", async () => {
    const t = deps();
    const r = await consolidateDecision({ decisionId: "d1", userId: "u1", choice: "once" }, t.d);
    expect(r.ok).toBe(true);
    expect(t.proposed).toEqual([]);
    expect(t.audits.map((a) => a["action"])).toEqual(["decision_consolidated_once"]);
  });

  it("imóvel: regra ativa só no imóvel da decisão, auditada como guest_ai_rule_promoted", async () => {
    const t = deps();
    const r = await consolidateDecision({ decisionId: "d1", userId: "u1", choice: "rule", scope: "property" }, t.d);
    expect(r).toEqual({ ok: true, message: "Regra da IA ativa (neste imóvel)." });
    expect(t.proposed).toEqual(["p1"]);
    expect(t.scoped).toEqual([]);
    expect(t.audits[0]).toMatchObject({ action: "guest_ai_rule_promoted", user_id: "u1", metadata: { kind: "guest_substitution", scope: "property", learned: 1 } });
  });

  it("múltiplos: o imóvel de origem + os escolhidos que são da mesma conta", async () => {
    const t = deps({ owned: ["p2", "p3"] });
    await consolidateDecision({ decisionId: "d1", userId: "u1", choice: "rule", scope: "multiple", propertyIds: ["p2", "p3", "p-outra-conta"] }, t.d);
    expect(t.proposed).toEqual(["p1", "p2", "p3"]);
  });

  it("cidade e conta: aprovada na origem e replicada pelo caminho oficial do escopo", async () => {
    for (const scope of ["city", "account"] as const) {
      const t = deps();
      const r = await consolidateDecision({ decisionId: "d1", userId: "u1", choice: "rule", scope }, t.d);
      expect(r.ok).toBe(true);
      expect(t.proposed).toEqual(["p1"]);
      expect(t.scoped).toEqual([{ entryId: "e-p1", scope }]);
    }
  });

  it("quem não pode aprovar manda para a fila de Aprendizados", async () => {
    const t = deps({ approve: false });
    const r = await consolidateDecision({ decisionId: "d1", userId: "u1", choice: "rule", scope: "property" }, t.d);
    expect(r).toEqual({ ok: true, message: "Regra enviada para aprovação em Aprendizados." });
  });
});

describe("consolidação compartilhada (trava do banco)", () => {
  it("outra pessoa já tratou ⇒ nada é gravado", async () => {
    const t = deps();
    t.d.claim = async () => false;
    const r = await consolidateDecision({ decisionId: "d1", userId: "u1", choice: "rule", scope: "property" }, t.d);
    expect(r.ok).toBe(false);
    expect(t.proposed).toEqual([]);
  });
  it("regra que não pôde ser gravada libera a reivindicação", async () => {
    const t = deps();
    let released = 0;
    t.d.claim = async () => true;
    t.d.release = async () => void (released += 1);
    t.d.propose = async () => ({ ok: false });
    const r = await consolidateDecision({ decisionId: "d1", userId: "u1", choice: "rule", scope: "property" }, t.d);
    expect(r.ok).toBe(false);
    expect(released).toBe(1);
  });
});

describe("linha fixa da consolidação (estado 5 do mockup)", () => {
  it("pontual, regra com escopo e cidade pelo nome; sem consolidação ⇒ nada", async () => {
    const { consolidationLine, RULE_SCOPE_LABEL } = await import("../guest-ai-decision-rule");
    expect(consolidationLine("once", null)).toBe("Pontual para esta reserva");
    expect(consolidationLine("rule", "property")).toBe("Salvo como regra da IA · Apenas neste imóvel");
    expect(consolidationLine("rule", "city", "Foz do Iguaçu")).toBe("Salvo como regra da IA · Todos de Foz do Iguaçu");
    expect(consolidationLine("rule", "account")).toBe("Salvo como regra da IA · Global da Conta");
    expect(consolidationLine(null, null)).toBeNull();
    expect(RULE_SCOPE_LABEL.multiple).toBe("Escolher imóveis");
  });
});
