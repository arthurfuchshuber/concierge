import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  callerFromAdminAudit,
  callerFromSession,
  resolvePropertyImages,
  type ImageResolverPorts,
} from "../property-image-resolver.server";
import {
  resolveCoverAudience,
  resolvePropertyCovers,
  type AuditCoverEntry,
  type CoverScope,
} from "../property-covers.server";
import { CoverBatchFailure } from "../cover-continuity.server";

/** L7 / O-ADM: audiência admin_audit (admin do SaaS vendo UMA conta em modo auditoria). Dados sintéticos. */
const ORIGIN = "https://x.supabase.co";
const ADMIN = "adm";
const OWNER_X = "ownerx";
const OWNER_Y = "ownery";
const MEMBER = "mem";
const PROPS: Record<string, { owner: string }> = { px: { owner: OWNER_X }, py: { owner: OWNER_Y } };

function makePorts(opts: { admins?: Set<string>; roleCalls?: string[] } = {}): ImageResolverPorts {
  const admins = opts.admins ?? new Set([ADMIN]);
  return {
    supabaseOrigin: ORIGIN,
    async loadProperty(id) {
      const p = PROPS[id];
      if (!p) return null;
      return {
        id,
        owner_id: p.owner,
        slug: null,
        published: null,
        hero_image_url: `storage://property-images/${p.owner}/${id}.jpg`,
        gallery_images: null,
        theme_images: null,
      };
    },
    async userCanAccessProperty(userId, id) {
      return PROPS[id]?.owner === userId;
    },
    async hasAdminRole(userId) {
      opts.roleCalls?.push(userId);
      return admins.has(userId);
    },
    async allowedImageOwners(id) {
      return PROPS[id] ? [PROPS[id].owner] : [];
    },
    async createSignedUrls(paths) {
      return paths.map((path) => ({
        path,
        signedUrl: `${ORIGIN}/storage/v1/object/sign/property-images/${path}?token=T`,
      }));
    },
    now: () => 1_000_000,
  };
}
const scope = (
  requested: string | null,
  members: string[] = [],
  audit?: CoverScope["audit"],
  allow: CoverScope["allowAdminAudit"] = () => true,
): CoverScope => ({
  allowAdminAudit: allow,
  requestedOwnerId: requested,
  async isActiveMember(owner, user) {
    return members.includes(`${owner}:${user}`);
  },
  audit,
});
const ok = (c: { cover: unknown }) => c.cover !== null;

