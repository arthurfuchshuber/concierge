/**
 * Etapa 4 (08/11/2026) — aprendizado contínuo: candidato → revisão humana → Documento Vivo.
 * Só fatos ENCERRADOS, duradouros, isolados por imóvel, nunca pontuais nem com segredo.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  evaluateCandidate,
  hasProtectedData,
  normalizeLivingRows,
  LIVING_CONFLICT_RULE,
  renderLivingDocument,
  reviewCandidate,
  type LearningCandidateInput,
  type LearningEntry,
} from "../learning";

const P = "b1000000-0000-4000-8000-000000000001";
const P2 = "b1000000-0000-4000-8000-000000000002";
const base: LearningCandidateInput = {
  propertyId: P,
  category: "equipamentos",
  statement: "O portão da garagem emperra no frio: é preciso puxar a folha para si antes de girar a chave.",
  evidence: { source: "incident_resolved", propertyId: P, refs: ["msg-1", "msg-2"], closed: true },
};

describe("candidatura", () => {
  it("fato encerrado, duradouro, do mesmo imóvel ⇒ candidato", () => {
    expect(evaluateCandidate(base).ok).toBe(true);
    for (const source of ["checkout_done", "guest_confirmation"] as const)
      expect(evaluateCandidate({ ...base, evidence: { ...base.evidence, source } }).ok).toBe(true);
  });

  it("fato em aberto, sem evidência ou de outro imóvel ⇒ recusa", () => {
    expect(evaluateCandidate({ ...base, evidence: { ...base.evidence, closed: false } })).toEqual({ ok: false, code: "fact_not_closed" });
    expect(evaluateCandidate({ ...base, evidence: { ...base.evidence, refs: [] } })).toEqual({ ok: false, code: "no_evidence" });
    expect(evaluateCandidate({ ...base, evidence: { ...base.evidence, propertyId: P2 } })).toEqual({ ok: false, code: "cross_property" });
    expect(evaluateCandidate({ ...base, evidence: { ...base.evidence, source: "guest_request" as never } })).toEqual({ ok: false, code: "source_not_allowed" });
    expect(evaluateCandidate({ ...base, category: "fofoca" })).toEqual({ ok: false, code: "category_invalid" });
  });

  it.each([
    "A reserva HMRDNHH22 pediu berço extra.",
    "Cobrar R$ 50 pela limpeza extra.",
    "Ligar para +55 41 98417 1017 se faltar luz.",
    "A diária extra da vaga sai por 50 reais.",
    "O transporte até o centro custa 20 dólares.",
    "O taxista cobra USD 20 até o aeroporto.",
    "A lavanderia custa 1,50 euro por peça.",
    "O frete ficou em 2 mil reais.",
    "A reserva HMRDNHABCD pediu berço extra.",
  ])("dado protegido ⇒ recusa: %s", (statement) => {
    expect(evaluateCandidate({ ...base, statement })).toEqual({ ok: false, code: "protected_data" });
  });

  it.each([
    "A piscina do condomínio funciona das 8h às 22h todos os dias.",
    "O gás é trocado pelo zelador quando o hóspede pediu na portaria.",
    "Fale com o Seu Zé da portaria para liberar a garagem.",
    "O MICROONDAS só liga com o DISJUNTOR da cozinha armado.",
    "Quem gosta de silêncio dorme melhor no quarto dos fundos.",
    "A partir de 01/03 o portão lateral abre só por dentro.",
    "O chuveiro do 2 realmente demora a esquentar.",
    "A prateleira suporta peso 20 quilos no máximo.",
    "O quarto 3 tem vista real para o lago.",
  ])("nenhuma palavra recusa fato do imóvel (M7.5.59): %s", (statement) => {
    expect(evaluateCandidate({ ...base, statement }).ok).toBe(true);
  });

  it("o nome do hóspede da conversa nunca entra; a mesma palavra como coisa, sim", () => {
    const g = ["Rosa Almeida"];
    expect(hasProtectedData("Rosa achou o colchão do quarto duro.", g)).toBe(true);
    expect(hasProtectedData("O colchão foi trocado para ROSA ALMEIDA e Rosa gostou.", g)).toBe(true);
    expect(hasProtectedData("A toalha rosa fica no armário do banheiro.", g)).toBe(false);
    expect(hasProtectedData("O colchão do quarto é firme.", ["", "  "])).toBe(false);
    expect(hasProtectedData("quem pediu o berço foi rosa almeida, no quarto dos fundos.", g)).toBe(true);
    expect(hasProtectedData("A família Almeida gostou do quarto dos fundos.", g)).toBe(true);
    expect(hasProtectedData("O interfone toca no nome ALMEIDA.", g)).toBe(true);
    expect(hasProtectedData("Dos quartos, o maior é o dos fundos.", ["Ana dos Santos"])).toBe(false);
    expect(evaluateCandidate({ ...base, statement: "Patrícia prefere o quarto dos fundos.", evidence: { ...base.evidence, guestNames: ["patricia souza"] } })).toEqual({ ok: false, code: "protected_data" });
  });

  it("segredo nunca vira aprendizado (D9)", () => {
    const r = evaluateCandidate({ ...base, statement: "A senha do wifi da casa é praia2024 e a do cofre é 4471." });
    expect(r).toEqual({ ok: false, code: "contains_secret" });
  });
});

describe("revisão humana", () => {
  const entry: LearningEntry = {
    id: "l1",
    propertyId: P,
    category: "equipamentos",
    statement: base.statement,
    source: "incident_resolved",
    evidenceRefs: ["msg-1"],
    status: "pending",
    createdAt: "2026-11-08T10:00:00Z",
    decidedBy: null,
    decidedAt: null,
    history: [{ status: "pending", by: null, at: "2026-11-08T10:00:00Z", note: null }],
  };
  const boss = { userId: "u-owner", canTrain: true };

  it("só quem tem ai_train aprova; o histórico guarda autor e instante", () => {
    expect(reviewCandidate(entry, "approve", { userId: "u-member", canTrain: false }, "t")).toEqual({ ok: false, code: "not_authorized" });
    expect(reviewCandidate(entry, "approve", { userId: null, canTrain: true }, "t")).toEqual({ ok: false, code: "no_reviewer" });
    const r = reviewCandidate(entry, "approve", boss, "2026-11-08T11:00:00Z", "ok");
    expect(r.ok && r.entry).toMatchObject({ status: "approved", decidedBy: "u-owner" });
    expect(r.ok && r.entry.history.at(-1)).toEqual({ status: "approved", by: "u-owner", at: "2026-11-08T11:00:00Z", note: "ok" });
  });

  it("transições fechadas: recusado não volta; aprovado só pode ser revogado", () => {
    const rej = reviewCandidate(entry, "reject", boss, "t");
    expect(rej.ok && reviewCandidate(rej.entry, "approve", boss, "t2")).toEqual({ ok: false, code: "invalid_transition" });
    const ap = reviewCandidate(entry, "approve", boss, "t");
    const rev = ap.ok ? reviewCandidate(ap.entry, "revoke", boss, "t3") : null;
    expect(rev?.ok && rev.entry.status).toBe("revoked");
  });

  it("Documento Vivo: só aprovados e ativos DO imóvel, com origem e data", () => {
    const ap = reviewCandidate(entry, "approve", boss, "2026-11-08T11:00:00Z");
    const approved = ap.ok ? ap.entry : entry;
    const other: LearningEntry = { ...approved, id: "l2", propertyId: P2, statement: "Outro imóvel: não aparece." };
    const pending: LearningEntry = { ...entry, id: "l3", statement: "Pendente: não aparece." };
    const doc = renderLivingDocument(P, [approved, other, pending]);
    expect(doc).toContain("## Equipamentos");
    expect(doc).toContain("O portão da garagem emperra no frio");
    expect(doc).toContain("origem: incidente resolvido; aprovado em 2026-11-08");
    expect(doc).not.toContain("Outro imóvel");
    expect(doc).not.toContain("Pendente");
    expect(renderLivingDocument(P, [pending])).toBe("");
  });
});

describe("fronteiras (SQL aplicado pelo titular em 08/11/2026)", () => {
  it("o núcleo segue puro; o prompt só lê aprovados; slot intocado; escrita só fora do módulo", () => {
    const root = path.resolve(__dirname, "../..");
    const src = readFileSync(path.join(root, "learning/learning.ts"), "utf8");
    expect(src).not.toMatch(/supabase|client\.server|\bfetch\(|\.from\(\s*["'`]|\.rpc\(|generateGuestLlm/);
    // o slot continua sem conhecer o aprendizado
    expect(readFileSync(path.join(root, "slot.server.ts"), "utf8")).not.toMatch(/learning|living/i);
    // leitura do Documento Vivo: só aprovados, pela camada de dados
    const reader = readFileSync(path.join(root, "data/living-document.server.ts"), "utf8");
    expect(reader).toMatch(/\.eq\("status", "approved"\)/);
    expect(reader).not.toMatch(/\.(insert|update|upsert|delete|rpc)\s*\(/);
    // proposta e revisão: fora de guest-ai/ (somente leitura)
    const propose = readFileSync(path.resolve(root, "../guest-ai-learning.server.ts"), "utf8");
    expect(propose).toMatch(/evaluateCandidate\(input\)/);
    expect(propose).toMatch(/guest_ai_learning_propose/);
    // governança por exceção (10/11/2026): sem revisão manual; as ações da tela (desfazer/escopo) delegam ao servidor
    const fns = readFileSync(path.resolve(root, "../guest-ai-learning.functions.ts"), "utf8");
    expect(fns).not.toMatch(/listLearningEntries|reviewLearningEntry|qualifyLearningEntry/);
    expect(fns).not.toMatch(/supabaseAdmin|client\.server/);
  });
});

describe("a mais recente aprovada prevalece (10/11/2026)", () => {
  const row = (id: string, statement: string, decided_at: string, category = "equipamentos") => ({
    id,
    property_id: "p1",
    category,
    statement,
    source: "incident_resolved",
    decided_at,
  });

  it("fatos sobre o mesmo objeto convivem; os dois chegam, o mais novo primeiro, venham em que ordem vierem", () => {
    const rows = [
      row("old", "O Wi-Fi da varanda depende do repetidor branco da sala.", "2026-10-01T10:00:00Z"),
      row("new", "O Wi-Fi da varanda agora usa o roteador novo do corredor.", "2026-11-10T09:00:00Z"),
    ];
    expect(normalizeLivingRows("p1", rows).map((i) => [i.id, i.approvedAt])).toEqual([["new", "2026-11-10"], ["old", "2026-10-01"]]);
    expect(normalizeLivingRows("p1", [...rows].reverse()).map((i) => i.id)).toEqual(["new", "old"]);
    expect(LIVING_CONFLICT_RULE).toMatch(/vale a mais recente/);
  });

  it("temas diferentes convivem (outro objeto, outro cômodo ou outra categoria)", () => {
    const items = normalizeLivingRows("p1", [
      row("a", "O ar-condicionado do quarto liga pelo controle branco.", "2026-11-01T10:00:00Z"),
      row("b", "O ar-condicionado da sala liga pelo controle preto.", "2026-11-02T10:00:00Z"),
      row("c", "O Wi-Fi da varanda depende do repetidor branco da sala.", "2026-11-03T10:00:00Z"),
      row("d", "O Wi-Fi da varanda depende do repetidor branco da sala.", "2026-11-04T10:00:00Z", "manutencao"),
    ]);
    expect(items.map((i) => i.id).sort()).toEqual(["a", "b", "c", "d"]);
  });

  it("na visualização (renderLivingDocument) a mais recente vem primeiro", () => {
    const base = { propertyId: "p1", category: "equipamentos" as const, source: "incident_resolved" as const, evidenceRefs: ["m"], status: "approved" as const, createdAt: "2026-10-01T00:00:00Z", decidedBy: "u", history: [] };
    const txt = renderLivingDocument("p1", [
      { ...base, id: "old", statement: "O Wi-Fi da varanda depende do repetidor branco da sala.", decidedAt: "2026-10-01T10:00:00Z" },
      { ...base, id: "new", statement: "O Wi-Fi da varanda agora usa o roteador novo do corredor.", decidedAt: "2026-11-10T09:00:00Z" },
    ]);
    expect(txt).toContain("roteador novo");
    expect(txt.indexOf("roteador novo")).toBeLessThan(txt.indexOf("repetidor branco"));
  });
});
