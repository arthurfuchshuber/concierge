/**
 * M7.5.30 — o tipo do pedido é o que a IA declarou; o código confere fatos e não reclassifica por palavras.
 * Dados sintéticos; mutantes em tools/m7530-mutantes.mjs.
 */
import { describe, expect, it, vi } from "vitest";
import { buildDecisionQuestion, stayTimeFact, writtenTimes } from "@/lib/guest-ai-decision";
import {
  openHumanDecision,
  type DecisionDb,
  type DecisionJudgment,
} from "@/lib/guest-ai-decision.server";
import type { AccessMethod } from "@/lib/guest-ai/data/credentials.server";
import { requestGuestAiReply } from "@/lib/guest-ai/slot.server";

type Opts = {
  reservation?: string | null;
  granted?: string | null;
  otherArrival?: boolean;
  rpc?: string;
  access?: AccessMethod;
};
async function open(texts: string[], declared: string[], o: Opts = {}) {
  const reservation = o.reservation === undefined ? "r1" : o.reservation;
  const rows: Record<string, Array<Record<string, unknown>>> = {
    property_chat_conversations: [
      { id: "c1", property_id: "p1", guest_name: "Hóspede Exemplo", reservation_id: reservation },
    ],
    properties: [
      {
        id: "p1",
        owner_id: "t1",
        checkin_time: "15:00",
        checkin_time_max: "22:00",
        checkout_time: "11:00",
      },
    ],
    guest_arrival_status: [
      { reservation_id: "r1", kind: "checkout", late_checkout_time: o.granted ?? null },
    ],
    property_reservations: [
      {
        id: "r1",
        property_id: "p1",
        checkin_date: "2026-12-20",
        checkout_date: "2026-12-23",
        status: "confirmed",
      },
      ...(o.otherArrival
        ? [
            {
              id: "r2",
              property_id: "p1",
              checkin_date: "2026-12-23",
              checkout_date: "2026-12-26",
              status: "confirmed",
            },
          ]
        : []),
    ],
    property_chat_messages: texts
      .map((content, i) => ({
        id: `m${i + 1}`,
        conversation_id: "c1",
        content,
        sender_type: "guest",
        created_at: `2026-12-24T15:30:${10 + i * 5}Z`,
      }))
      .reverse(),
  };
  const cards: Array<Record<string, unknown>> = [];
  const db = {
    from(table: string) {
      const f: Array<(r: Record<string, unknown>) => boolean> = [];
      const match = () => (rows[table] ?? []).filter((r) => f.every((t) => t(r)));
      const q: Record<string, unknown> = {
        select: () => q,
        gte: () => q,
        lte: () => q,
        gt: () => q,
        in: () => q,
        order: () => q,
        eq: (k: string, v: unknown) => (f.push((r) => r[k] === v), q),
        neq: (k: string, v: unknown) => (f.push((r) => r[k] !== v), q),
        limit: async () => ({ data: match(), error: null }),
        maybeSingle: async () => ({ data: match()[0] ?? null, error: null }),
      };
      return q;
    },
    rpc: async (_fn: string, args: Record<string, unknown>) => (
      cards.push(args),
      // o banco só recusa por cartão pendente quando ele existe
      o.rpc === "pending_exists" && ((rows as Record<string, unknown[]>)["guest_ai_human_decisions"] = [{ id: "d0", conversation_id: "c1", kind: args["p_kind"], options: args["p_options"], status: "pending" }]),
      { data: { result: o.rpc ?? "opened", id: "d1" }, error: null }
    ),
  } as unknown as DecisionDb;
  const notes: DecisionJudgment[] = [];
  const accessMethod = vi.fn(async () => o.access ?? ("in_person" as const));
  const r = await openHumanDecision(
    {
      conversationId: "c1",
      triggerMessageId: `m${texts.length}`,
      formalChangeRequests: declared,
      internalQuestion: null,
    },
    { db, accessMethod, record: async (j) => void notes.push(j) },
  );
  return {
    r,
    cards,
    note: notes[0],
    notes,
    accessMethod,
    text: String(cards[0]?.["p_question_text"] ?? ""),
  };
}

