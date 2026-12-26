import { describe, expect, it } from "vitest";
import { buildSystemPrompt, SYSTEM_PROMPT_VERSION } from "@/lib/guest-ai/system-prompt";
import { readFileSync } from "node:fs";
import { execSync } from "node:child_process";

// M7.1-N · oráculo de TEXTO do prompt (sem custo de IA). N01–N20 e regressão N35–N42 do parecer do GPT.
const prompt = buildSystemPrompt("airbnb", undefined, {});
const rule = prompt.slice(prompt.indexOf("Uso do primeiro nome (M7.1-N)"));
const ruleText = rule.slice(0, rule.indexOf("\n"));
const greet = prompt.slice(prompt.indexOf("Cumprimento:"), prompt.indexOf("Uso do primeiro nome"));

describe("M7.1-N · regra do primeiro nome no prompt", () => {
  it("N01 limite explícito fora do cumprimento; N06/N07/N08 janela de três e nunca consecutivas", () => {
    expect(ruleText).toContain("fora do cumprimento de abertura ou de retomada");
    expect(ruleText).toContain("janela de três respostas");
    expect(ruleText).toContain("no máximo uma o cita");
    expect(ruleText).toContain("nunca em duas respostas consecutivas");
  });
  it("N02/N03/N10/N18/N19 regra de cumprimento, retomada e pendência aberta preservadas e sem obrigar o nome frequente", () => {
    expect(greet).toContain("comece com um cumprimento breve e caloroso pelo primeiro nome");
    expect(greet).toContain("ctx:retomada_de_contato");
    expect(greet).toContain("ctx:pendencia_aberta");
    expect(greet).toContain("sem novo cumprimento e sem o nome");
    expect(greet).toContain("Em conversa ativa, sem saudação nova a cada turno");
    expect(ruleText).not.toMatch(/sempre (use|cite|chame)[^.]*nome/i);
  });
  it("N09/N42 a contagem é por conversa", () => {
    expect(ruleText).toContain("a contagem é por conversa");
  });
  it("N11/N12/N40/N41 exceções legítimas: desambiguar e falha grave real", () => {
    expect(ruleText).toContain("desambiguar entre pessoas");
    expect(ruleText).toContain("acolher falha grave real");
  });
  it("N13/N14 nunca para amaciar recusa nem dar calor a frase pronta", () => {
    expect(ruleText).toContain("Nunca use o nome para amaciar recusa ou negativa");
    expect(ruleText).toContain("frase pronta");
  });
  it("N15/N38 resposta curta sem nome e informação necessária nunca omitida por causa dele", () => {
    expect(ruleText).toContain("Resposta curta não precisa de nome");
    expect(ruleText).toContain("nunca justifica omitir informação necessária");
  });
  it("N20 versão incrementada e identificável", () => {
    expect(SYSTEM_PROMPT_VERSION).toBe("system.2026-12-26.10");
  });
  it("a regra aparece uma vez só e em todos os canais", () => {
    expect(prompt.split("Uso do primeiro nome (M7.1-N)").length).toBe(2);
    for (const ch of ["airbnb", "whatsapp", "guide_chat"] as const) {
      expect(buildSystemPrompt(ch as never, undefined, {})).toContain("Uso do primeiro nome (M7.1-N)");
    }
  });
  it("N35 não acrescenta frases de SAC; N36 recusas intactas; N39 sem saudação artificial", () => {
    expect(ruleText).not.toMatch(/à disposição|conte comigo|fico no aguardo|qualquer dúvida|estou aqui/i);
    expect(prompt).toContain("Em conversa ativa, sem saudação nova a cada turno");
    expect(prompt).toContain("Cumprimentar não é clichê de atendimento");
  });
  it("N37 a regra não vive no código da Operational AI", () => {
    for (const f of ["src/lib/assistant", "src/lib/ai-core"]) {
      const out = execSync(`grep -rl "Uso do primeiro nome (M7.1-N)" ${f} || true`, { encoding: "utf8" });
      expect(out.trim()).toBe("");
    }
  });
  it("o texto do prompt acima só existe no arquivo de prompt da Guest AI", () => {
    const src = readFileSync("src/lib/guest-ai/system-prompt.ts", "utf8");
    expect(src.split("Uso do primeiro nome (M7.1-N)").length).toBe(2);
  });
});
