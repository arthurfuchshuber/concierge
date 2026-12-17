import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  CoverRenewal,
  MAX_ATTEMPTS,
  RESET_COOLDOWN_MS,
  newRenewalState,
  MIN_RETRY_GAP_MS,
  nextRenewalDelayMs,
  usableCover,
  type CoverImage,
  type CoverRow,
} from "../cover-renewal";

const T0 = Date.UTC(2026, 11, 17, 12, 0, 0);
const MIN = 60_000;
const signed = (
  expAtMs: number,
  url = "https://x.supabase.co/storage/v1/object/sign/property-images/o/a.jpg?token=T",
): CoverImage => ({
  url,
  kind: "signed",
  expiresAt: new Date(expAtMs).toISOString(),
});
const EXT: CoverImage = { url: "https://a0.muscache.com/g.jpg", kind: "external", expiresAt: null };
const row = (id: string, cover: CoverImage | null): CoverRow => ({ propertyId: id, cover });

describe("nextRenewalDelayMs / usableCover (função pura)", () => {
  it("R1 antes da margem: atraso = vencimento − 60 s − agora", () => {
    const rows = [row("p", signed(T0 + 15 * MIN))];
    expect(nextRenewalDelayMs(rows, T0 + 13 * MIN)).toBe(MIN);
    expect(nextRenewalDelayMs(rows, T0 + 13 * MIN + 59_000)).toBe(1_000);
  });
  it("R2/R3 na margem, vencida e passada: atraso 0", () => {
    const rows = [row("p", signed(T0 + 15 * MIN))];
    expect(nextRenewalDelayMs(rows, T0 + 14 * MIN)).toBe(0);
    expect(nextRenewalDelayMs(rows, T0 + 14 * MIN + 1_000)).toBe(0);
    expect(nextRenewalDelayMs(rows, T0 + 16 * MIN)).toBe(0);
  });
  it("R11 só externas ou sem capa: não agenda (false), sem TTL inventado", () => {
    expect(nextRenewalDelayMs([row("a", EXT), row("b", null)], T0)).toBe(false);
    expect(nextRenewalDelayMs([], T0)).toBe(false);
  });
  it("R12 assinada com expiresAt ausente ou ilegível = vencida (0)", () => {
    expect(nextRenewalDelayMs([row("p", { ...signed(T0), expiresAt: null })], T0)).toBe(0);
    expect(nextRenewalDelayMs([row("p", { ...signed(T0), expiresAt: "ontem" })], T0)).toBe(0);
    expect(usableCover({ ...signed(T0 + MIN), expiresAt: null }, T0)).toBeNull();
    expect(usableCover({ ...signed(T0 + MIN), expiresAt: "ontem" }, T0)).toBeNull();
  });
  it("R13 menor vencimento manda", () => {
    const rows = [row("a", signed(T0 + 30 * MIN)), row("b", signed(T0 + 10 * MIN)), row("c", EXT)];
    expect(nextRenewalDelayMs(rows, T0)).toBe(9 * MIN);
  });
  it("R3/R4 usableCover: válida até o vencimento; vencida vira null; externas sempre passam", () => {
    const c = signed(T0 + 15 * MIN);
    expect(usableCover(c, T0 + 14 * MIN + 59_000)).toBe(c);
    expect(usableCover(c, T0 + 15 * MIN)).toBeNull();
    expect(usableCover(c, T0 + 16 * MIN)).toBeNull();
    expect(usableCover(EXT, T0 + 99 * MIN)).toBe(EXT);
    expect(usableCover(null, T0)).toBeNull();
  });
});

