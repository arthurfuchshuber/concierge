/**
 * PROJEÇÕES EXPLÍCITAS de `properties` e demais tabelas.
 *
 * Regra de ouro: NUNCA `select("*")` em tabela com credenciais, e NUNCA carregar
 * uma senha para depois removê-la do objeto. Cada finalidade tem a sua lista de
 * colunas; as senhas só existem em `PROPERTY_CREDENTIAL_COLUMNS`, usada
 * exclusivamente por `fetchSensitiveCredentials` (que exige um `CredentialGrant`).
 * `data-boundary.test.ts` prova: nenhuma outra lista contém coluna sensível e
 * todas as colunas existem no banco real.
 */

/** Colunas de `properties` que carregam segredo ou texto que pode embuti-lo. NUNCA em projeção comum. */
export const SENSITIVE_PROPERTY_COLUMNS = [
  "lock_code",
  "gate_code",
  "wifi_password",
  "pin_code",
  "access_codes_pin",
  "lock_instructions",
  "gate_instructions",
] as const;

/** 1) Identificação do escopo (validação do turno). Sem nenhum dado do imóvel além do necessário. */
export const PROPERTY_SCOPE_COLUMNS = ["id", "owner_id", "name", "city", "country", "checkin_time", "checkout_time"] as const;

/** 2) Informações PÚBLICAS do imóvel (audiência P). */
export const PROPERTY_PUBLIC_COLUMNS = ["id", "name", "short_description", "city", "state", "country"] as const;

/**
 * Saída da IA (14/11/2026): campos usados para resolver `[[info:...]]` e `[[tag:...]]` no texto que vai ao canal.
 * NENHUMA coluna de segredo (senhas e instruções de acesso só pelo `CredentialGrant`). Endereço, telefone e
 * instruções de chegada só são usados com a D9 autorizando (`outbound-text.ts`).
 */
export const PROPERTY_OUTBOUND_TAG_COLUMNS = [
  "slug",
  "checkin_time",
  "checkin_time_max",
  "checkout_time",
  "checkout_time_min",
  "wifi_ssid",
  "host_name",
  "house_rules",
  "checkout_instructions",
  "marketplace_links",
  "address",
  "host_phone",
  "checkin_instructions",
] as const;

/** Seções do guia (UX-7): só para saber se a seção existe; nenhum valor sai da leitura. */
export const GUIDE_SECTION_PROPERTY_COLUMNS = [
  "slug",
  "published",
  "checkin_time",
  "address",
  "checkin_instructions",
  "wifi_ssid",
  "checkout_time",
  "checkout_instructions",
] as const;

/** 3) Operacionais (audiência G): só com reserva ativa. */
export const PROPERTY_OPERATIONAL_COLUMNS = ["address", "lat", "lng"] as const;

/**
 * Colunas que alimentam o construtor do Dossiê (`buildPlaybook`) SEM credenciais.
 * As linhas de senha/instruções de acesso do Dossiê ficam vazias de propósito.
 */
export const PROPERTY_DOSSIER_COLUMNS = [
  "id",
  "name",
  "short_description",
  "airbnb_description_full",
  "address",
  "city",
  "state",
  "country",
  "lat",
  "lng",
  "maps_url",
  "garage_maps_url",
  "address_note",
  "lock_label",
  "in_condominium",
  "apartment_number",
  "apartment_floor",
  "vehicles_max",
  "access_mode",
  "gate_label",
  "checkin_instructions",
  "checkin_note",
  "checkout_instructions",
  "checkout_note",
  "wifi_ssid",
  "house_rules",
  "host_phone",
  "airbnb_rating",
  "airbnb_guest_count",
  "airbnb_bedroom_count",
  "airbnb_bed_count",
  "airbnb_bathroom_count",
  "airbnb_rooms_beds",
  "airbnb_amenities",
  "airbnb_house_rules",
  "airbnb_cancellation_policy",
  "airbnb_safety_info",
  "airbnb_listing_url",
  "airbnb_cancellation_category",
  "checkin_time",
  "checkin_time_max",
  "checkout_time",
  "parking_spots",
  "has_elevator",
] as const;

/** 4) CREDENCIAIS — só `fetchSensitiveCredentials`, só com `CredentialGrant`. */
export const PROPERTY_CREDENTIAL_COLUMNS = [
  "lock_code",
  "gate_code",
  "pin_code",
  "wifi_password",
  "access_mode",
  "lock_instructions",
  "gate_instructions",
  "lock_label",
  "gate_label",
] as const;

