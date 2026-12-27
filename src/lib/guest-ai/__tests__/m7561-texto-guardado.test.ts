// M7.5.61 (etapa 2): o que fica guardado passa pela mesma conferência com o cadastro. Valores fictícios.
import { describe, expect, it, vi } from "vitest";
import { proposeLearningCandidate } from "@/lib/guest-ai-learning.server";
import { extractAndProposeLearnings } from "@/lib/guest-ai-learning/extractor.server";
import type { GuestAiDb } from "@/lib/guest-ai/data/client.server";
import { fetchStoredTextGuard, type StoredTextGuard } from "@/lib/guest-ai/data/credentials.server";
import { createRegisteredValueMatcher } from "@/lib/guest-ai/data/registered-value-scrub";
import { SECRET_MARKER as X } from "@/lib/guest-ai/secret-scrub";
import { validateStayMemoryOutput } from "@/lib/guest-memory/contracts";
import { okJson } from "./helpers/turn-provider";

type Row = Record<string, unknown>;
const HOUSE = { archived_at: null, city: "Foz do Iguaçu" };
const PROPS: Row[] = [
  { ...HOUSE, id: "p1", owner_id: "o1", name: "Studio 101", address: "Rua das Flores, 60", lock_code: "4821" },
  { ...HOUSE, id: "p2", owner_id: "o1", name: "Studio 102", address: "Rua das Flores, 60", gate_code: "7391" },
  { ...HOUSE, id: "p3", owner_id: "o1", name: "Casa Azul", address: "Rua do Lago, 9", lock_code: "88" },
  { ...HOUSE, id: "p4", owner_id: "o2", name: "De outra conta", address: "Rua das Flores, 60", wifi_password: "girassol" },
];
const EXTRAS: Row[] = [{ property_id: "p1", field_key: "custom:cred:alarme", value: "casa7788" }];

function fakeDb(o: { failOn?: string; props?: Row[] } = {}) {
  const seen: string[] = [];
  let read = 0;
  const from = (table: string) => {
    read += 1;
    const step = `${table}:${read}`;
    const filters: Array<(r: Row) => boolean> = [];
    const result = () => {
      if (o.failOn === step) return { data: null, error: { message: "x" } };
      const rows = (table === "properties" ? (o.props ?? PROPS) : EXTRAS).filter((r) => filters.every((f) => f(r)));
      for (const r of rows) seen.push(String(r["id"] ?? r["property_id"]));
      return { data: rows, error: null };
    };
    const q: Record<string, unknown> = {
      select: () => q,
      limit: () => q,
      like: () => q,
      eq: (c: string, v: unknown) => (filters.push((r) => r[c] === v), q),
      is: (c: string, v: unknown) => (filters.push((r) => r[c] === v), q),
      in: (c: string, v: unknown[]) => (filters.push((r) => v.includes(r[c])), q),
      maybeSingle: async () => {
        const r = result();
        return { ...r, data: r.data?.[0] ?? null };
      },
      then: (ok: (v: unknown) => unknown) => ok(result()),
    };
    return q;
  };
  return { db: { from } as unknown as GuestAiDb, seen };
}
const guardOf = async (id = "p1") => (await fetchStoredTextGuard(id, { db: fakeDb().db }))!;

describe("o que pode ser guardado", () => {
  it("valor do imóvel e do mesmo endereço não é guardado, em qualquer escrita e sem palavra que o denuncie", async () => {
    const g = await guardOf();
    for (const t of ["Aperte 4821 e gire.", "É só digitar quatro oito dois um.", "No outro lado vai 73-91.", "O painel aceita Casa 7788."])
      expect(g.storable(t), t).toBe(false);
  });
  it("só a conta dona é lida: valor igual em outra conta não apaga palavra comum", async () => {
    const { db, seen } = fakeDb();
    const g = (await fetchStoredTextGuard("p1", { db }))!;
    expect(g.storable("O quadro de girassol fica na sala.")).toBe(true);
    expect(seen).not.toContain("p4");
  });
  it("número com tamanho de código e sem explicação não é guardado", async () => {
    const g = await guardOf("p3");
    for (const t of ["Aperte 5566 e gire.", "Digite cinco cinco seis seis.", "No painel: 5 5 6 6."]) expect(g.storable(t), t).toBe(false);
  });
  it("número que um fato conhecido explica é guardado", async () => {
    const g = await guardOf();
    for (const t of [
      "A piscina tem 5000 litros e fica aberta até 22:00.",
      "O ar da sala é de 9000 BTUs.",
      "O chuveiro usa 7500 W.",
      "A obra termina em 15/03/2027.",
      "O Studio 101 fica no 2º andar e tem 45 m².",
      "O prédio da Rua das Flores, 60 tem 3 vagas.",
      "O ferro de passar fica no armário do corredor.",
    ])
      expect(g.storable(t), t).toBe(true);
  });
  it("um fato na frase não libera o número solto ao lado", async () => {
    const g = await guardOf();
    expect(g.storable("A piscina tem 5000 litros; aperte 5566.")).toBe(false);
    expect(g.storable("A obra termina em 15/03/2027; aperte 5566.")).toBe(false);
  });
  it("a conversa que a IA lê vai sem o valor, inclusive partido em duas falas da mesma pessoa", async () => {
    const g = await guardOf();
    expect(g.clean([{ speaker: "team", text: "aperte 48" }, { speaker: "team", text: "21 e gire" }])).toEqual([`aperte ${X}`, `${X} e gire`]);
    expect(g.clean([{ speaker: "team", text: "quarto 48" }, { speaker: "guest", text: "21 pessoas" }])).toEqual(["quarto 48", "21 pessoas"]);
  });
  it("sem o endereço, confere o próprio imóvel; arquivado também", async () => {
    const { db } = fakeDb({ props: [{ ...PROPS[0], address: null, archived_at: "2026-01-01" }] });
    expect((await fetchStoredTextGuard("p1", { db }))!.storable("Aperte 4821.")).toBe(false);
  });
  it.each(["properties:1", "properties:2", "properties:3", "property_playbook_entries:4"])("leitura %s falhou: sem conferência", async (failOn) => {
    expect(await fetchStoredTextGuard("p1", { db: fakeDb({ failOn }).db })).toBeNull();
  });
  it("imóvel que não existe: sem conferência", async () => {
    expect(await fetchStoredTextGuard("nada", { db: fakeDb().db })).toBeNull();
  });
});

