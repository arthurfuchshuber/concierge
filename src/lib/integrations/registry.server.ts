import { createHmac } from "node:crypto";
import { safeEqual } from "@/lib/cron-auth.server";
import { executeAdapterAction, type IntegrationAdapter, type IntegrationId } from "./adapter";

/** Adaptadores das integrações (contrato em `adapter.ts`). Integração nova entra aqui. */
type Draft = Omit<IntegrationAdapter, "executeAction">;
const adapter = (d: Draft): IntegrationAdapter => ({ ...d, executeAction: (context, action, input) => executeAdapterAction(d, context, action, input) });
const db = async () => (await import("@/integrations/supabase/client.server")).supabaseAdmin;
const viaDedicated = async (): Promise<void> => {
  throw new Error("Os avisos desta integração chegam pelo endereço próprio dela.");
};

const clicksign = adapter({
  id: "clicksign",
  name: "ClickSign",
  credentials: "host_integration_credentials",
  webhook: {
    kind: "account",
    verify: (request, raw, secret) => {
      const got = (request.headers.get("content-hmac") ?? "").replace(/^sha256=/i, "").trim();
      return !!got && safeEqual(got, createHmac("sha256", secret).update(raw).digest("hex"));
    },
  },
  actions: {
    send: async () => { const m = await import("@/lib/clicksign-contracts.functions"); return { parse: m.parseUploadAndSendClicksignDocument, run: m.runUploadAndSendClicksignDocument }; },
    cancel: async () => { const m = await import("@/lib/clicksign-contracts.functions"); return { parse: m.parseCancelClicksignDocument, run: m.runCancelClicksignDocument }; },
    resend: async () => { const m = await import("@/lib/clicksign-contracts.functions"); return { parse: m.parseResendClicksignNotification, run: m.runResendClicksignNotification }; },
    update_deadline: async () => { const m = await import("@/lib/clicksign-contracts.functions"); return { parse: m.parseUpdateClicksignDeadline, run: m.runUpdateClicksignDeadline }; },
  },
  async testConnection({ userId }) {
    const { data } = await (await db()).from("host_integration_credentials").select("api_token_encrypted").eq("owner_id", userId).eq("provider", "clicksign").maybeSingle();
    if (!data?.api_token_encrypted) return { ok: false, message: "O ClickSign não está conectado." };
    const { decryptToken } = await import("@/lib/whatsapp.server");
    const { providerJson, providerMessage } = await import("@/lib/provider-http.server");
    try {
      await providerJson("ClickSign", `https://app.clicksign.com/api/v1/documents?page=1&per_page=1&access_token=${encodeURIComponent(decryptToken(data.api_token_encrypted))}`, { method: "GET" });
      return { ok: true, message: "Conexão funcionando." };
    } catch (e) {
      return { ok: false, message: providerMessage(e, "ClickSign", "conferir a conexão") };
    }
  },
  async sync(context) {
    const { runSyncClicksignDocuments } = await import("@/lib/clicksign.functions");
    await runSyncClicksignDocuments({ overwriteContractStart: false }, context);
    const { count } = await (await db()).from("clicksign_documents").select("id", { count: "exact", head: true }).eq("account_owner_id", context.userId);
    return { updated: count ?? 0, message: "Contratos atualizados." };
  },
  async handleWebhook(ownerId, payload) {
    const { applyClicksignEvent } = await import("./clicksign-events.server");
    await applyClicksignEvent(ownerId, payload);
  },
});

