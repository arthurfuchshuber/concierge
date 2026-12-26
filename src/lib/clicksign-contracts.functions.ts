import { createServerFn, createServerOnlyFn } from "@tanstack/react-start";
import { z } from "zod";
import type { ScreenContext } from "@/lib/screen-routine";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { isValidCPF } from "@/lib/masks";

/**
 * CONTRATOS PELO CLICKSIGN, DAQUI PARA LÁ (Fase 59, 22/12/2026): enviar, cancelar, reenviar o link e mudar o prazo.
 *
 * - A conta é sempre a de quem age (`userId`), como nas outras rotinas de escrita do ClickSign, e toda consulta
 *   filtra por ela em código (a API roda com o cliente de serviço).
 * - Envio sem duplicar: `requestId` (gerado na tela) é o id da linha, gravada ANTES da chamada externa. O mesmo pedido
 *   de novo devolve o contrato já criado.
 * - Destinatário preso ao cadastro (25/12/2026): pelo menos um signatário tem o e-mail ou o telefone da ficha vinculada,
 *   e o link só é reenviado a quem está no contrato guardado aqui.
 * - Envio que falha no meio é desfeito no ClickSign: ninguém recebe um contrato pela metade.
 */
const MAX_PDF_BASE64 = 14_000_000; // ≈ 10 MB de arquivo
const DAY = 86_400_000;
const MAX_MESSAGE = 300;
const NOT_ON_FILE = "O contrato só pode ser enviado para o e-mail ou telefone cadastrado na ficha deste proprietário/prestador.";
const CLOSED = new Set(["closed", "canceled"]);

/** Só os dígitos, sem o código do Brasil: o mesmo telefone é igual com ou sem "+55" e com qualquer pontuação. */
const localPhone = (v: string) => v.replace(/\D/g, "").replace(/^55(?=\d{10,11}$)/, "");

/** Algum signatário tem o e-mail ou o telefone da ficha? Contato vazio nunca vale como igual. */
function reachesParty(party: { email: string | null; phone: string | null }, signers: Array<{ email: string; phone_number: string }>): boolean {
  const email = (party.email ?? "").trim().toLowerCase();
  const phone = localPhone(party.phone ?? "");
  return signers.some((s) => (!!email && s.email === email) || (!!phone && s.phone_number === phone));
}

const deadline = z
  .string()
  .datetime({ offset: true, message: "Informe um prazo válido" })
  .refine((v) => Date.parse(v) > Date.now(), "O prazo precisa ser uma data futura")
  .refine((v) => Date.parse(v) <= Date.now() + 90 * DAY, "O prazo máximo é de 90 dias");

/** Texto livre que vai no e-mail do signatário: uma linha só, sem caracteres de controle nem invisíveis de direção. */
const signerMessage = z
  .string()
  .transform((v) => v.replace(/[\p{Cc}\u2028\u2029\u202A-\u202E\u2066-\u2069]+/gu, " ").replace(/ {2,}/g, " ").trim())
  .pipe(z.string().max(MAX_MESSAGE, `A mensagem pode ter até ${MAX_MESSAGE} caracteres`))
  .default("");

const signer = z
  .object({
    name: z.string().trim().min(3).max(120).regex(/^[^\d]+\s+[^\d]+$/, "Informe nome e sobrenome do signatário, sem números"),
    email: z.string().trim().toLowerCase().email("Informe um e-mail válido").max(200),
    documentation: z
      .string()
      .transform((v) => v.replace(/\D/g, ""))
      .refine((v) => v === "" || isValidCPF(v), "Informe um CPF válido. O ClickSign não aceita CNPJ de signatário")
      .default(""),
    phone_number: z
      .string()
      .transform(localPhone)
      .refine((v) => v === "" || /^\d{10,11}$/.test(v), "Informe o telefone com DDD")
      .default(""),
    auth: z.enum(["email", "whatsapp"]).default("email"),
    sign_as: z.enum(["contractor", "witness", "party"]).default("party"),
  })
  .refine((s) => s.auth !== "whatsapp" || s.phone_number, { message: "Informe o telefone para enviar por WhatsApp", path: ["phone_number"] });

