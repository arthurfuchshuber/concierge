// H5.2 Onda 4 (L3): fotos do editor do imóvel. LEITURA: hero, galeria e temas passam pelo resolvedor central (equipe, 15 min);
// cada foto de armazenamento volta com uma alça opaca. Foto que não resolve vira `h5img:<alça>` (indisponível), nunca vazio.
// GRAVAÇÃO: a alça devolve a referência original; foto sem alça nunca grava URL temporária; mudança concorrente é recusada.
import {
  callerFromSession,
  parseImageReference,
  resolvePropertyImages,
  type ImageResolverPorts,
  type PropertyImageRecord,
} from "./property-image-resolver.server";
import { collectLeaves, rebuild, type Leaf } from "./guide-images.server";
import { openHandle, sealHandle } from "./editor-image-handles.server";
import { isSignedPlacePhotoUrl } from "@/lib/place-photo-sign";

export const EDITOR_IMAGE_FIELDS = ["hero_image_url", "gallery_images", "theme_images"] as const;
export type EditorImageField = (typeof EDITOR_IMAGE_FIELDS)[number];
// Mídias de acesso e logo: seguem na assinatura legada (lista fechada de gravação), mas com o mesmo cuidado de preservação.
export const LEGACY_EDITOR_FIELDS = ["checkin_media", "gate_media", "lock_media", "brand_logo_url"] as const;
export const RECONCILED_FIELDS = [...EDITOR_IMAGE_FIELDS, ...LEGACY_EDITOR_FIELDS] as const;
export type ReconciledField = (typeof RECONCILED_FIELDS)[number];

const FRAGMENT_RE = /#h5=([A-Za-z0-9_-]+)$/;
const UNAVAILABLE_RE = /^h5img:([A-Za-z0-9_-]+)$/;

// H5.1-c (parecer do GPT, 23/12/2026): o assinador legado recebe EXATAMENTE as quatro mídias da exceção (LEGACY_EDITOR_FIELDS).
// Qualquer outra coluna que não seja capa (inclusive uma coluna futura) NUNCA chega ao assinador: se tiver referência de
// bucket, sai como foto indisponível (alça), nunca crua e nunca assinada (ver otherEditorFields).
export function legacyEditorFields(row: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const k of LEGACY_EDITOR_FIELDS) if (k in row) out[k] = row[k];
  return out;
}

// Colunas fora das capas e fora das quatro mídias legadas: não são assinadas; só fecham referências de bucket (alça).
export function otherEditorFields(row: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(row)) {
    if ((EDITOR_IMAGE_FIELDS as readonly string[]).includes(k)) continue;
    if ((LEGACY_EDITOR_FIELDS as readonly string[]).includes(k)) continue;
    out[k] = v;
  }
  return out;
}

export function handleOf(value: string): string | null {
  const a = UNAVAILABLE_RE.exec(value);
  if (a) return a[1];
  const b = FRAGMENT_RE.exec(value);
  return b ? b[1] : null;
}

export function isUnavailableMarker(value: unknown): boolean {
  return typeof value === "string" && UNAVAILABLE_RE.test(value);
}

export class EditorImageError extends Error {
  constructor(
    public code: "conflict" | "forbidden" | "invalid",
    message: string,
  ) {
    super(message);
    this.name = "EditorImageError";
  }
}

const MSG: Record<"conflict" | "forbidden" | "invalid", string> = {
  conflict: "As fotos deste imóvel foram alteradas por outra pessoa. Recarregue a página e tente de novo.",
  forbidden: "Não foi possível salvar as fotos. Recarregue a página e tente de novo.",
  invalid: "Não foi possível salvar as fotos. Recarregue a página e tente de novo.",
};
const fail = (c: "conflict" | "forbidden" | "invalid") => new EditorImageError(c, MSG[c]);

function leafField(path: (string | number)[]): string {
  return path.length > 1 && path[0] === "theme_images" ? `theme_images.${String(path[1])}` : String(path[0]);
}

function identity(ref: string, origin: string): string | null {
  const p = parseImageReference(ref, origin);
  if (!p) return null;
  return p.kind === "storage" ? `s:${p.path}` : `e:${p.url}`;
}

