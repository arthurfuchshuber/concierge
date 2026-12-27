/**
 * UMA ALTERAÇÃO POR VEZ (26/12/2026). O Airbnb recebe blocos inteiros (preços e taxas, regras de estadia, lista de
 * unidades da conta): dois caminhos que leem, trocam um campo e gravam ao mesmo tempo perdem a alteração de um deles.
 * A trava fica no banco (`channex_unit_locks`), porque os Workers não dividem memória. A chave é um texto
 * (`anuncio:<imóvel>`, `canal:<conta>`, `chaves-de-preco`) virado em uuid, que nunca coincide com o id de imóvel que
 * `claimUnitLock` usa na mesma tabela. Trava esquecida por um Worker encerrado vence em `LEASE_MS`.
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
const LEASE_MS = 5 * 60_000;
const POLL_MS = 500;

/**
 * A trava não foi obtida: `fn` nem começou, então nada foi enviado. Só este erro autoriza dizer que nada mudou; o que
 * `fn` lança passa intacto, porque ela pode já ter enviado algo.
 */
export class LockNotAcquiredError extends Error {
  constructor(
    message = "Não foi possível começar esta alteração agora. Nada foi alterado. Tente de novo em instantes.",
    options?: ErrorOptions,
  ) {
    super(message, options);
    this.name = "LockNotAcquiredError";
  }
}

export class LockBusyError extends LockNotAcquiredError {
  constructor() {
    super(
      "Outra alteração deste anúncio está em andamento. Nada foi alterado agora. Tente de novo em instantes.",
    );
    this.name = "LockBusyError";
  }
}

/** `node:crypto` só na chamada: no topo do arquivo, quebra a compilação do navegador, que alcança este módulo. */
export async function lockIdOf(key: string): Promise<string> {
  const { createHash } = await import("node:crypto");
  const h = createHash("sha256").update(`trava:${key}`).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-8${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

async function db(): Promise<any> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin as any;
}

/** Tenta uma vez. Devolve o carimbo da trava obtida, que identifica o dono na hora de soltar; `null` = ocupada. */
async function tryAcquire(sb: any, id: string): Promise<string | null> {
  const stamp = new Date().toISOString();
  const { error } = await sb
    .from("channex_unit_locks")
    .insert({ property_id: id, locked_at: stamp });
  if (!error) return stamp;
  if (error.code !== "23505") throw new Error(`Trava de alteração indisponível: ${error.message}`);
  const { data: cur } = await sb
    .from("channex_unit_locks")
    .select("locked_at")
    .eq("property_id", id)
    .maybeSingle();
  if (!cur || Date.now() - Date.parse(cur.locked_at) < LEASE_MS) return null;
  const { data: won } = await sb
    .from("channex_unit_locks")
    .update({ locked_at: stamp })
    .eq("property_id", id)
    .eq("locked_at", cur.locked_at)
    .select("property_id");
  return won?.length ? stamp : null;
}

/** Espera a trava até `waitMs`. Ocupada ou com o banco fora, lança `LockNotAcquiredError` (`LockBusyError` se ocupada). */
async function acquire(
  key: string,
  id: string,
  waitMs: number,
): Promise<{ sb: any; stamp: string }> {
  const started = Date.now();
  try {
    const sb = await db();
    let stamp: string | null;
    while (!(stamp = await tryAcquire(sb, id))) {
      if (Date.now() - started >= waitMs) throw new LockBusyError();
      await new Promise((r) => setTimeout(r, POLL_MS));
    }
    return { sb, stamp };
  } catch (e) {
    if (e instanceof LockNotAcquiredError) throw e;
    console.error("[trava] não foi obtida", key, e);
    throw new LockNotAcquiredError(undefined, { cause: e });
  }
}

/** Roda `fn` com a trava de `key`. Trava não obtida lança `LockNotAcquiredError` sem rodar `fn`. */
export async function withAirbnbLock<T>(
  key: string,
  waitMs: number,
  fn: () => Promise<T>,
): Promise<T> {
  const id = await lockIdOf(key);
  const { sb, stamp } = await acquire(key, id, waitMs);
  try {
    return await fn();
  } finally {
    // Só solta a própria trava: se ela venceu e outro a assumiu, o carimbo é outro. Falha aqui nunca troca o resultado
    // do que já foi enviado.
    try {
      const { error } = await sb
        .from("channex_unit_locks")
        .delete()
        .eq("property_id", id)
        .eq("locked_at", stamp);
      if (error) throw new Error(error.message);
    } catch (e) {
      console.error("[trava] não foi solta; vence sozinha", key, e);
    }
  }
}
