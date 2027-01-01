/**
 * CREDENCIAIS — o único ponto que lê colunas de segredo de `properties`.
 *
 * Regras (D9, seção 6.6 do documento):
 *  - só aceita um `CredentialGrant` EMITIDO pela política (WeakSet em `trust.ts`) e ainda válido;
 *  - NÃO aceita `propertyId` de lugar nenhum: o imóvel vem do próprio grant, que nasce de um
 *    turno validado e da MESMA reserva avaliada;
 *  - nenhuma credencial vai para log, trace, métrica ou mensagem de erro: os erros daqui são
 *    códigos fixos, e o valor lido não é atribuído a nenhuma variável de diagnóstico;
 *  - falha na consulta = `null` (sem credenciais), nunca um valor parcial presumido.
 */
import { sanitizeCatalogLabel } from "@/lib/guest-ai/credential-catalog";
import { isAccessPlaceLabel } from "@/lib/guest-ai/credential-delivery";
import { isPlaceholderCredentialValue } from "@/lib/guest-ai/credential-value";
import type { GuestCredentials } from "@/lib/guest-ai/types";
import { assertGrantUsable, type CredentialGrant } from "@/lib/guest-ai/policy/grants";
import { sanitizeArrivalInstruction, type ArrivalInstructionWithheldReason } from "./arrival-instruction-sanitize";
import { getGuestAiDb, type GuestAiDb } from "./client.server";
import type { HistoryEntry, HistoryResult } from "@/lib/guest-ai/history";
import { SECRET_MARKER, SECRET_SCRUBBER, normalizeForScan, type ScrubHint, type ScrubResult } from "@/lib/guest-ai/secret-scrub";
import { createRegisteredValueMatcher, scrubRegistered, type RegisteredValueMatcher } from "./registered-value-scrub";
import { buildPropertyComplex } from "@/lib/guest-ai/property-complex";
import { loadAccountUnits } from "./property-complex.server";
import { ACCESS_EXISTENCE_COLUMNS, CREDENTIAL_ENTRY_COLUMNS, CREDENTIAL_ENTRY_PREFIX, PROPERTY_CREDENTIAL_COLUMNS, cols } from "./projections";

const s = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);
/** Valor de credencial: placeholder/máscara do cadastro (ex.: "[redacted]") conta como NÃO cadastrado (18/12/2026). */
const sv = (v: unknown): string | null => {
  const t = s(v);
  return t !== null && !isPlaceholderCredentialValue(t) ? t : null;
};

export async function fetchSensitiveCredentials(
  grant: CredentialGrant,
  deps?: { db?: GuestAiDb; nowMs?: number },
): Promise<GuestCredentials | null> {
  assertGrantUsable(grant, deps?.nowMs ?? Date.now());
  const db = deps?.db ?? (await getGuestAiDb());

  let row: Record<string, unknown> | null = null;
  try {
    const { data, error } = await db
      .from("properties")
      .select(cols(PROPERTY_CREDENTIAL_COLUMNS))
      .eq("id", grant.propertyId)
      .maybeSingle();
    if (error) return null;
    row = (data as Record<string, unknown> | null) ?? null;
  } catch {
    return null;
  }
  if (!row) return null;

  // credenciais personalizadas do Dossiê (Pilar 8): mesma concessão, mesma D9; falha ⇒ só as colunas fixas
  let extras: Array<{ label: string; value: string }> = [];
  try {
    const { data, error } = await db
      .from("property_playbook_entries")
      .select(cols(CREDENTIAL_ENTRY_COLUMNS))
      .eq("property_id", grant.propertyId)
      .like("field_key", `${CREDENTIAL_ENTRY_PREFIX}%`);
    if (!error && Array.isArray(data)) {
      extras = (data as Array<Record<string, unknown>>)
        .map((r) => ({ label: s(r["custom_label"]) ?? "", value: sv(r["value"]) ?? "", key: s(r["field_key"]) ?? undefined }))
        .filter((r) => r.label && r.value);
    }
  } catch {
    extras = [];
  }
  const instructions = [s(row["gate_instructions"]), s(row["lock_instructions"])].filter(Boolean).join("\n\n");
  // `pin_code` é o PIN do GUIA: só tem sentido quando o imóvel é de acesso por PIN.
  const pin = row["access_mode"] === "pin" ? sv(row["pin_code"]) : null;
  return {
    lockCode: sv(row["lock_code"]),
    gateCode: sv(row["gate_code"]),
    pinCode: pin,
    wifiPassword: sv(row["wifi_password"]),
    accessInstructions: instructions || null,
    lockLabel: s(row["lock_label"]),
    gateLabel: s(row["gate_label"]),
    ...(extras.length ? { extras } : {}),
  };
}

