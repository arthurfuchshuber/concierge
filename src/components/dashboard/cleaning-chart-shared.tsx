/**
 * Peças LEVES compartilhadas pela aba de Serviços/Financeiro e pelos gráficos
 * diários da limpeza (Fase 3 de performance, 08/12/2026).
 *
 * Este módulo NÃO pode importar `recharts`: o OperationWorkspace o importa de
 * forma estática, e os gráficos (`CleaningDailyCharts.tsx`) só chegam por
 * `React.lazy`. Cores, formatadores e o tipo das séries moram aqui para que
 * os dois lados usem a mesma fonte sem puxar a biblioteca de gráficos para o
 * pacote principal.
 */
import { useEffect, useState } from "react";
import type { CleaningDailyPoint } from "@/lib/dashboard.functions";
import { PANEL_SHELL } from "@/components/dashboard/panel-chrome";

export function fmtDateBR(iso: string) {
  try {
    const [y, m, d] = iso.split("-");
    return `${d}/${m}/${y}`;
  } catch {
    /* silent — malformed ISO string falls back to raw */
    return iso;
  }
}

/** Centavos → "R$ X,XX" (mesma convenção usada para hourly_rate_cents). */
export function centsToBRL(cents: number): string {
  return (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

/**
 * O MESMO VALOR, SEM OS CENTAVOS — só para os NÚMEROS GRANDES dos cards
 * (pedido explícito, 18/09/2026: "remova os centavos do card de moeda").
 *
 * Num total de período, os centavos não mudam decisão nenhuma e custam caro:
 * são quatro caracteres a mais na linha mais larga da tela, que é justamente
 * a que tem menos espaço no celular ("CUSTO TOTAL LI…" cortava por causa
 * deles). Onde o centavo importa — tabela do dia, valor de uma limpeza,
 * aprovação — continua `centsToBRL`.
 */
export function centsToBRLShort(cents: number): string {
  return (cents / 100).toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  });
}

/** CORES DOS GRÁFICOS DA LIMPEZA = O QUE JÁ ACONTECEU × O QUE ESTÁ PREVISTO
    (pedido explícito, 23/09/2026: "verde atual precisa ser o que já foi feito
    / laranja fraco precisa ser o previsto — isso para todo o racional da
    página quando for um gráfico").

    Antes a cor separava a GRANDEZA (verde = contagem, âmbar = dinheiro). Agora
    ela separa o TEMPO, em todo gráfico da aba: barras, linha de custo, Top 5 e
    o ponto dos cabeçalhos. Realizado é sempre o verde sálvia; previsto é
    sempre o laranja fraco. A janela "próximos 7 dias" é toda prevista, então
    sai toda em laranja; a dos "últimos 7 dias" sai toda em verde; um período
    que cruza hoje mistura as duas, cada parcela na sua cor. */
export const CLEANING_DONE_COLOR = "var(--color-ds-ok)"; // verde sálvia (ds-ok) — realizado
export const CLEANING_FORECAST_COLOR = "var(--color-ds-previsto)"; // laranja fraco (ds-previsto) — previsto

/** Qual parcela o gráfico mostra: só realizado, só previsto ou as duas. */
export type CleaningSeries = "done" | "forecast" | "split";
/** Cor "da série inteira" — ponto do cabeçalho e barra/linha única. No misto
    vale o verde; a parcela prevista ganha a sua cor à parte. */
export function cleaningSeriesColor(series: CleaningSeries): string {
  return series === "forecast" ? CLEANING_FORECAST_COLOR : CLEANING_DONE_COLOR;
}

/** Ponto do período personalizado: o total do dia (`count`/`totalCents`,
    lido pelos rótulos e pelos painéis) e as duas parcelas separadas, que é o
    que permite pintar cada uma com a sua cor. */
export type CleaningPeriodPoint = CleaningDailyPoint & {
  doneCount: number;
  doneCents: number;
  forecastCount: number;
  forecastCents: number;
  pastLineCents: number | null;
  futureLineCents: number | null;
};

/** `true` a partir de `lg` (1024px). Os gráficos da Financeiro crescem no
    desktop (mockups 09/11/2026); no celular continuam do tamanho de sempre. */
export function useIsLg(): boolean {
  const [lg, setLg] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 1024px)");
    const on = () => setLg(mq.matches);
    on();
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  return lg;
}

/**
 * Lugar dos dois gráficos diários enquanto o módulo do recharts chega
 * (`React.lazy`). Mesma grade, mesma moldura (`PANEL_SHELL`) e mesma altura
 * do gráfico de verdade, para a tela não pular quando ele aparece. Só tokens
 * do tema (`bg-muted`, `bg-card`), nada de cor fixa.
 */
/** Altura do desenho do gráfico: no desktop acompanha o encaixe na janela
    (`fitH`), no celular é fixa. A mesma conta serve à moldura e ao esqueleto. */
export function cleaningChartHeight(isLg: boolean, fitH?: number): number {
  return isLg ? (fitH ? Math.max(110, fitH - 64) : 232) : 128;
}

export function CleaningChartsSkeleton({ fitH }: { fitH?: number }) {
  const isLg = useIsLg();
  const chartH = cleaningChartHeight(isLg, fitH);
  return (
    <>
      {[0, 1].map((i) => (
        <div
          key={i}
          data-testid="cleaning-charts-skeleton"
          aria-busy="true"
          aria-label="Carregando gráfico"
          className={`${PANEL_SHELL} w-full px-3.5 py-3.5`}
        >
          <div className="mb-2.5 h-3.5 w-40 max-w-full animate-pulse rounded-md bg-muted" />
          <div className="w-full animate-pulse rounded-lg bg-muted/60" style={{ height: chartH }} />
        </div>
      ))}
    </>
  );
}

/**
 * Pontos de uma linha de tendência num quadro de `width` × `height`, com
 * `pad` de respiro em cima e embaixo. Série constante fica no meio; menos de
 * dois pontos não desenha nada.
 */
export function sparklinePoints(values: number[], width = 100, height = 20, pad = 2): string {
  if (values.length < 2) return "";
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min;
  const usable = height - pad * 2;
  const step = width / (values.length - 1);
  return values
    .map((v, i) => {
      const y = span === 0 ? height / 2 : pad + usable - ((v - min) / span) * usable;
      return `${+(i * step).toFixed(2)},${+y.toFixed(2)}`;
    })
    .join(" ");
}

/**
 * Mini gráfico de tendência dos cards de número, em SVG puro (Fase 3 de
 * performance, 08/12/2026): antes usava o `LineChart` do recharts, o que
 * prendia a biblioteca inteira ao pacote principal do painel. Estica na
 * largura do card (`preserveAspectRatio="none"`) sem engrossar o traço.
 */
export function InlineSparkline({ values, color }: { values: number[]; color: string }) {
  const points = sparklinePoints(values);
  if (!points) return null;
  return (
    <svg
      data-testid="inline-sparkline"
      aria-hidden
      className="block h-full w-full overflow-visible"
      viewBox="0 0 100 20"
      preserveAspectRatio="none"
    >
      <polyline
        points={points}
        fill="none"
        stroke={color}
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}
