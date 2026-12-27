import { describe, expect, it } from "vitest";
import fs from "node:fs";
import {
  OPEN_HANDOFF_WINDOW_MS,
  OPEN_PROBLEM_SEPARATOR,
  MAX_HANDOFF_REASON_CHARS,
  applyHandoffAlert,
  isSameProblem,
  planHandoffAlert,
  readOpenHandoff,
  settleDecisionItem,
  splitOpenProblems,
} from "@/lib/handoff-alert";

const NOW = Date.parse("2026-12-15T01:44:05Z");
const ago = (ms: number) => new Date(NOW - ms).toISOString();

// Motivos reais da medição de 01–15/12 (sem nomes de hóspedes).
const CHUVEIRO = [
  "Hóspede relatou fio derretido e cheiro de queimado no chuveiro do quarto. Necessário envio urgente de manutenção/eletricista.",
  "Hóspede relatou fio derretido e cheiro de queimado no chuveiro do quarto. Foi orientado a não utilizar e desligar o disjuntor. Como a equipe deseja conduzir o atendimento no local?",
  "Hóspede com receio de curto perguntou se pode mexer nos fios do chuveiro derretido; foi orientado a não tocar na fiação e manter o disjuntor desligado. Como a equipe deseja conduzir o atendimento?",
  "Hóspede confirmou que vai desligar o disjuntor do chuveiro do quarto (fio derretido) e pergunta sobre os próximos passos para a manutenção.",
];
const ESGOTO = [
  "Hóspede relatou cheiro muito forte de esgoto no apartamento. Verificar manutenção e ralos/sifões.",
  "Hóspede informou que o cheiro forte de esgoto vem da área do tanque e que o odor está muito forte mesmo com portas e janelas fechadas.",
];
const PORTAO = [
  "O hóspede acabou de chegar à residência. Favor abrir o portão da garagem remotamente.",
  "Hóspede está na porta do imóvel aguardando a abertura remota do portão da garagem.",
];
const ALARME = "Para ativar o alarme da residência, são os mesmos botões C ou D do controle?";
const FECHADURA =
  "Hóspede chegou ao imóvel e relata que a senha da fechadura não está funcionando. Como proceder com a liberação do acesso?";
const AR =
  "Hóspede informou que o ar-condicionado da sala não está gelando e que está calor; o do quarto segue funcionando normalmente.";
const PILHAS =
  "Hóspede informa que o controle da TV e um dos controles do ar-condicionado parecem estar sem pilhas. Precisamos providenciar pilhas novas para reposição.";

const open = (reason: string, urgency: string | null = "high", msAgo = 60_000) => ({
  status: "needs_human",
  handoff_at: ago(msAgo),
  handoff_urgency: urgency,
  handoff_reason: reason,
});

describe("identidade do problema pelo motivo (casos reais)", () => {
  it.each([
    [CHUVEIRO[0], CHUVEIRO[1]],
    [CHUVEIRO[1], CHUVEIRO[2]],
    [CHUVEIRO[2], CHUVEIRO[3]],
    [ESGOTO[0], ESGOTO[1]],
    [PORTAO[0], PORTAO[1]],
  ])("mesmo problema: %s", (a, b) => expect(isSameProblem(a, b)).toBe(true));

  it.each([
    [ESGOTO[0], CHUVEIRO[0]],
    [PORTAO[1], ALARME],
    [PORTAO[1], FECHADURA],
    [AR, PILHAS],
    [
      CHUVEIRO[0],
      "Hóspede relatou que o chuveiro do banheiro está sem aquecimento, a água sai fria.",
    ],
    [
      "Hóspede relatou que a geladeira não está gelando.",
      "Hóspede relatou que a porta da geladeira não fecha direito.",
    ],
  ])("problemas diferentes: %s", (a, b) => expect(isSameProblem(a, b)).toBe(false));

  it("motivo vazio ou só genérico nunca é o mesmo problema", () => {
    expect(isSameProblem("", CHUVEIRO[0])).toBe(false);
    expect(
      isSameProblem(
        "Hóspede precisa de atendimento da equipe.",
        "Hóspede precisa de atendimento da equipe.",
      ),
    ).toBe(false);
  });
});

