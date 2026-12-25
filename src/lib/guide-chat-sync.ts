/**
 * Sincronização do chat do guia com o servidor (M7.5.23, etapa 2a).
 *
 * O cursor diz até onde o aparelho JÁ RECEBEU as mensagens. Ele só usa o horário do servidor (o relógio do aparelho
 * pode estar errado) e só avança com mensagens recebidas: avançar no envio do hóspede pularia o que a equipe
 * escreveu no mesmo intervalo.
 */

/** Recuo da busca: cobre mensagens gravadas no mesmo instante. As repetidas saem pela deduplicação por id. */
export const SYNC_OVERLAP_MS = 2_000;

/** Mensagens por página da rota. */
export const SYNC_PAGE_SIZE = 50;

export type SyncedMsg = {
  role: "user" | "assistant" | "system";
  content: string;
  id?: string;
  createdAt?: string;
  senderType?: string;
};

export type ServerMsg<A> = {
  id: string;
  role: string;
  content: string;
  senderType?: string;
  createdAt: string;
  attachment?: A | null;
};

/** O mais recente entre dois horários do servidor; nunca volta para trás e ignora valor inválido. */
export function laterCursor(
  current: string | undefined,
  candidate: string | null | undefined,
): string | undefined {
  const next = Date.parse(candidate ?? "");
  if (Number.isNaN(next)) return current;
  const now = Date.parse(current ?? "");
  return Number.isNaN(now) || next > now ? (candidate as string) : current;
}

/** Cursor guardado no aparelho; em cache antigo, sem o campo, o horário mais recente das mensagens guardadas. */
export function restoreCursor(
  saved: string | undefined,
  messages: SyncedMsg[],
): string | undefined {
  return (
    laterCursor(undefined, saved) ??
    messages.reduce<string | undefined>((c, m) => laterCursor(c, m.createdAt), undefined)
  );
}

/** `since` da busca: o cursor com o recuo. */
export function sinceParam(cursor: string): string {
  return new Date(Date.parse(cursor) - SYNC_OVERLAP_MS).toISOString();
}

/**
 * `since` da página seguinte, ou `null` quando não há mais. Página cheia: continua com o recuo enquanto traz algo novo;
 * se só repetiu o que já chegou (rajada maior que a página dentro do recuo), parte do horário da última, sem recuo.
 * `received` acumula os ids já recebidos. Limite conhecido: mais de uma página com o MESMO horário perde o excedente.
 */
export function nextPageSince(
  page: { id: string; createdAt: string }[],
  received: Set<string>,
): string | null {
  const fresh = page.some((m) => !received.has(m.id));
  for (const m of page) received.add(m.id);
  if (page.length < SYNC_PAGE_SIZE) return null;
  const last = page[page.length - 1].createdAt;
  return fresh ? sinceParam(last) : last;
}

/**
 * Junta o que veio do servidor ao que está na tela. A resposta que a tela mostrou ao terminar o envio ainda não tem
 * id: a cópia do servidor com o mesmo texto só lhe dá o id, sem criar outro balão.
 */
export function mergeServerMessages<A, M extends SyncedMsg & { attachment?: A | null }>(
  current: M[],
  incoming: ServerMsg<A>[],
): { messages: M[]; added: M[]; changed: boolean } {
  const messages = [...current];
  const seen = new Set(current.map((m) => m.id).filter(Boolean));
  const added: M[] = [];
  let changed = false;
  for (const m of incoming) {
    if (m.senderType !== "human" && m.senderType !== "ai") continue;
    const text = (m.content ?? "").trim();
    if (seen.has(m.id) || (!text && !m.attachment)) continue;
    seen.add(m.id);
    changed = true;
    const shown =
      m.senderType === "ai"
        ? messages.findIndex(
            (p) => !p.id && p.role === "assistant" && (p.content ?? "").trim() === text,
          )
        : -1;
    if (shown >= 0) {
      messages[shown] = { ...messages[shown], id: m.id, createdAt: m.createdAt };
      continue;
    }
    const msg = {
      role: "assistant",
      content: m.content,
      id: m.id,
      createdAt: m.createdAt,
      senderType: m.senderType,
      attachment: m.attachment ?? null,
    } as M;
    messages.push(msg);
    added.push(msg);
  }
  return { messages, added, changed };
}

/**
 * Fecha o envio: a conversa até a pergunta, a resposta e o que chegou durante a geração. Se a busca periódica trouxe
 * a mesma resposta antes de o envio terminar, vale a cópia do servidor.
 */
export function closeTurn<M extends SyncedMsg>(base: M[], arrived: M[]): M[] {
  const reply = base.at(-1);
  if (reply?.role === "assistant" && !reply.id) {
    const text = reply.content.trim();
    if (arrived.some((m) => m.senderType === "ai" && m.content.trim() === text))
      return [...base.slice(0, -1), ...arrived];
  }
  return [...base, ...arrived];
}
