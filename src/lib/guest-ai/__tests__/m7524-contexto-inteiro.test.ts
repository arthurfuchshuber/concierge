/**
 * M7.5.24 · etapa 2 (24/12/2026) — a IA fala com o contexto que cabe, não com um corte fixo.
 * Origem: conversa de 94 mensagens; acima do teto, a cadeia mandava só as últimas 40 de uma vez.
 */
import { describe, expect, it } from "vitest";
import {
  BUDGET_HISTORY_KEEP,
  composeWithinBudget,
  contextFitCode,
  contextSizeCode,
  measureDossiers,
  omitOldest,
} from "@/lib/guest-ai/context-fit";
import { composeTurnPrompt, type ComposeResult } from "@/lib/guest-ai/composer";
import { defaultBudgetConfig, type BudgetConfig } from "@/lib/guest-ai/budget";
import type { HistoryResult } from "@/lib/guest-ai/history";
import { runTurnChain, type ChainDeps } from "@/lib/guest-ai/turn-chain";
import {
  generateGuestAiTurn,
  type GenerationTrace,
  type TurnGenerateDeps,
} from "@/lib/guest-ai/turn/generate.server";
import type { TurnStore } from "@/lib/guest-ai/turn/store.server";
import { CONV, MSG, ctx, harness, history, turn, v6 } from "./helpers/b23-chain";
import { fakeProvider, okJson } from "./helpers/turn-provider";
import { TEST_GUARD } from "./helpers/b21-fixtures";

type Hist = Extract<HistoryResult, { status: "available" }>;
const talk = (n: number, chars = 60): Hist => {
  const h = history(
    "Pode me ajudar?",
    Array.from({ length: n - 1 }, (_, i) => ({
      content: `mensagem-${i + 1} ${"x".repeat(chars)}`,
      created_at: new Date(Date.parse("2026-11-03T01:00:00Z") + i * 60_000).toISOString(),
    })),
  );
  if (h.status !== "available") throw new Error(h.status);
  return h;
};

/** Compositor de mentira: cada parte custa um tanto; mostra a ordem e o corte mínimo. */
function fake(limit: number) {
  const calls: Array<{ n: number; events: boolean; cands: number; linked: boolean }> = [];
  const compose = (p: {
    history: HistoryResult;
    dossiers: { candidates: readonly number[] } | null;
    cityEvents: string | null;
  }) => {
    const h = p.history as Hist;
    const c = {
      n: h.entries.length,
      events: p.cityEvents !== null,
      cands: p.dossiers?.candidates.length ?? 0,
      linked: h.linkedStay !== undefined,
    };
    calls.push(c);
    const total = c.n * 10 + (c.events ? 100 : 0) + c.cands * 100 + (c.linked ? 100 : 0);
    return (total <= limit
      ? { kind: "prompt", sent: c }
      : {
          kind: "over_budget",
          reason: "gateway_chars",
          metrics: { totalChars: total },
        }) as unknown as ComposeResult;
  };
  return { calls, compose };
}
const full = (n: number) => ({
  history: {
    ...talk(n),
    linkedStay: { relation: "consecutiva_antes", entries: [], clipped: false },
  } as HistoryResult,
  dossiers: { candidates: [1, 2] },
  cityEvents: "eventos",
});

describe("ordem: acessórios primeiro, um por vez; mensagem só quando não há outro jeito", () => {
  it("coube inteiro ⇒ uma composição só, nada sai e nada é registrado", () => {
    const f = fake(10_000);
    expect(composeWithinBudget(full(94), f.compose).fit).toBeNull();
    expect(f.calls).toHaveLength(1);
  });
  it("cada acessório só sai se o anterior não bastou; nenhuma mensagem é tocada", () => {
    const cases = [
      [1240, ["eventos"], { events: false, cands: 2, linked: true }],
      [1040, ["eventos", "alternativos"], { events: false, cands: 0, linked: true }],
      [940, ["eventos", "alternativos", "emendada"], { events: false, cands: 0, linked: false }],
    ] as const;
    for (const [limit, dropped, sent] of cases) {
      const r = composeWithinBudget(full(94), fake(limit).compose);
      expect(r.composed).toMatchObject({ kind: "prompt", sent: { n: 94, ...sent } });
      expect(r.fit).toEqual({ loaded: 94, sent: 94, omitted: 0, dropped, fullChars: 1340 });
    }
  });
  it("o corte das mensagens é o menor possível, para qualquer tamanho", () => {
    for (let n = BUDGET_HISTORY_KEEP; n <= 94; n += 1) {
      const r = composeWithinBudget(full(94), fake(n * 10).compose);
      expect(r.composed, String(n)).toMatchObject({ kind: "prompt", sent: { n } });
      expect(r.fit).toMatchObject({ loaded: 94, sent: n, omitted: 94 - n });
    }
  });
  it("nunca abaixo de 40: se nem assim cabe, a composição segue recusada", () => {
    const f = fake(399);
    const r = composeWithinBudget(full(94), f.compose);
    expect(r.composed.kind).toBe("over_budget");
    expect(Math.min(...f.calls.map((c) => c.n))).toBe(BUDGET_HISTORY_KEEP);
    // sem prompt, nada foi enviado
    expect(r.fit).toMatchObject({ loaded: 94, sent: 0, omitted: 54 });
    const short = composeWithinBudget(full(30), fake(299).compose);
    expect(short.composed.kind).toBe("over_budget");
    expect(short.fit).toMatchObject({ loaded: 30, sent: 0, omitted: 0 });
  });
  it("acessório ausente não gera composição repetida nem entra no registro", () => {
    const f = fake(10);
    const r = composeWithinBudget(
      { history: talk(20), dossiers: null, cityEvents: null },
      f.compose,
    );
    expect(f.calls).toHaveLength(1);
    expect(r.fit?.dropped).toEqual([]);
  });
});

