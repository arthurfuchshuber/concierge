import { beforeAll, beforeEach, afterAll, describe, expect, it, vi } from "vitest";

// Defeito (H5.1, R1): "Pela cidade" recusava o lugar do Google com foto, porque a foto é uma rota própria e não um https.
const h = vi.hoisted(() => ({ writes: [] as Array<{ op: string; row: Record<string, unknown> }>, trail: [] as Array<{ op: string; row: Record<string, unknown> }> }));

vi.mock("@/integrations/supabase/client.server", () => {
  const from = (table: string) => {
    const single =
      table === "properties"
        ? { owner_id: "dono" }
        : table === "city_references"
          ? { id: "novo", property_id: "22222222-2222-4222-8222-222222222222", group_id: null }
          : null;
    const q: Record<string, unknown> = {};
    for (const m of ["select", "eq", "is", "in", "order", "limit"]) q[m] = () => q;
    for (const op of ["insert", "update"]) q[op] = (row: Record<string, unknown>) => {
      // O registro de autoria (M5.2) é conferido à parte da gravação do lugar.
      (table === "audit_logs" ? h.trail : h.writes).push({ op, row });
      return q;
    };
    q["maybeSingle"] = q["single"] = async () => ({ data: single, error: null });
    q["then"] = (ok: (v: unknown) => unknown) => Promise.resolve({ data: [], error: null }).then(ok);
    return q;
  };
  return { supabaseAdmin: { from } };
});
vi.mock("@/lib/maps.functions", () => ({ fetchPlaceDetails: async () => null, generateCityReferencesFromMaps: vi.fn() }));

import {
  parseAddManualCityReference,
  parseUpdateCityReference,
  runAddManualCityReference,
  runUpdateCityReference,
} from "@/lib/city-references.functions";
import { placePhotoUrl } from "@/lib/place-photo-sign";

const NAME = "places/ChIJabc_123-x/photos/AUy1_foto-9";
const EXT = "https://a0.muscache.com/im/x.jpg?im_w=720";
const PROP = "22222222-2222-4222-8222-222222222222";
const ID = "11111111-1111-4111-8111-111111111111";
const ctx = { userId: "dono", supabase: { rpc: async () => ({ data: false }) } } as never;
// A mesma carga que a tela envia ao escolher um lugar na busca.
const add = (image_url: string | null) => ({
  city_label: "Foz do Iguaçu", state: "PR", country: "BR", type: "bar", category: "Bares", name: "Bar X", place_id: "ChIJabc_123-x",
  note: null, rating: 4.5, user_ratings_total: 10, image_url, maps_url: "https://maps.google.com/?cid=1", opening_hours: null,
  lat: -25.5, lng: -54.5, propertyId: PROP,
});
const edit = (patch: Record<string, unknown>) => ({ id: ID, patch });

const before = process.env["GUEST_PASS_SECRET"];
beforeAll(() => void (process.env["GUEST_PASS_SECRET"] = "segredo-de-teste"));
afterAll(() => {
  if (before === undefined) delete process.env["GUEST_PASS_SECRET"];
  else process.env["GUEST_PASS_SECRET"] = before;
});
beforeEach(() => void (h.writes.length = h.trail.length = 0));

describe("Pela cidade: foto do lugar", () => {
  it("lugar com a foto que a busca do Google devolve é adicionado com ela", async () => {
    const url = placePhotoUrl(NAME, 1200);
    expect(await runAddManualCityReference(parseAddManualCityReference(add(url)), ctx)).toEqual({ id: "novo" });
    expect(h.writes).toHaveLength(1);
    expect(h.writes[0]).toMatchObject({ op: "insert", row: { image_url: url, name: "Bar X", property_id: PROP } });
    expect(h.trail).toEqual([
      {
        op: "insert",
        row: {
          action: "city_references.create", user_id: "dono", entity_type: "city_references", entity_id: "novo",
          metadata: { property_id: PROP, source: "manual" },
        },
      },
    ]);
  });

  it.each([EXT, null])("foto externa ou ausente continua igual (%s)", async (url) => {
    await runAddManualCityReference(parseAddManualCityReference(add(url)), ctx);
    expect(h.writes[0].row["image_url"]).toBe(url);
  });

  it("rota sem assinatura ou com assinatura falsa: o lugar entra sem foto", async () => {
    const bare = `/api/public/place-photo?name=${encodeURIComponent(NAME)}&w=800`;
    for (const url of [bare, `${bare}&sig=${"A".repeat(32)}`]) {
      h.writes.length = 0;
      await runAddManualCityReference(parseAddManualCityReference(add(url)), ctx);
      expect(h.writes[0].row).toMatchObject({ name: "Bar X", image_url: null });
    }
  });

  it("editar: rota assinada é gravada; sem assinatura mantém a foto guardada e salva o resto", async () => {
    const url = placePhotoUrl(NAME, 800);
    await runUpdateCityReference(parseUpdateCityReference(edit({ image_url: url })), { ...(ctx as object), supabase: admin } as never);
    expect(h.writes[0].row).toEqual({ image_url: url });
    h.writes.length = 0;
    const bare = `/api/public/place-photo?name=${encodeURIComponent(NAME)}`;
    await runUpdateCityReference(parseUpdateCityReference(edit({ image_url: bare, note: "oi" })), { ...(ctx as object), supabase: admin } as never);
    expect(h.writes[0].row).toEqual({ note: "oi" });
  });

  it("limpar a foto continua possível", async () => {
    await runUpdateCityReference(parseUpdateCityReference(edit({ image_url: null })), { ...(ctx as object), supabase: admin } as never);
    expect(h.writes[0].row).toEqual({ image_url: null });
  });

  it.each([
    "/api/public/place-photo",
    `/api/public/place-photo-x?name=${NAME}`,
    "/api/public/place-photo?name=../../x",
    `/api/public/place-photo?name=${NAME}#x`,
    `//site.example/api/public/place-photo?name=${NAME}`,
    "/admin/guias",
    "http://site.example/x.jpg",
    "javascript:alert(1)",
  ])("endereço indevido segue recusado: %s", (url) => {
    expect(() => parseAddManualCityReference(add(url))).toThrow();
    expect(() => parseUpdateCityReference(edit({ image_url: url }))).toThrow();
  });

  it("o link do mapa não aceita a rota de foto", () => {
    expect(() => parseUpdateCityReference(edit({ maps_url: placePhotoUrl(NAME, 800) }))).toThrow();
  });
});

const admin = { rpc: async () => ({ data: true }) };
