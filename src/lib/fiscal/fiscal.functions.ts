import { createServerFn, createServerOnlyFn } from "@tanstack/react-start";
import type { ScreenContext } from "@/lib/screen-routine";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/**
 * Funções de servidor do módulo fiscal. TODA função passa por `authorizeFiscal` (módulo habilitado + titular ou sócio da conta).
 * Ninguém mais — nem admin SaaS, admin operacional, membro ou prestador — tem caminho aqui (403).
 */
const Owner = z.object({ ownerId: z.string().uuid().nullish() });
const uuid = z.string().uuid();
const envEnum = z.enum(["homologation", "production"]);

import type * as Service from "./service.server";

export type FiscalOverview =
  | { enabled: false }
  | {
      enabled: true;
      ownerId: string;
      connections: Awaited<ReturnType<typeof Service.getConnectionPublic>>;
      companies: Awaited<ReturnType<typeof Service.listCompanies>>;
      documents: Awaited<ReturnType<typeof Service.listDocuments>>;
      operations: Awaited<ReturnType<typeof Service.listOperations>>;
    };

async function svc() { return import("./service.server"); }

export const parseFiscalOverview = (i: unknown) => Owner.parse(i ?? {});
export const fiscalOverview = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseFiscalOverview)
  .handler(async ({ data, context }) => runFiscalOverview(data, context));

/** Corpo da função acima, fora do server function para a API do ConciergeIA (17/12/2026) chamar a MESMA rotina da tela. */
export const runFiscalOverview = createServerOnlyFn(async (data: ReturnType<typeof parseFiscalOverview>, context: ScreenContext): Promise<FiscalOverview> => {
    const s = await svc();
    try {
      const { db, ownerId } = await s.authorizeFiscal(context.userId, data.ownerId, "empresas.ver");
      const [connections, companies, documents, operations] = await Promise.all([s.getConnectionPublic(db, ownerId), s.listCompanies(db, ownerId), s.listDocuments(db, ownerId), s.listOperations(db, ownerId)]);
      return { enabled: true, ownerId, connections, companies, documents, operations };
    } catch (e) {
      if ((e as { code?: string }).code === "module_disabled") return { enabled: false };
      throw e;
    }
  });


export const fiscalSaveConnection = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => Owner.extend({ environment: envEnum, token: z.string().min(8).max(200) }).parse(i))
  .handler(async ({ data, context }) => {
    const s = await svc();
    const { db, ownerId } = await s.authorizeFiscal(context.userId, data.ownerId, "provedor.configurar");
    const r = await s.saveConnection(db, ownerId, { environment: data.environment, token: data.token });
    // o segredo do webhook é mostrado UMA vez (só o hash fica guardado)
    return { id: r.id, fingerprint: r.fingerprint, webhookPath: `/api/public/webhooks/fiscal/${r.id}/${r.webhookSecret}` };
  });

export const parseFiscalTestConnection = (i: unknown) => Owner.extend({ connectionId: uuid }).parse(i);
export const fiscalTestConnection = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseFiscalTestConnection)
  .handler(async ({ data, context }) => runFiscalTestConnection(data, context));

/** Corpo da função acima, fora do server function para a API do ConciergeIA (17/12/2026) chamar a MESMA rotina da tela. */
export const runFiscalTestConnection = createServerOnlyFn(async (data: ReturnType<typeof parseFiscalTestConnection>, context: ScreenContext) => {
    const s = await svc();
    const { db, ownerId } = await s.authorizeFiscal(context.userId, data.ownerId, "provedor.testar");
    return s.testConnection(db, ownerId, data.connectionId);
  });


export const fiscalCreateCompany = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => Owner.extend({ connectionId: uuid, taxId: z.string().min(11).max(18), legalName: z.string().min(2).max(200) }).parse(i))
  .handler(async ({ data, context }) => {
    const s = await svc();
    const { db, ownerId } = await s.authorizeFiscal(context.userId, data.ownerId, "empresas.cadastrar");
    return s.createCompany(db, ownerId, data);
  });

export const parseFiscalPrepareOperation = (i: unknown) =>
    Owner.extend({ companyId: uuid, kind: z.enum(["issue", "cancel"]), documentKind: z.enum(["nfe", "nfse", "nfsen", "cte"]).optional(), documentId: uuid.optional(), payload: z.record(z.string(), z.unknown()) }).parse(i);
