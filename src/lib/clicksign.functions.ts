import { createServerFn, createServerOnlyFn } from "@tanstack/react-start";
import type { ScreenContext } from "@/lib/screen-routine";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

export type ClicksignConfigPublic = {
  environment: "production" | "sandbox";
  status: "pending" | "active" | "error";
  hasToken: boolean;
  lastVerifiedAt: string | null;
  lastSyncAt: string | null;
  lastError: string | null;
  documentsCount: number;
  ownerId: string;
  webhookSecretMasked: string;
  hasWebhookSecret: boolean;
  webhookLastEventAt: string | null;
};

const SAVE_INPUT = z.object({
  apiToken: z.string().trim().min(10).max(500).optional(),
  environment: z.literal("production").default("production"),
});

function newWebhookSecret(): string {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

// Nunca devolvemos o segredo do webhook em texto puro para o cliente: qualquer
// membro ativo da conta consegue ler essa resposta e poderia forjar chamadas ao
// endpoint público do ClickSign. Mostramos apenas uma versão mascarada.
function maskSecret(s: string | null): string {
  if (!s) return "";
  if (s.length <= 8) return "•".repeat(s.length);
  return `${s.slice(0, 4)}${"•".repeat(Math.min(s.length - 8, 24))}${s.slice(-4)}`;
}

export const getMyClicksignConfig = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((raw) => z.object({ ownerId: z.string().uuid().nullish() }).parse(raw ?? {}))
  .handler(async ({ data: input, context }): Promise<ClicksignConfigPublic> => {
    const { supabase, userId } = context;
    const { resolveAuthorizedAccountOwnerId } = await import("@/lib/account-scope.server");
    const ownerId = await resolveAuthorizedAccountOwnerId(supabase, userId, input.ownerId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data } = await supabaseAdmin
      .from("host_integration_credentials")
      .select(
        "environment, status, api_token_encrypted, last_verified_at, last_sync_at, last_error, webhook_secret, webhook_last_event_at",
      )
      .eq("owner_id", ownerId)
      .eq("provider", "clicksign")
      .maybeSingle();
    const { count } = await supabaseAdmin
      .from("clicksign_documents")
      .select("id", { count: "exact", head: true })
      .eq("account_owner_id", ownerId);
    return {
      environment: (data?.environment as ClicksignConfigPublic["environment"]) ?? "production",
      status: (data?.status as ClicksignConfigPublic["status"]) ?? "pending",
      hasToken: Boolean(data?.api_token_encrypted),
      lastVerifiedAt: (data?.last_verified_at as string) ?? null,
      lastSyncAt: (data?.last_sync_at as string) ?? null,
      lastError: (data?.last_error as string) ?? null,
      documentsCount: count ?? 0,
      ownerId,
      webhookSecretMasked: maskSecret((data?.webhook_secret as string) ?? null),
      hasWebhookSecret: Boolean(data?.webhook_secret),
      webhookLastEventAt: (data?.webhook_last_event_at as string) ?? null,
    };
  });

/**
 * ClickSign é da EMPRESA (regra do titular, 28/12/2026): conectar, trocar chave, sincronizar e desconectar valem para
 * a CONTA, e só titular, sócio ou administrador fazem (`resolveManagedAccountOwnerId`). Para o sócio as linhas são do
 * titular (a proteção de linha do banco as esconde), então a rotina usa o cliente de serviço e filtra pela conta.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const companyAccount = createServerOnlyFn(async (context: { supabase: any; userId: string }) => {
  const { resolveManagedAccountOwnerId } = await import("@/lib/account-management.server");
  const accountId = await resolveManagedAccountOwnerId(context.supabase, context.userId, null);
  const supabase = accountId === context.userId ? context.supabase : (await import("@/integrations/supabase/client.server")).supabaseAdmin;
  return { accountId, supabase };
});

export const rotateMyClicksignWebhookSecret = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((raw) => z.object({ secret: z.string().trim().min(8).max(200) }).parse(raw ?? {}))
  .handler(async ({ data, context }) => {
    const { enforce } = await import("@/lib/permissions/permission.enforce.server");
    await enforce(context.userId, "integracoes.write", {});
    const { accountId: userId, supabase } = await companyAccount(context);
    const secret = data.secret;
    const { error } = await supabase
      .from("host_integration_credentials")
      .update({ webhook_secret: secret })
      .eq("owner_id", userId)
      .eq("provider", "clicksign");
    if (error) throw new Error(error.message);
    return { webhookSecret: secret };
  });

export const saveMyClicksignConfig = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((raw) => SAVE_INPUT.parse(raw))
  .handler(async ({ data, context }) => {
    const { enforce } = await import("@/lib/permissions/permission.enforce.server");
    await enforce(context.userId, "integracoes.write", {});
    // `userId` daqui em diante é a CONTA (titular); quem agiu segue em `context.userId`.
    const { accountId: userId, supabase } = await companyAccount(context);
    const { csFetch } = await import("@/lib/clicksign.server");
    const { encryptToken, decryptToken } = await import("@/lib/whatsapp.server");

    let token = data.apiToken ?? "";
    if (!token) {
      const { data: existing } = await (
        await import("@/integrations/supabase/client.server")
      ).supabaseAdmin
        .from("host_integration_credentials")
        .select("api_token_encrypted")
        .eq("owner_id", userId)
        .eq("provider", "clicksign")
        .maybeSingle();
      if (!existing?.api_token_encrypted) throw new Error("Informe a chave de API do ClickSign.");
      token = decryptToken(existing.api_token_encrypted as string);
    }

    // ClickSign não tem /me: validamos listando 1 documento.
    try {
      await csFetch(token, "production", "/api/v1/documents?page=1&per_page=1");
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      await supabase.from("host_integration_credentials").upsert(
        {
          owner_id: userId,
          provider: "clicksign",
          environment: "production",
          status: "error",
          last_error: msg,
        },
        { onConflict: "owner_id,provider" },
      );
      throw new Error(`Chave inválida: ${msg}`);
    }

    // A chave e o segredo não são legíveis pela sessão do usuário, e o upsert exige essa leitura: a gravação é do
    // servidor, sempre na conta de quem está logado e depois da permissão conferida acima.
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: prev } = await supabaseAdmin
      .from("host_integration_credentials")
      .select("webhook_secret")
      .eq("owner_id", userId)
      .eq("provider", "clicksign")
      .maybeSingle();

    const { error } = await supabaseAdmin.from("host_integration_credentials").upsert(
      {
        owner_id: userId,
        provider: "clicksign",
        environment: "production",
        api_token_encrypted: encryptToken(token),
        status: "active",
        last_error: null,
        last_verified_at: new Date().toISOString(),
        webhook_secret: (prev?.webhook_secret as string) ?? newWebhookSecret(),
      },
      { onConflict: "owner_id,provider" },
    );
    if (error) throw new Error(error.message);
    const { auditIntegration } = await import("@/lib/audit/platform.server");
    await auditIntegration("integration_connected", {
      userId: context.userId,
      integration: "clicksign",
      description: "Credenciais da ClickSign salvas/atualizadas.",
    });
    return { ok: true };
  });

export const parseDisconnectMyClicksign = (raw: unknown) => z.object({ purge: z.boolean().default(false) }).parse(raw ?? {});
export const disconnectMyClicksign = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseDisconnectMyClicksign)
  .handler(async ({ data, context }) => runDisconnectMyClicksign(data, context));

/** Corpo da função acima, fora do server function para a API do ConciergeIA (17/12/2026) chamar a MESMA rotina da tela. */
export const runDisconnectMyClicksign = createServerOnlyFn(async (data: ReturnType<typeof parseDisconnectMyClicksign>, context: ScreenContext) => {
    const { enforce } = await import("@/lib/permissions/permission.enforce.server");
    await enforce(context.userId, "integracoes.write", {});
    // `userId` daqui em diante é a CONTA (titular); quem agiu segue em `context.userId`.
    const { accountId: userId, supabase } = await companyAccount(context);

    if (data.purge) {
      // Remove tudo que a integração criou: contratos importados e os cadastros
      // gerados automaticamente (os manuais permanecem intactos).
      const [{ data: owners }, { data: providers }] = await Promise.all([
        supabase
          .from("property_owners")
          .select("id")
          .eq("account_owner_id", userId)
          .eq("created_via", "clicksign"),
        supabase
          .from("service_providers")
          .select("id")
          .eq("account_owner_id", userId)
          .eq("created_via", "clicksign"),
      ]);
      const ids = [...(owners ?? []).map((r: { id: string }) => r.id), ...(providers ?? []).map((r: { id: string }) => r.id)];
      if (ids.length) {
        await supabase
          .from("stakeholder_link_aliases")
          .delete()
          .eq("account_owner_id", userId)
          .in("stakeholder_id", ids);
      }
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      await supabaseAdmin.from("clicksign_documents").delete().eq("account_owner_id", userId);
      if (owners?.length) {
        await supabase
          .from("property_owners")
          .delete()
          .eq("account_owner_id", userId)
          .eq("created_via", "clicksign");
      }
      if (providers?.length) {
        await supabase
          .from("service_providers")
          .delete()
          .eq("account_owner_id", userId)
          .eq("created_via", "clicksign");
      }
    }

    await supabase
      .from("host_integration_credentials")
      .delete()
      .eq("owner_id", userId)
      .eq("provider", "clicksign");
    const { auditIntegration } = await import("@/lib/audit/platform.server");
    await auditIntegration("integration_disconnected", {
      userId,
      integration: "clicksign",
      description: data.purge
        ? "ClickSign desconectada com expurgo dos dados importados."
        : "ClickSign desconectada (dados importados mantidos).",
      severity: data.purge ? "warning" : "notice",
      metadata: { purge: data.purge },
    });
    return { ok: true, purged: data.purge };
  });


const SYNC_INPUT = z.object({
  // Quando true, aplica a data do ClickSign mesmo em cadastros cuja "Início
  // do contrato" já foi definida manualmente com um valor diferente. Só deve
  // vir true depois que a própria pessoa confirmar isso na tela.
  overwriteContractStart: z.boolean().default(false),
});

export const syncMyClicksignDocuments = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((raw) => SYNC_INPUT.parse(raw ?? {}))
  .handler(async ({ context, data }) => runSyncClicksignDocuments(data, context));

/** Corpo da função acima, fora do server function para a API do ConciergeIA (17/12/2026) chamar a MESMA rotina da tela. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const runSyncClicksignDocuments = createServerOnlyFn(async (data: z.infer<typeof SYNC_INPUT>, context: { supabase: any; userId: string }) => {
    const { enforce } = await import("@/lib/permissions/permission.enforce.server");
    await enforce(context.userId, "integracoes.write", {});
    // `userId` daqui em diante é a CONTA (titular); quem agiu segue em `context.userId`.
    const { accountId: userId, supabase } = await companyAccount(context);
    const { decryptToken } = await import("@/lib/whatsapp.server");
    const cs = await import("@/lib/clicksign.server");

    const { data: cred } = await (
      await import("@/integrations/supabase/client.server")
    ).supabaseAdmin
      .from("host_integration_credentials")
      .select("environment, api_token_encrypted")
      .eq("owner_id", userId)
      .eq("provider", "clicksign")
      .maybeSingle();
    if (!cred?.api_token_encrypted) throw new Error("Conecte o ClickSign antes de importar.");
    const token = decryptToken(cred.api_token_encrypted as string);
    const env = "production" as const;

    // 1. Baixa todos os documentos (com detalhes/signatários).
    type Doc = { csDoc: Record<string, unknown>; signers: Array<Record<string, unknown>> };
    const docs: Doc[] = [];
    // Sem recorte de período: percorre todas as páginas da conta.
    for (let page = 1; page <= 400; page++) {
      const res = await cs.csFetch(token, env, `/api/v1/documents?page=${page}&per_page=50`);
      const raw = (res["documents"] ?? res["document"] ?? []) as unknown;
      const list = (Array.isArray(raw) ? raw : [raw]) as Array<Record<string, unknown>>;
      if (!list.length) break;
      for (const summary of list) {
        const key = summary?.["key"];
        if (!key) continue;
        let csDoc = summary;
        let signers = (summary["signers"] as Array<Record<string, unknown>>) ?? [];
        try {
          const detail = await cs.csFetch(token, env, `/api/v1/documents/${safeClicksignKey(key)}`);
          const d = (detail["document"] ?? detail) as Record<string, unknown>;
          csDoc = { ...summary, ...d };
          const sigs =
            d["signers"] ??
            (Array.isArray(d["signatures"])
              ? (d["signatures"] as Array<Record<string, unknown>>).map(
                  (s) => (s["signer"] ?? s) as Record<string, unknown>,
                )
              : []);
          signers = (sigs as Array<Record<string, unknown>>) ?? [];
        } catch {
          /* silent — signer detail failure keeps document summary */
        }
        docs.push({ csDoc, signers });
      }
      if (list.length < 50) break;
    }
    const { saveIntegrationRawRecords } = await import("@/lib/integration-raw.server");
    await saveIntegrationRawRecords(userId, "clicksign", docs.map((d) => ({ entityType: "document", remoteId: String(d.csDoc["key"]), payload: d.csDoc })));

    // Hóspedes só dos imóveis DESTA conta, filtrados aqui e não só pela RLS: a rotina também roda com o cliente de
    // serviço (API do ConciergeIA, 17/12/2026), que enxerga todas as contas.
    const { data: ownProps } = await supabase.from("properties").select("id").eq("owner_id", userId).limit(1000);
    const ownPropertyIds = ((ownProps ?? []) as Array<{ id: string }>).map((r) => r.id);
    // 2. Base de stakeholders da conta + vínculos aprendidos.
    const [{ data: owners }, { data: providers }, { data: guests }, { data: aliases }] =
      await Promise.all([
        supabase
          .from("property_owners")
          .select("id, name, trade_name, email, doc, phone")
          .eq("account_owner_id", userId),
        supabase
          .from("service_providers")
          .select("id, name, trade_name, email, doc, phone")
          .eq("account_owner_id", userId),
        supabase
          .from("guide_access_logs")
          .select("guest_name, property_id")
          .in("property_id", ownPropertyIds.length ? ownPropertyIds : ["00000000-0000-0000-0000-000000000000"])
          .not("guest_name", "is", null)
          .limit(1000),
        supabase
          .from("stakeholder_link_aliases")
          .select("alias_kind, alias_value, stakeholder_type, stakeholder_id")
          .eq("account_owner_id", userId),
      ]);
    const matching = await import("@/lib/stakeholder-matching.server");
    const index = matching.buildMatchIndex(
      (owners ?? []) as never,
      (providers ?? []) as never,
      (aliases ?? []) as never,
    );
    const internal = cs.buildInternalSignerSet(docs);

    let inserted = 0;
    let updated = 0;
    let linked = 0;

    // Cadastros tocados nesta sincronização (documento novo/atualizado e
    // vinculado a um proprietário ou prestador) — no final, tentamos extrair
    // os dados do contrato (endereço, documento etc.) e o início de vigência
    // de cada um, exatamente como o botão "Atualizar Dados" já fazia. Assim
    // "Importar contratos" já deixa o cadastro atualizado, sem precisar de
    // um segundo clique.
    const touched = new Map<string, { kind: "owner" | "provider"; id: string }>();

    for (const { csDoc, signers } of docs) {
      const key = String(csDoc["key"]);
      const filename =
        (csDoc["filename"] as string) ?? (csDoc["path"] as string) ?? "Documento ClickSign";
      const signer = cs.selectCounterpartSigner(signers, filename, internal);

      let stakeholderType: string | null = null;
      let stakeholderId: string | null = null;
      let guestName: string | null = null;
      let propertyId: string | null = null;

      const hit = signer
        ? matching.resolveStakeholder(index, {
            docs: [cs.signerDoc(signer)],
            emails: [String(signer["email"] ?? "")],
            phones: [String(signer["phone_number"] ?? signer["phone"] ?? "")],
            texts: [String(signer["name"] ?? ""), filename],
          })
        : null;

      if (hit) {
        stakeholderType = hit.type;
        stakeholderId = hit.id;
      } else if (signer) {
        const sName = cs.normalize(signer["name"]);
        const g = ((guests ?? []) as Array<{ guest_name: string | null; property_id?: string | null }>).find((row) => sName && cs.normalize(row.guest_name) === sName);
        if (g) {
          stakeholderType = "guest";
          guestName = g.guest_name as string;
          propertyId = (g.property_id as string) ?? null;
        }
      }
      if (stakeholderType) linked++;
      if ((stakeholderType === "owner" || stakeholderType === "provider") && stakeholderId) {
        touched.set(`${stakeholderType}:${stakeholderId}`, {
          kind: stakeholderType,
          id: stakeholderId,
        });
      }

      const downloads = (csDoc["downloads"] as Record<string, unknown> | undefined) ?? {};
      const payload = {
        account_owner_id: userId,
        document_key: key,
        name: filename,
        status: (csDoc["status"] as string) ?? "unknown",
        signers: signers as never,
        url_original: (downloads["original_file_url"] as string) ?? null,
        url_signed: (downloads["signed_file_url"] as string) ?? null,
        finished_at: (csDoc["finished_at"] as string) ?? null,
        deadline_at: (csDoc["deadline_at"] as string) ?? null,
        stakeholder_type: stakeholderType,
        stakeholder_id: stakeholderId,
        guest_name: guestName,
        property_id: propertyId,
        raw: csDoc as never,
        synced_at: new Date().toISOString(),
      };

      const { data: existing } = await supabase
        .from("clicksign_documents")
        .select("id, status, signers, stakeholder_type, stakeholder_id")
        .eq("account_owner_id", userId)
        .eq("document_key", key)
        .maybeSingle();

      if (existing) {
        payload.signers = cs.mergeSigners(existing.signers, signers) as never;
        // Contrato enviado daqui já nasce com o cadastro escolhido pela pessoa: sem outro vínculo encontrado, ele fica.
        const keep = [...(owners ?? []), ...(providers ?? [])].some((r) => r.id === existing.stakeholder_id);
        if (!stakeholderType && keep) {
          stakeholderType = payload.stakeholder_type = existing.stakeholder_type;
          stakeholderId = payload.stakeholder_id = existing.stakeholder_id;
        }
      }

      if (existing) {
        await (await import("@/integrations/supabase/client.server")).supabaseAdmin
          .from("clicksign_documents").update(payload).eq("id", existing.id).eq("account_owner_id", userId);
        updated++;
      } else {
        await (await import("@/integrations/supabase/client.server")).supabaseAdmin
          .from("clicksign_documents").insert(payload);
        inserted++;
      }

      // Linha do tempo: todo documento novo ou com mudança de status vira um
      // registro datado na ficha do proprietário/prestador vinculado.
      const prevStatus = (existing?.status as string | null) ?? null;
      const newStatus = payload.status;
      if (stakeholderId && stakeholderType !== "guest" && (!existing || prevStatus !== newStatus)) {
        await supabase.from("stakeholder_events").insert({
          account_owner_id: userId,
          stakeholder_type: stakeholderType as string,
          stakeholder_id: stakeholderId,
          kind: "clicksign",
          message: existing
            ? `Contrato "${filename}" mudou de status: ${prevStatus ?? "—"} → ${newStatus}.`
            : `Contrato "${filename}" importado do ClickSign (status: ${newStatus}).`,
          metadata: {
            source: "clicksign",
            document_key: key,
            document_name: filename,
            status: newStatus,
            previous_status: prevStatus,
            signed_url: payload.url_signed,
            original_url: payload.url_original,
            finished_at: payload.finished_at,
            at: new Date().toISOString(),
          } as never,
          created_by: userId,
        });
      }
    }

    await supabase
      .from("host_integration_credentials")
      .update({
        last_sync_at: new Date().toISOString(),
        status: "active",
        last_error: null,
      })
      .eq("owner_id", userId)
      .eq("provider", "clicksign");

    // 3. Preenche os cadastros vinculados nesta sincronização: campos vazios
    // (endereço, documento etc.) e o início de vigência a partir do primeiro
    // documento assinado — nunca sobrescrevendo um valor já definido, a
    // menos que a pessoa confirme (mesma regra do botão "Atualizar Dados").
    const { fillFromContract, fillContractStartFromClicksign } =
      await import("@/lib/contract-fill.server");
    let dataFilled = 0;
    let contractStartFilled = 0;
    let contractStartOverwritten = 0;
    const contractStartConflicts: Array<{
      kind: "owner" | "provider";
      id: string;
      name: string | null;
      current: string | null;
      suggested: string | null;
    }> = [];

    for (const t of Array.from(touched.values()).slice(0, 60)) {
      try {
        const r = await fillFromContract(supabase, userId, t.kind, t.id);
        if (r.filled.length) dataFilled += 1;
      } catch {
        /* silent — unreadable contract file does not block remaining documents */
      }
      try {
        const csr = await fillContractStartFromClicksign(
          supabase,
          userId,
          t.kind,
          t.id,
          data.overwriteContractStart,
        );
        if (csr.status === "filled") contractStartFilled += 1;
        else if (csr.status === "overwritten") contractStartOverwritten += 1;
        else if (csr.status === "conflict") {
          contractStartConflicts.push({
            kind: t.kind,
            id: t.id,
            name: csr.name,
            current: csr.current,
            suggested: csr.suggested,
          });
        }
      } catch {
        /* silent — contract start sync failure does not block remaining documents */
      }
    }

    return {
      inserted,
      updated,
      linked,
      total: docs.length,
      dataFilled,
      contractStartFilled,
      contractStartOverwritten,
      contractStartConflicts,
    };
});

