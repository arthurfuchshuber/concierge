/** F4, primeira etapa (25/12/2026): mede o que a IA declara não saber, sem tocar na resposta ao hóspede. */
import { describe, expect, it } from "vitest";
import { contextFitCode } from "@/lib/guest-ai/context-fit";
import { CAPABILITY_IDS } from "@/lib/guest-ai/orchestrator/capabilities";
import { declaredGapsCode } from "@/lib/guest-ai/turn/declared-gaps";
import {
  generateGuestAiTurn,
  type GenerationTrace,
  type TurnGenerateDeps,
} from "@/lib/guest-ai/turn/generate.server";
import type {
  SilenceRereadReason,
  SilenceRereadVerdict,
} from "@/lib/guest-ai/turn/silence-reread.server";
import type { TurnStore } from "@/lib/guest-ai/turn/store.server";
import { CONV, MSG, ctx, history, turn, v6 } from "./helpers/b23-chain";
import { fakeProvider, okJson } from "./helpers/turn-provider";

// `Record` completo: resultado novo na releitura obriga a refazer esta conta.
const VERDICTS: Record<SilenceRereadVerdict, 1> = { keep: 1, silence: 1, failed: 1 };
const REASONS: Record<SilenceRereadReason, 1> = {
  reread_keep: 1,
  reread_silence: 1,
  reread_no_history: 1,
  reread_budget: 1,
  reread_deadline: 1,
  reread_timeout: 1,
  reread_invalid_output: 1,
  reread_model_failed: 1,
};
const longest = (r: object) => Object.keys(r).sort((a, b) => b.length - a.length)[0]!;

const need = (capability: (typeof CAPABILITY_IDS)[number]) => ({
  capability,
  reason: "motivo escrito pelo modelo",
});

async function run(decision: Record<string, unknown>, writeFails = false) {
  const traces: GenerationTrace[] = [];
  const stored: unknown[] = [];
  const requests: unknown[] = [];
  const store = {
    claim: async () => ({ kind: "claimed", suggestionId: "s1", attempt: 1, reclaimed: false }),
    state: async () => ({ state: "generating", attempt: 1 }),
    store: async (i: { gateway: { latencyMs: number | null } }) => {
      stored.push({ ...i, gateway: { ...i.gateway, latencyMs: null } });
      return { kind: "stored" };
    },
  } as unknown as TurnStore;
  const result = await generateGuestAiTurn(
    { surface: "airbnb", conversationId: CONV, messageId: MSG },
    {
      db: {
        from: () => {
          throw new Error("sem banco real");
        },
      },
      store,
      env: {},
      log: () => {},
      extractOps: async () => null,
      recordTrace: async (t: GenerationTrace) => {
        traces.push(t);
        if (writeFails) throw new Error("rastro fora");
      },
      validateTurnScope: async () => turn(),
      loadOwnership: async () => ({
        status: "identified",
        row: { id: CONV, status: "ai", ai_paused: false },
      }),
      provider: fakeProvider((r: unknown) => {
        requests.push((r as { messages?: unknown }).messages ?? null);
        return okJson(v6(decision));
      }),
      ports: () => ({
        loadContext: async () => ctx(),
        loadHistory: async () => history("Tem liquidificador?"),
        loadDossiers: async () => null,
      }),
    } as unknown as TurnGenerateDeps,
  );
  return { result, stored, requests, trace: traces[0], traces };
}

describe("F4 · o que a IA declara não saber", () => {
  it("vira só quantidade e rótulo de lista fixa, sem o texto do modelo", () => {
    const code = declaredGapsCode({
      missingInformation: [
        "se a cozinha tem liquidificador para a Marina Souza",
        "código 4417 do portão",
        "assunto que ninguém previu 11 99999-0000",
      ],
      capabilityNeeds: [need("local_places"), need("local_places"), need("distance")],
    });
    expect(code).toBe(
      "lacunas:3;assuntos=itens_da_casa+acesso+outros;capacidades=local_places+distance",
    );
  });

  it("nada declarado não gera registro; decisão malformada não derruba", () => {
    expect(declaredGapsCode({ missingInformation: [], capabilityNeeds: [] })).toBeNull();
    expect(declaredGapsCode(null)).toBeNull();
    expect(
      declaredGapsCode({ missingInformation: [7], capabilityNeeds: null } as never),
    ).toBeNull();
    expect(
      declaredGapsCode({
        missingInformation: [],
        capabilityNeeds: [{ capability: "texto livre", reason: "x" }],
      } as never),
    ).toBeNull();
  });

  it("com ou sem lacuna, o turno é o mesmo: pedido ao modelo, gravação e resultado; só o rastro muda", async () => {
    const clean = await run({});
    const gaps = await run({
      missingInformation: ["se há liquidificador"],
      capabilityNeeds: [need("local_places")],
    });
    expect(clean.result).toMatchObject({ status: "stored" });
    expect(gaps.result).toEqual(clean.result);
    expect(gaps.stored).toEqual(clean.stored);
    expect(gaps.requests).toEqual(clean.requests);
    expect(gaps.traces).toHaveLength(1);
    // o formato da ficha e a medida da entrada vão em todo turno, igual nos dois: a lacuna é a única diferença
    expect(clean.trace?.blocked_detail).toMatch(/^ficha:(agrupada|itens), entrada:dividida, tamanho:[a-z]+=\d+(;[a-z]+=\d+)*$/);
    expect(gaps.trace?.blocked_detail).toBe(
      clean.trace!.blocked_detail!.replace(", tamanho:", ", lacunas:1;assuntos=itens_da_casa;capacidades=local_places, tamanho:"),
    );
    expect(JSON.stringify(gaps.trace)).not.toMatch(/liquidificador|motivo escrito/);
    const { blocked_detail: _, total_ms: _a, remaining_ms: _b, ...same } = gaps.trace!;
    expect(clean.trace).toMatchObject(same);
  });

  it("rastro que falha não muda o resultado", async () => {
    const decision = { missingInformation: ["se há liquidificador"] };
    expect((await run(decision, true)).result).toEqual((await run(decision)).result);
  });

  it("o maior registro possível cabe na coluna (500 caracteres)", () => {
    const every =
      "wifi chave garagem horário data valor cozinha toalha cama cachorro praia restaurante regra manutenção";
    const code = declaredGapsCode({
      missingInformation: [...Array.from({ length: 19 }, () => every), "nada disso"],
      capabilityNeeds: CAPABILITY_IDS.map(need),
    })!;
    expect(code.split(";")[1]!.split("+")).toHaveLength(15);
    // junto das outras marcas do turno, cada uma no maior tamanho possível, como o turno monta a linha
    const others = [
      "posse_equipe:indisponivel",
      contextFitCode({
        loaded: 99_999,
        sent: 99_999,
        omitted: 99_999,
        dropped: ["eventos", "alternativos", "emendada"],
        fullChars: 99_999_999,
      }),
      `silencio_releitura:${longest(VERDICTS)}:${longest(REASONS)}`,
    ];
    const line = [...others, code].join(", ");
    expect(line.length).toBeLessThanOrEqual(500);
    expect(line.slice(0, 500).endsWith(code)).toBe(true);
  });
});
