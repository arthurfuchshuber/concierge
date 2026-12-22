import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Banknote, CalendarClock, ExternalLink, IdCard, KeyRound, Loader2, Mail, Phone, SearchCheck, Trash2, User } from "lucide-react";
import { toast } from "sonner";
import { CopyValue } from "@/components/ds/CopyValue";
import { HintArea, HintField, SearchSelect } from "@/components/onboarding/fields";
import { ActionSquare, StatusTag, type StatusTone } from "@/components/admin-pages/integration-window";
import { IntegrationFormDialog, PARTY_LABEL, PartySelect, useParties, type PartyKind } from "@/components/admin-pages/IntegrationFormDialog";
import { cancelAsaasCharge, checkAsaasMovement, createAsaasCharge, createAsaasTransfer, listAsaasMovements, saveMyAsaasConfig } from "@/lib/asaas.functions";
import { friendlyErrorMessage } from "@/lib/friendly-error";
import { formatBRPhone, formatTaxId, isValidCNPJ, isValidCPF, isValidEmail, onlyDigits } from "@/lib/masks";
import { parseReaisInputToCents } from "@/components/ui/money-input";
import { useConfirmDialog } from "@/hooks/useConfirmDialog";

/** Cobranças e pagamentos pelo Asaas (Fase 59, 22/12/2026). O dinheiro só sai depois de uma confirmação com valor e destino. */
export const ASAAS_MOVEMENTS_KEY = ["asaas-movements"] as const;
export const ASAAS_CONFIG_KEY = ["asaas-config"] as const;

export const CHARGE_STATUS: Record<string, { label: string; tone: StatusTone }> = {
  CREATING: { label: "Em conferência", tone: "warn" },
  UNKNOWN: { label: "Em conferência", tone: "warn" },
  FAILED: { label: "Não criada", tone: "bad" },
  PENDING: { label: "Aguardando", tone: "warn" },
  OVERDUE: { label: "Vencida", tone: "bad" },
  CONFIRMED: { label: "Confirmada", tone: "ok" },
  RECEIVED: { label: "Recebida", tone: "ok" },
  RECEIVED_IN_CASH: { label: "Recebida", tone: "ok" },
  REFUNDED: { label: "Devolvida", tone: "neutral" },
  DELETED: { label: "Cancelada", tone: "bad" },
};
export const TRANSFER_STATUS: Record<string, { label: string; tone: StatusTone }> = {
  CREATING: { label: "Em conferência", tone: "warn" },
  UNKNOWN: { label: "Em conferência", tone: "warn" },
  PENDING: { label: "Em andamento", tone: "warn" },
  BANK_PROCESSING: { label: "No banco", tone: "warn" },
  DONE: { label: "Paga", tone: "ok" },
  FAILED: { label: "Não paga", tone: "bad" },
  CANCELLED: { label: "Cancelada", tone: "bad" },
};
const UNSURE = new Set(["CREATING", "UNKNOWN"]);
const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const brDate = (d: string) => d.slice(0, 10).split("-").reverse().join("/");
const today = () => new Date().toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });
const inDays = (n: number) => new Date(Date.now() + n * 86_400_000).toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });
const reais = (v: string) => {
  const cents = parseReaisInputToCents(v);
  return cents ? cents / 100 : null;
};
const moneyText = (v: string) => v.replace(/[^\d.,]/g, "");

export function useAsaasMovements(enabled: boolean) {
  const listFn = useServerFn(listAsaasMovements);
  return useQuery({ queryKey: ASAAS_MOVEMENTS_KEY, queryFn: () => listFn({ data: { limit: 50 } }), enabled, retry: false, staleTime: 15_000 });
}

/**
 * Pedido de dinheiro sem repetição: o número do pedido só muda quando o servidor diz que aquele NÃO aconteceu
 * (`FAILED`). Se ficou em dúvida, a janela fecha e o registro aparece na lista como "Em conferência".
 */
