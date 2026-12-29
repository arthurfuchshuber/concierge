/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Integração Open Finance via Malvo (somente leitura).
 *
 * - Credenciais (`MALVO_CLIENT_ID`/`MALVO_CLIENT_SECRET`) ficam só no servidor;
 *   o navegador recebe apenas o `connectToken` (30 min) para abrir o widget.
 * - Tudo que o Malvo devolve é guardado sem filtro em `malvo_raw_records`
 *   (upsert por entity_type+malvo_id); tabelas normalizadas são derivadas.
 * - Webhooks são a fonte da verdade: o recebedor só valida/enfileira e a fila
 *   (`malvo_webhook_events`) é drenada aqui, sem polling em intervalo fixo.
 */
// Comparação canônica em tempo constante (Fase 6, 08/12/2026): sem cópia local.
import { safeEqual } from "@/lib/cron-auth.server";
import { openCardBill, todayInBrazil, type CardBillLike, type OpenCardBill } from "@/lib/bank-card-bill";
import { addMonths, cardForecast, type CardBillRef, type CardTxLike } from "@/lib/bank-card-forecast";
import { bankReturnUrl } from "@/lib/bank-return";
import { acceptsConnector, connectorTypesFor, malvoClientUserId, parseMalvoClientUserId, PERSONAL_BANK_TYPE, type BankScope } from "@/lib/bank-scope";

const BASE = "https://api.malvo.io";

let cachedKey: { key: string; exp: number } | null = null;

async function getApiKey(force = false): Promise<string> {
  if (!force && cachedKey && Date.now() < cachedKey.exp) return cachedKey.key;
  const clientId = process.env["MALVO_CLIENT_ID"];
  const clientSecret = process.env["MALVO_CLIENT_SECRET"];
  if (!clientId || !clientSecret) throw new Error("Integração bancária ainda não configurada.");
  const res = await fetch(`${BASE}/auth`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ clientId, clientSecret }),
  });
  if (!res.ok) throw new Error(`Malvo /auth falhou (${res.status})`);
  const j: any = await res.json();
  // apiKey vale 2h; renovamos com folga de 10 min.
  cachedKey = { key: j.apiKey, exp: Date.now() + 110 * 60_000 };
  return j.apiKey;
}

export async function malvoFetch(path: string, init: RequestInit = {}, retry = true): Promise<any> {
  const key = await getApiKey();
  const res = await fetch(`${BASE}${path}`, {
    ...init,
    headers: { "Content-Type": "application/json", "X-API-KEY": key, ...(init.headers ?? {}) },
  });
  // /connect_token responde 403 (não 401) quando a apiKey venceu.
  if ((res.status === 401 || res.status === 403) && retry) {
    await getApiKey(true);
    return malvoFetch(path, init, false);
  }
  if (res.status === 404) return null;
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`Malvo ${path.split("?")[0]} → ${res.status} ${body.slice(0, 200)}`);
  }
  if (res.status === 204) return null;
  return res.json();
}

/**
 * Token da janela do Malvo. O alcance (PJ da empresa × PF da pessoa, `bank-scope.ts`) vai no filtro de instituições
 * e no pedido de conexão guardado AQUI (`recordConnectIntent`): o Malvo não devolve `clientUserId` na conexão nem
 * nos avisos (conferido em 29/12/2026), então quem diz de quem é a conexão nova é o nosso próprio registro.
 * `returnOrigin` (endereço do próprio app, já validado por `bankReturnOrigin`): registra em `oauthRedirectUri` para
 * onde o banco devolve a pessoa ao fim da autorização; sem ele o Malvo para na página dele ("pode fechar esta janela").
 */
export async function createConnectToken(ownerId: string, itemId?: string, scope: BankScope = "pj", returnOrigin?: string | null) {
  const webhookUrl = process.env["MALVO_WEBHOOK_URL"] ?? "https://conciergeia.app/api/public/webhooks/malvo";
  const connectorTypes = connectorTypesFor(scope);
  const options: Record<string, unknown> = { clientUserId: malvoClientUserId(scope, ownerId), webhookUrl, avoidDuplicates: true, connectorTypes };
  if (returnOrigin) options["oauthRedirectUri"] = bankReturnUrl(returnOrigin, scope);
  const body: any = { ...options, options };
  if (itemId) body.itemId = itemId;
  // Sem o pedido guardado a conexão nova ficaria sem dono: nesse caso a janela nem abre.
  else await recordConnectIntent({ scope, userId: ownerId });
  const j = await malvoFetch("/connect_token", { method: "POST", body: JSON.stringify(body) });
  return j?.accessToken as string;
}

