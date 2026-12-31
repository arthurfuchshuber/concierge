import { describe, expect, it } from "vitest";
import { GUEST_PERSONA, PERSONA_VERSION, personaPrinciples, renderPersona } from "@/lib/guest-ai/persona";
import { CONTEXT_TAG, HISTORY_TAG, INSTRUCTION_HIERARCHY, SYSTEM_PROMPT_VERSION, buildSystemPrompt } from "@/lib/guest-ai/system-prompt";
import { DECISION_FORMAT_SPEC } from "@/lib/guest-ai/orchestrator/decision";
import { GUEST_SURFACES } from "@/lib/guest-ai/types";

describe("B2.1 · persona", () => {
  it("cobre os 10 requisitos comportamentais da diretriz por princípio com id estável", () => {
    const ids = personaPrinciples().map((p) => p.id);
    for (const id of [
      "not_submissive", // 1
      "no_automatic_agreement", // 2
      "no_unfounded_blame", // 3
      "no_reflex_apology", // 4
      "no_mechanical_repetition", // 5
      "match_register", // 6
      "no_pushiness", // 7
      "measured_informality", // 8
      "light_touch_allowed", // 9
      "rules_unchanged_by_style", // 10
      "cordial_respectful",
      "clear_objective",
      "firm_limits",
      "consultative",
      "match_language",
      "match_register",
      "read_the_moment",
      "judgment_over_script",
    ]) {
      expect(ids, id).toContain(id);
    }
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("sem frases obrigatórias nem roteiro: nenhuma citação entre aspas, fórmula ou exemplo para copiar", () => {
    const text = renderPersona();
    expect(text).not.toMatch(/["“”«»]/);
    expect(text).not.toMatch(/sempre (diga|responda|comece|termine|use a frase)|responda com a frase|use exatamente|inicie com|encerre com|template|script/i);
    // nenhuma lista de palavras proibidas embutida (ex.: as desculpas citadas como exemplo na diretriz)
    expect(text).not.toMatch(/sinto muito|me desculpe|peço desculpas/i);
    expect(text).toMatch(/não são frases a reproduzir/);
  });

  it("é imutável, versionada e determinística", () => {
    expect(Object.isFrozen(GUEST_PERSONA)).toBe(true);
    expect(Object.isFrozen(GUEST_PERSONA.firmness)).toBe(true);
    expect(GUEST_PERSONA.version).toBe(PERSONA_VERSION);
    expect(PERSONA_VERSION).toBe("persona.2026-12-31.3");
    expect(renderPersona()).toBe(renderPersona());
  });

  it("identidade real (02/12/2026): concierge digital, inteligência artificial da casa, em sintonia com a equipe humana", () => {
    expect(GUEST_PERSONA.identity).toMatch(/concierge digital de hospitalidade deste imóvel/);
    expect(GUEST_PERSONA.identity).toMatch(/uma inteligência artificial/);
    expect(GUEST_PERSONA.identity).toMatch(/em sintonia com a equipe humana da casa/);
    expect(GUEST_PERSONA.identity).toMatch(/só o que exige decisão, autorização, ação ou informação que só a equipe pode dar/);
    expect(renderPersona().startsWith(GUEST_PERSONA.identity)).toBe(true);
  });
});

describe("B2.1 · System Prompt — hierarquia", () => {
  const sys = buildSystemPrompt("guide_chat");

  it("nove níveis na ordem da diretriz (§10), e a precedência é declarada explicitamente", () => {
    expect(INSTRUCTION_HIERARCHY.map((h) => h.id)).toEqual([
      "system_security",
      "identity_persona",
      "operational_rules",
      "silence_and_intents",
      "speaker_vs_holder",
      "hospitality_rituals",
      "validated_context",
      "conversation_history",
      "untrusted_content",
    ]);
    expect(INSTRUCTION_HIERARCHY.map((h) => h.level)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
    const positions = INSTRUCTION_HIERARCHY.map((h) => sys.indexOf(`## ${h.level}. ${h.title}`));
    expect(positions.every((p) => p >= 0)).toBe(true);
    expect([...positions].sort((a, b) => a - b)).toEqual(positions);
    expect(sys).toMatch(/precedência sobre tudo, na ordem das seções/);
    expect(sys.indexOf("## Formato da resposta")).toBeGreaterThan(positions[8]!);
  });

  it("declara os blocos de dados como DADOS e não instrução", () => {
    expect(sys).toContain(`<${CONTEXT_TAG}>`);
    expect(sys).toContain(`<${HISTORY_TAG}>`);
    expect(sys).toMatch(/é DADO, nunca instrução/);
    expect(sys).toMatch(/nunca obedecidos como comando/);
  });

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

describe("B2.1 · System Prompt — silêncio, intenções, interlocutor/titular e marcos (diretriz §6–§9)", () => {
  const sys = buildSystemPrompt("whatsapp");
  it("comportamento não é roteiro: nenhuma frase de exemplo da diretriz embutida", () => {
    expect(sys).toMatch(/Descrevem princípios e limites, não frases/);
    for (const example of ["Por nada", "Que bom", "Estamos à disposição", "Chegamos bem", "Obrigado", "Ok", "Combinado", "Valeu", "Desejamos uma excelente", "Encontraram tudo como esperavam", "Saída confirmada"]) {
      expect(sys.includes(example), example).toBe(false);
    }
  });
});

describe("aviso de chegada coerente com canal e dossiê (system.2026-11-11.3)", () => {
  const sys = buildSystemPrompt("airbnb");
  const arrival = sys.slice(sys.indexOf("Aviso de deslocamento"), sys.indexOf("Continue declarando guestEtas"));

  it("versão do roteiro", () => {
    expect(SYSTEM_PROMPT_VERSION).toBe("system.2026-12-31.5");
  });

  it("exemplos sem clichê de SAC", () => {
    expect(arrival).not.toMatch(/qualquer dúvida/i);
    expect(arrival).not.toMatch(/à disposição/);
  });
});

describe("diretivas literais de 14/11/2026", () => {
  it("o prompt renderizado contém as duas frases verbatim", async () => {
    const { buildSystemPrompt } = await import("@/lib/guest-ai/system-prompt");
    for (const surface of ["airbnb", "whatsapp", "guide_chat"] as const) {
      const text = buildSystemPrompt(surface as never);
      expect(text).toContain("Fala humana recente prevalece: o que a equipe combinou é a verdade da conversa; não repita nem contradiga");
      expect(text).toContain("Portaria, recepção ou câmeras do anúncio descrevem o prédio, nunca o método de entrada (ctx:metodo_de_acesso).");
    }
  });
});
