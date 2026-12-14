import * as React from "react";
import { createPortal } from "react-dom";
import { AlertTriangle, Check, ChevronLeft, Info, Loader2, MapPin, Search, Home } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Peças do passo a passo do novo assinante (board da jornada, quadros 3.1 a 9.2). Um lugar só para as medidas
 * do board: cartão (curva 16, respiro 40/20), botões (50 px, curva 12), campos (50 px, curva 14), notas de apoio
 * (centralizadas, depois dos botões, ícone colado à frase) e a barra das 6 etapas fora do cartão.
 */

const ONBOARDING_STEPS = [
  "Seus dados",
  "Pagamento",
  "Conectar o Airbnb",
  "Importar anúncios",
  "Configurar o imóvel",
  "Ativar o imóvel",
] as const;

export type StepIndex = 0 | 1 | 2 | 3 | 4 | 5 | 6;

/** Barra única das 6 etapas (fora do cartão). `current` 6 = todas concluídas. */
function StepsBar({ current }: { current: StepIndex }) {
  const n = ONBOARDING_STEPS.length;
  const pct = (Math.min(current, n - 1) / (n - 1)) * 100;
  return (
    <div className="mb-8 px-1.5 md:mb-11 md:px-10">
      <ol
        aria-label={`Etapa ${Math.min(current + 1, n)} de ${n}`}
        className="relative -mx-[3px] flex justify-between md:pb-[22px]"
      >
        <span aria-hidden className="absolute left-4 right-4 top-[15px] h-[2px] rounded-[2px] bg-foreground/[0.12]">
          <span
            className="block h-full rounded-[2px] bg-[linear-gradient(135deg,#7c1ad8_0%,#e82dae_100%)] transition-[width] duration-500"
            style={{ width: `${pct.toFixed(2)}%` }}
          />
        </span>
        {ONBOARDING_STEPS.map((label, i) => {
          const on = i === current;
          const done = i < current;
          return (
            <li key={label} className="relative z-[1] grid" aria-current={on ? "step" : undefined}>
              <span className="grid place-items-center rounded-full bg-background p-[3px]">
                <span
                  className={cn(
                    "grid size-[26px] place-items-center rounded-full text-[12px] font-extrabold",
                    on && "bg-[linear-gradient(135deg,#7c1ad8_0%,#e82dae_100%)] text-white",
                    done && "bg-[color-mix(in_oklab,var(--success)_16%,var(--card))] text-success",
                    !on && !done && "bg-[color-mix(in_oklab,var(--foreground)_6%,var(--card))] text-muted-foreground",
                  )}
                >
                  {done ? <Check className="size-[13px]" strokeWidth={2.4} aria-hidden /> : i + 1}
                </span>
              </span>
              <span
                className={cn(
                  "absolute left-1/2 top-[38px] hidden -translate-x-1/2 whitespace-nowrap text-[11.5px] leading-[1.3] md:block",
                  on ? "font-bold text-foreground" : "font-semibold text-muted-foreground",
                )}
              >
                {label}
              </span>
              <span className="sr-only md:hidden">{label}</span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

/** Página + cartão do passo a passo. */
const AfterCardSlot = React.createContext<HTMLElement | null>(null);

export function StepPage({ current, children }: { current: StepIndex; children: React.ReactNode }) {
  const [after, setAfter] = React.useState<HTMLElement | null>(null);
  return (
    <div className="px-4 pb-4 pt-5 md:bg-[radial-gradient(1200px_420px_at_50%_-120px,color-mix(in_oklab,var(--accent)_10%,transparent),transparent)] md:px-8 md:py-12">
      <div className="mx-auto max-w-[760px]">
        <StepsBar current={current} />
        <AfterCardSlot.Provider value={after}>
          <section className="grid grid-cols-[minmax(0,1fr)] gap-[18px] rounded-[16px] bg-card p-5 shadow-[var(--ds3d-shadow),0_24px_40px_-12px_rgba(0,0,0,0.10)] md:gap-6 md:p-10">
            {children}
          </section>
        </AfterCardSlot.Provider>
        <div ref={setAfter} />
      </div>
    </div>
  );
}

/** Conteúdo logo abaixo do cartão do passo a passo (fora dele), como no board quando a nota fica do lado de fora. */
export function AfterCard({ children }: { children: React.ReactNode }) {
  const el = React.useContext(AfterCardSlot);
  return el ? createPortal(children, el) : null;
}

const GRAD = "bg-[linear-gradient(135deg,#7c1ad8_0%,#e82dae_100%)]";

/** Botão principal (gradiente, 50 px, curva 12, texto em 1 linha com reticências). */
export function PrimaryButton({
  children,
  icon: Icon,
  loading = false,
  className,
  ...rest
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { icon?: React.ComponentType<{ className?: string }>; loading?: boolean }) {
  return (
    <button
      type="button"
      {...rest}
      disabled={rest.disabled || loading}
      className={cn(
        "flex h-[50px] w-full min-w-0 items-center justify-center gap-2 rounded-[12px] px-4 text-[14px] font-extrabold text-white transition-opacity disabled:cursor-not-allowed disabled:opacity-50",
        GRAD,
        loading && "disabled:opacity-85",
        className,
      )}
    >
      {loading ? (
        <Loader2 className="size-4 shrink-0 animate-spin" aria-hidden />
      ) : Icon ? (
        <Icon className="size-4 shrink-0" />
      ) : null}
      <span className="min-w-0 truncate">{children}</span>
    </button>
  );
}

/** Botão secundário (fundo suave com contorno fino; `outline` = fundo do cartão, como o .foot-sec do board). */
export function SecondaryButton({
  children,
  icon: Icon,
  className,
  loading = false,
  outline = false,
  ...rest
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { icon?: React.ComponentType<{ className?: string }>; loading?: boolean; outline?: boolean }) {
  return (
    <button
      type="button"
      {...rest}
      disabled={rest.disabled || loading}
      className={cn(
        "flex h-[46px] w-full min-w-0 items-center justify-center gap-2 rounded-[12px] px-4 shadow-[inset_0_0_0_1px_color-mix(in_oklab,var(--foreground)_12%,transparent)] transition-colors disabled:cursor-not-allowed disabled:opacity-45 md:h-[50px]",
        // `outline`: botão do rodapé do board (.foot-sec): fundo do cartão, contorno fino, 14 px semibold.
        outline ? "bg-card text-[14px] font-semibold text-foreground hover:bg-foreground/[0.04]" : "bg-foreground/[0.05] text-[13px] font-bold text-foreground/85 hover:bg-foreground/[0.08]",
        className,
      )}
    >
      {loading ? <Loader2 className="size-4 shrink-0 animate-spin" aria-hidden /> : Icon ? <Icon className="size-[15px] shrink-0" /> : null}
      <span className="min-w-0 truncate">{children}</span>
    </button>
  );
}

/** Dois botões: no computador lado a lado (principal à direita); no celular empilhados (principal em cima). */
export function ButtonPair({ primary, secondary }: { primary: React.ReactNode; secondary: React.ReactNode }) {
  return (
    <div className="grid gap-2.5 md:grid-cols-2 md:items-center">
      <div className="md:order-2">{primary}</div>
      <div className="md:order-1">{secondary}</div>
    </div>
  );
}

/**
 * Botão "Voltar" (titular, 14/12): mesmo padrão dos botões oficiais (50 px, curva 12), sem a cor. No computador fica
 * À ESQUERDA dos botões de ação, com 170 px; no celular fica embaixo deles, com a largura toda. Só aparece onde voltar
 * não atrapalha a ação daquele momento.
 */
export function BackButton({ onClick, disabled, className }: { onClick: () => void; disabled?: boolean; className?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={cn(
        "flex h-[50px] w-full min-w-0 items-center justify-center gap-2 rounded-[12px] bg-foreground/[0.05] px-4 text-[14px] font-bold text-foreground/85 shadow-[inset_0_0_0_1px_color-mix(in_oklab,var(--foreground)_12%,transparent)] transition-colors hover:bg-foreground/[0.08] disabled:cursor-not-allowed disabled:opacity-45",
        className,
      )}
    >
      <ChevronLeft className="size-4 shrink-0" strokeWidth={2.2} aria-hidden />
      <span className="min-w-0 truncate">Voltar</span>
    </button>
  );
}

/** Botões de ação + Voltar: computador = Voltar (170 px) à esquerda na mesma linha; celular = Voltar embaixo. */
export function WithBack({ onBack, backDisabled, children }: { onBack: () => void; backDisabled?: boolean; children: React.ReactNode }) {
  return (
    <div className="grid gap-2.5 md:flex md:items-center md:gap-3">
      <div className="min-w-0 md:order-2 md:flex-1">{children}</div>
      <BackButton onClick={onBack} disabled={backDisabled} className="md:order-1 md:w-[170px] md:shrink-0" />
    </div>
  );
}

/** Aviso dos dados que vêm do Airbnb (titular, 14/12): centralizado, ACIMA dos botões, laranja no claro e amarelo no escuro. */
export function AirbnbLockNote() {
  return (
    <p className="text-center text-[12.5px] font-semibold leading-[1.5] text-[#e0620d] dark:text-[#facc15]">
      <Info className="mr-1.5 inline-block size-[13px] align-[-2px]" aria-hidden />
      Caso queira alterar alguma informação que esteja bloqueada, faça direto no anúncio do Airbnb.
    </p>
  );
}

/** Nota de apoio: centralizada, depois dos botões, com o ícone colado à frase. */
export function SupportNote({
  icon: Icon = Info,
  children,
  iconClassName,
  className,
}: {
  icon?: React.ComponentType<{ className?: string }>;
  children: React.ReactNode;
  iconClassName?: string;
  className?: string;
}) {
  return (
    <p className={cn("text-center text-[12px] leading-[1.45] text-[var(--faint)]", className)}>
      <Icon className={cn("mr-1.5 inline-block size-[13px] align-[-2px]", iconClassName)} />
      {children}
    </p>
  );
}

/** Selo redondo de 56 px (ok / falta / neutro) acima do título centralizado. */
export function StatusBadge({ kind, icon: Icon, spin = false }: { kind: "ok" | "falta" | "neutral"; icon: React.ComponentType<{ className?: string; strokeWidth?: number }>; spin?: boolean }) {
  return (
    <span
      className={cn(
        "grid size-14 place-items-center rounded-full",
        kind === "ok" && "bg-success/15 text-success",
        kind === "falta" && "bg-destructive/[0.12] text-destructive",
        kind === "neutral" && "bg-foreground/[0.05] text-muted-foreground",
      )}
    >
      <Icon className={cn("size-[26px]", spin && "animate-spin")} strokeWidth={2.6} />
    </span>
  );
}

/** Linha da conta do Airbnb logo abaixo do título (1 linha, centralizada). */
export function AccountLine({ icon: Icon, text }: { icon: React.ComponentType<{ className?: string; strokeWidth?: number }>; text: string }) {
  return (
    <div className="flex justify-center">
      <span className="inline-flex max-w-full items-center justify-center gap-1.5 whitespace-nowrap text-[12.5px] font-semibold text-muted-foreground">
        <Icon className="size-[13px] shrink-0" strokeWidth={1.8} />
        <span className="truncate">{text}</span>
      </span>
    </div>
  );
}

/** Campo de busca das listas que podem crescer. */
export function SearchField({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) {
  return (
    <label className="relative flex h-10 items-center rounded-[9px] bg-card pl-9 shadow-[inset_0_1px_0_color-mix(in_oklab,var(--foreground)_7%,transparent),inset_0_0_0_1px_var(--border)]">
      <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground opacity-60" aria-hidden />
      <span className="sr-only">{placeholder}</span>
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="h-full w-full min-w-0 bg-transparent pr-3 text-[12.5px] outline-none placeholder:text-muted-foreground"
      />
    </label>
  );
}

/** Foto quadrada do card de imóvel (54 px; 36 px quando só há nome + cidade). */
export function PropertyThumb({ src, size = 54 }: { src?: string | null; size?: 36 | 54 }) {
  return (
    <span
      className="grid shrink-0 place-items-center self-center overflow-hidden rounded-[8px] bg-[linear-gradient(135deg,#d8c7b0,#a8917a)] text-white/85"
      style={{ width: size, height: size }}
    >
      {src ? <img src={src} alt="" className="size-full object-cover" loading="lazy" /> : <Home className="size-[18px]" strokeWidth={2} aria-hidden />}
    </span>
  );
}

/** Nome → alfinete + Cidade/UF → proprietário (ordem do sistema). */
export function PropertyMeta({ name, city, owner, nameClassName }: { name: string; city?: string | null; owner?: React.ReactNode; nameClassName?: string }) {
  return (
    <span className="grid min-w-0 flex-1 gap-1">
      <b className={cn("block min-w-0 truncate text-[13px] font-bold leading-[1.25]", nameClassName)}>{name}</b>
      <span className="grid min-w-0 gap-[3px]">
        {city ? (
          <span className="flex min-w-0 items-center gap-[5px] text-[11.5px] leading-[1.3] text-muted-foreground">
            <MapPin className="size-3 shrink-0" aria-hidden />
            <span className="min-w-0 truncate font-medium text-foreground">{city}</span>
          </span>
        ) : null}
        {owner ? <span className="block min-w-0 truncate text-[12px] font-semibold leading-[1.3] text-muted-foreground">{owner}</span> : null}
      </span>
    </span>
  );
}

/** Lista com divisórias (cartão branco, curva 16). */
export function DividedList({ children }: { children: React.ReactNode }) {
  return (
    <div className="overflow-hidden rounded-[16px] bg-card shadow-[inset_0_0_0_1px_color-mix(in_oklab,var(--foreground)_8%,transparent)] [&>*+*]:border-t [&>*+*]:border-foreground/[0.08]">
      {children}
    </div>
  );
}

/** Caixa de aviso (ok/falta) com itens. */
export function InfoBox({ kind, items }: { kind: "ok" | "falta"; items: Array<{ icon?: React.ComponentType<{ className?: string; strokeWidth?: number }>; text: React.ReactNode }> }) {
  return (
    <div
      className={cn(
        "grid w-full gap-2 rounded-[12px] px-[13px] py-3 text-left",
        kind === "ok"
          ? "bg-success/[0.07] shadow-[inset_0_0_0_1px_color-mix(in_oklab,var(--success)_25%,transparent)]"
          : "bg-destructive/[0.07] shadow-[inset_0_0_0_1px_color-mix(in_oklab,var(--destructive)_25%,transparent)]",
      )}
    >
      {items.map((it, i) => {
        const Icon = it.icon ?? (kind === "ok" ? Check : AlertTriangle);
        return (
          <div key={i} className="flex items-start gap-[9px] text-[12px] leading-[1.45] text-foreground/85">
            <Icon className={cn("mt-[2.5px] size-[13px] shrink-0", kind === "ok" ? "text-success" : "text-destructive")} strokeWidth={2} />
            <span className="min-w-0">{it.text}</span>
          </div>
        );
      })}
    </div>
  );
}

/** Caixa de seleção do board (16 px, curva 5, gradiente quando marcada). */
export function CheckBox({ on }: { on: boolean }) {
  return (
    <span
      aria-hidden
      className={cn(
        "grid size-4 shrink-0 place-items-center rounded-[5px] text-white",
        on ? "bg-[linear-gradient(135deg,#7c1ad8_0%,#e82dae_100%)]" : "shadow-[inset_0_0_0_1.5px_color-mix(in_oklab,var(--foreground)_25%,transparent)]",
      )}
    >
      {on ? <Check className="size-2.5" strokeWidth={3} /> : null}
    </span>
  );
}

/** Barra de progresso fina (gradiente da marca). */
export function ProgressBar({ pct, className }: { pct: number; className?: string }) {
  return (
    <div className={cn("h-1.5 w-full overflow-hidden rounded-full bg-foreground/[0.08]", className)}>
      <div className="h-full bg-[linear-gradient(135deg,#7c1ad8_0%,#e82dae_100%)] transition-[width] duration-500" style={{ width: `${Math.max(0, Math.min(100, pct))}%` }} />
    </div>
  );
}
