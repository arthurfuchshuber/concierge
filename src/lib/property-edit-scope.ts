/**
 * M7.5.75 · QUAIS CAMPOS DO CADASTRO MUDARAM DE VERDADE (27/12/2026).
 *
 * Peças PURAS do registro das edições do imóvel, do Dossiê e das credenciais rápidas:
 *  - `propertyEditScope`: o que cada rotina PODE mudar (colunas do imóvel, listas, linhas do Dossiê, anúncio);
 *  - `changedFieldNames`: compara a fotografia de antes com a de depois e devolve só os NOMES do que ficou diferente.
 *
 * O valor de um campo nunca sai daqui: a fotografia vive só na memória da chamada e o registro recebe apenas os nomes.
 */
import { COLUMN_FIELDS, ENTRY_FIELDS, faqAudience } from "./playbook-build";
import { PLAYBOOK_FIELDS } from "./playbook-catalog";
import { partsFor } from "./playbook-parts";
import { isSensitiveKey } from "./activity-log";

type Obj = Record<string, unknown>;

/** Nome de cada coluna do cadastro como a pessoa a conhece. Um teste exige rótulo para toda coluna editável. */
export const PROPERTY_FIELD_LABELS: Readonly<Record<string, string>> = {
  name: "Nome do imóvel",
  tagline: "Tipo do guia",
  short_description: "Descrição curta",
  slug: "Endereço do guia",
  hero_image_url: "Foto de capa",
  gallery_images: "Galeria de fotos",
  theme_images: "Fotos das seções do guia",
  marketplace_links: "Links de compras",
  address: "Endereço",
  address_note: "Como chegar",
  maps_url: "Link do mapa",
  garage_maps_url: "Link do mapa da garagem",
  in_condominium: "Imóvel em condomínio",
  apartment_number: "Apartamento",
  apartment_floor: "Andar",
  parking_spots: "Vagas de garagem",
  has_elevator: "Elevador",
  lat: "Localização no mapa",
  lng: "Localização no mapa",
  city: "Cidade",
  state: "Estado",
  country: "País",
  checkin_time: "Horário de check-in",
  checkin_time_max: "Horário limite de check-in",
  checkin_note: "Aviso de check-in",
  checkin_instructions: "Instruções de check-in",
  checkin_media: "Fotos e vídeos do check-in",
  checkout_time: "Horário de check-out",
  checkout_time_min: "Horário mínimo de check-out",
  checkout_note: "Aviso de check-out",
  checkout_instructions: "Instruções de check-out",
  lock_code: "Código da porta",
  lock_label: "Ponto da porta",
  lock_instructions: "Instruções da porta",
  lock_media: "Fotos e vídeos da porta",
  lock_video_url: "Vídeo da porta",
  gate_code: "Código do portão",
  gate_label: "Ponto de acesso",
  gate_instructions: "Instruções do portão",
  gate_media: "Fotos e vídeos do portão",
  gate_video_url: "Vídeo do portão",
  access_codes_pin: "Senha dos códigos de acesso",
  access_mode: "Modo de acesso",
  pin_code: "PIN do guia",
  pin_expires_at: "Validade do PIN do guia",
  wifi_ssid: "Nome da rede Wi-Fi",
  wifi_password: "Senha do Wi-Fi",
  house_rules: "Regras adicionais da casa",
  host_name: "Nome do anfitrião",
  host_phone: "Telefone do anfitrião",
  brand_name: "Nome da marca",
  brand_logo_url: "Logo da marca",
  default_language: "Idioma do guia",
  guide_theme: "Tema do guia",
  published: "Publicação do guia",
  require_access_gate: "Identificação para abrir o guia",
  collect_arrival_time: "Pedido do horário de chegada",
  collect_vehicles: "Pedido dos veículos",
  vehicles_max: "Máximo de veículos",
  collect_document: "Pedido de documento",
  document_scope: "Quem informa o documento",
  airbnb_listing_url: "Link do anúncio",
  property_type_id: "Tipo do imóvel",
  owner_contact_id: "Proprietário",
  cleaning_price_normal_cents: "Valor da limpeza normal",
  cleaning_price_full_cents: "Valor da limpeza completa",
  cleaning_duration_normal_minutes: "Duração da limpeza normal",
  cleaning_duration_full_minutes: "Duração da limpeza completa",
  airbnb_rating: "Nota do anúncio",
  airbnb_guest_count: "Quantidade de hóspedes",
  airbnb_bedroom_count: "Quantidade de quartos",
  airbnb_bed_count: "Quantidade de camas",
  airbnb_bathroom_count: "Quantidade de banheiros",
  airbnb_description_full: "Descrição do anúncio",
  airbnb_rooms_beds: "Quartos e camas",
  airbnb_amenities: "Comodidades",
  airbnb_house_rules: "Regras do anúncio",
  airbnb_cancellation_policy: "Política de cancelamento",
  airbnb_safety_info: "Informações de segurança",
  airbnb_cancellation_category: "Categoria de cancelamento",
  airbnb_instant_booking: "Reserva instantânea",
};