describe("M7.1 Guest F3: plano do alerta", () => {
  it("sem chamado anterior: alerta com horário de agora", () => {
    const p = planHandoffAlert(null, CHUVEIRO[0], "high", NOW);
    expect(p).toMatchObject({
      push: true,
      urgency: "high",
      handoffAt: new Date(NOW).toISOString(),
      reason: CHUVEIRO[0],
      sameOpenHandoff: false,
    });
  });

  it("mesmo problema, mesma urgência ⇒ sem push; mantém horário; motivo somado", () => {
    const prev = open(CHUVEIRO[0]);
    const p = planHandoffAlert(prev, CHUVEIRO[1], "high", NOW);
    expect(p).toMatchObject({
      push: false,
      sameProblem: true,
      urgency: "high",
      handoffAt: prev.handoff_at,
      reason: [CHUVEIRO[1], CHUVEIRO[0]].join(OPEN_PROBLEM_SEPARATOR),
    });
  });

  it("caso do chuveiro inteiro: 4 turnos ⇒ 1 push", () => {
    let prev: ReturnType<typeof open> | null = null;
    let pushes = 0;
    CHUVEIRO.forEach((r, i) => {
      const t = NOW + i * 30_000;
      const p = planHandoffAlert(prev, r, "high", t);
      if (p.push) pushes++;
      prev = {
        status: "needs_human",
        handoff_at: p.handoffAt,
        handoff_urgency: p.urgency,
        handoff_reason: p.reason,
      };
    });
    expect(pushes).toBe(1);
    expect(splitOpenProblems(prev!.handoff_reason)).toEqual([...CHUVEIRO].reverse());
  });

  it("mesmo problema, urgência elevada ⇒ push", () => {
    const p = planHandoffAlert(open(ESGOTO[0], "normal"), ESGOTO[1], "high", NOW);
    expect(p).toMatchObject({ push: true, urgency: "high", sameProblem: true });
  });

  it("problema diferente, mesma urgência alta ⇒ push e os dois ficam no motivo", () => {
    const p = planHandoffAlert(open(ESGOTO[0]), CHUVEIRO[0], "high", NOW);
    expect(p.push).toBe(true);
    expect(p.sameProblem).toBe(false);
    expect(splitOpenProblems(p.reason)).toEqual([CHUVEIRO[0], ESGOTO[0]]);
  });

  it("problema diferente, urgência maior ⇒ push com a urgência nova", () => {
    const p = planHandoffAlert(open(AR, "normal"), CHUVEIRO[0], "high", NOW);
    expect(p).toMatchObject({ push: true, urgency: "high" });
  });

  it("problema diferente, urgência menor ⇒ push (não oculta) e preserva a urgência maior", () => {
    const p = planHandoffAlert(open(PORTAO[1], "high"), ALARME, "normal", NOW);
    expect(p).toMatchObject({ push: true, urgency: "high" });
    expect(splitOpenProblems(p.reason)).toEqual([ALARME, PORTAO[1]]);
  });

  it("mesmo problema de um chamado com vários: sem push, e nenhum texto sai", () => {
    const reason = [CHUVEIRO[0], ESGOTO[0]].join(OPEN_PROBLEM_SEPARATOR);
    const p = planHandoffAlert(open(reason), ESGOTO[1], "high", NOW);
    expect(p.push).toBe(false);
    expect(splitOpenProblems(p.reason)).toEqual([ESGOTO[1], CHUVEIRO[0], ESGOTO[0]]);
  });

  it("motivo acumulado respeita o limite encurtando, sem tirar nenhum item", () => {
    const longo = (n: number) => `Problema ${n} ${"x".repeat(400)} palavra${n}unica`;
    let prev = open(longo(1));
    for (let n = 2; n <= 12; n++) {
      const p = planHandoffAlert(prev, longo(n), "high", NOW);
      prev = { ...prev, handoff_reason: p.reason };
    }
    expect(prev.handoff_reason.length).toBeLessThanOrEqual(MAX_HANDOFF_REASON_CHARS);
    expect(splitOpenProblems(prev.handoff_reason).map((s) => s.slice(0, 11).trim())).toEqual(Array.from({ length: 12 }, (_, i) => `Problema ${12 - i}`));
  });

  it("urgência nunca é rebaixada num chamado aberto", () => {
    expect(planHandoffAlert(open(CHUVEIRO[0], "high"), CHUVEIRO[1], "normal", NOW)).toMatchObject({
      push: false,
      urgency: "high",
    });
  });

  it("chamado fora da janela ⇒ avisa de novo e leva junto o que já esperava", () => {
    const p = planHandoffAlert(
      open(CHUVEIRO[0], "high", OPEN_HANDOFF_WINDOW_MS + 1),
      CHUVEIRO[1],
      "high",
      NOW,
    );
    expect(p).toMatchObject({ push: true, sameOpenHandoff: false, reason: [CHUVEIRO[1], CHUVEIRO[0]].join(OPEN_PROBLEM_SEPARATOR) });
  });

  it("borda da janela ainda é o mesmo chamado", () => {
    expect(
      planHandoffAlert(open(CHUVEIRO[0], "high", OPEN_HANDOFF_WINDOW_MS), CHUVEIRO[1], "high", NOW)
        .push,
    ).toBe(false);
  });

  it.each(["ai", "resolved", "assigned", null])(
    "conversa com status %s ⇒ chamado novo",
    (status) => {
      expect(
        planHandoffAlert({ ...open(CHUVEIRO[0]), status }, CHUVEIRO[1], "high", NOW).push,
      ).toBe(true);
    },
  );

  it("horário ilegível, nulo ou no futuro ⇒ chamado novo", () => {
    for (const handoff_at of ["x", null, ago(-60_000)]) {
      expect(
        planHandoffAlert({ ...open(CHUVEIRO[0]), handoff_at }, CHUVEIRO[1], "high", NOW).push,
      ).toBe(true);
    }
  });
});