describe("o tipo é da IA", () => {
  it("palavras de outro pedido não trocam o tipo declarado", async () => {
    expect((await open(["Queria entrar mais cedo"], ["late_checkout"])).r).toMatchObject({
      opened: true,
      kind: "late_checkout",
    });
    expect((await open(["Dá para sair às 14h?"], ["early_checkin"])).r).toMatchObject({
      opened: true,
      kind: "early_checkin",
    });
    expect((await open(["Consigo sair às 14h?"], ["other_conditions"])).r).toMatchObject({
      opened: true,
      kind: "operational_concession",
    });
  });
  it("palavras que o código não conhece (outro idioma) não impedem o pedido", async () => {
    const x = await open(
      ["Pourrions-nous garder la chambre un peu plus longtemps ?"],
      ["late_checkout"],
    );
    expect(x.r).toMatchObject({ opened: true, kind: "late_checkout" });
    expect(x.text).toContain("Pourrions-nous garder");
  });
  it("os dois pedidos declarados juntos ⇒ um cartão só, sem afirmar de qual é a hora", async () => {
    const x = await open(
      ["Posso entrar mais cedo e sair às 14h?"],
      ["late_checkout", "early_checkin"],
      { otherArrival: true },
    );
    expect(x.r).toMatchObject({ opened: true, kind: "operational_concession" });
    expect(x.cards).toHaveLength(1);
    expect(x.text).not.toContain("14h00");
    expect(x.text).toContain("Há entrada de outro hóspede no dia da saída");
  });
});

describe("o código confere fatos", () => {
  it("sem reserva não há exceção de estadia, sozinha ou em dupla", async () => {
    for (const d of [["late_checkout"], ["early_checkin"], ["late_checkout", "early_checkin"]]) {
      const x = await open(["Posso sair às 14h?"], d, { reservation: null });
      expect(x.r).toEqual({ opened: false, code: "not_an_exception" });
      expect(x.note).toMatchObject({ forwarded: null, blockedBy: "sem_reserva" });
    }
  });
  it("único horário escrito dentro do oficial contradiz a exceção", async () => {
    for (const [t, d] of [
      ["Chegamos às 18h", "early_checkin"],
      ["Chegamos 18h, isso, 18:00", "early_checkin"],
      ["Chegamos às 18h. Na saída, queria ficar até mais tarde", "early_checkin"],
      ["Saímos às 10h", "late_checkout"],
    ] as const) {
      const x = await open([t], [d]);
      expect(x.r, t).toEqual({ opened: false, code: "not_an_exception" });
      expect(x.note).toMatchObject({
        declared: [d],
        forwarded: null,
        blockedBy: "dentro_do_horario_oficial",
      });
    }
  });
  it("citar o horário oficial ao pedir flexibilidade não derruba o pedido nem vira horário do cartão", async () => {
    for (const t of [
      "O check-in é às 15h, posso entrar mais cedo?",
      "O check-in é às 15h. Posso entrar mais cedo?",
    ]) {
      const x = await open([t], ["early_checkin"]);
      expect(x.r, t).toMatchObject({ opened: true, kind: "early_checkin" });
      expect(x.text).toMatch(/entrar mais cedo/);
      expect(x.text).not.toMatch(/pede entrada às/);
      expect(JSON.stringify(x.cards[0]!["p_options"])).not.toContain('"time"');
    }
  });
  it("já concedido impede o cartão; saída tardia com hóspede entrando no dia também (M7.5.71), com o fato registrado", async () => {
    const a = await open(["Posso sair às 14h?"], ["late_checkout"], { granted: "13:00" });
    expect(a.r).toMatchObject({ opened: false, code: "already_authorized" });
    expect(a.note?.blockedBy).toBe("ja_concedido");
    const b = await open(["Posso sair às 14h?"], ["late_checkout"], { otherArrival: true });
    expect(b.r).toMatchObject({ opened: false, code: "same_day_turnover" });
    expect(b.note?.blockedBy).toBe("entrada_no_dia_da_saida");
    const c = await open(["Posso sair às 14h?"], ["late_checkout"], { rpc: "pending_exists" });
    expect(c.r).toMatchObject({ opened: false, code: "pending_exists" });
    expect(c.note).toMatchObject({ forwarded: null, blockedBy: "decisao_ja_aberta" });
  });
});

