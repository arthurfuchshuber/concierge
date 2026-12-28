/**
 * VALE A INFORMAÇÃO MAIS RECENTE (titular, 28/12/2026; substitui "o anúncio é soberano" de 19/11/2026).
 *
 * Toda leitura periódica do anúncio (Channex, API do anfitrião, página pública) passa por aqui antes de gravar no
 * imóvel. Para cada campo guardamos a "impressão" do valor do anúncio e do valor do Dossiê vistos na última leitura:
 *  - o anúncio mudou e o Dossiê não ⇒ o anúncio é o mais recente: entra no Dossiê;
 *  - o Dossiê mudou e o anúncio não ⇒ o Dossiê é o mais recente: fica, e o campo é marcado como diferente do Airbnb
 *    (o que a conexão aceita é enviado; o resto vira aviso com atalho para a tela certa do Airbnb);
 *  - os dois mudaram entre duas leituras ⇒ não há como saber qual veio depois: o Dossiê fica e a diferença é
 *    marcada como "conferir" (`amb`). Nada é perdido em silêncio.
 * Dossiê vazio nunca segura nada: o valor do anúncio entra. O Airbnb não informa a hora de cada alteração; a ordem
 * é deduzida do que mudou entre duas leituras (4x/dia e a cada leitura por evento).
 *
 * DUAS FONTES, DUAS IMPRESSÕES: a cópia do canal (`source: "channel"`, leitura sem os dados do anfitrião) monta alguns
 * campos de outro jeito ou com atraso em relação à leitura completa (regras da casa, horários, capacidade). Cada fonte
 * só é comparada com ela mesma (`l` e `lc`): a troca de fonte nunca é lida como "o anúncio mudou".
 *
 * Puro: sem banco, rede nem relógio (o instante chega por parâmetro).
 */

export type HeldInfo = {
  /** Desde quando a diferença existe. */
  since: string;
  /** Os dois lados mudaram entre duas leituras: não foi possível saber qual é o mais recente. */
  amb?: true;
  /** A conexão aceita este campo, o envio foi tentado e o Airbnb recusou. */
  refused?: true;
  /** Valor do anúncio, para mostrar a diferença (nunca para campos secretos). */
  lv?: string;
};

export type ColState = {
  /** Impressão do anúncio na leitura completa; ausente enquanto só a cópia do canal viu o campo. */
  l?: string;
  /** Impressão do anúncio na cópia do canal. */
  lc?: string;
  d: string;
  held?: HeldInfo;
};

export type ListingSource = "full" | "channel";

export type SyncState = { v: 1; listingId: string | null; cols: Record<string, ColState>; at: string };

/** Mudam a cada leitura e não são informação do imóvel. */
export const SKIP_COLUMNS: ReadonlySet<string> = new Set(["airbnb_listing_last_synced_at"]);
/** Chave do "Manual da casa" (linha do Dossiê, não coluna do imóvel). */
export const HOUSE_MANUAL_KEY = "@manual_da_casa";
/** O valor do anúncio nunca é guardado nem mostrado. */
export const SECRET_COLUMNS: ReadonlySet<string> = new Set(["wifi_password"]);
/** Texto que pode trazer código ou trajeto de acesso: a diferença aparece, o conteúdo não é guardado nem mostrado. */
export const PRIVATE_TEXT_COLUMNS: ReadonlySet<string> = new Set(["checkin_instructions", "checkout_instructions", "address_note", HOUSE_MANUAL_KEY]);
/** Campos que só fazem sentido juntos: se um fica com o Dossiê, o par inteiro fica. */
const GROUPS: readonly (readonly string[])[] = [
  ["lat", "lng"],
  ["gallery_images", "hero_image_url"],
];

const TIME = /^(\d{1,2}):(\d{2})(?::\d{2}(?:\.\d+)?)?$/;

function sortKeys(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(sortKeys);
  if (v && typeof v === "object") {
    const o = v as Record<string, unknown>;
    return Object.fromEntries(Object.keys(o).sort().map((k) => [k, sortKeys(o[k])]));
  }
  return v;
}

