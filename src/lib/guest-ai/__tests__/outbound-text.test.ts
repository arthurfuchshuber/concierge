/**
 * SAÍDA DA IA · resolução e blindagem universal de tags (caso Renan, 10/11/2026: "[[CREDENCIAIS]]" chegou cru ao
 * hóspede no Airbnb). Puro e pelo slot autônomo, sem rede nem banco.
 */
import { describe, expect, it, vi } from "vitest";
import {
  applyCredentials,
  stripCredentialMarker,
} from "@/lib/guest-ai/credential-delivery";
import {
  CREDENTIAL_UNAVAILABLE_REASON,
  expandGuideTags,
  hasAnyTag,
  needsCredentialLookup,
  resolveOutboundText,
  sanitizeResidualTags,
  type OutboundContext,
} from "@/lib/guest-ai/outbound-text";
import { requestGuestAiReply } from "@/lib/guest-ai/slot.server";

const CREDS = { lockCode: "2610", gateCode: "4455", pinCode: null, wifiPassword: "praia2026", accessInstructions: "O cofre fica à direita da porta." };
const PROP = { checkin_time: "15:00", checkout_time: "11:00", host_name: "Arthur", wifi_ssid: "Casa_Praia", marketplace_links: [{ label: "Mercado", url: "https://loja.exemplo/m" }] };
const ctx = (over: Partial<OutboundContext> = {}): OutboundContext => ({
  surface: "airbnb",
  credentials: CREDS,
  property: PROP,
  guideSlug: "studio-103",
  ...over,
});
const RAW = /\[\[|\]\]|\{\{|\}\}/;

