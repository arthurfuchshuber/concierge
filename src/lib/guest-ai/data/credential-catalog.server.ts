/**
 * UX-8 v2 — leitor do CATÁLOGO de credenciais (só existência e rótulos, NUNCA valores).
 *
 * Cada tipo fixo é uma consulta própria que seleciona apenas `id` com filtro de existência no banco; os extras
 * (Dossiê, prefixo `custom:cred:`) selecionam só `field_key` e `custom_label` das linhas com valor preenchido.
 * Falha em qualquer leitura = catálogo `unavailable` (a IA não vê nada e nada é entregue). Nunca lança.
 */
import type { ValidatedTurn } from "@/lib/guest-ai/types";
import { assertIssued } from "@/lib/guest-ai/trust";
import { CATALOG_EXTRAS_MAX, extraIdFor, sanitizeCatalogLabel, unavailableCatalog, type CredentialCatalog } from "@/lib/guest-ai/credential-catalog";
import { getGuestAiDb, type GuestAiDb } from "./client.server";
import { CREDENTIAL_ENTRY_PREFIX } from "./projections";
import { readCredentialKindsPresence } from "./credentials.server";

export async function fetchCredentialCatalog(turn: ValidatedTurn, deps?: { db?: GuestAiDb }): Promise<CredentialCatalog> {
  assertIssued("turn", turn, "data_requires_validated_turn");
  try {
    const db = deps?.db ?? (await getGuestAiDb());
    const [kinds, extrasRes] = await Promise.all([
      readCredentialKindsPresence(db, turn.propertyId),
      db
        .from("property_playbook_entries")
        .select("field_key, custom_label")
        .eq("property_id", turn.propertyId)
        .like("field_key", `${CREDENTIAL_ENTRY_PREFIX}%`)
        .not("value", "is", null)
        .neq("value", ""),
    ]);
    if (!kinds) return unavailableCatalog();
    if (extrasRes.error || !Array.isArray(extrasRes.data)) return unavailableCatalog();
    const seen = new Set<string>();
    const extras: Array<{ id: string; label: string }> = [];
    for (const r of extrasRes.data as Array<Record<string, unknown>>) {
      const raw = typeof r["custom_label"] === "string" ? r["custom_label"] : "";
      const key = typeof r["field_key"] === "string" && r["field_key"] ? r["field_key"] : "";
      const label = sanitizeCatalogLabel(raw);
      if (!label || !key) continue;
      const id = extraIdFor(key);
      // colisão ou registro repetido: nunca escolher em silêncio ⇒ catálogo indisponível (falha fechada)
      if (seen.has(id)) return unavailableCatalog();
      seen.add(id);
      extras.push({ id, label });
    }
    return {
      status: "ok",
      kinds,
      extras: extras.slice(0, CATALOG_EXTRAS_MAX),
    };
  } catch {
    return unavailableCatalog();
  }
}
