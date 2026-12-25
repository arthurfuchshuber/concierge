/** M7.2 · 7.2.8 (defeito B): resultado de ferramenta acima do teto é encurtado por itens inteiros e com aviso. */
import { describe, expect, it } from "vitest";
import {
  TOOL_RESULT_CUT_NOTE,
  TOOL_RESULT_MAX_CHARS,
  serializeAgentToolResult,
} from "@/lib/ai-core/tool-result";

const imovel = (i: number) => ({ id: `id-${i}`, nome: `Imóvel ${i}`, obs: "x".repeat(300) });
const lista = (n: number) => Array.from({ length: n }, (_, i) => imovel(i));

describe("serializeAgentToolResult", () => {
  it("resultado que cabe no teto sai idêntico ao de antes", () => {
    for (const v of [
      { total: 1, itens: [1] },
      [1, 2],
      "texto",
      3,
      null,
      { erro: "x", codigo: "y" },
    ])
      expect(serializeAgentToolResult(v)).toBe(JSON.stringify(v));
    expect(serializeAgentToolResult(undefined)).toBe("null");
    const exato = "a".repeat(TOOL_RESULT_MAX_CHARS - 2);
    expect(serializeAgentToolResult(exato)).toBe(JSON.stringify(exato));
  });

  it("lista grande: JSON válido, itens inteiros do começo, total preservado e corte avisado antes dos dados", () => {
    const text = serializeAgentToolResult({ total: 100, imoveis: lista(100) });
    expect(text.length).toBeLessThanOrEqual(TOOL_RESULT_MAX_CHARS);
    const r = JSON.parse(text);
    expect(r).toMatchObject({ truncado: true, aviso: TOOL_RESULT_CUT_NOTE, total: 100 });
    expect(r.imoveis).toEqual(lista(100).slice(0, r.imoveis.length));
    expect(r.itensEntregues).toEqual([{ lista: "imoveis", vieram: r.imoveis.length, de: 100 }]);
    expect(Object.keys(r).slice(0, 3)).toEqual(["truncado", "aviso", "itensEntregues"]);
    // aproveita o espaço: não joga fora mais do que precisa
    expect(text.length).toBeGreaterThan(TOOL_RESULT_MAX_CHARS * 0.85);
  });

  it("lista solta, lista dentro de objeto e lista dentro do único item: o caminho aparece no aviso", () => {
    const solta = JSON.parse(serializeAgentToolResult(lista(100)));
    expect(solta.itensEntregues[0]).toMatchObject({ lista: "itens", de: 100 });
    expect(solta.itens.length).toBe(solta.itensEntregues[0].vieram);
    const dentro = JSON.parse(serializeAgentToolResult({ a: { b: lista(100) } }));
    expect(dentro.itensEntregues[0]).toMatchObject({ lista: "a.b", de: 100 });
    const item = JSON.parse(serializeAgentToolResult({ r: [{ dias: lista(100) }, { dias: [] }] }));
    expect(item.r).toHaveLength(2);
    expect(item.itensEntregues[0]).toMatchObject({ lista: "r.dias", de: 100 });
  });

  it("duas listas grandes são encurtadas; a pequena ao lado chega inteira", () => {
    const text = serializeAgentToolResult({ a: lista(60), b: lista(60), c: [1, 2, 3] });
    const r = JSON.parse(text);
    expect(text.length).toBeLessThanOrEqual(TOOL_RESULT_MAX_CHARS);
    expect(r.c).toEqual([1, 2, 3]);
    for (const c of r.itensEntregues) expect(r[c.lista]).toHaveLength(c.vieram);
  });

  it("lista de dentro que saiu junto com o item de fora não aparece na conta", () => {
    // o último item pesa mais que a metade: primeiro encolhe a lista dele, depois a de fora perde esse item
    const itens = [...lista(60), { id: "pesado", dias: lista(80) }];
    const r = JSON.parse(serializeAgentToolResult({ itens }));
    expect(r.itens.some((i: { id: string }) => i.id === "pesado")).toBe(false);
    expect(r.itensEntregues).toEqual([{ lista: "itens", vieram: r.itens.length, de: 61 }]);
  });

  it("texto único grande é cortado com marca, sem quebrar o JSON", () => {
    const r = JSON.parse(serializeAgentToolResult({ id: 7, texto: "😀".repeat(20_000) }));
    expect(r.id).toBe(7);
    expect(r.truncado).toBe(true);
    expect(r.texto.endsWith("[texto cortado]")).toBe(true);
    expect(r.texto).not.toMatch(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])/);
    expect(r.itensEntregues).toBeUndefined();
  });

  it("aviso e cortes da própria ferramenta continuam no resultado", () => {
    const r = JSON.parse(
      serializeAgentToolResult({
        aviso: "leitura parcial",
        cortes: { leitura: true },
        itens: lista(100),
      }),
    );
    expect(r.aviso).toContain(TOOL_RESULT_CUT_NOTE);
    expect(r.aviso).toContain("leitura parcial");
    expect(r.cortes).toEqual({ leitura: true });
  });

  it("não altera o resultado original (ele segue no rastro e no fechamento parcial)", () => {
    const original = { itens: lista(100) };
    serializeAgentToolResult(original);
    expect(original.itens).toHaveLength(100);
  });

  it("o que não dá para encurtar com segurança vira aviso honesto, nunca um JSON quebrado", () => {
    const mapa = Object.fromEntries(Array.from({ length: 4000 }, (_, i) => [`chave_${i}`, i]));
    const r = JSON.parse(serializeAgentToolResult(mapa));
    expect(r.truncado).toBe(true);
    expect(r.aviso).toContain("nada dele chegou");
  });
});