describe("O-ADM: admin_audit no resolvedor", () => {
  it("O-ADM-1 admin + conta alvo válida + imóvel da conta: resolve", async () => {
    const r = await resolvePropertyCovers(["px"], ADMIN, makePorts(), {}, scope(OWNER_X));
    expect(ok(r[0]!)).toBe(true);
  });
  it("O-ADM-2 admin + imóvel de OUTRA conta: negado", async () => {
    const r = await resolvePropertyCovers(["px", "py"], ADMIN, makePorts(), {}, scope(OWNER_X));
    expect(ok(r[0]!)).toBe(true);
    expect(r[1]!.cover).toBeNull();
  });
  it("O-ADM-3/11 não-admin e não-membro com conta alheia: sem capa, igual a imóvel sem foto (sem erro)", async () => {
    const r = await resolvePropertyCovers(["px"], "intruso", makePorts(), {}, scope(OWNER_X));
    expect(r).toEqual([{ propertyId: "px", cover: null, alternatives: [] }]);
  });
  it("O-ADM-4 sem accountOwnerId: team; admin sem conta informada não vê conta alheia", async () => {
    const r = await resolvePropertyCovers(["px"], ADMIN, makePorts(), {}, scope(null));
    expect(r[0]!.cover).toBeNull();
  });
  it("O-ADM-5 accountOwnerId forjado/inexistente: nenhuma capa", async () => {
    const r = await resolvePropertyCovers(["px", "py"], ADMIN, makePorts(), {}, scope("forjado"));
    expect(r.every((c) => c.cover === null)).toBe(true);
  });
  it("O-ADM-6 has_role é reconsultado a cada decisão (por imóvel), não só na entrada", async () => {
    const calls: string[] = [];
    await resolvePropertyCovers(["px"], ADMIN, makePorts({ roleCalls: calls }), {}, scope(OWNER_X));
    expect(calls.length).toBeGreaterThanOrEqual(2); // entrada + decisão do imóvel
  });
  it("O-ADM-7 a audiência team NÃO autoriza o admin (inalterada); admin_audit só com contexto próprio", async () => {
    const ports = makePorts();
    const asTeam = await resolvePropertyImages(
      [{ propertyId: "px", imageReference: "storage://property-images/ownerx/px.jpg" }],
      "team",
      callerFromSession(ADMIN)!,
      ports,
    );
    expect(asTeam[0]).toBeNull();
    const viaSessionCaller = await resolvePropertyImages(
      [{ propertyId: "px", imageReference: "storage://property-images/ownerx/px.jpg" }],
      "admin_audit",
      callerFromSession(ADMIN)!,
      ports,
    );
    expect(viaSessionCaller[0]).toBeNull();
  });
  it("O-ADM-10 dono, membro ativo e admin na própria conta: team, nunca admin_audit", async () => {
    const ports = makePorts();
    expect((await resolveCoverAudience(OWNER_X, scope(OWNER_X), ports)).audience).toBe("team");
    expect(
      (await resolveCoverAudience(MEMBER, scope(OWNER_X, [`${OWNER_X}:${MEMBER}`]), ports))
        .audience,
    ).toBe("team");
    // admin que também é membro ativo: team (não escala)
    expect(
      (await resolveCoverAudience(ADMIN, scope(OWNER_X, [`${OWNER_X}:${ADMIN}`]), ports)).audience,
    ).toBe("team");
    expect((await resolveCoverAudience(ADMIN, scope(ADMIN), ports)).audience).toBe("team");
    expect((await resolveCoverAudience(ADMIN, scope(OWNER_X), ports)).audience).toBe("admin_audit");
    expect((await resolveCoverAudience("intruso", scope(OWNER_X), ports)).audience).toBe("deny");
  });
  it("O-ADM-13 perder o papel entre dois lotes bloqueia a emissão do segundo", async () => {
    const admins = new Set([ADMIN]);
    const ports = makePorts({ admins });
    expect(ok((await resolvePropertyCovers(["px"], ADMIN, ports, {}, scope(OWNER_X)))[0]!)).toBe(
      true,
    );
    admins.delete(ADMIN);
    expect(
      (await resolvePropertyCovers(["px"], ADMIN, ports, {}, scope(OWNER_X)))[0]!.cover,
    ).toBeNull();
  });
  it("erro na validação da conta é falha GLOBAL (não vira sucesso de nulos)", async () => {
    const bad: CoverScope = {
      requestedOwnerId: OWNER_X,
      allowAdminAudit: () => true,
      async isActiveMember() {
        throw new Error("db");
      },
    };
    await expect(resolvePropertyCovers(["px"], ADMIN, makePorts(), {}, bad)).rejects.toBeInstanceOf(
      CoverBatchFailure,
    );
  });
  it("a fábrica recusa valores vazios e o contexto montado à mão não é aceito", async () => {
    expect(callerFromAdminAudit("", OWNER_X)).toBeNull();
    expect(callerFromAdminAudit(ADMIN, "")).toBeNull();
    const forged = { kind: "admin_audit", userId: ADMIN, accountOwnerId: OWNER_X } as never;
    const r = await resolvePropertyImages(
      [{ propertyId: "px", imageReference: "storage://property-images/ownerx/px.jpg" }],
      "admin_audit",
      forged,
      makePorts(),
    );
    expect(r[0]).toBeNull();
  });
});

describe("O-ADM: auditoria por lote", () => {
  it("O-ADM-8/14 uma entrada por lote do admin, sem URL, token nem caminho; team não audita", async () => {
    const entries: AuditCoverEntry[] = [];
    const audit = async (e: AuditCoverEntry) => void entries.push(e);
    await resolvePropertyCovers(["px", "py"], ADMIN, makePorts(), {}, scope(OWNER_X, [], audit));
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({
      adminUserId: ADMIN,
      accountOwnerId: OWNER_X,
      count: 2,
      resolved: 1,
      result: "partial",
      purpose: "calendario_ocupacao",
    });
    expect(Object.keys(entries[0]!).sort()).toEqual(
      ["accountOwnerId", "adminUserId", "count", "purpose", "resolved", "result"].sort(),
    );
    expect(JSON.stringify(entries[0])).not.toMatch(/token|http|storage|\.jpg/i);
    await resolvePropertyCovers(["px"], OWNER_X, makePorts(), {}, scope(OWNER_X, [], audit));
    expect(entries).toHaveLength(1);
  });
  it("falha ao gravar a auditoria não derruba a capa", async () => {
    const r = await resolvePropertyCovers(
      ["px"],
      ADMIN,
      makePorts(),
      {},
      scope(OWNER_X, [], async () => {
        throw new Error("audit down");
      }),
    );
    expect(ok(r[0]!)).toBe(true);
  });
  it("falha global do lote também é auditada como failed", async () => {
    const entries: AuditCoverEntry[] = [];
    const ports = makePorts();
    ports.loadProperty = async () => {
      throw new Error("db");
    };
    await expect(
      resolvePropertyCovers(
        ["px"],
        ADMIN,
        ports,
        {},
        scope(OWNER_X, [], async (e) => void entries.push(e)),
      ),
    ).rejects.toBeInstanceOf(CoverBatchFailure);
    expect(entries[0]?.result).toBe("failed");
  });
});

