import { useEffect, useSyncExternalStore } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { supabase } from "@/integrations/supabase/client";
import { ensureRealtimeAuth } from "@/lib/realtime-auth";
import { getChangePulse } from "@/lib/change-pulse.functions";
import { REFETCH_ALL_KEYS, keysForTables, shouldRefetch } from "@/lib/live-invalidation";

/**
 * AO VIVO PARA TODOS, EM TODO O PAINEL (pedido explícito, 01/10/2026):
 * "a atualização de toda e qualquer ação precisa ser instantânea para todos
 * os usuários com a tela aberta". Um único canal escuta as tabelas de
 * operação e, a qualquer mudança (de qualquer pessoa), relê o que está na
 * tela. O banco só entrega mudanças que a pessoa pode ver (RLS), então não há
 * vazamento entre contas. Ao voltar para a aba ou reconectar, relê também —
 * o celular em segundo plano derruba a conexão ao vivo.
 */
const TABLES = [
  "tasks",
  "task_completions",
  "task_recurrences",
  "reservation_records",
  "guest_arrival_status",
  "property_reservations",
  "properties",
  "property_owners",
  "service_providers",
  "property_providers",
  "property_recommendations",
  "stakeholder_activities",
  "stakeholder_events",
  "property_chat_conversations",
  "property_chat_messages",
  "account_members",
  "property_assignments",
  // 17/10/2026 — cobertura total: tudo que uma pessoa pode alterar numa tela
  // precisa aparecer na das demais (a publicação no banco vem da migration
  // 20261017120000_realtime_cobertura_total.sql).
  "guide_access_logs",
  "property_manual_items",
  "property_faqs",
  "property_checkout_items",
  "property_emergency_contacts",
  "property_types",
  "city_references",
  "city_reference_groups",
  "city_reference_group_members",
  "property_details",
  "property_daily_tips",
  "property_listing_raw_data",
  "ai_alerts",
  "account_member_permissions",
  "account_member_invites",
  "permission_assignments",
  "owner_ledger_entries",
  "owner_loose_documents",
  "clicksign_documents",
  "reservation_records_trash",
  "stakeholder_link_aliases",
  "provider_categories",
  // 09/11/2026 — 2ª parte da cobertura total (migration 20261109090000_realtime_cobertura_total_2.sql).
  "airbnb_accounts","assistant_threads","assistant_messages","channex_twin_links","channex_account_settings",
  "full_connect_conductors","guest_ai_ops_actions","guest_ai_learning_entries","host_faqs","service_situations",
  "profiles","subscriptions","user_roles","property_playbook_entries","property_rec_exclusions","permission_nodes",
  // 05/12/2026 — as 11 tabelas da IA antiga saíram daqui: foram removidas do banco
  // (migration 20261205160000_drop_legacy_ai_tables_and_index_fks.sql).
  "poi_categories","poi_tags","sigma_city_faqs","sigma_city_marketplace","sigma_city_packs","sigma_city_recommendations",
  "city_daily_news","guest_ai_turns",
  // 10/11/2026 — decisão humana com 1 clique (migration 20261110200000_guest_ai_human_decisions.sql).
  "guest_ai_human_decisions",
  // 26/11/2026 — situação regional (migration 20261126120000_atendimento_regional_instrucoes.sql).
  "guest_ai_regional_situations",
  // 19/12/2026 — confirmação do lado do gestor por perfil do Airbnb (migration 20261219150000_manager_side_events.sql).
  "manager_side_events",
]; 

/**
 * Grupos de assinatura (04/12/2026): as primeiras 20 tabelas são as de OPERAÇÃO (cards, reservas,
 * tarefas, registros, chat, guia) e formam canais próprios; o resto vai em grupos de 12. Exportado para
 * o teste que confere que toda tabela assinada é publicada por alguma migration.
 */
export const LIVE_TABLES: readonly string[] = TABLES;
const TABLE_GROUPS: readonly (readonly string[])[] = (() => {
  const out: string[][] = [];
  const core = TABLES.slice(0, 20);
  for (let i = 0; i < core.length; i += 10) out.push(core.slice(i, i + 10));
  const rest = TABLES.slice(20);
  for (let i = 0; i < rest.length; i += 12) out.push(rest.slice(i, i + 12));
  return out;
})();

