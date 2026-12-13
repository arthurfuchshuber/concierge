import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Fase 46: dados do anfitrião pela ação `listing_details` da Channex (fonte primária) e envio das tarefas de saída
// pela ação `update_checkout_tasks`.

const h = vi.hoisted(() => ({
  raw: [] as unknown[],
  calls: [] as Array<{ operation: string; method: string; path: string; body?: unknown }>,
  ok: true,
}));

vi.mock("@/lib/channex-raw.server", () => ({
  saveRawRecords: vi.fn(async (rows: unknown[]) => {
    h.raw.push(...rows);
    return rows.length;
  }),
}));
vi.mock("@/lib/channex-ari.server", () => ({
  channexRequest: vi.fn(async (call: { operation: string; method: string; path: string; body?: unknown }) => {
    h.calls.push(call);
    return h.ok
      ? { ok: true, status: 200, json: { data: { ok: true } }, taskId: null, retriable: false, error: null }
      : { ok: false, status: 422, json: { errors: { code: "validation_error" } }, taskId: null, retriable: false, error: "HTTP 422" };
  }),
}));

import {
  buildCheckoutTasksPayload,
  checkoutTaskLines,
  hostListingFromChannexDetails,
  hostPropertyPatch,
  listingDetailsNode,
} from "@/lib/airbnb-host-api";
import { buildListingFacts, fetchChannexListingDetails, publicPropertyPatch, updateChannexCheckoutTasks } from "@/lib/channex-listing.server";
import type { PublicListing } from "@/lib/airbnb-public-parse";
import { buildPlaybook, type PlaybookSource } from "@/lib/playbook-build";

const CHANNEL = "8f3c2a10-1b2c-4d5e-9f00-aabbccddeeff";
const LISTING = "912345678901234567";

const DETAILS = {
  data: {
    listing: {
      id: LISTING,
      name: "Studio Vista Mar",
      street: "Rua das Gaivotas, 120",
      apt: "Apto 302",
      city: "Florianópolis",
      zipcode: "88000-000",
      lat: -27.5954,
      lng: -48.548,
      wifi_network: "VistaMar_5G",
      wifi_password: "praia2024",
      check_in_option: { category: "smartlock", instruction: "A fechadura abre com o código enviado no dia da chegada." },
      check_out_tasks: {
        RETURN_KEYS: { is_present: false },
        THROW_TRASH: { is_present: true },
        TURN_THINGS_OFF: { is_present: true },
        ADDITIONAL_REQUESTS: { is_present: true, task_detail: "Deixe a louça lavada" },
      },
      house_manual: "O registro de gás fica embaixo da pia.",
      property_details: { listing_floor: 3, number_of_floors: 8, year_built: 2015 },
      amenities: { wifi: { is_present: true } },
      images: [
        { id: "p2", extra_medium_url: "https://a0.muscache.com/im/pictures/b.jpg", thumbnail_url: "https://a0.muscache.com/t/b.jpg", caption: "Quarto", sort_order: 2, room_id: "r1" },
        { id: "p1", extra_medium_url: "https://a0.muscache.com/im/pictures/a.jpg", caption: "Sala com vista", sort_order: 1, room_id: null },
        { id: "p3", thumbnail_url: "https://a0.muscache.com/t/c.jpg", caption: "", sort_order: 3 },
      ],
      rooms: [
        { room_number: 1, room_type: "bedroom", beds: [{ type: "queen_bed", quantity: 1 }] },
        { room_number: 0, room_type: "living_room", beds: [{ type: "sofa_bed", quantity: 1 }] },
      ],
    },
  },
};