it("enumeração crescente é lista; algarismos soltos, não", () => {
  const m = createRegisteredValueMatcher([], { names: [], addresses: [] });
  for (const t of ["andares 1, 2, 3 e 4", "vagas 2, 4, 6 e 8", "um, dois, três e quatro"]) expect(m.hasUnexplainedNumber(t), t).toBe(false);
  for (const t of ["1 2 3 4", "4, 8, 2, 1", "1, 2, 3 e 3", "1, 2, 3, 4 e 2", "andares 1, 2, 3 e 4; digite 5 5 6 6 e gire"]) expect(m.hasUnexplainedNumber(t), t).toBe(true);
});

it("número colado em separador de milhar ou decimal não é código", () => {
  const m = createRegisteredValueMatcher([], { names: [], addresses: [] });
  expect(m.hasUnexplainedNumber("são 12.345 passos")).toBe(false);
  expect(m.hasUnexplainedNumber("são 12345 passos")).toBe(true);
});

const candidate = (statement: string) => ({
  propertyId: "p1",
  category: "equipamentos",
  statement,
  evidence: { source: "team_instruction" as const, propertyId: "p1", refs: ["m1"], closed: true },
});

describe("aprendizado", () => {
  const rpc = () => vi.fn(async () => ({ data: "e1", error: null }));
  it("recusa a frase com o valor, grava a frase comum", async () => {
    const guard = await guardOf();
    const r = rpc();
    expect(await proposeLearningCandidate(candidate("O painel aceita Casa 7788 à noite."), { db: { rpc: r }, guard })).toEqual({ ok: false, code: "contains_secret" });
    expect(r).not.toHaveBeenCalled();
    expect(await proposeLearningCandidate(candidate("O ferro de passar fica no armário."), { db: { rpc: r }, guard })).toMatchObject({ ok: true });
  });
  it("sem a conferência, nada é gravado", async () => {
    const r = rpc();
    const db = { ...(fakeDb({ failOn: "properties:1" }).db as object), rpc: r };
    expect(await proposeLearningCandidate(candidate("O ferro de passar fica no armário."), { db })).toEqual({ ok: false, code: "secret_check_unavailable" });
    expect(r).not.toHaveBeenCalled();
  });
  const messages = [
    { id: "a", speaker: "guest" as const, text: "Como abro?" },
    { id: "b", speaker: "team" as const, text: "Aperte Casa 7788 e gire." },
  ];
  const run = (storedText: () => Promise<StoredTextGuard | null>) => {
    const complete = vi.fn(async (_: unknown) => okJson({ candidatos: [] }));
    const res = extractAndProposeLearnings(
      { trigger: "checkout_done", propertyId: "p1", messages, traceId: "t" },
      { env: { GUEST_AI_LEARNING_EXTRACTOR: "on" }, provider: { id: "f", complete } as never, storedText, log: () => {} },
    );
    return { complete, res };
  };
  it("a IA que aprende lê a conversa sem o valor", async () => {
    const { complete, res } = run(() => guardOf());
    expect((await res).status).toBe("done");
    const sent = JSON.stringify(complete.mock.calls[0]![0]);
    expect(sent).not.toContain("7788");
    expect(sent).toContain("e gire");
  });
  it("sem a conferência, nem a chamada paga acontece", async () => {
    const { complete, res } = run(async () => null);
    expect(await res).toMatchObject({ status: "failed", reason: "secret_check_unavailable" });
    expect(complete).not.toHaveBeenCalled();
  });
});

it("memória do hóspede: só a frase que não passa fica de fora", async () => {
  const g = await guardOf();
  const note = (texto: string) => ({ categoria: "outro", texto, evidencias: ["msg:1"] });
  const dim = (resumo: string) => ({ nivel: "neutro", resumo, evidencias: ["msg:1"] });
  const notes = [note("Pediu para anotar Casa 7788."), note("Prefere travesseiro baixo.")];
  const av = { comunicacao: dim("Digitou Casa 7788 sem ajuda."), regras_e_horarios: dim("Chegou às 15:10.") };
  const out = validateStayMemoryOutput(
    { estadia: { hospitalidade: notes, avaliacao: av }, consolidado: { notas_de_hospitalidade: notes, avaliacao_interna: av } },
    new Set(["msg:1"]),
    g.storable,
  );
  expect(JSON.stringify(out)).not.toContain("7788");
  expect(out.summary.hospitalidade.map((h) => h.texto)).toEqual(["Prefere travesseiro baixo."]);
  expect(out.behavioralNotes.map((h) => h.texto)).toEqual(["Prefere travesseiro baixo."]);
  expect(out.summary.avaliacao.comunicacao.nivel).toBe("sem_dados");
  expect(out.summary.avaliacao.regras_e_horarios.resumo).toBe("Chegou às 15:10.");
  expect(out.internalAssessment.comunicacao.nivel).toBe("sem_dados");
  expect(out.internalAssessment.regras_e_horarios.resumo).toBe("Chegou às 15:10.");
});
