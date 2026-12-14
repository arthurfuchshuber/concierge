import * as React from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ChevronLeft, Loader2 } from "lucide-react";
import { OnboardingShell } from "@/components/onboarding/OnboardingShell";
import { StepPage, type StepIndex } from "@/components/onboarding/ui";
import { StepSeusDados } from "@/components/onboarding/StepSeusDados";
import { CartaoOk, StepPagamento } from "@/components/onboarding/StepPagamento";
import { StepAirbnb } from "@/components/onboarding/StepAirbnb";
import { StepImportar } from "@/components/onboarding/StepImportar";
import { StepConfigurar } from "@/components/onboarding/StepConfigurar";
import { getOnboardingState, type OnboardingState } from "@/lib/onboarding.functions";

/**
 * PASSO A PASSO DO NOVO ASSINANTE (board da jornada, 3.1 → 9.2; titular, 13/12/2026).
 *
 * Enquanto a conta não tem anúncio ativo (sem assinatura) o painel não existe: só este cartão, sem menu, com o
 * botão da conta (2.4) e o botão de ajuda. O passo sai do estado real da conta (`getOnboardingState`), então o
 * sistema sempre reabre onde o cliente parou, em qualquer aparelho. Dentro de um passo, o componente segura a
 * tela até a pessoa tocar em "Continuar" (ex.: 8.4 "Anúncios Importados!" não pula sozinho para a etapa 5).
 */

type Stage = "dados" | "pagamento" | "cartaoOk" | "airbnb" | "importar" | "configurar";

const BAR: Record<Stage, StepIndex> = { dados: 0, pagamento: 1, cartaoOk: 2, airbnb: 2, importar: 3, configurar: 4 };

function ackKey(email: string) {
  return `onb-cartao-ok:${email.toLowerCase()}`;
}

function stageOf(s: OnboardingState, email: string): Stage {
  if (!s.personalDone || !s.companyDone) return "dados";
  if (!s.cardOk) return "pagamento";
  let ack = false;
  try {
    ack = localStorage.getItem(ackKey(email)) === "1";
  } catch {
    /* silent — browser storage may be restricted */
  }
  if (!ack && s.airbnbAccounts.length === 0 && s.imported === 0) return "cartaoOk";
  if (s.imported === 0 && (s.airbnbAccounts.length === 0 || !s.modeChosen)) return "airbnb";
  if (s.imported === 0 || (s.mode === "full" && s.pendingFull > 0)) return "importar";
  return "configurar";
}

export function OnboardingJourney({ email, onSignOut, page }: { email: string; onSignOut: () => void; page?: React.ReactNode }) {
  const stateFn = useServerFn(getOnboardingState);
  const q = useQuery({ queryKey: ["onboarding-state"], queryFn: () => stateFn(), staleTime: 0 });
  const [stage, setStage] = React.useState<Stage | null>(null);
  // Voltar da 8.1 reabre a 7.5 (modo de operação) dentro da etapa do Airbnb.
  const [airbnbStart, setAirbnbStart] = React.useState<"modo" | null>(null);

  // Retorno da autorização do Airbnb (?airbnb=conectado|falhou): avisa a aba do passo a passo e limpa o endereço.
  // Esta aba segue a jornada pelo estado do servidor (com a conta já conectada, abre direto na 7.4).
  React.useEffect(() => {
    const url = new URL(window.location.href);
    const status = url.searchParams.get("airbnb");
    if (!status) return;
    try {
      localStorage.setItem("airbnb-oauth-return", JSON.stringify({ status, at: Date.now() }));
    } catch {
      /* silent — browser storage may be restricted */
    }
    url.searchParams.delete("airbnb");
    window.history.replaceState(null, "", url.pathname + url.search + url.hash);
  }, []);

  React.useEffect(() => {
    if (q.data && stage === null) setStage(stageOf(q.data, email));
  }, [q.data, stage, email]);

  const advance = React.useCallback(async () => {
    const r = await q.refetch();
    if (r.data) setStage(stageOf(r.data, email));
  }, [q, email]);

  const current = stage ?? "dados";
  const bar = BAR[current];

  // Páginas liberadas antes da 1ª ativação (ex.: Prestadores, pelo "Vincular" da 9.1): dentro da mesma moldura.
  if (page) {
    return (
      <OnboardingShell email={email} step={bar} onSignOut={onSignOut}>
        <div className="mx-auto w-full max-w-7xl px-4 pt-4 md:px-8">
          <Link to="/admin" className="inline-flex items-center gap-1 text-[13px] font-bold text-accent">
            <ChevronLeft className="size-4" />
            Voltar ao passo a passo
          </Link>
        </div>
        {page}
      </OnboardingShell>
    );
  }

  return (
    <OnboardingShell email={email} step={bar} onSignOut={onSignOut}>
      {!q.data || stage === null ? (
        <div className="flex items-center justify-center gap-2 py-24 text-[13px] text-muted-foreground">
          <Loader2 className="size-4 animate-spin" /> Carregando…
        </div>
      ) : (
        <StepPage current={bar}>
          {current === "dados" ? (
            <StepSeusDados email={email} onDone={advance} />
          ) : current === "pagamento" ? (
            <StepPagamento onValidated={advance} onBack={() => setStage("dados")} />
          ) : current === "cartaoOk" ? (
            <CartaoOk
              onContinue={() => {
                try {
                  localStorage.setItem(ackKey(email), "1");
                } catch {
                  /* silent — browser storage may be restricted */
                }
                setStage("airbnb");
              }}
            />
          ) : current === "airbnb" ? (
            <StepAirbnb
              key={airbnbStart ?? "inicio"}
              state={q.data}
              start={airbnbStart}
              onModeChosen={() => {
                setAirbnbStart(null);
                void advance();
              }}
              onBack={() => setStage("cartaoOk")}
            />
          ) : current === "importar" ? (
            <StepImportar
              state={q.data}
              onDone={advance}
              onBack={() => {
                setAirbnbStart("modo");
                setStage("airbnb");
              }}
            />
          ) : (
            <StepConfigurar onActivated={advance} />
          )}
        </StepPage>
      )}
    </OnboardingShell>
  );
}
