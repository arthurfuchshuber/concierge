// F9 (L4 e L5): conversas com a equipe e comparação de cadastro em vários imóveis.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PLAN_KEY } from "@/lib/billing/plan";
import { COMPARABLE_FIELDS } from "../tools-multi-property.server";
import { buildAssistantTools, type AssistantToolContext } from "../tools.server";

const plan = vi.hoisted(() => ({ humanHandoff: true, fail: false }));
const asked = vi.hoisted(() => ({ tenants: [] as unknown[] }));
vi.mock("@/lib/permissions/permission.resolve.server", () => ({
  resolveSubjectSnapshot: async (_u: string, c: { tenantId: string }) => {
    asked.tenants.push(c.tenantId);
    if (plan.fail) throw new Error("rede");
    return { subject: { plan: plan.humanHandoff ? PLAN_KEY : null } };
  },
}));

type Row = Record<string, any>;
type Opts = { userId?: string; rpc?: { data: unknown; error: unknown }; errors?: Row };
const PROPS: Row[] = [
  {
    id: "p1",
    name: "Studio 101",
    owner_id: "dono",
    checkout_time: "11:00",
    has_elevator: true,
    parking_spots: [],
    checkout_note: "senha 4821",
  },
  {
    id: "p2",
    name: "Studio 102",
    owner_id: "dono",
    checkout_time: null,
    has_elevator: false,
    parking_spots: ["12"],
    checkout_note: " ",
  },
  { id: "x9", name: "De outra conta", owner_id: "outro", checkout_time: null },
];
const selected: string[] = [];
const written: string[] = [];
function run(
  name: string,
  args: Row,
  tables: Record<string, Row[]> = {},
  o: Opts = {},
): Promise<any> {
  const data: Record<string, Row[]> = { properties: PROPS, ...tables };
  const supabase = {
    rpc: async () => o.rpc ?? { data: true, error: null },
    from(t: string) {
      let rows = [...(data[t] ?? [])];
      let max = Infinity;
      const q: Row = {
        select: (c: string) => (selected.push(`${t}:${c}`), q),
        order: () => q,
        in: (c: string, v: unknown[]) => ((rows = rows.filter((r) => v.includes(r[c]))), q),
        limit: (n: number) => ((max = n), q),
        then: (res: (v: unknown) => unknown) =>
          res(
            o.errors?.[t]
              ? { data: null, error: o.errors[t] }
              : { data: rows.slice(0, max), error: null },
          ),
      };
      for (const w of ["insert", "update", "upsert", "delete"])
        q[w] = () => (written.push(`${t}:${w}`), q);
      return q;
    },
  };
  const ctx = {
    supabase,
    userId: o.userId ?? "dono",
    propertyIds: ["p1", "p2"],
    prepared: { current: null },
  };
  return buildAssistantTools(ctx as unknown as AssistantToolContext)
    .find((t) => t.name === name)!
    .execute(args) as Promise<any>;
}
beforeEach(() => {
  plan.humanHandoff = true;
  plan.fail = false;
  selected.length = 0;
  written.length = 0;
});

const conv = (id: string, extra: Row = {}): Row => ({
  id,
  property_id: "p1",
  guest_name: "Ana",
  status: "needs_human",
  handoff_reason: "Ar não liga",
  handoff_urgency: "high",
  handoff_at: "2026-12-25T10:00:00Z",
  last_message_at: "2026-12-25T11:00:00Z",
  ...extra,
});
const T = "property_chat_conversations";
const ask = (rows: Row[], o: Opts = {}, args: Row = {}) =>
  run(
    "listar_conversas_aguardando",
    { imovel_ids: null, situacao: null, a_partir_de: null, ...args },
    { [T]: rows },
    o,
  );

