/**
 * Auto-aprendizado silencioso (10/11/2026): mensagem da equipe ⇒ fato aprovado na hora (em nome do atendente
 * com permissão), estadia não vira regra, escopo por réplica do mesmo dono, desfazer e mensagem apagada.
 */
import { describe, expect, it } from "vitest";
import {
  AUTO_APPROVED_NOTE,
  SOURCE_DELETED_NOTE,
  closeLearningForDeletedMessage,
  learnFromTeamMessage,
  decideLearning,
  setLearningScope,
  undoLearning,
} from "../silent.server";
import { buildTeamLearningPrompt, parseTeamLearningOutput } from "../team-learning";
import { proposeLearningCandidate } from "@/lib/guest-ai-learning.server";
import { fakeAdmin, provider } from "./fake-admin";

const ON = { GUEST_AI_LEARNING_EXTRACTOR: "on" };

const FERRO = { categoria: "equipamentos", fato: "O ferro de passar fica na prateleira de cima do armário do corredor.", temporalidade: "permanente", escopo: "imovel" };
const COLETA = { ...FERRO, fato: "A coleta de lixo reciclável na cidade passa às terças-feiras pela manhã.", categoria: "vizinhanca" };
const INPUT = { conversationId: "c1", userId: "staff", content: "O ferro de passar fica na prateleira de cima do armário do corredor." };
const run = (admin: ReturnType<typeof fakeAdmin>, body: unknown, env: Record<string, string> = ON) =>
  learnFromTeamMessage(INPUT, { env, admin, provider: provider(body), propose: (c) => proposeLearningCandidate(c, { db: admin as never }), log: () => {} });

describe("auto-aprendizado: mensagem da equipe", () => {
  it("atendente com permissão ⇒ fato APROVADO na hora, em nome dele, com a mensagem como evidência", async () => {
    const a = fakeAdmin({ owner: "dono", ai_train: ["staff"] });
    const r = await run(a, { fatos: [FERRO] });
    expect(r).toMatchObject({ status: "done", approved: 1, pending: 0 });
    expect(a.t.guest_ai_learning_entries![0]).toMatchObject({ property_id: "p1", status: "approved", decided_by: "staff", decision_note: AUTO_APPROVED_NOTE, evidence_refs: ["h1"] });
    expect(a.t.guest_ai_learning_events!.map((e) => e["status"])).toEqual(["approved"]);
  });
  it("atendente SEM permissão de treinar a IA ⇒ fato fica pendente (não vira verdade sozinho)", async () => {
    const a = fakeAdmin({ owner: "dono" });
    const r = await run(a, { fatos: [FERRO] });
    expect(r).toMatchObject({ approved: 0, pending: 1 });
    expect(a.t.guest_ai_learning_entries![0]).toMatchObject({ status: "pending" });
  });
  it("fato da estadia (temporalidade 'estadia') não vira regra do imóvel", async () => {
    const a = fakeAdmin({ owner: "dono", ai_train: ["staff"] });
    const r = await run(a, { fatos: [{ ...FERRO, fato: "A lâmpada do quarto queimou e será trocada pela manutenção.", temporalidade: "estadia" }] });
    expect(r).toMatchObject({ approved: 0, ephemeral: 1 });
    expect(a.t.guest_ai_learning_entries).toHaveLength(0);
  });
  it("senha (extração universal, 02/12/2026): vai ao modelo e ao Dossiê, nunca ao Documento Vivo", async () => {
    const a = fakeAdmin({ owner: "dono", ai_train: ["staff"] });
    a.t.property_chat_messages![1]!["content"] = "A senha do Wi-Fi é Corredor#2024 e o roteador fica na sala.";
    const p = provider({ cadastro: [{ campo: "f:senha_do_wi_fi", valor: "Corredor#2024", temporalidade: "permanente" }], fatos: [{ ...FERRO, fato: "A senha do Wi-Fi da casa é Corredor#2024 para todos." }] });
    const r = await learnFromTeamMessage({ ...INPUT, content: "A senha do Wi-Fi é Corredor#2024 e o roteador fica na sala." }, { env: ON, admin: a, provider: p, propose: (c) => proposeLearningCandidate(c, { db: a as never }), log: () => {} });
    expect(JSON.stringify(p.seen[0]!.messages)).toContain("Corredor#2024");
    expect(a.t.properties![0]!["wifi_password"]).toBe("Corredor#2024");
    expect(r).toMatchObject({ dossier: 1, approved: 0 });
    expect(a.t.guest_ai_learning_entries).toHaveLength(0);
  });
  it("escopo cidade ⇒ réplica aprovada só nos imóveis do MESMO dono na mesma cidade", async () => {
    const a = fakeAdmin({ owner: "dono", ai_train: ["staff"] });
    const r = await run(a, { fatos: [{ ...FERRO, fato: "A coleta de lixo reciclável na cidade passa às terças-feiras pela manhã.", categoria: "vizinhanca", escopo: "cidade" }] });
    expect(r).toMatchObject({ approved: 1, replicated: 1 });
    const props = a.t.guest_ai_learning_entries!.filter((e) => e["status"] === "approved").map((e) => e["property_id"]).sort();
    expect(props).toEqual(["p1", "p2"]);
  });
  it("desligado: nada é lido nem chamado", async () => {
    const a = fakeAdmin({ owner: "dono", ai_train: ["staff"] });
    const p = provider({ fatos: [FERRO] });
    const r = await learnFromTeamMessage(INPUT, { env: {}, admin: a, provider: p, log: () => {} });
    expect(r.status).toBe("off");
    expect(p.calls).toBe(0);
  });
});

