// VISÃO DE VÁRIOS IMÓVEIS (F9, L4 e L5, 25/12/2026): quem espera a equipe e comparação do cadastro, a conta inteira numa
// consulta. Só LEEM, com o cliente DA PESSOA e só os imóveis já resolvidos para o turno. Não assumem, não respondem e não
// encerram conversa; não devolvem o texto das mensagens, telefone, e-mail nem segredo.
// (Comentários de linha de propósito: bloco longo em `src/lib/` entra na base do Assistente do Painel.)
import { SECRET_SCRUBBER } from "@/lib/guest-ai/secret-scrub";
import { fetchTextCleaner } from "@/lib/guest-ai/data/credentials.server";
import type { AgentTool } from "@/lib/llm/gateway.server";
import { ALL_FEATURES, PLAN_KEY } from "@/lib/billing/plan";
import { listPage } from "./pending-portfolio";
import { redactPiiForModel } from "./pii-redaction";
import { fromDbError, limitedRows, PARTIAL_READ_NOTE, toolError } from "./tool-errors";
import type { AssistantToolContext } from "./tools.server";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyClient = { from: (t: string) => any };

const READ_LIMIT = 500;
const WAITING_PAGE = 40;
const MAX_FIELDS = 8;

const schema = (props: Record<string, unknown>, required: string[]) => ({
  type: "object",
  additionalProperties: false,
  properties: props,
  required,
});

export type Access = "sim" | "nao" | "sem_plano" | "nao_confirmado";

// As MESMAS duas condições da tela de Atendimento (`runListHandoffConversations`): recurso do plano e `chat_view`.
// Só a recusa lida vira "não"; qualquer dúvida é `nao_confirmado`, e sem prova nada é mostrado.
export async function chatAccess(ctx: AssistantToolContext, accountOwnerId: string): Promise<Access> {
  try {
    if (ctx.userId !== accountOwnerId) {
      const { data, error } = await (
        ctx.supabase as unknown as {
          rpc: (
            fn: string,
            args: Record<string, unknown>,
          ) => PromiseLike<{ data: unknown; error: unknown }>;
        }
      ).rpc("has_member_permission", {
        _user_id: ctx.userId,
        _owner_id: accountOwnerId,
        _permission: "chat_view",
      });
      if (error || typeof data !== "boolean") return "nao_confirmado";
      if (!data) return "nao";
    }
    // Plano da CONTA pela porta que o Assistente já usa (motor de permissões), sem abrir outro caminho com o cliente
    // administrativo. Lá, falha de leitura e conta sem plano voltam iguais (`null`): os dois casos negam.
    const { resolveSubjectSnapshot } = await import("@/lib/permissions/permission.resolve.server");
    const { subject } = await resolveSubjectSnapshot(ctx.userId, { tenantId: accountOwnerId });
    return subject.plan === PLAN_KEY && ALL_FEATURES.humanHandoff ? "sim" : "sem_plano";
  } catch {
    return "nao_confirmado";
  }
}

const EMAIL = /[^\s@<>()]+@[^\s@<>()]+\.[^\s@<>()]+/g;
// Motivo e nome são texto livre: CPF, telefone, e-mail, senha e código saem mascarados, e o corte é sinalizado.
export function safeText(text: string | null): { texto: string | null; protegido: boolean } {
  if (!text) return { texto: null, protegido: false };
  const pii = redactPiiForModel(text).replace(EMAIL, "[e-mail oculto]");
  const scan = SECRET_SCRUBBER.scan(pii);
  return { texto: scan.text, protegido: scan.status !== "safe" || pii !== text };
}

// Lista e objeto são limpos por dentro: um item também pode ter telefone ou código digitado.
function safeValue(v: unknown): unknown {
  if (typeof v === "string") return safeText(v).texto;
  if (Array.isArray(v)) return v.map(safeValue);
  if (v && typeof v === "object")
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, safeValue(x)]));
  return v;
}

