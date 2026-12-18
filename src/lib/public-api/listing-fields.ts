/**
 * CAMPOS DO ANÚNCIO E LINHAS MANUAIS NA API (17/12/2026, diretriz do titular: a API é dinâmica e elástica).
 * Puro. Nenhuma lista própria de campos: tudo vem das MESMAS fontes do Dossiê, lidas a cada chamada.
 *  - regras e taxas do anúncio: `playbook-listing-fields` (cadastradas + as que o Airbnb passa a expor sozinho);
 *    campo ou taxa nova aparece aqui sem código novo, e some quando o Airbnb deixa de expor;
 *  - linhas criadas à mão no Dossiê e perguntas frequentes: as próprias linhas do imóvel.
 * As configurações cruas do anúncio passam antes por `dossierListingSettings`, que deixa só o que a tela mostra
 * (nada de token, id interno ou Preço Básico). Taxa e preço do anúncio só MUDAM com `finance:write`.
 */
import { CREDENTIAL_ENTRY_KEY_PREFIX, LISTING_CHECKOUT_TASKS_KEY } from "@/lib/playbook-build";
import {
  dossierListingSettings,
  dynamicListingRow,
  dynamicListingRows,
  DYNAMIC_BOOL_OPTIONS,
  LISTING_BOOL_OPTIONS,
  listingExtraLimits,
  listingExtraRaw,
  listingFieldValue,
  PLAYBOOK_LISTING_EXTRA_FIELDS,
  PLAYBOOK_LISTING_FIELDS,
} from "@/lib/playbook-listing-fields";

type Row = Record<string, unknown>;
export type ApiListingKind = "bool" | "int" | "money" | "choice" | "text" | "list";
export type ApiListingField = {
  field: string;
  label: string;
  section: number | null;
  type: "listing";
  kind: ApiListingKind;
  value: boolean | number | string | null;
  options?: Array<{ value: string; label: string }>;
  /** Fase 55: limites do número inteiro (quantidade ou valor sem centavos); sobe e desce de 1 em 1. */
  min?: number;
  max?: number;
  step?: 1;
  /** O anúncio aceita alteração agora (conectado e sem pausa). */
  editable: boolean;
  /** Mexe no que o hóspede paga: alterar exige `finance:write`. */
  money: boolean;
};

const numOrNull = (raw: string) => (raw === "" || !Number.isFinite(Number(raw)) ? null : Number(raw));

/** Campos do anúncio com o valor atual. `rawSettings` nulo (imóvel sem anúncio) ⇒ nenhum campo. */
export function apiListingFields(rawSettings: unknown, editable: boolean, checkoutTasks: string | null): ApiListingField[] {
  if (!rawSettings || typeof rawSettings !== "object") return [];
  const settings = dossierListingSettings(rawSettings);
  const out: ApiListingField[] = [];
  const base = { section: 4, type: "listing" as const, editable };
  for (const f of PLAYBOOK_LISTING_FIELDS) {
    const value = listingFieldValue(settings, `f:${f.key}`);
    if (f.kind === "boolean") out.push({ ...base, field: f.key, label: f.label, kind: "bool", value, options: LISTING_BOOL_OPTIONS, money: false });
    else out.push({ ...base, field: f.key, label: f.label, kind: "int", value, min: f.min, max: f.max, step: 1, money: false });
  }
  for (const f of PLAYBOOK_LISTING_EXTRA_FIELDS) {
    const raw = listingExtraRaw(settings, f);
    const money = f.source === "fee" || f.source === "pricing";
    if (f.kind === "choice") out.push({ ...base, field: f.key, label: f.label, kind: "choice", value: raw || null, options: f.options, money });
    else if (f.kind === "text") out.push({ ...base, field: f.key, label: f.label, kind: "text", value: raw || null, money });
    else out.push({ ...base, field: f.key, label: f.label, kind: f.kind === "money" ? "money" : "int", value: numOrNull(raw), ...listingExtraLimits(f), step: 1, money });
  }
  for (const d of dynamicListingRows(settings)) {
    const ref = dynamicListingRow(d.id);
    const money = ref?.kind === "dynamic_fee" || (ref?.kind === "dynamic" && ref.block === "pricing");
    const field = d.id.slice(2);
    if (d.edit === "bool") out.push({ ...base, field, label: d.label, kind: "bool", value: d.raw === "" ? null : d.raw === "true", options: DYNAMIC_BOOL_OPTIONS, money });
    else if (d.edit === "int") out.push({ ...base, field, label: d.label, kind: "money", value: numOrNull(d.raw), min: d.min, max: d.max, step: 1, money });
    else out.push({ ...base, field, label: d.label, kind: "text", value: d.raw || null, money });
  }
  out.push({ ...base, section: 2, field: LISTING_CHECKOUT_TASKS_KEY, label: "Tarefas de check-out do anúncio", kind: "list", value: checkoutTasks, money: false });
  return out;
}

