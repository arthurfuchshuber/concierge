import { LISTING_BOOL_OPTIONS, LISTING_EXTRA_REPLACES, PLAYBOOK_LISTING_EXTRA_FIELDS, PLAYBOOK_LISTING_FIELDS, dynamicListingRows, listingExtraLimits, listingExtraRaw, listingExtraText, listingFieldValue } from "@/lib/playbook-listing-fields";
import {
  AUDIENCE_LABEL,
  CUSTOM_OBS,
  FAQ_OBS,
  PLAYBOOK_FIELDS,
  PROVIDER_OBS,
  type Audience,
} from "@/lib/playbook-catalog";
import { partsFor, partsFromProperty } from "@/lib/playbook-parts";
import { floorLabel, spotsLabel, cleanLocationText } from "@/lib/property-location";
import { dynamicListingFields } from "@/lib/listing-writeback";
import { residualListingRows } from "@/lib/playbook-residual-facts";


/**
 * PLAYBOOK DO IMÓVEL — monta as linhas a partir do cadastro (puro, testável).
 *
 * O Playbook é o registro/fonte da verdade do imóvel: os valores saem das
 * colunas do próprio imóvel e das listas ligadas a ele (FAQ, checklist,
 * contatos, manuais, prestadores). Campos que não tinham onde morar
 * (voltagem, lixo, disjuntores…) vivem em `property_playbook_entries`, que
 * também guarda a "Nota do anfitrião" de cada linha e as linhas criadas à mão.
 *
 * REGRA DE FONTES: o que vem do Airbnb/anúncio é só leitura (sem botão de
 * editar); só tem lápis o que é cadastro manual. Ler com falha nunca zera um
 * valor anterior — quem chama mantém o último dado bom.
 */

export type PlaybookSource = {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  property: Record<string, any>;
  faqs: Array<{ id: string; question: string; answer: string }>;
  checkout: Array<{ id: string; label: string }>;
  emergency: Array<{ id: string; label: string; number: string }>;
  manuals: Array<{ id: string; title: string }>;
  providers: Array<{
    linkId: string;
    name: string;
    category: string | null;
    phone: string | null;
    email: string | null;
  }>;
  entries: PlaybookEntry[];
  /** Título bruto do anúncio como a Channex entrega: "<conta> <apelido> · <título público>". */
  listingTitle?: string | null;
  /** Fatos normalizados do anúncio (Channex): `normalized.facts`. */
  listingFacts?: Array<{ key: string; title: string; content: string }>;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  listingSettings?: Record<string, any>;
  listingEditable?: boolean;
};

export type PlaybookEntry = {
  id: string;
  field_key: string;
  value: string | null;
  note: string | null;
  custom_label: string | null;
  custom_audience: Audience | null;
  section_num: number | null;
};

export type EditKind = "text" | "textarea" | "int" | "bool" | "access" | "parts" | "choice";

/** Opção canônica de um campo de escolha (valor enviado + rótulo em português). */
export type RowOption = { value: string; label: string };

export type PlaybookRow = {
  /** Identificador estável da linha: f:<campo> · faq:<id> · prov:<id> · custom:<id> */
  id: string;
  label: string;
  value: string;
  /** Texto cru para o editor (sem máscara). */
  raw: string;
  empty: boolean;
  secret: boolean;
  copy: boolean;
  obs: string;
  au: Audience;
  note: string;
  edit: EditKind | null;
  deletable: boolean;
  /** Excluir remove a linha (FAQ, prestador, linha própria) em vez de só esvaziar. */
  removesRow: boolean;
  /** Campo que existia no antigo "Editar guia" (coluna/lista real). Só esses entram no "Adicionar campo". */
  guideField?: boolean;
  /** Campos compostos (opção B): valores atuais de cada parte, como texto. */
  parts?: Record<string, string>;
  /**
   * Fase 55 (18/12/2026): lista fechada de opções do campo (escolha, sim/não, enum do anúncio). Com opções, a tela
   * NUNCA mostra caixa de texto livre: botões de etiqueta (2 a 4 opções curtas) ou lista com busca.
   */
  options?: RowOption[];
  /** Limites do contador numérico (`edit: "int"`): piso e teto aceitos pelo destino do valor. */
  min?: number;
  max?: number;
};

export type PlaybookSectionData = { id: string; num: number; rows: PlaybookRow[] };

export const EMPTY_TEXT = "não cadastrado";

/** Linha personalizada que guarda credencial (mesmo prefixo de `CREDENTIAL_ENTRY_PREFIX` da IA; teste confere). */
export const CREDENTIAL_ENTRY_KEY_PREFIX = "custom:cred:";
const CUSTOM_SECRET_OBS = "Credencial cadastrada pela equipe. A IA nunca lê o valor: só sabe que existe e o entrega ao hóspede pela janela de 24 h antes do check-in até a saída, com os mesmos vetos das demais senhas.";

