// M7.5.61 (etapa 1): o que decide é o valor estar cadastrado, nunca a frase em volta. Valores fictícios.
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import {
  GUEST_GAVE_REGISTERED_MARKER,
  fetchRegisteredValueGuard,
} from "@/lib/guest-ai/data/credentials.server";
import {
  createRegisteredValueMatcher,
  scrubRegistered,
} from "@/lib/guest-ai/data/registered-value-scrub";
import type { GuestAiDb } from "@/lib/guest-ai/data/client.server";
import type { HistoryEntry, HistoryResult } from "@/lib/guest-ai/history";
import { SECRET_MARKER as X, SECRET_SCRUBBER } from "@/lib/guest-ai/secret-scrub";
import { generateGuestAiTurn, type TurnGenerateDeps } from "@/lib/guest-ai/turn/generate.server";
import { ctx, history as chainHistory, turn, v6 } from "./helpers/b23-chain";
import { okJson } from "./helpers/turn-provider";

const FACTS = { names: ["Studio 4821 Centro"], addresses: ["Rua das Flores, 4821 - Centro"] };
const m = createRegisteredValueMatcher(["4821#", "casa7788", "712", "1512", "2026"], FACTS);
const clean = (t: string) => scrubRegistered(m, [t]).texts[0]!;

describe("solto, o valor cadastrado sai em qualquer escrita", () => {
  it.each([
    ["é 4821 pra entrar", `é ${X} pra entrar`],
    ["4 8 2 1", X],
    ["48-21", X],
    ["4, 8, 2, 1", X],
    ["**4821**", `**${X}**`],
    ["senha4821", `senha${X}`],
    ["４８２１", X],
    ["quatro oito dois um", X],
    ["quarenta e oito vinte e um", X],
    ["quatro mil oitocentos e vinte e um", X],
    ["Casa 7788", X],
    ["1512", X],
    ["é 2026", `é ${X}`],
    ["4821 4821", `${X} ${X}`],
  ])("%s", (t, want) => expect(clean(t)).toBe(want));
});

describe("dentro de um fato maior, fica", () => {
  it.each([
    "15/12",
    "26/12/2026",
    "2026-12-26",
    "26 de dezembro de 2026",
    "dezembro de 2026",
    "December 26, 2026",
    "R$ 4.821,00",
    "4821 reais",
    "quatro mil oitocentos e vinte e um reais",
    "das 14:48 às 21:00",
    "(45) 99999-4821",
    "45 9 9999 4821",
    "+55 45 99999-4821",
    "123.456.848-21",
    "HM4821XY",
    "94821",
    "48210",
    "Rua das Flores, 4821",
    "Studio 4821 Centro",
    "o studio 4821",
    "https://exemplo.com/4821",
    "somos 4 pessoas e 8 malas",
  ])("%s", (t) => expect(clean(t)).toBe(t));
});

describe("o fato não libera o resto da mensagem", () => {
  it.each([
    ["R$ 4.821,00 e depois 4821", `R$ 4.821,00 e depois ${X}`],
    ["ligue (45) 99999-4821 e use 4821", `ligue (45) 99999-4821 e use ${X}`],
    ["Rua das Flores, 4821, é 4821", `Rua das Flores, 4821, é ${X}`],
    ["em dezembro de 2026, 2026", `em dezembro de 2026, ${X}`],
  ])("%s", (t, want) => expect(clean(t)).toBe(want));
  it("dois valores cadastrados juntos não viram um telefone", () => {
    const two = createRegisteredValueMatcher(["4821", "7733"], { names: [], addresses: [] });
    for (const t of ["4821-7733", "4821/7733", "12 4821 7733"])
      expect(scrubRegistered(two, [t]).texts[0]).not.toMatch(/4821|7733/);
  });
});

