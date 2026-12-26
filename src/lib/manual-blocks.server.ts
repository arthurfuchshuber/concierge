/**
 * Bloqueios manuais de calendário feitos no ConciergeIA (100% API, sem iCal).
 *
 * Um bloqueio é uma linha em `property_reservations` com `source = 'manual'`
 * e `status = 'blocked'`. Ao criar/remover, recalculamos a disponibilidade
 * real de TODOS os anúncios ligados ao imóvel (inclusive gêmeos) e enviamos
 * via outbox ARI da Channex — Airbnb e PriceLabs fecham/reabrem juntos.
 * Imóveis ainda não conectados à Channex só guardam o bloqueio localmente.
 */
/* eslint-disable @typescript-eslint/no-explicit-any */

async function admin(): Promise<any> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin as any;
}

/** Anúncios (e gêmeos) ligados ao imóvel na Channex. Vazio = imóvel não conectado. */
async function propertyTargets(propertyId: string) {
  const { allSyncTargets } = await import("@/lib/channex-mapping.server");
  const all = await allSyncTargets().catch(async (e) => {
    const { scheduleAvailabilityResync } = await import("@/lib/availability-resync.server");
    await scheduleAvailabilityResync({ propertyId }, e instanceof Error ? e.message : String(e));
    throw e;
  });
  const primaries = all.filter((t) => t.propertyId === propertyId);
  if (!primaries.length) return [];
  const siblingRts = new Set(primaries.map((t) => t.sibling?.roomTypeId).filter(Boolean) as string[]);
  return all.filter((t) => t.propertyId === propertyId || siblingRts.has(t.roomTypeId));
}

/** Recalcula a disponibilidade real de cada anúncio do imóvel e grava SÓ o delta na fila ARI (sem enviar). `false` = algum recálculo ficou incompleto. */
async function enqueueTargets(targets: Awaited<ReturnType<typeof propertyTargets>>, userId: string | null) {
  const { syncRealAvailability } = await import("@/lib/channex-mapping.server");
  // Anúncios do par em paralelo e lendo as reservas da Channex uma única vez (cache por envio).
  const cache = new Map<string, Promise<Set<string>>>();
  const results = await Promise.all(targets.map((t) => syncRealAvailability(t, userId, 270, false, cache)));
  return results.every((r) => r.ok);
}

/** Reenvia a disponibilidade dos anúncios (e gêmeos) do imóvel. */
export async function pushPropertyAvailability(propertyId: string, userId: string | null) {
  const { flushAriOutbox } = await import("@/lib/channex-ari.server");
  const targets = await propertyTargets(propertyId);
  if (!targets.length) return { connected: false, ok: true };
  const complete = await enqueueTargets(targets, userId);
  const flushed = await flushAriOutbox();
  return { connected: true, ok: complete && flushed.batches.every((b) => b.ok) };
}

/**
 * FILA NA MESMA CHAMADA DA GRAVAÇÃO (06/12/2026, pós-PR #282): criar, alterar ou liberar um bloqueio já deixa os
 * deltas de disponibilidade em `channex_ari_outbox` ANTES de responder à tela. Antes, com `push: false`, nada
 * entrava na fila até a 2ª requisição do cliente (`syncBlockAvailabilityFn`); no celular ela se perdia quando a
 * janela fechava ou a rede oscilava, e o Airbnb ficava com a data antiga. O envio (`flushAriOutbox`) segue em
 * segundo plano sob o ciclo de vida da requisição (`runInBackground`, nunca promessa solta no Worker); se a
 * Channex falhar ou demorar, o cron de 1 minuto (`/api/public/cron/channex-ari-retry`) entrega o que ficou pendente.
 * O bloqueio já está gravado: falha aqui vira `ariQueued: false` e log, nunca erro (a tela ainda chama o envio).
 */
export async function enqueuePropertyAvailability(propertyId: string, userId: string | null): Promise<{ ariQueued: boolean }> {
  try {
    const targets = await propertyTargets(propertyId);
    if (!targets.length) return { ariQueued: false };
    const complete = await enqueueTargets(targets, userId);
    const { flushAriOutbox } = await import("@/lib/channex-ari.server");
    const { runInBackground } = await import("@/lib/background.server");
    await runInBackground(() => flushAriOutbox());
    return { ariQueued: complete };
  } catch (e) {
    console.error("[manual-block] falha ao enfileirar a disponibilidade; o envio da tela e o cron seguem", e);
    return { ariQueued: false };
  }
}

/** Depois de gravar: `push` = envia e espera o resultado; senão, só enfileira (e envia em segundo plano). */
async function afterWrite(push: boolean, propertyId: string, userId: string | null) {
  return push ? safePush(propertyId, userId) : enqueuePropertyAvailability(propertyId, userId);
}

const todayUTC = () => new Date().toISOString().slice(0, 10);