describe("horário no cartão: só com UM valor escrito", () => {
  it("um valor, mesmo repetido em formatos diferentes ⇒ aparece e vai na opção de aprovar", async () => {
    const x = await open(["Posso sair às 14h?", "14:00 mesmo"], ["late_checkout"]);
    expect(x.text).toContain("**14h00**");
    expect(JSON.stringify(x.cards[0]!["p_options"])).toContain('"time":"14:00"');
  });
  it("dois valores, nenhum, faixa, duração ou complemento ⇒ mostra a fala, sem afirmar", async () => {
    for (const t of [
      "Posso sair às 14h ou às 16h?",
      "Posso sair mais tarde?",
      "Dá para sair entre 15 e 16h?",
      "Podemos ficar mais 3 horas?",
      "Posso sair às 2 da tarde?",
      "Posso sair às 13h e meia?",
      "Posso sair às 2?",
    ]) {
      const x = await open([t], ["late_checkout"]);
      expect(x.r, t).toMatchObject({ opened: true, kind: "late_checkout" });
      expect(x.text, t).toContain(t.slice(0, 20));
      expect(x.text, t).not.toMatch(/pede saída às/);
      expect(JSON.stringify(x.cards[0]!["p_options"]), t).not.toContain('"time"');
    }
  });
  it("leitura do que está escrito", () => {
    const t = (s: string) => writtenTimes([s]);
    expect(t("Somos 4 hóspedes, dia 23/12 às 14h")).toEqual({ times: ["14:00"], doubt: false });
    expect(t("no dia 10 às 14h30")).toEqual({ times: ["14:30"], doubt: false });
    expect(t("chegamos após as 23")).toEqual({ times: ["23:00"], doubt: false });
    expect(t("around 1:30 pm")).toEqual({ times: ["13:30"], doubt: false });
    expect(t("meio-dia")).toEqual({ times: ["12:00"], doubt: false });
    expect(t("15-16h").doubt).toBe(true);
    expect(t("chego em 2h").doubt).toBe(true);
    expect(t("portaria 24h, 220v, apto 105").times).toEqual([]);
  });
  it("sem horário oficial cadastrado, nada é concluído contra o pedido", () => {
    expect(stayTimeFact("late_checkout", ["sair às 10h"], { officialCheckout: null })).toEqual({
      time: "10:00",
      withinOfficial: false,
    });
  });
  it("os avisos de outro hóspede cabem no cartão mesmo com fala longa", () => {
    const base = {
      guestName: "Ana",
      time: null,
      officialCheckout: "11:00",
      officialCheckin: "15:00",
      sameDayArrival: true,
      sameDayDeparture: true,
      internalQuestion: null,
      guestMessage: "palavra ".repeat(60),
    };
    const both = buildDecisionQuestion({ ...base, kind: "operational_concession", both: true });
    expect(both).toContain("no dia da entrada.");
    expect(both).toContain("no dia da saída.");
    expect(buildDecisionQuestion({ ...base, kind: "early_checkin" })).toContain(
      "Há saída de outro hóspede no mesmo dia.",
    );
    expect(buildDecisionQuestion({ ...base, kind: "late_checkout" })).toContain(
      "Há entrada no mesmo dia.",
    );
    // calendário ilegível: a dúvida vai escrita no cartão, inteira, e nunca parece dia livre
    const blind = { ...base, sameDayArrival: null, sameDayDeparture: null };
    const text = (kind: "late_checkout" | "early_checkin" | "operational_concession", both = false) =>
      buildDecisionQuestion({ ...blind, kind, both });
    expect(text("late_checkout")).toContain("**Não foi possível confirmar se há entrada no mesmo dia.**");
    expect(text("early_checkin")).toContain("**Não foi possível confirmar se há saída no mesmo dia.**");
    expect(text("operational_concession", true)).toContain("**Não confirmado se há saída no dia da entrada.**");
    expect(text("operational_concession", true)).toContain("**Não confirmado se há entrada no dia da saída.**");
  });
});

