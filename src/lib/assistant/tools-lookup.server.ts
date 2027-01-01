// CONSULTAS DO COPILOTO (03/12/2026, decisão do titular): credenciais operacionais de um imóvel, situação real de voo e
// distâncias/lugares próximos. Credencial só pela leitura do próprio usuário (RLS): sem permissão, o banco não devolve a
// linha e a ferramenta recusa. Segredo vai SÓ na resposta ao operador: nunca em log, auditoria, erro ou métrica.
// Voo e mapas reaproveitam os módulos da IA de atendimento (mesmos transportes, cache, disjuntor e regras de distância).
// (Comentários de linha de propósito: bloco longo em `src/lib` entra na base do Assistente do Painel.)
import type { AgentTool } from "@/lib/llm/gateway.server";
import type { ExternalHttp, GuestToolContext, MapsHttp } from "@/lib/guest-ai/tools/contracts";
import { getFlightStatus } from "@/lib/guest-ai/tools/flights";
import { calculatePropertyDistance, validPoint } from "@/lib/guest-ai/tools/google-routes";
import { getTransitRoute } from "@/lib/guest-ai/tools/google-transit";
import { searchCityPlaces } from "@/lib/guest-ai/tools/google-places";
import type { AssistantToolContext } from "./tools.server";
import { propertyInScope } from "./scope";

export const CREDENTIAL_COLUMNS =
  "id, name, lock_code, gate_code, pin_code, wifi_password, access_mode, lock_instructions, gate_instructions";

export const MSG_NO_ACCESS =
  "Imóvel não encontrado ou você não possui permissão para acessar os dados deste imóvel.";
export const MSG_FLIGHT_OFF =
  "A consulta de voos em tempo real requer a configuração da chave AviationStack no sistema.";
export const MSG_MAPS_OFF =
  "A consulta de mapas requer a configuração da chave do Google Maps no sistema.";
export const MSG_NO_COORDS =
  "O imóvel não possui coordenadas geográficas cadastradas para cálculo de rota/proximidade.";

export const FLIGHT_TIMEOUT_MS = 5_000;
export const MAPS_TIMEOUT_MS = 6_000;

// Transportes e variáveis de ambiente injetáveis (testes rodam sem rede e sem segredo real).
export type LookupDeps = {
  env?: Record<string, string | undefined>;
  maps?: MapsHttp;
  external?: ExternalHttp;
};

const mapsConfigured = (env: Record<string, string | undefined>) =>
  !!(env["GOOGLE_MAPS_API_KEY"] || env["GOOGLE_MAPS_API_KEY_1"] || env["GOOGLE_MAPS_API_KEY_2"]);

