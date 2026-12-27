/**
 * Oráculo da M7.5.4 (GUEST-ACK-NONANSWER-01): pendência nossa com validade. Caso L.: pergunta nossa às 19:04,
 * "Oiii" às 20:24; a IA repetiu cumprimento, nome e pergunta.
 */
import { describe, expect, it } from "vitest";
import type { HistoryEntry } from "@/lib/guest-ai/history";
import { shouldSilenceBareAck, stripOpeningGreeting } from "@/lib/guest-ai/ack-silence";
import { PENDING_VALIDITY_MS, greetingDuringPending, pendingInteraction } from "@/lib/guest-ai/pending-interaction";

const BASE = Date.parse("2026-12-10T22:04:00Z"); // 19:04 em São Paulo
const iso = (min: number) => new Date(BASE + min * 60_000).toISOString();
let n = 0;
const e = (speaker: HistoryEntry["speaker"], text: string, min: number, media = false): HistoryEntry =>
  ({
    ref: `hist:${speaker}:h${++n}`,
    messageId: `m${n}`,
    speaker,
    channel: "airbnb",
    at: iso(min),
    text,
    media: media ? { kind: "image", durationMs: null, derivedText: { status: "missing" } } : null,
    delivery: "delivered",
    current: false,
  }) as unknown as HistoryEntry;

const Q = "Oi, Lara! Para organizarmos a limpeza: qual o horário previsto de chegada de vocês?";
const base = (q = Q) => [e("guest", "Oi! Reservei para sexta.", -60), e("legacy_ai", q, 0)];

