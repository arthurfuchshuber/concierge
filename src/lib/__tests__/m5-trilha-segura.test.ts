import { afterEach, describe, expect, it, vi } from "vitest";
import { describeServerCall, sanitizeArgs } from "@/lib/audit-fn-labels.server";
import { writeAuditLog } from "@/lib/audit-log.server";
import { logSystemEvent, logSystemEvents } from "@/lib/audit/events.server";
import { ENTRY_FIELDS } from "@/lib/playbook-build";
import { PLAYBOOK_FIELDS } from "@/lib/playbook-catalog";

// Valor fictício, montado aqui: nenhum dado real.
const FAKE = ["valor", "ficticio", "XYZ"].join("-");
const PID = "11111111-1111-4111-8111-111111111111";

describe("M5.3 · a trilha não guarda o valor protegido", () => {
  it.each([
    "access_codes_pin", "lockCode", "lock_code", "gate_code", "gateCode", "gate_instructions", "lockInstructions", "checkin_instructions",
    "wifi_password", "pin_code", "code", "doc", "doc_number", "pixKey", "guestPass", "guest_pass", "pass", "challenge",
  ])("%s vira ***, em qualquer nível", (key) => {
    expect(sanitizeArgs({ property: { [key]: FAKE, name: "Casa" } })).toEqual({ property: { [key]: "***", name: "Casa" } });
  });

  it("a visita ao guia continua registrada sem a credencial assinada", () => {
    const args = { slug: "casa", section: "wifi", guestPass: FAKE, sessionId: PID };
    expect(sanitizeArgs(args)).toEqual({ ...args, guestPass: "***" });
    expect(sanitizeArgs({ passengers: 2, bypass: true })).toEqual({ passengers: 2, bypass: true });
  });

  it("inscrição de notificação não guarda endereço nem chaves", () => {
    const out = sanitizeArgs({ endpoint: FAKE, keys: { auth: FAKE, p256dh: FAKE }, userAgent: "Navegador" });
    expect(out).toEqual({ endpoint: "***", keys: { auth: "***", p256dh: "***" }, userAgent: "Navegador" });
  });

  it("`auth` e `endpoint` fora de uma inscrição de notificação continuam legíveis", () => {
    const args = { auth: "email", endpoint: "/properties", whatsapp: true };
    expect(sanitizeArgs(args)).toEqual(args);
    expect(sanitizeArgs({ endpoint: "https://exemplo.invalid/abc" })).toEqual({ endpoint: "***" });
  });

  it("localizador e telefone ficam só com o final, também na frase", () => {
    const args = { reservationCode: "FICTICIO99", phone: "00000001234", code: "1234" };
    expect(sanitizeArgs(args)).toEqual({ reservationCode: "***O99", phone: "***234", code: "***" });
    const phrase = describeServerCall("issueGuestPass", args, false);
    expect(phrase).toContain("***O99");
    expect(phrase).not.toContain("FICTICIO99");
    expect(phrase).not.toContain("00000001234");
  });

  it.each(["message", "text", "content", "instruction", "caption", "answer"])("texto da conversa (%s) vira só o tamanho", (key) => {
    const args = { conversationId: PID, messageId: PID, [key]: FAKE };
    expect(sanitizeArgs(args)).toEqual({ conversationId: PID, messageId: PID, [key]: `[texto: ${FAKE.length} caracteres]` });
    const phrase = describeServerCall("sendHandoffMessage", args, false);
    expect(phrase).toContain(PID);
    expect(phrase).not.toContain(FAKE);
  });

  it("legenda vazia continua vazia; pergunta segue legível e o texto livre aninhado vira tamanho", () => {
    const args = { caption: "", property_faqs: [{ question: "Tem garagem?", answer: "Sim" }], details: { content: "Churrasqueira" } };
    expect(sanitizeArgs(args)).toEqual({
      caption: "",
      property_faqs: [{ question: "Tem garagem?", answer: "[texto: 3 caracteres]" }],
      details: { content: "[texto: 13 caracteres]" },
    });
  });

  it("linha criada à mão, pergunta e nota do Dossiê guardam só o tamanho do texto", () => {
    for (const data of [
      { propertyId: PID, rowId: "custom:linha", value: FAKE },
      { propertyId: PID, rowId: "faq:1", value: FAKE },
      { propertyId: PID, rowId: "f:regras_da_casa", note: FAKE },
      { propertyId: PID, section: 4, label: "Extra", value: FAKE },
    ])
      expect(JSON.stringify(sanitizeArgs(data))).not.toContain(FAKE);
  });

  it("campo parcial ausente continua ausente", () => {
    expect(sanitizeArgs({ phone: null, reservationCode: "" })).toEqual({ phone: null, reservationCode: "" });
  });

  it("todo campo secreto do Dossiê é protegido pela linha", () => {
    const secret = PLAYBOOK_FIELDS.filter((f) => f.secret).map((f) => `f:${f.key}`);
    expect(secret.length).toBeGreaterThan(0);
    const access = [...ENTRY_FIELDS].filter((k) => /senha|fechadura_/.test(k)).map((k) => `f:${k}`);
    for (const rowId of [...secret, ...access, "custom:cred:cofre", "f:instrucoes_da_porta", "f:instrucoes_do_portao", "f:instrucoes_de_check_in", "f:instrucoes_da_porta#parte"])
      expect(sanitizeArgs({ propertyId: PID, rowId, value: FAKE }), rowId).toEqual({ propertyId: PID, rowId, value: "***" });
  });

  it("o que não é protegido continua legível: a trilha segue útil", () => {
    const args = { propertyId: PID, rowId: "f:voltagem_das_tomadas", value: "220V" };
    expect(sanitizeArgs(args)).toEqual(args);
    const route = { rowId: "f:como_chegar", value: "Siga pela avenida", address_note: "Siga", checkin_note: "Bem-vindo" };
    expect(sanitizeArgs(route)).toEqual(route);
    const other = { cityCode: 41, postalCode: "80000", authorName: "Equipe", checkout_instructions: "Feche as janelas", status: "done" };
    expect(sanitizeArgs(other)).toEqual(other);
  });
});

