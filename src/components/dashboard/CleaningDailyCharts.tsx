/**
 * GRÁFICOS DIÁRIOS DA LIMPEZA (Serviços/Financeiro), separados do
 * OperationWorkspace na Fase 3 de performance (08/12/2026).
 *
 * Este é o ÚNICO módulo da aba que importa `recharts`. O OperationWorkspace o
 * carrega com `React.lazy` dentro de `<Suspense>`: quem abre o painel no
 * celular só baixa a biblioteca de gráficos quando a aba de Serviços aparece.
 * Não importe este arquivo de forma estática em telas que não mostram os
 * gráficos (o teste `cleaning-charts-lazy` trava isso).
 *
 * O desenho é o mesmo de antes, linha por linha: só mudou de casa. As cores
 * de realizado × previsto vêm de tokens (`--color-ds-ok` e
 * `--color-ds-previsto`), definidos em `cleaning-chart-shared.tsx`.
 */
import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import {
  AreaChart,
  Area,
  BarChart,
  Bar,
  CartesianGrid,
  Cell,
  LabelList,
  ReferenceDot,
  ReferenceLine,
  Tooltip as RechartsTooltip,
  XAxis,
  YAxis,
} from "recharts";
import { useAntiClipColumns } from "@/hooks/useAntiClipColumns";
import { useRestorableState } from "@/lib/window-restore";
import { PANEL_SHELL, PanelHeading } from "@/components/dashboard/panel-chrome";
import { CleaningDayDetail, type DayDetailSource } from "@/components/dashboard/CleaningDayDetail";
import type { CleaningDailyPoint } from "@/lib/dashboard.functions";
import {
  CLEANING_DONE_COLOR,
  CLEANING_FORECAST_COLOR,
  centsToBRL,
  centsToBRLShort,
  cleaningChartHeight,
  cleaningSeriesColor,
  fmtDateBR,
  useIsLg,
  type CleaningPeriodPoint,
  type CleaningSeries,
} from "@/components/dashboard/cleaning-chart-shared";

/* Tipos e cores reexportados para quem só precisa do contrato (sempre com
   `import type` ou a partir de `cleaning-chart-shared`, para não puxar o
   recharts para o pacote principal). */
export type { CleaningDailyPoint, CleaningPeriodPoint, CleaningSeries };
/** Qual parcela a série mostra: "done" (realizado), "forecast" (previsto) ou "split" (as duas). */
export type SeriesConfig = CleaningSeries;
export { CLEANING_DONE_COLOR, CLEANING_FORECAST_COLOR, cleaningSeriesColor };

/** Legenda "● Realizadas ● Previstas" — só aparece quando o período mistura
    as duas parcelas. Fica CENTRADA embaixo do gráfico, com a primeira letra
    maiúscula (pedido explícito, 23/09/2026) — no cabeçalho ela disputava
    espaço com o título e a contagem de dias e acabava cortada no celular. */
function CleaningSplitLegend() {
  return (
    <span className="flex items-center justify-center gap-3 text-[10px] text-muted-foreground">
      <span className="flex items-center gap-1">
        <span
          aria-hidden
          className="size-1.5 rounded-full"
          style={{ backgroundColor: CLEANING_DONE_COLOR }}
        />
        Realizadas
      </span>
      <span className="flex items-center gap-1">
        <span
          aria-hidden
          className="size-1.5 rounded-full"
          style={{ backgroundColor: CLEANING_FORECAST_COLOR }}
        />
        Previstas
      </span>
    </span>
  );
}

