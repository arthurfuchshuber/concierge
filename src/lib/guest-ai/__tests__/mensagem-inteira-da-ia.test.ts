/**
 * M7.5.62 (titular, 26/12/2026): a IA conduz etapa por etapa e escreve a mensagem inteira; o código só põe o valor da
 * credencial no ponto marcado. Vale para qualquer assunto e canal. Valores sintéticos.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { deliveryHoldMs, firstUnansweredAtMs, REPLY_MAX_HOLD_MS } from "@/lib/channex-messages.server";
import { loadTeamPresence } from "@/lib/guest-ai-incidents/store.server";
import { PERSONA } from "@/lib/assistant/persona";
import { accessUnnamed, credentialNotRegistered, requestedAreRegistered, applyCredentials, credentialEntries } from "../credential-delivery";
import { recordEntryAccessEvent } from "../entry-access-events.server";
import { onlyConductBlocked } from "../validation/commitment-text";
import { sanitizeArrivalInstruction } from "../data/arrival-instruction-sanitize";
import { readArrivalInstructionsSanitized } from "../data/credentials.server";
import { buildGuestContext, type BuilderDeps } from "../context/builder.server";
import { buildSystemPrompt } from "../system-prompt";
import { IDS, makeDb, SECRETS } from "./helpers/fixtures";

// Check-in 10/11 15:00, checkout 12/11 11:00 (Foz do Iguaçu)
const T = { beforeWindow: "2026-11-05T12:00:00Z", inStay: "2026-11-11T12:00:00Z" };
afterEach(() => vi.restoreAllMocks());

const M = "[[CREDENCIAIS]]";
const ONE = { gateCode: "0000", gateLabel: "Cadeado-Cofre", accessInstructions: "INSTRUÇÃO DO CADASTRO" };
const TWO = { lockCode: "1111", gateCode: "0000", accessInstructions: "INSTRUÇÃO DO CADASTRO" };
const out = (text: string, creds: object, guestText = "Não estou conseguindo, como abro?") =>
  applyCredentials(text, creds, { surface: "airbnb", guestText }).text;

describe("montagem: a frase da IA nunca é partida", () => {
  it.each([
    ["no meio", `Confira se os números da combinação ${M} estejam centralizados.\n\nMe conta se a trava desceu.`, "Confira se os números da combinação 0000 estejam centralizados.\n\nMe conta se a trava desceu."],
    ["em linha própria no meio da frase", `Confira se os números\n${M}\nestejam alinhados.`, "Confira se os números 0000 estejam alinhados."],
    ["no fim, com ponto", `A senha do cadeado é ${M}.\n\nConseguiu abrir?`, "A senha do cadeado é 0000.\n\nConseguiu abrir?"],
    ["no fim, sem ponto", `A senha do cadeado é ${M}\nConseguiu abrir?`, "A senha do cadeado é 0000.\nConseguiu abrir?"],
    ["depois de dois-pontos", `O cadeado abre com:\n${M}\n\nConseguiu abrir?`, "O cadeado abre com: 0000.\n\nConseguiu abrir?"],
    ["antes de vírgula", `Com ${M}, o cofre abre.`, "Com 0000, o cofre abre."],
    ["entre parênteses", `A senha (${M}) abre o cofre.`, "A senha (0000) abre o cofre."],
    ["sozinho", `O cofre fica ali.\n\n${M}\n\nConseguiu abrir?`, "O cofre fica ali.\n\nO código é 0000.\n\nConseguiu abrir?"],
    ["sozinho na mesma linha", `O cofre fica ali. ${M} Depois gire o botão.`, "O cofre fica ali. O código é 0000. Depois gire o botão."],
  ])("uma credencial, marcador %s", (_nome, text, expected) => expect(out(text, ONE)).toBe(expected));

  it("duas credenciais dizem de onde é cada uma, com o rótulo do cadastro", () => {
    expect(out(`O código é ${M}.`, TWO)).toBe("O código é 1111 (porta) e 0000 (portão).");
    expect(out(`Use ${M} para entrar.`, { ...TWO, gateLabel: "Cadeado-Cofre" })).toBe("Use 1111 (porta) e 0000 (Cadeado-Cofre) para entrar.");
    expect(out(`Seguem os dados:\n${M}\n\nBoa estadia!`, TWO)).toBe("Seguem os dados:\nPorta: 1111\nPortão: 0000\n\nBoa estadia!");
  });
  it("nenhuma palavra do hóspede muda a montagem nem cola a instrução do cadastro", () => {
    const text = `A senha do cadeado é ${M}.`;
    for (const g of ["Cheguei", "Não estou conseguindo abrir", "Como faço?", "I can't open it", "problema"]) expect(out(text, ONE, g)).toBe("A senha do cadeado é 0000.");
  });
});

describe("quais credenciais entram: só as que o assunto pede", () => {
  const ALL = { lockCode: "1111", gateCode: "0000", wifiPassword: "rede-teste", extras: [{ label: "Alarme", value: "9999" }] };
  const values = (reply: string, guestText = "") => credentialEntries(ALL, { reply, guestText }).map((x) => x.value);
  it("palavra que contém outra não puxa credencial", () => {
    expect(values(`A senha do Wi-Fi é ${M}.`, "É importante eu ter internet para o meu transporte")).toEqual(["rede-teste"]);
    expect(values(`Aqui está: ${M}`, "Preciso de wi-fi, é importante")).toEqual(["rede-teste"]);
    expect(values(`Use ${M}.`, "Encostei na parede do corredor")).toEqual(["1111", "0000"]);
    expect(values(`Use ${M}.`, "Fiquei alarmado, não abre")).toEqual(["1111", "0000"]);
  });
  it("a frase da IA decide: negação e contraste do hóspede não trazem o que ele dispensou", () => {
    expect(values(`A senha da porta é ${M}.`, "Não preciso da do portão, só da porta. O wi-fi já funciona.")).toEqual(["1111"]);
    expect(values(`O portão abre com ${M}.`, "Qual a senha da porta e do wi-fi?")).toEqual(["0000"]);
    expect(values(`Porta e portão: ${M}`, "")).toEqual(["1111", "0000"]);
  });
  it("lugar citado que o cadastro não nomeia ⇒ vão os acessos com a sua origem, sem adivinhar qual é", () => {
    expect(values(`O cofre ao lado da porta abre com ${M}.`)).toEqual(["1111", "0000"]);
  });
  it("nada nomeado ⇒ acesso; rótulo próprio do cadastro só quando citado", () => {
    expect(values(`Pode usar ${M}.`, "Cheguei")).toEqual(["1111", "0000"]);
    expect(values(`Segue o código: ${M}`, "como desligo o alarme?")).toEqual(["9999"]);
  });
});

describe("mais de uma credencial liberada: a IA diz o que cada uma abre", () => {
  const L = { access: ["porta", "Cadeado-Cofre", "PIN"], others: ["Wi-Fi", "Alarme"] };
  it("só acusa quando há mais de uma de acesso e a frase não nomeia nenhuma", () => {
    expect(accessUnnamed(`Aqui está: ${M}`, L)).toBe(true);
    expect(accessUnnamed(`O portão abre com ${M}.`, L)).toBe(true);
    for (const t of [`A senha do cadeado é ${M}.`, `O PIN é ${M}.`, `A senha do Wi-Fi é ${M}.`, `O alarme desliga com ${M}.`, "Sem entrega."]) expect(accessUnnamed(t, L), t).toBe(false);
    expect(accessUnnamed(`Aqui está: ${M}`, { access: ["porta"], others: [] })).toBe(false);
    expect(accessUnnamed(`Aqui está: ${M}`, undefined)).toBe(false);
  });
  it("M7.5.95: acusa só o que a lista completa prova que falta", () => {
    const P = { access: ["porta"], others: [], names: { lock: "porta" } };
    const nothing = { access: [], others: [] };
    for (const [t, l] of [[`A senha do Wi-Fi é ${M}.`, P], [`Seguem os dados da nossa rede: ${M}`, nothing], [`Pode usar ${M}.`, nothing], [`O alarme desliga com ${M}. A internet também.`, P]] as const)
      expect(credentialNotRegistered(t, l), t).toBe(true);
    for (const [t, l] of [
      [`A senha do Wi-Fi é ${M}.`, L],
      [`O PIN é ${M}.`, L],
      [`O alarme desliga com ${M}.`, L],
      [`A porta abre com ${M}.`, P],
      [`O cofre abre com ${M}.`, P], // lugar com outro nome no cadastro: a entrega de hoje segue
      [`Pode usar ${M}.`, P],
      ["O check-out é às 11h.", nothing],
      [`A senha do Wi-Fi é ${M}.`, { ...P, incomplete: true as const }],
      [`A senha do Wi-Fi é ${M}.`, undefined],
    ] as const)
      expect(credentialNotRegistered(t, l), t).toBe(false);
  });
  it("M7.5.95: só há prova de cadastro quando tudo o que o pedido nomeia existe", () => {
    for (const q of ["Qual a senha do Wi-Fi?", "Qual o código da porta?", "Qual o código do alarme?"]) expect(requestedAreRegistered(q, L), q).toBe(true);
    for (const q of ["Qual o código do portão?", "Qual a senha do Wi-Fi e do portão?", "Pode confirmar o dado?"]) expect(requestedAreRegistered(q, L), q).toBe(false);
    expect(requestedAreRegistered("Qual a senha do Wi-Fi?", { access: ["porta"], others: [] })).toBe(false);
  });
  it("é condução: pede uma releitura e nunca recusa; a nota manda manter a entrega", () => {
    expect(onlyConductBlocked(["text_credential_unnamed"])).toBe(true);
    const prompt = buildSystemPrompt("airbnb" as never, undefined, { retryNote: "semantic_block text_credential_unnamed" });
    expect(prompt).toMatch(/diga na frase do \[\[CREDENCIAIS\]\] o que ela abre/);
    expect(prompt).toMatch(/mantenha a entrega e o marcador/);
  });
  it("o leitor devolve só nomes, e nenhum com cara de código", async () => {
    const row = { lock_code: "5521", lock_label: "Porta 5521", gate_code: "0000", gate_label: "Cadeado-Cofre 02", pin_code: "77", access_mode: "public", wifi_password: "rede-teste" };
    const extras = [{ field_key: "credencial_a", custom_label: "Portão dos fundos", value: "girassol" }, { field_key: "credencial_b", custom_label: "Alarme girassol", value: "girassol" }, { field_key: "credencial_c", custom_label: "Depósito A47", value: "99" }];
    const db = { from: (t: string) => ({ select: () => ({ eq: () => (t === "properties" ? { maybeSingle: async () => ({ data: row, error: null }) } : { like: async () => ({ data: extras, error: null }) }) }) }) };
    expect(await readArrivalInstructionsSanitized("p1", { db: db as never, env: {} })).toEqual({ status: "empty", labels: { access: ["porta", "Cadeado-Cofre 02", "Portão dos fundos"], others: ["Wi-Fi"], names: { lock: "porta", gate: "Cadeado-Cofre 02" }, incomplete: true } });
  });
  it("marcador já em negrito não ganha destaque de novo", () => {
    const wa = (t: string, surface: "whatsapp" | "guide_chat") => applyCredentials(t, ONE, { surface }).text;
    expect(wa(`A senha do cadeado é *${M}*.`, "whatsapp")).toBe("A senha do cadeado é *0000*.");
    expect(wa(`*A senha do cadeado é ${M}*`, "whatsapp")).toBe("*A senha do cadeado é 0000*");
    expect(wa(`A senha do cadeado é **${M}**.`, "guide_chat")).toBe("A senha do cadeado é **0000**.");
    expect(wa(`*Cadeado*: a senha é ${M}.`, "whatsapp")).toBe("*Cadeado*: a senha é *0000*.");
  });
  it("o aviso interno leva só códigos e não se repete a cada turno", async () => {
    const turn = { tenantId: "o1", propertyId: "p1", conversationId: "c1", messageId: "m1", surface: "airbnb" as const };
    const saved: Array<{ id?: string }> = [];
    const save = async (e: { id?: string }) => (saved.push(e), true);
    await recordEntryAccessEvent({ turn, notice: "instruction_withheld", day: "2026-12-26" }, save);
    await recordEntryAccessEvent({ turn: { ...turn, messageId: "m2" }, notice: "instruction_withheld", day: "2026-12-26" }, save);
    await recordEntryAccessEvent({ turn, notice: "credential_unnamed", day: "2026-12-26" }, save);
    expect(saved[0]!.id).toBe(saved[1]!.id);
    expect(saved[2]!.id).not.toBe(saved[0]!.id);
    await expect(recordEntryAccessEvent({ turn, notice: "credential_unnamed", day: "x" }, async () => { throw new Error("x"); })).resolves.toBeUndefined();
  });
});

describe("instrução de entrada: a IA recebe, sem senha", () => {
  const REAL = "A senha precisa estar perfeitamente alinhada ao centro da linha de referência do cadeado-cofre.\nApós inserir a combinação, puxe a alavanca preta para baixo e a tampa para frente.";
  it("frase que só menciona a senha passa; a que pode dizê-la fica de fora e o resto segue", () => {
    expect(sanitizeArrivalInstruction(REAL, ["0000"])).toEqual({ status: "ok", text: REAL });
    for (const t of ["Digite a senha girassol e gire.", "A senha é girassol da casa amarela grande.", "A senha GIRASSOL abre tudo bem rápido.", "Use a senha “girassol” que fica no cartão.", "A senha do cofre: girassol da casa amarela."])
      expect(sanitizeArrivalInstruction(`${t}\nO portão fica à direita.`, ["0000"]), t).toEqual({ status: "ok", text: "O portão fica à direita.", partial: true });
    expect(sanitizeArrivalInstruction("Digite a senha girassol e gire.", ["0000"]).status).toBe("withheld");
  });
  it("algarismo suspeito em qualquer frase restante retém tudo", () => {
    expect(sanitizeArrivalInstruction(`${REAL}\nDepois tecle 8842.`, ["0000"]).status).toBe("withheld");
  });
  it("só é lida com a D9 liberada neste turno, e entra no contexto sem nenhum valor", async () => {
    const ask = (now: string) => {
      const read = vi.fn(async () => ({ status: "ok" as const, lock: null, gate: "Puxe a alavanca." }));
      const deps: BuilderDeps = { db: makeDb(), now: () => new Date(now), credentials: "skip", fetchEntryInstruction: read };
      return buildGuestContext({ surface: "guide_chat", conversationId: IDS.conv1, messageId: IDS.msg1 }, deps).then((c) => ({ c, read }));
    };
    const open = await ask(T.inStay);
    expect(open.c.access.entryInstruction).toEqual({ text: "Puxe a alavanca.", partial: false });
    expect(JSON.stringify(open.c)).not.toContain(SECRETS.lock);
    const held = await buildGuestContext({ surface: "guide_chat", conversationId: IDS.conv1, messageId: IDS.msg1 }, { db: makeDb(), now: () => new Date(T.inStay), credentials: "skip", fetchEntryInstruction: async () => ({ status: "withheld", reason: "unknown_code", labels: { access: ["porta"], others: [] } }) });
    expect(held.access.entryInstruction).toEqual({ unavailable: "withheld" });
    expect(held.access.releasedLabels).toEqual({ access: ["porta"], others: [] });
    const closed = await ask(T.beforeWindow);
    expect(closed.read).not.toHaveBeenCalled();
    expect(closed.c.access.entryInstruction).toBeUndefined();
  });
});

describe("texto e foto em sequência: uma resposta só", () => {
  const at = Date.parse("2026-12-26T17:59:01Z");
  const hold = (elapsed: number, waits = true) => deliveryHoldMs({ graceMs: 4_000, guestAtMs: at, nowMs: at + elapsed, waits });
  it("completa 30 s desde a mensagem, acrescenta no máximo 20 s e não atrasa quem já demorou", () => {
    expect(hold(22_000)).toBe(8_000);
    expect(hold(5_000)).toBe(REPLY_MAX_HOLD_MS);
    expect(hold(28_000)).toBe(4_000);
    expect(hold(60_000)).toBe(4_000);
  });
  it("urgência, leitura que falhou ou turno curto ficam só com a carência de sempre", () => {
    expect(hold(5_000, false)).toBe(4_000);
    expect(deliveryHoldMs({ graceMs: 4_000, guestAtMs: NaN, nowMs: at, waits: true })).toBe(4_000);
  });
  it("o relógio é o da primeira mensagem sem resposta e não reinicia", async () => {
    const rows = [["user", "17:59:28"], ["user", "17:59:01"], ["assistant", "17:58:00"], ["user", "17:57:00"]].map(([role, t]) => ({ role, created_at: `2026-12-26T${t}Z` }));
    const q: Record<string, unknown> = {};
    for (const k of ["select", "eq", "order"]) q[k] = () => q;
    q["limit"] = async () => ({ data: rows });
    expect(await firstUnansweredAtMs({ from: () => q }, "c1", "2026-12-26T17:59:28Z")).toBe(at);
    // leitura que falha, com exceção ou com o erro devolvido pelo banco: nenhuma espera a mais
    q["limit"] = async () => ({ data: null, error: { message: "x" } });
    for (const db of [{ from: () => q }, { from: () => { throw new Error("x"); } }]) {
      const first = await firstUnansweredAtMs(db, "c1", "2026-12-26T17:59:01Z");
      expect(first).toBeNaN();
      expect(deliveryHoldMs({ graceMs: 4_000, guestAtMs: first, nowMs: at + 5_000, waits: true })).toBe(4_000);
    }
  });
});

describe("o aviso de que a equipe volta não se repete", () => {
  const guest = { id: "m1", conversation_id: "c1", role: "user", created_at: "2026-12-26T17:59:01Z" };
  const ai = { id: "a1", conversation_id: "c1", role: "assistant", sender_type: "ai", created_at: "2026-12-26T17:59:31Z" };
  const next = { id: "m2", conversation_id: "c1", role: "user", created_at: "2026-12-26T17:59:28Z" };
  const team = async (talk: object[], code: string, caseId = "x", origins = ["m1"]) => {
    const turn = { conversation_id: "c1", trigger_message_id: "m1", handoff_needed: true, intents: ["problem_report"], outcome_code: code, created_at: "2026-12-26T17:59:25Z" };
    const from = (t: string) => {
      const q: Record<string, unknown> = {};
      let human = false;
      for (const k of ["select", "in", "gte", "order"]) q[k] = () => q;
      q["eq"] = (_c: string, v: unknown) => ((human ||= v === "human"), q);
      q["limit"] = async () => ({ data: t === "guest_ai_turns" ? [turn] : human ? [] : talk, error: null });
      return q;
    };
    return (await loadTeamPresence({ from } as never, ["c1"], [])).ackUsed(caseId, origins);
  };
  it("resposta entregue que levou o assunto à equipe conta, só para o caso que ela abriu", async () => {
    expect(await team([guest, ai], "team_relay_said")).toBe(true);
    expect(await team([guest, ai], "team_relay_said", "y", ["m2"])).toBe(false);
    expect(await team([guest, ai], "team_relay_said", "y", [])).toBe(false);
  });
  it("resposta descartada na espera, ou sem prova de envio, não conta; vale também para o aviso do assunto", async () => {
    for (const code of ["team_relay_said", "team_topic_ack", "team_topic_ack_x"]) {
      expect(await team([guest, ai], code), code).toBe(true);
      expect(await team([guest, next, ai], code), code).toBe(false);
      expect(await team([guest], code), code).toBe(false);
      expect(await team([], code), code).toBe(false);
      expect(await team([guest, { ...ai, sender_type: "human" }], code), code).toBe(false);
    }
  });
});

describe("roteiro: princípios, nas duas IAs", () => {
  it("hóspede: uma etapa por vez, forma da mensagem e complemento, em todos os canais e sem frase pronta", () => {
    for (const s of ["airbnb", "whatsapp", "guide_chat"] as const) {
      const prompt = buildSystemPrompt(s as never);
      expect(prompt).toContain("Oriente somente a etapa atual");
      expect(prompt).toContain("depende de algo que só ela pode ver, e nada do que já sabe serve de ação segura agora, pergunte isso antes de instruir");
      expect(prompt).toContain("Se um passo simples e seguro serve a todos os caminhos possíveis, oriente só ele e pergunte o resultado");
      expect(prompt).toContain("O que as fontes da casa já informam é o ponto de partida");
      expect(prompt).toContain("A credencial entra somente na etapa em que será usada");
      expect(prompt).toContain("Perguntas simples, de resposta única, recebem a resposta de imediato, com gentileza");
      expect(prompt).toContain("Uma ideia por parágrafo curto");
      expect(prompt).toContain("responda somente ao que mudou");
      expect(prompt).not.toMatch(/Antecipe a próxima dúvida|Só pedido explícito de logística de chegada/);
    }
  });
  it("painel: o mesmo princípio de etapas e forma", () => {
    expect(PERSONA).toMatch(/executando algo em etapas recebe a etapa atual/);
    expect(PERSONA).toMatch(/uma ideia por parágrafo curto/);
  });
});
