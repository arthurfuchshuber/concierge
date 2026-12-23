import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { ImageResolverPorts } from "../property-image-resolver.server";
import {
  AdminPanelDenied,
  resolveAdminPanelCovers,
  type AdminPanelAuditEntry,
} from "../property-covers.server";
import { CoverBatchFailure } from "../cover-continuity.server";

/** H5.2 Onda 3A (L22/L23a/L25): capas do painel admin (admin_panel). Dados sintéticos, sem rede. */
const ORIGIN = "https://x.supabase.co";
const ADMIN = "adm";
const EXT = "https://a0.muscache.com/im/pictures/abc.jpg";
type Prop = { owner: string; hero: string | null; gallery?: string[] };
const PROPS: Record<string, Prop> = {
  p1: { owner: "ownerA", hero: "storage://property-images/ownerA/p1.jpg", gallery: ["storage://property-images/ownerA/g1.jpg", EXT] },
  p2: { owner: "ownerB", hero: "storage://property-images/ownerB/p2.jpg" }, // OUTRA conta: admin vê sem vínculo
  p3: { owner: "ownerC", hero: "storage://property-images/exmember/p3.jpg" }, // pasta de ex-membro
  p4: { owner: "ownerD", hero: EXT },
};

function ports(opts: { admins?: Set<string>; roleCalls?: string[]; roleThrows?: boolean; signThrows?: boolean; ttl?: number[] } = {}): ImageResolverPorts {
  const admins = opts.admins ?? new Set([ADMIN]);
  return {
    supabaseOrigin: ORIGIN,
    async loadProperty(id) {
      const p = PROPS[id];
      if (!p) return null;
      return { id, owner_id: p.owner, slug: null, published: null, hero_image_url: p.hero, gallery_images: p.gallery ?? null, theme_images: null };
    },
    async userCanAccessProperty() {
      return false;
    },
    async hasAdminRole(u) {
      opts.roleCalls?.push(u);
      if (opts.roleThrows) throw new Error("rpc");
      return admins.has(u);
    },
    async allowedImageOwners() {
      return [];
    },
    async createSignedUrls(paths, ttl) {
      opts.ttl?.push(ttl);
      if (opts.signThrows) throw new Error("storage");
      return paths.map((path) => ({ path, signedUrl: `${ORIGIN}/storage/v1/object/sign/property-images/${path}?token=T` }));
    },
    now: () => 1_000_000,
  };
}
const allow = () => ({ allowAdminPanel: () => true });