describe("governança por exceção: desfazer, escopo e mensagem apagada", () => {
  it("mensagem da equipe apagada ⇒ aprendizado e réplicas saem do Documento Vivo na hora", async () => {
    const a = fakeAdmin({ owner: "dono", ai_train: ["staff"] });
    await run(a, { fatos: [{ ...FERRO, fato: "A coleta de lixo reciclável na cidade passa às terças-feiras pela manhã.", categoria: "vizinhanca", escopo: "cidade" }] });
    const n = await closeLearningForDeletedMessage({ messageId: "h1", userId: "staff" }, { admin: a });
    expect(n).toBe(2);
    expect(a.t.guest_ai_learning_entries!.every((e) => e["status"] === "revoked" && e["decision_note"] === SOURCE_DELETED_NOTE)).toBe(true);
  });
  it("desfazer (1 clique) exige permissão e revoga entrada e réplicas", async () => {
    const a = fakeAdmin({ owner: "dono", ai_train: ["staff"] });
    await run(a, { fatos: [{ ...FERRO, fato: "A coleta de lixo reciclável na cidade passa às terças-feiras pela manhã.", categoria: "vizinhanca", escopo: "cidade" }] });
    await expect(undoLearning({ entryId: "e1", userId: "intruso" }, { admin: a })).rejects.toThrow("not_authorized");
    expect(await undoLearning({ entryId: "e1", userId: "staff" }, { admin: a })).toBe(2);
  });
  it("ajustar escopo: cidade ⇒ imóvel remove a réplica; imóvel ⇒ conta replica em todos os imóveis do dono", async () => {
    const a = fakeAdmin({ owner: "dono", ai_train: ["staff"] });
    await run(a, { fatos: [{ ...FERRO, fato: "A coleta de lixo reciclável na cidade passa às terças-feiras pela manhã.", categoria: "vizinhanca", escopo: "cidade" }] });
    expect(await setLearningScope({ entryId: "e1", userId: "staff", scope: "property" }, { admin: a })).toEqual({ removed: 1, replicated: 0 });
    const r = await setLearningScope({ entryId: "e1", userId: "staff", scope: "account" }, { admin: a });
    expect(r.replicated).toBe(2);
    const active = a.t.guest_ai_learning_entries!.filter((e) => e["status"] === "approved").map((e) => e["property_id"]).sort();
    expect(active).toEqual(["p1", "p2", "p3"]);
    expect(active).not.toContain("p9");
  });
  it("Desfazer na tela de Aprendizados ⇒ origem E cópias saem; aprovar e recusar seguem na RPC", async () => {
    const a = fakeAdmin({ owner: "dono", ai_train: ["staff"] });
    await run(a, { fatos: [COLETA] });
    await setLearningScope({ entryId: "e1", userId: "staff", scope: "account" }, { admin: a });
    const calls: string[] = [];
    const rpc = async (x: string) => (calls.push(x), x === "approve" ? "approved" : "rejected");
    await expect(decideLearning({ entryId: "e1", userId: "intruso", action: "revoke" }, rpc, { admin: a })).rejects.toThrow("not_authorized");
    expect(a.t.guest_ai_learning_entries!.every((e) => e["status"] === "approved")).toBe(true);
    expect(await decideLearning({ entryId: "e1", userId: "staff", action: "revoke" }, rpc, { admin: a })).toBe("revoked");
    expect(a.t.guest_ai_learning_entries!.map((e) => e["status"])).toEqual(["revoked", "revoked", "revoked"]);
    await expect(decideLearning({ entryId: "e1", userId: "staff", action: "revoke" }, rpc, { admin: a })).rejects.toThrow("invalid_transition");
    expect(calls).toEqual([]);
    expect(await decideLearning({ entryId: "e1", userId: "staff", action: "approve" }, rpc, { admin: a })).toBe("approved");
    expect(await decideLearning({ entryId: "e1", userId: "staff", action: "reject" }, rpc, { admin: a })).toBe("rejected");
  });
  it("cópia que não fecha ⇒ erro, a original segue ativa e à vista; repetir conclui sem sobra", async () => {
    const a = fakeAdmin({ owner: "dono", ai_train: ["staff"] });
    await run(a, { fatos: [COLETA] });
    await setLearningScope({ entryId: "e1", userId: "staff", scope: "account" }, { admin: a });
    const stuck = a.t.guest_ai_learning_entries![2]!;
    const from = a.from;
    // o banco recusa só a gravação da 2ª cópia
    const failing = {
      ...a,
      from: (table: string) => {
        const q = from(table) as { update: (p: unknown) => unknown; eq: (c: string, v: unknown) => unknown };
        const { update, eq } = q;
        let writing = false;
        q.update = (p) => ((writing = true), update(p));
        q.eq = (c, v) => eq(c, writing && c === "id" && v === stuck["id"] ? "recusada" : v);
        return q;
      },
    };
    const revoke = (admin: unknown) => decideLearning({ entryId: "e1", userId: "staff", action: "revoke" }, async () => "x", { admin: admin as never });
    await expect(revoke(failing)).rejects.toThrow("replica_close_failed");
    expect(a.t.guest_ai_learning_entries!.map((e) => e["status"])).toEqual(["approved", "revoked", "approved"]);
    expect(await closeLearningForDeletedMessage({ messageId: "h1", userId: "staff" }, { admin: failing as never })).toBe(0);
    expect(a.t.guest_ai_learning_entries![0]!["status"]).toBe("approved");
    expect(await revoke(a)).toBe("revoked");
    expect(a.t.guest_ai_learning_entries!.every((e) => e["status"] === "revoked")).toBe(true);
    // cada linha tem o seu evento de revogação, uma vez só
    const revoked = a.t.guest_ai_learning_events!.filter((e) => e["status"] === "revoked").map((e) => String(e["entry_id"])).sort();
    expect(revoked).toEqual(a.t.guest_ai_learning_entries!.map((e) => String(e["id"])).sort());
  });
  it("Desfazer no meio de uma ampliação ⇒ em qualquer ponto, nenhuma cópia sobra ativa", async () => {
    // a ampliação para a conta cria 2 cópias; o Desfazer entra antes da 1ª, entre as duas ou depois da 2ª
    for (const at of [0, 1, 2]) {
      const a = fakeAdmin({ owner: "dono", ai_train: ["staff"] });
      await run(a, { fatos: [COLETA] });
      let made = 0;
      const undo = () => undoLearning({ entryId: "e1", userId: "staff" }, { admin: a });
      const propose = async (c: Parameters<typeof proposeLearningCandidate>[0]) => {
        if (made === at) await undo();
        const r = await proposeLearningCandidate(c, { db: a as never });
        made += 1;
        if (made === 2 && at === 2) await undo();
        return r;
      };
      await expect(setLearningScope({ entryId: "e1", userId: "staff", scope: "account" }, { admin: a, propose })).rejects.toThrow("invalid_transition");
      expect(made).toBe(2);
      expect(a.t.guest_ai_learning_entries!.filter((e) => ["approved", "pending"].includes(String(e["status"])))).toEqual([]);
    }
  });
  it("mensagem apagada enquanto o aprendizado automático ainda copia ⇒ nenhuma cópia sobra ativa", async () => {
    // cidade: origem + 1 cópia; a mensagem é apagada antes ou depois de a cópia ser proposta
    for (const when of ["antes", "depois"]) {
      const a = fakeAdmin({ owner: "dono", ai_train: ["staff"] });
      let n = 0;
      const del = () => closeLearningForDeletedMessage({ messageId: "h1", userId: "staff" }, { admin: a });
      const r = await learnFromTeamMessage(INPUT, {
        env: ON,
        admin: a,
        provider: provider({ fatos: [{ ...COLETA, escopo: "cidade" }] }),
        log: () => {},
        propose: async (c) => {
          n += 1;
          if (n === 2 && when === "antes") await del();
          const x = await proposeLearningCandidate(c, { db: a as never });
          if (n === 2 && when === "depois") await del();
          return x;
        },
      });
      expect(n).toBe(2);
      expect(r).toMatchObject({ status: "done", replicated: 0 });
      expect(a.t.guest_ai_learning_entries!.filter((e) => ["approved", "pending"].includes(String(e["status"])))).toEqual([]);
    }
  });
  it("ampliação que entra durante o Desfazer ⇒ a 2ª varredura fecha a cópia nova", async () => {
    const a = fakeAdmin({ owner: "dono", ai_train: ["staff"] });
    await run(a, { fatos: [COLETA] });
    const from = a.from;
    let injected = false;
    // a cópia nasce logo antes de a original ser revogada, já depois da 1ª varredura
    const racing = {
      ...a,
      from: (table: string) => {
        const q = from(table) as { update: (p: unknown) => unknown };
        const { update } = q;
        q.update = (p) => {
          if (!injected) {
            injected = true;
            a.t.guest_ai_learning_entries!.push({ id: "corrida", owner_id: "dono", property_id: "p2", status: "approved", evidence_refs: ["replica:e1"] });
          }
          return update(p);
        };
        return q;
      },
    };
    expect(await undoLearning({ entryId: "e1", userId: "staff" }, { admin: racing as never })).toBe(2);
    expect(a.t.guest_ai_learning_entries!.every((e) => e["status"] === "revoked")).toBe(true);
  });
  it.each(["city", "account"] as const)("ampliar para '%s' sem permissão é recusado e não cria cópia", async (scope) => {
    const a = fakeAdmin({ owner: "dono", ai_train: ["staff"] });
    await run(a, { fatos: [COLETA] });
    await expect(setLearningScope({ entryId: "e1", userId: "intruso", scope }, { admin: a })).rejects.toThrow("not_authorized");
    await expect(setLearningScope({ entryId: "e1", userId: "outro", scope }, { admin: a })).rejects.toThrow("not_authorized");
    expect(a.t.guest_ai_learning_entries).toHaveLength(1);
  });
});

