import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Regra do titular (28/12/2026): o que é INDIVIDUAL (Google Agenda, chaves da API) a própria pessoa conecta;
 * o que é da EMPRESA, só titular, sócio ou administrador alteram. A agenda nunca é a de outra pessoa, e o que
 * vai para ela segue o alcance de quem é dono da agenda.
 */
type Row = Record<string, unknown>;
const h = vi.hoisted(() => ({ tables: {} as Record<string, Row[]>, admin: false, visible: null as string[] | null, keyUser: [] as string[] }));
const query = (table: string) => {
  let out = [...(h.tables[table] ?? [])];
  const q: Record<string, unknown> = {};
  q["select"] = () => q;
  q["limit"] = () => q;
  q["eq"] = (col: string, v: unknown) => { out = out.filter((r) => r[col] === v); return q; };
  q["in"] = (col: string, vs: unknown[]) => { out = out.filter((r) => vs.includes(r[col])); return q; };
  q["maybeSingle"] = () => Promise.resolve({ data: out[0] ?? null, error: null });
  q["then"] = (ok: (v: unknown) => unknown) => Promise.resolve({ data: out, error: null }).then(ok);
  return q;
};
const client = { from: query, rpc: async () => ({ data: h.admin, error: null }) };
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => { const c: Record<string, unknown> = {}; c["middleware"] = () => c; c["inputValidator"] = () => c; c["handler"] = (fn: unknown) => fn; return c; },
  createServerOnlyFn: (fn: unknown) => fn,
}));
vi.mock("@tanstack/react-start/server", () => ({ getRequest: () => null }));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: client }));
vi.mock("@/lib/permissions/property-scope.server", () => ({ visiblePropertyIds: async () => h.visible }));
vi.mock("@/lib/app-user-connections.server", () => ({ getConnectionKeyForUser: async (userId: string) => { h.keyUser.push(userId); return null; } }));
vi.mock("@/lib/integration-raw.server", () => ({ rawKeeper: () => undefined }));

import { assertCompanyManager, COMPANY_MANAGER_ONLY_MESSAGE, resolveManagedAccountOwnerId, resolveTeamReadScope } from "../account-management.server";
import { mirrorScope } from "../google-calendar-mirror.server";
import { getMyGoogleCalendarStatus } from "../google-calendar.functions";

const member = (id: string, role: string): Row => ({ id: `m-${id}`, owner_id: "conta", member_user_id: id, role, status: "active" });
const managed = (userId: string) => resolveManagedAccountOwnerId(client as never, userId, "conta");

describe("individual × empresa nas integrações", () => {
  beforeEach(() => {
    h.admin = false; h.visible = null; h.keyUser = [];
    h.tables = {
      properties: [{ id: "p1", owner_id: "conta" }, { id: "p2", owner_id: "conta" }],
      account_members: [member("socio", "owner"), member("atendente", "agent"), member("leitor", "viewer"), member("prestador", "owner")],
      service_providers: [{ id: "sp1", member_user_id: "prestador" }],
      account_member_permissions: [],
    };
  });

  it("o que é da empresa: titular, sócio e administrador alteram; o resto da equipe não", async () => {
    expect(await managed("conta")).toBe("conta");
    expect(await managed("socio")).toBe("conta");
    await expect(managed("atendente")).rejects.toThrow(COMPANY_MANAGER_ONLY_MESSAGE);
    await expect(managed("leitor")).rejects.toThrow(COMPANY_MANAGER_ONLY_MESSAGE);
    // Prestador nunca herda o papel de sócio, mesmo com o vínculo gravado como co-titular.
    await expect(managed("prestador")).rejects.toThrow(COMPANY_MANAGER_ONLY_MESSAGE);
    h.admin = true;
    expect(await managed("atendente")).toBe("conta");
  });

  it("conta do Airbnb (conectar, reativar, desconectar): titular, sócio e administrador; o resto da equipe não", async () => {
    await expect(assertCompanyManager("conta", "conta")).resolves.toBeUndefined();
    await expect(assertCompanyManager("socio", "conta")).resolves.toBeUndefined();
    await expect(assertCompanyManager("atendente", "conta")).rejects.toThrow(COMPANY_MANAGER_ONLY_MESSAGE);
    await expect(assertCompanyManager("prestador", "conta")).rejects.toThrow(COMPANY_MANAGER_ONLY_MESSAGE);
    h.admin = true;
    await expect(assertCompanyManager("atendente", "conta")).resolves.toBeUndefined();
  });

  it("consulta do que é da empresa: equipe vê os imóveis que atende; prestador fica fora", async () => {
    expect(await resolveTeamReadScope(client as never, "conta", "conta")).toEqual({ ownerId: "conta", allowed: null });
    h.visible = ["p2"];
    expect(await resolveTeamReadScope(client as never, "atendente", "conta")).toEqual({ ownerId: "conta", allowed: ["p2"] });
    await expect(resolveTeamReadScope(client as never, "prestador", "conta")).rejects.toThrow("Acesso negado");
  });

  it("a situação da Google Agenda é sempre a de quem está logado, mesmo pedindo a conta do titular", async () => {
    const status = await (getMyGoogleCalendarStatus as unknown as (a: { data: { ownerId: string }; context: { supabase: unknown; userId: string } }) => Promise<{ connected: boolean }>)({ data: { ownerId: "conta" }, context: { supabase: client, userId: "atendente" } });
    expect(status.connected).toBe(false);
    expect(h.keyUser).toEqual(["atendente"]);
  });

  it("a operação que vai para a agenda segue o alcance do dono da agenda", async () => {
    expect(await mirrorScope("conta")).toEqual({ accountId: "conta", propIds: ["p1", "p2"], guestContacts: true });
    // Atendente (permissão nova nasce concedida) com um imóvel marcado: só ele.
    h.visible = ["p2"];
    expect(await mirrorScope("atendente")).toEqual({ accountId: "conta", propIds: ["p2"], guestContacts: true });
    // Sem ver hóspedes, o telefone não vai; sem ver a operação, nada vai.
    h.tables["account_member_permissions"] = [{ owner_id: "conta", member_user_id: "atendente", permission: "guests_view", granted: false }];
    expect((await mirrorScope("atendente"))?.guestContacts).toBe(false);
    h.tables["account_member_permissions"] = [{ owner_id: "conta", member_user_id: "atendente", permission: "operation_view", granted: false }];
    expect(await mirrorScope("atendente")).toBeNull();
    expect(await mirrorScope("prestador")).toBeNull();
  });
});
