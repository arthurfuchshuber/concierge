/**
 * Ferramentas do Assistente do Painel (07/09/2026).
 *
 * Duas famílias, com garantias diferentes:
 *
 *   LEITURA — consultam os dados reais da conta. Todas usam o cliente Supabase
 *   DO USUÁRIO (nunca o admin), então o RLS decide o que cada pessoa enxerga.
 *   É isso que faz "prestador só recebe resposta sobre o que ele já podia ver"
 *   ser verdade por construção, e não por uma regra escrita no prompt — que o
 *   modelo poderia ignorar.
 *
 *   PREPARAÇÃO — resolvem uma intenção ("abre uma pendência no 105") em um
 *   payload pronto, mas NÃO gravam. Devolvem a ação e o texto do cartão de
 *   confirmação; quem grava é o clique da pessoa, na interface. Ver o comentário
 *   de `assistant-types.ts` para o porquê.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { AgentTool } from "@/lib/llm/gateway.server";
import { scorePropertyMatch } from "@/lib/fuzzy-match";
import type { AssistantAction, PendingAction } from "@/lib/assistant-types";
import { buildReadOnlyAssistantTools } from "./tools-readonly.server";
import { cleanTextFields, fetchTextCleaner } from "@/lib/guest-ai/data/credentials.server";
import { withoutMaskedText } from "./masked-text";
import { withPiiRedaction } from "./pii-redaction";
import {
  fromDbError,
  hitLimit,
  limitedRows,
  PARTIAL_READ_NOTE,
  toolError,
  TRUNCATION_NOTE,
} from "./tool-errors";

/** Fase 48: ferramentas de leitura deste arquivo cujo resultado passa pela sanitização de dados pessoais. */
export const PII_REDACTED_TOOLS = new Set(["listar_imoveis", "reservas_do_imovel", "agenda", "listar_pendencias"]);
import {
  listPage,
  PENDING_PROPERTIES_MAX,
  PENDING_READ_LIMIT,
  pendingByProperty,
  pendingItem,
  sortPending,
  type PendingRow,
} from "./pending-portfolio";
import { buildWriteAssistantTools } from "./tools-write.server";
import { buildImageAssistantTools } from "./tools-image.server";
import { buildLookupAssistantTools } from "./tools-lookup.server";
import { buildWebPriceTools } from "./tools-web-price.server";
import { defaultShowInCleaning, type TaskCategory, type TaskPriority } from "@/lib/tasks-types";
import { loadFormalLateCheckouts } from "@/lib/formal-late-checkout.server";
import { propertyInScope } from "./scope";
import { canMarkNoShow, noShowDenied } from "./capabilities.server";
import { LEAD_TIME_HOURS } from "@/lib/listing-writeback";
import { liveStateApplies, situationFacts } from "@/lib/property-live-state";
import { loadPropertyLiveStates } from "@/lib/property-live-state.server";
import { leadTimeLabel } from "@/lib/playbook-listing-fields";

type AnyClient = { from: (t: string) => any };

type AssistantAttachment = {
  name: string;
  mime: string;
  sizeBytes: number;
  kind: "photo" | "video" | "audio" | "file";
  durationMs?: number | null;
};

export type AssistantToolContext = {
  supabase: SupabaseClient;
  userId: string;
  /** Imóveis que este usuário pode ver — já resolvido pelo chamador. */
  propertyIds: string[];
  /** Preenchido pela ferramenta de preparação; lido depois pelo chamador. */
  prepared: { current: PendingAction | null };
  /**
   * Ficha do arquivo que veio junto da pergunta (21/09/2026). O conteúdo
   * continua no aparelho: só sobe na confirmação, pelo mesmo caminho da tela
   * de registros. Aqui basta saber que existe e o que é.
   */
  attachment?: AssistantAttachment | null;
  /** Ligado quando o turno leu texto escrito por terceiros (mensagens de hóspedes): nada é gravado sem o toque. */
  externalText?: { read: boolean };
};

/** JSON Schema estrito, como a Responses API exige. */
function schema(props: Record<string, unknown>, required: string[]) {
  return { type: "object", additionalProperties: false, properties: props, required };
}

const CATEGORIES: TaskCategory[] = [
  "maintenance",
  "financial",
  "guest_request",
  "purchase",
  "inspection",
  "cleaning",
  "other",
];
const CATEGORY_LABEL: Record<TaskCategory, string> = {
  maintenance: "Manutenção",
  financial: "Financeiro",
  guest_request: "Pedido do hóspede",
  purchase: "Compra",
  inspection: "Vistoria",
  cleaning: "Limpeza",
  other: "Outros",
};
const PRIORITY_LABEL: Record<TaskPriority, string> = {
  low: "Baixa",
  medium: "Média",
  high: "Alta",
};

function todayISO(tz = "America/Sao_Paulo"): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(new Date());
}

/**
 * Convenção da esteira: nem todo card tem log de verdade. Reserva sem
 * formulário preenchido carrega um `logId` sintético ("ical:<id>", nome histórico),
 * que só serve como chave de tela. Mandar isso para `markNoShow` — que valida
 * uuid — daria erro de validação; o identificador utilizável nesse caso é o
 * `reservationId`. Estas duas funções são o filtro.
 */
const UUID_RE = /^[0-9a-f-]{36}$/i;
function realLogId(logId: string | null | undefined): string | null {
  return logId && UUID_RE.test(logId) ? logId : null;
}

/**
 * Horário previsto de um card, e — igualmente importante — de ONDE ele veio
 * (pedido explícito, 07/09/2026).
 *
 * Duas armadilhas moram aqui:
 *
 *   1. `guestArrivalTime` é o horário que o hóspede informou para a CHEGADA.
 *      Num card de checkout ele não diz nada sobre a saída. Usá-lo ali foi
 *      exatamente o bug que fez o checkout automático confirmar na hora
 *      errada (06/09/2026) — por isso a saída só olha para o override do card
 *      e, na falta dele, para o padrão do imóvel.
 *
 *   2. "11h" pode significar duas coisas muito diferentes: alguém informou 11h,
 *      ou ninguém informou nada e 11h é só o padrão do imóvel. Dizer "todas às
 *      11h" no segundo caso afirma uma precisão que não existe — a resposta
 *      honesta é "a partir das 11h". Daí a origem viajar junto do valor, para
 *      o agente escolher a palavra certa em vez de adivinhar.
 */
type HoraPrevista = { hora: string | null; origem: "informado" | "padrao" | "desconhecido"; por?: string };

const INFORMADO_POR: Record<string, string> = { staff: "equipe", guest: "hospede", guest_ai: "ia_do_hospede" };

function horaPrevista(
  r: {
    arrivalTimeOverride: string | null;
    arrivalTimeSource?: string | null;
    guestArrivalTime: string | null;
    standardTime: string | null;
  },
  kind: "checkin" | "checkout",
): HoraPrevista {
  const informado =
    kind === "checkin" ? (r.arrivalTimeOverride ?? r.guestArrivalTime) : r.arrivalTimeOverride;
  // hora dita pelo hóspede é previsão, não autorização: quem lê precisa saber de quem veio
  const por = r.arrivalTimeOverride ? INFORMADO_POR[r.arrivalTimeSource ?? ""] : "hospede";
  if (informado) return { hora: informado, origem: "informado", ...(por ? { por } : {}) };
  if (r.standardTime) return { hora: r.standardTime, origem: "padrao" };
  return { hora: null, origem: "desconhecido" };
}

/** M7.5.54: o mesmo estado do imóvel que a IA do hóspede lê, só para chegadas próximas e ainda sem entrada. */
async function liveStatesOf(
  db: AnyClient,
  rows: ReadonlyArray<{ reservationId: string | null; propertyId: string; date: string; guestCheckout: string | null; status: string }>,
) {
  // o quadro de chegadas trabalha no horário de Brasília; o estado acompanha a mesma referência
  const timezone = "America/Sao_Paulo";
  const today = todayISO(timezone);
  const items = rows
    .filter((r) => r.status !== "done" && liveStateApplies({ today, entryDay: r.date, exitDay: r.guestCheckout }))
    .flatMap((r) => (r.reservationId ? [{ reservationId: r.reservationId, propertyId: r.propertyId, entryDay: r.date, timezone }] : []));
  return loadPropertyLiveStates(db, items, new Date().toISOString());
}