/**
 * Modalidade de acesso (`fetchAccessMethod`): só EXISTÊNCIA destas colunas decide se o imóvel tem entrada autônoma.
 * O extrator de cadastro da equipe usa a mesma lista para avisar quando um código novo muda a modalidade.
 */
export const ACCESS_EXISTENCE_COLUMNS = ["lock_code", "gate_code", "pin_code", "lock_instructions", "gate_instructions"] as const;

/**
 * CREDENCIAIS PERSONALIZADAS DO DOSSIÊ (02/12/2026, GOVERNANCE.md Pilar 8): linha de `property_playbook_entries` com
 * chave `custom:cred:<chave>` guarda um segredo sem coluna própria (código do alarme, senha do portão dos fundos).
 * Nunca entra no conhecimento do modelo (só a existência); o valor só sai por `fetchSensitiveCredentials` (D9).
 */
export const CREDENTIAL_ENTRY_PREFIX = "custom:cred:";
export const CREDENTIAL_ENTRY_COLUMNS = ["field_key", "value", "custom_label"] as const;

export const CONVERSATION_COLUMNS = ["id", "property_id", "guest_session_id", "guest_name", "status", "reservation_id"] as const;
/**
 * B2.4 — estado do atendimento humano da conversa (só leitura; preparado para integração, sem
 * loader instalado). `handoff_reason` é texto da equipe: passa pelo FreeTextGuard antes do prompt.
 */
export const CONVERSATION_OWNERSHIP_COLUMNS = ["id", "status", "assigned_to", "handoff_reason", "handoff_urgency", "handoff_at", "resolved_at", "ai_paused", "paused_until"] as const;
export const MESSAGE_COLUMNS = ["id", "conversation_id", "role", "sender_type", "channel", "is_internal_note", "created_at"] as const;

/**
 * IA · VISÃO — mensagens do hóspede com IMAGEM. Única projeção do módulo com o caminho do anexo no
 * storage: usada só por `data/guest-images.server.ts`, que baixa a foto pelo acesso de leitura restrito ao
 * bucket `chat-attachments` (`client.server.ts`). O caminho nunca vai ao prompt, a log nem ao resultado.
 */
/**
 * MEMÓRIA DO HÓSPEDE — âncoras de identidade da reserva do turno: só a conta do hóspede na OTA e os
 * telefones, extraídos de `guest_contacts` por caminho JSON (nada de nome, e-mail, código, valores).
 * Usada só por `data/guest-profile.server.ts`; os valores nunca vão ao prompt.
 */
export const GUEST_PROFILE_ANCHOR_COLUMNS = [
  "id",
  "property_id",
  "ota_guest_id:guest_contacts->>ota_guest_id",
  "phones:guest_contacts->phones",
] as const;

/** Perfil do hóspede: só contagens, última saída e notas de hospitalidade (sem nome, telefone ou conta). */
export const GUEST_PROFILE_COLUMNS = ["canonical_id", "tenant_id", "stay_count", "last_stay_checkout", "behavioral_notes"] as const;
export const GUEST_IDENTITY_COLUMNS = ["canonical_id", "kind", "value", "status"] as const;

export const GUEST_IMAGE_MESSAGE_COLUMNS = [
  "id",
  "conversation_id",
  "role",
  "sender_type",
  "is_internal_note",
  "created_at",
  "attachment_type",
  "attachment_path",
  "attachment_size_bytes",
] as const;
/** Sem `guest_contacts` (telefone/PII) nem valores financeiros. */
export const RESERVATION_COLUMNS = ["id", "property_id", "status", "source", "checkin_date", "checkout_date"] as const;
/** Calendário (11/11/2026): só para achar DATAS citadas pelo hóspede da própria conversa; o texto não vai ao modelo por aqui. */
/**
 * Portfólio (12/11/2026, sugestão de outro imóvel do anfitrião): só identificação pública e link do anúncio.
 * Das configurações do anúncio, SÓ a regra de disponibilidade (mínimo de noites, horizonte), por caminho JSON:
 * nada de mensagem de boas-vindas, preços, taxas ou dados de conta.
 */