/**
 * MÉTODO DE ACESSO (14/11/2026, caso Jayr; refeito na M7.5.2 GUEST-ACCESS-METHOD-01, 17/12/2026).
 *
 * Três perguntas separadas, nunca misturadas:
 *  1. MODALIDADE (como se entra): vem da fonte OFICIAL, a categoria `check_in_option.category` do anúncio do Airbnb.
 *  2. CONFIGURAÇÃO (o código está cadastrado?): só a EXISTÊNCIA de credencial no imóvel, nunca o valor. O filtro roda
 *     no banco e a consulta seleciona apenas `id`, então nenhum segredo chega ao servidor, ao modelo ou a log.
 *  3. AUTORIZAÇÃO (pode revelar?): continua só na D9/D13. Nada aqui libera credencial nem emite `CredentialGrant`.
 *
 * Estados: `autonomous` (entrada autônoma), `autonomous_unconfigured` (entrada autônoma oficial, código ainda não
 * cadastrado: fechadura inteligente sem PIN NÃO é presencial), `in_person` (entrega presencial pela fonte oficial) e
 * `unknown` (não comprovado). Ausência de dado nunca vira certeza: categoria `other_checkin` ou ausente sem credencial
 * é `unknown`, nunca `in_person`. As duas leituras falham de forma independente: falha do cadastro não apaga a
 * modalidade oficial, e falha da categoria deixa a modalidade `unknown`.
 */
export type AccessMethod = "autonomous" | "autonomous_unconfigured" | "in_person" | "unknown";
export type AccessConfiguration = "configured" | "unconfigured" | "unknown";
export interface AccessMethodResolution {
  method: AccessMethod;
  configuration: AccessConfiguration;
  /** De onde veio a modalidade: categoria oficial do anúncio, cadastro de credencial do imóvel, ou nenhuma. */
  source: "official" | "credential" | "none";
  officialCategory: string | null;
  /** `host_checkin` com credencial cadastrada: vale a fonte oficial (presencial); `null` = não deu para saber. */
  conflict: boolean | null;
}

/** Categorias oficiais de entrada autônoma (mesmo mapa do onboarding, `methodFromAirbnbCategory`). */
export const AUTONOMOUS_CHECKIN_CATEGORIES: ReadonlySet<string> = new Set([
  "smartlock",
  "keypad",
  "lockbox",
  "doorman_entry",
  "building_staff",
]);
export const IN_PERSON_CHECKIN_CATEGORY = "host_checkin";

export type OfficialCategoryRead = { read: "ok"; category: string | null } | { read: "failed" };
export type CredentialPresence = "present" | "absent" | "unknown";

/** Decisão pura (oráculo: `__tests__/m752-metodo-acesso.test.ts`). */
export function resolveAccessMethod(input: {
  official: OfficialCategoryRead;
  credential: CredentialPresence;
}): AccessMethodResolution {
  const { official, credential } = input;
  const configuration: AccessConfiguration =
    credential === "present" ? "configured" : credential === "absent" ? "unconfigured" : "unknown";
  if (official.read === "failed")
    return { method: "unknown", configuration, source: "none", officialCategory: null, conflict: null };
  const cat = official.category;
  if (cat === IN_PERSON_CHECKIN_CATEGORY)
    return {
      method: "in_person",
      configuration,
      source: "official",
      officialCategory: cat,
      conflict: credential === "present" ? true : credential === "absent" ? false : null,
    };
  if (cat && AUTONOMOUS_CHECKIN_CATEGORIES.has(cat))
    return {
      method: credential === "absent" ? "autonomous_unconfigured" : "autonomous",
      configuration,
      source: "official",
      officialCategory: cat,
      conflict: false,
    };
  // `other_checkin`, categoria desconhecida ou ausente: só o cadastro comprova entrada autônoma.
  return credential === "present"
    ? { method: "autonomous", configuration, source: "credential", officialCategory: cat, conflict: false }
    : { method: "unknown", configuration, source: "none", officialCategory: cat, conflict: null };
}