describe("o motivo soma e o cartão sai sozinho (M7.5.87)", () => {
  const CARD = "Decisão pendente: entrada antecipada";
  const KEY = "Como a hóspede retira a chave?";
  it("texto repetido não duplica; conversa devolvida à IA não ressuscita motivo antigo", () => {
    expect(planHandoffAlert(open(CHUVEIRO[0]), CHUVEIRO[0], "high", NOW).reason).toBe(CHUVEIRO[0]);
    expect(planHandoffAlert({ ...open(KEY), status: "ai" }, ALARME, "high", NOW).reason).toBe(ALARME);
  });
  it("o cartão vai por último, para o outro ponto aparecer", () => {
    expect(splitOpenProblems(planHandoffAlert(open(KEY), CARD, "high", NOW).reason)).toEqual([KEY, CARD]);
  });
  const row = (handoff_reason: string | null, status = "needs_human") => ({ status, handoff_at: ago(60_000), handoff_urgency: "high", handoff_reason });
  it.each<[string, ReturnType<typeof row>, string, Partial<ReturnType<typeof row>>]>([
    ["só o cartão", row(CARD), "released", { status: "ai", handoff_reason: null }],
    ["sem motivo gravado", row(null), "released", { status: "ai" }],
    ["cartão e a chave", row([KEY, CARD].join(OPEN_PROBLEM_SEPARATOR)), "still_waiting", { status: "needs_human", handoff_reason: KEY }],
    ["só a chave", row(KEY), "still_waiting", { status: "needs_human", handoff_reason: KEY }],
    ["já com um atendente", row(CARD, "assigned"), "not_queued", { status: "assigned", handoff_reason: CARD }],
  ])("%s", async (_n, state, result, after) => {
    const f = fakeDb(state);
    expect(await settleDecisionItem(f.client, "c1")).toBe(result);
    expect(state).toMatchObject(after);
  });
  it("motivo que entra no meio do caminho não é apagado", async () => {
    let once = true;
    const state = row(CARD);
    const f = fakeDb(state, { beforeUpdate: (r) => { if (once) { once = false; r.handoff_reason = [KEY, CARD].join(OPEN_PROBLEM_SEPARATOR); } } });
    expect(await settleDecisionItem(f.client, "c1")).toBe("still_waiting");
    expect(state).toMatchObject({ status: "needs_human", handoff_reason: KEY });
  });
});

/* ─────────── cliente falso com compare-and-swap ─────────── */
type Row = {
  status: string;
  handoff_at: string | null;
  handoff_urgency: string | null;
  handoff_reason: string | null;
};
function fakeDb(
  row: Row,
  opts: {
    beforeUpdate?: (row: Row) => void;
    always?: boolean;
    failRead?: boolean;
    failUpdate?: boolean;
  } = {},
) {
  const writes: Record<string, unknown>[] = [];
  const logs: string[] = [];
  const client = {
    from: () => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () =>
            opts.failRead
              ? { data: null, error: { message: "x" } }
              : { data: { ...row }, error: null },
        }),
      }),
      update: (vals: Record<string, unknown>) => {
        const conds: Array<(r: Row) => boolean> = [];
        const exec = () => {
          if (opts.beforeUpdate) {
            const f = opts.beforeUpdate;
            if (!opts.always) opts.beforeUpdate = undefined;
            f(row);
          }
          if (opts.failUpdate) return { data: null, error: { message: "x" } };
          if (!conds.every((c) => c(row))) return { data: [], error: null };
          Object.assign(row, vals);
          writes.push(vals);
          return { data: [{ id: "c1" }], error: null };
        };
        const get = (r: Row, col: string) => (r as unknown as Record<string, unknown>)[col] ?? null;
        const q = {
          eq: (col: string, v: unknown) =>
            col === "id" ? q : (conds.push((r) => get(r, col) === v), q),
          neq: (col: string, v: unknown) => (conds.push((r) => get(r, col) !== v), q),
          is: (col: string, v: unknown) => (conds.push((r) => get(r, col) === v), q),
          select: async () => exec(),
          then: (res: (v: unknown) => void) => res(exec()),
        };
        return q;
      },
    }),
  };
  return { client, writes, row, logs, log: (m: string) => logs.push(m) };
}

