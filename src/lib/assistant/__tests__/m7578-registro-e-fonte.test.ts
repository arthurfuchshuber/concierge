// M7.5.78 e M7.5.79 no painel: falta de registro não vira cobrança, e texto redigido para outra pessoa só leva o que tem fonte.
import { describe, expect, it } from "vitest";
import { PRINCIPLES } from "../principles";
import { renderPanoramaLines, type Panorama } from "../portfolio-360";
import { toolError } from "../tool-errors";
import { buildAssistantTools } from "../tools.server";

const panorama = (alertas: Panorama["alertas"]) =>
  ({
    periodo: { de: "2026-12-27", ate: "2026-12-27", hoje: "2026-12-27" },
    imoveisAtivos: 2,
    checkins: 0,
    checkouts: 1,
    limpezas: { aguardando: 1, emAndamento: 0, concluidas: 0, naoRealizadas: 0 },
    ocupacaoGlobalPct: 0,
    pendenciasAbertas: { total: 0, manutencao: 0, altaPrioridade: 0 },
    alertas,
    topManutencao: [],
    premissas: [],
    lacunas: [],
  }) as Panorama;
const ultima = (alertas: Panorama["alertas"]) => renderPanoramaLines(panorama(alertas)).at(-1)!;

describe("M7.5.78: o contexto de todo turno diz o que falta registrar, não o que falta fazer", () => {
  it("com itens: os números continuam, com a ressalva e sem chamar de atraso nem de urgência", () => {
    const linha = ultima({ checkoutsAtrasados: 2, limpezasNaoIniciadas: 3 });
    expect(linha).toContain("Sem registro no sistema (pode já ter sido feito)");
    expect(linha).toContain("2 saída(s) de dias anteriores sem baixa");
    expect(linha).toContain("3 limpeza(s) sem prestador");
    expect(linha).not.toMatch(/atrasad|imediat/i);
  });
  it("sem itens e sem leitura são coisas diferentes", () => {
    expect(ultima({ checkoutsAtrasados: 0, limpezasNaoIniciadas: 0 })).toContain("nenhuma identificada");
    expect(ultima(null)).toContain("não é zero");
  });
  it("a lista de conversas diz que em atendimento já tem quem conduza", () => {
    const tools = buildAssistantTools({ supabase: {}, userId: "u", propertyIds: [] } as never);
    const d = tools.find((t) => t.name === "listar_conversas_aguardando")!.description;
    expect(d).toContain("alguém da equipe já conduz");
    expect(d).toContain("não mostra o que foi resolvido fora do chat");
  });
});

describe("M7.5.79: sem fonte, não entra", () => {
  it("o princípio da verdade alcança o texto redigido para a pessoa enviar", () => {
    expect(PRINCIPLES).toContain("texto que você redige para a pessoa enviar");
  });
  it("sem permissão: diz quem libera, sem pedir palpite", () => {
    const { orientacao } = toolError("sem_permissao", "x");
    expect(orientacao).toContain("titular da conta");
    expect(orientacao).not.toContain("sugira");
  });
});
