// ClickSign — cliente HTTP e heurísticas de vínculo (server-only).
// Racional importado do Orks Tech: importa todos os documentos da conta,
// identifica o signatário "contratante" (externo) e tenta casá-lo com um
// proprietário, prestador ou hóspede já cadastrado.

import { providerJson } from "@/lib/provider-http.server";

const CS_PROD = "https://app.clicksign.com";
const CS_SANDBOX = "https://sandbox.clicksign.com";

export type CsEnv = "production" | "sandbox";

export async function csFetch(token: string, env: CsEnv, path: string): Promise<Record<string, unknown>> {
  const base = env === "sandbox" ? CS_SANDBOX : CS_PROD;
  const sep = path.includes("?") ? "&" : "?";
  const res = await fetch(`${base}${path}${sep}access_token=${encodeURIComponent(token)}`, {
    headers: { Accept: "application/json" },
  });
  const text = await res.text();
  let data: Record<string, unknown>;
  try {
    data = text ? (JSON.parse(text) as Record<string, unknown>) : {};
  } catch {
    data = { raw: text };
  }
  if (!res.ok) throw new Error(`ClickSign ${res.status}: ${JSON.stringify(data).slice(0, 200)}`);
  return data;
}

export function normalize(s: unknown): string {
  return String(s ?? "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9@. ]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function onlyDigits(s: unknown): string {
  return String(s ?? "").replace(/\D/g, "");
}

type Signer = Record<string, unknown>;

export function signerDoc(signer: Signer): string {
  return onlyDigits(signer?.["documentation"] ?? signer?.["cpf"] ?? signer?.["cnpj"]);
}

function hasValidDoc(signer: Signer): boolean {
  const d = signerDoc(signer);
  return d.length === 11 || d.length === 14;
}

function fingerprints(signer: Signer): string[] {
  const doc = signerDoc(signer);
  const email = normalize(signer?.["email"]);
  const name = normalize(signer?.["name"]);
  return [doc && `doc:${doc}`, email && `email:${email}`, name && `name:${name}`].filter(Boolean) as string[];
}

function primaryFingerprint(signer: Signer): string | null {
  return fingerprints(signer)[0] ?? null;
}

/** Signatários que aparecem em muitos contratos são, quase sempre, a própria operação. */
export function buildInternalSignerSet(docs: Array<{ signers: Signer[] }>): Set<string> {
  const counts = new Map<string, number>();
  for (const d of docs) {
    const seen = new Set<string>();
    for (const s of d.signers ?? []) {
      const fp = primaryFingerprint(s);
      if (fp) seen.add(fp);
    }
    for (const fp of seen) counts.set(fp, (counts.get(fp) ?? 0) + 1);
  }
  const threshold = docs.length <= 2 ? 2 : Math.max(3, Math.ceil(docs.length * 0.35));
  const internal = new Set<string>();
  for (const d of docs) {
    for (const s of d.signers ?? []) {
      const fp = primaryFingerprint(s);
      if (fp && (counts.get(fp) ?? 0) >= threshold) for (const a of fingerprints(s)) internal.add(a);
    }
  }
  return internal;
}

function isInternal(signer: Signer, internal: Set<string>): boolean {
  return fingerprints(signer).some((fp) => internal.has(fp));
}

function nameMatchesFilename(signer: Signer, filename: string | null): boolean {
  const docNorm = normalize(filename);
  const name = normalize(signer?.["name"]);
  if (!docNorm || !name) return false;
  if (docNorm.includes(name)) return true;
  const words = name.split(" ").filter((w) => w.length > 2);
  if (words.length === 1) return docNorm.includes(words[0]!);
  return words.slice(0, 2).every((w) => docNorm.includes(w));
}

export function selectCounterpartSigner(
  signers: Signer[],
  filename: string | null,
  internal: Set<string>,
): Signer | null {
  const eligible = (signers ?? []).filter(hasValidDoc);
  if (!eligible.length) return null;

  const byRole = eligible.filter((s) => {
    const role = String(s?.["sign_as"] ?? s?.["role"] ?? "").toLowerCase();
    return ["contractee", "contratante", "customer", "client", "cliente"].includes(role);
  }).filter((s) => !isInternal(s, internal));
  if (byRole.length === 1) return byRole[0]!;

  const byFile = eligible.filter((s) => nameMatchesFilename(s, filename));
  const externalByFile = byFile.filter((s) => !isInternal(s, internal));
  if (externalByFile.length === 1) return externalByFile[0]!;
  if (byFile.length === 1) return byFile[0]!;

  const external = eligible.filter((s) => !isInternal(s, internal));
  if (external.length === 1) return external[0]!;
  return null;
}

// ── Escrita (Fase 59, 22/12/2026) ───────────────────────────────────────────

/** Chamada de escrita (ou leitura) com erro tipado: diz se a ação certamente NÃO aconteceu. */
export function csWrite(
  token: string,
  method: "GET" | "POST" | "PATCH",
  path: string,
  body?: unknown,
): Promise<Record<string, unknown>> {
  return providerJson("ClickSign", `${CS_PROD}${path}?access_token=${encodeURIComponent(token)}`, { method, body });
}

const str = (v: unknown) => (typeof v === "string" && v ? v : null);

/**
 * Junta os signatários recebidos com os já guardados (mesma chave). O ClickSign nem sempre devolve a chave do pedido
 * de assinatura, e sem ela não dá para reenviar o link.
 */
export function mergeSigners(previous: unknown, next: Signer[]): Signer[] {
  const known = new Map<string, Signer>();
  for (const s of Array.isArray(previous) ? (previous as Signer[]) : []) {
    const key = str(s?.["key"]);
    if (key) known.set(key, s);
  }
  return next.map((s) => ({ ...(known.get(String(s?.["key"] ?? "")) ?? {}), ...s }));
}

export type SignerState = {
  key: string;
  name: string;
  email: string | null;
  signed: boolean;
  requestKey: string | null;
  whatsapp: boolean;
};

/** Quem já assinou: pelo próprio signatário (`signature`) ou pelo evento `sign` do documento. */
export function signerStates(doc: Record<string, unknown>, signers: Signer[]): SignerState[] {
  const signed = new Set<string>();
  for (const e of Array.isArray(doc["events"]) ? (doc["events"] as Array<Record<string, unknown>>) : []) {
    if (e?.["name"] !== "sign") continue;
    const who = (e["data"] as { signer?: Record<string, unknown> } | null)?.signer;
    for (const v of [str(who?.["key"]), str(who?.["email"])?.toLowerCase()]) if (v) signed.add(v);
  }
  return signers.flatMap((s) => {
    const key = str(s?.["key"]);
    if (!key) return [];
    const email = str(s["email"]);
    return [
      {
        key,
        name: str(s["name"]) ?? email ?? "Signatário",
        email,
        signed: !!s["signature"] || signed.has(key) || (!!email && signed.has(email.toLowerCase())),
        requestKey: str(s["request_signature_key"]),
        whatsapp: Array.isArray(s["auths"]) && (s["auths"] as unknown[]).includes("whatsapp"),
      },
    ];
  });
}
