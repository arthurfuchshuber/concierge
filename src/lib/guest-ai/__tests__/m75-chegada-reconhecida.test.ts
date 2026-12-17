/**
 * M7.5.3 · chegada reconhecida pelos fatos (GUEST-OPS-ARRIVAL-01 e -02). Oráculo do parecer do GPT de 16/12/2026,
 * com asserção de resultado (ação e código), não de texto. Textos sintéticos no formato dos casos reais, sem dado
 * pessoal.
 *  - ARRIVAL-01 (caso D., 11/12): a IA perguntou "Conseguiram abrir tranquilamente?" e a hóspede respondeu
 *    "Conseguimos, obrigada"; a política recusava (`access_context_missing`) porque só contava dificuldade relatada.
 *  - ARRIVAL-02 (Studio 102): hóspede já dentro, às 02:57 da madrugada da entrada, reclamando do sofá-cama; o leitor
 *    se absteve (`reader_abstain_not_entry`) e o card ficou pendente.
 */
import { describe, expect, it } from "vitest";
import { accessCheckQuestion, accessResolvedCandidate, accessSupportContext } from "@/lib/guest-ai/ops/lexical";
import { detectInsideUseEntry, insideUseSentence } from "@/lib/guest-ai/ops/inside-use-entry";
import { evaluateOpsSignals, type OpsHistoryEntry, type OpsPolicyInput } from "@/lib/guest-ai/ops/policy";
import type { ModelDecision } from "@/lib/guest-ai/orchestrator/contracts";
import { v5 } from "./helpers/b23-chain";

type Row = { speaker: "guest" | "team" | "legacy_ai" | "system"; text: string; at: string };
const entries = (rows: Row[]): OpsHistoryEntry[] =>
  rows.map((r, i) => ({ ref: `hist:${r.speaker}:h${i + 1}`, messageId: `m${i + 1}`, speaker: r.speaker, text: r.text, at: r.at }));
const noMilestone = { ...(v5() as unknown as ModelDecision), hospitalityMilestone: null, milestoneQuote: null, guestEtas: [] } as ModelDecision;

// 11/12 20:10 em São Paulo (check-in 15:00)
const NOW = new Date("2026-12-11T23:10:30Z");
const input = (rows: Row[], over: Partial<OpsPolicyInput> = {}): OpsPolicyInput => ({
  decision: noMilestone,
  history: entries(rows),
  phase: "in_stay",
  timezone: "America/Sao_Paulo",
  now: NOW,
  reservation: { id: "r1", status: "confirmed", checkinDate: "2026-12-11", checkoutDate: "2026-12-13" },
  conversation: { status: "ai", assignedTo: null, handoffReason: null, handoffUrgency: null, aiPaused: false, pausedUntil: null },
  cards: { checkin: null, checkout: null },
  property: { checkinTime: "15:00", checkinTimeMax: null, checkoutTime: "11:00", checkoutTimeMin: null },
  defaultHandoffReason: "PADRAO",
  ...over,
});
const at = (hhmm: string) => `2026-12-11T${hhmm}:00Z`;
const g = (text: string, t = "23:10"): Row => ({ speaker: "guest", text, at: at(t) });
const ai = (text: string, t = "23:00"): Row => ({ speaker: "legacy_ai", text, at: at(t) });
const team = (text: string, t = "23:00"): Row => ({ speaker: "team", text, at: at(t) });
const APPLIED = (id: string) => [expect.objectContaining({ action: "checkin_done", outcome: "would_apply", code: null, evidenceMessageId: id })];

