// LADO DO GESTOR POR PERFIL DO AIRBNB, leitura no servidor (19/12/2026). Usa SEMPRE o cliente da sessão de quem pergunta
// (RLS): o Assistente nunca usa o cliente administrativo para dado de negócio. Liga imóvel → anúncio (`property_listing_raw_data`)
// → perfil (`airbnb_accounts` pelo canal da Channex), deduz o lado com TODAS as reservas dos imóveis daquele perfil e
// aplica a confirmação mais recente de `manager_side_events`, quando houver.
// Imóvel sem perfil ou com anúncios em MAIS DE UM perfil = sem lado (não se escolhe um dos dois): fica sem gestão.

import {
  deduceManagerSide,
  resolveSide,
  type ManagerSide,
  type SideDeduction,
  sumManagementFees,
  type GestaoDerivada,
  type SideStatus,
  type SplitReservation,
} from "./management-fee";
import { paidReservationIds, type EarningsRow } from "@/lib/listing-earnings";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnySb = any;

export type ProfileSide = {
  airbnbAccountId: string;
  perfil: string;
  accountOwnerId: string;
  status: SideStatus;
  confirmadoPor: string | null;
  confirmadoEm: string | null;
};

export type ManagerSides = {
  byProperty: Map<string, SideStatus | null>;
  perfis: ProfileSide[];
  avisos: string[];
};

const EMPTY: ManagerSides = { byProperty: new Map(), perfis: [], avisos: [] };

export async function loadManagerSides(db: AnySb, propertyIds: string[]): Promise<ManagerSides> {
  if (!propertyIds.length) return EMPTY;
  const avisos: string[] = [];
  const lis = await db
    .from("property_listing_raw_data")
    .select("property_id, channex_channel_id")
    .in("property_id", propertyIds)
    .limit(2000);
  if (lis.error)
    return {
      ...EMPTY,
      avisos: ["não consegui ler os anúncios: taxa de gestão dos pagamentos não calculada"],
    };
  const chansOf = new Map<string, Set<string>>();
  for (const l of (lis.data ?? []) as Array<{
    property_id: string;
    channex_channel_id: string | null;
  }>) {
    if (!l.channex_channel_id) continue;
    chansOf.set(l.property_id, (chansOf.get(l.property_id) ?? new Set()).add(l.channex_channel_id));
  }
  // anúncio gêmeo ativo (26/12/2026) conta como anúncio da casa: se estiver em outro perfil do Airbnb, a casa
  // fica com dois perfis e sai sem gestão (mesma regra de sempre), em vez de herdar o lado do perfil do cadastro
  const twins = await db
    .from("channex_twin_links")
    .select("property_id, channel_id")
    .in("property_id", propertyIds)
    .eq("status", "active")
    .limit(2000);
  if (twins.error)
    return {
      ...EMPTY,
      avisos: ["não consegui ler os anúncios gêmeos: taxa de gestão dos pagamentos não calculada"],
    };
  for (const t of (twins.data ?? []) as Array<{ property_id: string; channel_id: string | null }>) {
    if (!t.channel_id || !chansOf.has(t.property_id)) continue;
    chansOf.get(t.property_id)!.add(t.channel_id);
  }
  const channels = [...new Set([...chansOf.values()].flatMap((s) => [...s]))];
  if (!channels.length)
    return { byProperty: new Map(propertyIds.map((id) => [id, null])), perfis: [], avisos };

  const acc = await db
    .from("airbnb_accounts")
    .select("id, title, owner_id, channex_channel_id")
    .in("channex_channel_id", channels)
    .limit(500);
  if (acc.error)
    return {
      ...EMPTY,
      avisos: ["não consegui ler os perfis do Airbnb: taxa de gestão dos pagamentos não calculada"],
    };
  const accounts = (acc.data ?? []) as Array<{
    id: string;
    title: string | null;
    owner_id: string;
    channex_channel_id: string;
  }>;
  const accByChannel = new Map(accounts.map((a) => [a.channex_channel_id, a]));

  // todos os imóveis de cada perfil (a dedução olha o perfil inteiro, não só o período nem só o imóvel perguntado)
  const all = await db
    .from("property_listing_raw_data")
    .select("property_id, channex_channel_id")
    .in("channex_channel_id", channels)
    .limit(5000);
  const propsOfAccount = new Map<string, Set<string>>();
  for (const l of ((all.error ? lis.data : all.data) ?? []) as Array<{
    property_id: string;
    channex_channel_id: string;
  }>) {
    const a = accByChannel.get(l.channex_channel_id);
    if (a) propsOfAccount.set(a.id, (propsOfAccount.get(a.id) ?? new Set()).add(l.property_id));
  }
  const allProps = [...new Set([...propsOfAccount.values()].flatMap((s) => [...s]))];
  const res = await db
    .from("property_reservations")
    .select("id, property_id, status, net_total, amount, cleaning_fee, cohost_payout")
    .in("property_id", allProps)
    .in("status", ["confirmed", "completed"])
    .limit(10000);
  if (res.error)
    return {
      ...EMPTY,
      avisos: [
        "não consegui ler as reservas dos perfis: taxa de gestão dos pagamentos não calculada",
      ],
    };
  const rowsByProp = new Map<string, SplitReservation[]>();
  for (const r of (res.data ?? []) as Array<SplitReservation & { property_id: string }>)
    rowsByProp.set(r.property_id, [...(rowsByProp.get(r.property_id) ?? []), r]);

  const ev = await db
    .from("manager_side_events")
    .select("airbnb_account_id, side, actor_id, created_at")
    .in(
      "airbnb_account_id",
      accounts.map((a) => a.id),
    )
    .order("created_at", { ascending: false })
    .limit(1000);
  // sem a tabela (migration ainda não aplicada) ou falha de leitura: vale só a dedução, sempre como estimativa
  if (ev.error)
    avisos.push("confirmações do lado do gestor indisponíveis: valores tratados como estimativa");
  const latest = new Map<string, { side: ManagerSide; actor_id: string; created_at: string }>();
  for (const e of (ev.error ? [] : (ev.data ?? [])) as Array<{
    airbnb_account_id: string;
    side: ManagerSide;
    actor_id: string;
    created_at: string;
  }>)
    if (!latest.has(e.airbnb_account_id)) latest.set(e.airbnb_account_id, e);

  const perfis: ProfileSide[] = accounts.map((a) => {
    const rows = [...(propsOfAccount.get(a.id) ?? [])].flatMap((p) => rowsByProp.get(p) ?? []);
    const deducao: SideDeduction = deduceManagerSide(rows);
    const conf = latest.get(a.id) ?? null;
    return {
      airbnbAccountId: a.id,
      perfil: a.title ?? "Perfil do Airbnb",
      accountOwnerId: a.owner_id,
      status: resolveSide(deducao, conf?.side ?? null),
      confirmadoPor: conf?.actor_id ?? null,
      confirmadoEm: conf?.created_at ?? null,
    };
  });
  const perfilById = new Map(perfis.map((p) => [p.airbnbAccountId, p]));
  const byProperty = new Map<string, SideStatus | null>();
  for (const id of propertyIds) {
    const ids = [...(chansOf.get(id) ?? [])]
      .map((c) => accByChannel.get(c)?.id)
      .filter((x): x is string => Boolean(x));
    const uniq = [...new Set(ids)];
    byProperty.set(id, uniq.length === 1 ? (perfilById.get(uniq[0])?.status ?? null) : null);
  }
  return { byProperty, perfis, avisos };
}

