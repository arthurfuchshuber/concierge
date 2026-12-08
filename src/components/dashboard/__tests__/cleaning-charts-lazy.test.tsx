/**
 * Fase 3 de performance (08/12/2026): os gráficos diários da limpeza e o
 * gráfico do Copiloto chegam por `React.lazy`, e o recharts sai do pacote
 * principal do painel. Este teste trava as três pontas:
 *
 *   1. Nenhum import estático de `recharts` no OperationWorkspace, no corpo do
 *      chat nem nas peças leves compartilhadas; os gráficos só entram por
 *      `import()` dinâmico.
 *   2. Os gráficos montam por `React.lazy` + `<Suspense>` (esqueleto primeiro,
 *      desenho depois) com as séries de realizado e previsto.
 *   3. As cores saem de tokens do tema (`--color-ds-ok` e
 *      `--color-ds-previsto`), nunca de hexadecimal fixo nos arquivos novos.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { lazy, Suspense } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

// A tabela do dia só aparece ao tocar num dia; aqui basta um marcador leve
// (o módulo real puxa funções de servidor que não interessam a este teste).
vi.mock("@/components/dashboard/CleaningDayDetail", () => ({
  CleaningDayDetail: () => null,
}));

import {
  CLEANING_DONE_COLOR,
  CLEANING_FORECAST_COLOR,
  CleaningChartsSkeleton,
  InlineSparkline,
  cleaningSeriesColor,
  sparklinePoints,
  type CleaningPeriodPoint,
} from "../cleaning-chart-shared";

const read = (rel: string) => readFileSync(resolve(process.cwd(), rel), "utf8");
const STATIC_RECHARTS = /^\s*import[^;]*from\s+["']recharts["']/m;
const HEX = /#[0-9a-fA-F]{3,8}\b/;

describe("recharts fora do pacote principal", () => {
  it("OperationWorkspace não importa recharts e carrega os gráficos por import() dinâmico", () => {
    const src = read("src/components/dashboard/OperationWorkspace.tsx");
    expect(src).not.toMatch(STATIC_RECHARTS);
    expect(src).not.toMatch(
      /^\s*import[^;]*from\s+["']@\/components\/dashboard\/CleaningDailyCharts["']/m,
    );
    expect(src).toContain('import("@/components/dashboard/CleaningDailyCharts")');
    expect(src).toMatch(/<Suspense fallback=\{<CleaningChartsSkeleton/);
  });

  it("peças compartilhadas e a porta do chat ficam sem recharts", () => {
    expect(read("src/components/dashboard/cleaning-chart-shared.tsx")).not.toMatch(STATIC_RECHARTS);
    const lazyChat = read("src/components/assistant/chat-chart-lazy.tsx");
    expect(lazyChat).not.toMatch(STATIC_RECHARTS);
    expect(lazyChat).toContain('import("@/components/assistant/ChatChart")');
  });

  it("o corpo do chat não importa ChatChart de forma estática", () => {
    const panel = read("src/components/assistant/AssistantPanel.tsx");
    expect(panel).not.toMatch(/from\s+["']@\/components\/assistant\/ChatChart["']/);
    expect(panel).not.toMatch(STATIC_RECHARTS);
    expect(panel).toContain("<LazyChatChart");
  });

  it("os gráficos da limpeza continuam sendo o único módulo da aba com recharts", () => {
    expect(read("src/components/dashboard/CleaningDailyCharts.tsx")).toMatch(STATIC_RECHARTS);
  });

  it("arquivos novos não têm cor fixa em hexadecimal", () => {
    for (const f of [
      "src/components/dashboard/CleaningDailyCharts.tsx",
      "src/components/dashboard/cleaning-chart-shared.tsx",
      "src/components/assistant/chat-chart-lazy.tsx",
    ]) {
      expect(read(f), f).not.toMatch(HEX);
    }
  });
});

describe("tokens de realizado × previsto", () => {
  it("cores vêm do tema", () => {
    expect(CLEANING_DONE_COLOR).toBe("var(--color-ds-ok)");
    expect(CLEANING_FORECAST_COLOR).toBe("var(--color-ds-previsto)");
    expect(cleaningSeriesColor("done")).toBe(CLEANING_DONE_COLOR);
    expect(cleaningSeriesColor("split")).toBe(CLEANING_DONE_COLOR);
    expect(cleaningSeriesColor("forecast")).toBe(CLEANING_FORECAST_COLOR);
  });

  it("o token de previsto existe no tema com o mesmo laranja de antes", () => {
    expect(read("src/styles.css")).toMatch(/--color-ds-previsto:\s*#e2a36b;/);
  });
});

describe("sparkline do card sem biblioteca de gráficos", () => {
  afterEach(cleanup);

  it("calcula os pontos com respiro e trata série constante e curta", () => {
    expect(sparklinePoints([1])).toBe("");
    expect(sparklinePoints([0, 10])).toBe("0,18 100,2");
    expect(sparklinePoints([5, 5, 5])).toBe("0,10 50,10 100,10");
  });

  it("desenha um polyline SVG com a cor recebida", () => {
    const { container } = render(
      <InlineSparkline values={[1, 3, 2]} color={CLEANING_DONE_COLOR} />,
    );
    const line = container.querySelector("polyline");
    expect(line).not.toBeNull();
    expect(line!.getAttribute("stroke")).toBe("var(--color-ds-ok)");
    expect(line!.getAttribute("points")).toBe("0,18 50,2 100,10");
  });
});

describe("gráficos diários montam por React.lazy", () => {
  beforeAll(() => {
    // jsdom não mede layout: dá largura à faixa anti-corte e um matchMedia neutro.
    Object.defineProperty(HTMLElement.prototype, "clientWidth", {
      configurable: true,
      get: () => 800,
    });
    globalThis.ResizeObserver ??= class {
      observe() {}
      unobserve() {}
      disconnect() {}
    } as unknown as typeof ResizeObserver;
    window.matchMedia ??= ((q: string) => ({
      matches: false,
      media: q,
      addEventListener() {},
      removeEventListener() {},
    })) as unknown as typeof window.matchMedia;
  });
  afterEach(cleanup);

  const split: CleaningPeriodPoint[] = [
    {
      date: "2026-12-06",
      count: 2,
      totalCents: 30000,
      doneCount: 2,
      doneCents: 30000,
      forecastCount: 0,
      forecastCents: 0,
      pastLineCents: 30000,
      futureLineCents: null,
    },
    {
      date: "2026-12-07",
      count: 3,
      totalCents: 45000,
      doneCount: 1,
      doneCents: 15000,
      forecastCount: 2,
      forecastCents: 30000,
      pastLineCents: 45000,
      futureLineCents: 45000,
    },
    {
      date: "2026-12-08",
      count: 1,
      totalCents: 15000,
      doneCount: 0,
      doneCents: 0,
      forecastCount: 1,
      forecastCents: 15000,
      pastLineCents: null,
      futureLineCents: 15000,
    },
  ];

  it("mostra o esqueleto e depois as séries de realizado e previsto com tokens", async () => {
    const load = () => import("../CleaningDailyCharts");
    const Bar = lazy(() => load().then((m) => ({ default: m.CleaningDailyBarChart })));
    const Area = lazy(() => load().then((m) => ({ default: m.CleaningDailyAreaChart })));
    const { container } = render(
      <Suspense fallback={<CleaningChartsSkeleton />}>
        <Bar title="Serviços por dia" data={split} loading={false} series="split" />
        <Area title="Custo por dia" data={split} loading={false} series="split" />
      </Suspense>,
    );
    // Antes do módulo chegar: o esqueleto, nas duas posições da grade.
    expect(screen.getAllByTestId("cleaning-charts-skeleton")).toHaveLength(2);

    await screen.findByText(/SERVIÇOS POR DIA|Serviços por dia/i);
    await screen.findByText(/CUSTO POR DIA|Custo por dia/i);
    expect(screen.queryByTestId("cleaning-charts-skeleton")).toBeNull();

    // Legenda do período misto e os dois desenhos.
    expect(screen.getAllByText("Realizadas")).toHaveLength(2);
    expect(screen.getAllByText("Previstas")).toHaveLength(2);
    expect(container.querySelectorAll("svg.recharts-surface").length).toBeGreaterThanOrEqual(2);

    const html = container.innerHTML;
    // Realizado e previsto, cada um no seu token; nenhuma cor fixa.
    expect(html).toContain("var(--color-ds-ok)");
    expect(html).toContain("var(--color-ds-previsto)");
    expect(html).not.toContain("#e2a36b");
    // Barras empilhadas: parcela realizada e parcela prevista.
    expect(
      container.querySelectorAll('.recharts-bar-rectangle path[fill="var(--color-ds-ok)"]').length,
    ).toBeGreaterThan(0);
    expect(
      container.querySelectorAll('.recharts-bar-rectangle path[fill="var(--color-ds-previsto)"]')
        .length,
    ).toBeGreaterThan(0);
  });
});
