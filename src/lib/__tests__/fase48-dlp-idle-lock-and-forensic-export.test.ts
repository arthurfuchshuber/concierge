// FASE 48 (13/12/2026): blindagem anti-vazamento humano, bloqueio por inatividade, DLP forense e mascaramento de PII.
import { readFileSync } from "node:fs";
import path from "node:path";
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const audit = vi.hoisted(() => ({ rows: [] as Array<Record<string, unknown>> }));

vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    const b: Record<string, unknown> = {};
    b.middleware = () => b;
    b.inputValidator = () => b;
    b.handler = (fn: unknown) => fn;
    return b;
  },
}));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: {} }));
vi.mock("@/lib/account-scope.server", () => ({
  resolveAuthorizedAccountOwnerId: async (_db: unknown, _uid: string, requested?: string | null) => requested ?? OWNER,
}));
vi.mock("@/lib/permissions/permission.enforce.server", () => ({ enforce: async () => undefined }));
vi.mock("@/lib/audit-log.server", () => ({
  writeAuditLog: async (_tag: string, row: Record<string, unknown>) => {
    audit.rows.push(row);
    return true;
  },
}));

const OWNER = "00000000-0000-4000-8000-0000000000a1";
const MEMBER = "00000000-0000-4000-8000-0000000000b2";
const ROOT = path.resolve(__dirname, "../../..");
const src = (p: string) => readFileSync(path.join(ROOT, p), "utf8");

/** Supabase falso: toda consulta é encadeável e resolve com as linhas da tabela; `rpc` responde permissões. */
function fakeDb(tables: Record<string, unknown[]>, granted: string[] = [], rpcError = false) {
  const from = (t: string) => {
    const chain: Record<string, unknown> = {};
    for (const m of ["select", "eq", "in", "is", "order", "limit", "update", "lte", "lt", "gte", "neq"])
      chain[m] = () => chain;
    chain.maybeSingle = async () => ({ data: (tables[t] ?? [])[0] ?? null, error: null });
    chain.then = (r: (v: unknown) => unknown) => r({ data: tables[t] ?? [], error: null });
    return chain;
  };
  const rpc = vi.fn(async (fn: string, args: Record<string, unknown>) => {
    if (fn !== "has_member_permission") return { data: null, error: null };
    if (rpcError) return { data: null, error: { message: 'invalid input value for enum member_permission: "financial_view"' } };
    return { data: granted.includes(String(args._permission)), error: null };
  });
  return { from, rpc };
}

beforeEach(() => {
  audit.rows.length = 0;
});

