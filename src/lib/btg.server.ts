/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * BTG PACTUAL EMPRESAS (server-only, Fase 60, 23/12/2026): autorização BTG Id, contas, saldos, extrato, situação de
 * cobranças e pagamentos, e avisos.
 *
 * Endereços, escopos e campos seguem a documentação oficial do banco (developers.empresas.btgpactual.com). Três fatos dela
 * que moldam este arquivo:
 *  - o token vale 24 h e a renovação vale 10 dias: sem uso por 10 dias a conexão cai, por isso `renewIdleBtgTokens`;
 *  - o aviso é autenticado por `Authorization: Bearer <segredo do aviso>`, não por assinatura do conteúdo;
 *  - no ambiente de testes as respostas são fixas e de uma empresa fictícia: nada dali entra no financeiro real.
 */
import { createHash, createHmac, randomBytes } from "node:crypto";
import { safeEqual } from "@/lib/cron-auth.server";
import { ProviderError, kindOfStatus, providerJson, providerMessage } from "@/lib/provider-http.server";
import { saveIntegrationRawRecord, saveIntegrationRawRecords } from "@/lib/integration-raw.server";
import { siteUrl } from "@/lib/site-url";

export type BtgEnvironment = "sandbox" | "production";
export type BtgTokens = {
  accessToken: string;
  refreshToken: string;
  expiresAt: number;
  accountId: string;
  cnpj: string;
  branch?: string;
  number?: string;
  webhookId?: string;
};
export type BtgConnection = { owner: string; environment: BtgEnvironment; tokens: BtgTokens; sealed: string; verified: boolean };
type Row = Record<string, any>;

const NAME = "BTG Pactual";
const HOSTS: Record<BtgEnvironment, { id: string; api: string }> = {
  sandbox: { id: "https://id.sandbox.btgpactual.com/oauth2", api: "https://api.sandbox.empresas.btgpactual.com" },
  production: { id: "https://id.btgpactual.com/oauth2", api: "https://api.empresas.btgpactual.com" },
};
const SCOPES = "openid brn:btg:empresas:banking:accounts brn:btg:empresas:banking:collections brn:btg:empresas:banking:payments";
const WEBHOOK_SCOPE = "brn:btg:empresas:apps:webhooks";
/** Empresa fictícia do ambiente de testes do banco. */
const SANDBOX_CNPJ = "30306294000145";
const RENEW_MARGIN_MS = 300_000;
const STATE_TTL_MS = 10 * 60_000;
const DAY = 86_400_000;
const RECONNECT = "A autorização do BTG Pactual venceu. Conecte de novo em Integrações.";

const admin = async (): Promise<any> => (await import("@/integrations/supabase/client.server")).supabaseAdmin;
const text = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : typeof v === "number" ? String(v) : null);
const num = (v: unknown): number | null => (v === null || v === undefined || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));
const obj = (v: unknown): Row => (v && typeof v === "object" && !Array.isArray(v) ? (v as Row) : {});
const cents = (v: number) => Math.round(v * 100);
const localDay = (at: number) => new Date(at).toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
const nowIso = () => new Date().toISOString();

// ── Autorização (BTG Id) ─────────────────────────────────────────────────────

/** Aplicativo cadastrado no BTG. O de testes pode ser outro; sem ele, vale o principal. */
function btgClient(environment: BtgEnvironment): { id: string; secret: string } | null {
  const env = process.env;
  const id = (environment === "sandbox" && env["BTG_SANDBOX_CLIENT_ID"]) || env["BTG_CLIENT_ID"];
  const secret = (environment === "sandbox" && env["BTG_SANDBOX_CLIENT_SECRET"]) || env["BTG_CLIENT_SECRET"];
  return id && secret ? { id, secret } : null;
}
export const btgConfigured = (environment: BtgEnvironment) => btgClient(environment) !== null;
function requireClient(environment: BtgEnvironment) {
  const client = btgClient(environment);
  if (!client) throw new Error("A conexão com o BTG Pactual ainda não foi liberada nesta instalação.");
  return client;
}

export const btgRedirectUri = () => siteUrl("/api/public/webhooks/btg/callback");
export const btgWebhookUrl = (owner: string) => siteUrl(`/api/public/webhooks/btg?o=${owner}`);
export const BTG_STATE_COOKIE = "btg_autorizacao";
export const newBtgNonce = () => randomBytes(24).toString("base64url");

const signState = (body: string, environment: BtgEnvironment) => createHmac("sha256", `btg-state:${requireClient(environment).secret}`).update(body).digest("base64url");

/**
 * Endereço de autorização no BTG. O `state` leva a conta, o ambiente, a validade e um número único, tudo assinado. O número
 * também fica num cookie de quem começou: sem ele, alguém poderia mandar o link pronto e receber a conta bancária de outra
 * pessoa na própria conta.
 */
export function buildBtgAuthUrl(ownerId: string, environment: BtgEnvironment, nonce: string = newBtgNonce()): string {
  const body = Buffer.from(JSON.stringify({ o: ownerId, e: environment, x: Date.now() + STATE_TTL_MS, n: nonce })).toString("base64url");
  const query = new URLSearchParams({
    response_type: "code",
    client_id: requireClient(environment).id,
    redirect_uri: btgRedirectUri(),
    scope: SCOPES,
    prompt: "login",
    state: `${body}.${signState(body, environment)}`,
  });
  return `${HOSTS[environment].id}/authorize?${query}`;
}

/** Confere assinatura, validade e formato. Qualquer dúvida é `null`. */
export function verifyBtgState(state: string | null): { ownerId: string; environment: BtgEnvironment; nonce: string } | null {
  const [body, signature, extra] = (state ?? "").split(".");
  if (!body || !signature || extra !== undefined || body.length > 1_000) return null;
  try {
    const s = obj(JSON.parse(Buffer.from(body, "base64url").toString("utf8")));
    if (s["e"] !== "sandbox" && s["e"] !== "production") return null;
    if (!safeEqual(signature, signState(body, s["e"]))) return null;
    if (typeof s["o"] !== "string" || typeof s["n"] !== "string" || !(Number(s["x"]) > Date.now())) return null;
    return { ownerId: s["o"], environment: s["e"], nonce: s["n"] };
  } catch {
    /* silent — a malformed state is simply an invalid one */
    return null;
  }
}

async function tokenRequest(environment: BtgEnvironment, form: Record<string, string>): Promise<Row> {
  const client = requireClient(environment);
  let res: Response;
  let raw: string;
  try {
    res = await fetch(`${HOSTS[environment].id}/token`, {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/x-www-form-urlencoded",
        Authorization: `Basic ${Buffer.from(`${client.id}:${client.secret}`).toString("base64")}`,
      },
      body: new URLSearchParams(form).toString(),
      signal: AbortSignal.timeout(20_000),
    });
    raw = await res.text();
  } catch {
    throw new ProviderError(NAME, "unknown", null);
  }
  if (!res.ok) throw new ProviderError(NAME, kindOfStatus(res.status), res.status);
  let body: Row;
  try {
    body = obj(JSON.parse(raw));
  } catch {
    throw new ProviderError(NAME, "unknown", res.status);
  }
  if (!text(body["access_token"])) throw new ProviderError(NAME, "unknown", res.status);
  return body;
}

/** CNPJ da empresa autorizada: o BTG o devolve dentro do token, na chave de cada recurso liberado. */
export function companyFromTokens(body: Row): string | null {
  for (const token of [body["access_token"], body["id_token"]]) {
    if (typeof token !== "string") continue;
    let claims: Row;
    try {
      claims = obj(JSON.parse(Buffer.from(token.split(".")[1] ?? "", "base64url").toString("utf8")));
    } catch {
      /* silent — an opaque token carries no company; the next one is tried */
      continue;
    }
    for (const [key, value] of Object.entries(claims)) {
      if (!/btgpactual\.com\/|btg:empresas/.test(key)) continue;
      const cnpj = /\b\d{14}\b/.exec(typeof value === "string" ? value.replace(/[./-]/g, "") : JSON.stringify(value))?.[0];
      if (cnpj) return cnpj;
    }
  }
  return null;
}

