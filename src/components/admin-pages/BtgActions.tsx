import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Barcode, Building2, CalendarClock, CalendarPlus, Hash, IdCard, KeyRound, Loader2, Mail, MapPin, Phone, SearchCheck, Trash2, Undo2, User } from "lucide-react";
import { toast } from "sonner";
import { CopyValue } from "@/components/ds/CopyValue";
import { HintArea, HintField, SearchSelect } from "@/components/onboarding/fields";
import { NumberStepper } from "@/components/ui/number-stepper";
import { ActionSquare, StatusTag, type StatusTone } from "@/components/admin-pages/integration-window";
import { IntegrationFormDialog, PARTY_LABEL, PartySelect, useParties, type PartyKind } from "@/components/admin-pages/IntegrationFormDialog";
import { cancelBtgCharge, checkBtgMovement, createBtgCharge, createBtgTransfer, extendBtgChargeDueDate, listBtgMovements, listBtgReservations, lookupBtgBill, refundBtgPix } from "@/lib/btg.functions";
import { listMyPropertiesBrief } from "@/lib/properties.functions";
import { friendlyErrorMessage } from "@/lib/friendly-error";
import { formatBRPhone, formatTaxId, isValidCNPJ, isValidCPF, isValidEmail, onlyDigits } from "@/lib/masks";
import { useConfirmDialog } from "@/hooks/useConfirmDialog";

/** Cobranças, devoluções e pagamentos pelo BTG Pactual (Fase 60, 23/12/2026). Dinheiro só sai depois de confirmar valor e destino. */
export const BTG_MOVEMENTS_KEY = ["btg-movements"] as const;

type Status = Record<string, { label: string; tone: StatusTone }>;
const CHECKING = { label: "Em conferência", tone: "warn" } as const;
const CHARGE_STATUS: Status = {
  CREATING: CHECKING,
  UNKNOWN: CHECKING,
  FAILED: { label: "Não criada", tone: "bad" },
  PENDING: { label: "Aguardando", tone: "warn" },
  OVERDUE: { label: "Vencida", tone: "bad" },
  PAID: { label: "Paga", tone: "ok" },
  CANCELED: { label: "Cancelada", tone: "bad" },
  REJECTED: { label: "Recusada", tone: "bad" },
  REFUNDED: { label: "Devolvida", tone: "neutral" },
  PARTIALLY_REFUNDED: { label: "Devolvida em parte", tone: "neutral" },
};
const TRANSFER_STATUS: Status = {
  CREATING: CHECKING,
  UNKNOWN: CHECKING,
  FAILED: { label: "Não enviado", tone: "bad" },
  PENDING: { label: "Em andamento", tone: "warn" },
  SCHEDULED: { label: "Agendado", tone: "warn" },
  PROCESSING: { label: "No banco", tone: "warn" },
  CONFIRMED: { label: "Pago", tone: "ok" },
  REJECTED: { label: "Não pago", tone: "bad" },
  CANCELED: { label: "Cancelado", tone: "bad" },
  REVERTED: { label: "Devolvido", tone: "neutral" },
};
const TRANSFER_TYPE: Record<string, string> = { PIX: "Pix", TED: "TED", BOLETO: "Boleto", CONCESSIONARIA: "Conta de consumo", PIX_REVERSAL: "Devolução de Pix" };
const UNSURE = new Set(["CREATING", "UNKNOWN"]);
const OPEN = new Set(["PENDING", "OVERDUE"]);
const MAX_VALUE = 1_000_000;

const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const brDate = (d: string) => d.slice(0, 10).split("-").reverse().join("/");
const inDays = (n: number, from = Date.now()) => new Date(from + n * 86_400_000).toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });
const today = () => inDays(0);
const PARTY_OPTIONS = (["owner", "provider"] as const).map((k) => ({ value: k as string, label: PARTY_LABEL[k] }));