describe("prompt e parser do aprendizado da equipe", () => {
  it("mensagem curta (saudação) não chama o modelo; só fatos permanentes passam; escopo desconhecido ⇒ imóvel", () => {
    expect(buildTeamLearningPrompt("Oi! Tudo bem?", [])).toBeNull();
    const r = parseTeamLearningOutput({ fatos: [{ ...FERRO, escopo: "planeta" }, { ...FERRO, temporalidade: "estadia" }, { categoria: "x", fato: "y" }] });
    expect(r.facts.map((f) => f.scope)).toEqual(["property"]);
    expect(r).toMatchObject({ ephemeral: 1, dropped: 1 });
  });
});

describe("extrator de situações encerradas: aprovação automática em nome do dono", () => {
  it("autoApproveForOwner aprova o pendente com o dono do imóvel como autor", async () => {
    const { autoApproveForOwner, AUTO_LEARN_NOTE } = await import("../silent.server");
    const a = fakeAdmin({ owner: "dono" });
    a.t.guest_ai_learning_entries!.push({ id: "x1", property_id: "p1", status: "pending", decided_by: null, decided_at: null, evidence_refs: ["m"] });
    expect(await autoApproveForOwner("x1", "p1", { admin: a })).toBe(true);
    expect(a.t.guest_ai_learning_entries![0]).toMatchObject({ status: "approved", decided_by: "dono", decision_note: AUTO_LEARN_NOTE });
    // já decidido: não aprova de novo
    expect(await autoApproveForOwner("x1", "p1", { admin: a })).toBe(false);
  });
});

