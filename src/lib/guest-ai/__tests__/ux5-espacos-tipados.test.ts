/**
 * UX-5 (PR 2): a IA escreve a frase e põe um espaço no lugar de cada dado; o código confere e coloca só o valor.
 * Valores sintéticos. Nenhum caso aqui julga estilo: resposta longa ou com lista precisa PASSAR.
 */
import { describe, expect, it } from "vitest";
import { extraIdFor } from "@/lib/guest-ai/credential-catalog";
import { insideBold } from "@/lib/guest-ai/credential-delivery";
import { slotProblems } from "@/lib/guest-ai/credential-slots";
import type { CredentialDecision } from "@/lib/guest-ai/orchestrator/contracts";
import { resolveOutboundText } from "@/lib/guest-ai/outbound-text";
import { formatForChannel } from "@/lib/guest-ai/turn/channel-format";
import { runTurnChain } from "@/lib/guest-ai/turn-chain";
import { ctx as chainCtx, harness, turn as chainTurn, v6 } from "./helpers/b23-chain";

const SAFE_ID = extraIdFor("custom:cred:cofre");
const CREDS = {
  lockCode: "L-7731",
  gateCode: "G-5502",
  pinCode: "P-9013",
  wifiPassword: "W-4488fi",
  accessInstructions: "Entre pela portaria.\nSuba ao segundo andar.",
  extras: [{ label: "Cofre", value: "C-6120", key: "custom:cred:cofre" }],
};
const deliver = (items: CredentialDecision["items"]): CredentialDecision => ({ status: "deliver", items });
const WIFI = deliver([{ type: "wifi" }]);
const SURFACES = ["airbnb", "whatsapp", "guide_chat"] as const;
const send = (
  text: string,
  decision: CredentialDecision | null,
  creds: unknown = CREDS,
  surface: (typeof SURFACES)[number] = "airbnb",
) =>
  resolveOutboundText(
    formatForChannel(text, surface),
    { surface, credentials: creds as never, property: null, guideSlug: null },
    { decision },
  );