export const PORTFOLIO_PROPERTY_COLUMNS = ["id", "name", "city", "owner_id", "owner_contact_id", "archived_at", "airbnb_listing_url", "airbnb_guest_count", "airbnb_bedroom_count"] as const;
/** Detalhe PÚBLICO do anúncio para a ferramenta de portfólio (Frente 2, 01/12/2026): banheiros e comodidades. */
export const PORTFOLIO_DETAIL_COLUMNS = ["id", "owner_id", "airbnb_bathroom_count", "airbnb_amenities"] as const;
/**
 * Visão de complexo (03/12/2026, caso Murilo): unidades da MESMA conta no mesmo endereço. O endereço só agrupa (nunca
 * vai ao modelo); nome e descrição curta são públicos.
 */
export const COMPLEX_PROPERTY_COLUMNS = ["id", "owner_id", "name", "short_description", "address", "city", "archived_at"] as const;
/** M7.5.82 · acomodação oferecida: o endereço só serve para ser barrado no texto; nunca vai ao modelo. */
export const OFFERED_LISTING_PROPERTY_COLUMNS = ["id", "owner_id", "name", "address", "city", "archived_at"] as const;
/** Só os fatos do anúncio: o bruto do canal não é lido. */
export const OFFERED_LISTING_SELECT = "property_id, airbnb_listing_id, synced_at, sync_paused_at, not_found_at, facts:normalized->facts";
export const LISTING_STAY_RULE_COLUMNS = [
  "property_id",
  "airbnb_listing_id",
  "channex_channel_id",
  "sync_paused_at",
  "not_found_at",
  "availability_rule:raw_settings->availability_rule",
  // leitura ao vivo do Airbnb: vale por cima da cópia do canal (`effectiveListingSettings`)
  "live_availability_rules:raw_settings->live_listing->availability_rules",
] as const;
/**
 * Restrições do calendário DINÂMICO por data (M7.5.5, caso T.): espelho do Channex/Airbnb/PriceLabs gravado por
 * `calendar-import.server.ts`. Só as regras de estadia e o horário da sincronização: sem preço nem disponibilidade.
 */
export const CALENDAR_RESTRICTION_COLUMNS = ["property_id", "rate_plan_id", "date", "min_stay", "closed_to_arrival", "closed_to_departure", "stop_sell", "synced_at"] as const;
export const CALENDAR_GUEST_TEXT_COLUMNS = ["id", "conversation_id", "role", "sender_type", "is_internal_note", "content", "created_at"] as const;
/** Modalidade de cancelamento DA RESERVA (playbook de cancelamento, 10/11/2026). Sem valores nem contatos. */
export const RESERVATION_CANCELLATION_COLUMNS = ["id", "property_id", "checkin_date", "checkout_date", "cancellation_policy_category", "is_non_refundable", "created_at", "occupancy", "ota_name", "guest_hint", "language:raw_payload->customer->>language", "platform_facts:ota_reservation_facts"] as const;
/**
 * Dados da plataforma (01/12/2026): a IA lê SÓ `ota_reservation_facts`, já classificado na importação
 * (`reservation-dynamic-facts.ts`). A reserva bruta do Airbnb (`ota_reservation`) e o restrito
 * (`ota_reservation_restricted`: credenciais e valores) NUNCA entram em projeção deste módulo.
 */