/** Reserva ativa dentro de [from, to) no banco OU na Channex (gêmeos inclusos). Devolve a mensagem de erro, ou null. */
async function findActiveConflict(db: any, propertyId: string, from: string, to: string, withChannex = true): Promise<string | null> {
  const { activeStays, firstBlockConflict, conflictMessage, firstNightIn, ddmmISO } = await import("@/lib/manual-block-conflict");
  const { data, error } = await db
    .from("property_reservations")
    .select("checkin_date, checkout_date, status, source")
    .eq("property_id", propertyId)
    .lt("checkin_date", to)
    .gt("checkout_date", from);
  if (error) throw new Error(error.message);
  const hit = firstBlockConflict(activeStays((data ?? []) as any[]), from, to);
  if (hit) return `Não é possível bloquear — ${conflictMessage(hit, from)}`;
  // Reservas que ainda só existem na Channex (ex.: do anúncio gêmeo) também travam.
  if (!withChannex) return null;
  try {
    const { channexBookedNights } = await import("@/lib/channex-mapping.server");
    const night = firstNightIn(await channexBookedNights(propertyId), from, to);
    if (night) return `Não é possível bloquear — O dia ${ddmmISO(night)} já tem reserva ativa.`;
  } catch (e) {
    console.error("[manual-block] Channex indisponível na checagem de conflito; vale a checagem do banco", e);
  }
  return null;
}

/**
 * `push: false` (usado pela tela, 17/10/2026): grava e devolve sem esperar o ENVIO aos anúncios (Channex →
 * Airbnb e gêmeo), que levava dezenas de segundos dentro do mesmo pedido e prendia a tela no "Bloqueando…".
 * Desde 06/12/2026 a resposta só sai depois de os deltas estarem na fila ARI (`enqueuePropertyAvailability`);
 * o envio segue em segundo plano e a tela ainda chama `syncBlockAvailability`, com aviso próprio.
 */
export async function createManualBlock(input: { propertyId: string; from: string; to: string; note?: string | null; userId: string | null; push?: boolean }) {
  const push = input.push !== false;
  const { validateBlockDates, planBlockMerge } = await import("@/lib/manual-block-conflict");
  const invalid = validateBlockDates(input.from, input.to, todayUTC());
  if (invalid) throw new Error(invalid);
  const db = await admin();
  const clash = await findActiveConflict(db, input.propertyId, input.from, input.to);
  if (clash) throw new Error(clash);

  // Bloqueios que já existem: cobre tudo → não duplica; encosta/sobrepõe → vira um só.
  const { data: existingRows, error: exErr } = await db
    .from("property_reservations")
    .select("id, checkin_date, checkout_date")
    .eq("property_id", input.propertyId)
    .eq("source", "manual")
    .eq("status", "blocked")
    .lte("checkin_date", input.to)
    .gte("checkout_date", input.from);
  if (exErr) throw new Error(exErr.message);
  const plan = planBlockMerge(
    ((existingRows ?? []) as any[]).map((r) => ({ id: r.id as string, from: r.checkin_date as string, to: r.checkout_date as string })),
    input.from,
    input.to,
  );
  if (plan.coveringId) return { id: plan.coveringId, merged: true, ...(await afterWrite(push, input.propertyId, input.userId)) };

  const { data, error } = await db
    .from("property_reservations")
    .insert({
      property_id: input.propertyId,
      source: "manual",
      external_uid: `manual-${crypto.randomUUID()}`,
      checkin_date: plan.from,
      checkout_date: plan.to,
      status: "blocked",
      raw_summary: input.note?.trim() || "Bloqueio manual",
      synced_at: new Date().toISOString(),
    })
    .select("id")
    .single();
  if (error) throw new Error(error.message);
  const newId = data.id as string;

  // Reconferência depois de gravar: se uma reserva entrou no meio-tempo (duas pessoas ao mesmo
  // tempo), desfaz este bloqueio em vez de fechar a data por cima de hóspede.
  const late = await findActiveConflict(db, input.propertyId, plan.from, plan.to, push).catch(() => null);
  if (late) {
    await db.from("property_reservations").update({ status: "cancelled", updated_at: new Date().toISOString() }).eq("id", newId);
    throw new Error(late);
  }
  if (plan.absorbIds.length) {
    await db
      .from("property_reservations")
      .update({ status: "cancelled", updated_at: new Date().toISOString() })
      .in("id", plan.absorbIds)
      .eq("property_id", input.propertyId)
      .eq("source", "manual");
  }
  return { id: newId, merged: plan.absorbIds.length > 0, ...(await afterWrite(push, input.propertyId, input.userId)) };
}

/**
 * ALTERAR O PERÍODO (e o motivo) DE UM BLOQUEIO MANUAL EXISTENTE (03/11/2026).
 *
 * Mesmas travas de `createManualBlock`: o novo [from, to) é revalidado contra reserva ativa no banco E na
 * Channex (gêmeos inclusos) antes de gravar e de novo depois — se uma reserva entrou no meio-tempo, o bloqueio
 * volta EXATAMENTE como estava e a chamada falha. Só mexe em linha `source='manual'` + `status='blocked'`:
 * reserva de hóspede nunca é alterada por aqui. Bloqueios vizinhos/sobrepostos viram um só (como na criação).
 * `push: false` = grava e devolve na hora; a tela chama `syncBlockAvailability` em seguida (fecha as noites novas
 * e REABRE as que saíram do bloqueio, pois a disponibilidade é recalculada do banco).
 */