// ------------------------------------------------------------------ armazenamento

async function admin() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

async function saveRaw(
  owner: string | null,
  entity_type: string,
  rows: any[],
  opts: { idKey?: string; parent?: string | null; itemId?: string | null; source?: string } = {},
) {
  const list = rows.filter((r) => r && (r[opts.idKey ?? "id"] ?? opts.parent));
  if (!list.length) return;
  const db = await admin();
  const now = new Date().toISOString();
  for (let i = 0; i < list.length; i += 200) {
    const chunk = list.slice(i, i + 200).map((r) => ({
      account_owner_id: owner,
      entity_type,
      malvo_id: String(r[opts.idKey ?? "id"] ?? opts.parent),
      parent_id: opts.parent ?? null,
      malvo_item_id: opts.itemId ?? null,
      payload: r,
      source: opts.source ?? "sync",
      last_synced_at: now,
    }));
    const { error } = await db.from("malvo_raw_records").upsert(chunk as never, { onConflict: "entity_type,malvo_id" });
    if (error) console.error("[malvo-raw]", entity_type, error.message);
  }
}

const num = (v: any) => (v === null || v === undefined || v === "" ? null : Number(v));

async function pageAll(path: string): Promise<any[]> {
  const out: any[] = [];
  let page = 1;
  let totalPages = 1;
  const sep = path.includes("?") ? "&" : "?";
  do {
    const j = await malvoFetch(`${path}${sep}page=${page}&pageSize=500`);
    if (!j) break;
    if (Array.isArray(j)) return j;
    out.push(...(j.results ?? []));
    totalPages = j.totalPages ?? 1;
    page++;
  } while (page <= totalPages && page < 200);
  return out;
}

// ------------------------------------------------------------------ de quem é a conexão nova

type BankClaim = { scope: BankScope; userId: string };

const INTENT = "connect_intent";
const REFUSED = "connect_refused";
/** O token da janela vale 30 min: a conexão só pode nascer de um pedido feito nesse intervalo (mais a folga de relógio). */
const INTENT_WINDOW_MS = 32 * 60_000;
const INTENT_SKEW_MS = 2 * 60_000;

const sameClaim = (a: BankClaim, b: BankClaim) => a.scope === b.scope && a.userId === b.userId;

/** Pedido de conexão: quem abriu a janela, em qual alcance e quando. Guardado em `malvo_raw_records` (sem tabela nova). */
async function recordConnectIntent(claim: BankClaim) {
  const db = await admin();
  const now = new Date().toISOString();
  const { error } = await db.from("malvo_raw_records").upsert(
    { account_owner_id: claim.userId, entity_type: INTENT, malvo_id: crypto.randomUUID(), payload: { scope: claim.scope, userId: claim.userId, createdAt: now }, source: "connect", last_synced_at: now } as never,
    { onConflict: "entity_type,malvo_id" },
  );
  if (error) throw new Error("Não foi possível iniciar a conexão com o banco. Tente novamente.");
}

/** Pedidos de conexão vivos quando a conexão nasceu no Malvo (um por pessoa e alcance). */
async function connectIntentsFor(item: any): Promise<BankClaim[]> {
  const db = await admin();
  const parsed = Date.parse(String(item?.createdAt ?? ""));
  const born = Number.isFinite(parsed) ? parsed : Date.now();
  const { data } = await db
    .from("malvo_raw_records")
    .select("payload")
    .eq("entity_type", INTENT)
    .gte("last_synced_at", new Date(born - INTENT_WINDOW_MS).toISOString())
    .lte("last_synced_at", new Date(born + INTENT_SKEW_MS).toISOString());
  const out: BankClaim[] = [];
  for (const r of (data ?? []) as Array<{ payload: any }>) {
    const scope: BankScope = r.payload?.scope === "pf" ? "pf" : "pj";
    const claim = parseMalvoClientUserId(malvoClientUserId(scope, String(r.payload?.userId ?? "")));
    if (claim && !out.some((c) => sameClaim(c, claim))) out.push(claim);
  }
  return out;
}

