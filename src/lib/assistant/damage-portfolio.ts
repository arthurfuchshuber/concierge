// DANOS NO PORTFÓLIO INTEIRO (15/12/2026, M7.1 Operational F2, M3.10). PURA, menos `loadDamageLinks` (só leitura).
// Antes a Operational AI só via danos estadia a estadia (dossiê de disputa). Aqui os registros de dano de VÁRIOS
// imóveis viram ocorrências (uma ocorrência = uma situação/grupo, com fotos e textos juntos), com a situação da
// pendência ligada e um ranking por imóvel. Regras do parecer: leitura por conjunto, sem total quando o resultado foi
// cortado pelo limite, sem dado pessoal além do que o texto da equipe já traz (a ferramenta passa pela redação de PII).

export const DAMAGE_READ_LIMIT = 1000;
export const DAMAGE_LIST_MAX = 40;
export const DAMAGE_TEXT_MAX = 200;
export const DAMAGE_MAX_DAYS = 366;
// Teto da lista em caracteres: abaixo do limite do resultado entregue ao modelo (20 mil), com folga para o resto.
export const DAMAGE_LIST_MAX_CHARS = 14_000;
const LINK_BATCH = 100;

export type DamageRecordRow = {
  id: string;
  property_id: string;
  reservation_id: string | null;
  task_id: string | null;
  situation_id: string | null;
  group_id: string | null;
  kind: string;
  body: string | null;
  created_at: string;
  is_resolution: boolean | null;
};

export type DamageTaskRow = {
  id: string;
  status: string | null;
  title?: string | null;
  description?: string | null;
  resolution_note?: string | null;
};

export type DamageReservationRow = {
  id: string;
  property_id: string;
  checkin_date: string | null;
  checkout_date: string | null;
  guest_hint: string | null;
};

// O que está ligado às ocorrências. `null` = a leitura falhou (não confirmado), nunca "não existe".
export type DamageLinks = {
  tasks: ReadonlyMap<string, DamageTaskRow> | null;
  reservations: ReadonlyMap<string, DamageReservationRow> | null;
  // reserva → dia (de Brasília) em que o check-out foi confirmado
  checkouts: ReadonlyMap<string, string> | null;
};

export type DamageSituation = "aberta" | "concluida" | "arquivada" | "nao_confirmada";

export type DamageOccurrence = {
  imovel: string;
  propertyId: string;
  data: string;
  reservationId: string | null;
  reservaConfirmada: boolean;
  hospede: string | null;
  entrada: string | null;
  saida: string | null;
  saidaConfirmadaEm: string | null;
  item: string | null;
  detalhe: string | null;
  descricao: string | null;
  midias: number;
  pendencia: "aberta" | "concluida" | "arquivada" | "sem_pendencia" | "nao_confirmada";
  situacao: DamageSituation;
  resolvida: boolean;
  resolucao: string | null;
};

const MEDIA = new Set(["photo", "video", "image", "file"]);

function taskState(
  taskId: string | null,
  tasks: DamageLinks["tasks"],
): DamageOccurrence["pendencia"] {
  if (!taskId) return "sem_pendencia";
  const task = tasks?.get(taskId);
  if (!task) return "nao_confirmada";
  if (task.status === "pending") return "aberta";
  if (task.status === "done") return "concluida";
  if (task.status === "canceled") return "arquivada";
  return "nao_confirmada"; // situação vazia ou que este código não conhece: nunca presumir aberta
}

// Aberta = ninguém registrou a resolução e a pendência não foi concluída nem arquivada (arquivar tira da lista).
function situationOf(
  pendencia: DamageOccurrence["pendencia"],
  resolvida: boolean,
): DamageSituation {
  if (resolvida) return "concluida";
  return pendencia === "sem_pendencia" || pendencia === "concluida" ? "aberta" : pendencia;
}

const clip = (v: string | null | undefined): string | null =>
  v?.trim() ? v.trim().slice(0, DAMAGE_TEXT_MAX) : null;

