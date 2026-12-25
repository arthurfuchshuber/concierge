/**
 * DOSSIÊ DINÂMICO (02/12/2026, decisão do titular; GOVERNANCE.md Pilar 8) — servidor.
 *
 * - `loadDossierCatalog`: catálogo gravável do imóvel (campos editáveis do Playbook + linhas personalizadas).
 * - `applyDossierUpdates`: grava, pelo cliente de serviço (nunca barrado por RLS nem por falta de sessão em segundo
 *   plano), o que a equipe informou: coluna de `properties` ou linha de `property_playbook_entries`, preenchendo,
 *   substituindo ou (texto longo) acrescentando; dado sem campo vira linha nova com chave semântica
 *   (`custom:<chave>`, segredo `custom:cred:<chave>`). Cada mudança deixa `cadastral_dossier_promoted` em
 *   `audit_logs` e `ai_system_events` (imóvel, campo, rótulo, etiqueta, operação, antigo e novo, autor, conversa,
 *   mensagem, canal) e uma nota interna na conversa. Segredo nunca aparece em log, evento nem nota: `[protegido]`.
 * - `retireLivingDuplicates`: reparo retroativo SEMÂNTICO (o extrator aponta as entradas do Documento Vivo que só
 *   repetem dado cadastral): promove o valor se o campo estiver vazio e revoga a entrada. Idempotente.
 *
 * Nunca lança: falha vira código no resultado.
 */
import { isProtectedDossierRow } from "@/lib/audit-fn-labels.server";
import { writeAuditLog } from "@/lib/audit-log.server";
import { logSystemEvent } from "@/lib/audit/events.server";
import { ACCESS_EXISTENCE_COLUMNS } from "@/lib/guest-ai/data/projections";
import type { PlaybookEntry } from "@/lib/playbook-build";
import { auditValue, buildDossierCatalog, customKeyFor, sameLabel, type DossierSlot } from "./dossier-catalog";
import type { Admin } from "./silent.server";
import type { NewDossierField, SlotUpdate } from "./team-learning";

export const DOSSIER_EVENT = "cadastral_dossier_promoted";
export const DOSSIER_REPAIR_NOTE = "Dado cadastral: pertence ao Dossiê";

export async function loadDossierCatalog(admin: Admin, propertyId: string): Promise<DossierSlot[]> {
  try {
    const { data } = await admin
      .from("property_playbook_entries")
      .select("id, field_key, value, note, custom_label, custom_audience, section_num")
      .eq("property_id", propertyId)
      .like("field_key", "custom:%");
    return buildDossierCatalog((data ?? []) as PlaybookEntry[]);
  } catch {
    return buildDossierCatalog([]);
  }
}

export interface DossierChange {
  id: string;
  label: string;
  kind: "inserted" | "replaced" | "appended" | "created";
}

export interface DossierApplyResult {
  changes: DossierChange[];
  unchanged: number;
  skipped: number;
  /** O imóvel não tinha credencial de acesso e passou a ter: a IA passa a orientar entrada autônoma. */
  becameAutonomous: boolean;
  error: string | null;
}

export interface DossierApplyInput {
  propertyId: string;
  conversationId: string | null;
  messageId: string | null;
  userId: string;
  updates: readonly SlotUpdate[];
  newFields?: readonly NewDossierField[];
  /** Catálogo do imóvel (para casar linha nova com linha personalizada de mesmo rótulo). */
  catalog?: readonly DossierSlot[];
  origin?: "team_message" | "living_document_repair";
  channel?: string | null;
  /** Nota interna na conversa avisando a equipe (padrão: sim quando há conversa). */
  notify?: boolean;
  /** Reparo: só preenche campo vazio, nunca substitui. */
  onlyEmpty?: boolean;
}

const text = (v: unknown): string | null => (v == null || v === "" ? null : String(v));
const present = (v: unknown) => text(v) != null && String(v).trim() !== "";

