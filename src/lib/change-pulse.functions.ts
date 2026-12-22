/**
 * PULSO DE MUDANÇAS — rede de segurança do "instantâneo para todos".
 *
 * O tempo real (Postgres Changes) é o caminho principal. Mas ele pode perder um
 * evento sem avisar: celular em segundo plano, token vencendo, rede oscilando,
 * canal "conectado" que a RLS esvaziou. Antes disso valia o polling de 5 min
 * (com o canal "saudável"), e foi assim que um check-in concluído por outra
 * pessoa continuou "pendente" na tela de quem não fez a ação (17/10/2026).
 *
 * Esta função devolve uma impressão digital barata (última mudança de cada
 * tabela de operação, já filtrada pela RLS de quem pergunta). O cliente
 * pergunta a cada 30 s com o canal ao vivo saudável (8 s sem ele) e só relê a
 * tela se a impressão mudou.
 *
 * CONTAGEM SÓ NO PULSO PROFUNDO (08/12/2026, Fase 1 de performance): antes cada
 * pulso fazia também 9 COUNT(*) exatos, com a RLS avaliada linha a linha, a cada
 * 8 s por aparelho. A data mais recente basta para inserções e alterações, mas
 * NÃO enxerga exclusões (apagar pendência, desmarcar conclusão, apagar mensagem)
 * nem alteração em tabela vigiada pela data de criação. Por isso a contagem
 * continua, só que no pulso `deep` (1 em cada `PULSE_DEEP_EVERY` do `LiveSync`:
 * ~5 min com o canal saudável, ~80 s sem ele). Com o canal ao vivo saudável as
 * exclusões já chegam pelo evento DELETE; o pulso é a rede de segurança.
 */
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const WATCH: Array<[table: string, col: string]> = [
  ["guest_arrival_status", "updated_at"],
  ["guide_access_logs", "created_at"],
  ["property_reservations", "updated_at"],
  ["tasks", "updated_at"],
  ["task_completions", "completed_at"],
  ["reservation_records", "created_at"],
  ["property_chat_conversations", "updated_at"],
  ["property_chat_messages", "created_at"],
  ["properties", "updated_at"],
  // Fase 59: hora do último aviso recebido de cada integração (Asaas, ClickSign…). As tabelas de cobrança e
  // transferência não estão na publicação ao vivo; por aqui a tela relê sozinha em até 30 s.
  ["host_integration_credentials", "webhook_last_event_at"],
];

export const WATCHED_TABLES: readonly string[] = WATCH.map(([t]) => t);

export const getChangePulse = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => ({ deep: !!(i as { deep?: unknown } | null | undefined)?.deep }))
  .handler(async ({ context, data: input }) => {
    const sb = context.supabase as any;
    const [parts, counts] = await Promise.all([
      Promise.all(
        WATCH.map(async ([table, col]) => {
          try {
            const { data } = await sb
              .from(table)
              .select(col)
              .order(col, { ascending: false, nullsFirst: false })
              .limit(1);
            const last = (data?.[0]?.[col] as string | undefined) ?? "";
            return `${table}:${last}`;
          } catch {
            return `${table}:err`;
          }
        }),
      ),
      input.deep
        ? Promise.all(
            WATCH.map(async ([table]) => {
              try {
                const { count } = await sb.from(table).select(table === "host_integration_credentials" ? "provider" : "id", { count: "exact", head: true });
                return `${table}:${count ?? 0}`;
              } catch {
                return `${table}:err`;
              }
            }),
          )
        : Promise.resolve(null),
    ]);
    return { pulse: parts.join("|"), ...(counts ? { counts: counts.join("|") } : {}) };
  });
