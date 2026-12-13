/**
 * ESCOPO MULTI-TENANT EM CÓDIGO (Fase 47, 13/12/2026 — defesa em profundidade contra IDOR).
 *
 * O RLS do banco já recorta tarefas, imóveis e lançamentos por conta. Estas checagens repetem a MESMA regra no
 * servidor, ANTES de qualquer escrita/leitura sensível, para que um UUID de outro anfitrião seja recusado mesmo
 * se uma política do banco for afrouxada por engano:
 *  - as linhas são localizadas com o cliente de serviço (só colunas de dono/escopo, nunca dados), para que a
 *    decisão não dependa do próprio RLS que está sendo reforçado;
 *  - a autorização usa as funções oficiais do banco com a sessão do usuário (`user_can_access_property`,
 *    `is_account_member`, `member_sees_all_properties`, `has_role`), espelhando a política
 *    "Account can manage tasks" (titular OU membro ativo que enxerga o imóvel; sem imóvel, membro com acesso a
 *    todos os imóveis);
 *  - qualquer id inexistente, de outra conta ou fora do recorte do membro recusa a operação INTEIRA com a mesma
 *    frase (sem diferenciar "não existe" de "não é seu");
 *  - falha ao consultar = recusa (fail-closed), com frase simples.
 * Leitura (detalhe financeiro) aceita também o administrador do SaaS, como a política "SaaS admin reads all";
 * escrita nunca, como o RLS de escrita.
 */

export const TENANT_ACCESS_DENIED_MESSAGE = "Acesso negado: recurso não pertence à sua conta.";
export const TENANT_CHECK_FAILED_MESSAGE = "Não foi possível confirmar o acesso agora. Tente novamente.";

export class TenantAccessDeniedError extends Error {
  constructor(message: string = TENANT_ACCESS_DENIED_MESSAGE) {
    super(message);
    this.name = "TenantAccessDeniedError";
  }
}

type RpcResult = { data: unknown; error: { message: string } | null };
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyDb = { from: (t: string) => any };

export interface TenantScopeDeps {
  userId: string;
  /** Cliente com a sessão do usuário (para as funções de autorização do banco). */
  userDb: { rpc: (fn: string, args: Record<string, unknown>) => PromiseLike<RpcResult> };
  /** Cliente de serviço (localiza as linhas e seus donos, sem passar pelo RLS). */
  adminDb: AnyDb;
}

/** Monta as dependências a partir do contexto de uma server function autenticada. */
export async function tenantScopeFromContext(context: { supabase: unknown; userId: string }): Promise<TenantScopeDeps> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return {
    userId: context.userId,
    userDb: context.supabase as TenantScopeDeps["userDb"],
    adminDb: supabaseAdmin as unknown as AnyDb,
  };
}

const deny = (): never => {
  throw new TenantAccessDeniedError();
};
const checkFailed = (): never => {
  throw new Error(TENANT_CHECK_FAILED_MESSAGE);
};

function unique(ids: ReadonlyArray<string | null | undefined>): string[] {
  return Array.from(new Set(ids.filter((v): v is string => typeof v === "string" && v.length > 0)));
}

/** Avaliador com memória por chamada: cada pergunta ao banco é feita uma vez só. */
class ScopeEvaluator {
  private readonly cache = new Map<string, Promise<boolean>>();
  constructor(private readonly deps: TenantScopeDeps) {}

  private ask(key: string, fn: string, args: Record<string, unknown>): Promise<boolean> {
    let p = this.cache.get(key);
    if (!p) {
      p = Promise.resolve(this.deps.userDb.rpc(fn, args)).then((r) => {
        if (r.error) checkFailed();
        return r.data === true;
      });
      this.cache.set(key, p);
    }
    return p;
  }

  canSeeProperty(propertyId: string): Promise<boolean> {
    return this.ask(`p:${propertyId}`, "user_can_access_property", {
      _user_id: this.deps.userId,
      _property_id: propertyId,
    });
  }
  isMember(ownerId: string): Promise<boolean> {
    return this.ask(`m:${ownerId}`, "is_account_member", { _user_id: this.deps.userId, _owner_id: ownerId });
  }
  seesAllProperties(ownerId: string): Promise<boolean> {
    return this.ask(`a:${ownerId}`, "member_sees_all_properties", {
      _user_id: this.deps.userId,
      _owner_id: ownerId,
    });
  }
  isSaasAdmin(): Promise<boolean> {
    return this.ask("admin", "has_role", { _user_id: this.deps.userId, _role: "admin" });
  }

