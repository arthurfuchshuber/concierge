/**
 * DIFERENÇAS ENTRE O DOSSIÊ E O AIRBNB (28/12/2026): nome de cada campo e o atalho para a tela do Airbnb em que ele
 * é editado. A Channex não grava conteúdo do anúncio (Wi-Fi, instruções, endereço, fotos, comodidades; resposta do
 * suporte de 28/12/2026, previsão 2027), então para esses campos o caminho é a pessoa abrir a tela certa e ajustar.
 * Puro e seguro para o navegador.
 */
import { HOUSE_MANUAL_KEY } from "@/lib/listing-latest-wins";

type Info = { label: string; path: string };

const ARRIVAL = "arrival";
const DETAILS = "details";

const FIELDS: Record<string, Info> = {
  wifi_ssid: { label: "Nome da rede Wi-Fi", path: `${ARRIVAL}/wifi-details` },
  wifi_password: { label: "Senha do Wi-Fi", path: `${ARRIVAL}/wifi-details` },
  checkin_instructions: { label: "Instruções de check-in", path: `${ARRIVAL}/check-in-method` },
  checkout_instructions: { label: "Instruções de check-out", path: `${ARRIVAL}/checkout-instructions` },
  address_note: { label: "Como chegar", path: `${ARRIVAL}/directions` },
  maps_url: { label: "Link do mapa", path: `${ARRIVAL}/directions` },
  [HOUSE_MANUAL_KEY]: { label: "Manual da casa", path: `${ARRIVAL}/house-manual` },
  name: { label: "Título do anúncio", path: `${DETAILS}/title` },
  short_description: { label: "Tipo de espaço", path: `${DETAILS}/property-type` },
  airbnb_description_full: { label: "Descrição", path: `${DETAILS}/description` },
  airbnb_amenities: { label: "Comodidades", path: `${DETAILS}/amenities` },
  airbnb_house_rules: { label: "Regras da casa", path: `${DETAILS}/house-rules` },
  airbnb_safety_info: { label: "Segurança do hóspede", path: `${DETAILS}/guest-safety` },
  airbnb_guest_count: { label: "Número de hóspedes", path: `${DETAILS}/number-of-guests` },
  airbnb_bedroom_count: { label: "Quartos", path: `${DETAILS}/property-type` },
  airbnb_bed_count: { label: "Camas", path: `${DETAILS}/property-type` },
  airbnb_bathroom_count: { label: "Banheiros", path: `${DETAILS}/property-type` },
  airbnb_rooms_beds: { label: "Cômodos e camas", path: `${DETAILS}/photo-tour` },
  gallery_images: { label: "Fotos", path: `${DETAILS}/photo-tour` },
  hero_image_url: { label: "Foto de capa", path: `${DETAILS}/photo-tour` },
  address: { label: "Endereço", path: `${DETAILS}/location` },
  city: { label: "Cidade", path: `${DETAILS}/location` },
  state: { label: "Estado", path: `${DETAILS}/location` },
  country: { label: "País", path: `${DETAILS}/location` },
  lat: { label: "Localização no mapa", path: `${DETAILS}/location` },
  lng: { label: "Localização no mapa", path: `${DETAILS}/location` },
  apartment_number: { label: "Número da unidade", path: `${DETAILS}/location` },
  apartment_floor: { label: "Andar", path: `${DETAILS}/property-type` },
  in_condominium: { label: "Fica em condomínio", path: `${DETAILS}/property-type` },
  parking_spots: { label: "Vaga de garagem", path: `${DETAILS}/location` },
  checkin_time: { label: "Horário de check-in", path: `${DETAILS}/house-rules` },
  checkin_time_max: { label: "Check-in até", path: `${DETAILS}/house-rules` },
  checkout_time: { label: "Horário de check-out", path: `${DETAILS}/house-rules` },
  airbnb_cancellation_category: { label: "Política de cancelamento", path: `${DETAILS}/cancellation-policy` },
  airbnb_cancellation_policy: { label: "Política de cancelamento", path: `${DETAILS}/cancellation-policy` },
  airbnb_instant_booking: { label: "Reserva instantânea", path: `${DETAILS}/instant-book` },
  airbnb_rating: { label: "Nota do anúncio", path: DETAILS },
};

/** Campos que a conexão envia ao Airbnb (os demais só mudam na tela do Airbnb). */
export const WRITABLE_COLUMNS: readonly string[] = ["checkin_time", "checkin_time_max", "checkout_time", "airbnb_cancellation_category", "airbnb_instant_booking"];

export function divergenceLabel(column: string): string {
  return FIELDS[column]?.label ?? "Informação do anúncio";
}

/** Tela do editor de anúncios do Airbnb onde o campo é alterado; sem anúncio numérico, não há atalho. */
export function airbnbEditorUrl(listingId: string | null | undefined, column: string): string | null {
  const id = String(listingId ?? "");
  if (!/^\d{5,}$/.test(id)) return null;
  return `https://www.airbnb.com.br/hosting/listings/editor/${id}/${FIELDS[column]?.path ?? DETAILS}`;
}

export type ListingDivergenceItem = {
  column: string;
  label: string;
  /** Valor no Dossiê e no Airbnb; `null` quando é segredo ou não cabe em uma linha. */
  dossier: string | null;
  airbnb: string | null;
  secret: boolean;
  since: string;
  /** Não foi possível saber qual lado é o mais recente. */
  ambiguous: boolean;
  /** O Airbnb recusou o envio automático. */
  refused: boolean;
  url: string | null;
};

export type ListingDivergenceProperty = { propertyId: string; name: string; items: ListingDivergenceItem[] };

export function divergenceBannerMessage(properties: number, items: number): string {
  const what = items === 1 ? "1 informação diferente" : `${items} informações diferentes`;
  const where = properties === 1 ? "em 1 imóvel" : `em ${properties} imóveis`;
  return `O Dossiê tem ${what} do Airbnb ${where}. Vale a mais recente; o que o Airbnb não deixa enviar precisa ser ajustado lá.`;
}
