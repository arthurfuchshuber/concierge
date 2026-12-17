/**
 * AÇÕES DA API v1 (17/12/2026). Regras do titular: "TUDO para leitura e escrita (quando for possível editar)" e a
 * API "altamente dinâmica e elástica para quando sair algum campo/recurso ou entrar". Estes testes travam:
 *  - toda rotina de tela está classificada (na API ou fora com motivo), sem sobra nem falta;
 *  - cada ação do catálogo roda a rotina e o validador DA TELA, não uma cópia;
 *  - a prova de dono acontece antes da rotina: registro de outra conta, identificador não declarado, chave
 *    restrita em ação da conta inteira e falta de permissão são recusados sem a rotina rodar.
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

const OWNER = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1";
const OTHER = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1";
const P1 = "11111111-1111-4111-8111-111111111111";
const P2 = "22222222-2222-4222-8222-222222222222";
const PX = "33333333-3333-4333-8333-333333333333";
const CONV = "cccccccc-cccc-4ccc-8ccc-ccccccccccc1";
const CONV_X = "cccccccc-cccc-4ccc-8ccc-ccccccccccc2";
const OWNER_ROW = "dddddddd-dddd-4ddd-8ddd-ddddddddddd1";
const OWNER_ROW_X = "dddddddd-dddd-4ddd-8ddd-ddddddddddd2";
const USER_B = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1";

const audit = vi.hoisted(() => ({ write: vi.fn(async () => true) }));
vi.mock("@/lib/audit-log.server", () => ({ writeAuditLog: audit.write }));
const scope = vi.hoisted(() => ({ resolved: "" }));
vi.mock("@/lib/account-scope.server", () => ({ resolveAuthorizedAccountOwnerId: async () => scope.resolved }));
const screen = vi.hoisted(() => ({
  run: vi.fn(async (_data: unknown, _ctx: { supabase: unknown; userId: string }) => ({ ok: true }) as unknown),
  parse: vi.fn((d: unknown) => d),
}));
vi.mock("@/lib/handoff.functions", () => ({
  parseClaimHandoffConversation: screen.parse,
  runClaimHandoffConversation: screen.run,
  parseTransferHandoffConversation: screen.parse,
  runTransferHandoffConversation: screen.run,
}));
vi.mock("@/lib/stakeholders.functions", () => ({ parseDeleteStakeholder: screen.parse, runDeleteStakeholder: screen.run }));
vi.mock("@/lib/recurrences.functions", () => ({ parseListRecurrences: screen.parse, runListRecurrences: screen.run }));
vi.mock("@/lib/team.functions", () => ({ parseListMyTeam: screen.parse, runListMyTeam: screen.run }));

import type { ApiCaller, ApiDb } from "../auth.server";
import { API_ACTIONS, actionsFor } from "../actions";
import { ACTION_MODULES, collectIds, kindOfPath, runAction } from "../actions.server";
import { SCREEN_COVERAGE, pendingCoverage } from "../coverage";
import { ApiInputError, ApiNotFoundError, ApiRuleError, ApiScopeError } from "../handler.server";
import { API_RESOURCES } from "../registry";
import { API_SCOPES, type ApiScope } from "../scopes";

type Row = Record<string, unknown>;
function fakeDb(tables: Record<string, Row[]>): ApiDb {
  return {
    from(table: string) {
      let rows = [...(tables[table] ?? [])];
      const q = {
        select: () => q,
        in: (c: string, vs: unknown[]) => ((rows = rows.filter((r) => vs.includes(r[c]))), q),
        eq: (c: string, v: unknown) => ((rows = rows.filter((r) => r[c] === v)), q),
        then: (ok: (v: { data: Row[]; error: null }) => unknown) => Promise.resolve({ data: rows, error: null }).then(ok),
      };
      return q;
    },
  };
}
const db = () =>
  fakeDb({
    property_chat_conversations: [
      { id: CONV, property_id: P1 },
      { id: CONV_X, property_id: PX },
    ],
    property_owners: [
      { id: OWNER_ROW, account_owner_id: OWNER },
      { id: OWNER_ROW_X, account_owner_id: OTHER },
    ],
  });
const ALL = [...API_SCOPES] as ApiScope[];
const caller = (over: Partial<ApiCaller> = {}): ApiCaller => ({ keyId: "k1", ownerId: OWNER, scopes: ALL, propertyIds: null, ...over });
const call = (name: string, body: Row, over: Partial<ApiCaller> = {}, propertyIds = [P1, P2]) => runAction({ db: db(), caller: caller(over), propertyIds, name, body });

beforeEach(() => {
  screen.run.mockClear();
  screen.parse.mockClear();
  audit.write.mockClear();
  scope.resolved = OWNER;
});

describe("cobertura: o que a tela faz, a API faz (ou diz por que não)", () => {
  const root = join(process.cwd(), "src/lib");
  const files: string[] = [];
  const walk = (dir: string) => {
    for (const f of readdirSync(dir)) {
      const full = join(dir, f);
      if (statSync(full).isDirectory()) {
        if (f !== "__tests__" && f !== "guest-ai") walk(full);
      } else if (f.endsWith(".ts")) files.push(full);
    }
  };
  walk(root);
  const sources = new Map(files.map((f) => [f, readFileSync(f, "utf8")] as const));
  const screenFns = [...sources.values()].flatMap((code) => [...code.matchAll(/export const (\w+) = createServerFn/g)].map((m) => String(m[1])));
  const actionNames = API_ACTIONS.map((a) => a.name);

  it("toda rotina de tela está classificada uma única vez, e nada sobra de rotina que saiu", () => {
    expect(new Set(screenFns).size).toBe(screenFns.length);
    const classified = [...actionNames, ...Object.keys(SCREEN_COVERAGE)];
    expect(new Set(classified).size, "rotina classificada duas vezes").toBe(classified.length);
    // Elástico: rotina nova sem decisão de API, ou linha de rotina que não existe mais, quebra aqui.
    expect([...classified].sort()).toEqual([...screenFns].sort());
  });

  it("os motivos são os da lista fechada e toda rota citada existe no registro", () => {
    const paths = new Set(API_RESOURCES.map((r) => r.path));
    for (const [name, why] of Object.entries(SCREEN_COVERAGE)) {
      if (why.startsWith("route:")) expect(paths.has(why.slice(6)), `${name} → ${why}`).toBe(true);
      else expect(why, name).toMatch(/^(session|guest|platform|interactive|ai|utility|internal|pending:[a-z]+)$/);
    }
  });

  it("a dívida é conhecida e só pode diminuir", () => {
    const pending = pendingCoverage();
    expect(Object.keys(pending).sort()).toEqual(["airbnb", "arquivos", "assinatura", "clicksign", "desfazer", "guia", "operacao", "permissoes"]);
    expect(Object.values(pending).flat().length).toBeLessThanOrEqual(58);
  });

  it("cada ação aponta para a rotina e o validador da própria tela, com permissões e tipos válidos", () => {
    for (const a of API_ACTIONS) {
      const file = join(root, `${a.module}.functions.ts`);
      const code = sources.get(file);
      expect(code, `${a.name}: módulo ${a.module}`).toBeTruthy();
      const P = a.name.charAt(0).toUpperCase() + a.name.slice(1);
      expect(code, a.name).toContain(`export const ${a.name} = createServerFn`);
      expect(code, a.name).toContain(`export const run${P} = createServerOnlyFn(async (`);
      // A tela chama o mesmo corpo: não há regra copiada na API.
      expect(code, a.name).toMatch(new RegExp(`=> run${P}\\((data|undefined), context\\)`));
      expect(Object.keys(ACTION_MODULES), a.module).toContain(a.module);
      expect(API_SCOPES).toContain(a.scope);
      for (const s of a.also ?? []) expect(API_SCOPES).toContain(s);
      expect(a.scope.endsWith(a.kind === "read" ? ":read" : ":write"), `${a.name}: ${a.scope}`).toBe(true);
      if (a.propertyScope) expect(a.ids?.[a.propertyScope], a.name).toBe("property");
    }
  });

  it("o motor não grava em tabela: só prova o dono e chama a rotina da tela", () => {
    const engine = readFileSync(join(root, "public-api/actions.server.ts"), "utf8");
    expect(engine).not.toMatch(/\.(insert|update|upsert|delete|rpc)\(/);
    expect(engine).not.toContain("supabaseAdmin");
  });

  it("a lista de ações de uma chave sai do mesmo catálogo", () => {
    const list = actionsFor(["chat:write", "cleanings:write"]);
    expect(list).toHaveLength(API_ACTIONS.length);
    expect(list.find((a) => a.action === "claimHandoffConversation")?.allowed).toBe(true);
    // Mexe em valor: precisa também de Alterar Valores.
    expect(list.find((a) => a.action === "setCleaningType")).toMatchObject({ allowed: false, permissions: ["cleanings:write", "finance:write"] });
    expect(list.find((a) => a.action === "inviteTeamMember")?.allowed).toBe(false);
  });
});

describe("motor das ações: prova antes de rodar", () => {
  it("roda a rotina da tela com o titular da chave como autor e registra na trilha", async () => {
    const res = await call("claimHandoffConversation", { conversationId: CONV });
    expect(res).toEqual({ action: "claimHandoffConversation", data: { ok: true } });
    expect(screen.parse).toHaveBeenCalledWith({ conversationId: CONV });
    expect(screen.run).toHaveBeenCalledTimes(1);
    expect(screen.run.mock.calls[0]?.[1]?.userId).toBe(OWNER);
    expect(audit.write).toHaveBeenCalledWith("public-api", expect.objectContaining({ action: "api.action.claimHandoffConversation", user_id: OWNER, metadata: expect.objectContaining({ via: "api_key", key_id: "k1" }) }));
  });

  it("ação inexistente responde 404 e falta de permissão responde 403, sem rodar nada", async () => {
    await expect(call("naoExiste", {})).rejects.toBeInstanceOf(ApiNotFoundError);
    await expect(call("claimHandoffConversation", { conversationId: CONV }, { scopes: ["chat:read"] })).rejects.toBeInstanceOf(ApiScopeError);
    expect(screen.run).not.toHaveBeenCalled();
  });

  it("conversa de outra conta, ou de imóvel fora da chave, é o mesmo 404", async () => {
    await expect(call("claimHandoffConversation", { conversationId: CONV_X })).rejects.toBeInstanceOf(ApiNotFoundError);
    await expect(call("claimHandoffConversation", { conversationId: CONV }, { propertyIds: [P2] }, [P2])).rejects.toBeInstanceOf(ApiNotFoundError);
    expect(screen.run).not.toHaveBeenCalled();
  });

  it("identificador que a ação não declara é recusado (as rotinas rodam sem a proteção de linha do banco)", async () => {
    await expect(call("claimHandoffConversation", { conversationId: CONV, outraCoisa: PX })).rejects.toBeInstanceOf(ApiInputError);
    expect(screen.run).not.toHaveBeenCalled();
  });

  it("identificador que a própria rotina confere passa adiante sem prova da API", async () => {
    await call("transferHandoffConversation", { conversationId: CONV, toUserId: USER_B });
    expect(screen.run).toHaveBeenCalledTimes(1);
  });

  it("a conta é sempre a do titular: o pedido não escolhe outra, e a API preenche a dele", async () => {
    await expect(call("listMyTeam", { accountOwnerId: OTHER })).rejects.toBeInstanceOf(ApiNotFoundError);
    await call("listMyTeam", {});
    expect(screen.parse).toHaveBeenLastCalledWith({ accountOwnerId: OWNER });
    // Titular sem imóveis próprios cairia na conta de quem ele é membro: recusado.
    scope.resolved = OTHER;
    await expect(call("listMyTeam", {})).rejects.toBeInstanceOf(ApiRuleError);
  });

  it("cadastro de outra conta não é excluído, e chave restrita não age na conta inteira", async () => {
    await expect(call("deleteStakeholder", { kind: "owner", id: OWNER_ROW_X })).rejects.toBeInstanceOf(ApiNotFoundError);
    await expect(call("deleteStakeholder", { kind: "owner", id: OWNER_ROW }, { propertyIds: [P1] }, [P1])).rejects.toBeInstanceOf(ApiRuleError);
    expect(screen.run).not.toHaveBeenCalled();
    await call("deleteStakeholder", { kind: "owner", id: OWNER_ROW });
    expect(screen.run).toHaveBeenCalledTimes(1);
  });

  it("listas por imóvel são cortadas pelos imóveis da chave", async () => {
    await call("listRecurrences", {}, { propertyIds: [P1] }, [P1]);
    expect(screen.parse).toHaveBeenLastCalledWith({ propertyIds: [P1] });
    await expect(call("listRecurrences", { propertyIds: [PX] })).rejects.toBeInstanceOf(ApiNotFoundError);
  });

  it("leitura não escreve na trilha; recusa da tela vira resposta de regra", async () => {
    await call("listMyTeam", {});
    expect(audit.write).not.toHaveBeenCalled();
    screen.run.mockRejectedValueOnce(new Error("Somente o titular da conta pode conceder o papel de titular."));
    await expect(call("claimHandoffConversation", { conversationId: CONV })).rejects.toBeInstanceOf(ApiRuleError);
  });

  it("os identificadores do pedido são achados em qualquer profundidade", () => {
    expect(collectIds({ a: P1, b: [P2, "x"], c: { d: PX } }).map((i) => i.path)).toEqual(["a", "b", "c.d"]);
    const def = API_ACTIONS.find((a) => a.name === "upsertProperty")!;
    expect(kindOfPath(def, "id")).toBe("property");
    expect(kindOfPath(def, "property.owner_contact_id")).toBe("owner");
    expect(kindOfPath(def, "recommendations.place_ref")).toBe("free");
    expect(kindOfPath(def, "inventado")).toBeNull();
  });
});
