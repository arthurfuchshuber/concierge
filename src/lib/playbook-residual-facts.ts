/**
 * MATERIALIZAÇÃO UNIVERSAL DOS FATOS DO ANÚNCIO NO DOSSIÊ (Fase 55, 18/12/2026). Puro.
 *
 * Todo fato que o anúncio traz (Channex, API do anfitrião, página pública) e que ainda não aparece em nenhuma linha
 * do Dossiê vira linha SOMENTE LEITURA, na seção que o assunto indica. Nada fica escondido no JSON bruto.
 *
 * Regras:
 *  - fato já mostrado por linhas próprias (horários, regras estruturadas, comodidades por grupo, mensagem de reserva…)
 *    não se repete; nos demais, cada linha do fato que já aparece numa linha do Dossiê é retirada e só o RESTO vira
 *    linha (sem duplicar o que a pessoa já vê);
 *  - credencial nunca vira linha (D9): chave ou linha com senha, PIN, código de acesso/porta/portão/fechadura sai;
 *  - rótulo sempre em português: fato `extra_*` sem tradução completa sai como "Outro dado do anúncio";
 *  - audiência: a mesma que a IA já usa para o fato (`listingFactAudience`);
 *  - a IA (montagem sem `screen`) já recebe TODOS os fatos do anúncio direto (`normalizePropertyDossier`, item 2):
 *    ali só entram, como antes da Fase 55, os `extra_channex_*` de calendário/estadia/preço/taxa, para a procedência
 *    e a deduplicação do que a IA lê não mudarem;
 *    "Diária base"/"Diária de fim de semana" (Preço Básico, só na tela) ficam como Equipe Interna, que a IA não lê.
 */
import { dynamicFactAudience, dynamicLabelPt } from "@/lib/airbnb-host-api";
import type { Audience } from "@/lib/playbook-catalog";

export type ListingFact = { key: string; title: string; content: string };
export type ResidualRow = {
  id: string;
  label: string;
  value: string;
  au: Audience;
  obs: string;
  section: number;
};

/** Fatos cujo conteúdo o Dossiê já mostra em linhas próprias, com texto reescrito (não dá para comparar linha a linha). */
export const FACTS_SHOWN_BY_ROWS: ReadonlySet<string> = new Set([
  "identificacao", // título público, nome interno, cidade e capacidade têm linhas próprias (e o título traz o prefixo interno)
  "horarios", // Horário de Check-In / Checkout
  "boas_vindas", // Mensagem de reserva
  "tarefas_checkout", // Instruções de Check-out do Anúncio
  "horario_silencio", // Horário de silêncio
  "comodidades_ausentes_api", // Ausentes no anúncio
  "comodidade_climatizacao",
  "comodidade_cozinha_e_sala_de_jantar",
  "comodidade_entretenimento",
  "comodidade_quarto_e_lavanderia",
  "comodidade_banheiro",
  "comodidade_areas_externas",
  "comodidade_garagem",
]);

/** Linhas de fatos estruturados que as linhas do Dossiê já mostram (com outro texto). */
const COVERED_LINE: Record<string, RegExp> = {
  regras: /^(Crianças|Bebês|Animais de estimação|Festas e eventos|Fumar)\s*:/i,
  precos:
    /^(Taxa |Desconto (semanal|mensal)|Cau[cç][aã]o|Hóspedes incluídos|Por hóspede adicional)/i,
};
/** Preço Básico e diária de fim de semana: são da ferramenta de preços; a IA nunca os recebe (recorte 4). */
const PRICE_REFERENCE_LINE = /^(Di[aá]ria base|Di[aá]ria de fim de semana)\s*:/i;

/** Mesmo conjunto de `listing-normalized.ts` (teste confere): só quem reservou recebe. */
const RESERVATION_ONLY_FACTS: ReadonlySet<string> = new Set([
  "como_chegar",
  "instrucoes_checkin",
  "tarefas_checkout",
  "manual_casa_anuncio",
]);
export function residualFactAudience(key: string): "P" | "G" {
  if (key.startsWith("extra_")) return dynamicFactAudience(key);
  return RESERVATION_ONLY_FACTS.has(key) ? "G" : "P";
}

/** Credencial (D9): nunca vira linha, nem pela chave nem pelo texto. */
const CREDENTIAL_KEY = /(^|_)(senha|password|passcode|pin|secret|segredo|code|codigo|token)(_|$)/i;
const CREDENTIAL_LINE =
  /\b(senha|password|passcode|pin)\b|c[oó]digo\s+(de\s+acesso|da\s+porta|do\s+port[aã]o|da\s+fechadura|do\s+cofre)|\bdoor\s+code\b|\bgate\s+code\b/i;

/** Ordem: antigo filtro da seção 4 (preserva o lugar das linhas que já existiam), depois o assunto. */
const OLD_SECTION4 =
  /day_of_week|turnover|nights|stay|lead_time|notice|availability|calendar|restriction|price|pricing|fee|discount|deposit|los_/i;
