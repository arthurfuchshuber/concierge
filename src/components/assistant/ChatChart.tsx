// Gráfico desenhado dentro da mensagem do Copiloto (02/12/2026). Recebe o JSON do bloco ```grafico; bloco inválido
// volta a ser código comum (quem chama decide). Cores neutras do tema, sem depender de estado de status.
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { formatChartValue, parseChartSpec, type ChartSpec } from "@/lib/assistant/chart-spec";

const COLORS = ["#6d5bd0", "#2f8f83", "#c98c3a", "#5b8fd0", "#a35b8f", "#7a8794"];

function Body({ spec }: { spec: ChartSpec }) {
  const fmt = (v: number) => formatChartValue(v, spec.unidade);
  const rows = spec.x.map((label, i) => ({
    x: label,
    ...Object.fromEntries(spec.series.map((s) => [s.nome, s.valores[i]])),
  }));
  const axis = { fontSize: 11, stroke: "currentColor", opacity: 0.6 } as const;
  if (spec.tipo === "pizza") {
    const data = spec.x.map((name, i) => ({ name, value: spec.series[0]!.valores[i]! }));
    return (
      <PieChart>
        <Pie data={data} dataKey="value" nameKey="name" outerRadius={80} label={(e) => `${e.name}`}>
          {data.map((_, i) => (
            <Cell key={i} fill={COLORS[i % COLORS.length]} />
          ))}
        </Pie>
        <Tooltip formatter={(v) => fmt(Number(v))} />
      </PieChart>
    );
  }
  const common = { data: rows, margin: { top: 6, right: 8, bottom: 0, left: 0 } };
  const grid = <CartesianGrid strokeDasharray="3 3" opacity={0.25} />;
  const axes = (
    <>
      <XAxis dataKey="x" tick={axis} />
      <YAxis tick={axis} width={56} tickFormatter={(v) => fmt(Number(v))} />
      <Tooltip formatter={(v) => fmt(Number(v))} />
      {spec.series.length > 1 ? <Legend wrapperStyle={{ fontSize: 11 }} /> : null}
    </>
  );
  if (spec.tipo === "linha")
    return (
      <LineChart {...common}>
        {grid}
        {axes}
        {spec.series.map((s, i) => (
          <Line
            key={s.nome}
            type="monotone"
            dataKey={s.nome}
            stroke={COLORS[i % COLORS.length]}
            strokeWidth={2}
            dot={false}
          />
        ))}
      </LineChart>
    );
  if (spec.tipo === "area")
    return (
      <AreaChart {...common}>
        {grid}
        {axes}
        {spec.series.map((s, i) => (
          <Area
            key={s.nome}
            type="monotone"
            dataKey={s.nome}
            stroke={COLORS[i % COLORS.length]}
            fill={COLORS[i % COLORS.length]}
            fillOpacity={0.2}
          />
        ))}
      </AreaChart>
    );
  return (
    <BarChart {...common}>
      {grid}
      {axes}
      {spec.series.map((s, i) => (
        <Bar key={s.nome} dataKey={s.nome} fill={COLORS[i % COLORS.length]} radius={[3, 3, 0, 0]} />
      ))}
    </BarChart>
  );
}

export function ChatChart({ raw }: { raw: string }) {
  const spec = parseChartSpec(raw);
  if (!spec) return null;
  return (
    <figure
      data-testid="assistant-chart"
      className="my-2 w-full rounded-lg bg-black/[0.04] p-2 dark:bg-white/[0.06]"
    >
      {spec.titulo ? (
        <figcaption className="mb-1 text-[12px] font-semibold">{spec.titulo}</figcaption>
      ) : null}
      <div className="h-[220px] w-full text-foreground">
        <ResponsiveContainer width="100%" height="100%">
          <Body spec={spec} />
        </ResponsiveContainer>
      </div>
    </figure>
  );
}

export const isChartBlock = (spec: string | null): boolean =>
  !!spec && parseChartSpec(spec) !== null;
