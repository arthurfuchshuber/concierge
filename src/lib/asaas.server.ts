/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * ASAAS (server-only). Duas partes:
 *  1. extrato (`/v3/financialTransactions`) nas mesmas tabelas dos bancos, para o Gerencial somar sem caminho especial.
 *     Re-sincronizar é idempotente (upsert pelo id `ftn_...`);
 *  2. ações e avisos (Fase 59, 22/12/2026): cobranças, transferências e a situação delas.
 *
 * Cada conta usa a PRÓPRIA chave, cifrada em `host_integration_credentials` (provider `asaas`). A chave de ambiente
 * `ASAAS_API_KEY` é a da empresa que opera a plataforma e só vale para a conta dela: nunca é emprestada a outra conta.
 */
import { providerJson } from "@/lib/provider-http.server";
import { saveIntegrationRawRecords } from "@/lib/integration-raw.server";
import { ASAAS_ITEM_ID } from "@/lib/bank-account-label";

const BASE = "https://api.asaas.com";
export const COMPANY_OWNER_ID = "25239e5b-1a66-46f1-b9a2-829c499cc366";

/** Ids sintéticos por conta. Os da empresa ficam como sempre foram, para não duplicar o extrato já gravado. */
export function asaasIds(owner: string) {
  return owner === COMPANY_OWNER_ID
    ? { item: ASAAS_ITEM_ID, account: "asaas-pj", tx: "asaas_" }
    : { item: `${ASAAS_ITEM_ID}:${owner}`, account: `asaas-pj:${owner}`, tx: `asaas_${owner}_` };
}

async function admin(): Promise<any> {
  return (await import("@/integrations/supabase/client.server")).supabaseAdmin;
}

/** Chave desta conta, ou `null` quando ela não conectou o Asaas. */
export async function asaasKeyFor(owner: string): Promise<string | null> {
  const { data, error } = await (await admin())
    .from("host_integration_credentials")
    .select("api_token_encrypted")
    .eq("owner_id", owner)
    .eq("provider", "asaas")
    .maybeSingle();
  if (error) throw new Error("Não foi possível ler a conexão do Asaas.");
  if (data?.api_token_encrypted) {
    const { decryptToken } = await import("@/lib/whatsapp.server");
    return decryptToken(data.api_token_encrypted as string);
  }
  return owner === COMPANY_OWNER_ID ? (process.env["ASAAS_API_KEY"] ?? null) : null;
}

export async function requireAsaasKey(owner: string): Promise<string> {
  const { data: item } = await (await admin()).from("malvo_items").select("deleted_at").eq("malvo_item_id", asaasIds(owner).item).maybeSingle();
  const key = item?.deleted_at ? null : await asaasKeyFor(owner);
  if (!key) throw new Error("Conecte o Asaas em Integrações antes de cobrar ou pagar por aqui.");
  return key;
}

export function asaasCall(
  key: string,
  method: "GET" | "POST" | "PUT" | "DELETE",
  path: string,
  body?: unknown,
): Promise<Record<string, any>> {
  return providerJson("Asaas", `${BASE}${path}`, { method, headers: { access_token: key, "User-Agent": "ConciergeIA" }, body });
}

