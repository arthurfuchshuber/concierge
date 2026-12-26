import { describe, expect, it, vi, beforeEach } from "vitest";
import { FEE_LABEL, feeLabel, feeLine, money, normalizeListing } from "@/lib/channex-listing.server";
import { buildPlaybook, type PlaybookSource } from "@/lib/playbook-build";
import { settleInChunks } from "@/lib/chunked-concurrency";

const { scrape } = vi.hoisted(() => ({ scrape: vi.fn() }));
vi.mock("@tanstack/react-router", () => ({ createFileRoute: () => (opts: unknown) => ({ options: opts }) }));
vi.mock("@/lib/cron-auth.server", () => ({ verifyCronSecret: () => true, unauthorizedCronResponse: () => new Response(null, { status: 401 }) }));
vi.mock("@/lib/channex-entity-sync.server", () => ({ syncChannexEntities: vi.fn(async () => ({ listingsUpdated: 0, changed: 0, listingsRead: [] })) }));
vi.mock("@/lib/airbnb-cover.server", () => ({ refreshAllListingCovers: vi.fn(async () => ({ covers: 0 })) }));
vi.mock("@/lib/channex-guest-identity.server", () => ({
  seedSchemaRegistryFromHistory: vi.fn(async () => null),
  repairMaskedReservationsFromRequests: vi.fn(async () => null),
  backfillReservationPlatformFacts: vi.fn(async () => ({ checked: 0, repaired: 0 })),
}));
vi.mock("@/integrations/supabase/client.server", () => {
  const rows = Array.from({ length: 14 }, (_, i) => ({ property_id: `p${i + 1}` }));
  const q = { select: () => q, not: () => q, is: async () => ({ data: rows }) };
  return { supabaseAdmin: { from: () => q } };
});
vi.mock("@/lib/channex-listing.server", async (orig) => ({
  ...(await orig<typeof import("@/lib/channex-listing.server")>()),
  scrapePublicListingForProperty: scrape,
  backfillHostListings: vi.fn(async () => ({ checked: 0, updated: 0, failed: 0 })),
}));

const ALL_FEES = [
  ["PASS_THROUGH_CLEANING_FEE", "Taxa de limpeza"],
  ["PASS_THROUGH_SHORT_TERM_CLEANING_FEE", "Taxa de limpeza para estadias curtas"],
  ["PASS_THROUGH_PET_FEE", "Taxa pet"],
  ["PASS_THROUGH_MANAGEMENT_FEE", "Taxa de administração / gestão"],
  ["PASS_THROUGH_COMMUNITY_FEE", "Taxa comunitária / condomínio"],
  ["PASS_THROUGH_RESORT_FEE", "Taxa de resort"],
] as const;

