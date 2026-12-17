/**
 * H5.2 Onda 1 — PR 1C: núcleo servidor da consulta própria de capas (`getPropertyCovers`).
 *
 * A capa NÃO viaja dentro dos leitores de dados do imóvel (eles só informam os ids exibidos).
 * Recebe só ids; a referência vem do banco; cada imóvel é autorizado individualmente pelo resolvedor
 * central; falha, prazo vencido ou resposta inválida viram `null` (marcador de lugar), nunca URL crua.
 */
import { safeCovers, type CoverOptions } from "./cover-continuity.server";
import {
  callerFromSession,
  resolvePropertyImages,
  type ImageResolverPorts,
  type ResolvedImage,
} from "./property-image-resolver.server";

/** Limite de ids por pedido. Acima disso o pedido inteiro é recusado (nada é processado). */
export const MAX_COVER_IDS = 50;

export class CoverRequestError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CoverRequestError";
  }
}

export type PropertyCover = { propertyId: string; cover: ResolvedImage | null };

/** Valida o pedido: lista de textos não vazios, no máximo 50; repetidos são unificados, mantendo a ordem. */
export function validateCoverIds(ids: unknown): string[] {
  if (!Array.isArray(ids)) throw new CoverRequestError("Pedido de capas inválido.");
  if (ids.length > MAX_COVER_IDS) throw new CoverRequestError("Pedido de capas acima do limite.");
  const out: string[] = [];
  for (const id of ids) {
    if (typeof id !== "string" || id.trim().length === 0)
      throw new CoverRequestError("Pedido de capas inválido.");
    if (!out.includes(id)) out.push(id);
  }
  return out;
}

export async function resolvePropertyCovers(
  rawIds: unknown,
  userId: string,
  ports: ImageResolverPorts,
  opts: Pick<CoverOptions, "timeoutMs"> = {},
): Promise<PropertyCover[]> {
  const ids = validateCoverIds(rawIds);
  const caller = callerFromSession(userId);
  const cover = (resolve: () => Promise<readonly unknown[]>) =>
    safeCovers(ids.length, resolve, { supabaseOrigin: ports.supabaseOrigin, ...opts });
  if (caller === null) return ids.map((propertyId) => ({ propertyId, cover: null }));

  // Cada imóvel é lido uma vez neste pedido (o resolvedor reutiliza a leitura).
  const loaded = new Map<string, ReturnType<ImageResolverPorts["loadProperty"]>>();
  const memo: ImageResolverPorts = {
    ...ports,
    loadProperty(id) {
      if (!loaded.has(id)) loaded.set(id, ports.loadProperty(id));
      return loaded.get(id)!;
    },
  };

  const covers = await cover(async () => {
    const heroes = await Promise.all(
      ids.map(async (id) => {
        try {
          return (await memo.loadProperty(id))?.hero_image_url ?? null;
        } catch {
          return null;
        }
      }),
    );
    const requests = ids.map((id, i) => ({ propertyId: id, imageReference: heroes[i] ?? null }));
    return resolvePropertyImages(requests, "team", caller, memo);
  });
  return ids.map((propertyId, i) => ({ propertyId, cover: covers[i] ?? null }));
}