/**
 * Largura mínima de UM dia nos gráficos de previsão. Escolhida pelo rótulo
 * mais largo que pode aparecer ("08/09" ou "R$1.234" em 9–10px, ~36px), mais
 * respiro dos dois lados. É esse número que garante que dois dias vizinhos
 * nunca fiquem "muito próximos um do outro" — a condição que o pedido usa
 * para acionar a rolagem.
 *
 * Fase 24 (09/12/2026): 56 → 40. Com 56 os 7 dias do período padrão (392px) não cabiam no quadrante de um
 * celular de 360–430px (~300–370px úteis): o gráfico rolava, o 7º dia sumia e sobrava um espaçador vazio à
 * direita. Com 40 (280px) os 7 dias cabem e esticam para a largura toda; períodos longos continuam rolando
 * de dia inteiro em dia inteiro (regra anti-corte).
 */
export const CLEANING_DAY_MIN_PX = 40;
/** Desktop: coluna mínima menor, para os 7 dias caberem na largura inteira do card (a regra anti-corte continua valendo se ainda não couber). */
export const CLEANING_DAY_MIN_PX_LG = 38;

/** Rótulo curto do eixo horizontal: "08/09". */
function dayTick(v: string): string {
  const [, m, d] = v.split("-");
  return `${d}/${m}`;
}

/** Informação à direita do cabeçalho do gráfico — só no desktop. */
function ChartPeak({ children }: { children: React.ReactNode }) {
  return (
    <span className="hidden text-[11px] font-semibold text-muted-foreground lg:inline">
      {children}
    </span>
  );
}

/** O que o gráfico recebe da moldura para destacar e abrir o dia tocado. */
type ChartPick = {
  selected: string | null;
  onPick: (
    state: { activeLabel?: string | number; activeCoordinate?: { x: number } } | null,
  ) => void;
};

/**
 * Moldura comum dos dois gráficos de previsão (pedido explícito, 08/09/2026).
 *
 * Duas decisões moram aqui:
 *
 *   · NÃO existe mais eixo vertical. A grandeza é lida no rótulo em cima de
 *     cada marca e no tooltip — a "legenda vertical" saiu a pedido, e sair
 *     sem colocar nada no lugar deixaria o gráfico ilegível.
 *
 *   · TODO dia do filtro aparece rotulado (`interval={0}`), nunca "um sim,
 *     outro não". Quando os dias não cabem, quem cede é a largura da vista,
 *     não o rótulo: a faixa passa a rolar para a direita e a janela visível
 *     encolhe até o último dia INTEIRO (regra anti-corte, ver
 *     useAntiClipColumns). Sem degradê nas bordas — proibido pelo cliente.
 */

