import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  callerFromAdminAudit,
  callerFromSession,
  resolvePropertyImages,
  type ImageResolverPorts,
} from "@/lib/images/property-image-resolver.server";
import { psql, startDb, stopDb } from "./harness";

/**
 * H5.2 Onda 1 / PR 1D (L7) — O-PERF: quem vê o imóvel no calendário x quem tem a capa autorizada, com as
 * funções REAIS do repositório (user_can_access_property, member_can_see_property, is_account_member, has_role)
 * num Postgres efêmero com dados sintéticos. Nenhuma consulta toca produção.
 *
 * Regra de visibilidade do leitor (property-scope.server.ts, `visiblePropertyIds`): titular vê tudo; membro ativo
 * com todos os imóveis vê tudo; membro com recorte vê só os atribuídos; vínculo inativo/inexistente não vê nada;
 * ADMIN DO SAAS olhando a conta (auditoria) vê tudo.
 */
const U = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const OWNER = U(1);
const AGENT_ALL = U(2);
const AGENT_SCOPED = U(3); // só A1 atribuído
const INACTIVE = U(4);
const OUTSIDER = U(5);
const SAAS_ADMIN = U(6); // admin do SaaS, não é membro
const OTHER_OWNER = U(9);
const A1 = U(101); // com foto
const A2 = U(102); // com foto
const A3 = U(103); // sem foto cadastrada
const B1 = U(201); // outra conta, com foto

const ORIGIN = "https://x.supabase.co";
const SEED = `
ALTER TABLE public.properties ADD COLUMN hero_image_url text, ADD COLUMN slug text, ADD COLUMN published boolean,
  ADD COLUMN gallery_images jsonb, ADD COLUMN theme_images jsonb;
INSERT INTO auth.users (id) VALUES ('${OWNER}'),('${AGENT_ALL}'),('${AGENT_SCOPED}'),('${INACTIVE}'),('${OUTSIDER}'),('${SAAS_ADMIN}'),('${OTHER_OWNER}');
INSERT INTO public.user_roles (user_id, role) VALUES ('${SAAS_ADMIN}', 'admin');
INSERT INTO public.properties (id, owner_id, hero_image_url) VALUES
  ('${A1}','${OWNER}','storage://property-images/${OWNER}/a1.jpg'),
  ('${A2}','${OWNER}','storage://property-images/${OWNER}/a2.jpg'),
  ('${A3}','${OWNER}',NULL),
  ('${B1}','${OTHER_OWNER}','storage://property-images/${OTHER_OWNER}/b1.jpg');
INSERT INTO public.account_members (owner_id, member_user_id, status, role, all_properties) VALUES
  ('${OWNER}','${AGENT_ALL}','active','agent',true),
  ('${OWNER}','${AGENT_SCOPED}','active','agent',false),
  ('${OWNER}','${INACTIVE}','inactive','agent',true);
INSERT INTO public.property_assignments (tenant_id, property_id, user_id, status) VALUES
  ('${OWNER}','${A1}','${AGENT_SCOPED}','active');
`;

const q = (sql: string) => psql(sql).split("\n").pop()!.trim();
const ports: ImageResolverPorts = {
  supabaseOrigin: ORIGIN,
  async loadProperty(id) {
    const out = q(
      `SELECT coalesce(row_to_json(p), 'null'::json) FROM (SELECT id, owner_id, slug, published, hero_image_url, gallery_images, theme_images FROM public.properties WHERE id = '${id}') p;`,
    );
    return JSON.parse(out);
  },
  async userCanAccessProperty(userId, propertyId) {
    return q(`SELECT public.user_can_access_property('${userId}', '${propertyId}');`) === "t";
  },
  async hasAdminRole(userId) {
    return q(`SELECT public.has_role('${userId}', 'admin');`) === "t";
  },
  async allowedImageOwners(propertyId) {
    const owner = q(`SELECT owner_id FROM public.properties WHERE id = '${propertyId}';`);
    return owner ? [owner] : [];
  },
  async createSignedUrls(paths) {
    return paths.map((path) => ({
      path,
      signedUrl: `${ORIGIN}/storage/v1/object/sign/property-images/${path}?token=T`,
    }));
  },
  now: () => Date.now(),
};

async function covers(userId: string, ids: string[]) {
  const caller = callerFromSession(userId)!;
  const out = await resolvePropertyImages(
    ids.map((propertyId) => ({
      propertyId,
      imageReference: JSON.parse(
        q(
          `SELECT coalesce(to_json(hero_image_url), 'null'::json) FROM public.properties WHERE id = '${propertyId}';`,
        ),
      ),
    })),
    "team",
    caller,
    ports,
  );
  return new Map(ids.map((id, i) => [id, out[i]] as const));
}
const signed = (m: Map<string, unknown>, id: string) => {
  const r = m.get(id) as { url?: string } | null | undefined;
  return !!r && typeof r.url === "string" && r.url.includes("/object/sign/property-images/");
};