/** Colunas do imóvel que o Playbook edita (manual) — chave do campo → coluna. */
export const COLUMN_FIELDS: Record<string, { column: string; kind: Exclude<EditKind, "choice">; options?: RowOption[]; min?: number; max?: number }> = {
  link_do_mapa: { column: "maps_url", kind: "text" },
  link_mapa_garagem: { column: "garage_maps_url", kind: "text" },
  como_chegar: { column: "address_note", kind: "textarea" },
  ponto_da_porta: { column: "lock_label", kind: "text" },
  codigo_da_porta: { column: "lock_code", kind: "text" },
  instrucoes_da_porta: { column: "lock_instructions", kind: "textarea" },
  imovel_em_condominio: {
    column: "in_condominium", kind: "bool",
    options: [{ value: "false", label: "Não · casa independente, sem portaria" }, { value: "true", label: "Sim · em condomínio" }],
  },
  // 0 a 999: mesmo limite da gravação pela API pública (`write.server.ts`).
  maximo_de_veiculos: { column: "vehicles_max", kind: "int", min: 0, max: 999 },
  modo_de_acesso: {
    column: "access_mode", kind: "access",
    options: [{ value: "public", label: "Público · sem fechadura eletrônica" }, { value: "pin", label: "Com código (PIN)" }],
  },
  ponto_de_acesso: { column: "gate_label", kind: "text" },
  codigo_do_portao: { column: "gate_code", kind: "text" },
  instrucoes_do_portao: { column: "gate_instructions", kind: "textarea" },
  instrucoes_de_check_in: { column: "checkin_instructions", kind: "textarea" },
  aviso_de_check_in: { column: "checkin_note", kind: "textarea" },
  instrucoes_de_check_out: { column: "checkout_instructions", kind: "textarea" },
  aviso_de_check_out: { column: "checkout_note", kind: "textarea" },
  nome_da_rede_wi_fi: { column: "wifi_ssid", kind: "text" },
  senha_do_wi_fi: { column: "wifi_password", kind: "text" },
  regras_adicionais_da_casa: { column: "house_rules", kind: "textarea" },
  telefone_do_anfitriao: { column: "host_phone", kind: "text" },
};

/** Linha do Dossiê com as tarefas de check-out do anúncio (Fase 43c leitura; Fase 46 edição pelo Airbnb). */
export const LISTING_CHECKOUT_TASKS_KEY = "checklist_de_saida_anuncio";

/** Campos sem coluna própria: o valor mora em `property_playbook_entries`. */
export const ENTRY_FIELDS = new Set([
  "bairro",
  "cep",
  "voltagem_das_tomadas",
  "descarte_de_lixo",
  "fechadura_eletronica",
  "senhas_temporarias_por_reserva",
  "manuais_de_equipamentos",
  "chuveiros_e_aquecedores",
  "localizacao_dos_disjuntores",
  "registro_de_agua",
  "chave_do_gas",
  "procedimento_se_faltar_energia",
  "bateria_da_fechadura",
  "procedimento_de_chegada",
]);

/** Campos que gravam em listas ligadas ao imóvel (uma linha de texto por item). */
export const LIST_FIELDS = new Set(["checklist_de_saida", "contatos_de_emergencia"]);

const s = (v: unknown): string => (typeof v === "string" ? v.trim() : "");
const n = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

function plural(count: number | null, one: string, many: string): string {
  return count === null ? "" : `${count} ${count === 1 ? one : many}`;
}

type Amenity = { name: string; available: boolean; category: string | null };
function amenities(p: Record<string, unknown>): Amenity[] {
  const raw = p.airbnb_amenities;
  if (!Array.isArray(raw)) return [];
  return raw
    .map((a) => a as Record<string, unknown>)
    .filter((a) => typeof a?.name === "string")
    .map((a) => ({ name: String(a.name).trim(), available: a.available !== false, category: typeof a.category === "string" ? a.category : null }));
}

const AMENITY_GROUPS: Array<{ key: string; test: RegExp }> = [
  { key: "climatizacao", test: /ar[- ]condicionado|ventilador|aquecedor|aquecimento|calefa|climatiza/i },
  {
    key: "cozinha_e_sala_de_jantar",
    test: /refriger|micro-?ondas|prato|talher|freezer|fog[aã]o|forno|liquidific|lixeira|mesa de jantar|cafeteira|cozinha|lou[cç]a|utens[ií]lio|chaleira|torradeira|panela|geladeira/i,
  },
  { key: "entretenimento", test: /\btv\b|televis|som |netflix|streaming|jogo|videogame|piscina|churrasqueira/i },
  {
    key: "quarto_e_lavanderia",
    test: /m[aá]quina de lavar|secadora|roupas? de cama|cobertor|travesseiro|cortina|ferro de passar|varal|guardar (as )?roupas|len[cç]ol|cabides|lavanderia/i,
  },
  { key: "banheiro", test: /secador de cabelo|[aá]gua quente|chuveiro|toalha|papel higi|banheira|banheiro/i },
];

/**
 * O anúncio traz as comodidades numa lista única em que um CABEÇALHO ("Banheiro",
 * "Climatização"…) vem seguido dos itens dele. Quando os cabeçalhos existem,
 * agrupamos por eles (é a classificação do próprio Airbnb); sem cabeçalho, por
 * palavras-chave.
 */
const HEADER_TO_GROUP: Record<string, string> = {
  "climatização": "climatizacao",
  "aquecimento e ar-condicionado": "climatizacao",
  "cozinha e sala de jantar": "cozinha_e_sala_de_jantar",
  entretenimento: "entretenimento",
  "quarto e lavanderia": "quarto_e_lavanderia",
  banheiro: "banheiro",
};
const OTHER_HEADERS = new Set([
  "segurança doméstica",
  "internet e escritório",
  "características da localização",
  "estacionamento e instalações",
  "serviços",
  "não incluso",
  "vistas",
  "ar livre",
]);

