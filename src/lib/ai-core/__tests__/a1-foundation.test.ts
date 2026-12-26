/** M7.2 · 7.2.10-A1: fundação comum (catálogo, níveis, provedores) sem mudança de comportamento. */
import { describe, expect, it } from "vitest";
import {
  AUTHORIZED_TEXT_MODELS,
  CONVENTIONAL_FALLBACK_MODELS,
  EMBEDDING_MODEL,
  GUEST_AI_FALLBACK_MODELS,
  MODEL_RESERVA,
  MODEL_SPECS,
  MODEL_TITULAR,
  NATIVE_EFFORTS,
  catalogSpec,
} from "@/lib/ai-core/catalog";
import { levelFromLegacyEffort, providerEffort, traceLevel } from "@/lib/ai-core/levels";
import * as conventional from "@/lib/llm/models";
import * as guest from "@/lib/guest-ai/llm/models";
import { GUEST_AI_DEFAULT_MODEL, GUEST_AI_RESERVE_MODEL } from "@/lib/guest-ai/orchestrator/contracts";
import * as coreProvider from "@/lib/ai-core/providers/lovable-gateway.server";
import * as oldProvider from "@/lib/guest-ai/llm/providers/lovable-gateway.server";
import * as coreErrors from "@/lib/ai-core/errors";
import * as oldErrors from "@/lib/guest-ai/llm/errors";
import * as coreContracts from "@/lib/ai-core/contracts";
import * as oldContracts from "@/lib/guest-ai/llm/contracts";

describe("catálogo único: os dois registros saem dele, com os mesmos valores de antes", () => {
  it("titular, reserva e embeddings", () => {
    expect(MODEL_TITULAR).toBe("openai/gpt-6-astra");
    expect(MODEL_RESERVA).toBe("google/gemini-3.8-flash");
    expect(EMBEDDING_MODEL).toBe("google/gemini-embedding-2");
    expect([...AUTHORIZED_TEXT_MODELS]).toEqual(["openai/gpt-6-astra", "google/gemini-3.8-flash", "google/gemini-helium"]);
    expect([...conventional.AUTHORIZED_TEXT_MODELS]).toEqual([...AUTHORIZED_TEXT_MODELS]);
    expect(conventional.AUTHORIZED_EMBEDDING_MODEL).toBe(EMBEDDING_MODEL);
    expect(GUEST_AI_DEFAULT_MODEL).toBe(MODEL_TITULAR);
    expect(GUEST_AI_RESERVE_MODEL).toBe(MODEL_RESERVA);
  });

  it("a Guest AI enxerga exatamente as especificações do catálogo (mesmo objeto)", () => {
    for (const s of MODEL_SPECS) expect(guest.modelSpec(s.id)).toBe(s);
    expect(guest.GUEST_AI_MODELS.size).toBe(MODEL_SPECS.length);
    expect(guest.modelSpec("x/y")).toBeNull();
  });

  it("especificações preservadas (valores dos registros anteriores)", () => {
    expect(catalogSpec(MODEL_RESERVA)).toMatchObject({
      vendor: "google",
      wire: "chat",
      reasoningEfforts: ["low", "medium", "high"],
      supportsTemperature: true,
      supportsImages: true,
      supportsTools: true,
      maxOutputTokens: 8_192,
      contextWindowTokens: 128_000,
    });
    expect(catalogSpec(MODEL_TITULAR)).toMatchObject({
      vendor: "openai",
      wire: "responses",
      supportsTemperature: false,
      supportsTools: true,
    });
  });

  it("reservas das duas IAs continuam diferentes, como antes", () => {
    expect(conventional.fallbackModel(MODEL_TITULAR)).toBe(MODEL_RESERVA);
    expect(conventional.fallbackModel(MODEL_RESERVA)).toBe(MODEL_TITULAR);
    expect(guest.guestFallbackModel(MODEL_TITULAR)).toBe(MODEL_RESERVA);
    expect(guest.guestFallbackModel(MODEL_RESERVA)).toBeNull();
    expect(conventional.FALLBACK_MODELS).toEqual(CONVENTIONAL_FALLBACK_MODELS);
    expect(guest.GUEST_AI_FALLBACK_MODELS).toBe(GUEST_AI_FALLBACK_MODELS);
    expect(conventional.isResponsesModel(MODEL_TITULAR)).toBe(true);
    expect(conventional.isResponsesModel(MODEL_RESERVA)).toBe(false);
  });
});