export async function presentEditorImages<T extends Record<string, unknown>>(
  record: T,
  deps: { userId: string; ports: ImageResolverPorts; now?: number },
): Promise<T> {
  const now = deps.now ?? deps.ports.now();
  const id = String(record.id ?? "");
  const leaves: Leaf[] = [];
  for (const f of EDITOR_IMAGE_FIELDS) collectLeaves(record[f], [f], leaves);
  const bucket = leaves.filter((l) => parseImageReference(l.value, deps.ports.supabaseOrigin)?.kind === "storage");
  if (bucket.length === 0) return record;
  const caller = callerFromSession(deps.userId);
  let results: Awaited<ReturnType<typeof resolvePropertyImages>> = bucket.map(() => null);
  if (caller) {
    try {
      const ports: ImageResolverPorts = {
        ...deps.ports,
        loadProperty: async (pid) => (pid === id ? (record as unknown as PropertyImageRecord) : null),
      };
      results = await resolvePropertyImages(
        bucket.map((l) => ({ propertyId: id, imageReference: l.value })),
        "team",
        caller,
        ports,
      );
    } catch {
      results = bucket.map(() => null);
    }
  }
  const repl = new Map<string, string | null>();
  // Ocorrência = n-ésima vez que a mesma foto aparece no mesmo campo (sobrevive à reordenação, distingue duplicadas).
  const seen = new Map<string, number>();
  const totals = new Map<string, number>();
  for (const l of bucket) {
    const k = `${leafField(l.path)}|${identity(l.value, deps.ports.supabaseOrigin) ?? l.value}`;
    totals.set(k, (totals.get(k) ?? 0) + 1);
  }
  bucket.forEach((l, i) => {
    const idn = identity(l.value, deps.ports.supabaseOrigin) ?? l.value;
    const key = `${leafField(l.path)}|${idn}`;
    const n = seen.get(key) ?? 0;
    seen.set(key, n + 1);
    const token = sealHandle({ userId: deps.userId, propertyId: id }, leafField(l.path), l.value, now, n, totals.get(key) ?? 1);
    const url = results[i]?.url;
    repl.set(JSON.stringify(l.path), url ? `${url}#h5=${token}` : `h5img:${token}`);
  });
  const out: Record<string, unknown> = { ...record };
  for (const f of EDITOR_IMAGE_FIELDS) if (f in out) out[f] = rebuild(record[f], [f], repl);
  return out as T;
}

type Stored = Record<string, unknown>;

/** Foto do nosso armazenamento na forma única sem token, venha com token, `public/`, `sign/` ou `storage://`. O resto não muda. */
export function tokenlessImageUrl(value: string, origin: string): string {
  const parsed = parseImageReference(value, origin);
  if (parsed?.kind !== "storage") return value;
  return `${origin}/storage/v1/object/sign/property-images/${parsed.path.split("/").map(encodeURIComponent).join("/")}`;
}

/**
 * Regra única de gravação de uma referência de foto SEM alça (H5.1). `stored` = valores já guardados no mesmo campo:
 * igual ao guardado volta como está. Endereço externo passa sem mudança; armazenamento nunca é gravado com token.
 * `canonical` = `storage://property-images/<caminho>` (capas); `tokenless` = URL sem token (mídias de acesso e logo, H5.1-c).
 */
