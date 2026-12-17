import { dehydrate, QueryClient } from "@tanstack/react-query";
import { describe, expect, it } from "vitest";
import { PROPERTY_COVERS_KEY, clearPropertyCovers, shouldPersistQuery } from "../cover-persistence";

const SIGNED = "https://x.supabase.co/storage/v1/object/sign/property-images/o/a.jpg?token=SEGREDO";

describe("R9/R10 persistência", () => {
  it("R10 a consulta de capas nunca é desidratada; as demais com sucesso continuam sendo", async () => {
    const qc = new QueryClient();
    await qc.fetchQuery({
      queryKey: [PROPERTY_COVERS_KEY, "u1", "own", "a"],
      queryFn: async () => [
        { propertyId: "a", cover: { url: SIGNED, kind: "signed", expiresAt: null } },
      ],
    });
    await qc.fetchQuery({ queryKey: ["properties", "u1"], queryFn: async () => [{ id: "a" }] });
    const dump = JSON.stringify(dehydrate(qc, { shouldDehydrateQuery: shouldPersistQuery }));
    expect(dump).not.toContain("SEGREDO");
    expect(dump).not.toContain(PROPERTY_COVERS_KEY);
    expect(dump).toContain("properties");
  });
  it("só consultas com sucesso são persistidas (regra anterior preservada)", async () => {
    const qc = new QueryClient();
    await qc.fetchQuery({ queryKey: ["x"], queryFn: async () => 1 });
    await qc
      .fetchQuery({
        queryKey: ["y"],
        queryFn: async () => {
          throw new Error("e");
        },
        retry: false,
      })
      .catch(() => undefined);
    const keys = dehydrate(qc, { shouldDehydrateQuery: shouldPersistQuery }).queries.map(
      (q) => q.queryKey[0],
    );
    expect(keys).toEqual(["x"]);
  });
  it("R9 logout (queryClient.clear) e remoção por prefixo limpam as capas da memória", async () => {
    const qc = new QueryClient();
    await qc.fetchQuery({
      queryKey: [PROPERTY_COVERS_KEY, "u1", "own", "a"],
      queryFn: async () => [1],
    });
    await qc.fetchQuery({
      queryKey: [PROPERTY_COVERS_KEY, "u2", "own", "a"],
      queryFn: async () => [2],
    });
    clearPropertyCovers(qc);
    expect(qc.getQueryCache().findAll({ queryKey: [PROPERTY_COVERS_KEY] }).length).toBe(0);
  });
});