export function buildLookupAssistantTools(
  ctx: AssistantToolContext,
  deps: LookupDeps = {},
): AgentTool[] {
  const env = () => deps.env ?? process.env;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = ctx.supabase as any;

  async function propertyRow(id: string, columns: string) {
    const { data, error } = await db.from("properties").select(columns).eq("id", id).maybeSingle();
    return error || !data ? null : (data as Record<string, unknown>);
  }

  const guestCtx = (row: Record<string, unknown>): GuestToolContext => {
    const lat = Number(row["lat"]);
    const lng = Number(row["lng"]);
    return {
      origin:
        row["lat"] != null && row["lng"] != null && validPoint({ lat, lng }) ? { lat, lng } : null,
      city: typeof row["city"] === "string" ? row["city"] : null,
      region: null,
      country: null,
      surface: "guide_chat",
    };
  };

  return [
    {
      name: "consultar_credenciais_imovel",
      description:
        "Devolve as credenciais operacionais de UM imóvel (código da fechadura, do portão, PIN, senha do Wi-Fi, modo de acesso e instruções de fechadura/portão). Só funciona para imóveis que a pessoa pode acessar; sem permissão, recusa. Mostre os dados ao operador na resposta e NÃO os repita em nada além do que ele pediu. Use `listar_imoveis` antes para achar o id.",
      parameters: {
        type: "object",
        additionalProperties: false,
        properties: { imovel_id: { type: "string", description: "Id do imóvel." } },
        required: ["imovel_id"],
      },
      execute: async (args) => {
        const id = typeof args.imovel_id === "string" ? args.imovel_id.trim() : "";
        if (!propertyInScope(ctx, id)) return { ok: false, erro: MSG_NO_ACCESS };
        // sem log nem auditoria com o conteúdo: o resultado só volta ao turno
        const row = await propertyRow(id, CREDENTIAL_COLUMNS);
        if (!row) return { ok: false, erro: MSG_NO_ACCESS };
        return {
          ok: true,
          imovel: row["name"],
          dados: {
            lock_code: row["lock_code"] ?? null,
            gate_code: row["gate_code"] ?? null,
            pin_code: row["pin_code"] ?? null,
            wifi_password: row["wifi_password"] ?? null,
            access_mode: row["access_mode"] ?? null,
            lock_instructions: row["lock_instructions"] ?? null,
            gate_instructions: row["gate_instructions"] ?? null,
          },
        };
      },
    },
    {
      name: "consultar_voo_hospede",
      description:
        "Situação REAL de um voo pelo código IATA (companhia e número): programado, em voo, pousou, cancelado ou desviado, aeroportos, terminal, horários previstos/estimados/reais e atraso. Sem esta consulta, não afirme horário de voo.",
      parameters: {
        type: "object",
        additionalProperties: false,
        properties: {
          voo: { type: "string", description: "Código IATA do voo (companhia e número, sem espaço)." },
          data: {
            type: ["string", "null"],
            description: "Data do voo (AAAA-MM-DD); null se não souber.",
          },
        },
        required: ["voo", "data"],
      },
      execute: async (args) => {
        const parsed = getFlightStatus.parse({
          flight_iata: args.voo,
          date: typeof args.data === "string" && args.data.trim() ? args.data.trim() : undefined,
        });
        if (!parsed)
          return {
            ok: false,
            erro: "Código de voo inválido. Use o código IATA (companhia e número, sem espaço) e, se informar a data, AAAA-MM-DD.",
          };
        if (!env()["AVIATIONSTACK_API_KEY"])
          return { status: "indisponivel", mensagem: MSG_FLIGHT_OFF };
        try {
          let external = deps.external;
          if (!external)
            external = (await import("@/lib/guest-ai/tools/external-http.server"))
              .productionExternalHttp;
          const out = await getFlightStatus.execute(
            parsed,
            { origin: null, city: null, region: null, country: null, surface: "guide_chat" },
            {
              http: async () => ({ ok: false, status: 0, json: async () => null }),
              external,
              signal: AbortSignal.timeout(FLIGHT_TIMEOUT_MS),
            },
          );
          if (out.ok) return out;
          if (out.erro === "sem_resultado")
            return { ok: false, erro: "Nenhum voo encontrado para esse código e data." };
          return {
            status: "indisponivel",
            mensagem: "A consulta de voos não respondeu agora. Tente de novo em instantes.",
          };
        } catch {
          return {
            status: "indisponivel",
            mensagem: "A consulta de voos não respondeu agora. Tente de novo em instantes.",
          };
        }
      },
    },
    {
      name: "buscar_locais_rotas",
      description:
        "Distância REAL de trajeto da porta do imóvel até um destino (`tipo` = distancia; a pé até 1 km, acima disso de carro, sempre com o tempo estimado de trajeto em trânsito normal) ou lugares próximos reais (`tipo` = locais: estabelecimentos e pontos de interesse), com nota, se está aberto, a distância e o tempo estimado de cada um; ou como ir de ônibus/transporte público saindo agora (`tipo` = transporte_publico: linhas, pontos, horários previstos, caminhada e tarifa quando houver). Em `consulta`, o destino (nome/endereço) ou o termo da busca.",
      parameters: {
        type: "object",
        additionalProperties: false,
        properties: {
          imovel_id: { type: "string", description: "Id do imóvel (origem do trajeto)." },
          tipo: { type: "string", enum: ["distancia", "locais", "transporte_publico"] },
          consulta: {
            type: "string",
            description: "Destino (distancia e transporte_publico) ou termo/categoria (locais).",
          },
        },
        required: ["imovel_id", "tipo", "consulta"],
      },
      execute: async (args) => {
        const id = typeof args.imovel_id === "string" ? args.imovel_id.trim() : "";
        const consulta = typeof args.consulta === "string" ? args.consulta : "";
        if (args.tipo !== "distancia" && args.tipo !== "locais" && args.tipo !== "transporte_publico")
          return { ok: false, erro: "Use tipo 'distancia', 'locais' ou 'transporte_publico'." };
        const row = propertyInScope(ctx, id) ? await propertyRow(id, "id, name, lat, lng, city") : null;
        if (!row) return { ok: false, erro: MSG_NO_ACCESS };
        const g = guestCtx(row);
        if (!g.origin) return { ok: false, erro: MSG_NO_COORDS };
        if (!mapsConfigured(env())) return { status: "indisponivel", mensagem: MSG_MAPS_OFF };
        try {
          let maps = deps.maps;
          if (!maps)
            maps = (await import("@/lib/guest-ai/tools/google-maps.server")).productionMapsHttp;
          const exec = { http: maps, signal: AbortSignal.timeout(MAPS_TIMEOUT_MS) };
          let out;
          if (args.tipo === "distancia") {
            const p = calculatePropertyDistance.parse({ destination_address_or_coords: consulta });
            if (!p) return { ok: false, erro: "Informe o destino com pelo menos 3 letras." };
            out = await calculatePropertyDistance.execute(p, g, exec);
          } else if (args.tipo === "transporte_publico") {
            const p = getTransitRoute.parse({ destination_address_or_coords: consulta });
            if (!p) return { ok: false, erro: "Informe o destino com pelo menos 3 letras." };
            out = await getTransitRoute.execute(p, g, exec);
          } else {
            const p = searchCityPlaces.parse({ query: consulta });
            if (!p) return { ok: false, erro: "Informe o que buscar (2 a 120 letras)." };
            out = await searchCityPlaces.execute(p, g, exec);
          }
          if (out.ok) return { ...out, imovel: row["name"] };
          if (out.erro === "sem_rota" && args.tipo === "transporte_publico")
            return {
              ok: false,
              erro: "Nenhuma linha de transporte público encontrada para esse destino.",
              codigo: "fora_do_alcance",
              orientacao:
                "O Google não trouxe dados de transporte público para este trajeto; isso não quer dizer que não haja ônibus. Diga a limitação. Linha, horário ou tarifa citados sem fonte precisam ser apresentados como a confirmar.",
            };
          if (out.erro === "sem_rota")
            return {
              ok: false,
              erro: "Não encontrei um trajeto confiável até esse destino. Confira o nome ou o endereço.",
            };
          if (out.erro === "sem_resultado")
            return { ok: false, erro: "Nenhum lugar encontrado para essa busca." };
          return {
            status: "indisponivel",
            mensagem: "A consulta de mapas não respondeu agora. Tente de novo em instantes.",
          };
        } catch {
          return {
            status: "indisponivel",
            mensagem: "A consulta de mapas não respondeu agora. Tente de novo em instantes.",
          };
        }
      },
    },
  ];
}