describe("prompt real", () => {
  const compose = (h: HistoryResult) => {
    const r = composeTurnPrompt({ context: ctx(), history: h }, { guard: TEST_GUARD });
    if (r.kind !== "prompt") throw new Error(r.kind);
    return r.prompt.messages[0]!.content;
  };
  it("o que saiu é declarado no bloco do histórico; as que ficam mantêm a referência", () => {
    const user = compose(omitOldest(talk(50), 3));
    expect(user).toContain('total="47" anteriores_omitidas="3">');
    expect(user).not.toContain("mensagem-3 ");
    expect(user).toContain("mensagem-4 ");
    expect(user).toContain("hist:team:h4");
    expect(user).toContain("Pode me ajudar?");
  });
  it("pedir para tirar demais para no piso de 40, com o número real declarado", () => {
    const h = omitOldest(talk(50), 999);
    expect(h.status === "available" && [h.entries.length, h.omittedOlder]).toEqual([40, 10]);
  });
  it("a mensagem que originou um caso aberto fica, mesmo sendo a mais antiga", () => {
    const h = talk(50);
    const first = h.entries[0]!.messageId;
    const cut = omitOldest(h, 999, new Set([first]));
    expect(cut.status === "available" && [cut.entries.length, cut.omittedOlder]).toEqual([41, 9]);
    const user = compose(cut);
    expect(user).toContain("mensagem-1 ");
    expect(user).not.toContain("mensagem-2 ");
    expect(user).toContain("mensagem-11 ");
    expect(user).toContain('anteriores_omitidas="9" antigas_preservadas_por_caso="1">');
    expect(compose(omitOldest(talk(50), 3))).not.toContain("antigas_preservadas");
    // protegida que ficou depois do corte não tem lacuna: nada a declarar
    const later = omitOldest(h, 2, new Set([h.entries[5]!.messageId]));
    expect(later.status === "available" && later.keptForCase).toBeUndefined();
  });
  it("sem corte, o bloco é idêntico ao de antes", () => {
    const user = compose(talk(50));
    expect(user).toContain('total="50">');
    expect(user).not.toContain("anteriores_omitidas");
  });
});

/** Teto entre a conversa de 94 mensagens inteira e a mesma sem as 5 mais antigas. */
async function budgetFor(h: Hist): Promise<BudgetConfig> {
  const size = async (x: HistoryResult) => {
    const k = harness(v6(), { loadHistory: async () => x } as Partial<ChainDeps>);
    await runTurnChain({ turn: turn(), traceId: "t" }, k.deps);
    const p = k.calls.prompts[0]!;
    return p.system.length + p.messages.reduce((n, m) => n + m.content.length, 0);
  };
  const a = await size(omitOldest(h, 6));
  const b = await size(omitOldest(h, 5));
  return { ...defaultBudgetConfig(), gatewayMaxChars: Math.floor((a + b) / 2) };
}

