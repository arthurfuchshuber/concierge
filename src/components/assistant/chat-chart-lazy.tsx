// Porta de entrada LEVE do gráfico do Copiloto (Fase 3 de performance, 08/12/2026). O corpo do chat importa só este
// arquivo; o `ChatChart` (e com ele o recharts) é baixado por `React.lazy` na primeira resposta que traz um bloco
// ```grafico válido. Não importe `ChatChart` de forma estática no chat (o teste `cleaning-charts-lazy` trava isso).
import { lazy, Suspense } from "react";
import { parseChartSpec } from "@/lib/assistant/chart-spec";

const ChatChart = lazy(() =>
  import("@/components/assistant/ChatChart").then((m) => ({ default: m.ChatChart })),
);

export const isChartBlock = (spec: string | null): boolean =>
  !!spec && parseChartSpec(spec) !== null;

/** Mesmo tamanho da figura final (220px de desenho), só com tokens do tema, para a mensagem não pular. */
function ChatChartSkeleton() {
  return (
    <div
      data-testid="assistant-chart-skeleton"
      aria-busy="true"
      aria-label="Carregando gráfico"
      className="my-2 w-full min-w-0 max-w-full rounded-lg bg-muted/40 p-2"
    >
      <div className="h-[220px] w-full animate-pulse rounded-md bg-muted" />
    </div>
  );
}

export function LazyChatChart({ raw }: { raw: string }) {
  return (
    <Suspense fallback={<ChatChartSkeleton />}>
      <ChatChart raw={raw} />
    </Suspense>
  );
}