export async function applyDossierUpdates(admin: Admin, input: DossierApplyInput): Promise<DossierApplyResult> {
  const res: DossierApplyResult = { changes: [], unchanged: 0, skipped: 0, becameAutonomous: false, error: null };
  // linha nova com o mesmo rótulo de uma linha personalizada existente = atualização daquela linha
  const updates: SlotUpdate[] = [...input.updates];
  const creations: Array<NewDossierField & { key: string }> = [];
  for (const n of input.newFields ?? []) {
    const existing = (input.catalog ?? []).find((s) => s.id.startsWith("custom:") && sameLabel(s.label, n.label) && s.secret === n.secret);
    if (existing) updates.push({ slot: existing, value: n.value, op: "replace" });
    else creations.push({ ...n, key: customKeyFor(n.label, n.secret) });
  }
  if (updates.length === 0 && creations.length === 0) return res;
  try {
    const columns = updates.flatMap((u) => (u.slot.target.table === "properties" ? [u.slot.target.column] : []));
    const { data: prop, error } = await admin
      .from("properties")
      .select(["id", "owner_id", ...new Set<string>([...ACCESS_EXISTENCE_COLUMNS, ...columns])].join(", "))
      .eq("id", input.propertyId)
      .maybeSingle();
    if (error || !prop) return { ...res, error: "property_not_found" };
    const row = prop as Record<string, unknown>;
    const entryKeys = [...updates.flatMap((u) => (u.slot.target.table === "entries" ? [u.slot.target.fieldKey] : [])), ...creations.map((c) => c.key)];
    const current = new Map<string, Record<string, unknown>>();
    if (entryKeys.length) {
      const { data: rows } = await admin.from("property_playbook_entries").select("field_key, value").eq("property_id", input.propertyId).in("field_key", entryKeys);
      for (const r of (rows ?? []) as Array<Record<string, unknown>>) current.set(String(r["field_key"]), r);
    }
    const hadAccess = ACCESS_EXISTENCE_COLUMNS.some((c) => present(row[c]));

    type Audit = { id: string; label: string; audience: string; secret: boolean; old: unknown; neu: unknown; kind: DossierChange["kind"] };
    const audits: Audit[] = [];
    const patch: Record<string, unknown> = {};
    const entryWrites: Array<Record<string, unknown>> = [];
    for (const u of updates) {
      const target = u.slot.target;
      const cur = target.table === "properties" ? row[target.column] : current.get(target.fieldKey)?.["value"];
      const curText = present(cur) ? text(cur) : null;
      let next: unknown = u.value;
      if (u.op === "append" && curText) {
        if (curText.toLowerCase().includes(String(u.value).toLowerCase())) {
          res.unchanged += 1;
          continue;
        }
        next = `${curText}\n${u.value}`;
      }
      if (curText === text(next)) {
        res.unchanged += 1;
        continue;
      }
      if (input.onlyEmpty && curText != null) {
        res.skipped += 1;
        continue;
      }
      if (target.table === "properties") patch[target.column] = next;
      else entryWrites.push({ property_id: input.propertyId, field_key: target.fieldKey, value: next, created_by: input.userId });
      audits.push({
        id: u.slot.id,
        label: u.slot.label,
        audience: u.slot.audience,
        secret: u.slot.secret,
        old: curText,
        neu: next,
        kind: curText == null ? "inserted" : u.op === "append" ? "appended" : "replaced",
      });
    }
    for (const c of creations) {
      const curText = text(current.get(c.key)?.["value"]);
      if (curText === c.value) {
        res.unchanged += 1;
        continue;
      }
      entryWrites.push({
        property_id: input.propertyId,
        field_key: c.key,
        value: c.value,
        custom_label: c.label,
        custom_audience: c.audience,
        section_num: c.section,
        created_by: input.userId,
      });
      audits.push({ id: c.key, label: c.label, audience: c.audience, secret: c.secret, old: curText, neu: c.value, kind: curText == null ? "created" : "replaced" });
    }
    if (audits.length === 0) return res;
    {
      // M7.1-CREDS-02: máscara nunca vira credencial pelo Dossiê (coluna do imóvel nem entrada de credencial).
      const { assertCredentialsWritable, assertCredentialEntryWritable } = await import("@/lib/credential-write-guard");
      try {
        assertCredentialsWritable(patch as Record<string, unknown>);
        for (const w of entryWrites) assertCredentialEntryWritable(String(w.field_key).startsWith("custom:cred:"), w.value);
      } catch {
        return { ...res, error: "credential_mask_rejected" };
      }
    }
    if (Object.keys(patch).length) {
      const { error: upErr } = await admin.from("properties").update(patch).eq("id", input.propertyId);
      if (upErr) return { ...res, error: "update_failed" };
    }
    for (const w of entryWrites) {
      const { error: eErr } = await admin.from("property_playbook_entries").upsert(w, { onConflict: "property_id,field_key" });
      if (eErr) return { ...res, error: "entry_write_failed" };
    }
    res.changes = audits.map((a) => ({ id: a.id, label: a.label, kind: a.kind }));
    res.becameAutonomous = !hadAccess && Object.keys(patch).some((c) => (ACCESS_EXISTENCE_COLUMNS as readonly string[]).includes(c));

    const origin = input.origin ?? "team_message";
    for (const a of audits) {
      // M5.3: instrução de acesso não é `secret` no catálogo (a equipe e a IA a leem), mas a trilha não a guarda.
      const hidden = a.secret || isProtectedDossierRow(a.id);
      const metadata = {
        property_id: input.propertyId,
        campo: a.id,
        rotulo: a.label,
        etiqueta: a.audience,
        segredo: a.secret,
        operacao: a.kind,
        old_value: auditValue(hidden, a.old),
        new_value: auditValue(hidden, a.neu),
        user_id: input.userId,
        conversation_id: input.conversationId,
        message_id: input.messageId,
        canal: input.channel ?? null,
        origem: origin,
      };
      // Gravador central (M5.2): confere a recusa do banco e nunca derruba a gravação.
      await writeAuditLog(
        "dossie",
        { action: DOSSIER_EVENT, table_name: "property", record_id: input.propertyId, user_id: input.userId, metadata },
        admin as never,
      );
      await logSystemEvent(admin as never, {
        tenantId: (row["owner_id"] as string | null) ?? null,
        userId: input.userId,
        actorType: origin === "team_message" ? "USER" : "AI_AGENT",
        actorId: input.userId,
        eventType: DOSSIER_EVENT,
        eventCategory: "LEARNING",
        entityType: "property",
        entityId: input.propertyId,
        action: a.kind,
        description: `${a.label}: ${a.kind === "created" ? "nova linha" : a.kind === "inserted" ? "preenchido" : a.kind === "appended" ? "complementado" : "atualizado"} no Dossiê`,
        source: "guest-ai-learning",
        channel: input.channel ?? null,
        metadata,
        conversationId: input.conversationId,
        propertyId: input.propertyId,
      });
    }

    if ((input.notify ?? true) && input.conversationId) {
      const labels = audits.map((a) => a.label).join(", ");
      const access = res.becameAutonomous ? " O imóvel passa a ter entrada autônoma: o código é liberado ao hóspede pela janela de 24 h." : "";
      try {
        await admin.from("property_chat_messages").insert({
          conversation_id: input.conversationId,
          role: "assistant",
          content: `🗂️ Dossiê do imóvel atualizado pela mensagem da equipe: ${labels}.${access}`,
          sender_type: "human",
          sender_user_id: input.userId,
          is_internal_note: true,
        });
      } catch {
        /* o aviso nunca derruba a gravação */
      }
    }
    return res;
  } catch {
    return { ...res, error: "internal_error" };
  }
}

