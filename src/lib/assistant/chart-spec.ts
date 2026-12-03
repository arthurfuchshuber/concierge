// GRÁFICO NO CHAT DO COPILOTO (02/12/2026, parte PURA): a IA escreve um bloco ```grafico com JSON e a interface desenha.
// Aqui só a validação do bloco: o que não passa vira bloco de código comum (nunca quebra a mensagem).
// Formato: {"tipo":"barra|linha|area|pizza","titulo":"...","unidade":"R$|%|noites|...","x":["Jan","Fev"],
//          "series":[{"nome":"Receita","valores":[1000,1200]}]}. Na pizza vale a 1ª série, com `x` como fatias.
// (Comentários de linha de propósito: bloco longo em `src/lib` entra na base do Assistente do Painel.)

export type ChartKind = "barra" | "linha" | "area" | "pizza";
export type ChartSpec = {
  tipo: ChartKind;
  titulo: string | null;
  unidade: string | null;
  x: string[];
  series: Array<{ nome: string; valores: number[] }>;
};

const KINDS: ChartKind[] = ["barra", "linha", "area", "pizza"];
const MAX_POINTS = 60;
const MAX_SERIES = 6;

export function parseChartSpec(raw: string): ChartSpec | null {
  let j: unknown;
  try {
    j = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!j || typeof j !== "object") return null;
  const o = j as Record<string, unknown>;
  const tipo = o.tipo;
  if (typeof tipo !== "string" || !KINDS.includes(tipo as ChartKind)) return null;
  if (!Array.isArray(o.x) || o.x.length < 1 || o.x.length > MAX_POINTS) return null;
  const x = o.x.map((v) => String(v).slice(0, 40));
  if (!Array.isArray(o.series) || o.series.length < 1 || o.series.length > MAX_SERIES) return null;
  const series: ChartSpec["series"] = [];
  for (const s of o.series) {
    if (!s || typeof s !== "object") return null;
    const { nome, valores } = s as { nome?: unknown; valores?: unknown };
    if (!Array.isArray(valores) || valores.length !== x.length) return null;
    const nums = valores.map((v) => (typeof v === "number" ? v : Number(v)));
    if (nums.some((n) => !Number.isFinite(n))) return null;
    series.push({
      nome: typeof nome === "string" && nome.trim() ? nome.trim().slice(0, 40) : "Série",
      valores: nums,
    });
  }
  if (tipo === "pizza" && series[0]!.valores.some((v) => v < 0)) return null;
  const str = (v: unknown, n: number) =>
    typeof v === "string" && v.trim() ? v.trim().slice(0, n) : null;
  return {
    tipo: tipo as ChartKind,
    titulo: str(o.titulo, 120),
    unidade: str(o.unidade, 12),
    x,
    series,
  };
}

// Formata o valor para o rótulo/tooltip: R$ em formato brasileiro, o resto com a unidade ao lado.
export function formatChartValue(v: number, unidade: string | null): string {
  const n = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 2 }).format(v);
  if (!unidade) return n;
  return unidade === "R$" ? `R$ ${n}` : unidade === "%" ? `${n}%` : `${n} ${unidade}`;
}

// Texto parcial durante a resposta em fluxo: esconde o bloco de gráfico (ou a imagem) ainda incompleto, para o JSON
// cru nunca aparecer nem piscar. O bloco aparece inteiro, já desenhado, quando o fechamento chega.
export function streamingPreview(text: string): string {
  const open = text.lastIndexOf("```grafico");
  if (open >= 0 && text.indexOf("```", open + 10) === -1)
    return `${text.slice(0, open).trimEnd()}\n\n_Montando o gráfico…_`;
  return text
    .replace(/(^|\n)`{1,3}(g(r(a(f(i(c(o)?)?)?)?)?)?)?$/, "$1")
    .replace(/!\[[^\]]*\]\([^)]*$/, "")
    .replace(/!\[[^\]]*$/, "");
}
