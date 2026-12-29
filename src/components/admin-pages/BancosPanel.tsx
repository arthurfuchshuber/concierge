import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useRef, useState } from "react";
import { Clock, Info, KeyRound, Landmark, Plug, Plus, Send, Trash2, Wallet } from "lucide-react";
import { toast } from "sonner";
import {
  disconnectBank,
  finishBankConnection,
  getBankConnectToken,
  listBankConnections,
  syncBankConnection,
} from "@/lib/malvo.functions";
import {
  accountDetail, accountLimit, accountBillDisplay,
  accountTitle,
  asaasItem,
  formatBankAccount,
  onlyBanks,
  pickMainAccount,
  plural,
  summarizeBanks,
  syncedLabel,
} from "@/lib/bank-account-label";
import { BANK_SCOPE_TITLE, connectorTypesFor, type BankScope } from "@/lib/bank-scope";
import { listenBankReturn, type BankReturn } from "@/lib/bank-return";
import { cn } from "@/lib/utils";
import { ActionSquare, IntegrationShell, PrimaryAction, SoftToggles } from "@/components/admin-pages/integration-window";
import { ASAAS_CONFIG_KEY, AsaasChargeDialog, AsaasConnectDialog, AsaasMovementList, AsaasTransferDialog } from "@/components/admin-pages/AsaasActions";
import { getMyAsaasConfig } from "@/lib/asaas.functions";
import { useRestorableState } from "@/lib/window-restore";
import { useConfirmDialog } from "@/hooks/useConfirmDialog";

declare global {
  interface Window {
    MalvoConnect?: { init: (o: Record<string, unknown>) => { close: () => void } };
  }
}

function loadWidget(): Promise<void> {
  if (window.MalvoConnect) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = "https://malvo.io/widget.js";
    s.onload = () => resolve();
    s.onerror = () => reject(new Error("Não foi possível abrir a conexão com o banco."));
    document.head.appendChild(s);
  });
}

/**
 * Espera da conexão (29/12/2026): quando o banco devolve a pessoa por outra página, a janela do Malvo perde o canal
 * com esta tela e nunca avisa que terminou. Por isso a tela não depende dela: a conexão termina no servidor (aviso
 * do Malvo) e aqui só se olha a lista até a conta nova aparecer, fechando a janela sozinha.
 */
const WATCH_EVERY_MS = 4_000;
const WATCH_MAX_MS = 10 * 60_000;
/** Janela fechada pela pessoa: ainda espera este tempo, porque o banco pode ter autorizado antes de ela fechar. */
const WATCH_AFTER_CLOSE_MS = 2 * 60_000;
/** A cada quantas olhadas a tela pede ao servidor para concluir o que ficou na fila (a primeira aos ~16 s). */
const WATCH_FINISH_EVERY = 10;
const WATCH_FINISH_FIRST = 4;

const CONNECTED_TEXT = "Banco conectado. Os dados estão sendo importados.";
const FAILED_TEXT = "A autorização não foi concluída no banco. Tente conectar de novo.";
const refusedTextOf = (personal: boolean) =>
  personal ? "Aqui só entram contas de pessoa física. A conexão não foi guardada." : "Aqui só entram contas da empresa (PJ). A conexão não foi guardada.";

const brl = (v: number | null) =>
  v == null ? "—" : Number(v).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

/** Chave única da lista de conexões: Bancos, Asaas PJ e a rota /bancos compartilham o mesmo cache. */
export const BANK_CONNECTIONS_KEY = ["bank-connections"] as const;

/**
 * Conexões e contas (cache compartilhado). PJ (padrão): contas da empresa em tela, para titular, sócio e administrador.
 * PF: contas pessoais de quem está logado, em qualquer conta (o servidor ignora `ownerId`).
 */
export function useBankConnections(enabled = true, ownerId: string | null = null, scope: BankScope = "pj") {
  const list = useServerFn(listBankConnections);
  const account = scope === "pf" ? null : ownerId;
  return useQuery({
    queryKey: [...BANK_CONNECTIONS_KEY, scope, account],
    queryFn: () => list({ data: { ownerId: account, scope } }),
    enabled,
    retry: false,
    staleTime: 5 * 60 * 1000,
    gcTime: 30 * 60 * 1000,
  });
}