// ─────────────────────────────────────────────── 1. bloqueio por inatividade
describe("useIdleLock: 20 min bloqueia, 2 h encerra a sessão", () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: new Date("2026-12-13T12:00:00Z") });
    window.localStorage.clear();
  });
  afterEach(() => vi.useRealTimers());

  it("bloqueia aos 20 minutos sem atividade e guarda o bloqueio (recarregar não destrava)", async () => {
    const { useIdleLock, IDLE_LOCK_MS, IDLE_LOCKED_KEY } = await import("@/lib/use-idle-lock");
    const { result } = renderHook(() => useIdleLock({ checkEveryMs: 1000 }));
    expect(result.current.isLocked).toBe(false);
    act(() => void vi.advanceTimersByTime(IDLE_LOCK_MS - 2000));
    expect(result.current.isLocked).toBe(false);
    act(() => void vi.advanceTimersByTime(3000));
    expect(result.current.isLocked).toBe(true);
    expect(window.localStorage.getItem(IDLE_LOCKED_KEY)).toBeTruthy();
    // Nova montagem (F5) já nasce bloqueada.
    const again = renderHook(() => useIdleLock({ checkEveryMs: 1000 }));
    expect(again.result.current.isLocked).toBe(true);
  });

  it("toque, tecla, clique ou rolagem reiniciam a contagem; com a tela bloqueada, não destravam", async () => {
    const { useIdleLock, IDLE_LOCK_MS, IDLE_ACTIVITY_EVENTS } = await import("@/lib/use-idle-lock");
    expect([...IDLE_ACTIVITY_EVENTS]).toEqual(["mousedown", "keydown", "touchstart", "scroll"]);
    const { result } = renderHook(() => useIdleLock({ checkEveryMs: 1000 }));
    for (const ev of IDLE_ACTIVITY_EVENTS) {
      act(() => void vi.advanceTimersByTime(IDLE_LOCK_MS - 60_000));
      act(() => void window.dispatchEvent(new Event(ev)));
    }
    act(() => void vi.advanceTimersByTime(IDLE_LOCK_MS - 60_000));
    expect(result.current.isLocked).toBe(false);
    act(() => void vi.advanceTimersByTime(120_000));
    expect(result.current.isLocked).toBe(true);
    act(() => void window.dispatchEvent(new Event("keydown")));
    act(() => void vi.advanceTimersByTime(5000));
    expect(result.current.isLocked).toBe(true);
    act(() => result.current.unlock());
    expect(result.current.isLocked).toBe(false);
  });

  it("2 horas sem toque encerram a sessão UMA vez e limpam o estado guardado", async () => {
    const { useIdleLock, IDLE_SIGNOUT_MS, IDLE_LOCKED_KEY } = await import("@/lib/use-idle-lock");
    const onSignOut = vi.fn();
    renderHook(() => useIdleLock({ checkEveryMs: 1000, onSignOut }));
    act(() => void vi.advanceTimersByTime(IDLE_SIGNOUT_MS - 5000));
    expect(onSignOut).not.toHaveBeenCalled();
    act(() => void vi.advanceTimersByTime(10_000));
    act(() => void vi.advanceTimersByTime(60_000));
    expect(onSignOut).toHaveBeenCalledTimes(1);
    expect(window.localStorage.getItem(IDLE_LOCKED_KEY)).toBeNull();
  });

  it("desligado (fora do painel) não bloqueia", async () => {
    const { useIdleLock, IDLE_SIGNOUT_MS } = await import("@/lib/use-idle-lock");
    const onSignOut = vi.fn();
    const { result } = renderHook(() => useIdleLock({ enabled: false, checkEveryMs: 1000, onSignOut }));
    act(() => void vi.advanceTimersByTime(IDLE_SIGNOUT_MS + 1000));
    expect(result.current.isLocked).toBe(false);
    expect(onSignOut).not.toHaveBeenCalled();
  });

  it("a tela de bloqueio e a montagem no painel seguem a diretiva", () => {
    const overlay = src("src/components/auth/SessionLockOverlay.tsx");
    expect(overlay).toContain("backdrop-blur-md bg-background/95".split(" ")[1]);
    expect(overlay).toContain("backdrop-blur-md");
    expect(overlay).toContain("Sessão Bloqueada por Inatividade");
    expect(overlay).toContain("Para proteger dados confidenciais, confirme sua senha para continuar de onde parou.");
    expect(overlay).toContain("supabase.auth.signInWithPassword({ email, password })");
    expect(overlay).toContain("Sair da Conta");
    expect(overlay).toContain("supabase.auth.signOut()");
    expect(src("src/routes/_authenticated/admin.tsx")).toContain("<SessionLockGuard");
  });
});

// ─────────────────────────────────────────────── 2. encerrar outras sessões
describe("Meu Perfil: Encerrar Outras Sessões Ativas", () => {
  it("chama signOut({ scope: 'others' }) e audita auth.revoke_other_sessions com o usuário do servidor", async () => {
    const page = src("src/components/admin-pages/MeuPerfilPage.tsx");
    expect(page).toContain("Segurança de Acesso");
    expect(page).toContain("Encerrar Outras Sessões Ativas");
    expect(page).toContain('supabase.auth.signOut({ scope: "others" })');
    expect(page).toContain("toast.success(");
    const { auditRevokeOtherSessions } = await import("@/lib/data-protection.functions");
    const run = auditRevokeOtherSessions as unknown as (a: unknown) => Promise<{ ok: boolean }>;
    await expect(run({ context: { userId: MEMBER } })).resolves.toEqual({ ok: true });
    expect(audit.rows).toEqual([
      expect.objectContaining({ action: "auth.revoke_other_sessions", user_id: MEMBER, metadata: expect.objectContaining({ user_id: MEMBER }) }),
    ]);
  });
});

