import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { parseJsonObject } from "@/lib/safe-json";

const read = (p: string) => readFileSync(resolve(__dirname, "../..", p), "utf8");

describe("parseJsonObject (Fase 26: payload malformado não derruba função de servidor)", () => {
  it("devolve o objeto quando o JSON é válido", () => {
    expect(parseJsonObject('{"greeting":"Oi"}')).toEqual({ greeting: "Oi" });
  });
  it.each(["", "   ", "{", "Claro! Aqui está", "null", "[]", '"texto"', "42", undefined, null])(
    "devolve null para %j",
    (raw) => {
      expect(parseJsonObject(raw as string | null | undefined)).toBeNull();
    },
  );
});

describe("JSON.parse protegido nas funções de servidor", () => {
  it.each(["lib/daily-tip.functions.ts", "lib/city-news.functions.ts", "lib/maps.functions.ts"])(
    "%s não chama JSON.parse direto na resposta do modelo",
    (f) => {
      const src = read(f);
      expect(src).toContain("parseJsonObject(");
      expect(src).not.toMatch(/JSON\.parse\((raw\) as|cleaned|j\.choices)/);
    },
  );
  it("dica do dia mantém os textos padrão no fallback", () => {
    const src = read("lib/daily-tip.functions.ts");
    for (const t of ['"Olá!"', '"Um bom dia por aí"']) expect(src).toContain(t);
  });
});

describe("card de autenticação com tokens semânticos", () => {
  it("o card e seus controles não usam branco/preto fixos", () => {
    const src = read("routes/auth.tsx");
    // Jornada (13/12/2026): card centralizado do login/cadastro (1.x do board).
    const card = src.slice(src.indexOf("max-w-[448px] rounded-[32px] bg-card"));
    expect(card.length).toBeGreaterThan(100);
    expect(card).not.toMatch(/\b(bg-white|text-black|border-black|bg-black)(\/\d+)?\b/);
    expect(src).not.toMatch(/<Label[^>]*className="text-black"/);
    expect(card).toContain("hover:bg-accent/10");
  });
  it("no computador o card tem 520 px para título e aviso de termos caberem em uma linha (14/12/2026)", () => {
    const src = read("routes/auth.tsx");
    // Sora 700 21 px "Hospedagem no Piloto Automático" + ícone ≈ 410 px; aviso Manrope 11 px ≈ 410 px.
    // 520 − 2×40 (lg:p-10) = 440 px de conteúdo. Celular segue com max-w-[448px].
    expect(src).toContain("max-w-[448px] rounded-[32px] bg-card");
    expect(src).toContain("lg:max-w-[520px] lg:p-10");
    expect(src).toContain("lg:grid-cols-[minmax(0,1fr)_minmax(0,520px)]");
  });
  it("cartões informativos da coluna esquerda usam bg-card/text-card-foreground/border-border", () => {
    const src = read("routes/auth.tsx");
    expect(src).toContain("rounded-3xl bg-card p-4 text-card-foreground");
    // Fase 27: o balão do mini-mockup fica branco fixo (mensagem de hóspede sobre o degradê roxo, nos dois temas).
    expect(src).toContain("bg-white px-3 py-2 text-[13px] text-zinc-900");
  });
});