export const fiscalPrepareOperation = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseFiscalPrepareOperation)
  .handler(async ({ data, context }) => runFiscalPrepareOperation(data, context));

/** Corpo da função acima, fora do server function para a API do ConciergeIA (17/12/2026) chamar a MESMA rotina da tela. */
export const runFiscalPrepareOperation = createServerOnlyFn(async (data: ReturnType<typeof parseFiscalPrepareOperation>, context: ScreenContext) => {
    const s = await svc();
    const { db, ownerId } = await s.authorizeFiscal(context.userId, data.ownerId, data.kind === "issue" ? "documentos.preparar" : "documentos.cancelar-preparar");
    return s.prepareOperation(db, ownerId, context.userId, data);
  });


/** Autoriza (ato humano, uso único) e envia no mesmo passo — `immediate` é o único modo. */
export const parseFiscalAuthorizeAndSend = (i: unknown) => Owner.extend({ operationId: uuid }).parse(i);
export const fiscalAuthorizeAndSend = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseFiscalAuthorizeAndSend)
  .handler(async ({ data, context }) => runFiscalAuthorizeAndSend(data, context));

/** Corpo da função acima, fora do server function para a API do ConciergeIA (17/12/2026) chamar a MESMA rotina da tela. */
export const runFiscalAuthorizeAndSend = createServerOnlyFn(async (data: ReturnType<typeof parseFiscalAuthorizeAndSend>, context: ScreenContext) => {
    const s = await svc();
    const { db, ownerId } = await s.authorizeFiscal(context.userId, data.ownerId, "autorizacoes.autorizar");
    const { authorizationId } = await s.authorizeOperation(db, ownerId, context.userId, data.operationId);
    const outcome = await s.dispatchOperation(db, ownerId, data.operationId, authorizationId);
    return { outcome };
  });


export const parseFiscalRejectOperation = (i: unknown) => Owner.extend({ operationId: uuid }).parse(i);
export const fiscalRejectOperation = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseFiscalRejectOperation)
  .handler(async ({ data, context }) => runFiscalRejectOperation(data, context));

/** Corpo da função acima, fora do server function para a API do ConciergeIA (17/12/2026) chamar a MESMA rotina da tela. */
export const runFiscalRejectOperation = createServerOnlyFn(async (data: ReturnType<typeof parseFiscalRejectOperation>, context: ScreenContext) => {
    const s = await svc();
    const { db, ownerId } = await s.authorizeFiscal(context.userId, data.ownerId, "autorizacoes.rejeitar");
    await s.rejectOperation(db, ownerId, context.userId, data.operationId);
    return { ok: true as const };
  });


export const parseFiscalAudit = (i: unknown) => Owner.parse(i ?? {});
export const fiscalAudit = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseFiscalAudit)
  .handler(async ({ data, context }) => runFiscalAudit(data, context));

/** Corpo da função acima, fora do server function para a API do ConciergeIA (17/12/2026) chamar a MESMA rotina da tela. */
export const runFiscalAudit = createServerOnlyFn(async (data: ReturnType<typeof parseFiscalAudit>, context: ScreenContext) => {
    const s = await svc();
    const { db, ownerId } = await s.authorizeFiscal(context.userId, data.ownerId, "auditoria");
    return { items: await s.listAudit(db, ownerId) };
  });


/** Projeção segura: só metadados públicos (status, razão social, fantasia, CNPJ, validade do certificado). */
export const parseFiscalStatus = (i: unknown) => Owner.parse(i ?? {});
export const fiscalStatus = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseFiscalStatus)
  .handler(async ({ data, context }) => runFiscalStatus(data, context));

/** Corpo da função acima, fora do server function para a API do ConciergeIA (17/12/2026) chamar a MESMA rotina da tela. */
export const runFiscalStatus = createServerOnlyFn(async (data: ReturnType<typeof parseFiscalStatus>, context: ScreenContext): Promise<Service.FiscalStatusPublic> => {
    const s = await svc();
    const { db, ownerId } = await s.authorizeFiscal(context.userId, data.ownerId, "empresas.ver");
    return s.getFiscalStatusPublic(db, ownerId);
  });


/** Upload write-only do certificado A1 (também "Substituir Certificado"). Não existe rota de leitura/download. */
export const fiscalSubmitCertificate = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) =>
    Owner.extend({ companyId: uuid, pfxBase64: z.string().min(16).max(400_000), password: z.string().min(1).max(200), companyFields: z.record(z.string(), z.unknown()).default({}), dryRun: z.boolean().default(true) }).parse(i))
  .handler(async ({ data, context }) => {
    const s = await svc();
    const { db, ownerId } = await s.authorizeFiscal(context.userId, data.ownerId, "empresas.certificado");
    return s.submitCompanyCertificate(db, ownerId, context.userId, data);
  });