export async function updateManualBlock(input: { id: string; propertyId: string; from: string; to: string; note?: string | null; userId: string | null; push?: boolean }) {
  const push = input.push !== false;
  const { validateBlockDates, planBlockMerge } = await import("@/lib/manual-block-conflict");
  const db = await admin();
  const { data: curRows, error: curErr } = await db
    .from("property_reservations")
    .select("id, checkin_date, checkout_date, raw_summary")
    .eq("id", input.id)
    .eq("property_id", input.propertyId)
    .eq("source", "manual")
    .eq("status", "blocked");
  if (curErr) throw new Error(curErr.message);
  const cur = ((curRows ?? []) as any[])[0];
  if (!cur) throw new Error("Este bloqueio não existe mais ou já foi liberado. Atualize a página.");
  // Início que não mudou pode estar no passado (bloqueio em andamento): só vale a regra "a partir de hoje" para início novo.
  const keepsStart = input.from === cur.checkin_date;
  const invalid = validateBlockDates(input.from, input.to, keepsStart ? input.from : todayUTC());
  if (invalid) throw new Error(invalid);

  const clash = await findActiveConflict(db, input.propertyId, input.from, input.to);
  if (clash) throw new Error(clash);

  // Outros bloqueios manuais que tocam o novo período (o próprio fica de fora).
  const { data: others, error: exErr } = await db
    .from("property_reservations")
    .select("id, checkin_date, checkout_date")
    .eq("property_id", input.propertyId)
    .eq("source", "manual")
    .eq("status", "blocked")
    .lte("checkin_date", input.to)
    .gte("checkout_date", input.from);
  if (exErr) throw new Error(exErr.message);
  const plan = planBlockMerge(
    ((others ?? []) as any[])
      .filter((r) => r.id !== input.id)
      .map((r) => ({ id: r.id as string, from: r.checkin_date as string, to: r.checkout_date as string })),
    input.from,
    input.to,
  );
  const now = () => new Date().toISOString();
  if (plan.coveringId) {
    // O novo período cabe inteiro dentro de OUTRO bloqueio: este vira redundante e sai.
    const { error } = await db
      .from("property_reservations")
      .update({ status: "cancelled", updated_at: now() })
      .eq("id", input.id)
      .eq("property_id", input.propertyId)
      .eq("source", "manual")
      .eq("status", "blocked");
    if (error) throw new Error(error.message);
    return { id: plan.coveringId, merged: true, ...(await afterWrite(push, input.propertyId, input.userId)) };
  }

  const prev = { checkin_date: cur.checkin_date as string, checkout_date: cur.checkout_date as string, raw_summary: (cur.raw_summary as string | null) ?? null };
  const { data: updated, error } = await db
    .from("property_reservations")
    .update({
      checkin_date: plan.from,
      checkout_date: plan.to,
      raw_summary: input.note?.trim() || "Bloqueio manual",
      synced_at: now(),
      updated_at: now(),
    })
    .eq("id", input.id)
    .eq("property_id", input.propertyId)
    .eq("source", "manual")
    .eq("status", "blocked")
    .select("id");
  if (error) throw new Error(error.message);
  if (!((updated ?? []) as any[]).length) throw new Error("Este bloqueio não existe mais ou já foi liberado. Atualize a página.");

  // Reconferência depois de gravar (duas pessoas ao mesmo tempo): se entrou reserva, devolve o bloqueio como estava.
  const late = await findActiveConflict(db, input.propertyId, plan.from, plan.to, push).catch(() => null);
  if (late) {
    await db
      .from("property_reservations")
      .update({ ...prev, updated_at: now() })
      .eq("id", input.id)
      .eq("property_id", input.propertyId)
      .eq("source", "manual");
    throw new Error(late);
  }
  if (plan.absorbIds.length) {
    await db
      .from("property_reservations")
      .update({ status: "cancelled", updated_at: now() })
      .in("id", plan.absorbIds)
      .eq("property_id", input.propertyId)
      .eq("source", "manual");
  }
  return { id: input.id, merged: plan.absorbIds.length > 0, ...(await afterWrite(push, input.propertyId, input.userId)) };
}

/** O bloqueio já está salvo: falha ao avisar os anúncios vira `ok: false` (a tela avisa), nunca erro. */
export async function safePush(propertyId: string, userId: string | null) {
  try {
    return await pushPropertyAvailability(propertyId, userId);
  } catch (e) {
    console.error("[manual-block] envio aos anúncios falhou", e);
    return { connected: true, ok: false };
  }
}

export async function removeManualBlock(input: { id: string; propertyId: string; userId: string | null; push?: boolean }) {
  const db = await admin();
  const { error } = await db
    .from("property_reservations")
    .update({ status: "cancelled", updated_at: new Date().toISOString() })
    .eq("id", input.id)
    .eq("property_id", input.propertyId)
    .eq("source", "manual")
    .eq("status", "blocked");
  if (error) throw new Error(error.message);
  return afterWrite(input.push !== false, input.propertyId, input.userId);
}
