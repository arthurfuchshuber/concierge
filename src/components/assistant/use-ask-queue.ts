/**
 * RAJADA NO CHAT DO ASSISTENTE (26/12/2026, pedido do titular: "que o envio de mensagem não bloqueasse após cada envio").
 *
 * O campo nunca trava: o que a pessoa manda enquanto a IA responde é gravado na hora e espera aqui. Terminada a resposta
 * em andamento, tudo que chegou vira um turno só (`nextBatch`). Quem espera a vez não some ao fechar o aplicativo:
 * já está na conversa, e o servidor sabe que ficou sem resposta.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { nextBatch, type QueuedAsk } from "@/lib/assistant/ask-queue";

export function useAskQueue<T extends Omit<QueuedAsk, "saved">>(p: {
  /** Há um turno em andamento (nesta tela ou terminando em segundo plano). */
  running: boolean;
  /** Já existe conversa onde gravar. */
  ready: boolean;
  save: (item: T) => Promise<unknown>;
  /** Roda o turno até o fim; `batch` está na ordem de envio e a última é a âncora. */
  launch: (batch: T[], saved: boolean) => Promise<unknown>;
}) {
  type Entry = T & { saved: boolean; saving: Promise<void> | null };
  const queue = useRef<Entry[]>([]);
  const launching = useRef(false);
  const latest = useRef(p);
  latest.current = p;
  const [size, setSize] = useState(0);
  const [round, setRound] = useState(0);

  const persist = useCallback((e: Entry): Promise<void> => {
    if (e.saved || !latest.current.ready) return Promise.resolve();
    e.saving ??= latest.current
      .save(e)
      .then(() => {
        e.saved = true;
      })
      .catch(() => undefined)
      .finally(() => {
        e.saving = null;
      });
    return e.saving;
  }, []);

  const enqueue = useCallback(
    (item: T) => {
      const entry: Entry = { ...item, saved: false, saving: null };
      // Em ordem: a anterior termina de gravar antes, para a conversa guardar a sequência certa.
      const before = queue.current.map((e) => e.saving).filter(Boolean);
      queue.current.push(entry);
      setSize(queue.current.length);
      if (latest.current.ready)
        entry.saving = Promise.all(before).then(() => ((entry.saving = null), persist(entry)));
    },
    [persist],
  );

  useEffect(() => {
    if (p.running || !size || launching.current) return;
    launching.current = true;
    void (async () => {
      try {
        // Última chance de gravar (primeira conversa, ainda sem lugar, ou falha de rede).
        for (const e of [...queue.current]) {
          await e.saving;
          await persist(e);
        }
        const batch = nextBatch(queue.current);
        queue.current = queue.current.filter((e) => !batch.includes(e));
        setSize(queue.current.length);
        if (batch.length) await latest.current.launch(batch, batch[0]!.saved);
      } catch {
        /* silent — quem lança o turno já mostrou o erro à pessoa */
      } finally {
        launching.current = false;
        setRound((n) => n + 1);
      }
    })();
  }, [p.running, size, round, persist]);

  return {
    size,
    /** Lido na hora do toque: o próximo envio entra na fila? */
    waiting: useCallback(() => queue.current.length > 0 || launching.current, []),
    /** Há mensagem esperando que ainda não entrou em nenhum turno? */
    hasQueued: useCallback(() => queue.current.length > 0, []),
    enqueue,
  };
}