export const parseListMyClicksignDocuments = (raw: unknown) => z.object({ ownerId: z.string().uuid().nullish() }).parse(raw ?? {});
export const listMyClicksignDocuments = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseListMyClicksignDocuments)
  .handler(async ({ data, context }) => runListMyClicksignDocuments(data, context));

/** Corpo da rotina acima, fora do server function para a API do ConciergeIA chamar a MESMA rotina da tela. */
export const runListMyClicksignDocuments = createServerOnlyFn(async (input: ReturnType<typeof parseListMyClicksignDocuments>, context: ScreenContext) => {
    const { supabase, userId } = context;
    const { resolveAuthorizedAccountOwnerId } = await import("@/lib/account-scope.server");
    const ownerId = await resolveAuthorizedAccountOwnerId(supabase, userId, input.ownerId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data } = await supabaseAdmin
      .from("clicksign_documents")
      .select(
        "id, document_key, name, status, signers, url_signed, url_original, finished_at, deadline_at, canceled_at, cancellation_reason, stakeholder_type, stakeholder_id, guest_name, synced_at",
      )
      .eq("account_owner_id", ownerId)
      .order("finished_at", { ascending: false, nullsFirst: false })
      .limit(200);
    return { documents: data ?? [] };
  });

/**
 * Devolve uma URL de download recém-assinada para um documento.
 * As URLs salvas no banco expiram (S3 signed) e retornam "AccessDenied".
 */
