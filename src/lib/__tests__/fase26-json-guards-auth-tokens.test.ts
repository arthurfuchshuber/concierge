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
    const card = src.slice(src.indexOf("lg:ml-auto bg-card"));
    expect(card.length).toBeGreaterThan(100);
    expect(card).not.toMatch(/\b(bg-white|text-black|border-black|bg-black)(\/\d+)?\b/);
    expect(src).not.toMatch(/<Label[^>]*className="text-black"/);
    expect(card).toContain("hover:bg-accent hover:text-accent-foreground");
  });
  it("cartões informativos da coluna esquerda usam bg-card/text-card-foreground/border-border", () => {
    const src = read("routes/auth.tsx");
    expect(src).toContain("rounded-2xl bg-card text-card-foreground p-4 border border-border shadow-sm");
    // Fase 27: o balão do mini-mockup fica branco fixo (mensagem de hóspede sobre o degradê roxo, nos dois temas).
    expect(src).toContain("bg-white text-zinc-900 border-0 text-[13px]");
  });
});