/**
 * Ativação em uma chamada (White-Label): dados da empresa + certificado A1 → Focus (conexão mestre da plataforma).
 * Só o titular da conta; o `.pfx`/senha nunca são gravados nem devolvidos. Retorna apenas metadados públicos.
 */
const Address = z.object({ cep: z.string().min(8).max(9), street: z.string().min(1).max(200), number: z.string().min(1).max(20), neighborhood: z.string().min(1).max(100), city: z.string().min(1).max(100), state: z.string().length(2) });
export const fiscalSetupCompanyWithCertificate = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) =>
    z.object({
      taxId: z.string().min(14).max(18), legalName: z.string().min(2).max(200), tradeName: z.string().max(200).nullish(),
      municipalRegistration: z.string().min(1).max(30), address: Address,
      email: z.string().max(200).nullish(), phone: z.string().max(20).nullish(), simples: z.enum(["nao_optante", "mei", "me_epp"]).nullish(),
      cnaeCode: z.string().max(10).nullish(), cnaeDescription: z.string().max(300).nullish(), ibgeCityCode: z.string().max(10).nullish(),
      pfxBase64: z.string().min(16).max(400_000), password: z.string().min(1).max(200), dryRun: z.boolean().optional(),
    }).parse(i))
  .handler(async ({ data, context }) => {
    const s = await svc();
    const db = await s.adminDb();
    const { assertTaxIdIsAccountCnpj } = await import("./company-prefill");
    // CNPJ da empresa (do perfil ou informado pelo titular): precisa ser válido; o certificado e a Focus validam o resto.
    const accountId = await s.resolveFiscalAccount(db, context.userId, null);
    if (!(await assertTaxIdIsAccountCnpj(db, accountId, data.taxId))) return { ok: false as const, code: "cnpj_invalid" };
    return s.setupCompanyWithCertificate(db, context.userId, data, undefined, accountId);
  });

/** Janelas Fiscal/Serviços/Preferências (mockups A–R). Todas `owner_only` pelo guarda; empresa sempre conferida contra a conta. */
const Co = Owner.extend({ companyId: uuid });
export const parseFiscalCompanyUpdate = (i: unknown) => Co.extend({ data: z.record(z.string(), z.unknown()) }).parse(i);
export const fiscalCompanyUpdate = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseFiscalCompanyUpdate)
  .handler(async ({ data, context }) => runFiscalCompanyUpdate(data, context));

/** Corpo da função acima, fora do server function para a API do ConciergeIA (17/12/2026) chamar a MESMA rotina da tela. */
export const runFiscalCompanyUpdate = createServerOnlyFn(async (data: ReturnType<typeof parseFiscalCompanyUpdate>, context: ScreenContext) => {
    const s = await svc();
    const { db, ownerId } = await s.authorizeFiscal(context.userId, data.ownerId, "empresas.cadastrar");
    return s.updateCompanyData(db, ownerId, context.userId, data.companyId, data.data);
  });

export const parseFiscalPreferencesSave = (i: unknown) => Co.extend({ data: z.record(z.string(), z.unknown()) }).parse(i);
export const fiscalPreferencesSave = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseFiscalPreferencesSave)
  .handler(async ({ data, context }) => runFiscalPreferencesSave(data, context));

/** Corpo da função acima, fora do server function para a API do ConciergeIA (17/12/2026) chamar a MESMA rotina da tela. */
export const runFiscalPreferencesSave = createServerOnlyFn(async (data: ReturnType<typeof parseFiscalPreferencesSave>, context: ScreenContext) => {
    const s = await svc();
    const { db, ownerId } = await s.authorizeFiscal(context.userId, data.ownerId, "empresas.cadastrar");
    return s.savePreferences(db, ownerId, context.userId, data.companyId, data.data);
  });

export const parseFiscalServicesList = (i: unknown) => Co.parse(i);
export const fiscalServicesList = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseFiscalServicesList)
  .handler(async ({ data, context }) => runFiscalServicesList(data, context));

