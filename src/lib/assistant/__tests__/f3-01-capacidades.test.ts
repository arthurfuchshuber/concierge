/**
 * H6 F3-01, oráculo: a IA do painel sabe antes o que a gravação recusaria, e só isso.
 * As travas são as REAIS; o banco falso responde às funções de permissão a partir dos fatos de cada pessoa.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { requireOperationEditForProperty } from "@/lib/operation-authz.server";
import { requireOwnerFinanceWrite } from "@/lib/owner-finance-authz.server";
import { canMarkNoShow, canPostOwnerLedger, loadDeniedActions } from "../capabilities.server";
import { loadAssistantScope, renderAssistantContext } from "../context/builder.server";
import { buildAssistantTools, type AssistantToolContext } from "../tools.server";

const board = vi.hoisted(() => ({ rows: [] as Array<Record<string, unknown>> }));
vi.mock("@/lib/arrival-board.server", () => ({
  buildArrivalRows: async () => ({ rows: board.rows }),
}));

const RES = "11111111-1111-4111-8111-111111111111";
const PROPS = [
  { id: "p-a", owner_id: "conta-a", name: "Casa A", owner_contact_id: "prop-1" },
  { id: "p-a2", owner_id: "conta-a", name: "Casa A2", owner_contact_id: "prop-1" },
  { id: "p-b", owner_id: "conta-b", name: "Casa B", owner_contact_id: "prop-2" },
];

type Person = {
  /** permissões por conta; conta ausente = sem vínculo ativo */
  grants?: Record<string, string[]>;
  admin?: boolean;
  /** imóveis que a pessoa vê; ausente = todos */
  sees?: string[];
  /** função do banco que falha */
  broken?: string;
};

function world(person: Person) {
  const rpc = async (fn: string, a: Record<string, string>) => {
    if (person.broken === fn) return { data: null, error: { code: "57014" } };
    if (fn === "has_member_permission")
      return {
        data: person.grants?.[a._owner_id!]?.includes(a._permission!) ?? false,
        error: null,
      };
    if (fn === "user_can_access_property")
      return { data: person.sees ? person.sees.includes(a._property_id!) : true, error: null };
    if (fn === "has_role") return { data: person.admin === true, error: null };
    if (fn === "is_account_member")
      return { data: a._owner_id! in (person.grants ?? {}), error: null };
    throw new Error(`função inesperada: ${fn}`);
  };
  const from = (table: string) => {
    let rows: Array<Record<string, unknown>> = table === "properties" ? [...PROPS] : [];
    const chain: Record<string, unknown> = {};
    for (const op of ["select", "order", "limit", "gte", "lte", "is", "neq", "or", "not"])
      chain[op] = () => chain;
    chain.eq = (c: string, v: unknown) => ((rows = rows.filter((r) => r[c] === v)), chain);
    chain.in = (c: string, v: unknown[]) => ((rows = rows.filter((r) => v.includes(r[c]))), chain);
    chain.maybeSingle = async () => ({ data: rows[0] ?? null, error: null });
    chain.then = (ok: (v: unknown) => unknown) =>
      Promise.resolve({ data: rows, error: null }).then(ok);
    return chain;
  };
  return { rpc: vi.fn(rpc), from };
}

const ALL = ["operation_edit", "clients_manage"];
function setup(person: Person, propertyIds = ["p-a"], userId = "u1") {
  const db = world(person);
  const ctx = {
    supabase: db,
    userId,
    propertyIds,
    prepared: { current: null },
  } as unknown as AssistantToolContext;
  const tools = buildAssistantTools(ctx);
  const run = (name: string, args: Record<string, unknown>) =>
    tools.find((t) => t.name === name)!.execute(args) as Promise<Record<string, unknown>>;
  return {
    db,
    ctx,
    person,
    noShow: () => run("preparar_nao_compareceu", { logId: null, reservationId: RES }),
    advance: () =>
      run("preparar_avancar_etapa", {
        logId: null,
        reservationId: RES,
        de: "checkin",
        tipoLimpeza: null,
      }),
    expense: (propertyId = "p-a") =>
      run("preparar_lancar_despesa", {
        propertyId,
        valor: 50,
        vencimento: "2026-12-30",
        categoria: "enxoval",
        fornecedor: null,
        descricao: null,
        tipo: null,
      }),
    context: async () =>
      renderAssistantContext({
        today: "2026-12-25",
        currentPath: null,
        scope: await loadAssistantScope({ supabase: db, userId, propertyIds }),
      }),
  };
}

