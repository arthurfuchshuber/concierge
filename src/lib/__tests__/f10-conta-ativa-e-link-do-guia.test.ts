import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * F10 (25/12/2026): dois mecanismos de isolamento que vivem no servidor, fora das políticas do banco.
 * 1. Link do guia: hóspede sem login, prova assinada presa ao imóvel. Aqui a assinatura é a REAL (nada de simular
 *    `verifyGuestToken`, como faz guide-identification-security.test.ts).
 * 2. Pessoa ativa em DUAS contas: o banco deixa ler as duas, e quem fixa uma só é o servidor.
 */

type Row = Record<string, unknown>;
const db = vi.hoisted(() => ({ tables: {} as Record<string, Array<Record<string, unknown>>> }));

function client() {
  return {
    rpc: async () => ({ data: false, error: null }),
    from(table: string) {
      const filters: Array<(r: Row) => boolean> = [];
      const rows = () => (db.tables[table] ?? []).filter((r) => filters.every((f) => f(r)));
      const chain: Record<string, unknown> = {
        select: () => chain,
        eq: (k: string, v: unknown) => (filters.push((r) => r[k] === v), chain),
        in: (k: string, vs: unknown[]) => (filters.push((r) => vs.includes(r[k])), chain),
        or: () => chain,
        limit: () => chain,
        maybeSingle: async () => ({ data: rows()[0] ?? null, error: null }),
        then: (ok: (v: unknown) => unknown) =>
          Promise.resolve({ data: rows(), error: null }).then(ok),
      };
      return chain;
    },
  } as never;
}

vi.mock("@/integrations/supabase/client.server", () => ({
  get supabaseAdmin() {
    return client();
  },
}));
// O recorte por residência tem testes próprios; aqui a pessoa vê todos os imóveis de cada conta em que participa.
vi.mock("@/lib/permissions/permission.resolve.server", () => ({
  resolveSubjectSnapshot: async () => ({
    status: "active",
    allProperties: true,
    properties: [],
    subject: { isTenantMember: true, systemRoles: [] },
  }),
}));

const DAY = 86_400_000;
const iso = (offset: number) => new Date(Date.now() + offset * DAY).toISOString().slice(0, 10);

beforeEach(() => {
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "segredo-ficticio-do-teste");
  const reservation = (property_id: string) => ({
    id: `res-${property_id}`,
    property_id,
    source: "channex",
    status: "confirmed",
    raw_summary: "Reserved",
    checkin_date: iso(-1),
    checkout_date: iso(3),
  });
  db.tables = {
    properties: [
      {
        id: "imovel-a",
        owner_id: "conta-a",
        slug: "guia-a",
        published: true,
        owner_contact_id: null,
      },
      {
        id: "imovel-b",
        owner_id: "conta-b",
        slug: "guia-b",
        published: true,
        owner_contact_id: null,
      },
      {
        id: "imovel-c",
        owner_id: "conta-c",
        slug: "guia-c",
        published: true,
        owner_contact_id: null,
      },
    ],
    // O mesmo id de registro existe nos dois imóveis: só a prova assinada pode separar A de B.
    guide_access_logs: [
      { id: "registro", property_id: "imovel-a", reservation_code: "HMTESTE" },
      { id: "registro", property_id: "imovel-b", reservation_code: "HMTESTE" },
    ],
    property_reservations: [reservation("imovel-a"), reservation("imovel-b")],
    account_members: [
      { id: "m1", owner_id: "conta-a", member_user_id: "pessoa", status: "active" },
      { id: "m2", owner_id: "conta-b", member_user_id: "pessoa", status: "active" },
    ],
  };
});

describe("link do guia: prova assinada presa ao imóvel (assinatura real)", () => {
  const identified = async (property: "a" | "b", token: string | null) => {
    const { hasGuideIdentification } = await import("../guide-identification.server");
    return hasGuideIdentification(client(), `imovel-${property}`, `guia-${property}`, token);
  };
  const sign = async (payload: Row, purpose?: string) => {
    const { signGuestToken } = await import("../guest-access.server");
    const { GUIDE_IDENTIFICATION_PURPOSE } = await import("../guide-identification.server");
    return signGuestToken(purpose ?? GUIDE_IDENTIFICATION_PURPOSE, payload);
  };
  const proof = (p: string, exp = Date.now() + DAY) => ({ p, l: "registro", exp });

  it("a prova do imóvel A abre A e não abre B, e vice-versa", async () => {
    const a = await sign(proof("imovel-a"));
    const b = await sign(proof("imovel-b"));
    expect(await identified("a", a)).toBe(true);
    expect(await identified("b", a)).toBe(false);
    expect(await identified("b", b)).toBe(true);
    expect(await identified("a", b)).toBe(false);
  });

  it("trocar o imóvel dentro da prova de A quebra a assinatura", async () => {
    const [, signature] = (await sign(proof("imovel-a"))).split(".");
    const [bodyB] = (await sign(proof("imovel-b"))).split(".");
    expect(await identified("b", `${bodyB}.${signature}`)).toBe(false);
  });

  it("prova vencida, sem validade, de outro uso, de outro segredo ou sem forma é recusada", async () => {
    expect(await identified("a", await sign(proof("imovel-a", Date.now() - 1)))).toBe(false);
    expect(await identified("a", await sign({ p: "imovel-a", l: "registro" }))).toBe(false);
    expect(await identified("a", await sign(proof("imovel-a"), "guide-stay-undo"))).toBe(false);
    const good = await sign(proof("imovel-a"));
    for (const bad of [null, "", "x", `${good}x`, good.split(".")[0]!]) {
      expect(await identified("a", bad)).toBe(false);
    }
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "outro-segredo");
    expect(await identified("a", good)).toBe(false);
  });
});

describe("pessoa ativa em duas contas: o servidor fixa uma", () => {
  const visible = async (requested: string | null) => {
    const { accessiblePropertyIds } = await import("../dashboard.functions");
    return accessiblePropertyIds(client(), requested, "pessoa");
  };

  it("com a conta A selecionada só entra o imóvel de A; com a B, só o de B", async () => {
    expect(await visible("conta-a")).toEqual(["imovel-a"]);
    expect(await visible("conta-b")).toEqual(["imovel-b"]);
  });

  it("com A selecionada, operação sobre imóvel de B é recusada pelo escopo", async () => {
    const { propertyInScope } = await import("../assistant/scope");
    const ctx = { propertyIds: await visible("conta-a") };
    expect(propertyInScope(ctx, "imovel-a")).toBe(true);
    expect(propertyInScope(ctx, "imovel-b")).toBe(false);
  });

  it("sem conta selecionada nunca mistura as duas", async () => {
    expect(await visible(null)).toEqual([]);
  });

  it("conta em que a pessoa não participa, ou de vínculo desligado, é recusada", async () => {
    await expect(visible("conta-c")).rejects.toThrow("Acesso negado à conta solicitada.");
    db.tables.account_members![1]!.status = "inactive";
    await expect(visible("conta-b")).rejects.toThrow("Acesso negado à conta solicitada.");
  });
});