async function readOfficialCategory(db: GuestAiDb, propertyId: string): Promise<OfficialCategoryRead> {
  // Só o campo `category`: as instruções do mesmo objeto podem trazer código e nunca são lidas aqui.
  const { data, error } = await db
    .from("property_listing_raw_data")
    .select(
      "c1:normalized->host_listing->raw->listing->check_in_option->>category,c2:normalized->host_listing->raw->listing->listing->check_in_option->>category",
    )
    .eq("property_id", propertyId)
    .order("synced_at", { ascending: false })
    .limit(1);
  if (error || !Array.isArray(data)) return { read: "failed" };
  const row = (data[0] ?? null) as Record<string, unknown> | null;
  const raw = row ? (row["c1"] ?? row["c2"]) : null;
  return { read: "ok", category: typeof raw === "string" && raw.trim() ? raw.trim() : null };
}

async function readCredentialPresence(db: GuestAiDb, propertyId: string): Promise<CredentialPresence> {
  const present = ACCESS_EXISTENCE_COLUMNS.map((c) => `and(${c}.not.is.null,${c}.neq.)`).join(",");
  const { data, error } = await db.from("properties").select("id").eq("id", propertyId).or(present).limit(1);
  if (error || !Array.isArray(data)) return "unknown";
  if (data.length > 0) return "present";
  // Zero linhas com o filtro de existência pode ser "imóvel sem credencial" OU "imóvel não encontrado/visível".
  // Só a primeira é ausência comprovada; a segunda vira `unknown` (nunca `autonomous_unconfigured` sem prova).
  const seen = await db.from("properties").select("id").eq("id", propertyId).limit(1);
  if (seen.error || !Array.isArray(seen.data)) return "unknown";
  return seen.data.length > 0 ? "absent" : "unknown";
}

export async function fetchAccessMethodDetail(
  turn: { propertyId: string },
  deps?: { db?: GuestAiDb },
): Promise<AccessMethodResolution> {
  let db: GuestAiDb;
  try {
    db = deps?.db ?? (await getGuestAiDb());
  } catch {
    return resolveAccessMethod({ official: { read: "failed" }, credential: "unknown" });
  }
  const [official, credential] = await Promise.all([
    readOfficialCategory(db, turn.propertyId).catch((): OfficialCategoryRead => ({ read: "failed" })),
    readCredentialPresence(db, turn.propertyId).catch((): CredentialPresence => "unknown"),
  ]);
  return resolveAccessMethod({ official, credential });
}

export async function fetchAccessMethod(
  turn: { propertyId: string },
  deps?: { db?: GuestAiDb },
): Promise<AccessMethod> {
  return (await fetchAccessMethodDetail(turn, deps)).method;
}

/**
 * UX-8 v2 — existência por TIPO de credencial (catálogo da IA). Uma consulta por tipo, só `id`, filtro no banco: nenhum
 * valor chega ao servidor. Qualquer falha ⇒ `null` (o catálogo vira indisponível). O PIN só conta com o modo de acesso `pin`.
 */
export async function readCredentialKindsPresence(
  db: GuestAiDb,
  propertyId: string,
): Promise<{ wifi: boolean; lock: boolean; gate: boolean; pin: boolean; accessInstructions: boolean } | null> {
  const one = async (columns: string[], pinOnly = false): Promise<boolean | null> => {
    const filter = columns.map((c) => `and(${c}.not.is.null,${c}.neq.)`).join(",");
    let q: any = db.from("properties").select("id").eq("id", propertyId);
    if (pinOnly) q = q.eq("access_mode", "pin");
    const { data, error } = await q.or(filter).limit(1);
    if (error || !Array.isArray(data)) return null;
    return data.length > 0;
  };
  const [wifi, lock, gate, pin, instr] = await Promise.all([
    one(["wifi_password"]),
    one(["lock_code"]),
    one(["gate_code"]),
    one(["pin_code"], true),
    one(["lock_instructions", "gate_instructions"]),
  ]);
  if ([wifi, lock, gate, pin, instr].some((v) => v === null)) return null;
  return { wifi: !!wifi, lock: !!lock, gate: !!gate, pin: !!pin, accessInstructions: !!instr };
}


