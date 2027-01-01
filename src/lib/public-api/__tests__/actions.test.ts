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
const TASK = "f0000000-0000-4000-8000-000000000001";
const TASK_X = "f0000000-0000-4000-8000-000000000002";
const TASK_GONE = "f0000000-0000-4000-8000-000000000003";
const PROVIDER = "f1000000-0000-4000-8000-000000000001";
const PROVIDER_X = "f1000000-0000-4000-8000-000000000002";
const DECISION = "f2000000-0000-4000-8000-000000000001";
const DECISION_X = "f2000000-0000-4000-8000-000000000002";
const LEARNING = "f3000000-0000-4000-8000-000000000001";
const LEARNING_X = "f3000000-0000-4000-8000-000000000002";
const CHANNEL = "f4000000-0000-4000-8000-000000000001";
const CHANNEL_X = "f4000000-0000-4000-8000-000000000002";
const memberships = vi.hoisted(() => ({ rows: [] as Array<Record<string, unknown>> }));

const audit = vi.hoisted(() => ({ write: vi.fn(async () => true) }));
vi.mock("@/lib/audit-log.server", () => ({ writeAuditLog: audit.write }));
const scope = vi.hoisted(() => ({ resolved: "", partners: [] as string[] }));
vi.mock("@/lib/account-scope.server", () => ({ resolveAuthorizedAccountOwnerId: async () => scope.resolved }));
vi.mock("@/lib/account-management.server", () => ({ isAccountPartner: async (userId: string) => scope.partners.includes(userId), COMPANY_MANAGER_ONLY_MESSAGE: "Apenas o titular, um sócio ou o administrador da conta pode alterar esta integração." }));
const screen = vi.hoisted(() => ({
  run: vi.fn(async (_data: unknown, _ctx: { supabase: unknown; userId: string }) => ({ ok: true }) as unknown),
  parse: vi.fn((d: unknown) => d),
}));
vi.mock("@/lib/handoff.functions", () => ({
  parseClaimHandoffConversation: screen.parse,
  runClaimHandoffConversation: screen.run,
  parseTransferHandoffConversation: screen.parse,
  runTransferHandoffConversation: screen.run,
  parseGetHandoffConversation: screen.parse,
  runGetHandoffConversation: screen.run,
}));
vi.mock("@/lib/dashboard.functions", () => ({ parseListDashboardArrivalsBatch: screen.parse, runListDashboardArrivalsBatch: screen.run }));
vi.mock("@/lib/playbook.functions", () => ({ parseGetPlaybook: screen.parse, runGetPlaybook: screen.run }));
vi.mock("@/lib/stakeholders.functions", () => ({ parseDeleteStakeholder: screen.parse, runDeleteStakeholder: screen.run }));
vi.mock("@/lib/recurrences.functions", () => ({ parseListRecurrences: screen.parse, runListRecurrences: screen.run }));
vi.mock("@/lib/team.functions", () => ({ parseListMyTeam: screen.parse, runListMyTeam: screen.run }));
vi.mock("@/lib/chat-attachments.functions", () => ({ parseSignChatAttachmentUrl: screen.parse, runSignChatAttachmentUrl: screen.run }));
vi.mock("@/lib/permissions.functions", () => ({ parseGetPermissionWorkspace: screen.parse, runGetPermissionWorkspace: screen.run }));
vi.mock("@/lib/channex.functions", () => ({ parseSetListingSender: screen.parse, runSetListingSender: screen.run }));
vi.mock("@/lib/tasks.functions", () => ({ parseRestoreTask: screen.parse, runRestoreTask: screen.run }));
vi.mock("@/lib/guest-ai-decision.functions", () => ({ parseDecideHumanDecisionFn: screen.parse, runDecideHumanDecisionFn: screen.run }));
vi.mock("@/lib/atendimento.functions", () => ({
  parseEditLearning: screen.parse,
  runEditLearning: screen.run,
  parseReviewLearning: screen.parse,
  runReviewLearning: screen.run,
  parseInstructAi: screen.parse,
  runInstructAi: screen.run,
}));
vi.mock("@/lib/guest-ai-decision-rule.functions", () => ({ parseConsolidateDecisionFn: screen.parse, runConsolidateDecisionFn: screen.run }));
vi.mock("@/lib/property-covers.functions", () => ({ parseGetPropertyCovers: screen.parse, runGetPropertyCovers: screen.run }));
vi.mock("@/lib/reservation-records.functions", () => ({ parseRestoreReservationRecord: screen.parse, runRestoreReservationRecord: screen.run }));
const channels = vi.hoisted(() => ({ scope: null as Set<string> | null }));
vi.mock("@/lib/airbnb-accounts.server", () => ({ accountChannelScope: async () => channels.scope }));

