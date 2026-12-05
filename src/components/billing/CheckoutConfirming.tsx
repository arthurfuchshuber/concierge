import { Clock3 } from "lucide-react";

/** Contato do suporte do ConciergeIA (o mesmo da página de reembolso). */
const SUPORTE_EMAIL = "sigma@anfitriaosigma.com.br";

/**
 * Volta do pagamento (`/admin?checkout=success`, mockups "Pagamento Recebido" e "Confirmação
 * Pendente", 05/12/2026). Enquanto a assinatura ainda não foi reconhecida, mostra a espera no lugar
 * da tela de cobrança — que NUNCA reabre aqui, para não haver cobrança em dobro.
 */
export function CheckoutConfirming({
  late,
  onRetry,
}: {
  /** Passaram os 30 s de espera sem a confirmação chegar. */
  late: boolean;
  onRetry: () => void;
}) {
  return (
    <div className="flex min-h-[calc(100vh-160px)] items-center justify-center px-3.5 py-8 sm:px-5 lg:min-h-screen">
      <section className="ds-3d grid w-full max-w-[440px] justify-items-center gap-3 rounded-[14px] bg-card px-[22px] pb-6 pt-7 text-center">
        {late ? (
          <span className="grid size-[46px] place-items-center rounded-full bg-[#c9a962]/[0.14]">
            <Clock3 className="size-[22px] text-[#a8873a]" strokeWidth={1.9} />
          </span>
        ) : (
          <span
            aria-hidden
            className="size-[46px] animate-spin rounded-full border-[3.5px] border-brand-purple/15 border-r-brand-magenta border-t-brand-purple"
          />
        )}
        <div className="grid w-full min-w-0 justify-items-center gap-2">
          <span className="text-[10.5px] font-bold uppercase tracking-[0.2em] text-muted-foreground">
            Status da Assinatura
          </span>
          <h1 className="max-w-full truncate font-display text-[20px] font-extrabold leading-[1.25]">
            {late ? "Confirmação Pendente" : "Pagamento Recebido"}
          </h1>
          <p className="text-[13.5px] leading-[1.55] text-muted-foreground">
            {late
              ? "Pagamento concluído, não pague de novo. O painel abre assim que a assinatura for confirmada."
              : "Confirmando sua assinatura junto ao ConciergeIA e preparando seu ambiente…"}
          </p>
          {late ? null : (
            <span className="text-[11.5px] text-muted-foreground">Isso costuma levar poucos segundos.</span>
          )}
        </div>
        {late ? (
          <div className="grid w-full grid-cols-2 gap-2.5">
            <a
              href={`mailto:${SUPORTE_EMAIL}?subject=${encodeURIComponent("Confirmação da assinatura")}`}
              className="flex h-10 items-center justify-center rounded-lg bg-foreground/[0.05] text-[13px] font-bold shadow-[inset_0_0_0_1px_color-mix(in_oklab,var(--foreground)_14%,transparent)]"
            >
              Falar com o Suporte
            </a>
            <button
              type="button"
              onClick={onRetry}
              className="h-10 rounded-lg bg-gradient-to-br from-brand-purple to-brand-magenta text-[13px] font-extrabold text-white"
            >
              Verificar Novamente
            </button>
          </div>
        ) : null}
      </section>
    </div>
  );
}