/** Corpo da função acima, fora do server function para a API do ConciergeIA (17/12/2026) chamar a MESMA rotina da tela. */
export const runFiscalServicesList = createServerOnlyFn(async (data: ReturnType<typeof parseFiscalServicesList>, context: ScreenContext) => {
    const s = await svc();
    const { db, ownerId } = await s.authorizeFiscal(context.userId, data.ownerId, "empresas.ver");
    return s.listServices(db, ownerId, data.companyId);
  });

export const parseFiscalServiceSave = (i: unknown) => Co.extend({ serviceId: uuid.nullish(), data: z.record(z.string(), z.unknown()) }).parse(i);
export const fiscalServiceSave = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseFiscalServiceSave)
  .handler(async ({ data, context }) => runFiscalServiceSave(data, context));

/** Corpo da função acima, fora do server function para a API do ConciergeIA (17/12/2026) chamar a MESMA rotina da tela. */
export const runFiscalServiceSave = createServerOnlyFn(async (data: ReturnType<typeof parseFiscalServiceSave>, context: ScreenContext) => {
    const s = await svc();
    const { db, ownerId } = await s.authorizeFiscal(context.userId, data.ownerId, "empresas.cadastrar");
    return data.serviceId ? s.updateService(db, ownerId, context.userId, data.companyId, data.serviceId, data.data) : s.createService(db, ownerId, context.userId, data.companyId, data.data);
  });

export const parseFiscalServiceDelete = (i: unknown) => Co.extend({ serviceId: uuid }).parse(i);
export const fiscalServiceDelete = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseFiscalServiceDelete)
  .handler(async ({ data, context }) => runFiscalServiceDelete(data, context));

/** Corpo da função acima, fora do server function para a API do ConciergeIA (17/12/2026) chamar a MESMA rotina da tela. */
export const runFiscalServiceDelete = createServerOnlyFn(async (data: ReturnType<typeof parseFiscalServiceDelete>, context: ScreenContext) => {
    const s = await svc();
    const { db, ownerId } = await s.authorizeFiscal(context.userId, data.ownerId, "empresas.cadastrar");
    return s.deleteService(db, ownerId, context.userId, data.companyId, data.serviceId);
  });

export const parseFiscalDeactivate = (i: unknown) => Co.parse(i);
export const fiscalDeactivate = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseFiscalDeactivate)
  .handler(async ({ data, context }) => runFiscalDeactivate(data, context));

/** Corpo da função acima, fora do server function para a API do ConciergeIA (17/12/2026) chamar a MESMA rotina da tela. */
export const runFiscalDeactivate = createServerOnlyFn(async (data: ReturnType<typeof parseFiscalDeactivate>, context: ScreenContext) => {
    const s = await svc();
    const { db, ownerId } = await s.authorizeFiscal(context.userId, data.ownerId, "empresas.desativar");
    return s.deactivateCompany(db, ownerId, context.userId, data.companyId);
  });

/** Busca do código de tributação nacional (lupa): catálogo local, sem rede. */
export const fiscalSearchServiceCodes = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => Owner.extend({ query: z.string().max(80) }).parse(i))
  .handler(async ({ data, context }) => {
    const s = await svc();
    await s.authorizeFiscal(context.userId, data.ownerId, "empresas.ver");
    const { searchNationalCodes } = await import("./national-codes");
    return { items: searchNationalCodes(data.query) };
  });

/** Dados da empresa (CNPJ da conta + Receita Federal) para a janela de ativação. Só o titular; nada sensível. */
export const fiscalCompanyPrefill = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ taxId: z.string().max(18).nullish() }).nullish().parse(i))
  .handler(async ({ data: input, context }) => {
    const { lookupCompanyByCnpj, onlyDigits, prefillFromAccountCompany } = await import("./company-prefill");
    // CNPJ informado pelo titular na janela tem prioridade; depois a empresa do Perfil (account_companies); por fim profiles.cpf.
    const typed = onlyDigits(input?.taxId);
    const s = await svc();
    if (typed) {
      // Consulta livre de CNPJ só para quem pode cadastrar empresas fiscais na própria conta.
      await s.authorizeFiscal(context.userId, null, "empresas.cadastrar");
      return lookupCompanyByCnpj(typed);
    }
    const db = await s.adminDb();
    // Empresa da CONTA: a do titular; o sócio só recebe a da conta em que o guarda o reconhece como sócio.
    let accountId = await s.resolveFiscalAccount(db, context.userId, null);
    if (accountId !== context.userId && !(await s.guardPorts(db).isPartner?.(context.userId, accountId))) accountId = context.userId;
    const { data: ac } = await db.from("account_companies").select("*").eq("owner_id", accountId).maybeSingle();
    const fromProfile = await prefillFromAccountCompany(ac);
    if (fromProfile) return fromProfile;
    const { data } = await db.from("profiles").select("cpf").eq("id", accountId).maybeSingle();
    return lookupCompanyByCnpj(data?.cpf);
  });

