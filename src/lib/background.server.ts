/**
 * TRABALHO EM SEGUNDO PLANO DENTRO DO CICLO DE VIDA DA REQUISIÇÃO (Gate G1, risco R2, 06/11/2026).
 *
 * No Cloudflare Worker, uma promessa solta (`void (async () => …)()`) pode ser encerrada junto com a resposta:
 * foi o que deixou uma sugestão da IA presa em `generating`. Regra deste módulo: NUNCA soltar promessa.
 *  - Com `waitUntil` do Worker disponível (o nitro o pendura no `Request` da Cloudflare; `src/server.ts`
 *    o registra aqui no início de cada requisição), a tarefa é entregue ao `waitUntil` e a resposta não espera.
 *  - Sem `waitUntil`, mas dentro de uma requisição (`src/server.ts`): a tarefa entra na lista da requisição e
 *    `src/server.ts` a AGUARDA antes de devolver a resposta — o fluxo do canal (fallback humano, push) não
 *    espera por ela, só a resposta final. Mais lenta, nunca órfã.
 *  - Fora de qualquer requisição (scripts, testes): a promessa devolvida só resolve quando a tarefa termina.
 * A tarefa nunca rejeita para o chamador: erros são do próprio chamador (que já os trata) ou viram log fechado.
 */
import { AsyncLocalStorage } from "node:async_hooks";
import { createServerOnlyFn } from "@tanstack/react-start";

type WaitUntil = (promise: Promise<unknown>) => void;
export interface LifecycleStore {
  waitUntil: WaitUntil | null;
  /** Tarefas sem `waitUntil`: aguardadas por `src/server.ts` antes de devolver a resposta. */
  pending: Promise<void>[];
}

// Explicit compiler boundary: the filename alone must not pull node:async_hooks
// into the browser through transitive imports of server-function modules.
let storage: AsyncLocalStorage<LifecycleStore> | undefined;
const getStorage = createServerOnlyFn(() => {
  storage ??= new AsyncLocalStorage<LifecycleStore>();
  return storage;
});

/** Extrai o `waitUntil` do Worker (nitro: `request.waitUntil`; contexto de execução: `ctx.waitUntil`). */
export const resolveWaitUntil = createServerOnlyFn((request: unknown, ctx?: unknown): WaitUntil | null => {
  const fromReq = (request as { waitUntil?: unknown } | null)?.waitUntil;
  if (typeof fromReq === "function") return fromReq as WaitUntil;
  const c = ctx as { waitUntil?: unknown; context?: { waitUntil?: unknown } } | null | undefined;
  if (c && typeof c.waitUntil === "function") return (c.waitUntil as WaitUntil).bind(c);
  if (c?.context && typeof c.context.waitUntil === "function")
    return (c.context.waitUntil as WaitUntil).bind(c.context);
  return null;
});

/** Cria o estado da requisição (chamado por `src/server.ts`). */
export const createLifecycle = createServerOnlyFn((waitUntil: WaitUntil | null): LifecycleStore => {
  return { waitUntil, pending: [] };
});

/** Executa `fn` com o ciclo de vida da requisição disponível para `runInBackground`. */
export const withRequestLifecycle = createServerOnlyFn(<T>(store: LifecycleStore, fn: () => T): T => {
  return getStorage().run(store, fn);
});

/** Aguarda as tarefas pendentes da requisição (inclusive as agendadas por outras tarefas). Nunca rejeita. */
export const drainLifecycle = createServerOnlyFn(async (store: LifecycleStore): Promise<void> => {
  while (store.pending.length > 0) {
    const batch = store.pending.splice(0, store.pending.length);
    await Promise.allSettled(batch);
  }
});

/** `true` quando há `waitUntil` do Worker para a requisição corrente. */
export const backgroundAvailable = createServerOnlyFn((): boolean => {
  return typeof getStorage().getStore()?.waitUntil === "function";
});

/**
 * Mantém viva uma promessa que a resposta já espera (turno do guia em streaming): se o visitante fecha a página, o Worker
 * pode cancelar o que resta da requisição. Estende por até 30 s após a desconexão, limite da plataforma. Sem `waitUntil`
 * nada muda: pôr na lista da requisição seguraria a resposta até o fim do turno. Devolve a mesma promessa.
 */
export const keepAlive = createServerOnlyFn(<T>(work: Promise<T>): Promise<T> => {
  if (backgroundAvailable()) void runInBackground(() => work);
  return work;
});

/**
 * Agenda `task` sem deixá-la órfã. Devolve uma promessa que o chamador DEVE aguardar:
 *  - com `waitUntil`: resolve imediatamente (a tarefa segue sob o `waitUntil` do Worker);
 *  - sem `waitUntil`, dentro de requisição: resolve imediatamente (a requisição aguarda a tarefa no fim);
 *  - fora de requisição: resolve quando a tarefa termina.
 * Nunca rejeita.
 */
export const runInBackground = createServerOnlyFn((task: () => Promise<unknown>): Promise<void> => {
  const done = (async () => {
    try {
      await task();
    } catch {
      console.error("[background] tarefa falhou (erro interno)");
    }
  })();
  const store = getStorage().getStore();
  if (!store) return done;
  if (store.waitUntil) {
    try {
      store.waitUntil(done);
      return Promise.resolve();
    } catch {
      /* silent — waitUntil rejected, task queued for request execution */
    }
  }
  store.pending.push(done);
  return Promise.resolve();
});