type Granted = { accessToken: string; refreshToken: string; expiresAt: number; cnpj: string | null; metadata: Row };
function granted(body: Row, environment: BtgEnvironment, previousRefresh = ""): Granted {
  const refreshToken = text(body["refresh_token"]) ?? previousRefresh;
  if (!refreshToken) throw new ProviderError(NAME, "unknown", null);
  const { access_token: _a, refresh_token: _r, id_token: _i, ...metadata } = body;
  return {
    accessToken: String(body["access_token"]),
    refreshToken,
    expiresAt: Date.now() + (num(body["expires_in"]) ?? 3_600) * 1_000,
    cnpj: environment === "sandbox" ? SANDBOX_CNPJ : companyFromTokens(body),
    metadata,
  };
}

export async function exchangeBtgCode(code: string, environment: BtgEnvironment): Promise<Granted> {
  return granted(await tokenRequest(environment, { grant_type: "authorization_code", code, redirect_uri: btgRedirectUri() }), environment);
}

export async function refreshBtgToken(refreshToken: string, environment: BtgEnvironment): Promise<Granted> {
  return granted(await tokenRequest(environment, { grant_type: "refresh_token", refresh_token: refreshToken }), environment, refreshToken);
}

export const btgTokenExpiring = (expiresAt: number) => Date.now() >= expiresAt - RENEW_MARGIN_MS;

// ── Conexão guardada ─────────────────────────────────────────────────────────

export async function loadBtgConnection(owner: string): Promise<BtgConnection | null> {
  const { data, error } = await (await admin()).from("host_integration_credentials").select("api_token_encrypted, environment, status, last_verified_at").eq("owner_id", owner).eq("provider", "btg").maybeSingle();
  if (error) throw new Error("Não foi possível ler a conexão do BTG Pactual.");
  if (!data?.api_token_encrypted) return null;
  // Ambiente desconhecido nunca vira produção por omissão.
  if (data.environment !== "sandbox" && data.environment !== "production") throw new Error(RECONNECT);
  const { decryptToken } = await import("@/lib/whatsapp.server");
  return {
    owner,
    environment: data.environment,
    tokens: JSON.parse(decryptToken(data.api_token_encrypted)) as BtgTokens,
    sealed: data.api_token_encrypted,
    verified: !!data.last_verified_at,
  };
}

/** Troca o conteúdo cifrado só se ninguém o trocou antes. `false` = outro pedido chegou primeiro. */
async function replaceTokens(conn: BtgConnection, tokens: BtgTokens, fields: Row = {}): Promise<boolean> {
  const { encryptToken } = await import("@/lib/whatsapp.server");
  const sealed = encryptToken(JSON.stringify(tokens));
  const { data, error } = await (await admin())
    .from("host_integration_credentials")
    .update({ api_token_encrypted: sealed, ...fields })
    .eq("owner_id", conn.owner).eq("provider", "btg").eq("api_token_encrypted", conn.sealed)
    .select("owner_id");
  if (error) throw new Error("Não foi possível guardar a conexão do BTG Pactual.");
  if (!data?.length) return false;
  Object.assign(conn, { tokens, sealed });
  return true;
}

const renewing = new Map<string, Promise<BtgConnection>>();

function renew(conn: BtgConnection): Promise<BtgConnection> {
  const running = renewing.get(conn.owner);
  if (running) return running;
  const task = (async () => {
    let next: Granted;
    try {
      next = await refreshBtgToken(conn.tokens.refreshToken, conn.environment);
    } catch (e) {
      // Outro servidor pode ter renovado com a mesma chave um instante antes: vale a que ele guardou.
      const latest = await loadBtgConnection(conn.owner);
      if (latest && latest.sealed !== conn.sealed) return latest;
      if (e instanceof ProviderError && (e.kind === "rejected" || e.kind === "auth")) {
        await (await admin()).from("host_integration_credentials").update({ status: "expired", last_error: "Autorização vencida" }).eq("owner_id", conn.owner).eq("provider", "btg").eq("api_token_encrypted", conn.sealed);
        throw new Error(RECONNECT);
      }
      throw e;
    }
    const tokens = { ...conn.tokens, accessToken: next.accessToken, refreshToken: next.refreshToken, expiresAt: next.expiresAt };
    if (await replaceTokens(conn, tokens, { status: "active", last_error: null, last_verified_at: nowIso() })) return conn;
    const latest = await loadBtgConnection(conn.owner);
    if (!latest) throw new Error("O BTG Pactual foi desconectado.");
    return latest;
  })().finally(() => renewing.delete(conn.owner));
  renewing.set(conn.owner, task);
  return task;
}

/**
 * Homologação e produção nunca se misturam: o ambiente escolhe o endereço (`HOSTS`), a conexão de testes só vale com a empresa
 * fictícia do banco, e a de produção exige o aplicativo de produção cadastrado e uma autorização real já confirmada.
 */
function assertEnvironment(conn: BtgConnection): void {
  const testCompany = conn.tokens.cnpj === SANDBOX_CNPJ;
  if (conn.environment === "sandbox" ? !testCompany : testCompany || !conn.verified) throw new Error(RECONNECT);
  requireClient(conn.environment);
}

/** Conexão pronta para uso, com o token renovado quando faltam menos de 5 minutos. */
export async function requireBtg(owner: string): Promise<BtgConnection> {
  const conn = await loadBtgConnection(owner);
  if (!conn) throw new Error("Conecte o BTG Pactual em Integrações antes de usar esta ação.");
  assertEnvironment(conn);
  return btgTokenExpiring(conn.tokens.expiresAt) ? renew(conn) : conn;
}

/** Mantém viva a autorização de contas paradas (ela cai em 10 dias sem uso). Não lê nenhum dado do banco. */
export async function renewIdleBtgTokens(): Promise<{ renewed: number }> {
  const { data } = await (await admin())
    .from("host_integration_credentials").select("owner_id")
    .eq("provider", "btg").eq("status", "active").lt("last_verified_at", new Date(Date.now() - 2 * DAY).toISOString()).limit(20);
  let renewed = 0;
  for (const { owner_id } of (data ?? []) as Row[]) {
    try {
      const conn = await loadBtgConnection(owner_id);
      if (!conn || !btgConfigured(conn.environment)) continue;
      await renew(conn);
      renewed++;
    } catch (e) {
      console.error("[btg] renovação não concluída", e instanceof ProviderError ? e.kind : "erro");
    }
  }
  return { renewed };
}

/** Frase para a tela. O texto do banco nunca aparece. */
export function btgMessage(e: unknown, what: string): string {
  if (e instanceof ProviderError && e.kind === "auth") return "O BTG Pactual não autorizou esta ação. Confira as permissões do seu usuário no banco ou conecte de novo em Integrações.";
  if (e instanceof Error && !(e instanceof ProviderError) && /[A-Za-zÀ-ú] .*\.$/.test(e.message)) return e.message;
  return providerMessage(e, NAME, what);
}