// Horário já em Brasília (UTC-3, sem horário de verão), com o fuso escrito.
export function brasilia(iso: string | null): string | null {
  const ms = iso ? Date.parse(iso) : NaN;
  if (!Number.isFinite(ms)) return null;
  return `${new Date(ms - 3 * 3_600_000).toISOString().slice(0, 19)}-03:00`;
}

type ConversationRow = {
  id: string;
  property_id: string;
  guest_name: string | null;
  status: string;
  handoff_reason: string | null;
  handoff_urgency: string | null;
  handoff_at: string | null;
  last_message_at: string | null;
};

// Texto longo pode ter senha digitada fora do campo próprio: aqui só se diz se está preenchido.
type FieldKind = "valor" | "preenchido";
export const COMPARABLE_FIELDS: Readonly<Record<string, FieldKind>> = {
  address: "valor",
  city: "valor",
  apartment_number: "valor",
  apartment_floor: "valor",
  in_condominium: "valor",
  has_elevator: "valor",
  parking_spots: "valor",
  maps_url: "preenchido",
  host_name: "valor",
  checkin_time: "valor",
  checkin_time_max: "valor",
  checkout_time: "valor",
  checkout_time_min: "valor",
  access_mode: "valor",
  cleaning_duration_minutes: "valor",
  checkin_instructions: "preenchido",
  checkin_note: "preenchido",
  checkout_instructions: "preenchido",
  checkout_note: "preenchido",
  house_rules: "preenchido",
};

const isEmpty = (v: unknown) =>
  v == null || (typeof v === "string" && !v.trim()) || (Array.isArray(v) && !v.length);