/**
 * M7.5.32 (parte 2) · INSTRUÇÃO DE ENTRADA SEM SENHA (exceção nominal e confinada à B1, parecer do GPT de 25/12/2026).
 *
 * Lê `lock_instructions`, `gate_instructions` e os códigos reais do imóvel SÓ DENTRO desta função, remove os códigos por
 * igualdade e pelo filtro de estrutura (`sanitizeArrivalInstruction`) e devolve APENAS o texto higienizado ou o motivo da
 * retenção. O texto original nunca sai daqui: nem retorno, nem log, nem erro. Falha de leitura ou dúvida ⇒ retido.
 * M7.5.62: ligada (`GUEST_AI_ARRIVAL_INSTRUCTIONS=off` desliga), lida só com a D9 já liberada no turno. Não emite nem usa
 * `CredentialGrant` e não libera credencial: a senha segue só pelo marcador e na janela de 24 h (D9).
 */
export type ArrivalInstructionsRead =
  | { status: "off" }
  | { status: "empty"; labels?: ReleasedLabels }
  | { status: "ok"; labels?: ReleasedLabels; lock: string | null; gate: string | null; /** alguma frase ficou de fora por poder conter senha */ partial?: true }
  | { status: "withheld"; labels?: ReleasedLabels; reason: ArrivalInstructionWithheldReason | "read_failed" };

/** Nomes das credenciais cadastradas, como a entrega os escreve. NUNCA valores. */
export interface ReleasedLabels {
  access: string[];
  others: string[];
  /** Nome de cada entrada fixa, para o catálogo do contrato v8. */
  names?: { lock?: string; gate?: string };
  /** Há credencial cadastrada cujo nome foi retido por segurança: a lista não prova que algo falta. */
  incomplete?: true;
}

/** Rótulo que pode ir à IA: saneado e sem nada com cara de código (valor cadastrado, 3+ algarismos, letra com número). */
function safeLabel(label: string | null, codes: ReadonlyArray<string | null>): string | null {
  const t = sanitizeCatalogLabel(label ?? "");
  if (!t) return null;
  const flat = (x: string) => x.normalize("NFD").replace(/[^\p{L}\p{N}]/gu, "").toLowerCase();
  if (codes.some((c) => c && flat(c).length > 0 && flat(t).includes(flat(c)))) return null;
  if ((t.match(/\p{N}/gu) ?? []).length >= 3 || t.split(/\s+/).some((w) => /\p{L}/u.test(w) && /\p{N}/u.test(w))) return null;
  return t;
}

export async function readArrivalInstructionsSanitized(
  propertyId: string,
  deps?: { db?: GuestAiDb; env?: Record<string, string | undefined> },
): Promise<ArrivalInstructionsRead> {
  const env = deps?.env ?? (typeof process !== "undefined" ? process.env : {});
  if ((env["GUEST_AI_ARRIVAL_INSTRUCTIONS"] ?? "").trim().toLowerCase() === "off") return { status: "off" };
  if (!propertyId) return { status: "withheld", reason: "read_failed" };
  try {
    const db = deps?.db ?? (await getGuestAiDb());
    const { data, error } = await db.from("properties").select(cols(PROPERTY_CREDENTIAL_COLUMNS)).eq("id", propertyId).maybeSingle();
    if (error || !data) return { status: "withheld", reason: "read_failed" };
    const row = data as Record<string, unknown>;
    const codes: Array<string | null> = [s(row["lock_code"]), s(row["gate_code"]), s(row["pin_code"]), s(row["wifi_password"])];
    // credenciais personalizadas do Dossiê também contam como códigos reais do imóvel
    const ex = await db.from("property_playbook_entries").select(cols(CREDENTIAL_ENTRY_COLUMNS)).eq("property_id", propertyId).like("field_key", `${CREDENTIAL_ENTRY_PREFIX}%`);
    if (ex.error) return { status: "withheld", reason: "read_failed" };
    const extras = (Array.isArray(ex.data) ? ex.data : []) as Array<Record<string, unknown>>;
    for (const r of extras) codes.push(s(r["value"]));
    const labels: ReleasedLabels = { access: [], others: [] };
    const lockName = sv(row["lock_code"]) ? (safeLabel(s(row["lock_label"]), codes) ?? "porta") : null;
    const gateName = sv(row["gate_code"]) ? (safeLabel(s(row["gate_label"]), codes) ?? "portão") : null;
    if (lockName) labels.access.push(lockName);
    if (gateName) labels.access.push(gateName);
    if (lockName || gateName) labels.names = { ...(lockName ? { lock: lockName } : {}), ...(gateName ? { gate: gateName } : {}) };
    if (row["access_mode"] === "pin" && sv(row["pin_code"])) labels.access.push("PIN");
    if (sv(row["wifi_password"])) labels.others.push("Wi-Fi");
    for (const r of extras) {
      if (!sv(r["value"])) continue;
      const label = safeLabel(s(r["custom_label"]), codes);
      if (label) (isAccessPlaceLabel(label) ? labels.access : labels.others).push(label);
      else labels.incomplete = true;
    }
    const lockText = s(row["lock_instructions"]);
    const gateText = s(row["gate_instructions"]);
    if (!lockText && !gateText) return { status: "empty", labels };
    const lock = lockText ? sanitizeArrivalInstruction(lockText, codes) : null;
    const gate = gateText ? sanitizeArrivalInstruction(gateText, codes) : null;
    for (const r of [lock, gate]) if (r && r.status === "withheld") return { status: "withheld", reason: r.reason, labels };
    const partial = [lock, gate].some((r) => r?.status === "ok" && r.partial === true);
    return { status: "ok", labels, lock: lock && lock.status === "ok" ? lock.text : null, gate: gate && gate.status === "ok" ? gate.text : null, ...(partial ? { partial: true as const } : {}) };
  } catch {
    /* silent — falha fechada: nada do texto original sai desta função */
    return { status: "withheld", reason: "read_failed" };
  }
}

