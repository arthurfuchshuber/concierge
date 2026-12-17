/**
 * H5.2 Onda 1 — PR 1C: ciclo de vida das capas assinadas no navegador (só em memória, nunca persistidas).
 *
 * - `nextRenewalDelayMs`: função pura; calcula o atraso até (vencimento − 60 s); não agenda nada.
 * - `usableCover`: guarda de exibição; capa vencida (ou sem prazo confiável) nunca é exibida como válida.
 * - `CoverRenewal`: agendador explícito (um `setTimeout` por consulta) com máquina de tentativas.
 *   Não usa `refetchInterval` nem `refetchOnWindowFocus`: o agendador é o único dono das tentativas.
 */

export type CoverImage = {
  url: string;
  expiresAt: string | null;
  kind: "signed" | "external" | "app_route";
};
export type CoverRow = {
  propertyId: string;
  cover: CoverImage | null;
  /** Fotos de reserva (galeria), na ordem do banco. Ausente = nenhuma (formato antigo). */
  alternatives?: CoverImage[];
};

/** Folga antes do vencimento (mesma do resolvedor). */
export const RENEWAL_MARGIN_MS = 60_000;
/** Intervalo mínimo entre tentativas depois de uma falha. */
export const MIN_RETRY_GAP_MS = 30_000;
/** Tentativas por ciclo, contando a inicial. */
export const MAX_ATTEMPTS = 5;

/** Vencimento (ms) de uma capa assinada; `NaN` quando ausente ou ilegível (= vencida). Externas e rotas: sem prazo. */
function expiryOf(cover: CoverImage | null): number | null {
  if (!cover || cover.kind !== "signed") return null;
  if (typeof cover.expiresAt !== "string") return Number.NaN;
  return Date.parse(cover.expiresAt);
}

/**
 * Atraso (ms) até a próxima renovação, pelo MENOR vencimento entre as capas assinadas.
 * `false` quando não há capa assinada (nunca inventa TTL); 0 quando já está na margem, vencida ou ilegível.
 */
export function nextRenewalDelayMs(rows: readonly CoverRow[], now: number): number | false {
  let min: number | null = null;
  for (const r of rows) {
    for (const c of [r.cover, ...(r.alternatives ?? [])]) {
      const e = expiryOf(c);
      if (e === null) continue;
      if (!Number.isFinite(e)) return 0;
      if (min === null || e < min) min = e;
    }
  }
  if (min === null) return false;
  const delay = min - now - RENEWAL_MARGIN_MS;
  return delay > 0 ? delay : 0;
}

/** Capa exibível agora: assinada só se ainda dentro da validade; vencida, ilegível ou ausente = null (marcador de lugar). */
export function usableCover(cover: CoverImage | null, now: number): CoverImage | null {
  if (!cover) return null;
  if (cover.kind !== "signed") return cover;
  const e = expiryOf(cover);
  if (e === null || !Number.isFinite(e) || e <= now) return null;
  return cover;
}

/** Conjunto exibível agora: a principal e as alternativas ainda válidas, nessa ordem (vencida ou ilegível some). */
export function usableCoverSet(row: CoverRow, now: number): CoverImage[] {
  const out: CoverImage[] = [];
  for (const c of [row.cover, ...(row.alternatives ?? [])]) {
    const u = usableCover(c, now);
    if (u) out.push(u);
  }
  return out;
}

/** Pausa mínima entre dois reinícios do contador depois do teto (evita tentativas ilimitadas por retomadas repetidas). */
export const RESET_COOLDOWN_MS = 5 * 60_000;

/** Estado das tentativas de UMA chave. Vive fora do componente: desmontar e montar de novo não o zera. */
export type RenewalState = {
  attempts: number;
  lastAttemptAt: number | null;
  failing: boolean;
  /** Instante do último reinício do contador (depois do teto); `null` = nenhum no ciclo atual. */
  resetAt: number | null;
};

export const newRenewalState = (): RenewalState => ({
  attempts: 0,
  lastAttemptAt: null,
  failing: false,
  resetAt: null,
});