type Method = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
/** Chamada da empresa (`/{cnpj}/banking/...`). Token recusado é renovado uma vez: recusa por token garante que nada foi feito. */
export async function btgCall(conn: BtgConnection, method: Method, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<Row> {
  const send = () =>
    providerJson(NAME, `${HOSTS[conn.environment].api}/${conn.tokens.cnpj}${path}`, {
      method,
      headers: { Authorization: `Bearer ${conn.tokens.accessToken}`, ...(conn.environment === "sandbox" ? { "x-response": "success" } : {}), ...headers },
      body,
    });
  try {
    return await send();
  } catch (e) {
    if (!(e instanceof ProviderError) || e.status !== 401) throw e;
    Object.assign(conn, await renew(conn));
    return send();
  }
}
const list = (r: Row): Row[] => (Array.isArray(r["data"]) ? r["data"] : Array.isArray(r["items"]) ? r["items"] : []).map(obj);

// ── Contas, saldos e extrato ─────────────────────────────────────────────────

export const btgItemId = (owner: string) => `btg:${owner}`;
/** O id da conta no BTG traz o CNPJ e o número inteiro: no painel e na API entra um resumo dele. */
const mirrorAccountId = (owner: string, accountId: string) => `btg:${owner}:${createHash("sha256").update(accountId).digest("hex").slice(0, 24)}`;
const plainNumber = (v: unknown) => String(v ?? "").replace(/\D/g, "").replace(/^0+/, "");

/** Contas do BTG que já chegam pelo Open Finance. Repeti-las no painel dobraria o saldo e o extrato. */
export async function btgOpenFinanceNumbers(owner: string): Promise<Set<string>> {
  const db = await admin();
  const [items, accounts] = await Promise.all([
    db.from("malvo_items").select("malvo_item_id, connector_name, institution_type").eq("account_owner_id", owner).is("deleted_at", null),
    db.from("malvo_accounts").select("malvo_item_id, number, bank_data").eq("account_owner_id", owner),
  ]);
  if (items.error || accounts.error) throw new Error("btg_read_failed");
  const banks = new Set(((items.data ?? []) as Row[]).filter((i) => i["institution_type"] !== "PERSONAL_BANK" /* conta pessoal (PF) do titular não é a do BTG Empresas */ && i["malvo_item_id"] !== btgItemId(owner) && /btg/i.test(String(i["connector_name"] ?? ""))).map((i) => i["malvo_item_id"]));
  const numbers = ((accounts.data ?? []) as Row[])
    .filter((a) => banks.has(a["malvo_item_id"]))
    .flatMap((a) => [obj(a["bank_data"])["transferNumber"], a["number"]])
    .map((n) => plainNumber(String(n ?? "").split("/").pop()));
  return new Set(numbers.filter((n) => n.length >= 4));
}

export type BtgMovement = { id: string; at: string; amount: number; description: string; category: string | null; endToEndId: string | null; txId: string | null; raw: Row };

/** Lançamentos do extrato, com um id que não muda de uma leitura para outra. */
export function btgMovements(page: Row, accountId: string): BtgMovement[] {
  const days = obj(page["data"])["dailyMovements"] ?? page["dailyMovements"];
  const seen = new Map<string, number>();
  return (Array.isArray(days) ? days : []).flatMap((d: Row) =>
    (Array.isArray(d["movements"]) ? (d["movements"] as Row[]) : []).map((m) => {
      const value = Math.abs(num(m["amount"]) ?? 0);
      const at = text(m["dateHour"]) ?? `${String(d["date"]).slice(0, 10)}T12:00:00-03:00`;
      const description = text(m["description"]) ?? "Lançamento";
      let id = text(m["id"]);
      if (!id) {
        const key = [accountId, at, m["type"], value, description, m["endToEndId"] ?? ""].join("|");
        const n = seen.get(key) ?? 0;
        seen.set(key, n + 1);
        id = `h_${createHash("sha256").update(`${key}|${n}`).digest("hex").slice(0, 32)}`;
      }
      return {
        id, at, description,
        amount: /debit/i.test(String(m["type"])) ? -value : value,
        category: text(m["category"]) ?? text(obj(m["category"])["name"]),
        endToEndId: text(m["endToEndId"]), txId: text(m["txId"]), raw: m,
      };
    }),
  );
}

async function readStatement(conn: BtgConnection, accountId: string, days: number): Promise<BtgMovement[]> {
  const out = new Map<string, BtgMovement>();
  let cursor: string | null = null;
  for (let page = 0; page < 100; page++) {
    const query = new URLSearchParams({ startDate: localDay(Date.now() - days * DAY), endDate: localDay(Date.now()), type: "simple", pageSize: "100", ...(cursor ? { cursor } : {}) });
    const r = await btgCall(conn, "GET", `/banking/accounts/${encodeURIComponent(accountId)}/statements?${query}`);
    for (const m of btgMovements(r, accountId)) out.set(m.id, m);
    const next = obj(r["_links"])["next"];
    const following = new URLSearchParams(String(text(next) ?? text(obj(next)["href"]) ?? "").split("?")[1] ?? "").get("cursor");
    if (!following || following === cursor) return [...out.values()];
    cursor = following;
  }
  throw new Error("btg_statement_too_long");
}

async function mirrorToPanel(owner: string, cnpj: string, accounts: Array<{ remote: Row; total: number; balance: Row; movements: BtgMovement[] }>) {
  const db = await admin();
  const now = nowIso();
  const item = btgItemId(owner);
  const duplicated = await btgOpenFinanceNumbers(owner);
  const own = accounts.filter((a) => !duplicated.has(plainNumber(a.remote["number"])));
  const check = ({ error }: { error: unknown }) => {
    if (error) throw new Error("btg_write_failed");
  };
  if (own.length < accounts.length) {
    // A mesma conta passou a chegar pelo Open Finance: a cópia daqui sai do painel para nada contar duas vezes.
    const gone = accounts.filter((a) => !own.includes(a)).map((a) => mirrorAccountId(owner, String(a.remote["accountId"])));
    check(await db.from("malvo_transactions").update({ deleted_at: now }).eq("account_owner_id", owner).in("malvo_account_id", gone));
    check(await db.from("malvo_accounts").delete().eq("account_owner_id", owner).in("malvo_account_id", gone));
  }
  if (!own.length) {
    check(await db.from("malvo_items").update({ deleted_at: now }).eq("malvo_item_id", item).eq("account_owner_id", owner));
    return;
  }
  check(await db.from("malvo_items").upsert(
    { account_owner_id: owner, malvo_item_id: item, connector_name: "BTG Pactual Empresas", institution_type: "BUSINESS_BANK", status: "UPDATED", environment: "btg_api", payload: { source: "btg" }, last_synced_at: now, deleted_at: null },
    { onConflict: "malvo_item_id" },
  ));
  for (const a of own) {
    const account = mirrorAccountId(owner, String(a.remote["accountId"]));
    check(await db.from("malvo_accounts").upsert(
      {
        account_owner_id: owner, malvo_account_id: account, malvo_item_id: item, type: "BANK", subtype: "CHECKING_ACCOUNT", name: "Conta BTG Pactual Empresas",
        number: `${a.remote["branchCode"] ?? ""}/${a.remote["number"] ?? ""}`, tax_number: cnpj, currency_code: "BRL",
        balance: a.total, balance_updated_at: now, balance_payload: a.balance, payload: { source: "btg", ...a.remote }, last_synced_at: now, last_tx_sync_at: now,
      },
      { onConflict: "malvo_account_id" },
    ));
    for (let i = 0; i < a.movements.length; i += 500)
      check(await db.from("malvo_transactions").upsert(
        a.movements.slice(i, i + 500).map((m) => ({
          account_owner_id: owner, malvo_transaction_id: `btg:${owner}:${m.id}`, malvo_account_id: account, malvo_item_id: item, date: m.at, amount: m.amount,
          type: m.amount >= 0 ? "CREDIT" : "DEBIT", status: "POSTED", description: m.description, description_raw: text(m.raw["descriptionDetails"]), currency_code: "BRL",
          category: m.category, provider_id: m.id, payload: { source: "btg", ...m.raw }, deleted_at: null,
        })),
        { onConflict: "malvo_transaction_id" },
      ));
  }
}

/** Contas, saldos e extrato. Repetir não duplica: cada lançamento entra pelo id do banco. */
export async function syncBtg(owner: string, opts: { days?: number } = {}): Promise<{ saved: number; balance: number; movements: BtgMovement[] }> {
  const conn = await requireBtg(owner);
  const db = await admin();
  const accounts = list(await btgCall(conn, "GET", "/banking/accounts")).filter((a) => text(a["accountId"]));
  if (!accounts.length) throw new Error("O BTG Pactual não mostrou nenhuma conta para este usuário. Confira as permissões dele no banco.");
  const prefix = conn.environment === "sandbox" ? "teste_" : "";
  const read = await Promise.all(accounts.map(async (remote) => {
    const id = String(remote["accountId"]);
    const [balance, movements] = await Promise.all([btgCall(conn, "GET", `/banking/accounts/${encodeURIComponent(id)}/balances`), readStatement(conn, id, opts.days ?? 30)]);
    const available = num(obj(balance["available"])["amount"]) ?? 0;
    const blocked = num(obj(balance["blocked"])["amount"]) ?? 0;
    return { remote, balance, movements, available, blocked, total: Math.round((available + blocked) * 100) / 100 };
  }));
  await saveIntegrationRawRecords(owner, "btg", read.flatMap((a) => {
    const id = String(a.remote["accountId"]);
    return [
      { entityType: "account", remoteId: id, payload: a.remote },
      { entityType: "balance", remoteId: id, payload: a.balance },
      ...a.movements.map((m) => ({ entityType: "transaction", remoteId: prefix + m.id, payload: m.raw })),
    ];
  }));
  const now = nowIso();
  const company = conn.tokens.cnpj;
  const { error } = await db.from("btg_accounts").upsert(
    read.map(({ remote, balance, available, blocked, total }) => {
      const number = String(remote["number"] ?? "").replace(/[^\dXx]/g, "");
      return {
        account_owner_id: owner, btg_account_id: String(remote["accountId"]), company_id: company, bank_code: text(remote["bankCode"]) ?? "208", branch_code: text(remote["branchCode"]) ?? "",
        account_number: number.slice(0, -1), account_digit: number.slice(-1), holder_name: text(remote["name"]) ?? "BTG Pactual Empresas", holder_document: text(remote["taxId"]) ?? company,
        balance_available: available, balance_blocked: blocked, balance_total: total, balance_updated_at: now, status: "ACTIVE", environment: conn.environment, raw_payload: { ...remote, balance }, updated_at: now,
      };
    }),
    { onConflict: "account_owner_id,btg_account_id" },
  );
  if (error) throw new Error("btg_write_failed");
  const rows = read.flatMap((a) =>
    a.movements.map((m) => ({
      account_owner_id: owner, btg_account_id: String(a.remote["accountId"]), btg_transaction_id: prefix + m.id, fitid: m.id, date: m.at, amount: m.amount, type: m.amount >= 0 ? "CREDIT" : "DEBIT",
      category: m.category, description: m.description, end_to_end_id: m.endToEndId, raw_payload: m.raw,
    })),
  );
  for (let i = 0; i < rows.length; i += 500) {
    const saved = await db.from("btg_transactions").upsert(rows.slice(i, i + 500), { onConflict: "account_owner_id,btg_transaction_id" });
    if (saved.error) throw new Error("btg_write_failed");
  }
  if (conn.environment === "production") await mirrorToPanel(owner, company, read);
  await db.from("host_integration_credentials").update({ last_sync_at: now, status: "active", last_error: null }).eq("owner_id", owner).eq("provider", "btg");
  const movements = read.flatMap((a) => a.movements);
  await settleFromStatement(conn, movements);
  return { saved: rows.length, balance: read.reduce((s, a) => s + a.total, 0), movements };
}

// ── Cobranças ────────────────────────────────────────────────────────────────

const CHARGE_STATUS: Record<string, string> = { CREATED: "PENDING", PROCESSING: "PENDING", OVERDUE: "OVERDUE", PAID: "PAID", CANCELED: "CANCELED", CANCELLED: "CANCELED", FAILED: "REJECTED" };
const REFUND = new Set(["REFUNDED", "PARTIALLY_REFUNDED"]);

/** Próxima situação. Aviso repetido ou atrasado nunca desfaz pagamento, devolução ou cancelamento. */
export function nextBtgChargeStatus(current: string, incoming: string | null): string {
  const next = incoming ? CHARGE_STATUS[incoming.toUpperCase()] : undefined;
  if (!next || REFUND.has(current) || current === "PAID") return current;
  if (next === "PAID" || !["CANCELED", "REJECTED"].includes(current)) return next;
  return current;
}

export type PaidInfo = { amount?: number | null; fee?: number | null; endToEndId?: string | null; at?: string | null };
const ourId = (v: unknown) => (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(v ?? "")) ? String(v).toLowerCase() : null);
/** O código da cobrança no Pix (26 a 35 letras e números) é o nosso id sem os traços: o crédito no extrato aponta para ela. */
export const btgTxId = (id: string) => id.replace(/-/g, "");

