/**
 * VALE A INFORMAÇÃO MAIS RECENTE — lado do servidor (28/12/2026). Regra em `listing-latest-wins.ts`.
 *
 * A impressão da última leitura de cada imóvel fica em `channex_raw_records` (`entity_type = dossier_listing_sync`,
 * `channex_id` = id do imóvel): tabela só do servidor, fora do Dossiê, do Guia e do que a IA lê. Guarda impressões
 * (não os valores) e, para os campos em aberto, um trecho curto do valor do anúncio para a tela mostrar a diferença;
 * nunca o de um campo secreto.
 */
import { HOUSE_MANUAL_KEY, resolveLatestWins, fingerprint, type ListingSource, type MergeResult, type SyncState } from "@/lib/listing-latest-wins";
import { WRITABLE_COLUMNS } from "@/lib/listing-divergence";

export const SYNC_ENTITY = "dossier_listing_sync";
/** Folga entre a gravação da sincronização e o carimbo `updated_at` do imóvel. */
const EDITED_AFTER_SYNC_MS = 120_000;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnySb = any;

async function admin(): Promise<AnySb> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin as AnySb;
}

function asState(payload: unknown): SyncState | null {
  const p = payload as Partial<SyncState> | null;
  if (!p || p.v !== 1 || !p.cols || typeof p.cols !== "object") return null;
  return { v: 1, listingId: p.listingId ?? null, cols: p.cols as SyncState["cols"], at: String(p.at ?? "") };
}

export async function loadSyncState(propertyId: string): Promise<{ state: SyncState | null; unreadable: boolean }> {
  try {
    const sb = await admin();
    const { data, error } = await sb.from("channex_raw_records").select("payload").eq("entity_type", SYNC_ENTITY).eq("channex_id", propertyId).maybeSingle();
    if (error) return { state: null, unreadable: true };
    return { state: asState((data as { payload?: unknown } | null)?.payload), unreadable: false };
  } catch {
    /* silent — unreadable state is reported to the caller, which then never overwrites the Dossiê */
    return { state: null, unreadable: true };
  }
}

export async function loadSyncStates(propertyIds: readonly string[]): Promise<Map<string, SyncState>> {
  const out = new Map<string, SyncState>();
  if (!propertyIds.length) return out;
  const sb = await admin();
  for (let i = 0; i < propertyIds.length; i += 200) {
    const { data, error } = await sb.from("channex_raw_records").select("channex_id, payload").eq("entity_type", SYNC_ENTITY).in("channex_id", propertyIds.slice(i, i + 200));
    if (error) throw new Error("Não foi possível consultar as diferenças com o Airbnb.");
    for (const r of (data ?? []) as Array<{ channex_id: string; payload: unknown }>) {
      const s = asState(r.payload);
      if (s) out.set(r.channex_id, s);
    }
  }
  return out;
}

/** Nunca lança: sem a impressão gravada, a próxima leitura repete a mesma decisão. */
export async function saveSyncState(propertyId: string, state: SyncState): Promise<void> {
  try {
    const sb = await admin();
    const now = new Date().toISOString();
    const { error } = await sb
      .from("channex_raw_records")
      .upsert({ entity_type: SYNC_ENTITY, channex_id: propertyId, property_id: propertyId, payload: state, source: "sync", last_synced_at: now } as never, { onConflict: "entity_type,channex_id" });
    if (error) console.warn("[latest-wins] estado não gravado", propertyId, error.message);
  } catch (e) {
    console.warn("[latest-wins] estado não gravado", propertyId, e instanceof Error ? e.message : e);
  }
}

export type DossierMerge = {
  /** O que gravar em `properties` (sem o Manual da casa). */
  patch: Record<string, unknown>;
  /** O Manual da casa do anúncio entra no Dossiê nesta leitura. */
  writeManual: boolean;
  held: string[];
  /** Grava a impressão desta leitura; chamar DEPOIS de gravar o imóvel. */
  commit: () => Promise<void>;
  /**
   * Envia ao Airbnb o que a conexão aceita e ficou com o Dossiê. Diferença em que não se sabe qual lado é o mais
   * recente (`amb`) não é enviada: poderia desfazer uma alteração feita no Airbnb. Nunca lança.
   */
  pushWritable: () => Promise<void>;
};