import type { ApiCaller, ApiDb } from "../auth.server";
import { MODULE_CONVENTIONS } from "../action-auto-discovery.server";
import { API_ACTIONS, COMPANY_MANAGEMENT_ACTIONS, actionsFor } from "../actions";
import { ACTION_MODULES, collectIds, kindOfPath, runAction, valuesAt } from "../actions.server";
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
    service_providers: [
      { id: PROVIDER, account_owner_id: OWNER },
      { id: PROVIDER_X, account_owner_id: OTHER },
    ],
    tasks: [
      { id: TASK, account_owner_id: OWNER, property_id: P1 },
      { id: TASK_X, account_owner_id: OTHER, property_id: PX },
    ],
    guest_ai_human_decisions: [
      { id: DECISION, conversation_id: CONV },
      { id: DECISION_X, conversation_id: CONV_X },
    ],
    guest_ai_learning_entries: [
      { id: LEARNING, owner_id: OWNER },
      { id: LEARNING_X, owner_id: OTHER },
    ],
    property_listing_raw_data: [
      { airbnb_listing_id: "111", property_id: P1 },
      { airbnb_listing_id: "999", property_id: PX },
    ],
    channex_twin_links: [
      { twin_listing_id: "222", owner_id: OWNER, status: "active" },
      { twin_listing_id: "888", owner_id: OTHER, status: "active" },
    ],
    account_members: memberships.rows,
  });
const ALL = [...API_SCOPES] as ApiScope[];
const caller = (over: Partial<ApiCaller> = {}): ApiCaller => ({ keyId: "k1", ownerId: OWNER, scopes: ALL, propertyIds: null, ...over });
const call = (name: string, body: Row, over: Partial<ApiCaller> = {}, propertyIds = [P1, P2]) => runAction({ db: db(), caller: caller(over), propertyIds, name, body });