export const parseGetClicksignDocumentUrl = (raw: unknown) => z.object({ id: z.string().uuid() }).parse(raw);
export const getClicksignDocumentUrl = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseGetClicksignDocumentUrl)
  .handler(async ({ data, context }) => runGetClicksignDocumentUrl(data, context));

/** Corpo da rotina acima, fora do server function para a API do ConciergeIA chamar a MESMA rotina da tela. */
export const runGetClicksignDocumentUrl = createServerOnlyFn(async (data: ReturnType<typeof parseGetClicksignDocumentUrl>, context: ScreenContext) => {
    const { supabase, userId } = context;
    const { data: doc } = await supabase
      .from("clicksign_documents")
      .select("document_key, url_signed, url_original")
      .eq("id", data.id)
      .eq("account_owner_id", userId)
      .maybeSingle();
    if (!doc) throw new Error("Documento não encontrado.");

    const fallback = (doc.url_signed as string) ?? (doc.url_original as string) ?? null;

    try {
      const { decryptToken } = await import("@/lib/whatsapp.server");
      const cs = await import("@/lib/clicksign.server");
      const { data: cred } = await (
        await import("@/integrations/supabase/client.server")
      ).supabaseAdmin
        .from("host_integration_credentials")
        .select("api_token_encrypted")
        .eq("owner_id", userId)
        .eq("provider", "clicksign")
        .maybeSingle();
      if (!cred?.api_token_encrypted) return { url: fallback };
      const token = decryptToken(cred.api_token_encrypted as string);
      const detail = await cs.csFetch(
        token,
        "production",
        `/api/v1/documents/${safeClicksignKey(doc.document_key)}`,
      );
      const d = (detail["document"] ?? detail) as Record<string, unknown>;
      const downloads = (d["downloads"] as Record<string, unknown> | undefined) ?? {};
      const fresh =
        (downloads["signed_file_url"] as string) ??
        (downloads["original_file_url"] as string) ??
        null;
      if (fresh) {
        await (await import("@/integrations/supabase/client.server")).supabaseAdmin
          .from("clicksign_documents")
          .update({
            url_signed: (downloads["signed_file_url"] as string) ?? null,
            url_original: (downloads["original_file_url"] as string) ?? null,
          })
          .eq("id", data.id).eq("account_owner_id", userId);
        return { url: fresh };
      }
    } catch {
      /* silent — clicksign fallback url preserved */
    }
    return { url: fallback };
  });

