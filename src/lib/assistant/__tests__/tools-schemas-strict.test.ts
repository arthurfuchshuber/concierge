import { describe, expect, it } from "vitest";
import type { AssistantToolContext } from "../tools.server";
import { buildAssistantTools } from "../tools.server";
import { missingRequired, toStrictSchema } from "@/lib/llm/strict-schema";

// A OpenAI (strict) devolve HTTP 400 se uma propriedade declarada não estiver em `required` (05/12/2026, log do gateway).
const ctx = {
  supabase: {},
  userId: "u1",
  propertyIds: ["p1"],
  prepared: [],
} as unknown as AssistantToolContext;

describe("schemas das ferramentas do Copiloto (modo strict da OpenAI)", () => {
  const tools = buildAssistantTools(ctx);

  it("há ferramentas para auditar", () => {
    expect(tools.length).toBeGreaterThan(20);
  });

  it("nenhuma propriedade declarada fica fora de `required`", () => {
    const soltas = tools.flatMap((t) => missingRequired(t.parameters, t.name));
    expect(soltas).toEqual([]);
  });

  it("os parâmetros que a ferramenta trata como opcionais aceitam null", () => {
    const byName = (n: string) => tools.find((t) => t.name === n)!.parameters as any;
    expect(byName("conciliar_financeiro_imovel").properties.taxaGestaoPct.type).toEqual([
      "number",
      "null",
    ]);
    expect(byName("conciliar_financeiro_consolidado").required).toEqual([
      "de",
      "ate",
      "imovel_ids",
      "taxaGestaoPct",
    ]);
    expect(byName("consultar_portfolico_comparativo").required).toEqual(
      expect.arrayContaining([
        "cidade",
        "bairro",
        "endereco",
        "capacidade_minima",
        "comodidades",
        "ids",
        "periodo",
      ]),
    );
  });

  it("a normalização do gateway fecha qualquer schema que escape (opcional vira anulável e obrigatório)", () => {
    const solto = {
      type: "object",
      properties: {
        a: { type: "string" },
        b: { type: "number" },
        c: { type: "string", enum: ["x", "y"] },
        d: {
          type: "array",
          items: { type: "object", properties: { z: { type: "string" } }, required: [] },
        },
      },
      required: ["a"],
    };
    const out = toStrictSchema(solto) as any;
    expect(out.required).toEqual(["a", "b", "c", "d"]);
    expect(out.additionalProperties).toBe(false);
    expect(out.properties.a.type).toBe("string");
    expect(out.properties.b.type).toEqual(["number", "null"]);
    expect(out.properties.c.enum).toEqual(["x", "y", null]);
    expect(out.properties.d.items.required).toEqual(["z"]);
    expect(missingRequired(out)).toEqual([]);
    // idempotente
    expect(toStrictSchema(out)).toEqual(out);
  });
});