/**
 * M7.5.61 · CONFERÊNCIA DE SEGREDO POR FATO (extensão da exceção da M7.5.32 à B1, parecer do GPT de 26/12/2026).
 *
 * Lê os valores cadastrados do imóvel do turno e dos do mesmo endereço, sempre da conta do turno, e os guarda só no
 * fechamento desta função: quem chama recebe um guard que devolve texto limpo, nunca um valor. O filtro por estrutura
 * continua como segunda camada. Não emite nem usa `CredentialGrant`: a entrega segue pelo marcador e pela D9.
 * Falha de leitura ⇒ `null`: vale o filtro de sempre, o turno segue e quem chama registra que faltou a conferência.
 */
export interface RegisteredValueGuard {
  readonly id: string;
  readonly version: string;
  scan(text: string, hint?: ScrubHint): ScrubResult;
  /** Histórico sem os valores, inclusive partidos entre mensagens seguidas da mesma pessoa. */
  cleanHistory(history: HistoryResult): HistoryResult;
}

/**
 * Valores cadastrados dos imóveis pedidos. Uso interno: o que sai deste arquivo são guards. `tenantId` nulo só com o
 * cliente DA PESSOA (painel): ali quem limita a leitura é a permissão dela no banco.
 */
async function readRegistered(
  db: GuestAiDb,
  ids: readonly string[],
  tenantId: string | null,
): Promise<{ ids: string[]; facts: { names: string[]; addresses: string[] }; valuesOf(of: readonly string[]): string[] } | null> {
  const asked = db.from("properties").select(cols([...PROPERTY_CREDENTIAL_COLUMNS, "id", "name", "address"])).in("id", ids);
  const own = await (tenantId === null ? asked : asked.eq("owner_id", tenantId));
  if (own.error || !Array.isArray(own.data)) return null;
  const rows = own.data as Array<Record<string, unknown>>;
  const found = rows.map((r) => String(r["id"]));
  const ex = await db
    .from("property_playbook_entries")
    .select(cols([...CREDENTIAL_ENTRY_COLUMNS, "property_id"]))
    .in("property_id", found)
    .like("field_key", `${CREDENTIAL_ENTRY_PREFIX}%`);
  if (ex.error || !Array.isArray(ex.data)) return null;
  const extras = ex.data as Array<Record<string, unknown>>;
  return {
    ids: found,
    facts: { names: rows.map((r) => s(r["name"]) ?? ""), addresses: rows.map((r) => s(r["address"]) ?? "") },
    valuesOf: (of) =>
      [...rows.filter((r) => of.includes(String(r["id"]))).flatMap((r) => [r["lock_code"], r["gate_code"], r["pin_code"], r["wifi_password"]]), ...extras.filter((e) => of.includes(String(e["property_id"]))).map((e) => e["value"])]
        .map(sv)
        .filter((v): v is string => v !== null),
  };
}

/** Só com a credencial já liberada no turno: antes disso, dizer que confere confirmaria um palpite. */
export const GUEST_GAVE_REGISTERED_MARKER = `${SECRET_MARKER} (o hóspede informou o valor cadastrado; isso não prova que digitou certo no equipamento)`;