/**
 * Baixa o PDF no servidor e devolve em base64. A URL assinada do ClickSign
 * costuma vir com `Content-Disposition: attachment` e bloqueio de origem, o
 * que impede o navegador de exibir o arquivo dentro do visualizador. Servindo
 * o conteúdo por aqui, o cliente monta um blob local e o PDF abre normalmente.
 */
export const getClicksignDocumentFile = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((raw) => z.object({ id: z.string().uuid() }).parse(raw))
  .handler(async ({ data, context }) => runGetClicksignDocumentFile(data, context));

/** Corpo da função acima, fora do server function para a API do ConciergeIA (17/12/2026) chamar a MESMA rotina da tela. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const runGetClicksignDocumentFile = createServerOnlyFn(async (data: { id: string }, context: { supabase: any; userId: string }) => {
    const { supabase, userId } = context;
    const { data: doc } = await supabase
      .from("clicksign_documents")
      .select("document_key, url_signed, url_original")
      .eq("id", data.id)
      .eq("account_owner_id", userId)
      .maybeSingle();
    if (!doc) throw new Error("Documento não encontrado.");

    let url = (doc.url_signed as string) ?? (doc.url_original as string) ?? null;

    // Renova o link antes de baixar (os links salvos expiram).
    try {
      const { decryptToken } = await import("@/lib/whatsapp.server");
      const cs = await import("@/lib/clicksign.server");
      const { data: cred } = await (
        await import("@/integrations/supabase/client.server")
      ).supabaseAdmin
        .from("host_integration_credentials")
        .select("api_token_encrypted")
        .eq("owner_id", userId)
        .eq("provider", "clicksign")
        .maybeSingle();
      if (cred?.api_token_encrypted) {
        const token = decryptToken(cred.api_token_encrypted as string);
        const detail = await cs.csFetch(
          token,
          "production",
          `/api/v1/documents/${safeClicksignKey(doc.document_key)}`,
        );
        const d = (detail["document"] ?? detail) as Record<string, unknown>;
        const downloads = (d["downloads"] as Record<string, unknown> | undefined) ?? {};
        url =
          (downloads["signed_file_url"] as string) ??
          (downloads["original_file_url"] as string) ??
          url;
      }
    } catch {
      /* silent — clicksign saved url preserved */
    }

    if (!url) throw new Error("Documento sem arquivo disponível.");
    // Os links salvos ficam numa linha editável: só baixa de hosts da Clicksign/armazenamento dela, por https.
    let host = "";
    try {
      const u = new URL(url);
      if (u.protocol === "https:") host = u.hostname.toLowerCase();
    } catch {
      /* silent — malformed url rejected by host allowlist below */
    }
    const allowed = /(^|\.)clicksign\.com$/.test(host) || /^[a-z0-9.-]+\.s3[a-z0-9.-]*\.amazonaws\.com$/.test(host);
    if (!allowed) throw new Error("Documento sem arquivo disponível.");

    const res = await fetch(url, { redirect: "error" });
    if (!res.ok) throw new Error(`Não foi possível baixar o documento (${res.status}).`);
    const buf = new Uint8Array(await res.arrayBuffer());
    let binary = "";
    for (let i = 0; i < buf.length; i += 8192) {
      binary += String.fromCharCode(...buf.subarray(i, i + 8192));
    }
    return {
      base64: btoa(binary),
      contentType: res.headers.get("content-type") ?? "application/pdf",
    };
});