/** Listas do cadastro: o que é comparado (sem ids, datas nem medidas do servidor) e o nome que aparece. */
export const EDIT_LISTS = {
  property_recommendations: { label: "Recomendações", columns: ["scope", "type", "name", "category", "note", "image_url", "maps_url", "place_id"] },
  property_manual_items: { label: "Manual da casa", columns: ["title", "description", "body", "images"] },
  property_emergency_contacts: { label: "Contatos de emergência", columns: ["label", "number"] },
  property_faqs: { label: "Perguntas frequentes", columns: ["question", "answer", "tags"] },
  property_checkout_items: { label: "Checklist de saída", columns: ["label"] },
  property_details: { label: "Detalhamento do imóvel", columns: ["title", "content"] },
  property_providers: { label: "Prestadores de apoio", columns: ["provider_id"] },
} as const;
export type EditList = keyof typeof EDIT_LISTS;

export type PropertyEditScope = {
  propertyIds: string[];
  columns: string[];
  lists: EditList[];
  /** Linhas do Dossiê por chave. */
  entryKeys: string[];
  /** Todas as linhas criadas à mão (linha nova ou replicada: a chave só existe depois). */
  customEntries: boolean;
  /** Configurações do anúncio. */
  listing: boolean;
};

const SECTION_LISTS: Record<string, EditList> = {
  recommendations: "property_recommendations",
  manual: "property_manual_items",
  emergency: "property_emergency_contacts",
  faqs: "property_faqs",
  checkout: "property_checkout_items",
  property_details: "property_details",
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const obj = (v: unknown): Obj => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {});
const ids = (v: unknown): string[] =>
  Array.from(new Set((Array.isArray(v) ? v : [v]).filter((x): x is string => typeof x === "string" && UUID.test(x))));
const editable = (keys: string[]): string[] => keys.filter((k) => Object.prototype.hasOwnProperty.call(PROPERTY_FIELD_LABELS, k));

function scope(propertyIds: string[], part: Partial<Omit<PropertyEditScope, "propertyIds">>): PropertyEditScope | null {
  if (propertyIds.length === 0) return null;
  return { propertyIds, columns: [], lists: [], entryKeys: [], customEntries: false, listing: false, ...part };
}

/** O que uma linha do Dossiê pode mudar: a coluna, a lista, a linha própria (valor, nota e público) ou o anúncio. */
function rowPart(rowId: string): Partial<Omit<PropertyEditScope, "propertyIds">> {
  const [kind, ...rest] = rowId.split(":");
  const key = rest.join(":");
  const entryKeys = [rowId];
  if (kind === "faq") return { lists: ["property_faqs"], entryKeys };
  if (kind === "prov") return { lists: ["property_providers"], entryKeys };
  if (kind !== "f") return { entryKeys };
  const parts = partsFor(key);
  if (parts) return { columns: parts.flatMap((g) => g.parts.map((p) => p.column)), entryKeys };
  if (COLUMN_FIELDS[key]) return { columns: [COLUMN_FIELDS[key].column], entryKeys };
  if (key === "checklist_de_saida") return { lists: ["property_checkout_items"], entryKeys };
  if (key === "contatos_de_emergencia") return { lists: ["property_emergency_contacts"], entryKeys };
  return ENTRY_FIELDS.has(key) ? { entryKeys } : { entryKeys, listing: true };
}

