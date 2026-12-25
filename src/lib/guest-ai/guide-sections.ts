/**
 * UX-7: SEÇÕES DO GUIA que existem naquele imóvel (puro). Entram no contexto como fato, só no chat do guia, e a IA
 * decide se apontar uma delas ajuda. O código confere apenas se a seção existe.
 */
import type { StayPhase } from "@/lib/guest-ai/types";

export const GUIDE_SECTION_KEYS = [
  "chegada",
  "saida",
  "residencia",
  "explorar",
  "faq",
  "emergencias",
] as const;
export type GuideSectionKey = (typeof GUIDE_SECTION_KEYS)[number];

const ABOUT: Readonly<Record<GuideSectionKey, { nome: string; conteudo: string }>> = {
  chegada: { nome: "Chegada", conteudo: "endereço, horário e instruções de chegada" },
  saida: { nome: "Saída", conteudo: "horário e instruções de saída" },
  residencia: { nome: "Residência", conteudo: "manual dos aparelhos e ambientes" },
  explorar: { nome: "Explorar", conteudo: "recomendações de lugares" },
  faq: { nome: "Perguntas frequentes", conteudo: "perguntas frequentes do imóvel" },
  emergencias: { nome: "Emergências", conteudo: "contatos de emergência" },
};

/** Depois da saída, o guia esconde o que é do imóvel e da estadia. */
const HIDDEN_AFTER_STAY: ReadonlySet<GuideSectionKey> = new Set(["chegada", "saida", "residencia"]);

export function visibleGuideSections(
  present: readonly GuideSectionKey[],
  phase: StayPhase,
): GuideSectionKey[] {
  return GUIDE_SECTION_KEYS.filter(
    (k) => present.includes(k) && !(phase === "post_checkout" && HIDDEN_AFTER_STAY.has(k)),
  );
}

export function guideSectionsFact(sections: readonly GuideSectionKey[]): Record<string, unknown> {
  return { secoes: sections.map((k) => ({ atalho: `[[tag:${k}]]`, ...ABOUT[k] })) };
}
