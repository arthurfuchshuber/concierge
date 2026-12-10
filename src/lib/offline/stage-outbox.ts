/**
 * FILA DE AVANÇOS DE ETAPA GUARDADA NO APARELHO (25/10/2026; universal desde 08/12/2026).
 *
 * Por quê: avançar um card dependia da internet nos segundos seguintes ao
 * toque. Em 4G oscilando o pedido morria, o card sumia só na tela de quem
 * clicou e voltava depois — os demais nunca viam a etapa concluída. Até
 * 08/12/2026 só "Finalizar Limpeza" passava por aqui; agora TODA transição do
 * card (check-in confirmado, check-out confirmado, liberado à limpeza,
 * limpeza concluída e "Limpeza não será realizada") passa.
 *
 * O toque GRAVA o avanço no aparelho (IndexedDB) e esta fila entrega ao
 * servidor com retentativa: ao abrir o painel, ao voltar a internet, ao voltar
 * para a aba e a cada 15 s. O trabalho só some do aparelho quando o servidor
 * confirma. Enquanto pendente, as listas recebem o efeito do avanço por cima
 * do que o servidor devolve (`aplicarPendentes`), para o card não "voltar".
 *
 * Chave: card + etapa de origem (`chaveEtapa`). Dois toques seguidos no mesmo
 * card (check-in e logo check-out) são DOIS trabalhos e saem na ordem em que
 * foram feitos; uma falha transitória interrompe a rodada para a ordem nunca
 * se inverter (um check-in não chega antes da limpeza que o libera).
 *
 * Idempotente no servidor (`alreadyAdvanced` em `runAdvanceArrival`): uma
 * etapa já concluída nunca é reescrita, então o reenvio depois de um sucesso
 * só devolve `alreadyDone` — nunca avança duas etapas.
 *
 * Recusa definitiva (sem permissão, card inexistente, trava do imóvel) sai da
 * fila na hora e avisa; ela não fica retentando. "Não foi possível validar as
 * permissões" (consulta de autorização falhou, H3-a) é tratada como
 * transitória, mas só até `MAX_TENTATIVAS_VALIDACAO` vezes.
 */
import { idbApagar, idbChaves, idbGravar, idbLer } from "@/lib/offline/idb";
import { ehFalhaDeRede } from "@/lib/media-upload";

const PREFIXO = "fila-etapa:";
const VALIDADE_MS = 1000 * 60 * 60 * 24 * 7;
const PRAZO_MS = 45_000;

/** Falha de validação de permissão (consulta caiu) retenta no máximo isto; depois vira recusa. */
export const MAX_TENTATIVAS_VALIDACAO = 8;

export type EtapaOrigem = "checkin" | "stay" | "checkout" | "cleaning";

export type TrabalhoEtapa = {
  rowId: string;
  logId?: string;
  reservationId?: string;
  from: EtapaOrigem;
  cleaningType?: "normal" | "completa";
  skipCleaning?: boolean;
  rotulo: string;
  criadoEm: number;
  tentativas: number;
};

export type EventoEtapa =
  | { tipo: "concluida"; job: TrabalhoEtapa; resultado?: unknown }
  | { tipo: "pendente"; job: TrabalhoEtapa; erro: string }
  | { tipo: "recusada"; job: TrabalhoEtapa; erro: string }
  | { tipo: "mudou" };

type Enviar = (job: TrabalhoEtapa) => Promise<unknown>;

/** Trabalhos pendentes por `chaveEtapa` (card + etapa de origem). */
const memoria = new Map<string, TrabalhoEtapa>();
const ouvintes = new Set<(e: EventoEtapa) => void>();
let enviar: Enviar | null = null;
let rodando: Promise<void> | null = null;
/** Envio em andamento por `chaveEtapa`: resolve true se o servidor confirmou. */
const emEnvio = new Map<string, Promise<boolean>>();

function emitir(e: EventoEtapa) {
  for (const fn of ouvintes) fn(e);
}

export function ouvirEtapas(fn: (e: EventoEtapa) => void): () => void {
  ouvintes.add(fn);
  return () => ouvintes.delete(fn);
}

export function configurarEtapas(fn: Enviar) {
  enviar = fn;
}

/** Chave do trabalho: o mesmo card pode ter mais de uma etapa na fila (check-in e depois check-out). */
export function chaveEtapa(job: Pick<TrabalhoEtapa, "rowId" | "from" | "skipCleaning">): string {
  return `${job.rowId}|${job.skipCleaning ? "skip" : job.from}`;
}

