// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { fitColumns } from "@/hooks/useAntiClipColumns";
import { CLEANING_DAY_MIN_PX, CLEANING_DAY_MIN_PX_LG } from "@/components/dashboard/CleaningDailyCharts";
import { isCleaningLikeExtra } from "@/lib/service-situations";

/**
 * Largura útil do quadrante do gráfico num celular: tela − margens da página (até 16px de cada lado) −
 * respiro interno do quadrante (`px-3.5`, 14px de cada lado). Conta conservadora: com menos margem, sobra mais.
 */
const usable = (screen: number) => screen - 2 * 16 - 2 * 14;

describe("fase 24: gráficos da limpeza elásticos no celular", () => {
  for (const screen of [360, 390, 412, 430]) {
    it(`7 dias cabem inteiros em ${screen}px, sem rolar e sem espaçador`, () => {
      const r = fitColumns(usable(screen), 7, CLEANING_DAY_MIN_PX);
      expect(r).toMatchObject({ scrolls: false, spacer: 0, viewportWidth: usable(screen), contentWidth: usable(screen) });
    });
  }

  it("período longo continua rolando de dia inteiro em dia inteiro", () => {
    const r = fitColumns(usable(360), 30, CLEANING_DAY_MIN_PX);
    expect(r.scrolls).toBe(true);
    expect((r.viewportWidth ?? 0) % CLEANING_DAY_MIN_PX).toBe(0);
  });

  it("o mínimo do celular não é menor que o do computador nem que o rótulo (~36px)", () => {
    expect(CLEANING_DAY_MIN_PX).toBeGreaterThanOrEqual(CLEANING_DAY_MIN_PX_LG);
    expect(CLEANING_DAY_MIN_PX).toBeGreaterThanOrEqual(36);
  });

  it("margens do celular deixam espaço para o “R$” e o “0” da borda esquerda", () => {
    const src = readFileSync(resolve(__dirname, "../dashboard/CleaningDailyCharts.tsx"), "utf8");
    expect(src).toContain("right: isLg ? 10 : 8, left: isLg ? 10 : 14");
    expect(src).toContain("right: isLg ? 34 : 14, left: isLg ? 34 : 18");
  });
});

describe("fase 24: janelas de detalhe rolam no celular", () => {
  it("o detalhe do dia não prende a lista num invólucro com overflow-hidden", () => {
    const src = readFileSync(resolve(__dirname, "../dashboard/CleaningDayDetail.tsx"), "utf8");
    const wrapper = src.match(/aria-label=\{`Detalhe de [^`]*`\} className="([^"]*)"/);
    expect(wrapper?.[1]).toBe("flex min-h-0 flex-1 flex-col");
    expect(src).toMatch(/min-h-0 flex-1 snap-y snap-proximity overflow-y-auto overscroll-contain touch-pan-y/);
  });

  it("na tela cheia, quem embrulha a área rolável cresce com o conteúdo (base auto)", () => {
    const css = readFileSync(resolve(__dirname, "../../styles.css"), "utf8");
    const rule = css.slice(css.indexOf('*:has(> :is([class*="overflow-y-auto"]'));
    const body = rule.slice(rule.indexOf("{"), rule.indexOf("}"));
    expect(body).toContain("flex-shrink: 0 !important");
    expect(body).toContain("flex-basis: auto !important");
  });
});

describe("fase 24: extras que são limpeza", () => {
  const base = { situation: "8b1c7c1e-0000-4000-8000-000000000001", title: "Serviço" };
  it("situação própria com “limpeza” no nome entra no filtro Limpeza", () => {
    expect(isCleaningLikeExtra({ ...base, situationName: "Limpeza Personalizada" })).toBe(true);
    expect(isCleaningLikeExtra({ ...base, situationName: "LÍMPEZA pós-obra" })).toBe(true);
  });
  it("título com “limpeza” também entra", () => {
    expect(isCleaningLikeExtra({ ...base, situationName: "Outras Situações", situation: "other", title: "Limpeza do sofá" })).toBe(true);
  });
  it("manutenção e afins ficam fora", () => {
    expect(isCleaningLikeExtra({ ...base, situationName: "Manutenção", situation: "maintenance", title: "Troca de lâmpada" })).toBe(false);
  });
});