describe("valor sem nenhum algarismo", () => {
  const w = createRegisteredValueMatcher(["casaazul", "Sol-e-Mar"], FACTS);
  const go = (t: string) => scrubRegistered(w, [t]).texts[0]!;
  it.each(["a casa azul fica ao lado", "casa-azul", "sol e mar o dia todo", "casaazulada"])(
    "frase comum fica: %s",
    (t) => expect(go(t)).toBe(t),
  );
  it.each([
    ["é CasaAzul mesmo", `é ${X} mesmo`],
    ["sol-e-mar", X],
  ])("escrito igual sai: %s", (t, want) => expect(go(t)).toBe(want));
});

describe("valor curto", () => {
  it("só quando é a mensagem inteira", () => {
    expect(clean("712")).toBe(X);
    expect(clean("7-1-2.")).toBe(X);
    expect(clean("apartamento 712, somos 712")).toBe("apartamento 712, somos 712");
  });
});

// ─────────────── leitura e guard ───────────────
const TURN = { propertyId: "p1", tenantId: "t1" };
const PROPS = [
  {
    id: "p1",
    owner_id: "t1",
    name: "Studio 1",
    address: "Rua A, 10",
    lock_code: "4821",
    gate_code: "[redacted]",
    pin_code: null,
    wifi_password: "casa7788",
  },
  {
    id: "p2",
    owner_id: "t1",
    name: "Studio 2",
    address: "Rua A, 10",
    lock_code: "9634",
    gate_code: null,
    pin_code: null,
    wifi_password: null,
  },
  {
    id: "x1",
    owner_id: "t2",
    name: "Outra",
    address: "Rua B, 1",
    lock_code: "5570",
    gate_code: null,
    pin_code: null,
    wifi_password: null,
  },
];
const EXTRAS = [
  { field_key: "custom:cred:a", property_id: "p1", value: "3141", custom_label: "Alarme" },
];
function db(o: { fail?: string } = {}): GuestAiDb {
  return {
    from: (table: string) => {
      let rows: Array<Record<string, unknown>> = table === "properties" ? PROPS : EXTRAS;
      const q: Record<string, unknown> = {
        select: () => q,
        in: (c: string, v: string[]) => ((rows = rows.filter((r) => v.includes(String(r[c])))), q),
        eq: (c: string, v: string) => ((rows = rows.filter((r) => r[c] === v)), q),
        like: () => q,
        then: (ok: (v: unknown) => unknown) =>
          Promise.resolve(
            o.fail === table
              ? { data: null, error: { message: "4821" } }
              : { data: rows, error: null },
          ).then(ok),
      };
      return q;
    },
  } as unknown as GuestAiDb;
}
const load = (released = true, d = db()) =>
  fetchRegisteredValueGuard(TURN, { samePlaceIds: ["p2", "x1"], released }, { db: d });
const entry = (
  speaker: HistoryEntry["speaker"],
  text: string,
  i: number,
  audio?: string,
): HistoryEntry => ({
  ref: `hist:${speaker}:h${i}`,
  messageId: `m${i}`,
  speaker,
  channel: "guide_chat" as HistoryEntry["channel"],
  at: "2026-12-26T12:00:00Z",
  text,
  media: audio
    ? { kind: "audio", durationMs: 1, derivedText: { status: "available", text: audio } }
    : null,
  delivery: "sent" as unknown as HistoryEntry["delivery"],
  current: false,
});
const history = (entries: HistoryEntry[]) =>
  ({
    status: "available",
    conversationId: "c",
    currentMessageId: "m",
    entries,
  }) as unknown as HistoryResult;
const textsOf = (h: HistoryResult) =>
  h.status === "available" ? h.entries.map((e) => e.text) : [];