beforeEach(() => {
  board.rows = [
    {
      logId: null,
      reservationId: RES,
      propertyId: "p-a",
      guestName: "Hóspede",
      propertyName: "Casa A",
      date: "2026-12-26",
    },
  ];
});

describe("ferramentas de preparo", () => {
  it("C01/C03 titular e membro com tudo: os dois cartões saem", async () => {
    for (const s of [setup({}, ["p-a"], "conta-a"), setup({ grants: { "conta-a": ALL } })]) {
      expect(await s.noShow()).toMatchObject({ pronto: true });
      expect(await s.expense()).toMatchObject({ pronto: true });
    }
  });
  it("C02 sem operation_edit: não comparecimento é recusado antes, sem cartão", async () => {
    const s = setup({ grants: { "conta-a": ["clients_manage"] } });
    expect(await s.noShow()).toMatchObject({ codigo: "sem_permissao" });
    expect(s.ctx.prepared.current).toBeNull();
    expect(await s.expense()).toMatchObject({ pronto: true });
  });
  it("C04 sem clients_manage: só a despesa é recusada", async () => {
    const s = setup({ grants: { "conta-a": ["operation_edit"] } });
    expect(await s.expense()).toMatchObject({ codigo: "sem_permissao" });
    expect(s.ctx.prepared.current).toBeNull();
    expect(await s.noShow()).toMatchObject({ pronto: true });
  });
  it("C07 prestador sem nenhuma das duas segue avançando check-in, checkout e limpeza", async () => {
    const s = setup({ grants: { "conta-a": [] } });
    expect(await s.advance()).toMatchObject({ pronto: true });
  });
  it.each(["has_member_permission", "has_role"])(
    "C06 falha em %s não vira recusa",
    async (broken) => {
      const s = setup({ grants: { "conta-a": [] }, broken });
      expect(await s.noShow()).toMatchObject({ pronto: true });
      expect(await s.expense()).toMatchObject({ pronto: true });
      expect(await s.context()).not.toContain("Sem permissão desta pessoa");
    },
  );
  it("C05 administrador do SaaS: despesa sempre; não comparecimento só como membro ativo", async () => {
    const fora = setup({ admin: true });
    expect(await fora.expense()).toMatchObject({ pronto: true });
    expect(await fora.noShow()).toMatchObject({ codigo: "sem_permissao" });
    expect(await setup({ admin: true, grants: { "conta-a": [] } }).noShow()).toMatchObject({
      pronto: true,
    });
  });
  it("C09 imóvel fora do alcance é recusado antes de perguntar a permissão", async () => {
    const s = setup({ grants: { "conta-a": ALL } });
    expect(await s.expense("p-b")).toHaveProperty("erro");
    expect(s.db.rpc).not.toHaveBeenCalled();
  });
  it("C12 permissão concedida no meio da conversa vale na chamada seguinte; retirada também", async () => {
    const s = setup({ grants: { "conta-a": [] } });
    expect(await s.noShow()).toMatchObject({ codigo: "sem_permissao" });
    s.person.grants = { "conta-a": ALL };
    expect(await s.noShow()).toMatchObject({ pronto: true });
    s.person.grants = {}; // vínculo removido
    expect(await s.noShow()).toMatchObject({ codigo: "sem_permissao" });
  });
});

