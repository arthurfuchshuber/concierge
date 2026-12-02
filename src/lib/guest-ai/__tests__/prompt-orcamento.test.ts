import { describe, expect, it } from "vitest";
import { buildSystemPrompt } from "../system-prompt";

/**
 * AUDITORIA do system prompt (revista em 02/12/2026 por diretiva do titular).
 *
 * O objetivo da reestruturação NUNCA foi caber num número: é tirar o engessamento (casos "se disser X responda Y",
 * roteiros, listas de proibições, armadilhas de encaminhamento, regras que o código já garante) e dar à IA
 * princípios de raciocínio, investigação e uso das ferramentas. Se isso pedir 50, 70 ou 100 mil caracteres, tudo
 * bem: princípio novo NÃO exige apagar outro trecho.
 *
 * O que este teste vigia:
 *  - REPETIÇÃO: a mesma frase (50+ caracteres) duas vezes no roteiro é sinal de regra acumulada; funda no
 *    parágrafo do assunto. É a checagem que importa.
 *  - PARÁGRAFO: até 1.400 caracteres; passou disso, provavelmente são dois assuntos.
 *  - TOTAL: 100 mil caracteres é só um alarme de algo fora do normal (cópia acidental de bloco, dado colado no
 *    roteiro), não uma meta nem um limite de conteúdo. O teto de 30 mil (01/12/2026) foi removido.
 */
const ALARM_TOTAL_CHARS = 100_000;
const MAX_PARAGRAPH_CHARS = 1_400;
const MIN_REPEATED_SENTENCE = 50;

/** Frases repetidas (normalizadas), com a contagem. Pura. */
export function repeatedSentences(prompt: string): Array<[string, number]> {
  const counts = new Map<string, number>();
  for (const raw of prompt.split(/(?<=[.!?:;])\s+|\n/)) {
    const s = raw.trim().toLowerCase().replace(/\s+/g, " ");
    if (s.length >= MIN_REPEATED_SENTENCE) counts.set(s, (counts.get(s) ?? 0) + 1);
  }
  return [...counts].filter(([, n]) => n > 1);
}

describe("auditoria do system prompt", () => {
  for (const surface of ["airbnb", "whatsapp", "guide_chat"] as const) {
    it(`${surface}: sem frase repetida, parágrafos de um assunto só, sem tamanho fora do normal`, () => {
      const prompt = buildSystemPrompt(surface as never);
      expect(repeatedSentences(prompt), "frase repetida: funda no parágrafo do mesmo assunto").toEqual([]);
      const longest = Math.max(...prompt.split("\n").map((l) => l.length));
      expect(longest, "parágrafo longo demais: divida só se for outro assunto").toBeLessThanOrEqual(MAX_PARAGRAPH_CHARS);
      expect(prompt.length, "tamanho fora do normal: procure bloco copiado ou dado colado no roteiro").toBeLessThanOrEqual(ALARM_TOTAL_CHARS);
    });
  }
  it("a checagem de repetição pega frase duplicada e ignora as curtas", () => {
    const frase = "Esta é uma frase longa o bastante para contar como regra repetida no roteiro.";
    expect(repeatedSentences(`${frase}\nOutra coisa.\n${frase}`)).toEqual([[frase.toLowerCase(), 2]]);
    expect(repeatedSentences("Curta.\nCurta.")).toEqual([]);
  });
});