/**
 * CONSULTAS DE "CASCA" FORA DA RECARGA POR EVENTO (02/11/2026, auditoria de
 * lentidão): estas leem tabelas que NÃO estão na publicação ao vivo
 * (`user_roles`, `subscriptions`, `profiles`, usuários do login), então um
 * evento das tabelas acima nunca muda o resultado delas. Antes, cada evento
 * recarregava todas — `adminListCustomers` (lista TODOS os usuários do login)
 * rodava ~7 mil vezes por dia. Elas continuam recarregando ao voltar para a
 * aba, ao reconectar e quando a própria tela pede.
 */
const NOT_LIVE = new Set<string>(["is-admin", "my-subscription", "my-profile", "admin-customers"]);

/** Pulso de segurança (08/12/2026): com o canal ao vivo saudável ele é só rede de segurança, a cada 30 s;
 *  com o canal caído/em reconexão, a cada 8 s. Antes eram 8 s fixos, o que mantinha o modem do celular ativo. */
export const PULSE_HEALTHY_MS = 30_000;
export const PULSE_UNHEALTHY_MS = 8_000;
/** A cada quantos pulsos o servidor também conta as linhas (detecta exclusões; ver `change-pulse.functions.ts`). */
export const PULSE_DEEP_EVERY = 10;
/** Prazo de uma verificação do pulso (26/12/2026; eram 6 s). As 10 tabelas numa rede 4G lenta passavam de 6 s e a
 *  verificação era descartada em silêncio. O prazo continua existindo: requisição presa não pode parar o pulso. */
export const PULSE_TIMEOUT_MS = 15_000;

/** Saúde do canal ao vivo: com ele conectado, a releitura periódica é rede de segurança (30 s); sem ele, 8 s até
 *  reconectar. Eram 5 min com o canal "saudável": um canal mudo (conectado, mas sem entregar eventos, comum no
 *  celular) deixava o painel parado por esse tempo todo (26/12/2026). */
let healthy = false;
const listeners = new Set<() => void>();
function setHealthy(v: boolean) {
  if (healthy === v) return;
  healthy = v;
  listeners.forEach((l) => l());
}
function useLiveSyncHealthy() {
  return useSyncExternalStore(
    (l) => { listeners.add(l); return () => listeners.delete(l); },
    () => healthy,
    () => false,
  );
}
/** Intervalo de fallback: nunca passa de 30 s, mesmo com o tempo real saudável. */
export function useFallbackInterval(unhealthyMs = PULSE_UNHEALTHY_MS) {
  return useLiveSyncHealthy() ? PULSE_HEALTHY_MS : unhealthyMs;
}

