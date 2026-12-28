/**
 * VALE A INFORMAÇÃO MAIS RECENTE — lado do servidor (28/12/2026). Regra em `listing-latest-wins.ts`.
 *
 * A impressão da última leitura de cada imóvel fica em `channex_raw_records` (`entity_type = dossier_listing_sync`,
 * `channex_id` = id do imóvel): tabela só do servidor, fora do Dossiê, do Guia e do que a IA lê. Guarda impressões
 * (não os valores) e, para os campos em aberto, um trecho curto do valor do anúncio para a tela mostrar a diferença;
 * nunca o de um campo secreto.
 *
 * IMPRESSÕES (parecer de segurança, 28/12/2026): SHA-256 nos campos comuns; nos secretos e nos textos que podem trazer
 * código de acesso, HMAC-SHA-256 com chave derivada da chave de serviço do servidor (nenhum segredo novo), presa ao
 * imóvel e ao campo. Nunca saem do servidor: não vão para a tela, a API nem a IA. Trocar a chave só leva os campos
 * secretos que estiverem diferentes para "conferir".
 */
import { HOUSE_MANUAL_KEY, STATE_VERSION, canonOf, isKeyedColumn, markFormat, resolveLatestWins, type Fingerprinter, type ListingSource, type MergeResult, type SyncState } from "@/lib/listing-latest-wins";
import { WRITABLE_COLUMNS } from "@/lib/listing-divergence";

export const SYNC_ENTITY = "dossier_listing_sync";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnySb = any;

async function admin(): Promise<AnySb> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin as AnySb;
}

/** Folga entre os relógios (sincronização e banco): dentro dela não há prova de qual veio antes. */
const CLOCK_SLACK_MS = 120_000;

/** Impressões do imóvel e o identificador da chave em uso. */
async function fingerprints(propertyId: string): Promise<{ fingerprint: Fingerprinter; keyId: string }> {
  const secret = process.env["SUPABASE_SERVICE_ROLE_KEY"];
  if (!secret) throw new Error("Missing SUPABASE_SERVICE_ROLE_KEY");
  const { createHash, createHmac } = await import("node:crypto");
  const key = createHmac("sha256", secret).update("dossier-listing-sync:v2").digest();
  const keyId = createHmac("sha256", key).update("key-id").digest("base64url").slice(0, 12);
  const fingerprint = markFormat((column, value) =>
    isKeyedColumn(column)
      ? `h.${createHmac("sha256", key).update(JSON.stringify([propertyId, column, canonOf(column, value)])).digest("base64url")}`
      : `s.${createHash("sha256").update(canonOf(column, value)).digest("base64url")}`,
  );
  return { fingerprint, keyId };
}

function asState(payload: unknown): SyncState | null {
  const p = payload as Partial<SyncState> | null;
  if (!p || p.v !== STATE_VERSION || !p.cols || typeof p.cols !== "object") return null;
  return { v: STATE_VERSION, listingId: p.listingId ?? null, ...(p.k ? { k: String(p.k) } : {}), cols: p.cols as SyncState["cols"], at: String(p.at ?? "") };
}

export async function loadSyncState(propertyId: string): Promise<{ state: SyncState | null; unreadable: boolean; outdated?: boolean }> {
  try {
    const sb = await admin();
    const { data, error } = await sb.from("channex_raw_records").select("payload").eq("entity_type", SYNC_ENTITY).eq("channex_id", propertyId).maybeSingle();
    if (error) return { state: null, unreadable: true };
    const payload = (data as { payload?: unknown } | null)?.payload;
    const state = asState(payload);
    // `outdated`: há uma impressão, mas de outra versão do formato, que não serve para comparar.
    return { state, unreadable: false, outdated: Boolean(payload) && !state };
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

/**
 * Guarda a impressão da leitura. Nunca lança (o imóvel já foi gravado), mas o resultado é explícito e a falha, depois
 * de uma segunda tentativa, fica registrada. Sem ela a próxima leitura compara com a impressão anterior e fica do lado
 * seguro: o que entrou está igual ao anúncio, e uma edição posterior do Dossiê conta como mudança e é mantida.
 */
export async function saveSyncState(propertyId: string, state: SyncState): Promise<{ saved: boolean }> {
  let reason = "";
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const sb = await admin();
      const now = new Date().toISOString();
      const { error } = await sb
        .from("channex_raw_records")
        .upsert({ entity_type: SYNC_ENTITY, channex_id: propertyId, property_id: propertyId, payload: state, source: "sync", last_synced_at: now } as never, { onConflict: "entity_type,channex_id" });
      if (!error) return { saved: true };
      reason = error.message;
    } catch (e) {
      reason = e instanceof Error ? e.message : String(e);
    }
  }
  console.error("[latest-wins] impressão da leitura NÃO gravada; a próxima leitura compara com a anterior", { propertyId, reason });
  return { saved: false };
}

