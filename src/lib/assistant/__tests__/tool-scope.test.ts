import { describe, expect, it } from "vitest";
import { toolScope } from "@/lib/assistant/tool-scope";
import { buildAssistantTools } from "@/lib/assistant/tools.server";

const id = (n: number) => `00000000-0000-4000-8000-0000000000${String(n).padStart(2, "0")}`;
const ACCOUNT = Array.from({ length: 30 }, (_, i) => id(i + 1));

describe("M5.7/M5.8 · alcance da consulta no rastro do turno", () => {
  it("guarda imóveis da conta, período, quantidade e fonte, sem nome nem valor", () => {
    const s = toolScope(
      "consultar_danos_portfolio",
      { imovel_ids: [id(1), id(2)], consulta: "texto livre ficticio" },
      { periodo: { de: "2026-11-01", ate: "2026-11-30" }, itens: [{ imovelId: id(1), hospede: "Pessoa Ficticia", valor: 123 }], total: 1, truncado: true },
      ACCOUNT,
    );
    expect(s).toEqual({ properties: 2, propertyIds: [id(1), id(2)], from: "2026-11-01", to: "2026-11-30", rows: 1, source: "ocorrencias", partial: true });
    expect(JSON.stringify(s)).not.toMatch(/ficticio|Pessoa|123/i);
  });

  it("id que não é da conta não entra, e sem id a contagem é desconhecida, nunca zero; acima de 20, conta todos e guarda 20", () => {
    expect(toolScope("consultar_dossie", { imovel_id: "99999999-0000-4000-8000-000000000099" }, { erro: "x" }, ACCOUNT)).toMatchObject({ properties: null, propertyIds: [] });
    const s = toolScope("listar_imoveis", {}, { imoveis: ACCOUNT.map((x) => ({ id: x, nome: "Casa" })), total: 30 }, ACCOUNT)!;
    expect([s.properties, s.propertyIds.length, s.rows, s.partial]).toEqual([30, 20, 30, false]);
  });

  it("período por nome só com nome conhecido; data só no formato de dia", () => {
    expect(toolScope("agenda", { periodo: "7d" }, { itens: [] }, ACCOUNT)).toMatchObject({ preset: "7d", from: null, to: null, rows: 0 });
    expect(toolScope("agenda", { periodo: "texto ficticio", de: "ontem" }, null, ACCOUNT)).toEqual({ properties: null, propertyIds: [], from: null, to: null, rows: null, source: "operacao", partial: false });
  });

  it("total desconhecido por limite de leitura não vira o tamanho da página", () => {
    expect(toolScope("consultar_valores_pagos", { a_partir_de: 40 }, { total: null, itens: [{}, {}] }, ACCOUNT)).toMatchObject({ rows: null, partial: true, from: null, source: "pendencias" });
  });

  it("preparar, exportar e nomes estranhos não têm alcance", () => {
    for (const n of ["preparar_criar_pendencia", "exportar_relatorio_pdf", "data_de_hoje", "toString", "__proto__"]) expect(toolScope(n, {}, {}, ACCOUNT)).toBeNull();
  });

  it("toda ferramenta de consulta do catálogo tem fonte declarada", () => {
    const tools = buildAssistantTools({ supabase: {} as never, userId: "u", propertyIds: [], prepared: { current: null } });
    const semFonte = tools.map((t) => t.name).filter((n) => !toolScope(n, {}, {}, []));
    expect(semFonte.filter((n) => !/^(preparar_|exportar_|definir_|gerar_imagem$|data_de_hoje$)/.test(n))).toEqual([]);
  });
});
