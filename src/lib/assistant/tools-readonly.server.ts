// FERRAMENTAS DE CONSULTA DO COPILOTO (02/12/2026, fase 1): Dossiê, Channex, fiscal, clima, agenda pessoal.
// Todas só LEEM e usam o cliente DA PESSOA (RLS): o que o acesso dela não alcança volta vazio e com a orientação de
// que pode ser falta de acesso. Nenhuma devolve segredo (senha de fechadura, portão, Wi-Fi, PIN): essas colunas nem são
// selecionadas. Nenhuma importa o cliente administrativo (`assistant-governance.test.ts` confere).
// (Comentários de linha de propósito: bloco longo em `src/lib/` entra na base do Assistente do Painel.)
import { loadPaidManagementFees } from "./management-side.server";
import { withPiiRedaction } from "./pii-redaction";
import {
  fromDbError,
  hitLimit,
  limitedRows,
  PARTIAL_READ_NOTE,
  toolError,
  TRUNCATION_NOTE,
} from "./tool-errors";
import {
  buildDamageOccurrences,
  countDamageBySituation,
  damageListSlice,
  DAMAGE_MAX_DAYS,
  DAMAGE_READ_LIMIT,
  daysBetweenIso,
  loadDamageLinks,
  nextDayIso,
  rankDamageByProperty,
  type DamageRecordRow,
} from "./damage-portfolio";
import { financialAccess, paidItems, paidRange, PAID_LIST_MAX, PAID_READ_LIMIT, type PaidRow } from "./paid-costs";
import type { AgentTool } from "@/lib/llm/gateway.server";
import type { AssistantToolContext } from "./tools.server";
import { byMonth, fetchListingEarnings, sumEarnings } from "@/lib/listing-earnings";
import { buildMultiPropertyTools } from "./tools-multi-property.server";
import { buildDisputeDossier } from "./dispute-dossier";
import { COMPLEX_PROPERTY_COLUMNS } from "@/lib/guest-ai/data/projections";
import { publicPropertyTitle } from "@/lib/guest-ai/data/public-title";
import { cleanTextFields, fetchTextCleaner } from "@/lib/guest-ai/data/credentials.server";
import { periodFactValue, type CalendarRow, type PeriodAssessment } from "@/lib/guest-ai/calendar-occupancy";
import { assessStayAcrossProperties } from "@/lib/stay-restrictions.server";
import { loadSamePlace } from "@/lib/guest-ai/data/same-place.server";
import { buildPropertyComplex } from "@/lib/guest-ai/property-complex";
import { SAME_PLACE_READING, samePlaceFactValue } from "@/lib/guest-ai/same-place";
import {
  DOSSIER_SECTIONS,
  readAssistantDossier,
  parseContinuation,
  renderAssistantDossier,
  type DossierSection,
} from "./dossier-reader.server";
import {
  consolidateFinance,
  receitaPorAnuncio,
  BLOCKED_STATUS,
  filterProperties,
  freeNightsByProperty,
  groupComplexes,
  loadPanorama,
  norm,
  occupancyByProperty,
  describeProperty,
  complexKey,
  periodWindow,
  todayInSaoPaulo,
  PERIODOS,
  PORTFOLIO_COLUMNS,
  type Periodo,
  type PropertyRow,
} from "./portfolio-360";
import {
  ledgerTotals,
  reconcileProperty,
  repasseLiquido,
  totaisDoExtrato,
  type ReconcileReservation,
} from "./finance-reconcile";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyClient = { from: (t: string) => any; rpc: (fn: string, args: Record<string, unknown>) => any };

const schema = (props: Record<string, unknown>, required: string[]) => ({
  type: "object",
  additionalProperties: false,
  properties: props,
  required,
});

// Teto de linhas que o servidor do banco pode impor sozinho; leitura cheia = ocupação não confirmada.
// Acima disto o período é uma consulta de ocupação, não uma estadia.
const STAY_MAX_NIGHTS = 31;

// O período como uma estadia, nas mesmas palavras da IA do hóspede. Quem não é o titular não enxerga o calendário do
// anúncio (RLS), e ausência de linha não se distingue de falta de acesso: sem o calendário, nunca sai "sim".
function stayAsOne(p: PeriodAssessment) {
  const semCalendario = !p.dynamicState || p.dynamicState === "ausente";
  const { entrada: _e, saida: _s, noites: _n, noites_status: _ns, ...fato } = periodFactValue(p);
  if (!semCalendario) return fato;
  return {
    ...fato,
    ...(p.bookable === "sim" ? { reservavel_neste_anuncio: "desconhecido" } : {}),
    regras_de_estadia_no_calendario:
      "não vi o calendário do anúncio para essa data: o mínimo é o da regra geral, só como referência",
  };
}

const STAYS_READ_LIMIT = 1000;

const NO_ACCESS_HINT =
  "Vazio pode ser falta de acesso desta pessoa a esse dado, não ausência dele: diga isso com naturalidade.";

// Colunas do Dossiê que NÃO são segredo. Senha, código de portão/fechadura, PIN e Wi-Fi ficam de fora de propósito.
export const DOSSIER_SAFE_COLUMNS = [
  "id",
  "name",
  "address",
  "address_note",
  "city",
  "state",
  "apartment_number",
  "apartment_floor",
  "in_condominium",
  "has_elevator",
  "parking_spots",
  "maps_url",
  "host_name",
  "checkin_time",
  "checkin_time_max",
  "checkout_time",
  "checkout_time_min",
  "checkin_instructions",
  "checkin_note",
  "checkout_instructions",
  "checkout_note",
  "house_rules",
  "wifi_ssid",
  "gate_label",
  "lock_label",
  "access_mode",
  "cleaning_duration_minutes",
].join(", ");

export function wmoLabel(code: number | null | undefined): string {
  if (code == null) return "—";
  if (code === 0) return "céu limpo";
  if (code <= 3) return "parcialmente nublado";
  if (code <= 48) return "neblina";
  if (code <= 57) return "garoa";
  if (code <= 67) return "chuva";
  if (code <= 77) return "neve";
  if (code <= 82) return "pancadas de chuva";
  return "tempestade";
}

// Regras operacionais simples e explícitas sobre o clima (limiares conservadores, informados na resposta).
export function weatherAlerts(day: {
  precipMm: number;
  windKmh: number;
  code: number | null;
}): string[] {
  const out: string[] = [];
  if (day.precipMm >= 5) out.push("chuva relevante: evite serviço externo, telhado e piscina");
  if (day.windKmh >= 40) out.push("vento forte: evite trabalho em altura e áreas abertas");
  if ((day.code ?? 0) >= 95) out.push("tempestade prevista: reagende vistoria externa");
  return out;
}

export function buildReadOnlyAssistantTools(ctx: AssistantToolContext): AgentTool[] {
  // Fase 48: nenhuma consulta devolve CPF/CNPJ, Pix, senhas ou telefone completo ao modelo.
  return [
    ...buildReadOnlyAssistantToolsRaw(ctx).map(withPiiRedaction),
    ...buildMultiPropertyTools(ctx).map(withPiiRedaction),
  ];
}

// M7.5.51: a mesma leitura e a mesma regra da IA de hóspedes, só com imóveis que a pessoa enxerga e da mesma conta.
// `reserved: true` de propósito: segurar equipamento e manutenção protege o hóspede sem reserva; aqui quem lê é a equipe,
// que já vê esses dados na unidade vizinha.
async function samePlaceFor(db: AnyClient, id: string, visibleIds: readonly string[]): Promise<Record<string, unknown>> {
  const failed = { mesmo_local: { estado: "nao_lido" } };
  try {
    const { data, error } = await db.from("properties").select(COMPLEX_PROPERTY_COLUMNS.join(", ")).in("id", [...visibleIds]).is("archived_at", null).limit(501);
    if (error || !Array.isArray(data)) return failed;
    const rows = data as Array<{ id: string; owner_id: string; name: string | null; short_description: string | null; address: string | null; city: string | null }>;
    const self = rows.find((r) => r.id === id);
    if (!self) return {};
    const unit = (r: (typeof rows)[number]) => ({ id: r.id, name: publicPropertyTitle(r.name), shortDescription: r.short_description, address: r.address, city: r.city });
    const read = await loadSamePlace(db, id, buildPropertyComplex(unit(self), rows.filter((r) => r.owner_id === self.owner_id).map(unit)), { reserved: true });
    if (read.status === "unavailable") return failed;
    if (read.status !== "available") return {};
    const clean = await fetchTextCleaner(db, [id, ...read.place.units.map((u) => u.id)]);
    const place = { ...read.place, lines: cleanTextFields(read.place.lines, ["text"], clean) };
    return { mesmo_local: { como_ler: `As frases ${SAME_PLACE_READING}.`, ...samePlaceFactValue(place) } };
  } catch {
    return failed;
  }
}