// ─────────────────────────────────────────────── 3. mascaramento no servidor
describe("listStakeholders: CPF/Pix/banco mascarados sem financial_view", () => {
  const ROW = {
    id: "own-1",
    name: "Maria",
    doc: "12345678909",
    pix_key: "maria.pix@exemplo.com",
    bank: "Banco do Brasil · Ag. 1234 · CC 56789-0",
    account_owner_id: OWNER,
  };
  const call = async (userId: string, granted: string[], rpcError = false) => {
    const { listStakeholders } = await import("@/lib/stakeholders.functions");
    const run = listStakeholders as unknown as (a: unknown) => Promise<{ rows: Array<Record<string, unknown>> }>;
    return run({
      data: { kind: "owner", accountOwnerId: OWNER },
      context: { supabase: fakeDb({ property_owners: [ROW] }, granted, rpcError), userId },
    });
  };

  it("membro sem financial_view recebe só os 3 dígitos do meio, Pix 3+2 e o nome do banco", async () => {
    const { rows } = await call(MEMBER, []);
    expect(rows[0]).toMatchObject({
      doc: "***.456.***-**",
      pix_key: expect.stringMatching(/^mar\*+om$/),
      bank: "Banco do Brasil · ag. **** · conta ****",
    });
    expect(JSON.stringify(rows)).not.toContain("12345678909");
    expect(JSON.stringify(rows)).not.toContain("maria.pix@exemplo.com");
  });

  it("falha na consulta da permissão (ou permissão que o banco ainda não conhece) = mascarado", async () => {
    const { rows } = await call(MEMBER, ["financial_view"], true);
    expect(rows[0]!.doc).toBe("***.456.***-**");
  });

  it("titular e membro com financial_view recebem o dado inteiro", async () => {
    expect((await call(OWNER, [])).rows[0]!.doc).toBe("12345678909");
    expect((await call(MEMBER, ["financial_view"])).rows[0]!.pix_key).toBe("maria.pix@exemplo.com");
  });

  it("CNPJ, idempotência e salvar com o CPF mascarado mantém o documento gravado", async () => {
    const { maskTaxId, maskStakeholderFinancial } = await import("@/lib/pii-mask");
    expect(maskTaxId("11.222.333/0001-81")).toBe("**.222.***/****-**");
    const once = maskStakeholderFinancial(ROW);
    expect(maskStakeholderFinancial(once)).toEqual(once);
    const save = src("src/lib/stakeholders.functions.ts");
    expect(save).toMatch(/keepStoredDoc = isMaskedValue\(rest\.doc\)/);
    expect(save).toMatch(/if \(keepStoredDoc\) delete payload\.doc;/);
    expect(save).toMatch(/getStakeholderDetail[\s\S]*financialMaskFor/);
  });
});

describe("listOwnerGuestForms: só titular, clientes ou Ver hóspedes; leitura em massa auditada", () => {
  const logs = (n: number) =>
    Array.from({ length: n }, (_, i) => ({ id: `log-${i}`, property_id: "prop-1", guest_name: `Hóspede ${i}`, guest_documents: [] }));
  const call = async (userId: string, granted: string[], n = 3) => {
    const { listOwnerGuestForms } = await import("@/lib/guide-access-admin.functions");
    const run = listOwnerGuestForms as unknown as (a: unknown) => Promise<{ logs: unknown[] }>;
    const db = fakeDb({ properties: [{ id: "prop-1", name: "Studio", owner_contact_id: null }], guide_access_logs: logs(n) }, granted);
    return run({ data: { accountOwnerId: OWNER }, context: { supabase: db, userId } });
  };

  it("membro sem permissão é recusado com frase simples, sem ler nada", async () => {
    const { GUEST_FORMS_ACCESS_DENIED } = await import("@/lib/guide-access-admin.functions");
    await expect(call(MEMBER, ["chat_view", "operation_edit"])).rejects.toThrow(GUEST_FORMS_ACCESS_DENIED);
    expect(GUEST_FORMS_ACCESS_DENIED).toMatch(/^Acesso negado/);
  });

  it("titular, clients_manage e guests_view leem", async () => {
    await expect(call(OWNER, [])).resolves.toMatchObject({ logs: expect.any(Array) });
    await expect(call(MEMBER, ["clients_manage"])).resolves.toMatchObject({ logs: expect.any(Array) });
    await expect(call(MEMBER, ["guests_view"])).resolves.toMatchObject({ logs: expect.any(Array) });
  });

  it("mais de 50 registros grava data.bulk_read com a contagem; até 50 não grava", async () => {
    await call(OWNER, [], 50);
    expect(audit.rows).toEqual([]);
    await call(OWNER, [], 51);
    expect(audit.rows).toEqual([
      expect.objectContaining({ action: "data.bulk_read", user_id: OWNER, metadata: expect.objectContaining({ row_count: 51 }) }),
    ]);
  });
});

