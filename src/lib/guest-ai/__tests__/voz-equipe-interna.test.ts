import { describe, expect, it } from "vitest";
import { hasSacJargon, refersToHostInThirdPerson, TEXT_BLOCKS } from "@/lib/guest-ai/validation/commitment-text";
import { buildSystemPrompt } from "@/lib/guest-ai/system-prompt";
import { alterationRequestNote } from "@/lib/channex-platform-events";

/** Voz única da IA de atendimento (06/12/2026, caso Pedro · Studio 102): nada de "anfitrião" como terceiro. */
describe("text_third_person_host", () => {
  it("existe como bloqueio de texto e tem instrução de nova tentativa", () => {
    expect(TEXT_BLOCKS).toContain("text_third_person_host");
    expect(buildSystemPrompt("airbnb", undefined, { retryNote: "text_third_person_host" })).toMatch(/referenciou o anfitrião ou proprietário em terceira pessoa/);
  });

  it.each([
    "A sua solicitação já foi registrada e está aguardando a confirmação do anfitrião aqui pela plataforma.",
    "Assim que ele aceitar, a reserva é atualizada.",
    "Estamos aguardando o anfitrião responder.",
    "Vou confirmar com o proprietário e já te retorno.",
    "Essa decisão é do anfitrião.",
    "O anfitrião vai aprovar a alteração em breve.",
  ])("bloqueia: %s", (reply) => {
    expect(refersToHostInThirdPerson(reply)).toBe(true);
  });

  it.each([
    "Já estou alinhando com a nossa equipe interna e te retorno com a confirmação.",
    "O pedido de alteração está em análise pela nossa equipe interna.",
    "Nossa equipe confere e eu te aviso por aqui.",
    "A casa fica a 300 m da Avenida das Cataratas.",
  ])("aceita: %s", (reply) => {
    expect(refersToHostInThirdPerson(reply)).toBe(false);
  });
});

describe("SAC_JARGON com complemento intercalado", () => {
  it("pega 'sua solicitação ... já foi registrada'", () => {
    expect(hasSacJargon("A sua solicitação de alteração para incluir a noite de 06/12 a 07/12 já foi registrada.")).toBe(true);
    expect(hasSacJargon("Seu pedido de troca de datas foi registrado.")).toBe(true);
  });
  it("não pega frases naturais", () => {
    expect(hasSacJargon("A solicitação de alteração é feita por você no aplicativo, em Viagens.")).toBe(false);
    expect(hasSacJargon("Sua solicitação faz todo sentido. Já estou alinhando com a nossa equipe interna.")).toBe(false);
  });
});

describe("nota de sistema do pedido de alteração", () => {
  it("fala em nossa equipe interna, nunca no anfitrião", () => {
    const note = alterationRequestNote({ checkin: null, checkout: null, occupancy: null }, {}, false);
    expect(note).toMatch(/^Pedido de alteração da reserva enviado pelo Airbnb, em análise por nossa equipe interna na plataforma/);
    expect(note).not.toMatch(/anfitri/i);
  });
});
