import type { SupabaseClient } from "@supabase/supabase-js";

export type EngagementSectionEvent = {
  id: string;
  property_id: string;
  section: string;
  guest_name: string | null;
  guest_phone: string | null;
  created_at: string;
};

const EVENT_PAGE_SIZE = 1000;
const MAX_TENTATIVAS = 3;

const espera = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Falha temporária do banco (fila de conexões cheia) — vale tentar de novo. */
function eTemporario(msg: string): boolean {
  const m = msg.toLowerCase();
  return (
    m.includes("connection pool") ||
    m.includes("timed out") ||
    m.includes("timeout") ||
    m.includes("too many connections")
  );
}

/**
 * The Data API caps each response at 1,000 rows even when a larger limit is
 * requested. Engagement events must therefore be read page by page; otherwise
 * older, less frequent events such as `checkin-lido` disappear from cards.
 *
 * AS PÁGINAS SAEM JUNTAS (29/12/2026): a primeira traz também o total exato e as demais são pedidas todas ao
 * mesmo tempo. Uma atrás da outra, 5 páginas somavam 17 s na abertura do painel (medido no app publicado).
 *
 * Uma falha temporária do banco não pode derrubar o painel inteiro: tentamos de
 * novo algumas vezes e, se ainda assim falhar, devolvemos o que já foi lido (as páginas seguidas a partir da
 * primeira; depois de uma página que faltou nada entra, para a lista nunca ter um buraco no meio).
 */
export async function fetchEngagementSectionEvents(
  supabase: SupabaseClient,
  propertyIds: string[],
  sections: string[],
): Promise<EngagementSectionEvent[]> {
  if (propertyIds.length === 0 || sections.length === 0) return [];

  type Page = { rows: EngagementSectionEvent[] | null; total: number | null; erro: string };
  const lerPagina = async (from: number, comTotal: boolean): Promise<Page> => {
    let ultimoErro = "";
    for (let tentativa = 1; tentativa <= MAX_TENTATIVAS; tentativa++) {
      const { data, error, count } = await supabase
        .from("guide_section_events")
        .select("id, property_id, section, guest_name, guest_phone, created_at", comTotal ? { count: "exact" } : {})
        .in("property_id", propertyIds)
        .in("section", sections)
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .range(from, from + EVENT_PAGE_SIZE - 1);

      if (!error) return { rows: (data ?? []) as EngagementSectionEvent[], total: count ?? null, erro: "" };
      ultimoErro = error.message;
      if (!eTemporario(ultimoErro) || tentativa === MAX_TENTATIVAS) break;
      await espera(250 * tentativa);
    }
    return { rows: null, total: null, erro: ultimoErro };
  };
  const falhou = (p: Page): EngagementSectionEvent[] | null => {
    if (p.rows) return null;
    if (eTemporario(p.erro)) {
      console.error("[engagement-events] banco indisponível, seguindo com dados parciais:", p.erro);
      return [];
    }
    throw new Error(p.erro);
  };

  const primeira = await lerPagina(0, true);
  const semPrimeira = falhou(primeira);
  if (semPrimeira) return semPrimeira;
  const rows: EngagementSectionEvent[] = [...(primeira.rows ?? [])];
  if (rows.length < EVENT_PAGE_SIZE) return rows;

  // Sem total informado, segue página a página como antes (nunca presume que acabou).
  if (primeira.total === null) {
    for (let from = EVENT_PAGE_SIZE; ; from += EVENT_PAGE_SIZE) {
      const p = await lerPagina(from, false);
      if (falhou(p)) return rows;
      rows.push(...(p.rows ?? []));
      if ((p.rows ?? []).length < EVENT_PAGE_SIZE) return rows;
    }
  }

  const inicios: number[] = [];
  for (let from = EVENT_PAGE_SIZE; from < primeira.total; from += EVENT_PAGE_SIZE) inicios.push(from);
  const demais = await Promise.all(inicios.map((from) => lerPagina(from, false)));
  for (const p of demais) {
    if (falhou(p)) return rows;
    rows.push(...(p.rows ?? []));
  }
  return rows;
}
