/**
 * Caso Carolina (04/12/2026): "Oie! Tem indicação de onde jantar na Argentina?" depois de 20 h e meia sem mensagens
 * recebeu resposta seca, sem cumprimento. Retomada com saudação ⇒ cumprimento breve pelo primeiro nome.
 */
import { describe, expect, it } from "vitest";
import { composeTurnPrompt } from "@/lib/guest-ai/composer";
import { normalizeHistory } from "@/lib/guest-ai/history";
import { buildSystemPrompt } from "@/lib/guest-ai/system-prompt";
import { GUEST_PERSONA, personaPrinciples } from "@/lib/guest-ai/persona";
import { contactResumptionHours, greetedRecently, RESUMPTION_MIN_HOURS, stripOpeningGreeting } from "@/lib/guest-ai/ack-silence";
import { conversationContext, CONV, MSG, row, TEST_GUARD } from "./helpers/b21-fixtures";

const carolina = () =>
  normalizeHistory(
    [
      row({ sender_type: "ai", role: "assistant", content: "Para assistir à Globo, use o Globoplay.", created_at: "2026-12-04T00:09:04.000000+00:00" }),
      row({ content: "Deu certo! Obrigada", created_at: "2026-12-04T00:31:05.000000+00:00" }),
      row({ sender_type: "ai", role: "assistant", content: "Que bom!", created_at: "2026-12-04T00:31:40.000000+00:00" }),
      row({ id: MSG, content: "Oie! Tem indicação de onde jantar na Argentina?", created_at: "2026-12-04T21:03:41.000000+00:00" }),
    ],
    { conversationId: CONV, currentMessageId: MSG },
  );

describe("retomada de contato", () => {
  it("horas sem mensagens antes do bloco atual (20 h no caso Carolina)", () => {
    const h = carolina();
    if (h.status !== "available") throw new Error("history");
    expect(contactResumptionHours(h.entries)).toBe(20);
    expect(RESUMPTION_MIN_HOURS).toBe(3);
  });
  it("conversa ativa (minutos) ou primeira mensagem ⇒ null", () => {
    const ativa = normalizeHistory(
      [
        row({ sender_type: "ai", role: "assistant", content: "Oi!", created_at: "2026-12-04T21:00:00.000000+00:00" }),
        row({ id: MSG, content: "Oi de novo", created_at: "2026-12-04T21:20:00.000000+00:00" }),
      ],
      { conversationId: CONV, currentMessageId: MSG },
    );
    if (ativa.status !== "available") throw new Error("history");
    expect(contactResumptionHours(ativa.entries)).toBeNull();
    const primeira = normalizeHistory([row({ id: MSG, content: "Oi", created_at: "2026-12-04T21:20:00.000000+00:00" })], { conversationId: CONV, currentMessageId: MSG });
    if (primeira.status !== "available") throw new Error("history");
    expect(contactResumptionHours(primeira.entries)).toBeNull();
  });
  it("a poda de cumprimento repetido (30 min) não age na retomada: 'Oi, Carolina!' fica", () => {
    const h = carolina();
    if (h.status !== "available") throw new Error("history");
    expect(greetedRecently(h.entries)).toBe(false);
    // a poda só existiria com greetedRecently; aqui ela nem é chamada, e o texto segue íntegro
    const reply = "Oi, Carolina! Em Puerto Iguazú, três boas opções para jantar ficam no centro.";
    expect(greetedRecently(h.entries) ? stripOpeningGreeting(reply) : reply).toBe(reply);
  });
  it("o compositor entrega ctx:retomada_de_contato ao modelo; conversa ativa não", () => {
    const context = conversationContext({ phase: "in_stay", audiences: ["G"] });
    const r = composeTurnPrompt({ context, history: carolina() }, { guard: TEST_GUARD });
    if (r.kind !== "prompt") throw new Error(r.kind);
    expect(r.prompt.messages[0]!.content as string).toContain('"id":"ctx:retomada_de_contato","valor":{"horas_sem_mensagens":20}');
  });
});

describe("regra de cumprimento e política de idioma", () => {
  const s = buildSystemPrompt("airbnb");
  it("prompt: cumprimento pelo primeiro nome ao cumprimentar ou retomar; sem saudação a cada turno nem clichê", () => {
    expect(s).toMatch(/quando o hóspede abre com saudação \(oi, oie, olá, bom dia, boa tarde, boa noite\) ou há ctx:retomada_de_contato, comece com um cumprimento breve e caloroso pelo primeiro nome/);
    expect(s).toMatch(/Em conversa ativa, sem saudação nova a cada turno/);
    expect(s).toMatch(/nada de perguntar em que pode ajudar ou como a pessoa vai, nem de se pôr à disposição/);
  });
  it("persona: greet_on_resumption e sem saudação repetida só em conversa ativa", () => {
    const all = personaPrinciples(GUEST_PERSONA).map((p) => `${p.id}: ${p.guidance}`).join("\n");
    expect(all).toMatch(/greet_on_resumption: .*primeiro nome/);
    expect(all).toMatch(/não repete saudação em conversa ativa/);
  });
  it("Airbnb e Guia: sempre português, sem traduzir; só o WhatsApp espelha o idioma", () => {
    expect(buildSystemPrompt("airbnb")).toMatch(/mesmo que o hóspede escreva em outra língua ou que idioma_do_hospede seja outro: o Airbnb tem o botão de tradução .* nunca traduza nem misture idiomas/);
    expect(buildSystemPrompt("guide_chat")).toMatch(/mesmo que o hóspede escreva em outra língua: o guia tem tradução própria .* nunca traduza nem misture idiomas/);
    expect(buildSystemPrompt("whatsapp")).toMatch(/Só aqui o idioma espelha o do hóspede/);
    expect(buildSystemPrompt("airbnb")).not.toMatch(/Só aqui o idioma espelha/);
  });
});
