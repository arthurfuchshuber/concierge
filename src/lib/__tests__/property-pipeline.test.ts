import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { enrichPropertyGeo, GEO_RETRY_DAYS, recentAttempt, type GeoDeps } from "@/lib/property-geo.server";
import { runPropertyDataPipeline } from "@/lib/property-sync-pipeline.server";
import { addressChanged } from "@/lib/property-geo";

/** Banco falso mínimo: `properties` e `property_playbook_entries`, com registro das gravações. */
function fakeDb(property: Record<string, unknown> | null, entries: Array<{ field_key: string; value: string | null }>) {
  const writes: Array<{ table: string; op: "upsert" | "update"; row: Record<string, unknown> }> = [];
  const db = {
    from(table: string) {
      const q: Record<string, unknown> = {};
      q.select = () => q;
      q.eq = () => q;
      q.in = () => Promise.resolve({ data: table === "property_playbook_entries" ? entries : [], error: null });
      q.maybeSingle = () => Promise.resolve({ data: table === "properties" ? property : null, error: null });
      q.upsert = (row: Record<string, unknown>) => {
        writes.push({ table, op: "upsert", row });
        const i = entries.findIndex((e) => e.field_key === row.field_key);
        if (i >= 0) entries[i] = { field_key: String(row.field_key), value: String(row.value) };
        else entries.push({ field_key: String(row.field_key), value: String(row.value) });
        return Promise.resolve({ error: null });
      };
      q.update = (row: Record<string, unknown>) => {
        writes.push({ table, op: "update", row });
        return { eq: () => Promise.resolve({ error: null }) };
      };
      return q;
    },
  };
  return { db, writes, entries };
}

const PROP = {
  id: "p1",
  address: "Rua Ataláia, 312, Studio, CEP 85855-715",
  city: "Foz do Iguaçu",
  state: "PR",
  country: "Brasil",
  lat: null,
  lng: null,
  owner_id: "owner-1",
};
const GOOD = { district: "Carimã", cep: "85855715", city: "Foz do Iguaçu", address: "Rua Atalaia, 312", label: "", lat: -25.4952, lng: -54.5601 };
const NOW = new Date("2026-12-03T12:00:00Z");

describe("enrichPropertyGeo", () => {
  let search: ReturnType<typeof vi.fn>;
  beforeEach(() => {
    search = vi.fn(async () => [GOOD]);
  });
  const deps = (db: unknown): GeoDeps => ({ db, search: search as never, now: () => NOW });

  it("imóvel sem coordenadas: grava lat/lng em properties e bairro/CEP/_geo no Dossiê", async () => {
    const f = fakeDb({ ...PROP }, []);
    const r = await enrichPropertyGeo("p1", {}, deps(f.db));
    expect(search).toHaveBeenCalledWith("Rua Ataláia, 312, Foz do Iguaçu, PR, Brasil");
    expect(r).toMatchObject({ ok: true, district: "Carimã", cep: "85855-715", coordsUpdated: true });
    expect(f.writes).toContainEqual({ table: "properties", op: "update", row: { lat: -25.4952, lng: -54.5601 } });
    const up = f.writes.filter((w) => w.op === "upsert").map((w) => w.row);
    expect(up).toContainEqual(expect.objectContaining({ field_key: "f:bairro", value: "Carimã", created_by: "owner-1" }));
    expect(up).toContainEqual(expect.objectContaining({ field_key: "f:cep", value: "85855-715" }));
    expect(up).toContainEqual(expect.objectContaining({ field_key: "f:_geo", value: "1" }));
  });

  it("coordenadas válidas do anúncio nunca são sobrescritas", async () => {
    const f = fakeDb({ ...PROP, lat: -25.49, lng: -54.56 }, []);
    const r = await enrichPropertyGeo("p1", {}, deps(f.db));
    expect(r.coordsUpdated).toBe(false);
    expect(f.writes.some((w) => w.table === "properties")).toBe(false);
  });

  it("coordenada 0/0 conta como ausente", async () => {
    const f = fakeDb({ ...PROP, lat: 0, lng: 0 }, []);
    expect((await enrichPropertyGeo("p1", {}, deps(f.db))).coordsUpdated).toBe(true);
  });

  it("idempotente: com f:_geo = '1' não consulta o Google", async () => {
    const f = fakeDb({ ...PROP }, [{ field_key: "f:_geo", value: "1" }]);
    expect(await enrichPropertyGeo("p1", {}, deps(f.db))).toEqual({ ok: true, skipped: "done" });
    expect(search).not.toHaveBeenCalled();
    expect(f.writes).toEqual([]);
  });

  it("bairro/CEP já preenchidos (edição manual) não são sobrescritos; force (endereço mudou) sobrescreve", async () => {
    const f = fakeDb({ ...PROP }, [{ field_key: "f:bairro", value: "Bairro do anfitrião" }]);
    await enrichPropertyGeo("p1", {}, deps(f.db));
    expect(f.writes.some((w) => w.row.field_key === "f:bairro")).toBe(false);
    const g = fakeDb({ ...PROP }, [{ field_key: "f:bairro", value: "Antigo" }, { field_key: "f:_geo", value: "1" }]);
    await enrichPropertyGeo("p1", { force: true }, deps(g.db));
    expect(g.writes).toContainEqual(expect.objectContaining({ row: expect.objectContaining({ field_key: "f:bairro", value: "Carimã" }) }));
  });

  it("candidato de outra rua é recusado; registra a tentativa e não reconsulta por 7 dias", async () => {
    search = vi.fn(async () => [{ ...GOOD, address: "Rua Jorge Sanwais, 312", cep: "85852150" }]);
    const f = fakeDb({ ...PROP }, []);
    expect(await enrichPropertyGeo("p1", {}, deps(f.db))).toEqual({ ok: false });
    expect(f.writes).toEqual([{ table: "property_playbook_entries", op: "upsert", row: expect.objectContaining({ field_key: "f:_geo", value: "tentativa:2026-12-03" }) }]);
    search.mockClear();
    expect(await enrichPropertyGeo("p1", {}, deps(f.db))).toEqual({ ok: false, skipped: "recent_attempt" });
    expect(search).not.toHaveBeenCalled();
    expect(recentAttempt("tentativa:2026-11-20", NOW)).toBe(false);
    expect(GEO_RETRY_DAYS).toBe(7);
  });

  it("sem rua com número: não consulta", async () => {
    const f = fakeDb({ ...PROP, address: "Studio no centro" }, []);
    expect(await enrichPropertyGeo("p1", {}, deps(f.db))).toEqual({ ok: false, skipped: "no_street" });
    expect(search).not.toHaveBeenCalled();
  });

  it("Google fora do ar não lança", async () => {
    search = vi.fn(async () => {
      throw new Error("boom");
    });
    const f = fakeDb({ ...PROP }, []);
    await expect(enrichPropertyGeo("p1", {}, deps(f.db))).resolves.toEqual({ ok: false });
  });
});

