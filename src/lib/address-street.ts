/**
 * LOGRADOURO + NÚMERO de um endereço cadastrado (03/12/2026). Puro e compartilhado entre o geocoding do Dossiê
 * (`playbook.functions.ts`) e a visão de complexo da IA (`guest-ai/property-complex.ts`).
 *
 * Casos reais que quebravam: "Rua Ataláia, 312, Studio, CEP 85855-715" (o complemento e o CEP levaram o Google para a
 * Rua Jorge Sanwais, no Maracanã) e "Rua das Hortênsias, 120 — Centro, Foz do Iguaçu - Paraná" (o travessão escondia o
 * número). Regras: travessão, meia-risca, hífen isolado, barra e quebra de linha viram vírgula; CEP sai; o número é o
 * primeiro bloco só de dígitos depois da rua (ou colado no fim do nome da rua); complemento (Studio, Apto, Bloco,
 * Casa, Garagem, Sala, Loja, Fundos…) nunca entra.
 */

const fold = (t: string) => t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** Palavras que abrem complemento interno; o que vem depois delas não é logradouro. */
const COMPLEMENT = /^(studio|estudio|apto|apt|apartamento|ap|bloco|bl|casa|garagem|vaga|sala|loja|fundos|frente|torre|quadra|qd|lote|lt|conjunto|cj|unidade|un|andar|kitnet|suite|quarto|box)\b/i;
/** Tipos de logradouro (não contam como nome da via na comparação). */
const STREET_TYPES = new Set(["rua", "r", "avenida", "av", "travessa", "tv", "alameda", "al", "rodovia", "rod", "estrada", "est", "praca", "pca", "largo", "via", "servidao", "beco", "viela", "linha"]);
const CONNECTORS = new Set(["da", "de", "do", "das", "dos", "e"]);

export interface StreetParts {
  /** Logradouro como cadastrado (com acentos), sem número nem complemento. */
  street: string;
  /** Número predial (ex.: "312", "120A"). */
  number: string;
  /** CEP do próprio cadastro, quando houver (ex.: "85855-715"). */
  cep: string | null;
}

/** Separa logradouro, número e CEP; `null` quando não há rua com número comprovado. */
export function parseStreet(address: string | null | undefined): StreetParts | null {
  const raw = String(address ?? "");
  if (!raw.trim()) return null;
  const cepMatch = /\b(\d{5})-?(\d{3})\b/.exec(raw.replace(/\bcep\b[:\s]*/gi, " "));
  const cep = cepMatch ? `${cepMatch[1]}-${cepMatch[2]}` : null;
  const normalized = raw
    .replace(/\bcep\b[:\s]*\d{5}-?\d{3}/gi, ",")
    .replace(/\b\d{5}-\d{3}\b/g, ",")
    .replace(/[—–]/g, ",")
    .replace(/\s+-\s+/g, ",")
    .replace(/[/\n\r;|]/g, ",")
    .replace(/\bn[º°o.]\s*(?=\d)/gi, "");
  const parts = normalized
    .split(",")
    .map((p) => p.replace(/\s+/g, " ").trim())
    .filter(Boolean);
  if (parts.length === 0) return null;
  let street = parts[0]!;
  let number: string | null = null;
  // "Rua X 312" (número colado no fim do nome)
  const tail = /^(.*\D)\s(\d{1,6}[a-z]?)$/i.exec(street);
  if (tail) {
    street = tail[1]!.trim();
    number = tail[2]!;
  }
  if (!number) {
    for (const p of parts.slice(1)) {
      if (COMPLEMENT.test(fold(p))) break; // depois do complemento não há número predial
      const m = /^(\d{1,6}[a-z]?)\b/i.exec(p);
      if (m) {
        number = m[1]!;
        break;
      }
    }
  }
  if (!street || !number || !/\p{L}/u.test(street)) return null;
  return { street, number, cep };
}

/** Palavras que identificam a via (sem tipo nem conectivos), sem acento: "Rua das Hortênsias" ⇒ ["hortensias"]. */
export function streetNameTokens(street: string): string[] {
  return fold(street)
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 2 && !STREET_TYPES.has(w) && !CONNECTORS.has(w));
}

/** O texto (logradouro devolvido pelo Google) contém o nome da via pesquisada? Todas as palavras do nome precisam estar lá. */
export function sameStreet(searched: string, candidate: string | null | undefined): boolean {
  const want = streetNameTokens(searched);
  if (want.length === 0) return false;
  const got = new Set(streetNameTokens(String(candidate ?? "")));
  return want.every((w) => got.has(w));
}
