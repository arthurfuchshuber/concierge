/**
 * AUTO-DESCOBERTA (01/01/2027): rotina nova de tela entra sozinha na API, e só roda quando dá para provar, na
 * própria chamada, que o registro é da conta da chave. As rotinas aqui são inventadas (não existem no catálogo).
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const OWNER = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1";
const P1 = "11111111-1111-4111-8111-111111111111";
const PX = "33333333-3333-4333-8333-333333333333";
const MEMBER = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1";

vi.mock("@/lib/audit-log.server", () => ({ writeAuditLog: vi.fn(async () => true) }));
vi.mock("@/lib/account-scope.server", () => ({ resolveAuthorizedAccountOwnerId: async () => OWNER }));
const partner = vi.hoisted(() => ({ is: false }));
vi.mock("@/lib/account-management.server", () => ({ isAccountPartner: async () => partner.is, COMPANY_MANAGER_ONLY_MESSAGE: "Só o titular ou um sócio." }));
const run = vi.hoisted(() => vi.fn(async () => ({ ok: true })));

import { conventionDef, discoverAction, discoverActions, inspectAutoRequest } from "../action-auto-discovery.server";
import { actionsFor } from "../actions";
import { ACTION_MODULES, runAction } from "../actions.server";
import type { ApiCaller, ApiDb } from "../auth.server";
import { ApiInputError, ApiNotFoundError, ApiRuleError, ApiScopeError } from "../handler.server";
import { API_SCOPES, type ApiScope } from "../scopes";

const routine = (name: string) => {
  const P = name.charAt(0).toUpperCase() + name.slice(1);
  return { [name]: () => {}, [`parse${P}`]: (d: unknown) => d, [`run${P}`]: run };
};
const original = { ...ACTION_MODULES };
const fake = (module: string, ...names: string[]) => {
  ACTION_MODULES[module] = async () => Object.assign({}, ...names.map(routine));
};

const db = {} as ApiDb;
const ALL = [...API_SCOPES] as ApiScope[];
const caller = (over: Partial<ApiCaller> = {}): ApiCaller => ({ keyId: "k1", ownerId: OWNER, scopes: ALL, propertyIds: null, ...over });
const call = (name: string, body: Record<string, unknown>, over: Partial<ApiCaller> = {}) => runAction({ db, caller: caller(over), propertyIds: [P1], name, body });

beforeEach(() => {
  run.mockClear();
  partner.is = false;
  for (const m of Object.keys(ACTION_MODULES)) ACTION_MODULES[m] = async () => ({});
  fake("tasks", "snoozeTask", "listSnoozed");
  fake("channex-mode", "resyncChannel");
  fake("team", "promoteEverybody");
  return () => void Object.assign(ACTION_MODULES, original);
});

describe("o que entra sozinho", () => {
  it("rotina nova de módulo conhecido entra com a permissão da área; módulo fora da lista não entra", async () => {
    const found = await discoverActions(ACTION_MODULES);
    expect(found.map((a) => [a.name, a.scope])).toEqual([
      ["listSnoozed", "tasks:read"],
      ["resyncChannel", "integrations:write"],
      ["snoozeTask", "tasks:write"],
    ]);
    const list = actionsFor(["tasks:write"], [], found);
    expect(list.find((a) => a.action === "snoozeTask")).toMatchObject({ allowed: true, automatic: true, account_wide: true });
    expect(list.find((a) => a.action === "resyncChannel")?.allowed).toBe(false);
    await expect(call("promoteEverybody", { propertyId: P1 })).rejects.toBeInstanceOf(ApiNotFoundError);
  });

  it("rotina já classificada como fora da API nunca volta pela auto-descoberta, e função solta não é rotina", async () => {
    fake("tasks", "recordSessionActivityFn");
    expect(await discoverAction("recordSessionActivityFn", ACTION_MODULES)).toBeUndefined();
    ACTION_MODULES["tasks"] = async () => ({ runHelper: run });
    expect(await discoverActions({ tasks: ACTION_MODULES["tasks"] })).toEqual([]);
  });

  it("dados de acesso e valores pedem as permissões deles", () => {
    expect(conventionDef("getSomething", "playbook")?.also).toEqual(["access:read"]);
    expect(conventionDef("saveSomething", "properties")?.also).toEqual(["access:write"]);
    expect(conventionDef("listSomething", "dashboard")).toMatchObject({ scope: "reservations:read", also: ["finance:read"] });
    expect(conventionDef("anything", "billing/billing")).toBeNull();
  });
});

describe("travas da ação automática", () => {
  it("roda com o registro provado, em nome do titular", async () => {
    await expect(call("snoozeTask", { propertyId: P1 })).resolves.toMatchObject({ action: "snoozeTask" });
    expect(run).toHaveBeenCalledWith({ propertyId: P1 }, expect.objectContaining({ userId: OWNER }));
  });

  it("sem permissão, com registro de fora ou com chave restrita, não roda", async () => {
    await expect(call("snoozeTask", { propertyId: P1 }, { scopes: ["tasks:read"] })).rejects.toBeInstanceOf(ApiScopeError);
    await expect(call("snoozeTask", { propertyId: PX })).rejects.toBeInstanceOf(ApiNotFoundError);
    await expect(call("snoozeTask", { propertyId: P1 }, { propertyIds: [P1] })).rejects.toBeInstanceOf(ApiRuleError);
    expect(run).not.toHaveBeenCalled();
  });

  it("sem registro que ancore o pedido na conta, não roda (uma lista solta veria todas as contas)", async () => {
    await expect(call("listSnoozed", {})).rejects.toBeInstanceOf(ApiRuleError);
    await expect(call("listSnoozed", { ownerId: OWNER })).rejects.toBeInstanceOf(ApiRuleError);
    expect(run).not.toHaveBeenCalled();
  });

  it("identificador desconhecido é recusado, com ou sem formato de UUID", async () => {
    for (const extra of [{ id: PX }, { code: "ABC" }, { inviteToken: "x" }, { path: `${PX}/a.jpg` }, { propertyIds: ["sem-formato"] }]) {
      await expect(call("snoozeTask", { propertyId: P1, ...extra })).rejects.toBeInstanceOf(ApiInputError);
    }
    expect(run).not.toHaveBeenCalled();
  });

  it("mexer em valor exige Alterar Valores", async () => {
    await expect(call("snoozeTask", { propertyId: P1, amountCents: 100 }, { scopes: ["tasks:write"] })).rejects.toBeInstanceOf(ApiScopeError);
    await call("snoozeTask", { propertyId: P1, amountCents: 100 }, { scopes: ["tasks:write", "finance:write"] });
    expect(run).toHaveBeenCalledTimes(1);
  });

  it("integração da empresa: chave de membro só altera se a pessoa for sócia", async () => {
    await expect(call("resyncChannel", { propertyId: P1 }, { memberUserId: MEMBER })).rejects.toThrow("Só o titular ou um sócio.");
    partner.is = true;
    await call("resyncChannel", { propertyId: P1 }, { memberUserId: MEMBER });
    expect(run).toHaveBeenCalledTimes(1);
  });

  it("o exame do pedido atravessa listas e objetos", () => {
    expect(inspectAutoRequest({ items: [{ taskId: P1, priceCents: 1 }] })).toEqual({ ids: { "items.taskId": "task" }, anchored: true, money: true, unknown: null });
    expect(inspectAutoRequest({ note: "texto livre", paid: false })).toMatchObject({ anchored: false, money: true, unknown: null });
  });
});