describe("Pilar 4.4 · chegada tardia com acesso autônomo não abre cartão", () => {
  const LATE = "Vamos chegar depois das 23h";
  const approve = (x: Awaited<ReturnType<typeof open>>) =>
    (x.cards[0]?.["p_options"] as Array<{ id: string; label: string }>).find(
      (o) => o.id === "approve",
    )?.label;
  it("autônomo ⇒ sem cartão, qualquer que seja o rótulo da IA", async () => {
    for (const [t, d] of [
      [LATE, "other_conditions"],
      [LATE, "early_checkin"],
      ["Vamos chegar de madrugada", "early_checkin"],
    ] as const) {
      const x = await open([t], [d], { access: "autonomous" });
      expect(x.r, `${t} ${d}`).toEqual({ opened: false, code: "autonomous_late_arrival" });
      expect(x.cards).toEqual([]);
      expect(x.note?.blockedBy).toBe("acesso_autonomo");
    }
  });
  it("presencial, incerto ou autônomo sem código cadastrado ⇒ cartão próprio de recepção tardia", async () => {
    for (const access of ["in_person", "unknown", "autonomous_unconfigured"] as const) {
      const x = await open([LATE], ["other_conditions"], { access });
      expect(x.r, access).toMatchObject({ opened: true, kind: "operational_concession" });
      expect(approve(x)).toBe("Receber Mais Tarde");
      expect(x.text).toBe(
        "Hóspede avisa que vai chegar por volta das **23h00**, sendo o limite de check-in às **22h00**.",
      );
    }
  });
  it("sem UM horário escrito, o cartão próprio não afirma horário", async () => {
    for (const t of ["Vamos chegar de madrugada", "Vamos chegar depois das 23h, talvez às 23h30"]) {
      const x = await open([t], ["other_conditions"]);
      expect(approve(x), t).toBe("Receber Mais Tarde");
      expect(x.text).toContain("vai chegar depois do horário, sendo o limite");
    }
  });
  it("chegada dentro da janela, outro pedido junto ou os dois pedidos ⇒ não é o cartão de recepção tardia", async () => {
    for (const [t, d] of [
      ["Vamos chegar às 18h, posso receber uma visita?", ["other_conditions"]],
      [`${LATE}. E queria sair às 14h`, ["other_conditions"]],
      [LATE, ["late_checkout", "early_checkin"]],
    ] as const) {
      const x = await open([t], [...d]);
      expect(x.r, t).toMatchObject({ opened: true });
      expect(approve(x), t).not.toBe("Receber Mais Tarde");
    }
  });
  it("rotulada como entrada antecipada ⇒ o horário contradiz, sem cartão", async () => {
    for (const access of ["in_person", "autonomous_unconfigured"] as const)
      expect((await open([LATE], ["early_checkin"], { access })).cards).toEqual([]);
  });
  it("com outro pedido junto, a chegada tardia não derruba o cartão", async () => {
    const x = await open([`${LATE}. E queria sair às 14h`], ["other_conditions"], {
      access: "autonomous",
    });
    expect(x.r).toMatchObject({ opened: true });
    expect(x.accessMethod).not.toHaveBeenCalled();
    expect(
      (await open([LATE], ["late_checkout"], { access: "autonomous" })).accessMethod,
    ).not.toHaveBeenCalled();
  });
});

describe("registro do julgamento", () => {
  it("um registro por pedido, só com enumerações e ids, nunca a fala", async () => {
    const x = await open(["Posso sair às 14h? frase-secreta"], ["late_checkout"]);
    expect(x.notes).toEqual([
      {
        tenantId: "t1",
        propertyId: "p1",
        conversationId: "c1",
        messageId: "m1",
        declared: ["late_checkout"],
        forwarded: "late_checkout",
        blockedBy: null,
        planB: false,
      },
    ]);
  });
});

describe("declaração ilegível do modelo não é 'sem exceção'", () => {
  const run = (formalChangeRequests: unknown) =>
    requestGuestAiReply(
      { surface: "airbnb", conversationId: "c1", messageId: "m1", expectedOwnerId: "o1" },
      {
        env: { GUEST_AI_AUTONOMOUS: "on" },
        validate: async () => ({ propertyId: "p1", reservationId: "r1" }),
        humanActive: async () => false,
        loadBurst: async () => ["O chuveiro não esquenta"],
        generate: async () => ({
          status: "stored",
          suggestionId: "s1",
          state: "available",
          result: {
            text: "Olá!",
            handoffNeeded: false,
            handoffUrgency: null,
            internalQuestion: null,
            formalChangeRequests,
          },
        }),
      } as never,
    );
  it("ausente, texto solto ou tipo desconhecido ⇒ plano B, sem texto ao hóspede", async () => {
    for (const bad of [undefined, null, "late_checkout", ["late_checkout", "xyz"], [1]])
      expect(await run(bad), JSON.stringify(bad)).toMatchObject({
        reply: "",
        handoff: true,
        handoffReason: expect.stringContaining("A IA não conseguiu responder"),
      });
    expect(await run([])).toMatchObject({ reply: "Olá!", handoff: false });
  });
});