export const parseUploadAndSendClicksignDocument = (raw: unknown) =>
  z
    .object({
      requestId: z.string().uuid(),
      fileName: z.string().trim().min(1).max(150),
      pdfBase64: z
        .string()
        .max(MAX_PDF_BASE64, "O arquivo pode ter até 10 MB")
        .transform((v) => v.replace(/^data:application\/pdf;base64,/, ""))
        // "%PDF-" em base64: confere o conteúdo, não só a extensão.
        .refine((v) => v.startsWith("JVBERi0") && /^[A-Za-z0-9+/]+={0,2}$/.test(v), "Envie um arquivo PDF"),
      stakeholderType: z.enum(["owner", "provider"]),
      stakeholderId: z.string().uuid(),
      deadlineAt: deadline,
      message: signerMessage,
      signers: z
        .array(signer)
        .min(1, "Inclua pelo menos um signatário")
        .max(10)
        .refine((l) => new Set(l.map((s) => s.email)).size === l.length, "Cada signatário precisa de um e-mail diferente"),
    })
    .parse(raw);

export const parseCancelClicksignDocument = (raw: unknown) =>
  z.object({ id: z.string().uuid(), reason: z.string().trim().min(5, "Conte o motivo do cancelamento").max(500) }).parse(raw);
export const parseResendClicksignNotification = (raw: unknown) =>
  z.object({ id: z.string().uuid(), signerKey: z.string().uuid(), message: signerMessage }).parse(raw);
export const parseUpdateClicksignDeadline = (raw: unknown) => z.object({ id: z.string().uuid(), deadlineAt: deadline }).parse(raw);
export const parseGetClicksignContract = (raw: unknown) => z.object({ id: z.string().uuid() }).parse(raw);

export const uploadAndSendClicksignDocument = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseUploadAndSendClicksignDocument)
  .handler(async ({ data, context }) => runUploadAndSendClicksignDocument(data, context));
export const cancelClicksignDocument = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseCancelClicksignDocument)
  .handler(async ({ data, context }) => runCancelClicksignDocument(data, context));
export const resendClicksignNotification = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseResendClicksignNotification)
  .handler(async ({ data, context }) => runResendClicksignNotification(data, context));
export const updateClicksignDeadline = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseUpdateClicksignDeadline)
  .handler(async ({ data, context }) => runUpdateClicksignDeadline(data, context));
type Row = Record<string, unknown>;
const text = (v: unknown) => (typeof v === "string" && v ? v : null);

const adminDb = createServerOnlyFn(async () => (await import("@/integrations/supabase/client.server")).supabaseAdmin);

const loadToken = createServerOnlyFn(async (userId: string) => {
  const db = await adminDb();
  const { data } = await db
    .from("host_integration_credentials")
    .select("api_token_encrypted")
    .eq("owner_id", userId)
    .eq("provider", "clicksign")
    .maybeSingle();
  if (!data?.api_token_encrypted) throw new Error("Conecte o ClickSign em Integrações antes de usar contratos.");
  const { decryptToken } = await import("@/lib/whatsapp.server");
  return decryptToken(data.api_token_encrypted as string);
});

const authorize = createServerOnlyFn(async (userId: string) => {
  const { enforce } = await import("@/lib/permissions/permission.enforce.server");
  await enforce(userId, "integracoes.write", {});
});

