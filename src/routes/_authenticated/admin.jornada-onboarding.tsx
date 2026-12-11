import { createFileRoute } from "@tanstack/react-router";
import { BadgeCheck, CalendarDays, CheckCircle2, CreditCard, Link2, ShieldCheck, UserPlus } from "lucide-react";
import { CheckoutConfirming } from "@/components/billing/CheckoutConfirming";
import { PRICE_BANDS } from "@/components/pricing/ListingPricing";
import { BILLING_ANCHOR_DAY, calculatePropertyActivationCharge, nextBillingAnchor } from "@/lib/billing/listing-billing";
import { useRestorableState } from "@/lib/window-restore";

/**
 * Simulador visual da jornada do novo assinante (Fase 40, 11/12/2026): o anfitrião navega livremente pelos
 * 5 momentos com dados simulados. Nada aqui chama servidor, Stripe ou banco: nenhum débito real é possível.
 */
export const Route = createFileRoute("/_authenticated/admin/jornada-onboarding")({
  component: JornadaOnboardingPage,
});

export const JOURNEY_STEPS = [
  { id: 1, label: "Cadastro", icon: UserPlus },
  { id: 2, label: "Documento/Plano", icon: CreditCard },
  { id: 3, label: "Aguardando Stripe", icon: CalendarDays },
  { id: 4, label: "Painel Zerado", icon: CalendarDays },
  { id: 5, label: "Conexão Concluída", icon: CheckCircle2 },
] as const;