describe("guard do turno", () => {
  it("cobre o imóvel, o mesmo endereço e as credenciais do dossiê; nunca outra conta nem o texto que só ocupa o campo", async () => {
    const g = (await load())!;
    for (const v of ["4821", "casa7788", "9634", "3141"])
      expect(g.scan(`fica ${v} mesmo`)).toMatchObject({
        status: "sanitized",
        text: `fica ${X} mesmo`,
      });
    expect(g.scan("fica 5570 mesmo").status).toBe("safe");
    expect(g.scan("redacted").status).toBe("safe");
  });

  it("nenhum valor alcançável por quem recebe o guard, e o filtro por estrutura continua", async () => {
    const g = (await load())!;
    expect(JSON.stringify(g) + Object.keys(g).join()).not.toMatch(/4821|7788|9634|3141/);
    expect(JSON.stringify(g.scan("é 4821"))).not.toContain("4821");
    expect(g.scan("a senha é 6677").text).toBe(SECRET_SCRUBBER.scan("a senha é 6677").text);
    expect(g.scan("chegamos às 20h, obrigado")).toEqual(
      SECRET_SCRUBBER.scan("chegamos às 20h, obrigado"),
    );
  });

  it("valor partido entre mensagens seguidas da mesma pessoa sai das duas; de pessoas diferentes, não se junta", async () => {
    const g = (await load(false))!;
    expect(
      textsOf(
        g.cleanHistory(history([entry("team", "é 48", 1), entry("team", "21 no portão", 2)])),
      ),
    ).toEqual([`é ${X}`, `${X} no portão`]);
    expect(
      textsOf(
        g.cleanHistory(history([entry("team", "somos 48", 1), entry("guest", "21 no total", 2)])),
      ),
    ).toEqual(["somos 48", "21 no total"]);
  });

  it("o hóspede que informa o valor já liberado: a IA sabe que confere e que isso não prova a digitação", async () => {
    const g = (await load(true))!;
    const [guest, team] = textsOf(
      g.cleanHistory(
        history([entry("guest", "coloquei 4821 e não abriu", 1), entry("team", "é 4821", 2)]),
      ),
    );
    expect(guest).toBe(`coloquei ${GUEST_GAVE_REGISTERED_MARKER} e não abriu`);
    expect(team).toBe(`é ${X}`);
    // relido pelo filtro, o aviso continua inteiro
    expect(g.scan(guest!).text).toBe(guest);
    expect(g.scan(`a senha ${GUEST_GAVE_REGISTERED_MARKER} não abriu o portão`).text).toContain(
      "não prova que digitou certo",
    );
  });

  it("antes da liberação, ou com valor de outra unidade, não confirma o palpite", async () => {
    expect(
      textsOf((await load(false))!.cleanHistory(history([entry("guest", "é 4821?", 1)]))),
    ).toEqual([`é ${X}?`]);
    expect(
      textsOf((await load(true))!.cleanHistory(history([entry("guest", "é 9634?", 1)]))),
    ).toEqual([`é ${X}?`]);
  });

  it("áudio transcrito também é conferido", async () => {
    const h = (await load(false))!.cleanHistory(
      history([entry("guest", "", 1, "digitei quatro oito dois um")]),
    );
    expect(JSON.stringify(h)).toContain(X);
    expect(JSON.stringify(h)).not.toContain("quatro oito");
  });

  it("falha em qualquer leitura: sem guard, sem lançar e sem registrar conteúdo", async () => {
    const spies = (["log", "info", "warn", "error"] as const).map((k) =>
      vi.spyOn(console, k).mockImplementation(() => {}),
    );
    for (const fail of ["properties", "property_playbook_entries"])
      expect(await load(true, db({ fail }))).toBeNull();
    for (const s of spies) {
      expect(s).not.toHaveBeenCalled();
      s.mockRestore();
    }
  });
});