describe("L4 conversas com a equipe", () => {
  it("todos os imóveis numa consulta: quem espera primeiro, do mais antigo ao mais novo", async () => {
    const r = await ask([
      conv("c1", { status: "assigned", handoff_at: "2026-12-20T10:00:00Z" }),
      conv("c2", { handoff_at: null }),
      conv("c3", { property_id: "p2", handoff_at: "2026-12-25T09:00:00Z" }),
      conv("c4"),
      conv("c5", { status: "ai" }),
      conv("c6", { status: "resolved" }),
      conv("c7", { property_id: "x9" }),
    ]);
    expect(r.conversas.map((c: any) => c.conversaId)).toEqual(["c3", "c4", "c2", "c1"]);
    expect(r).toMatchObject({ total: 4, esperandoEquipe: 3, emAtendimento: 1, lacunas: [] });
    expect(r.conversas[0]).toMatchObject({
      imovel: "Studio 102",
      situacao: "esperando_equipe",
      desde: "2026-12-25T06:00:00-03:00",
    });
    expect(r.conversas[2].desde).toBeNull();
    expect(written).toEqual([]);
  });

  it("motivo com dado pessoal ou senha sai mascarado e sinalizado", async () => {
    const r = await ask([
      conv("c1", {
        handoff_reason:
          "CPF 123.456.789-09, fone (45) 99999-1234, ana@exemplo.com. A senha é 482913",
      }),
      conv("c2"),
    ]);
    const [a, b] = r.conversas;
    for (const s of ["123.456.789-09", "99999-1234", "ana@exemplo.com", "482913"])
      expect(a.motivo).not.toContain(s);
    expect(a.trecho_protegido).toBe(true);
    expect(b).toMatchObject({ motivo: "Ar não liga" });
    expect(b.trecho_protegido).toBeUndefined();
  });

  it("não lê mensagem, telefone nem e-mail", async () => {
    await ask([conv("c1")]);
    const cols = selected.filter((s) => s.startsWith(T)).join();
    expect(cols).not.toMatch(/phone|email|content|preview|message(?!_at)/);
  });

  it.each([
    ["sem chat_view", { userId: "m", rpc: { data: false, error: null } }, "sem_permissao"],
    [
      "permissão não lida",
      { userId: "m", rpc: { data: null, error: { message: "x" } } },
      "falha_leitura",
    ],
    [
      "resposta sem sim nem não",
      { userId: "m", rpc: { data: null, error: null } },
      "falha_leitura",
    ],
  ])("%s: nada é mostrado", async (_n, o, codigo) => {
    const r = await ask([conv("c1")], o as Opts);
    expect(r.codigo).toBe(codigo);
    expect(selected.some((s) => s.startsWith(T))).toBe(false);
  });

  it("plano sem atendimento humano recusa; plano não lido é falha", async () => {
    plan.humanHandoff = false;
    expect((await ask([conv("c1")])).codigo).toBe("regra_de_negocio");
    expect(asked.tenants.at(-1)).toBe("dono"); // o plano é o da conta do imóvel, não o da pessoa
    plan.fail = true;
    expect((await ask([conv("c1")])).codigo).toBe("falha_leitura");
  });

  it("filtra, pagina e recusa imóvel de fora", async () => {
    const rows = Array.from({ length: 45 }, (_, i) => conv(`c${String(i).padStart(2, "0")}`));
    const a = await ask(rows);
    const b = await ask(rows, {}, { a_partir_de: a.proximoInicio });
    expect(new Set([...a.conversas, ...b.conversas].map((c: any) => c.conversaId)).size).toBe(45);
    expect(b.proximoInicio).toBeUndefined();
    expect(
      (
        await ask(
          [conv("c1"), conv("c2", { status: "assigned" })],
          {},
          { situacao: "em_atendimento" },
        )
      ).total,
    ).toBe(1);
    expect((await ask([conv("c1")], {}, { imovel_ids: ["x9"] })).codigo).toBe("fora_do_alcance");
  });

  it("motivos longos: a página encolhe e a continuação não pula conversa", async () => {
    const rows = Array.from({ length: 60 }, (_, i) =>
      conv(`c${String(i).padStart(2, "0")}`, { handoff_reason: "Ar não liga. ".repeat(80) }),
    );
    const seen: string[] = [];
    for (let from: number | null = 0; from !== null;) {
      const r: any = await ask(rows, {}, { a_partir_de: from });
      expect(JSON.stringify(r).length).toBeLessThan(20_000);
      seen.push(...r.conversas.map((c: any) => c.conversaId));
      from = r.proximoInicio ?? null;
    }
    expect(seen).toHaveLength(60);
    expect(new Set(seen).size).toBe(60);
  });

  it("falha e corte nunca viram zero", async () => {
    expect((await ask([], { errors: { [T]: { message: "x" } } })).codigo).toBe("falha_leitura");
    const cut = await ask(Array.from({ length: 501 }, (_, i) => conv(`c${i}`)));
    expect(cut).toMatchObject({ total: null, esperandoEquipe: null, truncado: true });
  });
});

