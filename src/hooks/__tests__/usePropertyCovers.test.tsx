import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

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

import { resetCoverRenewalStates, usePropertyCovers } from "../usePropertyCovers";
import { PROPERTY_COVERS_KEY } from "@/lib/images/cover-persistence";

const T0 = Date.UTC(2026, 11, 17, 12, 0, 0);
const cover = (id: string) => ({
  propertyId: id,
  cover: {
    url: `https://x.supabase.co/storage/v1/object/sign/property-images/o/${id}.jpg?token=T`,
    kind: "signed" as const,
    expiresAt: new Date(Date.now() + 15 * 60_000).toISOString(),
  },
});

const flush = () =>
  act(async () => {
    await Promise.resolve();
  });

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
  responder = async (ids) => ids.map(cover);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("usePropertyCovers", () => {
  it("R6 dois componentes com os mesmos ids = 1 chamada ao servidor", async () => {
    const { wrapper } = setup();
    renderHook(() => usePropertyCovers(["b", "a"]), { wrapper });
    renderHook(() => usePropertyCovers(["a", "b"]), { wrapper });
    await vi.advanceTimersByTimeAsync(0);
    expect(serverCalls).toEqual([["a", "b"]]);
  });

  it("devolve a capa válida e, depois do vencimento sem renovar, só o marcador de lugar (null)", async () => {
    const { wrapper } = setup();
    const { result } = renderHook(() => usePropertyCovers(["a"]), { wrapper });
    await vi.advanceTimersByTimeAsync(0);
    await flush();
    expect(result.current.get("a")?.kind).toBe("signed");
    responder = async () => {
      throw new Error("down");
    };
    await vi.advanceTimersByTimeAsync(16 * 60_000);
    await flush();
    expect(result.current.get("a") ?? null).toBeNull();
  });

  it("R8 troca de usuário: a consulta da identidade anterior é cancelada e removida; a nova usa chave nova", async () => {
    const { qc, wrapper } = setup();
    const { rerender, unmount } = renderHook(() => usePropertyCovers(["a"]), { wrapper });
    await vi.advanceTimersByTimeAsync(0);
    const keys = () =>
      qc
        .getQueryCache()
        .findAll({ queryKey: [PROPERTY_COVERS_KEY] })
        .map((q) => q.queryKey.join("|"));
    expect(keys()).toEqual([`${PROPERTY_COVERS_KEY}|u1|own|a`]);
    uid = "u2";
    rerender();
    await vi.advanceTimersByTimeAsync(0);
    expect(keys()).toEqual([`${PROPERTY_COVERS_KEY}|u2|own|a`]); // a de u1 não existe mais
    unmount();
    expect(keys()).toEqual([]);
  });

  it("R16 desmontar cancela o agendador: nenhuma chamada depois", async () => {
    const { wrapper } = setup();
    const { unmount } = renderHook(() => usePropertyCovers(["a"]), { wrapper });
    await vi.advanceTimersByTimeAsync(0);
    unmount();
    await vi.advanceTimersByTimeAsync(60 * 60_000);
    expect(serverCalls.length).toBe(1);
  });

  it("remontar o hook depois do teto de falhas não zera o contador (registro fora do componente)", async () => {
    responder = async () => {
      throw new Error("down");
    };
    const { wrapper } = setup();
    const first = renderHook(() => usePropertyCovers(["a"]), { wrapper });
    await vi.advanceTimersByTimeAsync(10 * 60_000);
    first.unmount();
    expect(serverCalls.length).toBe(5);
    for (let i = 0; i < 10; i++) {
      const h = renderHook(() => usePropertyCovers(["a"]), { wrapper });
      await vi.advanceTimersByTimeAsync(1_000);
      h.unmount();
    }
    expect(serverCalls.length).toBeLessThanOrEqual(10); // no máximo 1 reinício (5 tentativas) por cooldown
  });

  it("lotes de até 50 ids", async () => {
    const { wrapper } = setup();
    const ids = Array.from({ length: 120 }, (_, i) => `p${String(i).padStart(3, "0")}`);
    renderHook(() => usePropertyCovers(ids), { wrapper });
    await vi.advanceTimersByTimeAsync(0);
    expect(serverCalls.map((c) => c.length)).toEqual([50, 50, 20]);
  });
});