// ─────────────────────────────────────────────── 4 e 5. revelação auditada e anti-raspagem
describe("SensitiveMaskedField e telas", () => {
  it("máscaras de exibição", async () => {
    const { maskPhone, maskTaxId, maskDocument } = await import("@/lib/pii-mask");
    expect(maskPhone("41998347838")).toBe("(41) 9****-7838");
    expect(maskPhone("+55 41 99834-7838")).toBe("(41) 9****-7838");
    expect(maskTaxId("123.456.789-09")).toBe("***.456.***-**");
    expect(maskDocument("MG1234567")).toBe("*******67");
  });

  it("revelar grava pii.reveal com o usuário do servidor (nunca o valor)", async () => {
    const { auditPiiReveal } = await import("@/lib/data-protection.functions");
    const run = auditPiiReveal as unknown as (a: unknown) => Promise<{ ok: boolean }>;
    await run({ data: { entityType: "guide_access_logs", entityId: "log-1", field: "guest_phone" }, context: { userId: MEMBER } });
    expect(audit.rows).toEqual([
      { action: "pii.reveal", user_id: MEMBER, table_name: "guide_access_logs", record_id: "log-1", metadata: { field: "guest_phone" } },
    ]);
    const field = src("src/components/ds/SensitiveMaskedField.tsx");
    expect(field).toMatch(/await reveal\(\{ data: \{ entityType, entityId, field \} \}\);\s*setShown\(true\)/);
    expect(field).toContain("select-none");
  });

  it("Hóspedes e Proprietários usam o campo mascarado e select-none; a cópia é individual", () => {
    const hospedes = src("src/components/admin-pages/HospedesPage.tsx");
    expect(hospedes.match(/<SensitiveMaskedField/g)?.length).toBeGreaterThanOrEqual(3);
    expect(hospedes).toContain('field="guest_phone"');
    expect(hospedes).toContain("select-none");
    // Regra de 13/12/2026: sem ícone de copiar; tocar no valor copia (CopyValue / copyLabel do campo mascarado).
    expect(hospedes).toContain("<CopyValue");
    expect(hospedes).toContain('copyLabel="Telefone copiado"');
    expect(src("src/components/stakeholders/StakeholderDetailSheet.tsx")).toMatch(/<SensitiveMaskedField[\s\S]*field="doc"/);
    expect(src("src/components/stakeholders/StakeholderDirectory.tsx")).toContain('className="select-none"');
  });
});