function useMoneyRequest(kind: "charges" | "transfers", onClose: () => void) {
  const qc = useQueryClient();
  const listFn = useServerFn(listAsaasMovements);
  const [requestId, setRequestId] = useState(() => crypto.randomUUID());
  const onError = async (e: unknown) => {
    toast.error(friendlyErrorMessage(e, "Não foi possível concluir. Confira a lista antes de tentar de novo."));
    try {
      const fresh = await qc.fetchQuery({ queryKey: ASAAS_MOVEMENTS_KEY, queryFn: () => listFn({ data: { limit: 50 } }), staleTime: 0 });
      const row = (fresh[kind] as Array<{ id: string; status: string }>).find((r) => r.id === requestId);
      if (row?.status === "FAILED") setRequestId(crypto.randomUUID());
      else if (row) onClose();
    } catch {
      /* silent — keeping the same request id is the safe choice when the list cannot be read */
    }
  };
  return { requestId, onError, refresh: () => qc.invalidateQueries({ queryKey: ASAAS_MOVEMENTS_KEY }) };
}

const KIND_OPTIONS = (["owner", "provider"] as const).map((k) => ({ value: k as string, label: PARTY_LABEL[k] }));

export function AsaasChargeDialog({ onClose }: { onClose: () => void }) {
  const createFn = useServerFn(createAsaasCharge);
  const { requestId, onError, refresh } = useMoneyRequest("charges", onClose);
  const [payer, setPayer] = useState<PartyKind | "other">("owner");
  const [partyId, setPartyId] = useState("");
  const [name, setName] = useState("");
  const [taxId, setTaxId] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [billing, setBilling] = useState<"UNDEFINED" | "PIX" | "BOLETO" | "CREDIT_CARD">("UNDEFINED");
  const [value, setValue] = useState("");
  const [due, setDue] = useState(() => inDays(3));
  const [description, setDescription] = useState("");
  const kind = payer === "other" ? null : payer;
  const parties = useParties(kind, true);
  const amount = reais(value);
  const problem =
    payer !== "other" && !partyId
      ? "Escolha quem vai pagar."
      : payer === "other" && name.trim().length < 3
        ? "Informe o nome de quem vai pagar."
        : payer === "other" && !isValidCPF(taxId) && !isValidCNPJ(taxId)
          ? "Informe um CPF ou CNPJ válido."
          : payer === "other" && email && !isValidEmail(email)
            ? "Informe um e-mail válido."
            : !amount
              ? "Informe o valor da cobrança."
              : !due || due < today()
                ? "Escolha um vencimento a partir de hoje."
                : null;
  const create = useMutation({
    mutationFn: () =>
      createFn({
        data: {
          requestId,
          ...(payer === "other"
            ? { customer: { name, taxId: onlyDigits(taxId), ...(email ? { email } : {}), ...(phone ? { phone: onlyDigits(phone) } : {}) } }
            : { stakeholderType: payer, stakeholderId: partyId }),
          billingType: billing,
          value: amount!,
          dueDate: due,
          description,
        },
      }),
    onSuccess: (r) => {
      toast.success(r.replayed ? "Esta cobrança já tinha sido criada." : "Cobrança criada.");
      onClose();
    },
    onError,
    onSettled: refresh,
  });
  return (
    <IntegrationFormDialog open onClose={onClose} title="Nova Cobrança" description="Quem vai pagar recebe um link com as formas de pagamento escolhidas." submitLabel="Criar cobrança" pending={create.isPending} onSubmit={() => (problem ? toast.error(problem) : create.mutate())}>
      <SearchSelect
        name="Quem vai pagar"
        value={payer}
        onChange={(v) => {
          setPayer(v as PartyKind | "other");
          setPartyId("");
        }}
        options={[...KIND_OPTIONS, { value: "other", label: "Outra pessoa ou empresa" }]}
      />
      {kind ? (
        <PartySelect kind={kind} value={partyId} parties={parties.data ?? []} loading={parties.isLoading} failed={parties.isError} onChange={(p) => setPartyId(p.id)} />
      ) : (
        <>
          <HintField icon={User} name="Nome" hint="Nome" value={name} onChange={setName} maxLength={120} autoComplete="off" />
          <HintField icon={IdCard} name="CPF ou CNPJ" hint="CPF ou CNPJ" value={taxId} onChange={(v) => setTaxId(formatTaxId(v))} inputMode="numeric" autoComplete="off" />
          <HintField icon={Mail} name="E-mail (opcional)" hint="E-mail (opcional)" value={email} onChange={setEmail} inputMode="email" autoComplete="off" />
          <HintField icon={Phone} name="Telefone com DDD (opcional)" hint="Telefone com DDD (opcional)" value={phone} onChange={(v) => setPhone(formatBRPhone(v))} inputMode="tel" autoComplete="off" />
        </>
      )}
      <HintField icon={Banknote} name="Valor em reais" hint="Valor em reais" value={value} onChange={(v) => setValue(moneyText(v))} inputMode="decimal" autoComplete="off" />
      <HintField icon={CalendarClock} type="date" name="Vencimento" hint="Vencimento" value={due} onChange={setDue} />
      <SearchSelect
        name="Forma de pagamento"
        value={billing}
        onChange={(v) => setBilling(v as typeof billing)}
        options={[
          { value: "UNDEFINED", label: "Quem paga escolhe" },
          { value: "PIX", label: "Pix" },
          { value: "BOLETO", label: "Boleto" },
          { value: "CREDIT_CARD", label: "Cartão de crédito" },
        ]}
      />
      <HintArea name="Descrição" hint="Descrição (opcional)" value={description} onChange={setDescription} maxLength={500} />
    </IntegrationFormDialog>
  );
}

