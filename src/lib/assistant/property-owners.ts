// PROPRIETÁRIO JUNTO DO IMÓVEL (26/12/2026, pedido do titular: "sempre que for levar informações de imóveis, precisa
// também levar o nome do proprietário"). Um lugar só: todo resultado de ferramenta que cita um imóvel sai com
// `proprietario` ao lado, sem cada ferramenta precisar lembrar. A leitura usa a sessão da pessoa (RLS): proprietário que
// ela não enxerga não aparece, e falha de leitura só deixa o nome de fora, nunca derruba o turno.
// (Comentários de linha de propósito: bloco longo em `src/lib` entra na base do Assistente do Painel.)
import { TOOL_RESULT_MAX_CHARS } from "@/lib/ai-core/tool-result";
import type { PendingAction } from "@/lib/assistant-types";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = { from: (t: string) => any };

export interface PropertyOwners {
  byId: ReadonlyMap<string, string>;
  /** Só nome de imóvel que não se repete: nome repetido não prova qual é. */
  byName: ReadonlyMap<string, string>;
}

const NONE: PropertyOwners = { byId: new Map(), byName: new Map() };
const CHUNK = 150;
const ID_KEYS = ["imovelId", "imovel_id", "propertyId", "property_id", "id"];
const NAME_KEYS = ["imovel", "propertyName", "property_name"];

export async function loadPropertyOwners(
  db: Db,
  propertyIds: readonly string[],
): Promise<PropertyOwners> {
  try {
    const chunks: string[][] = [];
    for (let i = 0; i < propertyIds.length; i += CHUNK)
      chunks.push(propertyIds.slice(i, i + CHUNK) as string[]);
    const pages = await Promise.all(
      chunks.map((ids) =>
        db
          .from("properties")
          .select(
            "id, name, owner:property_owners!properties_owner_contact_id_fkey(name, trade_name)",
          )
          .in("id", ids)
          .limit(CHUNK),
      ),
    );
    const byId = new Map<string, string>();
    const byName = new Map<string, string>();
    const names = new Map<string, number>();
    for (const { data, error } of pages) {
      if (error) continue;
      for (const r of (data ?? []) as Array<{
        id: string;
        name: string | null;
        owner?: { name?: string | null; trade_name?: string | null } | null;
      }>) {
        const name = r.name?.trim();
        if (name) names.set(name, (names.get(name) ?? 0) + 1);
        const owner = (r.owner?.trade_name || r.owner?.name || "").trim();
        if (!owner) continue;
        byId.set(r.id, owner);
        if (name) byName.set(name, owner);
      }
    }
    // Página que falhou pode esconder um nome repetido: sem ela, vale só o id.
    if (pages.some((p) => p.error)) byName.clear();
    for (const [name, n] of names) if (n > 1) byName.delete(name);
    return { byId, byName };
  } catch {
    return NONE;
  }
}

/** Nome do imóvel no campo próprio, ou `nome` num item que já foi reconhecido pelo id. */
function ownerFor(o: Record<string, unknown>, owners: PropertyOwners): string | null {
  for (const k of ID_KEYS) {
    const v = o[k];
    const hit = typeof v === "string" ? owners.byId.get(v) : undefined;
    if (hit) return hit;
  }
  // Id de imóvel presente e sem proprietário conhecido: o nome não pode responder por ele.
  if (ID_KEYS.slice(0, 4).some((k) => typeof o[k] === "string")) return null;
  for (const k of NAME_KEYS) {
    const v = o[k];
    const hit = typeof v === "string" ? owners.byName.get(v.trim()) : undefined;
    if (hit) return hit;
  }
  return null;
}

function annotate(
  value: unknown,
  owners: PropertyOwners,
  inherited: string | null,
  depth: number,
): unknown {
  if (depth > 12 || !value || typeof value !== "object") return value;
  if (Array.isArray(value)) return value.map((v) => annotate(v, owners, inherited, depth + 1));
  if (Object.getPrototypeOf(value) !== Object.prototype) return value;
  const o = value as Record<string, unknown>;
  // Item dentro de um imóvel já identificado não repete o nome do mesmo proprietário.
  const own = "proprietario" in o ? null : ownerFor(o, owners);
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(o)) out[k] = annotate(v, owners, own ?? inherited, depth + 1);
  if (own && own !== inherited) out["proprietario"] = own;
  return out;
}

/**
 * Resultado de ferramenta com o proprietário ao lado de cada imóvel. Se o acréscimo fizesse o resultado passar do teto
 * (e perder itens no corte), ele sai como veio: a lista completa vale mais, e o contexto do turno já traz os nomes.
 */
export function withPropertyOwners(value: unknown, owners: PropertyOwners): unknown {
  if (!owners.byId.size || !value || typeof value !== "object") return value;
  const out = annotate(value, owners, null, 0);
  const text = JSON.stringify(out);
  if (text === JSON.stringify(value)) return value;
  if (text.length > TOOL_RESULT_MAX_CHARS) return value;
  return out;
}

/** O cartão de confirmação também diz de quem é o imóvel, logo abaixo do nome dele. */
export function cardWithOwner(
  action: PendingAction | null,
  owners: PropertyOwners,
): PendingAction | null {
  if (!action || action.preview.some((r) => /^propriet/i.test(r.label))) return action;
  const i = action.preview.findIndex((r) => r.label === "Imóvel");
  const id = (action.action.payload as { propertyId?: unknown }).propertyId;
  const owner =
    i < 0
      ? null
      : typeof id === "string"
        ? owners.byId.get(id)
        : owners.byName.get(action.preview[i]!.value.trim());
  if (!owner) return action;
  const preview = [...action.preview];
  preview.splice(i + 1, 0, { label: "Proprietário", value: owner });
  return { ...action, preview };
}