const loadDoc = createServerOnlyFn(async (userId: string, id: string) => {
  const db = await adminDb();
  const { data } = await db
    .from("clicksign_documents")
    .select("id, document_key, name, status, signers, deadline_at, cancellation_reason, stakeholder_type, stakeholder_id")
    .eq("id", id)
    .eq("account_owner_id", userId)
    .maybeSingle();
  if (!data) throw new Error("Contrato não encontrado.");
  return data;
});
const docPath = (key: string) => {
  if (!/^[0-9a-f-]{36}$/i.test(key)) throw new Error("Este contrato ainda não terminou de ser enviado ao ClickSign.");
  return `/api/v1/documents/${key}`;
};

/** Linha do tempo da ficha + trilha de auditoria. */
const record = createServerOnlyFn(
  async (
    userId: string,
    action: string,
    doc: { id: string; key: string; name: string | null; stakeholder_type: string | null; stakeholder_id: string | null },
    message: string,
    metadata: Row,
  ) => {
    const { writeAuditLog } = await import("@/lib/audit-log.server");
    await writeAuditLog("clicksign", {
      action,
      user_id: userId,
      table_name: "clicksign_documents",
      record_id: doc.id,
      metadata: { provider: "clicksign", document_key: doc.key, ...metadata },
    });
    if (!doc.stakeholder_id || (doc.stakeholder_type !== "owner" && doc.stakeholder_type !== "provider")) return;
    const { error } = await (await adminDb()).from("stakeholder_events").insert({
      account_owner_id: userId,
      stakeholder_type: doc.stakeholder_type,
      stakeholder_id: doc.stakeholder_id,
      kind: "clicksign",
      message,
      metadata: { source: "clicksign", document_key: doc.key, document_name: doc.name, ...metadata, at: new Date().toISOString() } as never,
      created_by: userId,
    });
    if (error) console.error("[clicksign] linha do tempo não registrada", error.code);
  },
);

const notify = createServerOnlyFn(async (token: string, requestKey: string, whatsapp: boolean, message: string) => {
  const { csWrite } = await import("@/lib/clicksign.server");
  if (whatsapp) return csWrite(token, "POST", "/api/v1/notify_by_whatsapp", { request_signature_key: requestKey });
  return csWrite(token, "POST", "/api/v1/notifications", { request_signature_key: requestKey, message: message || "Você tem um contrato para assinar." });
});

