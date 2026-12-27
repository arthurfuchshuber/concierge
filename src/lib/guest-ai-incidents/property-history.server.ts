/**
 * M7.5.83 (27/12/2026) — o que já aconteceu NESTE imóvel com outras estadias, para a IA julgar se um problema se repete.
 *
 * Uso interno (`ctx:operacao_interna`): nunca é fundamento do que se diz ao hóspede. O código não decide o que é "a mesma
 * causa"; entrega fatos com o limite do registro. O resumo é texto livre sobre OUTRA pessoa: só vai quando os dados da
 * reserva dela foram lidos e nenhum aparece nele. Na dúvida vão só o assunto, a data e a situação.
 */
import type { GuestAiDb } from "@/lib/guest-ai/data/client.server";
import { hasProtectedData } from "@/lib/guest-ai/learning/learning";

/** Publicação da M7.5.74: antes dela, o que a própria IA resolvia também virava ocorrência (11 de 17 lidas). */
export const HISTORY_SINCE = "2026-12-27T00:30:32Z";
export const HISTORY_DAYS = 60;
export const HISTORY_MAX_ITEMS = 5;
const READ_LIMIT = 30;
const SUMMARY_MAX = 200;

/** Só o registro prova: encerrada pela equipe não diz COMO se resolveu (houve baixa em lote). */
export type PriorIncidentOutcome = "aberta" | "encerrada_pela_conversa" | "encerrada_sem_registro_da_solucao";
export interface PriorIncident {
  /** Dia em que abriu (YYYY-MM-DD). */
  on: string;
  category: string | null;
  outcome: PriorIncidentOutcome;
  /** `null` = não foi possível garantir que não há dado de terceiro. */
  summary: string | null;
}
/** Falha de leitura não é histórico vazio. */
export type PriorIncidents = { status: "available"; items: PriorIncident[] } | { status: "unavailable" };

interface StayIdentity {
  names: string[];
  emails: string[];
  phones: string[];
}

const EMAIL = /[^\s@]+@[^\s@]+\.[^\s@]+/;
const strings = (v: unknown): string[] => (Array.isArray(v) ? v : [v]).filter((x): x is string => typeof x === "string" && x.trim().length > 0).map((x) => x.trim());
const fold = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const wordsOf = (s: string) => fold(s).split(/[^\p{L}\p{N}]+/u).filter(Boolean);
/** Ligação de nome ("Maria da Silva"): no meio não identifica ninguém. No começo ou no fim conta como nome. */
const NAME_PARTICLES: ReadonlySet<string> = new Set(["de", "da", "do", "das", "dos", "e"]);
const digits = (s: string) => s.replace(/\D/g, "");

/** O resumo pode ser mostrado? Só com a identidade daquela estadia conhecida e ausente do texto, em qualquer caixa ou alfabeto. */
export function summaryIsClear(summary: string, who: StayIdentity | null): boolean {
  if (!who || who.names.length === 0) return false;
  if (EMAIL.test(summary) || hasProtectedData(summary, who.names)) return false;
  const text = fold(summary);
  const words = new Set(wordsOf(summary));
  for (const name of who.names) {
    const parts = wordsOf(name);
    if (parts.length === 0) return false;
    for (const [i, part] of parts.entries()) {
      if (NAME_PARTICLES.has(part) && i > 0 && i < parts.length - 1) continue;
      // fora do alfabeto latino não há espaço entre palavras: procura o trecho inteiro
      if (!/^[a-z0-9]+$/.test(part) ? text.includes(part) : words.has(part)) return false;
    }
  }
  if (who.emails.some((e) => text.includes(fold(e)))) return false;
  const nums = digits(summary);
  return !who.phones.some((p) => digits(p).length >= 8 && nums.includes(digits(p).slice(-8)));
}

const outcomeOf = (r: Record<string, unknown>): PriorIncidentOutcome =>
  r["status"] !== "resolved" ? "aberta" : r["resolved_by"] === "ai" ? "encerrada_pela_conversa" : "encerrada_sem_registro_da_solucao";

export async function loadPriorIncidents(
  db: GuestAiDb,
  self: { propertyId: string; tenantId: string; conversationId: string; reservationId: string | null },
  nowMs: number,
): Promise<PriorIncidents> {
  let rows: Array<Record<string, unknown>>;
  try {
    const since = new Date(Math.max(Date.parse(HISTORY_SINCE), nowMs - HISTORY_DAYS * 86_400_000)).toISOString();
    const { data, error } = await db
      .from("guest_ai_incidents")
      .select("category, summary, status, resolved_by, opened_at, conversation_id, reservation_id")
      .eq("property_id", self.propertyId)
      .eq("tenant_id", self.tenantId)
      .gte("opened_at", since)
      .order("opened_at", { ascending: false })
      .limit(READ_LIMIT);
    if (error || !Array.isArray(data)) return { status: "unavailable" };
    rows = (data as Array<Record<string, unknown>>)
      .filter((r) => r["conversation_id"] !== self.conversationId && (!self.reservationId || r["reservation_id"] !== self.reservationId))
      .slice(0, HISTORY_MAX_ITEMS);
  } catch {
    return { status: "unavailable" };
  }
  if (rows.length === 0) return { status: "available", items: [] };
  const who = await identitiesOf(db, self.propertyId, rows);
  return {
    status: "available",
    items: rows.map((r) => {
      const summary = typeof r["summary"] === "string" ? r["summary"].replace(/\s+/g, " ").trim() : "";
      const id = who.get(String(r["reservation_id"] ?? "")) ?? null;
      return {
        on: String(r["opened_at"] ?? "").slice(0, 10),
        category: typeof r["category"] === "string" && r["category"].trim() ? r["category"].trim().slice(0, 40) : null,
        outcome: outcomeOf(r),
        // confere o texto inteiro antes de cortar: o corte não pode esconder metade de um telefone
        summary: summary && summaryIsClear(summary, id) ? summary.slice(0, SUMMARY_MAX) : null,
      };
    }),
  };
}

/** Nome e contato de cada reserva citada, do MESMO imóvel. Leitura que falha ⇒ ninguém confirmado (sem resumo). */
async function identitiesOf(db: GuestAiDb, propertyId: string, rows: ReadonlyArray<Record<string, unknown>>): Promise<Map<string, StayIdentity>> {
  const out = new Map<string, StayIdentity>();
  const ids = [...new Set(rows.map((r) => r["reservation_id"]).filter((x): x is string => typeof x === "string"))];
  if (ids.length === 0) return out;
  try {
    const [stays, chats] = await Promise.all([
      db.from("property_reservations").select("id, guest_contacts").eq("property_id", propertyId).in("id", ids),
      db.from("property_chat_conversations").select("reservation_id, guest_name").eq("property_id", propertyId).in("reservation_id", ids),
    ]);
    if (stays.error || chats.error || !Array.isArray(stays.data) || !Array.isArray(chats.data)) return out;
    for (const s of stays.data as Array<Record<string, unknown>>) {
      const c = (s["guest_contacts"] ?? {}) as Record<string, unknown>;
      const chatNames = (chats.data as Array<Record<string, unknown>>).filter((x) => x["reservation_id"] === s["id"]).flatMap((x) => strings(x["guest_name"]));
      out.set(String(s["id"]), { names: [...strings(c["names"]), ...chatNames], emails: strings(c["emails"]), phones: strings(c["phones"]) });
    }
  } catch {
    out.clear();
  }
  return out;
}