describe("M7.5.4 · cumprimento solto durante pendência nossa", () => {
  it.each([5, 30])("%i min depois: anti-eco cala (silêncio); não é retomada", (min) => {
    const h = [...base(), e("guest", "Oiii", min)];
    expect(shouldSilenceBareAck(h)).toBe(true);
    expect(greetingDuringPending(h)).toBeNull();
  });

  it("CASO L. (80 min): pendência válida ⇒ retomada sem cumprimento, nome nem pergunta repetida", () => {
    const h = [...base(), e("guest", "Oiii", 80)];
    expect(shouldSilenceBareAck(h)).toBe(false);
    const p = greetingDuringPending(h);
    expect(p).toMatchObject({ question: "Para organizarmos a limpeza: qual o horário previsto de chegada de vocês?" });
    expect(Math.round(p!.ageMs / 60_000)).toBe(80);
  });

  it("borda da validade: 12 h exatas vale; 12 h + 1 min expirou (conversa normal)", () => {
    expect(greetingDuringPending([...base(), e("guest", "Bom dia!", PENDING_VALIDITY_MS / 60_000)])).not.toBeNull();
    expect(greetingDuringPending([...base(), e("guest", "Bom dia!", PENDING_VALIDITY_MS / 60_000 + 1)])).toBeNull();
  });

  it("validade por pergunta: a de 13 h atrás fica de fora, a de 1 h vai à IA", () => {
    const h = [
      e("guest", "Oi", -60),
      e("team", "Vão precisar de berço?", 0),
      e("legacy_ai", "Qual o horário de chegada?", 12 * 60),
      e("guest", "Boa tarde", 13 * 60),
    ];
    expect(greetingDuringPending(h)).toMatchObject({ question: "Qual o horário de chegada?", ageMs: 60 * 60_000 });
  });

  it("já respondida: a resposta do hóspede encerra; depois um 'oi' não reabre", () => {
    const h = [...base(), e("guest", "Umas 15h", 10), e("legacy_ai", "Perfeito, anotado!", 11), e("guest", "Oi", 90)];
    expect(greetingDuringPending(h)).toBeNull();
  });

  it("nova solicitação no turno: segue para o modelo como sempre (sem retomada forçada)", () => {
    expect(greetingDuringPending([...base(), e("guest", "Oi! Tem garagem?", 80)])).toBeNull();
    expect(greetingDuringPending([...base(), e("guest", "Oi", 79), e("guest", "Preciso de toalha extra", 80)])).toBeNull();
  });

  it("'ok'/'sim' junto do cumprimento pode ser a resposta: não é retomada", () => {
    expect(greetingDuringPending([...base("Podemos fazer a limpeza amanhã às 10h?"), e("guest", "Oi", 79), e("guest", "ok", 80)])).toBeNull();
  });

  it("duas perguntas no bloco: a IA recebe as duas; a idade é a da última", () => {
    const h = [
      e("guest", "Oi", -60),
      e("legacy_ai", "Qual o horário de chegada?", 0),
      e("legacy_ai", "Vão precisar de berço?", 2),
      e("guest", "Boa tarde", 90),
    ];
    expect(greetingDuringPending(h)?.question).toBe(
      "Qual o horário de chegada? Vão precisar de berço?",
    );
    expect(pendingInteraction(h)?.messageId).toBe(h[2]!.messageId);
  });

  it("M7.5.78: pergunta da equipe é da equipe, sozinha ou ao lado da nossa; a nossa continua valendo", () => {
    const team = [e("guest", "Oi", -60), e("team", "Ficou algum volume com vocês?", 0)];
    expect(greetingDuringPending([...team, e("guest", "Boa noite", 450)])).toBeNull();
    expect(pendingInteraction([...team, e("guest", "Boa noite", 450)])).toBeNull();
    const both = [...base("Qual o horário de chegada?"), e("team", "Ficou algum volume com vocês?", 5), e("guest", "Oi", 90)];
    expect(greetingDuringPending(both)).toMatchObject({ question: "Qual o horário de chegada?", messageId: both[1]!.messageId });
  });

  it("se a pergunta era só cortesia, quem julga é a IA: ela chega inteira, em qualquer redação (M7.5.64)", () => {
    for (const q of ["Tudo bem por aí?", "Posso ajudar em algo mais?", "How was the trip?", "Dormiram bem?"]) {
      expect(pendingInteraction([...base(q), e("guest", "Oi", 80)])?.question).toBe(q);
    }
  });
  it("uma cortesia depois da pergunta de verdade não a esconde", () => {
    const h = [...base("Qual o horário de chegada?"), e("legacy_ai", "Posso ajudar em algo mais?", 1), e("guest", "Oi", 80)];
    expect(greetingDuringPending(h)?.question).toBe("Qual o horário de chegada? Posso ajudar em algo mais?");
  });

  it("sem pergunta nossa: nada a retomar", () => {
    expect(pendingInteraction([...base("Seja bem-vinda! O check-in é às 15h."), e("guest", "Oi", 80)])).toBeNull();
  });

  it("horário inválido ou fora de ordem ⇒ sem pendência (fail-closed)", () => {
    const bad = [...base(), e("guest", "Oi", 80)];
    (bad[1] as { at: string }).at = "";
    expect(pendingInteraction(bad)).toBeNull();
    expect(pendingInteraction([e("legacy_ai", Q, 100), e("guest", "Oi", 80)])).toBeNull();
  });

  it("sequência fora de ordem entre a pergunta e o turno invalida a pendência (sistema fica de fora)", () => {
    // pergunta às 10h, outra fala nossa às 9h, hóspede às 11h: inversão no meio
    expect(pendingInteraction([e("guest", "Oi", -120), e("legacy_ai", Q, 60), e("team", "Estou por aqui.", 0), e("guest", "Oi", 120)])).toBeNull();
    // hóspede com duas mensagens fora de ordem no turno
    expect(pendingInteraction([...base(), e("guest", "Oi", 90), e("guest", "Oiii", 80)])).toBeNull();
    // horário ausente numa mensagem do hóspede no meio do turno
    const h = [...base(), e("guest", "Oi", 79), e("guest", "Oiii", 80)];
    (h[2] as { at: string }).at = "x";
    expect(pendingInteraction(h)).toBeNull();
    // mensagem de sistema com horário fora de ordem não conta
    expect(pendingInteraction([...base(), e("system", "Reserva alterada", -500), e("guest", "Oi", 80)])).not.toBeNull();
  });

  it("foto ou áudio junto do cumprimento nunca é retomada automática", () => {
    expect(greetingDuringPending([...base(), e("guest", "Oi", 80, true)])).toBeNull();
  });

  it("mensagem de sistema entre a pergunta e o turno não apaga a pendência", () => {
    expect(greetingDuringPending([...base(), e("system", "Reserva alterada", 40), e("guest", "Oi", 80)])).not.toBeNull();
  });

  it("projeção: o cumprimento de abertura (com o nome) sai da resposta", () => {
    expect(stripOpeningGreeting("Oi, Lara! Só falta o horário de chegada para organizarmos a limpeza.")).toBe(
      "Só falta o horário de chegada para organizarmos a limpeza.",
    );
  });
});

