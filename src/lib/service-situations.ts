// Situações da aba Serviços (Dashboard › Financeiro) — tipos e helpers puros,
// usados no cliente e no servidor.
//
// As quatro do sistema (Limpeza, Manutenção, Danos, Outras Situações) não têm lápis nem
// lixeira. As demais são criadas pelo usuário ("Adicionar situação").
export type SystemSituationKey = "cleaning" | "maintenance" | "damage" | "other";

export const SYSTEM_SITUATIONS: ReadonlyArray<{
  key: SystemSituationKey;
  name: string;
  detail: string;
}> = [
  { key: "cleaning", name: "Limpeza", detail: "Nova limpeza de um imóvel ou reserva" },
  { key: "maintenance", name: "Manutenção", detail: "Reparo ou serviço no imóvel" },
  { key: "damage", name: "Danos", detail: "Cobrança por dano causado" },
  { key: "other", name: "Outras Situações", detail: "Outra situação financeira" },
];

export type ServiceSituation = {
  /** Chave do sistema ou uuid da situação própria. */
  id: string;
  name: string;
  detail: string | null;
  system: boolean;
};

export const SITUATION_NAME_MAX = 60;
export const SITUATION_DETAIL_MAX = 300;

const LOWER_WORDS = new Set(["de", "da", "do", "das", "dos", "e"]);

/** "troca de lampada e fechadura" → "Troca de Lampada e Fechadura". */
export function titleCaseSituation(raw: string): string {
  const words = raw.trim().replace(/\s+/g, " ").split(" ").filter(Boolean);
  return words
    .map((w, i) => {
      const lw = w.toLocaleLowerCase("pt-BR");
      if (i > 0 && LOWER_WORDS.has(lw)) return lw;
      return lw.charAt(0).toLocaleUpperCase("pt-BR") + lw.slice(1);
    })
    .join(" ");
}

export function isSystemSituation(id: string): id is SystemSituationKey {
  return SYSTEM_SITUATIONS.some((s) => s.key === id);
}

/** Uma ocorrência de serviço (não-limpeza) concluída — alimenta tabela do dia. */
export type ExtraServiceItem = {
  id: string;
  date: string;
  propertyId: string;
  propertyName: string;
  ownerName: string | null;
  ownerPhone: string | null;
  ownerPhoneCountry: string | null;
  situation: string;
  situationName: string;
  title: string;
  priceCents: number | null;
  concludedAt: string | null;
  doneByName: string | null;
  /** Setor do prestador (categoria do cadastro), ex.: "Manutenção". */
  doneByRole?: string | null;
  logId: string | null;
  reservationId: string | null;
};

/** Minúsculas e sem acento, para comparar nomes digitados pelo usuário ("LIMPEZA", "límpeza"). */
function foldPt(v: string): string {
  return v.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("pt-BR");
}

/**
 * Serviço extra que, na prática, é uma LIMPEZA (Fase 24, 09/12/2026): situação própria cujo nome tem
 * "limpeza" (ex.: "Limpeza Personalizada") ou título com "limpeza". Ele continua sendo um extra (cartões
 * "Serviços Extras", situação própria selecionável, mapa financeiro) e, além disso, entra junto das limpezas
 * quando o filtro de situação é "Limpeza". A situação do sistema "cleaning" nunca chega aqui (o servidor
 * já a separa).
 */
export function isCleaningLikeExtra(item: Pick<ExtraServiceItem, "situation" | "situationName" | "title">): boolean {
  if (item.situation === "cleaning") return false;
  return foldPt(item.situationName).includes("limpeza") || foldPt(item.title).includes("limpeza");
}
