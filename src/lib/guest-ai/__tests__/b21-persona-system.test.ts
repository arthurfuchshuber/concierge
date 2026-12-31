import { describe, expect, it } from "vitest";
import { SYSTEM_PROMPT_VERSION, buildSystemPrompt } from "@/lib/guest-ai/system-prompt";
import { DECISION_FORMAT_SPEC } from "@/lib/guest-ai/orchestrator/decision";
import { GUEST_SURFACES } from "@/lib/guest-ai/types";

describe("B2.1 · System Prompt — hierarquia", () => {
  const sys = buildSystemPrompt("guide_chat");

  it("inclui o formato da decisão gerado das constantes da B1 (fonte única)", () => {
    expect(sys).toContain(DECISION_FORMAT_SPEC);
  });

  it("sem roteiro: nenhuma frase entre aspas para o modelo reproduzir fora do formato JSON", () => {
    const beforeFormat = sys.slice(0, sys.indexOf("## Formato da resposta"));
    expect(beforeFormat).not.toMatch(/["“”«»]/);
    expect(beforeFormat).not.toMatch(/sinto muito|me desculpe|peço desculpas/i);
  });
});

describe("B2.1 · System Prompt — determinismo e isolamento de dados", () => {
  it("mesmo canal ⇒ mesmo texto; canais diferentes só mudam a regra de canal", () => {
    expect(buildSystemPrompt("airbnb")).toBe(buildSystemPrompt("airbnb"));
    expect(buildSystemPrompt("airbnb")).toMatch(/sem links \(exceto links oficiais de anúncio do Airbnb: o deste imóvel quando a pessoa quiser ver o anúncio ou as fotos, e o de alternativa do portfólio exatamente como veio\)/);
    expect(buildSystemPrompt("airbnb")).toMatch(/sem letras estilizadas/);
    expect(buildSystemPrompt("whatsapp")).toMatch(/\*negrito\*/);
    expect(buildSystemPrompt("whatsapp")).toMatch(/WhatsApp/);
    const strip = (s: string) => s.replace(/^Canal: .*$/m, "");
    expect(strip(buildSystemPrompt("airbnb"))).toBe(strip(buildSystemPrompt("guide_chat")));
    expect(strip(buildSystemPrompt("whatsapp"))).toBe(strip(buildSystemPrompt("guide_chat")));
  });
  it("canal inválido (inclusive chaves do protótipo) é recusado", () => {
    for (const bad of ["sms", "", "constructor", "toString", "__proto__"]) {
      expect(() => buildSystemPrompt(bad as never), bad).toThrow("surface_invalid");
    }
    for (const s of GUEST_SURFACES) expect(() => buildSystemPrompt(s)).not.toThrow();
  });
  it("versão do System Prompt registrada", () => {
    expect(SYSTEM_PROMPT_VERSION).toMatch(/^system\./);
  });
});

describe("aviso de chegada coerente com canal e dossiê (system.2026-11-11.3)", () => {
  const sys = buildSystemPrompt("airbnb");
  const arrival = sys.slice(sys.indexOf("Aviso de deslocamento"), sys.indexOf("Continue declarando guestEtas"));

  it("exemplos sem clichê de SAC", () => {
    expect(arrival).not.toMatch(/qualquer dúvida/i);
    expect(arrival).not.toMatch(/à disposição/);
  });
});
