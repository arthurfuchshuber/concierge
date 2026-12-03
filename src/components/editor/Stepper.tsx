import type * as React from "react";
import { Lock } from "lucide-react";
import { CountPill } from "@/components/dashboard/panel-chrome";
import { useAntiClipBar } from "@/hooks/useAntiClipBar";
import { WindowTabs } from "@/components/ds/WindowTabs";
export type StepDef = {
  value: string;
  label: string;
  /** Contagem opcional ao lado do rótulo (ex.: "Imóveis 9"). */
  count?: number;
  icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
};

export function Stepper({
  steps,
  current,
  onChange,
  lockedValues,
  lockedTitle,
  withIcons = false,
  compact = false,
  variant = "page",
  fit = false,
}: {
  /** Abas do tamanho do rótulo, sem a sobra do `max-content` (mockup "Editar Guia", 03/12/2026). */
  fit?: boolean;
  /** "window": locais internos (janelas, seções dentro de páginas) usam as abas em pílula (regra de 02/12/2026);
   *  "page": só o menu das páginas principais mantém a barra `ds-tabs`. */
  variant?: "page" | "window";
  /** Mostra o ícone de cada aba (mockup "Públicas | Confidenciais"). */
  withIcons?: boolean;
  /** Rótulo 12px e vão de 5px (mockups da ficha do proprietário, 13/10/2026): quatro abas cabem no celular. */
  compact?: boolean;
  steps: StepDef[];
  current: string;
  onChange: (v: string) => void;
  // Abas visíveis mas ainda não liberadas (ex.: guia com dados obrigatórios
  // pendentes) — aparecem com cadeado e não respondem a clique.
  lockedValues?: string[];
  lockedTitle?: string;
}) {
  // ANTI-CORTE (regra global): toda a lógica que garante que nenhuma aba
  // aparece cortada nas bordas vive agora em `useAntiClipBar`, compartilhada
  // com todas as outras barras de menu/abas do app.
  //
  // Padrão Presença (01/10/2026, mockup "Editar guia" aprovado): a MESMA barra
  // das abas do Dashboard (`ds-tabs`) — fatias coladas numa casca com fio de
  // 1px, a ativa numa mancha neutra com o fio de 2px da marca embaixo
  // (`ds-tab-active`). Como aqui são seis abas e elas não cabem no celular, a
  // barra continua rolando, e o anti-corte roda em modo `stretch`: só abas
  // INTEIRAS na vista, e a sobra é dividida entre elas (nunca um vão vazio no
  // fim — pedido explícito, "replicar a regra dos quadrantes do Dashboard").
  const navRef = useAntiClipBar<HTMLElement>({ stretch: true });

  if (variant === "window") {
    return (
      <WindowTabs<string>
        value={current}
        onChange={onChange}
        items={steps.map((s) => {
          const locked = lockedValues?.includes(s.value) ?? false;
          const Icon = s.icon;
          return {
            value: s.value,
            disabled: locked,
            count: s.count,
            label: (
              <>
                {locked ? <Lock className="size-3" /> : withIcons ? <Icon className="size-3.5" /> : null}
                {s.label}
              </>
            ),
          };
        })}
      />
    );
  }

  return (
    <nav
      ref={navRef}
      // `ds-segmented` dá a rolagem sem barra; o resto é a casca do `ds-tabs`.
      // O `gap` volta a 0: as fatias se encostam, como no Dashboard.
      style={{ gap: 0 }}
      className={`ds-segmented rounded-[9px] bg-card p-0 lg:rounded-[13px] ds-tabs-depth ${fit ? "ds-segmented-fit" : ""}`}
    >
      {steps.map((s) => {
        const active = s.value === current;
        const locked = lockedValues?.includes(s.value) ?? false;
        return (
          <button
            key={s.value}
            type="button"
            disabled={locked}
            data-state={active ? "active" : "inactive"}
            onClick={() => !locked && onChange(s.value)}
            title={
              locked
                ? (lockedTitle ??
                  'Complete as informações obrigatórias em "A casa" para desbloquear')
                : undefined
            }
            className={`relative flex h-10 items-center justify-center whitespace-nowrap lg:h-[var(--ds-action-h-lg)] text-center leading-none transition-colors ${
              compact ? "gap-[5px] text-sm" : "gap-1.5 text-sm"
            } ${
              active
                ? "ds-tab-active font-bold"
                : locked
                  ? "cursor-not-allowed font-semibold text-muted-foreground/40"
                  : "font-semibold text-muted-foreground hover:text-foreground"
            }`}
          >
            {locked ? <Lock className="size-3" /> : null}
            {withIcons && !locked ? <s.icon className="mr-1.5 size-3" /> : null}
            {s.label}
            {s.count != null ? <CountPill>{s.count}</CountPill> : null}
          </button>
        );
      })}
    </nav>
  );
}
