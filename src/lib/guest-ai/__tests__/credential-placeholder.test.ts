/**
 * Incidente de 18/12/2026 (Airbnb, produção): o hóspede recebeu "Código da Porta: [redacted]" porque o campo do imóvel
 * guardava esse texto. Placeholder/máscara no cadastro = NÃO cadastrado, nos DOIS caminhos (seleção antiga e decisão v8),
 * na leitura e na fronteira de entrega. Dados sintéticos; sem IA.
 */
import { describe, expect, it } from "vitest";
import { isPlaceholderCredentialValue, withoutPlaceholderValues } from "@/lib/guest-ai/credential-value";
import { applyCredentials } from "@/lib/guest-ai/credential-delivery";
import { authorizeCredentialDecision } from "@/lib/guest-ai/credential-authority";
import { CREDENTIAL_MARKER } from "@/lib/guest-ai/orchestrator/contracts";
import { resolveOutboundText } from "@/lib/guest-ai/outbound-text";
import { requestGuestAiReply } from "@/lib/guest-ai/slot.server";
import { fetchSensitiveCredentials } from "@/lib/guest-ai/data/credentials.server";
import { issue } from "@/lib/guest-ai/trust";

const PLACEHOLDERS = ["[redacted]", "[REDACTED]", " [redacted] ", "***", "••••", "xxxx", "XXXXXX", "---", "n/a", "N/A", "<código>", "{senha}", "(sem código)", "[1234]", "{9090}", "(redacted)", "Não informado", "nao informado", "segredo removido", "[segredo removido]", "undefined", "null", "—", "..."];
const REAL = ["(1234)", "[1234}", "<1234)", "(senha forte)", "0000", "1234", "A1", "abc", "solnascente", "Casa#12", "ab12", "2610", "x", "xx", "Wi-Fi_2026", "senha forte 9"];

describe("A · detecção estrutural de placeholder", () => {
  it.each(PLACEHOLDERS)("placeholder: %s", (v) => expect(isPlaceholderCredentialValue(v)).toBe(true));
  it.each(REAL)("valor legítimo (curto, só letras ou incomum) NUNCA é placeholder: %s", (v) => expect(isPlaceholderCredentialValue(v)).toBe(false));
  it("não-string e vazio não são placeholder (vazio já é 'não cadastrado' pela leitura)", () => {
    expect(isPlaceholderCredentialValue(null)).toBe(false);
    expect(isPlaceholderCredentialValue("")).toBe(false);
    expect(isPlaceholderCredentialValue(42)).toBe(false);
  });
  it("withoutPlaceholderValues zera só os placeholders e mantém o resto", () => {
    const c = withoutPlaceholderValues({ lockCode: "[redacted]", gateCode: "G-1", pinCode: null, wifiPassword: "***", accessInstructions: "x", extras: [{ label: "Cofre", value: "n/a" }, { label: "Alarme", value: "A-9" }] });
    expect(c).toMatchObject({ lockCode: null, gateCode: "G-1", wifiPassword: null });
    expect(c?.extras).toEqual([{ label: "Alarme", value: "A-9" }]);
  });
});

describe("B · fronteira de entrega, seleção antiga", () => {
  const TXT = `Ao chegar, apresente os documentos na portaria. A chave fica no cofre junto à porta de entrada:\n\n${CREDENTIAL_MARKER}\n\nTenham uma excelente chegada!`;
  it("B01 o caso real: lockCode='[redacted]' ⇒ nada de valor, aviso seguro (fallback) e nenhum 'Rótulo: [redacted]'", () => {
    const r = applyCredentials(TXT, { lockCode: "[redacted]", accessInstructions: null }, { surface: "airbnb", guestText: "Estamos chegando" });
    expect(r.delivered).toBe(false);
    expect(r.fallback).toBe(true);
    expect(r.text).not.toMatch(/redacted|Código da Porta/i);
  });
  it("B02 outra credencial válida continua saindo; só o placeholder some", () => {
    const r = applyCredentials(`Segue: ${CREDENTIAL_MARKER}`, { lockCode: "[redacted]", gateCode: "G-5502", accessInstructions: null }, { surface: "airbnb", guestText: "como entro?" });
    expect(r.text).toContain("G-5502");
    expect(r.text).not.toMatch(/redacted/i);
  });
});