const SECTION_BY_SUBJECT: Array<[number, RegExp]> = [
  [5, /limpeza|cleaning|housekeep|lixo|trash|energia|utilit|manuten|maintenance/i],
  [
    2,
    /check_?in|check_?out|checkin|checkout|chegada|sa[ií]da|trajeto|como_chegar|direction|route|acesso|access|lock|gate|port[aã]o|elevador|elevator|instrucoes/i,
  ],
  [
    3,
    /comodidade|amenit|wi_?fi|wireless|internet|manual|equipamento|tv|cozinha|kitchen|onde_dormir|cama|bed/i,
  ],
  [
    4,
    /regra|rule|cancel|pol[ií]tica|policy|preco|price|taxa|fee|desconto|discount|deposit|cau[cç][aã]o|noite|night|estadia|stay|reserva|booking|instant|pet|animal|fumar|smok|festa|event|crian|child|infant|beb[eê]|seguran|safety|c[aâ]mera|camera|aviso|silencio|quiet|imposto|tax/i,
  ],
];
export function residualSection(key: string, title: string): number {
  if (key.startsWith("extra_channex_") && OLD_SECTION4.test(key)) return 4;
  const hay = `${key} ${title}`;
  for (const [num, re] of SECTION_BY_SUBJECT) if (re.test(hay)) return num;
  return 1;
}

/** Id estável: `extra_channex_*` mantém o id antigo (`f:<chave>`, notas já gravadas continuam); o resto ganha prefixo próprio. */
export const RESIDUAL_FACT_PREFIX = "f:anuncio_fato__";
export function residualRowId(key: string): string {
  return key.startsWith("extra_channex_") ? `f:${key}` : `${RESIDUAL_FACT_PREFIX}${key}`;
}

const GENERIC_LABEL = "Outro dado do anúncio";
const ORIGIN_SUFFIX = /\s*\((?:Channex|Airbnb|an[uú]ncio Airbnb|p[aá]gina p[uú]blica)\)\s*$/i;
export function residualLabel(f: ListingFact): string {
  if (f.key.startsWith("extra_")) return dynamicLabelPt(f.key) ?? GENERIC_LABEL;
  return f.title.replace(ORIGIN_SUFFIX, "").trim() || GENERIC_LABEL;
}

const OBS =
  "Dado do anúncio, somente leitura, lido automaticamente do Airbnb. Para mudar, altere no anúncio. A IA deve usar só como referência do que está configurado no anúncio.";
const OBS_PRICE =
  "Preço de referência do anúncio, definido pela ferramenta de preços. Só para a equipe: a IA não informa este valor.";

const norm = (l: string) =>
  l
    .replace(/^\s*(?:[•·\-*]|\d+[.)])\s*/, "")
    .replace(/\s+/g, " ")
    .replace(/[.;:,\s]+$/, "")
    .trim()
    .toLowerCase();

/** Linhas do Dossiê como texto comparável (cada linha e cada item "a · b"). */
function coverage(rows: Array<{ raw: string; empty: boolean }>) {
  const lines = new Set<string>();
  const parts: string[] = [];
  for (const r of rows) {
    if (r.empty || !r.raw) continue;
    for (const piece of r.raw.split(/\n| · /)) {
      const n = norm(piece);
      if (n) lines.add(n);
    }
    parts.push(norm(r.raw.replace(/\n/g, " ")));
  }
  return { lines, text: parts.join(" | ") };
}

/**
 * Linhas residuais dos fatos do anúncio. `rows` = todas as linhas já montadas do Dossiê; `covered` = chaves
 * `extra_channex_*` que já ganharam linha editável; `screen` = montagem da tela (com as configurações do anúncio).
 */
export function residualListingRows(
  facts: ListingFact[],
  rows: Array<{ id: string; raw: string; empty: boolean }>,
  covered: ReadonlySet<string>,
  opts: { screen: boolean },
): ResidualRow[] {
  const cov = coverage(rows);
  const taken = new Set(rows.map((r) => r.id));
  const out: ResidualRow[] = [];
  const seenKeys = new Set<string>();
  for (const f of facts) {
    if (!f || typeof f.key !== "string" || typeof f.content !== "string") continue;
    if (
      seenKeys.has(f.key) ||
      FACTS_SHOWN_BY_ROWS.has(f.key) ||
      covered.has(f.key) ||
      CREDENTIAL_KEY.test(f.key)
    )
      continue;
    if (!opts.screen && !(f.key.startsWith("extra_channex_") && OLD_SECTION4.test(f.key))) continue;
    seenKeys.add(f.key);
    const id = residualRowId(f.key);
    if (taken.has(id)) continue;
    const dynamic = f.key.startsWith("extra_");
    const keep: string[] = [];
    const reference: string[] = [];
    for (const line of f.content.split(/\r?\n/)) {
      const t = line.trim();
      if (!t || CREDENTIAL_LINE.test(t)) continue;
      if (PRICE_REFERENCE_LINE.test(t)) {
        if (opts.screen) reference.push(t);
        continue;
      }
      if (COVERED_LINE[f.key]?.test(t)) continue;
      // Fato `extra_*` é chave → valor ("Sim", "3"): o valor sozinho não prova que já está na tela.
      if (!dynamic) {
        const n = norm(t);
        if (cov.lines.has(n) || (n.length >= 24 && cov.text.includes(n))) continue;
      }
      keep.push(t);
    }
    const section = residualSection(f.key, f.title);
    if (keep.length) {
      out.push({
        id,
        label: residualLabel(f),
        value: keep.join("\n"),
        au: residualFactAudience(f.key),
        obs: OBS,
        section,
      });
    }
    if (reference.length) {
      out.push({
        id: `${RESIDUAL_FACT_PREFIX}${f.key}__referencia`,
        label: "Preço de referência do anúncio",
        value: reference.join("\n"),
        au: "I",
        obs: OBS_PRICE,
        section: 4,
      });
    }
  }
  return out;
}