function emOrdem(): TrabalhoEtapa[] {
  return [...memoria.values()].sort((a, b) => a.criadoEm - b.criadoEm);
}

/** IDs de card com avanço ainda não confirmado pelo servidor. */
export function etapasPendentes(): ReadonlySet<string> {
  return new Set([...memoria.values()].map((j) => j.rowId));
}

type Linha = { logId: string; status?: string };

/**
 * Aplica às listas do funil o efeito dos avanços ainda na fila, por cima do
 * que o servidor devolveu (mesmo efeito do patch otimista de
 * `OperationWorkspace`): sem isto, uma recarga antes da entrega fazia o card
 * voltar para a coluna de origem.
 *  - lista de chegadas: check-in → "done"; check-out (de Em Estadia) e
 *    "Limpeza não será realizada" → sai da lista;
 *  - lista de saídas: check-out confirmado/liberado à limpeza → "done";
 *    limpeza concluída e "Limpeza não será realizada" → sai da lista.
 */
export function aplicarPendentes<T extends { rows?: Array<Linha> } | undefined | null>(
  lista: "checkin" | "checkout",
  data: T,
): T {
  if (!data || !data.rows || memoria.size === 0) return data;
  const sai = new Set<string>();
  const feito = new Set<string>();
  for (const j of memoria.values()) {
    if (j.skipCleaning) sai.add(j.rowId);
    else if (lista === "checkin") {
      if (j.from === "checkin") feito.add(j.rowId);
      else if (j.from === "stay") sai.add(j.rowId);
    } else if (j.from === "cleaning") sai.add(j.rowId);
    else if (j.from === "stay" || j.from === "checkout") feito.add(j.rowId);
  }
  if (sai.size === 0 && feito.size === 0) return data;
  const rows = data.rows
    .filter((r) => !sai.has(r.logId))
    .map((r) => (feito.has(r.logId) && r.status !== "done" ? { ...r, status: "done" } : r));
  return { ...data, rows } as T;
}

/** Lista de saídas/limpeza com os avanços pendentes aplicados (nome antigo, mantido). */
export function semPendentes<T extends { rows?: Array<Linha> } | undefined | null>(data: T): T {
  return aplicarPendentes("checkout", data);
}

export async function carregarEtapas(): Promise<void> {
  try {
    const chaves = await idbChaves(PREFIXO);
    for (const k of chaves) {
      const job = await idbLer<TrabalhoEtapa>(k);
      if (!job) continue;
      if (Date.now() - job.criadoEm > VALIDADE_MS) {
        await idbApagar(k);
        continue;
      }
      const chave = chaveEtapa(job);
      // Trabalho gravado antes de 08/12/2026 (chave = só o card): regrava na chave nova.
      if (k !== PREFIXO + chave) {
        await idbGravar(PREFIXO + chave, job).catch(() => false);
        await idbApagar(k).catch(() => { /* silent — IndexedDB deletion failure ignored */ return undefined; });
      }
      memoria.set(chave, job);
    }
  } catch {
    /* silent — IndexedDB may be restricted in private browsing */
  }
  emitir({ tipo: "mudou" });
}

export async function enfileirarEtapa(job: Omit<TrabalhoEtapa, "criadoEm" | "tentativas">): Promise<void> {
  // `criadoEm` estritamente crescente: dois toques no mesmo milissegundo mantêm a ordem.
  const ultimo = Math.max(0, ...[...memoria.values()].map((j) => j.criadoEm));
  const completo: TrabalhoEtapa = { ...job, criadoEm: Math.max(Date.now(), ultimo + 1), tentativas: 0 };
  const chave = chaveEtapa(completo);
  memoria.set(chave, completo);
  await idbGravar(PREFIXO + chave, completo).catch(() => false);
  emitir({ tipo: "mudou" });
  void processarEtapas();
}

async function remover(chave: string): Promise<void> {
  memoria.delete(chave);
  await idbApagar(PREFIXO + chave).catch(() => undefined);
}

/**
 * Desfazer: true = nunca chegou ao servidor (só saiu da fila); false = o
 * servidor já gravou (ou pode ter gravado) e quem chamou deve reverter lá.
 * Com envio em andamento, espera o resultado antes de decidir — senão o
 * desfazer "funcionava" na tela e o avanço chegava ao servidor mesmo assim.
 * Sem `etapa`, desfaz o trabalho mais recente do card.
 */