describe("[[CREDENCIAIS]] · troca pela credencial real autorizada", () => {
  it("CASO RENAN: o marcador vira o código real do cofre (Airbnb: texto limpo) e nunca aparece cru", () => {
    const r = resolveOutboundText("Seguem os dados de acesso: [[CREDENCIAIS]] Qualquer coisa, me chama aqui!", ctx({ guestText: "Não consigo abrir o cofre" }));
    expect(r.text).toContain("O código da porta é 2610.");
    expect(r.text).toContain("O código do portão é 4455.");
    expect(r.text).not.toMatch(/Código da Porta:|Código do Portão:/);
    expect(r.text).toContain("O cofre fica à direita da porta.");
    expect(r.text).not.toContain("**");
    expect(r.text).not.toMatch(RAW);
    expect(r.credentialsDelivered).toBe(true);
    expect(r.needsHandoff).toBe(false);
    expect(r.text.indexOf("Seguem")).toBe(0);
    expect(r.text.trim().endsWith("me chama aqui!")).toBe(true);
  });
  it("caso Juan: chegada simples recebe só os códigos; o procedimento completo vai quando pergunta como ou relata dificuldade", () => {
    const chegada = resolveOutboundText("Para entrar: [[CREDENCIAIS]]", ctx({ guestText: "Ya estoy afuera de la ubicación" }));
    expect(chegada.text).toContain("2610");
    expect(chegada.text).not.toContain("O cofre fica à direita da porta.");
    for (const g of ["La puerta principal no abre", "Como abro o cofre?", "No puedo abrir", "I can't open it"]) {
      expect(resolveOutboundText("Para entrar: [[CREDENCIAIS]]", ctx({ guestText: g })).text, g).toContain("O cofre fica à direita da porta.");
    }
  });
  it("negrito no WhatsApp (*x*) e no guia (**x**)", () => {
    expect(resolveOutboundText("Acesso: [[CREDENCIAIS]]", ctx({ surface: "whatsapp" })).text).toContain("*2610*");
    expect(resolveOutboundText("Acesso: [[CREDENCIAIS]]", ctx({ surface: "guide_chat" })).text).toContain("**2610**");
  });
  it("Wi-Fi só quando o assunto é Wi-Fi; códigos de porta não vazam numa resposta sobre Wi-Fi", () => {
    const r = applyCredentials("A senha do Wi-Fi é [[CREDENCIAIS]]", CREDS);
    expect(r.text).toContain("praia2026");
    expect(r.text).not.toContain("2610");
    expect(applyCredentials("Para entrar: [[CREDENCIAIS]]", CREDS).text).not.toContain("praia2026");
  });
  it("D9 negou ou credencial falhou ⇒ frase do marcador vira aviso seguro e a conversa vai para a equipe", () => {
    const r = resolveOutboundText("Tudo certo! O código do cofre é [[CREDENCIAIS]]. Boa estadia!", ctx({ credentials: null }));
    expect(r.text).not.toMatch(RAW);
    expect(r.text).not.toMatch(/2610|código do cofre é/i);
    expect(r.text).not.toMatch(/dados de acesso eu te passo|\[\[/);
    expect(r.text).toContain("Boa estadia!");
    expect(r.needsHandoff).toBe(true);
  });
  it("credencial existe mas está vazia (imóvel sem código cadastrado) ⇒ mesmo aviso seguro", () => {
    const r = applyCredentials("Acesso: [[CREDENCIAIS]]", { lockCode: null, gateCode: null, pinCode: null, wifiPassword: null, accessInstructions: null });
    expect(r.fallback).toBe(true);
    expect(r.text).not.toContain("[[");
  });
  it("variações do marcador (caixa, espaços, colchete simples) também são resolvidas ou removidas", () => {
    expect(resolveOutboundText("Acesso: [[ credenciais ]]", ctx()).text).toContain("2610");
    expect(stripCredentialMarker("Acesso: [CREDENCIAIS] ok")).not.toMatch(/credenciais/i);
  });
  it("marcador repetido: só o primeiro vira credencial, o resto some", () => {
    const r = resolveOutboundText("A: [[CREDENCIAIS]] B: [[CREDENCIAIS]]", ctx());
    expect(r.text.match(/2610/g)).toHaveLength(1);
    expect(r.text).not.toMatch(RAW);
  });
});

describe("[[info:...]] e [[tag:...]] · expansão pelo canal", () => {
  it("info pública: horários e anfitrião expandem em qualquer canal", () => {
    const r = resolveOutboundText("Check-in a partir de [[info:checkin-time]] e saída até [[info:checkout-time]]. Abraço, [[info:host-name]].", ctx({ credentials: null }));
    expect(r.text).toBe("Check-in a partir de 15:00 e saída até 11:00. Abraço, Arthur.");
    expect(r.needsHandoff).toBe(false);
  });
  it("info SENSÍVEL só sai com a D9: com credencial expande; sem ela vira aviso seguro + equipe", () => {
    expect(resolveOutboundText("Código: [[info:lock-code]]", ctx()).text).toBe("Código: 2610");
    const denied = resolveOutboundText("O código da fechadura é [[info:lock-code]].", ctx({ credentials: null }));
    expect(denied.text).not.toMatch(/2610|\[\[/);
    expect(denied.needsHandoff).toBe(true);
    expect(needsCredentialLookup("x [[info:wifi-password]]")).toBe(true);
    expect(needsCredentialLookup("x [[info:checkin-time]]")).toBe(false);
  });
  it("marketplace: link no guia (Markdown) e no WhatsApp; no Airbnb só o rótulo, sem URL", () => {
    expect(resolveOutboundText("Veja o [[info:marketplace:mercado|Mercado]]", ctx({ surface: "guide_chat" })).text).toContain("[Mercado](https://loja.exemplo/m)");
    const air = resolveOutboundText("Veja o [[info:marketplace:mercado|Mercado]]", ctx()).text;
    expect(air).toBe("Veja o Mercado");
  });
  it("tag do guia: Airbnb só o nome legível; guia em Markdown; WhatsApp com URL pública", () => {
    expect(expandGuideTags("Veja [[tag:manual-casa]].", { surface: "airbnb", guideSlug: "studio-103" })).toBe("Veja Manual da casa.");
    expect(expandGuideTags("Veja [[tag:faq:piscina|a FAQ]].", { surface: "airbnb", guideSlug: "studio-103" })).toBe("Veja a FAQ.");
    expect(expandGuideTags("Veja [[tag:manual-casa]].", { surface: "guide_chat", guideSlug: "studio-103" })).toBe("Veja [Manual da casa](/g/studio-103#residencia).");
    expect(expandGuideTags("Veja [[tag:manual-casa]].", { surface: "whatsapp", guideSlug: "studio-103", origin: "https://x.app" })).toBe("Veja Manual da casa (https://x.app/g/studio-103#residencia).");
    expect(expandGuideTags("Veja [[tag:manual-casa]].", { surface: "whatsapp", guideSlug: null })).toBe("Veja Manual da casa.");
    expect(resolveOutboundText("Tudo no [[tag:regras-casa]]", ctx()).text).not.toMatch(/https?:|\/g\//);
  });
});

describe("trava final · nenhuma tag crua sai para o canal", () => {
  it("tags desconhecidas ([[...]] e {{...}}) somem sem quebrar a frase", () => {
    expect(sanitizeResidualTags("Olá {{guest_name}}, tudo certo [[xyz:abc]] por aí?")).toBe("Olá, tudo certo por aí?");
    expect(resolveOutboundText("Combinado [[info:nao-existe]]! Até já.", ctx()).text).toBe("Combinado! Até já.");
    expect(resolveOutboundText("Veja [[tag:secao-inventada]].", ctx({ surface: "guide_chat" })).text).toBe("Veja.");
    expect(hasAnyTag("sem tag")).toBe(false);
    expect(hasAnyTag("{{x}}")).toBe(true);
  });
});

describe("slot autônomo · nenhuma tag crua e credencial real antes do envio", () => {
  const ON = { GUEST_AI_AUTONOMOUS: "on" };
  const REQ = { surface: "airbnb" as const, conversationId: "c1", messageId: "m1", expectedOwnerId: "o1" };
  const stored = (text: string, extra: Record<string, unknown> = {}) => ({
    status: "stored", suggestionId: "s1", state: "available", code: null,
    result: { text, handoffNeeded: false, handoffUrgency: null, internalQuestion: null, outcomeKind: "reply", formalChangeRequests: [], ...extra },
  });
  const deps = (text: string, outboundContext: unknown, extra: Record<string, unknown> = {}) => ({
    env: ON,
    validate: vi.fn(async () => ({ propertyId: "p1" })),
    humanActive: vi.fn(async () => false),
    pendingDecision: vi.fn(async () => false),
    generate: vi.fn(async () => stored(text, extra)),
    outboundContext: outboundContext as never,
  });

  it("CASO RENAN: a resposta autônoma sai com o código real no lugar de [[CREDENCIAIS]]", async () => {
    const oc = vi.fn(async () => ctx());
    const r = await requestGuestAiReply(REQ, deps("Seguem os dados de acesso: [[CREDENCIAIS]] Qualquer coisa, me chama!", oc));
    expect(r?.reply).toContain("2610");
    expect(r?.reply).not.toMatch(RAW);
    expect(r?.handoff).toBe(false);
    expect(oc).toHaveBeenCalledWith(REQ, true);
  });
  it("sem credencial autorizada: SILÊNCIO (texto vazio) e encaminhamento com urgência alta; marcador nunca sai", async () => {
    const r = await requestGuestAiReply(REQ, deps("O código é [[CREDENCIAIS]].", async () => ctx({ credentials: null })));
    expect(r?.reply).not.toMatch(RAW);
    expect(r).toMatchObject({ reply: "", handoff: true, handoffReason: CREDENTIAL_UNAVAILABLE_REASON, handoffUrgency: "high" });
  });
  it("leitura do contexto falhou: mesmo assim nada cru sai (aviso seguro + equipe)", async () => {
    const r = await requestGuestAiReply(REQ, deps("Acesso: [[CREDENCIAIS]] {{x}}", async () => { throw new Error("db"); }));
    expect(r?.reply).not.toMatch(RAW);
    expect(r?.handoff).toBe(true);
  });
  it("texto sem tag não consulta nada; com só tag pública não pede credenciais", async () => {
    const oc = vi.fn(async () => ctx());
    expect((await requestGuestAiReply(REQ, deps("O check-in é às 15h.", oc)))?.reply).toBe("O check-in é às 15h.");
    expect(oc).not.toHaveBeenCalled();
    await requestGuestAiReply(REQ, deps("Check-in às [[info:checkin-time]].", oc));
    expect(oc).toHaveBeenCalledWith(REQ, false);
  });
  it("encaminhamento pedido pela decisão também sai sem tag crua", async () => {
    const r = await requestGuestAiReply(REQ, deps("Já avisei a equipe {{handoff}}.", async () => ctx(), { handoffNeeded: true, internalQuestion: "Verificar cofre" }));
    expect(r).toMatchObject({ handoff: true, reply: "Já avisei a equipe." });
  });
});

// ───────────── CASO CAROLINA (Studio 105, 03/12/2026 15:59): ponto órfão e bullet no Airbnb ─────────────
describe("[[CREDENCIAIS]] · pontuação e formatação no canal (caso Carolina)", () => {
  const ORPHAN = /^[ \t]*[.,;:!?…]+[ \t]*$/m;
  const GATE = { lockCode: null, gateCode: "2610", pinCode: null, wifiPassword: null, accessInstructions: null };

  it("mensagem real: 'A senha para abrir o cadeado é [[CREDENCIAIS]].' não gera linha só com '.' nem bullet", () => {
    const reply =
      "Carolina, o portãozinho de pedestres abre com a tag que fica guardada dentro do cadeado-cofre de número 02, fixado no próprio portão.\n\nA senha para abrir o cadeado é [[CREDENCIAIS]].\n\nDentro dele você encontrará a tag para encostar no leitor do portão e a chave do studio. Você já conseguiu abrir o cadeado-cofre e retirar a tag?";
    const r = resolveOutboundText(reply, ctx({ credentials: GATE, guestText: "Como abro o portão?" }));
    expect(r.text).not.toMatch(ORPHAN);
    expect(r.text).not.toContain("•");
    // desde 05/12/2026 (caso Izabela) uma credencial só, já apresentada pela frase, entra na própria frase
    expect(r.text).toContain("A senha para abrir o cadeado é 2610.\n\nDentro dele você encontrará");
    expect(r.text).not.toMatch(/\n{3,}/);
    expect(r.credentialsDelivered).toBe(true);
  });

  it("'A senha do cofre é [[CREDENCIAIS]]. Boa estadia!' ⇒ nunca '. Boa estadia!' nem linha com '.'", () => {
    for (const surface of ["airbnb", "whatsapp", "guide_chat"] as const) {
      const r = resolveOutboundText("A senha do cofre é [[CREDENCIAIS]]. Boa estadia!", ctx({ surface, guestText: "qual a senha do cofre?" }));
      expect(r.text, surface).not.toMatch(ORPHAN);
      expect(r.text, surface).not.toMatch(/(^|\n)\s*[.,;:!?]\s*Boa estadia!/);
      expect(r.text, surface).toMatch(/\n\nBoa estadia!$/);
      expect(r.text, surface).toMatch(/^A senha do cofre é:\n/);
    }
  });

  it("com quebras: 'O acesso é\\n\\n[[CREDENCIAIS]].\\n\\nQualquer dúvida me avise.' sai sem ponto flutuante", () => {
    const r = resolveOutboundText("O acesso é\n\n[[CREDENCIAIS]].\n\nQualquer dúvida me avise.", ctx({ guestText: "cheguei" }));
    expect(r.text).toBe("O acesso é:\nO código da porta é 2610. O código do portão é 4455.\n\nQualquer dúvida me avise.");
  });

  it("Airbnb: credenciais injetadas sem '• ', sem '**' e sem linhas órfãs; valores intactos", () => {
    const weird = { ...CREDS, wifiPassword: "_casa*praia_" };
    const r = resolveOutboundText("Seguem os dados [[CREDENCIAIS]] , qualquer coisa me chama.", ctx({ credentials: weird, guestText: "qual a senha do wifi e da porta?" }));
    expect(r.text).not.toMatch(/•|\*\*/);
    expect(r.text).not.toMatch(ORPHAN);
    expect(r.text).toContain("A senha do Wi-Fi é _casa*praia_.");
    expect(r.text).toMatch(/^Seguem os dados:\nO código da porta é/);
  });

  it("WhatsApp e guia mantêm a lista; frase terminada em ponto não ganha ':'", () => {
    const wa = resolveOutboundText("Aqui estão os dados. [[CREDENCIAIS]] Boa estadia!", ctx({ surface: "whatsapp", guestText: "cheguei" }));
    expect(wa.text).toContain("O código da porta é *2610*.");
    expect(wa.text).not.toContain("• ");
    expect(wa.text).toMatch(/^Aqui estão os dados\.\n\nO código da porta é/);
    expect(wa.text).not.toMatch(ORPHAN);
  });

  it("marcador no início e pontuação solta em qualquer ponto nunca viram linha própria", () => {
    const r = applyCredentials("[[CREDENCIAIS]]!\n\n.\n\nAté logo.", CREDS, { surface: "airbnb", guestText: "cheguei" });
    expect(r.text).not.toMatch(ORPHAN);
    expect(r.text.startsWith("O código da porta é 2610.")).toBe(true);
    expect(r.text.endsWith("Até logo.")).toBe(true);
  });
});

describe("[[CREDENCIAIS]] · entrega fluida de UMA credencial (caso Studio 103 / Izabela, 05/12/2026)", () => {
  const LOCK = { lockCode: "2610", gateCode: null, pinCode: null, wifiPassword: null, accessInstructions: "O cofre fica à direita." };
  const REPEAT = /(c[oó]digo|senha|pin)\s*:?\s*\n?\s*(C[oó]digo|Senha|PIN)\b/iu;

  it("'Para abri-lo, utilize o código [[CREDENCIAIS]].' vira exatamente 'Para abri-lo, utilize o código 2610.'", () => {
    const r = applyCredentials("Para abri-lo, utilize o código [[CREDENCIAIS]].", LOCK, { surface: "airbnb", guestText: "cheguei" });
    expect(r.text).toBe("Para abri-lo, utilize o código 2610.");
    expect(r.delivered).toBe(true);
  });
  it("o caso real com ':' antes do marcador também flui, sem rótulo e sem quebra", () => {
    const r = applyCredentials("O cofre fica ao lado da porta. Para abri-lo, utilize o código:\n[[CREDENCIAIS]]\n\nBoa estadia!", LOCK, { surface: "airbnb", guestText: "cheguei" });
    expect(r.text).toBe("O cofre fica ao lado da porta. Para abri-lo, utilize o código 2610.\n\nBoa estadia!");
    expect(r.text).not.toMatch(REPEAT);
  });
  it("texto real gerado no caso Izabela, até o canal Airbnb: sem rótulo repetido", () => {
    const raw =
      "Olá, Izabela! No portão de pedestres, em frente ao condomínio, fica o cadeado-cofre de número 01. Para abri-lo, utilize o código:\n[[CREDENCIAIS]]\n\nDentro do cofre você encontrará a chave do Studio 103.";
    const r = resolveOutboundText(raw, ctx({ credentials: LOCK, guestText: "Chegamos, como pegamos a chave?" }));
    // "como" pede o procedimento completo ⇒ bloco; sem o "como", a credencial entra na frase
    expect(r.text).not.toMatch(REPEAT);
    const simples = resolveOutboundText(raw, ctx({ credentials: LOCK, guestText: "Chegamos" }));
    expect(simples.text).toContain("Para abri-lo, utilize o código 2610.\n\nDentro do cofre");
  });
  it("'A senha do Wi-Fi é [[CREDENCIAIS]].' vira 'A senha do Wi-Fi é praia2026.'", () => {
    expect(applyCredentials("A senha do Wi-Fi é [[CREDENCIAIS]].", CREDS, { surface: "airbnb" }).text).toBe("A senha do Wi-Fi é praia2026.");
  });
  it("destaque por canal continua no valor: WhatsApp *x*, guia **x**", () => {
    expect(applyCredentials("Use o código [[CREDENCIAIS]] no cofre.", LOCK, { surface: "whatsapp", guestText: "cheguei" }).text).toBe("Use o código *2610* no cofre.");
    expect(applyCredentials("Use o código [[CREDENCIAIS]] no cofre.", LOCK, { surface: "guide_chat", guestText: "cheguei" }).text).toBe("Use o código **2610** no cofre.");
  });
  it("várias credenciais (cofre + portão) continuam listadas com rótulo, sem repetir 'código: Código…'", () => {
    const r = applyCredentials("Para entrar, utilize o código [[CREDENCIAIS]]. Boa estadia!", CREDS, { surface: "airbnb", guestText: "cheguei" });
    expect(r.text).toBe("Para entrar, utilize os dados abaixo:\nO código da porta é 2610. O código do portão é 4455.\n\nBoa estadia!");
    expect(r.text).not.toMatch(REPEAT);
  });
  it("introdução genérica continua com a lista rotulada, mesmo com uma credencial só", () => {
    expect(applyCredentials("Seguem os dados de acesso: [[CREDENCIAIS]]", LOCK, { surface: "airbnb", guestText: "cheguei" }).text).toBe(
      "Seguem os dados de acesso:\nO código da porta é 2610.",
    );
  });
  it("com o procedimento completo (pergunta como entrar) a entrega continua em bloco", () => {
    const r = applyCredentials("Para abri-lo, utilize o código [[CREDENCIAIS]].", LOCK, { surface: "airbnb", guestText: "como abro o cofre?" });
    expect(r.text).toContain("O código da porta é 2610.");
    expect(r.text).toContain("O cofre fica à direita.");
  });
});