/** O número do pedido só muda quando o servidor diz que aquele NÃO aconteceu; na dúvida a janela fecha e a lista mostra "Em conferência". */
function useMoneyRequest(kind: "charges" | "transfers", onClose: () => void) {
  const qc = useQueryClient();
  const listFn = useServerFn(listBtgMovements);
  const [requestId, setRequestId] = useState(() => crypto.randomUUID());
  const onError = async (e: unknown) => {
    toast.error(friendlyErrorMessage(e, "Não foi possível concluir. Confira a lista antes de tentar de novo."));
    try {
      const fresh = await qc.fetchQuery({ queryKey: BTG_MOVEMENTS_KEY, queryFn: () => listFn({ data: { limit: 50 } }), staleTime: 0 });
      const row = (fresh[kind] as Array<{ id: string; status: string }>).find((r) => r.id === requestId);
      if (row?.status === "FAILED") setRequestId(crypto.randomUUID());
      else if (row) onClose();
    } catch {
      /* silent — keeping the same request id is the safe choice when the list cannot be read */
    }
  };
  return { requestId, onError, refresh: () => qc.invalidateQueries({ queryKey: BTG_MOVEMENTS_KEY }) };
}

function PropertySelect({ value, onChange }: { value: string; onChange: (id: string) => void }) {
  const listFn = useServerFn(listMyPropertiesBrief);
  const q = useQuery({ queryKey: ["my-properties-brief"], queryFn: () => listFn(), staleTime: 60_000, retry: false });
  return (
    <SearchSelect
      icon={Building2}
      name="Imóvel (opcional)"
      value={value}
      onChange={onChange}
      options={[...(value ? [{ value: "", label: "Nenhum imóvel" }] : []), ...(q.data ?? []).map((p) => ({ value: p.id, label: p.name, hint: p.city }))]}
      searchHint="Buscar imóvel"
      emptyText={q.isLoading ? "Carregando…" : q.isError ? "Não foi possível carregar os imóveis." : "Nada encontrado"}
    />
  );
}

function ReservationSelect({ propertyId, value, onChange }: { propertyId: string; value: string; onChange: (id: string) => void }) {
  const listFn = useServerFn(listBtgReservations);
  const q = useQuery({ queryKey: ["btg-reservations", propertyId], queryFn: () => listFn({ data: { propertyId } }), staleTime: 60_000, retry: false });
  return (
    <SearchSelect
      icon={CalendarClock}
      name="Reserva (opcional)"
      value={value}
      onChange={onChange}
      options={[...(value ? [{ value: "", label: "Nenhuma reserva" }] : []), ...(q.data?.reservations ?? []).map((r) => ({ value: r.id, label: r.guest ?? "Hóspede", hint: `${brDate(r.checkin)} a ${brDate(r.checkout)}` }))]}
      searchHint="Buscar por hóspede ou data"
      emptyText={q.isLoading ? "Carregando…" : q.isError ? "Não foi possível carregar as reservas." : "Nenhuma reserva recente"}
    />
  );
}

const EMPTY_PAYER = { name: "", taxId: "", email: "", phone: "", postalCode: "", street: "", number: "", complement: "", neighborhood: "", city: "", state: "" };

