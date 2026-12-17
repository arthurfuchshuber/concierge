// Shared validation for host-supplied Airbnb iCal URLs.
// Prevents SSRF by requiring HTTPS + an allowlisted calendar-provider hostname.

const ALLOWED_HOST_SUFFIXES = [
  "airbnb.com",
  "airbnb.com.br",
  "airbnb.co.uk",
  "airbnb.ca",
  "airbnb.com.au",
  "airbnb.fr",
  "airbnb.de",
  "airbnb.es",
  "airbnb.it",
  "airbnb.pt",
  "airbnb.mx",
  "airbnb.jp",
  "airbnb.co.in",
  "muscache.com",
];

export function isAllowedIcalUrl(raw: string): boolean {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    /* silent — malformed URL string returns false */
    return false;
  }
  if (u.protocol !== "https:") return false;
  const host = u.hostname.toLowerCase();
  // Block IP literals and localhost outright.
  if (/^[0-9.]+$/.test(host) || host.includes(":") || host === "localhost") return false;
  // Match airbnb.<tld> or any allowlisted suffix as full domain or subdomain.
  if (/^([a-z0-9-]+\.)*airbnb\.[a-z.]{2,}$/i.test(host)) return true;
  return ALLOWED_HOST_SUFFIXES.some((suf) => host === suf || host.endsWith("." + suf));
}

/** Limite de tamanho do link colado: corta a entrada adversária antes de qualquer análise (Fase 49). */
export const MAX_ICAL_URL_LENGTH = 2048;
const AIRBNB_ICAL_PATH = /^\/calendar\/ical\/[a-z0-9_-]+\.ics$/i;
const HOST_LABEL = /^[a-z0-9-]+$/;
const HOST_TAIL = /^[a-z.]{2,}$/;

/**
 * Mesmo critério de `airbnb.<tld>` de `isAllowedIcalUrl` (rótulos antes de "airbnb" e só letras depois),
 * mas sem expressão regular com quantificadores aninhados: percorre os rótulos do host uma vez.
 */
export function isAirbnbHostname(host: string): boolean {
  const labels = host.toLowerCase().split(".");
  for (let i = 0; i < labels.length; i++) {
    const label = labels[i] ?? "";
    // todos os rótulos anteriores já passaram por HOST_LABEL (senão o laço teria saído)
    if (label === "airbnb" && HOST_TAIL.test(labels.slice(i + 1).join("."))) return true;
    if (!HOST_LABEL.test(label)) return false;
  }
  return false;
}

/**
 * Validação do link de exportação do calendário (iCal) do Airbnb na tela de importação (Fase 49,
 * lov_finding_717645323ccbab82). Substitui a regex com `[^\s]*` antes e depois de `airbnb.`, que tinha
 * retrocesso catastrófico. Determinística: limite de tamanho, `URL` nativo, host do Airbnb e caminho
 * `/calendar/ical/<id>.ics` (o parâmetro `?s=…` do Airbnb continua aceito). O servidor revalida com
 * `isAllowedIcalUrl` antes de baixar o arquivo.
 */
export function isValidAirbnbIcalUrl(raw: string): boolean {
  if (typeof raw !== "string" || raw.length > MAX_ICAL_URL_LENGTH) return false;
  const trimmed = raw.trim();
  if (!/^https:\/\//i.test(trimmed)) return false;
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    /* silent — malformed URL string returns false */
    return false;
  }
  if (parsed.protocol !== "https:" || parsed.username || parsed.password || parsed.port) return false;
  if (!isAirbnbHostname(parsed.hostname)) return false;
  return AIRBNB_ICAL_PATH.test(parsed.pathname);
}