describe("C10 mesma resposta da trava da gravação", () => {
  const people: Array<[string, Person, string]> = [
    ["titular", {}, "conta-a"],
    ["membro com tudo", { grants: { "conta-a": ALL } }, "u1"],
    ["membro sem nada", { grants: { "conta-a": [] } }, "u1"],
    ["só operação", { grants: { "conta-a": ["operation_edit"] } }, "u1"],
    ["só financeiro", { grants: { "conta-a": ["clients_manage"] } }, "u1"],
    ["com permissão mas sem ver o imóvel", { grants: { "conta-a": ALL }, sees: [] }, "u1"],
    ["administrador de fora", { admin: true }, "u1"],
    ["administrador membro", { admin: true, grants: { "conta-a": [] } }, "u1"],
    ["membro de outra conta", { grants: { "conta-b": ALL } }, "u1"],
    ["vínculo removido", {}, "u1"],
  ];
  it.each(people)("%s", async (_n, person, userId) => {
    const supabase = world(person);
    const passes = (p: Promise<void>) =>
      p.then(
        () => "pode",
        () => "nao_pode",
      );
    expect(await canMarkNoShow({ supabase, userId }, "p-a")).toBe(
      await passes(requireOperationEditForProperty(supabase as never, userId, "p-a")),
    );
    expect(await canPostOwnerLedger({ supabase, userId }, "conta-a")).toBe(
      await passes(requireOwnerFinanceWrite(supabase as never, userId, "conta-a")),
    );
  });
});

describe("contexto do turno", () => {
  it("C01 quem pode tudo não ganha linha nenhuma, e o titular nem gera consulta", async () => {
    expect(await setup({ grants: { "conta-a": ALL } }).context()).not.toContain(
      "Sem permissão desta pessoa",
    );
    const dono = setup({}, ["p-a"], "conta-a");
    expect(await dono.context()).not.toContain("Sem permissão desta pessoa");
    expect(dono.db.rpc).not.toHaveBeenCalled();
  });
  it("uma conta só: o fato sai uma vez, sem listar imóveis", async () => {
    const s = setup({ grants: { "conta-a": ["operation_edit"] } }, ["p-a", "p-a2"]);
    expect(await s.context()).toContain(
      "Sem permissão desta pessoa: lançar despesa ou valor a receber no financeiro do proprietário. Quem libera é o titular da conta.",
    );
  });
  it("tem a permissão mas não alcança o primeiro imóvel: a linha não generaliza para a conta", async () => {
    const who = {
      supabase: world({ admin: true, grants: { "conta-a": ALL }, sees: ["p-a2"] }),
      userId: "u1",
    };
    expect(await canMarkNoShow(who, "p-a")).toBe("nao_pode");
    expect(await loadDeniedActions(who, PROPS.slice(0, 2))).toEqual([]);
  });
  it("sem a permissão, a linha sai mesmo com vários imóveis", async () => {
    const who = { supabase: world({ grants: { "conta-a": ["clients_manage"] } }), userId: "u1" };
    expect(await loadDeniedActions(who, PROPS.slice(0, 2))).toEqual([
      "Sem permissão desta pessoa: marcar não comparecimento. Quem libera é o titular da conta.",
    ]);
  });
  it("duas contas: diz em quais imóveis falta, sem misturar", async () => {
    const lines = await loadDeniedActions(
      { supabase: world({ grants: { "conta-a": ALL, "conta-b": [] } }), userId: "u1" },
      PROPS,
    );
    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain("(imóveis: Casa B)");
    expect(lines[0]).not.toContain("Casa A");
  });
});

it("C08/C11 a gravação continua com a trava: esta camada não a substitui", () => {
  const read = (f: string) => readFileSync(join(__dirname, "../../..", f), "utf8");
  expect(read("lib/dashboard.functions.ts")).toContain("await requireOperationEditForProperty(");
  expect(read("lib/owner-finance.functions.ts")).toContain("await requireOwnerFinanceWrite(");
});