/** Quem pediu esta conexão tinha a janela aberta quando ela nasceu? (conferência do retorno da janela) */
export async function holdsConnectIntent(claim: BankClaim, item: any) {
  return (await connectIntentsFor(item)).some((c) => sameClaim(c, claim));
}

const digits = (v: unknown) => String(v ?? "").replace(/\D/g, "");

/**
 * Dono de uma conexão NOVA, decidido só no servidor. Ordem: o que o Malvo ou o aviso assinado disserem; senão o
 * pedido de conexão vivo. Um pedido só = é dele (mesmo de outro tipo: aí a conexão é recusada). Vários = o único do
 * tipo da instituição; em conta pessoal ainda empatada, o CPF do titular da conta decide. Sem certeza = sem dono.
 */
async function resolveNewItemOwner(item: any, hint: string | null | undefined): Promise<BankClaim | null> {
  const stated = parseMalvoClientUserId(item?.clientUserId) ?? parseMalvoClientUserId(hint);
  if (stated) return stated;
  const intents = await connectIntentsFor(item);
  if (intents.length === 1) return intents[0] ?? null;
  const fit = intents.filter((c) => acceptsConnector(c.scope, item?.connector?.type));
  if (fit.length === 1) return fit[0] ?? null;
  if (fit.length < 2 || item?.connector?.type !== PERSONAL_BANK_TYPE) return null;
  const accounts = await pageAll(`/accounts?itemId=${encodeURIComponent(item.id)}`).catch(() => []);
  const holders = new Set(accounts.map((a) => digits(a?.taxNumber)).filter((d) => d.length === 11));
  if (!holders.size) return null;
  const db = await admin();
  const { data: people } = await db.from("profiles").select("id, cpf").in("id", fit.map((c) => c.userId));
  const match = fit.filter((c) => ((people ?? []) as Array<{ id: string; cpf: string | null }>).some((p) => p.id === c.userId && holders.has(digits(p.cpf))));
  return match.length === 1 ? (match[0] ?? null) : null;
}

// ------------------------------------------------------------------ sincronização

async function upsertItem(owner: string, item: any) {
  const db = await admin();
  await db.from("malvo_items").upsert(
    {
      account_owner_id: owner,
      malvo_item_id: item.id,
      connector_id: item.connector?.id != null ? String(item.connector.id) : null,
      connector_name: item.connector?.name ?? null,
      institution_type: item.connector?.type ?? null,
      status: item.status ?? null,
      execution_status: item.executionStatus ?? null,
      status_detail: item.statusDetail ?? null,
      consent_expires_at: item.consentExpiresAt ?? null,
      last_updated_at: item.lastUpdatedAt ?? null,
      next_auto_sync_at: item.nextAutoSyncAt ?? null,
      environment: item.connector?.isSandbox ? "SANDBOX" : "PRODUCTION",
      payload: item,
      deleted_at: null,
      last_synced_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    } as never,
    { onConflict: "malvo_item_id" },
  );
}