describe("M7.5.4 · compositor e roteiro", async () => {
  const { composeTurnPrompt } = await import("@/lib/guest-ai/composer");
  const { normalizeHistory } = await import("@/lib/guest-ai/history");
  const { buildSystemPrompt } = await import("@/lib/guest-ai/system-prompt");
  const { conversationContext, CONV, MSG, row, TEST_GUARD } = await import("./helpers/b21-fixtures");
  const hist = (gapMin: number) =>
    normalizeHistory(
      [
        row({ content: "Oi! Reservei para sexta.", created_at: iso(-60) }),
        row({ sender_type: "ai", role: "assistant", content: Q, created_at: iso(0) }),
        row({ id: MSG, content: "Oiii", created_at: iso(gapMin) }),
      ],
      { conversationId: CONV, currentMessageId: MSG },
    );
  const prompt = (gapMin: number) => {
    const r = composeTurnPrompt({ context: conversationContext({ phase: "pre_stay", audiences: ["G"] }), history: hist(gapMin) }, { guard: TEST_GUARD });
    if (r.kind !== "prompt") throw new Error(r.kind);
    return r.prompt.messages[0]!.content as string;
  };

  it("caso L. (80 min): o modelo recebe ctx:pendencia_aberta com a pergunta e a idade", () => {
    const c = prompt(80);
    expect(c).toContain('"id":"ctx:pendencia_aberta"');
    expect(c).toContain('"perguntada_ha_minutos":80');
    expect(c).toContain("qual o horário previsto de chegada de vocês?");
    expect(c).toContain('"se_era_so_cortesia_ou_ja_foi_respondida"');
  });

  it("a equipe já respondeu a própria pergunta: quem vê isso é a IA, avisada de que não há o que retomar", () => {
    const history = normalizeHistory(
      [
        row({ content: "Oi", created_at: iso(-60) }),
        row({ sender_type: "ai", role: "assistant", content: "Vão precisar de berço?", created_at: iso(0) }),
        row({ sender_type: "human", role: "assistant", content: "O berço já está montado no quarto.", created_at: iso(5) }),
        row({ id: MSG, content: "Boa tarde", created_at: iso(90) }),
      ],
      { conversationId: CONV, currentMessageId: MSG },
    );
    const r = composeTurnPrompt({ context: conversationContext({ phase: "pre_stay", audiences: ["G"] }), history }, { guard: TEST_GUARD });
    if (r.kind !== "prompt") throw new Error(r.kind);
    const c = r.prompt.messages.map((m) => m.content).join("\n");
    expect(c).toContain("Vão precisar de berço?");
    expect(c).toContain("O berço já está montado no quarto.");
    expect(c).toContain('"se_era_so_cortesia_ou_ja_foi_respondida"');
  });

  it("pendência válida prevalece sobre a retomada de contato (4 h): sem ctx:retomada_de_contato", () => {
    const c = prompt(240);
    expect(c).toContain('"id":"ctx:pendencia_aberta"');
    expect(c).not.toContain("ctx:retomada_de_contato");
  });

  it("M7.5.78: pergunta da equipe sem resposta no chat nunca chega à IA como pendência a retomar", () => {
    const facts = (...guest: string[]) => {
      const history = normalizeHistory(
        [
          row({ content: "Muito obrigada", created_at: iso(-60) }),
          row({ sender_type: "human", role: "assistant", content: "Ficou algum volume nosso com vocês?", created_at: iso(0) }),
          ...guest.map((content, i) => row({ content, created_at: iso(450 + i), ...(i === guest.length - 1 ? { id: MSG } : {}) })),
        ],
        { conversationId: CONV, currentMessageId: MSG },
      );
      const r = composeTurnPrompt({ context: conversationContext({ phase: "in_stay", audiences: ["G"] }), history }, { guard: TEST_GUARD });
      if (r.kind !== "prompt") throw new Error(r.kind);
      return r.prompt.messages.map((m) => m.content).join("\n");
    };
    for (const c of [facts("Boa noite, sobre o volume: ficou aqui sim"), facts("Boa noite"), facts("Boa noite", "O chuveiro não esquenta", "O que a gente faz?")]) {
      expect(c).not.toContain("ctx:pendencia_aberta");
      expect(c).toContain("ctx:retomada_de_contato");
      // a conversa inteira segue à vista: se a pessoa voltar ao assunto, a IA tem com o que responder
      expect(c).toContain("Ficou algum volume nosso com vocês?");
    }
  });

  it("pendência expirada (13 h): volta a retomada normal, sem ctx:pendencia_aberta", () => {
    const c = prompt(13 * 60);
    expect(c).not.toContain("ctx:pendencia_aberta");
    expect(c).toContain("ctx:retomada_de_contato");
  });

  it("roteiro: exceção do cumprimento com ctx:pendencia_aberta", () => {
    expect(buildSystemPrompt("airbnb")).toMatch(
      /Exceção: com ctx:pendencia_aberta \(ele só cumprimentou depois de uma pergunta sua ainda sem resposta\), sem novo cumprimento e sem o nome; retome o assunto numa frase curta, sem repetir a pergunta inteira\./,
    );
  });
});
