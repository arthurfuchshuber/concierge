/**
 * FATOS DO DIA DO MESMO PRÉDIO (31/12/2026, titular: aproveitar, no prédio, o que a equipe já respondeu hoje). Puro.
 *
 * Quando a fala da equipe informa algo de agora que vale para o prédio todo, fica guardado um fato curto, sem pessoa,
 * sem unidade e sem código. Por poucas horas, as outras unidades comprovadamente do mesmo prédio o recebem.
 */
export const BUILDING_FACT_EVENT = "guest_ai.building_fact";
export const BUILDING_FACT_HOURS = 6;
export const BUILDING_FACT_MAX = 5;
/** M7.5.129: fato que vale só para a acomodação de que a equipe falou; chega apenas às outras conversas dela. */
export const BUILDING_FACT_OWN_SCOPE = "imovel";

/** Chave de reversão: `off` não guarda nem entrega. */
export const buildingFactsEnabled = (env: Record<string, string | undefined> = process.env) => env["GUEST_AI_BUILDING_FACTS"] !== "off";

/** Código de porta (inclusive com * ou #), telefone, e-mail ou documento nunca viram fato do prédio. */
export const unsafeBuildingFact = (text: string) => /\d(?:[\s.-]?\d){3,}|\d\s*[*#]|[*#]\s*\d|@/.test(text);

export function buildingFactStatement(f: { kind: string; text: string; at: string }, now: Date): string {
  const minutes = Math.max(0, Math.round((now.getTime() - Date.parse(f.at)) / 60_000));
  const age = minutes < 60 ? `há ${minutes} min` : `há ${Math.round(minutes / 60)} h`;
  return (
    `Informado pela equipe ${age} a outra conversa deste mesmo prédio: ${f.kind.trim()}. ${f.text.trim()} ` +
    "Vale para o prédio, não para o interior desta acomodação. Use só se for o assunto desta pessoa; sobre o mesmo ponto, o mais recente vale. " +
    "Sobre este prédio, pesa mais que a situação da cidade; notícia ou marca anterior a este aviso não o desmente. " +
    "Nunca cite outros hóspedes ou unidades; se o relato desta pessoa não bater com isto, trate como caso dela."
  ).replace(/\s+/g, " ");
}

export function ownFactStatement(f: { kind: string; text: string; at: string }, now: Date): string {
  const minutes = Math.max(0, Math.round((now.getTime() - Date.parse(f.at)) / 60_000));
  const age = minutes < 60 ? `há ${minutes} min` : `há ${Math.round(minutes / 60)} h`;
  return (
    `Informado pela equipe ${age} a outra conversa sobre esta mesma acomodação: ${f.kind.trim()}. ${f.text.trim()} ` +
    "Pesa mais que notícia ou marca da cidade; um aviso mais recente da equipe, como o de que normalizou, substitui este. " +
    "Se a pessoa pergunta por isso, quer reservar ou está chegando enquanto vale, conte com gentileza e não convide como se estivesse tudo normal. " +
    "Nunca cite outros hóspedes."
  ).replace(/\s+/g, " ");
}
