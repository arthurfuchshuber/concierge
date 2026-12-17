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
let acct: string | null = null;
vi.mock("@/lib/active-account-sync", () => ({ activeAccountIdSync: () => acct }));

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
  acct = null;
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

  it("isolamento: ao trocar de usuário a capa do anterior NÃO é devolvida nem por uma renderização", async () => {
    const { wrapper } = setup();
    const renders: string[] = [];
    const { result, rerender } = renderHook(
      () => {
        const m = usePropertyCovers(["a"]);
        renders.push(`${uid}|${m.get("a")?.url ?? "-"}`);
        return m;
      },
      { wrapper },
    );
    await vi.advanceTimersByTimeAsync(0);
    await flush();
    expect(result.current.get("a")?.url).toContain("token=T");
    uid = "u2";
    responder = async (ids) =>
      ids.map((id) => ({
        ...cover(id),
        cover: { ...cover(id).cover, url: `${cover(id).cover.url}-u2` },
      }));
    renders.length = 0;
    rerender();
    await vi.advanceTimersByTimeAsync(0);
    await flush();
    // nenhuma renderização da identidade u2 expôs a capa da u1
    expect(
      renders.filter(
        (r) =>
          r.startsWith("u2|") && r.includes("token=T") && !r.endsWith("-u2") && !r.endsWith("|-"),
      ),
    ).toEqual([]);
    expect(renders.some((r) => r.startsWith("u2|") && r.endsWith("-u2"))).toBe(true);
  });

  it("falha global do servidor chega ao agendador: 30 s entre tentativas, teto 5 e recuperação", async () => {
    let fails = 4;
    responder = async (ids) => {
      if (fails-- > 0) throw new Error("global");
      return ids.map(cover);
    };
    const { wrapper } = setup();
    const { result } = renderHook(() => usePropertyCovers(["a"]), { wrapper });
    await vi.advanceTimersByTimeAsync(0);
    expect(serverCalls.length).toBe(1);
    await vi.advanceTimersByTimeAsync(29_000);
    expect(serverCalls.length).toBe(1); // 30 s ainda não passaram
    await vi.advanceTimersByTimeAsync(2_000);
    expect(serverCalls.length).toBe(2);
    await vi.advanceTimersByTimeAsync(90_000);
    expect(serverCalls.length).toBe(5); // 4 falhas e a 5ª tentativa dá certo
    await flush();
    expect(result.current.get("a")?.kind).toBe("signed");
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

  it("O-UI-6 (L8) 51 imóveis: duas consultas (50 + 1), sem repetir nem perder nenhum id", async () => {
    const { wrapper } = setup();
    const ids = Array.from({ length: 51 }, (_, i) => `q${String(i).padStart(3, "0")}`);
    renderHook(() => usePropertyCovers(ids), { wrapper });
    await vi.advanceTimersByTimeAsync(0);
    expect(serverCalls.map((c) => c.length)).toEqual([50, 1]);
    expect(serverCalls.flat().sort()).toEqual([...ids].sort());
  });

  it("O-UI-4 (L7) falha global do lote nunca derruba a tela: o hook devolve um mapa vazio, sem lançar", async () => {
    responder = async () => {
      throw new Error("down");
    };
    const { wrapper } = setup();
    const seen: number[] = [];
    const { result } = renderHook(
      () => {
        const m = usePropertyCovers(["a", "b"]);
        seen.push(m.size);
        return m;
      },
      { wrapper },
    );
    await vi.advanceTimersByTimeAsync(0);
    await flush();
    expect(result.current.get("a") ?? null).toBeNull();
    expect(result.current.get("b") ?? null).toBeNull();
    expect(Math.max(...seen)).toBe(0);
  });

  describe("isolamento no primeiro render da nova chave", () => {
    const tagged = (tag: string) => async (ids: string[]) =>
      ids.map((id) => ({
        ...cover(id),
        cover: { ...cover(id).cover, url: `${cover(id).cover.url}&who=${tag}` },
      }));

    async function run(
      first: { acct: string | null; ids: string[]; tag: string },
      second: { acct: string | null; ids: string[]; tag: string },
      watch: string,
    ) {
      const { wrapper } = setup();
      const renders: string[] = [];
      let cur = first;
      responder = tagged(first.tag);
      acct = first.acct;
      const { result, rerender } = renderHook(
        () => {
          const m = usePropertyCovers(cur.ids);
          renders.push(`${acct}|${m.get(watch)?.url ?? "-"}`);
          return m;
        },
        { wrapper },
      );
      await vi.advanceTimersByTimeAsync(0);
      await flush();
      expect(result.current.get(watch)?.url).toContain(`who=${first.tag}`);
      cur = second;
      acct = second.acct;
      responder = tagged(second.tag);
      renders.length = 0;
      rerender();
      await vi.advanceTimersByTimeAsync(0);
      await flush();
      // nenhuma renderização depois da troca expôs a capa da chave anterior (nem no 1º render)
      expect(renders.filter((r) => r.includes(`who=${first.tag}`))).toEqual([]);
      expect(renders.some((r) => r.includes(`who=${second.tag}`))).toBe(true);
    }

    it("troca de conta, mantendo usuário e ids", async () => {
      await run({ acct: "c1", ids: ["a"], tag: "A" }, { acct: "c2", ids: ["a"], tag: "B" }, "a");
    });

    it("troca de ids, mantendo usuário e conta (o id comum não herda a capa antiga)", async () => {
      await run(
        { acct: "c1", ids: ["a"], tag: "A" },
        { acct: "c1", ids: ["a", "b"], tag: "B" },
        "a",
      );
    });

    it("mesmo id de imóvel em duas contas diferentes", async () => {
      await run(
        { acct: "c1", ids: ["same"], tag: "A" },
        { acct: "c2", ids: ["same"], tag: "B" },
        "same",
      );
    });
  });
});
