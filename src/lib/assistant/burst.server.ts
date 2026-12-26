// Rajada do Assistente do Painel, lado do banco (ver burst.ts). Sempre com a sessão da própria pessoa.
import { BURST_MAX, BURST_OPEN, BURST_WINDOW_MS, burstOf, isWaiting, type BurstRow } from "./burst";
import { recallable, type MemoryAccount } from "./conversation-memory";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyClient = { from: (t: string) => any };
type Where = { db: AnyClient; threadId: string; userId: string };

/** Grava a mensagem que vai esperar a vez. O id vem da tela: mandar de novo a mesma não grava duas. */
export async function storeBurstMessage(
  p: Where & { id: string; message: string; stamp: { account?: string } },
): Promise<void> {
  const { data: thread, error: threadError } = await p.db
    .from("assistant_threads")
    .select("id")
    .eq("id", p.threadId)
    .eq("user_id", p.userId)
    .maybeSingle();
  if (threadError || !thread) throw new Error("Não consegui guardar sua mensagem agora.");
  const { error } = await p.db.from("assistant_messages").insert({
    id: p.id,
    thread_id: p.threadId,
    user_id: p.userId,
    role: "user",
    content: p.message,
    meta: { burst: BURST_OPEN, ...p.stamp },
  });
  if (!error) return;
  if ((error as { code?: string }).code === "23505") {
    const { data: mine } = await p.db
      .from("assistant_messages")
      .select("id")
      .eq("id", p.id)
      .eq("user_id", p.userId)
      .maybeSingle();
    if (mine) return;
  }
  throw new Error("Não consegui guardar sua mensagem agora.");
}

/**
 * As mensagens que vão junto com a âncora: as que esperavam a vez antes dela e as que uma tentativa interrompida já
 * tinha juntado. `null` = não deu para ler; quem chama não segue, para nenhuma mensagem ficar sem resposta em silêncio.
 */
export async function readBurst(
  p: Where & { anchor: { id: string; created_at: string }; account: MemoryAccount },
): Promise<BurstRow[] | null> {
  const since = new Date(Date.parse(p.anchor.created_at) - BURST_WINDOW_MS).toISOString();
  const { data, error } = await p.db
    .from("assistant_messages")
    .select("id, role, content, meta, created_at")
    .eq("thread_id", p.threadId)
    .eq("user_id", p.userId)
    .eq("role", "user")
    .gte("created_at", since)
    .lte("created_at", p.anchor.created_at)
    .neq("id", p.anchor.id)
    .order("created_at", { ascending: false })
    .limit(BURST_MAX);
  if (error) return null;
  const rows = ((data ?? []) as BurstRow[]).filter((r) => recallable(r.meta ?? null, p.account));
  const picked = new Set(rows.filter(isWaiting).map((r) => r.id));
  const anchors = new Set([p.anchor.id, ...picked]);
  // Marcadas para uma âncora que não chegou a rodar vêm junto com ela: ninguém mais as responderia.
  for (const r of rows) if (anchors.has(burstOf(r.meta) ?? "")) picked.add(r.id);
  return rows.filter((r) => picked.has(r.id));
}

/**
 * Marca as mensagens com a âncora, que vai por último na lista. Só segue quem está com a marca CONFIRMADA no banco; a que
 * outra execução levou antes fica de fora. `null` = alguma marcação falhou: o turno não pode rodar, senão a mensagem
 * continuaria na fila e seria respondida de novo. O que já foi marcado é relido na próxima tentativa.
 */
export async function claimBurst(
  p: Pick<Where, "db" | "userId"> & { anchorId: string; rows: readonly BurstRow[] },
): Promise<BurstRow[] | null> {
  const mine: BurstRow[] = [];
  for (const r of p.rows) {
    const now = burstOf(r.meta);
    if (now === p.anchorId) {
      mine.push(r);
      continue;
    }
    const { data, error } = await p.db
      .from("assistant_messages")
      .update({ meta: { ...r.meta, burst: p.anchorId } })
      .eq("id", r.id)
      .eq("user_id", p.userId)
      .eq("meta->>burst", now)
      .select("id");
    if (error || !Array.isArray(data)) return null;
    if (data.length) {
      mine.push(r);
      continue;
    }
    const { data: current, error: readError } = await p.db
      .from("assistant_messages")
      .select("id, meta")
      .eq("id", r.id)
      .eq("user_id", p.userId)
      .maybeSingle();
    if (readError || !current) return null;
    if (burstOf((current as BurstRow).meta) === p.anchorId) mine.push(r);
    // Marca intacta e nenhuma linha trocada: a gravação foi recusada em silêncio (sem permissão), não disputada.
    else if (burstOf((current as BurstRow).meta) === now) return null;
  }
  return mine;
}
