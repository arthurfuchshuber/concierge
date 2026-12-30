import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { BellRing, Info, Landmark, Loader2, Plug, Plus, RefreshCw, Send } from "lucide-react";
import { toast } from "sonner";
import { CopyValue } from "@/components/ds/CopyValue";
import { SearchSelect } from "@/components/onboarding/fields";
import { ActionSquare, DisconnectMenu, IntegrationShell, PrimaryAction, SoftToggles } from "@/components/admin-pages/integration-window";
import { BANK_CONNECTIONS_KEY, SummaryCard } from "@/components/admin-pages/BancosPanel";
import { BTG_MOVEMENTS_KEY, BtgChargeDialog, BtgMovementList, BtgTransferDialog } from "@/components/admin-pages/BtgActions";
import { activateBtgWebhook, disconnectBtg, getMyBtgConfig, startBtgConnection, syncBtgBankData } from "@/lib/btg.functions";
import { plural, syncedLabel } from "@/lib/bank-account-label";
import { friendlyErrorMessage } from "@/lib/friendly-error";
import { formatTaxId } from "@/lib/masks";
import { useConfirmDialog } from "@/hooks/useConfirmDialog";
import { useRestorableState } from "@/lib/window-restore";

export const BTG_CONFIG_KEY = ["btg-config"] as const;
type BtgView = "conta" | "cobrancas" | "pagamentos";
type Environment = "sandbox" | "production";
const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

/** Situação da conexão. Só existe na própria conta: ninguém vê ou usa o banco de outra pessoa. */
export function useBtgConfig(enabled: boolean) {
  const configFn = useServerFn(getMyBtgConfig);
  return useQuery({ queryKey: BTG_CONFIG_KEY, queryFn: () => configFn(), enabled, retry: false, staleTime: 60_000 });
}

