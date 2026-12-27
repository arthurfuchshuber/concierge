/**
 * M7.5.83 (27/12/2026) · a IA sabe o que já aconteceu no imóvel com outras estadias, sem dado de terceiro e sem dizer ao
 * hóspede. Sem modelo: leitura real do contexto (`buildGuestContext`) até o texto que chega à IA (`composeTurnPrompt`).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { composeTurnPrompt } from "@/lib/guest-ai/composer";
import { buildGuestContext } from "@/lib/guest-ai/context/builder.server";
import { normalizeHistory } from "@/lib/guest-ai/history";
import { SECRET_SCRUBBER } from "@/lib/guest-ai/secret-scrub";
import { buildSystemPrompt } from "@/lib/guest-ai/system-prompt";
import { loadPriorIncidents, summaryIsClear } from "@/lib/guest-ai-incidents/property-history.server";
import { IDS, makeDb } from "./helpers/fixtures";
import { CONV, MSG, conversationContext, row } from "./helpers/b21-fixtures";

type Row = Record<string, unknown>;
const NOW = "2027-01-10T12:00:00Z";
const OTHER_RES = "reserva-anterior";
const OTHER_CONV = "conversa-anterior";
const inc = (over: Row = {}): Row => ({
  id: "i1", tenant_id: IDS.owner1, property_id: IDS.prop1, conversation_id: OTHER_CONV, reservation_id: OTHER_RES, category: "internet", summary: "Internet lenta mesmo depois de reiniciar o roteador",
  status: "resolved", resolved_by: "human", resolution_reason: "fala do hóspede anterior", opened_at: "2027-01-02T10:00:00Z", ...over,
});
const past = (contacts: Row = {}, over: Row = {}): Row => ({ id: OTHER_RES, property_id: IDS.prop1, status: "confirmed", source: "channex", checkin_date: "2027-01-01", checkout_date: "2027-01-04", guest_contacts: { names: ["Marina Duarte"], phones: ["+55 45 99911-2233"], emails: ["marina@exemplo.com"], ...contacts }, ...over });
const ME = { propertyId: IDS.prop1, tenantId: IDS.owner1, conversationId: IDS.conv1, reservationId: IDS.res1 };

function db(incidents: Row[], stays: Row[] = [past()], fail?: string) {
  const d = makeDb({ guest_ai_incidents: incidents });
  d.tables["property_reservations"]!.push(...stays);
  if (fail) d.failTables.add(fail);
  return d as never;
}
const load = (incidents: Row[], stays?: Row[], fail?: string) => loadPriorIncidents(db(incidents, stays, fail), ME, Date.parse(NOW));
const items = async (...a: Parameters<typeof load>) => {
  const r = await load(...a);
  if (r.status !== "available") throw new Error(r.status);
  return r.items;
};

describe("o que entra", () => {
  it("ocorrência de outra estadia do mesmo imóvel, com data, assunto, situação e resumo", async () => {
    expect(await items([inc()])).toEqual([{ on: "2027-01-02", category: "internet", outcome: "encerrada_sem_registro_da_solucao", summary: "Internet lenta mesmo depois de reiniciar o roteador" }]);
  });
  it("a da própria conversa ou reserva não se repete aqui", async () => {
    expect(await items([inc({ conversation_id: IDS.conv1 }), inc({ reservation_id: IDS.res1 })])).toEqual([]);
  });
  it("outro imóvel, outra conta, antes da M7.5.74 ou fora dos 60 dias: nunca", async () => {
    expect(await items([inc({ property_id: IDS.prop2 }), inc({ tenant_id: IDS.owner2 }), inc({ opened_at: "2026-12-26T21:12:00Z" })])).toEqual([]);
    const later = await loadPriorIncidents(db([inc()]), ME, Date.parse("2027-04-01T00:00:00Z"));
    expect(later).toEqual({ status: "available", items: [] });
  });
  it("situação: aberta, encerrada pela conversa e encerrada sem registro da solução", async () => {
    const got = await items([inc({ status: "open", resolved_by: null }), inc({ resolved_by: "ai" }), inc()]);
    expect(got.map((x) => x.outcome).sort()).toEqual(["aberta", "encerrada_pela_conversa", "encerrada_sem_registro_da_solucao"]);
  });
  it("no máximo cinco", async () => expect(await items(Array.from({ length: 9 }, (_, i) => inc({ id: `i${i}` })))).toHaveLength(5));
  it("falha de leitura não é histórico vazio", async () => {
    expect(await load([inc()], undefined, "guest_ai_incidents")).toEqual({ status: "unavailable" });
    expect(await load([])).toEqual({ status: "available", items: [] });
  });
});

describe("dado de quem se hospedou antes", () => {
  const summaryOf = async (summary: string, stays?: Row[], fail?: string) => (await items([inc({ summary })], stays, fail))[0]!;
  it.each([
    ["nome completo", "Marina Duarte está sem internet"],
    ["só o primeiro nome, minúsculo", "marina relata internet lenta"],
    ["só o sobrenome", "Família Duarte sem internet"],
    ["telefone como no cadastro", "Sem internet, ligar +55 45 99911-2233"],
    ["telefone sem o país", "Sem internet, ligar 9991-12233"],
    ["e-mail", "Sem internet, avisar marina@exemplo.com"],
    ["e-mail de outra pessoa", "Sem internet, avisar outro@exemplo.com"],
    ["código da reserva", "Sem internet na reserva HMABCD1234"],
  ])("%s no resumo ⇒ o resumo fica fora, o resto vai", async (_n, s) => {
    expect(await summaryOf(s)).toEqual({ on: "2027-01-02", category: "internet", outcome: "encerrada_sem_registro_da_solucao", summary: null });
  });
  it("nome que só existe no cadastro da conversa também conta", async () => {
    const d = db([inc({ summary: "Cibele sem internet" })]) as unknown as ReturnType<typeof makeDb>;
    d.tables["property_chat_conversations"]!.push({ id: OTHER_CONV, property_id: IDS.prop1, reservation_id: OTHER_RES, guest_name: "Cibele Prado" });
    expect(await loadPriorIncidents(d as never, ME, Date.parse(NOW))).toMatchObject({ items: [{ summary: null }] });
  });
  it("nome fora do alfabeto latino é reconhecido", () => {
    expect(summaryIsClear("Hóspede 치경 sem internet", { names: ["치경"], emails: [], phones: [] })).toBe(false);
    expect(summaryIsClear("Internet lenta", { names: ["치경"], emails: [], phones: [] })).toBe(true);
  });
  it.each([
    ["Li Wei", "Li relatou que a internet caiu", false],
    ["Wei Li", "Internet caiu, segundo LI", false],
    ["Li", "Li sem internet", false],
    ["Li Wei", "Internet lenta no quarto", true],
    ["Maria da Silva", "Falta de luz da cozinha e dos quartos", true],
    ["Ana dos Reis e Souza", "Falta de luz dos quartos e da sala", true],
    ["Maria da Silva", "Silva sem luz", false],
    ["Da Costa", "Luz da cozinha apagada", false],
  ])("parte curta do nome conta; ligação só no meio não conta: %s", (name, text, clear) => {
    expect(summaryIsClear(text, { names: [name], emails: [], phones: [] })).toBe(clear);
  });
  it("reserva não encontrada, de outro imóvel, sem vínculo, sem nome ou leitura que falha ⇒ sem resumo", async () => {
    const s = "Internet lenta";
    expect((await summaryOf(s, [])).summary).toBeNull();
    expect((await summaryOf(s, [past({}, { property_id: IDS.prop2 })])).summary).toBeNull();
    expect((await items([inc({ reservation_id: null, summary: s })]))[0]!.summary).toBeNull();
    expect((await summaryOf(s, [past({ names: [] })])).summary).toBeNull();
    expect((await summaryOf(s, undefined, "property_chat_conversations")).summary).toBeNull();
    expect((await summaryOf(s)).summary).toBe(s);
  });
  it("telefone depois do corte de 200 caracteres ainda barra o resumo", async () => {
    expect((await summaryOf(`${"Internet lenta. ".repeat(13)}Ligar 45 99911-2233`)).summary).toBeNull();
  });
});

describe("do banco ao texto que a IA lê", () => {
  beforeEach(() => void vi.useFakeTimers({ now: new Date(NOW), toFake: ["Date"] }));
  afterEach(() => void vi.useRealTimers());
  const guide = { surface: "guide_chat", conversationId: IDS.conv1, messageId: IDS.msg1 } as const;
  const prompt = async (incidents: Row[], fail?: string) => {
    const ctx = await buildGuestContext(guide, { db: db(incidents, undefined, fail), now: () => new Date("2026-11-10T12:00:00Z") });
    const base = conversationContext({});
    const g = conversationContext({ stay: { ...base.guest.stay!, internalOps: ctx.stay!.internalOps } });
    const history = normalizeHistory([row({ id: MSG, created_at: "2026-11-03T10:00:00.000000+00:00", content: "A internet caiu" })], { conversationId: CONV, currentMessageId: MSG });
    const out = composeTurnPrompt({ context: g, history }, { guard: SECRET_SCRUBBER });
    if (out.kind !== "prompt") throw new Error(out.kind);
    return out.prompt.messages.map((m) => m.content as string).join("\n");
  };
  it("chega como conhecimento interno, com o limite do registro e sem a fala do hóspede anterior", async () => {
    const p = await prompt([inc()]);
    for (const t of ["ocorrencias_de_outras_estadias", "somente_conhecimento_interno", "nao_prova_que_a_causa_e_a_mesma", "Internet lenta mesmo depois", "2027-01-02"]) expect(p).toContain(t);
    for (const t of ["Marina", "99911", "fala do hóspede anterior"]) expect(p).not.toContain(t);
  });
  it("senha no resumo sai pela varredura que já existe", async () => {
    expect(await prompt([inc({ category: "acesso", summary: "Cofre não abre com a senha 4821" })])).not.toContain("4821");
  });
  it("sem histórico, nada; leitura com falha é dita como falha e o turno segue", async () => {
    expect(await prompt([])).not.toContain("ocorrencias_de_outras_estadias");
    expect(await prompt([inc()], "guest_ai_incidents")).toContain("leitura_indisponivel_nao_conclua_que_nunca_aconteceu");
  });
});

it("roteiro: uso interno, nunca fundamento do que se diz ao hóspede; a repetição julgada vai à equipe", () => {
  const p = buildSystemPrompt("airbnb");
  expect(p).toMatch(/inclusive de outras estadias\) é só para você .* nunca é fundamento do que você diz ao hóspede/);
  expect(p).toMatch(/se julgar que o problema de agora é o mesmo de antes, conte isso à equipe.* sem dado de quem se hospedou antes/);
});