export function LiveSync() {
  const qc = useQueryClient();
  const pulseFn = useServerFn(getChangePulse);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    // `todas`: voltar para a aba / reconectar relê tudo, inclusive a casca.
    let todas = false;
    // Tabelas dos eventos acumulados no "debounce"; `null` na lista = evento sem tabela conhecida (relê tudo).
    let tabelas: Array<string | null> = [];
    const refresh = (all = false, table: string | null = null) => {
      todas = todas || all;
      tabelas.push(all ? null : table);
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        const incluirCasca = todas;
        // Volta para a aba / reconexão / pulso: relê todas as consultas ativas. Evento ao vivo de tabela mapeada:
        // só as que dependem dela (`live-invalidation.ts`).
        const keys = incluirCasca ? null : keysForTables(tabelas);
        todas = false;
        tabelas = [];
        void qc.invalidateQueries({
          refetchType: "active",
          predicate: (q) => {
            const k = String(q.queryKey[0]);
            if (incluirCasca) return true;
            return !NOT_LIVE.has(k) && shouldRefetch(k, keys);
          },
        });
        // Listas e números da operação: relê também os que estão carregados fora da tela (outro período, Kanban), para
        // já aparecerem certos ao abrir. É o `refetchType: "all"`, menos as consultas restauradas do cache que nenhuma
        // tela montou ainda: elas não têm `queryFn` e a releitura só geraria erro. Uma releitura em curso é refeita
        // (`cancelRefetch` padrão): a que começou antes da mudança traria o dado antigo.
        void qc.refetchQueries({
          type: "inactive",
          predicate: (q) => {
            const k = String(q.queryKey[0]);
            return REFETCH_ALL_KEYS.has(k) && !!q.options.queryFn && shouldRefetch(k, keys);
          },
        });
      }, 120);
    };
    // Reconexão/volta da internet: eventos podem ter sido perdidos ⇒ sempre relê.
    const relerAposQueda = () => {
      if (typeof navigator !== "undefined" && navigator.onLine === false) return;
      refresh(true);
    };
    // Voltar à tela: relê tudo (o canal ao vivo pode ter perdido algo enquanto estava fora).
    const voltou = () => refresh(true);
    const onChange = (payload?: { table?: string }) => refresh(false, payload?.table ?? null);

    /*
     * CANAL EM GRUPOS (04/12/2026). Antes era UM canal com as 76 tabelas: bastava uma tabela fora da
     * publicação `supabase_realtime` para o Supabase recusar a assinatura INTEIRA (CHANNEL_ERROR) e o
     * tempo real cair para todo mundo — foi o que aconteceu de 09/11 a 04/12 (35 tabelas da "cobertura
     * total 2" nunca publicadas; o banco não tinha nenhuma assinatura viva). Agora cada grupo de tabelas
     * tem o próprio canal e a própria reconexão: um problema derruba só o grupo dele, e as tabelas de
     * operação (o primeiro grupo) seguem ao vivo. "Saudável" = todos os grupos assinados.
     */
    type Group = {
      tables: readonly string[];
      channel: ReturnType<typeof supabase.channel> | null;
      retry: ReturnType<typeof setTimeout> | null;
      attempt: number;
      ok: boolean;
    };
    const groups: Group[] = TABLE_GROUPS.map((tables) => ({ tables, channel: null, retry: null, attempt: 0, ok: false }));
    let stopped = false;
    const recomputeHealthy = () => setHealthy(groups.every((g) => g.ok));

    const connectGroup = (g: Group, idx: number) => {
      if (stopped) return;
      if (g.retry) clearTimeout(g.retry);
      g.retry = null;
      // LAÇO DE RECONEXÃO (bug real, 02/11/2026): remover o canal antigo dispara "CLOSED" NO PRÓPRIO
      // canal antigo. Tratado como queda, isso reconectava sem parar (~23 mil chamadas por hora de uma
      // só pessoa). O canal antigo sai de cena ANTES de ser removido e só o callback do atual decide.
      const old = g.channel;
      g.channel = null;
      if (old) supabase.removeChannel(old);
      let ch = supabase.channel(`live-sync-${idx}-${Date.now()}-${g.attempt}`);
      for (const table of g.tables) {
        ch = ch.on("postgres_changes", { event: "*", schema: "public", table }, onChange);
      }
      g.channel = ch;
      const mine = ch;
      ch.subscribe((status, err) => {
        if (stopped || g.channel !== mine) return;
        if (status === "SUBSCRIBED") {
          g.ok = true;
          recomputeHealthy();
          if (g.attempt > 0) relerAposQueda();
          g.attempt = 0;
        } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") {
          if (status === "CHANNEL_ERROR")
            console.warn("[live-sync] grupo recusado", idx, g.tables.join(","), err instanceof Error ? err.message : err);
          g.ok = false;
          recomputeHealthy();
          const wait = Math.min(30_000, 1_000 * 2 ** g.attempt);
          g.attempt += 1;
          if (g.retry) clearTimeout(g.retry);
          g.retry = setTimeout(() => connectGroup(g, idx), wait);
        }
      });
    };

    const connect = async () => {
      if (stopped) return;
      // Token no socket ANTES de assinar: sem ele a RLS descarta os eventos.
      await ensureRealtimeAuth();
      if (stopped) return;
      groups.forEach((g, i) => connectGroup(g, i));
    };
    void connect();
    /* O cliente do login emite SIGNED_IN de novo a cada retomada da sessão
       (voltar para a aba, renovar o token). Refazer o canal nesses casos
       re-assinava as 38 tabelas a cada foco — no banco, ~1,8 milhão de
       consultas de assinatura em 3,6 dias. O token novo já vai pelo
       `setAuth`; o canal só é refeito se mudou a pessoa ou se ele caiu. */
    let connectedUser: string | null = null;
    const { data: authSub } = supabase.auth.onAuthStateChange((event, session) => {
      if (session?.access_token) supabase.realtime.setAuth(session.access_token);
      if (event !== "SIGNED_IN") return;
      const uid = session?.user?.id ?? null;
      if (healthy && uid && uid === connectedUser) return;
      connectedUser = uid;
      void connect();
    });

    const onVisible = () => {
      if (document.visibilityState === "visible") voltou();
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("online", relerAposQueda);
    window.addEventListener("focus", voltou);

    // PULSO DE SEGURANÇA: mesmo com o canal "saudável", um evento pode se
    // perder sem aviso. A cada PULSE_HEALTHY_MS / PULSE_UNHEALTHY_MS (só com a aba visível e online),
    // compara a impressão digital das tabelas de operação; se mudou, relê a
    // tela. Atraso máximo cai de minutos para poucos segundos.
    let lastPulse: string | null = null;
    let lastCounts: string | null = null;
    let pulseCount = 0;
    let pulsing = false;
    // A última verificação falhou ou estourou o prazo: a próxima vem em 8 s, mesmo com o canal "saudável". Fica
    // separado de `healthy`, que também decide se o canal precisa ser refeito.
    let pulsoEmAtencao = false;
    const pulse = async () => {
      if (stopped || pulsing) return;
      if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
      if (typeof navigator !== "undefined" && navigator.onLine === false) return;
      pulsing = true;
      const deep = pulseCount % PULSE_DEEP_EVERY === 0;
      pulseCount += 1;
      let prazo: ReturnType<typeof setTimeout> | null = null;
      try {
        // Prazo (04/12/2026): uma requisição presa na rede do celular deixava `pulsing` ligado
        // para sempre e a rede de segurança parava em silêncio.
        const r = (await Promise.race([
          pulseFn({ data: { deep } }),
          new Promise<undefined>((resolve) => {
            prazo = setTimeout(() => resolve(undefined), PULSE_TIMEOUT_MS);
          }),
        ])) as { pulse?: string; counts?: string } | undefined;
        const p = r?.pulse ?? null;
        const c = r?.counts ?? null;
        pulsoEmAtencao = !p;
        // Sem o canal (ou com ele) a mudança detectada pelo pulso relê tudo o que está ativo: o pulso não sabe a tabela.
        const mudou = (p && lastPulse !== null && p !== lastPulse) || (c && lastCounts !== null && c !== lastCounts);
        if (mudou) refresh();
        if (p) lastPulse = p;
        if (c) lastCounts = c;
      } catch {
        /* silent — transient pulse failure will retry next tick */
        pulsoEmAtencao = true;
      } finally {
        if (prazo) clearTimeout(prazo);
        pulsing = false;
      }
    };
    // Intervalo conforme a saúde do canal, reavaliado a cada rodada.
    let pulseTimer: ReturnType<typeof setTimeout> | null = null;
    const agendarPulso = () => {
      if (stopped) return;
      pulseTimer = setTimeout(() => {
        void pulse().finally(agendarPulso);
      }, healthy && !pulsoEmAtencao ? PULSE_HEALTHY_MS : PULSE_UNHEALTHY_MS);
    };
    void pulse();
    agendarPulso();
    // Ao voltar para a aba, a fotografia anterior está velha: compara já.
    const onVisiblePulse = () => {
      if (document.visibilityState === "visible") void pulse();
    };
    document.addEventListener("visibilitychange", onVisiblePulse);

    return () => {
      stopped = true;
      if (pulseTimer) clearTimeout(pulseTimer);
      document.removeEventListener("visibilitychange", onVisiblePulse);
      setHealthy(false);
      authSub.subscription.unsubscribe();
      if (timer) clearTimeout(timer);
      for (const g of groups) {
        if (g.retry) clearTimeout(g.retry);
        if (g.channel) supabase.removeChannel(g.channel);
        g.channel = null;
      }
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("online", relerAposQueda);
      window.removeEventListener("focus", voltou);
    };
  }, [qc, pulseFn]);

  return null;
}