/** Mantém o que é nosso (`conciergeia`) quando chega conteúdo novo do banco. */
const merge = (previous: unknown, remote: Row, ours: Row = {}) => ({ ...obj(previous), ...remote, conciergeia: { ...obj(obj(previous)["conciergeia"]), ...ours } });

async function findRow(table: "btg_charges" | "btg_transfers", owner: string, pairs: Array<[string, string | null]>): Promise<Row | null> {
  const db = await admin();
  for (const [col, value] of pairs) {
    if (!value) continue;
    const { data, error } = await db.from(table).select("*").eq("account_owner_id", owner).eq(col, value).maybeSingle();
    if (error) throw new Error("btg_read_failed");
    if (data) return data;
  }
  return null;
}

/** Leva a cobrança para a situação do banco. O que nasceu direto no BTG também entra. */
export async function applyBtgCharge(owner: string, environment: BtgEnvironment, remote: Row, paid: PaidInfo = {}): Promise<Row | null> {
  const remoteId = text(remote["collectionId"]);
  if (!remoteId) return null;
  const db = await admin();
  const detail = obj(remote["detail"]);
  const txid = text(detail["txId"]);
  for (let attempt = 0; attempt < 3; attempt++) {
    const row = await findRow("btg_charges", owner, [["btg_charge_id", remoteId], ["id", ourId(detail["correlationId"]) ?? ourId(obj(remote["tags"])["conciergeia"])], ["txid", txid]]);
    const status = nextBtgChargeStatus(row?.["status"] ?? "CREATING", text(remote["status"]));
    const known = {
      btg_charge_id: remoteId, status, updated_at: nowIso(),
      ...(text(remote["dueDate"]) ? { due_date: String(remote["dueDate"]).slice(0, 10) } : {}),
      ...(text(remote["overDueDate"]) ? { expiration_date: String(remote["overDueDate"]).slice(0, 10) } : {}),
      ...(text(detail["barCode"]) ? { barcode: text(detail["barCode"]) } : {}),
      ...(text(detail["digitableLine"]) ? { digitable_line: text(detail["digitableLine"]) } : {}),
      ...(text(detail["emv"]) ? { pix_copy_paste: text(detail["emv"]) } : {}),
      ...(txid ? { txid } : {}),
    };
    const settled = status === "PAID" || REFUND.has(status);
    const amount = paid.amount ?? num(row?.["paid_amount"]);
    const fee = paid.fee ?? num(row?.["fee_amount"]);
    const payment = settled
      ? {
          paid_at: row?.["paid_at"] ?? paid.at ?? nowIso(), paid_amount: amount, fee_amount: fee,
          net_amount: amount !== null && fee !== null ? (cents(amount) - cents(fee)) / 100 : null,
          end_to_end_id: row?.["end_to_end_id"] ?? paid.endToEndId ?? null,
        }
      : {};
    if (!row) {
      if (num(remote["amount"]) === null || !text(remote["dueDate"])) return null;
      const payer = obj(remote["payer"]);
      const { data, error } = await db.from("btg_charges").insert({
        account_owner_id: owner, value: num(remote["amount"]), billing_type: { BANKSLIP: "BOLETO", BANKSLIP_QRCODE: "BOLEPIX" }[String(remote["type"])] ?? "PIX", description: text(remote["description"]),
        payer_name: text(payer["name"]), payer_document: text(payer["taxId"]), payer_document_type: payer["personType"] === "J" ? "CNPJ" : "CPF", ...known, ...payment, raw_payload: merge(null, remote, { environment }),
      }).select("*").maybeSingle();
      if (error?.code === "23505") continue;
      if (error) throw new Error("btg_write_failed");
      return data;
    }
    const { data, error } = await db.from("btg_charges").update({ ...known, ...payment, raw_payload: merge(row["raw_payload"], remote) })
      .eq("id", row["id"]).eq("account_owner_id", owner).eq("status", row["status"]).eq("updated_at", row["updated_at"]).select("*");
    if (error) throw new Error("btg_write_failed");
    if (!data?.length) continue; // mudou no meio: relê
    if (status !== row["status"] && status !== "PENDING") await chargeChanged(owner, environment, { ...row, ...data[0] });
    if (environment === "production" && ledgerPending(data[0])) await settleLedger(owner, String(row["id"]));
    return data[0];
  }
  throw new Error("btg_conflict");
}