// ─────────────────────────────────────────────── 6. carimbo forense
describe("exportações com carimbo forense e auditoria", () => {
  const AUTHOR = { userName: "Ana Souza", userEmail: "ana@exemplo.com", generatedAt: "13/12/2026 14:00" };

  it("PDF: rodapé CONFIDENCIAL em TODAS as páginas", async () => {
    const { buildPdf } = await import("@/lib/assistant/export-files");
    const linhas = Array.from({ length: 150 }, (_, i) => [`linha ${i}`, i]);
    const pdf = new TextDecoder("latin1").decode(buildPdf("Relatório", [{ colunas: ["a", "b"], linhas }], "hoje", AUTHOR));
    const pages = Number(/\/Count (\d+)/.exec(pdf)![1]);
    expect(pages).toBeGreaterThan(1);
    const stamp = "CONFIDENCIAL — Gerado por Ana Souza \\(ana@exemplo.com\\) em 13/12/2026 14:00"; // parênteses escapados no PDF
    expect(pdf.split(stamp).length - 1).toBe(pages);
  });

  it("XLSX: última linha de cada aba e metadados com o e-mail e a data", async () => {
    const { buildXlsx } = await import("@/lib/assistant/export-files");
    const x = new TextDecoder().decode(
      buildXlsx([{ nome: "A", colunas: ["x"], linhas: [["um"], ["dois"]] }, { nome: "B", colunas: ["y"], linhas: [] }], AUTHOR),
    );
    const stamp = "CONFIDENCIAL — Gerado por Ana Souza (ana@exemplo.com) em 13/12/2026 14:00";
    expect(x.split(stamp).length - 1).toBe(3); // 2 abas + descrição dos metadados
    expect(x).toContain('<row r="5"><c r="A5" t="inlineStr"><is><t xml:space="preserve">' + stamp);
    expect(x).toContain("<dc:creator>ana@exemplo.com</dc:creator>");
    expect(x).toContain('PartName="/docProps/core.xml"');
    expect(x).toContain('Target="docProps/core.xml"');
  });

  it("toda exportação do Copiloto grava data.export com formato e linhas", () => {
    const w = src("src/lib/assistant/tools-write.server.ts");
    expect(w).toMatch(/action: "data\.export"[\s\S]*metadata: \{ format: ext, row_count: rowCount/);
    expect(w).toContain("buildXlsx(sheets, await exportAuthor(ctx))");
    expect(w).toContain("buildPdf(titulo, secoes, quando, await exportAuthor(ctx))");
  });
});

// ─────────────────────────────────────────────── 7. Copiloto sem PII
describe("ferramentas do Copiloto não devolvem PII ao modelo", () => {
  it("chaves e formatos sensíveis são mascarados; links e ids seguem intactos", async () => {
    const { redactPiiForModel } = await import("@/lib/assistant/pii-redaction");
    const out = redactPiiForModel({
      proprietario: { nome: "Maria", cpf: "12345678909", pix_key: "maria.pix@exemplo.com", phone: "41998347838" },
      reservas: [{ id: "2f8a1c3e-1234-4abc-9def-123456789012", hospede: "João, tel (41) 99834-7838", senha_wifi: "abc12345" }],
      link: "https://exemplo.com/a/41998347838",
      wifi_password: "segredo",
    });
    expect(out.proprietario).toEqual({ nome: "Maria", cpf: "***.456.***-**", pix_key: expect.stringMatching(/^mar\*+om$/), phone: "(41) 9****-7838" });
    expect(out.reservas[0]).toEqual({
      id: "2f8a1c3e-1234-4abc-9def-123456789012",
      hospede: "João, tel (41) 9****-7838",
      senha_wifi: "[oculto]",
    });
    expect(out.link).toBe("https://exemplo.com/a/41998347838");
    expect(out.wifi_password).toBe("[oculto]");
  });

  it("as ferramentas de leitura passam pela sanitização", async () => {
    const { withPiiRedaction } = await import("@/lib/assistant/pii-redaction");
    const tool = withPiiRedaction({ name: "t", execute: async (_args: Record<string, unknown>) => ({ telefone: "41998347838" }) });
    await expect(tool.execute({})).resolves.toEqual({ telefone: "(41) 9****-7838" });
    expect(src("src/lib/assistant/tools-readonly.server.ts")).toContain("buildReadOnlyAssistantToolsRaw(ctx).map(withPiiRedaction)");
    const tools = src("src/lib/assistant/tools.server.ts");
    expect(tools).toMatch(/PII_REDACTED_TOOLS = new Set\(\["listar_imoveis", "reservas_do_imovel"/);
    expect(tools).toContain("PII_REDACTED_TOOLS.has(t.name) ? withPiiRedaction(t) : t");
  });
});
