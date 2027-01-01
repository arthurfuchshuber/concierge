/** M7.5.125: informação do momento ou superada sai de uso sozinha, sem ninguém mexer na tela. */
import { describe, expect, it } from "vitest";
import { SUPERSEDED_NOTE, learnFromTeamMessage } from "../silent.server";
import { proposeLearningCandidate } from "@/lib/guest-ai-learning.server";
import { normalizeLivingRows } from "@/lib/guest-ai/learning/learning";
import { fakeAdmin, provider } from "./fake-admin";

const ON = { GUEST_AI_LEARNING_EXTRACTOR: "on" };
const INPUT = { conversationId: "c1", userId: "staff", content: "O ferro de passar fica na prateleira de cima do armário do corredor." };
const FERRO = { categoria: "equipamentos", fato: "O ferro de passar fica na prateleira de cima do armário do corredor.", temporalidade: "permanente", escopo: "imovel" };
const run = (a: ReturnType<typeof fakeAdmin>, body: unknown) =>
  learnFromTeamMessage(INPUT, { env: ON, admin: a, provider: provider(body), propose: (c) => proposeLearningCandidate(c, { db: a as never }), log: () => {} });

describe("M7.5.125 entrada superada pela equipe", () => {
  it("é revogada sozinha, com registro, sem apagar a evidência", async () => {
    const a = fakeAdmin({ owner: "dono", ai_train: ["staff"] });
    await run(a, { fatos: [FERRO] });
    const r = await run(a, { vivo_superado: ["v1", "v9"], fatos: [] });
    expect(r).toMatchObject({ status: "done", repaired: 1 });
    expect(a.t.guest_ai_learning_entries![0]).toMatchObject({ status: "revoked", decision_note: SUPERSEDED_NOTE, evidence_refs: ["h1"] });
    expect(a.t.guest_ai_learning_events!.map((e) => e["status"])).toEqual(["approved", "revoked"]);
  });
  it("sem permissão de treinar a IA, ninguém revoga em nome do atendente", async () => {
    const a = fakeAdmin({ owner: "dono", ai_train: ["staff"] });
    await run(a, { fatos: [FERRO] });
    const b = fakeAdmin({ owner: "dono" });
    b.t.guest_ai_learning_entries!.push({ ...a.t.guest_ai_learning_entries![0]! });
    await run(b, { vivo_superado: ["v1"], fatos: [] });
    expect(b.t.guest_ai_learning_entries![0]).toMatchObject({ status: "approved" });
  });
});

describe("M7.5.125 resposta de botão sem marca de duradoura", () => {
  const row = (id: string, refs: string[]) => ({ id, property_id: "p1", category: "duvidas_frequentes", source: "team_instruction", statement: `Frase de teste número ${id}.`, decided_at: "2026-12-31T21:00:00Z", evidence_refs: refs });
  it("não é mais usada; a duradoura e as demais origens continuam", () => {
    const rows = [row("momento", ["decision:1", "by:u"]), row("duradoura", ["decision:2", "by:u", "lasting"]), row("mensagem", ["m1"])];
    expect(normalizeLivingRows("p1", rows).map((i) => i.id).sort()).toEqual(["duradoura", "mensagem"]);
  });
});
