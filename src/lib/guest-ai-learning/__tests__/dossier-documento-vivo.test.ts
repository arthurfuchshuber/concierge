/**
 * DOSSIÊ × DOCUMENTO VIVO (02/12/2026, diretiva do titular): extração universal, escrita no Dossiê com auditoria,
 * barramento do Documento Vivo, supressão na projeção e reparo retroativo idempotente.
 */
import { describe, expect, it } from "vitest";
import { learnFromTeamMessage } from "../silent.server";
import { DOSSIER_EVENT, DOSSIER_REPAIR_NOTE, applyDossierUpdates, repairLivingDocument } from "../dossier.server";
import { buildTeamLearningPrompt, parseTeamLearningOutput } from "../team-learning";
import { proposeLearningCandidate } from "@/lib/guest-ai-learning.server";
import { evaluateCandidate, normalizeLivingRows } from "@/lib/guest-ai/learning/learning";
import { DOSSIER_FIELDS } from "../dossier-fields";
import { statesDossierValue } from "@/lib/guest-ai/learning/dossier-overlap";
import { fakeAdmin, provider } from "./fake-admin";

const ON = { GUEST_AI_LEARNING_EXTRACTOR: "on" };
const WIFI_E_FECHADURA = "A senha do Wi-Fi é Sol@2026 e o código da fechadura é 4821#.";

function setup(content: string, extra: Record<string, unknown> = {}) {
  const a = fakeAdmin({ owner: "dono", ai_train: ["staff"] });
  Object.assign(a.t.properties![0]!, { wifi_password: null, lock_code: null, gate_code: null, pin_code: null, lock_instructions: null, gate_instructions: null, checkin_time: "15:00", checkout_time: "11:00", parking_spots: [], ...extra });
  a.t.property_chat_messages![1]!["content"] = content;
  const run = (body: unknown) => {
    const p = provider(body);
    return learnFromTeamMessage(
      { conversationId: "c1", userId: "staff", content },
      { env: ON, admin: a, provider: p, propose: (c) => proposeLearningCandidate(c, { db: a as never }), log: () => {} },
    ).then((r) => ({ r, p }));
  };
  return { a, run };
}