describe("Fase 44 — taxas PASS_THROUGH_* da Channex", () => {
  it("traduz todas as taxas conhecidas", () => {
    for (const [type, label] of ALL_FEES) {
      expect(FEE_LABEL[type]).toBe(label);
      expect(feeLabel(type)).toBe(label);
    }
  });

  it("taxa desconhecida sai legível, em português, sem prefixo nem sublinhado", () => {
    expect(feeLabel("PASS_THROUGH_PARKING_FEE")).toBe("Taxa de estacionamento");
    expect(feeLabel("PASS_THROUGH_EARLY_CHECKIN_FEE")).toBe("Taxa de antecipado check-in");
    expect(feeLabel("PASS_THROUGH_ELECTRICITY")).toBe("Taxa de energia");
    expect(feeLabel("PASS_THROUGH_XYZ_WIDGET_FEE")).toBe("Taxa de xyz widget");
    for (const t of ["PASS_THROUGH_PARKING_FEE", "PASS_THROUGH_XYZ_WIDGET_FEE", "", null]) expect(feeLabel(t)).not.toMatch(/PASS_THROUGH|_/);
  });

  it("valores na moeda do anúncio (R$ por padrão)", () => {
    expect(money(120)).toBe("R$ 120,00");
    expect(money("35.5", "BRL")).toBe("R$ 35,50");
    expect(money(10, "usd")).toBe("USD 10,00");
    expect(money("abc")).toBeNull();
    expect(feeLine({ fee_type: "PASS_THROUGH_PET_FEE", amount: 50, charge_period: "PER_BOOKING", charge_type: "PER_PET" })).toBe("Taxa pet: R$ 50,00 por reserva, por pet");
  });

  it("o fato `precos` traz todas as taxas, uma vez cada, com valor e cobrança", () => {
    const fees = ALL_FEES.map(([fee_type], i) => ({ fee_type, amount: 10 * (i + 1), charge_period: "PER_BOOKING", charge_type: "PER_GROUP" }));
    const precos = normalizeListing({}, { pricing_setting: { standard_fees: [...fees, { fee_type: "PASS_THROUGH_PARKING_FEE", amount: 7, charge_period: "PER_NIGHT" }] } }).find((f) => f.key === "precos")!.content.split("\n");
    for (const [, label] of ALL_FEES) expect(precos.filter((l) => l.startsWith(`${label}:`)), label).toHaveLength(1);
    expect(precos).toContain("Taxa de estacionamento: R$ 7,00 por noite");
    expect(precos.join("\n")).not.toMatch(/PASS_THROUGH/);
    // Moeda do anúncio quando informada.
    const usd = normalizeListing({}, { pricing_setting: { listing_currency: "USD", standard_fees: [{ fee_type: "PASS_THROUGH_CLEANING_FEE", amount: 20 }] } });
    expect(usd.find((f) => f.key === "precos")!.content).toContain("Taxa de limpeza: USD 20,00");
  });
});

describe("Fase 44 — projeção das taxas no Dossiê", () => {
  const settings = {
    pricing_setting: {
      standard_fees: ALL_FEES.map(([fee_type], i) => ({ fee_type, amount: 10 * (i + 1), charge_period: "PER_BOOKING", charge_type: "PER_GROUP" })),
      guests_included: 2,
      price_per_extra_person: 40,
    },
  };
  const src = (over: Partial<PlaybookSource> = {}): PlaybookSource => ({
    property: { name: "Studio" },
    faqs: [], checkout: [], emergency: [], manuals: [], providers: [], entries: [],
    listingFacts: normalizeListing({}, settings),
    ...over,
  });
  const rows = (s: PlaybookSource) => buildPlaybook(s).flatMap((x) => x.rows);

  it("taxas do anúncio: públicas, somente leitura, sem excluir e sem duplicar", () => {
    const all = rows(src());
    const expected: Record<string, string> = {
      taxa_de_limpeza: "Taxa de limpeza: R$ 10,00 por reserva, por grupo",
      taxa_de_limpeza_curta: "Taxa de limpeza para estadias curtas: R$ 20,00 por reserva, por grupo",
      taxa_pet: "Taxa pet: R$ 30,00 por reserva, por grupo",
      taxa_de_gestao: "Taxa de administração / gestão: R$ 40,00 por reserva, por grupo",
    };
    for (const [k, v] of Object.entries(expected)) {
      const matches = all.filter((r) => r.id === `f:${k}`);
      expect(matches, k).toHaveLength(1);
      const r = matches[0]!;
      expect(r.raw, k).toBe(v);
      expect([r.edit, r.deletable, r.removesRow, r.au], k).toEqual([null, false, false, "P"]);
    }
    // Cada taxa aparece em uma única linha do Dossiê (nenhuma linha solta repete outra).
    for (const [, label] of ALL_FEES) expect(all.filter((r) => r.raw.split("\n").some((l) => l.startsWith(`${label}:`))), label).toHaveLength(1);
    // Nenhuma linha de taxa do anúncio é editável.
    expect(all.filter((r) => /^f:(taxa_|caucao|outras_taxas|descontos)/.test(r.id) && r.edit !== null)).toEqual([]);
  });

  it("credenciais continuam no cofre: mascaradas quando preenchidas, vazias quando não", () => {
    const filled = rows(src({ property: { name: "Studio", wifi_password: "segredo123", lock_code: "4321", gate_code: "9999" } }));
    for (const id of ["f:senha_do_wi_fi", "f:codigo_da_porta", "f:codigo_do_portao"]) {
      const r = filled.find((x) => x.id === id)!;
      expect(r.secret, id).toBe(true);
      expect(r.empty, id).toBe(false);
      expect(r.value, id).not.toMatch(/segredo|4321|9999/);
    }
    const empty = rows(src());
    for (const id of ["f:senha_do_wi_fi", "f:codigo_da_porta", "f:codigo_do_portao"]) {
      const r = empty.find((x) => x.id === id)!;
      expect([r.secret, r.empty], id).toEqual([true, true]);
    }
  });
});