/** O que a rotina pode mudar no cadastro; `null` = não é edição do cadastro (ou é só simulação). */
export function propertyEditScope(name: string, payload: unknown): PropertyEditScope | null {
  const p = obj(payload);
  const property = ids(p["propertyId"]);
  const rowId = typeof p["rowId"] === "string" ? p["rowId"] : "";
  switch (name) {
    case "upsertProperty": {
      if (p["curationOnly"] === true) {
        const sec = p["sections"] ? obj(p["sections"]) : null;
        return scope(ids(p["id"]), {
          columns: !sec || sec["property"] === true ? ["marketplace_links"] : [],
          lists: !sec || sec["recommendations"] === true ? ["property_recommendations"] : [],
        });
      }
      const sec = p["sections"] ? obj(p["sections"]) : null;
      const want = (k: string) => !sec || sec[k] === true;
      return scope(ids(p["id"]), {
        // A marca sai do cadastro quando o plano não a inclui, mesmo sem vir no pedido.
        columns: want("property") ? Array.from(new Set([...editable(Object.keys(obj(p["property"]))), "brand_name", "brand_logo_url"])) : [],
        lists: ["recommendations", "manual", "emergency", "faqs", "checkout"].filter(want).map((k) => SECTION_LISTS[k]!),
      });
    }
    case "bulkUpdateProperties":
      return scope(ids(p["ids"]), {
        columns: editable(Object.keys(obj(p["patch"]))),
        lists: Object.keys(obj(p["lists"])).filter((k) => obj(p["lists"])[k] !== undefined).flatMap((k) => SECTION_LISTS[k] ?? []),
      });
    case "transferPropertyOwner":
      return scope(property, { columns: ["owner_contact_id"] });
    case "savePropertyAccess":
      return scope(property, { columns: ["lock_label", "access_mode", "lock_code", "lock_instructions", "wifi_ssid", "wifi_password"] });
    case "pushListingSettingsFn":
      return p["dryRun"] === true ? null : scope(property, {
        columns: ["checkin_time", "checkin_time_max", "checkout_time", "airbnb_cancellation_category", "airbnb_instant_booking"],
        listing: true,
      });
    case "savePlaybookRow":
    case "savePlaybookParts":
    case "savePlaybookNote":
    case "savePlaybookAudience":
    case "deletePlaybookRow":
      return rowId ? scope(property, rowPart(rowId)) : null;
    case "addPlaybookRow":
      return scope(property, { customEntries: true });
    case "bulkUpdatePlaybookEntries": {
      const targets = ids(p["targetPropertyIds"]).filter((id) => id !== p["sourcePropertyId"]);
      const src = obj(p["source"]);
      const row = src["kind"] === "row" ? String(src["rowId"] ?? "") : "custom:";
      return scope(targets, row.startsWith("custom:") ? { customEntries: true } : rowPart(row));
    }
    default:
      return null;
  }
}

export type EntrySnapshot = { value: string | null; note: string | null; audience: string | null; label: string | null };
/** Fotografia de UM imóvel. Fica só na memória da chamada. */
export type PropertySnapshot = {
  ownerId: string;
  columns: Obj;
  lists: Partial<Record<EditList, Obj[]>>;
  entries: Record<string, EntrySnapshot>;
  /** Nome do campo do anúncio → valor em texto. */
  listing: Record<string, string>;
};

/** Vazio, nulo e ausente são o mesmo "sem valor": trocar um pelo outro não é uma mudança. */
const plain = (v: unknown): string => {
  if (v === null || v === undefined || v === "" || (Array.isArray(v) && v.length === 0)) return "";
  return JSON.stringify(v);
};
const sameList = (list: EditList, a: Obj[] | undefined, b: Obj[] | undefined): boolean => {
  const text = (rows: Obj[] | undefined) => JSON.stringify((rows ?? []).map((r) => EDIT_LISTS[list].columns.map((c) => plain(r[c]))));
  return text(a) === text(b);
};

