/**
 * Guarda e renova no aparelho o passe de identificação do hóspede/visitante.
 * O passe é emitido e conferido só pelo servidor.
 */
import { issueGuestPass } from "@/lib/guest-pass.functions";

const KEY = (scope: string) => `ci-pass:${scope}`;

export function readPass(scope: string): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage.getItem(KEY(scope));
  } catch {
    /* silent — browser storage may be restricted */
    return null;
  }
}

export function savePass(scope: string, pass: string) {
  try {
    window.localStorage.setItem(KEY(scope), pass);
  } catch {
    /* silent — browser storage restricted */
  }
}

/** Token de pré-visualização do painel, presente só no endereço que a equipe abre. */
export function guidePreviewToken(): string | null {
  if (typeof window === "undefined") return null;
  return new URLSearchParams(window.location.search).get("t");
}

/** O passe guardado serve: reserva conferida, dentro da validade e do MESMO código informado agora. */
function passServes(pass: string, code: string | null | undefined): boolean {
  try {
    const body = pass.split(".")[0].replace(/-/g, "+").replace(/_/g, "/");
    const p = JSON.parse(atob(body)) as { v?: number; e?: number; c?: string };
    if (p.v !== 1 || !p.c || typeof p.e !== "number" || p.e <= Date.now()) return false;
    const wanted = code?.trim().toUpperCase();
    return !wanted || p.c === wanted;
  } catch {
    /* silent — malformed pass token returns false */
    return false;
  }
}

/** Devolve o passe do guia, emitindo um novo se houver identificação salva. */
export async function ensureGuidePass(
  slug: string,
  identity: { name?: string | null; code?: string | null } | null,
): Promise<string | null> {
  const existing = readPass(`guide:${slug}`);
  // Passe antigo, vencido ou de outra reserva: se agora há código, emite um novo.
  if (existing && (passServes(existing, identity?.code) || !identity?.code?.trim())) return existing;
  const name = identity?.name?.trim();
  if (!name || name.length < 2) return null;
  try {
    const { pass } = await issueGuestPass({
      data: { slug, guestName: name, reservationCode: identity?.code ?? null },
    });
    savePass(`guide:${slug}`, pass);
    return pass;
  } catch {
    /* silent — pass issuance failure returns null */
    return null;
  }
}
