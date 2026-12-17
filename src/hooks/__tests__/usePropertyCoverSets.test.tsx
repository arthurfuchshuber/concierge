import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** H5.2 Onda 1, PR 1F-a: usePropertyCoverSets (principal + fotos de reserva), mesma consulta e isolamento. */
const serverCalls: string[][] = [];
let responder: (ids: string[]) => Promise<unknown[]>;
vi.mock("@/lib/property-covers.functions", () => ({ getPropertyCovers: Symbol("fn") }));
vi.mock("@tanstack/react-start", () => ({
  useServerFn:
    () =>
    async ({ data }: { data: { propertyIds: string[] } }) => {
      serverCalls.push(data.propertyIds);
      return responder(data.propertyIds);
    },
}));
let uid: string | null = "u1";
vi.mock("@/lib/auth-user-sync", () => ({ currentAuthUserIdSync: () => uid }));
let acct: string | null = null;
vi.mock("@/lib/active-account-sync", () => ({ activeAccountIdSync: () => acct }));

import {
  resetCoverRenewalStates,
  usePropertyCoverSets,
  usePropertyCovers,
} from "../usePropertyCovers";

const T0 = Date.UTC(2026, 11, 17, 12, 0, 0);
const img = (name: string, minutes: number | null) => ({
  url: `https://x.supabase.co/storage/v1/object/sign/property-images/o/${name}.jpg?token=T`,
  kind: "signed" as const,
  expiresAt: minutes === null ? null : new Date(Date.now() + minutes * 60_000).toISOString(),
});
const row = (id: string, alts: Array<ReturnType<typeof img>> = [], main = img(id, 15)) => ({
  propertyId: id,
  cover: main,
  alternatives: alts,
});
const flush = () => act(async () => { await Promise.resolve(); });
function setup() {
  const qc = new QueryClient();
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={qc}>{children}</QueryClientProvider>
  );
  return { qc, wrapper };
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
  vi.setSystemTime(T0);
  serverCalls.length = 0;
  resetCoverRenewalStates();
  uid = "u1";
  acct = null;
  responder = async (ids) => ids.map((id) => row(id, [img(`${id}-b`, 15), img(`${id}-c`, 15)]));
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("usePropertyCoverSets", () => {
  it("O-HK-1 devolve principal + alternativas, nessa ordem", async () => {
    const { wrapper } = setup();
    const { result } = renderHook(() => usePropertyCoverSets(["a"]), { wrapper });
    await vi.advanceTimersByTimeAsync(0);
    await flush();
    expect(result.current.get("a")!.map((c) => c.url.split("/").pop()!.split("?")[0])).toEqual([
      "a.jpg",
      "a-b.jpg",
      "a-c.jpg",
    ]);
  });

  it("O-HK-1b uma alternativa vencida (ou sem prazo legível) some; a principal e as outras ficam", async () => {
    responder = async () => [row("a", [img("old", -1), img("ok", 15), img("sem-prazo", null)])];
    const { wrapper } = setup();
    const { result } = renderHook(() => usePropertyCoverSets(["a"]), { wrapper });
    await vi.advanceTimersByTimeAsync(0);
    await flush();
    const names = result.current.get("a")!.map((c) => c.url.split("/").pop()!.split("?")[0]);
    expect(names).toEqual(["a.jpg", "ok.jpg"]);
  });

  it("principal ausente e alternativa válida: a alternativa é a primeira do conjunto", async () => {
    responder = async () => [{ propertyId: "a", cover: null, alternatives: [img("b", 15)] }];
    const { wrapper } = setup();
    const { result } = renderHook(() => usePropertyCoverSets(["a"]), { wrapper });
    await vi.advanceTimersByTimeAsync(0);
    await flush();
    expect(result.current.get("a")).toHaveLength(1);
  });

  it("O-HK-10 usePropertyCovers continua devolvendo só a principal (ignora alternativas) e o formato antigo (sem alternatives) funciona", async () => {
    responder = async (ids) => [
      row(ids[0]!, [img("alt", 15)]),
      { propertyId: "legado", cover: img("legado", 15) },
    ];
    const { wrapper } = setup();
    const one = renderHook(() => usePropertyCovers(["a", "legado"]), { wrapper });
    const sets = renderHook(() => usePropertyCoverSets(["a", "legado"]), { wrapper });
    await vi.advanceTimersByTimeAsync(0);
    await flush();
    expect(one.result.current.get("a")?.url).toContain("/a.jpg");
    expect(sets.result.current.get("legado")).toHaveLength(1);
    expect(serverCalls).toHaveLength(1); // MESMA consulta compartilhada
  });

  it("O-HK-2 renovação pelo menor vencimento de TODAS: alternativa que vence antes agenda nova consulta", async () => {
    responder = async () => [row("a", [img("curta", 5)], img("a", 15))];
    const { wrapper } = setup();
    renderHook(() => usePropertyCoverSets(["a"]), { wrapper });
    await vi.advanceTimersByTimeAsync(0);
    expect(serverCalls).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(4 * 60_000 + 5_000); // 5 min − margem de 60 s
    expect(serverCalls.length).toBeGreaterThanOrEqual(2);
  });

  it("O-HK-3/4 troca de usuário e de conta: o conjunto da identidade anterior não aparece nem por uma renderização", async () => {
    const { wrapper } = setup();
    const seen: string[] = [];
    const { rerender } = renderHook(
      () => {
        const m = usePropertyCoverSets(["a"]);
        seen.push(`${uid}|${acct}|${m.get("a")?.length ?? 0}`);
        return m;
      },
      { wrapper },
    );
    await vi.advanceTimersByTimeAsync(0);
    await flush();
    uid = "u2";
    rerender();
    expect(seen[seen.length - 1]).toBe("u2|null|0");
    await vi.advanceTimersByTimeAsync(0);
    await flush();
    acct = "conta-x";
    rerender();
    expect(seen[seen.length - 1]).toBe("u2|conta-x|0");
  });

  it("O-HK-8 troca de ids: o conjunto de ids antigos não é reaplicado ao novo", async () => {
    const { wrapper } = setup();
    let ids = ["a"];
    const { result, rerender } = renderHook(() => usePropertyCoverSets(ids), { wrapper });
    await vi.advanceTimersByTimeAsync(0);
    await flush();
    expect(result.current.get("a")).toHaveLength(3);
    ids = ["b"];
    rerender();
    expect(result.current.get("a")).toBeUndefined();
    expect(result.current.size).toBe(0);
  });

  it("O-HK-9 falha global: mapa vazio, sem lançar", async () => {
    responder = async () => {
      throw new Error("down");
    };
    const { wrapper } = setup();
    const { result } = renderHook(() => usePropertyCoverSets(["a"]), { wrapper });
    await vi.advanceTimersByTimeAsync(0);
    await flush();
    expect(result.current.size).toBe(0);
  });

  it("sem ids não consulta", async () => {
    const { wrapper } = setup();
    renderHook(() => usePropertyCoverSets([]), { wrapper });
    await vi.advanceTimersByTimeAsync(0);
    expect(serverCalls).toHaveLength(0);
  });
});