/** Envia o PDF, cadastra os signatários e dispara os links de assinatura. */
export const runUploadAndSendClicksignDocument = createServerOnlyFn(async (data: ReturnType<typeof parseUploadAndSendClicksignDocument>, context: ScreenContext) => {
    const { userId } = context;
    await authorize(userId);
    const db = await adminDb();
    const { data: party } = await db
      .from(data.stakeholderType === "owner" ? "property_owners" : "service_providers")
      .select("id, email, phone")
      .eq("id", data.stakeholderId)
      .eq("account_owner_id", userId)
      .maybeSingle();
    if (!party) throw new Error("Cadastro não encontrado.");
    if (!reachesParty(party, data.signers)) throw new Error(NOT_ON_FILE);
    const token = await loadToken(userId);
    const { csWrite } = await import("@/lib/clicksign.server");
    const { ProviderError, providerMessage } = await import("@/lib/provider-http.server");

    const base = data.fileName.replace(/\.pdf$/i, "").replace(/[\\/:*?"<>|\p{Cc}]+/gu, " ").trim() || "Contrato";
    const name = `${base}.pdf`;
    const { error: reserveError } = await db.from("clicksign_documents").insert({
      id: data.requestId,
      account_owner_id: userId,
      document_key: `pend_${data.requestId}`,
      name,
      status: "sending",
      signers: [] as never,
      deadline_at: data.deadlineAt,
      stakeholder_type: data.stakeholderType,
      stakeholder_id: data.stakeholderId,
    });
    if (reserveError) {
      if (reserveError.code !== "23505") throw new Error("Não foi possível registrar o contrato. Tente novamente.");
      const prior = await loadDoc(userId, data.requestId);
      if (prior.status === "sending") throw new Error("Este contrato já está sendo enviado. Aguarde e confira a lista.");
      return { id: prior.id, status: prior.status, replayed: true, notNotified: [] as string[] };
    }

    let key: string | null = null;
    try {
      const created = await csWrite(token, "POST", "/api/v1/documents", {
        document: {
          path: `/${name}`,
          content_base64: `data:application/pdf;base64,${data.pdfBase64}`,
          deadline_at: data.deadlineAt,
          auto_close: true,
          locale: "pt-BR",
          sequence_enabled: false,
        },
      });
      const doc = (created["document"] ?? {}) as Row;
      key = text(doc["key"]);
      if (!key) throw new ProviderError("ClickSign", "unknown", null);

      const signers: Row[] = [];
      for (const s of data.signers) {
        const res = await csWrite(token, "POST", "/api/v1/signers", {
          signer: {
            name: s.name,
            email: s.email,
            auths: [s.auth],
            has_documentation: !!s.documentation,
            ...(s.documentation ? { documentation: s.documentation.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, "$1.$2.$3-$4") } : {}),
            ...(s.phone_number ? { phone_number: s.phone_number } : {}),
          },
        });
        const signerKey = text((res["signer"] as Row | undefined)?.["key"]);
        if (!signerKey) throw new ProviderError("ClickSign", "unknown", null);
        const linked = await csWrite(token, "POST", "/api/v1/lists", {
          list: { document_key: key, signer_key: signerKey, sign_as: s.sign_as, refusable: true, message: data.message },
        });
        signers.push({
          key: signerKey,
          name: s.name,
          email: s.email,
          documentation: s.documentation || null,
          phone_number: s.phone_number || null,
          auths: [s.auth],
          sign_as: s.sign_as,
          request_signature_key: text((linked["list"] as Row | undefined)?.["request_signature_key"]),
        });
      }

      // O aviso automático do ClickSign pode chegar antes desta gravação e criar a mesma linha sem o cadastro.
      await db.from("clicksign_documents").delete().eq("account_owner_id", userId).eq("document_key", key).neq("id", data.requestId);
      const { error: saveError } = await db
        .from("clicksign_documents")
        .update({ document_key: key, status: "running", signers: signers as never, raw: doc as never, synced_at: new Date().toISOString() })
        .eq("id", data.requestId)
        .eq("account_owner_id", userId);
      if (saveError) throw new Error("save_failed");

      const { saveIntegrationRawRecord } = await import("@/lib/integration-raw.server");
      await saveIntegrationRawRecord(userId, "clicksign", "document", key, { ...doc, signers });

      const notNotified: string[] = [];
      for (const [i, s] of signers.entries()) {
        try {
          const requestKey = text(s["request_signature_key"]);
          if (!requestKey) throw new Error("missing_request_key");
          await notify(token, requestKey, data.signers[i]!.auth === "whatsapp", data.message);
        } catch {
          /* silent — a failed notification is reported to the user, who can resend the link */
          notNotified.push(String(s["name"]));
        }
      }
      await record(
        userId,
        "clicksign.document_sent",
        { id: data.requestId, key, name, stakeholder_type: data.stakeholderType, stakeholder_id: data.stakeholderId },
        `Contrato "${name}" enviado para assinatura.`,
        { status: "running", deadline_at: data.deadlineAt, signers: signers.length, not_notified: notNotified.length },
      );
      return { id: data.requestId, status: "running", replayed: false, notNotified };
    } catch (e) {
      // Desfaz: sem os signatários completos o contrato não vale, e ninguém foi avisado ainda.
      let undone = !key;
      if (key) {
        try {
          await csWrite(token, "PATCH", `${docPath(key)}/cancel`);
          undone = true;
        } catch {
          console.error("[clicksign] contrato incompleto não pôde ser desfeito", { document_key: key });
        }
      }
      if (undone) await db.from("clicksign_documents").delete().eq("id", data.requestId).eq("account_owner_id", userId);
      else
        await db
          .from("clicksign_documents")
          .update({ document_key: key!, status: "draft" })
          .eq("id", data.requestId)
          .eq("account_owner_id", userId);
      const { writeAuditLog } = await import("@/lib/audit-log.server");
      await writeAuditLog("clicksign", {
        action: "clicksign.document_send_failed",
        user_id: userId,
        table_name: "clicksign_documents",
        record_id: data.requestId,
        metadata: { provider: "clicksign", document_key: key, undone, reason: e instanceof ProviderError ? e.kind : "internal" },
      });
      throw new Error(providerMessage(e, "ClickSign", "enviar o contrato"));
    }
  },
);

/** Cancela um contrato ainda não assinado por todos. */
export const runCancelClicksignDocument = createServerOnlyFn(async (data: ReturnType<typeof parseCancelClicksignDocument>, context: ScreenContext) => {
    const { userId } = context;
    await authorize(userId);
    const doc = await loadDoc(userId, data.id);
    if (doc.status === "canceled") return { id: doc.id, status: "canceled", replayed: true };
    if (doc.status === "closed") throw new Error("Este contrato já foi assinado por todos e não pode mais ser cancelado.");
    const path = docPath(doc.document_key);
    const token = await loadToken(userId);
    const { csWrite } = await import("@/lib/clicksign.server");
    const { providerMessage } = await import("@/lib/provider-http.server");
    try {
      await csWrite(token, "PATCH", `${path}/cancel`);
    } catch (e) {
      // Pode ter sido cancelado antes (ou por esta chamada, sem resposta): quem decide é a situação real lá.
      let real: string | null = null;
      try {
        real = text(((await csWrite(token, "GET", path))["document"] as Row | undefined)?.["status"]);
      } catch {
        /* silent — status check failed; the original error is reported */
      }
      if (real !== "canceled") throw new Error(providerMessage(e, "ClickSign", "cancelar o contrato"));
    }
    const { error } = await (await adminDb())
      .from("clicksign_documents")
      .update({ status: "canceled", canceled_at: new Date().toISOString(), canceled_by: userId, cancellation_reason: data.reason })
      .eq("id", doc.id)
      .eq("account_owner_id", userId);
    await record(userId, "clicksign.document_canceled", { ...doc, key: doc.document_key }, `Contrato "${doc.name}" cancelado. Motivo: ${data.reason}`, {
      status: "canceled",
      previous_status: doc.status,
      reason: data.reason,
    });
    if (error) throw new Error("O contrato foi cancelado no ClickSign, mas a lista não foi atualizada. Toque em Atualizar Dados.");
    return { id: doc.id, status: "canceled", replayed: false };
  },
);

/** Situação atual no ClickSign: quem já assinou, quem falta e o prazo. */
const liveContract = createServerOnlyFn(async (userId: string, id: string) => {
  const doc = await loadDoc(userId, id);
  const cs = await import("@/lib/clicksign.server");
  const token = await loadToken(userId);
  const detail = ((await cs.csWrite(token, "GET", docPath(doc.document_key)))["document"] ?? {}) as Row;
  const { saveIntegrationRawRecord } = await import("@/lib/integration-raw.server");
  await saveIntegrationRawRecord(userId, "clicksign", "document", doc.document_key, detail);
  const signers = cs.mergeSigners(doc.signers, Array.isArray(detail["signers"]) ? (detail["signers"] as Row[]) : (doc.signers as Row[]) ?? []);
  // Só quem está no contrato guardado aqui pode receber o link de novo; quem aparece apenas na resposta do ClickSign, não.
  const saved = new Set((Array.isArray(doc.signers) ? (doc.signers as Row[]) : []).map((s) => text(s?.["key"])));
  return { doc, token, saved, status: text(detail["status"]) ?? doc.status, deadlineAt: text(detail["deadline_at"]) ?? doc.deadline_at, signers: cs.signerStates(detail, signers) };
});

export const getClicksignContract = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseGetClicksignContract)
  .handler(async ({ data, context }) => runGetClicksignContract(data, context));
