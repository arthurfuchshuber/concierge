/**
 * Caso de 18/12/2026 (print do Airbnb): a credencial saía como linha avulsa "Código da Porta: <valor>", cópia do campo.
 * Agora o valor entra numa FRASE neutra por tipo ("O código da porta é X."), nunca "Rótulo: valor" avulso, em todos os
 * canais. Só a forma muda; quem pode receber o quê (D9/seleção) é exatamente o mesmo. Sem palavra-chave nova.
 */
import { describe, expect, it } from "vitest";
import { applyCredentials, applyCredentialDecision } from "@/lib/guest-ai/credential-delivery";
import { CREDENTIAL_MARKER } from "@/lib/guest-ai/orchestrator/contracts";
import { requestGuestAiReply } from "@/lib/guest-ai/slot.server";

const SURFACES = ["airbnb", "whatsapp", "guide_chat"] as const;
const LOCK = { lockCode: "4821", accessInstructions: null };
// o texto do modelo do caso real, com o código sintético
const REAL = `Dados recebidos!\n\nAo chegar, apresente os documentos na portaria. A chave fica no cofre junto à porta de entrada:\n\n${CREDENTIAL_MARKER}\n\nTenham uma excelente chegada!`;
const AVULSA = /^\s*(?:[•\-*]\s*)?(?:Código da Porta|Código do Portão|Senha do Wi-Fi|PIN de acesso)\s*:/m;

describe("forma natural da credencial (seleção atual)", () => {
  for (const surface of SURFACES) {
    it(`${surface}: o caso real vira frase, sem 'Código da Porta:' avulso`, () => {
      const r = applyCredentials(REAL, LOCK, { surface, guestText: "estamos chegando" });
      expect(r.text).toContain("O código da porta é");
      expect(r.text).toContain("4821");
      expect(r.text).not.toMatch(AVULSA);
      expect(r.text).toContain("Tenham uma excelente chegada!");
      expect(r.text.startsWith("Dados recebidos!")).toBe(true);
    });
    it(`${surface}: várias credenciais saem em frases seguidas, sem rótulo avulso nem marcador de lista`, () => {
      const r = applyCredentials(`Seguem os dados: ${CREDENTIAL_MARKER}`, { lockCode: "4821", gateCode: "7733", wifiPassword: "casa-praia", accessInstructions: null }, { surface, guestText: "cheguei" });
      expect(r.text).toMatch(/O código da porta é .*4821/);
      expect(r.text).toMatch(/O código do portão é .*7733/);
      expect(r.text).not.toMatch(AVULSA);
      expect(r.text).not.toContain("• ");
    });
  }
  it("destaque por canal preservado (WhatsApp *x*, guia **x**, Airbnb limpo)", () => {
    expect(applyCredentials(REAL, LOCK, { surface: "whatsapp", guestText: "cheguei" }).text).toContain("*4821*");
    expect(applyCredentials(REAL, LOCK, { surface: "guide_chat", guestText: "cheguei" }).text).toContain("**4821**");
    expect(applyCredentials(REAL, LOCK, { surface: "airbnb", guestText: "cheguei" }).text).not.toMatch(/\*/);
  });
  it("uma credencial com frase de introdução continua entrando só como valor (entrega fluida)", () => {
    expect(applyCredentials(`A senha do cofre é ${CREDENTIAL_MARKER}. Boa estadia!`, LOCK, { surface: "airbnb", guestText: "cheguei" }).text).toBe("A senha do cofre é 4821. Boa estadia!");
  });
  it("credencial personalizada do Dossiê (sem tipo fixo) mantém o rótulo do cadastro", () => {
    const r = applyCredentials(`Para o alarme: ${CREDENTIAL_MARKER}`, { extras: [{ label: "Código do alarme", value: "9090" }], accessInstructions: null }, { surface: "airbnb", guestText: "como desligo o alarme" });
    expect(r.text).toContain("9090");
  });
});

describe("forma natural no caminho v8", () => {
  // Escopo do PR (parecer GPT): o v8 NÃO muda aqui; a forma dele entra no PR dos espaços tipados.
  it("decisão deliver (v8) mantém a forma atual, sem frases por tipo", () => {
    const r = applyCredentialDecision(`Segue: ${CREDENTIAL_MARKER}`, { lockCode: "4821", wifiPassword: "casa-praia" }, { status: "deliver", items: [{ type: "lock" }, { type: "wifi" }], includeAccessInstructions: false }, { surface: "airbnb" });
    expect(r.text).toBe("Segue:\nCódigo da Porta: 4821\nSenha do Wi-Fi: casa-praia");
  });
});

describe("fluxo completo no slot (caso do print, valor sintético)", () => {
  it("o hóspede recebe a frase natural e nenhum rótulo avulso", async () => {
    const r = await requestGuestAiReply(
      { surface: "airbnb", conversationId: "c1", messageId: "m1", expectedOwnerId: "o1" },
      {
        env: { GUEST_AI_AUTONOMOUS: "on" },
        validate: async () => ({ propertyId: "p1", reservationId: "r1" }),
        pendingDecision: async () => false,
        humanActive: async () => false,
        generate: async () => ({ status: "stored", state: "available", result: { text: REAL, handoffNeeded: false, handoffUrgency: null, internalQuestion: null, formalChangeRequests: [] } }),
        outboundContext: async () => ({ surface: "airbnb", credentials: LOCK, property: null, guideSlug: null }),
      } as never,
    );
    expect(r?.reply).toContain("O código da porta é 4821.");
    expect(r?.reply).not.toMatch(AVULSA);
    expect(r?.handoff).toBe(false);
  });
});