const asaas = adapter({
  id: "asaas",
  name: "Asaas",
  credentials: "host_integration_credentials",
  webhook: { kind: "account", verify: (request, _raw, secret) => safeEqual(request.headers.get("asaas-access-token") ?? "", secret) },
  actions: {
    charge: async () => { const m = await import("@/lib/asaas.functions"); return { parse: m.parseCreateAsaasCharge, run: m.runCreateAsaasCharge }; },
    cancel_charge: async () => { const m = await import("@/lib/asaas.functions"); return { parse: m.parseCancelAsaasCharge, run: m.runCancelAsaasCharge }; },
    transfer: async () => { const m = await import("@/lib/asaas.functions"); return { parse: m.parseCreateAsaasTransfer, run: m.runCreateAsaasTransfer }; },
    check: async () => { const m = await import("@/lib/asaas.functions"); return { parse: m.parseCheckAsaasMovement, run: m.runCheckAsaasMovement }; },
  },
  async testConnection({ userId }) {
    const { asaasCall, requireAsaasKey } = await import("@/lib/asaas.server");
    const { ProviderError, providerMessage } = await import("@/lib/provider-http.server");
    try {
      await asaasCall(await requireAsaasKey(userId), "GET", "/v3/finance/balance");
      return { ok: true, message: "Conexão funcionando." };
    } catch (e) {
      return { ok: false, message: e instanceof ProviderError ? providerMessage(e, "Asaas", "conferir a conexão") : "O Asaas não está conectado." };
    }
  },
  async sync({ userId }) {
    const { requireAsaasKey, syncAsaas } = await import("@/lib/asaas.server");
    const { ProviderError, providerMessage } = await import("@/lib/provider-http.server");
    await requireAsaasKey(userId);
    try {
      return { updated: (await syncAsaas({ owner: userId })).saved, message: "Extrato atualizado." };
    } catch (e) {
      throw new Error(e instanceof ProviderError ? providerMessage(e, "Asaas", "atualizar o extrato") : "Não foi possível atualizar o extrato. Tente novamente.");
    }
  },
  async handleWebhook(ownerId, payload) {
    const { applyAsaasEvent, syncAsaas } = await import("@/lib/asaas.server");
    await applyAsaasEvent(ownerId, payload);
    await syncAsaas({ owner: ownerId });
  },
});

const btg = adapter({
  id: "btg",
  name: "BTG Pactual Empresas",
  credentials: "host_integration_credentials",
  // O BTG autentica o aviso com `Authorization: Bearer <código>`; não assina o conteúdo.
  webhook: { kind: "account", verify: (request, _raw, secret) => safeEqual((request.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "").trim(), secret) },
  actions: {
    sync: async () => { const m = await import("@/lib/btg.functions"); return { parse: m.parseSyncBtgBankData, run: m.runSyncBtgBankData }; },
    charge: async () => { const m = await import("@/lib/btg.functions"); return { parse: m.parseCreateBtgCharge, run: m.runCreateBtgCharge }; },
    extend_charge: async () => { const m = await import("@/lib/btg.functions"); return { parse: m.parseExtendBtgChargeDueDate, run: m.runExtendBtgChargeDueDate }; },
    cancel_charge: async () => { const m = await import("@/lib/btg.functions"); return { parse: m.parseCancelBtgCharge, run: m.runCancelBtgCharge }; },
    refund_pix: async () => { const m = await import("@/lib/btg.functions"); return { parse: m.parseRefundBtgPix, run: m.runRefundBtgPix }; },
    transfer: async () => { const m = await import("@/lib/btg.functions"); return { parse: m.parseCreateBtgTransfer, run: m.runCreateBtgTransfer }; },
    lookup_bill: async () => { const m = await import("@/lib/btg.functions"); return { parse: m.parseLookupBtgBill, run: m.runLookupBtgBill }; },
    check: async () => { const m = await import("@/lib/btg.functions"); return { parse: m.parseCheckBtgMovement, run: m.runCheckBtgMovement }; },
  },
  async testConnection({ userId }) {
    const { btgCall, btgMessage, requireBtg } = await import("@/lib/btg.server");
    try {
      await btgCall(await requireBtg(userId), "GET", "/banking/accounts");
      return { ok: true, message: "Conexão funcionando." };
    } catch (e) {
      return { ok: false, message: btgMessage(e, "conferir a conexão") };
    }
  },
  async sync({ userId }) {
    const { btgMessage, syncBtg } = await import("@/lib/btg.server");
    try {
      return { updated: (await syncBtg(userId)).saved, message: "Extrato atualizado." };
    } catch (e) {
      throw new Error(btgMessage(e, "atualizar as contas"));
    }
  },
  async handleWebhook(ownerId, payload) {
    const { applyBtgEvent } = await import("@/lib/btg.server");
    await applyBtgEvent(ownerId, payload);
  },
});

const focusNfe = adapter({
  id: "focus_nfe",
  name: "Notas fiscais",
  // Conexão fiscal por empresa, com o token cifrado (regra fiscal própria: só o titular, autorização humana).
  credentials: "fiscal_provider_connections",
  webhook: { kind: "dedicated", path: "/api/public/webhooks/fiscal/$connectionId/$secret" },
  actions: { cancel: async () => { const m = await import("@/lib/fiscal/fiscal.functions"); return { parse: m.parseCancelNfse, run: m.runCancelNfse }; } },
  async testConnection({ userId }) {
    const s = await import("@/lib/fiscal/service.server");
    const { db: fiscalDb, ownerId } = await s.authorizeFiscal(userId, null, "provedor.testar");
    const active = (await s.getFiscalStatusPublic(fiscalDb, ownerId)).companies.some((c) => c.status !== "Pendente");
    return active ? { ok: true, message: "Empresa ativa para emitir notas." } : { ok: false, message: "Nenhuma empresa ativa para emitir notas." };
  },
  async sync({ userId }) {
    const s = await import("@/lib/fiscal/service.server");
    const { db: fiscalDb, ownerId } = await s.authorizeFiscal(userId, null, "documentos.consultar");
    const updated = await s.refreshOpenDocuments(fiscalDb, ownerId);
    return { updated, message: "Notas em andamento conferidas." };
  },
  handleWebhook: viaDedicated,
});