const PIX_TYPES = [
  { value: "CPF", label: "CPF" },
  { value: "CNPJ", label: "CNPJ" },
  { value: "EMAIL", label: "E-mail" },
  { value: "PHONE", label: "Telefone" },
  { value: "EVP", label: "Chave aleatória" },
] as const;

export function AsaasTransferDialog({ onClose }: { onClose: () => void }) {
  const createFn = useServerFn(createAsaasTransfer);
  const { requestId, onError, refresh } = useMoneyRequest("transfers", onClose);
  const [ask, confirmDialog] = useConfirmDialog();
  const [kind, setKind] = useState<PartyKind>("provider");
  const [party, setParty] = useState<{ id: string; name: string } | null>(null);
  const [pixType, setPixType] = useState<(typeof PIX_TYPES)[number]["value"]>("CPF");
  const [pixKey, setPixKey] = useState("");
  const [value, setValue] = useState("");
  const [date, setDate] = useState(today);
  const [description, setDescription] = useState("");
  const parties = useParties(kind, true);
  const amount = reais(value);
  const problem = !party ? "Escolha quem vai receber." : !pixKey.trim() ? "Informe a chave Pix." : !amount ? "Informe o valor do pagamento." : !date || date < today() ? "Escolha uma data a partir de hoje." : null;
  const create = useMutation({
    mutationFn: () => createFn({ data: { requestId, stakeholderType: kind, stakeholderId: party!.id, value: amount!, pixKeyType: pixType, pixKey, ...(date > today() ? { scheduleDate: date } : {}), description } }),
    onSuccess: (r) => {
      toast.success(
        r.replayed ? "Este pagamento já tinha sido enviado." : r.transfer.needsApproval ? "Pagamento enviado. Falta a sua aprovação no aplicativo do Asaas." : "Pagamento enviado ao Asaas.",
      );
      onClose();
    },
    onError,
    onSettled: refresh,
  });
  async function submit() {
    if (problem) return void toast.error(problem);
    const ok = await ask({
      title: `Pagar ${brl(amount!)}?`,
      description: `O Pix ${date > today() ? `fica agendado para ${brDate(date)}` : "sai hoje"} para ${party!.name}, na chave ${pixKey.trim()}. Depois de concluído, não dá para desfazer por aqui.`,
      confirmLabel: "Pagar",
    });
    if (ok) create.mutate();
  }
  return (
    <>
      <IntegrationFormDialog open onClose={onClose} title="Novo Pagamento" description="O valor sai do saldo da sua conta no Asaas por Pix." submitLabel="Continuar" pending={create.isPending} onSubmit={() => void submit()}>
        <SearchSelect
          name="Quem vai receber"
          value={kind}
          onChange={(v) => {
            setKind(v as PartyKind);
            setParty(null);
          }}
          options={KIND_OPTIONS}
        />
        <PartySelect kind={kind} value={party?.id ?? ""} parties={parties.data ?? []} loading={parties.isLoading} failed={parties.isError} onChange={setParty} />
        <SearchSelect
          name="Tipo da chave Pix"
          value={pixType}
          onChange={(v) => {
            setPixType(v as typeof pixType);
            setPixKey("");
          }}
          options={PIX_TYPES}
        />
        <HintField icon={KeyRound} name="Chave Pix" hint="Chave Pix" value={pixKey} onChange={setPixKey} maxLength={120} autoComplete="off" />
        <HintField icon={Banknote} name="Valor em reais" hint="Valor em reais" value={value} onChange={(v) => setValue(moneyText(v))} inputMode="decimal" autoComplete="off" />
        <HintField icon={CalendarClock} type="date" name="Data do pagamento" hint="Data do pagamento" value={date} onChange={setDate} />
        <HintArea name="Descrição" hint="Descrição (opcional)" value={description} onChange={setDescription} maxLength={140} />
      </IntegrationFormDialog>
      {confirmDialog}
    </>
  );
}

