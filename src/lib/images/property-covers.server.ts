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
  callerFromAdminAudit,
  callerFromSession,
  type CallerContext,
  resolvePropertyImages,
  type ImageResolverPorts,
  parseImageReference,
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

/** Fotos de reserva (galeria) por imóvel: no máximo 4, sem repetir a principal nem entre si (regra de 05/10/2026). */
export const MAX_COVER_ALTERNATIVES = 4;

export type PropertyCover = {
  propertyId: string;
  cover: ResolvedImage | null;
  /** Galeria resolvida (mesma autorização do imóvel), na ordem do banco; vazia quando não há. A tela tenta uma a uma. */
  alternatives: ResolvedImage[];
};

/** Identidade canônica de uma referência (caminho do bucket ou URL), para remover repetidas ANTES de assinar. */
function referenceKey(ref: unknown, origin: string): string | null {
  const p = parseImageReference(ref, origin);
  if (!p) return null;
  return p.kind === "storage" ? `s:${p.path}` : `u:${p.url}`;
}

/** Referências de galeria a resolver: bem formadas, sem a principal, sem repetidas, na ordem original, até o teto. */
export function selectAlternativeReferences(
  hero: unknown,
  gallery: unknown,
  origin: string,
): string[] {
  if (!Array.isArray(gallery)) return [];
  const seen = new Set<string>();
  const heroKey = referenceKey(hero, origin);
  if (heroKey) seen.add(heroKey);
  const out: string[] = [];
  for (const ref of gallery) {
    if (typeof ref !== "string") continue;
    const key = referenceKey(ref, origin);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(ref);
    if (out.length >= MAX_COVER_ALTERNATIVES) break;
  }
  return out;
}

/**
 * L7: contexto da conta pedida pelo painel (`accountOwnerId`). O servidor decide a audiência; o cliente só sugere a conta.
 *  - ausente ou igual ao usuário → `team` (como sempre);
 *  - conta de outra pessoa onde o usuário é MEMBRO ATIVO → `team` (nunca escala);
 *  - conta de outra pessoa, usuário NÃO é membro: exige papel admin do SaaS → `admin_audit`; sem papel → `deny`.
 * Erro em qualquer verificação lança (falha GLOBAL, não vira sucesso de nulos).
 */
export type CoverScope = {
  requestedOwnerId: string | null | undefined;
  isActiveMember(ownerId: string, userId: string): Promise<boolean>;
  /**
   * Limite de frequência NO SERVIDOR da audiência admin_audit, por administrador + conta auditada.
   * Obrigatório: sem esta porta, o pedido de admin_audit é negado (fail-closed). Excedido = capas nulas,
   * sem assinar URL e sem gravar auditoria.
   */
  allowAdminAudit(adminUserId: string, accountOwnerId: string): boolean;
  /** Uma linha por lote; melhor esforço. Nunca recebe URL, token nem caminho de arquivo. */
  audit?(entry: AuditCoverEntry): Promise<void>;
};

export type AuditCoverEntry = {
  adminUserId: string;
  accountOwnerId: string;
  count: number;
  resolved: number;
  result: "ok" | "partial" | "failed";
  purpose: "calendario_ocupacao";
};

export type CoverAudience =
  | { audience: "team"; caller: CallerContext | null }
  | { audience: "admin_audit"; caller: CallerContext | null; accountOwnerId: string }
  | { audience: "deny" };

