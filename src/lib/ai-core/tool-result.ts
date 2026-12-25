/**
 * Resultado de ferramenta entregue ao modelo do Assistente do Painel (M7.2 · 7.2.8, 25/12/2026).
 *
 * Antes, os dois laços do agente cortavam o texto em 20.000 caracteres, no meio do JSON e sem aviso: numa conta com
 * 100 imóveis o modelo lia `total: 100`, recebia pouco mais da metade e podia concluir que os outros não existem.
 * Aqui o corte é por itens inteiros, o JSON continua válido e o modelo é avisado do que ficou de fora (mesmas
 * marcas da M7.5.9, `truncado` e `aviso`, mais `itensEntregues`). Resultado que cabe no teto sai idêntico ao de antes.
 */

/** Limite de caracteres do resultado de uma ferramenta devolvido ao modelo. */
export const TOOL_RESULT_MAX_CHARS = 20_000;

export const TOOL_RESULT_CUT_NOTE =
  "O resultado era grande demais e veio cortado: `itensEntregues` diz, por lista, quantos itens chegaram e quantos a consulta trouxe, e texto cortado termina em [texto cortado]. O que ficou de fora existe e você não leu: não conclua que não há; consulte de novo por imóvel, período ou filtro, ou diga à pessoa que a leitura foi parcial.";

const TOO_BIG = {
  truncado: true,
  aviso:
    "O resultado era grande demais para ser entregue e nada dele chegou. Os dados existem: consulte de novo por imóvel, período ou filtro, ou diga à pessoa que não foi possível ler tudo.",
};

/** Espaço reservado para `aviso` e `itensEntregues`, que entram depois do encurtamento. */
const MARK_ROOM = 1_200;
const MAX_CUTS = 6;
const MIN_TEXT = 200;
const CUT_SUFFIX = "… [texto cortado]";

type Slot = { parent: Record<string, unknown> | unknown[]; key: string | number; path: string };
interface Cut {
  lista: string;
  vieram: number;
  de: number;
}

const size = (v: unknown): number => JSON.stringify(v).length;

/** Tira itens inteiros do fim até liberar `excess` caracteres; sempre fica ao menos um. */
function dropItems(list: unknown[], excess: number): void {
  let freed = 0;
  while (list.length > 1 && freed < excess) freed += size(list.pop()) + 1;
}

/** Encurta o que mais pesa, uma vez. `false` = não há mais o que encurtar com segurança. */
function shrinkOnce(
  root: { value: unknown },
  excess: number,
  originals: Map<unknown[], { path: string; total: number }>,
): boolean {
  let slot: Slot = { parent: root, key: "value", path: "" };
  let nearestList: { list: unknown[]; path: string } | null = null;
  const cutList = (list: unknown[], path: string): boolean => {
    if (!originals.has(list)) originals.set(list, { path: path || "itens", total: list.length });
    dropItems(list, excess);
    return true;
  };
  for (;;) {
    const node = (slot.parent as Record<string | number, unknown>)[slot.key];
    if (typeof node === "string" && node.length > MIN_TEXT) {
      const keep = Math.max(MIN_TEXT - CUT_SUFFIX.length, node.length - excess - CUT_SUFFIX.length);
      // não deixa metade de um emoji no fim do texto
      const text = node.slice(0, keep).replace(/[\uD800-\uDBFF]$/, "");
      (slot.parent as Record<string | number, unknown>)[slot.key] = text + CUT_SUFFIX;
      return true;
    }
    if (!node || typeof node !== "object") break;
    const isList = Array.isArray(node);
    if (isList && node.length > 1) nearestList = { list: node, path: slot.path };
    let heaviest: string | number | null = null;
    let weight = -1;
    for (const key of Object.keys(node)) {
      const w = size((node as Record<string, unknown>)[key]);
      if (w > weight) {
        weight = w;
        heaviest = isList ? Number(key) : key;
      }
    }
    if (heaviest === null) break;
    // Lista sem um item que sozinho pese mais que a metade: o encurtamento é nela, por itens inteiros.
    if (isList && node.length > 1 && weight <= size(node) / 2) return cutList(node, slot.path);
    slot = {
      parent: node as Slot["parent"],
      key: heaviest,
      path: isList ? slot.path : slot.path ? `${slot.path}.${heaviest}` : String(heaviest),
    };
  }
  return nearestList ? cutList(nearestList.list, nearestList.path) : false;
}

/** Texto do resultado para o modelo, sempre JSON válido e dentro de `max`. */
export function serializeAgentToolResult(result: unknown, max = TOOL_RESULT_MAX_CHARS): string {
  const full = JSON.stringify(result ?? null) ?? "null";
  if (full.length <= max) return full;

  const root: { value: unknown } = { value: JSON.parse(full) };
  const originals = new Map<unknown[], { path: string; total: number }>();
  const target = max - MARK_ROOM;
  for (;;) {
    const excess = size(root.value) - target;
    if (excess <= 0) break;
    if (!shrinkOnce(root, excess, originals)) return JSON.stringify(TOO_BIG);
  }

  const value = root.value;
  const body: Record<string, unknown> =
    value && typeof value === "object" && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : { [Array.isArray(value) ? "itens" : "texto"]: value };
  // Só as listas que continuam no resultado: a que saiu junto com um item da lista de fora já está na conta dela.
  const kept = new Set<unknown>();
  const visit = (node: unknown): void => {
    if (!node || typeof node !== "object") return;
    kept.add(node);
    for (const child of Object.values(node)) visit(child);
  };
  visit(value);
  const cuts: Cut[] = [...originals]
    .filter(([list]) => kept.has(list))
    .map(([list, o]) => ({ lista: o.path, vieram: list.length, de: o.total }))
    .slice(0, MAX_CUTS);
  const { aviso, truncado: _truncado, ...rest } = body;
  // As marcas vêm primeiro: o modelo lê o aviso antes dos dados. O aviso da própria ferramenta continua.
  const marked = {
    truncado: true,
    aviso: typeof aviso === "string" ? `${TOOL_RESULT_CUT_NOTE} ${aviso}` : TOOL_RESULT_CUT_NOTE,
    ...(cuts.length ? { itensEntregues: cuts } : {}),
    ...rest,
  };
  const text = JSON.stringify(marked);
  return text.length <= max ? text : JSON.stringify(TOO_BIG);
}