const brl = (v: unknown) => Number(v).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const CHARGE_LABEL: Record<string, string> = { PAID: "paga", OVERDUE: "vencida", CANCELED: "cancelada", REJECTED: "não aceita pelo banco" };

async function chargeChanged(owner: string, environment: BtgEnvironment, row: Row) {
  if (environment !== "production") return;
  const ours = obj(obj(row["raw_payload"])["conciergeia"]);
  const label = CHARGE_LABEL[row["status"]];
  if (label) await btgNote(owner, { type: ours["stakeholder_type"], id: ours["stakeholder_id"] }, `Cobrança de ${brl(row["value"])} ${label}.`, { record_id: row["id"], status: row["status"] }, null);
}

/** Linha do tempo do cadastro. */
export async function btgNote(owner: string, who: { type?: unknown; id?: unknown }, message: string, metadata: Row, by: string | null) {
  const { stakeholderNote } = await import("@/lib/asaas.server");
  await stakeholderNote(owner, who, message, metadata, by, "btg");
}

/** Cobrança paga, de um imóvel, que ainda não chegou ao livro-caixa. */
const ledgerPending = (charge: Row) => charge["status"] === "PAID" && !!charge["property_id"] && sameEnvironment(charge, "production") && obj(obj(charge["raw_payload"])["conciergeia"])["ledger_done"] !== true;

async function auditLedger(owner: string, action: string, entry: string, charge: Row) {
  const { writeAuditLog } = await import("@/lib/audit-log.server");
  await writeAuditLog("btg", {
    action, user_id: owner, table_name: "owner_ledger_entries", record_id: entry,
    metadata: { provider: "btg", charge_id: charge["id"], property_id: charge["property_id"], amount: charge["value"], transaction_id: charge["end_to_end_id"] ?? charge["btg_charge_id"], automatic: true },
  });
}

/**
 * Livro-caixa do proprietário (regra do titular, 23/12/2026):
 * 1. há lançamento a receber em aberto do mesmo imóvel e valor: dá baixa nele (havendo mais de um, no de vencimento mais próximo);
 * 2. não há, e a cobrança tem imóvel: cria o lançamento já pago, com a descrição da cobrança;
 * 3. cobrança sem imóvel (avulsa da empresa): nada muda aqui, para não afetar repasse.
 * O lançamento criado usa o id da cobrança, então nunca nasce duas vezes. A escolha é guardada na cobrança antes de mexer no
 * livro-caixa: se algo cair no meio, o próximo aviso ou a próxima sincronização termina o mesmo lançamento, sem escolher outro.
 */
async function settleLedger(owner: string, chargeId: string): Promise<void> {
  const db = await admin();
  let taken: string | null = null;
  for (let attempt = 0; attempt < 5; attempt++) {
    const charge = await findRow("btg_charges", owner, [["id", chargeId]]);
    if (!charge || !ledgerPending(charge)) return;
    const mark = async (ours: Row) => {
      const { data, error } = await db.from("btg_charges").update({ raw_payload: merge(charge["raw_payload"], {}, ours), updated_at: nowIso() })
        .eq("id", chargeId).eq("account_owner_id", owner).eq("updated_at", charge["updated_at"]).select("id");
      if (error) throw new Error("btg_write_failed");
      return !!data?.length;
    };
    const chosen = ourId(obj(obj(charge["raw_payload"])["conciergeia"])["ledger_entry_id"]);
    if (!chosen || chosen === taken) {
      const { data, error } = await db.from("owner_ledger_entries").select("id, due_date").eq("account_owner_id", owner).eq("property_id", charge["property_id"]).eq("direction", "receivable").eq("amount", charge["value"]).is("paid_at", null).order("due_date").limit(200);
      if (error) throw new Error("btg_read_failed");
      const distance = (e: Row) => Math.abs(Date.parse(String(e["due_date"])) - Date.parse(String(charge["due_date"])));
      const open = ((data ?? []) as Row[]).filter((e) => e["id"] !== taken).sort((a, b) => distance(a) - distance(b))[0];
      await mark({ ledger_entry_id: open ? open["id"] : chargeId });
      continue; // relê e executa o que ficou guardado
    }
    const paidAt = String(charge["paid_at"] ?? nowIso());
    if (chosen === chargeId) {
      const { data: home } = await db.from("properties").select("owner_contact_id").eq("id", charge["property_id"]).eq("owner_id", owner).maybeSingle();
      if (!home?.owner_contact_id) {
        console.error("[btg] cobrança paga de imóvel sem proprietário: fora do livro-caixa");
        return;
      }
      const { error } = await db.from("owner_ledger_entries").insert({
        id: chargeId, account_owner_id: owner, stakeholder_id: home.owner_contact_id, property_id: charge["property_id"], direction: "receivable",
        description: (text(charge["description"]) ?? `Cobrança BTG Pactual${text(charge["payer_name"]) ? ` de ${charge["payer_name"]}` : ""}`).slice(0, 160), amount: charge["value"], due_date: charge["due_date"], paid_at: paidAt,
      });
      if (error && error.code !== "23505") throw new Error("btg_write_failed");
      if (!error) await auditLedger(owner, "btg.ledger_created", chargeId, charge);
    } else {
      const { data: done, error } = await db.from("owner_ledger_entries").update({ paid_at: paidAt }).eq("id", chosen).eq("account_owner_id", owner).is("paid_at", null).select("id");
      if (error) throw new Error("btg_write_failed");
      if (done?.length) await auditLedger(owner, "btg.ledger_settled", chosen, charge);
      else {
        // Duas cobranças iguais pagas juntas: o lançamento já ficou com a outra, esta escolhe de novo.
        const { data: same, error: failed } = await db.from("btg_charges").select("id").eq("account_owner_id", owner).eq("raw_payload->conciergeia->>ledger_entry_id", chosen).neq("id", chargeId).limit(1);
        if (failed) throw new Error("btg_read_failed");
        if (same?.length) {
          taken = chosen;
          continue;
        }
      }
    }
    if (await mark({ ledger_done: true, ledger_transaction_id: charge["end_to_end_id"] ?? charge["btg_charge_id"] })) return;
  }
  throw new Error("btg_conflict");
}

/** Devolvida por inteiro: o lançamento criado por esta cobrança sai (aberto, ainda somaria no repasse); o que já existia volta a ficar em aberto. */
async function undoLedger(owner: string, charge: Row, entry: string) {
  const db = await admin();
  const { data, error } = entry === charge["id"]
    ? await db.from("owner_ledger_entries").delete().eq("id", entry).eq("account_owner_id", owner).select("id")
    : await db.from("owner_ledger_entries").update({ paid_at: null }).eq("id", entry).eq("account_owner_id", owner).select("id");
  if (error) throw new Error("btg_write_failed");
  if (data?.length) await auditLedger(owner, entry === charge["id"] ? "btg.ledger_removed" : "btg.ledger_reopened", entry, charge);
}