export const RESERVATION_PLATFORM_FORBIDDEN_COLUMNS = ["ota_reservation", "ota_reservation_restricted", "ota_reviews"] as const;
/** Cards da operação da reserva (previsões de chegada/saída e status), sem dados de limpeza ou custo. */
export const RESERVATION_CARD_COLUMNS = ["kind", "status", "arrival_time_override", "arrival_date_override", "arrival_time_source", "late_checkout_time", "late_checkout_approved_at", "late_checkout_by", "done_at", "reservation_id", "property_id"] as const;
export const ARRIVAL_STATUS_COLUMNS = [
  "kind",
  "status",
  "done_at",
  "concluded_at",
  "arrival_time_override",
  "arrival_date_override",
  "arrival_time_source",
  "reservation_id",
  "log_id",
  "credentials_released_at",
  "credentials_released_by",
  "late_checkout_time",
  "late_checkout_approved_at",
  "late_checkout_by",
] as const;
export const ACCESS_LOG_COLUMNS = ["id", "property_id", "checkin_date"] as const;
/** G2 · ações operacionais: estado do card (sem preço, limpeza ou autores). Usada só por `data/ops-state.server.ts`. */
export const OPS_CARD_COLUMNS = ["kind", "status", "done_at", "arrival_time_override", "arrival_time_source", "muted_until", "late_checkout_time", "late_checkout_approved_at", "reservation_id", "note"] as const;
/** G2 · limites oficiais de horário do imóvel (mesmos do formulário do guia). */
export const OPS_PROPERTY_TIME_COLUMNS = ["id", "owner_id", "checkin_time", "checkin_time_max", "checkout_time", "checkout_time_min"] as const;
export const LISTING_COLUMNS = ["property_id", "normalized", "synced_at"] as const;
export const FAQ_COLUMNS = ["id", "question", "answer"] as const;
export const CHECKOUT_ITEM_COLUMNS = ["id", "label"] as const;
export const EMERGENCY_COLUMNS = ["id", "label", "number"] as const;
export const ENTRY_COLUMNS = ["id", "field_key", "value", "note", "custom_label", "custom_audience", "section_num"] as const;

// ─────────────── B2.2 — Dossiê multipropriedade ───────────────

/** Identidade e posse do imóvel (autorização por imóvel: dono = tenant, não arquivado). */
export const PROPERTY_ACCESS_COLUMNS = ["id", "owner_id", "archived_at"] as const;
/** Manuais COM descrição e referências de imagem. */
export const MANUAL_DOSSIER_COLUMNS = ["id", "title", "description", "body", "images"] as const;
/**
 * Recomendações "Aqui pertinho" do guia (Google Maps / Google Meu Negócio é a fonte da verdade). FORA de
 * propósito: `distance_text`, `image_url`, `place_id`, `last_synced_at`. `distance_meters`, `walk_minutes` e
 * `drive_minutes` só são usados quando `distance_kind = 'route'` (trajeto medido pelo servidor no Google Maps;
 * Pilar 2, 06/11/2026) — com qualquer outra procedência a IA não recebe distância nem tempo.
 */
export const RECOMMENDATION_PUBLIC_COLUMNS = [
  "id",
  "property_id",
  "scope",
  "name",
  "category",
  "type",
  "rating",
  "user_ratings_total",
  "distance_meters",
  "distance_kind",
  "walk_minutes",
  "drive_minutes",
  "opening_hours",
  "maps_url",
  "note",
  "position",
] as const;

/** Junta as colunas na forma aceita por `.select()`. Recusa "*" e lista vazia. */
export function cols(list: readonly string[]): string {
  if (list.length === 0 || list.includes("*")) throw new Error("projeção inválida");
  return list.join(", ");
}

/** Chaves do Dossiê que NUNCA entram no conhecimento comum (podem conter ou apontar para segredo). */
export const CREDENTIAL_ROW_KEYS: ReadonlySet<string> = new Set([
  "codigo_do_portao",
  "codigo_da_porta",
  "senha_do_wi_fi",
  "instrucoes_do_portao",
  "instrucoes_da_porta",
  "senhas_temporarias_por_reserva",
  "fechadura_eletronica",
  "bateria_da_fechadura",
]);

// ─────────────── B3.2 — loaders reais (somente leitura) ───────────────

/** Cartão de estadia para o R6 com `id` (liga o histórico) e imóvel; sem credenciais. */
export const STAY_AUTH_CARD_COLUMNS = ["id", "property_id", ...ARRIVAL_STATUS_COLUMNS] as const;
/** Histórico do R6 em `audit_logs`: só ação, entidade e instante (sem metadata, ip, e-mail). */
export const STAY_AUTH_AUDIT_COLUMNS = ["id", "action", "entity_id", "created_at"] as const;
/** Imóvel para fuso com origem declarada e horário oficial (sem nada sensível). */
export const PROPERTY_TIMEZONE_COLUMNS = ["id", "owner_id", "country", "state", "checkin_time", "checkout_time"] as const;
/** Identidade de envio (B2.5): anúncios, gêmeos, contas — só as colunas do contrato. */
export const SENDER_LISTING_COLUMNS = ["property_id", "owner_id", "airbnb_listing_id", "channex_channel_id", "channex_property_id"] as const;
export const SENDER_TWIN_COLUMNS = ["owner_id", "property_id", "primary_listing_id", "twin_listing_id", "twin_channex_property_id", "status"] as const;
export const SENDER_ACCOUNT_COLUMNS = ["owner_id", "channex_channel_id", "status"] as const;
/** Preferência do anfitrião (`airbnb_sender_pref`): só os campos usados, por caminho JSON. */
export const SENDER_PREF_SELECT = "channex_id, owner_id:payload->>owner_id, channel_id:payload->>channel_id, updated_at:payload->>updated_at";