export const runGetClicksignContract = createServerOnlyFn(async (data: ReturnType<typeof parseGetClicksignContract>, context: ScreenContext) => {
  const { providerMessage, ProviderError } = await import("@/lib/provider-http.server");
  try {
    const live = await liveContract(context.userId, data.id);
    return {
      id: data.id,
      status: live.status,
      open: !CLOSED.has(live.status ?? ""),
      deadlineAt: live.deadlineAt,
      cancellationReason: live.doc.cancellation_reason,
      signers: live.signers.map(({ requestKey, ...s }) => ({ ...s, canResend: !s.signed && !!requestKey && live.saved.has(s.key) })),
    };
  } catch (e) {
    if (e instanceof ProviderError) throw new Error(providerMessage(e, "ClickSign", "consultar o contrato"));
    throw e;
  }
});

/** Reenvia o link a um signatário que ainda não assinou. */
export const runResendClicksignNotification = createServerOnlyFn(async (data: ReturnType<typeof parseResendClicksignNotification>, context: ScreenContext) => {
    const { userId } = context;
    await authorize(userId);
    const { providerMessage, ProviderError } = await import("@/lib/provider-http.server");
    try {
      const { doc, token, saved, status, signers } = await liveContract(userId, data.id);
      if (status !== "running") throw new Error("Este contrato não está aguardando assinaturas.");
      const who = signers.find((s) => s.key === data.signerKey);
      if (!who || !saved.has(who.key)) throw new Error("Signatário não encontrado neste contrato.");
      if (who.signed) throw new Error("Esta pessoa já assinou o contrato.");
      if (!who.requestKey) throw new Error("O ClickSign não liberou o reenvio para este contrato. Reenvie direto no ClickSign.");
      await notify(token, who.requestKey, who.whatsapp, data.message);
      await record(userId, "clicksign.notification_resent", { ...doc, key: doc.document_key }, `Link do contrato "${doc.name}" reenviado para ${who.name}.`, {
        signer_key: who.key,
        channel: who.whatsapp ? "whatsapp" : "email",
      });
      return { ok: true, channel: who.whatsapp ? ("whatsapp" as const) : ("email" as const) };
    } catch (e) {
      if (e instanceof ProviderError) throw new Error(providerMessage(e, "ClickSign", "reenviar o link"));
      throw e;
    }
  },
);