export function buildMultiPropertyTools(ctx: AssistantToolContext): AgentTool[] {
  const db = ctx.supabase as unknown as AnyClient;
  const visible = new Set(ctx.propertyIds);
  const scope = (raw: unknown) => {
    const asked = Array.isArray(raw) ? raw.map(String).filter(Boolean) : [];
    return {
      ids: asked.length ? asked.filter((i) => visible.has(i)) : [...ctx.propertyIds],
      foraDoAlcance: asked.filter((i) => !visible.has(i)).length,
    };
  };
  const outOfReach = () =>
    toolError("fora_do_alcance", "Nenhum desses imóveis está no alcance desta pessoa.");

  return [
    {
      name: "listar_conversas_aguardando",
      description:
        "Conversas de hóspedes que estão com a EQUIPE, em todos os imóveis de uma vez: as que esperam alguém assumir e as que já têm uma pessoa atendendo, com imóvel, hóspede, motivo, urgência e desde quando. Primeiro as que esperam, da mais antiga para a mais nova. Só leitura: não assume, não responde e não encerra; o texto das mensagens não vem. `em_atendimento` = alguém da equipe já conduz: informe, não cobre. A situação é a do registro e não mostra o que foi resolvido fora do chat. `desde: null` = o momento não foi registrado. O mesmo hóspede pode ter mais de uma conversa, então conte conversas, não hóspedes.",
      parameters: schema(
        {
          imovel_ids: {
            type: ["array", "null"],
            items: { type: "string" },
            description: "null = todos os imóveis.",
          },
          situacao: {
            type: ["string", "null"],
            enum: ["esperando_equipe", "em_atendimento", null],
            description: "null = as duas.",
          },
          a_partir_de: {
            type: ["integer", "null"],
            description:
              "Continuação da lista: o `proximoInicio` da consulta anterior (null = começo).",
          },
        },
        ["imovel_ids", "situacao", "a_partir_de"],
      ),
      execute: async (args) => {
        const { ids, foraDoAlcance } = scope(args.imovel_ids);
        if (!ids.length) return outOfReach();
        const props = await db
          .from("properties")
          .select("id, name, owner_id")
          .in("id", ids)
          .limit(READ_LIMIT + 1);
        if (props.error) return fromDbError(props.error, "leitura", "os imóveis");
        const lidosProps = limitedRows(
          props.data as Array<{ id: string; name: string | null; owner_id: string }>,
          READ_LIMIT,
        );
        if (lidosProps.invalida)
          return toolError("falha_leitura", "Não consegui ler os imóveis agora.");
        const imoveis = lidosProps.rows;
        if (!imoveis.length) return outOfReach();
        const donos = [...new Set(imoveis.map((p) => p.owner_id))];
        const acesso = new Map(
          await Promise.all(donos.map(async (o) => [o, await chatAccess(ctx, o)] as const)),
        );
        const liberados = imoveis.filter((p) => acesso.get(p.owner_id) === "sim");
        if (!liberados.length) {
          const respostas = [...acesso.values()];
          if (respostas.includes("nao_confirmado"))
            return toolError(
              "falha_leitura",
              "Não consegui confirmar agora o acesso desta pessoa às conversas.",
            );
          return respostas.includes("sem_plano")
            ? toolError(
                "regra_de_negocio",
                "Não ficou confirmado que o plano desta conta inclui o atendimento humano.",
              )
            : toolError("sem_permissao", "Esta pessoa não tem permissão para ver as conversas.");
        }
        const lacunas: string[] = [];
        if (liberados.length < imoveis.length)
          lacunas.push(
            `${imoveis.length - liberados.length} imóvel(is) sem acesso confirmado às conversas: fora da lista`,
          );
        if (foraDoAlcance) lacunas.push(`${foraDoAlcance} imóvel(is) fora do alcance desta pessoa`);
        const statuses =
          args.situacao === "esperando_equipe"
            ? ["needs_human"]
            : args.situacao === "em_atendimento"
              ? ["assigned"]
              : ["needs_human", "assigned"];
        const res = await db
          .from("property_chat_conversations")
          .select(
            "id, property_id, guest_name, status, handoff_reason, handoff_urgency, handoff_at, last_message_at",
          )
          .in(
            "property_id",
            liberados.map((p) => p.id),
          )
          .in("status", statuses)
          .order("handoff_at", { ascending: true, nullsFirst: false })
          .order("id", { ascending: true })
          .limit(READ_LIMIT + 1);
        if (res.error) return fromDbError(res.error, "leitura", "as conversas");
        const lidos = limitedRows(res.data as ConversationRow[], READ_LIMIT);
        if (lidos.invalida)
          return toolError("falha_leitura", "Não consegui ler as conversas agora.");
        const names = new Map(liberados.map((p) => [p.id, p.name ?? "(sem nome)"]));
        const espera = (r: ConversationRow) => (r.status === "needs_human" ? 0 : 1);
        const rows = [...lidos.rows].sort(
          (a, b) =>
            espera(a) - espera(b) ||
            // sem horário vai para o fim: não dá para dizer que espera há mais tempo
            String(a.handoff_at ?? "9999").localeCompare(String(b.handoff_at ?? "9999")) ||
            a.id.localeCompare(b.id),
        );
        const inicio =
          typeof args.a_partir_de === "number" && args.a_partir_de > 0
            ? Math.floor(args.a_partir_de)
            : 0;
        const clean = await fetchTextCleaner(
          db,
          rows.map((r) => r.property_id),
        );
        const itens = rows.map((r) => {
          const nome = safeText(r.guest_name);
          const conferido = r.handoff_reason && clean ? clean(r.handoff_reason) : r.handoff_reason;
          const motivo = safeText(conferido);
          if (conferido !== r.handoff_reason) motivo.protegido = true;
          return {
            conversaId: r.id,
            propertyId: r.property_id,
            imovel: names.get(r.property_id) ?? "(sem nome)",
            hospede: nome.texto,
            situacao: r.status === "needs_human" ? "esperando_equipe" : "em_atendimento",
            motivo: motivo.texto,
            ...(motivo.protegido || nome.protegido ? { trecho_protegido: true } : {}),
            urgencia: r.handoff_urgency,
            desde: brasilia(r.handoff_at),
            ultimaMensagemEm: brasilia(r.last_message_at),
          };
        });
        const pagina = listPage(itens, inicio, WAITING_PAGE);
        const parcial = lidos.cortado || lidosProps.cortado;
        return {
          total: parcial ? null : rows.length,
          esperandoEquipe: parcial ? null : rows.filter((r) => espera(r) === 0).length,
          emAtendimento: parcial ? null : rows.filter((r) => espera(r) === 1).length,
          conversas: pagina.items,
          ...(pagina.next !== null ? { proximoInicio: pagina.next } : {}),
          ...(parcial ? { truncado: true, aviso: PARTIAL_READ_NOTE } : {}),
          lacunas,
          horarios: "Brasília (-03:00)",
        };
      },
    },
    {
      name: "comparar_cadastro_imoveis",
      description:
        "Compara o CADASTRO de todos os imóveis numa consulta só: escolha até 8 campos e vem uma linha por imóvel, com o valor ou null quando não está preenchido, e quantos estão vazios em cada campo. Use para saber em quais imóveis um dado falta ou está preenchido, em vez de ler o dossiê de um por um. Textos longos (instruções, observações, regras da casa, link do mapa) vêm só como preenchido ou não; o conteúdo está em `consultar_dossie`. Vale só para o cadastro: campo vazio aqui pode existir no anúncio. Não traz senha, código nem Wi-Fi.",
      parameters: schema(
        {
          campos: {
            type: "array",
            items: { type: "string", enum: Object.keys(COMPARABLE_FIELDS) },
            description: "De 1 a 8 campos.",
          },
          imovel_ids: {
            type: ["array", "null"],
            items: { type: "string" },
            description: "null = todos os imóveis.",
          },
        },
        ["campos", "imovel_ids"],
      ),
      execute: async (args) => {
        const campos = [...new Set(Array.isArray(args.campos) ? args.campos.map(String) : [])];
        if (
          !campos.length ||
          campos.length > MAX_FIELDS ||
          campos.some((c) => !Object.hasOwn(COMPARABLE_FIELDS, c))
        )
          return toolError(
            "dados_invalidos",
            `Escolha de 1 a ${MAX_FIELDS} campos da lista permitida.`,
          );
        const { ids, foraDoAlcance } = scope(args.imovel_ids);
        if (!ids.length) return outOfReach();
        const { data, error } = await db
          .from("properties")
          .select(["id", "name", ...campos].join(", "))
          .in("id", ids)
          .order("name", { ascending: true })
          .order("id", { ascending: true })
          .limit(READ_LIMIT + 1);
        if (error) return fromDbError(error, "leitura", "o cadastro dos imóveis");
        const lidos = limitedRows(data as Array<Record<string, unknown>>, READ_LIMIT);
        if (lidos.invalida)
          return toolError("falha_leitura", "Não consegui ler o cadastro dos imóveis agora.");
        const vazios = Object.fromEntries(
          campos.map((c) => [c, lidos.rows.filter((r) => isEmpty(r[c])).length]),
        );
        const valor = (c: string, v: unknown) => {
          if (COMPARABLE_FIELDS[c] === "preenchido") return !isEmpty(v);
          if (isEmpty(v)) return null;
          return safeValue(v);
        };
        return {
          total: lidos.cortado ? null : lidos.rows.length,
          naoPreenchidos: lidos.cortado ? null : vazios,
          imoveis: lidos.rows.map((r) => ({
            propertyId: r["id"],
            imovel: r["name"] ?? "(sem nome)",
            campos: Object.fromEntries(campos.map((c) => [c, valor(c, r[c])])),
          })),
          ...(lidos.cortado ? { truncado: true, aviso: PARTIAL_READ_NOTE } : {}),
          ...(foraDoAlcance
            ? { lacunas: [`${foraDoAlcance} imóvel(is) fora do alcance desta pessoa`] }
            : {}),
          premissa: "só o cadastro do imóvel; o anúncio pode ter o dado que falta aqui",
        };
      },
    },
  ];
}