const LISTING_RULE =
  "Casa com anúncio gêmeo: faturamento e repasse são de cada anúncio; mostre os anúncios separados. O total da casa soma os dois uma vez e só serve para a visão do proprietário. Livro-caixa e taxa de gestão são da casa.";
const EARNINGS_NOTES = [
  "faturamento, comissão e repasse do canal vêm do extrato dos canais, pelo DIA DO PAGAMENTO, com canceladas de valor retido, danos, devoluções e ajustes",
  "aReceber = reservas confirmadas com check-in no período que o canal ainda não pagou; fora dos totais",
  "aindaPorConfirmar = parte dos totais que o canal avisou que pagou e o arquivo dele ainda não trouxe",
  "semRegistroNoExtrato = reservas que o canal já devia ter pago e não estão no extrato: não são recebidas nem a receber, falta importar o arquivo do canal",
  "totaisCompletos = false: diga que o total está incompleto e por quê (veja avisos), nunca o apresente como fechado",
];

/** Fonte única do faturamento. Os totais ficam em reais; outra moeda vira aviso, nunca soma. */
async function readEarnings(db: AnyClient, propertyIds: string[], de: string, ate: string) {
  const { rows, denied, error } = await fetchListingEarnings(db, propertyIds, de, ate);
  const semPermissao = propertyIds.length > 0 && denied.length === propertyIds.length;
  const outras = [...new Set(rows.map((r) => r.currency).filter((c) => c !== "BRL"))];
  const brl = rows.filter((r) => r.currency === "BRL");
  const e = sumEarnings(brl);
  return {
    erro: error
      ? fromDbError(error, "leitura", "o faturamento")
      : semPermissao
        ? toolError("sem_permissao", "Esta pessoa não tem permissão para ver valores financeiros.")
        : null,
    rows: brl,
    avisos: [
      ...(outras.length ? [`há valores em ${outras.join(", ")} fora destes totais`] : []),
      ...(denied.length ? [`${denied.length} imóvel(is) sem permissão financeira: fora destes totais`] : []),
      ...(e.unrecorded.reservations
        ? [`${e.unrecorded.reservations} reserva(s) sem registro no extrato: falta importar o arquivo do canal, o total está incompleto`]
        : []),
      ...(e.host_unknown
        ? [`${e.host_unknown} reserva(s) só com a cota do coanfitrião: a parte do anfitrião é desconhecida, o total está incompleto`]
        : []),
    ],
  };
}

/** Nota do Airbnb de cada anúncio, só em casa com gêmeo; sem gêmeo ou sem leitura, `null`. */
async function listingRatings(db: AnyClient, propertyId: string) {
  const [twins, property] = await Promise.all([
    db.from("channex_twin_links").select("primary_title, twin_title, airbnb_rating").eq("property_id", propertyId).eq("status", "active").limit(20),
    db.from("properties").select("airbnb_rating").eq("id", propertyId).limit(1),
  ]);
  const rows = (twins.data ?? []) as Array<{ primary_title: string | null; twin_title: string | null; airbnb_rating: number | null }>;
  if (twins.error || property.error || rows.length === 0) return null;
  const nota = (v: unknown) => (v == null ? "nota ainda não lida" : Number(v));
  return [
    { anuncio: rows[0]!.primary_title, gemeo: false, nota: nota(property.data?.[0]?.airbnb_rating) },
    ...rows.map((t) => ({ anuncio: t.twin_title, gemeo: true, nota: nota(t.airbnb_rating) })),
  ];
}