export function normalizeImageRefForWrite(
  value: string,
  deps: { origin: string; stored: readonly string[]; allowedOwners: readonly string[]; form: "canonical" | "tokenless" },
): string {
  const parsed = parseImageReference(value, deps.origin);
  if (parsed?.kind === "storage") {
    // A mesma foto já guardada = inalterada (grava o original); foto nova só em pasta do dono/membro ativo.
    const same = deps.stored.find((s) => identity(s, deps.origin) === `s:${parsed.path}`);
    if (same !== undefined) return same;
    if (!deps.allowedOwners.includes(parsed.path.split("/")[0])) throw fail("forbidden");
    if (deps.form === "canonical") return `storage://property-images/${parsed.path}`;
    return tokenlessImageUrl(value, deps.origin);
  }
  if (deps.stored.includes(value)) return value;
  // Rota própria de foto do Google: só a emitida por este servidor.
  if (parsed?.kind === "app_route" && !isSignedPlacePhotoUrl(value)) throw fail("invalid");
  // Não é nossa foto nem referência reconhecida: se parece URL de Storage ou carrega token, nunca é gravado novo.
  if (parsed === null && (/^storage:/i.test(value) || (/^https?:\/\//i.test(value) && (/\/storage\/v1\/object\//i.test(value) || /[?&]token=/i.test(value)))))
    throw fail("invalid");
  return value;
}

// Resolve os valores que o formulário enviou para as referências que vão ao banco. Tudo é decidido ANTES de qualquer
// gravação: um item inválido ou em conflito derruba a operação inteira. Campo ausente (undefined) não é tocado.
export function reconcileEditorImages(
  incoming: Partial<Record<ReconciledField, unknown>>,
  deps: { userId: string; propertyId: string; stored: Stored; allowedOwners: readonly string[]; origin: string; now: number },
): Partial<Record<ReconciledField, unknown>> {
  const out: Partial<Record<ReconciledField, unknown>> = {};
  for (const f of RECONCILED_FIELDS) {
    if (incoming[f] === undefined) continue;
    const storedLeaves: Leaf[] = [];
    collectLeaves(deps.stored[f], [f], storedLeaves);
    const byIdentity = new Map<string, { value: string; count: number }>();
    for (const s of storedLeaves) {
      const idn = identity(s.value, deps.origin);
      if (!idn) continue;
      const k = `${leafField(s.path)}|${idn}`;
      const prev = byIdentity.get(k);
      byIdentity.set(k, { value: prev?.value ?? s.value, count: (prev?.count ?? 0) + 1 });
    }
    const usedHandles = new Set<string>();
    const fieldOf = (path: (string | number)[]) => leafField(path);
    const repl = new Map<string, string | null>();
    const leaves: Leaf[] = [];
    collectLeaves(incoming[f], [f], leaves);
    for (const l of leaves) {
      const field = fieldOf(l.path);
      const handle = handleOf(l.value);
      if (handle !== null) {
        const opened = openHandle(handle, { userId: deps.userId, propertyId: deps.propertyId }, deps.now);
        if (!opened || opened.field !== field) throw fail("invalid");
        const idn = identity(opened.ref, deps.origin);
        const hit = idn ? byIdentity.get(`${field}|${idn}`) : undefined;
        // A ocorrência n precisa ainda existir (outra pessoa pode ter removido uma das cópias).
        // A quantidade de cópias precisa ser exatamente a da leitura: qualquer inclusão/remoção concorrente conflita.
        if (!hit || hit.count !== opened.c) throw fail("conflict");
        const useKey = `${field}|${idn}|${opened.n}`;
        if (usedHandles.has(useKey)) throw fail("invalid");
        usedHandles.add(useKey);
        repl.set(JSON.stringify(l.path), hit.value);
        continue;
      }
      if (l.value.startsWith("h5img:")) throw fail("invalid");
      // H5.1-a: capas (hero, galeria, temas) gravam a referência canônica, nunca URL de acesso. As mídias de acesso e o logo
      // ficam como antes (URL sem token) até o contrato rev 2.5, porque têm leitores próprios.
      const next = normalizeImageRefForWrite(l.value, {
        origin: deps.origin,
        stored: storedLeaves.filter((s) => leafField(s.path) === field).map((s) => s.value),
        allowedOwners: deps.allowedOwners,
        form: (EDITOR_IMAGE_FIELDS as readonly string[]).includes(f) ? "canonical" : "tokenless",
      });
      if (next !== l.value) repl.set(JSON.stringify(l.path), next);
    }
    out[f] = rebuild(incoming[f], [f], repl);
  }
  return out;
}

// Trava de gravação das fotos: o update só vale se a linha ainda tiver o `updated_at` lido na conferência (o gatilho
// `properties_touch` troca esse carimbo em TODA alteração). Um valor só no endereço do pedido, seja qual for a galeria.
export const PHOTO_WRITE_ATTEMPTS = 5;

/** As colunas de foto enviadas continuam iguais às conferidas? (jsonb e text[] chegam sempre na mesma forma do banco) */
export function sameStoredPhotos(before: Stored, now: Stored, fields: readonly ReconciledField[]): boolean {
  return fields.every((f) => JSON.stringify(before[f] ?? null) === JSON.stringify(now[f] ?? null));
}

/**
 * Grava condicionado ao carimbo. Nunca "ler e depois gravar": cada tentativa é UMA gravação que só acerta a linha com
 * aquele carimbo. Zero linhas = relê; fotos mudaram = `conflict`; só outro campo mudou = tenta com o carimbo novo, no
 * máximo PHOTO_WRITE_ATTEMPTS vezes (`busy`); carimbo igual = a linha existe mas quem pediu não pode gravar (`denied`).
 * O carimbo viaja como o texto recebido do banco: passar por `Date` perderia os microssegundos.
 */
export async function writeIfPhotosUnchanged<T>(deps: {
  stored: Stored & { updated_at: string };
  fields: readonly ReconciledField[];
  write: (updatedAt: string) => Promise<T | null>;
  reread: () => Promise<(Stored & { updated_at: string }) | null>;
  wait?: (ms: number) => Promise<void>;
}): Promise<{ status: "written"; row: T } | { status: "conflict" | "busy" | "denied" }> {
  const wait = deps.wait ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  let stamp = deps.stored.updated_at;
  for (let i = 0; i < PHOTO_WRITE_ATTEMPTS; i += 1) {
    if (i > 0) await wait(50 * i);
    const row = await deps.write(stamp);
    if (row) return { status: "written", row };
    const now = await deps.reread();
    if (!now || now.updated_at === stamp) return { status: "denied" };
    if (!sameStoredPhotos(deps.stored, now, deps.fields)) return { status: "conflict" };
    stamp = now.updated_at;
  }
  return { status: "busy" };
}

// LEITURA de um conjunto FECHADO de campos: com o assinador legado (as quatro mídias de acesso e logo) ou com `sign` identidade
// (as demais colunas fora das capas, que nunca são assinadas). Referência
// de bucket que não virou link assinado (falha do Storage, resposta parcial, pasta fora de dono/membros) nunca sai crua nem
// vira vazio; sai como `h5img:<alça>`, que o salvamento troca de volta pela referência guardada.
export async function presentLegacyEditorFields(
  legacy: Record<string, unknown>,
  deps: { userId: string; propertyId: string; origin: string; now: number; sign: (v: Record<string, unknown>) => Promise<Record<string, unknown>> },
): Promise<Record<string, unknown>> {
  let signed: Record<string, unknown>;
  try {
    signed = await deps.sign(legacy);
  } catch {
    // silent — falha do Storage: tudo que for de bucket vira indisponível
    signed = legacy;
  }
  const out: Record<string, unknown> = { ...signed };
  for (const key of Object.keys(legacy)) {
    const leaves: Leaf[] = [];
    collectLeaves(legacy[key], [key], leaves);
    const repl = new Map<string, string | null>();
    const seen = new Map<string, number>();
    const totals = new Map<string, number>();
    const bucket = leaves.filter((l) => parseImageReference(l.value, deps.origin)?.kind === "storage");
    for (const l of bucket) totals.set(`${identity(l.value, deps.origin)}`, (totals.get(`${identity(l.value, deps.origin)}`) ?? 0) + 1);
    const after: Leaf[] = [];
    collectLeaves(signed[key], [key], after);
    const at = new Map(after.map((a) => [JSON.stringify(a.path), a.value]));
    for (const l of bucket) {
      const idn = `${identity(l.value, deps.origin)}`;
      const n = seen.get(idn) ?? 0;
      seen.set(idn, n + 1);
      const got = at.get(JSON.stringify(l.path));
      if (typeof got === "string" && got !== l.value && /[?&]token=/.test(got)) {
        repl.set(JSON.stringify(l.path), got);
        continue;
      }
      repl.set(JSON.stringify(l.path), `h5img:${sealHandle({ userId: deps.userId, propertyId: deps.propertyId }, key, l.value, deps.now, n, totals.get(idn) ?? 1)}`);
    }
    if (bucket.length > 0) out[key] = rebuild(legacy[key], [key], repl);
  }
  return out;
}
