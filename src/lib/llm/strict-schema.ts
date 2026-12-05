// SCHEMAS ESTRITOS DAS FERRAMENTAS (05/12/2026): o modo `strict` da Responses API da OpenAI exige que TODA propriedade
// declarada esteja em `required` (opcional = tipo que aceita `null`) e que `additionalProperties` seja falso; qualquer
// divergência volta HTTP 400 e derruba o turno inteiro ("Serviço de IA indisponível"). Esta normalização é a rede de
// segurança: o que a ferramenta declarou como opcional continua opcional para ela (chega `null`), mas o contrato com o
// provedor sempre fecha. Pura e sem dependências.
// (Comentários de linha de propósito: bloco longo em `src/lib/` entra na base do Assistente do Painel.)

type Json = Record<string, unknown>;
const isObj = (v: unknown): v is Json => typeof v === "object" && v !== null && !Array.isArray(v);

function allowNull(node: Json): Json {
  const out: Json = { ...node };
  const t = out.type;
  if (typeof t === "string") out.type = t === "null" ? t : [t, "null"];
  else if (Array.isArray(t)) out.type = t.includes("null") ? t : [...t, "null"];
  else if (Array.isArray(out.anyOf))
    out.anyOf = (out.anyOf as unknown[]).some((x) => isObj(x) && x.type === "null")
      ? out.anyOf
      : [...(out.anyOf as unknown[]), { type: "null" }];
  else out.type = ["string", "null"];
  if (Array.isArray(out.enum) && !out.enum.includes(null)) out.enum = [...out.enum, null];
  return out;
}

export function toStrictSchema(schema: unknown): unknown {
  if (Array.isArray(schema)) return schema.map(toStrictSchema);
  if (!isObj(schema)) return schema;
  const node: Json = { ...schema };
  if (isObj(node.items)) node.items = toStrictSchema(node.items);
  for (const k of ["anyOf", "oneOf", "allOf"])
    if (Array.isArray(node[k])) node[k] = (node[k] as unknown[]).map(toStrictSchema);
  if (isObj(node.properties)) {
    const props = node.properties as Json;
    const required = new Set(Array.isArray(node.required) ? (node.required as string[]) : []);
    const next: Json = {};
    for (const [key, raw] of Object.entries(props)) {
      const child = toStrictSchema(raw);
      next[key] = required.has(key) || !isObj(child) ? child : allowNull(child);
    }
    node.properties = next;
    node.required = Object.keys(next);
    node.additionalProperties = false;
  }
  return node;
}

// Devolve as propriedades fora de `required` (auditoria dos schemas declarados pelas ferramentas).
export function missingRequired(schema: unknown, path = "$"): string[] {
  if (!isObj(schema)) return [];
  const out: string[] = [];
  if (isObj(schema.properties)) {
    const req = new Set(Array.isArray(schema.required) ? (schema.required as string[]) : []);
    for (const [k, v] of Object.entries(schema.properties)) {
      if (!req.has(k)) out.push(`${path}.${k}`);
      out.push(...missingRequired(v, `${path}.${k}`));
    }
  }
  if (isObj(schema.items)) out.push(...missingRequired(schema.items, `${path}[]`));
  return out;
}