async function syncTransactions(owner: string, itemId: string, acc: any, lastSync: string | null) {
  const db = await admin();
  const passes: string[] = [];
  if (!lastSync) passes.push("");
  else {
    passes.push(`&createdAtFrom=${encodeURIComponent(new Date(lastSync).toISOString())}`);
    // Atualizações (PENDING → POSTED) acontecem nos dias recentes.
    const from = new Date(Date.now() - 20 * 86400_000).toISOString().slice(0, 10);
    passes.push(`&dateFrom=${from}`);
  }
  const startedAt = new Date().toISOString();
  let count = 0;
  for (const filter of passes) {
    let after: string | null = null;
    for (let guard = 0; guard < 500; guard++) {
      const q: string = `/v2/transactions?accountId=${encodeURIComponent(acc.id)}${filter}${after ? `&after=${encodeURIComponent(after)}` : ""}`;
      const j = await malvoFetch(q);
      const results: any[] = j?.results ?? [];
      if (results.length) {
        await saveRaw(owner, "transaction", results, { parent: null, itemId });
        const rows = results.map((t) => ({
          account_owner_id: owner,
          malvo_transaction_id: t.id,
          malvo_account_id: t.accountId ?? acc.id,
          malvo_item_id: itemId,
          date: t.date ?? null,
          amount: num(t.amount),
          type: t.type ?? null,
          status: t.status ?? null,
          description: t.description ?? null,
          description_raw: t.descriptionRaw ?? null,
          currency_code: t.currencyCode ?? null,
          balance_after: num(t.balance),
          category: t.category ?? null,
          category_id: t.categoryId != null ? String(t.categoryId) : null,
          provider_code: t.providerCode ?? null,
          provider_id: t.providerId ?? null,
          payment_data: t.paymentData ?? null,
          credit_card_metadata: t.creditCardMetadata ?? null,
          merchant: t.merchant ?? null,
          payload: t,
          malvo_created_at: t.createdAt ?? null,
          malvo_updated_at: t.updatedAt ?? null,
          deleted_at: null,
          updated_at: new Date().toISOString(),
        }));
        const { error } = await db.from("malvo_transactions").upsert(rows as never, { onConflict: "malvo_transaction_id" });
        if (error) throw new Error(`malvo_transactions: ${error.message}`);
        count += rows.length;
      }
      const next: string | null = j?.next ?? null;
      if (!next) break;
      after = new URLSearchParams(next.replace(/^\?/, "")).get("after");
      if (!after) break;
    }
  }
  await db.from("malvo_accounts").update({ last_tx_sync_at: startedAt } as never).eq("malvo_account_id", acc.id);
  return count;
}

/** Fatura guardada junto do saldo, reaproveitada quando a leitura das faturas falha. */
function keptBill(balancePayload: unknown): OpenCardBill | null {
  const b = (balancePayload as { bill?: unknown } | null)?.bill;
  return b && typeof b === "object" ? openCardBill([b as CardBillLike], "0000-00-00") : null;
}

/**
 * Ciclo aberto do cartão (`bank-card-forecast.ts`): soma do que o banco já lançou e ainda não faturou, guardada em
 * `balance_payload.forecast`. Lê os lançamentos já gravados; nunca altera valor nem fatura. Falha = nada muda.
 */
export async function storeCardForecast(accountId: string, bills: readonly CardBillRef[], today: string = todayInBrazil()) {
  const db = await admin();
  const from = addMonths(today, -4);
  const txs: CardTxLike[] = [];
  let last = "";
  for (let guard = 0; guard < 50; guard++) {
    const { data, error } = await db
      .from("malvo_transactions")
      .select("malvo_transaction_id, date, amount, type, category_id, credit_card_metadata")
      .eq("malvo_account_id", accountId)
      .is("deleted_at", null)
      .gte("date", from)
      .gt("malvo_transaction_id", last)
      .order("malvo_transaction_id")
      .limit(1000);
    if (error) {
      console.warn("[malvo] ciclo aberto do cartão não calculado", { accountId, motivo: error.message });
      return null;
    }
    const rows = (data ?? []) as Array<Record<string, any>>;
    for (const r of rows) {
      txs.push({ date: r["date"], amount: r["amount"], type: r["type"], categoryId: r["category_id"], billId: r["credit_card_metadata"]?.billId, billPostDate: r["credit_card_metadata"]?.billPostDate });
    }
    if (rows.length < 1000) break;
    last = String(rows[rows.length - 1]?.["malvo_transaction_id"] ?? "");
    if (!last) break;
  }
  const forecast = cardForecast(bills, txs, today);
  const { data: row } = await db.from("malvo_accounts").select("balance_payload").eq("malvo_account_id", accountId).maybeSingle();
  const { forecast: _old, ...rest } = (((row as any)?.balance_payload ?? {}) as Record<string, unknown>);
  const next = forecast ? { ...rest, forecast } : rest;
  await db.from("malvo_accounts").update({ balance_payload: Object.keys(next).length ? next : null } as never).eq("malvo_account_id", accountId);
  return forecast;
}

