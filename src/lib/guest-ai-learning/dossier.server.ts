/**
 * DOSSIÊ SOBERANO (02/12/2026, decisão do titular; GOVERNANCE.md Pilar 1.4 e Pilar 8) — servidor.
 *
 * - `applyDossierUpdates`: grava em `properties`, pelo cliente de serviço (nunca barrado por RLS nem por falta de
 *   sessão em segundo plano), o valor que a equipe informou: campo vazio ⇒ preenche; campo com outro valor ⇒
 *   substitui (o mais recente da equipe vale). Cada troca deixa rastro em `audit_logs` e `ai_system_events`
 *   (`cadastral_dossier_promoted`: imóvel, campo, etiqueta, valor antigo e novo, autor, conversa, mensagem) e uma
 *   nota interna na conversa avisando a equipe. Segredo (senha, código) NUNCA aparece em log, evento nem nota:
 *   fica `[protegido]` (Pilar 1.6); o valor existe só no cadastro.
 * - `repairLivingDocument`: reparo retroativo idempotente do imóvel. Entrada aprovada do Documento Vivo que afirma
 *   um valor cadastral é revogada; se o campo do Dossiê estiver vazio e a frase trouxer o valor (horário oficial,
 *   nome da rede), ele é promovido antes. Roda a cada mensagem da equipe do imóvel; sem duplicata, só lê.
 *
 * Nunca lança: falha vira código no resultado.
 */
import { DOSSIER_FIELDS, auditValue, type DossierField } from "./dossier-fields";
import { dossierValueFromStatement, statesDossierValue } from "@/lib/guest-ai/learning/dossier-overlap";
import { logSystemEvent } from "@/lib/audit/events.server";
import type { Admin } from "./silent.server";
import type { DossierUpdate } from "./team-learning";

export const DOSSIER_EVENT = "cadastral_dossier_promoted";
export const DOSSIER_REPAIR_NOTE = "Dado cadastral: pertence ao Dossiê";
const ACCESS_COLUMNS = ["lock_code", "gate_code", "pin_code", "lock_instructions", "gate_instructions"] as const;

export interface DossierChange {
  field: DossierField;
  kind: "inserted" | "replaced";
}

export interface DossierApplyResult {
  changes: DossierChange[];
  unchanged: number;
  skipped: number;
  /** O imóvel não tinha credencial de acesso e passou a ter: a IA passa a orientar entrada autônoma. */
  becameAutonomous: boolean;
  error: string | null;
}

const present = (v: unknown) => (Array.isArray(v) ? v.length > 0 : typeof v === "string" ? v.trim() !== "" : v != null);
const asText = (field: DossierField, v: unknown): string | null =>
  field === "parking_spots" ? (Array.isArray(v) && v.length ? v.map(String).join(", ") : null) : present(v) ? String(v) : null;

export interface DossierApplyInput {
  propertyId: string;
  conversationId: string | null;
  messageId: string | null;
  userId: string;
  updates: readonly DossierUpdate[];
  /** Origem do valor: mensagem da equipe (padrão) ou reparo do Documento Vivo. */
  origin?: "team_message" | "living_document_repair";
  /** Nota interna na conversa avisando a equipe (padrão: sim quando há conversa). */
  notify?: boolean;
  /** Reparo: só preenche campo vazio, nunca substitui. */
  onlyEmpty?: boolean;
}