/**
 * Lê o contrato mais recente vinculado ao cadastro e preenche os campos que
 * ainda estão vazios (nascimento, telefone, CEP e endereço completo) a partir
 * do quadro "CONTRATANTE" da primeira página do documento.
 */
export const parseExtractClicksignPartyData = (raw: unknown) =>
    z.object({ kind: z.enum(["owner", "provider"]), id: z.string().uuid() }).parse(raw);
export const extractClicksignPartyData = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseExtractClicksignPartyData)
  .handler(async ({ data, context }) => runExtractClicksignPartyData(data, context));

/** Corpo da função acima, fora do server function para a API do ConciergeIA (17/12/2026) chamar a MESMA rotina da tela. */
export const runExtractClicksignPartyData = createServerOnlyFn(async (data: ReturnType<typeof parseExtractClicksignPartyData>, context: ScreenContext) => {
    const { supabase, userId } = context;
    const table = data.kind === "provider" ? "service_providers" : "property_owners";

    const { data: row } = await supabase
      .from(table)
      .select("*")
      .eq("id", data.id)
      .eq("account_owner_id", userId)
      .maybeSingle();
    if (!row) throw new Error("Cadastro não encontrado.");

    const { data: docs } = await supabase
      .from("clicksign_documents")
      .select("id, name, document_key, url_signed, url_original, finished_at, created_at")
      .eq("account_owner_id", userId)
      .eq("stakeholder_type", data.kind)
      .eq("stakeholder_id", data.id)
      .order("finished_at", { ascending: false, nullsFirst: false })
      .limit(1);
    const doc = (docs ?? [])[0];
    if (!doc) {
      return {
        updated: 0,
        fields: [] as string[],
        found: null,
        contractStart: null,
        notice: "Nenhum contrato vinculado a este cadastro.",
      };
    }

    // URL recém-assinada (as salvas expiram).
    let url = (doc.url_signed as string) ?? (doc.url_original as string) ?? null;
    try {
      const { decryptToken } = await import("@/lib/whatsapp.server");
      const cs = await import("@/lib/clicksign.server");
      const { data: cred } = await (
        await import("@/integrations/supabase/client.server")
      ).supabaseAdmin
        .from("host_integration_credentials")
        .select("api_token_encrypted")
        .eq("owner_id", userId)
        .eq("provider", "clicksign")
        .maybeSingle();
      if (cred?.api_token_encrypted) {
        const token = decryptToken(cred.api_token_encrypted as string);
        const detail = await cs.csFetch(
          token,
          "production",
          `/api/v1/documents/${safeClicksignKey(doc.document_key)}`,
        );
        const d = (detail["document"] ?? detail) as Record<string, unknown>;
        const dl = (d["downloads"] as Record<string, unknown> | undefined) ?? {};
        url = (dl["signed_file_url"] as string) ?? (dl["original_file_url"] as string) ?? url;
      }
    } catch {
      /* silent — clicksign saved url preserved */
    }
    if (!url) {
      return {
        updated: 0,
        fields: [] as string[],
        found: null,
        contractStart: null,
        notice: "Documento sem arquivo disponível para leitura.",
      };
    }

    const ex = await import("@/lib/contract-extract.server");
    const page = await ex.firstPageText(url);
    const party = await ex.parseContratante(ex.contratanteBlock(page), {
      origin: "document.contract_extraction",
      tenantId: userId,
    });

    const fields = [
      "birth_date",
      "phone",
      "cep",
      "address",
      "district",
      "city",
      "state",
      "email",
      "doc",
    ] as const;
    const patch: Record<string, unknown> = {};
    for (const f of fields) {
      const current = (row as Record<string, unknown>)[f];
      const next = party[f as keyof typeof party];
      if (next && !String(current ?? "").trim()) patch[f] = next;
    }
    if (patch["phone"] && !String((row as Record<string, unknown>)["phone_country"] ?? "").trim()) {
      patch["phone_country"] = "55";
    }

    // Início do contrato — sempre a partir do primeiro documento já assinado
    // (não necessariamente este, se houver mais de um). Nunca sobrescreve um
    // valor manual: se já houver uma data diferente, isso vira um "conflito"
    // resolvido depois em Integrações > ClickSign > Atualizar Dados.
    const { fillContractStartFromClicksign } = await import("@/lib/contract-fill.server");
    const contractStart = await fillContractStartFromClicksign(
      supabase,
      userId,
      data.kind,
      data.id,
      false,
    );

    if (Object.keys(patch).length === 0) {
      return { updated: 0, fields: [] as string[], found: party, contractStart };
    }

    const { error } = await supabase
      .from(table)
      .update(patch as never)
      .eq("id", data.id)
      .eq("account_owner_id", userId);
    if (error) throw new Error(error.message);

    const labels: Record<string, string> = {
      birth_date: "data de nascimento",
      phone: "telefone",
      cep: "CEP",
      address: "endereço",
      district: "bairro",
      city: "cidade",
      state: "estado",
      email: "e-mail",
      doc: "documento",
    };
    const filled = Object.keys(patch).filter((k) => labels[k]);
    await supabase.from("stakeholder_events").insert({
      account_owner_id: userId,
      stakeholder_type: data.kind,
      stakeholder_id: data.id,
      kind: "clicksign",
      message: `Dados extraídos do contrato "${doc.name ?? "ClickSign"}": ${filled
        .map((k) => labels[k])
        .join(", ")}.`,
      metadata: {
        source: "clicksign_contract_extract",
        document_id: doc.id,
        fields: filled,
      } as never,
      created_by: userId,
    });

    return { updated: filled.length, fields: filled, found: party, contractStart };
  });