/** Forma única de um valor para comparar anúncio e Dossiê ("15:00" = "15:00:00", ordem de chaves, espaços). */
export function canon(v: unknown): string {
  if (v == null) return "";
  if (typeof v === "string") {
    const s = v.replace(/\r\n/g, "\n").trim();
    const t = TIME.exec(s);
    return t ? `${String(t[1]).padStart(2, "0")}:${t[2]}` : s;
  }
  if (typeof v === "number") return Number.isFinite(v) ? String(Number(v.toFixed(7))) : "";
  if (typeof v === "boolean") return v ? "true" : "false";
  if (Array.isArray(v)) return v.length ? JSON.stringify(sortKeys(v)) : "";
  return JSON.stringify(sortKeys(v));
}

export const isEmptyValue = (v: unknown): boolean => canon(v) === "";

/** Impressão curta de um valor (FNV-1a + tamanho): serve só para saber se mudou. */
export function fingerprint(v: unknown): string {
  const s = canon(v);
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return `${s.length.toString(36)}.${(h >>> 0).toString(36)}`;
}

function preview(col: string, v: unknown): string | undefined {
  if (SECRET_COLUMNS.has(col) || PRIVATE_TEXT_COLUMNS.has(col)) return undefined;
  if (typeof v === "string" || typeof v === "number" || typeof v === "boolean") return canon(v).slice(0, 240);
  if (Array.isArray(v)) return `${v.length} ${v.length === 1 ? "item" : "itens"}`;
  return undefined;
}

export type MergeInput = {
  /** Valor do anúncio nesta leitura, por campo (tudo o que a leitura informou, igual ou não ao Dossiê). */
  view: Record<string, unknown>;
  /** O que a sincronização gravaria (subconjunto de `view`). */
  patch: Record<string, unknown>;
  /** Dossiê agora, para cada campo de `view`. */
  current: Record<string, unknown>;
  state: SyncState | null;
  now: string;
  /** De onde veio `view`: leitura completa (padrão) ou só a cópia do canal. */
  source?: ListingSource;
  /**
   * Reflexo de um envio nosso ao Airbnb (aceito ou recusado): SÓ nos campos enviados o anúncio é a referência; os
   * demais seguem a regra normal. Nunca desfaz uma diferença já registrada e mantida.
   */
  sovereign?: readonly string[];
  /** Campos em que a pessoa escolheu "usar o do Airbnb". */
  accept?: readonly string[];
  /**
   * Campo ainda sem impressão guardada (primeira leitura com a regra) e o imóvel foi editado depois da última
   * sincronização. Não há prova de qual lado mudou: o Dossiê fica, marcado para conferir (`amb`), e nada é enviado.
   */
  bootstrapHold?: boolean;
  /** A impressão guardada não pôde ser lida: na dúvida, o Dossiê não é sobrescrito. */
  stateUnreadable?: boolean;
};

export type MergeResult = {
  /** O que gravar no imóvel (o que ficou com o Dossiê saiu). */
  patch: Record<string, unknown>;
  cols: Record<string, ColState>;
  /** Campos que ficaram com o valor do Dossiê (diferentes do anúncio). */
  held: string[];
  /** Campos em que o valor do anúncio entrou. */
  applied: string[];
};

type Verdict = "agree" | "apply" | "hold" | "hold_amb" | "keep";