/** Puxa 100% dos dados de uma conexão: item, contas, saldos, transações, faturas, investimentos, empréstimos e identidade. */
export async function syncMalvoItem(itemId: string, ownerHint?: string | null, opts: { only?: BankClaim } = {}) {
  const db = await admin();
  const item = await malvoFetch(`/items/${encodeURIComponent(itemId)}`);
  if (!item) {
    await db.from("malvo_items").update({ deleted_at: new Date().toISOString() } as never).eq("malvo_item_id", itemId);
    return { deleted: true };
  }
  const { data: existing } = await db.from("malvo_items").select("account_owner_id").eq("malvo_item_id", itemId).maybeSingle();
  // Conexão já guardada mantém o dono. Conexão nova: dono e alcance (PJ × PF) saem de `resolveNewItemOwner`.
  const claim = existing ? null : await resolveNewItemOwner(item, ownerHint);
  if (claim && opts.only && !sameClaim(claim, opts.only)) return { skipped: true as const };
  if (claim && !acceptsConnector(claim.scope, item.connector?.type)) {
    // Instituição de outro tipo (pessoa física na janela da empresa, ou o contrário): nada é guardado aqui e a
    // autorização é encerrada no Malvo, para não ficar um consentimento que ninguém vê.
    console.warn("[malvo] conexão recusada: instituição fora do alcance", { itemId, scope: claim.scope, type: item.connector?.type ?? null });
    await malvoFetch(`/items/${encodeURIComponent(itemId)}`, { method: "DELETE" }).catch((e) => console.warn("[malvo] falha ao encerrar a conexão recusada", (e as Error).message));
    // Marca a recusa para a tela de quem pediu avisar, mesmo sem o retorno da janela.
    const now = new Date().toISOString();
    await db.from("malvo_raw_records").upsert(
      { account_owner_id: claim.userId, entity_type: REFUSED, malvo_id: itemId, payload: { scope: claim.scope, userId: claim.userId, type: item.connector?.type ?? null }, source: "connect", last_synced_at: now } as never,
      { onConflict: "entity_type,malvo_id" },
    );
    return { refused: true as const };
  }
  const owner = existing?.account_owner_id ?? claim?.userId ?? null;
  if (!owner || !/^[0-9a-f-]{36}$/i.test(owner)) throw new Error("Conexão sem empresa vinculada.");

  await upsertItem(owner, item);
  await saveRaw(owner, "item", [item], { itemId });

  const accounts = await pageAll(`/accounts?itemId=${encodeURIComponent(itemId)}`);
  await saveRaw(owner, "account", accounts, { itemId });
  let txCount = 0;
  for (const acc of accounts) {
    const balance = await malvoFetch(`/accounts/${encodeURIComponent(acc.id)}/balance`).catch(() => null);
    if (balance) await saveRaw(owner, "account_balance", [balance], { parent: acc.id, idKey: "__none", itemId });
    // Faturas do cartão: lidas ANTES de gravar a conta, porque o valor mostrado no cartão é o da fatura a vencer.
    const isCard = acc.type === "CREDIT" || acc.subtype === "CREDIT_CARD";
    // Leitura das faturas que falha NÃO é "cartão sem fatura": mantém a fatura e o ciclo já guardados (em 29/12/2026
    // uma falha dessas devolveu o cartão do BTG ao saldo do Malvo, R$ 4.147,69, no lugar da fatura).
    const billsRead: any[] | null = isCard
      ? await pageAll(`/bills?accountId=${encodeURIComponent(acc.id)}`).catch((e) => {
          console.warn("[malvo] faturas do cartão não lidas; mantida a fatura guardada", { accountId: acc.id, motivo: (e as Error).message });
          return null;
        })
      : [];
    const bills = billsRead ?? [];
    if (bills.length) await saveRaw(owner, "bill", bills, { itemId });
    const { data: prev } = await db.from("malvo_accounts").select("last_tx_sync_at, balance_payload").eq("malvo_account_id", acc.id).maybeSingle();
    const kept = billsRead === null ? keptBill((prev as any)?.balance_payload) : null;
    const bill = isCard ? (billsRead === null ? kept : openCardBill(bills, todayInBrazil())) : null;
    const keptForecast = billsRead === null ? ((prev as any)?.balance_payload?.forecast ?? null) : null;
    await db.from("malvo_accounts").upsert(
      {
        account_owner_id: owner,
        malvo_account_id: acc.id,
        malvo_item_id: itemId,
        type: acc.type ?? null,
        subtype: acc.subtype ?? null,
        name: acc.name ?? null,
        marketing_name: acc.marketingName ?? null,
        number: acc.number ?? null,
        owner_name: acc.owner ?? null,
        tax_number: acc.taxNumber ?? null,
        currency_code: acc.currencyCode ?? null,
        // Cartão com fatura a vencer mostra o valor da fatura; o saldo informado pelo Malvo fica em `balance_payload`.
        balance: bill ? bill.totalAmount : num(balance?.balance ?? acc.balance),
        balance_updated_at: balance?.updateDateTime ?? acc.balanceUpdatedAt ?? null,
        balance_payload: bill || keptForecast ? { ...(balance ?? {}), ...(bill ? { bill } : {}), ...(keptForecast ? { forecast: keptForecast } : {}) } : (balance ?? null),
        credit_data: acc.creditData ?? null,
        bank_data: acc.bankData ?? null,
        payload: acc,
        last_synced_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      } as never,
      { onConflict: "malvo_account_id" },
    );
    txCount += await syncTransactions(owner, itemId, acc, (prev as any)?.last_tx_sync_at ?? null);
    if (isCard && billsRead !== null) await storeCardForecast(acc.id, bills);
  }

  const investments = await pageAll(`/investments?itemId=${encodeURIComponent(itemId)}`).catch(() => []);
  await saveRaw(owner, "investment", investments, { itemId });
  for (const inv of investments) {
    const movs = await pageAll(`/investments/${encodeURIComponent(inv.id)}/transactions`).catch(() => []);
    await saveRaw(owner, "investment_transaction", movs, { parent: inv.id, itemId });
  }
  const loans = await pageAll(`/loans?itemId=${encodeURIComponent(itemId)}`).catch(() => []);
  await saveRaw(owner, "loan", loans, { itemId });
  const identity = await malvoFetch(`/identity?itemId=${encodeURIComponent(itemId)}`).catch(() => null);
  if (identity) {
    await saveRaw(owner, "identity", [identity], { parent: itemId, idKey: "__none", itemId });
    await db.from("malvo_items").update({ identity } as never).eq("malvo_item_id", itemId);
  }
  const consents = await pageAll(`/consents?itemId=${encodeURIComponent(itemId)}`).catch(() => []);
  await saveRaw(owner, "consent", consents, { itemId });

  return { accounts: accounts.length, transactions: txCount, investments: investments.length, loans: loans.length };
}

