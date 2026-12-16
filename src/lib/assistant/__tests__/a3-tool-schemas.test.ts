/**
 * 7.2.10-A3.1: TODAS as ferramentas do Assistente do Painel (`buildAssistantTools`) nos dois formatos do transporte
 * comum, por regra estática (sem chamada a provedor). Não prova compatibilidade real com o gateway: isso é da C.3.
 *  - OpenAI Responses: contrato estrito (toda propriedade em `required`, `additionalProperties: false`, opcional =
 *    aceita `null`), sem perder nenhuma validação do esquema declarado.
 *  - Gemini (chat): só o subconjunto de chaves aceito (`tool-schema.ts`), tipo único, sem `null` em enum, e a mesma
 *    semântica: os mesmos obrigatórios, os mesmos valores de enum, `nullable` onde o declarado aceita `null`.
 */
import { describe, expect, it } from "vitest";
import { buildAssistantTools } from "@/lib/assistant/tools.server";
import { geminiSchemaIssues, toGeminiToolSchema } from "@/lib/ai-core/tool-schema";
import { toStrictSchema } from "@/lib/llm/strict-schema";

type Json = Record<string, unknown>;
const isObj = (v: unknown): v is Json => typeof v === "object" && v !== null && !Array.isArray(v);

const tools = buildAssistantTools({ supabase: {} as never, userId: "u", tenantId: "t" } as never);

const acceptsNull = (s: Json) =>
  (Array.isArray(s["type"]) && (s["type"] as unknown[]).includes("null")) ||
  (Array.isArray(s["enum"]) && (s["enum"] as unknown[]).includes(null));

/** Percorre declarado e convertido em paralelo, chamando `visit` em cada nó. */
function pair(a: unknown, b: unknown, path: string, visit: (a: Json, b: Json, path: string) => void) {
  if (!isObj(a) || !isObj(b)) return;
  visit(a, b, path);
  const pa = a["properties"];
  const pb = b["properties"];
  if (isObj(pa) && isObj(pb)) for (const k of Object.keys(pa)) pair(pa[k], pb[k], `${path}.${k}`, visit);
  if (a["items"] !== undefined) pair(a["items"], b["items"], `${path}[]`, visit);
}

describe("7.2.10-A3.1: esquemas das ferramentas do Assistente", () => {
  it("o conjunto está completo e cada ferramenta tem esquema de objeto", () => {
    expect(tools.length).toBeGreaterThanOrEqual(30);
    for (const t of tools) expect(t.parameters["type"], t.name).toBe("object");
    expect(new Set(tools.map((t) => t.name)).size).toBe(tools.length);
  });

  it.each(tools.map((t) => [t.name, t] as const))("Gemini: %s sem problema pela regra estática e com a mesma semântica", (_n, t) => {
    const g = toGeminiToolSchema(t.parameters);
    expect(geminiSchemaIssues(g)).toEqual([]);
    pair(t.parameters, g, t.name, (a, b, path) => {
      // obrigatórios iguais: nada obrigatório vira opcional
      expect(b["required"], `${path}.required`).toEqual(a["required"]);
      // validação de propriedades extras mantida
      expect(b["additionalProperties"], `${path}.additionalProperties`).toEqual(a["additionalProperties"]);
      // enum: os mesmos valores (o `null` vira `nullable`)
      if (Array.isArray(a["enum"])) expect(b["enum"], `${path}.enum`).toEqual((a["enum"] as unknown[]).filter((x) => x !== null));
      // aceitar `null` é preservado como `nullable`
      expect(b["nullable"] === true, `${path}.nullable`).toBe(acceptsNull(a));
      // o mesmo conjunto de propriedades
      if (isObj(a["properties"])) expect(Object.keys(b["properties"] as Json), `${path}.properties`).toEqual(Object.keys(a["properties"] as Json));
    });
  });

  it.each(tools.map((t) => [t.name, t] as const))("OpenAI estrito: %s fecha o contrato sem perder validação", (_n, t) => {
    const s = toStrictSchema(t.parameters) as Json;
    pair(t.parameters, s, t.name, (a, b, path) => {
      if (isObj(b["properties"])) {
        expect([...(b["required"] as string[])].sort(), `${path}.required`).toEqual(Object.keys(b["properties"] as Json).sort());
        expect(b["additionalProperties"], `${path}.additionalProperties`).toBe(false);
        // o que já era obrigatório continua obrigatório E sem aceitar null a mais
        const req = new Set((a["required"] as string[] | undefined) ?? []);
        for (const [k, v] of Object.entries(a["properties"] as Json))
          if (req.has(k) && isObj(v) && !acceptsNull(v)) expect(acceptsNull((b["properties"] as Json)[k] as Json), `${path}.${k}`).toBe(false);
      }
      if (Array.isArray(a["enum"])) for (const v of a["enum"] as unknown[]) expect(b["enum"] as unknown[], `${path}.enum`).toContain(v);
    });
  });

  it("casos especiais conhecidos: lista de tipos sem null vira anyOf (não comprovado em produção, C.3)", () => {
    const g = toGeminiToolSchema({ type: "array", items: { type: ["string", "number", "null"] } }) as Json;
    expect(g["items"]).toEqual({ anyOf: [{ type: "string" }, { type: "number" }], nullable: true });
    expect(geminiSchemaIssues(g)).toEqual([]);
  });

  it("a regra estática acusa o que o Gemini não aceita", () => {
    expect(geminiSchemaIssues({ type: ["string", "null"] })).toEqual(["$.type: tipo em lista"]);
    expect(geminiSchemaIssues({ type: "string", enum: ["a", null] })).toEqual(["$.enum: null na lista"]);
    expect(geminiSchemaIssues({ type: "string", pattern: "x" })).toEqual(["$.pattern: chave fora do subconjunto"]);
    expect(geminiSchemaIssues({ type: "object", properties: {}, required: ["x"] })).toEqual(["$.required: x não declarado"]);
  });
});