beforeEach(() => {
  h.raw = [];
  h.calls = [];
  h.ok = true;
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("Fase 46 — listing_details → HostListing", () => {
  it("extrai Wi-Fi, check-in, tarefas, manual, andar, coordenadas, fotos e cômodos", () => {
    const host = hostListingFromChannexDetails(LISTING, DETAILS, new Date("2026-12-12T12:00:00Z"))!;
    expect(host).not.toBeNull();
    expect(host.wifiSsid).toBe("VistaMar_5G");
    expect(host.wifiPassword).toBe("praia2024");
    expect(host.checkInInstruction).toBe("A fechadura abre com o código enviado no dia da chegada.");
    expect(host.houseManual).toBe("O registro de gás fica embaixo da pia.");
    expect(host.checkoutTasks).toEqual(["Jogar o lixo fora", "Desligar luzes e aparelhos", "Deixe a louça lavada"]);
    expect(host.listingFloor).toBe(3);
    expect(host.numberOfFloors).toBe(8);
    expect([host.lat, host.lng]).toEqual([-27.5954, -48.548]);
    expect([host.street, host.city, host.zipcode]).toEqual(["Rua das Gaivotas, 120", "Florianópolis", "88000-000"]);
    // Fotos por sort_order, extra_medium_url com thumbnail_url de reserva.
    expect(host.photos.map((p) => [p.url, p.sortOrder, p.roomId])).toEqual([
      ["https://a0.muscache.com/im/pictures/a.jpg", 1, null],
      ["https://a0.muscache.com/im/pictures/b.jpg", 2, "r1"],
      ["https://a0.muscache.com/t/c.jpg", 3, null],
    ]);
    expect(host.photos[0]!.caption).toBe("Sala com vista");
    expect(host.rooms).toEqual([
      { room: "Sala de estar", beds: "1 sofá-cama" },
      { room: "Quarto 1", beds: expect.stringMatching(/^1 cama/) },
    ]);
    // Bruto guardado em raw.listing.
    expect((host.raw?.listing as { id: string }).id).toBe(LISTING);
  });

  it("aceita o nó em data.listing, data.attributes.listing ou listing; vazio ⇒ null", () => {
    const l = DETAILS.data.listing;
    expect(listingDetailsNode({ data: { attributes: { listing: l } } })).toBe(l);
    expect(listingDetailsNode({ listing: l })).toBe(l);
    expect(listingDetailsNode(null)).toBeNull();
    expect(hostListingFromChannexDetails(LISTING, { data: {} })).toBeNull();
  });

  it("o anúncio é soberano no imóvel: Wi-Fi, check-in, quartos, coordenadas e galeria ordenada", () => {
    const host = hostListingFromChannexDetails(LISTING, DETAILS)!;
    const patch = hostPropertyPatch(host, { wifi_ssid: "antiga", wifi_password: null, gallery_images: [], lat: 0, lng: 0 });
    expect(patch.wifi_ssid).toBe("VistaMar_5G");
    expect(patch.wifi_password).toBe("praia2024");
    expect(patch.checkin_instructions).toBe("A fechadura abre com o código enviado no dia da chegada.");
    expect(patch.airbnb_rooms_beds).toEqual(host.rooms);
    expect([patch.lat, patch.lng]).toEqual([-27.5954, -48.548]);
    expect((patch.gallery_images as string[])[0]).toBe("https://a0.muscache.com/im/pictures/a.jpg");
    expect(patch.hero_image_url).toBe("https://a0.muscache.com/im/pictures/a.jpg");
  });
});

describe("Fase 46 — fetchChannexListingDetails", () => {
  it("chama a ação listing_details, guarda a resposta bruta e devolve o anúncio", async () => {
    vi.stubEnv("CHANNEX_API_KEY", "test-key");
    const fetchMock = vi.fn(async () => new Response(JSON.stringify(DETAILS), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const listing = await fetchChannexListingDetails(CHANNEL, LISTING);
    expect(listing?.wifi_network).toBe("VistaMar_5G");
    const url = String((fetchMock.mock.calls[0] as unknown[])[0]);
    expect(url).toContain(`/channels/${CHANNEL}/action/listing_details?listing_id=${LISTING}`);
    expect(h.raw).toEqual([expect.objectContaining({ entity_type: "channel_listing_details", channex_id: LISTING, parent_id: CHANNEL, payload: DETAILS })]);
  });

  it("erro da Channex ou ids inválidos ⇒ null, sem gravar nada", async () => {
    vi.stubEnv("CHANNEX_API_KEY", "test-key");
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 500 })));
    expect(await fetchChannexListingDetails(CHANNEL, LISTING)).toBeNull();
    expect(await fetchChannexListingDetails("x", LISTING)).toBeNull();
    expect(await fetchChannexListingDetails(CHANNEL, "abc")).toBeNull();
    expect(h.raw).toEqual([]);
  });
});