describe("runPropertyDataPipeline", () => {
  it("ingestão completa: geocodifica e grava nos três níveis", async () => {
    const f = fakeDb({ ...PROP }, []);
    const r = await runPropertyDataPipeline("p1", { source: "ingestao" }, { geo: { db: f.db, search: async () => [GOOD], now: () => NOW } });
    expect(r.geo).toMatchObject({ ok: true, coordsUpdated: true });
    expect(f.entries.find((e) => e.field_key === "f:_geo")?.value).toBe("1");
  });
});

describe("addressChanged", () => {
  it("detecta mudança, salvamento sem mudança e salvamento sem endereço", () => {
    const before = { address: "Rua A, 1", city: "Foz" };
    expect(addressChanged(before, { address: "Rua A, 2" })).toBe("changed");
    expect(addressChanged(before, { address: " rua a,  1 " })).toBe("unchanged");
    expect(addressChanged(before, { name: "X" })).toBe("untouched");
    expect(addressChanged(null, { address: "Rua A, 1" })).toBe("unchanged");
  });
});

describe("gatilhos ativos (sem depender de abrir o Dossiê)", () => {
  const src = (p: string) => readFileSync(p, "utf8");
  it("ingestão do anúncio, vínculo, editor do imóvel e leitura do Dossiê chamam o pipeline", () => {
    expect(src("src/lib/channex-listing.server.ts")).toMatch(/runPropertyDataPipeline\(args\.propertyId, \{ source: "ingestao" \}\)/);
    expect(src("src/lib/airbnb-account.functions.ts")).toMatch(/runPropertyDataPipeline\(propertyId, \{ source: "vinculo" \}\)/);
    expect(src("src/lib/properties.functions.ts")).toMatch(/runPropertyDataPipeline\(propertyId, \{ source: "editor-imovel", forceGeo: changed === "changed"/);
    expect(src("src/lib/playbook.functions.ts")).toMatch(/runPropertyDataPipeline\(id, \{ source: "leitura-dossie"/);
  });
  it("só o serviço de geografia consulta o Google para o Dossiê", () => {
    expect(src("src/lib/playbook.functions.ts")).not.toMatch(/searchAddressCandidatesGoogle/);
  });
});