describe("CoverRenewal (agendador e tentativas, relógio simulado)", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(T0);
  });
  afterEach(() => vi.useRealTimers());

  function make(fetchImpl: () => Promise<CoverRow[]>, state = newRenewalState()) {
    const calls: number[] = [];
    const seen: CoverRow[][] = [];
    const c = new CoverRenewal({
      state,
      now: () => Date.now(),
      setTimer: (f, ms) => setTimeout(f, ms),
      clearTimer: (h) => clearTimeout(h as ReturnType<typeof setTimeout>),
      fetch: async () => {
        calls.push(Date.now() - T0);
        return fetchImpl();
      },
      onRows: (r) => seen.push(r),
    });
    return { c, calls, seen };
  }
  const issue = (ttlMs = 15 * MIN) => [row("p", signed(Date.now() + ttlMs))];

  it("R2 renovação EFETIVA: o servidor é chamado de novo em 14:00 (900 s − 60 s), nunca antes", async () => {
    const { c, calls } = make(async () => issue());
    c.start();
    await vi.advanceTimersByTimeAsync(0);
    expect(calls).toEqual([0]);
    await vi.advanceTimersByTimeAsync(13 * MIN + 59_000);
    expect(calls).toEqual([0]); // 13:59 ainda sem renovação (R1)
    await vi.advanceTimersByTimeAsync(1_000);
    expect(calls).toEqual([0, 14 * MIN]); // 14:00 renova
    c.dispose();
  });

  it("R3 a capa antiga nunca é exibida depois de vencer, mesmo sem renovar", async () => {
    let fail = false;
    const { c } = make(async () => {
      if (fail) throw new Error("down");
      return issue();
    });
    c.start();
    await vi.advanceTimersByTimeAsync(0);
    expect(c.current()[0]!.cover).not.toBeNull();
    fail = true;
    await vi.advanceTimersByTimeAsync(16 * MIN);
    expect(c.current()[0]!.cover).toBeNull(); // R4: marcador de lugar
    c.dispose();
  });

  it("R5 falha: sem URL crua, vencida some, nova tentativa só depois de 30 s, teto de 5 no total e sem tempestade", async () => {
    let fail = false;
    const { c, calls, seen } = make(async () => {
      if (fail) throw new Error("down");
      return issue(2 * MIN);
    });
    c.start();
    await vi.advanceTimersByTimeAsync(0); // tentativa 1 (sucesso)
    fail = true;
    await vi.advanceTimersByTimeAsync(10 * MIN);
    // renovação em 1:00 falha; tentativas seguintes a cada 30 s; para no teto.
    expect(calls.length).toBe(1 + MAX_ATTEMPTS); // a inicial (sucesso) zera o contador; depois 5 tentativas no total
    const gaps = calls.slice(2).map((t, i) => t - calls[i + 1]!);
    for (const g of gaps) expect(g).toBeGreaterThanOrEqual(MIN_RETRY_GAP_MS);
    expect(seen[seen.length - 1]![0]!.cover).toBeNull();
    c.dispose();
  });

  it("R6/R17 disparos simultâneos (temporizador, retomada, montagem) = 1 consulta em voo", async () => {
    let resolve!: (r: CoverRow[]) => void;
    const { c, calls } = make(() => new Promise((r) => (resolve = r)));
    c.start();
    c.onResume();
    c.onResume();
    c.start();
    await vi.advanceTimersByTimeAsync(0);
    expect(calls.length).toBe(1);
    resolve(issue());
    await vi.advanceTimersByTimeAsync(0);
    c.dispose();
  });

  it("R7 aba suspensa: o temporizador não disparou; ao voltar a capa vencida não aparece e o servidor é consultado", async () => {
    const { c, calls } = make(async () => issue());
    c.start();
    await vi.advanceTimersByTimeAsync(0);
    // simula suspensão: relógio avança sem rodar temporizadores
    vi.useRealTimers();
    vi.useFakeTimers();
    vi.setSystemTime(T0 + 20 * MIN);
    expect(c.current()[0]!.cover).toBeNull(); // vencida: não exibida
    const before = calls.length;
    c.onResume();
    await vi.advanceTimersByTimeAsync(0);
    expect(calls.length).toBe(before + 1);
    expect(c.current()[0]!.cover).not.toBeNull();
    c.dispose();
  });

  it("R16 dispose cancela o temporizador: nenhum disparo depois", async () => {
    const { c, calls } = make(async () => issue());
    c.start();
    await vi.advanceTimersByTimeAsync(0);
    c.dispose();
    expect(vi.getTimerCount()).toBe(0); // temporizador cancelado de fato
    await vi.advanceTimersByTimeAsync(60 * MIN);
    expect(calls.length).toBe(1);
  });

  it("R19 resposta atrasada de consulta antiga (já descartada) não é aceita", async () => {
    let resolve!: (r: CoverRow[]) => void;
    const { c, seen } = make(() => new Promise((r) => (resolve = r)));
    c.start();
    await vi.advanceTimersByTimeAsync(0);
    c.dispose(); // troca de identidade
    resolve(issue());
    await vi.advanceTimersByTimeAsync(0);
    expect(seen.length).toBe(0);
    expect(c.current()).toEqual([]);
  });

  it("R18/R21 depois do teto: 10 eventos de retomada e remontagens = no máximo 1 reinício e 5 novas tentativas, 30 s entre elas", async () => {
    const { c, calls } = make(async () => {
      throw new Error("down");
    });
    c.start();
    await vi.advanceTimersByTimeAsync(10 * MIN);
    expect(calls.length).toBe(MAX_ATTEMPTS); // teto
    const atCap = calls.length;
    for (let i = 0; i < 10; i++) {
      c.onResume();
      c.start();
    }
    await vi.advanceTimersByTimeAsync(10 * MIN);
    expect(calls.length - atCap).toBeLessThanOrEqual(MAX_ATTEMPTS);
    expect(calls.length - atCap).toBeGreaterThan(0);
    for (let i = atCap + 1; i < calls.length; i++)
      expect(calls[i]! - calls[i - 1]!).toBeGreaterThanOrEqual(MIN_RETRY_GAP_MS);
    c.dispose();
  });

  it("R21b retomadas contínuas durante 20 min de falha: no máximo 5 tentativas por 5 min (1 reinício por ciclo)", async () => {
    const { c, calls } = make(async () => {
      throw new Error("down");
    });
    c.start();
    await vi.advanceTimersByTimeAsync(0);
    for (let t = 0; t < 20 * MIN; t += 10_000) {
      c.onResume();
      await vi.advanceTimersByTimeAsync(10_000);
    }
    // 5 do ciclo inicial + 5 por reinício, com pelo menos RESET_COOLDOWN_MS entre reinícios
    const expectedMax = MAX_ATTEMPTS * (1 + Math.ceil((20 * MIN) / RESET_COOLDOWN_MS));
    expect(calls.length).toBeLessThanOrEqual(expectedMax);
    expect(calls.length).toBeGreaterThan(MAX_ATTEMPTS);
    for (let i = 1; i < calls.length; i++)
      expect(calls[i]! - calls[i - 1]!).toBeGreaterThanOrEqual(MIN_RETRY_GAP_MS);
    c.dispose();
  });

  it("remontar com o MESMO estado (registro fora do componente) não zera o contador", async () => {
    const state = newRenewalState();
    const fail = async () => {
      throw new Error("down");
    };
    const a = make(fail, state);
    a.c.start();
    await vi.advanceTimersByTimeAsync(10 * MIN);
    a.c.dispose();
    expect(a.calls.length).toBe(MAX_ATTEMPTS);
    // 10 desmontagens e montagens seguidas: no máximo 1 reinício
    let extra = 0;
    for (let i = 0; i < 10; i++) {
      const b = make(fail, state);
      b.c.start();
      await vi.advanceTimersByTimeAsync(2 * MIN);
      extra += b.calls.length;
      b.c.dispose();
    }
    // 20 min de remontagens: no máximo 1 reinício por RESET_COOLDOWN_MS (5 tentativas cada), nunca ilimitado
    expect(extra).toBeLessThanOrEqual(MAX_ATTEMPTS * Math.ceil((20 * MIN) / RESET_COOLDOWN_MS));
    expect(extra).toBeGreaterThan(0);
  });

  it("sucesso encerra o ciclo: um novo teto logo depois pode ser reiniciado sem esperar o cooldown", async () => {
    const state = newRenewalState();
    let fail = true;
    const { c, calls } = make(async () => {
      if (fail) throw new Error("down");
      return issue(2 * MIN);
    }, state);
    c.start();
    await vi.advanceTimersByTimeAsync(10 * MIN);
    expect(calls.length).toBe(MAX_ATTEMPTS); // teto
    fail = false;
    c.onResume(); // reinício 1 + sucesso (zera resetAt)
    await vi.advanceTimersByTimeAsync(0);
    expect(calls.length).toBe(MAX_ATTEMPTS + 1);
    expect(state.resetAt).toBeNull();
    fail = true;
    await vi.advanceTimersByTimeAsync(3 * MIN); // renova (falha) até o teto de novo, tudo dentro de 5 min do reinício
    expect(state.attempts).toBeGreaterThanOrEqual(MAX_ATTEMPTS);
    await vi.advanceTimersByTimeAsync(MIN_RETRY_GAP_MS + 1_000); // respeita os 30 s desde a última tentativa
    const atCap = calls.length;
    c.onResume(); // novo ciclo: permitido sem esperar o cooldown
    await vi.advanceTimersByTimeAsync(0);
    expect(calls.length).toBe(atCap + 1);
    c.dispose();
  });

  it("retomada logo após falha respeita os 30 s desde a última tentativa", async () => {
    let fail = true;
    const { c, calls } = make(async () => {
      if (fail) throw new Error("down");
      return issue();
    });
    c.start();
    await vi.advanceTimersByTimeAsync(0);
    expect(calls.length).toBe(1);
    c.onResume();
    await vi.advanceTimersByTimeAsync(5_000);
    expect(calls.length).toBe(1); // ainda dentro dos 30 s
    fail = false;
    await vi.advanceTimersByTimeAsync(MIN_RETRY_GAP_MS);
    expect(calls.length).toBe(2);
    c.dispose();
  });

  it("R13 renovação pelo menor vencimento e relê o lote todo", async () => {
    let n = 0;
    const { c, calls } = make(async () => {
      n++;
      return [row("a", signed(Date.now() + 30 * MIN)), row("b", signed(Date.now() + 10 * MIN))];
    });
    c.start();
    await vi.advanceTimersByTimeAsync(9 * MIN);
    expect(calls).toEqual([0, 9 * MIN]);
    expect(n).toBe(2);
    c.dispose();
  });
});