export function CleaningChartFrame({
  title,
  data,
  loading,
  detail,
  tone,
  legend,
  peak,
  fitH,
  children,
}: {
  title: string;
  data: CleaningDailyPoint[] | undefined;
  /** Altura da linha de gráficos medida para caber na janela (desktop). */
  fitH?: number;
  /** "Pico: 06/11 · 4 serviços" — à direita do cabeçalho, só no desktop. */
  peak?: React.ReactNode;
  loading: boolean;
  /** Cor do ponto do cabeçalho — a mesma da série desenhada abaixo. */
  tone?: string;
  /**
   * De onde sai a tabela do dia (mockup aprovado, 17/09/2026): tocar numa
   * barra ou num ponto abre, logo abaixo do gráfico, a tabela daquele dia.
   * Tocar de novo no mesmo dia, ou no X, fecha.
   */
  detail?: DayDetailSource | ((date: string) => DayDetailSource[]);
  /** Legenda de cores, centrada embaixo do gráfico (período misto). */
  legend?: React.ReactNode;
  children: (width: number, pick: ChartPick, height: number) => React.ReactElement;
}) {
  const days = data?.length ?? 0;
  const isLg = useIsLg();
  const chartH = cleaningChartHeight(isLg, fitH);
  const anti = useAntiClipColumns(days, isLg ? CLEANING_DAY_MIN_PX_LG : CLEANING_DAY_MIN_PX);
  const [selected, setSelected] = useRestorableState<string | null>(`chart:${title}`, null);
  /** X do dia tocado, nas coordenadas do gráfico (antes da rolagem). */
  const [pickX, setPickX] = useRestorableState<number | null>(`chart:${title}:x`, null);
  const [scrollLeft, setScrollLeft] = useState(0);

  // Trocou a janela (últimos 7d ↔ próximos 7d) ou o período e o dia aberto
  // saiu da série: fecha. Recarga a cada 30s com os mesmos dias não fecha.
  const dayKey = data?.map((d) => d.date).join(",") ?? "";
  useEffect(() => {
    setSelected((cur) => (cur && dayKey.split(",").includes(cur) ? cur : null));
  }, [dayKey]);

  const pick: ChartPick = {
    selected,
    onPick: (state) => {
      if (!detail) return;
      const label = state?.activeLabel != null ? String(state.activeLabel) : null;
      if (!label) return;
      if (label === selected) {
        setSelected(null);
        return;
      }
      setSelected(label);
      setPickX(state?.activeCoordinate?.x ?? null);
    },
  };

  return (
    /* MESMA MOLDURA DOS BLOCOS DA OPERACIONAL (pedido explícito, 18/09/2026):
       o gráfico usava um canto quase reto (0.3rem) e um título solto no topo,
       enquanto todo bloco da Operacional tem 14px de raio e o cabeçalho com
       ponto, rótulo e fio que some. Agora é o mesmo `PanelHeading` de lá. */
    <div className={`${PANEL_SHELL} w-full px-3.5 py-3.5`}>
      {/* "(12 DIAS)" colado ao título, entre parênteses e no mesmo caixa
          alta do rótulo (pedido explícito, 23/09/2026). À direita sobra só o
          aviso de rolagem, quando os dias não cabem na largura. */}
      <PanelHeading
        title={days > 0 ? `${title} (${days} ${days === 1 ? "dia" : "dias"})` : title}
        dotColor={tone}
        className="mb-2.5"
        right={peak}
      />
      {loading || !data || days === 0 ? (
        <div className="grid place-items-center text-muted-foreground" style={{ height: chartH }}>
          <Loader2 className="size-4 animate-spin" />
        </div>
      ) : (
        <>
          <div ref={anti.ref} className="flex w-full">
            <div
              className="sg-elegant-scroll overflow-x-auto overflow-y-hidden"
              style={{ width: anti.viewportWidth }}
              onScroll={(e) => setScrollLeft(e.currentTarget.scrollLeft)}
            >
              <div
                className={detail ? "cursor-pointer" : ""}
                style={{ width: anti.contentWidth, height: chartH }}
              >
                {anti.contentWidth ? children(anti.contentWidth, pick, chartH) : null}
              </div>
            </div>
            {/* Espaçador INVISÍVEL: é a sobra que não dá para um dia inteiro.
                Sem ele, o dia seguinte apareceria pela metade na borda. */}
            {anti.spacer > 0 && (
              <span aria-hidden className="shrink-0" style={{ width: anti.spacer }} />
            )}
          </div>
          {legend ? <div className="mt-2">{legend}</div> : null}
          {/* No período misto o dia de HOJE pode ter as duas tabelas
              (realizadas e previstas), uma embaixo da outra; a seta aponta
              só da primeira. */}
          {detail &&
            selected &&
            (typeof detail === "function" ? detail(selected) : [detail]).map((source, i) => (
              <CleaningDayDetail
                key={`${source.mode}-${i}`}
                date={selected}
                source={source}
                caretX={i > 0 || pickX == null ? null : pickX - scrollLeft}
                onClose={() => setSelected(null)}
              />
            ))}
        </>
      )}
    </div>
  );
}

const CLEANING_TOOLTIP_STYLE = {
  fontSize: 12,
  borderRadius: 8,
  border: "1px solid var(--border)",
  background: "var(--popover)",
  color: "var(--popover-foreground)",
} as const;

