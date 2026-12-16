/**
 * 7.2.10-A3 — esquemas das ferramentas nos dois formatos do transporte comum.
 *
 *  - OpenAI Responses (`wire: "responses"`): contrato estrito (`strict: true`), aplicado por quem chama
 *    (`toStrictSchema`, em `src/lib/llm/strict-schema.ts`).
 *  - Gemini por /chat/completions (`wire: "chat"`): SEM presumir o contrato estrito. Só o subconjunto que as
 *    ferramentas da Guest AI já usam em produção com o Gemini (`type` único, `properties`, `required`, `enum`,
 *    `items`, `description`, `additionalProperties`) mais `nullable` e `anyOf` para o que o esquema estrito diz com
 *    tipo em lista.
 *
 * Semântica preservada: obrigatório continua obrigatório; campo que aceita `null` vira `nullable: true` (fica em
 * `required` como estava); validação nunca é removida (`additionalProperties: false` e `enum` ficam). Teste estático
 * não prova compatibilidade real com o provedor: isso é da 7.2.10-C.
 */

type Json = Record<string, unknown>;
const isObj = (v: unknown): v is Json => typeof v === "object" && v !== null && !Array.isArray(v);

/** Chaves aceitas no esquema enviado ao Gemini. */
export const GEMINI_SCHEMA_KEYS: ReadonlySet<string> = new Set([
  "type",
  "description",
  "properties",
  "required",
  "enum",
  "items",
  "additionalProperties",
  "nullable",
  "anyOf",
]);

/** Esquema da ferramenta no formato do Gemini (tipo em lista → tipo único + `nullable`, ou `anyOf`). Puro. */
export function toGeminiToolSchema(schema: unknown): unknown {
  if (Array.isArray(schema)) return schema.map(toGeminiToolSchema);
  if (!isObj(schema)) return schema;
  const out: Json = {};
  let nullable = schema["nullable"] === true;
  for (const [k, v] of Object.entries(schema)) {
    if (k === "type" && Array.isArray(v)) {
      const types = v.filter((t) => t !== "null");
      if (types.length !== v.length) nullable = true;
      if (types.length === 1) out["type"] = types[0];
      else out["anyOf"] = types.map((t) => ({ type: t }));
    } else if (k === "enum" && Array.isArray(v)) {
      const values = v.filter((x) => x !== null);
      if (values.length !== v.length) nullable = true;
      out["enum"] = values;
    } else if (k === "properties" && isObj(v)) {
      out["properties"] = Object.fromEntries(Object.entries(v).map(([p, s]) => [p, toGeminiToolSchema(s)]));
    } else if (k === "items" || k === "anyOf") {
      out[k] = toGeminiToolSchema(v);
    } else if (k !== "nullable") {
      out[k] = v;
    }
  }
  if (nullable) out["nullable"] = true;
  return out;
}

/** Problemas do esquema para o formato do Gemini (vazio = compatível pela regra estática). */
export function geminiSchemaIssues(schema: unknown, path = "$"): string[] {
  if (!isObj(schema)) return [`${path}: não é objeto`];
  const issues: string[] = [];
  for (const k of Object.keys(schema)) if (!GEMINI_SCHEMA_KEYS.has(k)) issues.push(`${path}.${k}: chave fora do subconjunto`);
  const type = schema["type"];
  if (type !== undefined && typeof type !== "string") issues.push(`${path}.type: tipo em lista`);
  if (type === undefined && !Array.isArray(schema["anyOf"])) issues.push(`${path}: sem tipo`);
  if (Array.isArray(schema["enum"]) && schema["enum"].some((x) => x === null)) issues.push(`${path}.enum: null na lista`);
  const props = schema["properties"];
  if (isObj(props)) {
    for (const [p, s] of Object.entries(props)) issues.push(...geminiSchemaIssues(s, `${path}.${p}`));
    const req = schema["required"];
    if (Array.isArray(req)) for (const r of req) if (!(String(r) in props)) issues.push(`${path}.required: ${String(r)} não declarado`);
  }
  if (schema["items"] !== undefined) issues.push(...geminiSchemaIssues(schema["items"], `${path}[]`));
  if (Array.isArray(schema["anyOf"])) schema["anyOf"].forEach((s, i) => issues.push(...geminiSchemaIssues(s, `${path}|${i}`)));
  return issues;
}
