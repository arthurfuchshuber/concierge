import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// H5.2 Onda 3A: useAdminPropertyCoverSets pede ao endpoint do painel admin e nao colide com a chave da equipe.
const { ADMIN, TEAM } = vi.hoisted(() => ({ ADMIN: Symbol("admin"), TEAM: Symbol("team") }));
const calls: Array<{ fn: symbol; ids: string[] }> = [];
let responder: (ids: string[]) => Promise<unknown[]>;
vi.mock("@/lib/admin-property-covers.functions", () => ({ getAdminPropertyCovers: ADMIN }));
vi.mock("@/lib/property-covers.functions", () => ({ getPropertyCovers: TEAM }));
vi.mock("@tanstack/react-start", () => ({
  useServerFn:
    (fn: symbol) =>
    async ({ data }: { data: { propertyIds: string[] } }) => {
      calls.push({ fn, ids: data.propertyIds });
      return responder(data.propertyIds);
    },
}));
vi.mock("@/lib/auth-user-sync", () => ({ currentAuthUserIdSync: () => "u1" }));
vi.mock("@/lib/active-account-sync", () => ({ activeAccountIdSync: () => null }));

import { resetCoverRenewalStates, usePropertyCoverSets } from "../usePropertyCovers";
import { useAdminPropertyCoverSets } from "../useAdminPropertyCovers";

const T0 = Date.UTC(2026, 11, 18, 12, 0, 0);
const img = (n: string) => ({
  url: `https://x.supabase.co/storage/v1/object/sign/property-images/o/${n}.jpg?token=T`,
  kind: "signed" as const,
  expiresAt: new Date(Date.now() + 15 * 60_000).toISOString(),
});
const row = (id: string) => ({ propertyId: id, cover: img(id), alternatives: [] });
const flush = () => act(async () => { await Promise.resolve(); });
const setup = () => {
  const qc = new QueryClient();
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={qc}>{children}</QueryClientProvider>
  );
  return { wrapper };
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
  vi.setSystemTime(T0);
  calls.length = 0;
  resetCoverRenewalStates();
  responder = async (ids) => ids.map(row);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("useAdminPropertyCoverSets", () => {
  it("O-HK-A1 usa o endpoint admin e devolve a capa por id", async () => {
    const { wrapper } = setup();
    const { result } = renderHook(() => useAdminPropertyCoverSets(["adm-a", "adm-b"]), { wrapper });
    await vi.advanceTimersByTimeAsync(0);
    await flush();
    expect(calls.every((c) => c.fn === ADMIN)).toBe(true);
    expect(calls[0].ids).toEqual(["adm-a", "adm-b"]);
    expect(result.current.get("adm-a")![0].url).toContain("adm-a.jpg");
  });

  it("O-HK-A2 ids fora de ordem: mesma consulta, ordenados", async () => {
    const { wrapper } = setup();
    renderHook(() => useAdminPropertyCoverSets(["adm-d", "adm-c"]), { wrapper });
    await vi.advanceTimersByTimeAsync(0);
    await flush();
    expect(calls[0].ids).toEqual(["adm-c", "adm-d"]);
  });

  it("O-HK-A3 chave admin nao colide com a da equipe (mesmos ids, dois endpoints)", async () => {
    const { wrapper } = setup();
    renderHook(
      () => {
        useAdminPropertyCoverSets(["adm-e"]);
        usePropertyCoverSets(["adm-e"]);
      },
      { wrapper },
    );
    await vi.advanceTimersByTimeAsync(0);
    await flush();
    expect(calls.map((c) => c.fn).sort((a, b) => a.toString().localeCompare(b.toString()))).toEqual(
      [ADMIN, TEAM].sort((a, b) => a.toString().localeCompare(b.toString())),
    );
  });

  it("O-HK-A4 falha do servidor = conjunto vazio, sem lancar", async () => {
    responder = async () => {
      throw new Error("x");
    };
    const { wrapper } = setup();
    const { result } = renderHook(() => useAdminPropertyCoverSets(["adm-f"]), { wrapper });
    await vi.advanceTimersByTimeAsync(0);
    await flush();
    expect(result.current.get("adm-f") ?? []).toEqual([]);
  });

  it("O-HK-A5 sem ids nao consulta", async () => {
    const { wrapper } = setup();
    renderHook(() => useAdminPropertyCoverSets([]), { wrapper });
    await vi.advanceTimersByTimeAsync(0);
    await flush();
    expect(calls).toEqual([]);
  });
});