/** Arquivos (XML/PDF) de um documento: só metadados. */
export const parseFiscalDocumentFiles = (i: unknown) => Owner.extend({ documentId: uuid }).parse(i);
export const fiscalDocumentFiles = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseFiscalDocumentFiles)
  .handler(async ({ data, context }) => runFiscalDocumentFiles(data, context));

/** Corpo da função acima, fora do server function para a API do ConciergeIA (17/12/2026) chamar a MESMA rotina da tela. */
export const runFiscalDocumentFiles = createServerOnlyFn(async (data: ReturnType<typeof parseFiscalDocumentFiles>, context: ScreenContext) => {
    const s = await svc();
    const { db, ownerId } = await s.authorizeFiscal(context.userId, data.ownerId, "documentos.ver");
    return { files: await s.listDocumentFiles(db, ownerId, data.documentId) };
  });


/** Busca no provedor e guarda XML/PDF de uma nota autorizada (idempotente). */
export const parseFiscalCaptureFiles = (i: unknown) => Owner.extend({ documentId: uuid }).parse(i);
export const fiscalCaptureFiles = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseFiscalCaptureFiles)
  .handler(async ({ data, context }) => runFiscalCaptureFiles(data, context));

/** Corpo da função acima, fora do server function para a API do ConciergeIA (17/12/2026) chamar a MESMA rotina da tela. */
export const runFiscalCaptureFiles = createServerOnlyFn(async (data: ReturnType<typeof parseFiscalCaptureFiles>, context: ScreenContext) => {
    const s = await svc();
    const { db, ownerId } = await s.authorizeFiscal(context.userId, data.ownerId, "documentos.consultar");
    return s.captureDocumentFiles(db, ownerId, data.documentId);
  });


/** Link assinado curto (60 s) do XML/PDF da nota, só para o titular. */
export const parseFiscalDocumentFileUrl = (i: unknown) => Owner.extend({ fileId: uuid }).parse(i);
export const fiscalDocumentFileUrl = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseFiscalDocumentFileUrl)
  .handler(async ({ data, context }) => runFiscalDocumentFileUrl(data, context));

/** Corpo da função acima, fora do server function para a API do ConciergeIA (17/12/2026) chamar a MESMA rotina da tela. */
export const runFiscalDocumentFileUrl = createServerOnlyFn(async (data: ReturnType<typeof parseFiscalDocumentFileUrl>, context: ScreenContext) => {
    const s = await svc();
    const { db, ownerId } = await s.authorizeFiscal(context.userId, data.ownerId, "documentos.baixar");
    return s.documentFileSignedUrl(db, ownerId, context.userId, data.fileId);
  });


/** Leve: o menu só mostra "Fiscal" quando o módulo está habilitado E a pessoa tem acesso. Nunca lança. */
export const fiscalMenuVisible = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => Owner.parse(i ?? {}))
  .handler(async ({ data, context }) => {
    const s = await svc();
    try {
      await s.authorizeFiscal(context.userId, data.ownerId, "empresas.ver");
      return { visible: true as const };
    } catch {
      return { visible: false as const };
    }
  });

/** "Cancelar NFS-e": um clique confirmado pelo titular, com justificativa. A regra inteira está em `service.server.ts`. */
export const parseCancelNfse = (i: unknown) =>
  Owner.extend({
    documentId: uuid,
    justification: z.string().trim().min(15, "Escreva pelo menos 15 caracteres").max(255, "Escreva até 255 caracteres"),
  }).parse(i);
export const cancelNfse = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseCancelNfse)
  .handler(async ({ data, context }) => runCancelNfse(data, context));
export const runCancelNfse = createServerOnlyFn(async (data: ReturnType<typeof parseCancelNfse>, context: ScreenContext) => {
  const s = await svc();
  const { db, ownerId } = await s.authorizeFiscal(context.userId, data.ownerId, "documentos.cancelar-preparar");
  await s.authorizeFiscal(context.userId, data.ownerId, "autorizacoes.autorizar");
  return s.runCancelNfse(db, ownerId, context.userId, { documentId: data.documentId, justification: data.justification });
});
