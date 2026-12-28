import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Regra do titular (28/12/2026) na leitura real do anúncio (`applyListingToProperty`): o que foi editado no Dossiê
 * depois da última leitura não é sobrescrito; o que mudou no anúncio depois entra; o envio nosso ao Airbnb continua
 * refletindo o anúncio. Banco em memória: imóvel, linha do Dossiê e a impressão guardada.
 */
const db = vi.hoisted(() => ({
  property: {} as Record<string, unknown>,
  raw: new Map<string, unknown>(),
  pushes: [] as unknown[],
  pushOk: true,
}));

vi.mock("@/integrations/supabase/client.server", () => {
  const from = (table: string) => {
    const f: { cols?: string; key?: string; values?: Record<string, unknown>; op: string } = { op: "select" };
    const q: Record<string, unknown> = {};
    q["select"] = (cols?: string) => ((f.cols = cols), q);
    for (const m of ["not", "is", "in", "limit"]) q[m] = () => q;
    q["eq"] = (col: string, v: string) => (col === "channex_id" ? ((f.key = v), q) : q);
    q["update"] = (values: Record<string, unknown>) => {
      f.op = "update";
      if (table === "properties") Object.assign(db.property, values);
      return q;
    };
    q["insert"] = () => q;
    q["upsert"] = async (row: { channex_id: string; payload: unknown }) => {
      if (table === "channex_raw_records") db.raw.set(row.channex_id, JSON.parse(JSON.stringify(row.payload)));
      return { error: null };
    };
    q["maybeSingle"] = async () => {
      if (table === "properties") return { data: { ...db.property }, error: null };
      if (table === "channex_raw_records") return { data: db.raw.has(f.key ?? "") ? { payload: db.raw.get(f.key ?? "") } : null, error: null };
      return { data: null, error: null };
    };
    q["then"] = (ok: (r: unknown) => unknown) => Promise.resolve({ data: [], error: null }).then(ok);
    return q;
  };
  return { supabaseAdmin: { from } };
});
vi.mock("@/lib/property-sync-pipeline.server", () => ({ runPropertyDataPipeline: vi.fn(async () => undefined) }));
vi.mock("@/lib/airbnb-cover.server", () => ({ fetchListingCover: vi.fn(async () => null) }));
vi.mock("@/lib/listing-writeback.server", () => ({
  pushOrRestore: vi.fn(async (a: unknown) => {
    db.pushes.push(a);
    return { ok: db.pushOk, sent: [], errors: db.pushOk ? [] : ["recusado"] };
  }),
}));

import { hostListingFromChannexDetails, type HostListing } from "@/lib/airbnb-host-api";
import { applyListingToProperty } from "@/lib/channex-listing.server";
import { heldColumns, type SyncState } from "@/lib/listing-latest-wins";

const LISTING = "861064410587298479";
const P = "p1";
const host = (over: Record<string, unknown> = {}): HostListing =>
  hostListingFromChannexDetails(LISTING, { data: { listing: { id: LISTING, name: "Casa Exemplo", wifi_network: "RedeAntiga", wifi_password: "senha-antiga-1", ...over } } })!;
const read = (h: HostListing, extra: Partial<Parameters<typeof applyListingToProperty>[0]> = {}) =>
  applyListingToProperty({ propertyId: P, listingId: LISTING, meta: {}, settings: { booking_setting: { check_in_time_start: "15", check_out_time: "11" } }, pub: null, host: h, ...extra });
const state = () => (db.raw.get(P) ?? null) as SyncState | null;

beforeEach(() => {
  db.property = {};
  db.raw = new Map();
  db.pushes = [];
  db.pushOk = true;
  for (const m of ["warn", "error"] as const) vi.spyOn(console, m).mockImplementation(() => undefined);
});