describe("Fase 46 — update_checkout_tasks", () => {
  it("linhas do Dossiê viram o formato oficial (tipos ligados/desligados + pedidos adicionais)", () => {
    const p = buildCheckoutTasksPayload(["• Jogar o lixo fora", "2) Trancar a porta ao sair", "Deixe a louça lavada", "  "]);
    expect(p.throw_trash).toEqual({ is_present: true });
    expect(p.lock_up).toEqual({ is_present: true });
    expect(p.return_keys).toEqual({ is_present: false });
    expect(p.additional_requests).toEqual({ is_present: true, task_detail: "Deixe a louça lavada" });
    // Só as chaves oficiais, todas em snake_case minúsculo, nesta ordem.
    expect(Object.keys(p)).toEqual(["return_keys", "turn_things_off", "throw_trash", "lock_up", "gather_towels", "additional_requests"]);
    // Ida e volta: a leitura do que foi enviado devolve as mesmas tarefas.
    expect(checkoutTaskLines(p)).toEqual(["Jogar o lixo fora", "Trancar a porta ao sair", "Deixe a louça lavada"]);
    expect(buildCheckoutTasksPayload([]).additional_requests).toEqual({ is_present: false });
  });

  it("envia POST com listing_id na query e corpo só { checkout_tasks }", async () => {
    const r = await updateChannexCheckoutTasks(CHANNEL, LISTING, ["Jogar o lixo fora", "Regar as plantas"]);
    expect(r.ok).toBe(true);
    expect(h.calls).toHaveLength(1);
    const call = h.calls[0]!;
    expect(call.method).toBe("POST");
    expect(call.path).toBe(`/channels/${CHANNEL}/action/update_checkout_tasks?listing_id=${LISTING}`);
    expect(call.body).toEqual({
      checkout_tasks: {
        return_keys: { is_present: false },
        turn_things_off: { is_present: false },
        throw_trash: { is_present: true },
        lock_up: { is_present: false },
        gather_towels: { is_present: false },
        additional_requests: { is_present: true, task_detail: "Regar as plantas" },
      },
    });
    expect(Object.keys(call.body as object)).toEqual(["checkout_tasks"]);
  });

  it("objeto já pronto passa como está; recusa vira frase simples; id inválido não chama a rede", async () => {
    const obj = { lock_up: { is_present: true } };
    await updateChannexCheckoutTasks(CHANNEL, LISTING, obj);
    expect((h.calls[0]!.body as { checkout_tasks: unknown }).checkout_tasks).toBe(obj);
    h.ok = false;
    const r = await updateChannexCheckoutTasks(CHANNEL, LISTING, ["Jogar o lixo fora"]);
    expect(r.ok).toBe(false);
    expect(r.error).toBe("O Airbnb não aceitou as tarefas de check-out agora. Tente de novo em instantes.");
    expect(r.error).not.toMatch(/channex|HTTP|422/i);
    const before = h.calls.length;
    expect((await updateChannexCheckoutTasks("x", LISTING, [])).ok).toBe(false);
    expect(h.calls.length).toBe(before);
  });
});