describe("M7.5.3 · ARRIVAL-01: resposta afirmativa à NOSSA pergunta de acesso é contexto de acesso", () => {
  it("CASO D.: IA pergunta 'Conseguiram abrir tranquilamente?', hóspede 'Conseguimos, obrigada' ⇒ check-in", () => {
    const rows = [ai("Boa tarde! Conseguiram abrir tranquilamente?"), g("Conseguimos, obrigada")];
    expect(evaluateOpsSignals(input(rows))).toEqual(APPLIED("m2"));
    // par contrastivo: a MESMA resposta sem a pergunta antes continua sem contexto (não há candidata)
    expect(evaluateOpsSignals(input([ai("Boa tarde! Qualquer coisa é só chamar."), g("Conseguimos, obrigada")]))).toEqual([]);
  });

  it("a pergunta pode vir da equipe; 'deu certo a senha?' com o assunto na mesma frase também vale", () => {
    expect(evaluateOpsSignals(input([team("Deu certo a senha do cofre?"), g("Deu certo sim, obrigado!")]))).toEqual(APPLIED("m2"));
    expect(evaluateOpsSignals(input([ai("Conseguiu entrar?"), g("Consegui")]))).toEqual(APPLIED("m2"));
  });

  it("caminho do modelo: marco com trecho 'Conseguimos' depois da nossa pergunta não é mais access_context_missing", () => {
    const decision = {
      ...noMilestone,
      hospitalityMilestone: { kind: "checkin_confirmed", evidence: ["hist:guest:h2"] },
      milestoneQuote: "Conseguimos",
    } as unknown as ModelDecision;
    const r = evaluateOpsSignals(input([ai("Conseguiram abrir tranquilamente?"), g("Conseguimos, obrigada")], { decision }));
    expect(r[0]).toMatchObject({ action: "checkin_done", outcome: "would_apply", code: null });
  });

  it.each<[string, Row[]]>([
    ["a hóspede relata dificuldade em resposta", [ai("Conseguiram abrir?"), g("Não, o código não funciona")]],
    ["confirma e logo relata dificuldade no mesmo turno", [ai("Conseguiram abrir?"), g("Conseguimos", "23:09"), g("Ah, travou de novo")]],
    ["só 'obrigada' (afirmativa genérica)", [ai("Conseguiram abrir?"), g("Obrigada!")]],
    ["'sim' solto sem marca de acesso", [ai("Conseguiram abrir?"), g("Sim")]],
    ["a pergunta foi sobre VER a senha, não sobre entrar", [ai("Conseguiu ver a senha que te mandei?"), g("Consegui, obrigado")]],
    ["'deu certo?' sem assunto de acesso (pode ser qualquer coisa)", [ai("Deu certo a compra dos ingressos?"), g("Deu certo, obrigado")]],
    ["pergunta de acesso há mais de 6 h", [ai("Conseguiram abrir?", "16:00"), g("Conseguimos, obrigada", "23:10")]],
    ["horário da pergunta ausente (limite de 6 h fail-closed)", [{ speaker: "legacy_ai", text: "Conseguiram abrir?", at: "" }, g("Conseguimos, obrigada")]],
    ["horário da pergunta inválido", [{ speaker: "legacy_ai", text: "Conseguiram abrir?", at: "ontem" }, g("Conseguimos, obrigada")]],
    ["pergunta registrada DEPOIS da resposta (cronologia inconsistente)", [ai("Conseguiram abrir?", "23:20"), g("Conseguimos, obrigada", "23:10")]],
    ["entre a pergunta e a resposta, outra fala da IA sobre outro assunto", [ai("Conseguiram abrir?", "22:00"), ai("O Wi-Fi está na etiqueta da TV.", "22:30"), g("Conseguimos")]],
  ])("sem baixa: %s", (_n, rows) => {
    const r = evaluateOpsSignals(input(rows));
    expect(r.filter((e) => e.outcome === "would_apply")).toEqual([]);
  });

  it("entrada em outra data (véspera) ⇒ nada a avaliar; antes do horário ⇒ not_in_stay", () => {
    const rows = [ai("Conseguiram abrir?"), g("Conseguimos")];
    expect(evaluateOpsSignals(input(rows, { now: new Date("2026-12-10T23:10:30Z") }))).toEqual([]);
    expect(evaluateOpsSignals(input(rows, { phase: "pre_stay", now: new Date("2026-12-11T16:00:30Z") }))).toEqual([
      expect.objectContaining({ outcome: "refused", code: "not_in_stay" }),
    ]);
  });

  it("peças puras: pergunta de acesso e contexto", () => {
    expect(accessCheckQuestion("Conseguiram abrir tranquilamente?")).toBe(true);
    expect(accessCheckQuestion("Conseguiram abrir tranquilamente.")).toBe(false);
    expect(accessCheckQuestion("Conseguiu ver a senha?")).toBe(false);
    const before = [{ speaker: "legacy_ai", text: "Conseguiram abrir?", at: at("23:00") }];
    expect(accessSupportContext(before, at("23:10"))).toBe(true);
    expect(accessSupportContext(before, null)).toBe(false);
    expect(accessSupportContext([{ speaker: "legacy_ai", text: "Conseguiram abrir?", at: null as never }], at("23:10"))).toBe(false);
    expect(accessSupportContext(before, at("22:59"))).toBe(false);
    expect(accessSupportContext(before, at("23:00"))).toBe(true);
    expect(accessSupportContext(before, new Date(Date.parse(at("23:00")) + 6 * 3_600_000).toISOString())).toBe(true);
    expect(accessSupportContext(before, new Date(Date.parse(at("23:00")) + 6 * 3_600_000 + 1).toISOString())).toBe(false);
    expect(accessResolvedCandidate(entries([ai("Conseguiram abrir?"), g("Conseguimos, obrigada")]))).toMatchObject({ messageId: "m2" });
  });
});

