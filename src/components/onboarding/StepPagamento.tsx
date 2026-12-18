import * as React from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowDown, Calendar, Check, CreditCard, Lock, ShieldCheck, User } from "lucide-react";
import type { Stripe, StripeCardCvcElement, StripeCardExpiryElement, StripeCardNumberElement } from "@stripe/stripe-js";
import { Link } from "@tanstack/react-router";
import { InfoTip, InfoTitle } from "@/components/ds/InfoTitle";
import { PrimaryButton, StatusBadge, SupportNote, WithBack } from "@/components/onboarding/ui";
import { STRIPE_PUBLISHABLE_KEY } from "@/components/billing/CardSetupDialog";
import { createCardSetupIntent, finishCardSetup, getAccountPaymentMethod } from "@/lib/billing/billing.functions";
import { LISTING_TIERS } from "@/lib/billing/listing-billing";
import { friendlyErrorMessage } from "@/lib/friendly-error";
import { cn } from "@/lib/utils";

/**
 * Etapa 2 do passo a passo (board 4.1 a 5.1): Tabela de Preços → formulário do cartão no próprio cartão do
 * passo a passo (Stripe Elements + SetupIntent, sem janela avulsa e sem página da Stripe) → validação ali mesmo →
 * "Cartão de Crédito Validado". Nada é cobrado aqui: a cobrança começa na ativação do 1º anúncio.
 */

/** Faixas da tabela oficial (a 1ª faixa da vitrine é "1 a 29"; o piso de 3 fica só na regra de cobrança). */
function vitrine() {
  const rows = LISTING_TIERS.filter((t) => t.unitCents > 0);
  let from = 1;
  return rows.map((t) => {
    const label = t.upTo == null ? `${from}+` : `${from} a ${t.upTo}`;
    const short = t.upTo == null ? `${from}+` : `${from}–${t.upTo}`;
    const out = { label, short, value: Math.round(t.unitCents / 100) };
    from = (t.upTo ?? from) + 1;
    return out;
  });
}