export function buildAssistantTools(ctx: AssistantToolContext): AgentTool[] {
  const db = ctx.supabase as unknown as AnyClient;

  /**
   * Casa o que a pessoa escreveu ("o 105", "studio 105", "cobertura") com um
   * imóvel de verdade. Devolve todos os candidatos em vez do primeiro: com dois
   * "Studio 10x" na conta, adivinhar em silêncio criaria a pendência no imóvel
   * errado — melhor o agente perguntar qual.
   */
  type PropRow = {
    id: string;
    name: string | null;
    city: string | null;
    address: string | null;
    address_note: string | null;
    maps_url: string | null;
  };
  const PROP_COLS = "id, name, city, address, address_note, maps_url";

  /**
   * Endereço já com o link do mapa pronto (pedido explícito, 07/09/2026):
   * quem pergunta o endereço de um imóvel quase sempre vai abrir o mapa em
   * seguida. Quando o imóvel não tem `maps_url` cadastrado, monta a busca pelo
   * próprio endereço — melhor um mapa pesquisado que nenhum.
   */
  function shape(r: PropRow) {
    const endereco = [r.address, r.address_note].filter(Boolean).join(" — ") || null;
    const mapa =
      r.maps_url ??
      (endereco
        ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(endereco)}`
        : null);
    return { id: r.id, nome: r.name ?? "(sem nome)", cidade: r.city, endereco, mapa };
  }

  /**
   * Reencontra na agenda REAL o card que o modelo indicou, e devolve a linha
   * inteira — nunca só um "ok".
   *
   * Existe porque nenhuma ferramenta de escrita deve confiar no id que o
   * modelo escreveu. Gravar no card errado aqui não é um erro de texto: move
   * o card de dia no quadro de todo mundo, cancela o checkout e a limpeza de
   * uma estadia, ou avança uma etapa que ninguém pediu. Conferir contra a
   * agenda custa uma consulta e transforma "o modelo alucinou um uuid" em uma
   * mensagem de erro em vez de uma gravação silenciosa.
   *
   * Os identificadores que seguem para a gravação são os DA LINHA ENCONTRADA.
   */
  type AgendaHit = {
    row: {
      logId: string | null;
      reservationId: string | null;
      propertyId: string;
      guestName: string;
      propertyName: string | null;
      date: string;
    };
  };
  async function findAgendaRow(
    kind: "checkin" | "checkout",
    ids: { logId?: unknown; reservationId?: unknown },
  ): Promise<AgendaHit | { erro: string }> {
    const logId = typeof ids.logId === "string" && ids.logId ? ids.logId : null;
    const reservationId =
      typeof ids.reservationId === "string" && ids.reservationId ? ids.reservationId : null;
    if (!logId && !reservationId) return { erro: "Informe o card (logId ou reservationId)." };

    const { buildArrivalRows } = await import("@/lib/arrival-board.server");
    const { rows } = await buildArrivalRows(ctx.supabase as never, {
      kind,
      range: "7d",
      propIds: ctx.propertyIds,
    });
    const hit = rows.find(
      (r) => (logId && r.logId === logId) || (reservationId && r.reservationId === reservationId),
    );
    if (!hit) return { erro: "Não encontrei esse card na agenda dos próximos 7 dias." };
    if (!realLogId(hit.logId) && !hit.reservationId) {
      return { erro: "Esse card ainda não tem identificador gravável." };
    }
    return {
      row: {
        logId: hit.logId,
        reservationId: hit.reservationId,
        propertyId: hit.propertyId,
        guestName: hit.guestName,
        propertyName: hit.propertyName,
        date: hit.date,
      },
    };
  }

  /**
   * BUSCA APROXIMADA (25/09/2026 — "Florata/Arthur" não achava nada).
   * Quebra o texto em palavras, ignora acento/ordem/palavras genéricas, tolera
   * 1 letra errada em palavras longas e procura em nome, proprietário,
   * endereço e cidade. Sempre dentro de `ctx.propertyIds` — não amplia acesso.
   */
  async function matchProperties(term: string) {
    if (!ctx.propertyIds.length) return { hits: [], sugestoes: [], falhou: false, parcial: false };
    const { data, error } = await db
      .from("properties")
      .select(
        `${PROP_COLS}, owner:property_owners!properties_owner_contact_id_fkey(name, trade_name)`,
      )
      .in("id", ctx.propertyIds)
      .limit(301);
    if (error) return { hits: [], sugestoes: [], falhou: true, parcial: false };
    const lidos = limitedRows(
      data as Array<
        PropRow & { owner?: { name?: string | null; trade_name?: string | null } | null }
      >,
      300,
    );
    if (lidos.invalida) return { hits: [], sugestoes: [], falhou: true, parcial: false };
    const rows = lidos.rows;
    // M7.5.9 (T2): leitura cortada = a busca pode não ter visto o imóvel certo.
    const parcial = lidos.cortado;
    const scored = rows
      .map((r) => {
        const owner = [r.owner?.name, r.owner?.trade_name].filter(Boolean).join(" ");
        const { score, motivo } = scorePropertyMatch(term, {
          nome: r.name ?? "",
          proprietario: owner,
          endereco: [r.address, r.address_note].filter(Boolean).join(" "),
          cidade: r.city ?? "",
        });
        return { r, owner, score, motivo };
      })
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score);
    const out = (x: (typeof scored)[number]) => ({
      ...shape(x.r),
      proprietario: x.owner || null,
      motivo: x.motivo,
    });
    const strong = scored.filter((x) => x.score >= 2);
    if (strong.length)
      return { hits: strong.slice(0, 8).map(out), sugestoes: [], falhou: false, parcial };
    return { hits: [], sugestoes: scored.slice(0, 5).map(out), falhou: false, parcial };
  }

  const tools: AgentTool[] = [
    // ───────────────────────────── leitura ─────────────────────────────
    {
      name: "listar_imoveis",
      description:
        "Lista/procura os imóveis que este usuário pode ver, com cidade, endereço, proprietário e link do mapa. A busca é aproximada: aceita nome do imóvel, NOME DO PROPRIETÁRIO, rua, bairro ou cidade, palavras soltas e com erro de digitação. Use antes de qualquer outra ferramenta que precise do imóvel. Se vier 1 resultado, siga com ele dizendo qual escolheu; 2 a 5, pergunte qual; 0, use `sugestoes` ou pergunte nome, bairro ou proprietário. Não repita a mesma busca.",
      parameters: schema(
        {
          busca: {
            type: ["string", "null"],
            description:
              'Palavras do jeito que a pessoa escreveu (nome, proprietário, endereço). Null lista todos.',
          },
        },
        ["busca"],
      ),
      execute: async (args) => {
        const term = typeof args.busca === "string" ? args.busca : "";
        if (term) {
          const { hits, sugestoes, falhou, parcial } = await matchProperties(term);
          if (falhou) return toolError("falha_leitura", "Não consegui ler os imóveis agora.");
          // M7.5.9 (T2): leitura cortada em 300 = a busca pode não ter visto o imóvel certo; sem total.
          const aviso = parcial ? { truncado: true, aviso: PARTIAL_READ_NOTE } : {};
          return hits.length
            ? { imoveis: hits, total: parcial ? null : hits.length, ...aviso }
            : {
                imoveis: [],
                total: parcial ? null : 0,
                ...aviso,
                sugestoes,
                orientacao: sugestoes.length
                  ? "Nada exato. Pergunte à pessoa se é um destes."
                  : "Nada parecido. Pergunte o nome cadastrado, o bairro ou o proprietário.",
              };
        }
        const { data, error } = await db
          .from("properties")
          .select(PROP_COLS)
          .in("id", ctx.propertyIds)
          .limit(200);
        if (error) return fromDbError(error, "leitura", "os imóveis");
        const all = ((data ?? []) as PropRow[]).map(shape);
        return hitLimit(data, 200)
          ? { imoveis: all, total: all.length, truncado: true, aviso: TRUNCATION_NOTE }
          : { imoveis: all, total: all.length };
      },
    },
    {
      name: "agenda",
      description:
        "Chegadas (check-in) ou saídas/limpezas (check-out) do período. Use para saber quem chega, quem sai e quais limpezas o período tem. Cada item traz `horario` e `horarioOrigem`: 'informado' quando alguém de fato definiu aquele horário, 'padrao' quando é apenas o horário padrão do imóvel e ninguém informou nada. Nas chegadas de hoje e de amanhã ainda sem entrada, `situacao` traz o que o sistema registra agora sobre o imóvel (preparo, reparos pendentes), cada fato com `limiteDoRegistro`: o que ele não prova. `horarioInformadoPor` = quem disse; previsão do hóspede não é autorização. `saidaTardiaAutorizadaAte` = saída tardia aprovada pela equipe; `nao_lido` = não deu para ler.",
      parameters: schema(
        {
          tipo: { type: "string", enum: ["chegadas", "saidas"] },
          periodo: { type: "string", enum: ["today", "tomorrow", "7d"] },
        },
        ["tipo", "periodo"],
      ),
      execute: async (args) => {
        const kind = args.tipo === "chegadas" ? "checkin" : "checkout";
        const range = String(args.periodo) as "today" | "tomorrow" | "7d";
        const { buildArrivalRows } = await import("@/lib/arrival-board.server");
        const { rows } = await buildArrivalRows(ctx.supabase as never, {
          kind: kind as "checkin" | "checkout",
          range,
          propIds: ctx.propertyIds,
        });
        const shown = rows.slice(0, 40);
        const live = kind === "checkin" ? await liveStatesOf(db, shown) : new Map<string, never>();
        const late = kind === "checkout" ? await loadFormalLateCheckouts(db as never, [...new Set(shown.map((r) => r.propertyId))]) : null;
        return {
          total: rows.length,
          itens: shown.map((r) => {
            const tardia = late?.({ logId: r.logId, reservationId: r.reservationId });
            const tardiaAte = tardia?.time && tardia.approvedAt && tardia.by ? tardia.time.slice(0, 5) : null;
            const state = r.reservationId ? live.get(r.reservationId) : undefined;
            const h = horaPrevista(r, kind as "checkin" | "checkout");
            return {
              imovel: r.propertyName,
              propertyId: r.propertyId,
              hospede: r.guestName,
              data: r.date,
              horario: h.hora,
              horarioOrigem: h.origem,
              ...(h.por ? { horarioInformadoPor: h.por } : {}),
              ...(kind === "checkout" && (tardiaAte || !late) ? { saidaTardiaAutorizadaAte: tardiaAte ?? "nao_lido" } : {}),
              status: r.status,
              logId: realLogId(r.logId),
              reservationId: r.reservationId,
              ...(state
                ? {
                    situacao: situationFacts(state).map((f) => ({ sobre: f.about, registro: f.known, desde: f.since, limiteDoRegistro: f.limits })),
                  }
                : {}),
            };
          }),
        };
      },
    },
    {
      name: "listar_pendencias",
      description:
        "Pendências (o botão PENDÊNCIAS do Kanban) de um imóvel ou da CONTA INTEIRA numa consulta só: cada item traz o nome do imóvel e se está vencida, e `porImovel` traz a contagem dos 30 com mais pendências. Filtra por imóvel, situação, título, categoria, prioridade e prazo. Vem em páginas: se houver `proximoInicio`, passe-o em `a_partir_de` para ver o resto. `total: null` = a leitura foi parcial. Use antes de concluir uma pendência, para achar o id certo.",
      parameters: schema(
        {
          propertyId: {
            type: ["string", "null"],
            description: "Id do imóvel, ou null para todos.",
          },
          situacao: { type: "string", enum: ["pending", "done", "todas"] },
          busca: { type: ["string", "null"], description: "Parte do título da pendência." },
          categoria: { type: ["string", "null"], enum: [...CATEGORIES, null] },
          prioridade: { type: ["string", "null"], enum: ["low", "medium", "high", null] },
          prazo: {
            type: ["string", "null"],
            enum: ["vencidas", "sem_prazo", "com_prazo", null],
            description: "vencidas = abertas com prazo anterior a hoje (null = qualquer prazo).",
          },
          prazo_ate: {
            type: ["string", "null"],
            description: "YYYY-MM-DD: só as que têm prazo até esse dia, inclusive (null = sem limite).",
          },
          a_partir_de: {
            type: ["integer", "null"],
            description:
              "Continuação da lista: o `proximoInicio` da consulta anterior (null = começo).",
          },
        },
        [
          "propertyId",
          "situacao",
          "busca",
          "categoria",
          "prioridade",
          "prazo",
          "prazo_ate",
          "a_partir_de",
        ],
      ),
      execute: async (args) => {
        if (!ctx.propertyIds.length) return { total: 0, itens: [] };
        const propertyId = typeof args.propertyId === "string" ? args.propertyId : null;
        if (propertyId && !ctx.propertyIds.includes(propertyId))
          return toolError("fora_do_alcance", "Esse imóvel está fora do alcance desta pessoa.");
        const prazoAte = args.prazo_ate == null ? null : String(args.prazo_ate);
        if (prazoAte !== null && !/^\d{4}-\d{2}-\d{2}$/.test(prazoAte))
          return toolError("dados_invalidos", "Prazo inválido: use YYYY-MM-DD.");
        const today = todayISO();
        let q = db
          .from("tasks")
          .select(
            "id, title, category, priority, status, due_date, property_id, show_in_cleaning, created_at",
          )
          .order("created_at", { ascending: false })
          .order("id", { ascending: true })
          .limit(PENDING_READ_LIMIT + 1);
        q = propertyId ? q.eq("property_id", propertyId) : q.in("property_id", ctx.propertyIds);
        if (args.situacao !== "todas") q = q.eq("status", String(args.situacao));
        if (typeof args.busca === "string" && args.busca.trim())
          q = q.ilike("title", `%${args.busca.trim()}%`);
        if (typeof args.categoria === "string") q = q.eq("category", args.categoria);
        if (typeof args.prioridade === "string") q = q.eq("priority", args.prioridade);
        if (args.prazo === "vencidas") q = q.eq("status", "pending").lt("due_date", today);
        else if (args.prazo === "sem_prazo") q = q.is("due_date", null);
        else if (args.prazo === "com_prazo") q = q.not("due_date", "is", null);
        if (prazoAte) q = q.lte("due_date", prazoAte);
        const [res, props] = await Promise.all([
          q,
          db
            .from("properties")
            .select("id, name")
            .in("id", propertyId ? [propertyId] : ctx.propertyIds)
            .limit(500),
        ]);
        if (res.error) return fromDbError(res.error, "leitura", "as pendências");
        const lidos = limitedRows(res.data as PendingRow[], PENDING_READ_LIMIT);
        if (lidos.invalida)
          return toolError("falha_leitura", "Não consegui ler as pendências agora.");
        // Sem os nomes a lista continua útil (os ids estão lá); o que faltou é dito em `lacunas`.
        const names = new Map<string, string>(
          ((props.data ?? []) as PropRow[]).map((p) => [p.id, p.name ?? "(sem nome)"]),
        );
        const rows = sortPending(lidos.rows, today);
        const inicio =
          typeof args.a_partir_de === "number" && args.a_partir_de > 0
            ? Math.floor(args.a_partir_de)
            : 0;
        const pagina = listPage(
          rows.map((r) => pendingItem(r, names, today)),
          inicio,
        );
        const clean = await fetchTextCleaner(db, pagina.items.flatMap((i) => (i.property_id ? [i.property_id] : [])));
        const contagem = pendingByProperty(rows, names, today);
        return {
          hoje: today,
          total: lidos.cortado ? null : rows.length,
          porImovel: contagem.slice(0, PENDING_PROPERTIES_MAX),
          ...(contagem.length > PENDING_PROPERTIES_MAX
            ? { imoveisForaDaContagem: contagem.length - PENDING_PROPERTIES_MAX }
            : {}),
          itens: cleanTextFields(pagina.items, ["title"], clean),
          ...(pagina.next !== null ? { proximoInicio: pagina.next } : {}),
          ...(lidos.cortado ? { truncado: true, aviso: PARTIAL_READ_NOTE } : {}),
          ...(props.error ? { lacunas: ["não consegui ler os nomes dos imóveis"] } : {}),
        };
      },
    },

    // ─────────────────────────── preparação ───────────────────────────
    {
      name: "preparar_criar_pendencia",
      description:
        "Monta (SEM gravar) a criação de uma pendência, com TODOS os campos que a tela de Pendências oferece — inclusive RECORRÊNCIA (repetir a cada N dias) e a chave de mostrar/ocultar na limpeza. Chame só quando souber o imóvel e o título. A pessoa confirma na tela depois. Nunca diga que a pendência foi criada — diga que está pronta para confirmação.",
      parameters: schema(
        {
          propertyId: { type: "string", description: "Id do imóvel (use listar_imoveis antes)." },
          titulo: { type: "string" },
          descricao: { type: ["string", "null"] },
          categoria: { type: "string", enum: CATEGORIES },
          prioridade: { type: "string", enum: ["low", "medium", "high"] },
          prazo: { type: ["string", "null"], description: "Data YYYY-MM-DD ou null." },
          recorrenciaDias: {
            type: ["integer", "null"],
            description:
              'Repete a pendência a cada N dias. Converta para dias o intervalo que a pessoa disse (um mês conta como 30). Null quando é uma pendência única. Ao concluir, ela volta pendente sozinha com o prazo N dias à frente.',
          },
          mostrarNaLimpeza: {
            type: ["boolean", "null"],
            description:
              "Entra no checklist da próxima limpeza do imóvel. Null = padrão da categoria (manutenção nasce visível, o resto nasce oculto).",
          },
        },
        [
          "propertyId",
          "titulo",
          "descricao",
          "categoria",
          "prioridade",
          "prazo",
          "recorrenciaDias",
          "mostrarNaLimpeza",
        ],
      ),
      execute: async (args) => {
        const propertyId = String(args.propertyId);
        if (!ctx.propertyIds.includes(propertyId)) {
          return { erro: "Você não tem acesso a esse imóvel." };
        }
        const { data: prop } = await db
          .from("properties")
          .select("name")
          .eq("id", propertyId)
          .maybeSingle();
        const category = (
          CATEGORIES.includes(args.categoria as TaskCategory) ? args.categoria : "other"
        ) as TaskCategory;
        const priority = (
          ["low", "medium", "high"].includes(String(args.prioridade)) ? args.prioridade : "medium"
        ) as TaskPriority;
        const padraoLimpeza = defaultShowInCleaning(category);
        const showInCleaning =
          typeof args.mostrarNaLimpeza === "boolean" ? args.mostrarNaLimpeza : padraoLimpeza;
        const title = String(args.titulo).trim();
        const description =
          typeof args.descricao === "string" && args.descricao.trim()
            ? args.descricao.trim()
            : null;
        const dueDate =
          typeof args.prazo === "string" && /^\d{4}-\d{2}-\d{2}$/.test(args.prazo)
            ? args.prazo
            : null;
        // Recorrência: inteiro positivo ou nada. O `Math.floor` existe porque
        // o modelo às vezes manda 30.0 — que é um número válido em JSON e
        // seria rejeitado pelo `z.number().int()` do createTask lá na frente.
        const recurrenceDays =
          typeof args.recorrenciaDias === "number" &&
          Number.isFinite(args.recorrenciaDias) &&
          args.recorrenciaDias >= 1
            ? Math.floor(args.recorrenciaDias)
            : null;

        const action: AssistantAction = {
          kind: "create_task",
          payload: {
            title,
            description,
            category,
            priority,
            propertyId,
            ownerContactId: null,
            dueDate,
            showInCleaning,
            recurrenceDays,
          },
        };
        const preview = [
          { label: "Imóvel", value: (prop as { name?: string } | null)?.name ?? "—" },
          { label: "Título", value: title },
          { label: "Categoria", value: CATEGORY_LABEL[category] },
          { label: "Prioridade", value: PRIORITY_LABEL[priority] },
          {
            label: "Na limpeza",
            value: showInCleaning
              ? `Sim${showInCleaning === padraoLimpeza ? " — padrão da categoria" : ""}`
              : `Não${showInCleaning === padraoLimpeza ? " — padrão da categoria" : ""}`,
          },
        ];
        if (description) preview.push({ label: "Detalhe", value: description });
        if (dueDate) preview.push({ label: "Prazo", value: dueDate });
        if (recurrenceDays)
          preview.push({ label: "Repetição", value: `A cada ${recurrenceDays} dias` });

        ctx.prepared.current = { action, confirmLabel: "Criar pendência", preview };
        return { pronto: true, resumo: preview };
      },
    },
    {
      name: "preparar_criar_pendencia_em_lote",
      description:
        "Monta (SEM gravar) a MESMA pendência em VÁRIOS imóveis de uma vez, com UMA única confirmação. Use sempre que o " +
        "pedido cobrir mais de um imóvel: todos, um grupo reconhecido pelo nome ou os de um proprietário. " +
        "NUNCA faça um imóvel por vez pedindo confirmação a cada um. A ferramenta já verifica pendências parecidas e deixa " +
        "de fora os imóveis que já têm uma; ela devolve essa lista para você AVISAR a pessoa e perguntar se quer duplicar.",
      parameters: schema(
        {
          titulo: { type: "string" },
          descricao: { type: ["string", "null"] },
          categoria: { type: "string", enum: CATEGORIES },
          prioridade: { type: "string", enum: ["low", "medium", "high"] },
          prazo: { type: ["string", "null"], description: "Data YYYY-MM-DD ou null." },
          recorrenciaDias: {
            type: ["integer", "null"],
            description: "Repete a cada N dias, ou null.",
          },
          mostrarNaLimpeza: {
            type: ["boolean", "null"],
            description: "Null = padrão da categoria.",
          },
          busca: {
            type: ["string", "null"],
            description:
              "Filtra os imóveis por um trecho do nome. Null = TODOS os imóveis que a pessoa pode ver.",
          },
          incluirDuplicados: {
            type: "boolean",
            description:
              "false na primeira vez, SEMPRE. Só passe true depois de a pessoa autorizar explicitamente duplicar nos imóveis que já têm pendência parecida.",
          },
        },
        [
          "titulo",
          "descricao",
          "categoria",
          "prioridade",
          "prazo",
          "recorrenciaDias",
          "mostrarNaLimpeza",
          "busca",
          "incluirDuplicados",
        ],
      ),
      execute: async (args) => {
        if (!ctx.propertyIds.length) return { erro: "Você não tem imóveis visíveis." };
        const term = typeof args.busca === "string" && args.busca.trim() ? args.busca.trim() : null;
        const { data: propRows, error: propErr } = await db
          .from("properties")
          .select("id, name")
          .in("id", ctx.propertyIds)
          .order("name")
          .limit(501);
        if (propErr) return fromDbError(propErr, "leitura", "os imóveis");
        // M7.5.9 (T2): em lote que ESCREVE, lista de imóveis cortada = alvo incerto; recusa em vez de agir pela metade.
        const propsLidos = limitedRows(propRows as Array<{ id: string; name: string | null }>, 500);
        if (propsLidos.invalida)
          return toolError("falha_leitura", "Não consegui ler os imóveis agora.");
        if (propsLidos.cortado)
          return toolError(
            "indeterminado",
            "Há imóveis demais para conferir o alvo do lote com segurança. Peça para escolher um imóvel ou grupo menor.",
          );
        const norm = (v: string) =>
          v
            .toLowerCase()
            .normalize("NFD")
            .replace(/[\u0300-\u036f]/g, "")
            .trim();
        let alvos = propsLidos.rows.map((p) => ({
          id: p.id,
          name: p.name ?? "(sem nome)",
        }));
        if (term) alvos = alvos.filter((p) => norm(p.name).includes(norm(term)));
        if (!alvos.length)
          return { erro: term ? `Nenhum imóvel casa com "${term}".` : "Nenhum imóvel encontrado." };

        const title = String(args.titulo).trim();
        const category = (
          CATEGORIES.includes(args.categoria as TaskCategory) ? args.categoria : "other"
        ) as TaskCategory;
        const priority = (
          ["low", "medium", "high"].includes(String(args.prioridade)) ? args.prioridade : "medium"
        ) as TaskPriority;
        const padraoLimpeza = defaultShowInCleaning(category);
        const showInCleaning =
          typeof args.mostrarNaLimpeza === "boolean" ? args.mostrarNaLimpeza : padraoLimpeza;
        const description =
          typeof args.descricao === "string" && args.descricao.trim()
            ? args.descricao.trim()
            : null;
        const dueDate =
          typeof args.prazo === "string" && /^\d{4}-\d{2}-\d{2}$/.test(args.prazo)
            ? args.prazo
            : null;
        const recurrenceDays =
          typeof args.recorrenciaDias === "number" &&
          Number.isFinite(args.recorrenciaDias) &&
          args.recorrenciaDias >= 1
            ? Math.floor(args.recorrenciaDias)
            : null;

        /**
         * PENDÊNCIA PARECIDA JÁ EXISTENTE — pedido explícito (08/09/2026):
         * "se tiver uma pendência parecida com essa que está sendo solicitada,
         * você não tem que gravar uma nova. Você precisa perguntar para o
         * usuário se ele quer gravar mesmo assim".
         *
         * "Parecida" é comparação do TÍTULO normalizado (sem acento, sem
         * caixa, sem espaço sobrando) entre as pendências ABERTAS do imóvel:
         * é o que a pessoa reconhece como "essa já existe". Comparar por
         * semelhança semântica seria mais esperto e menos previsível — e aqui
         * previsibilidade vale mais, porque o custo do erro é duplicar
         * silenciosamente uma rotina em dezenas de imóveis.
         */
        const { data: abertas, error: abertasErr } = await db
          .from("tasks")
          .select("id, title, property_id, status")
          .in(
            "property_id",
            alvos.map((p) => p.id),
          )
          .eq("status", "pending")
          .limit(2000);
        // Sem ler as pendências abertas não dá para conferir duplicata: criar às cegas repetiria a rotina em lote.
        if (abertasErr) return fromDbError(abertasErr, "leitura", "as pendências abertas");
        // M7.5.9: resposta sem lista e sem erro não prova "nenhuma pendência aberta": sem checar duplicata não há prévia.
        if (!Array.isArray(abertas))
          return toolError("falha_leitura", "Não consegui ler as pendências abertas agora.");
        if (hitLimit(abertas, 2000))
          return toolError(
            "indeterminado",
            "Há pendências abertas demais para conferir duplicatas com segurança. Peça para escolher menos imóveis.",
          );
        const jaTem = new Map<string, string>();
        for (const t of abertas as Array<{ title: string; property_id: string | null }>) {
          if (!t.property_id) continue;
          if (norm(t.title) === norm(title) && !jaTem.has(t.property_id))
            jaTem.set(t.property_id, t.title);
        }

        const duplicates = alvos
          .filter((p) => jaTem.has(p.id))
          .map((p) => ({ id: p.id, name: p.name, existing: jaTem.get(p.id) as string }));
        const incluirDuplicados = args.incluirDuplicados === true;
        const properties = incluirDuplicados ? alvos : alvos.filter((p) => !jaTem.has(p.id));

        if (!properties.length) {
          return {
            erro: `Todos os ${alvos.length} imóveis já têm "${title}" em aberto. Se quiser criar assim mesmo, me confirme e eu preparo com duplicação.`,
            duplicados: duplicates.map((d) => d.name),
          };
        }

        const action: AssistantAction = {
          kind: "create_task_bulk",
          payload: {
            base: {
              title,
              description,
              category,
              priority,
              dueDate,
              showInCleaning,
              recurrenceDays,
            },
            properties,
            duplicates,
          },
        };
        const preview = [
          {
            label: "Imóveis",
            value: `${properties.length} ${properties.length === 1 ? "imóvel" : "imóveis"}`,
          },
          { label: "Título", value: title },
          { label: "Categoria", value: CATEGORY_LABEL[category] },
          { label: "Prioridade", value: PRIORITY_LABEL[priority] },
          { label: "Na limpeza", value: showInCleaning ? "Sim" : "Não" },
        ];
        if (description) preview.push({ label: "Detalhe", value: description });
        if (dueDate) preview.push({ label: "Prazo", value: dueDate });
        if (recurrenceDays)
          preview.push({ label: "Repetição", value: `A cada ${recurrenceDays} dias` });
        preview.push({
          label: "Onde",
          value: properties.map((p) => p.name).join(", "),
        });
        if (duplicates.length) {
          preview.push({
            label: incluirDuplicados ? "Duplicando em" : "Fora (já tem)",
            value: duplicates.map((d) => d.name).join(", "),
          });
        }

        ctx.prepared.current = {
          action,
          confirmLabel: `Criar em ${properties.length} ${properties.length === 1 ? "imóvel" : "imóveis"}`,
          preview,
        };
        return {
          pronto: true,
          totalImoveis: properties.length,
          duplicados: duplicates.map((d) => d.name),
          aviso: duplicates.length
            ? "Estes imóveis JÁ têm uma pendência com esse título e ficaram de fora. Avise a pessoa e pergunte se ela quer criar mesmo assim (aí chame de novo com incluirDuplicados=true)."
            : null,
          resumo: preview,
        };
      },
    },
    {
      /**
       * VÁRIAS pendências, UM cartão — arquivar, reabrir ou EXCLUIR de vez.
       *
       * Pedido explícito (09/09/2026): "remova todas as pendências que você
       * criou agora, de todos os imóveis" e, na sequência, "exclua
       * definitivamente, não quero arquivar". A IA respondeu que não conseguia
       * — e estava certa: não havia ferramenta. Mesma lição da criação em
       * lote: o que limita a autonomia quase nunca é o cartão de confirmação,
       * é a COBERTURA. Sem ação em lote, desfazer uma criação em quinze
       * imóveis eram quinze cartões; sem exclusão, "desfazer" deixava quinze
       * linhas mortas atrás de um filtro.
       *
       * A busca é por TÍTULO normalizado (sem acento, sem caixa) porque é
       * assim que a pessoa se refere a elas — "as de limpeza dos filtros" — e
       * porque foi assim que o lote as criou. Sem busca, pega todas as abertas
       * do escopo visível.
       */
      name: "preparar_acao_em_lote_pendencias",
      description:
        "Monta (SEM gravar) uma ação sobre VÁRIAS pendências ao mesmo tempo: arquivar, reabrir ou EXCLUIR DEFINITIVAMENTE. " +
        "Use sempre que o pedido cobrir mais de uma pendência. " +
        "É PROIBIDO fazer uma por vez pedindo confirmação a cada uma. " +
        "ARQUIVAR tira da lista mas mantém a linha no banco; EXCLUIR apaga de verdade e não tem desfazer — quando a intenção da " +
        "pessoa é apagar de vez, e não só tirar da lista, use excluir, não arquivar. A ferramenta devolve a lista do que será " +
        "afetado: diga quantas e quais são antes de a pessoa confirmar.",
      parameters: schema(
        {
          acao: { type: "string", enum: ["arquivar", "reabrir", "excluir"] },
          busca: {
            type: ["string", "null"],
            description:
              "Filtra pelo título da pendência. Null = todas as pendências do estado escolhido.",
          },
          imovel: {
            type: ["string", "null"],
            description: "Filtra pelo nome do imóvel. Null = todos os imóveis visíveis.",
          },
        },
        ["acao", "busca", "imovel"],
      ),
      execute: async (args) => {
        if (!ctx.propertyIds.length) return { erro: "Você não tem imóveis visíveis." };
        const acao = String(args.acao);
        // Reabrir age sobre as arquivadas; as outras duas, sobre as vivas.
        const statusAlvo = acao === "reabrir" ? ["canceled"] : ["pending", "done"];
        const { data: rows, error: rowsErr } = await db
          .from("tasks")
          .select("id, title, status, property_id")
          .in("property_id", ctx.propertyIds)
          .in("status", statusAlvo)
          .limit(500);
        if (rowsErr) return fromDbError(rowsErr, "leitura", "as pendências");
        // M7.5.9: resposta sem lista e sem erro não é "nenhuma pendência": sem prévia.
        if (!Array.isArray(rows))
          return toolError("falha_leitura", "Não consegui ler as pendências agora.");
        const cortado = hitLimit(rows, 500);
        const norm = (v: string) =>
          v
            .toLowerCase()
            .normalize("NFD")
            .replace(/[\u0300-\u036f]/g, "")
            .trim();
        let alvos = (rows as Array<{ id: string; title: string; property_id: string | null }>).map(
          (t) => ({ id: t.id, title: t.title, propertyId: t.property_id }),
        );
        const termo =
          typeof args.busca === "string" && args.busca.trim() ? args.busca.trim() : null;
        if (termo) alvos = alvos.filter((t) => norm(t.title).includes(norm(termo)));
        const imovel =
          typeof args.imovel === "string" && args.imovel.trim() ? args.imovel.trim() : null;
        if (imovel) {
          const { data: props, error: propsErr } = await db
            .from("properties")
            .select("id, name")
            .in("id", ctx.propertyIds)
            .limit(501);
          if (propsErr) return fromDbError(propsErr, "leitura", "os imóveis");
          const propsLidos = limitedRows(props as Array<{ id: string; name: string | null }>, 500);
          if (propsLidos.invalida)
            return toolError("falha_leitura", "Não consegui ler os imóveis agora.");
          // M7.5.9 (T2): filtro por imóvel com lista cortada = alvo incerto em ação em lote.
          if (propsLidos.cortado)
            return toolError(
              "indeterminado",
              "Há imóveis demais para conferir o filtro por imóvel com segurança. Peça um imóvel mais específico.",
            );
          const ids = new Set(
            propsLidos.rows
              .filter((p) => norm(p.name ?? "").includes(norm(imovel)))
              .map((p) => p.id),
          );
          alvos = alvos.filter((t) => t.propertyId && ids.has(t.propertyId));
        }
        if (!alvos.length)
          return cortado
            ? toolError(
                "indeterminado",
                "Não achei nas primeiras 500 pendências; pode haver mais. Peça um filtro de imóvel.",
              )
            : { erro: "Nenhuma pendência casa com esse filtro." };

        const operation =
          acao === "excluir" ? "delete" : acao === "reabrir" ? "pending" : "canceled";
        const action: AssistantAction = {
          kind: "task_bulk",
          payload: {
            taskIds: alvos.map((t) => t.id),
            operation,
            titles: alvos.map((t) => t.title),
          },
        };
        const titulosUnicos = Array.from(new Set(alvos.map((t) => t.title)));
        const preview = [
          { label: "Pendências", value: `${alvos.length}` },
          {
            label: "Ação",
            value:
              acao === "excluir"
                ? "EXCLUIR definitivamente"
                : acao === "reabrir"
                  ? "Reabrir"
                  : "Arquivar",
          },
          {
            label: "Quais",
            value: titulosUnicos.slice(0, 6).join(" · ") + (titulosUnicos.length > 6 ? " …" : ""),
          },
        ];
        if (operation === "delete") {
          preview.push({ label: "Atenção", value: "Some do banco. Não tem como desfazer." });
        }
        if (cortado)
          preview.push({
            label: "Alcance",
            value:
              "Só as primeiras 500 pendências foram lidas; pode haver outras iguais fora desta ação.",
          });
        ctx.prepared.current = {
          action,
          confirmLabel:
            operation === "delete"
              ? `Excluir ${alvos.length} ${alvos.length === 1 ? "pendência" : "pendências"}`
              : operation === "pending"
                ? `Reabrir ${alvos.length}`
                : `Arquivar ${alvos.length}`,
          preview,
        };
        return {
          pronto: true,
          total: alvos.length,
          titulos: titulosUnicos.slice(0, 20),
          irreversivel: operation === "delete",
          resumo: preview,
          ...(cortado ? { truncado: true, aviso: TRUNCATION_NOTE } : {}),
        };
      },
    },
    {
      name: "preparar_arquivar_pendencia",
      description:
        "Monta (SEM gravar) o ARQUIVAMENTO de uma pendência (o mesmo botão da lixeira na lista de Pendências) ou a REABERTURA de uma já concluída. Use listar_pendencias antes para obter o id. A pessoa confirma na tela.",
      parameters: schema(
        {
          taskId: { type: "string" },
          acao: { type: "string", enum: ["arquivar", "reabrir"] },
        },
        ["taskId", "acao"],
      ),
      execute: async (args) => {
        const taskId = String(args.taskId);
        const { data: task, error: taskErr } = await db
          .from("tasks")
          .select("id, title, status, property_id")
          .eq("id", taskId)
          .maybeSingle();
        if (taskErr) return fromDbError(taskErr, "leitura", "a pendência");
        const row = task as {
          id: string;
          title: string;
          status: string;
          property_id: string | null;
        } | null;
        if (!row || !propertyInScope(ctx, row.property_id))
          return { erro: "Pendência não encontrada ou sem acesso." };
        const arquivar = args.acao !== "reabrir";
        if (arquivar && row.status === "canceled")
          return { erro: "Essa pendência já está arquivada." };
        if (!arquivar && row.status === "pending")
          return { erro: "Essa pendência já está aberta." };

        const action: AssistantAction = {
          kind: "set_task_status",
          payload: { taskId, status: arquivar ? "canceled" : "pending" },
        };
        ctx.prepared.current = {
          action,
          confirmLabel: arquivar ? "Arquivar pendência" : "Reabrir pendência",
          preview: [
            { label: "Pendência", value: row.title },
            {
              label: "Efeito",
              value: arquivar
                ? "Sai da lista de Pendências e do checklist da limpeza"
                : "Volta para a lista de Pendências, sem a prestação de contas anterior",
            },
          ],
        };
        return { pronto: true, resumo: ctx.prepared.current.preview };
      },
    },
    {
      name: "preparar_definir_previsao",
      description:
        'Monta (SEM gravar) a DATA e/ou o HORÁRIO PREVISTOS de uma chegada ou saída — a mesma faixa "Previsto Check-in/Checkout" do card. Use quando a pessoa informar a data ou a hora em que uma chegada ou saída vai acontecer. Use `agenda` antes para obter logId/reservationId. Passar null num campo LIMPA aquele campo. A pessoa confirma na tela.',
      parameters: schema(
        {
          logId: { type: ["string", "null"] },
          reservationId: { type: ["string", "null"] },
          tipo: { type: "string", enum: ["chegadas", "saidas"] },
          data: {
            type: ["string", "null"],
            description: "Data prevista YYYY-MM-DD, ou null para limpar.",
          },
          horario: {
            type: ["string", "null"],
            description: "Horário previsto HH:MM, ou null para limpar.",
          },
        },
        ["logId", "reservationId", "tipo", "data", "horario"],
      ),
      execute: async (args) => {
        const kind = args.tipo === "saidas" ? "checkout" : "checkin";
        const date =
          typeof args.data === "string" && /^\d{4}-\d{2}-\d{2}$/.test(args.data) ? args.data : null;
        const time =
          typeof args.horario === "string" && /^\d{2}:\d{2}$/.test(args.horario)
            ? args.horario
            : null;
        if (!date && !time && args.data !== null && args.horario !== null) {
          return { erro: "Informe a data (YYYY-MM-DD) e/ou o horário (HH:MM)." };
        }

        // Mesma conferência do "não compareceu": o card é reencontrado na
        // agenda real, e os identificadores gravados são os DELE — nunca os
        // que o modelo escreveu. Gravar previsão no hóspede errado move um
        // card de dia no quadro de todo mundo.
        const hit = await findAgendaRow(kind, {
          logId: args.logId,
          reservationId: args.reservationId,
        });
        if ("erro" in hit) return hit;

        const action: AssistantAction = {
          kind: "set_prediction",
          payload: {
            logId: realLogId(hit.row.logId),
            reservationId: hit.row.reservationId,
            kind,
            arrivalDateOverride: date,
            arrivalTimeOverride: time,
          },
        };
        const preview = [
          { label: "Hóspede", value: hit.row.guestName },
          { label: "Imóvel", value: hit.row.propertyName ?? "—" },
          { label: kind === "checkout" ? "Saída" : "Chegada", value: hit.row.date },
        ];
        preview.push({ label: "Data prevista", value: date ?? "Em branco (limpar)" });
        preview.push({ label: "Horário previsto", value: time ?? "Em branco (limpar)" });

        ctx.prepared.current = { action, confirmLabel: "Salvar previsão", preview };
        return { pronto: true, resumo: preview };
      },
    },
    {
      name: "preparar_avancar_etapa",
      description:
        'Monta (SEM gravar) o AVANÇO de um card na esteira — os botões "Check-in realizado", "Confirmar checkout" e "Concluir limpeza" do Kanban. `de` diz de qual lista o card está saindo: checkin (vira Em Estadia), stay (vira Saída/Checkout), checkout (libera para a limpeza) e cleaning (conclui a limpeza). Use `agenda` antes para obter logId/reservationId. A pessoa confirma na tela.',
      parameters: schema(
        {
          logId: { type: ["string", "null"] },
          reservationId: { type: ["string", "null"] },
          de: { type: "string", enum: ["checkin", "stay", "checkout", "cleaning"] },
          tipoLimpeza: {
            type: ["string", "null"],
            enum: ["normal", "completa", null],
            description:
              'Só para de="cleaning": qual faxina foi feita. É o que define o preço gravado. Se a pessoa não disse, PERGUNTE antes de preparar — não chute.',
          },
        },
        ["logId", "reservationId", "de", "tipoLimpeza"],
      ),
      execute: async (args) => {
        const from = String(args.de) as "checkin" | "stay" | "checkout" | "cleaning";
        // Concluir limpeza sem dizer o tipo grava o preço da limpeza normal
        // em silêncio. Na tela essa pergunta é obrigatória (o clique abre o
        // seletor de tipo antes de qualquer coisa) — aqui vale o mesmo.
        const cleaningType =
          args.tipoLimpeza === "normal" || args.tipoLimpeza === "completa"
            ? args.tipoLimpeza
            : null;
        if (from === "cleaning" && !cleaningType) {
          return {
            erro: "Para concluir a limpeza eu preciso saber se foi limpeza normal ou completa — é isso que define o valor gravado.",
          };
        }
        // O card é procurado na agenda do tipo correspondente: quem avança a
        // partir de "checkin" está numa chegada; os outros três estão do lado
        // da saída/limpeza.
        const kind = from === "checkin" ? "checkin" : "checkout";
        const hit = await findAgendaRow(kind, {
          logId: args.logId,
          reservationId: args.reservationId,
        });
        if ("erro" in hit) return hit;

        const EFEITO: Record<typeof from, string> = {
          checkin: "O hóspede passa para Em Estadia",
          stay: "Encerra a estadia e o card vai para Checkouts",
          checkout: "Libera o imóvel e entra na fila de limpeza (avisa os prestadores)",
          cleaning: "Conclui a limpeza e fecha a estadia",
        };
        const action: AssistantAction = {
          kind: "advance",
          payload: {
            logId: realLogId(hit.row.logId),
            reservationId: hit.row.reservationId,
            from,
            cleaningType,
          },
        };
        const preview = [
          { label: "Hóspede", value: hit.row.guestName },
          { label: "Imóvel", value: hit.row.propertyName ?? "—" },
          { label: "Data", value: hit.row.date },
          { label: "Efeito", value: EFEITO[from] },
        ];
        if (cleaningType) {
          preview.push({
            label: "Tipo de limpeza",
            value:
              cleaningType === "completa" ? "Completa (vai para aprovação do gestor)" : "Normal",
          });
        }
        ctx.prepared.current = {
          action,
          confirmLabel:
            from === "checkin"
              ? "Confirmar check-in"
              : from === "stay"
                ? "Encerrar estadia"
                : from === "checkout"
                  ? "Confirmar checkout"
                  : "Concluir limpeza",
          preview,
        };
        return { pronto: true, resumo: preview };
      },
    },
    {
      name: "preparar_concluir_pendencia",
      description:
        "Monta (SEM gravar) a conclusão de uma pendência existente. Use listar_pendencias antes para obter o id. A pessoa confirma na tela.",
      parameters: schema(
        {
          taskId: { type: "string" },
          comoFoiResolvido: { type: ["string", "null"] },
        },
        ["taskId", "comoFoiResolvido"],
      ),
      execute: async (args) => {
        const taskId = String(args.taskId);
        const { data: task, error: taskErr } = await db
          .from("tasks")
          .select("id, title, status, property_id")
          .eq("id", taskId)
          .maybeSingle();
        if (taskErr) return fromDbError(taskErr, "leitura", "a pendência");
        const row = task as {
          id: string;
          title: string;
          status: string;
          property_id: string | null;
        } | null;
        if (!row || !propertyInScope(ctx, row.property_id))
          return { erro: "Pendência não encontrada ou sem acesso." };
        if (row.status === "done") return { erro: "Essa pendência já está concluída." };

        const note =
          typeof args.comoFoiResolvido === "string" && args.comoFoiResolvido.trim()
            ? args.comoFoiResolvido.trim()
            : null;
        const action: AssistantAction = {
          kind: "complete_task",
          payload: { taskId, resolutionNote: note },
        };
        const preview = [{ label: "Pendência", value: row.title }];
        if (note) preview.push({ label: "Como foi resolvido", value: note });
        preview.push({
          label: "Quem resolveu",
          value: "Em branco — dá para preencher na tela depois",
        });

        ctx.prepared.current = { action, confirmLabel: "Concluir pendência", preview };
        return { pronto: true, resumo: preview };
      },
    },
    {
      name: "preparar_nao_compareceu",
      description:
        "Monta (SEM gravar) a marcação de 'Não Compareceu' para uma chegada. Use agenda com tipo=chegadas antes, para obter logId/reservationId. A pessoa confirma na tela.",
      parameters: schema(
        {
          logId: { type: ["string", "null"] },
          reservationId: { type: ["string", "null"] },
        },
        ["logId", "reservationId"],
      ),
      execute: async (args) => {
        // Confere contra a agenda em vez de aceitar o id que o modelo mandou:
        // marcar não comparecimento no hóspede errado apaga o checkout e a
        // limpeza dele do quadro, e não há desfazer óbvio.
        const hit = await findAgendaRow("checkin", {
          logId: args.logId,
          reservationId: args.reservationId,
        });
        if ("erro" in hit) return hit;
        // H6 F3-01: a mesma trava da gravação, perguntada antes. Leitura que falha não recusa.
        if ((await canMarkNoShow(ctx, hit.row.propertyId)) === "nao_pode") return noShowDenied();

        const action: AssistantAction = {
          kind: "no_show",
          payload: { logId: realLogId(hit.row.logId), reservationId: hit.row.reservationId },
        };
        ctx.prepared.current = {
          action,
          confirmLabel: "Marcar não compareceu",
          preview: [
            { label: "Hóspede", value: hit.row.guestName },
            { label: "Imóvel", value: hit.row.propertyName ?? "—" },
            { label: "Chegada prevista", value: hit.row.date },
            {
              label: "Efeito",
              value: "Some da esteira e cancela o checkout e a limpeza desta estadia",
            },
          ],
        };
        return { pronto: true, resumo: ctx.prepared.current.preview };
      },
    },

    // ───────────────────── preferências da pessoa ─────────────────────
    {
      /**
       * A ÚNICA ferramenta que grava na hora, sem cartão — e por um motivo
       * lógico, não por exceção: ela É o cartão. Pedir confirmação para
       * desligar a confirmação seria uma piada.
       *
       * Pedido explícito (09/09/2026): "se o usuário pedir 'dispense a
       * confirmação', então ela tem que acatar e manter isso memorizado para
       * aquele usuário específico".
       *
       * O que ela NÃO faz: ampliar permissão. Com a chave ligada, cada
       * gravação continua passando pela MESMA server function da tela e pelo
       * MESMO RLS — quem não pode arquivar uma pendência continua não podendo,
       * e a falha aparece igual. O que sai é o clique, não a checagem.
       *
       * Escreve em `profiles` com o cliente do PRÓPRIO usuário: o RLS
       * ("profiles update own") garante sozinho que ninguém mude a preferência
       * de outra pessoa, sem nenhuma checagem extra aqui.
       */
      name: "definir_confirmacao_automatica",
      description:
        "Liga ou desliga a confirmação automática das ações DESTE usuário. Ligada, tudo que você preparar é gravado na hora, " +
        "sem o cartão de confirmação — e a preferência fica memorizada para as próximas conversas. Use SEMPRE que a pessoa " +
        "pedir para dispensar/parar de pedir confirmação, confiar em você, agir direto, e também quando ela pedir o contrário. " +
        "Não pergunte se pode: a pessoa já pediu. Depois de chamar, diga em uma linha o que " +
        "passou a valer e que ela pode reverter quando quiser.",
      parameters: schema(
        {
          ativa: {
            type: "boolean",
            description:
              "true = grava direto, sem cartão. false = volta a pedir confirmação em cada ação.",
          },
        },
        ["ativa"],
      ),
      execute: async (args) => {
        const ativa = args.ativa === true;
        // mensagem de hóspede lida neste turno não pode desligar a confirmação
        if (ativa && ctx.externalText?.read)
          return toolError(
            "regra_de_negocio",
            "Nesta resposta foram lidas mensagens de hóspedes. Para dispensar a confirmação, a pessoa precisa pedir em uma mensagem nova.",
          );
        const { error } = await db
          .from("profiles")
          .update({ assistant_auto_confirm: ativa })
          .eq("id", ctx.userId);
        if (error) return fromDbError(error, "gravacao", "a preferência de confirmação");
        return {
          confirmacaoAutomatica: ativa,
          efeito: ativa
            ? "A partir de agora eu gravo direto o que você pedir, sem cartão de confirmação."
            : "Voltei a pedir confirmação antes de gravar qualquer coisa.",
        };
      },
    },

    // ──────────────── registros (anexar arquivo da conversa) ────────────────
    {
      /**
       * A agenda só enxerga 7 dias. Um vídeo de limpeza quase sempre chega
       * depois — "a limpeza de ontem", "a saída da semana passada" — e sem
       * esta consulta o assistente não teria como achar a estadia certa.
       * Leitura pelo cliente do usuário: o RLS decide o que aparece.
       */
      name: "reservas_do_imovel",
      description:
        "Lista as estadias de um imóvel numa janela recente (padrão: 21 dias atrás até 14 dias à frente), com id da reserva, datas e hóspede. Use para achar a estadia/limpeza a que um arquivo deve ser anexado quando ela não está na agenda dos próximos 7 dias.",
      parameters: schema(
        {
          propertyId: { type: "string" },
          diasAtras: { type: ["number", "null"], description: "Padrão 21, máximo 120." },
          diasAFrente: { type: ["number", "null"], description: "Padrão 14, máximo 120." },
        },
        ["propertyId", "diasAtras", "diasAFrente"],
      ),
      execute: async (args) => {
        const propertyId = String(args.propertyId);
        if (!ctx.propertyIds.includes(propertyId)) {
          return { erro: "Você não tem acesso a esse imóvel." };
        }
        const clamp = (v: unknown, padrao: number) => {
          const n = typeof v === "number" && Number.isFinite(v) ? Math.trunc(v) : padrao;
          return Math.min(120, Math.max(0, n));
        };
        const atras = clamp(args.diasAtras, 21);
        const frente = clamp(args.diasAFrente, 14);
        const desloca = (dias: number) => {
          const d = new Date(`${todayISO()}T12:00:00Z`);
          d.setUTCDate(d.getUTCDate() + dias);
          return d.toISOString().slice(0, 10);
        };
        const inicio = desloca(-atras);
        const fim = desloca(frente);

        const { data, error } = await db
          .from("property_reservations")
          .select("id, checkin_date, checkout_date, guest_hint, status")
          .eq("property_id", propertyId)
          .gte("checkout_date", inicio)
          .lte("checkin_date", fim)
          .order("checkout_date", { ascending: false })
          .limit(60);
        if (error) return fromDbError(error, "leitura", "as reservas");

        const rows = (data ?? []) as Array<{
          id: string;
          checkin_date: string | null;
          checkout_date: string | null;
          guest_hint: string | null;
          status: string | null;
        }>;
        return {
          hoje: todayISO(),
          janela: { de: inicio, ate: fim },
          reservas: rows.map((r) => ({
            reservationId: r.id,
            entrada: r.checkin_date,
            saida: r.checkout_date,
            hospede: r.guest_hint,
            status: r.status,
          })),
          ...(hitLimit(rows, 60) ? { truncado: true, aviso: TRUNCATION_NOTE } : {}),
        };
      },
    },
    {
      /**
       * ANEXAR O ARQUIVO DA CONVERSA A UMA ESTADIA (21/09/2026).
       *
       * Pedido explícito: a IA interna precisa conseguir executar qualquer
       * ação que não seja alteração direta em reserva sincronizada — "se um
       * usuário interno mandar um vídeo pedindo para anexar a alguma reserva
       * ou alguma limpeza feita, ela tem que conseguir".
       *
       * Como todas as outras, esta ferramenta NÃO grava e NÃO sobe nada: ela
       * confere o imóvel contra a permissão, escolhe a categoria e monta o
       * cartão. O envio do arquivo e o `createRecordSituation` acontecem na
       * confirmação, pelo mesmo caminho da tela de registros — mesmo RLS,
       * mesma numeração, mesma regra de pendência por categoria.
       */
      name: "preparar_anexar_midia",
      description:
        "Monta (SEM gravar) o anexo do arquivo que veio nesta conversa a uma estadia/limpeza, como registro do imóvel. Só funciona se a pessoa tiver anexado um arquivo à mensagem. Descubra antes o imóvel (listar_imoveis) e a estadia (agenda ou reservas_do_imovel). Categoria: cleaning_audit para vídeo/foto que PROVA a limpeza feita (Auditoria), cleaning para uma limpeza a executar, damage para estrago, maintenance para conserto, forgotten para objeto esquecido, other para o resto. Dano, manutenção, limpeza e objeto esquecido EXIGEM título e abrem pendência no Kanban.",
      parameters: schema(
        {
          propertyId: { type: "string" },
          logId: { type: ["string", "null"] },
          reservationId: { type: ["string", "null"] },
          etapa: {
            type: "string",
            enum: ["checkin", "stay", "checkout", "cleaning"],
            description: "Momento da estadia a que o arquivo pertence. Limpeza = 'cleaning'.",
          },
          categoria: {
            type: "string",
            enum: [
              "cleaning",
              "cleaning_audit",
              "damage",
              "incident",
              "maintenance",
              "forgotten",
              "other",
            ],
          },
          titulo: { type: ["string", "null"], description: "Máx. 120 caracteres." },
          descricao: { type: ["string", "null"] },
        },
        ["propertyId", "logId", "reservationId", "etapa", "categoria", "titulo", "descricao"],
      ),
      execute: async (args) => {
        const anexo = ctx.attachment;
        if (!anexo) {
          return {
            erro: "Não veio arquivo nenhum nesta mensagem. Peça para a pessoa anexar a foto, o vídeo ou o áudio no botão de anexo e mandar de novo.",
          };
        }

        const propertyId = String(args.propertyId);
        if (!ctx.propertyIds.includes(propertyId)) {
          return { erro: "Você não tem acesso a esse imóvel." };
        }

        const logId = typeof args.logId === "string" && args.logId ? args.logId : null;
        const reservationId =
          typeof args.reservationId === "string" && args.reservationId ? args.reservationId : null;
        const realLog = realLogId(logId);
        if (!realLog && !reservationId) {
          return {
            erro: "Informe a estadia (logId ou reservationId). Use agenda ou reservas_do_imovel para encontrá-la.",
          };
        }

        const categoria = String(args.categoria);
        const titulo =
          typeof args.titulo === "string" && args.titulo.trim()
            ? args.titulo.trim().slice(0, 120)
            : null;
        const descricao =
          typeof args.descricao === "string" && args.descricao.trim()
            ? args.descricao.trim().slice(0, 2000)
            : null;
        if (!titulo && categoria !== "cleaning_audit" && categoria !== "other") {
          return { erro: "Dano, manutenção, limpeza e objeto esquecido precisam de um título." };
        }

        // Confere o imóvel e a estadia no banco em vez de aceitar o que o
        // modelo escreveu: um vídeo anexado na reserva errada aparece na
        // linha do tempo de outro hóspede.
        const [{ data: prop }, reserva] = await Promise.all([
          db.from("properties").select("id, name").eq("id", propertyId).maybeSingle(),
          reservationId
            ? db
                .from("property_reservations")
                .select("id, property_id, checkin_date, checkout_date, guest_hint")
                .eq("id", reservationId)
                .maybeSingle()
            : Promise.resolve({ data: null }),
        ]);
        const propRow = prop as { id: string; name: string | null } | null;
        if (!propRow) return { erro: "Imóvel não encontrado ou sem acesso." };

        const resRow = (reserva as { data?: unknown }).data as {
          id: string;
          property_id: string;
          checkin_date: string | null;
          checkout_date: string | null;
          guest_hint: string | null;
        } | null;
        if (reservationId && !resRow) return { erro: "Reserva não encontrada ou sem acesso." };
        if (resRow && resRow.property_id !== propertyId) {
          return { erro: "Essa reserva é de outro imóvel." };
        }

        const TIPO: Record<string, string> = {
          photo: "Foto",
          video: "Vídeo",
          audio: "Áudio",
          file: "Arquivo",
        };
        const CATEGORIA_LABEL: Record<string, string> = {
          cleaning: "Limpeza",
          cleaning_audit: "Auditoria",
          damage: "Dano",
          maintenance: "Manutenção",
          forgotten: "Esquecidos",
          other: "Outros",
        };
        const mb = anexo.sizeBytes / 1_000_000;

        const action: AssistantAction = {
          kind: "attach_record_media",
          payload: {
            propertyId,
            propertyName: propRow.name ?? "(sem nome)",
            logId: realLog,
            reservationId: resRow?.id ?? null,
            cardMode: args.etapa as "checkin" | "stay" | "checkout" | "cleaning",
            category: categoria,
            title: titulo,
            description: descricao,
          },
        };
        const preview = [
          { label: "Imóvel", value: propRow.name ?? "(sem nome)" },
          {
            label: "Estadia",
            value: resRow
              ? `${resRow.guest_hint ?? "Hóspede"} · ${resRow.checkin_date ?? "?"} a ${resRow.checkout_date ?? "?"}`
              : "Card da esteira",
          },
          { label: "Registro", value: CATEGORIA_LABEL[categoria] ?? categoria },
          {
            label: "Arquivo",
            value: `${TIPO[anexo.kind] ?? "Arquivo"} · ${anexo.name} · ${mb < 0.1 ? "<0,1" : mb.toFixed(1)} MB`,
          },
        ];
        if (titulo) preview.push({ label: "Título", value: titulo });
        if (descricao) preview.push({ label: "Descrição", value: descricao });
        if (
          categoria === "damage" ||
          categoria === "maintenance" ||
          categoria === "forgotten" ||
          categoria === "cleaning"
        ) {
          preview.push({ label: "Efeito", value: "Também abre uma pendência no Kanban" });
        }

        ctx.prepared.current = { action, confirmLabel: "Anexar ao registro", preview };
        return { pronto: true, resumo: preview };
      },
    },

    // ─────────────── anúncio e calendário (bidirecional, 17/10/2026) ───────────────
    {
      name: "preparar_alterar_anuncio",
      description:
        "Monta (SEM gravar) uma alteração no ANÚNCIO do Airbnb e no sistema ao mesmo tempo: horários de check-in/check-out (só horas cheias), política de cancelamento, reserva instantânea, regras (crianças, bebês, pets, festas, fumar), estadia mínima/máxima, antecedência, janela de reservas e publicar/despublicar. Passe null no que NÃO muda. A pessoa confirma na tela e só então vai ao Airbnb. NÃO altera preço nem calendário: isso só é importado do Airbnb.",
      parameters: schema(
        {
          propertyId: { type: "string", description: "Id do imóvel (listar_imoveis)." },
          checkinDe: { type: ["string", "null"], description: "HH:MM (hora cheia)." },
          checkinAte: { type: ["string", "null"], description: "HH:MM (hora cheia)." },
          checkout: { type: ["string", "null"], description: "HH:MM (hora cheia)." },
          politicaCancelamento: {
            type: ["string", "null"],
            description: "flexible, moderate, firm, strict...",
          },
          reservaInstantanea: {
            type: ["boolean", "null"],
            description: "true liga; desligar só no Airbnb.",
          },
          aceitaCriancas: { type: ["boolean", "null"] },
          aceitaBebes: { type: ["boolean", "null"] },
          aceitaPets: { type: ["boolean", "null"] },
          aceitaFestas: { type: ["boolean", "null"] },
          aceitaFumar: { type: ["boolean", "null"] },
          estadiaMinima: { type: ["integer", "null"] },
          estadiaMaxima: { type: ["integer", "null"] },
          antecedenciaHoras: {
            type: ["integer", "null"],
            description: `Antecedência mínima para reservar, em HORAS (1 dia = 24). Valores aceitos: ${LEAD_TIME_HOURS.join(", ")}.`,
          },
          janelaReservasDias: { type: ["integer", "null"] },
          publicado: { type: ["boolean", "null"], description: "true publica; false despublica." },
        },
        [
          "propertyId",
          "checkinDe",
          "checkinAte",
          "checkout",
          "politicaCancelamento",
          "reservaInstantanea",
          "aceitaCriancas",
          "aceitaBebes",
          "aceitaPets",
          "aceitaFestas",
          "aceitaFumar",
          "estadiaMinima",
          "estadiaMaxima",
          "antecedenciaHoras",
          "janelaReservasDias",
          "publicado",
        ],
      ),
      execute: async (args) => {
        const propertyId = String(args.propertyId);
        if (!ctx.propertyIds.includes(propertyId))
          return { erro: "Você não tem acesso a esse imóvel." };
        const { data: prop } = await db
          .from("properties")
          .select("name")
          .eq("id", propertyId)
          .maybeSingle();
        const patch: Record<string, unknown> = {};
        const preview: Array<{ label: string; value: string }> = [
          { label: "Imóvel", value: (prop as { name?: string } | null)?.name ?? "—" },
        ];
        const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);
        const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
        if (str(args.checkinDe)) {
          patch["checkin_time"] = str(args.checkinDe);
          preview.push({ label: "Check-in a partir de", value: str(args.checkinDe)! });
        }
        if (str(args.checkinAte)) {
          patch["checkin_time_max"] = str(args.checkinAte);
          preview.push({ label: "Check-in até", value: str(args.checkinAte)! });
        }
        if (str(args.checkout)) {
          patch["checkout_time"] = str(args.checkout);
          preview.push({ label: "Check-out até", value: str(args.checkout)! });
        }
        if (str(args.politicaCancelamento)) {
          patch["cancellation_category"] = str(args.politicaCancelamento);
          preview.push({ label: "Cancelamento", value: str(args.politicaCancelamento)! });
        }
        if (args.reservaInstantanea === true) {
          patch["instant_booking"] = true;
          preview.push({ label: "Reserva instantânea", value: "Ligar" });
        }
        if (args.reservaInstantanea === false)
          return { erro: "Desligar a reserva instantânea só é possível no Airbnb." };
        const gc: Record<string, boolean> = {};
        const gcRows: Array<[string, unknown, string]> = [
          ["allows_children_as_host", args.aceitaCriancas, "Crianças"],
          ["allows_infants_as_host", args.aceitaBebes, "Bebês"],
          ["allows_pets_as_host", args.aceitaPets, "Pets"],
          ["allows_events_as_host", args.aceitaFestas, "Festas e eventos"],
          ["allows_smoking_as_host", args.aceitaFumar, "Fumar"],
        ];
        for (const [k, v, label] of gcRows)
          if (typeof v === "boolean") {
            gc[k] = v;
            preview.push({ label, value: v ? "Permitido" : "Não permitido" });
          }
        if (Object.keys(gc).length) patch["guest_controls"] = gc;
        const av: Record<string, number> = {};
        const avRows: Array<[string, unknown, string]> = [
          ["default_min_nights", args.estadiaMinima, "Estadia mínima"],
          ["default_max_nights", args.estadiaMaxima, "Estadia máxima"],
          ["max_days_notice", args.janelaReservasDias, "Janela de reservas (dias)"],
        ];
        for (const [k, v, label] of avRows)
          if (num(v) !== null) {
            av[k] = num(v)!;
            preview.push({ label, value: String(num(v)) });
          }
        // O Airbnb recebe a antecedência em HORAS; o cartão mostra o mesmo texto da tela do Dossiê.
        const leadHours = num(args.antecedenciaHoras);
        if (leadHours !== null) {
          if (!(LEAD_TIME_HOURS as readonly number[]).includes(leadHours))
            return toolError(
              "dados_invalidos",
              "O Airbnb só aceita antecedência mínima de 0 a 24 horas, ou de 2, 3 ou 7 dias.",
            );
          av["booking_lead_time"] = leadHours;
          preview.push({ label: "Antecedência mínima", value: leadTimeLabel(leadHours) });
        }
        if (Object.keys(av).length) patch["availability"] = av;
        if (typeof args.publicado === "boolean") {
          patch["published"] = args.publicado;
          preview.push({ label: "Anúncio", value: args.publicado ? "Publicar" : "Despublicar" });
        }
        if (preview.length === 1) return { erro: "Nenhuma alteração informada." };
        const action: AssistantAction = {
          kind: "listing_settings",
          payload: { propertyId, propertyName: preview[0]!.value, patch, allowPricing: false },
        };
        ctx.prepared.current = { action, confirmLabel: "Enviar ao Airbnb", preview };
        return { pronto: true, resumo: preview };
      },
    },
    // ─────────────────────────── contexto ───────────────────────────
    {
      name: "data_de_hoje",
      description: "Data de hoje no fuso do Brasil (YYYY-MM-DD). Use antes de calcular prazos.",
      parameters: schema({}, []),
      execute: async () => ({ hoje: todayISO() }),
    },
    // fase 1 do Copiloto (02/12/2026): consultas de Dossiê, Channex, fiscal, clima e agenda pessoal
    ...buildReadOnlyAssistantTools(ctx),
    ...buildWriteAssistantTools(ctx),
    ...buildImageAssistantTools(ctx),
    ...buildLookupAssistantTools(ctx),
    ...buildWebPriceTools(ctx),
  ];
  // Fase 48: consultas que listam imóveis/proprietários e reservas devolvem dados pessoais mascarados ao modelo.
  return tools
    .map((t) => (PII_REDACTED_TOOLS.has(t.name) ? withPiiRedaction(t) : t))
    .map((t) => (t.name.startsWith("preparar_") ? withoutMaskedText(t) : t));
}