function amenityLine(p: Record<string, unknown>, group: string): string {
  const all = amenities(p).filter((a) => a.available);
  const norm = (t: string) => t.trim().toLowerCase();
  // Classificador híbrido (22/10/2026): o cabeçalho do Airbnb manda quando existe; item que vem ANTES do
  // primeiro cabeçalho (os "destaques" do topo), sob cabeçalho sem grupo no Playbook ou sem cabeçalho nenhum
  // é classificado pela tabela de palavras-chave. Nenhuma comodidade disponível se perde por falta de cabeçalho.
  const byKeyword = (name: string) => AMENITY_GROUPS.find((g) => g.test.test(name))?.key ?? null;
  let current: string | null = null;
  const out: string[] = [];
  for (const a of all) {
    const k = norm(a.name);
    if (k in HEADER_TO_GROUP) {
      current = HEADER_TO_GROUP[k];
      continue;
    }
    if (OTHER_HEADERS.has(k)) {
      current = null;
      continue;
    }
    if ((current ?? byKeyword(a.name)) === group) out.push(a.name);
  }
  return out.join(" · ");
}

function absentAmenities(p: Record<string, unknown>): string {
  return amenities(p)
    .filter((a) => !a.available)
    .map((a) => a.name)
    .join(" · ");
}

function rulesText(p: Record<string, unknown>): string {
  return s(p.airbnb_house_rules);
}

function ruleLine(p: Record<string, unknown>, re: RegExp): string | null {
  for (const line of rulesText(p).split("\n")) if (re.test(line)) return line.trim();
  return null;
}

/** "Horário de silêncio" e o intervalo podem vir em linhas seguidas: olha a própria linha e a seguinte. */
function silenceRange(p: Record<string, unknown>): [string, string] | null {
  const lines = rulesText(p).split("\n");
  for (let i = 0; i < lines.length; i++) {
    if (!/hor[aá]rio de sil[eê]ncio/i.test(lines[i])) continue;
    const m = `${lines[i]} ${lines[i + 1] ?? ""}`.match(/(\d{1,2}:\d{2})\s*(?:[-–—]|[aà]s|a)\s*(\d{1,2}:\d{2})/i);
    if (m) return [m[1], m[2]];
  }
  return null;
}

function additionalRules(p: Record<string, unknown>): string {
  const own = s(p.house_rules);
  if (own) return own;
  const t = rulesText(p);
  const i = t.search(/Regras adicionais:?/i);
  if (i < 0) return "";
  return t
    .slice(i)
    .split("\n")
    .slice(1)
    .map((l) => l.replace(/^\s*[-•]\s*/, "").replace(/^Proibido\s+/i, "").trim())
    .filter(Boolean)
    .map((l) => l.charAt(0).toUpperCase() + l.slice(1))
    .join("\n");
}

function parseAddress(p: Record<string, unknown>) {
  const a = s(p.address);
  const cep = a.match(/\b\d{5}-?\d{3}\b/)?.[0] ?? "";
  const dash = a.match(/\s-\s([^,-]+),/);
  return { cep, district: dash ? dash[1].trim() : "" };
}

/** Rótulo curto do modo de acesso (coluna `access_mode`). */
export function accessModeText(p: Record<string, unknown>): string {
  const mode = s(p.access_mode);
  if (mode === "pin") return "Com código (PIN) · o hóspede recebe um código para entrar";
  if (mode === "public") {
    const gate = s(p.gate_label) || s(p.gate_code);
    return gate ? `Público · sem fechadura eletrônica: entrada pelo ${gate.toLowerCase()}` : "Público · sem fechadura eletrônica";
  }
  return "";
}

export function faqAudience(question: string): Audience {
  return /check|endere[cç]o|senha|c[oó]digo|wi-?fi|port[aã]o|entrada|sa[ií]da|chave/i.test(question) ? "G" : "P";
}

const MASK = "••••••";

const STATE_NAME: Record<string, string> = {
  AC: "Acre", AL: "Alagoas", AP: "Amapá", AM: "Amazonas", BA: "Bahia", CE: "Ceará", DF: "Distrito Federal", ES: "Espírito Santo",
  GO: "Goiás", MA: "Maranhão", MT: "Mato Grosso", MS: "Mato Grosso do Sul", MG: "Minas Gerais", PA: "Pará", PB: "Paraíba",
  PR: "Paraná", PE: "Pernambuco", PI: "Piauí", RJ: "Rio de Janeiro", RN: "Rio Grande do Norte", RS: "Rio Grande do Sul",
  RO: "Rondônia", RR: "Roraima", SC: "Santa Catarina", SP: "São Paulo", SE: "Sergipe", TO: "Tocantins",
};

const SEP = " · ";
const trimSep = (t: string) => t.replace(/[\s·\-–—]+$/u, "").replace(/^[\s·\-–—]+/u, "").trim();

/**
 * Separa o título do anúncio em NOME INTERNO (conta + apelido, antes do
 * separador) e TÍTULO PÚBLICO (depois). A Channex entrega
 * "<conta> <apelido> · <título público>" (ponto médio, não hífen) e o anfitrião
 * pode ter hífen — ou até " · " — dentro do próprio título público. Por isso NÃO
 * se parte por separador às cegas: se o título público já cadastrado (`name`) é
 * o final do título bruto, o nome interno é exatamente o que sobra antes dele.
 * Só sem essa referência cai no primeiro " · " (o prefixo interno quase nunca
 * contém separador; o título público, às vezes, sim).
 */