export function BtgChargeDialog({ onClose }: { onClose: () => void }) {
  const createFn = useServerFn(createBtgCharge);
  const { requestId, onError, refresh } = useMoneyRequest("charges", onClose);
  const [billing, setBilling] = useState<"BOLEPIX" | "BOLETO" | "PIX">("BOLEPIX");
  const [value, setValue] = useState<number | null>(null);
  const [due, setDue] = useState(() => inDays(3));
  const [grace, setGrace] = useState<number | null>(30);
  const [fine, setFine] = useState<number | null>(0);
  const [interest, setInterest] = useState<number | null>(0);
  const [propertyId, setPropertyId] = useState("");
  const [reservationId, setReservationId] = useState("");
  const [who, setWho] = useState<PartyKind | "other">("other");
  const [partyId, setPartyId] = useState("");
  const [payer, setPayer] = useState(EMPTY_PAYER);
  const [description, setDescription] = useState("");
  const kind = who === "other" ? null : who;
  const parties = useParties(kind, true);
  const set = (k: keyof typeof EMPTY_PAYER) => (v: string) => setPayer((p) => ({ ...p, [k]: v }));

  async function onCep(raw: string) {
    const cep = onlyDigits(raw).slice(0, 8);
    set("postalCode")(cep.length > 5 ? `${cep.slice(0, 5)}-${cep.slice(5)}` : cep);
    if (cep.length !== 8) return;
    try {
      const res = await fetch(`https://viacep.com.br/ws/${cep}/json/`);
      const d = (await res.json()) as { erro?: boolean; logradouro?: string; bairro?: string; localidade?: string; uf?: string };
      if (d.erro) return;
      setPayer((p) => (onlyDigits(p.postalCode) !== cep ? p : { ...p, street: d.logradouro || p.street, neighborhood: d.bairro || p.neighborhood, city: d.localidade || p.city, state: d.uf || p.state }));
    } catch {
      /* silent — the address can be typed when the postal code lookup is unavailable */
    }
  }

  const problem = !value
    ? "Informe o valor da cobrança."
    : !due || due < today()
      ? "Escolha um vencimento a partir de hoje."
      : kind && !partyId
        ? "Escolha quem vai pagar."
        : payer.name.trim().length < 3
          ? "Informe o nome de quem vai pagar."
          : !isValidCPF(payer.taxId) && !isValidCNPJ(payer.taxId)
            ? "Informe um CPF ou CNPJ válido."
            : payer.email && !isValidEmail(payer.email)
              ? "Informe um e-mail válido."
              : onlyDigits(payer.postalCode).length !== 8
                ? "Informe o CEP com 8 números."
                : !payer.street.trim() || !payer.number.trim() || !payer.neighborhood.trim() || !payer.city.trim() || payer.state.length !== 2
                  ? "Complete o endereço de quem vai pagar."
                  : null;
  const create = useMutation({
    mutationFn: () =>
      createFn({
        data: {
          requestId,
          billingType: billing,
          value: value!,
          dueDate: due,
          daysAfterDue: grace ?? 0,
          finePercent: fine ?? 0,
          interestPercentMonthly: interest ?? 0,
          description,
          payer: { ...payer, email: payer.email || undefined, phone: payer.phone || undefined, complement: payer.complement || undefined },
          ...(propertyId ? { propertyId } : {}),
          ...(reservationId ? { reservationId } : {}),
          ...(kind ? { stakeholderType: kind, stakeholderId: partyId } : {}),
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
    <IntegrationFormDialog open onClose={onClose} title="Emitir Cobrança" description="O BolePix é um boleto que também pode ser pago por Pix." submitLabel="Emitir cobrança" pending={create.isPending} onSubmit={() => (problem ? toast.error(problem) : create.mutate())}>
      <SearchSelect
        name="Tipo de cobrança"
        value={billing}
        onChange={(v) => setBilling(v as typeof billing)}
        options={[
          { value: "BOLEPIX", label: "BolePix (boleto e Pix)" },
          { value: "BOLETO", label: "Boleto" },
          { value: "PIX", label: "Pix com vencimento" },
        ]}
      />
      <NumberStepper name="Valor da cobrança" value={value} onChange={setValue} min={0.01} max={MAX_VALUE} step={10} decimals={2} prefix="R$" />
      <HintField icon={CalendarClock} type="date" name="Vencimento" hint="Vencimento" value={due} onChange={setDue} />
      <NumberStepper name="Dias para pagar após o vencimento" value={grace} onChange={setGrace} max={365} suffix={grace === 1 ? "dia após vencer" : "dias após vencer"} />
      <NumberStepper name="Multa por atraso" value={fine} onChange={setFine} max={10} step={0.5} decimals={2} suffix="% de multa" />
      <NumberStepper name="Juros por mês de atraso" value={interest} onChange={setInterest} max={10} step={0.5} decimals={2} suffix="% de juros ao mês" />
      <PropertySelect
        value={propertyId}
        onChange={(id) => {
          setPropertyId(id);
          setReservationId("");
        }}
      />
      {propertyId ? <ReservationSelect propertyId={propertyId} value={reservationId} onChange={setReservationId} /> : null}
      <SearchSelect
        name="Quem vai pagar"
        value={who}
        onChange={(v) => {
          setWho(v as typeof who);
          setPartyId("");
        }}
        options={[...PARTY_OPTIONS, { value: "other", label: "Outra pessoa ou empresa" }]}
      />
      {kind ? (
        <PartySelect
          kind={kind}
          value={partyId}
          parties={parties.data ?? []}
          loading={parties.isLoading}
          failed={parties.isError}
          onChange={(p) => {
            setPartyId(p.id);
            setPayer({ ...EMPTY_PAYER, name: p.name, taxId: formatTaxId(p.doc ?? ""), email: p.email ?? "", phone: formatBRPhone(p.phone ?? "") });
            if (p.cep) void onCep(p.cep);
          }}
        />
      ) : null}
      <HintField icon={User} name="Nome de quem paga" hint="Nome de quem paga" value={payer.name} onChange={set("name")} maxLength={120} autoComplete="off" />
      <HintField icon={IdCard} name="CPF ou CNPJ" hint="CPF ou CNPJ" value={payer.taxId} onChange={(v) => set("taxId")(formatTaxId(v))} inputMode="numeric" autoComplete="off" />
      <HintField icon={Mail} name="E-mail (opcional)" hint="E-mail (opcional)" value={payer.email} onChange={set("email")} inputMode="email" autoComplete="off" />
      <HintField icon={Phone} name="Telefone com DDD (opcional)" hint="Telefone com DDD (opcional)" value={payer.phone} onChange={(v) => set("phone")(formatBRPhone(v))} inputMode="tel" autoComplete="off" />
      <HintField icon={MapPin} name="CEP" hint="CEP" value={payer.postalCode} onChange={(v) => void onCep(v)} inputMode="numeric" autoComplete="off" />
      <HintField icon={MapPin} name="Rua" hint="Rua" value={payer.street} onChange={set("street")} maxLength={120} autoComplete="off" />
      <div className="grid grid-cols-2 gap-2.5">
        <HintField name="Número" hint="Número" value={payer.number} onChange={set("number")} maxLength={20} autoComplete="off" />
        <HintField name="Complemento" hint="Complemento" value={payer.complement} onChange={set("complement")} maxLength={60} autoComplete="off" />
      </div>
      <HintField name="Bairro" hint="Bairro" value={payer.neighborhood} onChange={set("neighborhood")} maxLength={80} autoComplete="off" />
      <div className="grid grid-cols-[minmax(0,1fr)_96px] gap-2.5">
        <HintField name="Cidade" hint="Cidade" value={payer.city} onChange={set("city")} maxLength={80} autoComplete="off" />
        <HintField name="Estado" hint="UF" value={payer.state} onChange={(v) => set("state")(v.toUpperCase().replace(/[^A-Z]/g, "").slice(0, 2))} autoComplete="off" />
      </div>
      <HintArea name="Descrição" hint="Descrição (opcional)" value={description} onChange={setDescription} maxLength={140} />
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

export function BtgTransferDialog({ onClose }: { onClose: () => void }) {
  const createFn = useServerFn(createBtgTransfer);
  const lookupFn = useServerFn(lookupBtgBill);
  const { requestId, onError, refresh } = useMoneyRequest("transfers", onClose);
  const [ask, confirmDialog] = useConfirmDialog();
  const [type, setType] = useState<"PIX" | "TED" | "BOLETO">("PIX");
  const [kind, setKind] = useState<PartyKind>("provider");
  const [party, setParty] = useState<{ id: string; name: string } | null>(null);
  const [pixType, setPixType] = useState<(typeof PIX_TYPES)[number]["value"]>("CPF");
  const [pixKey, setPixKey] = useState("");
  const [bank, setBank] = useState({ bankCode: "", branch: "", account: "", accountType: "CC" as "CC" | "PP" | "PG" });
  const [code, setCode] = useState("");
  const [bill, setBill] = useState<{ payee: string | null; dueDate: string | null } | null>(null);
  const [propertyId, setPropertyId] = useState("");
  const [value, setValue] = useState<number | null>(null);
  const [date, setDate] = useState(today);
  const [description, setDescription] = useState("");
  const parties = useParties(type === "BOLETO" ? null : kind, true);
  const lookup = useMutation({
    mutationFn: (c: string) => lookupFn({ data: { code: c } }),
    onSuccess: (r) => {
      if (!r.found) return void toast.warning("O banco não informou os dados deste código. Confira o valor na conta antes de pagar.");
      setBill({ payee: r.payee, dueDate: r.dueDate });
      if (r.value) setValue(r.value);
    },
    onError: (e) => toast.error(friendlyErrorMessage(e, "Não foi possível consultar o boleto. Tente novamente.")),
  });
  const codeDigits = onlyDigits(code);
  const codeReady = [44, 47, 48].includes(codeDigits.length);
  const problem =
    type === "BOLETO"
      ? !codeReady
        ? "Confira o código: faltam ou sobram números."
        : null
      : !party
        ? "Escolha quem vai receber."
        : type === "PIX"
          ? !pixKey.trim()
            ? "Informe a chave Pix."
            : null
          : onlyDigits(bank.bankCode).length !== 3 || !bank.branch || !bank.account
            ? "Informe banco, agência e conta com o dígito."
            : null;
  const issue = problem ?? (!value ? "Informe o valor do pagamento." : !date || date < today() ? "Escolha uma data a partir de hoje." : null);
  const create = useMutation({
    mutationFn: () => {
      const common = { requestId, value: value!, description, ...(date > today() ? { scheduleDate: date } : {}), ...(propertyId ? { propertyId } : {}) };
      const who = { stakeholderType: kind, stakeholderId: party?.id ?? "" };
      return createFn({ data: type === "PIX" ? { type, ...common, ...who, pixKeyType: pixType, pixKey } : type === "TED" ? { type, ...common, ...who, ...bank } : { type, ...common, code: codeDigits } });
    },
    onSuccess: (r) => {
      toast.success(r.replayed ? "Este pagamento já tinha sido enviado." : r.transfer.needsApproval ? "Pagamento enviado. Falta a aprovação no aplicativo do BTG." : "Pagamento enviado ao BTG.");
      onClose();
    },
    onError,
    onSettled: refresh,
  });
  async function submit() {
    if (issue) return void toast.error(issue);
    const target = type === "PIX" ? `para ${party!.name}, na chave ${pixKey.trim()}` : type === "TED" ? `para ${party!.name}, banco ${bank.bankCode}, agência ${bank.branch}, conta ${bank.account}` : bill?.payee ? `para ${bill.payee}` : `no código que termina em ${codeDigits.slice(-6)}`;
    const ok = await ask({
      title: `Pagar ${brl(value!)}?`,
      description: `O pagamento ${date > today() ? `fica agendado para ${brDate(date)}` : "sai hoje"} ${target}. Depois de concluído, não dá para desfazer por aqui.`,
      confirmLabel: "Pagar",
    });
    if (ok) create.mutate();
  }
  return (
    <>
      <IntegrationFormDialog open onClose={onClose} title="Novo Pagamento" description="O valor sai do saldo da sua conta no BTG." submitLabel="Continuar" pending={create.isPending} onSubmit={() => void submit()}>
        <SearchSelect
          name="Forma de pagamento"
          value={type}
          onChange={(v) => setType(v as typeof type)}
          options={[
            { value: "PIX", label: "Pix" },
            { value: "TED", label: "TED" },
            { value: "BOLETO", label: "Boleto ou conta de consumo" },
          ]}
        />
        {type === "BOLETO" ? (
          <>
            <HintField
              icon={Barcode}
              name="Código de barras ou linha digitável"
              hint="Código de barras ou linha digitável"
              value={code}
              onChange={(v) => {
                setCode(v.replace(/[^\d .-]/g, ""));
                setBill(null);
              }}
              inputMode="numeric"
              maxLength={80}
              autoComplete="off"
              right={
                <button type="button" aria-label="Consultar boleto" title="Consultar boleto" disabled={!codeReady || lookup.isPending} onClick={() => lookup.mutate(codeDigits)} className="grid size-8 shrink-0 place-items-center rounded-[8px] hover:bg-foreground/[0.06] disabled:opacity-40">
                  {lookup.isPending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <SearchCheck className="size-4" aria-hidden />}
                </button>
              }
            />
            {bill ? (
              <p className="px-1 text-[12px] text-muted-foreground">
                {bill.payee ?? "Boleto encontrado"}
                {bill.dueDate ? ` · vence em ${brDate(bill.dueDate)}` : ""}
              </p>
            ) : null}
          </>
        ) : (
          <>
            <SearchSelect
              name="Quem vai receber"
              value={kind}
              onChange={(v) => {
                setKind(v as PartyKind);
                setParty(null);
              }}
              options={PARTY_OPTIONS}
            />
            <PartySelect kind={kind} value={party?.id ?? ""} parties={parties.data ?? []} loading={parties.isLoading} failed={parties.isError} onChange={setParty} />
          </>
        )}
        {type === "PIX" ? (
          <>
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
          </>
        ) : null}
        {type === "TED" ? (
          <>
            <div className="grid grid-cols-2 gap-2.5">
              <HintField icon={Hash} name="Código do banco" hint="Banco (3 números)" value={bank.bankCode} onChange={(v) => setBank({ ...bank, bankCode: onlyDigits(v).slice(0, 3) })} inputMode="numeric" autoComplete="off" />
              <HintField name="Agência" hint="Agência" value={bank.branch} onChange={(v) => setBank({ ...bank, branch: onlyDigits(v).slice(0, 5) })} inputMode="numeric" autoComplete="off" />
            </div>
            <HintField name="Conta com dígito" hint="Conta com dígito" value={bank.account} onChange={(v) => setBank({ ...bank, account: v.replace(/[^\dXx-]/g, "") })} maxLength={22} autoComplete="off" />
            <SearchSelect
              name="Tipo da conta"
              value={bank.accountType}
              onChange={(v) => setBank({ ...bank, accountType: v as typeof bank.accountType })}
              options={[
                { value: "CC", label: "Conta corrente" },
                { value: "PP", label: "Poupança" },
                { value: "PG", label: "Conta de pagamento" },
              ]}
            />
          </>
        ) : null}
        <NumberStepper name="Valor do pagamento" value={value} onChange={setValue} min={0.01} max={MAX_VALUE} step={10} decimals={2} prefix="R$" />
        <HintField icon={CalendarClock} type="date" name="Data do pagamento" hint="Data do pagamento" value={date} onChange={setDate} />
        <PropertySelect value={propertyId} onChange={setPropertyId} />
        <HintArea name="Descrição" hint="Descrição (opcional)" value={description} onChange={setDescription} maxLength={140} />
      </IntegrationFormDialog>
      {confirmDialog}
    </>
  );
}

type Charge = Awaited<ReturnType<typeof listBtgMovements>>["charges"][number];
type ChargeAction = { kind: "extend" | "cancel" | "refund"; charge: Charge };

/** Prorrogar, cancelar ou devolver uma cobrança. */
function ChargeActionDialog({ kind, charge, onClose }: ChargeAction & { onClose: () => void }) {
  const extendFn = useServerFn(extendBtgChargeDueDate);
  const cancelFn = useServerFn(cancelBtgCharge);
  const refundFn = useServerFn(refundBtgPix);
  const { requestId, onError, refresh } = useMoneyRequest("transfers", onClose);
  const available = Math.round(((charge.paidAmount ?? charge.value) - charge.refundedAmount) * 100) / 100;
  const base = charge.dueDate > today() ? charge.dueDate : today();
  const [date, setDate] = useState(() => inDays(7, Date.parse(`${base}T12:00:00-03:00`)));
  const [amount, setAmount] = useState<number | null>(available);
  const [reason, setReason] = useState("");
  const act = useMutation({
    mutationFn: async (): Promise<unknown> =>
      kind === "extend"
        ? extendFn({ data: { chargeId: charge.id, newDueDate: date } })
        : kind === "cancel"
          ? cancelFn({ data: { chargeId: charge.id, reason: reason || undefined } })
          : refundFn({ data: { requestId, chargeId: charge.id, amount: amount!, reason: reason || undefined } }),
    onSuccess: () => {
      toast.success(kind === "extend" ? "Vencimento alterado." : kind === "cancel" ? "Cobrança cancelada." : "Devolução enviada ao BTG.");
      onClose();
    },
    onError: (e) => (kind === "refund" ? onError(e) : toast.error(friendlyErrorMessage(e, "Não foi possível concluir. Tente novamente."))),
    onSettled: refresh,
  });
  const text = {
    extend: { title: "Prorrogar Vencimento", description: `A cobrança de ${brl(charge.value)} vence em ${brDate(charge.dueDate)}. Escolha a nova data.`, submit: "Prorrogar" },
    cancel: { title: "Cancelar Cobrança", description: `A cobrança de ${brl(charge.value)} deixa de valer e não pode mais ser paga.`, submit: "Cancelar cobrança" },
    refund: { title: "Devolver Pix", description: `O valor volta para a conta que pagou. Disponível para devolver: ${brl(available)}.`, submit: "Devolver" },
  }[kind];
  return (
    <IntegrationFormDialog
      open
      onClose={onClose}
      title={text.title}
      description={text.description}
      submitLabel={text.submit}
      destructive={kind !== "extend"}
      pending={act.isPending}
      disabled={kind === "extend" ? !date || date <= charge.dueDate || date < today() : kind === "refund" ? !amount || amount > available : false}
      onSubmit={() => act.mutate()}
    >
      {kind === "extend" ? <HintField icon={CalendarClock} type="date" name="Novo vencimento" hint="Novo vencimento" value={date} onChange={setDate} /> : null}
      {kind === "refund" ? <NumberStepper name="Valor a devolver" value={amount} onChange={setAmount} min={0.01} max={available} step={10} decimals={2} prefix="R$" /> : null}
      {kind !== "extend" ? <HintArea name="Motivo" hint="Motivo (opcional)" value={reason} onChange={setReason} maxLength={kind === "refund" ? 140 : 300} /> : null}
    </IntegrationFormDialog>
  );
}

/** Lista de cobranças ou de pagamentos (com as devoluções). */
export function BtgMovementList({ kind, readOnly }: { kind: "charges" | "transfers"; readOnly: boolean }) {
  const qc = useQueryClient();
  const listFn = useServerFn(listBtgMovements);
  const checkFn = useServerFn(checkBtgMovement);
  const q = useQuery({ queryKey: BTG_MOVEMENTS_KEY, queryFn: () => listFn({ data: { limit: 50 } }), retry: false, staleTime: 15_000 });
  const [action, setAction] = useState<ChargeAction | null>(null);
  const check = useMutation({
    mutationFn: (id: string) => checkFn({ data: { kind: kind === "charges" ? "charge" : "transfer", id } }),
    onSuccess: (r) => {
      if (r.found) toast.success("Situação atualizada.");
      else toast.warning("O BTG ainda não mostra este registro. Confira de novo em alguns minutos antes de repetir.");
    },
    onError: (e) => toast.error(friendlyErrorMessage(e, "Não foi possível conferir agora. Tente novamente.")),
    onSettled: () => qc.invalidateQueries({ queryKey: BTG_MOVEMENTS_KEY }),
  });
  if (q.isLoading) return <p className="py-6 text-center text-[12px] text-muted-foreground">Carregando…</p>;
  if (q.isError) return <p className="py-6 text-center text-[12px] text-destructive">{friendlyErrorMessage(q.error)}</p>;
  const rows =
    kind === "charges"
      ? (q.data?.charges ?? []).map((c) => ({
          id: c.id, status: c.status, st: CHARGE_STATUS[c.status], charge: c as Charge | null, test: c.test, who: c.payerName ?? "Cobrança",
          line: `${brl(c.value)} · ${c.paidAt ? `Paga em ${new Date(c.paidAt).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })}` : `Vence em ${brDate(c.dueDate)}`}`,
          note: c.refundedAmount ? `Devolvido ${brl(c.refundedAmount)}` : null, warn: false,
        }))
      : (q.data?.transfers ?? []).map((t) => ({
          id: t.id, status: t.status, st: TRANSFER_STATUS[t.status], charge: null, test: t.test, who: t.recipientName ?? TRANSFER_TYPE[t.type] ?? "Pagamento",
          line: `${brl(t.value)} · ${TRANSFER_TYPE[t.type] ?? "Pagamento"}${t.scheduleDate ? ` · ${brDate(t.scheduleDate)}` : ""}`,
          note: t.needsApproval ? "Falta a aprovação no aplicativo do BTG." : null, warn: true,
        }));
  if (!rows.length) return <p className="py-6 text-center text-[12px] text-muted-foreground">{kind === "charges" ? "Nenhuma cobrança no BTG ainda." : "Nenhum pagamento no BTG ainda."}</p>;
  return (
    <>
      <div className="grid min-w-0 grid-cols-[minmax(0,1fr)]">
        {rows.map((r, i) => {
          const open = !!r.charge && OPEN.has(r.status);
          return (
            <div key={r.id} data-clip-row className={`flex min-w-0 items-center gap-2 py-2.5 ${i ? "border-t border-[var(--panel-div)]" : ""}`}>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[12.5px] font-semibold">{r.who}</p>
                <p className="truncate text-[11.5px] tabular-nums text-muted-foreground">{r.line}</p>
                {r.note ? <p className={`text-[11.5px] ${r.warn ? "text-warning" : "text-muted-foreground"}`}>{r.note}</p> : null}
                {open && r.charge?.pixCopyPaste ? (
                  <CopyValue value={r.charge.pixCopyPaste} label="Código Pix copiado." className="block max-w-full truncate text-[11.5px] font-semibold">
                    Copiar código Pix
                  </CopyValue>
                ) : null}
                {open && r.charge?.digitableLine ? (
                  <CopyValue value={r.charge.digitableLine} label="Linha digitável copiada." className="block max-w-full truncate text-[11.5px] font-semibold">
                    Copiar linha do boleto
                  </CopyValue>
                ) : null}
              </div>
              <div className="flex shrink-0 flex-col items-end gap-1.5">
                <span className="flex gap-1">
                  {r.test ? <StatusTag tone="neutral">Teste</StatusTag> : null}
                  <StatusTag tone={r.st?.tone ?? "neutral"}>{r.st?.label ?? "Em análise"}</StatusTag>
                </span>
                {readOnly ? null : (
                  <span className="flex gap-1.5">
                    {UNSURE.has(r.status) || (!r.charge && ["PENDING", "SCHEDULED", "PROCESSING"].includes(r.status)) ? (
                      <ActionSquare label="Conferir" onClick={() => check.mutate(r.id)} disabled={check.isPending}>
                        {check.isPending && check.variables === r.id ? <Loader2 className="animate-spin" /> : <SearchCheck />}
                      </ActionSquare>
                    ) : null}
                    {open ? (
                      <>
                        <ActionSquare label="Prorrogar vencimento" onClick={() => setAction({ kind: "extend", charge: r.charge! })}>
                          <CalendarPlus />
                        </ActionSquare>
                        <ActionSquare label="Cancelar cobrança" onClick={() => setAction({ kind: "cancel", charge: r.charge! })}>
                          <Trash2 />
                        </ActionSquare>
                      </>
                    ) : null}
                    {r.charge?.refundable ? (
                      <ActionSquare label="Devolver Pix" onClick={() => setAction({ kind: "refund", charge: r.charge! })}>
                        <Undo2 />
                      </ActionSquare>
                    ) : null}
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </div>
      {action ? <ChargeActionDialog key={`${action.kind}:${action.charge.id}`} {...action} onClose={() => setAction(null)} /> : null}
    </>
  );
}