describe("níveis abstratos L0–L4 (tradução proposta pelo GPT, registrada por chamada)", () => {
  it("tabela inicial por fornecedor", () => {
    expect((["L0", "L1", "L2", "L3", "L4"] as const).map((l) => providerEffort("google", l))).toEqual([
      "low",
      "low",
      "medium",
      "high",
      "high",
    ]);
    expect((["L0", "L1", "L2", "L3", "L4"] as const).map((l) => providerEffort("openai", l))).toEqual([
      "low",
      "medium",
      "medium",
      "high",
      "max",
    ]);
  });
  it("auto não é L0: nenhum esforço é enviado", () => {
    expect(providerEffort("google", "auto")).toBe("auto");
    expect(traceLevel("openai", "L4")).toEqual({ requested: "L4", sent: "max", vendor: "openai" });
  });
  it("todo esforço traduzido é aceito pelo fornecedor", () => {
    for (const v of ["google", "openai"] as const)
      for (const l of ["L0", "L1", "L2", "L3", "L4"] as const)
        expect(NATIVE_EFFORTS[v]).toContain(providerEffort(v, l));
  });
  it("leitura do esforço legado do Assistente", () => {
    expect(["low", "medium", "high", "xhigh", "max"].map((e) => levelFromLegacyEffort(e as never))).toEqual([
      "L0",
      "L2",
      "L3",
      "L4",
      "L4",
    ]);
  });
});

describe("provedores, contratos e erros movidos: os caminhos antigos entregam o mesmo código", () => {
  it("reexportações idênticas", () => {
    for (const [a, b] of [
      [coreProvider, oldProvider],
      [coreErrors, oldErrors],
      [coreContracts, oldContracts],
    ] as const) {
      expect(Object.keys(b).sort()).toEqual(Object.keys(a).sort());
      for (const k of Object.keys(a)) expect((b as Record<string, unknown>)[k]).toBe((a as Record<string, unknown>)[k]);
    }
  });
});

import { readFileSync, readdirSync, statSync } from "node:fs";
import ts from "typescript";
import path from "node:path";