const fresh = (): Row => ({
  status: "ai",
  handoff_at: null,
  handoff_urgency: null,
  handoff_reason: null,
});

describe("applyHandoffAlert (gravação condicionada ao estado completo)", () => {
  it("chamado novo grava e avisa", async () => {
    const db = fakeDb(fresh());
    const p = await applyHandoffAlert(db.client, {
      conversationId: "c1",
      reason: CHUVEIRO[0],
      urgency: "high",
      now: () => NOW,
    });
    expect(p.push).toBe(true);
    expect(db.row).toMatchObject({
      status: "needs_human",
      handoff_reason: CHUVEIRO[0],
      handoff_urgency: "high",
    });
  });

  it("concorrência, mesmo problema, chamado JÁ aberto (handoff_at igual): o segundo replaneja e não avisa", async () => {
    const start = open(CHUVEIRO[0]) as Row;
    const db = fakeDb(start, {
      // o turno A grava antes (mesmo handoff_at, motivo novo)
      beforeUpdate: (r) => Object.assign(r, { handoff_reason: CHUVEIRO[1] }),
    });
    const p = await applyHandoffAlert(db.client, {
      conversationId: "c1",
      reason: CHUVEIRO[2],
      urgency: "high",
      now: () => NOW,
    });
    expect(p.push).toBe(false);
    expect(db.writes).toHaveLength(1);
    expect(splitOpenProblems(db.row.handoff_reason)).toEqual([CHUVEIRO[2], CHUVEIRO[1]]);
  });

  it("concorrência, dois problemas DIFERENTES do mesmo estado inicial: nenhum motivo se perde e o segundo avisa", async () => {
    const db = fakeDb(fresh(), {
      // o turno A (esgoto) abre o chamado entre a leitura e a gravação do turno B (chuveiro)
      beforeUpdate: (r) =>
        Object.assign(r, {
          status: "needs_human",
          handoff_at: ago(1000),
          handoff_urgency: "high",
          handoff_reason: ESGOTO[0],
        }),
    });
    const p = await applyHandoffAlert(db.client, {
      conversationId: "c1",
      reason: CHUVEIRO[0],
      urgency: "high",
      now: () => NOW,
    });
    expect(p.push).toBe(true);
    expect(splitOpenProblems(db.row.handoff_reason)).toEqual([CHUVEIRO[0], ESGOTO[0]]);
    expect(db.row.handoff_at).toBe(ago(1000));
  });

  it("concorrência, mesmo problema do mesmo estado inicial: só um push no total", async () => {
    const db = fakeDb(fresh(), {
      beforeUpdate: (r) =>
        Object.assign(r, {
          status: "needs_human",
          handoff_at: ago(1000),
          handoff_urgency: "high",
          handoff_reason: CHUVEIRO[0],
        }),
    });
    const p = await applyHandoffAlert(db.client, {
      conversationId: "c1",
      reason: CHUVEIRO[1],
      urgency: "high",
      now: () => NOW,
    });
    expect(p.push).toBe(false); // o turno A já avisou
    expect(splitOpenProblems(db.row.handoff_reason)).toEqual([CHUVEIRO[1], CHUVEIRO[0]]);
  });

  it("disputa esgotada: não grava por cima, avisa e registra", async () => {
    let n = 0;
    const db = fakeDb(open(ESGOTO[0]) as Row, {
      always: true,
      beforeUpdate: (r) => Object.assign(r, { handoff_reason: `${ESGOTO[0]} v${++n}` }),
    });
    const p = await applyHandoffAlert(db.client, {
      conversationId: "c1",
      reason: CHUVEIRO[0],
      urgency: "high",
      now: () => NOW,
      log: db.log,
    });
    expect(p.push).toBe(true);
    expect(db.writes).toHaveLength(0);
    expect(db.logs.join(" ")).toMatch(/disputas seguidas/);
  });

  it("leitura falhou com chamado aberto: avisa, mas não sobrescreve", async () => {
    const db = fakeDb(open(ESGOTO[0]) as Row, { failRead: true });
    const p = await applyHandoffAlert(db.client, {
      conversationId: "c1",
      reason: CHUVEIRO[0],
      urgency: "high",
      now: () => NOW,
      log: db.log,
    });
    expect(p.push).toBe(true);
    expect(db.row.handoff_reason).toBe(ESGOTO[0]);
    expect(db.logs.join(" ")).toMatch(/leitura do chamado falhou/);
  });

  it("leitura e gravação falharam: avisa e registra que o chamado não foi confirmado", async () => {
    const db = fakeDb(fresh(), { failRead: true, failUpdate: true });
    const p = await applyHandoffAlert(db.client, {
      conversationId: "c1",
      reason: CHUVEIRO[0],
      urgency: "high",
      now: () => NOW,
      log: db.log,
    });
    expect(p.push).toBe(true);
    expect(db.row.status).toBe("ai");
    expect(db.logs.join(" ")).toMatch(/gravação falhou.*fora da fila/);
  });

  it("leitura falhou e nenhuma linha atualizada: registra chamado não confirmado", async () => {
    const db = fakeDb(open(ESGOTO[0]) as Row, { failRead: true });
    await applyHandoffAlert(db.client, {
      conversationId: "c1",
      reason: CHUVEIRO[0],
      urgency: "high",
      now: () => NOW,
      log: db.log,
    });
    expect(db.logs.join(" ")).toMatch(/nenhuma linha atualizada/);
  });

  it("leitura falhou sem chamado aberto: abre o chamado e avisa", async () => {
    const db = fakeDb(fresh(), { failRead: true });
    const p = await applyHandoffAlert(db.client, {
      conversationId: "c1",
      reason: CHUVEIRO[0],
      urgency: "high",
      now: () => NOW,
      log: db.log,
    });
    expect(p.push).toBe(true);
    expect(db.row).toMatchObject({ status: "needs_human", handoff_reason: CHUVEIRO[0] });
  });

  it("gravação com erro: avisa e registra", async () => {
    const db = fakeDb(open(CHUVEIRO[0]) as Row, { failUpdate: true });
    const p = await applyHandoffAlert(db.client, {
      conversationId: "c1",
      reason: CHUVEIRO[1],
      urgency: "high",
      now: () => NOW,
      log: db.log,
    });
    expect(p.push).toBe(true);
    expect(db.logs).toHaveLength(1);
  });

  it("extra é gravado junto (chat do guia)", async () => {
    const db = fakeDb(fresh());
    await applyHandoffAlert(db.client, {
      conversationId: "c1",
      reason: ALARME,
      urgency: "normal",
      extra: { ai_paused: false },
      now: () => NOW,
    });
    expect(db.writes[0]).toMatchObject({ ai_paused: false, status: "needs_human" });
  });

  it("conversa assumida por atendente não é rebaixada", async () => {
    const db = fakeDb({
      status: "assigned",
      handoff_at: ago(1000),
      handoff_urgency: "high",
      handoff_reason: CHUVEIRO[0],
    });
    await applyHandoffAlert(db.client, {
      conversationId: "c1",
      reason: CHUVEIRO[1],
      urgency: "high",
      excludeAssigned: true,
      now: () => NOW,
    });
    expect(db.row.status).toBe("assigned");
    expect(db.writes).toHaveLength(0);
  });
});