/** `activate`: o titular acabou de conectar. Sem isso, conta desconectada não volta a ser lida por um aviso atrasado. */
export async function syncAsaas(opts: { full?: boolean; owner?: string; activate?: boolean } = {}) {
  const db = await admin();
  const owner = opts.owner ?? COMPANY_OWNER_ID;
  const ids = asaasIds(owner);
  const { data: known } = await db.from("malvo_items").select("deleted_at").eq("malvo_item_id", ids.item).maybeSingle();
  if (known?.deleted_at && !opts.activate) return { saved: 0, balance: null, skipped: true as const };
  const key = await asaasKeyFor(owner);
  if (!key) throw new Error("Chave do Asaas não configurada.");
  const asaas = (path: string) => asaasCall(key, "GET", path);
  const now = new Date().toISOString();

  const [info, bal] = await Promise.all([asaas("/v3/myAccount/commercialInfo"), asaas("/v3/finance/balance")]);
  await saveIntegrationRawRecords(owner, "asaas", [
    { entityType: "commercial_info", remoteId: "current", payload: info },
    { entityType: "balance", remoteId: "current", payload: bal },
  ]);

  await db.from("malvo_items").upsert(
    {
      account_owner_id: owner,
      malvo_item_id: ids.item,
      connector_name: "Asaas",
      institution_type: "BUSINESS_BANK",
      status: "UPDATED",
      environment: "asaas_api",
      payload: { source: "asaas", commercialInfo: info },
      last_synced_at: now,
      ...(opts.activate ? { deleted_at: null } : {}),
    },
    { onConflict: "malvo_item_id" },
  );

  const { data: acc } = await db
    .from("malvo_accounts")
    .select("last_tx_sync_at")
    .eq("malvo_account_id", ids.account)
    .maybeSingle();

  await db.from("malvo_accounts").upsert(
    {
      account_owner_id: owner,
      malvo_account_id: ids.account,
      malvo_item_id: ids.item,
      type: "BANK",
      subtype: "CHECKING_ACCOUNT",
      name: "Conta Asaas PJ",
      owner_name: info?.companyName ?? info?.name ?? null,
      tax_number: info?.cpfCnpj ?? null,
      currency_code: "BRL",
      balance: Number(bal?.balance ?? 0),
      balance_updated_at: now,
      balance_payload: bal,
      payload: { source: "asaas" },
      last_synced_at: now,
    },
    { onConflict: "malvo_account_id" },
  );

  // Incremental: recua 10 dias da última sincronização (lançamentos retroativos); 1ª vez = tudo.
  let startDate: string | null = null;
  if (!opts.full && acc?.last_tx_sync_at) {
    const d = new Date(acc.last_tx_sync_at);
    d.setDate(d.getDate() - 10);
    startDate = d.toISOString().slice(0, 10);
  }

  let saved = 0;
  for (let offset = 0; ; offset += 100) {
    const q = `limit=100&offset=${offset}${startDate ? `&startDate=${startDate}` : ""}`;
    const page = await asaas(`/v3/financialTransactions?${q}`);
    const list: any[] = Array.isArray(page?.data) ? page.data : [];
    if (list.length) {
      const rows = list.map((t) => {
        const v = Number(t.value ?? 0);
        return {
          account_owner_id: owner,
          malvo_transaction_id: `${ids.tx}${t.id}`,
          malvo_account_id: ids.account,
          malvo_item_id: ids.item,
          date: `${t.date}T12:00:00-03:00`,
          amount: v,
          type: v >= 0 ? "CREDIT" : "DEBIT",
          status: "POSTED",
          description: t.description ?? t.type,
          description_raw: t.description ?? null,
          currency_code: "BRL",
          balance_after: t.balance ?? null,
          category: t.type ?? null,
          // Cobrança paga pela própria empresa = dinheiro mudando de conta (não é receita).
          category_id: owner === COMPANY_OWNER_ID && /fuchshuber this tecnologia/i.test(String(t.description ?? "")) ? "04000000" : null,
          provider_id: t.id,
          payload: { source: "asaas", ...t },
          deleted_at: null,
        };
      });
      const { error } = await db.from("malvo_transactions").upsert(rows, { onConflict: "malvo_transaction_id" });
      if (error) throw new Error(error.message);
      await saveIntegrationRawRecords(owner, "asaas", list.map((t) => ({ entityType: "financial_transaction", remoteId: String(t.id), payload: t })));
      saved += rows.length;
    }
    if (!page?.hasMore) break;
  }

  await db.from("malvo_accounts").update({ last_tx_sync_at: now }).eq("malvo_account_id", ids.account);
  return { saved, balance: Number(bal?.balance ?? 0) };
}

// ── Situação de cobranças e transferências (Fase 59) ─────────────────────────

const PAID = new Set(["RECEIVED", "RECEIVED_IN_CASH", "CONFIRMED"]);
const NOT_PAID = new Set(["PENDING", "OVERDUE", "AWAITING_RISK_ANALYSIS"]);
const TRANSFER_FINAL = new Set(["DONE", "FAILED", "CANCELLED"]);

/**
 * Próxima situação de uma cobrança. Aviso repetido ou fora de ordem nunca faz a cobrança andar para trás: paga não volta
 * a pendente, excluída só volta com o aviso de restauração e estornada não muda.
 */