export function CleaningDailyBarChart({
  data,
  loading,
  title = "Limpezas por dia",
  detail,
  series = "done",
  fitH,
}: {
  fitH?: number;
  data: CleaningDailyPoint[] | undefined;
  loading: boolean;
  /** A mesma tela serve às duas janelas (últimos 7d / próximos 7d); só o
   * título muda. */
  title?: string;
  detail?: DayDetailSource | ((date: string) => DayDetailSource[]);
  /** "split" (período que cruza hoje): barra empilhada — realizadas embaixo,
   * em verde; previstas em cima, em laranja fraco. */
  series?: CleaningSeries;
}) {
  const split = series === "split";
  const isLg = useIsLg();
  // Pico do período (desktop): o dia com mais serviços.
  const peakDay = (data ?? []).reduce<CleaningDailyPoint | null>(
    (best, d) => (!best || d.count > best.count ? d : best),
    null,
  );
  // Escala do eixo (desktop): de 0 ao pico, em passos inteiros (no mínimo até 4).
  const yStep = Math.max(1, Math.ceil(Math.max(4, peakDay?.count ?? 0) / 4));
  const yTop =
    Math.ceil(Math.max(4, peakDay?.count ?? 0) / yStep) * yStep +
    (peakDay && peakDay.count >= 4 ? 0.4 * yStep : 0);
  const yTicks = Array.from({ length: Math.floor(yTop / yStep) + 1 }, (_, i) => i * yStep);
  const peakLabel =
    peakDay && peakDay.count > 0
      ? `Pico: ${dayTick(peakDay.date)} · ${peakDay.count} ${peakDay.count === 1 ? "serviço" : "serviços"}`
      : null;
  return (
    <CleaningChartFrame
      fitH={fitH}
      title={title}
      data={data}
      loading={loading}
      detail={detail}
      tone={cleaningSeriesColor(series)}
      legend={split ? <CleaningSplitLegend /> : null}
      peak={peakLabel ? <ChartPeak>{peakLabel}</ChartPeak> : undefined}
    >
      {(width, pick, height) => (
        <BarChart
          width={width}
          height={height}
          data={data}
          margin={{ top: isLg ? 26 : 14, right: isLg ? 10 : 8, left: isLg ? 10 : 14, bottom: 0 }}
          onClick={pick.onPick}
        >
          <CartesianGrid
            stroke="var(--border)"
            strokeDasharray={isLg ? "3 5" : "2 4"}
            vertical={false}
          />
          {/* Só no desktop: escala inteira de 0 ao pico (gradeado tracejado). */}
          {isLg && (
            <YAxis
              width={22}
              tick={{ fontSize: 9.5, fill: "var(--muted-foreground)", textAnchor: "start", dy: -4 }}
              tickLine={false}
              axisLine={false}
              tickMargin={-6}
              mirror
              allowDecimals={false}
              domain={[0, yTop]}
              ticks={yTicks}
            />
          )}
          <XAxis
            dataKey="date"
            tickFormatter={dayTick}
            tick={{ fontSize: 10, fill: "var(--muted-foreground)" }}
            tickLine={false}
            axisLine={false}
            // interval=0: todos os dias rotulados, sem exceção.
            interval={0}
          />
          {/* Com a tabela do dia no lugar, o balão do hover sai; fica só o
              realce da coluna sob o cursor, que diz "isto é clicável". */}
          <RechartsTooltip
            contentStyle={CLEANING_TOOLTIP_STYLE}
            labelFormatter={(v: unknown) => fmtDateBR(String(v))}
            formatter={(value: number) => [`${value}`, "Limpezas"]}
            cursor={{ fill: "var(--muted)", opacity: 0.3 }}
            content={detail ? () => null : undefined}
          />
          {split && (
            <Bar
              dataKey="doneCount"
              stackId="limpezas"
              fill={CLEANING_DONE_COLOR}
              // Cantos arredondados também embaixo: nos dias passados a
              // parcela prevista é zero e esta é a barra que aparece inteira.
              radius={[4, 4, 0, 0]}
              maxBarSize={22}
              isAnimationActive={false}
            >
              {(data ?? []).map((d) => (
                <Cell
                  key={d.date}
                  fillOpacity={pick.selected && pick.selected !== d.date ? 0.32 : 1}
                />
              ))}
            </Bar>
          )}
          <Bar
            dataKey={split ? "forecastCount" : "count"}
            stackId={split ? "limpezas" : undefined}
            fill={split ? CLEANING_FORECAST_COLOR : cleaningSeriesColor(series)}
            radius={[4, 4, 0, 0]}
            maxBarSize={22}
            isAnimationActive={false}
          >
            {/* Dia aberto em cor cheia; os demais esmaecem. No desktop o dia de
                pico fica em cor cheia e os outros um tom abaixo. */}
            {(data ?? []).map((d) => (
              <Cell
                key={d.date}
                fillOpacity={
                  pick.selected && pick.selected !== d.date
                    ? 0.32
                    : isLg && !pick.selected && d.date !== peakDay?.date
                      ? 0.86
                      : 1
                }
              />
            ))}
            {/* Substitui o eixo vertical removido: o número fica em cima da
                própria barra, que é onde se olha. */}
            <LabelList
              dataKey="count"
              position="top"
              offset={4}
              style={{
                fontSize: isLg ? 12 : 10,
                fontWeight: isLg ? 700 : 400,
                fill: isLg ? "var(--foreground)" : "var(--muted-foreground)",
              }}
            />
          </Bar>
        </BarChart>
      )}
    </CleaningChartFrame>
  );
}