export async function cancelarEtapa(
  rowId: string,
  etapa?: Pick<TrabalhoEtapa, "from" | "skipCleaning">,
): Promise<boolean> {
  let chave: string | undefined;
  if (etapa) chave = chaveEtapa({ rowId, ...etapa });
  else {
    const doCard = [...memoria.values()].filter((j) => j.rowId === rowId);
    const maisRecente = doCard.sort((a, b) => b.criadoEm - a.criadoEm)[0];
    chave = maisRecente ? chaveEtapa(maisRecente) : undefined;
  }
  if (!chave) return false;
  const voo = emEnvio.get(chave);
  if (voo) {
    const enviado = await voo;
    if (enviado) {
      await remover(chave);
      emitir({ tipo: "mudou" });
      return false;
    }
  }
  if (!memoria.has(chave)) return false;
  await remover(chave);
  emitir({ tipo: "mudou" });
  return true;
}

function comPrazo<T>(p: Promise<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error("prazo")), PRAZO_MS);
    p.then(
      (v) => {
        clearTimeout(t);
        resolve(v);
      },
      (e) => {
        clearTimeout(t);
        reject(e);
      },
    );
  });
}

const VALIDACAO_PERMISSAO = /não foi possível validar as permissões/i;

/** Falha que não se resolve tentando de novo (card sumiu, sem permissão...). */
export function ehRecusaDefinitiva(e: unknown, tentativas = 0): boolean {
  if (ehFalhaDeRede(e)) return false;
  const m = ((e as Error)?.message ?? "").toLowerCase();
  // Sessão expirando / servidor fora: transitório.
  if (/unauthori|jwt|token|5\d\d|server function info|timeout|fetch|abort|prazo/.test(m)) return false;
  // A consulta de autorização falhou (H3-a fecha a porta): pode ser oscilação do banco, mas não para sempre.
  if (VALIDACAO_PERMISSAO.test(m)) return tentativas + 1 >= MAX_TENTATIVAS_VALIDACAO;
  return m.length > 0;
}

export function processarEtapas(): Promise<void> {
  if (rodando) return rodando;
  rodando = (async () => {
    if (!enviar) return;
    if (typeof navigator !== "undefined" && navigator.onLine === false) return;
    /** Cards com etapa anterior recusada nesta rodada: as seguintes do mesmo card caem junto. */
    const recusados = new Map<string, string>();
    // Relê a fila a cada passo: um toque feito DURANTE a rodada entra nela, em vez de esperar o próximo ciclo de 15 s.
    const tentados = new Set<string>();
    for (;;) {
      const job = emOrdem().find((j) => !tentados.has(chaveEtapa(j)));
      if (!job) break;
      const chave = chaveEtapa(job);
      tentados.add(chave);
      const anterior = recusados.get(job.rowId);
      if (anterior) {
        await remover(chave);
        emitir({ tipo: "recusada", job, erro: `etapa anterior recusada (${anterior})` });
        continue;
      }
      const envio = comPrazo(enviar(job));
      emEnvio.set(
        chave,
        envio.then(
          () => true,
          () => false,
        ),
      );
      try {
        const resultado = await envio;
        emEnvio.delete(chave);
        // Desfeito no meio do envio: `cancelarEtapa` esperou este resultado e
        // devolveu false, então quem desfez reverte no servidor.
        if (!memoria.has(chave)) continue;
        await remover(chave);
        emitir({ tipo: "concluida", job, resultado });
      } catch (e) {
        emEnvio.delete(chave);
        const erro = (e as Error)?.message ?? "erro";
        if (ehRecusaDefinitiva(e, job.tentativas)) {
          if (memoria.has(chave)) await remover(chave);
          recusados.set(job.rowId, erro);
          emitir({ tipo: "recusada", job, erro });
        } else {
          const atual = { ...job, tentativas: job.tentativas + 1 };
          if (memoria.has(chave)) {
            memoria.set(chave, atual);
            await idbGravar(PREFIXO + chave, atual).catch(() => false);
          }
          emitir({ tipo: "pendente", job: atual, erro });
          // Ordem acima de tudo: nada passa à frente de um trabalho que ainda não foi entregue.
          break;
        }
      }
    }
  })().finally(() => {
    rodando = null;
  });
  return rodando;
}
