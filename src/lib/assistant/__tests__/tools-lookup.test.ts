import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { routesCache } from "@/lib/guest-ai/tools/google-routes";
import type { AssistantToolContext } from "../tools.server";
import {
  buildLookupAssistantTools,
  MSG_FLIGHT_OFF,
  MSG_MAPS_OFF,
  MSG_NO_ACCESS,
  MSG_NO_COORDS,
} from "../tools-lookup.server";

type Row = Record<string, unknown> | null;
// banco falso: `from("properties").select(cols).eq("id", x).maybeSingle()` com o RLS simulado pelo conjunto visível
function fakeCtx(rows: Record<string, Row>, error = false): AssistantToolContext {
  const supabase = {
    from: () => ({
      select: () => ({
        eq: (_c: string, id: string) => ({
          maybeSingle: async () =>
            error
              ? { data: null, error: { message: "negado" } }
              : { data: rows[id] ?? null, error: null },
        }),
      }),
    }),
  };
  // escopo do turno = imóveis da conta fixada (aqui, os que o banco falso conhece)
  return { supabase, userId: "u1", propertyIds: Object.keys(rows) } as unknown as AssistantToolContext;
}
const tool = (name: string, ctx: AssistantToolContext, deps = {}) =>
  buildLookupAssistantTools(ctx, deps).find((t) => t.name === name)!;

const SECRETS = {
  id: "p1",
  name: "Studio 104",
  lock_code: "4821",
  gate_code: "#9911",
  pin_code: "7007",
  wifi_password: "senha-wifi-xyz",
  access_mode: "smart_lock",
  lock_instructions: "Digite o código",
  gate_instructions: "Toque o interfone",
};

afterEach(() => vi.restoreAllMocks());

beforeEach(() => routesCache.clear());

describe("consultar_credenciais_imovel", () => {
  it("devolve as credenciais quando o RLS permite", async () => {
    const out = (await tool("consultar_credenciais_imovel", fakeCtx({ p1: SECRETS })).execute({
      imovel_id: "p1",
    })) as Record<string, unknown>;
    expect(out).toMatchObject({ ok: true, imovel: "Studio 104" });
    expect(out.dados).toEqual({
      lock_code: "4821",
      gate_code: "#9911",
      pin_code: "7007",
      wifi_password: "senha-wifi-xyz",
      access_mode: "smart_lock",
      lock_instructions: "Digite o código",
      gate_instructions: "Toque o interfone",
    });
  });
  it("recusa com mensagem amigável quando o imóvel não existe, é de outra conta ou o banco nega", async () => {
    const t = tool("consultar_credenciais_imovel", fakeCtx({}));
    expect(await t.execute({ imovel_id: "outro" })).toEqual({ ok: false, erro: MSG_NO_ACCESS });
    expect(await t.execute({})).toEqual({ ok: false, erro: MSG_NO_ACCESS });
    const negado = tool("consultar_credenciais_imovel", fakeCtx({ p1: SECRETS }, true));
    expect(await negado.execute({ imovel_id: "p1" })).toEqual({ ok: false, erro: MSG_NO_ACCESS });
  });
  it("não loga segredo em nenhum canal do console, nem no caminho de erro", async () => {
    const spies = (["log", "info", "warn", "error", "debug"] as const).map((m) =>
      vi.spyOn(console, m).mockImplementation(() => {}),
    );
    await tool("consultar_credenciais_imovel", fakeCtx({ p1: SECRETS })).execute({
      imovel_id: "p1",
    });
    await tool("consultar_credenciais_imovel", fakeCtx({ p1: SECRETS }, true)).execute({
      imovel_id: "p1",
    });
    for (const s of spies) expect(s).not.toHaveBeenCalled();
  });
});