/** Lista de cobranças ou pagamentos feitos por aqui. */
export function AsaasMovementList({ kind, readOnly }: { kind: "charges" | "transfers"; readOnly: boolean }) {
  const qc = useQueryClient();
  const q = useAsaasMovements(true);
  const checkFn = useServerFn(checkAsaasMovement);
  const cancelFn = useServerFn(cancelAsaasCharge);
  const [canceling, setCanceling] = useState<{ id: string; value: number } | null>(null);
  const [reason, setReason] = useState("");
  const refresh = () => qc.invalidateQueries({ queryKey: ASAAS_MOVEMENTS_KEY });
  const check = useMutation({
    mutationFn: (id: string) => checkFn({ data: { kind: kind === "charges" ? "charge" : "transfer", id } }),
    onSuccess: (r) => {
      if (r.found) toast.success("Situação atualizada.");
      else toast.warning("O Asaas ainda não mostra este registro. Confira de novo em alguns minutos antes de repetir.");
    },
    onError: (e) => toast.error(friendlyErrorMessage(e, "Não foi possível conferir agora. Tente novamente.")),
    onSettled: refresh,
  });
  const cancel = useMutation({
    mutationFn: () => cancelFn({ data: { id: canceling!.id, reason } }),
    onSuccess: () => {
      toast.success("Cobrança cancelada.");
      setCanceling(null);
    },
    onError: (e) => toast.error(friendlyErrorMessage(e, "Não foi possível cancelar a cobrança. Tente novamente.")),
    onSettled: refresh,
  });

  if (q.isLoading) return <p className="py-6 text-center text-[12px] text-muted-foreground">Carregando…</p>;
  if (q.isError) return <p className="py-6 text-center text-[12px] text-destructive">{friendlyErrorMessage(q.error)}</p>;
  const rows =
    kind === "charges"
      ? (q.data?.charges ?? []).map((c) => ({ id: c.id, status: c.status, value: c.value, who: c.payerName, when: `Vence em ${brDate(c.dueDate)}`, st: CHARGE_STATUS[c.status], url: c.invoiceUrl, pix: c.pixCopyPaste, open: c.status === "PENDING" || c.status === "OVERDUE", note: null as string | null }))
      : (q.data?.transfers ?? []).map((t) => ({ id: t.id, status: t.status, value: t.value, who: t.payeeName, when: t.scheduleDate ? `Para ${brDate(t.scheduleDate)}` : `Pedido em ${new Date(t.createdAt).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })}`, st: TRANSFER_STATUS[t.status], url: null as string | null, pix: null as string | null, open: false, note: t.needsApproval ? "Falta a sua aprovação no aplicativo do Asaas." : null }));
  if (!rows.length) return <p className="py-6 text-center text-[12px] text-muted-foreground">{kind === "charges" ? "Nenhuma cobrança criada por aqui." : "Nenhum pagamento feito por aqui."}</p>;
  return (
    <>
      <div className="grid min-w-0 grid-cols-[minmax(0,1fr)]">
        {rows.map((r, i) => (
          <div key={r.id} data-clip-row className={`flex min-w-0 items-center gap-2 py-2.5 ${i ? "border-t border-[var(--panel-div)]" : ""}`}>
            <div className="min-w-0 flex-1">
              <p className="truncate text-[12.5px] font-semibold">{r.who ?? (kind === "charges" ? "Cobrança" : "Pagamento")}</p>
              <p className="truncate text-[11.5px] tabular-nums text-muted-foreground">
                {brl(r.value)} · {r.when}
              </p>
              {r.note ? <p className="text-[11.5px] text-warning">{r.note}</p> : null}
              {r.open && r.pix ? (
                <CopyValue value={r.pix} label="Código Pix copiado." className="block max-w-full truncate text-[11.5px] font-semibold">
                  Copiar código Pix
                </CopyValue>
              ) : null}
            </div>
            <StatusTag tone={r.st?.tone ?? "neutral"}>{r.st?.label ?? "Em análise"}</StatusTag>
            {r.open && r.url ? (
              <ActionSquare label="Abrir cobrança" onClick={() => window.open(r.url!, "_blank", "noopener,noreferrer")}>
                <ExternalLink />
              </ActionSquare>
            ) : null}
            {!readOnly && UNSURE.has(r.status) ? (
              <ActionSquare label="Conferir" onClick={() => check.mutate(r.id)} disabled={check.isPending}>
                {check.isPending && check.variables === r.id ? <Loader2 className="animate-spin" /> : <SearchCheck />}
              </ActionSquare>
            ) : null}
            {!readOnly && r.open ? (
              <ActionSquare
                label="Cancelar cobrança"
                onClick={() => {
                  setReason("");
                  setCanceling({ id: r.id, value: r.value });
                }}
              >
                <Trash2 />
              </ActionSquare>
            ) : null}
          </div>
        ))}
      </div>
      <IntegrationFormDialog
        open={!!canceling}
        onClose={() => setCanceling(null)}
        title="Cancelar Cobrança"
        description={`A cobrança de ${brl(canceling?.value ?? 0)} deixa de valer e o link de pagamento para de funcionar.`}
        submitLabel="Cancelar cobrança"
        destructive
        pending={cancel.isPending}
        disabled={reason.trim().length < 5}
        onSubmit={() => cancel.mutate()}
      >
        <HintArea name="Motivo do cancelamento" hint="Motivo do cancelamento" value={reason} onChange={setReason} maxLength={300} />
      </IntegrationFormDialog>
    </>
  );
}