/**
 * "Atualizar Dados": varre todos os cadastros vinculados a contratos ClickSign
 * e preenche APENAS os campos que estiverem vazios.
 */
const REFRESH_STAKEHOLDER_DATA_INPUT = z.object({
  // Quando true, aplica a data do ClickSign mesmo em cadastros cuja "Início
  // do contrato" já foi definida manualmente com um valor diferente. Só deve
  // vir true depois que a própria pessoa confirmar isso na tela.
  overwriteContractStart: z.boolean().default(false),
});

export const parseRefreshClicksignStakeholderData = (raw: unknown) => REFRESH_STAKEHOLDER_DATA_INPUT.parse(raw ?? {});
export const refreshClicksignStakeholderData = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseRefreshClicksignStakeholderData)
  .handler(async ({ data, context }) => runRefreshClicksignStakeholderData(data, context));

/** Corpo da função acima, fora do server function para a API do ConciergeIA (17/12/2026) chamar a MESMA rotina da tela. */
export const runRefreshClicksignStakeholderData = createServerOnlyFn(async (data: ReturnType<typeof parseRefreshClicksignStakeholderData>, context: ScreenContext) => {
    const { supabase, userId } = context;

    const { data: docs } = await supabase
      .from("clicksign_documents")
      .select("stakeholder_type, stakeholder_id")
      .eq("account_owner_id", userId)
      .not("stakeholder_id", "is", null)
      .in("stakeholder_type", ["owner", "provider"]);

    const seen = new Set<string>();
    const targets: Array<{ kind: "owner" | "provider"; id: string }> = [];
    for (const d of docs ?? []) {
      const kind = d.stakeholder_type as "owner" | "provider";
      const id = d.stakeholder_id as string;
      const key = `${kind}:${id}`;
      if (!id || seen.has(key)) continue;
      seen.add(key);
      targets.push({ kind, id });
    }

    const { fillFromContract, fillContractStartFromClicksign } =
      await import("@/lib/contract-fill.server");
    let updated = 0;
    let failed = 0;
    const fields = new Set<string>();

    let contractStartFilled = 0;
    let contractStartOverwritten = 0;
    // Diagnóstico: quantos dos cadastros vinculados têm ALGUM documento com
    // assinatura concluída (finished_at). Se isso ficar em 0, o problema não
    // é vínculo (já sabemos que há vínculo — "scanned" > 0) e sim que os
    // documentos vinculados ainda não têm assinatura marcada como concluída
    // no ClickSign (ou o campo não está vindo preenchido da API).
    let withAnySignedDoc = 0;
    const contractStartConflicts: Array<{
      kind: "owner" | "provider";
      id: string;
      name: string | null;
      current: string | null;
      suggested: string | null;
    }> = [];

    for (const t of targets.slice(0, 40)) {
      try {
        const r = await fillFromContract(supabase, userId, t.kind, t.id);
        if (r.filled.length) {
          updated += 1;
          r.filled.forEach((f) => fields.add(f));
        }
      } catch {
        failed += 1;
      }

      try {
        const cs = await fillContractStartFromClicksign(
          supabase,
          userId,
          t.kind,
          t.id,
          data.overwriteContractStart,
        );
        if (cs.signedDocs > 0) withAnySignedDoc += 1;
        if (cs.status === "filled") contractStartFilled += 1;
        else if (cs.status === "overwritten") contractStartOverwritten += 1;
        else if (cs.status === "conflict") {
          contractStartConflicts.push({
            kind: t.kind,
            id: t.id,
            name: cs.name,
            current: cs.current,
            suggested: cs.suggested,
          });
        }
      } catch {
        /* silent — contract start sync failure does not block remaining sync */
      }
    }

    return {
      scanned: targets.length,
      updated,
      failed,
      fields: Array.from(fields),
      contractStartFilled,
      contractStartOverwritten,
      contractStartConflicts,
      withAnySignedDoc,
    };
  });


/** Security: ClickSign document keys are UUIDs; anything else never reaches the ClickSign API. */
function safeClicksignKey(key: unknown): string {
  const k = String(key ?? "").trim();
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(k)) {
    throw new Error("Documento ClickSign inválido.");
  }
  return k;
}