const FLIGHT_BODY = {
  data: [
    {
      flight_date: "2026-12-10",
      flight_status: "landed",
      airline: { name: "LATAM" },
      flight: { iata: "LA3456" },
      departure: {
        iata: "GRU",
        airport: "Guarulhos",
        scheduled: "2026-12-10T10:00:00+00:00",
        delay: 12,
      },
      arrival: {
        iata: "IGU",
        airport: "Cataratas",
        terminal: "1",
        scheduled: "2026-12-10T12:00:00+00:00",
        actual: "2026-12-10T12:09:00+00:00",
      },
    },
  ],
};

describe("consultar_voo_hospede", () => {
  const ctx = fakeCtx({});
  it("rejeita código de voo mal formatado e data inválida", async () => {
    const t = tool("consultar_voo_hospede", ctx, { env: { AVIATIONSTACK_API_KEY: "k" } });
    expect(await t.execute({ voo: "voo 12" })).toMatchObject({ ok: false });
    expect(await t.execute({ voo: "LA3456", data: "10/12/2026" })).toMatchObject({ ok: false });
  });
  it("sem chave no ambiente responde `indisponivel` sem quebrar o turno", async () => {
    const t = tool("consultar_voo_hospede", ctx, { env: {} });
    expect(await t.execute({ voo: "LA3456" })).toEqual({
      status: "indisponivel",
      mensagem: MSG_FLIGHT_OFF,
    });
  });
  it("com retorno simulado mapeia status e horários para português", async () => {
    const external = vi.fn(async (_provider: string, _path: string) => ({
      ok: true,
      status: 200,
      json: async () => FLIGHT_BODY,
    }));
    const t = tool("consultar_voo_hospede", ctx, { env: { AVIATIONSTACK_API_KEY: "k" }, external });
    const out = (await t.execute({ voo: "la 3456", data: "2026-12-10" })) as {
      ok: boolean;
      resultados: Array<Record<string, unknown>>;
    };
    expect(out.ok).toBe(true);
    expect(out.resultados[0]).toMatchObject({
      situacao: "pousou",
      companhia: "LATAM",
      voo: "LA3456",
    });
    expect(out.resultados[0]!.partida).toMatchObject({ aeroporto: "GRU", atraso_min: 12 });
    expect(out.resultados[0]!.chegada).toMatchObject({
      aeroporto: "IGU",
      terminal: "1",
      real: "2026-12-10T12:09:00+00:00",
    });
    expect(String(external.mock.calls[0]![1])).toContain("flight_iata=LA3456");
  });
  it("provedor fora do ar vira `indisponivel`, voo inexistente vira recusa clara", async () => {
    const env = { AVIATIONSTACK_API_KEY: "k" };
    const caiu = vi.fn(async () => {
      throw new Error("rede");
    });
    expect(
      await tool("consultar_voo_hospede", ctx, { env, external: caiu }).execute({ voo: "LA3456" }),
    ).toMatchObject({ status: "indisponivel" });
    const vazio = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ data: [] }) }));
    expect(
      await tool("consultar_voo_hospede", ctx, { env, external: vazio }).execute({ voo: "LA3456" }),
    ).toMatchObject({ ok: false });
  });
});

/** Resposta da Routes API (computeRouteMatrix) com um destino. */
const MATRIX_OK = (meters: number) => [
  { originIndex: 0, destinationIndex: 0, status: {}, condition: "ROUTE_EXISTS", distanceMeters: meters, duration: "600s" },
];