describe("leitura do anúncio com a regra da informação mais recente", () => {
  it("Wi-Fi corrigido no Dossiê sobrevive à leitura seguinte e vira diferença em aberto", async () => {
    await read(host());
    expect(db.property["wifi_ssid"]).toBe("RedeAntiga");
    db.property["wifi_ssid"] = "RedeNova"; // edição no Dossiê
    await read(host());
    expect(db.property["wifi_ssid"]).toBe("RedeNova");
    expect(heldColumns(state()).map((h) => h.column)).toEqual(["wifi_ssid"]);
    expect(state()?.listingId).toBe(LISTING);
  });

  it("depois, o anúncio muda: passa a valer o anúncio e a diferença some", async () => {
    await read(host());
    db.property["wifi_ssid"] = "RedeNova";
    await read(host());
    await read(host({ wifi_network: "Casa5G" }));
    expect(db.property["wifi_ssid"]).toBe("Casa5G");
    expect(heldColumns(state())).toEqual([]);
  });

  it("a pessoa ajusta no Airbnb: a leitura seguinte encerra a diferença sem mexer no Dossiê", async () => {
    await read(host());
    db.property["wifi_ssid"] = "RedeNova";
    await read(host());
    await read(host({ wifi_network: "RedeNova" }));
    expect(db.property["wifi_ssid"]).toBe("RedeNova");
    expect(heldColumns(state())).toEqual([]);
  });

  it("senha diferente fica registrada sem nenhuma das duas senhas guardada", async () => {
    await read(host());
    db.property["wifi_password"] = "senha-nova-22";
    await read(host());
    expect(db.property["wifi_password"]).toBe("senha-nova-22");
    expect(heldColumns(state()).map((h) => h.column)).toEqual(["wifi_password"]);
    expect(JSON.stringify(state())).not.toMatch(/senha-antiga-1|senha-nova-22/);
  });

  it("\"usar o do Airbnb\" devolve o valor do anúncio ao Dossiê", async () => {
    await read(host());
    db.property["wifi_ssid"] = "RedeNova";
    await read(host());
    await read(host(), { accept: ["wifi_ssid"] });
    expect(db.property["wifi_ssid"]).toBe("RedeAntiga");
    expect(heldColumns(state())).toEqual([]);
  });

  it("horário editado no Dossiê é enviado ao Airbnb pela própria leitura; recusa fica marcada e não se repete", async () => {
    await read(host());
    expect(db.property["checkin_time"]).toBe("15:00");
    db.property["checkin_time"] = "16:00";
    db.pushOk = false;
    await read(host());
    expect(db.property["checkin_time"]).toBe("16:00");
    expect(db.pushes).toHaveLength(1);
    expect(db.pushes[0]).toMatchObject({ propertyId: P, patch: { checkin_time: "16:00" }, source: "sincronizacao", userId: null });
    expect(heldColumns(state())[0]).toMatchObject({ column: "checkin_time", refused: true });
    await read(host());
    expect(db.pushes).toHaveLength(1);
  });

  it("os dois lados mudaram: nada é enviado ao Airbnb, a diferença fica para conferir", async () => {
    await read(host());
    db.property["checkin_time"] = "16:00";
    await read(host(), { settings: { booking_setting: { check_in_time_start: "14", check_out_time: "11" } } });
    expect(db.property["checkin_time"]).toBe("16:00");
    expect(db.pushes).toHaveLength(0);
    expect(heldColumns(state())[0]).toMatchObject({ column: "checkin_time", amb: true });
  });

  it("leitura sem os dados do anfitrião não mexe no Wi-Fi corrigido no Dossiê", async () => {
    await read(host());
    db.property["wifi_ssid"] = "RedeNova";
    await applyListingToProperty({ propertyId: P, listingId: LISTING, meta: {}, settings: {}, pub: null, host: null });
    await read(host());
    expect(db.property["wifi_ssid"]).toBe("RedeNova");
  });

  it("reflexo de um envio nosso (sovereign) grava o valor do anúncio e não dispara novo envio", async () => {
    await read(host());
    db.property["checkin_time"] = "16:30"; // gravado no Dossiê e recusado pelo Airbnb
    await read(host(), { sovereign: ["checkin_time"] });
    expect(db.property["checkin_time"]).toBe("15:00");
    expect(db.pushes).toHaveLength(0);
  });

  it("enviar tarefas de saída não desfaz o Wi-Fi corrigido no Dossiê sem nova leitura no meio", async () => {
    await read(host());
    db.property["wifi_ssid"] = "RedeNova"; // correção pelo atendimento: ainda sem diferença registrada
    db.property["wifi_password"] = "senha-nova-22";
    await read(host(), { sovereign: ["checkout_instructions"] });
    expect(db.property["wifi_ssid"]).toBe("RedeNova");
    expect(db.property["wifi_password"]).toBe("senha-nova-22");
    expect(heldColumns(state()).map((h) => h.column).sort()).toEqual(["wifi_password", "wifi_ssid"]);
  });

  it("Dossiê vazio é preenchido pelo anúncio mesmo na primeira leitura", async () => {
    db.property = { wifi_ssid: null };
    await read(host());
    expect(db.property["wifi_ssid"]).toBe("RedeAntiga");
  });
});
