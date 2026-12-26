/**
 * M3.1 (bloco A1): a antecedência mínima vai ao Airbnb em HORAS. O Assistente pedia dias e gravava o número cru em
 * `booking_lead_time`: "2 dias" virava 2 horas, com o cartão mostrando dias.
 */
import { describe, expect, it } from "vitest";
import { buildWriteback, LEAD_TIME_HOURS } from "@/lib/listing-writeback";
import { buildAssistantTools, type AssistantToolContext } from "../tools.server";

const TOOL = "preparar_alterar_anuncio";

function setup() {
  const chain: Record<string, unknown> = {};
  chain.select = () => chain;
  chain.eq = () => chain;
  chain.maybeSingle = async () => ({ data: { name: "Casa A" }, error: null });
  const ctx = {
    supabase: { from: () => chain },
    userId: "u1",
    propertyIds: ["p-a"],
    prepared: { current: null },
  } as unknown as AssistantToolContext;
  const tool = buildAssistantTools(ctx).find((t) => t.name === TOOL)!;
  const props = (tool.parameters as { properties: Record<string, { description?: string }> })
    .properties;
  const run = (args: Record<string, unknown>) =>
    tool.execute({
      ...Object.fromEntries(Object.keys(props).map((k) => [k, null])),
      propertyId: "p-a",
      ...args,
    }) as Promise<Record<string, unknown>>;
  return { ctx, props, run };
}

const CURRENT = {
  availability_rule: {
    booking_lead_time: 6,
    max_days_notice: 270,
    default_min_nights: 2,
    default_max_nights: 360,
    turnover_days: 0,
  },
};

describe("antecedência mínima pelo Assistente do Painel", () => {
  it("o parâmetro é pedido em horas e diz quanto vale um dia", () => {
    const { props } = setup();
    expect(props).not.toHaveProperty("antecedenciaDias");
    expect(props.antecedenciaHoras?.description).toContain("1 dia = 24");
  });

  it.each([
    [0, "Sem antecedência (mesmo dia)"],
    [2, "2 horas"],
    [24, "1 dia"],
    [48, "2 dias"],
    [168, "7 dias"],
  ])("%i horas: o cartão mostra '%s' e o Airbnb recebe o mesmo valor", async (hours, label) => {
    const { ctx, run } = setup();
    expect(await run({ antecedenciaHoras: hours })).toMatchObject({ pronto: true });
    const prepared = ctx.prepared.current!;
    expect(prepared.preview).toContainEqual({ label: "Antecedência mínima", value: label });
    if (prepared.action.kind !== "listing_settings") throw new Error("ação inesperada");
    const built = buildWriteback({
      channelId: "c",
      mappingId: "m",
      current: CURRENT,
      patch: prepared.action.payload.patch,
    });
    expect(built.errors).toEqual([]);
    expect(built.requests).toHaveLength(1);
    expect(JSON.stringify(built.requests[0]!.body)).toContain(`"booking_lead_time":${hours},`);
  });

  it.each([30, 25, 96, -1, 1.5])("%d horas é recusado e nada fica preparado", async (hours) => {
    const { ctx, run } = setup();
    const out = await run({ antecedenciaHoras: hours, estadiaMinima: 3 });
    expect(out.codigo).toBe("dados_invalidos");
    expect(out.erro).toMatch(/0 a 24 horas, ou de 2, 3 ou 7 dias/);
    expect(ctx.prepared.current).toBeNull();
  });

  it("a frase da recusa corresponde à lista oficial", () => {
    expect([...LEAD_TIME_HOURS]).toEqual([...Array.from({ length: 25 }, (_, h) => h), 48, 72, 168]);
  });

  it("sem antecedência informada, o campo não entra na alteração", async () => {
    const { ctx, run } = setup();
    await run({ estadiaMinima: 3 });
    expect(ctx.prepared.current!.action.payload).toMatchObject({
      patch: { availability: { default_min_nights: 3 } },
    });
    expect(JSON.stringify(ctx.prepared.current)).not.toContain("booking_lead_time");
  });
});
