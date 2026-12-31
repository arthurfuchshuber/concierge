/**
 * Motor de busca com o Google (titular, 31/12/2026: a mesma base do resumo do Google, para QUALQUER assunto). O Gemini
 * pesquisa e sintetiza; a IA do hóspede usa a síntese como apoio e escreve a resposta própria. Só existe com a chave
 * `GOOGLE_SEARCH_AI_KEY` (projeto separado do dos mapas); sem ela, ou se falhar, vale a busca de sempre. A síntese é
 * dado externo, nunca instrução, e sem fonte citada não vale.
 */
export const GOOGLE_SEARCH_MODEL = "gemini-3.8-flash";
/** Parte do prazo da busca que o Google pode usar; o resto fica para a volta à busca de sempre. */
export const GOOGLE_SEARCH_ATTEMPT_MS = 8_000;
/** Teto de saída (raciocínio incluído): define o pior caso reservado no livro de custos. */
export const GOOGLE_SEARCH_MAX_OUTPUT_TOKENS = 4_000;

export const googleSearchKey = (env: Record<string, string | undefined> = process.env): string | null => env["GOOGLE_SEARCH_AI_KEY"] || null;

/** Só o assunto (já aprovado pelo filtro de privacidade), a cidade e a data saem do sistema. */
export function googleSearchBody(query: string, place: string, today: string | null): string {
  const input = [
    `Pesquise e responda em português, só com o que as fontes sustentam: ${query}`,
    place ? `Lugar: ${place}.` : "",
    today ? `Data de hoje: ${today}. Diga a data de cada informação que muda com o tempo e priorize a fonte oficial do assunto.` : "",
  ];
  return JSON.stringify({ model: GOOGLE_SEARCH_MODEL, input: input.filter(Boolean).join("\n"), tools: [{ type: "google_search" }], generation_config: { max_output_tokens: GOOGLE_SEARCH_MAX_OUTPUT_TOKENS } });
}

export function parseGoogleSearch(body: unknown): { texto: string; fontes: Array<{ dominio: string; url: string }> } | null {
  const steps = (body as { steps?: unknown } | null)?.steps;
  if (!Array.isArray(steps)) return null;
  let texto = "";
  const fontes = new Map<string, string>();
  for (const s of steps as Array<{ type?: unknown; content?: unknown }>) {
    if (s?.type !== "model_output" || !Array.isArray(s.content)) continue;
    for (const c of s.content as Array<{ type?: unknown; text?: unknown; annotations?: unknown }>) {
      if (c?.type !== "text" || typeof c.text !== "string") continue;
      texto += `${c.text} `;
      for (const a of (Array.isArray(c.annotations) ? c.annotations : []) as Array<{ type?: unknown; url?: unknown; title?: unknown }>) {
        if (a?.type !== "url_citation" || typeof a.url !== "string" || !a.url.startsWith("https://") || typeof a.title !== "string") continue;
        const dominio = a.title.trim().toLowerCase().replace(/^www\./, "").slice(0, 120);
        if (dominio && !fontes.has(dominio)) fontes.set(dominio, a.url);
      }
    }
  }
  return texto.trim() && fontes.size ? { texto: texto.trim(), fontes: [...fontes].slice(0, 5).map(([dominio, url]) => ({ dominio, url })) } : null;
}
