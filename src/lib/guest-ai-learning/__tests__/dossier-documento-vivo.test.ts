/**
 * DOSSIÊ DINÂMICO × DOCUMENTO VIVO (02/12/2026, diretivas do titular): catálogo derivado do Playbook (sem campos fixos),
 * linhas estruturadas novas para dado sem campo (credencial protegida pela D9), extração semântica sem trava de
 * formato, reparo semântico do Documento Vivo e aprendizado multicanal (painel e anfitrião no Airbnb).
 */
import { describe, expect, it } from "vitest";
import { learnFromTeamMessage } from "../silent.server";
import { DOSSIER_EVENT, DOSSIER_REPAIR_NOTE, retireLivingDuplicates } from "../dossier.server";
import { buildDossierCatalog, coerceSlotValue, customKeyFor, renderCatalogForPrompt } from "../dossier-catalog";
import { buildTeamLearningPrompt, parseTeamLearningOutput } from "../team-learning";
import { proposeLearningCandidate } from "@/lib/guest-ai-learning.server";
import { PLAYBOOK_FIELDS } from "@/lib/playbook-catalog";
import { PLAYBOOK_PARTS } from "@/lib/playbook-parts";
import { COLUMN_FIELDS, CREDENTIAL_ENTRY_KEY_PREFIX, ENTRY_FIELDS, buildPlaybook } from "@/lib/playbook-build";
import { CREDENTIAL_ENTRY_PREFIX } from "@/lib/guest-ai/data/projections";
import { CUSTOM_CREDENTIAL_PLACEHOLDER, projectDossier } from "@/lib/guest-ai/data/dossier-projection";
import { credentialEntries } from "@/lib/guest-ai/credential-delivery";
import { fakeAdmin, provider } from "./fake-admin";

const ON = { GUEST_AI_LEARNING_EXTRACTOR: "on" };

function setup(content: string, extra: Record<string, unknown> = {}, sender: Record<string, unknown> = {}) {
  const a = fakeAdmin({ owner: "dono", ai_train: ["staff"] });
  Object.assign(a.t.properties![0]!, { wifi_password: null, wifi_ssid: null, lock_code: null, gate_code: null, pin_code: null, lock_instructions: null, gate_instructions: null, checkin_time: "15:00", checkout_time: "11:00", ...extra });
  Object.assign(a.t.property_chat_messages![1]!, { content, ...sender });
  const run = (body: unknown, input: Partial<Parameters<typeof learnFromTeamMessage>[0]> = {}) => {
    const p = provider(body);
    return learnFromTeamMessage(
      { conversationId: "c1", userId: "staff", content, ...input },
      { env: ON, admin: a, provider: p, propose: (c) => proposeLearningCandidate(c, { db: a as never }), log: () => {} },
    ).then((r) => ({ r, p }));
  };
  return { a, run };
}

describe("catálogo dinâmico (sem campos fixos no código)", () => {
  it("todo campo editável do Playbook entra sozinho; anúncio, listas e modo de acesso ficam fora", () => {
    const ids = new Set(buildDossierCatalog([]).map((s) => s.id));
    for (const f of PLAYBOOK_FIELDS) {
      if (PLAYBOOK_PARTS[f.key]) continue; // campo composto entra parte a parte (abaixo)
      const col = COLUMN_FIELDS[f.key];
      if (col && col.kind !== "access" && col.kind !== "parts") expect(ids.has(`f:${f.key}`)).toBe(true);
      if (ENTRY_FIELDS.has(f.key)) expect(ids.has(`f:${f.key}`)).toBe(true);
    }
    expect([...ids].some((id) => id.startsWith("f:horario_de_check_in#"))).toBe(true); // campos compostos por parte
    expect(ids.has("f:modo_de_acesso")).toBe(false);
    expect(ids.has("f:checklist_de_saida")).toBe(false);
    expect(ids.has("f:descricao_completa_anuncio")).toBe(false);
  });

  it("linhas personalizadas do imóvel entram no catálogo com a audiência delas; credencial é sempre G e segredo", () => {
    const cat = buildDossierCatalog([
      { id: "1", field_key: "custom:ramal-da-portaria", value: "12", note: null, custom_label: "Ramal da portaria", custom_audience: "P", section_num: 6 },
      { id: "2", field_key: "custom:cred:codigo-do-alarme", value: "x", note: null, custom_label: "Código do alarme", custom_audience: "I", section_num: 2 },
    ]);
    expect(cat.find((s) => s.id === "custom:ramal-da-portaria")).toMatchObject({ audience: "P", secret: false, target: { table: "entries" } });
    expect(cat.find((s) => s.id === "custom:cred:codigo-do-alarme")).toMatchObject({ audience: "G", secret: true });
    expect(renderCatalogForPrompt(cat)).toContain("custom:cred:codigo-do-alarme | Código do alarme | G segredo");
  });

  it("o prefixo de credencial da tela e o da IA são o mesmo", () => {
    expect(CREDENTIAL_ENTRY_KEY_PREFIX).toBe(CREDENTIAL_ENTRY_PREFIX);
    expect(customKeyFor("Código do Alarme", true)).toBe("custom:cred:codigo-do-alarme");
    expect(customKeyFor("Ramal da portaria", false)).toBe("custom:ramal-da-portaria");
  });
});