describe("Fase 46 — Dossiê e esteira", () => {
  const base = (listingEditable: boolean): PlaybookSource =>
    ({
      property: {},
      faqs: [],
      checkout: [],
      emergency: [],
      manuals: [],
      providers: [],
      entries: [],
      listingTitle: null,
      listingFacts: [{ key: "tarefas_checkout", title: "Instruções de Check-out do Anúncio", content: "• Jogar o lixo fora" }],
      listingEditable,
    }) as unknown as PlaybookSource;
  const row = (src: PlaybookSource) => buildPlaybook(src).flatMap((s) => s.rows).find((r) => r.id === "f:checklist_de_saida_anuncio")!;

  it("tarefas do anúncio editáveis só com anúncio conectado; nunca excluíveis", () => {
    expect(row(base(true)).edit).toBe("textarea");
    expect(row(base(true)).deletable).toBe(false);
    expect(row(base(false)).edit).toBeNull();
  });

  it("salvar no Dossiê envia ao Airbnb e a escrita registra log, auditoria e reflexo no mesmo update", () => {
    const fn = readFileSync(resolve(process.cwd(), "src/lib/playbook.functions.ts"), "utf-8");
    expect(fn).toMatch(/key === LISTING_CHECKOUT_TASKS_KEY[\s\S]{0,400}pushOrRestore\(\{[^}]*checkout_tasks: cleanLines\(data\.value\)/);
    const wb = readFileSync(resolve(process.cwd(), "src/lib/listing-writeback.server.ts"), "utf-8");
    expect(wb).toContain('operation: "update_checkout_tasks"');
    expect(wb).toContain('writeAuditLog("listing-writeback-audit"');
    expect(wb).toMatch(/update\(\{ raw_settings: settings, normalized: \{ \.\.\.\(t\.normalized \?\? \{\}\), facts/);
  });

  it("listing_details é a fonte primária no onboarding e no cron (lotes de 3); nada de guest-ai", () => {
    const cl = readFileSync(resolve(process.cwd(), "src/lib/channex-listing.server.ts"), "utf-8");
    expect(cl).toMatch(/fetchHostListingPreferChannex\(args\.channelId, args\.listingId\)/);
    expect(cl).toMatch(/settleInChunks\(rows, opts\.concurrency \?\? 3/);
    expect(cl).toMatch(/fetchChannexListingDetails\(channelId, listingId\)[\s\S]{0,300}fetchAirbnbHostListingData/);
    for (const f of ["src/lib/channex-listing.server.ts", "src/lib/listing-writeback.server.ts", "src/lib/airbnb-host-api.ts"]) {
      expect(readFileSync(resolve(process.cwd(), f), "utf-8")).not.toMatch(/from "@\/lib\/guest-ai|import\("@\/lib\/guest-ai/);
    }
  });
});

describe("Fase 46 — hierarquia: API oficial soberana, página pública só enriquece", () => {
  const PUB = {
    descriptions: [],
    amenities: [],
    unavailable: [],
    latitude: -27.6,
    longitude: -48.6,
    detectedWifi: { ssid: "RedeDoTexto", password: "senhaDoTexto" },
    photos: [{ url: "https://a0.muscache.com/im/pictures/publica.jpg", caption: null }],
    checkoutTasks: ["Tarefa da página pública"],
    isGuestFavorite: true,
    categoryRatings: [
      { category: "Limpeza", rating: "4,9" },
      { category: "Localização", rating: "5,0" },
    ],
  } as unknown as PublicListing;

  it("Wi-Fi, fotos, coordenadas e instruções da API vencem os da página pública divergente", () => {
    const host = hostListingFromChannexDetails(LISTING, DETAILS)!;
    const cur = { wifi_ssid: null, wifi_password: null, gallery_images: [], lat: null, lng: null, checkout_instructions: null };
    const hostPatch = hostPropertyPatch(host, cur);
    const pubPatch = publicPropertyPatch(PUB, cur, hostPatch, host.photos.length > 0);
    const final = { ...hostPatch, ...pubPatch };
    expect(final.wifi_ssid).toBe("VistaMar_5G");
    expect(final.wifi_password).toBe("praia2024");
    expect([final.lat, final.lng]).toEqual([-27.5954, -48.548]);
    expect((final.gallery_images as string[])).not.toContain("https://a0.muscache.com/im/pictures/publica.jpg");
    expect(String(final.checkout_instructions)).not.toContain("Tarefa da página pública");
    // Já confirmado pela API (sem diferença no patch), a página pública também não toca.
    const confirmed = { ...cur, wifi_ssid: "VistaMar_5G", wifi_password: "praia2024", lat: -27.5954, lng: -48.548 };
    expect(publicPropertyPatch(PUB, confirmed, hostPropertyPatch(host, confirmed), true)).toEqual({});
  });

  it("nos fatos do Dossiê a API vence a página pública na mesma chave (tarefas de check-out)", () => {
    const host = hostListingFromChannexDetails(LISTING, DETAILS)!;
    const facts = buildListingFacts({}, {}, PUB, host);
    const tasks = facts.filter((f) => f.key === "tarefas_checkout");
    expect(tasks).toHaveLength(1);
    expect(tasks[0]!.content).toContain("Deixe a louça lavada");
    expect(tasks[0]!.content).not.toContain("Tarefa da página pública");
  });

  it("Preferido dos hóspedes e notas por quesito da página pública continuam com a API ativa", () => {
    const host = { ...hostListingFromChannexDetails(LISTING, DETAILS)!, isSuperhost: true };
    const selos = buildListingFacts({}, {}, PUB, host).filter((f) => f.key === "selos_anuncio");
    expect(selos).toHaveLength(1);
    expect(selos[0]!.content).toMatch(/Superhost/);
    expect(selos[0]!.content).toMatch(/Preferido dos hóspedes/i);
    expect(selos[0]!.content).toMatch(/Limpeza/);
    expect(selos[0]!.content).toMatch(/Localização/);
  });

  it("payload do update_checkout_tasks com as chaves oficiais em minúsculas (formato confirmado pela Channex)", () => {
    const p = buildCheckoutTasksPayload([
      "Devolver as chaves",
      "Jogar o lixo fora",
      "Desligar luzes e aparelhos",
      "Trancar a porta ao sair",
      "Juntar as toalhas usadas",
      "Texto das instruções adicionais",
    ]);
    expect(p).toEqual({
      return_keys: { is_present: true },
      turn_things_off: { is_present: true },
      throw_trash: { is_present: true },
      lock_up: { is_present: true },
      gather_towels: { is_present: true },
      additional_requests: { is_present: true, task_detail: "Texto das instruções adicionais" },
    });
    for (const k of Object.keys(p)) expect(k).toMatch(/^[a-z_]+$/);
    // Nomes antigos em maiúsculas do anúncio não voltam no envio: viram a chave oficial minúscula.
    const q = buildCheckoutTasksPayload(["Desligar luzes e aparelhos"], { TURN_OFF_APPLIANCES: { is_present: true }, THROW_TRASH_AWAY: { is_present: false } });
    expect(q.turn_things_off).toEqual({ is_present: true });
    expect(Object.keys(q).some((k) => k !== k.toLowerCase())).toBe(false);
    // Outras chaves minúsculas que o anúncio já tem continuam (fallback); aliases de chave oficial não duplicam.
    const r = buildCheckoutTasksPayload(["Retirar a roupa de cama", "Jogar o lixo fora"], { strip_beds: { is_present: false }, throw_trash_away: { is_present: true }, additional_requests: { is_present: false } });
    expect(r.strip_beds).toEqual({ is_present: true });
    expect(r.throw_trash).toEqual({ is_present: true });
    expect(r.throw_trash_away).toBeUndefined();
    expect(r.additional_requests).toEqual({ is_present: false });
    expect(Object.keys(r)).toEqual(["return_keys", "turn_things_off", "throw_trash", "lock_up", "gather_towels", "strip_beds", "additional_requests"]);
    // Ida e volta: a leitura entende as chaves minúsculas.
    expect(checkoutTaskLines(r)).toEqual(["Jogar o lixo fora", "Retirar a roupa de cama"]);
  });
});
