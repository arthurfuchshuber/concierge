/**
 * H5.2 Onda 1 — PR 1C: núcleo servidor da consulta própria de capas (`getPropertyCovers`).
 *
 * A capa NÃO viaja dentro dos leitores de dados do imóvel (eles só informam os ids exibidos).
 * Recebe só ids; a referência vem do banco; cada imóvel é autorizado individualmente pelo resolvedor
 * central. Falha LOCALIZADA (um imóvel sem leitura, sem referência ou resposta inválida) vira `null`
 * (marcador de lugar), nunca URL crua. Falha GLOBAL (prazo do lote vencido, leitura de todos os imóveis
 * falhou ou assinatura do lote falhou) NÃO vira sucesso de nulos: lança `CoverBatchFailure`, para o
 * cliente aplicar intervalo mínimo e teto de tentativas.
 */
import { CoverBatchFailure, strictCovers, type CoverOptions } from "./cover-continuity.server";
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
    strictCovers(ids.length, resolve, { supabaseOrigin: ports.supabaseOrigin, ...opts });
  if (caller === null) return ids.map((propertyId) => ({ propertyId, cover: null }));

  // Cada imóvel é lido uma vez neste pedido (o resolvedor reutiliza a leitura). Falhas são contadas para
  // distinguir degradação LOCALIZADA (um imóvel: capa nula) de falha GLOBAL (todos, ou a assinatura inteira: erro).
  const loaded = new Map<string, ReturnType<ImageResolverPorts["loadProperty"]>>();
  let signFailed = false;
  const memo: ImageResolverPorts = {
    ...ports,
    loadProperty(id) {
      if (!loaded.has(id)) loaded.set(id, ports.loadProperty(id));
      return loaded.get(id)!;
    },
    async createSignedUrls(paths, ttl) {
      try {
        return await ports.createSignedUrls(paths, ttl);
      } catch (e) {
        signFailed = true;
        throw e;
      }
    },
  };

  const covers = await cover(async () => {
    let loadFailures = 0;
    const heroes = await Promise.all(
      ids.map(async (id) => {
        try {
          return (await memo.loadProperty(id))?.hero_image_url ?? null;
        } catch {
          loadFailures += 1;
          return null;
        }
      }),
    );
    if (ids.length > 0 && loadFailures === ids.length)
      throw new CoverBatchFailure("leitura dos imóveis falhou");
    const requests = ids.map((id, i) => ({ propertyId: id, imageReference: heroes[i] ?? null }));
    const out = await resolvePropertyImages(requests, "team", caller, memo);
    if (signFailed) throw new CoverBatchFailure("assinatura das capas falhou");
    return out;
  });
  return ids.map((propertyId, i) => ({ propertyId, cover: covers[i] ?? null }));
}