function PriceCurve({ mobile }: { mobile: boolean }) {
  const tiers = vitrine();
  const vals = tiers.map((t) => t.value);
  const n = tiers.length;
  const last = n - 1;
  const H = mobile ? 168 : 150;
  const ys = vals.map((v) => 16 + ((vals[0] - v) / (vals[0] - vals[last])) * 56);
  const xs = tiers.map((_, i) => ((i + 0.5) * 100) / n);
  const pts: Array<[number, number]> = [[2, ys[0] - 3], ...xs.map((x, i) => [x, ys[i]] as [number, number]), [98, ys[last] + 2]];
  let d = `M${pts[0][0].toFixed(2)},${pts[0][1].toFixed(2)}`;
  for (let k = 0; k < pts.length - 1; k++) {
    const [x0, y0] = pts[k];
    const [x1, y1] = pts[k + 1];
    const mx = (x0 + x1) / 2;
    d += ` C${mx.toFixed(2)},${y0.toFixed(2)} ${mx.toFixed(2)},${y1.toFixed(2)} ${x1.toFixed(2)},${y1.toFixed(2)}`;
  }
  const area = `${d} L98,100 L2,100 Z`;
  const id = React.useId().replace(/:/g, "");
  return (
    <div className="relative mb-1.5" style={{ height: H }} aria-hidden>
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible">
        <defs>
          <linearGradient id={`tlg${id}`} x1="0" x2="1">
            <stop offset="0" stopColor="#7c1ad8" />
            <stop offset="1" stopColor="#e82dae" />
          </linearGradient>
          <linearGradient id={`tla${id}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#b020c0" stopOpacity=".30" />
            <stop offset="1" stopColor="#b020c0" stopOpacity="0" />
          </linearGradient>
        </defs>
        {[25, 50, 75].map((y) => (
          <line key={y} x1="0" x2="100" y1={y} y2={y} stroke="color-mix(in oklab, var(--foreground) 8%, transparent)" strokeDasharray="1 3" vectorEffect="non-scaling-stroke" />
        ))}
        <path className="tl-fade" d={area} fill={`url(#tla${id})`} />
        <path d={d} fill="none" stroke="#e82dae" strokeOpacity=".30" strokeWidth="4" strokeLinecap="round" vectorEffect="non-scaling-stroke" pathLength={1} className="tl-draw" style={{ filter: "blur(4px)" }} />
        <path d={d} fill="none" stroke={`url(#tlg${id})`} strokeWidth="1.5" strokeLinecap="round" vectorEffect="non-scaling-stroke" pathLength={1} className="tl-draw" />
        <path d={d} fill="none" stroke="#fff" strokeOpacity=".9" strokeWidth=".8" strokeLinecap="round" vectorEffect="non-scaling-stroke" pathLength={1} className="tl-flow" />
      </svg>
      {xs.map((x, i) => {
        const best = i === last;
        const sz = best ? 18 : 14;
        return (
          <span key={i} className="absolute size-0" style={{ left: `${x.toFixed(2)}%`, top: `${ys[i].toFixed(2)}%` }}>
            {best ? (
              <span className="tl-pulse absolute rounded-full bg-[rgba(232,45,174,.55)]" style={{ left: -sz / 2, top: -sz / 2, width: sz, height: sz }} />
            ) : null}
            <span
              className="tl-fade absolute rounded-full bg-card"
              style={{
                animationDelay: `${(0.5 + i * 0.35).toFixed(2)}s`,
                left: -sz / 2,
                top: -sz / 2,
                width: sz,
                height: sz,
                boxShadow: best ? "0 0 0 4px #e82dae, 0 0 22px rgba(232,45,174,.7)" : "0 0 0 3px #9a22c8, 0 0 12px rgba(154,34,200,.45)",
              }}
            />
          </span>
        );
      })}
      {xs.slice(1).map((x, j) => {
        const i = j + 1;
        const drop = Math.round((1 - vals[i] / vals[i - 1]) * 100);
        const mx = (xs[i - 1] + x) / 2;
        const my = (ys[i - 1] + ys[i]) / 2;
        return (
          <span
            key={i}
            className="tl-fade absolute -translate-x-1/2 -translate-y-1/2"
            style={{ animationDelay: `${(1 + i * 0.3).toFixed(2)}s`, left: `${mx.toFixed(2)}%`, top: `calc(${my.toFixed(2)}% - ${mobile ? 26 : 22}px)` }}
          >
            <span
              className={cn(
                "inline-flex items-center gap-0.5 rounded-full font-extrabold tracking-[.01em] text-success",
                "bg-[color-mix(in_oklab,var(--success)_13%,var(--card))] shadow-[0_0_0_3px_var(--card),inset_0_0_0_1px_color-mix(in_oklab,var(--success)_28%,transparent)]",
                mobile ? "px-1.5 py-0.5 text-[10px]" : "px-[9px] py-[3px] text-[11px]",
              )}
            >
              <ArrowDown className="size-2.5" strokeWidth={3} />
              {drop}%
            </span>
          </span>
        );
      })}
    </div>
  );
}

const GT = "bg-[linear-gradient(135deg,#7c1ad8_0%,#e82dae_100%)] bg-clip-text text-transparent";

function PriceCards({ mobile }: { mobile: boolean }) {
  const tiers = vitrine();
  const last = tiers.length - 1;
  return (
    <div className="grid grid-cols-4 gap-1.5 md:gap-3">
      {tiers.map((t, i) => {
        const best = i === last;
        return (
          <div
            key={t.label}
            className={cn(
              "tl-rise relative overflow-hidden text-center",
              mobile ? "rounded-[12px] pb-2.5 pt-[9px]" : "rounded-[16px] px-2 pb-[13px] pt-3",
              best
                ? "bg-[linear-gradient(160deg,color-mix(in_oklab,var(--accent)_12%,var(--card)),var(--card))] shadow-[inset_0_0_0_1px_color-mix(in_oklab,var(--accent)_40%,transparent),0_16px_32px_-14px_rgba(232,45,174,.55)]"
                : "bg-[color-mix(in_oklab,color-mix(in_oklab,var(--foreground)_5%,transparent)_70%,var(--card))] shadow-[inset_0_0_0_1px_color-mix(in_oklab,var(--foreground)_8%,transparent)]",
            )}
            style={{ animationDelay: `${(0.4 + i * 0.15).toFixed(2)}s` }}
          >
            {mobile ? (
              <>
                <div className="whitespace-nowrap text-[10.5px] text-muted-foreground">{t.short}</div>
                <div className="mt-1.5 flex items-end justify-center gap-0.5">
                  <span className="pb-[3px] text-[9.5px] font-bold leading-none text-muted-foreground">R$</span>
                  <span className={cn("font-display font-bold leading-none tabular-nums", best ? cn("text-[22px]", GT) : "text-[19px]")}>{t.value}</span>
                </div>
              </>
            ) : (
              <>
                <div className="whitespace-nowrap text-[12px] text-muted-foreground">{t.label} imóveis</div>
                <div className={cn("mt-[5px] font-display font-bold leading-none tabular-nums", best ? cn("text-[28px]", GT) : "text-[24px]")}>R$ {t.value}</div>
                <div className="mt-[3px] text-[11px] text-muted-foreground">por imóvel ativo</div>
              </>
            )}
            {best ? (
              <span aria-hidden className="tl-sweep pointer-events-none absolute inset-0 bg-[linear-gradient(100deg,transparent_35%,rgba(255,255,255,.35)_50%,transparent_65%)]" />
            ) : null}
          </div>
        );
      })}
    </div>
  );
}

function useIsMobile() {
  const [m, setM] = React.useState(() => (typeof window !== "undefined" ? window.matchMedia("(max-width: 767px)").matches : false));
  React.useEffect(() => {
    const mq = window.matchMedia("(max-width: 767px)");
    const on = () => setM(mq.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  return m;
}

/** 4.1 Tabela de Preços. */
function TabelaPrecos({ onCadastrar, onBack }: { onCadastrar: () => void; onBack: () => void }) {
  const mobile = useIsMobile();
  const tiers = vitrine();
  return (
    <>
      <InfoTitle title="Tabela de Preços" info="Você pagará mensalmente por imóvel ativo. Quanto mais imóveis, menor o valor de cada um." raw />
      <div className="relative pt-1">
        <PriceCurve mobile={mobile} />
        <PriceCards mobile={mobile} />
        <p className="sr-only">
          {tiers.map((t) => `${t.label} imóveis: R$ ${t.value} por imóvel ativo`).join("; ")}
        </p>
      </div>
      <div aria-hidden className="hidden h-px bg-foreground/[0.12] md:block" />
      <p className="text-left text-[13px] leading-[1.45]">
        A cobrança em seu cartão de crédito iniciará apenas quando o primeiro anúncio for ativado.
      </p>
      <div>
        <WithBack onBack={onBack}>
          <PrimaryButton icon={Lock} onClick={onCadastrar}>
            Cadastrar cartão
          </PrimaryButton>
        </WithBack>
        <p className="mt-3.5 flex items-center justify-center gap-2 text-[13px] font-semibold text-[var(--guarantee)]">
          <ShieldCheck className="size-[17px] shrink-0" />
          Garantia de reembolso em até 7 dias!
        </p>
        <p className="mt-3 text-center text-[11px] text-muted-foreground">
          Ao cadastrar o cartão, você concorda com os{" "}
          <Link to="/termos" target="_blank" rel="noopener noreferrer" className="underline">
            Termos de Uso
          </Link>{" "}
          e autoriza a cobrança recorrente, a partir da 1ª ativação, conforme a{" "}
          <Link to="/privacidade" target="_blank" rel="noopener noreferrer" className="underline">
            Política de Privacidade
          </Link>
          .
        </p>
      </div>
    </>
  );
}

let stripePromise: Promise<Stripe | null> | null = null;
function getStripe(): Promise<Stripe | null> {
  const key = STRIPE_PUBLISHABLE_KEY;
  if (!key) return Promise.resolve(null);
  stripePromise ??= import("@stripe/stripe-js").then((m) => m.loadStripe(key));
  return stripePromise;
}

/** Campo do cartão no padrão da etapa 1: 50 px, curva 14, ícone e máscara dentro, sem título acima. */
function CardField({ icon: Icon, error, filled, name, children }: { icon: React.ComponentType<{ className?: string }>; error?: boolean; filled?: boolean; name: string; children: React.ReactNode }) {
  return (
    <div
      className={cn(
        "relative flex h-[50px] min-w-0 items-center gap-2.5 rounded-[14px] border bg-card px-3.5 text-[14px] transition-colors",
        error ? "border-destructive" : "border-foreground/[0.12] focus-within:border-foreground/40",
      )}
    >
      <Icon className="size-[17px] shrink-0 text-[var(--faint)]" />
      <div className="min-w-0 flex-1">{children}</div>
      {/* Regra global: campo preenchido mostra o "i" com o nome do campo. */}
      {filled ? (
        <InfoTip
          label={`Nome do campo: ${name}`}
          side="top"
          align="end"
          className="ml-0 size-[17px] text-foreground/[0.28]"
          iconClassName="size-[17px]"
          contentClassName="w-auto whitespace-nowrap px-3 py-[7px] text-[12.5px] font-semibold"
        >
          {name}
        </InfoTip>
      ) : null}
    </div>
  );
}

function useMountField(el: { mount: (n: HTMLElement) => void; unmount: () => void } | undefined, node: HTMLElement | null) {
  React.useEffect(() => {
    if (!el || !node) return;
    el.mount(node);
    return () => {
      try {
        el.unmount();
      } catch {
        /* silent — Stripe element already unmounted */
      }
    };
  }, [el, node]);
}

/** Recusa do provedor em frase simples (regra do titular: nada de mensagem crua). */
function friendlyCardError(code?: string, decline?: string): string {
  if (code === "incorrect_number" || code === "invalid_number") return "O número do cartão está incorreto. Confira e tente de novo.";
  if (code === "invalid_expiry_month" || code === "invalid_expiry_year" || code === "expired_card") return "A validade do cartão está incorreta ou vencida.";
  if (code === "incorrect_cvc" || code === "invalid_cvc") return "O código de segurança (CVC) está incorreto.";
  if (code === "incomplete_number" || code === "incomplete_expiry" || code === "incomplete_cvc") return "Preencha todos os dados do cartão.";
  if (decline === "insufficient_funds") return "Cartão recusado por falta de limite. Tente outro cartão.";
  return "Seu cartão foi recusado. Tente outro cartão.";
}

/** 4.2 a 4.4: formulário, validação e recusa dentro do cartão do passo a passo. */
function FormularioCartao({ onBack, onDone }: { onBack: () => void; onDone: () => void }) {
  const intentFn = useServerFn(createCardSetupIntent);
  const finishFn = useServerFn(finishCardSetup);
  const qc = useQueryClient();
  const [numberNode, setNumberNode] = React.useState<HTMLDivElement | null>(null);
  const [expiryNode, setExpiryNode] = React.useState<HTMLDivElement | null>(null);
  const [cvcNode, setCvcNode] = React.useState<HTMLDivElement | null>(null);
  const [session, setSession] = React.useState<{
    stripe: Stripe;
    clientSecret: string;
    setupIntentId: string;
    number: StripeCardNumberElement;
    expiry: StripeCardExpiryElement;
    cvc: StripeCardCvcElement;
  } | null>(null);
  const [name, setName] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [numberError, setNumberError] = React.useState(false);
  const [filled, setFilled] = React.useState({ number: false, expiry: false, cvc: false });
  const [busy, setBusy] = React.useState(false);

  React.useEffect(() => {
    let alive = true;
    let created: { destroy: () => void }[] = [];
    (async () => {
      try {
        const [stripe, intent] = await Promise.all([getStripe(), intentFn({ data: {} })]);
        if (!alive) return;
        if (!stripe) throw new Error("O cadastro do cartão está indisponível agora. Tente de novo em instantes.");
        const cs = getComputedStyle(document.body);
        const style = {
          base: { fontSize: "14px", fontWeight: "500", fontFamily: cs.fontFamily, color: cs.color, "::placeholder": { color: "#8a8a93" } },
          invalid: { color: "#e5484d" },
        };
        const elements = stripe.elements({ locale: "pt-BR" });
        const number = elements.create("cardNumber", { style, showIcon: false, placeholder: "0000 0000 0000 0000" });
        const expiry = elements.create("cardExpiry", { style, placeholder: "MM/AA" });
        const cvc = elements.create("cardCvc", { style, placeholder: "CVC (000)" });
        number.on("change", (e) => {
          setNumberError(!!e.error);
          setFilled((f) => ({ ...f, number: !e.empty }));
        });
        expiry.on("change", (e) => setFilled((f) => ({ ...f, expiry: !e.empty })));
        cvc.on("change", (e) => setFilled((f) => ({ ...f, cvc: !e.empty })));
        created = [number, expiry, cvc];
        setSession({ stripe, clientSecret: intent.clientSecret, setupIntentId: intent.setupIntentId, number, expiry, cvc });
      } catch (e) {
        if (alive) setError(friendlyErrorMessage(e, "Não foi possível abrir o cadastro do cartão. Tente de novo em instantes."));
      }
    })();
    return () => {
      alive = false;
      for (const el of created) {
        try {
          el.destroy();
        } catch {
          /* silent — Stripe element already destroyed */
        }
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useMountField(session?.number, numberNode);
  useMountField(session?.expiry, expiryNode);
  useMountField(session?.cvc, cvcNode);

  async function save() {
    if (!session || busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await session.stripe.confirmCardSetup(session.clientSecret, {
        payment_method: { card: session.number, billing_details: { name: name.trim() || undefined } },
      });
      if (res.error) {
        setError(friendlyCardError(res.error.code, res.error.decline_code));
        if (res.error.code?.includes("number") || res.error.type === "card_error") setNumberError(true);
        return;
      }
      await finishFn({ data: { setupIntentId: session.setupIntentId } });
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["onboarding-state"] }),
        qc.invalidateQueries({ queryKey: ["account-payment-method"] }),
      ]);
      onDone();
    } catch (e) {
      setError(friendlyErrorMessage(e, "Seu cartão foi recusado. Tente outro cartão."));
    } finally {
      setBusy(false);
    }
  }

  const elementBox = "[&>*]:w-full";
  return (
    <>
      <InfoTitle
        title="Cartão de Crédito"
        info="Cadastre o cartão que será usado na cobrança. Os dados são criptografados e a cobrança só começa quando você ativa o primeiro imóvel."
        raw
      />
      <div className="grid grid-cols-[minmax(0,1fr)] gap-3">
        <CardField icon={CreditCard} error={numberError} filled={filled.number} name="Número do cartão">
          <div ref={setNumberNode} className={elementBox} aria-label="Número do cartão" />
        </CardField>
        <div className="grid grid-cols-2 gap-3">
          <CardField icon={Calendar} filled={filled.expiry} name="Validade">
            <div ref={setExpiryNode} className={elementBox} aria-label="Validade" />
          </CardField>
          <CardField icon={Lock} filled={filled.cvc} name="Código de segurança">
            <div ref={setCvcNode} className={elementBox} aria-label="Código de segurança" />
          </CardField>
        </div>
        <CardField icon={User} filled={!!name} name="Nome impresso no cartão">
          <label className="block">
            <span className="sr-only">Nome impresso no cartão</span>
            <input
              value={name}
              onChange={(e) => setName(e.target.value.toUpperCase().replace(/[^A-ZÀ-Ý\s'.-]/g, ""))}
              placeholder="NOME IMPRESSO NO CARTÃO"
              autoComplete="cc-name"
              className="w-full min-w-0 bg-transparent text-[14px] font-medium uppercase outline-none placeholder:text-muted-foreground placeholder:opacity-80"
            />
          </label>
        </CardField>
      </div>
      {error ? (
        <p role="alert" className="-mt-1.5 text-[13px] font-medium leading-[1.45] text-destructive">
          {error}
        </p>
      ) : null}
      <WithBack onBack={onBack} backDisabled={busy}>
        <PrimaryButton onClick={save} loading={busy} disabled={!session}>
          {busy ? "Validando seu cartão…" : error ? "Tentar de novo" : "Salvar cartão"}
        </PrimaryButton>
      </WithBack>
      <SupportNote icon={Lock} iconClassName="text-success">
        Os dados do cartão são criptografados e não são salvos no sistema do ConciergeIA!
      </SupportNote>
    </>
  );
}

const BRAND: Record<string, string> = {
  visa: "Visa",
  mastercard: "Mastercard",
  amex: "American Express",
  elo: "Elo",
  hipercard: "Hipercard",
  diners: "Diners",
  discover: "Discover",
  jcb: "JCB",
};

/** 5.1 Cartão de Crédito Validado. */
export function CartaoOk({ onContinue }: { onContinue: () => void }) {
  const pmFn = useServerFn(getAccountPaymentMethod);
  const pm = useQuery({ queryKey: ["account-payment-method"], queryFn: () => pmFn({ data: {} }) });
  const card = pm.data?.paymentMethod;
  const brand = card?.brand ? (BRAND[card.brand] ?? card.brand.charAt(0).toUpperCase() + card.brand.slice(1)) : "Cartão";
  const exp = card?.expiryMonth && card?.expiryYear ? `${String(card.expiryMonth).padStart(2, "0")}/${String(card.expiryYear).slice(-2)}` : null;
  return (
    <>
      <div className="grid justify-items-center gap-3 pb-1 pt-2 text-center md:pt-4">
        <StatusBadge kind="ok" icon={Check} />
        <InfoTitle title="Cartão de Crédito Validado" short="Cartão Validado" info="Nenhuma cobrança foi feita. A cobrança em seu cartão de crédito iniciará apenas quando o primeiro anúncio for ativado." raw />
        {card?.last4 ? (
          <div className="flex items-center gap-2.5 rounded-[12px] bg-foreground/[0.05] px-3.5 py-2.5 text-[13px] font-semibold">
            <CreditCard className="size-4 shrink-0" />
            <span className="tabular-nums">
              {brand} •••• {card.last4}
              {exp ? ` · validade ${exp}` : ""}
            </span>
          </div>
        ) : null}
      </div>
      <PrimaryButton onClick={onContinue}>Continuar</PrimaryButton>
    </>
  );
}

export function StepPagamento({ onValidated, onBack }: { onValidated: () => void; onBack: () => void }) {
  const [view, setView] = React.useState<"precos" | "cartao">("precos");
  if (view === "cartao") return <FormularioCartao onBack={() => setView("precos")} onDone={onValidated} />;
  return <TabelaPrecos onCadastrar={() => setView("cartao")} onBack={onBack} />;
}