export async function applyDossierUpdates(admin: Admin, input: DossierApplyInput): Promise<DossierApplyResult> {
  const res: DossierApplyResult = { changes: [], unchanged: 0, skipped: 0, becameAutonomous: false, error: null };
  if (input.updates.length === 0) return res;
  try {
    const cols = [...new Set<string>(["id", "owner_id", ...ACCESS_COLUMNS, ...input.updates.map((u) => u.field)])];
    const { data: prop, error } = await admin.from("properties").select(cols.join(", ")).eq("id", input.propertyId).maybeSingle();
    if (error || !prop) return { ...res, error: "property_not_found" };
    const row = prop as Record<string, unknown>;
    const hadAccess = ACCESS_COLUMNS.some((c) => present(row[c]));
    const patch: Record<string, unknown> = {};
    const audits: Array<{ field: DossierField; old: string | null; neu: string; kind: DossierChange["kind"] }> = [];
    for (const u of input.updates) {
      const cur = row[u.field];
      const curText = asText(u.field, cur);
      if (u.field === "parking_spots") {
        const list = Array.isArray(cur) ? cur.map(String) : [];
        if (list.includes(u.value)) {
          res.unchanged += 1;
          continue;
        }
        // vaga: lista com várias vagas não é substituída por uma só (perderia as demais)
        if (list.length > 1 || (input.onlyEmpty && list.length > 0)) {
          res.skipped += 1;
          continue;
        }
        patch[u.field] = [u.value];
      } else {
        if (curText === u.value) {
          res.unchanged += 1;
          continue;
        }
        if (input.onlyEmpty && curText != null) {
          res.skipped += 1;
          continue;
        }
        patch[u.field] = u.value;
      }
      audits.push({ field: u.field, old: curText, neu: u.value, kind: curText == null ? "inserted" : "replaced" });
    }
    if (audits.length === 0) return res;
    const { error: upErr } = await admin.from("properties").update(patch).eq("id", input.propertyId);
    if (upErr) return { ...res, error: "update_failed" };
    res.changes = audits.map((a) => ({ field: a.field, kind: a.kind }));
    res.becameAutonomous = !hadAccess && audits.some((a) => DOSSIER_FIELDS[a.field].access);

    const origin = input.origin ?? "team_message";
    for (const a of audits) {
      const metadata = {
        property_id: input.propertyId,
        campo: a.field,
        etiqueta: DOSSIER_FIELDS[a.field].audience,
        operacao: a.kind,
        old_value: auditValue(a.field, a.old),
        new_value: auditValue(a.field, a.neu),
        user_id: input.userId,
        conversation_id: input.conversationId,
        message_id: input.messageId,
        origem: origin,
      };
      try {
        await admin.from("audit_logs").insert({ action: DOSSIER_EVENT, entity_type: "property", entity_id: input.propertyId, user_id: input.userId, metadata });
      } catch {
        /* auditoria nunca derruba a gravação */
      }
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
        description: `${DOSSIER_FIELDS[a.field].label} ${a.kind === "inserted" ? "preenchido" : "atualizado"} no Dossiê`,
        source: "guest-ai-learning",
        metadata,
        conversationId: input.conversationId,
        propertyId: input.propertyId,
      });
    }

    if ((input.notify ?? true) && input.conversationId) {
      const labels = audits.map((a) => DOSSIER_FIELDS[a.field].label).join(", ");
      const access = res.becameAutonomous ? " O imóvel passa a ter entrada autônoma: o código é liberado ao hóspede pela janela de 24 h." : "";
      try {
        await admin.from("property_chat_messages").insert({
          conversation_id: input.conversationId,
          role: "assistant",
          content: `🗂️ Cadastro do imóvel atualizado pela mensagem da equipe: ${labels}.${access}`,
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
 * Reparo retroativo (idempotente) do Documento Vivo de um imóvel: entrada aprovada que afirma valor cadastral sai
 * (revogada, com evento no histórico); valor que o Dossiê ainda não tem é promovido antes. Segunda execução: nada.
 */
export async function repairLivingDocument(
  admin: Admin,
  input: { propertyId: string; userId: string; now?: Date },
): Promise<LivingRepairResult> {
  const out: LivingRepairResult = { revoked: 0, promoted: 0, error: null };
  try {
    const { data, error } = await admin
      .from("guest_ai_learning_entries")
      .select("id, statement, status")
      .eq("property_id", input.propertyId)
      .eq("status", "approved")
      .order("decided_at", { ascending: true })
      .limit(500);
    if (error) return { ...out, error: "lookup_failed" };
    const dup = ((data ?? []) as Array<{ id: string; statement: string }>).filter((e) => typeof e.statement === "string" && statesDossierValue(e.statement));
    if (dup.length === 0) return out;
    // mais antiga primeiro: a mais recente que trouxer o mesmo campo prevalece entre as promovidas
    const values = new Map<DossierField, string>();
    for (const e of dup) for (const [f, v] of Object.entries(dossierValueFromStatement(e.statement))) values.set(f as DossierField, v as string);
    if (values.size) {
      const r = await applyDossierUpdates(admin, {
        propertyId: input.propertyId,
        conversationId: null,
        messageId: null,
        userId: input.userId,
        updates: [...values].map(([field, value]) => ({ field, value })),
        origin: "living_document_repair",
        notify: false,
        onlyEmpty: true,
      });
      out.promoted = r.changes.length;
    }
    const { decideAs } = await import("./silent.server");
    const now = input.now ?? new Date();
    for (const e of dup) if (await decideAs(admin, e.id, "approved", "revoked", input.userId, DOSSIER_REPAIR_NOTE, now)) out.revoked += 1;
    return out;
  } catch {
    return { ...out, error: "internal_error" };
  }
}