export const runUpdateClicksignDeadline = createServerOnlyFn(async (data: ReturnType<typeof parseUpdateClicksignDeadline>, context: ScreenContext) => {
    const { userId } = context;
    await authorize(userId);
    const doc = await loadDoc(userId, data.id);
    if (CLOSED.has(doc.status ?? "")) throw new Error("Este contrato já foi encerrado e não aceita novo prazo.");
    const { csWrite } = await import("@/lib/clicksign.server");
    const { providerMessage } = await import("@/lib/provider-http.server");
    const path = docPath(doc.document_key);
    const token = await loadToken(userId);
    try {
      await csWrite(token, "PATCH", path, { deadline_at: data.deadlineAt });
    } catch (e) {
      throw new Error(providerMessage(e, "ClickSign", "mudar o prazo"));
    }
    const { error } = await (await adminDb())
      .from("clicksign_documents")
      .update({ deadline_at: data.deadlineAt })
      .eq("id", doc.id)
      .eq("account_owner_id", userId);
    await record(userId, "clicksign.deadline_updated", { ...doc, key: doc.document_key }, `Prazo do contrato "${doc.name}" alterado.`, {
      previous_deadline_at: doc.deadline_at,
      deadline_at: data.deadlineAt,
    });
    if (error) throw new Error("O prazo mudou no ClickSign, mas a lista não foi atualizada. Toque em Atualizar Dados.");
    return { id: doc.id, deadlineAt: data.deadlineAt };
  },
);