  /** Mesma regra da política de escrita das tarefas. */
  async canWriteAccountRow(accountOwnerId: string, propertyId: string | null): Promise<boolean> {
    if (accountOwnerId === this.deps.userId) return true;
    if (!(await this.isMember(accountOwnerId))) return false;
    return propertyId ? this.canSeeProperty(propertyId) : this.seesAllProperties(accountOwnerId);
  }
}

async function readRows<T>(db: AnyDb, table: string, columns: string, ids: string[]): Promise<T[]> {
  if (ids.length === 0) return [];
  const { data, error } = await db.from(table).select(columns).in("id", ids);
  if (error) checkFailed();
  return (data ?? []) as T[];
}

type TaskScopeRow = { id: string; account_owner_id: string | null; property_id: string | null };

/**
 * Toda tarefa da lista precisa existir e ser gerenciável pelo usuário (e, se informado, pertencer à conta
 * `expectedAccountOwnerId`). Uma só fora do escopo recusa o lote inteiro.
 */
export async function assertTasksWritable(
  deps: TenantScopeDeps,
  taskIds: readonly string[],
  opts: { expectedAccountOwnerId?: string | null } = {},
): Promise<void> {
  const ids = unique(taskIds);
  if (ids.length === 0) deny();
  const rows = await readRows<TaskScopeRow>(deps.adminDb, "tasks", "id, account_owner_id, property_id", ids);
  if (rows.length !== ids.length) deny();
  const ev = new ScopeEvaluator(deps);
  for (const row of rows) {
    if (!row.account_owner_id) deny();
    if (opts.expectedAccountOwnerId && row.account_owner_id !== opts.expectedAccountOwnerId) deny();
    if (!(await ev.canWriteAccountRow(row.account_owner_id as string, row.property_id ?? null))) deny();
  }
}

/** Imóveis em lote: todos precisam existir e ser editáveis pelo usuário (titular ou membro que enxerga o imóvel). */
export async function assertPropertiesWritable(deps: TenantScopeDeps, propertyIds: readonly string[]): Promise<void> {
  const ids = unique(propertyIds);
  if (ids.length === 0) deny();
  const rows = await readRows<{ id: string; owner_id: string | null }>(deps.adminDb, "properties", "id, owner_id", ids);
  if (rows.length !== ids.length) deny();
  const ev = new ScopeEvaluator(deps);
  for (const row of rows) {
    if (!row.owner_id) deny();
    if (row.owner_id === deps.userId) continue;
    if (!(await ev.isMember(row.owner_id as string)) || !(await ev.canSeeProperty(row.id))) deny();
  }
}

/**
 * Vínculos de uma tarefa NOVA: imóvel, proprietário, reserva e acesso do guia precisam ser da conta escolhida e,
 * para o imóvel, visíveis ao usuário. Impede criar pendência na conta A apontando para o imóvel da conta B.
 */
export async function assertTaskLinksInScope(
  deps: TenantScopeDeps,
  links: {
    accountOwnerId: string;
    propertyId?: string | null;
    ownerContactId?: string | null;
    reservationId?: string | null;
    logId?: string | null;
  },
): Promise<void> {
  const ev = new ScopeEvaluator(deps);
  const propertyIds: string[] = [];
  if (links.propertyId) propertyIds.push(links.propertyId);
  if (links.reservationId) {
    const [r] = await readRows<{ id: string; property_id: string | null }>(
      deps.adminDb,
      "property_reservations",
      "id, property_id",
      [links.reservationId],
    );
    if (!r?.property_id) deny();
    propertyIds.push(r!.property_id as string);
  }
  if (links.logId) {
    const [l] = await readRows<{ id: string; property_id: string | null }>(
      deps.adminDb,
      "guide_access_logs",
      "id, property_id",
      [links.logId],
    );
    if (!l?.property_id) deny();
    propertyIds.push(l!.property_id as string);
  }
  const props = await readRows<{ id: string; owner_id: string | null }>(
    deps.adminDb,
    "properties",
    "id, owner_id",
    unique(propertyIds),
  );
  if (props.length !== unique(propertyIds).length) deny();
  for (const p of props) {
    if (p.owner_id !== links.accountOwnerId) deny();
    if (!(await ev.canWriteAccountRow(links.accountOwnerId, p.id))) deny();
  }
  // Reserva/acesso do guia precisam ser do MESMO imóvel da pendência.
  if (unique(propertyIds).length > 1) deny();
  if (links.ownerContactId) {
    const [o] = await readRows<{ id: string; account_owner_id: string | null }>(
      deps.adminDb,
      "property_owners",
      "id, account_owner_id",
      [links.ownerContactId],
    );
    if (!o || o.account_owner_id !== links.accountOwnerId) deny();
  }
  if (propertyIds.length === 0 && !(await ev.canWriteAccountRow(links.accountOwnerId, null))) deny();
}

