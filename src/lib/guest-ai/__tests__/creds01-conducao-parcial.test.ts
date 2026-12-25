/** M7.1-CREDS-01: a credencial falta e o resto da resposta segue. Sem IA, dados sintéticos. */
import { describe, expect, it } from "vitest";
import { CREDENTIAL_UNAVAILABLE_REASON } from "@/lib/guest-ai/credential-delivery";
import type { CredentialDecision } from "@/lib/guest-ai/orchestrator/contracts";
import {
  DECISION_FORMAT_SPEC,
  DECISION_FORMAT_SPEC_V8,
  parseDecisionText,
} from "@/lib/guest-ai/orchestrator/decision";
import { independentReply } from "@/lib/guest-ai/partial-reply";
import { requestGuestAiReply } from "@/lib/guest-ai/slot.server";
import { runTurnChain } from "@/lib/guest-ai/turn-chain";
import { projectOutcome } from "@/lib/guest-ai/turn/generate.server";
import { ctx, harness, turn, v6 } from "./helpers/b23-chain";

const A = "A portaria fica na entrada principal e o apartamento é o 22, no segundo andar.";
const B = "A senha da porta é [[valor:lock]].";
const C = "A sua vaga é a 14.";
const REPLY = `${A} ${B}\n\n${C}`;

describe("prova estrutural dos trechos", () => {
  it("junta os trechos na ordem e com a separação original, sem escrever nada", () => {
    expect(independentReply(REPLY, [A, C])).toBe(`${A}\n\n${C}`);
    expect(independentReply(REPLY, [A])).toBe(A);
    expect(independentReply(`${A}\n${C} ${B}`, [A, C])).toBe(`${A}\n${C}`);
    expect(independentReply(`${A} ${C} ${B}`, [A, C])).toBe(`${A} ${C}`);
  });
  it("aceita emoji depois do ponto e linha sem ponto final", () => {
    expect(independentReply(`Que bom que chegaram! 😊 ${C} ${B}`, [C])).toBe(C);
    expect(independentReply(`Vaga 14\n${B}`, ["Vaga 14"])).toBe("Vaga 14");
  });
  it("sem declaração não há parte provada", () => {
    for (const p of [undefined, [], [""], ["  "]]) expect(independentReply(REPLY, p)).toBeNull();
  });
  it("trecho com espaço de valor, marcador ou dado sensível derruba tudo", () => {
    expect(independentReply(REPLY, [A, B])).toBeNull();
    for (const x of ["O código é [[CREDENCIAIS]].", "O endereço é [[info:address]]."])
      expect(independentReply(`${A} ${x}`, [A, x])).toBeNull();
  });
  it("trecho que não está na resposta, repetido, fora de ordem ou sobreposto derruba tudo", () => {
    expect(independentReply(REPLY, ["A vaga é a 15."])).toBeNull();
    expect(independentReply(`${C} ${C} ${B}`, [C])).toBeNull();
    expect(independentReply(REPLY, [C, A])).toBeNull();
    expect(independentReply(REPLY, [A, A])).toBeNull();
  });
  it("pedaço de frase não vale: poderia inverter o sentido", () => {
    const t = `Por enquanto, não use o portão lateral. ${B}`;
    expect(independentReply(t, ["use o portão lateral."])).toBeNull();
    expect(
      independentReply(`Use o portão lateral só depois das 22h. ${B}`, ["Use o portão lateral"]),
    ).toBeNull();
  });
  it("frase que só apresenta o que viria depois não vale", () => {
    expect(independentReply(`Para entrar:\n${B}`, ["Para entrar:"])).toBeNull();
  });
});

const deliver = (independentParts?: unknown) => ({
  status: "deliver",
  items: [{ type: "lock" }],
  includeAccessInstructions: false,
  ...(independentParts === undefined ? {} : { independentParts }),
});