describe("M7.5.3 · ARRIVAL-02: uso interno do imóvel é evidência de entrada (matriz explícita)", () => {
  // 12/12 02:57 em São Paulo = madrugada da noite de entrada de 11/12
  const MADRUGADA = new Date("2026-12-12T05:57:30Z");
  const gm = (text: string): Row => ({ speaker: "guest", text, at: "2026-12-12T05:57:00Z" });

  it("CASO Studio 102: reclamação do sofá-cama às 02:57 da madrugada da entrada ⇒ check-in", () => {
    const rows = [ai("Boa estadia!"), gm("[imagem]"), gm("O sofá-cama está todo afundado, não dá para dormir")];
    expect(evaluateOpsSignals(input(rows, { now: MADRUGADA }))).toEqual(APPLIED("m3"));
  });

  it.each([
    "O chuveiro não esquenta",
    "A TV não liga",
    "Faltou toalha de banho",
    "Não achei o controle do ar-condicionado",
    "A torneira da pia está vazando",
    "Já entramos, obrigado",
    "Estamos instalados, tudo ótimo",
  ])("%j no dia da entrada, depois do horário ⇒ check-in", (t) => {
    expect(evaluateOpsSignals(input([ai("Qualquer coisa estou por aqui."), g(t)]))).toEqual(APPLIED("m2"));
  });

  it.each([
    ["pergunta sobre item", "O sofá-cama é de casal?"],
    ["plano", "Quando chegarmos vou ver se o chuveiro esquenta"],
    ["anúncio/fotos", "Vi nas fotos que o sofá está rasgado"],
    ["outra estadia", "Da última vez o chuveiro não esquentava"],
    ["ontem", "Ontem a TV não ligava"],
    ["em casa", "Lá em casa a TV não liga"],
    ["descrição sem estado observado", "A cama é de casal e o sofá é retrátil"],
    ["frase de acesso (assunto da entrada)", "A fechadura da porta está quebrada"],
    ["só obrigado", "Obrigada!"],
  ])("sem baixa: %s", (_n, t) => {
    expect(evaluateOpsSignals(input([ai("Qualquer coisa estou por aqui."), g(t)]))).toEqual([]);
  });

  it("uso interno com dificuldade de acesso no mesmo turno (ainda do lado de fora) ⇒ sem baixa", () => {
    const rows = [ai("Qualquer coisa estou por aqui."), g("A senha do portão não funciona", "23:08"), g("O chuveiro não esquenta")];
    expect(evaluateOpsSignals(input(rows)).filter((e) => e.outcome === "would_apply")).toEqual([]);
    expect(detectInsideUseEntry(entries([g("Ainda não entramos"), g("A TV não liga")]))).toBeNull();
  });

  it.each([
    "Entramos, mas o portão da garagem não abre",
    "Já entramos! Só que a senha da garagem não funciona",
    "Estamos instalados, porém o controle do portão da garagem não abre",
    "O chuveiro não esquenta e a piscina está trancada",
  ])("ponto A: entrada/uso interno + dificuldade só em acesso secundário %j ⇒ check-in", (t) => {
    expect(evaluateOpsSignals(input([ai("Qualquer coisa estou por aqui."), g(t)]))).toEqual(APPLIED("m2"));
  });

  it.each([
    ["dificuldade na porta da unidade", "Entramos, mas a porta do apartamento não abre"],
    ["entrou só na área comum", "Entramos no prédio, mas a senha não funciona"],
    ["entrou só na garagem", "Já entramos na garagem"],
    ["dificuldade sem assunto secundário", "Entramos, mas a fechadura travou"],
    ["dificuldade em outra mensagem do turno", "Já entramos|A senha da porta não funciona"],
    ["garagem citada, mas a unidade também", "Entramos, mas a chave do apto e da garagem não abre"],
    ["ainda do lado de fora", "Estamos aqui fora, o portão da garagem não abre"],
  ])("ponto A sem baixa: %s", (_n, t) => {
    const rows = [ai("Qualquer coisa estou por aqui."), ...t.split("|").map((x, i, a) => g(x, `23:${String(10 - a.length + 1 + i).padStart(2, "0")}`))];
    expect(evaluateOpsSignals(input(rows)).filter((e) => e.outcome === "would_apply")).toEqual([]);
  });

  it("travas de sempre: fora do dia ⇒ nada; antes do horário ⇒ not_in_stay; card concluído ⇒ nada; reserva cancelada ⇒ recusa", () => {
    const rows = [ai("Qualquer coisa estou por aqui."), g("O chuveiro não esquenta")];
    expect(evaluateOpsSignals(input(rows, { now: new Date("2026-12-12T20:00:00Z") }))).toEqual([]);
    expect(evaluateOpsSignals(input(rows, { phase: "pre_stay", now: new Date("2026-12-11T16:00:30Z") }))).toEqual([
      expect.objectContaining({ outcome: "refused", code: "not_in_stay" }),
    ]);
    expect(evaluateOpsSignals(input(rows, { cards: { checkin: { status: "done", doneAt: "x" } as never, checkout: null } }))).toEqual([]);
    expect(
      evaluateOpsSignals(input(rows, { reservation: { id: "r1", status: "cancelled", checkinDate: "2026-12-11", checkoutDate: "2026-12-13" } })),
    ).toEqual([expect.objectContaining({ outcome: "refused", code: "reservation_not_active" })]);
  });

  it("idempotência: uma ação de entrada por turno, mesmo com chegada + uso interno", () => {
    const rows = [ai("Qualquer coisa estou por aqui."), g("Chegamos", "23:09"), g("O chuveiro não esquenta")];
    const r = evaluateOpsSignals(input(rows));
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ action: "checkin_done", outcome: "would_apply" });
  });

  it("peça pura: a matriz por frase", () => {
    expect(insideUseSentence("o sofá-cama está todo afundado")).toBe(true);
    expect(insideUseSentence("o chuveiro está sem água quente")).toBe(true);
    expect(insideUseSentence("o chuveiro está ótimo?")).toBe(false);
    expect(insideUseSentence("o apartamento é lindo")).toBe(false);
  });
});