/**
 * Estadia da baixa de limpeza (reserva e/ou acesso do guia) precisa ser do mesmo imóvel da tarefa, quando a tarefa
 * tem imóvel, e sempre de um imóvel da conta da tarefa.
 */
export async function assertStayMatchesTask(
  deps: TenantScopeDeps,
  taskId: string,
  stay: { reservationId?: string | null; logId?: string | null },
): Promise<void> {
  const [task] = await readRows<TaskScopeRow>(deps.adminDb, "tasks", "id, account_owner_id, property_id", [taskId]);
  if (!task?.account_owner_id) deny();
  const stayProps: string[] = [];
  if (stay.reservationId) {
    const [r] = await readRows<{ id: string; property_id: string | null }>(
      deps.adminDb,
      "property_reservations",
      "id, property_id",
      [stay.reservationId],
    );
    if (!r?.property_id) deny();
    stayProps.push(r!.property_id as string);
  }
  if (stay.logId) {
    const [l] = await readRows<{ id: string; property_id: string | null }>(
      deps.adminDb,
      "guide_access_logs",
      "id, property_id",
      [stay.logId],
    );
    if (!l?.property_id) deny();
    stayProps.push(l!.property_id as string);
  }
  const ids = unique(stayProps);
  if (ids.length === 0) return;
  if (task!.property_id && ids.some((id) => id !== task!.property_id)) deny();
  const props = await readRows<{ id: string; owner_id: string | null }>(deps.adminDb, "properties", "id, owner_id", ids);
  if (props.length !== ids.length || props.some((p) => p.owner_id !== task!.account_owner_id)) deny();
}

/**
 * LEITURA do detalhe financeiro (Financeiro, Serviços, Limpeza): a tarefa/conclusão e TODA reserva ou acesso do
 * guia citados (inclusive os ids mandados direto pelo navegador) precisam ser de imóveis que o usuário enxerga.
 * Serviço extra inexistente também é recusado (mesma frase, sem revelar existência).
 */
export async function assertFinanceEntryReadable(
  deps: TenantScopeDeps,
  entry: { kind: "extra" | "cleaning"; id: string; reservationId?: string | null; logId?: string | null },
): Promise<void> {
  const ev = new ScopeEvaluator(deps);
  if (await ev.isSaasAdmin()) return;
  const propertyIds: string[] = [];
  const reservationIds = unique([entry.reservationId]);
  const logIds = unique([entry.logId]);

  if (entry.kind === "extra") {
    let [task] = await readRows<TaskScopeRow & { log_id: string | null; reservation_id: string | null }>(
      deps.adminDb,
      "tasks",
      "id, account_owner_id, property_id, log_id, reservation_id",
      [entry.id],
    );
    if (!task) {
      const [c] = await readRows<{ id: string; task_id: string | null; log_id: string | null; reservation_id: string | null }>(
        deps.adminDb,
        "task_completions",
        "id, task_id, log_id, reservation_id",
        [entry.id],
      );
      if (!c?.task_id) deny();
      [task] = await readRows<TaskScopeRow & { log_id: string | null; reservation_id: string | null }>(
        deps.adminDb,
        "tasks",
        "id, account_owner_id, property_id, log_id, reservation_id",
        [c!.task_id as string],
      );
      if (!task) deny();
      reservationIds.push(...unique([c!.reservation_id]));
      logIds.push(...unique([c!.log_id]));
    }
    if (!task!.account_owner_id) deny();
    reservationIds.push(...unique([task!.reservation_id]));
    logIds.push(...unique([task!.log_id]));
    if (task!.property_id) propertyIds.push(task!.property_id);
    else if (!(await ev.canWriteAccountRow(task!.account_owner_id as string, null))) deny();
  }

  const resIds = unique(reservationIds);
  const res = await readRows<{ id: string; property_id: string | null }>(
    deps.adminDb,
    "property_reservations",
    "id, property_id",
    resIds,
  );
  if (res.length !== resIds.length || res.some((r) => !r.property_id)) deny();
  propertyIds.push(...res.map((r) => r.property_id as string));

  const lIds = unique(logIds);
  const logs = await readRows<{ id: string; property_id: string | null }>(
    deps.adminDb,
    "guide_access_logs",
    "id, property_id",
    lIds,
  );
  if (logs.length !== lIds.length || logs.some((l) => !l.property_id)) deny();
  propertyIds.push(...logs.map((l) => l.property_id as string));

  if (entry.kind === "cleaning" && propertyIds.length === 0) deny();
  for (const pid of unique(propertyIds)) {
    if (!(await ev.canSeeProperty(pid))) deny();
  }
}
