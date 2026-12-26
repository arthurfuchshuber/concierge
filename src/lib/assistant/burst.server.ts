// Rajada do Assistente do Painel, lado do banco (ver burst.ts). Sempre com a sessão da própria pessoa.
import { BURST_MAX, BURST_OPEN, BURST_WINDOW_MS, burstOf, type BurstRow } from "./burst";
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
  return ((data ?? []) as BurstRow[]).filter((r) => {
    const b = burstOf(r.meta);
    return (b === BURST_OPEN || b === p.anchor.id) && recallable(r.meta ?? null, p.account);
  });
}

/** Marca as mensagens como respondidas com a âncora. Fica de fora só a que outra execução levou antes. */
export async function claimBurst(
  p: Pick<Where, "db" | "userId"> & { anchorId: string; rows: readonly BurstRow[] },
): Promise<BurstRow[]> {
  const taken = await Promise.all(
    p.rows.map(async (r) => {
      if (burstOf(r.meta) === p.anchorId) return true;
      const { data, error } = await p.db
        .from("assistant_messages")
        .update({ meta: { ...r.meta, burst: p.anchorId } })
        .eq("id", r.id)
        .eq("user_id", p.userId)
        .eq("meta->>burst", BURST_OPEN)
        .select("id");
      return Boolean(error) || !Array.isArray(data) || data.length > 0;
    }),
  );
  return p.rows.filter((_, i) => taken[i]);
}