describe("critério 1 — senha de Wi-Fi e código de fechadura vão direto ao Dossiê", () => {
  it("grava wifi_password e lock_code (etiqueta G), audita sem o valor e NÃO cria entrada no Documento Vivo", async () => {
    const { a, run } = setup(WIFI_E_FECHADURA);
    const { r, p } = await run({
      cadastro: [
        { campo: "wifi_password", valor: "Sol@2026", temporalidade: "permanente" },
        { campo: "lock_code", valor: "4821#", temporalidade: "permanente" },
      ],
      fatos: [{ categoria: "acesso_e_chegada", fato: "O código da fechadura eletrônica é 4821# e abre a porta principal.", temporalidade: "permanente", escopo: "imovel" }],
    });
    // extração universal: a mensagem vai inteira ao modelo
    expect(JSON.stringify(p.seen[0]!.messages)).toContain("Sol@2026");
    expect(a.t.properties![0]).toMatchObject({ wifi_password: "Sol@2026", lock_code: "4821#" });
    expect(r).toMatchObject({ status: "done", dossier: 2, approved: 0 });
    expect(a.t.guest_ai_learning_entries).toHaveLength(0);
    // auditoria nas duas trilhas, com etiqueta G e o segredo protegido
    const logs = a.t.audit_logs!.map((l) => l["metadata"] as Record<string, unknown>);
    expect(logs.map((m) => [m["campo"], m["etiqueta"], m["new_value"], m["operacao"]])).toEqual([
      ["wifi_password", "G", "[protegido]", "inserted"],
      ["lock_code", "G", "[protegido]", "inserted"],
    ]);
    expect(a.t.audit_logs!.every((l) => l["action"] === DOSSIER_EVENT)).toBe(true);
    expect(a.t.ai_system_events!.map((e) => e["event_type"])).toEqual([DOSSIER_EVENT, DOSSIER_EVENT]);
    expect(JSON.stringify([a.t.audit_logs, a.t.ai_system_events])).not.toMatch(/Sol@2026|4821#/);
    // a equipe é avisada por nota interna, sem o valor; o imóvel passou a ter entrada autônoma
    const note = a.t.property_chat_messages!.find((m) => m["is_internal_note"] === true)!;
    expect(String(note["content"])).toContain("Senha do Wi-Fi, Código da fechadura");
    expect(String(note["content"])).toContain("entrada autônoma");
    expect(String(note["content"])).not.toMatch(/Sol@2026|4821#/);
  });

  it("o prompt manda copiar o valor exato e separar cadastro de fato; o contexto anterior segue varrido", () => {
    const msgs = buildTeamLearningPrompt(WIFI_E_FECHADURA, [{ speaker: "guest", text: "Minha senha do banco é Banco#9988" }])!;
    const all = JSON.stringify(msgs);
    expect(all).toContain("Sol@2026");
    expect(all).not.toContain("Banco#9988");
    expect(String(msgs[0]!.content)).toContain("wifi_password");
    expect(String(msgs[0]!.content)).toContain("NUNCA repete valor");
  });
});

describe("critério 2 — valor novo substitui o antigo no Dossiê", () => {
  it("lock_code e checkin_time trocados; antigo de horário registrado, antigo de código protegido", async () => {
    const { a, run } = setup("Atualizamos: o novo código da fechadura é 7310 e o check-in agora é às 14h.", { lock_code: "1111" });
    const { r } = await run({
      cadastro: [
        { campo: "lock_code", valor: "7310", temporalidade: "permanente" },
        { campo: "checkin_time", valor: "14h", temporalidade: "permanente" },
      ],
      fatos: [],
    });
    expect(a.t.properties![0]).toMatchObject({ lock_code: "7310", checkin_time: "14:00" });
    expect(r.dossier).toBe(2);
    const m = a.t.audit_logs!.map((l) => l["metadata"] as Record<string, unknown>);
    expect(m.map((x) => [x["campo"], x["operacao"], x["old_value"], x["new_value"], x["etiqueta"]])).toEqual([
      ["lock_code", "replaced", "[protegido]", "[protegido]", "G"],
      ["checkin_time", "replaced", "15:00", "14:00", "P"],
    ]);
    // já tinha código: não é mudança de modalidade de acesso
    expect(String(a.t.property_chat_messages!.find((x) => x["is_internal_note"])!["content"])).not.toContain("entrada autônoma");
  });

  it("valor igual não grava nem audita; código só desta estadia não muda o cadastro", async () => {
    const { a, run } = setup("O código da fechadura continua 7310; para você liberei hoje o portão com 5555.", { lock_code: "7310" });
    const { r } = await run({
      cadastro: [
        { campo: "lock_code", valor: "7310", temporalidade: "permanente" },
        { campo: "gate_code", valor: "5555", temporalidade: "estadia" },
      ],
      fatos: [],
    });
    expect(r).toMatchObject({ dossier: 0, ephemeral: 1 });
    expect(a.t.properties![0]).toMatchObject({ lock_code: "7310", gate_code: null });
    expect(a.t.audit_logs).toHaveLength(0);
  });

  it("vaga: lista vazia ou de uma vaga é substituída; lista com várias vagas fica intacta", async () => {
    const one = fakeAdmin({ owner: "dono" });
    Object.assign(one.t.properties![0]!, { parking_spots: ["12"] });
    await applyDossierUpdates(one as never, { propertyId: "p1", conversationId: null, messageId: null, userId: "staff", updates: [{ field: "parking_spots", value: "47" }] });
    expect(one.t.properties![0]!["parking_spots"]).toEqual(["47"]);
    const many = fakeAdmin({ owner: "dono" });
    Object.assign(many.t.properties![0]!, { parking_spots: ["12", "13"] });
    const r = await applyDossierUpdates(many as never, { propertyId: "p1", conversationId: null, messageId: null, userId: "staff", updates: [{ field: "parking_spots", value: "47" }] });
    expect(r).toMatchObject({ changes: [], skipped: 1 });
  });
});

describe("critério 3 — observação sem campo cadastral continua no Documento Vivo", () => {
  it("dica do trinco vira entrada aprovada; valor de cadastro na mesma mensagem não vaza para o fato", async () => {
    const { a, run } = setup("O código do portão é 9090. O trinco da porta emperra se puxar para cima: empurre para baixo.");
    const { r } = await run({
      cadastro: [{ campo: "gate_code", valor: "9090", temporalidade: "permanente" }],
      fatos: [
        { categoria: "equipamentos", fato: "O trinco da porta emperra se puxar para cima; o certo é empurrar para baixo.", temporalidade: "permanente", escopo: "imovel" },
        { categoria: "acesso_e_chegada", fato: "O portão abre com o código 9090 digitado no teclado.", temporalidade: "permanente", escopo: "imovel" },
      ],
    });
    expect(r).toMatchObject({ dossier: 1, approved: 1 });
    expect(a.t.guest_ai_learning_entries!.map((e) => e["statement"])).toEqual(["O trinco da porta emperra se puxar para cima; o certo é empurrar para baixo."]);
    expect(a.t.properties![0]!["gate_code"]).toBe("9090");
  });

  it("parser: campo desconhecido ou valor inválido é descartado; o último valor de cada campo vale", () => {
    const r = parseTeamLearningOutput({
      cadastro: [
        { campo: "address", valor: "Rua X", temporalidade: "permanente" },
        { campo: "checkin_time", valor: "25h", temporalidade: "permanente" },
        { campo: "checkout_time", valor: "10h", temporalidade: "permanente" },
        { campo: "checkout_time", valor: "11:30", temporalidade: "permanente" },
      ],
    });
    expect(r.dossier).toEqual([{ field: "checkout_time", value: "11:30" }]);
    expect(r.dropped).toBe(2);
  });
});

describe("barramento e desempate em tempo de execução", () => {
  const REAIS = [
    "O cofre com a chave da acomodação fica localizado no portão de entrada em frente ao condomínio, e não na porta do studio.",
    "O cadeado-cofre de número 01 fica localizado no portão de pedestres e contém a chave do Studio 102 e a tag do portãozinho.",
    "O imóvel não dispõe de local ou serviço de guarda-volumes para acomodar bagagens antes da liberação do check-in.",
    "O edifício não possui serviço de portaria presencial; o acesso é feito por código.",
    "O apartamento dispõe de 1 vaga de garagem privativa e coberta para carro de porte médio, não sendo permitido estacionar em vagas de terceiros no condomínio.",
    "No check-out, o controle remoto do portão da garagem deve ser guardado de volta no cadeado-cofre.",
    "A voltagem de todas as tomadas da residência é 110V.",
    "O Wi-Fi da varanda depende do repetidor da sala.",
  ];
  const DUPLICATAS = ["O check-in é a partir das 15h.", "O horário de check-out é até às 11:00.", "A rede Wi-Fi se chama CasaAzul_5G.", "O código do portão é 4821."];

  it("dicas práticas reais (produção, 02/12/2026) NÃO são duplicata; valores cadastrais são", () => {
    expect(REAIS.filter(statesDossierValue)).toEqual([]);
    expect(DUPLICATAS.every(statesDossierValue)).toBe(true);
  });

  it("evaluateCandidate recusa valor cadastral em qualquer origem (dossier_value)", () => {
    const r = evaluateCandidate({ propertyId: "p1", category: "acesso_e_chegada", statement: "O check-in é a partir das 15h.", evidence: { source: "incident_resolved", propertyId: "p1", refs: ["m"], closed: true } });
    expect(r).toEqual({ ok: false, code: "dossier_value" });
  });

  it("entrada histórica com valor cadastral sai da projeção; a dica fica", () => {
    const row = (id: string, statement: string) => ({ id, property_id: "p1", category: "acesso_e_chegada", source: "incident_resolved", statement, decided_at: "2026-11-20T10:00:00Z" });
    const items = normalizeLivingRows("p1", [row("a", "O check-in é a partir das 15h."), row("b", REAIS[0]!)]);
    expect(items.map((i) => i.id)).toEqual(["b"]);
  });

  it("etiquetas: credenciais G e segredo; horários e vaga P", () => {
    expect(["wifi_password", "lock_code", "gate_code"].every((f) => DOSSIER_FIELDS[f as "lock_code"].audience === "G" && DOSSIER_FIELDS[f as "lock_code"].secret)).toBe(true);
    expect([DOSSIER_FIELDS.checkin_time.audience, DOSSIER_FIELDS.checkout_time.audience, DOSSIER_FIELDS.parking_spots.audience]).toEqual(["P", "P", "P"]);
  });
});

describe("reparo retroativo (idempotente)", () => {
  it("revoga a duplicata, promove valor com campo vazio, nunca sobrescreve campo preenchido, e roda de novo sem efeito", async () => {
    const a = fakeAdmin({ owner: "dono" });
    Object.assign(a.t.properties![0]!, { checkin_time: null, checkout_time: "11:00", wifi_ssid: null });
    const entry = (id: string, statement: string) => ({ id, owner_id: "dono", property_id: "p1", category: "acesso_e_chegada", statement, source: "incident_resolved", status: "approved", decided_at: "2026-11-01T00:00:00Z", evidence_refs: ["m"] });
    a.t.guest_ai_learning_entries!.push(
      entry("d1", "O check-in é a partir das 14h."),
      entry("d2", "O horário de check-out é até às 10:00."),
      entry("d3", "A rede Wi-Fi se chama CasaAzul_5G."),
      entry("ok", "O cofre com a chave fica no portão em frente ao condomínio."),
    );
    const first = await repairLivingDocument(a as never, { propertyId: "p1", userId: "staff", now: new Date("2026-12-02T12:00:00Z") });
    expect(first).toEqual({ revoked: 3, promoted: 2, error: null });
    expect(a.t.properties![0]).toMatchObject({ checkin_time: "14:00", checkout_time: "11:00", wifi_ssid: "CasaAzul_5G" });
    expect(a.t.guest_ai_learning_entries!.map((e) => [e["id"], e["status"]])).toEqual([["d1", "revoked"], ["d2", "revoked"], ["d3", "revoked"], ["ok", "approved"]]);
    expect(a.t.guest_ai_learning_entries!.filter((e) => e["status"] === "revoked").every((e) => e["decision_note"] === DOSSIER_REPAIR_NOTE)).toBe(true);
    const again = await repairLivingDocument(a as never, { propertyId: "p1", userId: "staff" });
    expect(again).toEqual({ revoked: 0, promoted: 0, error: null });
  });

  it("roda a cada mensagem da equipe do imóvel, antes da extração", async () => {
    const { a, run } = setup("O ferro de passar fica na prateleira de cima do armário do corredor.");
    a.t.guest_ai_learning_entries!.push({ id: "old", owner_id: "dono", property_id: "p1", category: "acesso_e_chegada", statement: "O código do portão é 4821.", source: "incident_resolved", status: "approved", decided_at: "2026-11-01T00:00:00Z", evidence_refs: ["m"] });
    const { r } = await run({ fatos: [] });
    expect(r.repaired).toBe(1);
    expect(a.t.guest_ai_learning_entries![0]!["status"]).toBe("revoked");
  });
});