export type RenewalDeps = {
  /** Estado de tentativas (registro por chave, fora do componente). */
  state?: RenewalState;
  now: () => number;
  setTimer: (fn: () => void, ms: number) => unknown;
  clearTimer: (handle: unknown) => void;
  /** Busca TODAS as capas (já validadas por `sanitizeCover` no servidor/cliente). Uma consulta em voo por chave. */
  fetch: () => Promise<CoverRow[]>;
  /** Chamado a cada resposta aceita (sucesso) ou quando as capas vencidas são descartadas (falha). */
  onRows: (rows: CoverRow[]) => void;
};

type Source = "timer" | "resume" | "mount";

export class CoverRenewal {
  private rows: CoverRow[] = [];
  private timer: unknown = null;
  private inFlight: Promise<void> | null = null;
  private readonly st: RenewalState;
  private disposed = false;

  constructor(private readonly deps: RenewalDeps) {
    this.st = deps.state ?? newRenewalState();
  }

  /** Linhas atuais com a guarda de exibição aplicada. */
  current(): CoverRow[] {
    const now = this.deps.now();
    return this.rows.map((r) => ({
      propertyId: r.propertyId,
      cover: usableCover(r.cover, now),
      alternatives: (r.alternatives ?? [])
        .map((c) => usableCover(c, now))
        .filter((c): c is CoverImage => c !== null),
    }));
  }

  /** Primeira montagem (ou remontagem): busca agora se não há dados; senão só (re)agenda. */
  start(initial?: CoverRow[]): void {
    if (initial) this.rows = initial;
    if (this.rows.length === 0) {
      // Sem dados: busca agora. Depois do teto a remontagem conta como retomada (no máximo 1 reinício por ciclo).
      void this.trigger(this.st.attempts >= MAX_ATTEMPTS ? "resume" : "mount");
    } else this.schedule();
  }

  /** `visibilitychange` visível ou `online`. */
  onResume(): void {
    void this.trigger("resume");
  }

  dispose(): void {
    this.disposed = true;
    this.cancelTimer();
  }

  private cancelTimer(): void {
    if (this.timer !== null) this.deps.clearTimer(this.timer);
    this.timer = null;
  }

  private schedule(delayOverride?: number): void {
    this.cancelTimer();
    if (this.disposed) return;
    const delay = delayOverride ?? nextRenewalDelayMs(this.rows, this.deps.now());
    if (delay === false) return;
    this.timer = this.deps.setTimer(() => {
      this.timer = null;
      void this.trigger("timer");
    }, delay);
  }

  private async trigger(source: Source): Promise<void> {
    if (this.disposed) return;
    if (this.inFlight) return this.inFlight; // temporizador, retomada e montagem simultâneos = 1 consulta
    const now = this.deps.now();
    if (this.st.attempts >= MAX_ATTEMPTS) {
      // Teto: só uma retomada reinicia o contador, e no máximo UMA vez por ciclo: eventos repetidos e remontagens
      // não reiniciam de novo; um novo reinício só depois de RESET_COOLDOWN_MS (ou de um sucesso).
      if (source === "timer") return;
      if (this.st.resetAt !== null && now - this.st.resetAt < RESET_COOLDOWN_MS) return;
      this.st.attempts = 0;
      this.st.resetAt = now;
    }
    if (
      this.st.failing &&
      this.st.lastAttemptAt !== null &&
      now - this.st.lastAttemptAt < MIN_RETRY_GAP_MS
    ) {
      this.schedule(MIN_RETRY_GAP_MS - (now - this.st.lastAttemptAt));
      return;
    }
    this.cancelTimer();
    this.st.attempts += 1;
    this.st.lastAttemptAt = now;
    this.inFlight = this.run();
    return this.inFlight;
  }

  private async run(): Promise<void> {
    try {
      const rows = await this.deps.fetch();
      if (this.disposed) return; // resposta atrasada de identidade antiga: descartada
      this.rows = rows;
      this.st.attempts = 0;
      this.st.failing = false;
      this.st.resetAt = null;
      this.deps.onRows(this.current());
    } catch {
      if (this.disposed) return;
      this.st.failing = true;
      // Falha nunca mantém capa vencida em exibição.
      this.deps.onRows(this.current());
    } finally {
      this.inFlight = null;
      if (!this.disposed) {
        if (this.st.failing) {
          if (this.st.attempts < MAX_ATTEMPTS) this.schedule(MIN_RETRY_GAP_MS);
        } else this.schedule();
      }
    }
  }
}
