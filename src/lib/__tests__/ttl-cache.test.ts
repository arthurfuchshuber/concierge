import { afterEach, describe, expect, it, vi } from "vitest";
import { createTtlCache } from "@/lib/ttl-cache";

describe("createTtlCache", () => {
  afterEach(() => vi.useRealTimers());

  it("devolve o valor dentro do prazo e esquece depois dele", () => {
    vi.useFakeTimers();
    const c = createTtlCache<number>(1000);
    c.set("a", 1);
    expect(c.get("a")).toBe(1);
    vi.advanceTimersByTime(1001);
    expect(c.get("a")).toBeUndefined();
  });

  it("descarta o mais antigo ao passar do tamanho máximo", () => {
    const c = createTtlCache<number>(60_000, 2);
    c.set("a", 1);
    c.set("b", 2);
    c.set("c", 3);
    expect(c.get("a")).toBeUndefined();
    expect(c.get("c")).toBe(3);
  });
});