function buildReadOnlyAssistantToolsRaw(ctx: AssistantToolContext): AgentTool[] {
  const db = ctx.supabase as unknown as AnyClient;
  const visible = new Set(ctx.propertyIds);
  const notVisible = {
    erro: "Imóvel fora do alcance desta pessoa (ou inexistente).",
    orientacao: NO_ACCESS_HINT,
  };

  return [
    {
      name: "consultar_dossie",
      description:
        "Lê o Dossiê de UM imóvel. Sempre devolve o cadastro (endereço, horários de check-in/out, instruções, regras da casa, estacionamento, acesso só por rótulo), a capacidade, as divergências entre fontes e a lista de seções. Em `secoes`, peça já as que a pergunta exige: campos_do_dossie (o que a equipe preencheu, inclusive campos internos, checklist de saída e emergência), anuncio (tudo o que o anúncio informa), avaliacoes, perguntas_frequentes, manuais, regras_de_reserva (mínimo de noites GERAL do anúncio, o de uma data vem em `estadiaInteira` de `consultar_portfolico_comparativo`; antecedência em HORAS, janela, animais, reserva instantânea), precos_do_anuncio (taxas declaradas; nunca o total nem a diária de uma data), divergencias, cadastro (só para texto longo que não coube no cadastro). Seção com `secao_incompleta`: leia o resto passando `continuar_em` como veio, ou pule a um item por `itens`; se não ler, diga que está incompleta. Item com `parte` continua na parte seguinte. `lido_em_parte` = uma fonte da seção não pôde ser comprovada. `ambiguo` = há mais de um anúncio ligado ao imóvel. Estado `nao_visivel` = esta pessoa não enxerga; `nao_lido` e `desconhecido` = não deu para saber: nunca responda que não existe. `trecho_protegido` = havia uma senha ou código no texto. `mesmo_local` = o que as outras unidades do mesmo endereço declaram. Data livre é do calendário, não daqui. NÃO devolve senhas nem códigos (para isso, `consultar_credenciais_imovel`). Use `listar_imoveis` antes para achar o id.",
      parameters: schema(
        {
          propertyId: { type: "string", description: "Id do imóvel." },
          secoes: {
            type: ["array", "null"],
            items: { type: "string", enum: [...DOSSIER_SECTIONS] },
            description: "Seções a ler por inteiro (null = só o cadastro e o resumo).",
          },
          itens: {
            type: ["array", "null"],
            items: { type: "string" },
            description:
              "Ids de `itens_nao_mostrados` a ler dentro das seções pedidas (null = todos os que couberem).",
          },
          continuar_em: {
            type: ["string", "null"],
            description:
              "O `continuar_em` devolvido por uma seção incompleta, com os mesmos `itens` de antes (null = começo).",
          },
        },
        ["propertyId", "secoes", "itens", "continuar_em"],
      ),
      execute: async (args) => {
        const id = String(args.propertyId ?? "");
        if (!visible.has(id)) return notVisible;
        const list = (v: unknown): string[] => (Array.isArray(v) ? v.map(String) : []);
        const asked = new Set(list(args.secoes));
        const cursor = typeof args.continuar_em === "string" ? args.continuar_em.trim() : "";
        const from = cursor ? parseContinuation(cursor) : null;
        if (cursor && !from)
          return { erro: "`continuar_em` inválido: use o valor devolvido pela seção, sem alterar." };
        const read = await readAssistantDossier({
          db,
          userId: ctx.userId,
          propertyId: id,
          cadastroColumns: DOSSIER_SAFE_COLUMNS.split(", "),
          now: new Date(),
        });
        if (!read.ok)
          return read.reason === "falha"
            ? { erro: "Não consegui ler o cadastro agora." }
            : notVisible;
        const sections = DOSSIER_SECTIONS.filter((x): x is DossierSection => asked.has(x));
        const clean = await fetchTextCleaner(db, [id]);
        const out = renderAssistantDossier(read.data, sections, list(args.itens), from, clean);
        // a continuação de uma seção já teve o mesmo local na primeira resposta
        const dossie = from ? out : { ...out, ...(await samePlaceFor(db, id, ctx.propertyIds)) };
        if (!asked.has("avaliacoes")) return dossie;
        const notas = await listingRatings(db, id);
        return notas ? { ...dossie, notas_por_anuncio: notas } : dossie;
      },
    },
    {
      name: "conciliar_financeiro_imovel",
      description:
        "Concilia o financeiro de UM imóvel num período, pelo dia do pagamento, igual aos Ganhos do canal: faturamento bruto, comissão do canal, taxa de limpeza, repasse do co-anfitrião, líquido do anfitrião por mês, o que ainda falta receber e lançamentos locais a pagar/receber; aponta reservas que não fecham. Só leitura. Aplica a fórmula aprovada: Repasse Líquido = Diárias Brutas − Comissão OTA − Taxa de Limpeza − Taxa de Gestão (%) − Despesas a Pagar + Recebíveis (livro-caixa). A taxa de gestão sai dos PAGAMENTOS do Airbnb (divisão real anfitrião/coanfitrião de cada reserva paga no período); se `repasse.repasseEhEstimativa` for true, diga que é estimativa aguardando o gestor confirmar o lado dele no perfil do Airbnb. Só para reservas sem divisão do Airbnb um `taxaGestaoPct` informado pela pessoa incide; sem ele essas reservas ficam sem gestão e isso vira pendência. Liste SEMPRE as discrepâncias quando houver.",
      parameters: schema(
        {
          propertyId: { type: "string", description: "Id do imóvel." },
          de: { type: "string", description: "Início do período, YYYY-MM-DD." },
          ate: { type: "string", description: "Fim do período (inclusive), YYYY-MM-DD." },
          taxaGestaoPct: {
            type: ["number", "null"],
            description: "Taxa de gestão em % (null se não informada).",
          },
        },
        ["propertyId", "de", "ate", "taxaGestaoPct"],
      ),
      execute: async (args) => {
        const id = String(args.propertyId ?? "");
        const de = String(args.de ?? "");
        const ate = String(args.ate ?? "");
        if (!visible.has(id)) return notVisible;
        if (!/^\d{4}-\d{2}-\d{2}$/.test(de) || !/^\d{4}-\d{2}-\d{2}$/.test(ate) || de > ate)
          return {
            erro: "Período inválido: informe de/até em YYYY-MM-DD, com 'de' antes de 'até'.",
          };
        const [fat, res, led] = await Promise.all([
          readEarnings(db, [id], de, ate),
          db
            .from("property_reservations")
            .select(
              "id, checkin_date, checkout_date, status, source, amount, net_total, cleaning_fee, cohost_payout, host_net_payout",
            )
            .eq("property_id", id)
            .gte("checkin_date", de)
            .lte("checkin_date", ate)
            .limit(1000),
          db
            .from("owner_ledger_entries")
            .select("direction, amount, paid_at")
            .eq("property_id", id)
            .gte("due_date", de)
            .lte("due_date", ate)
            .limit(1000),
        ]);
        if (res.error) return fromDbError(res.error, "leitura", "as reservas");
        if (fat.erro) return fat.erro;
        const { discrepancias } = reconcileProperty((res.data ?? []) as ReconcileReservation[]);
        const { estadias, totais, ...foraDosTotais } = totaisDoExtrato(fat.rows);
        const lanc = ledgerTotals(
          (led.error ? [] : (led.data ?? [])) as Array<{
            direction: string;
            amount: number;
            paid_at: string | null;
          }>,
        );
        // Antes, falha no livro-caixa virava "zero despesas" em silêncio e o repasse saía maior que o real.
        const avisosLeitura = [
          ...(led.error ? ["não consegui ler o livro-caixa: despesas não incluídas"] : []),
          ...fat.avisos,
          ...(hitLimit(res.data, 1000) || hitLimit(led.data, 1000) ? [TRUNCATION_NOTE] : []),
        ];
        const pctRaw = args.taxaGestaoPct;
        const pct =
          pctRaw == null ||
          pctRaw === "" ||
          !Number.isFinite(Number(pctRaw)) ||
          Number(pctRaw) < 0 ||
          Number(pctRaw) > 100
            ? null
            : Number(pctRaw);
        const pagas = await loadPaidManagementFees(db, fat.rows, [id]);
        avisosLeitura.push(...pagas.avisos);
        const repasse = repasseLiquido(totais, lanc, pct, pagas.gestao);
        return {
          periodo: { de, ate },
          estadias,
          totais,
          ...foraDosTotais,
          porMes: byMonth(fat.rows).map((m) => ({
            mes: m.month,
            bruto: m.gross,
            liquidoPagoPeloCanal: m.net,
            doAnfitriao: m.host,
            doCoAnfitriao: m.cohost,
            aReceber: m.scheduled.net,
            semRegistroNoExtrato: m.unrecorded.net,
          })),
          discrepancias,
          ...(fat.rows.some((r) => r.is_twin)
            ? { porAnuncio: receitaPorAnuncio(fat.rows), regraDosAnuncios: LISTING_RULE }
            : {}),
          lancamentosLocais: lanc,
          repasse,
          fechaSemDiscrepancia:
            discrepancias.length === 0 &&
            repasse.pendencias.length === 0 &&
            avisosLeitura.length === 0,
          ...(avisosLeitura.length
            ? {
                avisos: avisosLeitura,
                truncado: avisosLeitura.includes(TRUNCATION_NOTE) || undefined,
              }
            : {}),
          premissas: [
            ...EARNINGS_NOTES,
            "diárias brutas = o que o canal pagou mais a comissão dele; taxa de gestão = fatia do gestor na divisão real do Airbnb de cada reserva paga no período (sem a limpeza); livro-caixa filtrado por vencimento no período",
            "discrepâncias: reservas com check-in no período",
          ],
          orientacao: fat.rows.length ? undefined : NO_ACCESS_HINT,
        };
      },
    },
    {
      name: "panorama_geral_operacao",
      description:
        "Saúde da operação INTEIRA (todos os imóveis que a pessoa enxerga) num período: check-ins, check-outs, limpezas aguardando/em andamento/concluídas/não realizadas, ocupação global, pendências abertas (manutenção e alta prioridade), alertas e os 3 imóveis com mais manutenção aberta. Só leitura. Use para perguntas de visão geral ('como está o dia', 'o que preciso olhar'). Com `detalhar` = true vem também QUAIS são: os números de cada imóvel, as saídas atrasadas, as limpezas sem prestador e a situação de cada limpeza do período, numa consulta só. `null` em qualquer número ou em `detalhes` = não deu para ler (veja `lacunas`), nunca 'não há nenhum'.",
      parameters: schema(
        {
          periodo: { type: "string", enum: PERIODOS, description: "hoje, amanha, 7dias ou mes." },
          detalhar: {
            type: ["boolean", "null"],
            description: "true = trazer também os itens por imóvel (null = só os números).",
          },
        },
        ["periodo", "detalhar"],
      ),
      execute: async (args) => {
        const periodo = (PERIODOS as string[]).includes(String(args.periodo))
          ? (String(args.periodo) as Periodo)
          : "hoje";
        if (!ctx.propertyIds.length) return { imoveisAtivos: 0, orientacao: NO_ACCESS_HINT };
        const { data, error } = await db
          .from("properties")
          .select("id, name")
          .in("id", ctx.propertyIds)
          .limit(501);
        if (error) return { erro: "Não consegui ler os imóveis agora." };
        const lidos = limitedRows(data as Array<{ id: string; name: string | null }>, 500);
        if (lidos.invalida) return toolError("falha_leitura", "Não consegui ler os imóveis agora.");
        const props = lidos.rows.map((p) => ({
          id: p.id,
          name: p.name ?? "(sem nome)",
        }));
        const panorama = await loadPanorama({
          db,
          properties: props,
          periodo,
          detalhar: args.detalhar === true,
        });
        // M7.5.9 (T2): imóveis cortados na leitura = panorama parcial, nunca "a operação inteira".
        return lidos.cortado ? { ...panorama, truncado: true, aviso: PARTIAL_READ_NOTE } : panorama;
      },
    },
    {
      name: "consultar_portfolico_comparativo",
      description:
        "Lista COMPARATIVA dos imóveis que a pessoa enxerga, com filtros opcionais: cidade, bairro (procurado no texto do endereço), endereço/nome, capacidade mínima de hóspedes, comodidades (ex.: piscina, ar, garagem) e ids. Devolve capacidade, quartos, banheiros, situação de ocupação no período (padrão: próximos 7 dias; ou as datas em `de` e `ate`), noites bloqueadas e noites livres, e se divide edifício/complexo com outro imóvel. Com `de` e `ate`, a partir de hoje e até 31 noites, vem também `estadiaInteira`: o período como UMA estadia, com o mínimo de noites daquela chegada, as datas fechadas do anúncio e se dá para reservar; `desconhecido` = não confirme. Só leitura.",
      parameters: schema(
        {
          cidade: { type: ["string", "null"] },
          bairro: { type: ["string", "null"] },
          endereco: { type: ["string", "null"] },
          capacidade_minima: { type: ["number", "null"] },
          comodidades: { type: ["array", "null"], items: { type: "string" } },
          ids: { type: ["array", "null"], items: { type: "string" } },
          periodo: {
            type: ["string", "null"],
            enum: [...PERIODOS, null],
            description: "Período da ocupação (null = 7dias). Ignorado quando `de` e `ate` vêm.",
          },
          de: { type: ["string", "null"], description: "Primeira noite, YYYY-MM-DD (null = usar `periodo`)." },
          ate: {
            type: ["string", "null"],
            description:
              "Última NOITE, YYYY-MM-DD: a véspera da saída (estadia de 10 a 15 = de 10 a 14). null = usar `periodo`.",
          },
        },
        [
          "cidade",
          "bairro",
          "endereco",
          "capacidade_minima",
          "comodidades",
          "ids",
          "periodo",
          "de",
          "ate",
        ],
      ),
      execute: async (args) => {
        if (!ctx.propertyIds.length) return { total: 0, imoveis: [], orientacao: NO_ACCESS_HINT };
        const datas = args.de != null || args.ate != null ? [String(args.de), String(args.ate)] : null;
        if (datas) {
          const [a, b] = datas as [string, string];
          const dia = /^\d{4}-\d{2}-\d{2}$/;
          if (!dia.test(a) || !dia.test(b) || a > b || daysBetweenIso(a, b) > 366)
            return toolError(
              "dados_invalidos",
              "Período inválido: informe de/até em YYYY-MM-DD, com 'de' antes de 'até' e no máximo 366 dias.",
            );
        }
        const { data, error } = await db
          .from("properties")
          .select(PORTFOLIO_COLUMNS)
          .in("id", ctx.propertyIds)
          .limit(501);
        if (error) return { erro: "Não consegui ler os imóveis agora." };
        const lidos = limitedRows(data as PropertyRow[], 500);
        if (lidos.invalida) return toolError("falha_leitura", "Não consegui ler os imóveis agora.");
        const todos = lidos.rows;
        const periodo = (PERIODOS as string[]).includes(String(args.periodo))
          ? (String(args.periodo) as Periodo)
          : "7dias";
        const { de, ate } = datas
          ? { de: datas[0]!, ate: datas[1]! }
          : periodWindow(periodo, todayInSaoPaulo());
        const filtradosTodos = filterProperties(todos, {
          cidade: typeof args.cidade === "string" ? args.cidade : null,
          bairro: typeof args.bairro === "string" ? args.bairro : null,
          endereco: typeof args.endereco === "string" ? args.endereco : null,
          capacidadeMinima:
            typeof args.capacidade_minima === "number" ? args.capacidade_minima : null,
          comodidades: Array.isArray(args.comodidades) ? args.comodidades.map(String) : null,
          ids: Array.isArray(args.ids) ? args.ids.map(String) : null,
        });
        // M7.5.9 (T1): dois cortes independentes (leitura de 500 imóveis e lista de 100). Cortado = sem total.
        const listaCortada = filtradosTodos.length > 100;
        const filtrados = filtradosTodos.slice(0, 100);
        const parcial = lidos.cortado || listaCortada;
        const alvo = filtrados.map((p) => p.id);
        let stays: Array<{
          property_id: string;
          checkin_date: string;
          checkout_date: string;
          status: string;
        }> = [];
        const lacunas: string[] = [];
        const lacunasDaEstadia: string[] = [];
        if (alvo.length) {
          const r = await db
            .from("property_reservations")
            .select("property_id, checkin_date, checkout_date, status, source")
            .in("property_id", alvo)
            .in("status", ["confirmed", "completed", BLOCKED_STATUS])
            .lte("checkin_date", ate)
            .gte("checkout_date", de)
            .limit(STAYS_READ_LIMIT);
          // M7.5.9: resposta sem lista e sem erro também é ocupação não comprovada (nunca "sem reservas")
          if (r.error || !Array.isArray(r.data)) lacunas.push("não consegui ler a ocupação");
          else {
            stays = r.data;
            if (hitLimit(stays, STAYS_READ_LIMIT))
              lacunas.push(
                "muitas reservas e bloqueios para uma leitura só: a ocupação não foi confirmada; consulte um período menor ou menos imóveis",
              );
          }
        }
        // Quando o calendário do anúncio foi lido pela última vez para a primeira noite que ainda interessa. Sem a data
        // (falha, imóvel não importado ou pessoa que não enxerga essa fonte) o campo não vem: ausência não é falha.
        const atualizadoEm = new Map<string, string>();
        const hoje = todayInSaoPaulo();
        const noite = de > hoje ? de : hoje;
        if (alvo.length && noite <= ate) {
          const cal = await db
            .from("channex_calendar_import")
            .select("property_id, synced_at")
            .in("property_id", alvo)
            .eq("date", noite)
            .limit(1000);
          for (const c of (Array.isArray(cal.data) ? cal.data : []) as Array<{
            property_id: string;
            synced_at: string | null;
          }>)
            if (c.synced_at && c.synced_at > (atualizadoEm.get(c.property_id) ?? ""))
              atualizadoEm.set(c.property_id, c.synced_at);
        }
        // 8.16: o mínimo de noites e as datas fechadas são da DATA, não a regra geral do anúncio; mesma avaliação da IA
        // do hóspede. Só para datas escolhidas, que podem ser uma estadia.
        const noites = daysBetweenIso(de, ate) + 1;
        let estadias: Map<string, PeriodAssessment> | null = null;
        if (datas && alvo.length && !lacunas.length && de >= hoje && noites <= STAY_MAX_NIGHTS) {
          estadias = await assessStayAcrossProperties(db, {
            propertyIds: alvo,
            period: { checkin: de, checkout: nextDayIso(ate), nights: noites },
            rows: stays as CalendarRow[],
            today: hoje,
            now: new Date(),
          }).catch(() => null);
          if (!estadias) lacunasDaEstadia.push("não consegui ler as regras de estadia dos anúncios: não afirme o mínimo de noites");
        }
        const occ = occupancyByProperty(stays, alvo, de, ate);
        const livres = freeNightsByProperty(stays, alvo, de, ate);
        const porEndereco = new Map<string, number>();
        for (const p of todos) {
          const k = complexKey(p);
          if (k) porEndereco.set(k, (porEndereco.get(k) ?? 0) + 1);
        }
        return {
          periodo: { de, ate },
          devolvidas: filtrados.length,
          total: parcial ? null : filtrados.length,
          ...(parcial
            ? {
                truncado: true,
                aviso: PARTIAL_READ_NOTE,
                cortes: { leituraDeImoveis: lidos.cortado, listaDevolvida: listaCortada },
              }
            : {}),
          imoveis: filtrados.map((p) => ({
            ...describeProperty(
              p,
              lacunas.length ? undefined : occ.get(p.id),
              porEndereco.get(complexKey(p) ?? "") ?? 1,
              lacunas.length ? undefined : livres.get(p.id),
            ),
            ...(atualizadoEm.has(p.id)
              ? { calendarioAtualizadoEm: atualizadoEm.get(p.id) }
              : {}),
            ...(estadias?.has(p.id) ? { estadiaInteira: stayAsOne(estadias.get(p.id)!) } : {}),
          })),
          premissas: [
            "`ate` é a última noite do período",
            "noite livre = sem reserva e sem bloqueio no calendário do ConciergeIA; não confirma preço; mínimo de noites só em `estadiaInteira`",
            "a taxa de ocupação conta só reservas; bloqueio vem separado",
            "calendarioAtualizadoEm = última leitura do calendário do anúncio (UTC); sem o campo, a data não é conhecida",
          ],
          lacunas: [...lacunas, ...lacunasDaEstadia],
          orientacao: filtrados.length ? undefined : NO_ACCESS_HINT,
        };
      },
    },
    {
      name: "conciliar_financeiro_consolidado",
      description:
        "Concilia o financeiro de VÁRIOS imóveis de uma vez (pagamentos entre `de` e `ate`, igual aos Ganhos do canal): faturamento bruto, comissões do canal, taxa de limpeza, despesas do livro-caixa, repasse líquido global e rankings dos imóveis de maior receita e maior custo. `imovel_ids` vazio/nulo = todos os imóveis que a pessoa enxerga. Mesma fórmula do `conciliar_financeiro_imovel`; a gestão sai dos pagamentos do Airbnb (estimativa enquanto o lado do gestor não for confirmado); `taxaGestaoPct` só vale para reservas sem divisão do Airbnb. Só leitura.",
      parameters: schema(
        {
          de: { type: "string", description: "YYYY-MM-DD." },
          ate: { type: "string", description: "YYYY-MM-DD, inclusive." },
          imovel_ids: { type: ["array", "null"], items: { type: "string" } },
          taxaGestaoPct: {
            type: ["number", "null"],
            description: "Taxa de gestão em % (null se não informada).",
          },
        },
        ["de", "ate", "imovel_ids", "taxaGestaoPct"],
      ),
      execute: async (args) => {
        const de = String(args.de ?? "");
        const ate = String(args.ate ?? "");
        if (!/^\d{4}-\d{2}-\d{2}$/.test(de) || !/^\d{4}-\d{2}-\d{2}$/.test(ate) || de > ate)
          return {
            erro: "Período inválido: informe de/até em YYYY-MM-DD, com 'de' antes de 'até'.",
          };
        const pedidos = Array.isArray(args.imovel_ids)
          ? args.imovel_ids.map(String).filter(Boolean)
          : [];
        const ids = pedidos.length ? pedidos.filter((i) => visible.has(i)) : [...ctx.propertyIds];
        const foraDoAlcance = pedidos.filter((i) => !visible.has(i));
        if (!ids.length) return { ...notVisible, foraDoAlcance };
        const [fat, res, led, props] = await Promise.all([
          readEarnings(db, ids, de, ate),
          db
            .from("property_reservations")
            .select(
              "id, property_id, checkin_date, checkout_date, status, source, amount, net_total, cleaning_fee, cohost_payout, host_net_payout",
            )
            .in("property_id", ids)
            .gte("checkin_date", de)
            .lte("checkin_date", ate)
            .limit(5000),
          db
            .from("owner_ledger_entries")
            .select("property_id, direction, amount, paid_at")
            .in("property_id", ids)
            .gte("due_date", de)
            .lte("due_date", ate)
            .limit(5000),
          db.from("properties").select("id, name").in("id", ids).limit(500),
        ]);
        if (res.error) return fromDbError(res.error, "leitura", "as reservas");
        if (fat.erro) return fat.erro;
        const cortado = hitLimit(res.data, 5000) || hitLimit(led.data, 5000);
        const names = new Map<string, string>(
          ((props.data ?? []) as Array<{ id: string; name: string | null }>).map((p) => [
            p.id,
            p.name ?? "(sem nome)",
          ]),
        );
        const pctRaw = args.taxaGestaoPct;
        const pct =
          pctRaw == null ||
          pctRaw === "" ||
          !Number.isFinite(Number(pctRaw)) ||
          Number(pctRaw) < 0 ||
          Number(pctRaw) > 100
            ? null
            : Number(pctRaw);
        const pagas = await loadPaidManagementFees(db, fat.rows, ids);
        const out = consolidateFinance({
          gestao: pagas.gestao,
          earnings: fat.rows,
          reservations: res.data ?? [],
          ledger: led.error ? [] : (led.data ?? []),
          names,
          taxaGestaoPct: pct,
        });
        return {
          periodo: { de, ate },
          ...out,
          ...(out.anunciosGemeos ? { regraDosAnuncios: LISTING_RULE } : {}),
          foraDoAlcance: foraDoAlcance.length ? foraDoAlcance : undefined,
          avisos: [
            ...out.avisos,
            ...fat.avisos,
            ...pagas.avisos,
            ...(led.error ? ["não consegui ler o livro-caixa: despesas não incluídas"] : []),
            ...(cortado ? [TRUNCATION_NOTE] : []),
          ],
          ...(cortado ? { truncado: true } : {}),
          premissas: [
            ...EARNINGS_NOTES,
            "livro-caixa filtrado por vencimento no período; taxa de gestão = fatia do gestor na divisão real do Airbnb de cada reserva paga no período (sem a limpeza)",
            "custo do imóvel = comissão do canal + taxa de limpeza + despesas do livro-caixa",
          ],
          orientacao: fat.rows.length ? undefined : NO_ACCESS_HINT,
        };
      },
    },
    {
      name: "consultar_danos_portfolio",
      description:
        "Danos registrados em VÁRIOS imóveis de uma vez, já com tudo numa consulta só: imóvel, hóspede, entrada e saída da reserva, dia em que a saída foi confirmada, item e detalhe da pendência ligada, relato da equipe, quantidade de fotos/vídeos, situação (aberta, concluída, arquivada ou não confirmada) e resolução, mais contagens e o ranking de imóveis. `de` e `ate` filtram pela data do registro; os dois nulos = todos os registros (use quando a pessoa não falar em período). `imovel_ids` vazio/nulo = todos os imóveis que a pessoa enxerga. Não precisa consultar reserva por reserva depois. Não traz preço de reposição (o que já foi pago está em `consultar_valores_pagos`). Só leitura; `compilar_dossie_disputa` serve apenas para preparar a disputa de UMA estadia.",
      parameters: schema(
        {
          de: { type: ["string", "null"], description: "YYYY-MM-DD (null = sem período)." },
          ate: {
            type: ["string", "null"],
            description: "YYYY-MM-DD, inclusive (null = sem período).",
          },
          imovel_ids: { type: ["array", "null"], items: { type: "string" } },
          somente_em_aberto: {
            type: ["boolean", "null"],
            description: "true = só as abertas, mais as de situação não confirmada (null = todas).",
          },
          a_partir_de: {
            type: ["integer", "null"],
            description:
              "Continuação da lista: o `proximoInicio` da consulta anterior (null = começo).",
          },
        },
        ["de", "ate", "imovel_ids", "somente_em_aberto", "a_partir_de"],
      ),
      execute: async (args) => {
        const de = args.de == null ? null : String(args.de);
        const ate = args.ate == null ? null : String(args.ate);
        if (de !== null || ate !== null) {
          const dia = /^\d{4}-\d{2}-\d{2}$/;
          if (!de || !ate || !dia.test(de) || !dia.test(ate) || de > ate)
            return {
              erro: "Período inválido: informe de/até em YYYY-MM-DD, com 'de' antes de 'até', ou deixe os dois nulos para ver todos.",
            };
          if (daysBetweenIso(de, ate) > DAMAGE_MAX_DAYS)
            return {
              erro: "Período inválido: use no máximo 366 dias por consulta, ou deixe os dois nulos para ver todos.",
            };
        }
        const inicio =
          typeof args.a_partir_de === "number" && args.a_partir_de > 0
            ? Math.floor(args.a_partir_de)
            : 0;
        const pedidos = Array.isArray(args.imovel_ids)
          ? args.imovel_ids.map(String).filter(Boolean)
          : [];
        const ids = pedidos.length ? pedidos.filter((i) => visible.has(i)) : [...ctx.propertyIds];
        const foraDoAlcance = pedidos.filter((i) => !visible.has(i));
        if (!ids.length) return { ...notVisible, foraDoAlcance };
        // Leitura por CONJUNTO: uma consulta para todos os imóveis, com uma linha a mais para saber se cortou.
        let registros = db
          .from("reservation_records")
          .select(
            "id, property_id, reservation_id, task_id, situation_id, group_id, kind, body, created_at, is_resolution",
          )
          .in("property_id", ids)
          .eq("category", "damage");
        // Dia de Brasília (UTC-3, sem horário de verão), como nas outras consultas por dia.
        if (de && ate)
          registros = registros
            .gte("created_at", `${de}T03:00:00Z`)
            .lt("created_at", `${nextDayIso(ate)}T03:00:00Z`);
        const [recs, props] = await Promise.all([
          registros
            .order("created_at", { ascending: false })
            .order("id", { ascending: true })
            .limit(DAMAGE_READ_LIMIT + 1),
          db.from("properties").select("id, name").in("id", ids).limit(500),
        ]);
        if (recs.error) return fromDbError(recs.error, "leitura", "os registros de dano");
        const lidos = limitedRows(recs.data as DamageRecordRow[], DAMAGE_READ_LIMIT);
        if (lidos.invalida)
          return toolError("falha_leitura", "Não consegui ler os registros de dano agora.");
        const { cortado: truncado } = lidos;
        const clean = await fetchTextCleaner(db, lidos.rows.map((r) => r.property_id));
        const rows = cleanTextFields(lidos.rows, ["body"], clean);
        const lacunas: string[] = [];
        const names = new Map<string, string>(
          ((props.data ?? []) as Array<{ id: string; name: string | null }>).map((p) => [
            p.id,
            p.name ?? "(sem nome)",
          ]),
        );
        if (props.error) lacunas.push("não consegui ler os nomes dos imóveis");
        const ligacoes = await loadDamageLinks(db, rows);
        lacunas.push(...ligacoes.lacunas);
        if (ligacoes.links.tasks) {
          const conferidas = cleanTextFields([...ligacoes.links.tasks.values()], ["title", "description", "resolution_note"], clean);
          ligacoes.links.tasks = new Map(conferidas.map((t) => [t.id, t]));
        }
        const todas = buildDamageOccurrences(rows, names, ligacoes.links);
        const ocorrencias =
          args.somente_em_aberto === true
            ? todas.filter((o) => o.situacao === "aberta" || o.situacao === "nao_confirmada")
            : todas;
        const semReserva = ocorrencias.filter((o) => !o.reservationId).length;
        if (semReserva)
          lacunas.push(
            `${semReserva} ocorrência(s) sem reserva ligada: hóspede e saída não informados`,
          );
        const naoAchada = ligacoes.links.reservations
          ? ocorrencias.filter((o) => o.reservationId && !o.reservaConfirmada).length
          : 0;
        if (naoAchada)
          lacunas.push(
            `${naoAchada} ocorrência(s) com reserva que não pude confirmar neste imóvel: hóspede e saída não informados`,
          );
        const semSaida = ocorrencias.filter((o) => o.reservaConfirmada && !o.saida).length;
        if (semSaida)
          lacunas.push(`${semSaida} ocorrência(s) com reserva sem data de saída gravada`);
        if (truncado) lacunas.push(TRUNCATION_NOTE);
        const lista = damageListSlice(ocorrencias, inicio);
        return {
          periodo: { de, ate },
          imoveisConsultados: ids.length,
          // Cortado pelo limite ⇒ sem total nem ranking (seriam números errados apresentados como certos).
          contagens: truncado ? null : countDamageBySituation(todas),
          totalOcorrencias: truncado ? null : ocorrencias.length,
          rankingImoveis: truncado ? null : rankDamageByProperty(ocorrencias).slice(0, 10),
          ocorrencias: lista.items,
          ...(lista.next !== null ? { listaCortada: true, proximoInicio: lista.next } : {}),
          ...(truncado ? { truncado: true } : {}),
          foraDoAlcance: foraDoAlcance.length ? foraDoAlcance : undefined,
          lacunas,
          orientacao: ocorrencias.length
            ? "Hóspede, saída e item já estão aqui. As fotos e os vídeos ficam em compilar_dossie_disputa: use só se a pessoa pedir as mídias ou uma disputa."
            : NO_ACCESS_HINT,
        };
      },
    },
    {
      name: "consultar_valores_pagos",
      description:
        "Quanto a operação JÁ PAGOU em pendências concluídas (reposição, conserto, limpeza extra…): título, detalhe, resolução, imóvel, data e valor. Não é preço de mercado, orçamento nem cobrança. Para o custo de repor um item, leia a lista e escolha você os registros comparáveis (mesmo tipo de item, material, tamanho, estado e quantidade); se nenhum for, diga que não há referência. Para uma faixa, chame de novo com `faixa_de` = ids escolhidos: a conta é feita aqui, nunca por você. `imovel_ids` vazio/nulo = todos os imóveis que a pessoa enxerga. Só leitura.",
      parameters: schema(
        {
          imovel_ids: { type: ["array", "null"], items: { type: "string" } },
          faixa_de: {
            type: ["array", "null"],
            items: { type: "string" },
            description: "Ids da lista que são comparáveis entre si (null = só listar).",
          },
          a_partir_de: {
            type: ["integer", "null"],
            description: "Continuação da lista: o `proximoInicio` da consulta anterior (null = começo).",
          },
        },
        ["imovel_ids", "faixa_de", "a_partir_de"],
      ),
      execute: async (args) => {
        const pedidos = Array.isArray(args.imovel_ids) ? args.imovel_ids.map(String).filter(Boolean) : [];
        const ids = pedidos.length ? pedidos.filter((i) => visible.has(i)) : [...ctx.propertyIds];
        if (!ids.length) return notVisible;
        const props = await db.from("properties").select("id, name, owner_id").in("id", ids).limit(500);
        if (props.error) return fromDbError(props.error, "leitura", "os imóveis");
        const imoveis = (props.data ?? []) as Array<{ id: string; name: string | null; owner_id: string }>;
        // Valor pago é informação financeira: só com `financial_view` PROVADA na conta do imóvel (falha fechada).
        const contas = [...new Set(imoveis.map((p) => p.owner_id))];
        const acesso = new Map(
          await Promise.all(contas.map(async (c) => [c, await financialAccess(ctx, c)] as const)),
        );
        const liberados = imoveis.filter((p) => acesso.get(p.owner_id) === "sim");
        const lacunas: string[] = [];
        if (!liberados.length)
          return [...acesso.values()].includes("nao_confirmado")
            ? toolError("falha_leitura", "Não consegui confirmar agora o acesso desta pessoa aos valores pagos.")
            : toolError("sem_permissao", "Esta pessoa não tem permissão para ver valores financeiros.");
        if (liberados.length < imoveis.length)
          lacunas.push(`${imoveis.length - liberados.length} imóvel(is) sem acesso financeiro confirmado: fora da lista`);
        const res = await db
          .from("tasks")
          .select("id, title, description, resolution_note, category, property_id, completed_at, amount_spent_cents")
          .in(
            "property_id",
            liberados.map((p) => p.id),
          )
          .eq("status", "done")
          .gt("amount_spent_cents", 0)
          .order("completed_at", { ascending: false })
          .order("id", { ascending: true })
          .limit(PAID_READ_LIMIT + 1);
        if (res.error) return fromDbError(res.error, "leitura", "os valores pagos");
        const lidos = limitedRows(res.data as PaidRow[], PAID_READ_LIMIT);
        if (lidos.invalida) return toolError("falha_leitura", "Não consegui ler os valores pagos agora.");
        if (lidos.cortado) lacunas.push(TRUNCATION_NOTE);
        const pagos = cleanTextFields(
          lidos.rows,
          ["title", "description", "resolution_note"],
          await fetchTextCleaner(db, lidos.rows.flatMap((r) => (r.property_id ? [r.property_id] : []))),
        );
        const itens = paidItems(pagos, new Map(liberados.map((p) => [p.id, p.name ?? "(sem nome)"])));
        const aviso =
          "Valor TOTAL gravado na pendência: pode juntar mais de um item ou mão de obra. É o que já foi pago, na data indicada; não é preço atual nem valor a cobrar.";
        const escolhidos = Array.isArray(args.faixa_de) ? args.faixa_de.map(String).filter(Boolean) : [];
        if (escolhidos.length)
          return {
            ...paidRange(pagos, escolhidos),
            registros: itens.filter((i) => escolhidos.includes(i.id)).slice(0, PAID_LIST_MAX),
            lacunas,
            aviso,
          };
        const inicio = typeof args.a_partir_de === "number" && args.a_partir_de > 0 ? Math.floor(args.a_partir_de) : 0;
        const fim = inicio + PAID_LIST_MAX;
        return {
          total: lidos.cortado ? null : itens.length,
          itens: itens.slice(inicio, fim),
          ...(itens.length > fim ? { proximoInicio: fim } : {}),
          lacunas,
          aviso,
        };
      },
    },
    {
      name: "consultar_complexo_endereco",
      description:
        "Dado um endereço, nome de condomínio/complexo ou de imóvel, agrupa as unidades físicas do mesmo lugar (entre as que a pessoa enxerga), traz o que as unidades declaram ter (piscina, garagem, portão, elevador…), se a área externa é compartilhada ou privativa e as características individuais de cada studio/apartamento. Só leitura; vem do cadastro e do anúncio.",
      parameters: schema(
        { consulta: { type: "string", description: "Endereço, nome do condomínio ou do imóvel." } },
        ["consulta"],
      ),
      execute: async (args) => {
        const q = norm(args.consulta);
        if (!q) return { erro: "Diga o endereço ou o nome do condomínio/complexo." };
        if (!ctx.propertyIds.length) return { total: 0, complexos: [], orientacao: NO_ACCESS_HINT };
        const { data, error } = await db
          .from("properties")
          .select(PORTFOLIO_COLUMNS)
          .in("id", ctx.propertyIds)
          .limit(501);
        if (error) return { erro: "Não consegui ler os imóveis agora." };
        const lidos = limitedRows(data as PropertyRow[], 500);
        if (lidos.invalida) return toolError("falha_leitura", "Não consegui ler os imóveis agora.");
        const todos = lidos.rows;
        const casados = new Set(
          todos
            .filter((p) =>
              norm(
                `${p.name ?? ""} ${p.address ?? ""} ${p.address_note ?? ""} ${p.city ?? ""}`,
              ).includes(q),
            )
            .map((p) => complexKey(p) ?? `sem-endereco:${p.id}`),
        );
        const grupos = groupComplexes(
          todos.filter((p) => casados.has(complexKey(p) ?? `sem-endereco:${p.id}`)),
        );
        return {
          devolvidas: grupos.length,
          total: lidos.cortado ? null : grupos.length,
          ...(lidos.cortado ? { truncado: true, aviso: PARTIAL_READ_NOTE } : {}),
          complexos: grupos,
          orientacao: grupos.length ? undefined : NO_ACCESS_HINT,
        };
      },
    },
    {
      name: "compilar_dossie_disputa",
      description:
        "Compila (SÓ LEITURA) o dossiê de disputa de UMA estadia: fotos/vídeos do check-in e do check-out/limpeza (com link temporário que confere o acesso atual), anotações da equipe, pendências, despesas do imóvel no período da estadia e um rascunho para a Central de Resolução do Airbnb. Aponta lacunas (ex.: sem foto de check-in). Não envia nada ao Airbnb. Use `reservas_do_imovel` para achar o id da reserva.",
      parameters: schema(
        {
          reservationId: { type: "string", description: "Id da reserva." },
          motivo: {
            type: "string",
            description: "Motivo da disputa, nas palavras da pessoa (ex.: dano no sofá).",
          },
          valorReivindicado: {
            type: ["number", "null"],
            description: "Valor pedido em reais (null se não houver).",
          },
        },
        ["reservationId", "motivo", "valorReivindicado"],
      ),
      execute: async (args) => {
        const rid = String(args.reservationId ?? "");
        const { data: res, error: resErr } = await db
          .from("property_reservations")
          .select("id, property_id, checkin_date, checkout_date, guest_hint")
          .eq("id", rid)
          .maybeSingle();
        if (resErr) return fromDbError(resErr, "leitura", "a reserva");
        if (!res || !visible.has(res.property_id)) return notVisible;
        const [prop, recs, tks, exps] = await Promise.all([
          db.from("properties").select("name").eq("id", res.property_id).maybeSingle(),
          db
            .from("reservation_records")
            .select(
              "id, kind, card_mode, file_name, body, storage_path, created_at, created_by_name",
            )
            .eq("reservation_id", rid)
            .order("created_at", { ascending: true })
            .limit(201),
          db
            .from("tasks")
            .select("id, title, status, category, due_date")
            .eq("reservation_id", rid)
            .limit(51),
          db
            .from("owner_ledger_entries")
            .select("description, amount, due_date, direction")
            .eq("property_id", res.property_id)
            .gte("due_date", res.checkin_date)
            .lte("due_date", res.checkout_date)
            .limit(101),
        ]);
        // Sem os registros não há dossiê: fotos ausentes por falha de leitura virariam "estado não comprovado".
        if (recs.error) return fromDbError(recs.error, "leitura", "os registros da estadia");
        const recsLidos = limitedRows(
          recs.data as Array<{
            id: string;
            kind: string;
            card_mode: string;
            file_name: string | null;
            body: string | null;
            storage_path: string | null;
            created_at: string;
            created_by_name: string | null;
          }>,
          200,
        );
        if (recsLidos.invalida)
          return toolError("falha_leitura", "Não consegui ler os registros da estadia agora.");
        const clean = await fetchTextCleaner(db, [res.property_id]);
        const rows = cleanTextFields(recsLidos.rows, ["body"], clean);
        // M7.5.9 (T3): cada conjunto tem o seu corte; o dossiê diz QUAL parte está incompleta.
        const tksLidos = limitedRows(tks.data as unknown[], 50);
        const expsLidos = limitedRows(exps.data as unknown[], 100);
        // resposta sem lista e sem erro também é leitura não comprovada (nunca "sem pendências" nem "sem despesa")
        const tksFalha = Boolean(tks.error) || tksLidos.invalida;
        const expsFalha = Boolean(exps.error) || expsLidos.invalida;
        const cortes = {
          registros: recsLidos.cortado,
          pendencias: tksLidos.cortado,
          razao: expsLidos.cortado,
        };
        const paths = rows
          .filter((r) => r.storage_path && (r.kind === "photo" || r.kind === "video"))
          .map((r) => r.storage_path as string);
        const { reservationMediaLinks } = await import("@/lib/reservation-media.server");
        const urlByPath = await reservationMediaLinks(db, paths, ctx.userId);
        const dossie = buildDisputeDossier({
          propertyName: (prop.data as { name: string | null } | null)?.name ?? "Imóvel",
          reservation: {
            checkin_date: res.checkin_date,
            checkout_date: res.checkout_date,
            guest_hint: res.guest_hint ?? null,
          },
          records: rows.map((r) => ({
            ...r,
            url: r.storage_path ? (urlByPath.get(r.storage_path) ?? null) : null,
          })),
          tasks: cleanTextFields(tksLidos.rows as Array<{ title: string }>, ["title"], clean) as never,
          expenses: cleanTextFields(
            expsLidos.rows as Array<{
              description: string;
              amount: number | string;
              due_date: string;
              direction: string;
            }>,
            ["description"],
            clean,
          ).map((e) => ({ ...e, amount: Number(e.amount) })),
          motivo: String(args.motivo ?? "").trim() || "[PREENCHER]",
          valorReivindicado:
            Number.isFinite(Number(args.valorReivindicado)) && Number(args.valorReivindicado) > 0
              ? Number(args.valorReivindicado)
              : null,
        });
        // Seção que não pôde ser lida vira lacuna de leitura, nunca "não existe".
        const falhas = [
          ...(tksFalha ? ["não consegui ler as pendências da estadia: seção não confirmada"] : []),
          ...(expsFalha ? ["não consegui ler as despesas do período: seção não confirmada"] : []),
          ...(prop.error ? ["não consegui ler o nome do imóvel"] : []),
        ];
        const cortados = [
          ...(cortes.registros
            ? [
                "registros da estadia cortados no limite de leitura: fotos/vídeos e anotações podem estar incompletos",
              ]
            : []),
          ...(cortes.pendencias ? ["pendências da estadia cortadas no limite de leitura"] : []),
          ...(cortes.razao ? ["despesas do período cortadas no limite de leitura"] : []),
        ];
        const lacunas = [
          ...falhas,
          ...cortados,
          ...dossie.lacunas.filter((l) => !(expsFalha && l.startsWith("sem despesa"))),
        ];
        return {
          ...dossie,
          lacunas,
          ...(falhas.length || cortados.length ? { completo: false } : {}),
          ...(cortados.length ? { truncado: true, cortes } : {}),
          orientacao:
            "Apresente as lacunas antes do rascunho. As despesas são do imóvel no período e as pendências são da reserva: não estão no rascunho porque podem ser de outro assunto. Pergunte quais são deste caso e só inclua no texto as que a pessoa confirmar. O envio é feito pela pessoa na Central de Resolução do Airbnb.",
        };
      },
    },
    {
      name: "consultar_status_channex",
      description:
        "Audita as contas do Airbnb conectadas (status, quando conectou) e quantos anúncios estão com a IA de atendimento ligada nos imóveis visíveis. Só leitura: não altera nada no canal.",
      parameters: schema({}, []),
      execute: async () => {
        const [accounts, listings] = await Promise.all([
          db
            .from("airbnb_accounts")
            .select("id, title, status, connected_at, disconnected_at")
            .limit(51),
          ctx.propertyIds.length
            ? db
                .from("property_listing_raw_data")
                .select("property_id, airbnb_ai_enabled")
                .in("property_id", ctx.propertyIds)
                .limit(501)
            : Promise.resolve({ data: [] }),
        ]);
        if (accounts.error) return fromDbError(accounts.error, "leitura", "as contas do Airbnb");
        const listingsError = "error" in listings ? listings.error : null;
        // M7.5.9 (T5): teto de contas (50) e de anúncios (500) é parcialidade, não "fim do conjunto".
        const accLidas = limitedRows(
          accounts.data as Array<{
            status: string;
            disconnected_at: string | null;
          }>,
          50,
        );
        const lstLidos = limitedRows(
          listings.data as Array<{ airbnb_ai_enabled: boolean | null }>,
          500,
        );
        if (accLidas.invalida)
          return toolError("falha_leitura", "Não consegui ler as contas do Airbnb agora.");
        const acc = accLidas.rows;
        const lst = lstLidos.rows;
        const anunciosFalha = Boolean(listingsError) || lstLidos.invalida;
        const anunciosIncertos = anunciosFalha || lstLidos.cortado;
        return {
          contas: accLidas.rows,
          resumo: {
            contasAtivas: accLidas.cortado ? null : acc.filter((a) => !a.disconnected_at).length,
            contasDesconectadas: accLidas.cortado
              ? null
              : acc.filter((a) => a.disconnected_at).length,
            anuncios: anunciosIncertos ? null : lst.length,
            anunciosComIaLigada: anunciosIncertos
              ? null
              : lst.filter((l) => l.airbnb_ai_enabled).length,
          },
          ...(accLidas.cortado || lstLidos.cortado
            ? {
                truncado: true,
                aviso: PARTIAL_READ_NOTE,
                cortes: { contas: accLidas.cortado, anuncios: lstLidos.cortado },
              }
            : {}),
          ...(anunciosFalha
            ? { lacunas: ["não consegui ler os anúncios: contagem de anúncios não confirmada"] }
            : {}),
          orientacao: acc.length ? undefined : NO_ACCESS_HINT,
        };
      },
    },
    {
      name: "consultar_fiscal_nfe",
      description:
        "Consulta notas fiscais emitidas ou recebidas via Focus NFe (tipo, status, data de autorização) e as que ainda não foram autorizadas. Só leitura.",
      parameters: schema(
        {
          limite: {
            type: ["integer", "null"],
            description: "Quantas notas trazer (1 a 50, padrão 20).",
          },
        },
        ["limite"],
      ),
      execute: async (args) => {
        const lim = Math.min(50, Math.max(1, Number(args.limite) || 20));
        // OPS-AUTHORITY-360 (G2/G3): só as notas da conta fixada no turno (a dona dos imóveis do escopo). O RLS
        // sozinho deixaria o admin do SaaS ou quem participa de várias contas ver notas de outra conta.
        if (!ctx.propertyIds.length)
          return { notas: [], total: 0, naoAutorizadas: 0, orientacao: NO_ACCESS_HINT };
        const { data: donos, error: donoErr } = await db
          .from("properties")
          .select("owner_id")
          .in("id", ctx.propertyIds);
        if (donoErr) return { erro: "Não consegui ler as notas agora." };
        const contas = [
          ...new Set(
            ((donos ?? []) as Array<{ owner_id: string | null }>)
              .map((d) => d.owner_id)
              .filter(Boolean),
          ),
        ] as string[];
        if (!contas.length)
          return { notas: [], total: 0, naoAutorizadas: 0, orientacao: NO_ACCESS_HINT };
        const { data, error } = await db
          .from("fiscal_documents")
          .select("ref, document_kind, direction, status, authorized_at, created_at")
          .in("owner_id", contas)
          .order("created_at", { ascending: false })
          .limit(lim + 1);
        // OPS-AUTHORITY-360 (G4): a sessão não tem leitura em `fiscal_documents` (só o servidor). Sem permissão vira
        // "sem_permissao", nunca "nenhuma nota" nem falha passageira.
        if (error) return fromDbError(error, "leitura", "as notas fiscais");
        // M7.5.9 (T4): `total` só existe com leitura completa; cortada, o que veio são `devolvidas`.
        const lidas = limitedRows(data as Array<{ status: string }>, lim);
        if (lidas.invalida)
          return toolError("falha_leitura", "Não consegui ler as notas fiscais agora.");
        const rows = lidas.rows;
        const pendentes = rows.filter(
          (r) => r.status !== "authorized" && r.status !== "autorizado" && r.status !== "cancelled",
        );
        return {
          notas: rows,
          devolvidas: rows.length,
          total: lidas.cortado ? null : rows.length,
          naoAutorizadas: lidas.cortado ? null : pendentes.length,
          ...(lidas.cortado ? { truncado: true, aviso: PARTIAL_READ_NOTE } : {}),
          orientacao: rows.length ? undefined : NO_ACCESS_HINT,
        };
      },
    },
    {
      name: "consultar_clima_operacional",
      description:
        "Previsão do tempo (Google) para a cidade/coordenadas de um imóvel, com alertas para manutenção externa, piscina e telhado (chuva, vento, tempestade). Máx. 7 dias.",
      parameters: schema(
        {
          propertyId: { type: "string", description: "Id do imóvel." },
          dias: {
            type: ["integer", "null"],
            description: "Quantos dias à frente (1 a 7, padrão 3).",
          },
        },
        ["propertyId", "dias"],
      ),
      execute: async (args) => {
        const id = String(args.propertyId ?? "");
        if (!visible.has(id)) return notVisible;
        const days = Math.min(7, Math.max(1, Number(args.dias) || 3));
        const { data, error: propErr } = await db
          .from("properties")
          .select("name, lat, lng")
          .eq("id", id)
          .maybeSingle();
        if (propErr) return fromDbError(propErr, "leitura", "o cadastro do imóvel");
        const p = data as { name: string; lat: number | null; lng: number | null } | null;
        if (!p) return notVisible;
        if (p.lat == null || p.lng == null)
          return { erro: "O imóvel não tem coordenadas cadastradas." };
        try {
          /* Google Weather pelo conector do Maps (Open-Meteo só de reserva), `weather-provider.server.ts`. */
          const { getWeatherDays } = await import("@/lib/weather-provider.server");
          const list = await getWeatherDays(Number(p.lat), Number(p.lng), days, 5000);
          if (!list) return { erro: "O serviço de clima não respondeu agora." };
          const dias = list.slice(0, days).map((d) => {
            const precipMm = Number(d.precipMm ?? 0);
            const windKmh = Number(d.windKmh ?? 0);
            return {
              data: d.date,
              condicao: wmoLabel(d.code),
              minC: d.minC,
              maxC: d.maxC,
              chuvaMm: precipMm,
              ventoMaxKmh: windKmh,
              alertas: weatherAlerts({ precipMm, windKmh, code: d.code }),
            };
          });
          return {
            imovel: p.name,
            dias,
            criterios: "alerta de chuva ≥ 5 mm, vento ≥ 40 km/h, tempestade",
          };
        } catch {
          return { erro: "O serviço de clima não respondeu agora." };
        }
      },
    },
    {
      name: "consultar_agenda_pessoal_google",
      description:
        "Lê os compromissos da agenda Google de QUEM ESTÁ CONVERSANDO (conexão pessoal). Não aceita outra pessoa: a agenda de um operador nunca é exposta a outro.",
      parameters: schema(
        {
          dias: {
            type: ["integer", "null"],
            description: "Janela a partir de hoje (1 a 30, padrão 7).",
          },
        },
        ["dias"],
      ),
      execute: async (args) => {
        const days = Math.min(30, Math.max(1, Number(args.dias) || 7));
        try {
          const { fetchAllEvents } = await import("@/lib/google-calendar.server");
          // o id vem SEMPRE do contexto autenticado, nunca dos argumentos do modelo
          const events = await fetchAllEvents(ctx.supabase, ctx.userId);
          const from = Date.now() - 3_600_000;
          const to = Date.now() + days * 86_400_000;
          const list = events
            .filter((e) => e.start && Date.parse(e.start) >= from && Date.parse(e.start) <= to)
            .sort((a, b) => Date.parse(a.start!) - Date.parse(b.start!))
            .slice(0, 40)
            .map((e) => ({
              titulo: e.summary,
              inicio: e.start,
              fim: e.end,
              local: e.location,
              agenda: e.calendarName,
              vinculo: e.link?.label ?? null,
            }));
          return { eventos: list, total: list.length };
        } catch {
          return {
            erro: "Sua agenda Google não está conectada (ou não respondeu). A conexão é feita em Integrações.",
          };
        }
      },
    },
  ];
}