export function resolveLatestWins(input: MergeInput): MergeResult {
  const cols: Record<string, ColState> = { ...(input.state?.cols ?? {}) };
  const patch: Record<string, unknown> = { ...input.patch };
  const accept = new Set(input.accept ?? []);
  const sovereign = new Set(input.sovereign ?? []);
  const verdicts = new Map<string, Verdict>();
  const key = input.source === "channel" ? "lc" : "l";
  /** Impressões do anúncio depois desta leitura: a da outra fonte é preservada. */
  const seen = (col: string, L: unknown): Pick<ColState, "l" | "lc"> => {
    const before = cols[col];
    return {
      ...(before?.l !== undefined ? { l: before.l } : {}),
      ...(before?.lc !== undefined ? { lc: before.lc } : {}),
      [key]: fingerprint(L),
    };
  };

  for (const col of Object.keys(input.view)) {
    if (SKIP_COLUMNS.has(col)) continue;
    const L = input.view[col];
    const D = input.current[col];
    const inPatch = col in input.patch;
    if (canon(L) === canon(D)) {
      verdicts.set(col, "agree");
      continue;
    }
    // A leitura informa o valor, mas a sincronização não o gravaria (só preenche o vazio): não é disputa.
    if (!inPatch) continue;
    if (isEmptyValue(D) || accept.has(col)) {
      verdicts.set(col, "apply");
      continue;
    }
    const st = cols[col];
    if (input.stateUnreadable) {
      verdicts.set(col, "keep");
      continue;
    }
    if (!st) {
      verdicts.set(col, sovereign.has(col) || !input.bootstrapHold ? "apply" : "hold_amb");
      continue;
    }
    // Primeira vez que ESTA fonte vê o campo: não há com o que comparar, então não conta como mudança do anúncio.
    const listingChanged = st[key] !== undefined && fingerprint(L) !== st[key];
    const dossierChanged = fingerprint(D) !== st.d;
    if (st.held) {
      if (listingChanged && !dossierChanged && !sovereign.has(col)) verdicts.set(col, "apply");
      else verdicts.set(col, listingChanged && dossierChanged ? "hold_amb" : "hold");
      continue;
    }
    if (sovereign.has(col)) verdicts.set(col, "apply");
    else if (!listingChanged && !dossierChanged) verdicts.set(col, "keep"); // mesma informação em formatos diferentes
    else if (listingChanged && !dossierChanged) verdicts.set(col, "apply");
    else verdicts.set(col, listingChanged ? "hold_amb" : "hold");
  }

  for (const group of GROUPS) {
    const kept = group.find((c) => verdicts.get(c) === "hold" || verdicts.get(c) === "hold_amb");
    if (!kept) continue;
    for (const c of group) if (verdicts.get(c) === "apply") verdicts.set(c, verdicts.get(kept)!);
  }

  const held: string[] = [];
  const applied: string[] = [];
  for (const [col, verdict] of verdicts) {
    const L = input.view[col];
    const D = input.current[col];
    if (verdict === "agree") {
      cols[col] = { ...seen(col, L), d: fingerprint(D) };
    } else if (verdict === "apply") {
      patch[col] = L;
      cols[col] = { ...seen(col, L), d: fingerprint(L) };
      applied.push(col);
    } else if (verdict === "keep") {
      delete patch[col];
      const before = cols[col];
      if (before && !input.stateUnreadable) cols[col] = { ...before, ...seen(col, L) };
    } else {
      delete patch[col];
      const before = cols[col];
      const sameDossier = before?.held && fingerprint(D) === before.d;
      const lv = preview(col, L);
      cols[col] = {
        ...seen(col, L),
        d: fingerprint(D),
        held: {
          since: before?.held?.since ?? input.now,
          ...(verdict === "hold_amb" || (sameDossier && before?.held?.amb) ? { amb: true as const } : {}),
          // valor novo no Dossiê ⇒ vale tentar o envio de novo
          ...(sameDossier && before?.held?.refused ? { refused: true as const } : {}),
          ...(lv !== undefined ? { lv } : {}),
        },
      };
      held.push(col);
    }
  }
  return { patch, cols, held, applied };
}

/** Diferenças em aberto de um imóvel. */
export function heldColumns(state: SyncState | null | undefined): Array<{ column: string } & HeldInfo> {
  return Object.entries(state?.cols ?? {})
    .filter(([, c]) => c.held)
    .map(([column, c]) => ({ column, ...(c.held as HeldInfo) }));
}
