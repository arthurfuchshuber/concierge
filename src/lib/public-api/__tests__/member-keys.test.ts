/**
 * CHAVES DA EQUIPE (28/12/2026). Regra do titular: a API fica disponível para qualquer usuário da conta e
 * "precisa seguir rigorosamente o que cada usuário que a conectou possui de autonomia, permissões e acessos".
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/audit-log.server", () => ({ writeAuditLog: vi.fn(async () => undefined) }));

import { __resetPublicRateForTests } from "@/lib/public-rate-limit.server";
import { PERMISSION_CATALOG } from "@/lib/permissions/permission.catalog";
import { authenticateApiRequest, type ApiDb, type CeilingLoader } from "../auth.server";
import { generateApiKey, hashApiKey } from "../key-format";
import { SCOPE_NEEDS, propertiesWithinReach, scopesWithinReach, type MemberCeiling } from "../member-ceiling";
import { API_SCOPES } from "../scopes";

const OWNER = "11111111-1111-4111-8111-111111111111";
const MEMBER = "33333333-3333-4333-8333-333333333333";
const P1 = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1";
const P2 = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2";

async function dbWith(key: string, patch: Record<string, unknown>): Promise<ApiDb> {
  const row = {
    id: "key-1",
    owner_id: OWNER,
    key_hash: await hashApiKey(key),
    scopes: ["properties:read", "reservations:read", "finance:read", "reservations:write"],
    property_ids: null,
    expires_at: null,
    revoked_at: null,
    last_used_at: null,
    ...patch,
  };
  return {
    from: () => {
      const q: Record<string, unknown> = {
        select: () => q,
        eq: () => q,
        maybeSingle: async () => ({ data: row, error: null }),
        update: () => ({ eq: async () => ({ error: null }) }),
      };
      return q;
    },
  };
}

const req = (key: string) => new Request("https://x/api/public/v1/properties", { headers: { authorization: `Bearer ${key}` } });
const ceilingOf = (c: MemberCeiling | null): CeilingLoader => vi.fn(async () => c);

describe("chave criada por alguém da equipe", () => {
  beforeEach(() => __resetPublicRateForTests());

  it("vale só pelo que a pessoa pode agora: permissões e imóveis são cortados pelo acesso dela", async () => {
    const key = generateApiKey();
    const db = await dbWith(key, { created_by: MEMBER, property_ids: [P1, P2] });
    const load = ceilingOf({ scopes: ["properties:read", "reservations:read"], propertyIds: [P2] });
    const res = await authenticateApiRequest(req(key), "properties:read", db, Date.now(), load);
    expect(load).toHaveBeenCalledWith(OWNER, MEMBER);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.caller.ownerId).toBe(OWNER);
      expect(res.caller.memberUserId).toBe(MEMBER);
      expect(res.caller.scopes).toEqual(["properties:read", "reservations:read"]);
      expect(res.caller.propertyIds).toEqual([P2]);
    }
  });

  it("permissão marcada na chave que a pessoa perdeu responde 403", async () => {
    const key = generateApiKey();
    const db = await dbWith(key, { created_by: MEMBER });
    const res = await authenticateApiRequest(req(key), "finance:read", db, Date.now(), ceilingOf({ scopes: ["properties:read"], propertyIds: null }));
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.response.status).toBe(403);
  });

  it("pessoa que saiu da equipe (ou virou prestador): a chave responde o mesmo 401 de chave inválida", async () => {
    const key = generateApiKey();
    const db = await dbWith(key, { created_by: MEMBER });
    const res = await authenticateApiRequest(req(key), "properties:read", db, Date.now(), ceilingOf(null));
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.response.status).toBe(401);
  });

  it("acesso que não pôde ser conferido fecha a chamada (503), nunca libera", async () => {
    const key = generateApiKey();
    const db = await dbWith(key, { created_by: MEMBER });
    const res = await authenticateApiRequest(req(key), "properties:read", db, Date.now(), async () => {
      throw new Error("banco fora");
    });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.response.status).toBe(503);
  });

  it("chave do titular não passa pelo teto de ninguém", async () => {
    const key = generateApiKey();
    for (const patch of [{}, { created_by: null }, { created_by: OWNER }]) {
      __resetPublicRateForTests();
      const load = ceilingOf(null);
      const res = await authenticateApiRequest(req(key), "finance:read", await dbWith(key, patch), Date.now(), load);
      expect(res.ok).toBe(true);
      expect(load).not.toHaveBeenCalled();
      if (res.ok) expect(res.caller.memberUserId).toBeUndefined();
    }
  });
});

describe("teto do membro", () => {
  it("todo escopo aponta para um nó que existe na árvore de permissões", () => {
    const slugs = new Set(PERMISSION_CATALOG.map((n) => n.slug));
    for (const s of API_SCOPES) {
      const n = SCOPE_NEEDS[s];
      if (n.node) expect(slugs.has(n.node), `${s} → ${n.node}`).toBe(true);
      else expect(n.ownerOnly === true || n.team.length > 0, `${s} sem exigência`).toBe(true);
    }
  });

  it("o escopo só entra com a área das telas E a permissão da equipe; área só do titular nunca entra", () => {
    const allTree = () => true;
    const everything = scopesWithinReach(allTree, new Proxy({}, { get: () => true }) as Record<string, boolean>);
    expect(everything).not.toContain("fiscal:read");
    expect(everything).not.toContain("fiscal:write");
    expect(everything).toContain("finance:write");
    // Sócio (28/12/2026): alcança Notas Fiscais, como nas telas; o resto da regra não muda para ele.
    const partner = scopesWithinReach(allTree, new Proxy({}, { get: () => true }) as Record<string, boolean>, true);
    expect(partner).toContain("fiscal:read");
    expect(partner).toContain("fiscal:write");
    expect(scopesWithinReach(() => false, {}, true).filter((s) => !s.startsWith("fiscal:"))).toEqual([]);

    // Vê a operação, não age nela, não vê o financeiro.
    const viewer = scopesWithinReach(allTree, { operation_view: true, library_view: true });
    expect(viewer).toContain("reservations:read");
    expect(viewer).not.toContain("reservations:write");
    expect(viewer).not.toContain("finance:read");
    expect(viewer).not.toContain("stakeholders:read");

    // Permissão da equipe sem a área liberada na árvore: nada.
    expect(scopesWithinReach(() => false, { operation_view: true, operation_edit: true })).toEqual([]);
    // Sem resposta nenhuma: nada.
    expect(scopesWithinReach(allTree, {})).not.toContain("properties:read");
  });

  it("imóveis: a chave nunca passa dos imóveis da pessoa", () => {
    expect(propertiesWithinReach(null, null)).toBeNull();
    expect(propertiesWithinReach(null, [P1])).toEqual([P1]);
    expect(propertiesWithinReach([P1, P2], null)).toEqual([P1, P2]);
    expect(propertiesWithinReach([P1, P2], [P2])).toEqual([P2]);
    expect(propertiesWithinReach([P1], [])).toEqual([]);
  });
});