describe("C · caminho v8 (autoridade)", () => {
  it("C01 item com valor placeholder é 'não cadastrado' e nega tudo, sem substituir", () => {
    const a = authorizeCredentialDecision({ status: "deliver", items: [{ type: "lock" }, { type: "wifi" }], includeAccessInstructions: false }, { lockCode: "[redacted]", wifiPassword: "W-4488fi" });
    expect(a.delivered).toBe(false);
    expect(JSON.stringify(a)).not.toMatch(/W-4488fi|redacted/);
    const r = resolveOutboundText(
      "Segue [[valor:lock]]",
      { surface: "airbnb", credentials: { lockCode: "[redacted]", wifiPassword: "W-4488fi" }, property: null, guideSlug: null },
      { decision: { status: "deliver", items: [{ type: "lock" }], includeAccessInstructions: false } },
    );
    expect(r.credentialsDelivered).toBe(false);
    expect(r.text).not.toMatch(/redacted/i);
  });
});

describe("D · leitura do cadastro", () => {
  const grantOk = () => {
    return issue("grant", { propertyId: "p1", tenantId: "t1", conversationId: "c1", reservationId: "r1", expiresAt: new Date(Date.now() + 30_000).toISOString() } as never) as never;
  };
  it("D01 o valor '[redacted]' do cadastro chega como null (não cadastrado)", async () => {
    const db = {
      from: (t: string) => ({
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({ data: { lock_code: "[redacted]", gate_code: "G-5502", wifi_password: "***", pin_code: null, access_mode: "public", lock_instructions: null, gate_instructions: null }, error: null }),
            like: async () => ({ data: [{ field_key: "custom:cred:1", custom_label: "Cofre", value: "n/a" }], error: null }),
          }),
        }),
      }),
    };
    const c = await fetchSensitiveCredentials(grantOk(), { db: db as never });
    expect(c?.lockCode).toBeNull();
    expect(c?.wifiPassword).toBeNull();
    expect(c?.gateCode).toBe("G-5502");
    expect(c?.extras).toBeUndefined();
  });
});

describe("E · fluxo completo no slot (o caso do print)", () => {
  const REQ = { surface: "airbnb", conversationId: "c1", messageId: "m1", expectedOwnerId: "o1" } as const;
  const deps = (creds: unknown) => ({
    env: { GUEST_AI_AUTONOMOUS: "on" },
    validate: async () => ({ propertyId: "p1", reservationId: "r1" }),
    pendingDecision: async () => false,
    humanActive: async () => false,
    generate: async () => ({
      status: "stored",
      state: "available",
      result: { text: `A chave fica no cofre junto à porta de entrada:\n\n${CREDENTIAL_MARKER}\n\nTenham uma excelente chegada!`, handoffNeeded: false, handoffUrgency: null, internalQuestion: null, formalChangeRequests: [] },
    }),
    outboundContext: async () => ({ surface: "airbnb", credentials: creds, property: null, guideSlug: null }),
  });
  it("E01 placeholder no cadastro: nenhum texto ao hóspede e a equipe é avisada com urgência alta (caminho existente)", async () => {
    const r = await requestGuestAiReply(REQ, deps({ lockCode: "[redacted]", accessInstructions: null }) as never);
    expect(r).toMatchObject({ reply: "", handoff: true, handoffUrgency: "high" });
    expect(JSON.stringify(r)).not.toMatch(/redacted/i);
  });
  it("E02 valor real continua entregue", async () => {
    const r = await requestGuestAiReply(REQ, deps({ lockCode: "4821", accessInstructions: null }) as never);
    expect(r?.reply).toContain("4821");
  });
});