/** Converte o valor recebido pela API no rascunho que o editor do Dossiê usa (a validação fina é a da tela). */
export function listingDraft(field: ApiListingField, value: unknown): string {
  if (field.kind === "bool") {
    if (typeof value !== "boolean") throw new Error('O campo "value" deve ser true ou false.');
    return value ? "true" : "false";
  }
  if (field.kind === "int" || field.kind === "money") {
    if (typeof value !== "number" || !Number.isInteger(value) || value < 0) throw new Error('O campo "value" deve ser um número inteiro, sem centavos.');
    if ((field.min !== undefined && value < field.min) || (field.max !== undefined && value > field.max))
      throw new Error(`O campo "value" deve ficar entre ${field.min ?? 0} e ${field.max ?? value}.`);
    return String(value);
  }
  if (field.kind === "list") {
    const lines = Array.isArray(value) ? value : typeof value === "string" ? value.split("\n") : null;
    if (!lines || lines.some((l) => typeof l !== "string") || lines.length > 30) throw new Error('O campo "value" deve ser uma lista de até 30 textos.');
    return (lines as string[]).join("\n");
  }
  if (field.kind === "choice") {
    if (typeof value !== "string" && typeof value !== "number") throw new Error('O campo "value" deve ser uma das opções.');
    if (field.options && !field.options.some((o) => o.value === String(value))) throw new Error('O campo "value" deve ser uma das opções.');
    return String(value);
  }
  if (value == null) return "";
  if (typeof value !== "string" || value.length > 2000) throw new Error('O campo "value" deve ser um texto de até 2000 caracteres.');
  return value;
}

const SECRET_LABEL = /senha|codigo|fechadura|\bpin\b|wi-?fi|cofre|alarme/;
const plain = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

export type ApiManualField = { field: string; label: string; section: number | null; type: "custom" | "faq"; value: string | null };

/**
 * Linhas criadas à mão no Dossiê e perguntas frequentes. Ficam fora as linhas de credencial e qualquer linha cujo
 * nome fale de senha, código, fechadura, PIN, Wi-Fi, cofre ou alarme: dado de acesso nunca passa pela API.
 */
export function apiManualFields(entries: Row[], faqs: Row[]): ApiManualField[] {
  const out: ApiManualField[] = [];
  for (const e of entries) {
    const key = String(e["field_key"] ?? "");
    const label = typeof e["custom_label"] === "string" ? e["custom_label"].trim() : "";
    if (!key.startsWith("custom:") || key.startsWith(CREDENTIAL_ENTRY_KEY_PREFIX) || !label || SECRET_LABEL.test(plain(label))) continue;
    const value = typeof e["value"] === "string" && e["value"].trim() ? e["value"] : null;
    out.push({ field: key, label, section: typeof e["section_num"] === "number" ? e["section_num"] : null, type: "custom", value });
  }
  for (const f of faqs) {
    const question = typeof f["question"] === "string" ? f["question"].trim() : "";
    if (!question || SECRET_LABEL.test(plain(question))) continue;
    out.push({ field: `faq:${String(f["id"])}`, label: question, section: null, type: "faq", value: typeof f["answer"] === "string" && f["answer"].trim() ? f["answer"] : null });
  }
  return out;
}

/** O nome de uma linha nova fala de dado de acesso? A API recusa criar. */
export function isSecretLabel(label: string): boolean {
  return SECRET_LABEL.test(plain(label));
}
