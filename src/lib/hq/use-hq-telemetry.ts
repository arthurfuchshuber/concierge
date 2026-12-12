import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { supabase } from "@/integrations/supabase/client";
import { ensureRealtimeAuth } from "@/lib/realtime-auth";
import { getHqTelemetrySnapshot } from "@/lib/hq/hq-telemetry.functions";
import {
  applyHqEvent,
  composeFromSnapshot,
  derive,
  emptyHqTelemetry,
  type HqRealtimeEvent,
  type HqSnapshot,
  type HqTelemetryState,
} from "@/lib/hq/hq-telemetry";

/**
 * WORLD HQ · FASE HQ-1 — telemetria viva da Central de Comando.
 *
 * 1. Fotografia inicial do servidor (`getHqTelemetrySnapshot`, só admin do SaaS, todas as contas).
 * 2. Um canal de tempo real com as 4 tabelas que JÁ estão na publicação `supabase_realtime`
 *    (`property_chat_messages`, `tasks`, `guest_arrival_status`, `guest_ai_human_decisions`): cada evento entra
 *    na hora pelo `applyHqEvent` (puro) e agenda UMA releitura curta da fotografia, que é a verdade.
 * 3. SEM CONSULTA PERIÓDICA AO BANCO (Fase HQ-2): a fotografia só é relida por um acontecimento — evento do tempo
 *    real, canal que volta depois de cair, aba que volta a ficar visível ou conexão que volta. O único relógio é
 *    local (15 s, sem rede): vence a janela de 15 minutos, as liberações de 24 h e a virada do dia.
 *
 * Reconexão no mesmo padrão do `LiveSync`: o canal antigo sai de cena ANTES de ser removido e só o callback do
 * canal atual decide (remover dispara `CLOSED` no antigo e, tratado como queda, virava laço).
 */

export const HQ_TABLES = [
  "property_chat_messages",
  "tasks",
  "guest_arrival_status",
  "guest_ai_human_decisions",
] as const;
export const HQ_TICK_MS = 15_000;
export const HQ_RESYNC_DEBOUNCE_MS = 1_500;

export type HqConnection = "connecting" | "live" | "offline";

type Action =
  | { type: "snapshot"; snapshot: HqSnapshot; now: number }
  | { type: "event"; event: HqRealtimeEvent; now: number }
  | { type: "tick"; now: number };

export function hqTelemetryReducer(state: HqTelemetryState, action: Action): HqTelemetryState {
  switch (action.type) {
    case "snapshot":
      return composeFromSnapshot(action.snapshot, action.now);
    case "event":
      return applyHqEvent(state, action.event, action.now);
    case "tick":
      return derive(state, action.now);
  }
}

/** Converte o payload do `postgres_changes` do Supabase no evento que o núcleo entende. */
export function toHqEvent(payload: {
  table?: string;
  eventType?: string;
  new?: Record<string, unknown> | null;
  old?: Record<string, unknown> | null;
}): HqRealtimeEvent | null {
  const t = payload.eventType;
  if (!payload.table || (t !== "INSERT" && t !== "UPDATE" && t !== "DELETE")) return null;
  const pick = (o: Record<string, unknown> | null | undefined) =>
    o && Object.keys(o).length ? o : null;
  return { table: payload.table, eventType: t, new: pick(payload.new), old: pick(payload.old) };
}

export function useHqTelemetry(): {
  telemetry: HqTelemetryState;
  connection: HqConnection;
  isLoading: boolean;
  error: unknown;
  lastSyncAt: string | null;
  refresh: () => void;
} {
  const fetchSnapshot = useServerFn(getHqTelemetrySnapshot);
  const [telemetry, dispatch] = useReducer(hqTelemetryReducer, undefined, emptyHqTelemetry);
  const [connection, setConnection] = useState<HqConnection>("connecting");

  const q = useQuery({
    queryKey: ["hq-telemetry"],
    queryFn: () => fetchSnapshot(),
    // Nada de releitura por tempo: só por acontecimento (ver acima).
    refetchInterval: false,
    refetchOnWindowFocus: true,
    refetchOnReconnect: true,
    staleTime: 2_000,
  });

  useEffect(() => {
    if (q.data) dispatch({ type: "snapshot", snapshot: q.data, now: Date.now() });
  }, [q.data]);

  const refetchRef = useRef(q.refetch);
  refetchRef.current = q.refetch;
  const refresh = useCallback(() => void refetchRef.current(), []);

  // Relógio: vence a janela de 15 min, as liberações de 24 h e a virada do dia sem depender de evento.
  useEffect(() => {
    const t = setInterval(() => dispatch({ type: "tick", now: Date.now() }), HQ_TICK_MS);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    let stopped = false;
    let channel: ReturnType<typeof supabase.channel> | null = null;
    let retry: ReturnType<typeof setTimeout> | null = null;
    let resync: ReturnType<typeof setTimeout> | null = null;
    let attempt = 0;

    const scheduleResync = () => {
      if (resync) clearTimeout(resync);
      resync = setTimeout(() => {
        resync = null;
        if (!stopped) void refetchRef.current();
      }, HQ_RESYNC_DEBOUNCE_MS);
    };

    const onChange = (payload: Parameters<typeof toHqEvent>[0]) => {
      const event = toHqEvent(payload);
      if (!event) return;
      dispatch({ type: "event", event, now: Date.now() });
      scheduleResync();
    };

    const connect = async () => {
      if (stopped) return;
      await ensureRealtimeAuth();
      if (stopped) return;
      const old = channel;
      channel = null;
      if (old) void supabase.removeChannel(old);
      let ch = supabase.channel(`hq-telemetry-${Date.now()}-${attempt}`);
      for (const table of HQ_TABLES) {
        ch = ch.on(
          "postgres_changes" as never,
          { event: "*", schema: "public", table } as never,
          onChange as never,
        );
      }
      channel = ch;
      const mine = ch;
      ch.subscribe((status: string) => {
        if (stopped || channel !== mine) return;
        if (status === "SUBSCRIBED") {
          setConnection("live");
          if (attempt > 0) scheduleResync();
          attempt = 0;
        } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") {
          setConnection("offline");
          const wait = Math.min(30_000, 1_000 * 2 ** attempt);
          attempt += 1;
          if (retry) clearTimeout(retry);
          retry = setTimeout(() => void connect(), wait);
        }
      });
    };
    void connect();

    return () => {
      stopped = true;
      if (retry) clearTimeout(retry);
      if (resync) clearTimeout(resync);
      const old = channel;
      channel = null;
      if (old) void supabase.removeChannel(old);
    };
  }, []);

  return {
    telemetry,
    connection,
    isLoading: q.isLoading,
    error: q.error,
    lastSyncAt: q.data?.generatedAt ?? null,
    refresh,
  };
}