describe("readOpenHandoff", () => {
  it("exceção ou cliente sem método ⇒ null", async () => {
    expect(await readOpenHandoff({}, "c1")).toBeNull();
  });
});

describe("ligação nos dois canais (Airbnb e chat do guia)", () => {
  it("a transferência comum grava pelo plano e só avisa quando o plano manda", () => {
    const src = fs.readFileSync("src/lib/guest-turn-handoff.server.ts", "utf8");
    expect(src).toMatch(/applyHandoffAlert\(/);
    expect(src).toMatch(/if \(!plan\.push\) return/);
    expect(src).toMatch(/urgency: plan\.urgency/);
  });
  it.each([
    ["src/lib/channex-messages.server.ts", /keepAssigned: true/],
    ["src/lib/guide-turn.server.ts", /extra: \{ ai_paused: false \}/],
  ])("%s transfere só pela função comum, com a opção do canal", (file, opt) => {
    const src = fs.readFileSync(file, "utf8");
    expect(src).toMatch(/alertTeam\(/);
    expect(src).toMatch(opt);
    expect(src).not.toMatch(/applyHandoffAlert\(|sendHandoffPush\(/);
    expect(src).not.toMatch(
      /handoff_at: new Date\(\)\.toISOString\(\),\n\s*\}\)\n\s*\.eq\("id", (p\.convId|conversationId)\)/,
    );
  });
});