describe("M5.3 · recusa do banco deixa aviso e não derruba a ação", () => {
  afterEach(() => vi.restoreAllMocks());
  const client = (error: unknown) => ({ from: () => ({ insert: async () => ({ error }) }) }) as never;
  const ev = { actorType: "USER", eventType: "teste", eventCategory: "SERVER_CALL" } as never;

  it("um evento e lote recusados avisam só com o código", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    await logSystemEvent(client({ code: "23502", message: FAKE }), ev);
    await logSystemEvents(client({ code: "42501", message: FAKE }), [ev, ev]);
    expect(log.mock.calls.map((c) => c[1])).toEqual([
      { eventType: "teste", rows: 1, code: "23502" },
      { eventType: "teste", rows: 2, code: "42501" },
    ]);
    expect(JSON.stringify(log.mock.calls)).not.toContain(FAKE);
  });

  it("exceção inesperada e gravador central também não citam o valor", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const broken = { from: () => ({ insert: async () => Promise.reject(new Error(FAKE)) }) };
    await logSystemEvent(broken as never, ev);
    await logSystemEvents(broken as never, [ev]);
    const row = { action: "teste", user_id: null };
    expect(await writeAuditLog("teste", row, broken)).toBe(false);
    expect(await writeAuditLog("teste", row, client({ code: "23502", message: FAKE }))).toBe(false);
    expect(warn.mock.calls.map((c) => (c[1] as { error: string }).error)).toEqual(["Error", "23502"]);
    expect(JSON.stringify([log.mock.calls, warn.mock.calls])).not.toContain(FAKE);
  });

  it("gravação aceita não avisa nada", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    await logSystemEvent(client(null), ev);
    await logSystemEvents(client(null), [ev]);
    expect(log).not.toHaveBeenCalled();
  });
});