const brl = (cents: number) => (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" }).replace(/ /g, " ");

function GuaranteeSeal() {
  return (
    <div className="flex min-w-0 items-start gap-2 rounded-xl border border-success/30 bg-success/10 px-3 py-2.5 text-left text-xs leading-snug text-foreground">
      <ShieldCheck className="mt-px size-4 shrink-0 text-success" aria-hidden="true" />
      <span className="min-w-0 break-words">
        <strong className="font-semibold">Garantia de 7 dias:</strong> qualquer imóvel desativado em até 7 dias da sua 1ª ativação é estornado automaticamente no seu cartão.
      </span>
    </div>
  );
}

function Card({ children }: { children: React.ReactNode }) {
  return <section className="ds-3d mx-auto grid w-full min-w-0 max-w-[440px] gap-3 rounded-[14px] bg-card px-4 py-5 sm:px-6">{children}</section>;
}

function StepSignup() {
  return (
    <Card>
      <h2 className="text-balance font-display text-[24px] font-bold">Crie sua conta</h2>
      <p className="text-sm text-muted-foreground">Cobrança por imóvel físico gerenciado</p>
      <GuaranteeSeal />
      <div className="grid gap-2" aria-hidden="true">
        {["Nome", "Email", "Senha"].map((f) => (
          <div key={f} className="h-10 min-w-0 truncate rounded-md border border-border bg-background px-3 text-sm leading-10 text-muted-foreground">{f}</div>
        ))}
      </div>
      <p className="text-center text-xs text-muted-foreground">
        Já tem conta? <span className="font-semibold text-foreground underline">Entre</span>
      </p>
    </Card>
  );
}

function StepPlan() {
  const now = Math.floor(Date.now() / 1000);
  const sim = calculatePropertyActivationCharge({ paidUnits: 0, activeUnitsAfter: 1, nowSeconds: now });
  return (
    <Card>
      <span className="ds-eyebrow text-accent">Etapa 2 de 2</span>
      <h2 className="font-display text-[20px] font-bold">Cadastre seu cartão</h2>
      <div className="flex min-w-0 items-start gap-2 rounded-xl border border-border bg-background p-3 text-xs">
        <BadgeCheck className="mt-0.5 size-4 shrink-0 text-success" aria-hidden="true" />
        <span className="min-w-0 break-words font-medium">CNPJ confirmado: 00.000.000/0001-00 (simulado)</span>
      </div>
      <div className="rounded-xl border border-border px-3">
        {PRICE_BANDS.map((b, i) => (
          <div key={b.label} className={`flex min-w-0 items-center gap-3 py-2.5 ${i ? "border-t border-border" : ""}`}>
            <span className="min-w-0 flex-1 truncate text-sm font-semibold">{b.label}</span>
            <span className="whitespace-nowrap font-display text-[14px] font-bold tabular-nums">R$ {b.unit}</span>
          </div>
        ))}
      </div>
      <p className="min-w-0 break-words text-xs text-muted-foreground">
        <strong className="font-semibold text-foreground">Cobrado por imóvel físico gerenciado.</strong> Conecte quantas plataformas quiser (Airbnb, Booking, etc.) sem custo adicional por canal. Unidades gêmeas contam como imóvel adicional.
      </p>
      <GuaranteeSeal />
      <div className="flex min-w-0 items-center justify-between gap-3 rounded-xl border border-border bg-background p-3 text-xs">
        <span className="min-w-0 truncate font-medium">Cobrança de hoje (simulada)</span>
        <span className="shrink-0 font-display text-[15px] font-bold tabular-nums">{brl(sim.chargeCents)}</span>
      </div>
      <p className="text-[11.5px] text-muted-foreground">
        Proporcional de hoje até o dia {BILLING_ANCHOR_DAY} ({sim.daysRemaining} dias). Nenhum cartão é cobrado neste simulador.
      </p>
    </Card>
  );
}

function StepEmptyPanel() {
  return (
    <section className="ds-3d mx-auto w-full min-w-0 max-w-[640px] overflow-hidden rounded-[14px] bg-card">
      <div className="flex min-w-0 items-center justify-between gap-3 border-b border-border/50 px-4 py-3.5">
        <b className="min-w-0 truncate font-display text-[14px] font-bold">Calendário de Ocupação</b>
        <span className="shrink-0 text-[12px] font-bold text-muted-foreground">Hoje</span>
      </div>
      <div className="grid justify-items-center gap-2.5 px-5 py-7 text-center">
        <span className="grid size-10 place-items-center rounded-full bg-foreground/[0.05] text-muted-foreground">
          <CalendarDays className="size-5" aria-hidden="true" />
        </span>
        <b className="max-w-full truncate text-[14px] font-bold">Seus imóveis aparecem aqui</b>
        <p className="max-w-[360px] text-[12.5px] leading-[1.55] text-muted-foreground">
          Boas-vindas ao ConciergeIA! Cadastre seu primeiro imóvel ou conecte sua conta do Airbnb: reservas, bloqueios e imóveis livres aparecem aqui logo depois.
        </p>
      </div>
    </section>
  );
}

function StepConnected() {
  const next = new Date((nextBillingAnchor(Math.floor(Date.now() / 1000)) - 3 * 3600) * 1000);
  return (
    <Card>
      <span className="grid size-11 place-items-center rounded-full bg-success/15">
        <Link2 className="size-5 text-success" aria-hidden="true" />
      </span>
      <h2 className="font-display text-[20px] font-bold">Conexão Concluída</h2>
      <p className="min-w-0 break-words text-sm text-muted-foreground">
        2 imóveis ativos (simulado): Casa Exemplo no Airbnb e no Booking conta como 1 imóvel; o gêmeo Studio Exemplo conta como mais 1.
      </p>
      <GuaranteeSeal />
      <p className="text-[11.5px] text-muted-foreground">
        Próximo vencimento: {String(next.getUTCDate()).padStart(2, "0")}/{String(next.getUTCMonth() + 1).padStart(2, "0")}.
      </p>
    </Card>
  );
}

function JornadaOnboardingPage() {
  const [step, setStep] = useRestorableState<number>("admin.jornada-onboarding:step", 1);
  return (
    <div className="mx-auto grid w-full min-w-0 max-w-[960px] gap-5 px-3.5 py-5 sm:px-5">
      <header className="grid min-w-0 gap-1">
        <h1 className="ds-page-title min-w-0 break-words">Jornada do Novo Assinante</h1>
        <p className="ds-body min-w-0 break-words text-muted-foreground">Simulador com dados fictícios: nenhuma chamada à Stripe e nenhum débito real.</p>
      </header>
      <nav aria-label="Momentos da jornada" className="flex min-w-0 flex-wrap gap-2">
        {JOURNEY_STEPS.map((s) => (
          <button
            key={s.id}
            type="button"
            aria-pressed={step === s.id}
            onClick={() => setStep(s.id)}
            className={`min-w-0 max-w-full truncate rounded-full px-3 py-1.5 text-[12.5px] font-semibold ${
              step === s.id ? "bg-foreground text-background" : "bg-foreground/[0.06] text-foreground"
            }`}
          >
            {s.id}. {s.label}
          </button>
        ))}
      </nav>
      <div className="min-w-0">
        {step === 1 && <StepSignup />}
        {step === 2 && <StepPlan />}
        {step === 3 && <CheckoutConfirming late={false} onRetry={() => undefined} />}
        {step === 4 && <StepEmptyPanel />}
        {step === 5 && <StepConnected />}
      </div>
    </div>
  );
}
