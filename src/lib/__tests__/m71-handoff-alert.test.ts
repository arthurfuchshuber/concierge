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

  it("mesmo problema, mesma urgência ⇒ sem push; mantém horário; motivo atualizado", () => {
    const prev = open(CHUVEIRO[0]);
    const p = planHandoffAlert(prev, CHUVEIRO[1], "high", NOW);
    expect(p).toMatchObject({
      push: false,
      sameProblem: true,
      urgency: "high",
      handoffAt: prev.handoff_at,
      reason: CHUVEIRO[1],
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
    expect(splitOpenProblems(prev!.handoff_reason)).toEqual([CHUVEIRO[3]]);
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

  it("mesmo problema de um chamado com vários: atualiza só aquele e mantém os outros", () => {
    const reason = [CHUVEIRO[0], ESGOTO[0]].join(OPEN_PROBLEM_SEPARATOR);
    const p = planHandoffAlert(open(reason), ESGOTO[1], "high", NOW);
    expect(p.push).toBe(false);
    expect(splitOpenProblems(p.reason)).toEqual([ESGOTO[1], CHUVEIRO[0]]);
  });

  it("motivo acumulado respeita o limite tirando os mais antigos", () => {
    const longo = (n: number) => `Problema ${n} ${"x".repeat(400)} palavra${n}unica`;
    let prev = open(longo(1));
    for (let n = 2; n <= 5; n++) {
      const p = planHandoffAlert(prev, longo(n), "high", NOW);
      prev = { ...prev, handoff_reason: p.reason };
    }
    expect(prev.handoff_reason.length).toBeLessThanOrEqual(MAX_HANDOFF_REASON_CHARS);
    expect(splitOpenProblems(prev.handoff_reason)[0]).toContain("palavra5unica");
  });

  it("urgência nunca é rebaixada num chamado aberto", () => {
    expect(planHandoffAlert(open(CHUVEIRO[0], "high"), CHUVEIRO[1], "normal", NOW)).toMatchObject({
      push: false,
      urgency: "high",
    });
  });

  it("chamado fora da janela ⇒ chamado novo", () => {
    const p = planHandoffAlert(
      open(CHUVEIRO[0], "high", OPEN_HANDOFF_WINDOW_MS + 1),
      CHUVEIRO[1],
      "high",
      NOW,
    );
    expect(p).toMatchObject({ push: true, sameOpenHandoff: false, reason: CHUVEIRO[1] });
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

/* ─────────── cliente falso com compare-and-swap ─────────── */
type Row = {
  status: string;
  handoff_at: string | null;
  handoff_urgency: string | null;
  handoff_reason: string | null;
};
function fakeDb(
  row: Row,
  opts: { beforeUpdate?: (row: Row) => void; failRead?: boolean; failUpdate?: boolean } = {},
) {
  const writes: Record<string, unknown>[] = [];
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
            opts.beforeUpdate = undefined;
            f(row);
          }
          if (opts.failUpdate) return { data: null, error: { message: "x" } };
          if (!conds.every((c) => c(row))) return { data: [], error: null };
          Object.assign(row, vals);
          writes.push(vals);
          return { data: [{ id: "c1" }], error: null };
        };
        const q = {
          eq: (col: string, v: unknown) =>
            col === "id" ? q : (conds.push((r) => (r as never)[col] === v), q),
          neq: (col: string, v: unknown) => (conds.push((r) => (r as never)[col] !== v), q),
          is: (col: string, v: unknown) => (conds.push((r) => (r as never)[col] === v), q),
          select: async () => exec(),
          then: (res: (v: unknown) => void) => res(exec()),
        };
        return q;
      },
    }),
  };
  return { client, writes, row };
}

describe("applyHandoffAlert (gravação condicionada)", () => {
  it("chamado novo grava e avisa", async () => {
    const db = fakeDb({
      status: "ai",
      handoff_at: null,
      handoff_urgency: null,
      handoff_reason: null,
    });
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

  it("turnos simultâneos do mesmo problema: o segundo vê a gravação do primeiro e não avisa de novo", async () => {
    const db = fakeDb(
      { status: "ai", handoff_at: null, handoff_urgency: null, handoff_reason: null },
      {
        // outro turno grava o chamado entre a leitura e a gravação deste
        beforeUpdate: (r) =>
          Object.assign(r, {
            status: "needs_human",
            handoff_at: ago(1000),
            handoff_urgency: "high",
            handoff_reason: CHUVEIRO[0],
          }),
      },
    );
    const p = await applyHandoffAlert(db.client, {
      conversationId: "c1",
      reason: CHUVEIRO[1],
      urgency: "high",
      now: () => NOW,
    });
    expect(p.push).toBe(false);
    expect(db.row.handoff_reason).toBe(CHUVEIRO[1]);
    expect(db.row.handoff_at).toBe(ago(1000));
  });

  it("extra é gravado junto (chat do guia)", async () => {
    const db = fakeDb({
      status: "ai",
      handoff_at: null,
      handoff_urgency: null,
      handoff_reason: null,
    });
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

  it("leitura ou gravação falhou ⇒ avisa (na dúvida)", async () => {
    const a = fakeDb(open(CHUVEIRO[0]) as Row, { failRead: true });
    expect(
      (
        await applyHandoffAlert(a.client, {
          conversationId: "c1",
          reason: CHUVEIRO[1],
          urgency: "high",
          now: () => NOW,
        })
      ).push,
    ).toBe(true);
    const b = fakeDb(open(CHUVEIRO[0]) as Row, { failUpdate: true });
    expect(
      (
        await applyHandoffAlert(b.client, {
          conversationId: "c1",
          reason: CHUVEIRO[1],
          urgency: "high",
          now: () => NOW,
        })
      ).push,
    ).toBe(true);
  });
});

describe("readOpenHandoff", () => {
  it("exceção ou cliente sem método ⇒ null", async () => {
    expect(await readOpenHandoff({}, "c1")).toBeNull();
  });
});

describe("ligação nos dois canais (Airbnb e chat do guia)", () => {
  it.each([
    ["src/lib/channex-messages.server.ts", /if \(plan\.push\) try \{/, /excludeAssigned: true/],
    [
      "src/routes/api/public/guide-chat.ts",
      /if \(!body\.demo && plan\.push\) try \{/,
      /extra: \{ ai_paused: false \}/,
    ],
  ])("%s grava pelo plano e só avisa quando o plano manda", (file, gate, opt) => {
    const src = fs.readFileSync(file, "utf8");
    expect(src).toMatch(/applyHandoffAlert\(/);
    expect(src).toMatch(gate);
    expect(src).toMatch(opt);
    expect(src).toMatch(/urgency: plan\.urgency/);
    expect(src).not.toMatch(
      /handoff_at: new Date\(\)\.toISOString\(\),\n\s*\}\)\n\s*\.eq\("id", (p\.convId|conversationId)\)/,
    );
  });
});