/** A cobrança como o banco a mostrou por último, agora paga: serve quando o pagamento chega pelo extrato ou pelo aviso. */
const paidCopy = (row: Row): Row => {
  const { conciergeia: _ours, ...remote } = obj(row["raw_payload"]);
  return { ...remote, collectionId: row["btg_charge_id"], status: "PAID", detail: { ...obj(remote["detail"]), txId: row["txid"] } };
};

/** Cobranças em aberto cujo Pix apareceu no extrato, e pagas que ainda não tinham o comprovante. */
async function settleFromStatement(conn: BtgConnection, movements: BtgMovement[]) {
  const credits = new Map(movements.filter((m) => m.amount > 0 && m.txId).map((m) => [m.txId!.toLowerCase(), m]));
  if (!credits.size) return;
  const { data } = await (await admin()).from("btg_charges").select("*").eq("account_owner_id", conn.owner).in("txid", [...credits.keys()]).limit(1_000);
  for (const c of (data ?? []) as Row[]) {
    const m = credits.get(String(c["txid"]).toLowerCase());
    if (!m || (c["end_to_end_id"] && c["paid_amount"] !== null && !ledgerPending(c)) || sameEnvironment(c, conn.environment) === false) continue;
    await applyBtgCharge(conn.owner, conn.environment, paidCopy(c), { amount: m.amount, endToEndId: m.endToEndId, at: m.at });
  }
}
export const sameEnvironment = (row: Row, environment: BtgEnvironment) => (obj(obj(row["raw_payload"])["conciergeia"])["environment"] ?? "production") === environment;

/** Situação atual de uma cobrança, direto do banco. */
export async function fetchBtgCharge(conn: BtgConnection, id: string): Promise<Row> {
  const live = await btgCall(conn, "GET", `/banking/collections/${encodeURIComponent(id)}`);
  await saveIntegrationRawRecord(conn.owner, "btg", "collection", id, live);
  return live;
}

/** Boleto pago pelo código de barras não traz o código da cobrança no crédito: pergunta ao banco pelas abertas de valor mais próximo. */
async function recheckOpenCharges(conn: BtgConnection, credit: number, at: string | null) {
  const { data } = await (await admin()).from("btg_charges").select("*").eq("account_owner_id", conn.owner).in("status", ["PENDING", "OVERDUE"]).limit(500);
  const near = ((data ?? []) as Row[])
    .filter((c) => sameEnvironment(c, conn.environment) && !String(c["btg_charge_id"]).startsWith("pend_"))
    .sort((a, b) => Math.abs(Number(a["value"]) - credit) - Math.abs(Number(b["value"]) - credit))
    .slice(0, 5);
  const live = await Promise.all(near.map((c) => fetchBtgCharge(conn, String(c["btg_charge_id"])).catch((e) => {
    if (e instanceof ProviderError && e.kind === "not_found") return {} as Row;
    throw e;
  })));
  const paid = live.filter((l) => l["status"] === "PAID");
  // Só há certeza de qual crédito pagou qual cobrança quando apenas uma ficou paga agora.
  for (const l of live) await applyBtgCharge(conn.owner, conn.environment, l, paid.length === 1 && l === paid[0] ? { amount: credit, at } : {});
}

// ── Pagamentos, transferências e devoluções ──────────────────────────────────

const PAYMENT_STATUS: Record<string, string> = {
  CREATED: "PENDING", VALIDATED: "PENDING", ADJOURNED: "PENDING", SCHEDULED: "SCHEDULED", RETAINED: "PROCESSING", PROCESSED: "PROCESSING", CONFIRMED: "CONFIRMED",
  FAILED: "REJECTED", INVALIDATED: "REJECTED", CANCELED: "CANCELED", CANCELLED: "CANCELED", REVERTED: "REVERTED",
};
const PAYMENT_ORDER = ["CREATING", "UNKNOWN", "PENDING", "SCHEDULED", "PROCESSING"];

/** Pagamento só anda para a frente. Confirmado só muda se o banco devolver o dinheiro. */
export function nextBtgPaymentStatus(current: string, incoming: string | null): string {
  const next = incoming ? PAYMENT_STATUS[incoming.toUpperCase()] : undefined;
  if (!next) return current;
  if (current === "CONFIRMED") return next === "REVERTED" ? next : current;
  const at = PAYMENT_ORDER.indexOf(current);
  if (at < 0) return current;
  const to = PAYMENT_ORDER.indexOf(next);
  return to >= 0 && to < at ? current : next;
}
/** Ainda pode sair dinheiro. */
export const BTG_IN_FLIGHT = ["CREATING", "UNKNOWN", "PENDING", "SCHEDULED", "PROCESSING"];

const PAYMENT_LABEL: Record<string, string> = { CONFIRMED: "concluído", REJECTED: "não concluído", CANCELED: "cancelado", REVERTED: "devolvido pelo banco" };

/** Leva o pagamento para a situação do banco. Pagamento feito no aplicativo do BTG também entra. */
export async function applyBtgPayment(owner: string, environment: BtgEnvironment, remote: Row): Promise<Row | null> {
  const remoteId = text(remote["paymentId"]);
  const ref = ourId(obj(remote["tags"])["externalId"]);
  if (!remoteId && !ref) return null;
  const db = await admin();
  const detail = obj(remote["detail"]);
  for (let attempt = 0; attempt < 3; attempt++) {
    const row = await findRow("btg_transfers", owner, [["btg_transfer_id", remoteId], ["id", ref]]);
    const status = nextBtgPaymentStatus(row?.["status"] ?? "CREATING", text(remote["status"]));
    const party = obj(detail["creditParty"]);
    const account = obj(party["account"]);
    const known = {
      status: status === "CREATING" ? "PENDING" : status, updated_at: nowIso(),
      ...(remoteId ? { btg_transfer_id: remoteId } : {}),
      ...(text(detail["endToEndId"]) ? { end_to_end_id: text(detail["endToEndId"]) } : {}),
      ...(text(remote["authenticationCode"]) ? { authentication_code: text(remote["authenticationCode"]) } : {}),
      ...(text(remote["paymentDate"]) ? { schedule_date: String(remote["paymentDate"]).slice(0, 10) } : {}),
      ...(status === "CONFIRMED" && !row?.["confirmed_at"] ? { confirmed_at: nowIso() } : {}),
      ...(status === "CANCELED" && !row?.["canceled_at"] ? { canceled_at: nowIso() } : {}),
      ...(status === "REJECTED" ? { error_reason: "O banco não concluiu este pagamento." } : {}),
    };
    if (!row) {
      if (!remoteId || num(remote["amount"]) === null) return null;
      const { data, error } = await db.from("btg_transfers").insert({
        account_owner_id: owner, value: num(remote["amount"]), operation_type: operationOf(text(remote["type"])), description: text(remote["description"]), pix_key: text(obj(detail["key"])["value"]),
        recipient_name: text(party["name"]), recipient_document: text(party["taxId"]), bank_code: text(account["bankCode"]), branch_code: text(account["branch"]), account_number: text(account["number"]),
        account_type: text(account["type"]), barcode: text(detail["barcode"]), digitable_line: text(detail["digitableLine"]), ...known, raw_payload: merge(null, remote, { environment }),
      }).select("*").maybeSingle();
      if (error?.code === "23505") continue;
      if (error) throw new Error("btg_write_failed");
      return data;
    }
    const { data, error } = await db.from("btg_transfers").update({ ...known, raw_payload: merge(row["raw_payload"], remote) })
      .eq("id", row["id"]).eq("account_owner_id", owner).eq("status", row["status"]).select("*");
    if (error) throw new Error("btg_write_failed");
    if (!data?.length) continue;
    const saved = { ...row, ...data[0] } as Row;
    if (saved["operation_type"] === "PIX_REVERSAL") await recomputeRefund(owner, saved);
    if (saved["status"] !== row["status"] && environment === "production" && PAYMENT_LABEL[saved["status"]])
      await btgNote(owner, { type: saved["stakeholder_type"], id: saved["stakeholder_id"] }, `Pagamento de ${brl(saved["value"])} ${PAYMENT_LABEL[saved["status"]]}.`, { record_id: saved["id"], status: saved["status"] }, null);
    return saved;
  }
  throw new Error("btg_conflict");
}
const operationOf = (type: string | null) => ({ PIX_KEY: "PIX", PIX_QR_CODE: "PIX", PIX_MANUAL: "PIX", TED: "TED", BANKSLIP: "BOLETO", UTILITIES: "CONCESSIONARIA", PIX_REVERSAL: "PIX_REVERSAL" })[type ?? ""] ?? type ?? "PIX";

