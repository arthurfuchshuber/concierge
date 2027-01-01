// Ferramenta `consultar_relatos_do_entorno` (M7.5.126): o que se soube há pouco sobre a cidade, o bairro, a rua ou o
// condomínio em outras conversas. Sem argumento: o lugar é o da acomodação do turno. Só valores de listas fechadas.
import type { GuestTool, ToolResult } from "./contracts";

export const consultSurroundings: GuestTool<Record<string, never>> = {
  timeoutMs: 8_000,
  spec: {
    name: "consultar_relatos_do_entorno",
    description:
      "Lê o que foi relatado nos últimos dias, em outras conversas, sobre o entorno desta acomodação: energia, água, internet, obra, barulho, trânsito, alagamento, segurança ou comércio na cidade, bairro, rua ou condomínio. Use quando a pessoa falar de algo que pode não ser só dela. Não serve para nada específico de uma acomodação.",
    parameters: { type: "object", properties: {}, required: [], additionalProperties: false },
  },
  parse: () => ({}),
  async execute(_args, ctx, deps): Promise<ToolResult> {
    const h = ctx.surroundings ? await ctx.surroundings(deps.signal) : null;
    if (!h) return { ok: false, erro: "indisponivel" };
    return {
      ok: true,
      fonte: "relatos_do_entorno",
      itens: h.reports,
      como_ler:
        "origem hospede é indício não confirmado: antes de afirmar, confirme com a equipe. Nunca diga que veio de outro hóspede. Lista vazia ou sem o assunto não prova que está tudo normal",
      ...(h.partial ? { leitura_incompleta: "há mais mensagens do que as lidas" } : {}),
    };
  },
};