describe("O-SRV resolveAdminPanelCovers", () => {
  it("O-SRV-3/7 admin resolve imóvel de QUALQUER conta, TTL 900 s, principal e alternativas", async () => {
    const ttl: number[] = [];
    const out = await resolveAdminPanelCovers(["p1", "p2"], ADMIN, ports({ ttl }), {}, allow());
    expect(out[0].cover?.url).toContain("ownerA/p1.jpg");
    expect(out[0].alternatives.map((a) => a.kind)).toEqual(["signed", "external"]);
    expect(out[1].cover?.url).toContain("ownerB/p2.jpg");
    expect(new Set(ttl)).toEqual(new Set([900]));
  });

  it("O-SRV-1 não admin: negado e o resolvedor nem é chamado", async () => {
    const ttl: number[] = [];
    await expect(resolveAdminPanelCovers(["p1"], "pessoa", ports({ ttl }), {}, allow())).rejects.toBeInstanceOf(AdminPanelDenied);
    expect(ttl).toEqual([]);
  });

  it("O-SRV-2 papel consultado a CADA chamada: revogado entre duas chamadas = negado", async () => {
    const admins = new Set([ADMIN]);
    const calls: string[] = [];
    const p = ports({ admins, roleCalls: calls });
    await resolveAdminPanelCovers(["p1"], ADMIN, p, {}, allow());
    admins.delete(ADMIN);
    await expect(resolveAdminPanelCovers(["p1"], ADMIN, p, {}, allow())).rejects.toBeInstanceOf(AdminPanelDenied);
    expect(calls.length).toBe(3); // 1ª chamada: papel do endpoint + autorização do imóvel; 2ª: papel (negado)
  });

  it("O-SRV-2b erro ao consultar o papel = falha GLOBAL (nunca sucesso de nulos)", async () => {
    await expect(resolveAdminPanelCovers(["p1"], ADMIN, ports({ roleThrows: true }), {}, allow())).rejects.toBeInstanceOf(CoverBatchFailure);
  });

  it("O-SRV-2c papel revogado DURANTE a resolução (revalidação por imóvel) = lote negado, sem nulos parciais", async () => {
    const base = ports();
    let n = 0;
    const p: ImageResolverPorts = { ...base, hasAdminRole: async () => ++n === 1 };
    const audits: AdminPanelAuditEntry[] = [];
    const scope = { allowAdminPanel: () => true, audit: async (e: AdminPanelAuditEntry) => void audits.push(e) };
    await expect(resolveAdminPanelCovers(["p1", "p2"], ADMIN, p, {}, scope)).rejects.toBeInstanceOf(AdminPanelDenied);
    expect(audits.map((a) => a.result)).not.toContain("partial");
    expect(audits.every((a) => a.result === "failed" && a.resolved === 0)).toBe(true);
  });

  it("O-SRV-2d erro da consulta do papel na revalidação por imóvel = falha GLOBAL do lote", async () => {
    const base = ports();
    let n = 0;
    const p: ImageResolverPorts = {
      ...base,
      hasAdminRole: async () => {
        if (++n === 1) return true;
        throw new Error("rpc");
      },
    };
    const audits: AdminPanelAuditEntry[] = [];
    const scope = { allowAdminPanel: () => true, audit: async (e: AdminPanelAuditEntry) => void audits.push(e) };
    await expect(resolveAdminPanelCovers(["p1", "p2"], ADMIN, p, {}, scope)).rejects.toBeInstanceOf(CoverBatchFailure);
    expect(audits.every((a) => a.result === "failed" && a.resolved === 0)).toBe(true);
  });

  it("O-SRV-2e ausência de imóvel, referência inválida e pasta de ex-membro seguem null localizado (não negam o lote)", async () => {
    const out = await resolveAdminPanelCovers(["nao-existe", "p3", "p1"], ADMIN, ports(), {}, allow());
    expect(out[0].cover).toBeNull();
    expect(out[1].cover).toBeNull();
    expect(out[2].cover).not.toBeNull();
  });

  it("O-SRV-4 id inexistente/inválido = null só para aquele imóvel", async () => {
    const out = await resolveAdminPanelCovers(["nao-existe", "p1"], ADMIN, ports(), {}, allow());
    expect(out[0].cover).toBeNull();
    expect(out[1].cover).not.toBeNull();
  });

  it("O-SRV-5 mais de 50 ids ou item que não é texto = recusa", async () => {
    const many = Array.from({ length: 51 }, (_, i) => `id${i}`);
    await expect(resolveAdminPanelCovers(many, ADMIN, ports(), {}, allow())).rejects.toThrow();
    await expect(resolveAdminPanelCovers([1 as never], ADMIN, ports(), {}, allow())).rejects.toThrow();
    await expect(resolveAdminPanelCovers("p1" as never, ADMIN, ports(), {}, allow())).rejects.toThrow();
  });

  it("O-SRV-5b ids repetidos são unificados", async () => {
    const out = await resolveAdminPanelCovers(["p1", "p1", "p2"], ADMIN, ports(), {}, allow());
    expect(out.map((r) => r.propertyId)).toEqual(["p1", "p2"]);
  });

  it("O-SRV-6 limite de frequência: negado sem assinar e sem auditar; porta que lança também nega", async () => {
    const ttl: number[] = [];
    const audits: AdminPanelAuditEntry[] = [];
    const scope = { allowAdminPanel: () => false, audit: async (e: AdminPanelAuditEntry) => void audits.push(e) };
    await expect(resolveAdminPanelCovers(["p1"], ADMIN, ports({ ttl }), {}, scope)).rejects.toBeInstanceOf(AdminPanelDenied);
    const boom = { allowAdminPanel: () => { throw new Error("x"); } };
    await expect(resolveAdminPanelCovers(["p1"], ADMIN, ports({ ttl }), {}, boom)).rejects.toBeInstanceOf(AdminPanelDenied);
    expect(ttl).toEqual([]);
    expect(audits).toEqual([]);
  });

  it("O-SRV-8 externa passa igual; pasta de ex-membro/terceiro = null", async () => {
    const out = await resolveAdminPanelCovers(["p4", "p3"], ADMIN, ports(), {}, allow());
    expect(out[0].cover).toMatchObject({ url: EXT, kind: "external" });
    expect(out[1].cover).toBeNull();
  });

  it("O-SRV-9 storage fora do ar = falha global do lote (nunca URL crua)", async () => {
    await expect(resolveAdminPanelCovers(["p1"], ADMIN, ports({ signThrows: true }), {}, allow())).rejects.toBeInstanceOf(CoverBatchFailure);
  });

  it("O-AUD auditoria: uma linha por lote, sem URL/token/caminho; falha da auditoria não derruba as capas", async () => {
    const audits: AdminPanelAuditEntry[] = [];
    await resolveAdminPanelCovers(["p1", "nao-existe"], ADMIN, ports(), {}, { allowAdminPanel: () => true, audit: async (e) => void audits.push(e) });
    expect(audits).toEqual([{ adminUserId: ADMIN, count: 2, resolved: 1, result: "partial", purpose: "painel_admin" }]);
    expect(JSON.stringify(audits)).not.toMatch(/token|storage|http/);
    const out = await resolveAdminPanelCovers(["p1"], ADMIN, ports(), {}, { allowAdminPanel: () => true, audit: async () => { throw new Error("audit fora"); } });
    expect(out[0].cover).not.toBeNull();
  });

  it("O-AUD falha de storage grava auditoria 'failed' e propaga", async () => {
    const audits: AdminPanelAuditEntry[] = [];
    await expect(resolveAdminPanelCovers(["p1"], ADMIN, ports({ signThrows: true }), {}, { allowAdminPanel: () => true, audit: async (e) => void audits.push(e) })).rejects.toBeInstanceOf(CoverBatchFailure);
    expect(audits[0]).toMatchObject({ result: "failed", resolved: 0 });
  });
});