export type DossierMerge = {
  /** O que gravar em `properties` (sem o Manual da casa). */
  patch: Record<string, unknown>;
  /** O Manual da casa do anúncio entra no Dossiê nesta leitura. */
  writeManual: boolean;
  held: string[];
  /** Dossiê como foi lido para esta decisão (o Manual da casa em `HOUSE_MANUAL_KEY`). */
  current: Record<string, unknown>;
  /** `updated_at` do imóvel nesta leitura: a gravação só vale se ele continuar igual. */
  readAt: string | null;
  /**
   * Grava a impressão desta leitura; chamar DEPOIS de gravar o imóvel, com a linha devolvida pela própria gravação.
   * `manualWritten: false` = o Manual da casa mudou no meio e não foi gravado: a decisão dele fica para a próxima leitura.
   */
  commit: (written?: { row?: Record<string, unknown> | null; manualWritten?: boolean }) => Promise<{ saved: boolean }>;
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
  /** Ver `MergeInput.alternatives`. */
  alternatives?: Record<string, unknown>;
  /** Imóvel recém-criado a partir deste anúncio: o que há nele são os valores iniciais do sistema, não uma edição. */
  newProperty?: boolean;
  /** Nova tentativa (o imóvel foi editado no meio): o Dossiê visto na primeira. */
  firstSeen?: Record<string, unknown>;
}): Promise<DossierMerge> {
  const sb = await admin();
  const view: Record<string, unknown> = { ...args.hostView, ...args.patch };
  if (args.manual) view[HOUSE_MANUAL_KEY] = args.manual.listing;
  const patchIn: Record<string, unknown> = { ...args.patch };
  if (args.manual && args.manual.listing !== (args.manual.dossier ?? "")) patchIn[HOUSE_MANUAL_KEY] = args.manual.listing;

  const columns = Object.keys(view).filter((c) => c !== HOUSE_MANUAL_KEY);
  let current: Record<string, unknown> = {};
  let readAt: string | null = null;
  // Só com os dois horários válidos e a edição claramente anterior à sincronização há prova de que o Dossiê não mudou.
  let provenUntouched = false;
  if (columns.length) {
    const { data, error } = await sb
      .from("properties")
      .select([...new Set([...columns, "updated_at", "airbnb_listing_last_synced_at"])].join(", "))
      .eq("id", args.propertyId)
      .maybeSingle();
    if (error) throw new Error("Não foi possível ler o imóvel para comparar com o anúncio.");
    current = { ...((data as Record<string, unknown> | null) ?? {}) };
    readAt = current["updated_at"] ? String(current["updated_at"]) : null;
    const edited = Date.parse(readAt ?? "");
    const synced = Date.parse(String(current["airbnb_listing_last_synced_at"] ?? ""));
    provenUntouched = Number.isFinite(edited) && Number.isFinite(synced) && synced - edited > CLOCK_SLACK_MS;
  }
  if (args.manual) current[HOUSE_MANUAL_KEY] = args.manual.dossier;

  // Campo editado durante a gravação deixa de seguir o anúncio por envio nosso ou por escolha anterior à edição.
  const untouched = (c: string) => !args.firstSeen || canonOf(c, args.firstSeen[c]) === canonOf(c, current[c]);
  const sovereign = args.sovereign?.filter(untouched);
  const accept = args.accept?.filter(untouched);
  const { fingerprint, keyId } = await fingerprints(args.propertyId);
  const loaded = await loadSyncState(args.propertyId);
  const { unreadable } = loaded;
  let { state } = loaded;
  const listingId = /^\d{5,}$/.test(args.listingId) ? args.listingId : (state?.listingId ?? null);
  // Outro anúncio ligado ao imóvel: as impressões são do anterior e os horários também. Recomeça do lado seguro.
  const relinked = Boolean(state?.listingId && listingId !== state.listingId);
  if (relinked) state = null;
  // Chave trocada: as impressões secretas não são mais comparáveis.
  const rekeyed = Boolean(state && state.k !== keyId);
  if (state && rekeyed) state = { ...state, cols: Object.fromEntries(Object.entries(state.cols).filter(([c]) => !isKeyedColumn(c))) };
  const now = new Date().toISOString();
  const result: MergeResult = resolveLatestWins({
    view,
    patch: patchIn,
    current,
    state,
    now,
    fingerprint,
    ...(args.alternatives ? { alternatives: args.alternatives } : {}),
    source: args.source,
    ...(sovereign?.length ? { sovereign } : {}),
    ...(accept?.length ? { accept } : {}),
    bootstrapHold: !(args.newProperty && !args.firstSeen) && (loaded.outdated || relinked || rekeyed || !provenUntouched),
    stateUnreadable: unreadable,
  });
  const writeManual = HOUSE_MANUAL_KEY in result.patch;
  const patch = { ...result.patch };
  delete patch[HOUSE_MANUAL_KEY];

  const commit: DossierMerge["commit"] = async (written = {}) => {
    if (unreadable) return { saved: false };
    const cols = { ...result.cols };
    // O banco pode guardar o valor em outro formato (hora com segundos, número arredondado): a impressão do Dossiê é a
    // do que ESTA gravação deixou (nunca uma releitura, que poderia trazer uma edição feita logo depois).
    const row = written.row ?? null;
    if (row) for (const c of result.applied) if (c in row && c in patch && cols[c]) cols[c] = { ...cols[c], d: fingerprint(c, row[c]) };
    if (written.manualWritten === false) {
      const before = state?.cols[HOUSE_MANUAL_KEY];
      if (before) cols[HOUSE_MANUAL_KEY] = before;
      else delete cols[HOUSE_MANUAL_KEY];
    }
    return saveSyncState(args.propertyId, { v: STATE_VERSION, listingId, k: keyId, cols, at: now });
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

  return { patch, writeManual, held: result.held, current, readAt, commit, pushWritable };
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
