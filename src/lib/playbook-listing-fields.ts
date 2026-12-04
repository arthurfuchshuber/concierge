import type { ListingPatch } from "@/lib/listing-writeback";

/** Editable projections of raw_settings, never independent property copies. */
export const PLAYBOOK_LISTING_FIELDS = [
  { key: "animais_de_estimacao", label: "Animais de estimação", group: "guest_controls", setting: "allows_pets_as_host", kind: "boolean" },
  { key: "criancas_permitidas", label: "Crianças", group: "guest_controls", setting: "allows_children_as_host", kind: "boolean" },
  { key: "bebes_permitidos", label: "Bebês", group: "guest_controls", setting: "allows_infants_as_host", kind: "boolean" },
  { key: "fumar", label: "Fumar", group: "guest_controls", setting: "allows_smoking_as_host", kind: "boolean" },
  { key: "festas_e_eventos", label: "Festas e eventos", group: "guest_controls", setting: "allows_events_as_host", kind: "boolean" },
  { key: "limite_de_pets", label: "Máximo de animais de estimação", group: "guest_controls", setting: "pet_capacity", kind: "integer" },
  { key: "estadia_minima", label: "Estadia mínima (noites)", group: "availability", setting: "default_min_nights", kind: "integer" },
  { key: "estadia_maxima", label: "Estadia máxima (noites)", group: "availability", setting: "default_max_nights", kind: "integer" },
] as const;

export function listingField(rowId: string) {
  return PLAYBOOK_LISTING_FIELDS.find((f) => `f:${f.key}` === rowId);
}

/** Only public structured rules reach the browser; raw settings may contain secrets. */
export function dossierListingSettings(settings: unknown) {
  const guest: Record<string, boolean | number> = {};
  const availability: Record<string, boolean | number> = {};
  for (const field of PLAYBOOK_LISTING_FIELDS) {
    const value = listingFieldValue(settings, `f:${field.key}`);
    if (value === null) continue;
    (field.group === "guest_controls" ? guest : availability)[field.setting] = value;
  }
  return { booking_setting: { guest_controls: guest }, availability_rule: availability };
}

/** Objeto simples ou `null`: payload incompleto (ausente, nulo, texto, lista) nunca quebra a leitura do Dossiê. */
const asObject = (v: unknown): Record<string, unknown> | null =>
  v !== null && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;

export function listingFieldValue(settings: unknown, rowId: string): boolean | number | null {
  const field = listingField(rowId);
  if (!field) return null;
  const root = asObject(settings);
  if (!root) return null;
  const group = field.group === "guest_controls"
    ? asObject(asObject(root["booking_setting"])?.["guest_controls"])
    : asObject(root["availability_rule"]);
  const value = group?.[field.setting];
  return field.kind === "boolean" ? (typeof value === "boolean" ? value : null) : (typeof value === "number" && Number.isInteger(value) ? value : null);
}

/** One explicitly chosen setting only: no interpretation of house-rule prose. */
export function listingFieldPatch(rowId: string, draft: string): ListingPatch {
  const field = listingField(rowId);
  if (!field) throw new Error("Campo do anúncio desconhecido.");
  let value: boolean | number;
  if (field.kind === "boolean") {
    if (draft !== "true" && draft !== "false") throw new Error("Escolha Permitido ou Não permitido.");
    value = draft === "true";
  } else {
    if (!/^\d+$/.test(draft)) throw new Error("Informe um número inteiro.");
    value = Number(draft);
    // Estadia: 1 a 1125 noites (1125 é o máximo do Airbnb e o valor padrão de vários anúncios; o teto antigo de
    // 1000 impedia regravar o próprio valor do canal). Animais: 0 a 1000.
    const [minimum, maximum] = field.group === "availability" ? [1, 1125] : [0, 1000];
    if (!Number.isSafeInteger(value) || value < minimum || value > maximum)
      throw new Error(`Informe um número entre ${minimum} e ${maximum}.`);
  }
  return field.group === "guest_controls" ? { guest_controls: { [field.setting]: value } } : { availability: { [field.setting]: value } };
}