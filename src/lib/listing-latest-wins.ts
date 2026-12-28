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
 * SEM PROVA, FICA O DOSSIÊ: campo diferente sem leitura anterior com que comparar (primeira leitura, troca do anúncio
 * ligado ao imóvel, impressão ilegível ou de outra versão/chave) fica com o Dossiê, "para conferir". Só entra o valor
 * do anúncio quando o imóvel comprovadamente não foi editado depois da última sincronização (`bootstrapHold: false`).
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

/** Versão do formato das impressões; linha de outra versão é descartada e refeita ("para conferir"). */
export const STATE_VERSION = 2;

export type SyncState = {
  v: typeof STATE_VERSION;
  listingId: string | null;
  /** Identifica (sem revelar) a chave das impressões secretas: chave trocada ⇒ elas não são comparáveis. */
  k?: string;
  cols: Record<string, ColState>;
  at: string;
};

/** Impressão de um valor: só serve para saber se mudou. A do servidor é criptográfica (`listing-latest-wins.server.ts`). */
export type Fingerprinter = (column: string, value: unknown) => string;

/** Mudam a cada leitura e não são informação do imóvel. */
export const SKIP_COLUMNS: ReadonlySet<string> = new Set(["airbnb_listing_last_synced_at"]);
/** Chave do "Manual da casa" (linha do Dossiê, não coluna do imóvel). */
export const HOUSE_MANUAL_KEY = "@manual_da_casa";
/** O valor do anúncio nunca é guardado nem mostrado. */
export const SECRET_COLUMNS: ReadonlySet<string> = new Set(["wifi_password"]);
/** Texto que pode trazer código ou trajeto de acesso: a diferença aparece, o conteúdo não é guardado nem mostrado. */
export const PRIVATE_TEXT_COLUMNS: ReadonlySet<string> = new Set(["checkin_instructions", "checkout_instructions", "address_note", HOUSE_MANUAL_KEY]);
/** Impressão com chave do servidor: sem a chave, ninguém testa candidatas a partir do que está guardado. */
export const isKeyedColumn = (col: string): boolean => SECRET_COLUMNS.has(col) || PRIVATE_TEXT_COLUMNS.has(col);
/** Dados do próprio Airbnb sobre o anúncio ligado: sem leitura anterior, não há versão do Dossiê a preservar. */
const PLATFORM_COLUMNS: ReadonlySet<string> = new Set(["airbnb_rating", "airbnb_listing_url"]);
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

/** O Airbnb devolve estes campos em ordem diferente a cada leitura: a ordem não é informação. */
const ANY_ORDER_COLUMNS: ReadonlySet<string> = new Set(["airbnb_description_full", "airbnb_amenities", "airbnb_rooms_beds"]);

/** `canon` do campo: nos de ordem livre (parágrafos da descrição, comodidades, cômodos), sem levar a ordem em conta. */
export function canonOf(col: string, v: unknown): string {
  if (!ANY_ORDER_COLUMNS.has(col)) return canon(v);
  if (typeof v === "string") return canon(v).split(/\n\s*\n/).map((x) => x.trim()).filter(Boolean).sort().join("\n\n");
  if (Array.isArray(v)) return v.length ? JSON.stringify(v.map((x) => JSON.stringify(sortKeys(x))).sort()) : "";
  return canon(v);
}

/** Marca das impressões feitas sem levar a ordem em conta; as gravadas antes disso (28/12/2026) não a têm. */
const ANY_ORDER_MARK = "o.";
/** Põe a marca de formato nas impressões dos campos de ordem livre. */
export const markFormat =
  (fingerprint: Fingerprinter): Fingerprinter =>
  (col, v) =>
    ANY_ORDER_COLUMNS.has(col) ? ANY_ORDER_MARK + fingerprint(col, v) : fingerprint(col, v);

/**
 * Impressão de campo de ordem livre no formato antigo não serve para comparar: a do anúncio conta como inexistente e a
 * do Dossiê como desconhecida (`d` vazio, que nenhum valor produz). Sem isso, a troca de formato pareceria "o anúncio
 * mudou" e apagaria uma edição da equipe. Os demais campos seguem comparáveis.
 */
function comparable(cols: Record<string, ColState>): Record<string, ColState> {
  const current = (fp: string | undefined): fp is string => fp !== undefined && fp.startsWith(ANY_ORDER_MARK);
  return Object.fromEntries(
    Object.entries(cols).map(([col, { l, lc, d, ...rest }]) => {
      if (!ANY_ORDER_COLUMNS.has(col)) return [col, cols[col]!];
      return [col, { ...rest, ...(current(l) ? { l } : {}), ...(current(lc) ? { lc } : {}), d: current(d) ? d : "" }];
    }),
  );
}