export function CleaningDailyAreaChart({
  data,
  loading,
  title = "Custo total por dia",
  detail,
  series = "done",
  fitH,
}: {
  fitH?: number;
  data: CleaningDailyPoint[] | undefined;
  loading: boolean;
  title?: string;
  detail?: DayDetailSource | ((date: string) => DayDetailSource[]);
  /** "split" (período que cruza hoje): a linha muda de cor em HOJE — verde
   * até hoje (realizado), laranja fraco tracejado de hoje em diante
   * (estimado). Só previsto: a linha inteira em laranja tracejado. */
  series?: CleaningSeries;
}) {
  const split = series === "split";
  const lineColor = cleaningSeriesColor(series);
  const isLg = useIsLg();
  const peakDay = (data ?? []).reduce<CleaningDailyPoint | null>(
    (best, d) => (!best || d.totalCents > best.totalCents ? d : best),
    null,
  );
  const peakLabel =
    peakDay && peakDay.totalCents > 0
      ? `Pico: ${centsToBRLShort(peakDay.totalCents)} em ${dayTick(peakDay.date)}`
      : null;
  return (
    <CleaningChartFrame
      fitH={fitH}
      title={title}
      data={data}
      loading={loading}
      detail={detail}
      tone={lineColor}
      legend={split ? <CleaningSplitLegend /> : null}
      peak={peakLabel ? <ChartPeak>{peakLabel}</ChartPeak> : undefined}
    >
      {(width, pick, height) => (
        <AreaChart
          width={width}
          height={height}
          data={data}
          margin={{ top: isLg ? 30 : 16, right: isLg ? 34 : 14, left: isLg ? 34 : 18, bottom: 0 }}
          onClick={pick.onPick}
        >
          <defs>
            <linearGradient id="cleaningCostArea" x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" stopColor={CLEANING_DONE_COLOR} stopOpacity={0.35} />
              <stop offset="100%" stopColor={CLEANING_DONE_COLOR} stopOpacity={0} />
            </linearGradient>
            <linearGradient id="cleaningForecastArea" x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" stopColor={CLEANING_FORECAST_COLOR} stopOpacity={0.35} />
              <stop offset="100%" stopColor={CLEANING_FORECAST_COLOR} stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid
            stroke="var(--border)"
            strokeDasharray={isLg ? "3 5" : "2 4"}
            vertical={false}
          />
          <XAxis
            dataKey="date"
            tickFormatter={dayTick}
            tick={{ fontSize: 10, fill: "var(--muted-foreground)" }}
            tickLine={false}
            axisLine={false}
            interval={0}
          />
          <RechartsTooltip
            contentStyle={CLEANING_TOOLTIP_STYLE}
            labelFormatter={(v: unknown) => fmtDateBR(String(v))}
            formatter={(value: number) => [centsToBRL(value), "Custo"]}
            cursor={{ stroke: "var(--border)" }}
            content={detail ? () => null : undefined}
          />
          {pick.selected && (
            <ReferenceLine
              x={pick.selected}
              stroke="var(--muted-foreground)"
              strokeOpacity={0.5}
              strokeDasharray="3 3"
            />
          )}
          {/* Período misto: duas áreas que se encontram em hoje, cada uma
              na sua cor. A série "totalCents" continua embaixo, invisível,
              só para carregar os rótulos (um por dia, sem repetir hoje). */}
          {split && (
            <Area
              type="monotone"
              dataKey="pastLineCents"
              stroke={CLEANING_DONE_COLOR}
              strokeWidth={2}
              fill="url(#cleaningCostArea)"
              isAnimationActive={false}
              activeDot={false}
            />
          )}
          {split && (
            <Area
              type="monotone"
              dataKey="futureLineCents"
              stroke={CLEANING_FORECAST_COLOR}
              strokeWidth={2}
              strokeDasharray="4 3"
              fill="url(#cleaningForecastArea)"
              isAnimationActive={false}
              activeDot={false}
            />
          )}
          <Area
            type="monotone"
            dataKey="totalCents"
            stroke={split ? "none" : lineColor}
            strokeWidth={2}
            strokeDasharray={series === "forecast" ? "4 3" : undefined}
            fill={
              split
                ? "none"
                : series === "forecast"
                  ? "url(#cleaningForecastArea)"
                  : "url(#cleaningCostArea)"
            }
            isAnimationActive={false}
            // Desktop: um ponto vazado em cada dia (mockup).
            dot={
              isLg
                ? {
                    r: 3.6,
                    fill: "var(--card)",
                    stroke: split ? CLEANING_DONE_COLOR : lineColor,
                    strokeWidth: 2,
                  }
                : false
            }
          >
            {/* Mesmo papel do rótulo das barras. Valor arredondado e sem
                centavos, como o eixo removido já fazia — o valor cheio
                continua no tooltip. Dia sem custo não ganha rótulo, para não
                encher o gráfico de "R$0". */}
            <LabelList
              dataKey="totalCents"
              position="top"
              offset={6}
              formatter={(v: number) =>
                v ? `R$ ${Math.round(v / 100).toLocaleString("pt-BR")}` : ""
              }
              style={{
                fontSize: isLg ? 11 : 9.5,
                fontWeight: isLg ? 700 : 400,
                fill: isLg ? "var(--foreground)" : "var(--muted-foreground)",
              }}
            />
          </Area>
          {pick.selected && (
            <ReferenceDot
              x={pick.selected}
              y={data?.find((d) => d.date === pick.selected)?.totalCents ?? 0}
              r={4.5}
              fill={
                // Dia depois de hoje (só tem a linha prevista): ponto na cor
                // de previsto.
                split &&
                (data?.find((d) => d.date === pick.selected) as CleaningPeriodPoint | undefined)
                  ?.pastLineCents == null
                  ? CLEANING_FORECAST_COLOR
                  : lineColor
              }
              stroke="var(--card)"
              strokeWidth={2}
              isFront
            />
          )}
        </AreaChart>
      )}
    </CleaningChartFrame>
  );
}
