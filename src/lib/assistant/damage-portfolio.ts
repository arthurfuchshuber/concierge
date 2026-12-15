// DANOS NO PORTFÓLIO INTEIRO (15/12/2026, M7.1 Operational F2, M3.10). PURA.
// Antes a Operational AI só via danos estadia a estadia (dossiê de disputa). Aqui os registros de dano de VÁRIOS
// imóveis viram ocorrências (uma ocorrência = uma situação/grupo, com fotos e textos juntos), com a situação da
// pendência ligada e um ranking por imóvel. Regras do parecer: leitura por conjunto, sem total quando o resultado foi
// cortado pelo limite, sem dado pessoal além do que o texto da equipe já traz (a ferramenta passa pela redação de PII).

export const DAMAGE_READ_LIMIT = 1000;
export const DAMAGE_LIST_MAX = 40;
export const DAMAGE_TEXT_MAX = 200;
export const DAMAGE_MAX_DAYS = 366;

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

export type DamageTaskRow = { id: string; status: string | null };

export type DamageOccurrence = {
  imovel: string;
  propertyId: string;
  data: string;
  reservationId: string | null;
  descricao: string | null;
  midias: number;
  pendencia: "aberta" | "concluida" | "arquivada" | "sem_pendencia" | "nao_confirmada";
  resolvida: boolean;
};

const MEDIA = new Set(["photo", "video", "image", "file"]);

function taskState(
  taskId: string | null,
  tasks: ReadonlyMap<string, string | null> | null,
): DamageOccurrence["pendencia"] {
  if (!taskId) return "sem_pendencia";
  if (!tasks || !tasks.has(taskId)) return "nao_confirmada";
  const s = tasks.get(taskId);
  return s === "done" ? "concluida" : s === "canceled" ? "arquivada" : "aberta";
}

// Agrupa os registros (fotos + textos da mesma situação) em ocorrências, da mais recente para a mais antiga.
export function buildDamageOccurrences(
  rows: readonly DamageRecordRow[],
  names: ReadonlyMap<string, string>,
  tasks: ReadonlyMap<string, string | null> | null,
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
    const text = g.find((r) => !r.is_resolution && r.body && r.body.trim())?.body?.trim() ?? null;
    const taskId = g.find((r) => r.task_id)?.task_id ?? null;
    const pendencia = taskState(taskId, tasks);
    out.push({
      imovel: names.get(first.property_id) ?? "(sem nome)",
      propertyId: first.property_id,
      data: first.created_at.slice(0, 10),
      reservationId: g.find((r) => r.reservation_id)?.reservation_id ?? null,
      descricao: text ? text.slice(0, DAMAGE_TEXT_MAX) : null,
      midias: g.filter((r) => MEDIA.has(r.kind)).length,
      pendencia,
      resolvida: pendencia === "concluida" || g.some((r) => r.is_resolution === true),
    });
  }
  return out.sort((a, b) => b.data.localeCompare(a.data));
}

export function rankDamageByProperty(occ: readonly DamageOccurrence[]) {
  const by = new Map<
    string,
    { imovel: string; propertyId: string; ocorrencias: number; emAberto: number }
  >();
  for (const o of occ) {
    const cur = by.get(o.propertyId) ?? {
      imovel: o.imovel,
      propertyId: o.propertyId,
      ocorrencias: 0,
      emAberto: 0,
    };
    cur.ocorrencias += 1;
    if (!o.resolvida) cur.emAberto += 1;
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
