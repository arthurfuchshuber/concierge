import type { ReactNode } from "react";
import { Search, X } from "lucide-react";

/** Linha única: campo de busca que cresce + barra de ações à direita
 * (mesmo desenho da página Guias).
 *
 * BUSCA + FILTROS = UMA PEÇA SÓ NO CELULAR (pedido explícito, 08/10/2026,
 * mockup B aprovado): antes eram dois objetos separados (28px de altura, botões
 * de 36px). Agora o celular tem UMA casca de 40px de altura, com a busca e os
 * botões dentro, separados por fios, e cada botão com 48px de largura. O
 * TAMANHO DOS ÍCONES não mudou (lupa 14px, demais 15px).
 *
 * PROFUNDIDADE IGUAL À DOS CARDS (pedido explícito, 08/10/2026, mockup A
 * aprovado): "o campo dos filtros está mais 'fundo' do que os cards". A barra já
 * tinha o mesmo desenho dos cards (`ds-3d`: degradê + fio de luz + contorno),
 * mas a sombra de `ds-3d` (`0 10px 24px -16px`) foi calculada para um card alto:
 * com 40px de altura o recuo de -16px a come por inteiro e a barra parecia
 * afundada. No celular a sombra é proporcional à altura da barra
 * (`0 8px 14px -8px`); as camadas de luz e contorno são as mesmas de `ds-3d`.
 *
 * DESKTOP IGUAL AO CELULAR (pedido explícito, 15/10/2026, mockup "Main"
 * aprovado): no computador também é UMA casca só — 44px de altura (a da barra
 * de abas), raio 13px (o do ACTION_BAR), busca + botões separados por fios,
 * botões de 52px (o "wide" continua automático). Antes eram dois objetos.
 *
 * VARIANTE "inset" (mockup aprovado, 06/11/2026): DENTRO de um card (a barra do
 * Calendário de Ocupação) a casca elevada brigava com o card — brilho, contorno
 * e sombra próprios faziam a barra "saltar para frente". Ali ela vira um campo
 * rebaixado: sem `ds-3d`, sem sombra e sem contorno, fundo um tom abaixo do card
 * e divisórias CURTAS (18px) entre a busca e cada botão, em vez dos fios de
 * ponta a ponta. Mesma altura, mesmos botões, mesma posição.
 *
 * VARIANTE "bleed" (teste visual, 07/11/2026): a barra vira uma FAIXA contínua de
 * ponta a ponta do card, como a grade do calendário logo abaixo: fundo
 * transparente (o do próprio card), cantos retos, sem sombra nem contorno
 * (quem desenha os fios de cima e de baixo é o contêiner) e respiro de 16px
 * à esquerda da lupa. Os botões encostam na extremidade direita e mantêm as
 * divisórias curtas do "inset". */
export function SearchActionRow({
  value,
  onChange,
  placeholder,
  actions,
  className = "",
  onInputFocus,
  inputRef,
  variant = "raised",
  leading,
}: {
  /** Peças à esquerda da lupa (desktop, calendário de ocupação): cada uma traz o próprio fio à direita. */
  leading?: ReactNode;
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
  actions?: ReactNode;
  className?: string;
  onInputFocus?: () => void;
  inputRef?: React.Ref<HTMLInputElement>;
  /** "inset": campo rebaixado dentro de um card; "bleed": faixa de ponta a ponta do card. */
  variant?: "raised" | "inset" | "bleed";
}) {
  const bleed = variant === "bleed";
  const inset = variant === "inset" || bleed;
  return (
    <div
      className={`ds-search-bar flex min-w-0 items-stretch h-10 overflow-hidden lg:h-[var(--ds-action-h-lg)] ${
        bleed ? "rounded-none bg-transparent" : "rounded-[9px] lg:rounded-[13px]"
      } ${
        bleed
          ? ""
          : inset
          ? "bg-[color-mix(in_oklab,var(--card),var(--background)_55%)]"
          : "ds-3d ds-3d-hover bg-card ![box-shadow:var(--ds3d-shadow-bar)]"
      } ${className}`}
    >
      {leading ? <div className="flex shrink-0 items-stretch [&>*:first-child]:pl-[9px]">{leading}</div> : null}
      <div className="relative min-w-0 flex-1">
        <Search className={`pointer-events-none absolute ${bleed ? "left-4" : "left-3"} top-1/2 z-10 size-3.5 -translate-y-1/2 text-muted-foreground opacity-60`} />
        <input
          ref={inputRef}
          onFocus={onInputFocus}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          aria-label={placeholder || "Buscar"}
          // MESMA FOLGA NOS DOIS LADOS (pedido explícito, 01/12/2026): o texto termina à mesma distância da borda direita
          // que a lupa fica da esquerda (12px; 16px no modo `bleed`); só com algo digitado reserva o espaço do "×".
          className={`h-full w-full bg-transparent ${bleed ? "pl-10" : "pl-9"} ${value ? "pr-9" : bleed ? "pr-4" : "pr-3"} text-[12.5px] text-foreground placeholder:text-muted-foreground focus:outline-none`}
        />
        {value && (
          <button
            type="button"
            onClick={() => onChange("")}
            className="absolute right-2 top-1/2 z-10 grid size-6 -translate-y-1/2 place-items-center text-muted-foreground hover:text-foreground"
            aria-label="Limpar busca"
          >
            <X className="size-3.5" />
          </button>
        )}
      </div>
      {actions && (
        <div
          className={`ds-icon-actions flex shrink-0 ${
            inset
              ? "[&>*]:relative [&>*]:before:pointer-events-none [&>*]:before:absolute [&>*]:before:left-0 [&>*]:before:top-1/2 [&>*]:before:h-[18px] [&>*]:before:w-px [&>*]:before:-translate-y-1/2 [&>*]:before:bg-[color-mix(in_oklab,var(--foreground)_9%,transparent)] [&>*]:before:content-['']"
              : "divide-x divide-[color-mix(in_oklab,var(--foreground)_11%,transparent)] border-l border-[color-mix(in_oklab,var(--foreground)_11%,transparent)]"
          } [&>*:not([data-action-wide])]:!w-12 lg:[&>*:not([data-action-wide])]:!w-[52px] [&>*]:!flex-none [&>*:not([data-action-wide])]:!px-0 [&>[data-action-wide]]:!w-auto [&>[data-action-wide]]:!px-2.5 lg:[&>[data-action-wide]]:!px-3.5`}
        >
          {actions}
        </div>
      )}
    </div>
  );
}
