/**
 * DISPARO DO TURNO EM REQUISIÇÃO PRÓPRIA (M7.5.69, 27/12/2026). Um só lugar para o Airbnb e para as retomadas.
 *
 * `GUEST_AI_TURN_LANES=on` (só o titular cria; ausente = desligada) usa as raias: até 3 turnos ao mesmo tempo, mais 1 pelo
 * disparo de sempre, nunca dois da mesma conversa (`supabase/propostas/004_raias_de_atendimento.sql`). Sem a chave, sem
 * o SQL aplicado ou com erro, vale `dispatch_guest_ai_turn` (pg_net), que atende um lote por vez.
 */
export const TURN_LANES_KEY = "GUEST_AI_TURN_LANES";

export const turnLanesEnabled = (env: Record<string, string | undefined> = process.env): boolean =>
  (env[TURN_LANES_KEY] ?? "").trim().toLowerCase() === "on";

/** `true` = o banco aceitou o turno. `false` = não aceitou; quem chama segue pela própria contingência. */
export async function requestTurnDispatch(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  db: any,
  turn: Record<string, unknown>,
  log: string,
  env: Record<string, string | undefined> = process.env,
): Promise<boolean> {
  const ask = async (fn: string): Promise<boolean> => {
    try {
      const { data, error } = await db.rpc(fn, { p_turn: turn });
      if (!error && data !== null && data !== undefined) return true;
      console.error(log, fn, error?.message ?? "sem id");
    } catch (e) {
      console.error(log, fn, e instanceof Error ? e.name : "erro");
    }
    return false;
  };
  // A segunda tentativa cobre a resposta que se perdeu: a fila reconhece a mesma mensagem e não a repete.
  if (
    turnLanesEnabled(env) &&
    ((await ask("enqueue_guest_ai_turn")) || (await ask("enqueue_guest_ai_turn")))
  )
    return true;
  return ask("dispatch_guest_ai_turn");
}