// Taxa de gestão das reservas PAGAS no período (27/12/2026, fonte única): as reservas vêm das próprias linhas do extrato
// (`reservation_ids`), nunca de outra consulta por check-in, para gestão e faturamento falarem das mesmas reservas.
export const GESTAO_SEM_LISTA =
  "a taxa de gestão pelos pagamentos não foi calculada: o banco ainda não manda a lista das reservas pagas (falta aplicar a atualização de 27/12)";

export async function loadPaidManagementFees(
  db: AnySb,
  rows: readonly EarningsRow[],
  propertyIds: string[],
): Promise<{ gestao: GestaoDerivada | null; avisos: string[] }> {
  const ids = paidReservationIds(rows);
  if (ids == null) return { gestao: null, avisos: [GESTAO_SEM_LISTA] };
  if (!ids.length) return { gestao: null, avisos: [] };
  const reservas: Array<SplitReservation & { property_id: string }> = [];
  for (let i = 0; i < ids.length; i += 200) {
    const r = await db
      .from("property_reservations")
      .select("id, property_id, status, net_total, amount, cleaning_fee, cohost_payout")
      .in("id", ids.slice(i, i + 200))
      .limit(200);
    if (r.error)
      return {
        gestao: null,
        avisos: ["não consegui ler as reservas pagas: taxa de gestão dos pagamentos não calculada"],
      };
    reservas.push(...((r.data ?? []) as Array<SplitReservation & { property_id: string }>));
  }
  const lados = await loadManagerSides(db, propertyIds);
  const gestao = sumManagementFees(
    reservas,
    (r) =>
      lados.byProperty.get((r as SplitReservation & { property_id: string }).property_id) ?? null,
  );
  return { gestao, avisos: lados.avisos };
}