/**
 * Reserva da tela que espera a conexão: se o aviso do Malvo chegou e a conexão ainda não foi guardada (fila em nova
 * tentativa), conclui agora as conexões novas DESTA pessoa e deste alcance. Diz também se houve recusa por tipo.
 */
export async function finishPendingConnections(claim: BankClaim, sinceIso: string) {
  const db = await admin();
  const floor = Date.now() - 60 * 60_000;
  const asked = Date.parse(sinceIso);
  const since = new Date(Math.max(Number.isFinite(asked) ? asked : floor, floor)).toISOString();
  const { data: events } = await db.from("malvo_webhook_events").select("malvo_item_id").in("status", ["pending", "failed"]).gte("created_at", since).limit(200);
  const ids = [...new Set(((events ?? []) as Array<{ malvo_item_id: string | null }>).map((e) => e.malvo_item_id).filter((v): v is string => !!v))];
  if (ids.length) {
    const { data: known } = await db.from("malvo_items").select("malvo_item_id").in("malvo_item_id", ids);
    const stored = new Set(((known ?? []) as Array<{ malvo_item_id: string }>).map((k) => k.malvo_item_id));
    for (const id of ids.filter((v) => !stored.has(v)).slice(0, 5)) {
      // Conexão ainda sem dono certo fica para a próxima tentativa; nunca derruba a espera da tela.
      await syncMalvoItem(id, null, { only: claim }).catch((e) => console.warn("[malvo] conexão ainda sem dono", { itemId: id, motivo: (e as Error).message }));
    }
  }
  const { data: refusals } = await db.from("malvo_raw_records").select("payload").eq("entity_type", REFUSED).eq("account_owner_id", claim.userId).gte("last_synced_at", since);
  const refused = ((refusals ?? []) as Array<{ payload: any }>).some((r) => (r.payload?.scope === "pf" ? "pf" : "pj") === claim.scope);
  return { refused };
}