const comparar = (campos: string[], o: Opts = {}, imovel_ids: string[] | null = null) =>
  run("comparar_cadastro_imoveis", { campos, imovel_ids }, {}, o);

describe("L5 comparação de cadastro", () => {
  it("uma linha por imóvel, vazio contado, `false` não é vazio", async () => {
    const r = await comparar(["checkout_time", "has_elevator", "parking_spots"]);
    expect(r.total).toBe(2);
    expect(r.naoPreenchidos).toEqual({ checkout_time: 1, has_elevator: 0, parking_spots: 1 });
    expect(r.imoveis[1]).toMatchObject({
      imovel: "Studio 102",
      campos: { checkout_time: null, has_elevator: false, parking_spots: ["12"] },
    });
  });

  it("lista sai limpa por dentro: telefone, e-mail e senha num item não passam", async () => {
    const sujo = {
      ...PROPS[0],
      parking_spots: ["Vaga 12", "fone (45) 99999-1234", "ana@exemplo.com", "A senha é 482913"],
    };
    const r = await run(
      "comparar_cadastro_imoveis",
      { campos: ["parking_spots"], imovel_ids: null },
      { properties: [sujo] },
    );
    const vagas = r.imoveis[0].campos.parking_spots;
    expect(vagas).toHaveLength(4);
    expect(vagas[0]).toBe("Vaga 12");
    expect(JSON.stringify(r)).not.toMatch(/99999-1234|ana@exemplo|482913/);
  });

  it("texto longo só diz se está preenchido", async () => {
    const r = await comparar(["checkout_note"]);
    expect(r.imoveis.map((i: any) => i.campos.checkout_note)).toEqual([true, false]);
    expect(JSON.stringify(r)).not.toContain("4821");
  });

  it("campo secreto, desconhecido, herdado, nenhum ou demais: recusa antes de ler", async () => {
    for (const c of [
      ["wifi_password"],
      ["wifi_ssid"],
      ["gate_code"],
      ["constructor"],
      [],
      Object.keys(COMPARABLE_FIELDS).slice(0, 9),
    ])
      expect((await comparar(c)).codigo).toBe("dados_invalidos");
    expect(selected).toEqual([]);
    expect(Object.keys(COMPARABLE_FIELDS).join()).not.toMatch(/wifi|password|code|pin\b|lock|gate/);
  });

  it("fora do alcance não aparece; falha é falha", async () => {
    expect((await comparar(["city"], {}, ["x9"])).codigo).toBe("fora_do_alcance");
    const r = await comparar(["city"], {}, ["p1", "x9"]);
    expect(r.total).toBe(1);
    expect(r.lacunas).toHaveLength(1);
    expect((await comparar(["city"], { errors: { properties: { message: "x" } } })).codigo).toBe(
      "falha_leitura",
    );
  });
});