describe("extração semântica: só integridade, nada de formato presumido", () => {
  it("senha com espaços e símbolos passa inteira; vazio e tipo impossível não", () => {
    expect(coerceSlotValue({ kind: "text" }, "  minha casa 2026 #azul  ")).toBe("minha casa 2026 #azul");
    expect(coerceSlotValue({ kind: "text" }, "   ")).toBeNull();
    expect(coerceSlotValue({ kind: "time" }, "14h")).toBe("14:00");
    expect(coerceSlotValue({ kind: "time" }, "25:00")).toBeNull();
    expect(coerceSlotValue({ kind: "int" }, "3")).toBe(3);
    expect(coerceSlotValue({ kind: "duration" }, "45")).toBeNull();
  });

  it("parser: campo fora do catálogo é descartado; o último valor de cada campo vale", () => {
    const cat = buildDossierCatalog([]);
    const r = parseTeamLearningOutput(
      {
        cadastro: [
          { campo: "f:inexistente", valor: "x", temporalidade: "permanente" },
          { campo: "f:horario_de_check_out#checkout_time", valor: "10h", temporalidade: "permanente" },
          { campo: "f:horario_de_check_out#checkout_time", valor: "11:30", temporalidade: "permanente" },
        ],
      },
      cat,
    );
    expect(r.dossier.map((d) => [d.slot.id, d.value])).toEqual([["f:horario_de_check_out#checkout_time", "11:30"]]);
    expect(r.dropped).toBe(1);
  });

  it("o prompt leva o catálogo, a mensagem inteira (com a senha) e o Documento Vivo com apelidos; contexto segue varrido", () => {
    const built = buildTeamLearningPrompt(
      "A senha do Wi-Fi é minha casa 2026 e o alarme desarma com 4471.",
      [{ speaker: "guest", text: "Minha senha do banco é Banco#9988" }],
      { catalog: buildDossierCatalog([]), living: [{ id: "uuid-real-1", statement: "O cofre fica no portão em frente ao condomínio." }] },
    )!;
    const all = JSON.stringify(built.messages);
    expect(all).toContain("minha casa 2026");
    expect(all).toContain("f:senha_do_wi_fi");
    expect(all).toContain("v1: O cofre fica no portão");
    expect(all).not.toContain("uuid-real-1");
    expect(all).not.toContain("Banco#9988");
    expect(built.livingAliases.get("v1")).toBe("uuid-real-1");
  });
});

