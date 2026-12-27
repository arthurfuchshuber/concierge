/**
 * M7.5.75 · REGISTRO DAS EDIÇÕES DO CADASTRO NA CONTA DO TITULAR (27/12/2026).
 *
 * Fotografa o que a rotina pode mudar ANTES e DEPOIS dela e grava, pelo gravador central (`activity-log.server.ts`), uma
 * linha por imóvel alterado: quem, quando e os NOMES dos campos que ficaram diferentes. Vale para a edição do imóvel
 * (também em massa), o Dossiê e as credenciais rápidas, pela tela ou pela API, para titular e membro.
 *
 *  - Nada mudou ⇒ nenhuma linha. Mudou só uma parte dos imóveis ⇒ só eles aparecem.
 *  - A rotina falhou no meio, mas algo foi gravado ⇒ a linha sai, marcada como salva em parte.
 *  - Sem a fotografia (banco lento) ⇒ a linha sai dizendo que os campos não foram identificados.
 *  - O registro nunca impede a edição. Se ele falhar, um evento de erro fica na trilha do sistema.
 */
import type { UserActivityInput } from "./activity-log";
import type { ActivityDescription } from "./activity-catalog";
import {
  EDIT_LISTS,
  changedFieldNames,
  propertyEditScope,
  type EditList,
  type EntrySnapshot,
  type PropertyEditScope,
  type PropertySnapshot,
} from "./property-edit-scope";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = { from: (table: string) => any };
type Row = Record<string, unknown>;
type Snapshots = Map<string, PropertySnapshot>;
export type EditCapture = { scope: PropertyEditScope; before: Snapshots | null };

/** A edição nunca espera mais que isto pela fotografia de antes. */
export const EDIT_BEFORE_DEADLINE_MS = 1500;
/** Mesmo limite das rotinas em massa; acima disso o pedido é recusado por elas. */
const MAX_PROPERTIES = 200;
const IDS_PER_READ = 20;
const PAGE = 1000;

/** Lê tudo, em páginas; erro do banco vira exceção (uma leitura pela metade inventaria mudanças). */
async function readAll(build: (ids: string[]) => { range: (a: number, b: number) => PromiseLike<{ data: unknown; error: unknown }> }, ids: string[]): Promise<Row[]> {
  const out: Row[] = [];
  for (let i = 0; i < ids.length; i += IDS_PER_READ) {
    for (let from = 0; ; from += PAGE) {
      const { data, error } = await build(ids.slice(i, i + IDS_PER_READ)).range(from, from + PAGE - 1);
      if (error) throw new Error("leitura recusada");
      const rows = (data ?? []) as Row[];
      out.push(...rows);
      if (rows.length < PAGE) break;
    }
  }
  return out;
}

async function listingValues(raw: unknown): Promise<Record<string, string>> {
  const { effectiveListingSettings } = await import("./listing-writeback");
  const { PLAYBOOK_LISTING_FIELDS, PLAYBOOK_LISTING_EXTRA_FIELDS, dynamicListingRows, listingExtraRaw, listingFieldValue } = await import("./playbook-listing-fields");
  const settings = effectiveListingSettings(raw ?? {});
  const out: Record<string, string> = {};
  for (const f of PLAYBOOK_LISTING_FIELDS) out[f.label] = String(listingFieldValue(settings, `f:${f.key}`) ?? "");
  for (const f of PLAYBOOK_LISTING_EXTRA_FIELDS) out[f.label] = String(listingExtraRaw(settings, f) ?? "");
  for (const r of dynamicListingRows(settings)) out[r.label] = r.raw;
  out["Tarefas de check-out do anúncio"] = JSON.stringify((settings as Row | null)?.["checkout_tasks"] ?? "");
  return out;
}

/** Fotografia dos imóveis, só do que a rotina pode mudar. Lança se alguma leitura falhar. */
export async function readPropertySnapshots(db: Db, scope: PropertyEditScope): Promise<Snapshots> {
  const ids = scope.propertyIds;
  const snaps: Snapshots = new Map();
  const cols = ["id", "owner_id", ...scope.columns].join(", ");
  for (const r of await readAll((p) => db.from("properties").select(cols).in("id", p).order("id"), ids)) {
    snaps.set(String(r["id"]), {
      ownerId: String(r["owner_id"] ?? ""),
      columns: Object.fromEntries(scope.columns.map((c) => [c, r[c]])),
      lists: Object.fromEntries(scope.lists.map((l) => [l, [] as Row[]])),
      entries: {},
      listing: {},
    });
  }
  for (const list of scope.lists as EditList[]) {
    const order = list === "property_providers" ? "provider_id" : "position";
    const select = ["id", "property_id", ...EDIT_LISTS[list].columns].join(", ");
    for (const r of await readAll((p) => db.from(list).select(select).in("property_id", p).order("property_id").order(order).order("id"), ids))
      snaps.get(String(r["property_id"]))?.lists[list]?.push(r);
  }
  const entry = (r: Row) => {
    const snap = snaps.get(String(r["property_id"]));
    const text = (k: string) => (r[k] as string | null) ?? null;
    if (snap) snap.entries[String(r["field_key"])] = { value: text("value"), note: text("note"), audience: text("custom_audience"), label: text("custom_label") } satisfies EntrySnapshot;
  };
  const entryCols = "property_id, field_key, value, note, custom_label, custom_audience";
  if (scope.entryKeys.length)
    (await readAll((p) => db.from("property_playbook_entries").select(entryCols).in("property_id", p).in("field_key", scope.entryKeys).order("id"), ids)).forEach(entry);
  if (scope.customEntries)
    (await readAll((p) => db.from("property_playbook_entries").select(entryCols).in("property_id", p).like("field_key", "custom:%").order("id"), ids)).forEach(entry);
  if (scope.listing) {
    for (const r of await readAll((p) => db.from("property_listing_raw_data").select("property_id, raw_settings").in("property_id", p).order("property_id"), ids)) {
      const snap = snaps.get(String(r["property_id"]));
      if (snap) snap.listing = await listingValues(r["raw_settings"]);
    }
  }
  return snaps;
}

