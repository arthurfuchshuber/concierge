import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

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
  manual: null as null | { value: string; updated_at: string },
  /** Edições da equipe que acontecem entre a leitura e a gravação da sincronização. */
  beforeWrite: [] as Array<() => void>,
  beforeManualWrite: [] as Array<() => void>,
  failSaves: 0,
  tick: 0,
}));

vi.mock("@/integrations/supabase/client.server", () => {
  const stamp = () => new Date(Date.UTC(2026, 11, 28, 12, 0, ++db.tick)).toISOString();
  const from = (table: string) => {
    const f: { key?: string; values?: Record<string, unknown>; updatedAt?: string; insert?: boolean } = {};
    const q: Record<string, unknown> = {};
    for (const m of ["select", "not", "is", "in", "limit"]) q[m] = () => q;
    q["eq"] = (col: string, v: string) => {
      if (col === "channex_id") f.key = v;
      if (col === "updated_at") f.updatedAt = v;
      return q;
    };
    q["update"] = (values: Record<string, unknown>) => ((f.values = values), q);
    q["insert"] = (values: Record<string, unknown>) => ((f.values = values), (f.insert = true), q);
    q["upsert"] = async (row: { channex_id: string; payload: unknown }) => {
      if (table === "channex_raw_records") {
        if (db.failSaves > 0) return db.failSaves--, { error: { message: "banco indisponível" } };
        db.raw.set(row.channex_id, JSON.parse(JSON.stringify(row.payload)));
      }
      return { error: null };
    };
    q["maybeSingle"] = async () => {
      if (table === "properties") return { data: { ...db.property }, error: null };
      if (table === "property_playbook_entries") return { data: db.manual ? { ...db.manual } : null, error: null };
      if (table === "channex_raw_records") return { data: db.raw.has(f.key ?? "") ? { payload: db.raw.get(f.key ?? "") } : null, error: null };
      return { data: null, error: null };
    };
    const run = () => {
      if (table === "properties" && f.values) {
        db.beforeWrite.shift()?.();
        if (f.updatedAt !== undefined && f.updatedAt !== db.property["updated_at"]) return [];
        Object.assign(db.property, f.values, { updated_at: stamp() });
        return [{ ...db.property }];
      }
      if (table === "property_playbook_entries" && f.values) {
        db.beforeManualWrite.shift()?.();
        if (!f.insert && f.updatedAt !== undefined && f.updatedAt !== db.manual?.updated_at) return [];
        db.manual = { value: String(f.values["value"]), updated_at: stamp() };
        return [{ id: "m1" }];
      }
      return [];
    };
    q["then"] = (ok: (r: unknown) => unknown) => Promise.resolve({ data: run(), error: null }).then(ok);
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
/** Edição da equipe no Dossiê: muda o valor e o `updated_at`, como no banco. */
const edit = (values: Record<string, unknown>) => Object.assign(db.property, values, { updated_at: `2026-12-28T18:00:00.${String(++db.tick).padStart(3, "0")}Z` });
const openColumns = () => heldColumns(state()).map((h) => h.column).sort();
const state = () => (db.raw.get(P) ?? null) as SyncState | null;

beforeEach(() => {
  // As edições do cenário têm data fixa (28/12/2026 18:00 UTC): o relógio da leitura também precisa ter.
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-28T17:00:00.000Z") });
  db.property = {};
  db.raw = new Map();
  db.pushes = [];
  db.pushOk = true;
  db.manual = null;
  db.beforeWrite = [];
  db.beforeManualWrite = [];
  db.failSaves = 0;
  db.tick = 0;
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "chave-de-teste");
  for (const m of ["warn", "error"] as const) vi.spyOn(console, m).mockImplementation(() => undefined);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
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

  describe("sem prova de qual lado é o mais recente, fica o Dossiê", () => {
    const SYNC = "2026-12-28T12:00:00.000Z";
    const first = async (updated_at: string | null, synced: string | null) => {
      db.property = { wifi_ssid: "RedeNova", updated_at, airbnb_listing_last_synced_at: synced };
      await read(host());
      return db.property["wifi_ssid"];
    };
    it.each([
      ["nunca sincronizado", "2026-12-28T11:00:00.000Z", null],
      ["horário inválido", "sem data", SYNC],
      ["editado 5 segundos depois", "2026-12-28T12:00:05.000Z", SYNC],
      ["editado segundos antes (relógios diferentes)", "2026-12-28T11:59:30.000Z", SYNC],
      ["editado horas depois", "2026-12-28T15:00:00.000Z", SYNC],
    ])("primeira leitura, %s: mantém e marca para conferir", async (_n, updated, synced) => {
      expect(await first(updated, synced)).toBe("RedeNova");
      expect(heldColumns(state()).find((h) => h.column === "wifi_ssid")).toMatchObject({ amb: true });
    });
    it("primeira leitura com a edição comprovadamente anterior à sincronização: o anúncio entra", async () => {
      expect(await first("2026-12-28T09:00:00.000Z", SYNC)).toBe("RedeAntiga");
    });
    it("imóvel recém-criado a partir do anúncio: os horários iniciais do sistema dão lugar aos do anúncio", async () => {
      db.property = { checkin_time: "14:00", checkout_time: "10:00", updated_at: SYNC };
      await read(host(), { newProperty: true });
      expect(db.property).toMatchObject({ checkin_time: "15:00", checkout_time: "11:00" });
      expect(heldColumns(state())).toEqual([]);
    });
    it("trocou o anúncio ligado ao imóvel: as impressões do anterior não valem", async () => {
      await read(host());
      await read(host({ wifi_network: "RedeOutroAnuncio" }), { listingId: "999999999999" });
      expect(db.property["wifi_ssid"]).toBe("RedeAntiga");
      expect(heldColumns(state()).find((h) => h.column === "wifi_ssid")).toMatchObject({ amb: true });
      expect(state()?.listingId).toBe("999999999999");
      // a partir da nova linha de base, a regra volta ao normal
      await read(host({ wifi_network: "RedeTerceira" }), { listingId: "999999999999" });
      expect(db.property["wifi_ssid"]).toBe("RedeTerceira");
    });
  });

  describe("cômodos: página pública e API do anfitrião descrevem o mesmo anúncio de jeitos diferentes", () => {
    const PAGE = [{ room: "Quarto", beds: "1 cama queen" }];
    const FULL = [{ room: "Quarto 1", beds: "1 cama queen" }, { room: "Banheiro", beds: "sem camas" }];
    const h = (): HostListing => ({ ...host(), rooms: FULL });
    const pub = { descriptions: [], amenities: [], unavailable: [], roomsBeds: PAGE } as unknown as NonNullable<Parameters<typeof applyListingToProperty>[0]["pub"]>;
    it("Dossiê preenchido pela página recebe a versão completa, sem virar diferença", async () => {
      db.property = { airbnb_rooms_beds: PAGE, updated_at: "2026-12-28T12:00:05.000Z", airbnb_listing_last_synced_at: "2026-12-28T12:00:00.000Z" };
      await read(h(), { pub });
      expect(db.property["airbnb_rooms_beds"]).toEqual(FULL);
      expect(openColumns()).toEqual([]);
    });
    it("e a versão da página não toma o lugar da completa na leitura seguinte", async () => {
      await read(h(), { pub });
      await read(h(), { pub });
      expect(db.property["airbnb_rooms_beds"]).toEqual(FULL);
      expect(openColumns()).toEqual([]);
    });
    it("impressão gravada antes da marca de formato não apaga a edição da equipe", async () => {
      await read(h(), { pub });
      const saved = state()!;
      const rooms = saved.cols["airbnb_rooms_beds"]!;
      expect([rooms.l, rooms.d].every((x) => x!.startsWith("o.s."))).toBe(true);
      const mine = [{ room: "Suíte", beds: "1 cama king" }];
      edit({ airbnb_rooms_beds: mine });
      db.raw.set(P, { ...saved, cols: { ...saved.cols, airbnb_rooms_beds: { l: "s.antiga", d: "s.antiga" } } });
      await read(h(), { pub });
      await read(h(), { pub });
      expect(db.property["airbnb_rooms_beds"]).toEqual(mine);
      expect(openColumns()).toEqual(["airbnb_rooms_beds"]);
    });
    it("cômodos editados pela equipe continuam mantidos", async () => {
      await read(h(), { pub });
      const mine = [{ room: "Suíte", beds: "1 cama king" }];
      edit({ airbnb_rooms_beds: mine });
      await read(h(), { pub });
      expect(db.property["airbnb_rooms_beds"]).toEqual(mine);
      expect(openColumns()).toEqual(["airbnb_rooms_beds"]);
    });
  });

  describe("a equipe grava entre a leitura e a gravação da sincronização", () => {
    it("lê, a equipe corrige, a sincronização não grava por cima", async () => {
      await read(host());
      db.beforeWrite = [() => edit({ wifi_ssid: "RedeNova" })];
      const r = await read(host({ wifi_network: "Casa5G", name: "Casa Exemplo 2" }));
      expect(r.applied).toBe(true);
      expect(db.property["wifi_ssid"]).toBe("RedeNova");
      expect(db.property["name"]).toBe("Casa Exemplo 2"); // o que a equipe não tocou segue o anúncio
      expect(heldColumns(state())).toEqual([expect.objectContaining({ column: "wifi_ssid", amb: true })]);
    });
    it("nem o reflexo de um envio nosso desfaz o que foi editado no meio", async () => {
      await read(host());
      edit({ checkin_time: "16:30" });
      db.beforeWrite = [() => edit({ checkin_time: "17:00" })];
      await read(host(), { sovereign: ["checkin_time"] });
      expect(db.property["checkin_time"]).toBe("17:00");
    });
    it("edição sem parar: desiste sem gravar nada, e a impressão anterior continua", async () => {
      await read(host());
      const before = JSON.stringify(state());
      db.beforeWrite = Array.from({ length: 10 }, (_, i) => () => edit({ tagline: `t${i}` }));
      const r = await read(host({ wifi_network: "Casa5G" }));
      expect(r).toMatchObject({ applied: false, stateSaved: false });
      expect(db.property["wifi_ssid"]).toBe("RedeAntiga");
      expect(JSON.stringify(state())).toBe(before);
      db.beforeWrite = [];
      await read(host({ wifi_network: "Casa5G" }));
      expect(db.property["wifi_ssid"]).toBe("Casa5G");
    });
    it("Manual da casa editado no meio não é sobrescrito e é comparado na leitura seguinte", async () => {
      await read(host({ house_manual: "Manual antigo" }));
      expect(db.manual?.value).toContain("Manual antigo");
      db.beforeManualWrite = [() => (db.manual = { value: "Manual da equipe", updated_at: "2026-12-28T19:00:00.000Z" })];
      await read(host({ house_manual: "Manual do anúncio" }));
      expect(db.manual?.value).toBe("Manual da equipe");
      await read(host({ house_manual: "Manual do anúncio" }));
      expect(db.manual?.value).toBe("Manual da equipe");
      expect(openColumns()).toEqual(["@manual_da_casa"]);
    });
  });

  describe("falha ao guardar a impressão", () => {
    it("é informada e registrada; a correção feita depois no Dossiê continua protegida", async () => {
      await read(host());
      db.failSaves = 2;
      const r = await read(host({ wifi_network: "Casa5G" }));
      expect(r).toMatchObject({ applied: true, stateSaved: false });
      expect(console.error).toHaveBeenCalledWith(expect.stringContaining("NÃO gravada"), expect.objectContaining({ propertyId: P }));
      edit({ wifi_ssid: "RedeNova" });
      await read(host({ wifi_network: "Casa5G" }));
      expect(db.property["wifi_ssid"]).toBe("RedeNova");
      expect(openColumns()).toEqual(["wifi_ssid"]);
    });
    it("na primeira leitura, sem nenhuma impressão guardada, também", async () => {
      db.failSaves = 2;
      expect((await read(host())).stateSaved).toBe(false);
      expect(state()).toBeNull();
      edit({ wifi_password: "senha-nova-22" });
      await read(host());
      expect(db.property["wifi_password"]).toBe("senha-nova-22");
    });
    it("uma falha isolada é resolvida na segunda tentativa", async () => {
      db.failSaves = 1;
      expect((await read(host())).stateSaved).toBe(true);
    });
  });

  describe("impressões", () => {
    it("senha só com a chave do servidor: a mesma senha não se repete entre imóveis nem confere com um resumo comum", async () => {
      await read(host());
      await read(host(), { propertyId: "p2" });
      const [a, b] = ["p1", "p2"].map((p) => (db.raw.get(p) as SyncState).cols["wifi_password"]!.l!);
      expect(a).toMatch(/^h\.[\w-]{43}$/);
      expect(a).not.toBe(b);
      const { createHash } = await import("node:crypto");
      expect(JSON.stringify(state())).not.toContain(createHash("sha256").update("senha-antiga-1").digest("base64url"));
      expect(state()?.cols["wifi_ssid"]?.l).toMatch(/^s\./);
      expect(JSON.stringify(state())).not.toContain("chave-de-teste");
    });
    it("chave do servidor trocada: a senha diferente fica para conferir, os demais campos seguem", async () => {
      await read(host());
      vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "outra-chave");
      await read(host({ wifi_password: "senha-do-anuncio-3", wifi_network: "Casa5G" }));
      expect(db.property).toMatchObject({ wifi_password: "senha-antiga-1", wifi_ssid: "Casa5G" });
      expect(heldColumns(state())).toEqual([expect.objectContaining({ column: "wifi_password", amb: true })]);
    });
    it("impressão de outra versão é refeita do lado seguro", async () => {
      await read(host());
      db.raw.set(P, { ...(state() as object), v: 1 });
      await read(host({ wifi_network: "Casa5G" }));
      expect(db.property["wifi_ssid"]).toBe("RedeAntiga");
      expect(openColumns()).toEqual(["wifi_ssid"]);
      expect(state()?.v).toBe(2);
    });
  });
});