beforeEach(() => {
  screen.run.mockClear();
  screen.parse.mockClear();
  audit.write.mockClear();
  scope.resolved = OWNER;
  scope.partners = [];
  channels.scope = new Set([CHANNEL]);
  memberships.rows = [];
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

  /** Rotina que entra sozinha: módulo com convenção, com o validador e o corpo no formato das telas. */
  const entersAlone = (name: string) =>
    [...sources].some(([file, code]) => {
      const module = file.slice(root.length + 1).replace(/\.functions\.ts$/, "");
      const P = name.charAt(0).toUpperCase() + name.slice(1);
      return module in MODULE_CONVENTIONS && code.includes(`export const ${name} = createServerFn`) && code.includes(`export const parse${P} =`) && code.includes(`export const run${P} = createServerOnlyFn`);
    });

  it("toda rotina de tela tem destino na API (catálogo, cobertura ou entrada automática), e nada sobra", () => {
    expect(new Set(screenFns).size).toBe(screenFns.length);
    const classified = [...actionNames, ...Object.keys(SCREEN_COVERAGE)];
    expect(new Set(classified).size, "rotina classificada duas vezes").toBe(classified.length);
    // Sem linha de rotina que não existe mais, e sem rotina que não entra sozinha nem foi classificada.
    expect(classified.filter((n) => !screenFns.includes(n))).toEqual([]);
    expect(screenFns.filter((n) => !classified.includes(n) && !entersAlone(n))).toEqual([]);
  });

  it("os motivos são os da lista fechada e toda rota citada existe no registro", () => {
    const paths = new Set(API_RESOURCES.map((r) => r.path));
    for (const [name, why] of Object.entries(SCREEN_COVERAGE)) {
      if (why.startsWith("route:")) expect(paths.has(why.slice(6)), `${name} → ${why}`).toBe(true);
      else expect(why, name).toMatch(/^(session|guest|platform|interactive|ai|utility|internal|pending:[a-z]+)$/);
    }
  });

  it("não há dívida: nada que a conta edita pela tela fica fora da API (ordem do titular, 17/12/2026)", () => {
    expect(pendingCoverage()).toEqual({});
    // Fora por motivo, as rotinas ligadas à IA são só estas: o Assistente do painel (isolado pela sessão da
    // própria pessoa) e a tradução pública. As três de ensino entraram em 25/12/2026.
    const ai = Object.entries(SCREEN_COVERAGE).filter(([, why]) => why === "ai").map(([n]) => n).sort();
    expect(ai).toEqual(["askAssistant", "listAssistantThread", "queueAssistantMessage", "recordAssistantAction", "transcribeAssistantAudio", "translateMessage"]);
    // Lista de apoio de tela não é motivo para ficar fora: todas viraram leitura da API.
    expect(Object.values(SCREEN_COVERAGE)).not.toContain("internal");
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
      expect(code, a.name).toMatch(new RegExp(`(=>|return) run${P}\\((data|undefined), context\\)`));
      expect(Object.keys(ACTION_MODULES), a.module).toContain(a.module);
      expect(API_SCOPES).toContain(a.scope);
      for (const s of a.also ?? []) expect(API_SCOPES).toContain(s);
      expect(a.scope.endsWith(a.kind === "read" ? ":read" : ":write"), `${a.name}: ${a.scope}`).toBe(true);
      if (a.propertyScope) expect(a.ids?.[a.propertyScope], a.name).toBe("property");
      // Rotina que recebe caminho de arquivo tem de provar a pasta do imóvel.
      if (/\bpath: z\.string\(\)/.test(code?.slice(code.indexOf(`export const parse${P} = `), code.indexOf(`export const ${a.name} = createServerFn`)) ?? "")) {
        expect(Object.values(a.strings ?? {}), a.name).toContain("storage_path");
      }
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

  it("integração da empresa: chave de alguém da equipe só altera se a pessoa for sócia; a do titular segue valendo", async () => {
    // Toda ação da lista existe no catálogo (nome trocado não pode deixar a trava solta).
    for (const name of COMPANY_MANAGEMENT_ACTIONS) expect(API_ACTIONS.some((a) => a.name === name)).toBe(true);
    await expect(call("setListingSender", { listingIds: ["111"], channelId: CHANNEL }, { memberUserId: USER_B })).rejects.toThrow("Apenas o titular, um sócio");
    expect(screen.run).not.toHaveBeenCalled();
    scope.partners = [USER_B];
    await call("setListingSender", { listingIds: ["111"], channelId: CHANNEL }, { memberUserId: USER_B });
    await call("setListingSender", { listingIds: ["111"], channelId: CHANNEL });
    expect(screen.run).toHaveBeenCalledTimes(2);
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

  it("arquivo: só da pasta de um imóvel da chave, sem subir de pasta", async () => {
    await call("signChatAttachmentUrl", { path: `${P1}/${CONV}/staff-a.jpg` });
    expect(screen.run).toHaveBeenCalledTimes(1);
    for (const path of [`${PX}/x/a.jpg`, `${P1}/../${PX}/a.jpg`, "a.jpg", `${P1}//a.jpg`]) {
      await expect(call("signChatAttachmentUrl", { path })).rejects.toBeInstanceOf(ApiNotFoundError);
    }
    await expect(call("signChatAttachmentUrl", { path: `${P1}/a.jpg` }, { propertyIds: [P2] }, [P2])).rejects.toBeInstanceOf(ApiNotFoundError);
    expect(screen.run).toHaveBeenCalledTimes(1);
  });

  it("imóvel escrito em outro formato de UUID não escapa da prova, e arquivo de registro restaurado tem de ser do imóvel", async () => {
    await call("getPropertyCovers", { propertyIds: [P1] });
    expect(screen.run).toHaveBeenCalledTimes(1);
    await expect(call("getPropertyCovers", { propertyIds: [PX.replaceAll("-", "")] })).rejects.toBeInstanceOf(ApiNotFoundError);
    await expect(call("getPropertyCovers", { propertyIds: [`{${PX}}`] })).rejects.toBeInstanceOf(ApiNotFoundError);
    const removed = { id: TASK_GONE, property_id: P1, storage_path: `${PX}/api/a.jpg` };
    await expect(call("restoreReservationRecord", { removed: [removed] })).rejects.toBeInstanceOf(ApiNotFoundError);
    expect(screen.run).toHaveBeenCalledTimes(1);
  });

  it("anúncio e conta do Airbnb: só os da conta da chave (gêmeo ativo conta, anúncio alheio não)", async () => {
    await call("setListingSender", { listingIds: ["111", "222"], channelId: CHANNEL });
    expect(screen.run).toHaveBeenCalledTimes(1);
    await expect(call("setListingSender", { listingIds: ["111", "999"], channelId: CHANNEL })).rejects.toBeInstanceOf(ApiNotFoundError);
    await expect(call("setListingSender", { listingIds: ["888"], channelId: CHANNEL })).rejects.toBeInstanceOf(ApiNotFoundError);
    await expect(call("setListingSender", { listingIds: ["111"], channelId: CHANNEL_X })).rejects.toBeInstanceOf(ApiNotFoundError);
    expect(screen.run).toHaveBeenCalledTimes(1);
  });

  it("tela antiga de permissões: sempre no contexto da conta, e só para quem não é membro de outra conta", async () => {
    await call("getPermissionWorkspace", {});
    expect(screen.parse).toHaveBeenLastCalledWith({ context: "account" });
    await expect(call("getPermissionWorkspace", { context: "saas" })).rejects.toBeInstanceOf(ApiInputError);
    memberships.rows = [{ member_user_id: OWNER, owner_id: OTHER, status: "active" }];
    await expect(call("getPermissionWorkspace", {})).rejects.toBeInstanceOf(ApiRuleError);
    expect(screen.run).toHaveBeenCalledTimes(1);
  });

  it("desfazer: pendência, prestador e quem paga têm de ser da conta; pendência apagada pode voltar", async () => {
    await call("restoreTask", { before: { id: TASK, resolved_by_provider_id: PROVIDER, cost_payer_id: OWNER_ROW } });
    expect(screen.run).toHaveBeenCalledTimes(1);
    await expect(call("restoreTask", { before: { id: TASK_X } })).rejects.toBeInstanceOf(ApiNotFoundError);
    await expect(call("restoreTask", { before: { id: TASK, resolved_by_provider_id: PROVIDER_X } })).rejects.toBeInstanceOf(ApiNotFoundError);
    await expect(call("restoreTask", { before: { id: TASK, cost_payer_id: OWNER_ROW_X } })).rejects.toBeInstanceOf(ApiNotFoundError);
    expect(screen.run).toHaveBeenCalledTimes(1);
    const removed = { id: TASK_GONE, property_id: P1, task_id: TASK_GONE };
    await call("restoreReservationRecord", { removed: [removed], removedTasks: [{ id: TASK_GONE, account_owner_id: OWNER, property_id: P1 }] });
    expect(screen.run).toHaveBeenCalledTimes(2);
    // Pendência que existe em outra conta não é sobrescrita, e o registro não volta para imóvel alheio.
    await expect(call("restoreReservationRecord", { removed: [removed], removedTasks: [{ id: TASK_X, property_id: P1 }] })).rejects.toBeInstanceOf(ApiNotFoundError);
    await expect(call("restoreReservationRecord", { removed: [{ ...removed, property_id: PX }] })).rejects.toBeInstanceOf(ApiNotFoundError);
    await expect(call("restoreReservationRecord", { removed: [removed], removedTasks: [{ id: TASK_GONE, account_owner_id: OTHER }] })).rejects.toBeInstanceOf(ApiNotFoundError);
    expect(screen.run).toHaveBeenCalledTimes(2);
  });

  it("IA: decisão pendente e aprendizado só da conta da chave", async () => {
    await call("decideHumanDecisionFn", { decisionId: DECISION, optionId: "approve" });
    await call("editLearning", { id: LEARNING, statement: "texto" });
    expect(screen.run).toHaveBeenCalledTimes(2);
    await expect(call("decideHumanDecisionFn", { decisionId: DECISION_X, optionId: "approve" })).rejects.toBeInstanceOf(ApiNotFoundError);
    await expect(call("editLearning", { id: LEARNING_X, statement: "texto" })).rejects.toBeInstanceOf(ApiNotFoundError);
    await expect(call("decideHumanDecisionFn", { decisionId: DECISION, optionId: "approve" }, { scopes: ["chat:write"] })).rejects.toBeInstanceOf(ApiScopeError);
    expect(screen.run).toHaveBeenCalledTimes(2);
  });

  it("IA: ensinar pela API só com registros da conta, com as permissões e sem chave restrita quando vale para a conta", async () => {
    await call("reviewLearning", { id: LEARNING, action: "approve" });
    await call("consolidateDecisionFn", { decisionId: DECISION, choice: "rule", scope: "multiple", propertyIds: [P2] });
    await call("instructAi", { conversationId: CONV, instruction: "texto", teach: true, propertyIds: [P1], alsoConversationIds: [] });
    expect(screen.run).toHaveBeenCalledTimes(3);
    await expect(call("reviewLearning", { id: LEARNING_X, action: "approve" })).rejects.toBeInstanceOf(ApiNotFoundError);
    await expect(call("consolidateDecisionFn", { decisionId: DECISION_X, choice: "once" })).rejects.toBeInstanceOf(ApiNotFoundError);
    await expect(call("consolidateDecisionFn", { decisionId: DECISION, choice: "rule", propertyIds: [PX] })).rejects.toBeInstanceOf(ApiNotFoundError);
    await expect(call("instructAi", { conversationId: CONV_X, instruction: "texto", teach: false, propertyIds: [] })).rejects.toBeInstanceOf(ApiNotFoundError);
    await expect(call("instructAi", { conversationId: CONV, instruction: "texto", teach: false, propertyIds: [], alsoConversationIds: [CONV_X] })).rejects.toBeInstanceOf(ApiNotFoundError);
    await expect(call("instructAi", { conversationId: CONV, instruction: "texto", teach: true, propertyIds: [PX] })).rejects.toBeInstanceOf(ApiNotFoundError);
    await expect(call("instructAi", { conversationId: CONV, instruction: "texto", teach: false, propertyIds: [] }, { scopes: ["ai:write"] })).rejects.toBeInstanceOf(ApiScopeError);
    await expect(call("reviewLearning", { id: LEARNING, action: "approve" }, { propertyIds: [P1] }, [P1])).rejects.toBeInstanceOf(ApiRuleError);
    expect(screen.run).toHaveBeenCalledTimes(3);
  });

  it("valores de um caminho declarado são lidos atravessando listas", () => {
    expect(valuesAt({ items: [{ listingId: "1" }, { listingId: "2" }], path: "a/b" }, "items.listingId")).toEqual(["1", "2"]);
    expect(valuesAt({ listingIds: ["1", "2"] }, "listingIds")).toEqual(["1", "2"]);
    expect(valuesAt({}, "media.path")).toEqual([]);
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

describe("Fase 50b: leitura completa de cada tela pela mesma rotina (ordem do titular, 18/12/2026)", () => {
  const ALL_EXCEPT = (...out: string[]) => ALL.filter((s) => !out.includes(s));

  it("cartões do painel: exigem a permissão de valores, valem para a conta inteira e a conta é sempre a da chave", async () => {
    await expect(call("listDashboardArrivalsBatch", { requests: [{ kind: "checkin", range: "today" }] }, { scopes: ALL_EXCEPT("finance:read") })).rejects.toBeInstanceOf(ApiScopeError);
    await expect(call("listDashboardArrivalsBatch", { requests: [{ kind: "checkin", range: "today" }] }, { propertyIds: [P1] }, [P1])).rejects.toBeInstanceOf(ApiRuleError);
    await expect(call("listDashboardArrivalsBatch", { ownerId: OTHER, requests: [] })).rejects.toBeInstanceOf(ApiNotFoundError);
    expect(screen.run).not.toHaveBeenCalled();
    await call("listDashboardArrivalsBatch", { requests: [{ kind: "checkin", range: "today" }] });
    expect(screen.parse).toHaveBeenLastCalledWith({ ownerId: OWNER, requests: [{ kind: "checkin", range: "today" }] });
    expect(screen.run.mock.calls[0]?.[1]?.userId).toBe(OWNER);
  });

  it("Dossiê completo: só com a permissão de acessos, e só de imóvel da chave", async () => {
    await expect(call("getPlaybook", { propertyId: P1 }, { scopes: ALL_EXCEPT("access:read") })).rejects.toBeInstanceOf(ApiScopeError);
    await expect(call("getPlaybook", { propertyId: PX })).rejects.toBeInstanceOf(ApiNotFoundError);
    await expect(call("getPlaybook", { propertyId: P2 }, { propertyIds: [P1] }, [P1])).rejects.toBeInstanceOf(ApiNotFoundError);
    expect(screen.run).not.toHaveBeenCalled();
    await call("getPlaybook", { propertyId: P1 });
    expect(screen.run).toHaveBeenCalledTimes(1);
  });

  it("conversa completa: só de imóvel da chave", async () => {
    await expect(call("getHandoffConversation", { conversationId: CONV_X })).rejects.toBeInstanceOf(ApiNotFoundError);
    await call("getHandoffConversation", { conversationId: CONV });
    expect(screen.run).toHaveBeenCalledTimes(1);
  });

  it("toda leitura de tela que tinha só um atalho enxuto agora também sai inteira pelo catálogo", () => {
    const full = ["listDashboardArrivalsBatch", "listConcludedArrivals", "listNoShowArrivals", "getOccupancyBoard", "getCleaningStats", "getCleaningProviderBoard", "getPlaybook", "getHandoffConversation", "listHandoffConversations", "listStakeholders", "getStakeholderDetail", "listTasks", "listBankConnections"];
    const names = API_ACTIONS.filter((a) => a.kind === "read").map((a) => a.name);
    for (const n of full) expect(names, n).toContain(n);
    // Nenhuma leitura de tela ficou só no atalho: o que resta em "route:" é escrita (ou a rota é a própria leitura inteira).
    const routeReads = Object.entries(SCREEN_COVERAGE).filter(([n, why]) => why.startsWith("route:") && /^(list|get)/.test(n)).map(([n]) => n).sort();
    expect(routeReads).toEqual(["getAccountActivitiesSummaryFn", "getAccountIntegrationsStatus", "getChannexStatus", "getClicksignDocumentFile", "getConnectedListingsInventory", "getOwnerLooseDocFile", "listAccountActivitiesFn", "listActivePropertyOwnersForSelect", "listActivityOperatorsFn", "listMyProperties", "listMyPropertiesBrief"].filter((n) => !names.includes(n)).sort());
  });
});