// ------------------------------------------------------------------ webhooks

function hex(buf: ArrayBuffer) {
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** HMAC-SHA256 de `{t}.{corpo cru}` com o signing secret (incluindo `whsec_`), janela de 5 min. */
export async function verifyMalvoSignature(rawBody: string, header: string | null, secrets: string[], nowSec = Math.floor(Date.now() / 1000)) {
  if (!header || !secrets.length) return false;
  const parts = header.split(",").map((p) => p.trim());
  const t = parts.find((p) => p.startsWith("t="))?.slice(2);
  const sigs = parts.filter((p) => p.startsWith("v1=")).map((p) => p.slice(3).toLowerCase());
  if (!t || !sigs.length || !/^\d+$/.test(t)) return false;
  if (Math.abs(nowSec - Number(t)) > 300) return false;
  const enc = new TextEncoder();
  for (const secret of secrets) {
    const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
    const expected = hex(await crypto.subtle.sign("HMAC", key, enc.encode(`${t}.${rawBody}`)));
    if (sigs.some((s) => safeEqual(s, expected))) return true;
  }
  return false;
}

export async function enqueueMalvoEvent(evt: any) {
  const db = await admin();
  const { error } = await db.from("malvo_webhook_events").insert({
    event_id: String(evt.eventId),
    event: String(evt.event),
    malvo_item_id: evt.itemId ?? null,
    client_user_id: evt.clientUserId ?? null,
    payload: evt,
  } as never);
  // 23505 = já recebido (reentrega): no-op.
  if (error && error.code !== "23505") throw error;
}

async function handleEvent(evt: any) {
  const db = await admin();
  const name: string = evt.event;
  if (name === "transactions/deleted") {
    const ids: string[] = evt.transactionIds ?? [];
    if (ids.length)
      await db.from("malvo_transactions").update({ deleted_at: new Date().toISOString() } as never).in("malvo_transaction_id", ids);
    return;
  }
  if (name === "item/deleted") {
    if (evt.itemId) await db.from("malvo_items").update({ deleted_at: new Date().toISOString() } as never).eq("malvo_item_id", evt.itemId);
    return;
  }
  if (evt.itemId) await syncMalvoItem(evt.itemId, evt.clientUserId || null);
}

/** Drena a fila de avisos (até ~40 s), com retentativa exponencial. */
export async function processMalvoQueue(budgetMs = 40_000) {
  const db = await admin();
  const start = Date.now();
  const { data: rows } = await db
    .from("malvo_webhook_events")
    .select("id, payload, attempts, malvo_item_id")
    .eq("status", "pending")
    .lte("next_attempt_at", new Date().toISOString())
    .order("created_at", { ascending: true })
    .limit(20);
  let done = 0;
  const syncedItems = new Set<string>();
  for (const r of rows ?? []) {
    if (Date.now() - start > budgetMs) break;
    const evt: any = r.payload;
    try {
      // Vários avisos do mesmo banco na mesma rodada → uma sincronização só.
      const key = evt.itemId && evt.event !== "transactions/deleted" ? String(evt.itemId) : null;
      if (!key || !syncedItems.has(key)) await handleEvent(evt);
      if (key) syncedItems.add(key);
      await db.from("malvo_webhook_events").update({ status: "done", processed_at: new Date().toISOString(), last_error: null } as never).eq("id", r.id);
      done++;
    } catch (err: any) {
      const attempts = (r.attempts ?? 0) + 1;
      await db
        .from("malvo_webhook_events")
        .update({
          attempts,
          status: attempts >= 8 ? "failed" : "pending",
          last_error: String(err?.message ?? err).slice(0, 500),
          next_attempt_at: new Date(Date.now() + Math.min(60, 2 ** attempts) * 60_000).toISOString(),
        } as never)
        .eq("id", r.id);
    }
  }
  return { processed: done };
}
