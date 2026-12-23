/**
 * COFRE BRUTO DAS INTEGRAÇÕES (Fase 59, 22/12/2026, regra do titular: "100% dos dados de ação e de informação devem ser
 * mapeados em cada integração").
 *
 * Toda resposta e todo aviso de fornecedor é guardado inteiro em `integration_raw_records`, por conta. Campo novo do
 * fornecedor entra sozinho: nada aqui conhece a lista de campos. O catálogo de campos (`_schema`) é mantido junto, com a
 * data em que cada campo apareceu e a última em que foi visto, para saber o que entrou e o que saiu.
 *
 * O que NÃO entra: segredo (chave, token, senha, certificado). O titular lê esta tabela pela sessão dele.
 * Melhor esforço: falha aqui nunca derruba a ação; vira aviso no log, sem conteúdo.
 */
import { createHash } from "node:crypto";

export type IntegrationProvider = "clicksign" | "asaas" | "focus_nfe" | "gcal" | "channex" | "btg" | (string & {});
export type RawRecordInput = { entityType: string; remoteId: string; payload: unknown };

const SCHEMA = "_schema";
const SECRET_KEY = /^(access_?token|refresh_?token|id_?token|auth_?token|api_?key|apikey|secret|secret_hmac|senha|password|authorization|client_secret|certificado|arquivo_certificado_base64|token_(producao|homologacao))$/i;
const UNSAFE = new Set(["__proto__", "constructor", "prototype"]);
const DAY = 86_400_000;

/** Cópia sem segredos e sem o caractere nulo, que o banco não aceita. Todo o resto fica como veio. */
export function cleanPayload(value: unknown): unknown {
  if (typeof value === "string") return value.includes("\u0000") ? value.replaceAll("\u0000", "") : value;
  if (Array.isArray(value)) return value.map(cleanPayload);
  if (!value || typeof value !== "object") return value;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value)) {
    if (UNSAFE.has(k)) continue;
    out[k] = SECRET_KEY.test(k) && v != null ? "[oculto]" : cleanPayload(v);
  }
  return out;
}

/** Caminho → tipo de cada campo ("payment.value": "number"); itens de lista viram "[]". */
export function fieldPaths(value: unknown, path = "", out: Record<string, string> = {}): Record<string, string> {
  if (Array.isArray(value)) {
    for (const v of value) fieldPaths(v, `${path}[]`, out);
    if (!value.length && path) out[path] ??= "array";
  } else if (value && typeof value === "object") {
    for (const [k, v] of Object.entries(value)) fieldPaths(v, path ? `${path}.${k}` : k, out);
  } else if (path && (value !== null || !out[path])) {
    if (!out[path] || out[path] === "null") out[path] = value === null ? "null" : typeof value;
  }
  return out;
}

export type FieldCatalog = Record<string, { type: string; first_seen_at: string; last_seen_at: string }>;

/** Junta os campos vistos agora ao catálogo. `changed` só quando há campo novo ou um dia sem atualizar. */
export function mergeCatalog(previous: FieldCatalog, seen: Record<string, string>, now: Date): { fields: FieldCatalog; added: string[]; changed: boolean } {
  const at = now.toISOString();
  const fields: FieldCatalog = { ...previous };
  const added: string[] = [];
  let changed = false;
  for (const [path, type] of Object.entries(seen)) {
    const known = fields[path];
    if (!known) {
      fields[path] = { type, first_seen_at: at, last_seen_at: at };
      added.push(path);
      changed = true;
    } else if (now.getTime() - Date.parse(known.last_seen_at) > DAY || (known.type === "null" && type !== "null")) {
      fields[path] = { ...known, type: type === "null" ? known.type : type, last_seen_at: at };
      changed = true;
    }
  }
  return { fields, added, changed };
}