describe("gravação no Dossiê", () => {
  it("senha (com espaços) e código: grava nas colunas do catálogo, audita sem o valor e NÃO cria entrada no Documento Vivo", async () => {
    const { a, run } = setup("A senha do Wi-Fi é minha casa 2026 e o código da porta é 4821#.");
    const { r, p } = await run({
      cadastro: [
        { campo: "f:senha_do_wi_fi", valor: "minha casa 2026", operacao: "substituir", temporalidade: "permanente" },
        { campo: "f:codigo_da_porta", valor: "4821#", operacao: "substituir", temporalidade: "permanente" },
      ],
      fatos: [{ categoria: "acesso_e_chegada", fato: "O código 4821# abre a porta principal do imóvel.", temporalidade: "permanente", escopo: "imovel" }],
    });
    expect(JSON.stringify(p.seen[0]!.messages)).toContain("minha casa 2026");
    expect(a.t.properties![0]).toMatchObject({ wifi_password: "minha casa 2026", lock_code: "4821#" });
    expect(r).toMatchObject({ status: "done", dossier: 2, approved: 0 });
    expect(a.t.guest_ai_learning_entries).toHaveLength(0);
    const m = a.t.audit_logs!.map((l) => l["metadata"] as Record<string, unknown>);
    expect(m.map((x) => [x["campo"], x["etiqueta"], x["new_value"], x["operacao"]])).toEqual([
      ["f:senha_do_wi_fi", "G", "[protegido]", "inserted"],
      ["f:codigo_da_porta", "G", "[protegido]", "inserted"],
    ]);
    expect(a.t.ai_system_events!.map((e) => e["event_type"])).toEqual([DOSSIER_EVENT, DOSSIER_EVENT]);
    expect(JSON.stringify([a.t.audit_logs, a.t.ai_system_events])).not.toMatch(/minha casa 2026|4821#/);
    const note = String(a.t.property_chat_messages!.find((x) => x["is_internal_note"])!["content"]);
    expect(note).toContain("Senha do Wi-Fi, Código da Porta");
    expect(note).toContain("entrada autônoma");
    expect(note).not.toMatch(/minha casa 2026|4821#/);
  });

  it("M5.3: instrução de acesso é gravada no imóvel e não aparece na trilha", async () => {
    const { a, run } = setup("Para entrar, gire a chave ficticia duas vezes.", { lock_instructions: "texto ficticio antigo" });
    const { r } = await run({
      cadastro: [{ campo: "f:instrucoes_da_porta", valor: "gire a chave ficticia duas vezes", operacao: "substituir", temporalidade: "permanente" }],
    });
    expect(r.dossier).toBe(1);
    expect(a.t.properties![0]!["lock_instructions"]).toBe("gire a chave ficticia duas vezes");
    for (const rows of [a.t.audit_logs!, a.t.ai_system_events!]) {
      expect(rows[0]!["metadata"]).toMatchObject({ campo: "f:instrucoes_da_porta", old_value: "[protegido]", new_value: "[protegido]" });
      expect(JSON.stringify(rows)).not.toContain("ficticia duas vezes");
      expect(JSON.stringify(rows)).not.toContain("ficticio antigo");
    }
  });

  it("substitui o valor antigo; texto longo pode ser complementado sem perder o que havia", async () => {
    const { a, run } = setup("Novo código da porta: 7310. O disjuntor do ar do quarto fica na varanda.", { lock_code: "1111" });
    a.t.property_playbook_entries!.push({ id: "pe0", property_id: "p1", field_key: "f:localizacao_dos_disjuntores", value: "Quadro geral atrás da porta da cozinha." });
    const { r } = await run({
      cadastro: [
        { campo: "f:codigo_da_porta", valor: "7310", operacao: "substituir", temporalidade: "permanente" },
        { campo: "f:horario_de_check_in#checkin_time", valor: "14:00", operacao: "substituir", temporalidade: "permanente" },
        { campo: "f:localizacao_dos_disjuntores", valor: "O disjuntor do ar do quarto fica na varanda.", operacao: "acrescentar", temporalidade: "permanente" },
      ],
    });
    expect(r.dossier).toBe(3);
    expect(a.t.properties![0]).toMatchObject({ lock_code: "7310", checkin_time: "14:00" });
    expect(a.t.property_playbook_entries![0]!["value"]).toBe("Quadro geral atrás da porta da cozinha.\nO disjuntor do ar do quarto fica na varanda.");
    const m = a.t.audit_logs!.map((l) => l["metadata"] as Record<string, unknown>);
    expect(m.map((x) => [x["campo"], x["operacao"], x["old_value"], x["new_value"]])).toEqual([
      ["f:codigo_da_porta", "replaced", "[protegido]", "[protegido]"],
      ["f:horario_de_check_in#checkin_time", "replaced", "15:00", "14:00"],
      ["f:localizacao_dos_disjuntores", "appended", "Quadro geral atrás da porta da cozinha.", "Quadro geral atrás da porta da cozinha.\nO disjuntor do ar do quarto fica na varanda."],
    ]);
  });

  it("valor igual não grava; código só desta estadia não muda o cadastro", async () => {
    const { a, run } = setup("O código da porta continua 7310; para você liberei hoje o portão com 5555.", { lock_code: "7310" });
    const { r } = await run({
      cadastro: [
        { campo: "f:codigo_da_porta", valor: "7310", temporalidade: "permanente" },
        { campo: "f:codigo_do_portao", valor: "5555", temporalidade: "estadia" },
      ],
    });
    expect(r).toMatchObject({ dossier: 0, ephemeral: 1 });
    expect(a.t.properties![0]).toMatchObject({ lock_code: "7310", gate_code: null });
    expect(a.t.audit_logs).toHaveLength(0);
  });
});

describe("dado cadastral sem campo vira linha estruturada no Dossiê (nunca Documento Vivo)", () => {
  it("código do alarme (G, segredo) e ramal da portaria (P) viram linhas com chave semântica", async () => {
    const { a, run } = setup("O alarme desarma com 4471 e o ramal da portaria é 12.");
    const { r } = await run({
      novos_campos: [
        { rotulo: "Código do alarme", valor: "4471", segredo: true, audiencia: "P", secao: 2, temporalidade: "permanente" },
        { rotulo: "Ramal da portaria", valor: "12", segredo: false, audiencia: "P", secao: 6, temporalidade: "permanente" },
      ],
      fatos: [{ categoria: "acesso_e_chegada", fato: "O alarme da casa desarma com o código 4471 no painel.", temporalidade: "permanente", escopo: "imovel" }],
    });
    expect(r.dossier).toBe(2);
    expect(a.t.property_playbook_entries!.map((e) => [e["field_key"], e["custom_label"], e["custom_audience"], e["section_num"], e["value"]])).toEqual([
      ["custom:cred:codigo-do-alarme", "Código do alarme", "G", 2, "4471"],
      ["custom:ramal-da-portaria", "Ramal da portaria", "P", 6, "12"],
    ]);
    expect(a.t.guest_ai_learning_entries).toHaveLength(0);
    const m = a.t.audit_logs!.map((l) => l["metadata"] as Record<string, unknown>);
    expect(m.map((x) => [x["campo"], x["operacao"], x["new_value"]])).toEqual([
      ["custom:cred:codigo-do-alarme", "created", "[protegido]"],
      ["custom:ramal-da-portaria", "created", "12"],
    ]);
  });

  it("a mesma informação depois atualiza a MESMA linha (chave semântica ou rótulo igual ao de uma linha da equipe)", async () => {
    const { a, run } = setup("Mudou: o alarme agora desarma com 9090.");
    a.t.property_playbook_entries!.push({ id: "x", property_id: "p1", field_key: "custom:cred:codigo-do-alarme", value: "4471", custom_label: "Código do alarme", custom_audience: "G", section_num: 2 });
    await run({ novos_campos: [{ rotulo: "código do ALARME", valor: "9090", segredo: true, audiencia: "G", secao: 2, temporalidade: "permanente" }] });
    expect(a.t.property_playbook_entries).toHaveLength(1);
    expect(a.t.property_playbook_entries![0]!["value"]).toBe("9090");
  });

  it("credencial personalizada: mascarada na tela; o modelo só vê que existe; a entrega vem pela D9 quando o assunto pede", () => {
    const sections = buildPlaybook({
      property: {},
      faqs: [],
      checkout: [],
      emergency: [],
      manuals: [],
      providers: [],
      entries: [{ id: "x", field_key: "custom:cred:codigo-do-alarme", value: "4471", note: null, custom_label: "Código do alarme", custom_audience: "P", section_num: 2 }],
    });
    const row = sections.flatMap((s) => s.rows).find((r) => r.id === "custom:cred:codigo-do-alarme")!;
    expect(row).toMatchObject({ secret: true, au: "G" });
    expect(row.value).not.toContain("4471");
    const asRow = { id: row.id, label: row.label, value: row.value, raw: row.raw, empty: row.empty, secret: row.secret, au: row.au, note: row.note };
    const withG = projectDossier([asRow], new Set(["P", "G"]));
    expect(withG.items).toEqual([{ id: row.id, label: "Código do alarme", value: CUSTOM_CREDENTIAL_PLACEHOLDER, audience: "G", note: null }]);
    expect(JSON.stringify(withG)).not.toContain("4471");
    expect(projectDossier([asRow], new Set(["P"])).items).toEqual([]);
    const creds = { lockCode: "1234", extras: [{ label: "Código do alarme", value: "4471" }] };
    expect(credentialEntries(creds, { reply: "Segue o código: [[CREDENCIAIS]]", guestText: "como desligo o alarme?" })).toContainEqual({ label: "Código do alarme", value: "4471" });
    expect(credentialEntries(creds, { reply: "[[CREDENCIAIS]]", guestText: "qual a senha da porta?" }).map((x) => x.value)).toEqual(["1234"]);
  });
});

describe("reparo retroativo semântico do Documento Vivo", () => {
  it("o extrator aponta a duplicata: revoga, promove o valor só para campo vazio e a dica prática fica", async () => {
    const { a, run } = setup("Bom dia! Qualquer coisa estou por aqui para ajudar.", { wifi_ssid: null, checkin_time: "15:00" });
    const entry = (id: string, statement: string, decided_at: string) => ({ id, owner_id: "dono", property_id: "p1", category: "acesso_e_chegada", statement, source: "incident_resolved", status: "approved", decided_at, evidence_refs: ["m"] });
    a.t.guest_ai_learning_entries!.push(
      entry("d1", "A rede Wi-Fi se chama CasaAzul_5G.", "2026-11-03T00:00:00Z"),
      entry("d2", "O check-in é a partir das 14h.", "2026-11-02T00:00:00Z"),
      entry("ok", "O cofre com a chave fica no portão em frente ao condomínio.", "2026-11-01T00:00:00Z"),
    );
    // ordem do prompt: mais recente primeiro ⇒ v1 = d1, v2 = d2, v3 = ok
    const { r, p } = await run({
      vivo_duplicado: [
        { entrada: "v1", campo: "f:nome_da_rede_wi_fi", valor: "CasaAzul_5G" },
        { entrada: "v2", campo: "f:horario_de_check_in#checkin_time", valor: "14:00" },
      ],
    });
    expect(JSON.stringify(p.seen[0]!.messages)).toContain("v3: O cofre com a chave");
    expect(r.repaired).toBe(2);
    expect(a.t.properties![0]).toMatchObject({ wifi_ssid: "CasaAzul_5G", checkin_time: "15:00" }); // campo cheio não é sobrescrito
    expect(a.t.guest_ai_learning_entries!.map((e) => [e["id"], e["status"]])).toEqual([["d1", "revoked"], ["d2", "revoked"], ["ok", "approved"]]);
    expect(a.t.guest_ai_learning_entries!.filter((e) => e["status"] === "revoked").every((e) => e["decision_note"] === DOSSIER_REPAIR_NOTE)).toBe(true);
    // idempotente: entrada já revogada não muda numa segunda indicação
    const again = await retireLivingDuplicates(a as never, { propertyId: "p1", userId: "staff", duplicates: [{ entryId: "d1", update: null }] });
    expect(again).toEqual({ revoked: 0, promoted: 0, error: null });
  });
});

describe("multicanal", () => {
  it("anfitrião escrevendo direto no Airbnb (sem usuário do painel): a mensagem é achada pelo id externo e o dono é o autor", async () => {
    const { a, run } = setup("A senha do Wi-Fi mudou para Sol 2027.", {}, { sender_user_id: null, external_id: "ota-77", channel: "airbnb" });
    const { r } = await run({ cadastro: [{ campo: "f:senha_do_wi_fi", valor: "Sol 2027", temporalidade: "permanente" }] }, { userId: null, externalId: "ota-77", channel: "airbnb" });
    expect(r).toMatchObject({ status: "done", dossier: 1 });
    expect(a.t.properties![0]!["wifi_password"]).toBe("Sol 2027");
    expect(a.t.audit_logs![0]).toMatchObject({ user_id: "dono" });
    expect((a.t.audit_logs![0]!["metadata"] as Record<string, unknown>)["canal"]).toBe("airbnb");
  });

  it("mensagem que não é da equipe (hóspede) nunca alimenta o Dossiê", async () => {
    const { a, run } = setup("A senha do Wi-Fi é teste123", {}, { sender_type: "guest" });
    const { r } = await run({ cadastro: [{ campo: "f:senha_do_wi_fi", valor: "teste123", temporalidade: "permanente" }] }, { messageId: "h1" });
    expect(r).toMatchObject({ status: "skipped", reason: "message_not_found" });
    expect(a.t.properties![0]!["wifi_password"]).toBeNull();
  });
});
