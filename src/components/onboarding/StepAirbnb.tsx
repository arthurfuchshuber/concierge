import * as React from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Check, ExternalLink, Home, Link2, Loader2, Plus, Power, UserRound } from "lucide-react";
import { toast } from "sonner";
import { InfoTitle } from "@/components/ds/InfoTitle";
import { SelectField } from "@/components/onboarding/fields";
import { AccountLine, ButtonPair, PrimaryButton, SecondaryButton, StatusBadge, WithBack } from "@/components/onboarding/ui";
import { detectAirbnbConnection, startAirbnbConnect } from "@/lib/airbnb-account.functions";
import { chooseOnboardingMode, type OnboardingState } from "@/lib/onboarding.functions";
import { friendlyErrorMessage } from "@/lib/friendly-error";
import { cn } from "@/lib/utils";

/**
 * Etapa 3 do passo a passo (board 7.1 a 7.5): conectar uma ou mais contas do Airbnb e escolher, uma vez só (1ª
 * conta), como o ConciergeIA vai trabalhar. Tudo dentro do cartão do passo a passo; a autorização acontece numa aba
 * do Airbnb e esta aba avança sozinha (consulta a cada 4 s por até 10 min, e na hora em que a pessoa volta).
 */

type View = "inicio" | "autorizando" | "falha" | "conectada" | "modo";

const MODOS = [
  {
    id: "light" as const,
    name: "Modo Leve",
    text: "Você gerencia o calendário e preços direto pelas plataformas. O ConciergeIA não gerencia calendário, mas recebe reservas e mensagens.",
  },
  {
    id: "full" as const,
    name: "Modo Full",
    text: "O ConciergeIA assume o controle total do seu calendário, enquanto sua ferramenta de precificação gerencia os preços diretamente.",
  },
];

function AvisoFull() {
  return (
    <span className="mt-2 block font-bold text-[color-mix(in_oklab,var(--accent)_85%,var(--foreground))]">
      Só é possível se você possui uma ferramenta de precificação (PriceLabs, Beyond).
    </span>
  );
}

function anuncios(n: number | null) {
  if (n == null) return "Anúncios sendo lidos";
  return `${n} ${n === 1 ? "anúncio encontrado" : "anúncios encontrados"}`;
}