describe("M7.5.61: conferência com o cadastro", () => {
  it("a conversa anterior vai sem o valor cadastrado, e o fato com ele não é guardado", async () => {
    const a = fakeAdmin({ owner: "dono", ai_train: ["staff"] });
    Object.assign(a.t.properties!.find((p) => p["id"] === "p1")!, { lock_code: "casa7788" });
    a.t.property_chat_messages!.push({ id: "g0", conversation_id: "c1", role: "user", sender_type: "guest", sender_user_id: null, content: "Era Casa 7788 mesmo?", is_internal_note: false, created_at: "2026-11-10T09:59:00Z" });
    const fato = (f: string) => ({ categoria: "equipamentos", fato: f, temporalidade: "permanente", escopo: "imovel" });
    const p = provider({ cadastro: [], novos_campos: [], vivo_duplicado: [], fatos: [fato("O painel do corredor aceita Casa 7788."), fato("O ferro de passar fica no armário do corredor.")] });
    const r = await learnFromTeamMessage(INPUT, { env: ON, admin: a, provider: p, propose: (c) => proposeLearningCandidate(c, { db: a as never }), log: () => {} });
    const sent = JSON.stringify(p.seen[0]!.messages);
    expect(sent).toContain("mesmo?");
    expect(sent).not.toContain("7788");
    expect(r).toMatchObject({ status: "done", approved: 1, refused: 1 });
    expect(a.t.guest_ai_learning_entries!.map((e) => e["statement"])).toEqual(["O ferro de passar fica no armário do corredor."]);
  });

  it("sem a conferência: o modelo recebe só a mensagem da equipe, o Dossiê é preenchido e nenhum fato é gravado", async () => {
    const a = fakeAdmin({ owner: "dono", ai_train: ["staff"] });
    const from = a.from;
    // a leitura da conta (filtro de arquivados) é só da conferência
    a.from = ((t: string) => {
      const q = from(t);
      return t === "properties" ? Object.assign(q, { is: () => { throw new Error("leitura"); } }) : q;
    }) as typeof a.from;
    const p = provider({ cadastro: [{ campo: "f:instrucoes_da_porta", valor: "gire a chave ficticia duas vezes", operacao: "substituir", temporalidade: "permanente" }], novos_campos: [], vivo_duplicado: [], fatos: [FERRO] });
    const r = await learnFromTeamMessage(INPUT, { env: ON, admin: a, provider: p, propose: (c) => proposeLearningCandidate(c, { db: a as never }), log: () => {} });
    const sent = JSON.stringify(p.seen[0]!.messages);
    expect(sent).toContain(INPUT.content);
    expect(sent).not.toContain("Onde fica o ferro de passar?");
    expect(r).toMatchObject({ status: "done", dossier: 1, approved: 0, pending: 0, refused: 1 });
    expect(a.t.guest_ai_learning_entries).toEqual([]);
  });
});