export async function fetchRegisteredValueGuard(
  turn: { propertyId: string; tenantId: string },
  input: { samePlaceIds: readonly string[]; released: boolean },
  deps?: { db?: GuestAiDb },
): Promise<RegisteredValueGuard | null> {
  try {
    const db = deps?.db ?? (await getGuestAiDb());
    const ids = [...new Set([turn.propertyId, ...input.samePlaceIds])];
    const read = await readRegistered(db, ids, turn.tenantId);
    if (!read || !read.ids.includes(turn.propertyId)) return null;
    const every = createRegisteredValueMatcher(read.valuesOf(read.ids), read.facts);
    const mine = createRegisteredValueMatcher(read.valuesOf([turn.propertyId]), read.facts);
    return registeredValueGuard(every, mine, input.released);
  } catch {
    /* silent — nada do que foi lido sai daqui; quem chama registra a falta */
    return null;
  }
}

function registeredValueGuard(every: RegisteredValueMatcher, mine: RegisteredValueMatcher, released: boolean): RegisteredValueGuard {
  /** Trecho de mensagens seguidas da mesma pessoa, lido como um texto só. */
  const cleanRun = (run: readonly string[], fromGuest: boolean): string[] => {
    const first = fromGuest && released ? scrubRegistered(mine, run, GUEST_GAVE_REGISTERED_MARKER).texts : run;
    return scrubRegistered(every, first).texts;
  };
  const cleanEntries = (entries: readonly HistoryEntry[]): HistoryEntry[] => {
    const out: HistoryEntry[] = [];
    for (let i = 0; i < entries.length; ) {
      let j = i + 1;
      while (j < entries.length && entries[j]!.speaker === entries[i]!.speaker) j += 1;
      const run = entries.slice(i, j);
      const guest = run[0]!.speaker === "guest";
      const texts = cleanRun(run.map((e) => e.text), guest);
      run.forEach((e, k) => {
        const media = e.media?.derivedText.status === "available" ? { ...e.media, derivedText: { status: "available" as const, text: cleanRun([e.media.derivedText.text], guest)[0]! } } : e.media;
        out.push({ ...e, text: texts[k]!, media });
      });
      i = j;
    }
    return out;
  };
  return Object.freeze({
    id: SECRET_SCRUBBER.id,
    version: `${SECRET_SCRUBBER.version}+cadastro.1`,
    scan(text: string, hint: ScrubHint = {}): ScrubResult {
      const { texts, found } = scrubRegistered(every, [text]);
      const r = SECRET_SCRUBBER.scan(texts[0]!, hint);
      if (!found) return r;
      return { ...r, status: r.status === "safe" ? "sanitized" : r.status, findings: [...r.findings, { category: "access_code", detector: "registered" }] };
    },
    cleanHistory(h: HistoryResult): HistoryResult {
      if (h.status !== "available") return h;
      return {
        ...h,
        entries: cleanEntries(h.entries),
        ...(h.sentAfter ? { sentAfter: cleanEntries(h.sentAfter) } : {}),
        ...(h.linkedStay ? { linkedStay: { ...h.linkedStay, entries: cleanEntries(h.linkedStay.entries) } } : {}),
      };
    },
  });
}

/**
 * M7.5.61, etapa 2 · TEXTO QUE FICA GUARDADO (aprendizado e memória do hóspede). A mesma conferência, para o imóvel e os do
 * mesmo endereço, sempre da conta dona. Aqui o número que nenhum fato conhecido explica também impede a frase de ser
 * guardada: só ela, nunca a conversa. Falha de leitura ⇒ `null`, e quem chama não grava nada.
 */
export interface StoredTextGuard {
  /** Conversa que a IA vai ler para aprender, sem os valores, inclusive partidos entre falas seguidas da mesma pessoa. */
  clean(messages: ReadonlyArray<{ speaker: string; text: string }>): string[];
  /** A frase pode ser guardada? */
  storable(text: string): boolean;
}

