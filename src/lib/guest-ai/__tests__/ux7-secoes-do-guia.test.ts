/** UX-7: a IA conhece as seções que existem no guia; o código só confere a existência. Sem IA, dados sintéticos. */
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { buildGuestContext, type BuilderDeps } from "@/lib/guest-ai/context/builder.server";
import { composeTurnPrompt } from "@/lib/guest-ai/composer";
import { fetchDossierKnowledge } from "@/lib/guest-ai/data/dossier.server";
import { normalizeHistory } from "@/lib/guest-ai/history";
import { SECRET_SCRUBBER } from "@/lib/guest-ai/secret-scrub";
import { CONV, MSG, conversationContext, row } from "./helpers/b21-fixtures";
import { IDS, makeDb } from "./helpers/fixtures";
import { readGuideSections } from "@/lib/guest-ai/data/guide-sections.server";
import {
  GUIDE_SECTION_KEYS,
  guideSectionsFact,
  visibleGuideSections,
} from "@/lib/guest-ai/guide-sections";
import { resolveOutboundText } from "@/lib/guest-ai/outbound-text";
import { buildSystemPrompt } from "@/lib/guest-ai/system-prompt";
import { formatForChannel } from "@/lib/guest-ai/turn/channel-format";
import { guideSectionsEnabled } from "@/lib/guest-ai/turn/guide-sections-flag";
import { GUIDE_TAGS } from "@/lib/guide-tags";

const live = vi.hoisted(() => ({ db: null as unknown }));
vi.mock("@/lib/guest-ai/data/client.server", async (orig) => ({
  ...(await orig<object>()),
  getGuestAiDb: async () => live.db,
}));

type Rows = Record<string, unknown>;
function db(rows: Rows, fail: string[] = []) {
  return {
    from(table: string) {
      const res = fail.includes(table)
        ? { data: null, error: { message: "x" } }
        : { data: rows[table] ?? (table === "properties" ? null : []), error: null };
      const q: Record<string, unknown> = { then: (ok: (v: unknown) => unknown) => ok(res) };
      for (const m of ["select", "eq", "limit"]) q[m] = () => q;
      q["maybeSingle"] = async () => res;
      return q;
    },
  } as never;
}
const FULL: Rows = {
  properties: { slug: "casa", published: true, checkin_time: "15:00", checkout_time: "11:00" },
  property_manual_items: [{ title: "Cooktop", description: "Toque longo para ligar" }],
  property_faqs: [{ id: "1" }],
  property_emergency_contacts: [{ id: "1" }],
  property_recommendations: [{ id: "1" }],
};

describe("quais seções existem", () => {
  it("guia completo mostra todas", async () => {
    expect((await readGuideSections(db(FULL), "p")).sort()).toEqual([...GUIDE_SECTION_KEYS].sort());
  });
  it("seção vazia não aparece; manual só com regras não vira Residência", async () => {
    const only = {
      properties: { slug: "casa", published: true, checkin_time: " " },
      property_manual_items: [{ title: "Regras de silêncio", description: null }],
    };
    expect(await readGuideSections(db(only), "p")).toEqual([]);
  });
  it("guia não publicado, sem endereço ou com falha de leitura: nenhuma seção", async () => {
    expect(
      await readGuideSections(
        db({ ...FULL, properties: { ...(FULL["properties"] as object), published: false } }),
        "p",
      ),
    ).toEqual([]);
    expect(
      await readGuideSections(
        db({ ...FULL, properties: { ...(FULL["properties"] as object), slug: null } }),
        "p",
      ),
    ).toEqual([]);
  });
  it("falha em qualquer consulta zera a lista: nunca uma lista parcial como se fosse completa", async () => {
    for (const table of Object.keys(FULL))
      expect(await readGuideSections(db(FULL, [table]), "p"), table).toEqual([]);
  });
  it("depois da saída somem as seções da estadia, como na página", () => {
    expect(visibleGuideSections(GUIDE_SECTION_KEYS, "post_checkout")).toEqual([
      "explorar",
      "faq",
      "emergencias",
    ]);
    expect(visibleGuideSections(["faq", "chegada"], "in_stay")).toEqual(["chegada", "faq"]);
  });
  it("todo atalho oferecido à IA é uma seção que o guia sabe abrir", () => {
    const known = new Set<string>(GUIDE_TAGS.map((t) => t.key));
    for (const k of GUIDE_SECTION_KEYS) expect(known.has(k)).toBe(true);
    expect(JSON.stringify(guideSectionsFact(["faq"]))).toContain("[[tag:faq]]");
  });
});

describe("saída no canal", () => {
  const send = (
    text: string,
    surface: "guide_chat" | "airbnb" | "whatsapp" = "guide_chat",
    guideSections: string[] | undefined = ["chegada"],
  ) =>
    resolveOutboundText(formatForChannel(text, surface), {
      surface,
      credentials: null,
      property: null,
      guideSlug: "casa",
      ...(guideSections ? { guideSections } : {}),
    }).text;
  it("seção que existe vira link no guia, com o texto inteiro preservado", () => {
    expect(send("O portão fica à direita. Há fotos em [[tag:chegada]].")).toBe(
      "O portão fica à direita. Há fotos em [Chegada](/g/casa#checkin).",
    );
  });
  it("seção que não existe, inventada ou item específico não vira link", () => {
    expect(send("Veja [[tag:explorar]].")).toBe("Veja Explorar a cidade.");
    expect(send("Veja [[tag:piscina|a piscina]].")).toBe("Veja a piscina.");
    expect(send("Veja [[tag:chegada:portao]].")).toBe("Veja Chegada.");
    expect(send("Veja [[tag:chegada]].", "guide_chat", [])).toBe("Veja Chegada.");
  });
  it("Airbnb continua só com o nome da seção", () => {
    expect(send("Veja [[tag:chegada]].", "airbnb")).toBe("Veja Chegada.");
  });
  it("chave desligada: comportamento de antes", () => {
    expect(
      resolveOutboundText("Veja [[tag:explorar]].", {
        surface: "guide_chat",
        credentials: null,
        property: null,
        guideSlug: "casa",
      }).text,
    ).toBe("Veja [Explorar a cidade](/g/casa/explorar).");
  });
});