beforeAll(() => {
  startDb(SEED);
}, 120_000);
afterAll(() => stopDb());

const ALL = [A1, A2, A3];

describe("O-PERF: autorização da capa (imóveis com imagem)", () => {
  it("O-PERF-1 titular: cada imóvel com foto resolve; imóvel sem foto = sem capa (disponibilidade, não negativa)", async () => {
    const m = await covers(OWNER, ALL);
    expect(signed(m, A1)).toBe(true);
    expect(signed(m, A2)).toBe(true);
    expect(m.get(A3) ?? null).toBeNull();
  });
  it("O-PERF-2 membro com todos os imóveis resolve os mesmos imóveis do titular", async () => {
    const m = await covers(AGENT_ALL, ALL);
    expect(signed(m, A1)).toBe(true);
    expect(signed(m, A2)).toBe(true);
  });
  it("O-PERF-3 membro com recorte: dentro resolve; fora é NEGADO, mesmo pedindo o id direto ao resolvedor", async () => {
    const m = await covers(AGENT_SCOPED, [A1, A2]);
    expect(signed(m, A1)).toBe(true);
    expect(m.get(A2) ?? null).toBeNull();
    // pedido isolado do id fora do recorte (como um cliente que enviasse o id à mão)
    const direct = await covers(AGENT_SCOPED, [A2]);
    expect(direct.get(A2) ?? null).toBeNull();
  });
  it("O-PERF-5 inativo, sem vínculo e conta alheia: nada resolve", async () => {
    for (const u of [INACTIVE, OUTSIDER]) {
      const m = await covers(u, [A1, A2]);
      expect(signed(m, A1), u).toBe(false);
      expect(signed(m, A2), u).toBe(false);
    }
    const other = await covers(OWNER, [B1]);
    expect(signed(other, B1)).toBe(false);
  });
});

describe("O-PERF-prop (visibilidade do leitor = FIXTURE MANUAL espelhando visiblePropertyIds, não o leitor real): o que o leitor mostra ⊆ o que a capa autoriza (com imagem)", () => {
  /** Regra de visibilidade do leitor (visiblePropertyIds), por perfil. */
  const visibleToReader: Array<[string, string, string[]]> = [
    ["titular", OWNER, [A1, A2, A3]],
    ["membro com todos", AGENT_ALL, [A1, A2, A3]],
    ["membro com recorte", AGENT_SCOPED, [A1]],
  ];
  for (const [name, uid, visible] of visibleToReader)
    it(`${name}: todo imóvel visível COM imagem tem capa autorizada`, async () => {
      const withImage = visible.filter((id) => id !== A3);
      const m = await covers(uid, withImage);
      for (const id of withImage) expect(signed(m, id), `${name} ${id}`).toBe(true);
    });

  // O-PERF-4 (decisão do titular, 17/12 17:16 UTC: o admin do SaaS em auditoria continua vendo a foto): a audiência
  // `admin_audit` autoriza SÓ os imóveis da conta auditada, com has_role real do banco.
  it("O-PERF-4 admin do SaaS auditando a conta: a capa acompanha o calendário (só dessa conta)", async () => {
    const caller = callerFromAdminAudit(SAAS_ADMIN, OWNER)!;
    const req = (id: string) => ({
      propertyId: id,
      imageReference: JSON.parse(
        q(
          `SELECT coalesce(to_json(hero_image_url), 'null'::json) FROM public.properties WHERE id = '${id}';`,
        ),
      ),
    });
    const out = await resolvePropertyImages(
      [req(A1), req(A2), req(B1)],
      "admin_audit",
      caller,
      ports,
    );
    expect(out[0]).not.toBeNull();
    expect(out[1]).not.toBeNull();
    expect(out[2]).toBeNull(); // imóvel de OUTRA conta: negado
  });
  it("O-PERF-4c quem NÃO é admin não vira admin_audit só por montar o contexto: has_role do banco nega", async () => {
    const caller = callerFromAdminAudit(OUTSIDER, OWNER)!;
    const out = await resolvePropertyImages(
      [{ propertyId: A1, imageReference: `storage://property-images/${OWNER}/a1.jpg` }],
      "admin_audit",
      caller,
      ports,
    );
    expect(out[0]).toBeNull();
  });
  it("O-PERF-4b hoje a audiência team NÃO concede capa ao admin do SaaS (não há exceção administrativa)", async () => {
    const m = await covers(SAAS_ADMIN, [A1, A2]);
    expect(signed(m, A1)).toBe(false);
    expect(signed(m, A2)).toBe(false);
  });
});