// Dia de Brasília de um instante gravado em UTC.
export function dayInSaoPaulo(iso: string): string {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Sao_Paulo" }).format(new Date(iso));
}

// Agrupa os registros (fotos + textos da mesma situação) em ocorrências, da mais recente para a mais antiga.
export function buildDamageOccurrences(
  rows: readonly DamageRecordRow[],
  names: ReadonlyMap<string, string>,
  links: DamageLinks,
): DamageOccurrence[] {
  const groups = new Map<string, DamageRecordRow[]>();
  for (const r of rows) {
    const key = r.situation_id ?? r.group_id ?? r.id;
    const g = groups.get(key);
    if (g) g.push(r);
    else groups.set(key, [r]);
  }
  const out: DamageOccurrence[] = [];
  for (const g of groups.values()) {
    g.sort((a, b) => a.created_at.localeCompare(b.created_at));
    const first = g[0]!;
    const text = g.find((r) => !r.is_resolution && r.body?.trim())?.body;
    const resolution = g.find((r) => r.is_resolution && r.body?.trim())?.body;
    const taskId = g.find((r) => r.task_id)?.task_id ?? null;
    const task = taskId ? links.tasks?.get(taskId) : undefined;
    const reservationId = g.find((r) => r.reservation_id)?.reservation_id ?? null;
    const found = reservationId ? links.reservations?.get(reservationId) : undefined;
    // Só vale a reserva do MESMO imóvel do registro: um vínculo trocado apontaria o hóspede errado.
    const stay = found?.property_id === first.property_id ? found : undefined;
    const pendencia = taskState(taskId, links.tasks);
    const resolvida = pendencia === "concluida" || g.some((r) => r.is_resolution === true);
    out.push({
      imovel: names.get(first.property_id) ?? "(sem nome)",
      propertyId: first.property_id,
      data: dayInSaoPaulo(first.created_at),
      reservationId,
      reservaConfirmada: !!stay,
      hospede: stay?.guest_hint?.trim() || null,
      entrada: stay?.checkin_date ?? null,
      saida: stay?.checkout_date ?? null,
      saidaConfirmadaEm: (stay && links.checkouts?.get(stay.id)) ?? null,
      item: clip(task?.title),
      detalhe: clip(task?.description),
      descricao: clip(text),
      midias: g.filter((r) => MEDIA.has(r.kind)).length,
      pendencia,
      situacao: situationOf(pendencia, resolvida),
      resolvida,
      resolucao: clip(task?.resolution_note) ?? clip(resolution),
    });
  }
  // Ordem estável (o sort preserva a da leitura no mesmo dia): a continuação da lista não repete nem pula.
  return out.sort((a, b) => b.data.localeCompare(a.data));
}

// Quantas ocorrências em cada situação.
export function countDamageBySituation(occ: readonly DamageOccurrence[]) {
  const n = { abertas: 0, concluidas: 0, arquivadas: 0, naoConfirmadas: 0 };
  for (const o of occ) {
    if (o.situacao === "aberta") n.abertas += 1;
    else if (o.situacao === "concluida") n.concluidas += 1;
    else if (o.situacao === "arquivada") n.arquivadas += 1;
    else n.naoConfirmadas += 1;
  }
  return n;
}