describe("chave e roteiro", () => {
  it("só o valor exato on liga", () => {
    for (const v of [undefined, "", "ON", "true", " on"])
      expect(guideSectionsEnabled({ GUEST_AI_GUIDE_SECTIONS: v })).toBe(false);
    expect(guideSectionsEnabled({ GUEST_AI_GUIDE_SECTIONS: "on" })).toBe(true);
  });
  it("sem seções, o roteiro é idêntico ao atual", () => {
    expect(buildSystemPrompt("guide_chat", undefined, {})).not.toContain("secoes_do_guia");
    expect(buildSystemPrompt("guide_chat", undefined, { guideSections: true })).toContain(
      "ctx:secoes_do_guia",
    );
  });
});

describe("contexto do turno", () => {
  const guide = { surface: "guide_chat", conversationId: IDS.conv1, messageId: IDS.msg1 } as const;
  const wa = { surface: "whatsapp", conversationId: IDS.convWa, messageId: IDS.msgWa } as const;
  const ab = { surface: "airbnb", conversationId: IDS.convAb, messageId: IDS.msgAb } as const;
  const build = (
    turn: typeof guide | typeof wa | typeof ab,
    on: boolean,
    now = "2026-11-11T12:00:00Z",
    fetch = vi.fn(async () => [...GUIDE_SECTION_KEYS]),
  ) => {
    const deps: BuilderDeps = {
      db: makeDb(),
      now: () => new Date(now),
      credentials: "skip",
      fetchDossierKnowledge: (t, aud, d) =>
        fetchDossierKnowledge(t, aud, { ...d, buildPlaybook: () => [] }),
      guideSectionsEnabled: () => on,
      fetchGuideSections: fetch as never,
    };
    return buildGuestContext(turn, deps).then((ctx) => ({ ctx, fetch }));
  };

  it("no chat do guia com a chave ligada, as seções entram no contexto e no texto enviado à IA", async () => {
    const { ctx } = await build(guide, true);
    expect(ctx.guideSections).toEqual([...GUIDE_SECTION_KEYS]);
    const prompt = (guest: typeof ctx) => {
      const r = composeTurnPrompt(
        {
          context: conversationContext(
            guest.guideSections ? { guideSections: guest.guideSections } : {},
          ),
          history: normalizeHistory([row({ id: MSG, content: "Como ligo o cooktop?" })], {
            conversationId: CONV,
            currentMessageId: MSG,
          }),
        },
        { guard: SECRET_SCRUBBER },
      );
      expect(r).toMatchObject({ kind: "prompt" });
      return JSON.stringify(r);
    };
    expect(prompt(ctx)).toContain("[[tag:faq]]");
    expect(prompt(ctx)).toContain("## Seções do guia");
    const { ctx: off } = await build(guide, false);
    expect(prompt(off)).not.toContain("secoes_do_guia");
  });
  it("chave desligada, WhatsApp e Airbnb: nem lê", async () => {
    for (const [turn, on] of [
      [guide, false],
      [wa, true],
      [ab, true],
    ] as const) {
      const { ctx, fetch } = await build(turn, on);
      expect(fetch).not.toHaveBeenCalled();
      expect("guideSections" in ctx).toBe(false);
    }
  });
  it("depois da saída, só o que o guia ainda mostra; leitura com falha não derruba o turno", async () => {
    expect((await build(guide, true, "2026-11-20T12:00:00Z")).ctx.guideSections).toEqual([
      "explorar",
      "faq",
      "emergencias",
    ]);
    const broken = vi.fn(async () => Promise.reject(new Error("x")));
    expect("guideSections" in (await build(guide, true, undefined, broken as never)).ctx).toBe(
      false,
    );
  });
});

it("o critério de regra da casa é o mesmo da página do guia", () => {
  const src = path.resolve(__dirname, "..", "..", "..");
  const rule = (f: string) =>
    /return (\/\(regra.*?\.test\(s\));/.exec(readFileSync(path.join(src, f), "utf8"))?.[1];
  expect(rule("lib/guide-rules.ts")).toBeTruthy();
  expect(rule("lib/guide-rules.ts")).toBe(rule("routes/g.$slug.index.tsx"));
});

describe("contexto de saída (envio)", () => {
  afterEach(() => vi.unstubAllEnvs());
  const load = async (surface: "guide_chat" | "airbnb") => {
    const { loadOutboundContext } = await import("@/lib/guest-ai/credential-delivery.server");
    return loadOutboundContext({ surface, conversationId: "c" } as never, "p", false);
  };
  it("confere as seções só no chat do guia com a chave ligada; falha de leitura = nenhuma seção", async () => {
    live.db = db(FULL);
    expect("guideSections" in (await load("guide_chat"))).toBe(false);
    vi.stubEnv("GUEST_AI_GUIDE_SECTIONS", "on");
    expect((await load("guide_chat")).guideSections).toContain("explorar");
    expect("guideSections" in (await load("airbnb"))).toBe(false);
    live.db = db(FULL, ["properties"]);
    expect((await load("guide_chat")).guideSections).toEqual([]);
  });
});