describe("contrato v8", () => {
  const parse = (credentialDecision: unknown) => {
    const r = parseDecisionText(
      JSON.stringify({
        ...v6({ credentialIntent: "would_deliver", reply: REPLY }),
        credentialDecision,
      }),
    );
    return r.ok ? r.decision.credentialDecision : null;
  };
  it("aceita os trechos; ausente ou malformado vira nenhum, sem recusar a resposta", () => {
    expect(parse(deliver([A, C]))?.independentParts).toEqual([A, C]);
    for (const bad of [
      undefined,
      "x",
      [1],
      {},
      null,
      Array.from({ length: 7 }, (_, i) => `T${i}.`),
    ]) {
      const d = parse(deliver(bad));
      expect(d?.status).toBe("deliver");
      expect(d?.independentParts).toBeUndefined();
    }
  });
  it("chave desconhecida continua recusada e, sem entrega, os trechos são ignorados", () => {
    expect(parse({ ...deliver(), extra: 1 })).toBeNull();
    expect(
      parse({ status: "none", items: [], includeAccessInstructions: false, independentParts: [A] })
        ?.independentParts,
    ).toBeUndefined();
  });
  it("só o formato v8 pede os trechos", () => {
    expect(DECISION_FORMAT_SPEC_V8).toContain('"independentParts"');
    expect(DECISION_FORMAT_SPEC).not.toContain("independentParts");
  });
});

describe("cadeia: a parte passa pelos mesmos validadores, com a credencial negada", () => {
  const catalog = {
    status: "ok",
    kinds: { wifi: true, lock: true, gate: false, pin: false, accessInstructions: false },
    extras: [],
  };
  const allowed = () => ({
    ...ctx({ credentialCatalog: catalog } as never),
    credentialPolicy: { decision: "allow", reason: "within_release_window" },
  });
  const run = async (
    reply: string,
    parts: string[],
    over: Record<string, unknown> = {},
    deps: Record<string, unknown> = {},
  ) => {
    const h = harness(
      {
        ...v6({ credentialIntent: "would_deliver", reply, ...over }),
        credentialDecision: deliver(parts),
      },
      { loadContext: async () => allowed() as never, ...deps },
    );
    return runTurnChain(
      {
        turn: turn(),
        traceId: "t",
        batch: null,
        retryNote: null,
        credentialDecision: true,
      } as never,
      h.deps,
    );
  };
  it("parte segura acompanha a resposta", async () => {
    expect(await run(REPLY, [A, C])).toMatchObject({
      kind: "reply",
      text: REPLY,
      textWithoutCredentials: `${A}\n\n${C}`,
    });
  });
  it("sem trecho declarado, a resposta sai como antes e sem parte", async () => {
    const r = await run(REPLY, []);
    expect(r.kind).toBe("reply");
    expect("textWithoutCredentials" in r).toBe(false);
  });
  it("trecho que promete a entrega não passa sem ela", async () => {
    const promise = "Vou te enviar a senha da porta agora.";
    const r = await run(`${promise} ${B}`, [promise], {
      commitments: ["enviar a senha"],
      commitmentKinds: ["credential_release"],
    });
    expect(r.kind).toBe("reply");
    expect("textWithoutCredentials" in r).toBe(false);
  });
  it("outro compromisso na resposta: o código não sabe onde ele está e não arrisca", async () => {
    const r = await run(REPLY, [A, C], {
      strategy: "answer_and_handoff",
      handoff: { needed: true, question: "Conferir a vaga?", urgency: "normal" },
      commitments: ["avisar a equipe"],
      commitmentKinds: ["team_relay"],
    });
    expect(r.kind).toBe("reply");
    expect("textWithoutCredentials" in r).toBe(false);
  });
  it("dizer que o acesso já está liberado não passa quando ele não foi entregue", async () => {
    const claim = "O seu acesso já está liberado.";
    const r = await run(`${claim} ${B}`, [claim], {
      commitments: ["acesso liberado"],
      commitmentKinds: ["credential_release"],
    });
    expect(r.kind).toBe("reply");
    expect("textWithoutCredentials" in r).toBe(false);
  });
  it("recusa ou falha do validador só na versão parcial derruba a parte, nunca a resposta", async () => {
    const isPart = (i: { decision: { credentialIntent: string } }) =>
      i.decision.credentialIntent === "none";
    for (const structural of [
      (i: never) =>
        isPart(i)
          ? { verdict: "block", blocks: ["reply_too_long"] }
          : { verdict: "pass", blocks: [] },
      (i: never) => {
        if (isPart(i)) throw new Error("x");
        return { verdict: "pass", blocks: [] };
      },
    ]) {
      const r = await run(REPLY, [A, C], {}, { validators: { structural } });
      expect(r).toMatchObject({ kind: "reply", text: REPLY });
      expect("textWithoutCredentials" in r).toBe(false);
    }
  });
  it("a parte chega à saída já no formato do canal", async () => {
    const r = await run(`**${A}** ${B}`, [`**${A}**`]);
    const p = projectOutcome(r, {
      surface: "airbnb",
      humanInCommand: null,
      reservationLinked: true,
    });
    expect(p.textWithoutCredentials).toBe(A);
  });
});