const refused = (r: ReturnType<typeof send>) => {
  expect(r).toMatchObject({ needsHandoff: true, credentialsDelivered: false });
  for (const v of ["L-7731", "G-5502", "P-9013", "W-4488fi", "C-6120", "portaria"])
    expect(r.text).not.toContain(v);
  expect(r.text).not.toMatch(/\[\[|valor:|[\uE000\uE001]/);
};

describe("a frase é da IA; o código só coloca o valor", () => {
  it("um item: a frase sai exatamente como foi escrita, sem rótulo", () => {
    expect(send("A senha da rede é [[valor:wifi]]. Qualquer aparelho conecta.", WIFI)).toEqual({
      text: "A senha da rede é W-4488fi. Qualquer aparelho conecta.",
      needsHandoff: false,
      credentialsDelivered: true,
    });
  });
  it("vários itens, cada um no seu ponto da frase, inclusive o extra do cadastro", () => {
    const d = deliver([{ type: "gate" }, { type: "extra", id: SAFE_ID }]);
    expect(
      send(
        `Abra o portão com [[valor:gate]] e pegue a chave no cofre, que abre com [[valor:extra:${SAFE_ID}]].`,
        d,
      ).text,
    ).toBe("Abra o portão com G-5502 e pegue a chave no cofre, que abre com C-6120.");
  });
  it("destaque de cada canal, sem duplicar o que a IA já destacou", () => {
    for (const t of [
      "É [[valor:wifi]].",
      "É **[[valor:wifi]]**.",
      "É *[[valor:wifi]]*.",
      "É `[[valor:wifi]]`.",
    ]) {
      expect(send(t, WIFI, CREDS, "airbnb").text).toBe("É W-4488fi.");
      expect(send(t, WIFI, CREDS, "whatsapp").text).toBe("É *W-4488fi*.");
      expect(send(t, WIFI, CREDS, "guide_chat").text).toBe("É **W-4488fi**.");
    }
  });
  it("frase inteira já destacada pela IA: o valor não ganha destaque de novo", () => {
    expect(send("*Wi-Fi: [[valor:wifi]]*", WIFI, CREDS, "whatsapp").text).toBe("*Wi-Fi: W-4488fi*");
    expect(send("**Wi-Fi: [[valor:wifi]]**", WIFI, CREDS, "guide_chat").text).toBe("Wi-Fi: **W-4488fi**");
    // destaque que já fechou antes não conta
    expect(send("*Wi-Fi:* [[valor:wifi]]", WIFI, CREDS, "whatsapp").text).toBe("*Wi-Fi:* *W-4488fi*");
  });
  it("vários espaços e trechos destacados: cada valor segue só o trecho em que está", () => {
    const d = deliver([{ type: "wifi" }, { type: "lock" }]);
    const w = (t: string, dd = WIFI) => send(t, dd, CREDS, "whatsapp").text;
    expect(w("*Rede: [[valor:wifi]]* e *porta: [[valor:lock]]*", d)).toBe("*Rede: W-4488fi* e *porta: L-7731*");
    expect(w("*Rede: [[valor:wifi]]* e porta [[valor:lock]]", d)).toBe("*Rede: W-4488fi* e porta *L-7731*");
    expect(w("*Rede:* [[valor:wifi]] *Porta:* [[valor:lock]]", d)).toBe("*Rede:* *W-4488fi* *Porta:* *L-7731*");
    expect(w("*Rede* [[valor:wifi]] *agora*")).toBe("*Rede* *W-4488fi* *agora*");
  });
  it("asterisco de lista não é destaque", () => {
    const t = "* senha [[valor:wifi]] *agora*";
    expect(insideBold(t, t.indexOf("[["), "[[valor:wifi]]".length)).toBe(false);
  });
  it("o valor chega intacto: símbolos, espaços e pontuação da própria senha", () => {
    for (const v of ["a  b", "$&$1", "x_y*z", "fim.", "[casa]9"])
      expect(send("É [[valor:wifi]] mesmo", WIFI, { ...CREDS, wifiPassword: v }).text).toBe(
        `É ${v} mesmo`,
      );
  });
});

describe("estilo nunca trava a entrega", () => {
  it("resposta longa, com lista e palavra gasta, passa nos três canais", () => {
    const longa = `Olá! Qualquer dúvida, estou à disposição.\n\n${"- um lugar bom para jantar aqui perto\n".repeat(25)}\nA rede abre com [[valor:wifi]].`;
    for (const s of SURFACES) {
      const r = send(longa, WIFI, CREDS, s);
      expect(r.needsHandoff).toBe(false);
      expect(r.text).toContain("W-4488fi");
      expect(r.text).toContain("à disposição");
      expect(r.text.match(/jantar/g)).toHaveLength(25);
    }
  });
  it("sem credencial, texto com colchetes comuns passa sem mudança", () => {
    const t = "A vaga é a [12], ao lado do elevador.";
    expect(send(t, { status: "none", items: [] })).toEqual({
      text: t,
      needsHandoff: false,
      credentialsDelivered: false,
    });
  });
});

describe("o que não fecha não sai", () => {
  const cases: Array<[string, string, CredentialDecision | null, string]> = [
    ["espaço sem item", "É [[valor:wifi]] e [[valor:lock]].", WIFI, "slot_without_item"],
    ["item trocado", "É [[valor:lock]].", WIFI, "slot_without_item"],
    ["item sem espaço", "A senha da rede é", WIFI, "item_without_slot"],
    ["procedimento não é um dado para colar", "É [[valor:wifi]]. [[valor:acesso]]", WIFI, "slot_malformed"],
    ["espaço repetido", "É [[valor:wifi]], repito, [[valor:wifi]].", WIFI, "slot_duplicated"],
    ["espaço desconhecido", "É [[valor:wifi]] [[valor:garagem]].", WIFI, "slot_malformed"],
    ["espaço mal escrito", "É [valor:wifi].", WIFI, "slot_malformed"],
    ["marcador antigo", "É [[valor:wifi]] [[CREDENCIAIS]].", WIFI, "marker_mixed"],
    [
      "valor oculto copiado do histórico",
      "É [[valor:wifi]], porta [segredo removido].",
      WIFI,
      "masked_value",
    ],
    [
      "pergunta com espaço",
      "É [[valor:wifi]]?",
      { status: "ask", items: [] },
      "slot_without_delivery",
    ],
    ["sem decisão", "É [[valor:wifi]].", null, "slot_without_delivery"],
  ];
  for (const [name, text, d, code] of cases)
    it(name, () => {
      expect(slotProblems(text, d)).toContain(code);
      refused(send(text, d));
    });
  it("um item sem valor (ausente, oculto no cadastro ou negado) segura a entrega inteira", () => {
    const d = deliver([{ type: "wifi" }, { type: "lock" }]);
    const t = "Rede [[valor:wifi]], porta [[valor:lock]].";
    for (const c of [null, { ...CREDS, lockCode: null }, { ...CREDS, lockCode: "[redacted]" }])
      refused(send(t, d, c));
  });
  it("valor com cara de marcador não é lido de novo nem sai cortado", () => {
    for (const v of ["[[valor:lock]]", "x[[info:lock-code]]", "{{a}}"])
      refused(send("É [[valor:wifi]].", WIFI, { ...CREDS, wifiPassword: v }));
  });
  it("[[info:...]] de credencial junto de uma entrega válida derruba tudo", () => {
    refused(send("Rede [[valor:wifi]], porta [[info:lock-code]].", WIFI));
  });
  it("sinais internos escritos pela IA não viram lugar de valor", () => {
    expect(send("A \uE0000\uE001 é [[valor:wifi]].", WIFI).text).toBe("A 0 é W-4488fi.");
  });
});

describe("cadeia do turno", () => {
  const catalog = () =>
    chainCtx({
      credentialCatalog: {
        status: "ok",
        kinds: { wifi: true, lock: true, gate: false, pin: false, accessInstructions: false },
        extras: [{ id: SAFE_ID, label: "Cofre" }],
      },
    } as never);
  const run = async (reply: string, d: CredentialDecision) => {
    const h = harness(
      { ...v6({ credentialIntent: "would_deliver", reply }), credentialDecision: d },
      { loadContext: async () => catalog() },
    );
    const r = await runTurnChain(
      {
        turn: chainTurn(),
        traceId: "t-1",
        batch: null,
        retryNote: null,
        credentialDecision: true,
      } as never,
      h.deps,
    );
    return JSON.stringify(r);
  };
  it("espaço que não fecha volta para a IA corrigir, em vez de seguir", async () => {
    expect(await run("A senha da rede é", WIFI)).toContain("credential_decision_inconsistent");
  });
  it("número escrito pela IA colado ao espaço continua barrado como senha inventada", async () => {
    expect(await run("A senha é [[valor:wifi]] 1234.", WIFI)).toContain(
      "possible_fabricated_credential",
    );
  });
  it("o id do extra dentro do espaço não é confundido com senha inventada", async () => {
    const out = await run(
      `O cofre abre com o código [[valor:extra:${SAFE_ID}]].`,
      deliver([{ type: "extra", id: SAFE_ID }]),
    );
    expect(out).not.toContain("possible_fabricated_credential");
    expect(out).not.toContain("credential_decision_inconsistent");
  });
});
