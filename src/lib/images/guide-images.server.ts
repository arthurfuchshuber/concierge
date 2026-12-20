/**
 * H5.2 Onda 2 (L21): fotos do guia público do hóspede.
 *
 * Divisão aprovada (parecer do GPT, 18/12):
 * - CAPAS do imóvel (hero, galeria, temas) passam pelo resolvedor central, audiência `public_guide`;
 * - MÍDIAS DE ACESSO e logo (fotos de como abrir porta/portão) seguem na assinatura legada
 *   (`signPropertyImages`, dono + membros ativos) como EXCEÇÃO documentada até o contrato rev 2.5.
 * As duas listas são FECHADAS aqui, num único ponto; um teste estático trava qualquer campo novo.
 */
import {
  callerFromGuestGuide,
  callerFromGuidePreview,
  resolvePropertyImages,
  type ImageResolverPorts,
  type PropertyImageRecord,
} from "./property-image-resolver.server";
import type { GuidePreviewProof } from "@/lib/guide-preview.server";

/** Campos de capa resolvidos pelo resolvedor central. */
export const GUIDE_COVER_FIELDS = ["hero_image_url", "gallery_images", "theme_images"] as const;
/** Exceção documentada: continuam na assinatura legada (dono + membros ativos). */
export const GUIDE_LEGACY_SIGNED_FIELDS = [
  "checkin_media",
  "gate_media",
  "lock_media",
  "brand_logo_url",
] as const;

export type Leaf = { path: (string | number)[]; value: string };

export function collectLeaves(value: unknown, path: (string | number)[], out: Leaf[]): void {
  if (typeof value === "string") {
    if (value.length > 0) out.push({ path, value });
  } else if (Array.isArray(value)) {
    value.forEach((v, i) => collectLeaves(v, [...path, i], out));
  } else if (value && typeof value === "object") {
    for (const [k, v] of Object.entries(value as Record<string, unknown>))
      collectLeaves(v, [...path, k], out);
  }
}

export function rebuild(value: unknown, path: (string | number)[], repl: Map<string, string | null>): unknown {
  if (typeof value === "string") {
    const key = JSON.stringify(path);
    return repl.has(key) ? repl.get(key) : value;
  }
  if (Array.isArray(value)) return value.map((v, i) => rebuild(v, [...path, i], repl));
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>))
      out[k] = rebuild(v, [...path, k], repl);
    return out;
  }
  return value;
}

// Troca as capas do guia por URLs resolvidas. Mesmo formato e mesma ordem; referência não resolvida
// (não autorizada, inválida, storage fora do ar) vira `null`, nunca URL crua. Campos fora da lista
// fechada não são tocados.
export async function resolveGuideCovers<T extends Record<string, unknown>>(
  value: T,
  ctx: { record: PropertyImageRecord; slug: string; previewProof: GuidePreviewProof | null; ports: ImageResolverPorts },
): Promise<T> {
  const leaves: Leaf[] = [];
  for (const f of GUIDE_COVER_FIELDS) collectLeaves(value[f], [f], leaves);
  if (leaves.length === 0) return value;
  const caller = ctx.previewProof ? callerFromGuidePreview(ctx.slug, ctx.previewProof) : callerFromGuestGuide(ctx.slug);
  const repl = new Map<string, string | null>();
  if (!caller) {
    for (const l of leaves) repl.set(JSON.stringify(l.path), null);
  } else {
    // O imóvel já foi lido por quem chama; o resolvedor recebe o MESMO registro (sem releitura divergente).
    const ports: ImageResolverPorts = {
      ...ctx.ports,
      loadProperty: async (id) => (id === ctx.record.id ? ctx.record : null),
    };
    let results: Awaited<ReturnType<typeof resolvePropertyImages>>;
    try {
      results = await resolvePropertyImages(
        leaves.map((l) => ({ propertyId: ctx.record.id, imageReference: l.value })),
        "public_guide",
        caller,
        ports,
      );
    } catch {
      results = leaves.map(() => null);
    }
    leaves.forEach((l, i) => repl.set(JSON.stringify(l.path), results[i]?.url ?? null));
  }
  const out: Record<string, unknown> = { ...value };
  for (const f of GUIDE_COVER_FIELDS) if (f in out) out[f] = rebuild(value[f], [f], repl);
  return out as T;
}

/** Referência CRUA do bucket (não assinada): `storage://`, URL pública/autenticada ou `sign` sem token. */
function isRawBucketReference(v: string): boolean {
  if (v.startsWith("storage://")) return true;
  if (!v.includes("/storage/v1/object/")) return false;
  const signedWithToken = v.includes("/storage/v1/object/sign/") && /[?&]token=[^&#]+/.test(v);
  return !signedWithToken;
}

function nullRawBucketReferences(value: unknown): unknown {
  if (typeof value === "string") return isRawBucketReference(value) ? null : value;
  if (Array.isArray(value)) return value.map(nullRawBucketReferences);
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) out[k] = nullRawBucketReferences(v);
    return out;
  }
  return value;
}

/** Assinatura legada SÓ para a lista fechada de mídias de acesso e logo. */
export async function signGuideAccessMedia<T extends Record<string, unknown>>(
  value: T,
  opts: {
    sign: (v: Record<string, unknown>, o: { allowedOwnerPrefixes: string[] }) => Promise<Record<string, unknown>>;
    allowedOwnerPrefixes: string[];
  },
): Promise<T> {
  const subset: Record<string, unknown> = {};
  for (const f of GUIDE_LEGACY_SIGNED_FIELDS) if (f in value) subset[f] = value[f];
  let signed: Record<string, unknown>;
  try {
    signed = await opts.sign(subset, { allowedOwnerPrefixes: opts.allowedOwnerPrefixes });
  } catch {
    signed = subset; // a limpeza abaixo transforma qualquer referência crua em null
  }
  // O assinador legado devolve o valor ORIGINAL se o storage falhar por inteiro: nunca deixa URL crua do bucket sair.
  return { ...value, ...(nullRawBucketReferences(signed) as Record<string, unknown>) } as T;
}