export async function btgReversals(owner: string, chargeId: string): Promise<Row[]> {
  const { data, error } = await (await admin()).from("btg_transfers").select("*").eq("account_owner_id", owner).eq("operation_type", "PIX_REVERSAL").eq("raw_payload->conciergeia->>charge_id", chargeId);
  if (error) throw new Error("btg_read_failed");
  return data ?? [];
}

/** A cobrança só aparece como devolvida depois que o banco confirma. O total é sempre refeito, então aviso repetido não soma. */
async function recomputeRefund(owner: string, reversal: Row, attempt = 0): Promise<void> {
  const chargeId = ourId(obj(obj(reversal["raw_payload"])["conciergeia"])["charge_id"]);
  if (!chargeId) return;
  const db = await admin();
  const charge = await findRow("btg_charges", owner, [["id", chargeId]]);
  if (!charge || !(charge["status"] === "PAID" || REFUND.has(charge["status"]))) return;
  const done = (await btgReversals(owner, chargeId)).filter((r) => r["status"] === "CONFIRMED").sort((a, b) => String(a["confirmed_at"]).localeCompare(String(b["confirmed_at"])));
  const total = done.reduce((s, r) => s + cents(Number(r["value"])), 0);
  const received = cents(Number(charge["paid_amount"] ?? charge["value"]));
  const status = total === 0 ? "PAID" : total >= received ? "REFUNDED" : "PARTIALLY_REFUNDED";
  const last = done.at(-1);
  const entry = status === "REFUNDED" ? ourId(obj(obj(charge["raw_payload"])["conciergeia"])["ledger_entry_id"]) : null;
  if (entry) await undoLedger(owner, charge, entry);
  const { data: saved, error } = await db.from("btg_charges").update({
    refunded_amount: total / 100, status, refunded_at: last?.["confirmed_at"] ?? null, refund_end_to_end_id: last?.["end_to_end_id"] ?? null,
    refund_reason: last ? (obj(obj(last["raw_payload"])["conciergeia"])["reason"] ?? null) : null, updated_at: nowIso(),
    ...(entry ? { raw_payload: merge(charge["raw_payload"], {}, { ledger_entry_id: null, ledger_done: false }) } : {}),
  }).eq("id", chargeId).eq("account_owner_id", owner).eq("updated_at", charge["updated_at"]).select("*");
  if (error) throw new Error("btg_write_failed");
  if (!saved?.length) {
    if (attempt >= 4) throw new Error("btg_conflict");
    return recomputeRefund(owner, reversal, attempt + 1);
  }
  // O banco desfez a devolução: o dinheiro voltou a ser nosso.
  if (ledgerPending(saved[0])) await settleLedger(owner, chargeId);
}

// ── Avisos do banco ──────────────────────────────────────────────────────────

/** Um aviso já validado. Vai inteiro para o cofre; repetir o mesmo aviso não muda nada. */
export async function applyBtgEvent(owner: string, body: Row): Promise<void> {
  const event = String(body["event"] ?? "").toLowerCase();
  const data = obj(body["data"]);
  await saveIntegrationRawRecord(owner, "btg", "webhook_event", `${event}:${createHash("sha256").update(JSON.stringify(body)).digest("hex").slice(0, 32)}`, body);
  if (event.startsWith("payments.")) {
    // O nome do aviso vale quando o conteúdo não traz a situação (validado, retido…).
    const remote: Row = { ...data, status: text(data["status"]) ?? event.split(".")[1]!.toUpperCase() };
    if (text(remote["paymentId"])) await saveIntegrationRawRecord(owner, "btg", "payment", String(remote["paymentId"]), remote);
    await applyBtgPayment(owner, "production", remote);
    return;
  }
  if (event.startsWith("transactions.")) {
    const conn = await requireBtg(owner);
    const { movements } = await syncBtg(owner, { days: 3 });
    const payload = obj(data["payload"]);
    const endToEndId = text(payload["endToEndId"]);
    await enrichCounterpart(owner, endToEndId, obj(data["relatedParty"]));
    const amount = num(data["amount"]);
    const credit = event.endsWith(".credit") || data["creditDebitIndicator"] === "CREDIT";
    if (!credit || amount === null) return;
    const txId = text(payload["txId"])?.toLowerCase() ?? null;
    const charge = await findRow("btg_charges", owner, [["txid", txId]]);
    if (!charge) return recheckOpenCharges(conn, amount, text(data["date"]));
    // O extrato pode demorar a mostrar o crédito: nesse caso vale o que o próprio aviso informou.
    if (!movements.some((m) => m.txId?.toLowerCase() === txId))
      await applyBtgCharge(owner, conn.environment, paidCopy(charge), { amount, endToEndId, at: text(data["date"]) });
    return;
  }
  if (/^(bank-?slips?|collections?|instant-collections?)\./.test(event)) {
    const detail = obj(data["detail"]);
    const ids = [data["collectionId"], data["bankSlipId"], data["id"]].map(text);
    const row = await findRow("btg_charges", owner, [
      ...ids.map((id): [string, string | null] => ["btg_charge_id", id]),
      ["id", ourId(data["correlationId"]) ?? ourId(detail["correlationId"]) ?? ourId(obj(data["tags"])["conciergeia"])],
      ["txid", (text(data["txId"]) ?? text(detail["txId"]))?.toLowerCase() ?? null],
    ]);
    const known = row && !String(row["btg_charge_id"]).startsWith("pend_") ? String(row["btg_charge_id"]) : null;
    const id = known ?? ids.find(Boolean);
    if (!id) return;
    const conn = await requireBtg(owner);
    // O aviso diz que algo mudou; a situação que vale é a que o banco responde agora.
    const live = await fetchBtgCharge(conn, id);
    await applyBtgCharge(owner, conn.environment, live, {
      amount: num(data["paidAmount"]) ?? num(data["amountPaid"]), fee: num(data["feeAmount"]) ?? num(data["fee"]),
      endToEndId: text(data["endToEndId"]) ?? text(detail["endToEndId"]), at: text(data["paidAt"]) ?? text(data["paymentDate"]),
    });
  }
}

/** O extrato não diz quem está do outro lado; o aviso diz. */
async function enrichCounterpart(owner: string, endToEndId: string | null, party: Row) {
  if (!endToEndId || !text(party["name"])) return;
  await (await admin()).from("btg_transactions").update({
    counterpart_name: text(party["name"]), counterpart_document: text(party["taxId"]), counterpart_bank: text(party["bankCode"]), counterpart_branch: text(party["branchCode"]), counterpart_account: text(party["number"]),
  }).eq("account_owner_id", owner).eq("end_to_end_id", endToEndId);
}

/**
 * Cadastra os avisos automáticos no BTG para esta conta. `false`: o banco não aceitou o cadastro pela API e a pessoa pode
 * fazê-lo no portal com o endereço e o código. No ambiente de testes o banco não envia avisos.
 */