describe("cadeia e rastro", () => {
  it("conversa de 94 mensagens pouco acima do teto ⇒ o modelo lê 88, não 40", async () => {
    const h = talk(94, 300);
    const k = harness(v6(), {
      loadHistory: async () => h,
      budget: await budgetFor(h),
    } as Partial<ChainDeps>);
    const r = await runTurnChain({ turn: turn(), traceId: "t" }, k.deps);
    expect(r.kind).toBe("reply");
    expect(k.calls.generate).toBe(1);
    const user = k.calls.prompts[0]!.messages[0]!.content;
    expect(user).toContain('anteriores_omitidas="6"');
    expect(user).toContain("mensagem-7 ");
    expect(user).not.toContain("mensagem-6 ");
    expect(r.audit.checks.contextFit).toMatchObject({ loaded: 94, sent: 88, omitted: 6 });
  });

  it("cadeia: a origem do chamado e da decisão abertos não sai do prompt", async () => {
    const h = talk(94, 300);
    const openCases = [
      {
        id: "i1",
        source: "incident",
        topic: "Ar parado",
        status: "open",
        originMessageIds: [h.entries[1]!.messageId],
      },
      {
        id: "d1",
        source: "decision",
        topic: "Reembolso",
        status: "assumed",
        originMessageIds: [h.entries[3]!.messageId],
      },
      { id: "c1", source: "conversation_status", topic: null, status: "needs_human" },
    ];
    const k = harness(v6(), {
      loadContext: async () => ctx({ openCases } as never),
      loadHistory: async () => h,
      budget: await budgetFor(h),
    } as Partial<ChainDeps>);
    await runTurnChain({ turn: turn(), traceId: "t" }, k.deps);
    const user = k.calls.prompts[0]!.messages[0]!.content;
    for (const [n, stays] of [
      [1, false],
      [2, true],
      [3, false],
      [4, true],
      [5, false],
    ] as const)
      expect(user.includes(`mensagem-${n} `), String(n)).toBe(stays);
  });

  it("o rastro guarda só números, com resposta ou recusa; sem corte, nada é gravado", async () => {
    const trace = async (h: HistoryResult) => {
      const rows: GenerationTrace[] = [];
      const store = {
        claim: async () => ({
          kind: "claimed",
          suggestionId: "s1",
          attempt: 1,
          reclaimed: false,
        }),
        state: async () => ({ state: "generating", attempt: 1 }),
        store: async () => ({ kind: "stored" }),
      } as unknown as TurnStore;
      await generateGuestAiTurn({ surface: "airbnb", conversationId: CONV, messageId: MSG }, {
        db: {
          from: () => {
            throw new Error("sem banco real");
          },
        },
        store,
        env: {},
        log: () => {},
        extractOps: async () => null,
        recordTrace: async (t: GenerationTrace) => void rows.push(t),
        validateTurnScope: async () => turn(),
        loadOwnership: async () => ({
          status: "identified",
          row: { id: CONV, status: "ai", ai_paused: false },
        }),
        provider: fakeProvider(() => okJson(v6())),
        ports: () => ({
          loadContext: async () => ctx(),
          loadHistory: async () => h,
          loadDossiers: async () => null,
        }),
      } as unknown as TurnGenerateDeps);
      return rows[0];
    };
    const cut = await trace(talk(94, 2_500));
    expect(cut?.blocked_detail).toMatch(
      /contexto_enxuto:carregadas=94;enviadas=\d+;retiradas=\d+;sem=nada;caracteres=\d+/,
    );
    expect(cut?.blocked_detail).not.toContain("mensagem-");
    expect((await trace(talk(5)))?.blocked_detail ?? "").not.toContain("contexto_enxuto");
    // só medição: o tamanho de cada parte vai em todo turno, por último e sem texto da conversa
    const size = (await trace(talk(5)))?.blocked_detail ?? "";
    expect(size).toMatch(/tamanho:sis=\d+;outros=\d+;ctx=\d+;hist=\d+$/);
    expect(size).not.toContain("mensagem-");
  });
  it("código do rastro", () => {
    expect(
      contextFitCode({
        loaded: 94,
        sent: 80,
        omitted: 14,
        dropped: ["eventos", "emendada"],
        fullChars: 210_000,
      }),
    ).toBe(
      "contexto_enxuto:carregadas=94;enviadas=80;retiradas=14;sem=eventos+emendada;caracteres=210000",
    );
  });
  it("tamanho: soma as partes, conta itens e texto do dossiê e não leva texto", () => {
    const item = {
      ref: "principal",
      entradas: [
        { id: "abc", rotulo: "Wi-Fi", valor: "sim", tipo: "x", fonte: "yy", temporal: "z" },
        { id: "abc", rotulo: "Vaga", valor: null, tipo: "x", fonte: "yy", temporal: "z", nota_do_anfitriao: "segredo", data: "2026-01-02", tambem_em: ["faq"] },
      ],
      manuais: [{ id: "m", titulo: "Gás", conteudo: "abrir", imagens: 2 }],
      conflitos_entre_fontes: ["cama"],
    };
    const code = contextSizeCode(
      [
        { name: "system", chars: 10 },
        { name: "preamble", chars: 1 },
        { name: "dossiers", chars: 90 },
        { name: "closing", chars: 2 },
      ],
      measureDossiers([item, item]),
    );
    expect(code).toBe("tamanho:sis=10;outros=3;dos=90;dosn=2;dositens=6;dostxt=108;dosrep=30");
  });
});
