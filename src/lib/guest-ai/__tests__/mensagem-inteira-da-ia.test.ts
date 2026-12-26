/**
 * M7.5.62 (titular, 26/12/2026): a IA conduz etapa por etapa e escreve a mensagem inteira; o código só põe o valor da
 * credencial no ponto marcado. Vale para qualquer assunto e canal. Valores sintéticos.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { deliveryHoldMs, firstUnansweredAtMs, REPLY_MAX_HOLD_MS } from "@/lib/channex-messages.server";
import { loadTeamPresence } from "@/lib/guest-ai-incidents/store.server";
import { PERSONA } from "@/lib/assistant/persona";
import { applyCredentials, credentialEntries } from "../credential-delivery";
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
  it("o aviso interno identifica o imóvel e nunca o conteúdo", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const db = { from: (t: string) => ({ select: () => ({ eq: () => (t === "properties" ? { maybeSingle: async () => ({ data: { gate_code: "0000", gate_instructions: "Digite a senha girassol e gire.\nO portão fica à direita." }, error: null }) } : { like: async () => ({ data: [], error: null }) }) }) }) };
    expect(await readArrivalInstructionsSanitized("p1", { db: db as never, env: {} })).toMatchObject({ status: "ok", partial: true });
    const said = JSON.stringify(warn.mock.calls);
    expect(said).toContain("p1");
    expect(said).not.toMatch(/girassol|0000/);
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
    expect(await firstUnansweredAtMs({ from: () => { throw new Error("x"); } }, "c1", "2026-12-26T17:59:01Z")).toBe(at);
  });
});

describe("o aviso de que a equipe volta não se repete", () => {
  it("conta também a resposta que levou o assunto à equipe, só para o caso que ela abriu", async () => {
    const turn = { conversation_id: "c1", trigger_message_id: "m1", handoff_needed: true, intents: ["problem_report"], outcome_code: "team_relay_said", created_at: "2026-12-26T17:59:25Z" };
    const from = (t: string) => {
      const q: Record<string, unknown> = {};
      for (const k of ["select", "in", "eq", "gte", "order"]) q[k] = () => q;
      q["limit"] = async () => ({ data: t === "guest_ai_turns" ? [turn] : [], error: null });
      return q;
    };
    const p = await loadTeamPresence({ from } as never, ["c1"], []);
    expect(p.ackUsed("x", ["m1"])).toBe(true);
    expect(p.ackUsed("y", ["m2"])).toBe(false);
    expect(p.ackUsed("y")).toBe(false);
  });
});

describe("roteiro: princípios, nas duas IAs", () => {
  it("hóspede: uma etapa por vez, forma da mensagem e complemento, em todos os canais e sem frase pronta", () => {
    for (const s of ["airbnb", "whatsapp", "guide_chat"] as const) {
      const prompt = buildSystemPrompt(s as never);
      expect(prompt).toContain("Oriente somente a etapa atual");
      expect(prompt).toContain("A credencial entra somente na etapa em que será usada");
      expect(prompt).toContain("Perguntas simples, de resposta única, recebem resposta direta");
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