export function splitListingTitle(raw: string | null | undefined, publicName?: string | null) {
  const full = (raw ?? "").trim();
  const pub = (publicName ?? "").trim();
  if (!full) return { internal: "", publicTitle: pub };
  if (pub && full.endsWith(pub) && full.length > pub.length) {
    return { internal: trimSep(full.slice(0, full.length - pub.length)), publicTitle: pub };
  }
  const i = full.indexOf(SEP);
  if (i < 0) return { internal: "", publicTitle: pub || full };
  return { internal: full.slice(0, i).trim(), publicTitle: pub || full.slice(i + SEP.length).trim() };
}

/** Monta as 5 seções do Playbook a partir do cadastro. */
export function buildPlaybook(src: PlaybookSource): PlaybookSectionData[] {
  const p = src.property;
  const entryByKey = new Map(src.entries.map((e) => [e.field_key, e] as const));
  const noteOf = (rowId: string) => entryByKey.get(rowId)?.note ?? "";
  const entryValue = (key: string) => s(entryByKey.get(`f:${key}`)?.value);
  const addr = parseAddress(p);
  const garage = amenities(p).find((a) => a.available && /garagem|estacionamento|vaga/i.test(a.name))?.name ?? "";
  const parking = Array.isArray(p.parking_spots) && p.parking_spots.length ? String(p.parking_spots.length) : "";
  const roomsBeds = Array.isArray(p.airbnb_rooms_beds)
    ? (p.airbnb_rooms_beds as Array<Record<string, unknown>>)
        .map((r) => [s(r.room), s(r.beds)].filter(Boolean).join(": "))
        .filter(Boolean)
        .join("\n")
    : "";
  const guests = n(p.airbnb_guest_count);
  const veh = n(p.vehicles_max);
  const condo = p.in_condominium === true;
  const cin = s(p.checkin_time);
  const cinMax = s(p.checkin_time_max);
  const cout = s(p.checkout_time);

  const silence = silenceRange(p);
  const petsLine = ruleLine(p, /animais/i);
  const petsMax = petsLine?.match(/at[eé]\s+(\d+)/i)?.[1];
  const maxGuestsRule = ruleLine(p, /(m[aá]ximo de|at[eé])\s+\d+\s+h[oó]spedes/i)?.match(/(\d+)/)?.[1];
  const desc = s(p.airbnb_description_full);
  const amenityNames = amenities(p).filter((a) => a.available).map((a) => a.name);
  const listingSaysCondo =
    amenityNames.some((a) => /condom[ií]nio|porteiro|portaria/i.test(a)) || /condom[ií]nio|portaria/i.test(desc);
  const descCameraLine = desc.split("\n").find((l) => /c[aâ]mera/i.test(l))?.replace(/[\u{1F300}-\u{1FAFF}\u2600-\u27BF]/gu, "").trim() ?? "";
  const stairsText = [s(p.airbnb_safety_info), desc].join("\n").split("\n").find((l) => /elevador|escada/i.test(l) && l.length > 15)?.replace(/⚠️/g, "").trim() ?? "";
  const elevatorOrStairs =
    p.has_elevator === true ? "Com elevador" : p.has_elevator === false ? `Sem elevador${stairsText ? ` · ${stairsText}` : ""}` : stairsText;
  // Andar do imóvel é público (P): o hóspede pergunta de escada/acessibilidade antes de reservar. O número do apartamento é G.
  const floorText = floorLabel(s(p.apartment_floor));
  const elevatorText = [elevatorOrStairs, floorText ? `Andar do imóvel: ${floorText}` : ""].filter(Boolean).join("\n");
  const aptAndSpot = [cleanLocationText(s(p.apartment_number)) ? `Apto ${cleanLocationText(s(p.apartment_number))}` : "", spotsLabel(Array.isArray(p.parking_spots) ? (p.parking_spots as string[]) : null) ?? ""]
    .filter(Boolean)
    .join(" · ");
  const money = (c: unknown) => (n(c) === null ? "" : `R$ ${(Number(c) / 100).toFixed(2).replace(".", ",")}`);
  const cleaningText = [
    money(p.cleaning_price_normal_cents) || n(p.cleaning_duration_normal_minutes) !== null
      ? `Normal: ${[money(p.cleaning_price_normal_cents), n(p.cleaning_duration_normal_minutes) !== null ? `${p.cleaning_duration_normal_minutes} min` : ""].filter(Boolean).join(" · ")}`
      : "",
    money(p.cleaning_price_full_cents) || n(p.cleaning_duration_full_minutes) !== null
      ? `Completa: ${[money(p.cleaning_price_full_cents), n(p.cleaning_duration_full_minutes) !== null ? `${p.cleaning_duration_full_minutes} min` : ""].filter(Boolean).join(" · ")}`
      : "",
  ].filter(Boolean).join("\n");
  const additional = additionalRules(p);
  const safety = s(p.airbnb_safety_info);
  const cameraLine = safety.split("\n").find((l) => /c[aâ]mera/i.test(l))?.trim() ?? "";

  // Políticas e taxas vêm da Channex: os fatos normalizados do anúncio ("precos" e "cancelamento").
  const factLines = (key: string) =>
    (src.listingFacts ?? [])
      .filter((f) => f.key === key)
      .flatMap((f) => f.content.split("\n"))
      .map((l) => l.trim())
      .filter(Boolean);
  const priceLines = factLines("precos");
  const priceLine = (re: RegExp) => priceLines.find((l) => re.test(l)) ?? "";
  const cancelCategory = s(p.airbnb_cancellation_category);
  const cancellation =
    [s(p.airbnb_cancellation_policy), cancelCategory ? `Categoria: ${cancelCategory}` : ""].filter(Boolean).join("\n") ||
    factLines("cancelamento").join("\n");

  // Detalhes das comodidades vindos da API do anfitrião (fatos `comodidade_<grupo>`), abaixo dos nomes do anúncio.
  const withDetails = (base: string, group: string) => [base, ...factLines(`comodidade_${group}`)].filter(Boolean).join("\n");
  const mergeAbsent = (scrap: string, api: string[]) => {
    const have = new Set(scrap.split(" · ").map((x) => x.trim().toLowerCase()));
    const extra = api.map((l) => l.replace(/^•\s*/, "").trim()).filter((x) => x && !have.has(x.toLowerCase()));
    return [scrap, ...extra].filter(Boolean).join(" · ");
  };

  const values: Record<string, string> = {
    titulo_publico: s(p.name) || splitListingTitle(src.listingTitle, s(p.name)).publicTitle,
    tipo_de_espaco: s(p.short_description),
    descricao_completa_anuncio: s(p.airbnb_description_full),
    // Só rua e número: bairro, cidade e estado têm linha própria.
    endereco_rua_e_numero: s(p.address).split(/\s-\s/)[0].trim(),
    bairro: entryValue("bairro") || addr.district,
    cidade: [s(p.city), STATE_NAME[s(p.state).toUpperCase()] ?? s(p.state), s(p.country)].filter(Boolean).join(" · "),
    cep: entryValue("cep") || addr.cep,
    link_do_mapa: s(p.maps_url),
    imovel_em_condominio: p.in_condominium == null
      ? (listingSaysCondo ? "Sim · conforme o anúncio (condomínio/portaria)" : "")
      : condo
        ? "Sim"
        : listingSaysCondo
          ? "Não (cadastro) · atenção: o anúncio cita condomínio/portaria — confirme e ajuste"
          : "Não · sem condomínio",
    // Estacionamento da API (tipo, vagas, gratuito/pago) vem antes do nome genérico do anúncio público.
    // Números/identificadores de vaga privativa (`parking_spots`) são G: ficam em "Apartamento e vaga".
    vagas_de_garagem: factLines("comodidade_garagem").join("\n") || garage || (parking ? `${parking} vaga(s) cadastrada(s)` : ""),
    apartamento_e_vaga: aptAndSpot,
    maximo_de_veiculos: veh === null ? "" : plural(veh, "veículo", "veículos"),
    hospedes_maximo: guests === null ? "" : `${plural(guests, "hóspede", "hóspedes")} (incluindo crianças)`,
    quartos: n(p.airbnb_bedroom_count)?.toString() ?? "",
    camas: n(p.airbnb_bed_count)?.toString() ?? "",
    banheiros: n(p.airbnb_bathroom_count)?.toString() ?? "",
    distribuicao_das_camas: roomsBeds,
    nome_interno: splitListingTitle(src.listingTitle, s(p.name)).internal,
    modo_de_acesso: accessModeText(p),
    ponto_de_acesso: s(p.gate_label),
    codigo_do_portao: s(p.gate_code),
    instrucoes_do_portao: s(p.gate_instructions),
    horario_de_check_in: cin ? `A partir das ${cin}${cinMax ? ` · até as ${cinMax}` : ""}` : "",
    instrucoes_de_check_in: s(p.checkin_instructions),
    aviso_de_check_in: s(p.checkin_note),
    horario_de_check_out: cout ? `Até as ${cout}` : "",
    instrucoes_de_check_out: s(p.checkout_instructions),
    checklist_de_saida: src.checkout.map((c, i) => `${i + 1}. ${c.label}`).join("\n"),
    aviso_de_check_out: s(p.checkout_note),
    nome_da_rede_wi_fi: s(p.wifi_ssid),
    senha_do_wi_fi: s(p.wifi_password),
    climatizacao: withDetails(amenityLine(p, "climatizacao"), "climatizacao"),
    cozinha_e_sala_de_jantar: withDetails(amenityLine(p, "cozinha_e_sala_de_jantar"), "cozinha_e_sala_de_jantar"),
    entretenimento: withDetails(amenityLine(p, "entretenimento"), "entretenimento"),
    quarto_e_lavanderia: withDetails(amenityLine(p, "quarto_e_lavanderia"), "quarto_e_lavanderia"),
    banheiro: withDetails(amenityLine(p, "banheiro"), "banheiro"),
    areas_externas: factLines("comodidade_areas_externas").join("\n"),
    ausentes_no_anuncio: mergeAbsent(absentAmenities(p), factLines("comodidades_ausentes_api")),
    manuais_de_equipamentos: src.manuals.map((m) => m.title).filter(Boolean).join("\n") || entryValue("manuais_de_equipamentos"),
    // O dado estruturado da API (`quiet_hours`) vale antes de procurar a frase nas regras em texto livre.
    horario_de_silencio: factLines("horario_silencio").join(" · ") || (silence ? `${silence[0]} às ${silence[1]}` : ""),
    animais_de_estimacao: petsLine ? (/n[aã]o/i.test(petsLine) ? "Não permitidos" : `Permitidos${petsMax ? ` · até ${petsMax} animais` : ""}`) : "",
    fumar: ruleLine(p, /fumar/i) ? `Proibido${/independentemente do ambiente/i.test(additional) ? " em qualquer ambiente do imóvel" : ""}` : "",
    festas_e_eventos: rulesText(p) ? (ruleLine(p, /n[aã]o s[aã]o permitidas festas/i) ? "Não permitidos" : "Permitidos") : "",
    criancas_e_bebes: rulesText(p) ? (/n[aã]o (adequado|permitid\w*)[^\n]*crian/i.test(rulesText(p)) ? "Não permitidos" : "Permitidos") : "",
    fotografia_comercial: rulesText(p) ? (ruleLine(p, /n[aã]o [eé] permitido fotografia/i) ? "Não permitida" : "Permitida") : "",
    maximo_de_hospedes: maxGuestsRule ? plural(Number(maxGuestsRule), "hóspede", "hóspedes") : "",
    cameras_aviso_ao_hospede:
      src.listingFacts?.find((f) => /c[aâ]mera/i.test(`${f.title} ${f.content}`) && f.key.startsWith("aviso"))?.content.trim() ||
      cameraLine ||
      descCameraLine,
    texto_de_seguranca: safety,
    regras_adicionais_da_casa: additional,
    contatos_de_emergencia: src.emergency.map((c) => `${c.label}: ${c.number}`.trim()).join("\n"),
    telefone_do_anfitriao: s(p.host_phone),
    politica_de_cancelamento: cancellation,
    taxa_de_limpeza: priceLine(/^Taxa de limpeza(?! para)/i),
    taxa_hospede_adicional: [priceLine(/^Hóspedes incluídos/i), priceLine(/^Por hóspede adicional/i)].filter(Boolean).join("\n"),
    taxa_pet: priceLine(/^Taxa (de )?pet\b/i),
    taxa_de_limpeza_curta: priceLine(/^Taxa de limpeza para estadias curtas/i),
    taxa_de_gestao: priceLine(/^Taxa de (administra[cç][aã]o|gest[aã]o)/i),
    outras_taxas_do_anuncio: priceLines.filter((l) => /^Taxa /i.test(l) && !/^Taxa (de limpeza|(de )?pet\b|de administra[cç][aã]o|de gest[aã]o)/i.test(l)).join("\n"),
    descontos_do_anuncio: priceLines.filter((l) => /^Desconto (semanal|mensal)/i.test(l)).join("\n"),
    caucao: priceLine(/^Cau[cç][aã]o/i),
    checklist_de_saida_anuncio: factLines("tarefas_checkout").join("\n"),
    link_mapa_garagem: s(p.garage_maps_url),
    link_do_anuncio: s(p.airbnb_listing_url),
    elevador: elevatorText,
    avaliacao_airbnb: n(p.airbnb_rating) === null ? "" : `${n(p.airbnb_rating)} de 5`,
    como_chegar: s(p.address_note),
    ponto_da_porta: s(p.lock_label),
    codigo_da_porta: s(p.lock_code),
    instrucoes_da_porta: s(p.lock_instructions),
    estadia_e_reserva: [
      ...factLines("estadia").filter((l) => !/^De \d{4}-/.test(l)),
      factLines("estadia").some((l) => /^De \d{4}-/.test(l)) ? "Há mínimos diferentes em datas específicas (feriados e temporadas)." : "",
    ].filter(Boolean).join("\n"),
    mensagem_de_reserva: factLines("boas_vindas").join("\n"),
    limpeza_operacional: cleaningText,
  };
  for (const k of ENTRY_FIELDS) values[k] = values[k] || entryValue(k);

  const sections: PlaybookSectionData[] = [1, 2, 3, 4, 5, 6].map((num) => ({ id: `s${num}`, num, rows: [] }));
  const put = (num: number, row: PlaybookRow) => sections[num - 1].rows.push(row);

  for (const meta of PLAYBOOK_FIELDS) {
    const raw = values[meta.key] ?? "";
    const col = COLUMN_FIELDS[meta.key];
    const isList = LIST_FIELDS.has(meta.key);
    const isEntry = ENTRY_FIELDS.has(meta.key);
    const hasEntryOverride = isEntry && !!entryValue(meta.key);
    const isParts = !!partsFor(meta.key);
    // Fase 46: as tarefas de check-out do anúncio são editáveis quando o anúncio está conectado para receber alterações;
    // o texto vai ao Airbnb pela ação `update_checkout_tasks` (`savePlaybookRow`), nunca fica só no sistema.
    const listingTasks = meta.key === LISTING_CHECKOUT_TASKS_KEY && src.listingEditable === true;
    const editable = !!col || isList || isEntry || isParts || listingTasks;
    const kind: EditKind | null = isParts ? "parts" : col ? col.kind : isList || isEntry || listingTasks ? "textarea" : null;
    const empty = !raw;
    // Manuais: se a lista do guia tem itens, eles mandam — editar aqui só vale para o texto próprio.
    const editLocked = meta.key === "manuais_de_equipamentos" && src.manuals.length > 0 && !hasEntryOverride;
    put(meta.section, {
      id: `f:${meta.key}`,
      label: meta.label,
      value: empty ? EMPTY_TEXT : meta.secret ? MASK : raw,
      raw,
      empty,
      secret: meta.secret,
      copy: meta.copy && !empty,
      obs: meta.obs,
      au: (!meta.secret && entryByKey.get(`f:${meta.key}`)?.custom_audience) || meta.au,
      note: noteOf(`f:${meta.key}`),
      edit: editable && !editLocked ? kind : null,
      deletable: editable && !editLocked && (isEntry || isList || meta.key === "telefone_do_anfitriao" || meta.key === "regras_adicionais_da_casa"),
      removesRow: false,
      guideField: !!col || isList || isParts,
      ...(isParts ? { parts: partsFromProperty(meta.key, p) } : {}),
      ...(col?.options ? { options: col.options } : {}),
      ...(col?.min !== undefined ? { min: col.min } : {}),
      ...(col?.max !== undefined ? { max: col.max } : {}),
    });
  }

  // Structured rules are projections of the integration's canonical settings, not new copies.
  if (src.listingSettings) {
    const section = sections.find((sec) => sec.num === 4);
    if (section) {
      const keys = new Set(PLAYBOOK_LISTING_FIELDS.map((field) => `f:${field.key}`));
      section.rows = section.rows.filter((row) => !keys.has(row.id) && row.id !== "f:criancas_e_bebes");
      for (const field of PLAYBOOK_LISTING_FIELDS) {
        const id = `f:${field.key}`;
        const value = listingFieldValue(src.listingSettings, id);
        const empty = value === null;
        section.rows.push({
          id, label: field.label, raw: empty ? "" : String(value),
          value: empty ? EMPTY_TEXT : typeof value === "boolean" ? (value ? "Permitidos" : "Não permitidos") : String(value),
          empty, secret: false, copy: false, au: "P", note: noteOf(id),
          obs: "Regra estruturada do anúncio. Usar o valor confirmado, sem presumir permissões quando não informado.",
          edit: src.listingEditable ? (field.kind === "boolean" ? "bool" : "int") : null,
          deletable: false, removesRow: false, guideField: src.listingEditable === true,
          ...(field.kind === "boolean" ? { options: LISTING_BOOL_OPTIONS } : { min: field.min, max: field.max }),
        });
      }
    }
  }

  // Taxas, caução, hóspedes incluídos, preparação, antecedência, janela e reserva instantânea (15/12/2026): mesma
  // projeção das configurações do anúncio, editável quando o anúncio aceita alterações. A linha que já existia
  // (somente leitura) é trocada NO LUGAR; as novas entram na seção 4. Só na tela: a IA não recebe `listingSettings`.
  if (src.listingSettings) {
    const dropped = new Set<string>(LISTING_EXTRA_REPLACES.map((k) => `f:${k}`));
    for (const sec of sections) sec.rows = sec.rows.filter((r) => !dropped.has(r.id));
    // "Outras taxas" deixa de repetir as que ganharam linha própria (condomínio, resort, roupa de cama).
    const OWN_ROW = /^Taxa (comunit[aá]ria|de condom[ií]nio|de resort|de roupa de cama)/i;
    for (const sec of sections) {
      sec.rows = sec.rows.map((r) => {
        if (r.id !== "f:outras_taxas_do_anuncio" || r.empty) return r;
        const rest = r.raw.split("\n").filter((l) => !OWN_ROW.test(l)).join("\n");
        return rest ? { ...r, raw: rest, value: rest } : { ...r, raw: "", value: EMPTY_TEXT, empty: true };
      });
    }
    for (const field of PLAYBOOK_LISTING_EXTRA_FIELDS) {
      const id = `f:${field.key}`;
      const raw = listingExtraRaw(src.listingSettings, field);
      const text = listingExtraText(src.listingSettings, field);
      const row: PlaybookRow = {
        id, label: field.label, raw, value: raw ? text : EMPTY_TEXT, empty: !raw, secret: false, copy: false,
        au: (entryByKey.get(id)?.custom_audience as Audience | null | undefined) || "P", note: noteOf(id), obs: field.obs,
        edit: src.listingEditable ? (field.kind === "text" ? "textarea" : field.kind === "choice" ? "choice" : "int") : null,
        deletable: false, removesRow: false, guideField: src.listingEditable === true,
        ...(field.kind === "choice" ? { options: field.options } : field.kind === "text" ? {} : listingExtraLimits(field)),
      };
      const host = sections.find((sec) => sec.rows.some((r) => r.id === id));
      // Sem o dado estruturado, a linha antiga (texto lido do anúncio) continua como estava.
      if (host && !raw && host.rows.some((r) => r.id === id && !r.empty)) continue;
      if (host) host.rows = host.rows.map((r) => (r.id === id ? { ...row, au: r.au } : r));
      else put(4, row);
    }
    // Campos e taxas que o Airbnb expõe e que não têm linha cadastrada (16/12/2026): entram sozinhos, editáveis, e
    // saem sozinhos quando o anúncio deixa de trazê-los. Nenhum cadastro novo é necessário.
    for (const d of dynamicListingRows(src.listingSettings)) {
      put(4, {
        id: d.id, label: d.label, raw: d.raw, value: d.raw ? d.text : EMPTY_TEXT, empty: !d.raw, secret: false, copy: false,
        au: (entryByKey.get(d.id)?.custom_audience as Audience | null | undefined) || "P", note: noteOf(d.id), obs: d.obs,
        edit: src.listingEditable ? d.edit : null, deletable: false, removesRow: false, guideField: src.listingEditable === true,
        ...(d.options ? { options: d.options } : {}), ...(d.min !== undefined ? { min: d.min, max: d.max } : {}),
      });
    }
  }

  // FAQs (seção 6, "FAQ & Contatos") — uma linha por pergunta cadastrada.
  src.faqs.forEach((f) => {
    const raw = f.answer.trim();
    put(6, {
      id: `faq:${f.id}`,
      label: `FAQ · ${f.question.trim()}`,
      value: raw || EMPTY_TEXT,
      raw,
      empty: !raw,
      secret: false,
      copy: false,
      obs: FAQ_OBS,
      au: entryByKey.get(`faq:${f.id}`)?.custom_audience ?? faqAudience(f.question),
      note: noteOf(`faq:${f.id}`),
      edit: "textarea",
      deletable: true,
      removesRow: true,
    });
  });

  // Prestadores de apoio (seção 6, "FAQ & Contatos") — equipe interna.
  src.providers.forEach((pv) => {
    const cat = pv.category ? pv.category.charAt(0).toUpperCase() + pv.category.slice(1) : null;
    const raw = [cat, pv.phone, pv.email].filter((x) => x && String(x).trim()).join("\n");
    put(6, {
      id: `prov:${pv.linkId}`,
      label: `Prestador de apoio · ${pv.name}`,
      value: raw || EMPTY_TEXT,
      raw,
      empty: !raw,
      secret: false,
      copy: !!raw,
      obs: PROVIDER_OBS,
      au: "I",
      note: noteOf(`prov:${pv.linkId}`),
      edit: null,
      deletable: true,
      removesRow: true,
    });
  });

  // Linhas criadas pelo anfitrião.
  src.entries
    .filter((e) => e.field_key.startsWith("custom:"))
    .forEach((e) => {
      const raw = s(e.value);
      // credencial personalizada (`custom:cred:*`, 02/12/2026): mascarada na tela, sempre Reserva Ativa, entregue
      // ao hóspede só pela D9 (o modelo vê apenas que ela existe)
      const secret = e.field_key.startsWith(CREDENTIAL_ENTRY_KEY_PREFIX);
      put(e.section_num && e.section_num >= 1 && e.section_num <= 6 ? e.section_num : 5, {
        id: e.field_key,
        label: s(e.custom_label) || "Novo campo",
        value: !raw ? EMPTY_TEXT : secret ? MASK : raw,
        raw,
        empty: !raw,
        secret,
        copy: !!raw,
        obs: secret ? CUSTOM_SECRET_OBS : CUSTOM_OBS,
        au: secret ? "G" : (e.custom_audience ?? "I"),
        note: s(e.note),
        edit: "textarea",
        deletable: true,
        removesRow: true,
      });
    });

  // MATERIALIZAÇÃO UNIVERSAL (Fase 55, 18/12/2026, substitui o filtro antigo de `extra_channex_*`): todo fato do anúncio
  // (Channex, API do anfitrião, página pública) cujo conteúdo ainda não aparece em nenhuma linha vira linha somente
  // leitura na seção que o assunto indica (roda por último: compara com TODAS as linhas, inclusive as criadas à mão). O que já ganhou linha editável (campo dinâmico do anúncio) não se repete.
  // Credenciais nunca viram linha (D9). A tela é a montagem com as configurações do anúncio; a da IA (sem elas) fica
  // como antes, porque a IA já recebe todos os fatos direto. Regras em `playbook-residual-facts.ts`.
  const DYN_PATH = { pricing: "pricing_setting", availability: "availability_rule", booking: "booking_setting", guest: "booking_setting_guest_controls" } as const;
  const dynCovered = new Set(
    (src.listingSettings ? dynamicListingFields(src.listingSettings) : []).flatMap((d) => [`extra_channex_${DYN_PATH[d.block]}_${d.key}`, `extra_channex_live_listing_${DYN_PATH[d.block]}s_${d.key}`]),
  );
  for (const r of residualListingRows(src.listingFacts ?? [], sections.flatMap((sec) => sec.rows), dynCovered, { screen: !!src.listingSettings })) {
    put(r.section, {
      id: r.id, label: r.label, value: r.value, raw: r.value, empty: false, secret: false, copy: false, au: r.au,
      note: noteOf(r.id), obs: r.obs, edit: null, deletable: false, removesRow: false,
    });
  }

  return sections;
}

export function matchesQuery(row: PlaybookRow, q: string): boolean {
  const needle = q.trim().toLowerCase();
  if (!needle) return true;
  // Segredo mascarado: o valor real nunca entra na busca.
  const hay = `${row.label} ${row.secret ? "" : row.value} ${row.obs} ${row.note ?? ""} ${AUDIENCE_LABEL[row.au]}`.toLowerCase();
  return hay.includes(needle);
}

/**
 * Regra de abertura: a tela SEMPRE abre tudo recolhido e só uma seção fica
 * aberta por vez; dentro da seção ativa, quantas linhas quiser podem ficar abertas.
 */
export function toggleRow(open: string[], id: string): string[] {
  return open.includes(id) ? open.filter((x) => x !== id) : [...open, id];
}
export function toggleSection(current: string | null, id: string): string | null {
  return current === id ? null : id;
}
