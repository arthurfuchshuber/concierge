import { describe, expect, it } from "vitest";
import { formatChartValue, parseChartSpec } from "../chart-spec";

const ok = {
  tipo: "barra",
  titulo: "Receita",
  unidade: "R$",
  x: ["Jan", "Fev"],
  series: [{ nome: "A", valores: [10, 20] }],
};

describe("bloco de gráfico do chat", () => {
  it("aceita um bloco válido", () => {
    const s = parseChartSpec(JSON.stringify(ok));
    expect(s?.series[0]?.valores).toEqual([10, 20]);
  });
  it("recusa JSON quebrado, tipo desconhecido, tamanhos diferentes e valores não numéricos", () => {
    expect(parseChartSpec("{")).toBeNull();
    expect(parseChartSpec(JSON.stringify({ ...ok, tipo: "radar" }))).toBeNull();
    expect(
      parseChartSpec(JSON.stringify({ ...ok, series: [{ nome: "A", valores: [1] }] })),
    ).toBeNull();
    expect(
      parseChartSpec(JSON.stringify({ ...ok, series: [{ nome: "A", valores: [1, "x"] }] })),
    ).toBeNull();
  });
  it("pizza não aceita fatia negativa", () => {
    expect(
      parseChartSpec(
        JSON.stringify({ ...ok, tipo: "pizza", series: [{ nome: "A", valores: [1, -1] }] }),
      ),
    ).toBeNull();
  });
  it("formata em reais e percentual", () => {
    expect(formatChartValue(1234.5, "R$")).toBe("R$ 1.234,5");
    expect(formatChartValue(80, "%")).toBe("80%");
  });
});

import { streamingPreview } from "../chart-spec";

describe("pré-visualização durante o fluxo", () => {
  it("esconde o bloco de gráfico ainda aberto e o início do cercado", () => {
    expect(streamingPreview('Veja:\n```grafico\n{"tipo":"barra","x":["a')).toBe(
      "Veja:\n\n_Montando o gráfico…_",
    );
    expect(streamingPreview("Veja:\n```graf")).toBe("Veja:\n");
    expect(streamingPreview("Veja:\n``")).toBe("Veja:\n");
  });
  it("mantém o bloco fechado e o texto comum; esconde imagem incompleta", () => {
    const ok = 'a\n```grafico\n{"tipo":"barra"}\n```\nb';
    expect(streamingPreview(ok)).toBe(ok);
    expect(streamingPreview("texto com `código` aqui")).toBe("texto com `código` aqui");
    expect(streamingPreview("Aqui: ![foto](https://x/y")).toBe("Aqui: ");
  });
});