describe("fronteira da fundação comum", () => {
  const ROOT = path.resolve(__dirname, "..");
  const walk = (d: string): string[] =>
    readdirSync(d).flatMap((n) => {
      const full = path.join(d, n);
      if (statSync(full).isDirectory()) return n === "__tests__" ? [] : walk(full);
      return /\.ts$/.test(n) ? [full] : [];
    });
  const files = walk(ROOT);
  const rel = (f: string) => path.relative(ROOT, f).split(path.sep).join("/");

  it("não importa nenhuma das duas IAs, nem banco, contexto ou credenciais", () => {
    for (const f of files)
      expect(readFileSync(f, "utf8"), rel(f)).not.toMatch(
        /@\/lib\/llm\/|@\/lib\/guest-ai|@\/lib\/assistant|supabase|credentials|CredentialGrant/,
      );
  });
  it("rede só no transporte do Lovable", () => {
    expect(files.filter((f) => /\bfetch\(|ai\.gateway/.test(readFileSync(f, "utf8"))).map(rel)).toEqual([
      "providers/lovable-gateway.server.ts",
    ]);
  });
});

describe("fonte única dos identificadores (parecer GPT, PR #433)", () => {
  const SRC = path.resolve(__dirname, "../../..");
  const walkAll = (d: string): string[] =>
    readdirSync(d).flatMap((n) => {
      const full = path.join(d, n);
      if (statSync(full).isDirectory()) return n === "__tests__" || n === "generated" ? [] : walkAll(full);
      return /\.(ts|tsx)$/.test(n) && !/\.test\.tsx?$/.test(n) ? [full] : [];
    });
  // Rodada 4 do parecer: varredura LÉXICA pelo scanner do próprio TypeScript. Só conta o VALOR de literais de
  // texto (aspas duplas, simples, crase e partes de template); comentário nunca é literal, e "//" ou "/*" dentro
  // de uma string não escondem o que vem depois na linha.
  const MODEL_IDS = new Set(["openai/gpt-6-astra", "google/gemini-3.8-flash", "google/gemini-embedding-2"]);
  // Varredura pela árvore sintática do TypeScript: strings, templates e comentários
  // são reconhecidos pelo próprio compilador (delimitadores casados, sem regex).
  const writesModelId = (src: string) => {
    const sf = ts.createSourceFile("x.tsx", src, ts.ScriptTarget.Latest, false, ts.ScriptKind.TSX);
    let found = false;
    const visit = (n: ts.Node): void => {
      if (found) return;
      if (
        (ts.isStringLiteral(n) ||
          ts.isNoSubstitutionTemplateLiteral(n) ||
          ts.isTemplateHead(n) ||
          ts.isTemplateMiddle(n) ||
          ts.isTemplateTail(n)) &&
        MODEL_IDS.has(n.text)
      ) {
        found = true;
        return;
      }
      ts.forEachChild(n, visit);
    };
    visit(sf);
    return found;
  };

  it("a varredura pega o identificador com qualquer aspa e ignora comentário", () => {
    expect(writesModelId(`const a = "openai/gpt-6-astra";`)).toBe(true);
    expect(writesModelId(`const a = 'google/gemini-3.8-flash';`)).toBe(true);
    expect(writesModelId("const a = `google/gemini-embedding-2`;")).toBe(true);
    expect(writesModelId("const a = { m: `openai/gpt-6-astra` };")).toBe(true);
    expect(writesModelId("/** usa o `openai/gpt-6-astra` */\nconst a = MODEL_TITULAR;")).toBe(false);
    expect(writesModelId("// reserva: `google/gemini-3.8-flash`\nconst b = 1;")).toBe(false);
    expect(writesModelId(`const url = "https://x.y/z"; // 'openai/gpt-6-astra'`)).toBe(false);
    // "//" e "/* */" DENTRO de string não escondem o identificador seguinte na mesma linha
    expect(writesModelId(`const url = "prefix//suffix"; const model = 'openai/gpt-6-astra';`)).toBe(true);
    expect(writesModelId(`const a = "x /* y"; const m = "google/gemini-3.8-flash"; const b = "*/";`)).toBe(true);
    // delimitadores diferentes não formam literal; texto parecido não conta
    expect(writesModelId(`const a = "openai/gpt-6-astra-mini";`)).toBe(false);
    // parte de template depois de uma expressão
    expect(writesModelId("const a = `${x}google/gemini-embedding-2`;")).toBe(true);
    expect(writesModelId("const a = `${x}google/gemini-embedding-2/v`;")).toBe(false);
    expect(writesModelId("const a = `${x}`; const b = `openai/gpt-6-astra`;")).toBe(true);
  });

  it("nenhum código fora do catálogo escreve o identificador de um modelo (o catálogo de PREÇOS é por id, por desenho)", () => {
    const offenders = walkAll(SRC)
      .filter((f) => writesModelId(readFileSync(f, "utf8")))
      .map((f) => path.relative(SRC, f).split(path.sep).join("/"))
      .sort();
    expect(offenders).toEqual(["lib/ai-core/catalog.ts", "lib/ai-pricing/price-catalog.ts", "lib/ai-pricing/sync.ts"]);
  }, 30_000); // varre todo o src: na CI carregada passava de 5 s (timeout falso, 17/12/2026)
  it("as seleções por tarefa e as constantes da Guest AI apontam para as constantes do catálogo", () => {
    expect(new Set(Object.values(conventional.AI_MODELS))).toEqual(new Set([MODEL_TITULAR, MODEL_RESERVA, EMBEDDING_MODEL]));
    const g = readFileSync(path.resolve(SRC, "lib/guest-ai/orchestrator/contracts.ts"), "utf8");
    expect(g).toMatch(/GUEST_AI_DEFAULT_MODEL = MODEL_TITULAR;/);
    expect(g).toMatch(/GUEST_AI_RESERVE_MODEL = MODEL_RESERVA;/);
  });
});
