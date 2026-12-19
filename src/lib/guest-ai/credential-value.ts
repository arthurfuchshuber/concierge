/**
 * Valor de credencial que é MÁSCARA ou PLACEHOLDER do cadastro (incidente de 18/12/2026: o hóspede recebeu "Código da
 * Porta: [redacted]" porque o campo do imóvel guardava esse texto). Detecção só ESTRUTURAL, nunca por comparação com
 * um valor real: sem letra nem dígito; texto inteiro entre [] {} ou <> (pares iguais; parênteses só com palavra-máscara); só repetição de x, *, •, #, _ ou -;
 * ou uma palavra-máscara conhecida sozinha. Códigos curtos legítimos (0000, 1234, A1) NUNCA são placeholder.
 * Um valor placeholder conta como NÃO cadastrado: nada é entregue e a equipe é avisada pelos caminhos já existentes.
 */
const MASK_WORDS = new Set([
  "redacted", "redigido", "removed", "removido", "hidden", "oculto", "masked", "mascarado", "restrito", "restricted",
  "segredo removido", "n/a", "n.a.", "undefined", "null", "tbd", "nao informado", "sem codigo", "sem senha", "a definir",
]);

const fold = (t: string) => t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();

export function isPlaceholderCredentialValue(raw: unknown): boolean {
  if (typeof raw !== "string") return false;
  const v = raw.trim();
  if (!v) return false;
  if (!/[\p{L}\p{N}]/u.test(v)) return true; // só símbolos: "---", "***", "•••"
  if (/^[xX*•#_\-.\s]+$/u.test(v) && v.replace(/[\s.\-_]/g, "").length >= 3) return true; // xxxx, ****
  if (/^(?:\[.*\]|\{.*\}|<.*>)$/su.test(v)) return true; // pares iguais: "[redacted]", "<código>", "{senha}"
  const paren = /^\((.*)\)$/su.exec(v); // parênteses sozinhos NÃO são máscara: "(1234)" é válido; só "(sem código)" etc.
  const inner = paren ? paren[1].trim() : v;
  const w = fold(inner).replace(/[.]+$/u, "");
  return MASK_WORDS.has(w) || MASK_WORDS.has(fold(inner));
}

import type { GuestCredentials } from "@/lib/guest-ai/types";

/**
 * Cópia das credenciais SEM os valores que são máscara/placeholder (fronteira de ENTREGA: vale mesmo que a leitura do
 * cadastro tenha deixado passar). Valor placeholder = não cadastrado. Nunca inventa nem substitui valor.
 */
export function withoutPlaceholderValues(creds: GuestCredentials | null | undefined): GuestCredentials | null {
  if (!creds) return null;
  const keep = (v: string | null | undefined) => (typeof v === "string" && !isPlaceholderCredentialValue(v) ? v : null);
  const extras = (creds.extras ?? []).filter((x) => !isPlaceholderCredentialValue(x.value));
  return {
    ...creds,
    lockCode: keep(creds.lockCode),
    gateCode: keep(creds.gateCode),
    pinCode: keep(creds.pinCode),
    wifiPassword: keep(creds.wifiPassword),
    accessInstructions: creds.accessInstructions,
    ...(extras.length ? { extras } : { extras: undefined }),
  };
}