export function StepAirbnb({
  state,
  onModeChosen,
  onBack,
  start = null,
}: {
  state: OnboardingState;
  onModeChosen: () => void;
  /** Voltar da 7.1: volta ao "Cartão de Crédito OK" (5.1). */
  onBack: () => void;
  /** "modo": abre direto na 7.5 (Voltar da 8.1). */
  start?: "modo" | null;
}) {
  const startFn = useServerFn(startAirbnbConnect);
  const detectFn = useServerFn(detectAirbnbConnection);
  const modeFn = useServerFn(chooseOnboardingMode);
  const qc = useQueryClient();
  const accounts = state.airbnbAccounts;
  const [view, setView] = React.useState<View>(start === "modo" && accounts.length ? "modo" : accounts.length ? "conectada" : "inicio");
  // Voltar da 7.4b mostra a 7.4 da conta mais recente.
  const [single, setSingle] = React.useState(false);
  const [busy, setBusy] = React.useState<"open" | "copy" | "mode" | null>(null);
  const [baseline, setBaseline] = React.useState<string[]>([]);
  const [url, setUrl] = React.useState<string | null>(null);
  const [newId, setNewId] = React.useState<string | null>(null);
  const [mode, setMode] = React.useState<"light" | "full">(state.mode);

  async function begin(copyOnly: boolean) {
    setBusy(copyOnly ? "copy" : "open");
    try {
      localStorage.removeItem("airbnb-oauth-return");
    } catch {
      /* silent — browser storage may be restricted */
    }
    try {
      const r = await startFn({ data: { accountOwnerId: null, reauthChannelId: null } });
      setBaseline(r.baseline);
      setUrl(r.url);
      if (copyOnly) {
        try {
          await navigator.clipboard.writeText(r.url);
          toast.success("Link copiado. Abra numa janela anônima ou envie a quem tem a senha do Airbnb.");
        } catch {
          toast.error("Não foi possível copiar. Use “Continuar com o Airbnb”.");
        }
      } else {
        window.open(r.url, "_blank", "noopener,noreferrer");
      }
      setView("autorizando");
    } catch (e) {
      toast.error(friendlyErrorMessage(e, "Não foi possível abrir a conexão com o Airbnb. Tente de novo."));
    } finally {
      setBusy(null);
    }
  }

  async function copyAgain() {
    if (!url) return begin(true);
    try {
      await navigator.clipboard.writeText(url);
      toast.success("Link copiado. Abra numa janela anônima ou envie a quem tem a senha do Airbnb.");
    } catch {
      toast.error("Não foi possível copiar. Use “Abrir o Airbnb de novo”.");
    }
  }

  // 7.2: espera a autorização (a cada 4 s por até 10 min; na volta à aba confere na hora).
  React.useEffect(() => {
    if (view !== "autorizando") return;
    const startedAt = Date.now();
    let returnedAt = 0;
    let stopped = false;
    const onStorage = (e: StorageEvent) => {
      if (e.key === "airbnb-oauth-return" && e.newValue) returnedAt = Date.now();
    };
    const tick = async () => {
      if (stopped) return;
      if (Date.now() - startedAt > 10 * 60_000) {
        stopped = true;
        setView("falha");
        return;
      }
      try {
        const r = await detectFn({ data: { accountOwnerId: null, baseline } });
        if (stopped) return;
        if (!r.found) {
          if (returnedAt && Date.now() - returnedAt > 10_000) {
            stopped = true;
            setView("falha");
          }
          return;
        }
        stopped = true;
        setNewId(r.found.channelId);
        setSingle(false);
        await qc.invalidateQueries({ queryKey: ["onboarding-state"] });
        setView("conectada");
      } catch {
        /* silent — status check retried on next poll cycle */
      }
    };
    const id = window.setInterval(tick, 4000);
    const onFocus = () => {
      if (document.visibilityState === "hidden") return;
      void tick();
    };
    window.addEventListener("storage", onStorage);
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onFocus);
    return () => {
      stopped = true;
      window.clearInterval(id);
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onFocus);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, baseline]);

  async function saveMode() {
    setBusy("mode");
    try {
      await modeFn({ data: { mode } });
      await qc.invalidateQueries({ queryKey: ["onboarding-state"] });
      onModeChosen();
    } catch (e) {
      toast.error(friendlyErrorMessage(e, "Não foi possível salvar. Tente de novo."));
    } finally {
      setBusy(null);
    }
  }

  function continuar() {
    if (state.modeChosen) onModeChosen();
    else setView("modo");
  }

  if (view === "autorizando") {
    return (
      <>
        <div className="grid justify-items-center gap-3 pb-1 pt-2 text-center md:pt-4">
          <StatusBadge kind="neutral" icon={Loader2} spin />
          <InfoTitle
            title="Aguardando Autorização no Airbnb"
            short="Aguardando Autorização"
            info="Entre na sua conta e toque em “Autorizar”. Depois, volte para esta aba: ela avançará sozinha."
            raw
          />
        </div>
        <div className="grid gap-2.5 md:grid-cols-2">
          <SecondaryButton icon={ExternalLink} onClick={() => (url ? window.open(url, "_blank", "noopener,noreferrer") : void begin(false))}>
            Abrir o Airbnb de novo
          </SecondaryButton>
          <SecondaryButton icon={Link2} onClick={copyAgain}>
            Copiar link de conexão
          </SecondaryButton>
        </div>
      </>
    );
  }

  if (view === "falha") {
    return (
      <>
        <div className="grid justify-items-center gap-3 pb-1 pt-2 text-center md:pt-4">
          <StatusBadge kind="falta" icon={AlertTriangle} />
          <InfoTitle
            title="Autorização não Concluída"
            info={
              <>
                Não recebemos a autorização do Airbnb. <b>Nenhum anúncio foi importado.</b>
              </>
            }
            raw
          />
        </div>
        <ButtonPair
          primary={
            <PrimaryButton onClick={() => begin(false)} loading={busy === "open"}>
              Tentar de novo
            </PrimaryButton>
          }
          secondary={
            <SecondaryButton icon={Link2} onClick={() => begin(true)} loading={busy === "copy"}>
              Copiar link de conexão
            </SecondaryButton>
          }
        />
      </>
    );
  }

  if (view === "modo") {
    const sel = MODOS.find((m) => m.id === mode) ?? MODOS[0];
    const first = accounts[0];
    return (
      <>
        <div className="grid gap-1.5">
          <InfoTitle
            title="Funcionamento do ConciergeIA"
            short="Funcionamento"
            info="Vale para a conta inteira, nunca para só alguns imóveis. Você pode mudar depois em Integrações."
            raw
          />
          {first ? <AccountLine icon={UserRound} text={first.title} /> : null}
        </div>
        {/* Celular: escolha única sempre em lista suspensa. */}
        <div className="grid gap-2.5 md:hidden">
          <SelectField
            icon={Power}
            name="Modo de operação"
            value={mode}
            onChange={(v) => setMode(v as "light" | "full")}
            options={MODOS.map((m) => ({ value: m.id, label: m.name }))}
          />
          <p className="rounded-[14px] bg-foreground/[0.05] px-3.5 py-3 text-[12.5px] leading-[1.5] text-muted-foreground">
            {sel.text}
            {sel.id === "full" ? <AvisoFull /> : null}
          </p>
        </div>
        <div role="radiogroup" aria-label="Modo de operação" className="hidden grid-cols-2 gap-2.5 md:grid">
          {MODOS.map((m) => {
            const on = m.id === mode;
            return (
              <button
                key={m.id}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => setMode(m.id)}
                className={cn(
                  "grid grid-cols-[18px_minmax(0,1fr)] content-start items-center gap-x-3 gap-y-1 rounded-[14px] p-4 text-left",
                  on
                    ? "bg-[color-mix(in_oklab,var(--accent)_8%,var(--card))] shadow-[inset_0_0_0_1.5px_color-mix(in_oklab,var(--accent)_55%,transparent)]"
                    : "bg-card shadow-[inset_0_0_0_1px_color-mix(in_oklab,var(--foreground)_8%,transparent)]",
                )}
              >
                {on ? (
                  <span className="grid size-[18px] place-items-center rounded-full bg-[linear-gradient(135deg,#7c1ad8_0%,#e82dae_100%)]">
                    <span className="size-1.5 rounded-full bg-white" />
                  </span>
                ) : (
                  <span className="size-[18px] rounded-full shadow-[inset_0_0_0_1.5px_color-mix(in_oklab,var(--foreground)_25%,transparent)]" />
                )}
                <b className="text-[14px] font-extrabold leading-[18px]">{m.name}</b>
                <span />
                <small className="text-[12px] leading-[1.5] text-muted-foreground">
                  {m.text}
                  {m.id === "full" ? <AvisoFull /> : null}
                </small>
              </button>
            );
          })}
        </div>
        <WithBack onBack={() => setView("conectada")} backDisabled={busy === "mode"}>
          <PrimaryButton onClick={saveMode} loading={busy === "mode"}>
            Continuar
          </PrimaryButton>
        </WithBack>
      </>
    );
  }

  if (view === "conectada" && accounts.length > 0) {
    const pair = (
      <ButtonPair
        primary={<PrimaryButton onClick={continuar}>Continuar</PrimaryButton>}
        secondary={
          <SecondaryButton icon={Plus} onClick={() => begin(false)} loading={busy === "open"}>
            Conectar outra conta
          </SecondaryButton>
        }
      />
    );
    const several = accounts.length > 1 && !single;
    const one = (single ? (accounts.find((a) => a.channelId === newId) ?? accounts[accounts.length - 1]) : null) ?? accounts[0];
    return (
      <>
        <div className="grid justify-items-center gap-3 pb-1 pt-2 text-center md:pt-4">
          <StatusBadge kind="ok" icon={Check} />
          {several ? (
            <>
              <InfoTitle
                title="Contas Conectadas"
                info="Você pode conectar quantas contas do Airbnb precisar agora. Os anúncios de todas elas são importados juntos, na próxima etapa."
                raw
              />
              <div className="grid w-full gap-2">
                {accounts.map((a) => (
                  <div key={a.channelId} className="flex items-center gap-3 rounded-[12px] bg-foreground/[0.05] px-3.5 py-[11px] text-left">
                    <span className="grid size-8 shrink-0 place-items-center rounded-full bg-success/15 text-success">
                      <Check className="size-[15px]" strokeWidth={2.6} />
                    </span>
                    <span className="flex min-w-0 flex-1 flex-col text-[13px] font-semibold leading-[1.35]">
                      <span className="truncate">{a.title}</span>
                      <span className="font-medium opacity-75">{anuncios(a.listings)}</span>
                    </span>
                    {a.channelId === newId ? (
                      <span className="ml-auto shrink-0 rounded-full bg-[color-mix(in_oklab,var(--accent)_12%,var(--card))] px-[9px] py-0.5 text-[11px] font-bold text-accent">
                        Nova
                      </span>
                    ) : null}
                  </div>
                ))}
              </div>
            </>
          ) : (
            <>
              <InfoTitle title="Conta do Airbnb Conectada!" short="Airbnb Conectado!" info="Agora escolha como o ConciergeIA vai trabalhar." raw />
              <div className="flex max-w-full items-center gap-2.5 rounded-[12px] bg-foreground/[0.05] px-3.5 py-2.5 text-[13px] font-semibold">
                <Home className="size-4 shrink-0" />
                <span className="hidden min-w-0 truncate md:inline">
                  {one.title} · {anuncios(one.listings)}
                </span>
                <span className="flex min-w-0 flex-col text-left leading-[1.35] md:hidden">
                  <span className="truncate">{one.title}</span>
                  <span className="font-medium opacity-80">{anuncios(one.listings)}</span>
                </span>
              </div>
            </>
          )}
        </div>
        {several ? (
          <WithBack onBack={() => setSingle(true)}>{pair}</WithBack>
        ) : (
          pair
        )}
      </>
    );
  }

  // 7.1
  return (
    <>
      <InfoTitle
        title="Contas do Airbnb"
        info="Você acessa o Airbnb normalmente e autoriza a conexão com o nosso sistema."
        raw
      />
      <div className="grid gap-2 rounded-[14px] bg-foreground/[0.05] px-4 py-3.5">
        {["Anúncios, fotos e regras da casa", "Endereço, horários e capacidade", "Calendário e reservas sempre atualizados"].map((t) => (
          <div key={t} className="flex items-center gap-2.5 text-[13px]">
            <Check className="size-3.5 shrink-0 text-success" strokeWidth={2.4} aria-hidden />
            {t}
          </div>
        ))}
      </div>
      <WithBack onBack={onBack}>
        <ButtonPair
          primary={
            <PrimaryButton icon={ExternalLink} onClick={() => begin(false)} loading={busy === "open"}>
              Continuar com o Airbnb
            </PrimaryButton>
          }
          secondary={
            <SecondaryButton icon={Link2} onClick={() => begin(true)} loading={busy === "copy"}>
              Copiar link de conexão
            </SecondaryButton>
          }
        />
      </WithBack>
    </>
  );
}