// ─────────────── turno real (só o transporte do modelo e o banco são falsos) ───────────────
describe("turno", () => {
  const SECRET = "4821";
  const run = async (
    replies: string[],
    over: Record<string, unknown> = {},
    said = `coloquei ${SECRET} e nada`,
  ) => {
    const bodies: string[] = [];
    const p = {
      id: "fake",
      calls: 0,
      async complete(req: unknown) {
        bodies.push(JSON.stringify(req));
        p.calls += 1;
        return okJson(v6({ reply: replies[Math.min(p.calls, replies.length) - 1]! }));
      },
    };
    const deps = {
      db: {
        from: () => {
          throw new Error("sem banco");
        },
      },
      store: {
        claim: async () => ({ kind: "claimed", suggestionId: "s-1", attempt: 1, reclaimed: false }),
        state: async () => ({ state: "generating", attempt: 1 }),
        store: async () => ({ kind: "stored" }),
      },
      env: {},
      now: () => 1_000_000,
      validateTurnScope: async () => turn(),
      loadOwnership: async () => ({
        status: "identified",
        row: {
          id: "c1",
          status: "ai",
          assigned_to: null,
          handoff_reason: null,
          handoff_urgency: null,
          handoff_at: null,
          resolved_at: null,
          ai_paused: false,
          paused_until: null,
        },
      }),
      ports: () => ({
        loadContext: async () => ctx(),
        loadHistory: async () => chainHistory(said),
        loadDossiers: async () => null,
        loadStayAuthorizationSource: async () => {
          throw new Error("sem_fonte");
        },
        loadSenderIdentitySource: async () => ({
          lookup: "ok",
          conversationListingId: null,
          reservationListingId: null,
          listings: [],
          twins: [],
          prefs: [],
          accounts: [],
        }),
        loadRegisteredValueGuard: () => load(false),
        ...over,
      }),
      provider: p,
      log: () => {},
      extractOps: async () => null,
      ops: async () => {},
      recordTrace: async () => {},
    } as unknown as TurnGenerateDeps;
    const r = await generateGuestAiTurn(
      { surface: "guide_chat", conversationId: "c1", messageId: "m1", expectedOwnerId: "t1" },
      deps,
    );
    return {
      text: (r as { result?: { text?: string | null } }).result?.text,
      calls: p.calls,
      sent: bodies.join("\n"),
    };
  };
  const OK = "O check-in começa às 15h, no horário do imóvel.";

  it("o valor nunca chega ao modelo, sem nenhuma palavra de acesso na mensagem", async () => {
    const r = await run([OK]);
    expect(r.text).toBe(OK);
    expect(r.sent).toContain(X);
    expect(r.sent).not.toContain(SECRET);
  });
  it("com a credencial liberada, a IA recebe que o hóspede informou o valor cadastrado", async () => {
    const r = await run([OK], { loadRegisteredValueGuard: () => load(true) });
    expect(r.sent).toContain("o hóspede informou o valor cadastrado");
    expect(r.sent).not.toContain(SECRET);
  });
  it("resposta com o valor fora do espaço do sistema volta para correção", async () => {
    const r = await run([`Tente ${SECRET} de novo.`, OK]);
    expect(r.calls).toBe(2);
    expect(r.text).toBe(OK);
  });
  it.each([
    ["devolve nada", async () => null],
    [
      "lança",
      async () => {
        throw new Error("x");
      },
    ],
  ])(
    "leitura que %s: o atendimento segue com o filtro de sempre e a falta fica registrada, sem conteúdo",
    async (_n, fn) => {
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
      const r = await run([OK], { loadRegisteredValueGuard: fn });
      expect(r.text).toBe(OK);
      expect(
        warn.mock.calls.some((c) => c[0] === "[guest-ai] registered_value_guard_unavailable"),
      ).toBe(true);
      expect(JSON.stringify(warn.mock.calls)).not.toContain(SECRET);
      warn.mockRestore();
    },
  );
});

describe("confinamento", () => {
  it("só `credentials.server.ts` usa a conferência", () => {
    const root = join(process.cwd(), "src");
    const users = (readdirSync(root, { recursive: true }) as string[])
      .filter((f) => /\.tsx?$/.test(f) && !f.includes("__tests__") && !f.includes("generated"))
      .filter((f) =>
        /from "[^"]*registered-value-scrub"/.test(readFileSync(join(root, f), "utf8")),
      );
    expect(users).toEqual([join("lib", "guest-ai", "data", "credentials.server.ts")]);
  });
});
