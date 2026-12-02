/**
 * DOSSIÊ × DOCUMENTO VIVO (02/12/2026, decisão do titular; GOVERNANCE.md Pilar 1.4 e Pilar 8) — PURO.
 *
 * O Dossiê (`properties`) é o cadastro oficial e soberano. Todo dado que tem campo próprio vai para ele, e o
 * Documento Vivo (`guest_ai_learning_entries`) nunca o guarda nem o duplica: ali só ficam observações práticas sem
 * campo cadastral (onde fica o cofre, como o trinco funciona, qual filtro a cafeteira usa).
 *
 * Este módulo define:
 *  - `DOSSIER_FIELDS`: os campos que o extrator da equipe pode gravar no Dossiê, com etiqueta de audiência
 *    (`G` hóspede ativo, entregue só pela D9; `P` público) e se o valor é segredo (nunca vai a log);
 *  - `normalizeDossierValue`: valida e normaliza o valor que o modelo devolveu (código, rede, horário HH:MM);
 *  - `auditValue`: o valor como aparece na auditoria (segredo ⇒ `[protegido]`).
 * A detecção de duplicata (frase que afirma valor cadastral) é pura e vive no módulo da IA,
 * `guest-ai/learning/dossier-overlap.ts`, sem nome de coluna secreta.
 *
 * Fora do escopo de propósito: `pin_code` (vale por reserva, tem validade), endereço (coordenadas e mapa andam
 * juntos) e regras da casa (texto livre inteiro: substituir apagaria as demais regras).
 */

import { normalizeTime } from "@/lib/guest-ai/learning/dossier-overlap";

export type DossierAudience = "G" | "P";

export interface DossierFieldSpec {
  column: DossierField;
  label: string;
  audience: DossierAudience;
  /** Segredo: o valor nunca entra em log, trace, métrica ou nota (Pilar 1.6). */
  secret: boolean;
  /** Dá ao imóvel entrada autônoma (`fetchAccessMethod`). */
  access: boolean;
  kind: "code" | "text" | "time" | "spot";
}

export const DOSSIER_FIELD_NAMES = [
  "wifi_ssid",
  "wifi_password",
  "lock_code",
  "gate_code",
  "checkin_time",
  "checkout_time",
  "parking_spots",
] as const;
export type DossierField = (typeof DOSSIER_FIELD_NAMES)[number];

export const DOSSIER_FIELDS: Readonly<Record<DossierField, DossierFieldSpec>> = Object.freeze({
  wifi_ssid: { column: "wifi_ssid", label: "Nome da rede Wi-Fi", audience: "G", secret: false, access: false, kind: "text" },
  wifi_password: { column: "wifi_password", label: "Senha do Wi-Fi", audience: "G", secret: true, access: false, kind: "code" },
  lock_code: { column: "lock_code", label: "Código da fechadura", audience: "G", secret: true, access: true, kind: "code" },
  gate_code: { column: "gate_code", label: "Código do portão", audience: "G", secret: true, access: true, kind: "code" },
  checkin_time: { column: "checkin_time", label: "Horário de check-in", audience: "P", secret: false, access: false, kind: "time" },
  checkout_time: { column: "checkout_time", label: "Horário de check-out", audience: "P", secret: false, access: false, kind: "time" },
  parking_spots: { column: "parking_spots", label: "Vaga de estacionamento", audience: "P", secret: false, access: false, kind: "spot" },
});

export const isDossierField = (v: unknown): v is DossierField =>
  typeof v === "string" && (DOSSIER_FIELD_NAMES as readonly string[]).includes(v);

/** Valor que o modelo devolveu ⇒ valor gravável, ou null (descarta). */
export function normalizeDossierValue(field: DossierField, raw: unknown): string | null {
  if (typeof raw !== "string" && typeof raw !== "number") return null;
  const v = String(raw).replace(/\s+/g, " ").trim().replace(/^["'“”‘’]+|["'“”‘’.]+$/g, "");
  if (!v) return null;
  const kind = DOSSIER_FIELDS[field].kind;
  if (kind === "time") return normalizeTime(v);
  if (kind === "code") return /^\S{2,64}$/.test(v) ? v : null; // código ou senha: uma "palavra", sem espaço
  if (kind === "spot") return v.length <= 40 ? v : null;
  return v.length >= 2 && v.length <= 64 ? v : null; // nome da rede pode ter espaço
}

/** Texto do valor para auditoria: segredo nunca aparece (Pilar 1.6). */
export const auditValue = (field: DossierField, value: string | null): string | null =>
  value == null || value === "" ? null : DOSSIER_FIELDS[field].secret ? "[protegido]" : value;