// ─────────────── Guia Digital × IA (06/11/2026): eventos da cidade e recomendações do Google Maps ───────────────

/** Cidade do imóvel (para os eventos da Home do guia). Posse conferida pelo `owner_id`. */
export const PROPERTY_CITY_COLUMNS = ["id", "owner_id", "city", "country"] as const;
/** Situação regional ATIVA (26/11/2026): só o que a IA precisa (sem autor nem conversa). */
/** Fatos do dia do mesmo prédio: o endereço só serve para comprovar o prédio e nunca vai ao modelo. */
export const BUILDING_PROPERTY_COLUMNS = ["id", "owner_id", "city", "address"] as const;
export const BUILDING_FACT_COLUMNS = ["id", "property_id", "metadata", "created_at"] as const;
export const REGIONAL_SITUATION_COLUMNS = ["id", "city", "kind", "neighborhoods", "ai_text", "starts_at", "expires_at"] as const;
/**
 * Origem geográfica do imóvel para as ferramentas de consulta (lugares e rotas, 07/11/2026): coordenadas do
 * cadastro e localidade. Nada além disso (sem endereço, sem credenciais). Posse conferida pelo `owner_id`.
 */
export const OWN_PLACE_COLUMNS = ["id", "owner_id", "name", "lat", "lng", "archived_at"] as const;
// M7.5.126 · consulta a qualquer acomodação da conta: o endereço só serve para barrar linha que o repita (nunca sai)
export const PORTFOLIO_UNIT_COLUMNS = ["id", "owner_id", "name", "address", "archived_at", "checkin_time", "checkout_time", "airbnb_guest_count", "airbnb_bedroom_count", "airbnb_bathroom_count", "airbnb_amenities"] as const;
// M7.5.126 · conversas do MESMO hóspede em outras reservas: só o que foi dito, sem quem atendeu, anexo ou canal
export const SAME_GUEST_MESSAGE_COLUMNS = ["id", "conversation_id", "role", "sender_type", "content", "created_at", "is_internal_note", "delivery_status"] as const;
// M7.5.126 · relatos do entorno: o endereço e o ponto só servem para medir a proximidade, nunca saem
export const SURROUNDINGS_PROPERTY_COLUMNS = ["id", "owner_id", "name", "short_description", "address", "city", "state", "country", "lat", "lng", "archived_at"] as const;
export const SURROUNDINGS_CONVERSATION_COLUMNS = ["id", "property_id", "reservation_id", "guest_session_id", "last_message_at"] as const;
export const PROPERTY_ORIGIN_COLUMNS = ["id", "owner_id", "lat", "lng", "city", "state", "country"] as const;
/** Edição gravada do feed "O que rola na cidade" (mesma tabela que a Home lê). */
export const CITY_NEWS_COLUMNS = ["items", "date"] as const;
/** Grupo de referências compartilhado entre guias (mesma resolução do guia público). */
export const CITY_REFERENCE_GROUP_COLUMNS = ["group_id"] as const;
/**
 * Referências da cidade exibidas no Explorar do guia (Google Maps). SEM coordenadas e sem endereço: a
 * distância delas não é calculada por rota para cada imóvel, então a IA não recebe distância nenhuma.
 */
export const CITY_REFERENCE_PUBLIC_COLUMNS = [
  "id",
  "property_id",
  "group_id",
  "type",
  "category",
  "name",
  "note",
  "rating",
  "user_ratings_total",
  "opening_hours",
  "maps_url",
  "display_order",
] as const;

/**
 * Documento Vivo (Etapa 4, aprendizado contínuo): só entradas APROVADAS do imóvel do turno. Fora: dono,
 * evidências, quem decidiu e notas de revisão (nada disso vai ao modelo).
 */
export const LIVING_DOCUMENT_COLUMNS = ["id", "property_id", "category", "statement", "source", "decided_at", "evidence_refs"] as const;