export async function openDossierMerge(args: {
  propertyId: string;
  listingId: string;
  patch: Record<string, unknown>;
  /** Valor do anúncio para os campos que a API do anfitrião informa, iguais ou não ao Dossiê. */
  hostView: Record<string, unknown>;
  /** Manual da casa: valor do anúncio e o que está no Dossiê. */
  manual?: { listing: string; dossier: string | null } | null;
  /** Leitura completa (com os dados do anfitrião) ou só a cópia do canal. */
  source: ListingSource;
  sovereign?: readonly string[];
  accept?: readonly string[];
}): Promise<DossierMerge> {
  const sb = await admin();
  const view: Record<string, unknown> = { ...args.hostView, ...args.patch };
  if (args.manual) view[HOUSE_MANUAL_KEY] = args.manual.listing;
  const patchIn: Record<string, unknown> = { ...args.patch };
  if (args.manual && args.manual.listing !== (args.manual.dossier ?? "")) patchIn[HOUSE_MANUAL_KEY] = args.manual.listing;

  const columns = Object.keys(view).filter((c) => c !== HOUSE_MANUAL_KEY);
  let current: Record<string, unknown> = {};
  let editedAfterSync = false;
  if (columns.length) {
    const { data, error } = await sb
      .from("properties")
      .select([...new Set([...columns, "updated_at", "airbnb_listing_last_synced_at"])].join(", "))
      .eq("id", args.propertyId)
      .maybeSingle();
    if (error) throw new Error("Não foi possível ler o imóvel para comparar com o anúncio.");
    current = { ...((data as Record<string, unknown> | null) ?? {}) };
    const edited = Date.parse(String(current["updated_at"] ?? ""));
    const synced = Date.parse(String(current["airbnb_listing_last_synced_at"] ?? ""));
    editedAfterSync = Number.isFinite(edited) && Number.isFinite(synced) && edited - synced > EDITED_AFTER_SYNC_MS;
  }
  if (args.manual) current[HOUSE_MANUAL_KEY] = args.manual.dossier;

  const { state, unreadable } = await loadSyncState(args.propertyId);
  const now = new Date().toISOString();
  const result: MergeResult = resolveLatestWins({
    view,
    patch: patchIn,
    current,
    state,
    now,
    source: args.source,
    ...(args.sovereign?.length ? { sovereign: args.sovereign } : {}),
    ...(args.accept?.length ? { accept: args.accept } : {}),
    bootstrapHold: editedAfterSync,
    stateUnreadable: unreadable,
  });
  const writeManual = HOUSE_MANUAL_KEY in result.patch;
  const patch = { ...result.patch };
  delete patch[HOUSE_MANUAL_KEY];

  const commit = async () => {
    if (unreadable) return;
    const cols = { ...result.cols };
    // O banco pode guardar o valor em outro formato (hora com segundos, número arredondado): a impressão do Dossiê é
    // a do que ficou gravado, para a próxima leitura não confundir formato com edição.
    const written = result.applied.filter((c) => c !== HOUSE_MANUAL_KEY && c in patch);
    if (written.length) {
      const { data, error } = await sb.from("properties").select(written.join(", ")).eq("id", args.propertyId).maybeSingle();
      const row = (data as Record<string, unknown> | null) ?? null;
      if (!error && row) for (const c of written) if (c in row && cols[c]) cols[c] = { ...cols[c], d: fingerprint(row[c]) };
    }
    await saveSyncState(args.propertyId, { v: 1, listingId: /^\d{5,}$/.test(args.listingId) ? args.listingId : (state?.listingId ?? null), cols, at: now });
  };

  const pushWritable = async () => {
    try {
      const pending = result.held.filter((c) => WRITABLE_COLUMNS.includes(c) && !result.cols[c]?.held?.refused && !result.cols[c]?.held?.amb);
      if (!pending.length) return;
      const before: Record<string, unknown> = {};
      const after: Record<string, unknown> = {};
      for (const c of pending) {
        before[c] = view[c];
        after[c] = current[c];
      }
      const { diffBidirectional } = await import("@/lib/listing-writeback");
      const listingPatch = diffBidirectional(before, after);
      if (!Object.keys(listingPatch).length) return;
      const { pushOrRestore } = await import("@/lib/listing-writeback.server");
      const r = await pushOrRestore({ propertyId: args.propertyId, patch: listingPatch, userId: null, source: "sincronizacao" });
      if (r.ok) return;
      const fresh = await loadSyncState(args.propertyId);
      if (!fresh.state) return;
      const cols = { ...fresh.state.cols };
      for (const c of pending) if (cols[c]?.held) cols[c] = { ...cols[c], held: { ...cols[c].held, refused: true } };
      await saveSyncState(args.propertyId, { ...fresh.state, cols });
    } catch (e) {
      console.warn("[latest-wins] envio ao Airbnb", args.propertyId, e instanceof Error ? e.message : e);
    }
  };

  return { patch, writeManual, held: result.held, commit, pushWritable };
}

/**
 * Logo depois de alguém gravar no Dossiê: refaz a comparação com a ÚLTIMA leitura guardada do anúncio (sem ir ao
 * Airbnb), para a diferença aparecer na hora e não só na próxima leitura periódica. Nunca lança.
 */
export async function compareDossierWithStoredListing(propertyId: string): Promise<void> {
  try {
    const { reapplyStoredListing } = await import("@/lib/channex-listing.server");
    await reapplyStoredListing(propertyId, []);
  } catch (e) {
    console.warn("[latest-wins] comparação após edição", propertyId, e instanceof Error ? e.message : e);
  }
}