describe("O-ADM-12: a fábrica não é alcançável pelo cliente", () => {
  const walk = (d: string): string[] =>
    readdirSync(d).flatMap((n) => {
      const p = join(d, n);
      return statSync(p).isDirectory()
        ? n === "__tests__"
          ? []
          : walk(p)
        : /\.(ts|tsx)$/.test(n)
          ? [p]
          : [];
    });
  it("callerFromAdminAudit só aparece em arquivos .server e no ponto único do resolvedor de capas", () => {
    const users = walk("src").filter((f) => /callerFromAdminAudit/.test(readFileSync(f, "utf8")));
    expect(users.sort()).toEqual([
      "src/lib/images/property-covers.server.ts",
      "src/lib/images/property-image-resolver.server.ts",
    ]);
    for (const f of users) expect(f).toMatch(/\.server\.ts$/);
  });
  it("o hook só envia a conta como sugestão; o contexto privilegiado nunca sai do servidor", () => {
    const hook = readFileSync("src/hooks/usePropertyCovers.ts", "utf8");
    expect(hook).not.toMatch(/admin_audit|callerFromAdminAudit|kind:/);
    expect(hook).toMatch(/accountOwnerId: accountId === "own" \? null : accountId/);
  });

  it("O-ADM-RATE: após o limite, admin_audit devolve capas nulas, sem assinar e sem auditar", async () => {
    let n = 0;
    const allow: CoverScope["allowAdminAudit"] = () => ++n <= 2;
    const entries: unknown[] = [];
    let signed = 0;
    const base = makePorts();
    const ports = {
      ...base,
      async createSignedUrls(paths: string[], ttl: number) {
        signed += 1;
        return base.createSignedUrls(paths, ttl);
      },
    };
    const sc = scope(OWNER_X, [], async (e) => void entries.push(e), allow);
    const r1 = await resolvePropertyCovers(["px"], ADMIN, ports, {}, sc);
    const r2 = await resolvePropertyCovers(["px"], ADMIN, ports, {}, sc);
    expect(ok(r1[0]!) && ok(r2[0]!)).toBe(true);
    const signedBefore = signed;
    const auditedBefore = entries.length;
    const r3 = await resolvePropertyCovers(["px", "py"], ADMIN, ports, {}, sc);
    expect(r3.every((c) => c.cover === null)).toBe(true);
    expect(signed).toBe(signedBefore);
    expect(entries.length).toBe(auditedBefore);
  });

  it("O-ADM-RATE: sem a porta de limite (ou ela lançando) admin_audit é negado", async () => {
    const semPorta = { ...scope(OWNER_X), allowAdminAudit: undefined } as unknown as CoverScope;
    const lanca = scope(OWNER_X, [], undefined, () => {
      throw new Error("x");
    });
    for (const sc of [semPorta, lanca]) {
      const r = await resolvePropertyCovers(["px"], ADMIN, makePorts(), {}, sc);
      expect(r[0]!.cover).toBeNull();
    }
  });

  it("O-ADM-RATE: o limite não afeta a audiência team (dono e membro)", async () => {
    const never: CoverScope["allowAdminAudit"] = () => false;
    const r = await resolvePropertyCovers(["px"], OWNER_X, makePorts(), {}, scope(OWNER_X, [], undefined, never));
    expect(ok(r[0]!)).toBe(true);
    const aud = await resolveCoverAudience(MEMBER, scope(OWNER_X, [`${OWNER_X}:${MEMBER}`], undefined, never), makePorts());
    expect(aud.audience).toBe("team");
  });

  it("O-ADM-RATE: a rotina do servidor usa limite por administrador + conta auditada", () => {
    const src = readFileSync("src/lib/property-covers.functions.ts", "utf8");
    expect(src).toMatch(/allowPublicRate\(`covers-admin-audit:\$\{adminUserId\}:\$\{accountOwnerId\}`/);
  });
});