export interface LivingRepairResult {
  revoked: number;
  promoted: number;
  error: string | null;
}

/**
 * Reparo retroativo SEMÂNTICO (idempotente): entradas que o extrator apontou como duplicata cadastral saem do
 * Documento Vivo (revogadas, com evento no histórico); o valor afirmado é promovido só se o campo estiver vazio.
 * Entrada já revogada não muda (a decisão só parte de `approved`).
 */
export async function retireLivingDuplicates(
  admin: Admin,
  input: { propertyId: string; userId: string; duplicates: ReadonlyArray<{ entryId: string; update: SlotUpdate | null }>; now?: Date },
): Promise<LivingRepairResult> {
  const out: LivingRepairResult = { revoked: 0, promoted: 0, error: null };
  if (input.duplicates.length === 0) return out;
  try {
    const promote = input.duplicates.flatMap((d) => (d.update ? [d.update] : []));
    if (promote.length) {
      const r = await applyDossierUpdates(admin, {
        propertyId: input.propertyId,
        conversationId: null,
        messageId: null,
        userId: input.userId,
        updates: promote,
        origin: "living_document_repair",
        notify: false,
        onlyEmpty: true,
      });
      out.promoted = r.changes.length;
    }
    const { decideAs } = await import("./silent.server");
    const now = input.now ?? new Date();
    for (const d of input.duplicates) if (await decideAs(admin, d.entryId, "approved", "revoked", input.userId, DOSSIER_REPAIR_NOTE, now)) out.revoked += 1;
    return out;
  } catch {
    return { ...out, error: "internal_error" };
  }
}
