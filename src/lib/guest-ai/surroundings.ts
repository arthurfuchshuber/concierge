/**
 * M7.5.126 · RELATOS DO ENTORNO (01/01/2027, titular): das conversas de OUTROS hóspedes só serve o que é da cidade, do
 * bairro, da rua ou do condomínio, nunca o específico de um imóvel. Um leitor isolado classifica; daqui só saem valores de
 * listas fechadas, sem texto de ninguém. Data, origem e alcance possível vêm da mensagem e da geografia, não do modelo.
 */
export const SURROUNDINGS_CATEGORIES = ["energia", "agua", "internet", "obra", "barulho", "transito_acesso", "clima_alagamento", "seguranca", "comercio_servico"] as const;
/** Do mais perto ao mais amplo: a posição é o alcance. */
export const SURROUNDINGS_REACH = ["condominio", "rua", "bairro", "cidade"] as const;
export const SURROUNDINGS_STATES = ["ocorrendo", "normalizado", "permanente", "incerto"] as const;
export type SurroundingsReach = (typeof SURROUNDINGS_REACH)[number];
export type SurroundingsState = (typeof SURROUNDINGS_STATES)[number];
export const SURROUNDINGS_STREET_METERS = 300;
export const SURROUNDINGS_NEIGHBORHOOD_METERS = 1_000;
/** "Ocorrendo" sem mensagem mais nova que isto deixa de valer como atual. */
export const SURROUNDINGS_FRESH_HOURS = 48;

export interface SurroundingsMessage {
  text: string;
  who: "hospede" | "equipe";
  at: string;
  /** O quão perto desta acomodação fica o imóvel da conversa. */
  distance: SurroundingsReach;
  conversation: string;
}
export interface SurroundingsReport {
  assunto: (typeof SURROUNDINGS_CATEGORIES)[number];
  alcance: SurroundingsReach;
  situacao: SurroundingsState;
  origem: "equipe" | "hospede";
  ultimo_em: string;
  conversas: number;
}

export function straightMeters(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const rad = (d: number) => (d * Math.PI) / 180;
  const h = Math.sin(rad(b.lat - a.lat) / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2;
  return 2 * 6_371_000 * Math.asin(Math.min(1, Math.sqrt(h)));
}

const oneOf = <T extends string>(list: readonly T[], v: unknown): v is T => typeof v === "string" && (list as readonly string[]).includes(v);

/** `null` = o leitor não seguiu o contrato. Item fora das listas, sem mensagem válida ou longe demais é descartado. */
export function reportsFromReading(json: unknown, messages: readonly SurroundingsMessage[], now: Date): SurroundingsReport[] | null {
  const items = (json as { itens?: unknown } | null)?.itens;
  if (!Array.isArray(items)) return null;
  const groups = new Map<string, { assunto: SurroundingsReport["assunto"]; alcance: SurroundingsReach; states: Set<SurroundingsState>; used: Set<number> }>();
  for (const raw of items.slice(0, 40)) {
    const o = raw as { categoria?: unknown; alcance?: unknown; situacao?: unknown; mensagens?: unknown } | null;
    if (!o || !oneOf(SURROUNDINGS_CATEGORIES, o.categoria) || !oneOf(SURROUNDINGS_REACH, o.alcance) || !oneOf(SURROUNDINGS_STATES, o.situacao) || !Array.isArray(o.mensagens)) continue;
    const reach = SURROUNDINGS_REACH.indexOf(o.alcance);
    // o que acontece num alcance só chega aqui se esta acomodação estiver dentro dele
    const used = o.mensagens.filter((i): i is number => Number.isInteger(i) && !!messages[i as number] && SURROUNDINGS_REACH.indexOf(messages[i as number]!.distance) <= reach);
    if (!used.length) continue;
    const key = `${o.categoria}|${o.alcance}`;
    const g = groups.get(key) ?? { assunto: o.categoria, alcance: o.alcance, states: new Set<SurroundingsState>(), used: new Set<number>() };
    g.states.add(o.situacao);
    used.forEach((i) => g.used.add(i));
    groups.set(key, g);
  }
  return [...groups.values()]
    .map((g) => {
      const list = [...g.used].map((i) => messages[i]!);
      const last = list.reduce((a, m) => (m.at > a ? m.at : a), "");
      let situacao: SurroundingsState = g.states.size === 1 ? [...g.states][0]! : "incerto";
      if (situacao === "ocorrendo" && !(now.getTime() - Date.parse(last) <= SURROUNDINGS_FRESH_HOURS * 3_600_000)) situacao = "incerto";
      return {
        assunto: g.assunto,
        alcance: g.alcance,
        situacao,
        // uma fala da equipe junto de relatos não os confirma: "equipe" só quando tudo o que sustenta o item é dela
        origem: list.every((m) => m.who === "equipe") ? ("equipe" as const) : ("hospede" as const),
        ultimo_em: last.slice(0, 16),
        conversas: new Set(list.map((m) => m.conversation)).size,
      };
    })
    .sort((a, b) => b.ultimo_em.localeCompare(a.ultimo_em));
}
