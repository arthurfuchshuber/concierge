/**
 * Ficha do imóvel agrupada (custo da entrada, 28/12/2026). Puro.
 *
 * Medido em produção: um terço da ficha era nome de campo, pontuação e procedência repetida item a item. Aqui a fonte, o
 * tipo e a temporalidade são ditos uma vez para os itens SEGUIDOS que os compartilham; a ordem não muda, então a
 * avaliação continua ao lado da resposta do anfitrião. Nenhum valor sai nem é resumido: a leitura de volta, campo a
 * campo, está em `__tests__/ficha-agrupada.test.ts`.
 *
 * Todo texto vai como string JSON, numa linha só, e o começo de cada linha é do código: conteúdo do anúncio não cria
 * item, grupo nem ficha.
 */
type Item = Record<string, unknown>;

/** Texto codificado que não abre nem fecha bloco; o mesmo codificador do resto dos dados. */
type Encode = (value: unknown) => string;

export const GROUPED_SHEET_GUIDE =
  "Cada ficha abre com seus dados gerais. Depois de cada linha grupo, os itens têm a fonte, o tipo e a temporalidade dela. Item: id, rótulo, valor e, quando há, outros campos com nome.";

const GROUP_KEYS = ["fonte", "tipo", "temporal"] as const;
const ITEM_KEYS: ReadonlySet<string> = new Set([...GROUP_KEYS, "id", "rotulo", "valor"]);

function sheet(item: Item, encode: Encode): string {
  const { entradas, ...general } = item;
  const lines = [`ficha ${encode(general)}`];
  let group = "";
  for (const e of entradas as Item[]) {
    const own = `grupo ${GROUP_KEYS.map((k) => `${k}=${encode(e[k])}`).join(" ")}`;
    if (own !== group) lines.push((group = own));
    const named = Object.entries(e).filter(([k]) => !ITEM_KEYS.has(k));
    lines.push(
      [
        `- ${encode(e["id"])} ${encode(e["rotulo"])}: ${encode(e["valor"])}`,
        ...named.map(([k, v]) => `${k}=${encode(v)}`),
      ].join("; "),
    );
  }
  return lines.join("\n");
}

export function groupedSheets(items: readonly Item[], encode: Encode): string {
  return [GROUPED_SHEET_GUIDE, ...items.map((it) => sheet(it, encode))].join("\n");
}

/** Metade das conversas, sempre a mesma metade (FNV-1a). A chave `off` volta todas; `on` põe todas no formato novo. */
export function groupedSheetFor(
  conversationId: string,
  env: Record<string, string | undefined>,
): boolean {
  const mode = groupedSheetMode(env);
  if (mode !== "metade") return mode === "on";
  let h = 0x811c9dc5;
  for (const c of `ficha:${conversationId}`) h = Math.imul(h ^ c.charCodeAt(0), 0x01000193) >>> 0;
  // os bits altos: o último bit do FNV só reflete a paridade do texto
  return h >>> 31 === 1;
}

export function groupedSheetMode(env: Record<string, string | undefined>): "on" | "off" | "metade" {
  const v = (env["GUEST_AI_GROUPED_SHEET"] ?? "").trim().toLowerCase();
  return v === "on" || v === "off" ? v : "metade";
}