export async function saveIntegrationRawRecords(ownerId: string, provider: IntegrationProvider, records: RawRecordInput[]): Promise<boolean> {
  try {
    const now = new Date();
    const rows = new Map<string, { entity_type: string; remote_id: string; payload: unknown; hash: string }>();
    const seen = new Map<string, Record<string, string>>();
    for (const r of records) {
      if (!r.remoteId || !r.entityType || r.entityType === SCHEMA) continue;
      const clean = cleanPayload(r.payload);
      const payload = clean && typeof clean === "object" ? clean : { value: clean ?? null };
      rows.set(`${r.entityType}\n${r.remoteId.slice(0, 300)}`, {
        entity_type: r.entityType,
        remote_id: r.remoteId.slice(0, 300),
        payload,
        hash: createHash("sha256").update(JSON.stringify(payload)).digest("hex"),
      });
      seen.set(r.entityType, fieldPaths(payload, "", seen.get(r.entityType) ?? {}));
    }
    if (!rows.size) return true;
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    const base = { account_owner_id: ownerId, provider, last_seen_at: now.toISOString() };
    const list = [...rows.values()];
    const chunks = Array.from({ length: Math.ceil(list.length / 100) }, (_, i) => list.slice(i * 100, i * 100 + 100));
    // Só grava o que mudou (ou um dia sem atualizar a data): reler uma agenda inteira não regrava milhares de linhas.
    const saveChunk = async (chunk: typeof list) => {
      const { data: prior } = await db
        .from("integration_raw_records")
        .select("entity_type, remote_id, hash, last_seen_at")
        .eq("account_owner_id", ownerId)
        .eq("provider", provider)
        .in("entity_type", [...new Set(chunk.map((r) => r.entity_type))])
        .in("remote_id", chunk.map((r) => r.remote_id));
      const fresh = new Set(
        (prior ?? []).filter((p) => now.getTime() - Date.parse(p.last_seen_at ?? "") < DAY).map((p) => `${p.entity_type}\n${p.remote_id}\n${p.hash}`),
      );
      const changed = chunk.filter((r) => !fresh.has(`${r.entity_type}\n${r.remote_id}\n${r.hash}`));
      if (!changed.length) return;
      const { error } = await db
        .from("integration_raw_records")
        .upsert(changed.map((r) => ({ ...base, ...r })) as never, { onConflict: "account_owner_id,provider,entity_type,remote_id" });
      if (error) throw new Error(error.code ?? "db");
    };
    for (let i = 0; i < chunks.length; i += 4) await Promise.all(chunks.slice(i, i + 4).map(saveChunk));
    const { data: known } = await db
      .from("integration_raw_records")
      .select("remote_id, payload")
      .eq("account_owner_id", ownerId)
      .eq("provider", provider)
      .eq("entity_type", SCHEMA)
      .in("remote_id", [...seen.keys()]);
    const updates = [...seen].flatMap(([entity, paths]) => {
      const prev = ((known ?? []).find((k) => k.remote_id === entity)?.payload as { fields?: FieldCatalog } | undefined)?.fields ?? {};
      const m = mergeCatalog(prev, paths, now);
      return m.changed ? [{ ...base, entity_type: SCHEMA, remote_id: entity, payload: { fields: m.fields } }] : [];
    });
    if (updates.length) await db.from("integration_raw_records").upsert(updates as never, { onConflict: "account_owner_id,provider,entity_type,remote_id" });
    return true;
  } catch (e) {
    console.error("[integration-raw] registro não guardado", { provider, erro: e instanceof Error ? e.message.slice(0, 80) : "erro" });
    return false;
  }
}

/** Guarda UM registro. Mesmo fornecedor, tipo e id: atualiza o conteúdo e mantém a data da primeira vez. */
export function saveIntegrationRawRecord(ownerId: string, provider: IntegrationProvider, entityType: string, remoteId: string, payload: unknown): Promise<boolean> {
  return saveIntegrationRawRecords(ownerId, provider, [{ entityType, remoteId, payload }]);
}

/** Cofre já amarrado a um fornecedor, para entregar a uma leitura que não deve conhecer a gravação. */
export const rawKeeper = (provider: IntegrationProvider) => (ownerId: string, records: RawRecordInput[]) => saveIntegrationRawRecords(ownerId, provider, records);
