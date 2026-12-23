// H5.2 Onda 4 (L3): alça opaca das fotos do editor do imóvel. O servidor entrega ao formulário, junto de cada foto de
// armazenamento, uma alça criptografada (AES-256-GCM) que guarda a referência ORIGINAL; o cliente não lê nem forja.
// Na gravação, a alça prova que "esta foto não foi mexida" e devolve a referência original, nunca a URL temporária.
import { createCipheriv, createDecipheriv, createHash, hkdfSync, randomBytes } from "node:crypto";

export const HANDLE_TTL_MS = 60 * 60 * 1000;
const FORMAT = 1;
const PURPOSE = "editor-image";

type Payload = { v: number; k: string; uid: string; pid: string; field: string; ref: string; n: number; c: number; h: string; exp: number };

function key(): Buffer {
  const secret = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!secret) throw new Error("Chave do servidor ausente.");
  // Chave derivada com separação de domínio; nenhum segredo novo.
  return Buffer.from(hkdfSync("sha256", secret, "h5-editor-image-handle", `v${FORMAT}`, 32));
}

export function refDigest(propertyId: string, field: string, ref: string, n: number, c: number): string {
  return createHash("sha256").update(`${propertyId}\0${field}\0${n}\0${c}\0${ref}`).digest("hex");
}

export function sealHandle(
  ctx: { userId: string; propertyId: string },
  field: string,
  ref: string,
  now: number,
  n = 0,
  total = 1,
): string {
  const payload: Payload = {
    v: FORMAT,
    k: PURPOSE,
    uid: ctx.userId,
    pid: ctx.propertyId,
    field,
    ref,
    n,
    c: total,
    h: refDigest(ctx.propertyId, field, ref, n, total),
    exp: now + HANDLE_TTL_MS,
  };
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key(), iv);
  const body = Buffer.concat([c.update(JSON.stringify(payload), "utf8"), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), body]).toString("base64url");
}

// Devolve null em QUALQUER falha (adulterada, expirada, outro usuário, outro imóvel, outro campo).
export function openHandle(
  token: string,
  ctx: { userId: string; propertyId: string },
  now: number,
): { field: string; ref: string; n: number; c: number } | null {
  try {
    const raw = Buffer.from(token, "base64url");
    if (raw.length < 12 + 16 + 2) return null;
    const d = createDecipheriv("aes-256-gcm", key(), raw.subarray(0, 12));
    d.setAuthTag(raw.subarray(12, 28));
    const p = JSON.parse(Buffer.concat([d.update(raw.subarray(28)), d.final()]).toString("utf8")) as Payload;
    if (p.v !== FORMAT || p.k !== PURPOSE) return null;
    if (p.uid !== ctx.userId || p.pid !== ctx.propertyId) return null;
    if (typeof p.exp !== "number" || p.exp < now) return null;
    if (typeof p.field !== "string" || typeof p.ref !== "string") return null;
    if (!Number.isInteger(p.n) || p.n < 0 || !Number.isInteger(p.c) || p.c < 1 || p.h !== refDigest(p.pid, p.field, p.ref, p.n, p.c)) return null;
    return { field: p.field, ref: p.ref, n: p.n, c: p.c };
  } catch {
    // silent — qualquer falha de abertura é alça inválida
    return null;
  }
}