export async function fetchStoredTextGuard(propertyId: string, deps?: { db?: GuestAiDb }): Promise<StoredTextGuard | null> {
  try {
    const db = deps?.db ?? (await getGuestAiDb());
    const { data, error } = await db.from("properties").select(cols(["id", "owner_id"])).eq("id", propertyId).maybeSingle();
    const tenantId = s((data as Record<string, unknown> | null)?.["owner_id"]);
    if (error || !tenantId) return null;
    const units = await loadAccountUnits(db, tenantId);
    if (!units) return null;
    const self = units.find((u) => u.id === propertyId);
    const complex = self ? buildPropertyComplex(self, units) : null;
    const read = await readRegistered(db, [propertyId, ...(complex?.otherUnits ?? []).map((u) => u.id)], tenantId);
    if (!read || !read.ids.includes(propertyId)) return null;
    const matcher = createRegisteredValueMatcher(read.valuesOf(read.ids), read.facts);
    return Object.freeze({
      clean(messages: ReadonlyArray<{ speaker: string; text: string }>): string[] {
        const out: string[] = [];
        for (let i = 0; i < messages.length; ) {
          let j = i + 1;
          while (j < messages.length && messages[j]!.speaker === messages[i]!.speaker) j += 1;
          out.push(...scrubRegistered(matcher, messages.slice(i, j).map((m) => m.text)).texts);
          i = j;
        }
        return out;
      },
      storable: (text: string) => scrubRegistered(matcher, [text]).found === 0 && !matcher.hasUnexplainedNumber(normalizeForScan(text)),
    });
  } catch {
    /* silent — nada do que foi lido sai daqui; quem chama não grava */
    return null;
  }
}

/**
 * M7.5.61, etapa 3 · TEXTO QUE A IA DO PAINEL LÊ. Só com o cliente da pessoa, nunca o administrativo: quem enxerga o imóvel
 * já pode consultar as credenciais dele, então nada aqui amplia acesso. O valor só chega à IA pela ferramenta própria.
 * Falha de leitura ⇒ `null`: vale o filtro de sempre e a IA segue trabalhando.
 */
export type TextCleaner = (text: string) => string;

/** Registro técnico: só diz onde faltou a conferência. Sem valor, texto, imóvel nem conteúdo do erro. */
export function conferenceUnavailable(where: "painel" | "ocorrencias"): null {
  console.warn("[guest-ai] text_conference_unavailable", where);
  return null;
}

export async function fetchTextCleaner(personDb: GuestAiDb, propertyIds: readonly string[], opts?: { complete: boolean }): Promise<TextCleaner | null> {
  const ids = [...new Set(propertyIds)];
  if (!ids.length) return null;
  try {
    const read = await readRegistered(personDb, ids, null);
    if (!read) return conferenceUnavailable("painel");
    // imóvel pedido que não voltou: confere com os encontrados e deixa o registro técnico
    // quem pede conferência completa não aceita a parcial
    if (ids.some((id) => !read.ids.includes(id))) {
      conferenceUnavailable("painel");
      if (opts?.complete) return null;
    }
    const matcher = createRegisteredValueMatcher(read.valuesOf(read.ids), read.facts);
    return (text) => scrubRegistered(matcher, [text]).texts[0]!;
  } catch {
    return conferenceUnavailable("painel");
  }
}

/**
 * M7.5.82 · confere textos com os valores cadastrados de UMA unidade da conta do turno (anúncio de uma opção oferecida). Só a
 * conferência sai daqui, nunca o valor. Unidade não encontrada na conta ou leitura com falha ⇒ `null`, e quem chama não usa o texto.
 */
export async function fetchUnitCleaner(db: GuestAiDb, propertyId: string, tenantId: string): Promise<TextCleaner | null> {
  try {
    const read = await readRegistered(db, [propertyId], tenantId);
    if (!read || !read.ids.includes(propertyId)) return null;
    const matcher = createRegisteredValueMatcher(read.valuesOf(read.ids), read.facts);
    return (text) => scrubRegistered(matcher, [text]).texts[0]!;
  } catch {
    /* silent — nada do que foi lido sai daqui */
    return null;
  }
}

/** Limpa os campos de texto livre das linhas, sem tocar no resto: a conferência com o cadastro e, sempre, o filtro de segredo. */
export function cleanTextFields<T extends object>(rows: readonly T[], fields: ReadonlyArray<keyof T>, clean: TextCleaner | null): T[] {
  const safe = (t: string) => SECRET_SCRUBBER.apply(clean ? clean(t) : t);
  return rows.map((r) => {
    const out = { ...r };
    for (const f of fields) if (typeof r[f] === "string") out[f] = safe(r[f] as string) as T[keyof T];
    return out;
  });
}