/**
 * Janelas "Contas Bancárias PJ" e "Contas Bancárias PF" (29/12/2026): conectar, atualizar e desconectar as
 * instituições do Open Finance. `scope` decide o alcance: PJ = contas da empresa (a janela do Malvo só lista bancos
 * de empresa); PF = contas pessoais de quem está logado (só bancos de pessoa física).
 * `ownerId`: conta em tela (só PJ). O servidor valida o acesso e conecta sempre sob o titular. `readOnly` só esconde as ações.
 * `returned`: a pessoa voltou do banco por ESTA aba (a página de retorno não pôde se fechar): a janela conclui a
 * conexão e mostra o resultado, uma vez só.
 */
export function BancosPanel({ inWindow = false, readOnly = false, ownerId: accountOwnerId = null, scope = "pj", returned = null }: { inWindow?: boolean; readOnly?: boolean; ownerId?: string | null; scope?: BankScope; returned?: BankReturn | null }) {
  const ownerId = scope === "pf" ? null : accountOwnerId;
  const personal = scope === "pf";
  const qc = useQueryClient();
  const tokenFn = useServerFn(getBankConnectToken);
  const listFn = useServerFn(listBankConnections);
  const finishFn = useServerFn(finishBankConnection);
  const [waiting, setWaiting] = useState(false);
  const stopWatch = useRef<(() => void) | null>(null);
  useEffect(() => () => stopWatch.current?.(), []);
  const syncFn = useServerFn(syncBankConnection);
  const disconnectFn = useServerFn(disconnectBank);
  const [askConfirm, confirmDialog] = useConfirmDialog();
  const [busy, setBusy] = useState<string | null>(null);
  const q = useBankConnections(true, ownerId, scope);

  const handledReturn = useRef<number | null>(null);
  useEffect(() => {
    if (!returned || returned.scope !== scope || handledReturn.current === returned.at) return;
    handledReturn.current = returned.at;
    if (returned.status === "ERROR") {
      toast.error(FAILED_TEXT);
      return;
    }
    const id = returned.itemId;
    if (returned.status !== "SUCCESS" || !id) return;
    setWaiting(true);
    void syncFn({ data: { itemId: id, ownerId, scope } })
      .then((r) => {
        if (r && "refused" in r) toast.error(refusedTextOf(personal));
        else toast.success(CONNECTED_TEXT);
      })
      .catch((e: unknown) => {
        const text = e instanceof Error ? e.message : "";
        if (text.startsWith("Aqui só entram")) toast.error(text);
        // O servidor conclui pelo aviso do Malvo; aqui só falta o banco liberar os dados.
        else toast.message("Autorização concluída. A conta aparece aqui assim que o banco liberar os dados.");
      })
      .finally(() => {
        setWaiting(false);
        void qc.invalidateQueries({ queryKey: BANK_CONNECTIONS_KEY });
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [returned]);

  async function connect(itemId?: string) {
    setBusy(itemId ?? "new");
    try {
      const before = new Set((q.data?.items ?? []).map((i) => i.malvo_item_id));
      const { connectToken, startedAt } = await tokenFn({ data: { itemId, ownerId, scope } });
      await loadWidget();
      stopWatch.current?.();
      const started = Date.now();
      let done = false;
      let closedAt: number | null = null;
      let timer: number | null = null;
      let handle: { close: () => void } | null = null;
      let unlisten: (() => void) | null = null;
      const stop = () => {
        if (timer != null) window.clearInterval(timer);
        timer = null;
        unlisten?.();
        unlisten = null;
        setWaiting(false);
      };
      // Um desfecho só, venha ele do retorno da janela, da volta do banco ou da espera: fecha a janela do banco e atualiza a lista.
      const finish = (outcome: "connected" | "refused" | "failed") => {
        if (done) return;
        done = true;
        stop();
        handle?.close();
        if (outcome === "refused") toast.error(refusedTextOf(personal));
        else if (outcome === "failed") toast.error(FAILED_TEXT);
        else toast.success(CONNECTED_TEXT);
        void qc.invalidateQueries({ queryKey: BANK_CONNECTIONS_KEY });
      };
      const settle = async (id: string) => {
        try {
          const r = await syncFn({ data: { itemId: id, ownerId, scope } });
          finish(r && "refused" in r ? "refused" : "connected");
        } catch (e) {
          /* silent — bank sync failure will be handled by webhook notification */
          // Só a recusa por alcance (PJ × PF) é dita à pessoa; o resto a espera abaixo conclui.
          if (((e as Error).message ?? "").startsWith("Aqui só entram")) finish("refused");
        }
      };
      handle = window.MalvoConnect!.init({
        connectToken,
        // A janela do Malvo lista só as instituições deste alcance (empresa ou pessoa física).
        connectorTypes: connectorTypesFor(scope),
        onClose: () => {
          closedAt ??= Date.now();
        },
        onSuccess: (d: { item?: { id?: string } }) => {
          const id = d?.item?.id;
          if (id) void settle(id);
        },
      });
      // Volta do banco (`/banco/retorno`): a página de retorno avisa esta tela, que fecha a janela do Malvo que ficou
      // aberta em "Continuar para a instituição" e conclui. Sem conexão identificada, a espera abaixo segue olhando.
      unlisten = listenBankReturn(scope, started, (r) => {
        handle?.close();
        if (r.status === "ERROR") finish("failed");
        else if (r.status === "SUCCESS" && r.itemId) void settle(r.itemId);
      });
      stopWatch.current = stop;
      if (itemId) return;
      let looks = 0;
      let looking = false;
      setWaiting(true);
      stopWatch.current = stop;
      timer = window.setInterval(async () => {
        if (done || looking) return;
        if (Date.now() - started > WATCH_MAX_MS || (closedAt != null && Date.now() - closedAt > WATCH_AFTER_CLOSE_MS)) return stop();
        looking = true;
        looks += 1;
        try {
          if (looks % WATCH_FINISH_EVERY === WATCH_FINISH_FIRST) {
            const r = await finishFn({ data: { ownerId, scope, since: startedAt } });
            if (r.refused) return finish("refused");
          }
          const fresh = await listFn({ data: { ownerId, scope } });
          if (fresh.items.some((i) => !before.has(i.malvo_item_id))) finish("connected");
        } catch {
          /* silent — the next look retries; the server finishes the connection by itself */
        } finally {
          looking = false;
        }
      }, WATCH_EVERY_MS);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function disconnect(itemId: string) {
    const ok = await askConfirm({
      title: "Desconectar banco?",
      description: "A conexão com este banco é encerrada e o consentimento do Open Finance é revogado.",
      confirmLabel: "Desconectar",
      destructive: true,
    });
    if (!ok) return;
    setBusy(itemId);
    try {
      await disconnectFn({ data: { itemId, ownerId, scope } });
      qc.invalidateQueries({ queryKey: BANK_CONNECTIONS_KEY });
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  const items = onlyBanks(q.data?.items ?? []);
  const accounts = q.data?.accounts ?? [];
  const bankAccounts = accounts.filter((a) => items.some((it) => it.malvo_item_id === a.malvo_item_id));
  const totals = summarizeBanks(bankAccounts);

  return (
    <>
    <IntegrationShell
      inWindow={inWindow}
      icon={<Landmark />}
      title={BANK_SCOPE_TITLE[scope]}
      subtitle={personal ? "Suas contas pessoais · Open Finance" : "Contas da empresa · Open Finance"}
      bodyDeps={[items.length, accounts.length, waiting]}
      footer={
        readOnly ? undefined : (
          <PrimaryAction icon={<Plus strokeWidth={2.2} />} onClick={() => connect()} disabled={busy === "new"}>
            Conectar banco
          </PrimaryAction>
        )
      }
    >
      {q.isLoading ? <p className="py-3 text-xs text-muted-foreground">Carregando…</p> : null}
      {!q.isLoading && !items.length ? (
        <p className="py-3 text-xs text-muted-foreground">{personal ? "Nenhuma conta pessoal conectada ainda. Só você vê as contas que conectar aqui." : "Nenhum banco da empresa conectado ainda."}</p>
      ) : null}
      {waiting ? (
        <p role="status" className="py-3 text-xs text-muted-foreground">
          Aguardando a autorização no banco. Assim que ela terminar, a conta aparece aqui sozinha e a janela do banco se fecha.
        </p>
      ) : null}
      {items.length ? (
        <SummaryCard
          label="Saldo em contas"
          value={brl(totals.saldo)}
          chips={[
            plural(items.length, "instituição", "instituições"),
            plural(totals.contas, "conta", "contas"),
            ...(totals.cartoes ? [plural(totals.cartoes, "cartão", "cartões")] : []),
          ]}
        />
      ) : null}
      {items.map((it) => {
        const mine = accounts.filter((a) => a.malvo_item_id === it.malvo_item_id);
        const synced = syncedLabel(it.last_synced_at);
        return (
          <section
            key={it.malvo_item_id}
            data-clip-row
            className="mt-2.5 rounded-[14px] border border-border/70 bg-background px-3.5 pb-1 pt-3 first-of-type:mt-3"
          >
            <div className="flex items-start gap-2.5 border-b border-border/70 pb-2.5">
              <div className="min-w-0 flex-1">
                <p className="truncate text-[13.5px] font-extrabold leading-[17px] text-foreground">
                  {it.connector_name ?? "Banco"}
                  {it.environment === "SANDBOX" ? (
                    <span className="ml-2 text-[11px] font-normal text-muted-foreground">(teste)</span>
                  ) : null}
                </p>
                {synced ? (
                  <p className="mt-px flex items-center gap-[5px] text-[10.5px] leading-[14px] text-muted-foreground">
                    <i aria-hidden className="size-[5px] rounded-full bg-success" />
                    {synced}
                  </p>
                ) : null}
              </div>
              {readOnly ? null : (
                <button
                  type="button"
                  aria-label="Desconectar"
                  title="Desconectar"
                  disabled={busy === it.malvo_item_id}
                  onClick={() => disconnect(it.malvo_item_id)}
                  className="grid h-[17px] shrink-0 place-items-center text-muted-foreground transition-colors hover:text-foreground disabled:opacity-50 [&_svg]:size-4"
                >
                  <Trash2 strokeWidth={1.9} />
                </button>
              )}
            </div>
            {mine.map((a, i) => (
              <AccountLine
                key={a.malvo_account_id}
                title={accountTitle(a)}
                detail={accountDetail(a)}
                extra={accountLimit(a)}
                {...accountBillDisplay(a)}
                first={i === 0}
              />
            ))}
          </section>
        );
      })}
    </IntegrationShell>
    {confirmDialog}
    </>
  );
}

/** Quadro de destaque do topo das janelas (rótulo dourado, valor e chips). */
export function SummaryCard({ label, value, chips, negative }: { label: string; value: string; chips: string[]; negative?: boolean }) {
  return (
    <div data-clip-row className="rounded-[14px] border border-border/70 bg-background px-4 py-3.5">
      <p className="text-[9.5px] font-extrabold uppercase leading-[13px] tracking-[0.14em] text-warning">{label}</p>
      <p
        className={cn(
          "mt-1.5 text-[22px] font-extrabold leading-7 tracking-[-0.02em] tabular-nums",
          negative ? "text-destructive" : "text-foreground",
        )}
      >
        {value}
      </p>
      <div className="mt-2.5 flex flex-wrap gap-1.5">
        {chips.map((c) => (
          <span key={c} className="inline-flex h-5 items-center rounded-full bg-foreground/[0.07] px-2 text-[10px] font-bold text-muted-foreground">
            {c}
          </span>
        ))}
      </div>
    </div>
  );
}

/** Linha de conta: título + detalhe à esquerda, saldo à direita (zerado fica discreto). */
function AccountLine({ title, detail, extra, notice, history, upcoming, tag, value, first }: { title: string; detail: string | null; extra?: string | null; notice?: string | null; history?: string | null; upcoming?: string | null; tag?: string | null; value: number | string | null; first?: boolean }) {
  const zero = Number(value ?? 0) === 0;
  return (
    <div className={cn("grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2.5 py-2.5", !first && "border-t border-border/70")}>
      <div className="min-w-0">
        <p className="truncate text-xs font-semibold leading-4 text-foreground">{title}</p>
        {detail ? <p className="mt-px text-[10.5px] leading-[14px] tabular-nums text-muted-foreground">{detail}</p> : null}
        {extra ? <p className="mt-px text-[10.5px] leading-[14px] tabular-nums text-muted-foreground">{extra}</p> : null}
        {notice ? <p className="mt-1 text-[10.5px] leading-[14px] text-muted-foreground">{notice}</p> : null}
        {history ? <p className="mt-px text-[10.5px] leading-[14px] tabular-nums text-muted-foreground">{history}</p> : null}
        {upcoming ? <p className="mt-px text-[10.5px] leading-[14px] tabular-nums text-muted-foreground">{upcoming}</p> : null}
      </div>
      <div className="flex shrink-0 flex-col items-end gap-1 self-start">
        <span className={cn("text-[13px] tabular-nums", zero ? "font-semibold text-muted-foreground" : "font-extrabold text-foreground")}>
          {brl(value == null ? null : Number(value))}
        </span>
        {tag ? (
          <span className="inline-flex h-[18px] items-center rounded-full bg-warning/15 px-2 text-[9.5px] font-bold leading-none text-warning">{tag}</span>
        ) : null}
      </div>
    </div>
  );
}

type AsaasView = "conta" | "cobrancas" | "pagamentos";

/** Janela "Asaas PJ": saldo, cobranças e pagamentos (Fase 59). As ações são só da própria conta de quem age. */
export function AsaasPanel({ inWindow = false, readOnly = false, ownerId = null }: { inWindow?: boolean; readOnly?: boolean; ownerId?: string | null }) {
  const q = useBankConnections(true, ownerId);
  const qc = useQueryClient();
  const disconnectFn = useServerFn(disconnectBank);
  const [askConfirm, confirmDialog] = useConfirmDialog();
  const [busy, setBusy] = useState(false);
  const canAct = !readOnly && !ownerId;
  const configFn = useServerFn(getMyAsaasConfig);
  const config = useQuery({ queryKey: ASAAS_CONFIG_KEY, queryFn: () => configFn(), enabled: canAct, retry: false });
  const [view, setView] = useRestorableState<AsaasView>("BancosPanel:AsaasPanel:view", "conta", { perInstance: true });
  const [dialog, setDialog] = useState<"connect" | "charge" | "transfer" | null>(null);
  const connected = canAct && !!config.data?.connected;
  const refreshAsaas = () => {
    void qc.invalidateQueries({ queryKey: ASAAS_CONFIG_KEY });
    void qc.invalidateQueries({ queryKey: BANK_CONNECTIONS_KEY });
  };
  const item = asaasItem(q.data?.items ?? []);
  async function disconnect() {
    if (!item) return;
    const ok = await askConfirm({
      title: "Desconectar Asaas?",
      description: "A API do Asaas deixa de ser lida nesta conta.",
      confirmLabel: "Desconectar",
      destructive: true,
    });
    if (!ok) return;
    setBusy(true);
    try {
      await disconnectFn({ data: { itemId: item.malvo_item_id, ownerId } });
      toast.success("Asaas desconectado.");
      setView("conta");
      refreshAsaas();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const accounts = (q.data?.accounts ?? []).filter((a) => a.malvo_item_id === item?.malvo_item_id);
  const saldo = accounts.reduce((s, a) => s + (Number(a.balance) || 0), 0);
  const when = item?.last_synced_at
    ? new Date(item.last_synced_at).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })
    : null;
  return (
    <>
    <IntegrationShell
      inWindow={inWindow}
      icon={<Wallet />}
      title="Asaas PJ"
      subtitle="Extrato, cobranças e pagamentos"
      bodyDeps={[accounts.length, view, connected]}
      toggles={
        connected ? (
          <SoftToggles<AsaasView>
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
        !canAct || config.isLoading ? undefined : !connected ? (
          <PrimaryAction icon={<Plug />} onClick={() => setDialog("connect")}>
            Conectar
          </PrimaryAction>
        ) : view === "pagamentos" ? (
          <PrimaryAction icon={<Send />} onClick={() => setDialog("transfer")}>
            Novo pagamento
          </PrimaryAction>
        ) : (
          <>
            <PrimaryAction icon={<Plus strokeWidth={2.2} />} onClick={() => setDialog("charge")}>
              Nova cobrança
            </PrimaryAction>
            <ActionSquare label="Trocar chave de API" onClick={() => setDialog("connect")}>
              <KeyRound strokeWidth={1.8} />
            </ActionSquare>
          </>
        )
      }
    >
      {connected && view !== "conta" ? (
        <AsaasMovementList kind={view === "cobrancas" ? "charges" : "transfers"} readOnly={!canAct} />
      ) : accounts.length ? (
        <>
          <SummaryCard
            label="Saldo da conta"
            value={brl(saldo)}
            negative={saldo < 0}
            chips={[plural(accounts.length, "conta", "contas"), "Via API"]}
          />
          {accounts.map((a) => (
            <div
              key={a.malvo_account_id}
              data-clip-row
              className="mt-3 flex items-center gap-2.5 rounded-[14px] border border-border/70 bg-background px-3.5 py-3"
            >
              <span className="grid size-8 shrink-0 place-items-center rounded-lg border border-border/70 bg-muted text-foreground [&_svg]:size-3.5">
                <Wallet />
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[13.5px] font-extrabold leading-[17px] text-foreground">
                  {a.marketing_name ?? a.name ?? "Conta Asaas PJ"}
                </p>
                {when ? (
                  <p className="mt-px flex items-center gap-[5px] text-[10.5px] leading-[14px] text-muted-foreground">
                    <Clock className="size-[11px]" strokeWidth={2} />
                    Atualizado em {when}
                  </p>
                ) : null}
              </div>
              {readOnly ? null : (
                <button
                  type="button"
                  aria-label="Desconectar"
                  title="Desconectar a API do Asaas"
                  disabled={busy}
                  onClick={disconnect}
                  className="grid h-[17px] shrink-0 place-items-center text-muted-foreground transition-colors hover:text-foreground disabled:opacity-50 [&_svg]:size-4"
                >
                  <Trash2 strokeWidth={1.9} />
                </button>
              )}
            </div>
          ))}
        </>
      ) : (
        <p className="py-3 text-xs text-muted-foreground">Ainda sem dados do Asaas PJ nesta conta.</p>
      )}
      {accounts.length && view === "conta" ? (
        <p className="pb-4 pt-3 text-center text-[11px] leading-4 text-muted-foreground">
          <Info className="mr-1.5 inline size-[13px] align-[-2px]" strokeWidth={2} />
          Os dados chegam automaticamente do Asaas.
        </p>
      ) : null}
    </IntegrationShell>
    {confirmDialog}
    {dialog === "connect" ? <AsaasConnectDialog onClose={() => setDialog(null)} onConnected={refreshAsaas} /> : null}
    {dialog === "charge" ? <AsaasChargeDialog onClose={() => { setDialog(null); setView("cobrancas"); }} /> : null}
    {dialog === "transfer" ? <AsaasTransferDialog onClose={() => setDialog(null)} /> : null}
    </>
  );
}

/** Linhas curtas "Banco · Ag. X · Conta" para os cards (celular e computador). */
export function bankSummaryRows(
  items: Array<{ malvo_item_id: string; connector_name?: string | null }>,
  accounts: Parameters<typeof pickMainAccount>[0],
) {
  return onlyBanks(items).map((it) => {
    const main = pickMainAccount(accounts, it.malvo_item_id);
    return {
      id: it.malvo_item_id,
      name: it.connector_name ?? "Banco",
      account: main ? formatBankAccount(main) : null,
    };
  });
}