export async function registerBtgWebhook(owner: string): Promise<boolean> {
  const conn = await requireBtg(owner);
  if (conn.environment === "sandbox") return false;
  const db = await admin();
  const { data } = await db.from("host_integration_credentials").select("webhook_secret").eq("owner_id", owner).eq("provider", "btg").maybeSingle();
  const client = requireClient(conn.environment);
  const url = btgWebhookUrl(owner);
  const base = `/apps/${encodeURIComponent(client.id)}/webhooks`;
  try {
    const app = await tokenRequest(conn.environment, { grant_type: "client_credentials", scope: WEBHOOK_SCOPE });
    const call = (method: Method, path: string, body?: unknown) =>
      providerJson(NAME, `${HOSTS[conn.environment].api}/${conn.tokens.cnpj}${path}`, { method, headers: { Authorization: `Bearer ${app["access_token"]}` }, body });
    for (const old of list(await call("GET", base)).filter((w) => w["endpoint"] === url && text(w["webhookId"]))) await call("DELETE", `${base}/${encodeURIComponent(String(old["webhookId"]))}`);
    const create = (events: string[]) => call("POST", base, { appId: client.id, endpoint: url, description: "ConciergeIA", events, secret: data?.webhook_secret });
    let created: Row;
    try {
      created = await create(["transactions.*", "payments.*", "bank-slips.*"]);
    } catch (e) {
      if (!(e instanceof ProviderError) || e.kind !== "rejected") throw e;
      created = await create(["transactions.credit", "transactions.debit", ...["created", "confirmed", "processed", "reverted", "canceled", "failed", "adjourned", "scheduled"].map((s) => `payments.${s}`)]);
    }
    const id = text(created["webhookId"]);
    if (!id) return false;
    await saveIntegrationRawRecord(owner, "btg", "webhook", id, { ...created, secret: "[oculto]", key: "[oculto]" });
    // O banco pode devolver um código dele no lugar do nosso: vale o que ele vai mandar.
    const fields = text(created["secret"]) ? { webhook_secret: text(created["secret"]) } : {};
    if (!(await replaceTokens(conn, { ...conn.tokens, webhookId: id }, fields))) {
      const latest = await loadBtgConnection(owner);
      if (!latest || !(await replaceTokens(latest, { ...latest.tokens, webhookId: id }, fields))) return false;
    }
    return true;
  } catch (e) {
    console.error("[btg] avisos automáticos não cadastrados", e instanceof ProviderError ? e.kind : "erro");
    return false;
  }
}

export async function removeBtgWebhook(conn: BtgConnection): Promise<void> {
  if (!conn.tokens.webhookId) return;
  const client = requireClient(conn.environment);
  const app = await tokenRequest(conn.environment, { grant_type: "client_credentials", scope: WEBHOOK_SCOPE });
  await providerJson(NAME, `${HOSTS[conn.environment].api}/${conn.tokens.cnpj}/apps/${encodeURIComponent(client.id)}/webhooks/${encodeURIComponent(conn.tokens.webhookId)}`, { method: "DELETE", headers: { Authorization: `Bearer ${app["access_token"]}` } });
}

/** Encerra a conexão: tira o aviso do banco, apaga a chave e some do painel. O histórico de cobranças e pagamentos fica. */
export async function disconnectBtgAccount(owner: string): Promise<void> {
  const db = await admin();
  try {
    const conn = await loadBtgConnection(owner);
    if (conn) await removeBtgWebhook(conn);
  } catch {
    /* silent — a leftover webhook is refused here once the credential is gone */
  }
  const { error } = await db.from("host_integration_credentials").delete().eq("owner_id", owner).eq("provider", "btg");
  if (error) throw new Error("Não foi possível desconectar o BTG Pactual. Tente novamente.");
  await db.from("malvo_items").update({ deleted_at: nowIso() }).eq("malvo_item_id", btgItemId(owner)).eq("account_owner_id", owner);
  await db.from("btg_accounts").update({ status: "INACTIVE", updated_at: nowIso() }).eq("account_owner_id", owner);
}

// ── Volta da autorização ─────────────────────────────────────────────────────

const cookieOf = (request: Request, name: string) => (request.headers.get("cookie") ?? "").split(";").map((c) => c.trim()).find((c) => c.startsWith(`${name}=`))?.slice(name.length + 1) ?? "";

/** Resposta do BTG depois do login: confere, guarda, traz contas e extrato e devolve a pessoa para Integrações. */
export async function finishBtgAuthorization(request: Request): Promise<Response> {
  const query = new URL(request.url).searchParams;
  const back = (result: "connected" | "denied" | "error") =>
    new Response(null, { status: 302, headers: { Location: siteUrl(`/admin/integracoes?btg=${result}`), "Set-Cookie": `${BTG_STATE_COOKIE}=; Path=/api/public/webhooks/btg; Max-Age=0; HttpOnly; Secure; SameSite=Lax` } });
  const state = verifyBtgState(query.get("state"));
  const cookie = cookieOf(request, BTG_STATE_COOKIE);
  if (!state || !cookie || !safeEqual(cookie, state.nonce)) {
    const { auditSecurity } = await import("@/lib/audit/platform.server");
    await auditSecurity("webhook_signature_invalid", { description: "Retorno de autorização do BTG Pactual recusado.", entityType: "webhook", entityId: "btg", severity: "warning", metadata: { signed: !!state } });
    return back("error");
  }
  const code = query.get("code");
  if (!code) return back("denied");
  const { ownerId: owner, environment } = state;
  try {
    const got = await exchangeBtgCode(code, environment);
    if (!got.cnpj) throw new Error("btg_company_missing");
    const probe: BtgConnection = { owner, environment, sealed: "", verified: false, tokens: { accessToken: got.accessToken, refreshToken: got.refreshToken, expiresAt: got.expiresAt, accountId: "", cnpj: got.cnpj } };
    const account = list(await btgCall(probe, "GET", "/banking/accounts")).find((a) => text(a["accountId"]));
    if (!account) throw new Error("btg_account_missing");
    const { encryptToken } = await import("@/lib/whatsapp.server");
    const tokens: BtgTokens = { ...probe.tokens, accountId: String(account["accountId"]), branch: text(account["branchCode"]) ?? "50", number: text(account["number"]) ?? "" };
    const db = await admin();
    const now = nowIso();
    const { error } = await db.from("host_integration_credentials").upsert(
      { owner_id: owner, provider: "btg", environment, status: "active", api_token_encrypted: encryptToken(JSON.stringify(tokens)), webhook_secret: randomBytes(24).toString("hex"), last_verified_at: now, last_error: null },
      { onConflict: "owner_id,provider" },
    );
    if (error) throw new Error("btg_write_failed");
    await saveIntegrationRawRecord(owner, "btg", "authorization", environment, got.metadata);
    // Contas de outra empresa ou do ambiente anterior deixam de aparecer como ativas.
    await db.from("btg_accounts").update({ status: "INACTIVE" }).eq("account_owner_id", owner);
    if (environment === "sandbox") await db.from("malvo_items").update({ deleted_at: now }).eq("malvo_item_id", btgItemId(owner)).eq("account_owner_id", owner);
  } catch (e) {
    console.error("[btg] conexão não concluída", e instanceof ProviderError ? e.kind : e instanceof Error ? e.message.slice(0, 40) : "erro");
    return back("error");
  }
  const webhook = await registerBtgWebhook(owner).catch(() => false);
  let synced = true;
  try {
    await syncBtg(owner);
  } catch (e) {
    // A conexão vale; o extrato pode ser trazido por "Sincronizar agora".
    synced = false;
    console.error("[btg] carga inicial incompleta", e instanceof ProviderError ? e.kind : "erro");
  }
  const { auditIntegration } = await import("@/lib/audit/platform.server");
  await auditIntegration("integration_connected", { userId: owner, integration: "btg", description: "BTG Pactual conectado à conta.", metadata: { environment, webhook, synced } });
  return back("connected");
}