// Parte da lista a partir de `start`, sem passar do número de itens nem do teto de caracteres.
export function damageListSlice(occ: readonly DamageOccurrence[], start: number) {
  const items: DamageOccurrence[] = [];
  let chars = 0;
  for (const o of occ.slice(start, start + DAMAGE_LIST_MAX)) {
    chars += JSON.stringify(o).length + 1;
    if (items.length && chars > DAMAGE_LIST_MAX_CHARS) break;
    items.push(o);
  }
  const next = start + items.length;
  return { items, next: items.length && next < occ.length ? next : null };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyClient = { from: (t: string) => any };

// Lê por CONJUNTO (lotes de ids, nunca uma ida por ocorrência) o que está ligado aos registros. Uma leitura que falha
// vira lacuna e deixa só aquela parte não confirmada; as ocorrências continuam.
export async function loadDamageLinks(
  db: AnyClient,
  rows: readonly DamageRecordRow[],
): Promise<{ links: DamageLinks; lacunas: string[] }> {
  const distinct = (ids: Array<string | null>) => [
    ...new Set(ids.filter((id): id is string => !!id)),
  ];
  const readAll = async <T>(
    ids: string[],
    read: (batch: string[]) => PromiseLike<{ data: unknown; error: unknown }>,
  ): Promise<T[] | null> => {
    const batches: string[][] = [];
    for (let i = 0; i < ids.length; i += LINK_BATCH) batches.push(ids.slice(i, i + LINK_BATCH));
    const results = await Promise.all(batches.map(read));
    // resposta sem lista e sem erro também é leitura não comprovada (M7.5.9)
    return results.every((r) => !r.error && Array.isArray(r.data))
      ? results.flatMap((r) => r.data as T[])
      : null;
  };
  const reservationIds = distinct(rows.map((r) => r.reservation_id));
  const [tasks, reservations, checkouts] = await Promise.all([
    readAll<DamageTaskRow>(distinct(rows.map((r) => r.task_id)), (ids) =>
      db
        .from("tasks")
        .select("id, status, title, description, resolution_note")
        .in("id", ids)
        .limit(LINK_BATCH),
    ),
    readAll<DamageReservationRow>(reservationIds, (ids) =>
      db
        .from("property_reservations")
        .select("id, property_id, checkin_date, checkout_date, guest_hint")
        .in("id", ids)
        .limit(LINK_BATCH),
    ),
    readAll<{ reservation_id: string; status: string | null; done_at: string | null }>(
      reservationIds,
      (ids) =>
        db
          .from("guest_arrival_status")
          .select("reservation_id, status, done_at")
          .eq("kind", "checkout")
          .in("reservation_id", ids),
    ),
  ]);
  const lacunas: string[] = [];
  if (!tasks) lacunas.push("não consegui ler as pendências ligadas: situação não confirmada");
  if (!reservations) lacunas.push("não consegui ler as reservas: hóspede e datas não confirmados");
  if (!checkouts) lacunas.push("não consegui ler a baixa dos check-outs: vale a data da reserva");
  return {
    links: {
      tasks: tasks && new Map(tasks.map((t) => [t.id, t])),
      reservations: reservations && new Map(reservations.map((r) => [r.id, r])),
      checkouts:
        checkouts &&
        new Map(
          checkouts
            .filter((c) => c.status === "done" && c.done_at)
            .map((c) => [c.reservation_id, dayInSaoPaulo(c.done_at!)]),
        ),
    },
    lacunas,
  };
}

export function rankDamageByProperty(occ: readonly DamageOccurrence[]) {
  const by = new Map<
    string,
    {
      imovel: string;
      propertyId: string;
      ocorrencias: number;
      emAberto: number;
      naoConfirmadas?: number;
    }
  >();
  for (const o of occ) {
    const cur = by.get(o.propertyId) ?? {
      imovel: o.imovel,
      propertyId: o.propertyId,
      ocorrencias: 0,
      emAberto: 0,
    };
    cur.ocorrencias += 1;
    if (o.situacao === "aberta") cur.emAberto += 1;
    if (o.situacao === "nao_confirmada") cur.naoConfirmadas = (cur.naoConfirmadas ?? 0) + 1;
    by.set(o.propertyId, cur);
  }
  return [...by.values()].sort(
    (a, b) => b.ocorrencias - a.ocorrencias || a.imovel.localeCompare(b.imovel),
  );
}

export function daysBetweenIso(de: string, ate: string): number {
  return Math.round((Date.parse(`${ate}T00:00:00Z`) - Date.parse(`${de}T00:00:00Z`)) / 86_400_000);
}

export function nextDayIso(d: string): string {
  const x = new Date(`${d}T00:00:00Z`);
  x.setUTCDate(x.getUTCDate() + 1);
  return x.toISOString().slice(0, 10);
}
