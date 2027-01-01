// NENHUM CAMINHO SEM REGISTRO (varredura estática do código). Só dois arquivos falam com o gateway de IA: o transporte
// da IA de atendimento (atrás de `generateGuestLlm`, que abre e liquida cada tentativa) e a chamada medida
// (`meteredFetch`). Caminho novo fora disso quebra este teste.
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { AI_COST_ORIGINS } from "../origins";

const SRC = path.resolve(__dirname, "..", "..", "..");
const walk = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory())
      return name === "__tests__" || name === "node_modules" || name === "generated"
        ? []
        : walk(full);
    return /\.(ts|tsx)$/.test(name) && !/\.(test|d)\.tsx?$/.test(name) ? [full] : [];
  });
const files = walk(SRC);
const rel = (f: string) => path.relative(SRC, f).split(path.sep).join("/");
const code = (f: string) => readFileSync(f, "utf8");
const using = (re: RegExp) =>
  files
    .filter((f) => re.test(code(f)))
    .map(rel)
    .sort();

describe("caminhos de chamada à IA", () => {
  it("o endereço do gateway de IA só existe no transporte da IA de atendimento e na chamada medida", () => {
    // M7.2 · 7.2.10-A1: o transporte da IA de atendimento subiu para a fundação comum (ai-core)
    expect(using(/ai\.gateway\.lovable\.dev/)).toEqual([
      "lib/ai-core/providers/lovable-gateway.server.ts",
      "lib/ai-cost/metered-fetch.server.ts",
    ]);
    expect(using(/\bLOVABLE_GATEWAY_BASE_URL\b/)).toEqual([
      "lib/ai-core/providers/lovable-gateway.server.ts",
    ]);
    // endpoints de modelo só por esses dois caminhos (nenhum outro provedor de IA é chamado direto)
    expect(using(/api\.openai\.com|api\.anthropic\.com|openrouter\.ai/)).toEqual([]);
    // busca com o Google (31/12): única chamada direta, no transporte das ferramentas e sempre pela chamada medida
    expect(using(/generativelanguage\.googleapis\.com/)).toEqual(["lib/guest-ai/tools/external-http.server.ts"]);
    expect(code(path.join(SRC, "lib/guest-ai/tools/external-http.server.ts"))).toMatch(/\bmeteredFetch\(/);
  });

  it("quem usa o endereço da chamada medida usa `meteredFetch`, nunca `fetch` direto nesse endereço", () => {
    const users = using(/\bAI_GATEWAY_BASE_URL\b/).filter(
      (f) => f !== "lib/ai-cost/metered-fetch.server.ts",
    );
    expect(users).toEqual([
      "lib/assistant/tools-image.server.ts",
      "lib/city-news.functions.ts",
      "lib/daily-tip.functions.ts",
      "lib/llm/gateway.server.ts",
      "lib/llm/transcribe.server.ts",
      "lib/maps.functions.ts",
      "lib/translate.functions.ts",
      "routes/api/public/guest-doc-upload.ts",
    ]);
    for (const f of users) {
      const c = code(path.join(SRC, f));
      expect(c, f).toMatch(/\bmeteredFetch\(/);
      expect(c, f).not.toMatch(/\bfetch\(\s*`\$\{(AI_GATEWAY_BASE_URL|BASE)\}/);
      expect(c, f).not.toMatch(/\bfetchWithRetry\b/);
    }
  });

  it("o transporte da IA de atendimento só é usado pelo gateway dela, e o gateway só por chamadores conhecidos (cada um com a sua origem)", () => {
    expect(
      using(/createLovableGatewayProvider\(/).filter(
        (f) => !f.endsWith("lovable-gateway.server.ts"),
      ),
    ).toEqual(["lib/guest-ai/llm/gateway.server.ts"]);
    expect(
      using(/\bgenerateGuestLlm\(/).filter((f) => f !== "lib/guest-ai/llm/gateway.server.ts"),
    ).toEqual([
      "lib/atendimento-ai.server.ts",
      "lib/guest-ai-decision-reply.server.ts",
      "lib/guest-ai-decision-topic.server.ts",
      "lib/guest-ai-incidents/detector.server.ts",
      "lib/guest-ai-learning/extractor.server.ts",
      "lib/guest-ai-learning/silent.server.ts",
      "lib/guest-ai/turn/generator.server.ts",
      "lib/guest-ai/turn/ops-extractor.server.ts",
      "lib/guest-ai/turn/presence-reader.server.ts",
      "lib/guest-ai/turn/silence-reread.server.ts",
      "lib/guest-ai/turn/surroundings-reader.server.ts",
      "lib/guest-memory/worker.server.ts",
    ]);
  });

  it("só a porta do livro grava nele, e toda origem declarada no código existe na lista fechada (e vice-versa)", () => {
    // `integrations/supabase/types.ts` é o espelho de tipos GERADO a partir do banco: declara o nome de toda função
    // que existe lá (as do livro inclusive, desde que as migrations foram aplicadas) e não chama nenhuma.
    const callers = (re: RegExp) => using(re).filter((f) => f !== "integrations/supabase/types.ts");
    expect(callers(/ai_cost_(open|settle)_attempt/)).toEqual([
      "lib/ai-cost/ledger.server.ts",
      "lib/ai-cost/ledger.ts",
    ]);
    expect(callers(/ai_cost_adjust\b/)).toEqual([]); // ajustes são operação administrativa, fora do caminho das chamadas
    const used = new Set<string>();
    for (const f of files)
      for (const m of code(f).matchAll(/(?:origin: |userCostContext\()"([a-z_]+\.[a-z_]+)"/g))
        used.add(m[1]!);
    const declared = Object.keys(AI_COST_ORIGINS).sort();
    expect([...used].filter((o) => !declared.includes(o))).toEqual([]);
    expect(declared.filter((o) => !used.has(o))).toEqual([]);
  });

  it("não existe mais nenhum cadastro de preço fora do catálogo", () => {
    expect(using(/pricePerMTok|COST_PER_MTOK/)).toEqual([]);
    expect(using(/\bPRICE_CATALOG_ENTRIES\b/)).toEqual([
      "lib/ai-pricing/catalog.ts",
      "lib/ai-pricing/price-catalog.ts",
    ]);
  });
});