const gcal = adapter({
  id: "gcal",
  name: "Google Agenda",
  // A autorização do Google é da pessoa e passa pelo conector: a chave dela fica cifrada nesta tabela.
  credentials: "app_user_connections",
  webhook: { kind: "none", reason: "O conector do Google não envia avisos; a agenda é lida ao abrir a tela." },
  actions: {
    save_event: async () => { const m = await import("@/lib/google-calendar.functions"); return { parse: m.parseSaveCalendarEvent, run: m.runSaveCalendarEvent }; },
    delete_event: async () => { const m = await import("@/lib/google-calendar.functions"); return { parse: m.parseDeleteCalendarEvent, run: m.runDeleteCalendarEvent }; },
    start_mirror: async () => { const m = await import("@/lib/google-calendar.functions"); return { parse: m.parseStartCalendarMirror, run: m.runStartCalendarMirror }; },
    stop_mirror: async () => { const m = await import("@/lib/google-calendar.functions"); return { parse: m.parseStopCalendarMirror, run: m.runStopCalendarMirror }; },
  },
  async testConnection({ userId }) {
    const { fetchCalendars, gcalMessage } = await import("@/lib/google-calendar.server");
    const { rawKeeper } = await import("@/lib/integration-raw.server");
    try {
      await fetchCalendars(userId, rawKeeper("gcal"));
      return { ok: true, message: "Conexão funcionando." };
    } catch (e) {
      return { ok: false, message: await gcalMessage(e, "conferir a conexão") };
    }
  },
  async sync(context) {
    const { fetchAllEvents, gcalMessage } = await import("@/lib/google-calendar.server");
    const { rawKeeper } = await import("@/lib/integration-raw.server");
    const { readMirror, startMirror } = await import("@/lib/google-calendar-mirror.server");
    try {
      const events = await fetchAllEvents(context.supabase, context.userId, rawKeeper("gcal"));
      const mirror = await readMirror(context.userId);
      if (mirror.calendarId) await startMirror(context.userId, mirror.calendarId);
      return { updated: events.length, message: "Agenda atualizada." };
    } catch (e) {
      throw new Error(await gcalMessage(e, "atualizar a agenda"));
    }
  },
  async handleWebhook() {
    throw new Error("O Google Agenda não envia avisos.");
  },
});

const channex = adapter({
  id: "channex",
  name: "Airbnb",
  // Uma chave da plataforma atende todas as contas; o cofre bruto dela já existia (`channex_raw_records`).
  credentials: "ambiente da plataforma",
  webhook: { kind: "dedicated", path: "/api/public/webhook-channex-reservas" },
  actions: { resolve_alteration: async () => { const m = await import("@/lib/reservation-alteration.functions"); return { parse: m.parseResolveReservationAlteration, run: m.runResolveReservationAlteration }; } },
  async testConnection({ userId }) {
    const n = await connectedListings(userId);
    return n ? { ok: true, message: `${n} ${n === 1 ? "anúncio conectado" : "anúncios conectados"}.` } : { ok: false, message: "Nenhum anúncio do Airbnb conectado." };
  },
  async sync({ userId }) {
    return { updated: await connectedListings(userId), message: "O Airbnb atualiza sozinho a cada mudança. Para um anúncio, use Atualizar do Airbnb no imóvel." };
  },
  handleWebhook: viaDedicated,
});

async function connectedListings(ownerId: string): Promise<number> {
  const { loadConnectedListings } = await import("@/lib/billing/connected-listings.server");
  return (await loadConnectedListings((await db()) as never, ownerId)).length;
}

export const INTEGRATIONS: Readonly<Record<IntegrationId, IntegrationAdapter>> = { clicksign, asaas, focus_nfe: focusNfe, gcal, channex, btg };

export function integrationById(id: string): IntegrationAdapter | null {
  return Object.hasOwn(INTEGRATIONS, id) ? INTEGRATIONS[id as IntegrationId] : null;
}