export function nextChargeStatus(current: string, event: string, incoming: string | null): string {
  if (event === "PAYMENT_DELETED") return PAID.has(current) || current === "REFUNDED" ? current : "DELETED";
  if (!incoming) return current;
  if (current === "DELETED") return event === "PAYMENT_RESTORED" ? incoming : current;
  if (current === "REFUNDED") return current;
  if (event === "PAYMENT_RECEIVED_IN_CASH_UNDONE") return incoming;
  if (PAID.has(current) && NOT_PAID.has(incoming)) return current;
  if (current !== "CONFIRMED" && PAID.has(current) && incoming === "CONFIRMED") return current;
  return incoming;
}

export function nextTransferStatus(current: string, incoming: string | null): string {
  if (!incoming || TRANSFER_FINAL.has(current)) return current;
  if (current === "BANK_PROCESSING" && incoming === "PENDING") return current;
  return incoming;
}

const text = (v: unknown) => (typeof v === "string" && v ? v : null);
const OUR_REF = /^cia:([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i;

/** Campos que a cobrança do Asaas traz e a tabela guarda. */
export function chargeFields(p: Record<string, any>) {
  return {
    asaas_payment_id: String(p.id),
    customer_id: String(p.customer ?? ""),
    billing_type: String(p.billingType ?? "UNDEFINED"),
    value: Number(p.value ?? 0),
    net_value: p.netValue == null ? null : Number(p.netValue),
    due_date: String(p.dueDate ?? p.originalDueDate ?? p.dateCreated ?? new Date().toISOString().slice(0, 10)),
    description: text(p.description),
    invoice_url: text(p.invoiceUrl),
    bank_slip_url: text(p.bankSlipUrl),
  };
}

/** Guarda o conteúdo do fornecedor sem perder o que é nosso (de quem é a cobrança ou o pagamento). */
export function mergePayload(previous: unknown, remote: Record<string, any>) {
  const ours = previous && typeof previous === "object" ? (previous as Record<string, unknown>).conciergeia : undefined;
  return { ...remote, ...(ours ? { conciergeia: ours } : {}) };
}

const CHARGE_LABEL: Record<string, string> = {
  PENDING: "aguardando pagamento", RECEIVED: "recebida", CONFIRMED: "paga", RECEIVED_IN_CASH: "recebida em dinheiro",
  OVERDUE: "vencida", REFUNDED: "estornada", DELETED: "cancelada",
};
const TRANSFER_LABEL: Record<string, string> = { PENDING: "agendada", BANK_PROCESSING: "em processamento no banco", DONE: "concluída", FAILED: "não concluída", CANCELLED: "cancelada" };
const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

/** Linha do tempo do cadastro ligado à cobrança ou à transferência. */
export async function stakeholderNote(owner: string, who: { type?: unknown; id?: unknown } | null, message: string, metadata: Record<string, unknown>, by: string | null, source: "asaas" | "btg" = "asaas") {
  if (!who?.id || (who.type !== "owner" && who.type !== "provider")) return;
  const { error } = await (await admin()).from("stakeholder_events").insert({
    account_owner_id: owner, stakeholder_type: who.type, stakeholder_id: who.id, kind: source, message,
    metadata: { source, ...metadata, at: new Date().toISOString() }, created_by: by,
  });
  if (error) console.error(`[${source}] linha do tempo não registrada`, error.code);
}

type Applied = { kind: "charge" | "transfer"; id: string; status: string; changed: boolean } | null;

/**
 * Leva a cobrança ou transferência para a situação informada pelo Asaas. Acha a linha pelo id do Asaas ou pela nossa
 * referência (o aviso pode chegar antes de a criação terminar de gravar). O que nasceu direto no Asaas também entra.
 * `trusted`: resposta de consulta feita agora, que vale mais do que a ordem dos avisos.
 */
export async function applyAsaasMovement(
  owner: string,
  kind: "charge" | "transfer",
  event: string,
  remote: Record<string, any>,
  opts: { trusted?: boolean } = {},
): Promise<Applied> {
  if (!remote?.id) return null;
  const db = await admin();
  const table = kind === "charge" ? "asaas_charges" : "asaas_transfers";
  const remoteCol = kind === "charge" ? "asaas_payment_id" : "asaas_transfer_id";
  const ref = OUR_REF.exec(String(remote.externalReference ?? ""))?.[1] ?? null;
  const incoming = kind === "charge" && remote.deleted === true ? "DELETED" : text(remote.status);

  for (let attempt = 0; attempt < 3; attempt++) {
    const find = async (col: string, value: string) => {
      const { data, error } = await db.from(table).select("*").eq("account_owner_id", owner).eq(col, value).maybeSingle();
      if (error) throw new Error("asaas_read_failed");
      return data as Record<string, any> | null;
    };
    const row = (await find(remoteCol, String(remote.id))) ?? (ref ? await find("id", ref) : null);
    if (!row) {
      const status = incoming ?? "PENDING";
      const { error } = await db.from(table).insert(
        kind === "charge"
          ? { account_owner_id: owner, ...chargeFields(remote), status, payload: remote }
          : {
              account_owner_id: owner, asaas_transfer_id: String(remote.id), value: Number(remote.value ?? 0),
              net_value: remote.netValue == null ? null : Number(remote.netValue), operation_type: String(remote.operationType ?? "PIX"),
              schedule_date: text(remote.scheduleDate), status, payload: remote,
              ...(status === "DONE" ? { confirmed_at: new Date().toISOString() } : {}),
            },
      );
      if (error?.code === "23505") continue; // outro aviso criou a linha agora: relê e aplica
      if (error) throw new Error("asaas_write_failed");
      return { kind, id: String(remote.id), status, changed: true };
    }
    // Linha nossa ainda sem id do Asaas: qualquer situação vinda de lá é a primeira de verdade.
    const fresh = String(row[remoteCol]).startsWith("pend_") || ["CREATING", "UNKNOWN"].includes(row.status);
    const next = opts.trusted || fresh
      ? (incoming ?? row.status)
      : kind === "charge" ? nextChargeStatus(row.status, event, incoming) : nextTransferStatus(row.status, incoming);
    const fields = kind === "charge"
      ? { ...chargeFields(remote), updated_at: new Date().toISOString() }
      : { asaas_transfer_id: String(remote.id), ...(remote.netValue == null ? {} : { net_value: Number(remote.netValue) }) };
    const { data: done, error } = await db
      .from(table)
      .update({
        ...fields, status: next, payload: mergePayload(row.payload, remote),
        ...(kind === "transfer" && next === "DONE" && !row.confirmed_at ? { confirmed_at: new Date().toISOString() } : {}),
      })
      .eq("id", row.id).eq("account_owner_id", owner).eq("status", row.status)
      .select("id");
    if (error) throw new Error("asaas_write_failed");
    if (!done?.length) continue; // mudou no meio: relê
    if (next !== row.status && !fresh) {
      const ours = row.payload?.conciergeia as { stakeholder_type?: string; stakeholder_id?: string } | undefined;
      const who = kind === "charge" ? { type: ours?.stakeholder_type, id: ours?.stakeholder_id } : { type: row.stakeholder_type, id: row.stakeholder_id };
      const label = kind === "charge" ? CHARGE_LABEL[next] : TRANSFER_LABEL[next];
      await stakeholderNote(owner, who, `${kind === "charge" ? "Cobrança" : "Transferência"} de ${brl(Number(row.value))} ${label ?? "atualizada"}.`, { event, status: next, previous_status: row.status, record_id: row.id }, null);
    }
    return { kind, id: row.id, status: next, changed: next !== row.status };
  }
  throw new Error("asaas_conflict");
}

/** Um aviso do Asaas: cofre bruto, situação e extrato recente. Repetir o mesmo aviso não muda nada. */
export async function applyAsaasEvent(owner: string, body: Record<string, any>): Promise<Applied> {
  const event = String(body?.event ?? "");
  const kind = body?.payment ? "charge" : body?.transfer ? "transfer" : null;
  const remote = (body?.payment ?? body?.transfer ?? null) as Record<string, any> | null;
  await saveIntegrationRawRecords(owner, "asaas", [
    { entityType: "event", remoteId: String(body?.id ?? `${event}:${remote?.id ?? "sem-id"}`), payload: body },
    ...(remote?.id ? [{ entityType: kind === "charge" ? "payment" : "transfer", remoteId: String(remote.id), payload: remote }] : []),
  ]);
  return kind && remote ? applyAsaasMovement(owner, kind, event, remote) : null;
}

/** Marca o último aviso recebido: é o que faz as telas abertas relerem os dados sozinhas. */
export async function touchIntegration(owner: string, provider: string) {
  await (await admin()).from("host_integration_credentials").update({ webhook_last_event_at: new Date().toISOString() }).eq("owner_id", owner).eq("provider", provider);
}