/** Janela "BTG Pactual Empresas" (Fase 60): conexão oficial, saldo, cobranças e pagamentos. */
export function BtgPanel({ inWindow = false, readOnly = false, ownerId = null }: { inWindow?: boolean; readOnly?: boolean; ownerId?: string | null }) {
  const qc = useQueryClient();
  const canAct = !readOnly && !ownerId;
  const config = useBtgConfig(canAct);
  const startFn = useServerFn(startBtgConnection);
  const syncFn = useServerFn(syncBtgBankData);
  const alertsFn = useServerFn(activateBtgWebhook);
  const disconnectFn = useServerFn(disconnectBtg);
  const [ask, confirmDialog] = useConfirmDialog();
  const [view, setView] = useRestorableState<BtgView>("BtgPanel:BtgPanel:view", "conta", { perInstance: true });
  const [picked, setPicked] = useState<Environment | null>(null);
  const [dialog, setDialog] = useState<"charge" | "transfer" | null>(null);
  const [manual, setManual] = useState<{ url: string; token: string } | null>(null);
  const c = config.data;
  const environment = picked ?? (c?.connected ? c.environment : c && !c.available.production && c.available.sandbox ? "sandbox" : "production");
  const ready = !!c?.connected && !c.needsReconnect;
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: BTG_CONFIG_KEY });
    void qc.invalidateQueries({ queryKey: BANK_CONNECTIONS_KEY });
    void qc.invalidateQueries({ queryKey: BTG_MOVEMENTS_KEY });
  };
  const fail = (fallback: string) => (e: unknown) => void toast.error(friendlyErrorMessage(e, fallback));
  const connect = useMutation({
    mutationFn: () => startFn({ data: { environment } }),
    onSuccess: ({ url }) => window.location.assign(url),
    onError: fail("Não foi possível abrir o BTG Pactual. Tente novamente."),
  });
  const sync = useMutation({
    mutationFn: () => syncFn({ data: {} }),
    onSuccess: () => toast.success("Saldo e extrato atualizados."),
    onError: fail("Não foi possível atualizar agora. Tente novamente."),
    onSettled: refresh,
  });
  const alerts = useMutation({
    mutationFn: () => alertsFn(),
    onSuccess: (r) => {
      setManual(r.manual);
      if (r.active) toast.success("Avisos automáticos ligados.");
      else toast.warning("O BTG não aceitou o cadastro automático. Use os dados abaixo no portal do banco.");
    },
    onError: fail("Não foi possível ligar os avisos agora. Tente novamente."),
    onSettled: refresh,
  });
  const disconnect = useMutation({
    mutationFn: () => disconnectFn({ data: {} }),
    onSuccess: () => {
      toast.success("BTG Pactual desconectado.");
      setView("conta");
      setManual(null);
    },
    onError: fail("Não foi possível desconectar. Tente novamente."),
    onSettled: refresh,
  });
  async function askDisconnect() {
    const ok = await ask({ title: "Desconectar BTG Pactual?", description: "O saldo e o extrato deixam de ser atualizados e não será possível cobrar ou pagar por aqui. O histórico fica guardado.", confirmLabel: "Desconectar", destructive: true });
    if (ok) disconnect.mutate();
  }
  const accounts = c?.accounts ?? [];
  const total = accounts.reduce((s, a) => s + a.available, 0);
  const blocked = accounts.reduce((s, a) => s + a.blocked, 0);
  const canConnect = !!c?.available[environment];
  const duplicated = accounts.some((a) => a.viaOpenFinance);

  return (
    <>
      <IntegrationShell
        inWindow={inWindow}
        icon={<Landmark />}
        title="BTG Pactual Empresas"
        subtitle="Saldo, cobranças e pagamentos"
        bodyDeps={[view, ready, accounts.length, manual]}
        toggles={
          ready ? (
            <SoftToggles<BtgView>
              items={[
                { key: "conta", label: "Conta" },
                { key: "cobrancas", label: "Cobranças" },
                { key: "pagamentos", label: "Pagamentos" },
              ]}
              value={view}
              onChange={setView}
            />
          ) : undefined
        }
        footer={
          !canAct || !c ? undefined : !ready ? (
            <>
              <PrimaryAction icon={connect.isPending ? <Loader2 className="animate-spin" /> : <Plug />} onClick={() => connect.mutate()} disabled={!canConnect || connect.isPending || connect.isSuccess}>
                Conectar BTG Pactual
              </PrimaryAction>
              {c.connected ? <DisconnectMenu onDisconnect={() => void askDisconnect()} disabled={disconnect.isPending} /> : null}
            </>
          ) : (
            <>
              {view === "pagamentos" ? (
                <PrimaryAction icon={<Send />} onClick={() => setDialog("transfer")}>
                  Novo pagamento
                </PrimaryAction>
              ) : (
                <PrimaryAction icon={<Plus strokeWidth={2.2} />} onClick={() => setDialog("charge")}>
                  Emitir cobrança BolePix
                </PrimaryAction>
              )}
              <ActionSquare label="Sincronizar agora" onClick={() => sync.mutate()} disabled={sync.isPending}>
                <RefreshCw className={sync.isPending ? "animate-spin" : undefined} />
              </ActionSquare>
              <DisconnectMenu onDisconnect={() => void askDisconnect()} disabled={disconnect.isPending} />
            </>
          )
        }
      >
        {!canAct ? (
          <p className="py-3 text-xs text-muted-foreground">Só o titular da conta vê e usa esta conexão.</p>
        ) : config.isLoading ? (
          <p className="py-6 text-center text-[12px] text-muted-foreground">Carregando…</p>
        ) : !c ? (
          <p className="py-6 text-center text-[12px] text-destructive">{friendlyErrorMessage(config.error, "Não foi possível abrir a conexão. Tente novamente.")}</p>
        ) : !ready ? (
          <div className="grid gap-3 pb-4 pt-1">
            {c.needsReconnect ? <p className="text-[12.5px] font-semibold text-warning">A autorização venceu. Conecte de novo para continuar.</p> : null}
            <p className="text-[12.5px] leading-[1.45] text-muted-foreground">
              Você entra no site do BTG com o seu usuário da empresa e autoriza o acesso. A sua senha nunca passa por aqui.
            </p>
            <SearchSelect
              name="Ambiente"
              value={environment}
              onChange={(v) => setPicked(v as Environment)}
              options={[
                { value: "production", label: "Produção (conta real)" },
                { value: "sandbox", label: "Testes (valores fictícios)" },
              ]}
            />
            {!canConnect ? <p className="text-[12px] text-warning">Este ambiente ainda não foi liberado nesta instalação.</p> : null}
          </div>
        ) : view !== "conta" ? (
          <BtgMovementList kind={view === "cobrancas" ? "charges" : "transfers"} readOnly={false} />
        ) : (
          <div className="pb-4">
            <SummaryCard label="Saldo disponível" value={brl(total)} negative={total < 0} chips={[plural(accounts.length, "conta", "contas"), ...(blocked ? [`${brl(blocked)} em bloqueio`] : []), ...(c.environment === "sandbox" ? ["Ambiente de testes"] : [])]} />
            {accounts.map((a) => (
              <div key={a.id} data-clip-row className="mt-3 flex items-center gap-2.5 rounded-[14px] border border-border/70 bg-background px-3.5 py-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[13px] font-extrabold tabular-nums leading-[17px]">
                    Ag. {a.branch} · {a.number}
                  </p>
                  <p className="mt-px truncate text-[11px] tabular-nums leading-[15px] text-muted-foreground">CNPJ {formatTaxId(c.cnpj ?? "")}</p>
                  <p className="truncate text-[10.5px] leading-[14px] text-muted-foreground">{syncedLabel(a.updatedAt)}</p>
                </div>
                <span className="shrink-0 text-[13px] font-extrabold tabular-nums">{brl(a.available)}</span>
              </div>
            ))}
            {duplicated ? (
              <p className="pt-3 text-[11.5px] leading-[1.45] text-muted-foreground">
                <Info className="mr-1.5 inline size-[13px] align-[-2px]" aria-hidden />
                Esta conta também está em Contas Bancárias PJ, pelo Open Finance. Para nada contar duas vezes, o painel financeiro usa só aquela.
              </p>
            ) : null}
            {c.environment === "sandbox" ? (
              <p className="pt-3 text-[11.5px] leading-[1.45] text-muted-foreground">Os valores são fictícios e não entram no seu financeiro.</p>
            ) : !c.webhookActive ? (
              <div className="mt-3 flex items-center justify-between gap-2.5">
                <p className="text-[11.5px] leading-[1.45] text-warning">Os avisos automáticos do banco ainda não estão ligados.</p>
                <ActionSquare label="Ligar avisos automáticos" onClick={() => alerts.mutate()} disabled={alerts.isPending}>
                  {alerts.isPending ? <Loader2 className="animate-spin" /> : <BellRing />}
                </ActionSquare>
              </div>
            ) : null}
            {manual ? (
              <div className="mt-2.5 grid gap-2">
                <CopyValue value={manual.url} label="Endereço copiado." className="block truncate rounded-[14px] bg-foreground/[0.05] px-3.5 py-3 font-mono text-[12px]">
                  {manual.url}
                </CopyValue>
                <CopyValue value={manual.token} label="Código copiado." className="block truncate rounded-[14px] bg-foreground/[0.05] px-3.5 py-3 font-mono text-[12px]">
                  {manual.token}
                </CopyValue>
              </div>
            ) : null}
          </div>
        )}
      </IntegrationShell>
      {confirmDialog}
      {dialog === "charge" ? <BtgChargeDialog onClose={() => { setDialog(null); setView("cobrancas"); }} /> : null}
      {dialog === "transfer" ? <BtgTransferDialog onClose={() => setDialog(null)} /> : null}
    </>
  );
}