describe("envio ao hóspede", () => {
  const LOCK = "L-7731";
  const send = (o: {
    parts?: string | null;
    creds?: unknown;
    flag?: boolean;
    question?: string;
    catalogOk?: boolean;
    text?: string;
  }) =>
    requestGuestAiReply(
      { surface: "airbnb", conversationId: "c1", messageId: "m1", expectedOwnerId: "o1" },
      {
        env: { GUEST_AI_AUTONOMOUS: "on" },
        validate: async () => ({ propertyId: "p1", reservationId: "r1" }),
        pendingDecision: async () => false,
        humanActive: async () => false,
        generate: async () => ({
          status: "stored",
          state: "available",
          result: {
            text: o.text ?? REPLY,
            handoffNeeded: !!o.question,
            handoffUrgency: o.question ? "normal" : null,
            internalQuestion: o.question ?? null,
            formalChangeRequests: [],
            credentialDecision: deliver() as CredentialDecision,
            credentialDecisionFlagOn: o.flag ?? true,
            credentialCatalogOk: o.catalogOk ?? true,
            textWithoutCredentials: o.parts === undefined ? `${A}\n\n${C}` : o.parts,
          },
        }),
        outboundContext: async () => ({
          surface: "airbnb",
          credentials: o.creds ?? null,
          property: null,
          guideSlug: null,
        }),
      } as never,
    );

  it("credencial indisponível: a parte segura segue e a equipe recebe só a pendência, com urgência alta", async () => {
    const r = await send({});
    expect(r).toMatchObject({
      reply: `${A}\n\n${C}`,
      handoff: true,
      handoffReason: CREDENTIAL_UNAVAILABLE_REASON,
      handoffUrgency: "high",
    });
  });
  it("valor mascarado ou catálogo fora: mesma coisa, sem vazar a máscara", async () => {
    expect((await send({ creds: { lockCode: "[redacted]" } }))?.reply).toBe(`${A}\n\n${C}`);
    const r = await send({ creds: { lockCode: LOCK }, catalogOk: false });
    expect(r?.reply).toBe(`${A}\n\n${C}`);
    expect(JSON.stringify(r)).not.toContain(LOCK);
  });
  it("credencial disponível: resposta inteira, sem equipe, igual a antes", async () => {
    const r = await send({ creds: { lockCode: LOCK } });
    expect(r).toEqual(await send({ creds: { lockCode: LOCK }, parts: null }));
    expect(r).toMatchObject({ handoff: false });
    expect(r?.reply).toContain(LOCK);
  });
  it("sem parte provada: silêncio e equipe, como sempre", async () => {
    expect(await send({ parts: null })).toMatchObject({
      reply: "",
      handoff: true,
      handoffReason: CREDENTIAL_UNAVAILABLE_REASON,
      handoffUrgency: "high",
    });
  });
  it("a pergunta que a IA já tinha para a equipe não esconde a pendência da credencial", async () => {
    const r = await send({ question: "Confirmar a vaga?" });
    expect(r?.handoffReason).toBe(`Confirmar a vaga? ${CREDENTIAL_UNAVAILABLE_REASON}`);
    expect(r?.handoffUrgency).toBe("high");
  });
  it("parte com espaço de valor ou dado sensível nunca sai, mesmo que chegue até aqui", async () => {
    for (const parts of [B, "O endereço é [[info:address]]."])
      expect(await send({ parts })).toMatchObject({ reply: "", handoff: true });
  });
  it("chave desligada: a parte é ignorada", async () => {
    expect(await send({ flag: false, text: `${A} [[CREDENCIAIS]]` })).toMatchObject({
      reply: "",
      handoff: true,
    });
  });
});