/** Nome de uma linha do Dossiê. Linha de acesso criada à mão nunca aparece pelo nome que a pessoa digitou. */
export function dossierRowName(rowId: string, customLabel: string | null | undefined): string {
  const [kind, ...rest] = rowId.split(":");
  const key = rest.join(":");
  if (kind === "f") return PLAYBOOK_FIELDS.find((f) => f.key === key)?.label ?? key.replace(/_/g, " ");
  if (kind === "faq") return EDIT_LISTS.property_faqs.label;
  if (kind === "prov") return EDIT_LISTS.property_providers.label;
  const label = String(customLabel ?? "").trim();
  if (key.startsWith("cred") || isSensitiveKey(label)) return "Linha de acesso";
  // Nome digitado com número pode carregar um código ("Cofre 4590"): fica o nome genérico.
  return label && !/\d/.test(label) ? label.slice(0, 80) : "Linha personalizada";
}

/** Quem vê a linha de verdade: sem escolha gravada vale o público padrão, e gravar esse mesmo público não é mudança. */
function audienceOf(rowId: string, snap: PropertySnapshot): string {
  const saved = snap.entries[rowId]?.audience;
  if (saved) return saved;
  const [kind, ...rest] = rowId.split(":");
  const key = rest.join(":");
  if (kind === "f") return PLAYBOOK_FIELDS.find((f) => f.key === key)?.au ?? "P";
  if (kind === "faq") return faqAudience(String(snap.lists.property_faqs?.find((r) => r["id"] === key)?.["question"] ?? ""));
  return "I";
}

/** Só os nomes dos campos diferentes entre as duas fotografias, sem repetição e na ordem do cadastro. */
export function changedFieldNames(before: PropertySnapshot, after: PropertySnapshot): string[] {
  const names = new Set<string>();
  for (const c of Object.keys(after.columns)) if (plain(before.columns[c]) !== plain(after.columns[c])) names.add(PROPERTY_FIELD_LABELS[c] ?? c.replace(/_/g, " "));
  for (const l of Object.keys(after.lists) as EditList[]) if (!sameList(l, before.lists[l], after.lists[l])) names.add(EDIT_LISTS[l].label);
  for (const k of new Set([...Object.keys(before.entries), ...Object.keys(after.entries)])) {
    const b = before.entries[k];
    const a = after.entries[k];
    // Pergunta excluída: a linha de público some junto e já está contada em "Perguntas frequentes".
    if (b && !a && k.startsWith("faq:")) continue;
    const name = dossierRowName(k, a?.label ?? b?.label);
    if (!b && a && k.startsWith("custom:")) names.add(`${name} (linha nova)`);
    else if (b && !a && k.startsWith("custom:")) names.add(`${name} (linha excluída)`);
    else {
      if (plain(b?.value) !== plain(a?.value) || plain(b?.label) !== plain(a?.label)) names.add(name);
      if (plain(b?.note) !== plain(a?.note)) names.add(`${name} (nota)`);
      if (audienceOf(k, before) !== audienceOf(k, after)) names.add(`${name} (quem vê)`);
    }
  }
  for (const k of new Set([...Object.keys(before.listing), ...Object.keys(after.listing)])) if ((before.listing[k] ?? "") !== (after.listing[k] ?? "")) names.add(k);
  return [...names];
}

/** Rota direta da API sobre o Dossiê ou os acessos → a rotina de tela equivalente. */
export function apiEditTarget(method: string, path: string, pathParams: Record<string, string>, body: Obj): { name: string; payload: Obj } | null {
  if (path === "/actions/{name}") return { name: String(pathParams["name"] ?? ""), payload: body };
  if (path !== "/properties/{id}/fields" && path !== "/properties/{id}/access") return null;
  const propertyId = pathParams["id"];
  if (method === "POST") return { name: "addPlaybookRow", payload: { propertyId } };
  const field = typeof body["field"] === "string" ? body["field"] : "";
  if (!field) return null;
  return { name: method === "DELETE" ? "deletePlaybookRow" : "savePlaybookRow", payload: { propertyId, rowId: /^(custom|faq):/.test(field) ? field : `f:${field}` } };
}
