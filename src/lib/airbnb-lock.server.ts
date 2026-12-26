/**
 * UMA ALTERAÇÃO POR VEZ (26/12/2026). O Airbnb recebe blocos inteiros (preços e taxas, regras de estadia, lista de
 * unidades da conta): dois caminhos que leem, trocam um campo e gravam ao mesmo tempo perdem a alteração de um deles.
 * A trava fica no banco (`channex_unit_locks`), porque os Workers não dividem memória. A chave é um texto
 * (`anuncio:<imóvel>`, `canal:<conta>`, `chaves-de-preco`) virado em uuid, que nunca coincide com o id de imóvel que
 * `claimUnitLock` usa na mesma tabela. Trava esquecida por um Worker encerrado vence em `LEASE_MS`.
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
import { createHash } from "node:crypto";

const LEASE_MS = 5 * 60_000;
const POLL_MS = 500;

export class LockBusyError extends Error {
  constructor() {
    super(
      "Outra alteração deste anúncio está em andamento. Nada foi alterado agora. Tente de novo em instantes.",
    );
    this.name = "LockBusyError";
  }
}

export function lockIdOf(key: string): string {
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

/** Roda `fn` com a trava de `key`. Ocupada além de `waitMs` lança `LockBusyError`; sem banco também lança: nada é enviado. */
export async function withAirbnbLock<T>(
  key: string,
  waitMs: number,
  fn: () => Promise<T>,
): Promise<T> {
  const sb = await db();
  const id = lockIdOf(key);
  const started = Date.now();
  let stamp: string | null;
  while (!(stamp = await tryAcquire(sb, id))) {
    if (Date.now() - started >= waitMs) throw new LockBusyError();
    await new Promise((r) => setTimeout(r, POLL_MS));
  }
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
