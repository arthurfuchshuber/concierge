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

export const EDITOR_IMAGE_FIELDS = ["hero_image_url", "gallery_images", "theme_images"] as const;
export type EditorImageField = (typeof EDITOR_IMAGE_FIELDS)[number];

const FRAGMENT_RE = /#h5=([A-Za-z0-9_-]+)$/;
const UNAVAILABLE_RE = /^h5img:([A-Za-z0-9_-]+)$/;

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
  bucket.forEach((l, i) => {
    const token = sealHandle({ userId: deps.userId, propertyId: id }, leafField(l.path), l.value, now);
    const url = results[i]?.url;
    repl.set(JSON.stringify(l.path), url ? `${url}#h5=${token}` : `h5img:${token}`);
  });
  const out: Record<string, unknown> = { ...record };
  for (const f of EDITOR_IMAGE_FIELDS) if (f in out) out[f] = rebuild(record[f], [f], repl);
  return out as T;
}

type Stored = { hero_image_url: unknown; gallery_images: unknown; theme_images: unknown };

// Resolve os valores que o formulário enviou para as referências que vão ao banco. Tudo é decidido ANTES de qualquer
// gravação: um item inválido ou em conflito derruba a operação inteira. Campo ausente (undefined) não é tocado.
export function reconcileEditorImages(
  incoming: Partial<Record<EditorImageField, unknown>>,
  deps: { userId: string; propertyId: string; stored: Stored; allowedOwners: readonly string[]; origin: string; now: number },
): Partial<Record<EditorImageField, unknown>> {
  const out: Partial<Record<EditorImageField, unknown>> = {};
  for (const f of EDITOR_IMAGE_FIELDS) {
    if (incoming[f] === undefined) continue;
    const storedLeaves: Leaf[] = [];
    collectLeaves(deps.stored[f], [f], storedLeaves);
    const byIdentity = new Map<string, string>();
    for (const s of storedLeaves) {
      const idn = identity(s.value, deps.origin);
      if (idn) byIdentity.set(`${leafField(s.path)}|${idn}`, s.value);
    }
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
        const current = idn ? byIdentity.get(`${field}|${idn}`) : undefined;
        if (current === undefined) throw fail("conflict");
        repl.set(JSON.stringify(l.path), current);
        continue;
      }
      if (l.value.startsWith("h5img:")) throw fail("invalid");
      const parsed = parseImageReference(l.value, deps.origin);
      if (parsed?.kind === "storage") {
        // Sem alça: a mesma foto já guardada = inalterada (grava o original); foto nova só em pasta do dono/membro ativo.
        const same = byIdentity.get(`${field}|s:${parsed.path}`);
        if (same !== undefined) {
          repl.set(JSON.stringify(l.path), same);
          continue;
        }
        if (!deps.allowedOwners.includes(parsed.path.split("/")[0])) throw fail("forbidden");
        const safePath = parsed.path.split("/").map(encodeURIComponent).join("/");
        repl.set(JSON.stringify(l.path), `${deps.origin}/storage/v1/object/sign/property-images/${safePath}`);
      }
    }
    out[f] = rebuild(incoming[f], [f], repl);
  }
  return out;
}
