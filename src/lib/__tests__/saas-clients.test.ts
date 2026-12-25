import { describe, expect, it } from "vitest";
import {
  buildClientRow,
  matchesFilter,
  matchesSearch,
  nextSort,
  sortClients,
  summarizeClients,
  type ClientFacts,
} from "@/lib/saas-clients";

const NOW = Date.parse("2026-12-25T15:00:00Z");
const ago = (d: number) => new Date(NOW - d * 86_400_000).toISOString();
const facts = (o: Partial<ClientFacts> = {}): ClientFacts => ({
  id: "a",
  name: "Casa Mar",
  city: "Balneário Camboriú / SC",
  createdAt: ago(100),
  cardOk: true,
  airbnb: [{ active: true, disconnectedAt: null }],
  imported: true,
  firstActivatedAt: ago(96),
  activeListings: 4,
  deactivated30d: 0,
  lastUseAt: ago(0),
  daily: [],
  activePeople: 1,
  teamSize: 2,
  aiConversations: 10,
  aiHandoffs: 3,
  subscription: {
    status: "active",
    startedAt: ago(96),
    endedAt: null,
    cancelAtPeriodEnd: false,
    periodEnd: null,
    quantity: 4,
  },
  ...o,
});
const row = (o: Partial<ClientFacts> = {}) => buildClientRow(facts(o), NOW);
const sub = (o: Partial<NonNullable<ClientFacts["subscription"]>>) => ({
  ...facts().subscription!,
  ...o,
});
const keys = (o: Partial<ClientFacts>) => row(o).signals.map((s) => s.key);

describe("clientes do ConciergeIA: sinais e situação", () => {
  it("conta em uso, sem sinal, é saudável", () => {
    expect(row()).toMatchObject({
      status: "saudavel",
      signals: [],
      journey: "Concluída",
      aiResolved: 70,
      activationDays: 4,
    });
  });
  it("parou de usar só a partir de 7 dias", () => {
    expect(keys({ lastUseAt: ago(6) })).toEqual([]);
    expect(row({ lastUseAt: ago(7) })).toMatchObject({
      status: "risco",
      signals: [{ key: "parou", detail: "Última atividade há 7 dias" }],
    });
    expect(keys({ lastUseAt: null })).toEqual(["parou"]);
  });
  it("sem anúncio ativo: em ativação até 6 dias, depois não ativou, com o passo em que parou", () => {
    const novo = { imported: false, firstActivatedAt: null, subscription: null, activeListings: 0 };
    expect(row({ ...novo, createdAt: ago(3) })).toMatchObject({
      status: "ativacao",
      journey: "Importando anúncios",
    });
    expect(row({ ...novo, createdAt: ago(8), airbnb: [] })).toMatchObject({
      status: "risco",
      journey: "Parou no Airbnb",
      signals: [{ key: "nao_ativou", detail: "Cadastro há 8 dias, sem anúncio ativo" }],
    });
  });
  it("conta liberada à mão não aparece parada no cartão", () => {
    expect(row({ cardOk: false }).steps.every((s) => s.done)).toBe(true);
  });
  it("conexão: sem nenhuma conta ativa avisa sempre; com outra ativa, só por 30 dias", () => {
    const off = (d: number) => ({ active: false, disconnectedAt: ago(d) });
    expect(keys({ airbnb: [off(90)] })).toEqual(["conexao"]);
    expect(keys({ airbnb: [off(90), { active: true, disconnectedAt: null }] })).toEqual([]);
    expect(keys({ airbnb: [off(5), { active: true, disconnectedAt: null }] })).toEqual(["conexao"]);
    expect(keys({ airbnb: [] })).toEqual([]);
  });
  it("pagamento em atraso, cancelamento agendado e anúncio desativado", () => {
    expect(row({ subscription: sub({ status: "past_due" }) }).signals[0].detail).toBe(
      "Cobrança em atraso",
    );
    expect(
      row({ subscription: sub({ cancelAtPeriodEnd: true, periodEnd: "2027-01-25T12:00:00Z" }) })
        .signals[0].detail,
    ).toBe("Cancelamento agendado para 25/01/2027");
    expect(row({ deactivated30d: 1 }).signals[0].detail).toBe("1 anúncio desativado em 30 dias");
  });
  it("cancelado não acumula sinais de risco", () => {
    expect(
      row({ lastUseAt: null, subscription: sub({ status: "canceled", endedAt: ago(2) }) }),
    ).toMatchObject({ status: "cancelado", signals: [] });
  });
});

describe("clientes do ConciergeIA: mês, filtro e ordem", () => {
  const rows = [
    row({ id: "ok" }),
    row({ id: "saiu", name: "Chalés", subscription: sub({ status: "canceled", endedAt: ago(4) }) }),
    row({ id: "saiu-antes", subscription: sub({ status: "canceled", endedAt: ago(40) }) }),
    row({
      id: "novo",
      createdAt: ago(3),
      firstActivatedAt: null,
      imported: false,
      subscription: null,
      activeListings: 0,
    }),
    row({ id: "entrou-agora", subscription: sub({ startedAt: ago(2) }) }),
    row({ id: "risco", lastUseAt: ago(9), lastUseDays: 9 } as never),
  ];
  it("retenção = assinantes do início do mês que continuam", () => {
    const s = summarizeClients(rows, "2026-12");
    expect(s.retention).toEqual({ base: 3, kept: 2, percent: 67 });
    expect(s.canceled).toEqual({ count: 1, listings: 4 });
    expect(s.risco).toEqual({ count: 1, listings: 4 });
    expect(s.ativacao).toEqual({ count: 1, oldestDays: 3 });
    expect(summarizeClients(rows, "2026-11").canceled.count).toBe(1);
    expect(summarizeClients([], "2026-12").retention.percent).toBeNull();
  });
  it("vira o mês no horário de Brasília", () => {
    const r = row({ subscription: sub({ status: "canceled", endedAt: "2026-12-01T01:00:00Z" }) });
    expect(matchesFilter(r, "cancelado_mes", "2026-11")).toBe(true);
    expect(matchesFilter(r, "cancelado_mes", "2026-12")).toBe(false);
  });
  it("busca sem acento e em risco primeiro", () => {
    expect(matchesSearch(rows[0], "balneario")).toBe(true);
    expect(sortClients(rows, [])[0].id).toBe("risco");
  });
  it("clique no título soma, inverte e tira; vazio fica no fim nos dois sentidos", () => {
    let s = nextSort([], "name");
    s = nextSort(s, "aiResolved");
    expect(s).toEqual([
      { key: "name", desc: false },
      { key: "aiResolved", desc: false },
    ]);
    s = nextSort(nextSort(s, "aiResolved"), "aiResolved");
    expect(s).toEqual([{ key: "name", desc: false }]);
    const two = [row({ id: "vazio", aiConversations: 0 }), row({ id: "cheio" })];
    for (const desc of [true, false])
      expect(sortClients(two, [{ key: "aiResolved", desc }]).at(-1)?.id).toBe("vazio");
  });
});
