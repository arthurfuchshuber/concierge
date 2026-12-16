import { describe, expect, it } from "vitest";
import {
  CALL_CEILING_MS,
  FINISH_RESERVE_MS,
  MIN_CALL_MS,
  TURN_BUDGET_MS,
  TURN_HARD_LIMIT_MS,
  TurnBudget,
  deterministicPartial,
  stepPolicy,
  toolTopic,
} from "@/lib/assistant/orchestration";

function clock(start = 1_000_000) {
  let t = start;
  return { now: () => t, advance: (ms: number) => (t += ms), start };
}

describe("7.2.2: orçamento do turno", () => {
  it("prazo da chamada = menor entre 90 s e o que resta menos a reserva", () => {
    const c = clock();
    const b = new TurnBudget(c.start, c.now);
    expect(b.callTimeoutMs()).toBe(CALL_CEILING_MS);
    c.advance(TURN_BUDGET_MS - FINISH_RESERVE_MS - 40_000);
    expect(b.callTimeoutMs()).toBe(40_000);
  });

  it("sem tempo para uma chamada útil devolve null", () => {
    const c = clock();
    const b = new TurnBudget(c.start, c.now);
    c.advance(TURN_BUDGET_MS - FINISH_RESERVE_MS - MIN_CALL_MS + 1);
    expect(b.callTimeoutMs()).toBeNull();
  });

  it("duas chamadas de 90 s não cabem: a segunda recebe só o que resta", () => {
    const c = clock();
    const b = new TurnBudget(c.start, c.now);
    c.advance(CALL_CEILING_MS);
    expect(b.callTimeoutMs()).toBe(TURN_BUDGET_MS - CALL_CEILING_MS - FINISH_RESERVE_MS);
  });

  it("ferramenta longa (imagem, exportação) empurra o prazo até o teto absoluto; ferramenta comum não", () => {
    const c = clock();
    const b = new TurnBudget(c.start, c.now);
    b.noteTool("listar_pendencias", c.start, c.start + 30_000);
    expect(b.remainingMs()).toBe(TURN_BUDGET_MS);
    b.noteTool("gerar_imagem", c.start, c.start + 60_000);
    expect(b.remainingMs()).toBe(TURN_BUDGET_MS + 60_000);
    b.noteTool("exportar_relatorio_pdf", c.start + 60_000, c.start + 560_000);
    expect(b.remainingMs()).toBe(TURN_HARD_LIMIT_MS);
  });
});

describe("7.2.2: política de esforço", () => {
  it("max: 1ª no max, leitura em medium, síntese no max; repetição em medium", () => {
    const p = stepPolicy("max", { action: false });
    expect(p.effortFor(1, false)).toBe("max");
    expect(p.effortFor(2, true)).toBe("medium");
    expect(p.synthesisEffort).toBe("max");
    expect(p.retryEffort("max")).toBe("medium");
    expect(p.retryEffort("low")).toBe("low");
  });
  it("ação mantém o esforço original e não tem síntese", () => {
    const p = stepPolicy("max", { action: true });
    expect(p.effortFor(3, true)).toBe("max");
    expect(p.synthesisEffort).toBeNull();
  });
  it("high e abaixo não têm síntese; low nunca sobe", () => {
    expect(stepPolicy("high", { action: false }).synthesisEffort).toBeNull();
    expect(stepPolicy("low", { action: false }).effortFor(2, true)).toBe("low");
  });
});

describe("7.2.4: resposta parcial sem o modelo", () => {
  it("lista o que foi consultado, o que falhou e não inventa dados", () => {
    const text = deterministicPartial([
      { name: "consultar_danos_portfolio", result: { itens: [1] } },
      { name: "listar_pendencias", result: { erro: "x", codigo: "falha_leitura" } },
      { name: "preparar_criar_pendencia", result: { ok: true } },
    ]);
    expect(text).toContain("Confirmado: consegui consultar danos registrados");
    expect(text).toContain("Indisponível: pendências");
    expect(text).toContain("Pendente:");
    expect(text).not.toMatch(/equipe|encaminh/i);
    expect(text).not.toContain("preparar");
  });
  it("nada consultado ⇒ diz que nada foi confirmado", () => {
    expect(deterministicPartial([])).toContain("Confirmado: nada ainda");
  });
  it("nome simples da ferramenta", () => {
    expect(toolTopic("consultar_status_channex")).toBe("status channex");
  });
});

describe("7.2.2 (parecer PR #431): prazo das ferramentas dentro do orçamento", () => {
  it("ferramenta comum: menor entre o prazo dela e o que resta; sem tempo útil não começa", () => {
    const c = clock();
    const b = new TurnBudget(c.start, c.now);
    expect(b.toolTimeoutMs("listar_pendencias", 15_000)).toBe(15_000);
    c.advance(TURN_BUDGET_MS - FINISH_RESERVE_MS - 4_000);
    expect(b.toolTimeoutMs("listar_pendencias", 15_000)).toBe(4_000);
    c.advance(3_000);
    expect(b.toolTimeoutMs("listar_pendencias", 15_000)).toBeNull();
  });
  it("ferramenta longa conta até o teto absoluto, nunca além", () => {
    const c = clock();
    const b = new TurnBudget(c.start, c.now);
    c.advance(TURN_BUDGET_MS);
    expect(b.toolTimeoutMs("gerar_imagem", 90_000)).toBe(TURN_HARD_LIMIT_MS - TURN_BUDGET_MS - FINISH_RESERVE_MS);
    c.advance(TURN_HARD_LIMIT_MS);
    expect(b.toolTimeoutMs("gerar_imagem", 90_000)).toBeNull();
  });
});

describe("7.2.2 (parecer PR #431, rodada 2): ferramentas longas em paralelo", () => {
  it("duas de 60 s ao mesmo tempo estendem 60 s, não 120 s", () => {
    const c = clock();
    const b = new TurnBudget(c.start, c.now);
    b.noteTool("gerar_imagem", c.start, c.start + 60_000);
    b.noteTool("exportar_relatorio_pdf", c.start, c.start + 60_000);
    expect(b.remainingMs()).toBe(TURN_BUDGET_MS + 60_000);
  });
  it("sobreposição parcial conta só a parte nova; em sequência acumula", () => {
    const c = clock();
    const b = new TurnBudget(c.start, c.now);
    b.noteTool("gerar_imagem", c.start, c.start + 40_000);
    b.noteTool("exportar_relatorio_excel", c.start + 10_000, c.start + 50_000); // +10 s novos
    expect(b.remainingMs()).toBe(TURN_BUDGET_MS + 50_000);
    b.noteTool("gerar_imagem", c.start + 50_000, c.start + 70_000); // sequência: +20 s
    expect(b.remainingMs()).toBe(TURN_BUDGET_MS + 70_000);
  });
});