/** Conectar ou trocar a chave. Quando o aviso automático não pôde ser cadastrado, mostra o endereço e o código uma vez. */
export function AsaasConnectDialog({ onClose, onConnected }: { onClose: () => void; onConnected: () => void }) {
  const saveFn = useServerFn(saveMyAsaasConfig);
  const [apiKey, setApiKey] = useState("");
  const [manual, setManual] = useState<{ url: string; token: string } | null>(null);
  const save = useMutation({
    mutationFn: () => saveFn({ data: { apiKey } }),
    onSuccess: (r) => {
      setApiKey("");
      onConnected();
      if (r.synced) toast.success("Asaas conectado.");
      else toast.warning("Asaas conectado, mas o extrato ainda não chegou completo. Conecte de novo em alguns minutos para completar.");
      if (r.manual) setManual(r.manual);
      else onClose();
    },
    onError: (e) => toast.error(friendlyErrorMessage(e, "Não foi possível conectar o Asaas. Tente novamente.")),
  });
  return (
    <IntegrationFormDialog
      open
      onClose={onClose}
      title="Conectar Asaas"
      description={manual ? "Falta um passo: cadastre no Asaas o aviso automático com os dados abaixo. Eles não aparecem de novo." : "No Asaas, abra Integrações, gere uma chave de API e cole aqui."}
      submitLabel={manual ? "Já cadastrei" : "Conectar"}
      pending={save.isPending}
      disabled={!manual && apiKey.trim().length < 20}
      onSubmit={() => (manual ? onClose() : save.mutate())}
    >
      {manual ? (
        <>
          <CopyValue value={manual.url} label="Endereço copiado." className="block truncate rounded-[14px] bg-foreground/[0.05] px-3.5 py-3 font-mono text-[12px]">
            {manual.url}
          </CopyValue>
          <CopyValue value={manual.token} label="Código copiado." className="block truncate rounded-[14px] bg-foreground/[0.05] px-3.5 py-3 font-mono text-[12px]">
            {manual.token}
          </CopyValue>
        </>
      ) : (
        <HintField icon={KeyRound} type="password" name="Chave de API" hint="Chave de API" value={apiKey} onChange={setApiKey} maxLength={500} autoComplete="off" />
      )}
    </IntegrationFormDialog>
  );
}