export const isEmptyValue = (v: unknown): boolean => canon(v) === "";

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
  /** Com a marca de formato (`markFormat`). */
  fingerprint: Fingerprinter;
  /** De onde veio `view`: leitura completa (padrão) ou só a cópia do canal. */
  source?: ListingSource;
  /**
   * Reflexo de um envio nosso ao Airbnb (aceito ou recusado): SÓ nos campos enviados o anúncio é a referência; os
   * demais seguem a regra normal. Nunca desfaz uma diferença já registrada e mantida.
   */
  sovereign?: readonly string[];
  /**
   * O mesmo campo como a OUTRA parte da mesma leitura o descreve (página pública x API do anfitrião). Dossiê igual a
   * ele foi preenchido pelo próprio anúncio, não pela equipe: não é disputa, o valor principal entra.
   */
  alternatives?: Record<string, unknown>;
  /** Campos em que a pessoa escolheu "usar o do Airbnb". */
  accept?: readonly string[];
  /**
   * O que fazer com campo diferente e ainda sem leitura anterior. `true`: não há prova de qual lado é o mais recente, o
   * Dossiê fica, marcado para conferir (`amb`), e nada é enviado. `false`: imóvel comprovadamente sem edição depois da
   * última sincronização (ou recém-criado a partir do anúncio), então o anúncio entra.
   */
  bootstrapHold: boolean;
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
  const { fingerprint } = input;
  const cols: Record<string, ColState> = comparable(input.state?.cols ?? {});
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
      [key]: fingerprint(col, L),
    };
  };

  for (const col of Object.keys(input.view)) {
    if (SKIP_COLUMNS.has(col)) continue;
    const L = input.view[col];
    const D = input.current[col];
    const inPatch = col in input.patch;
    if (canonOf(col, L) === canonOf(col, D)) {
      verdicts.set(col, "agree");
      continue;
    }
    // A leitura informa o valor, mas a sincronização não o gravaria (só preenche o vazio): não é disputa.
    if (!inPatch) continue;
    const alternative = input.alternatives?.[col];
    if (isEmptyValue(D) || accept.has(col) || (!isEmptyValue(alternative) && canonOf(col, alternative) === canonOf(col, D))) {
      verdicts.set(col, "apply");
      continue;
    }
    const st = cols[col];
    if (input.stateUnreadable) {
      verdicts.set(col, "keep");
      continue;
    }
    if (!st) {
      verdicts.set(col, sovereign.has(col) || PLATFORM_COLUMNS.has(col) || !input.bootstrapHold ? "apply" : "hold_amb");
      continue;
    }
    if (st.d === "" && !sovereign.has(col)) {
      verdicts.set(col, "hold_amb"); // não se sabe o que havia no Dossiê na última leitura
      continue;
    }
    // Primeira vez que ESTA fonte vê o campo: não há com o que comparar, então não conta como mudança do anúncio.
    const listingChanged = st[key] !== undefined && fingerprint(col, L) !== st[key];
    const dossierChanged = fingerprint(col, D) !== st.d;
    if (st.held) {
      if (listingChanged && !dossierChanged && !sovereign.has(col)) verdicts.set(col, "apply");
      else verdicts.set(col, listingChanged && dossierChanged ? "hold_amb" : "hold");
      continue;
    }
    if (sovereign.has(col)) verdicts.set(col, "apply");
    // A leitura completa vê o campo pela primeira vez e difere do Dossiê: a cópia do canal não prova qual é o mais recente.
    else if (key === "l" && st.l === undefined) verdicts.set(col, "hold_amb");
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
      if (ANY_ORDER_COLUMNS.has(col) && !isEmptyValue(D)) delete patch[col]; // mesma informação: não regrava só para trocar a ordem
      cols[col] = { ...seen(col, L), d: fingerprint(col, D) };
    } else if (verdict === "apply") {
      patch[col] = L;
      cols[col] = { ...seen(col, L), d: fingerprint(col, L) };
      applied.push(col);
    } else if (verdict === "keep") {
      delete patch[col];
      const before = cols[col];
      if (before && !input.stateUnreadable) cols[col] = { ...before, ...seen(col, L) };
    } else {
      delete patch[col];
      const before = cols[col];
      const sameDossier = before?.held && fingerprint(col, D) === before.d;
      const lv = preview(col, L);
      cols[col] = {
        ...seen(col, L),
        d: fingerprint(col, D),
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