describe("O-LEI fonte: selects sem foto crua e endpoint só admin_panel", () => {
  const read = (p: string) => readFileSync(p, "utf8");
  const subs = read("src/lib/admin-subs.functions.ts");
  const sigma = read("src/lib/sigma-recommendations.functions.ts");
  const fn = read("src/lib/admin-property-covers.functions.ts");
  const full = subs.slice(subs.indexOf("export const adminListUserPropertiesFull"), subs.indexOf("// ───────────────── Exclusão total"));
  const l23a = subs.slice(subs.indexOf("export const adminListUserProperties = "), subs.indexOf("export type AdminCustomerRow"));

  it("O-LEI-1 L22 sem hero/gallery no payload, com hasHero, sem signPropertyImages", () => {
    expect(full).not.toContain("gallery_images");
    expect(full).not.toContain("signPropertyImages");
    expect(full).toContain("hasHero: !!hero_image_url");
    expect(full).toMatch(/\.map\(\(\{ hero_image_url, \.\.\.rest \}\)/);
  });
  it("O-LEI-2 L23a sem hero", () => {
    expect(l23a).not.toContain("hero_image_url");
  });
  it("O-LEI-3 L25 sem hero no select nem no tipo", () => {
    const sel = sigma.slice(sigma.indexOf("export const adminListPublishedGuidesForSigma"), sigma.indexOf("export const adminApplySigmaPackToProperty"));
    expect(sel).not.toContain("hero_image_url");
    expect(sigma.slice(sigma.indexOf("type AdminSigmaConciergeRow"), sigma.indexOf("type AdminSigmaConciergeRow") + 400)).not.toContain("hero_image_url");
  });
  it("O-LEI-4 signPropertyImages não é mais usado em admin-subs.functions.ts", () => {
    expect(subs).not.toContain("signPropertyImages");
  });
  it("O-LEI-5 endpoint admin: autenticado, só ids, só resolveAdminPanelCovers (nada de caminho/prefixo do cliente)", () => {
    expect(fn).toContain("requireSupabaseAuth");
    expect(fn).toContain("z.object({ propertyIds: z.array(z.string()).max(50) })");
    expect(fn).toContain("resolveAdminPanelCovers(data.propertyIds, context.userId");
    expect(fn).not.toMatch(/accountOwnerId|prefix|path/i);
    expect(fn).toContain("covers-admin-panel:");
  });
  it("O-LEI-6 getPropertyCovers (equipe) segue sem a função admin", () => {
    const team = read("src/lib/property-covers.functions.ts");
    expect(team).not.toContain("admin_panel");
    expect(team).not.toContain("getAdminPropertyCovers");
    const hook = read("src/hooks/usePropertyCovers.ts");
    expect(hook).toContain('useCoverRowsFrom(propertyIds, useServerFn(getPropertyCovers), "team")');
  });
  it("O-LEI-7 telas: só o admin impersonando usa o hook admin; L25 usa o hook admin", () => {
    const g = read("src/routes/_authenticated/admin.guias.tsx");
    expect(g).toContain("const adminMode = isSaasAdmin && !!impersonation;");
    expect(g).toContain("adminMode ? (data ?? [])");
    expect(g).toContain("useAdminPropertyCoverSets(adminCoverIds)");
    const s = read("src/routes/_authenticated/admin.recomendacoes-sigma.$cityKey.tsx");
    expect(s).toContain("useAdminPropertyCoverSets(guideIds)");
    expect(s).not.toContain("g.hero_image_url");
  });
});