const errorName = (e: unknown): string => (e instanceof Error ? e.name : "erro");

/** Antes da rotina. `null` = não é edição do cadastro. Nunca lança e nunca passa do prazo. */
export async function captureEditBefore(db: Db, name: string, payload: unknown): Promise<EditCapture | null> {
  const scope = propertyEditScope(name, payload);
  if (!scope || scope.propertyIds.length > MAX_PROPERTIES) return null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const before = await Promise.race([
    readPropertySnapshots(db, scope).catch((e) => {
      console.warn("[activity-log] fotografia de antes indisponível", name, errorName(e));
      return null;
    }),
    new Promise<null>((resolve) => {
      timer = setTimeout(() => resolve(null), EDIT_BEFORE_DEADLINE_MS);
    }),
  ]);
  clearTimeout(timer);
  return { scope, before };
}

export type EditActor = Pick<UserActivityInput, "userId" | "userName" | "userEmail" | "origin" | "apiKeyId" | "ip" | "userAgent">;

/** A falha do registro fica à vista: um evento de erro na trilha do sistema, sem nome de campo nem valor. */
async function reportFailure(db: Db, action: string, actor: EditActor, propertyIds: string[], ownerId: string | null, reason: string): Promise<void> {
  console.error("[activity-log] edição do cadastro sem registro", action, reason);
  const { recordSystemEvent } = await import("./audit/events.server");
  await recordSystemEvent(db as never, {
    tenantId: ownerId,
    userId: actor.userId,
    actorType: "SYSTEM",
    eventType: "property_edit_record_failed",
    eventCategory: "ERROR",
    severity: "error",
    source: "server",
    entityType: "property",
    entityId: propertyIds[0] ?? null,
    propertyId: propertyIds.length === 1 ? propertyIds[0]! : null,
    description: "Uma edição do cadastro do imóvel ficou sem registro na atividade da equipe",
    reason,
    metadata: { action, properties: propertyIds.slice(0, 50), total: propertyIds.length, origin: actor.origin },
    result: "failure",
  });
}

/** Depois da rotina: compara e grava uma linha por imóvel alterado. Nunca lança. */
export async function recordEditActivity(db: Db, capture: EditCapture, description: ActivityDescription | null, actor: EditActor, failed: boolean): Promise<boolean> {
  if (!description) return false;
  const { scope, before } = capture;
  const ids = scope.propertyIds;
  let ownerId: string | null = before ? ([...before.values()][0]?.ownerId ?? null) : null;
  try {
    const after = await readPropertySnapshots(db, scope).catch((e) => {
      console.warn("[activity-log] fotografia de depois indisponível", description.action, errorName(e));
      return null;
    });
    ownerId ??= after ? ([...after.values()][0]?.ownerId ?? null) : null;
    if (failed) {
      if (!before || !after) {
        await reportFailure(db, description.action, actor, ids, ownerId, "rotina_falhou_sem_comparacao");
        return false;
      }
      // Pedido recusado não gravou nada: só a equipe da conta pode ter deixado uma parte salva.
      const { resolveAuthorizedAccountOwnerId } = await import("./account-scope.server");
      if (!actor.userId || !ownerId) return false;
      if ((await resolveAuthorizedAccountOwnerId(db as never, actor.userId, ownerId).catch(() => null)) !== ownerId) return false;
    }
    const events: UserActivityInput[] = [];
    for (const id of ids) {
      const b = before?.get(id);
      const a = after?.get(id);
      const account = a?.ownerId || b?.ownerId;
      if (!account) continue;
      const names = b && a ? changedFieldNames(b, a) : null;
      if (names && names.length === 0) continue;
      const note = names === null ? " (não foi possível identificar os campos)" : failed ? " (salvo em parte)" : "";
      events.push({
        ...actor,
        accountOwnerId: account,
        eventType: description.eventType,
        area: description.area,
        action: description.action,
        propertyId: id,
        entityType: description.entityType ?? null,
        entityId: description.entityId ?? id,
        summary: `${description.summary}${note}`,
        changedFields: names ?? [],
        fieldsInSummary: description.listFields === true,
      });
    }
    if (events.length === 0) {
      if (before || after) return false; // nada mudou
      await reportFailure(db, description.action, actor, ids, ownerId, "sem_leitura_do_cadastro");
      return false;
    }
    const { recordUserActivities } = await import("./activity-log.server");
    const saved = await recordUserActivities(events, db);
    if (!saved) await reportFailure(db, description.action, actor, events.map((e) => e.propertyId!), ownerId, "gravacao_recusada");
    return saved;
  } catch (e) {
    await reportFailure(db, description.action, actor, ids, ownerId, errorName(e)).catch(() => undefined);
    return false;
  }
}