describe("buscar_locais_rotas", () => {
  const withCoords = fakeCtx({
    p1: { id: "p1", name: "Studio 104", lat: -25.5, lng: -54.58, city: "Foz do Iguaçu" },
  });
  it("imóvel sem coordenadas devolve recusa clara; imóvel inacessível, a recusa de acesso", async () => {
    const semGps = fakeCtx({
      p2: { id: "p2", name: "Sem GPS", lat: null, lng: null, city: "Foz" },
    });
    const env = { GOOGLE_MAPS_API_KEY: "k" };
    expect(
      await tool("buscar_locais_rotas", semGps, { env }).execute({
        imovel_id: "p2",
        tipo: "distancia",
        consulta: "Aeroporto",
      }),
    ).toEqual({ ok: false, erro: MSG_NO_COORDS });
    expect(
      await tool("buscar_locais_rotas", semGps, { env }).execute({
        imovel_id: "zzz",
        tipo: "distancia",
        consulta: "Aeroporto",
      }),
    ).toEqual({ ok: false, erro: MSG_NO_ACCESS });
  });
  it("sem chave do Google Maps responde `indisponivel`", async () => {
    const t = tool("buscar_locais_rotas", withCoords, { env: {} });
    expect(await t.execute({ imovel_id: "p1", tipo: "locais", consulta: "farmácia" })).toEqual({
      status: "indisponivel",
      mensagem: MSG_MAPS_OFF,
    });
  });
  it("distância: a pé até 1 km, em metros; acima, de carro em km; com tempo estimado", async () => {
    const env = { GOOGLE_MAPS_API_KEY: "k" };
    const perto = vi.fn(async () => ({ ok: true, status: 200, json: async () => MATRIX_OK(420) }));
    const a = (await tool("buscar_locais_rotas", withCoords, { env, maps: perto }).execute({
      imovel_id: "p1",
      tipo: "distancia",
      consulta: "Mercado Central",
    })) as Record<string, unknown>;
    expect(a).toMatchObject({
      ok: true,
      distancia_m: 420,
      distancia_texto: "420 m",
      modalidade: "a_pe",
      imovel: "Studio 104",
    });
    const longe = vi.fn(async () => ({ ok: true, status: 200, json: async () => MATRIX_OK(1800) }));
    const b = (await tool("buscar_locais_rotas", withCoords, { env, maps: longe }).execute({
      imovel_id: "p1",
      tipo: "distancia",
      consulta: "Cataratas",
    })) as Record<string, unknown>;
    expect(b).toMatchObject({
      ok: true,
      distancia_m: 1800,
      distancia_texto: "1,8 km",
      modalidade: "carro",
    });
    expect(b).toMatchObject({ duracao_texto: "10 min", duracao_carro: "10 min" });
    expect(String(b.observacao_tempo)).toMatch(/estimativa/);
  });
  it("locais: busca no Places e devolve cada resultado com a distância real", async () => {
    const env = { GOOGLE_MAPS_API_KEY: "k" };
    const maps = vi.fn(async (path: string) => {
      if (path.includes("places:searchText"))
        return {
          ok: true,
          status: 200,
          json: async () => ({
            places: [
              {
                displayName: { text: "Farmácia Foz" },
                formattedAddress: "Rua A, 1",
                location: { latitude: -25.51, longitude: -54.58 },
                rating: 4.6,
              },
            ],
          }),
        };
      return { ok: true, status: 200, json: async () => MATRIX_OK(300) };
    });
    const out = (await tool("buscar_locais_rotas", withCoords, { env, maps }).execute({
      imovel_id: "p1",
      tipo: "locais",
      consulta: "farmácia",
    })) as { ok: boolean; resultados: Array<Record<string, unknown>> };
    expect(out.ok).toBe(true);
    expect(out.resultados[0]).toMatchObject({
      nome: "Farmácia Foz",
      nota_google: 4.6,
      distancia_m: 300,
      modalidade: "a_pe",
    });
  });
  it("falha do provedor vira `indisponivel`", async () => {
    const maps = vi.fn(async () => {
      throw new Error("rede");
    });
    const out = await tool("buscar_locais_rotas", withCoords, {
      env: { GOOGLE_MAPS_API_KEY: "k" },
      maps,
    }).execute({ imovel_id: "p1", tipo: "distancia", consulta: "Cataratas" });
    expect(out).toMatchObject({ status: "indisponivel" });
  });
});