export async function resolveCoverAudience(
  userId: string,
  scope: CoverScope | undefined,
  ports: Pick<ImageResolverPorts, "hasAdminRole">,
): Promise<CoverAudience> {
  const requested = scope?.requestedOwnerId;
  if (!scope || !requested || requested === userId)
    return { audience: "team", caller: callerFromSession(userId) };
  try {
    if (await scope.isActiveMember(requested, userId))
      return { audience: "team", caller: callerFromSession(userId) };
    if ((await ports.hasAdminRole(userId)) !== true) return { audience: "deny" };
  } catch {
    throw new CoverBatchFailure("validação da conta falhou");
  }
  return {
    audience: "admin_audit",
    caller: callerFromAdminAudit(userId, requested),
    accountOwnerId: requested,
  };
}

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
  scope?: CoverScope,
): Promise<PropertyCover[]> {
  const ids = validateCoverIds(rawIds);
  const decided = await resolveCoverAudience(userId, scope, ports);
  if (decided.audience === "deny")
    return ids.map((propertyId) => ({ propertyId, cover: null, alternatives: [] }));
  if (decided.audience === "admin_audit") {
    let allowed = false;
    try {
      allowed = scope?.allowAdminAudit?.(userId, decided.accountOwnerId) === true;
    } catch {
      allowed = false;
    }
    if (!allowed) return ids.map((propertyId) => ({ propertyId, cover: null, alternatives: [] }));
  }
  const writeAudit = async (resolved: number, result: AuditCoverEntry["result"]) => {
    if (decided.audience !== "admin_audit" || !scope?.audit) return;
    try {
      await scope.audit({
        adminUserId: userId,
        accountOwnerId: decided.accountOwnerId,
        count: ids.length,
        resolved,
        result,
        purpose: "calendario_ocupacao",
      });
    } catch {
      /* silent — a auditoria é melhor esforço e nunca derruba a capa */
      console.warn("[property-covers] falha ao gravar a auditoria do lote admin_audit");
    }
  };
  if (decided.caller === null) return ids.map((propertyId) => ({ propertyId, cover: null, alternatives: [] }));
  return resolveCoversBody(ids, decided.audience, decided.caller, ports, opts, writeAudit);
}

// Corpo comum (team, admin_audit e admin_panel): lê cada imóvel uma vez, resolve principal + alternativas e conta falhas.
async function resolveCoversBody(
  ids: string[],
  audience: "team" | "admin_audit" | "admin_panel",
  caller: CallerContext,
  ports: ImageResolverPorts,
  opts: Pick<CoverOptions, "timeoutMs">,
  writeAudit: (resolved: number, result: AuditCoverEntry["result"]) => Promise<void>,
): Promise<PropertyCover[]> {
  const cover = (resolve: () => Promise<readonly unknown[]>) =>
    strictCovers(ids.length * (1 + MAX_COVER_ALTERNATIVES), resolve, { supabaseOrigin: ports.supabaseOrigin, ...opts });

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

  let covers: (ResolvedImage | null)[];
  try {
    covers = await cover(async () => {
      // Uma ida ao banco para o lote inteiro. Se ela falhar (ex.: um id malformado), cada imóvel é lido sozinho,
      // para a falha de um continuar valendo só para ele.
      if (ids.length > 1 && ports.loadProperties) {
        try {
          const batch = await ports.loadProperties(ids);
          for (const id of ids) loaded.set(id, Promise.resolve(batch.get(id) ?? null));
        } catch {
          /* silent — the per-property read below is the fallback and reports its own failures */
        }
      }
      let loadFailures = 0;
      const records = await Promise.all(
        ids.map(async (id) => {
          try {
            return (await memo.loadProperty(id)) ?? null;
          } catch {
            loadFailures += 1;
            return null;
          }
        }),
      );
      if (ids.length > 0 && loadFailures === ids.length)
        throw new CoverBatchFailure("leitura dos imóveis falhou");
      // Posição fixa no resultado: [principais (n)] + [4 vagas de alternativas por imóvel].
      const n = ids.length;
      const slots: number[] = [];
      const requests: { propertyId: string; imageReference: unknown }[] = [];
      ids.forEach((id, i) => {
        slots.push(i);
        requests.push({ propertyId: id, imageReference: records[i]?.hero_image_url ?? null });
        selectAlternativeReferences(
          records[i]?.hero_image_url,
          records[i]?.gallery_images,
          ports.supabaseOrigin,
        ).forEach((ref, k) => {
          slots.push(n + i * MAX_COVER_ALTERNATIVES + k);
          requests.push({ propertyId: id, imageReference: ref });
        });
      });
      const out = await resolvePropertyImages(requests, audience, caller, memo);
      if (signFailed) throw new CoverBatchFailure("assinatura das capas falhou");
      const flat: (ResolvedImage | null)[] = new Array(n * (1 + MAX_COVER_ALTERNATIVES)).fill(null);
      out.forEach((img, r) => {
        flat[slots[r]!] = img;
      });
      return flat;
    });
  } catch (e) {
    await writeAudit(0, "failed");
    throw e;
  }
  const result: PropertyCover[] = ids.map((propertyId, i) => ({
    propertyId,
    cover: covers[i] ?? null,
    alternatives: covers
      .slice(ids.length + i * MAX_COVER_ALTERNATIVES, ids.length + (i + 1) * MAX_COVER_ALTERNATIVES)
      .filter((c): c is ResolvedImage => c !== null),
  }));
  const resolved = result.filter((r) => r.cover !== null).length;
  await writeAudit(resolved, resolved === result.length ? "ok" : "partial");
  return result;
}