describe("Fase 44 — concorrência controlada", () => {
  it("processa em lotes do tamanho pedido, na ordem, isolando falhas", async () => {
    let running = 0;
    let peak = 0;
    const batches: number[][] = [];
    const res = await settleInChunks([1, 2, 3, 4, 5, 6, 7], 3, async (n, i) => {
      running++;
      peak = Math.max(peak, running);
      (batches[Math.floor(i / 3)] ??= []).push(n);
      await new Promise((r) => setTimeout(r, 5));
      running--;
      if (n === 2) throw new Error("falhou");
      if (n === 5) throw "síncrona";
      return n * 10;
    });
    expect(peak).toBe(3);
    expect(batches).toEqual([[1, 2, 3], [4, 5, 6], [7]]);
    expect(res.map((r) => r.status)).toEqual(["fulfilled", "rejected", "fulfilled", "fulfilled", "rejected", "fulfilled", "fulfilled"]);
    expect(res[6]).toEqual({ status: "fulfilled", value: 70 });
  });

  it("erro síncrono e lista vazia não quebram", async () => {
    expect(await settleInChunks([], 3, async () => 1)).toEqual([]);
    const r = await settleInChunks([1], 0, () => {
      throw new Error("x");
    });
    expect(r[0]!.status).toBe("rejected");
  });
});

describe("Fase 44 — cron 4x/dia relê os 14 anúncios em lotes de 3", () => {
  beforeEach(() => scrape.mockReset());

  it("no máximo 3 leituras simultâneas; falhas viram aviso com o imóvel e o resto segue", async () => {
    let running = 0;
    let peak = 0;
    scrape.mockImplementation(async (id: string) => {
      running++;
      peak = Math.max(peak, running);
      await new Promise((r) => setTimeout(r, 2));
      running--;
      if (id === "p4") throw new Error("timeout");
      if (id === "p9") return { ok: false, changed: false };
      return { ok: true, changed: id === "p1" || id === "p14" };
    });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { Route } = await import("@/routes/api/public/cron.refresh-airbnb-listings");
    const post = (Route as unknown as { options: { server: { handlers: { POST: (a: { request: Request }) => Promise<Response> } } } }).options.server.handlers.POST;
    const body = await (await post({ request: new Request("http://x", { method: "POST" }) })).json();
    expect(scrape).toHaveBeenCalledTimes(14);
    for (const call of scrape.mock.calls) expect(call[1]).toEqual({ onlyIfChanged: false });
    expect(peak).toBe(3);
    expect(body.ok).toBe(true);
    expect(body.listingsChanged).toBe(2);
    expect(body.listingsFailed).toBe(2);
    const warned = warn.mock.calls.filter((c) => String(c[0]).includes("anúncio público")).map((c) => (c[1] as { property_id: string }).property_id);
    expect(warned.sort()).toEqual(["p4", "p9"]);
    warn.mockRestore();
  });
});