// Auditoria do painel administrativo: uma linha por lote, melhor esforço, sem URL, token nem caminho de arquivo.
export type AdminPanelAuditEntry = {
  adminUserId: string;
  count: number;
  resolved: number;
  result: "ok" | "partial" | "failed";
  purpose: "painel_admin";
};

// H5.2 Onda 3A: capas para o PAINEL do administrador do SaaS (audiência `admin_panel`).
// Autoriza só por papel admin (consultado a CADA chamada, sem vínculo à conta); recusa o lote INTEIRO se o chamador não é admin,
// se a consulta do papel falha ou se o limite de frequência é excedido (nunca vira sucesso parcial de nulos).
// Um id inválido ou inexistente vira `null` só para aquele imóvel. A auditoria é melhor esforço e nunca derruba o lote.
export class AdminPanelDenied extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AdminPanelDenied";
  }
}

export async function resolveAdminPanelCovers(
  rawIds: unknown,
  userId: string,
  ports: ImageResolverPorts,
  opts: Pick<CoverOptions, "timeoutMs"> = {},
  scope: { allowAdminPanel(adminUserId: string): boolean; audit?(entry: AdminPanelAuditEntry): Promise<void> },
): Promise<PropertyCover[]> {
  const ids = validateCoverIds(rawIds);
  let isAdmin = false;
  try {
    isAdmin = (await ports.hasAdminRole(userId)) === true;
  } catch {
    throw new CoverBatchFailure("validação do papel administrativo falhou");
  }
  if (!isAdmin) throw new AdminPanelDenied("Acesso negado.");
  let allowed = false;
  try {
    allowed = scope.allowAdminPanel(userId) === true;
  } catch {
    allowed = false;
  }
  if (!allowed) throw new AdminPanelDenied("Muitos pedidos de fotos. Tente de novo em instantes.");
  const caller = callerFromSession(userId);
  if (caller === null) throw new AdminPanelDenied("Acesso negado.");
  let revalidation = "ok" as "ok" | "denied" | "error";
  const writeAudit = async (resolved: number, result: AdminPanelAuditEntry["result"]) => {
    if (!scope.audit) return;
    // Revogação ou erro de autorização durante o lote: o lote é negado, então a auditoria diz "failed".
    if (revalidation !== "ok") {
      resolved = 0;
      result = "failed";
    }
    try {
      await scope.audit({ adminUserId: userId, count: ids.length, resolved, result, purpose: "painel_admin" });
    } catch {
      /* silent — a auditoria é melhor esforço e nunca derruba a capa */
      console.warn("[property-covers] falha ao gravar a auditoria do painel admin");
    }
  };
  // A revalidação do papel por imóvel (dentro do resolvedor) engole erros por item; aqui ela é observada
  // para que revogação ou falha da consulta NEGUEM o lote inteiro, nunca virem nulos parciais.
  const watched: ImageResolverPorts = {
    ...ports,
    hasAdminRole: async (id: string) => {
      try {
        const r = await ports.hasAdminRole(id);
        if (r !== true && revalidation === "ok") revalidation = "denied";
        return r;
      } catch (e) {
        if (revalidation === "ok") revalidation = "error";
        throw e;
      }
    },
  };
  const out = await resolveCoversBody(ids, "admin_panel", caller, watched, opts, writeAudit);
  if (revalidation === "denied") throw new AdminPanelDenied("Acesso negado.");
  if (revalidation === "error") throw new CoverBatchFailure("validação do papel administrativo falhou");
  return out;
}
