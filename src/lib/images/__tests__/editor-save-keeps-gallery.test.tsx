// @vitest-environment jsdom
/**
 * Abrir e salvar um imóvel com 67 fotos nunca corta a galeria. Roda a TELA real do guia (só rede e sessão são de mentira),
 * captura o que ela envia ao salvar e passa esse envio pela validação e pela rotina de gravação reais do servidor.
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ComponentType } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const ID = "11111111-1111-4111-8111-111111111111";
const GALLERY = Array.from({ length: 67 }, (_, i) => `https://a0.muscache.com/im/pictures/foto-${i}.jpeg`);
const h = vi.hoisted(() => ({ sent: [] as unknown[], row: {} as Record<string, unknown>, updates: [] as Array<Record<string, unknown>> }));

vi.mock("@tanstack/react-router", async (orig) => ({
  ...(await orig<typeof import("@tanstack/react-router")>()),
  createFileRoute: () => (options: object) => ({ options, useParams: () => ({ id: ID }), useSearch: () => ({}) }),
  useNavigate: () => () => undefined,
  Link: () => null,
}));
vi.mock("@tanstack/react-start", async (orig) => ({
  ...(await orig<typeof import("@tanstack/react-start")>()),
  useServerFn: (fn: unknown) => fn,
}));
const none = vi.hoisted(() => async () => null);
vi.mock("@/lib/maps.functions", () => ({ enrichFromMapsLink: none, searchPlacesForRec: none }));
vi.mock("@/lib/city-references.functions", () => ({
  generateCityReferences: none, listCityReferences: none, addManualCityReference: none, updateCityReference: none,
  bulkDeleteCityReferences: none, renameCityReferenceCategory: none,
}));
vi.mock("@/lib/stakeholders.functions", () => ({ listActivePropertyOwnersForSelect: none, listProvidersForProperty: none }));
vi.mock("@/lib/poi-engagement.functions", () => ({ getPropertyPoiCounts: none, getMarketplaceClicks: none }));
vi.mock("@/lib/poi-taxonomy.functions", () => ({ reorderPoiCategories: none }));
vi.mock("@/lib/sigma-recommendations.functions", () => ({ getMyPropertySigmaState: none }));
vi.mock("@/components/admin/TagPicker", () => ({ TagPicker: () => null, useTaxonomy: () => ({ data: undefined }), TAXONOMY_QUERY_KEY: ["t"] }));
vi.mock("@/components/admin/SigmaImportButton", () => ({ SigmaImportButton: () => null, SigmaActiveBanner: () => null, SaveAsSigmaPackButton: () => null }));
vi.mock("@/components/admin/LinkGuidesDialog", () => ({ LinkGuidesButton: () => null }));
vi.mock("@/components/ds/PropertyCover", () => ({ PropertyCover: () => null, FOOT_BTN_PRIMARY: "", FOOT_BTN_SECONDARY: "" }));
vi.mock("@/hooks/useSubscription", () => ({ useSubscription: () => ({ info: { features: { customBrand: true } } }) }));
vi.mock("@/hooks/useCityReferencesRealtime", () => ({ useCityReferencesRealtime: () => undefined }));
vi.mock("@/hooks/useRealtimeInvalidate", () => ({ useRealtimeInvalidate: () => undefined }));
vi.mock("@/hooks/usePresence", () => ({ usePresence: () => ({ others: [] }), useLiveState: () => undefined }));
vi.mock("@/hooks/useIsAdmin", () => ({ useIsAdmin: () => ({ isAdmin: false }) }));
vi.mock("@/hooks/useGuidePreviewUrl", () => ({ useGuidePreviewUrl: () => null }));
vi.mock("@/lib/permissions/useAccess", () => ({ useAccess: () => ({ loading: false, allowed: true }) }));
vi.mock("@/integrations/supabase/client", () => {
  const channel = { on: () => channel, subscribe: () => channel };
  return { supabase: { channel: () => channel, removeChannel: async () => undefined } };
});

// Servidor: só o banco, o plano e a permissão são de mentira.
vi.mock("@/lib/permissions/permission.enforce.server", () => ({ enforce: async () => undefined }));
vi.mock("@/lib/plan-guard.server", () => ({ resolveEffectivePlan: async () => ({ features: { customBrand: true } }) }));
const db = vi.hoisted(() => ({
  from: () => {
    const q: Record<string, unknown> = {};
    for (const k of ["select", "eq", "order", "delete", "insert", "in"]) q[k] = () => q;
    q["update"] = (patch: Record<string, unknown>) => {
      h.updates.push(patch);
      Object.assign(h.row, patch);
      return q;
    };
    q["maybeSingle"] = async () => ({ data: h.row, error: null });
    q["then"] = (ok: (v: unknown) => unknown) => Promise.resolve({ data: [], error: null }).then(ok);
    return q;
  },
  rpc: async () => ({ data: null, error: null }),
}));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: db }));
vi.mock("@/lib/properties.functions", async (orig) => ({
  ...(await orig<typeof import("@/lib/properties.functions")>()),
  getMyProperty: async () => ({
    property: structuredClone(h.row), manual: [], recommendations: [], emergency: [], faqs: [], checkout: [],
  }),
  upsertProperty: async ({ data }: { data: unknown }) => {
    h.sent.push(structuredClone(data));
    return { id: ID };
  },
}));

import { parseUpsertProperty, runUpsertProperty } from "@/lib/properties.functions";
import { Route } from "@/routes/_authenticated/admin.properties.$id";

// O jsdom não tem estes dois recursos do navegador.
vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
Element.prototype.scrollTo = () => undefined;

beforeEach(() => {
  h.sent.length = 0;
  h.updates.length = 0;
  h.row = {
    id: ID, owner_id: "dono", owner_contact_id: ID, name: "Casa", slug: "casa", hero_image_url: GALLERY[0], gallery_images: [...GALLERY],
    theme_images: {}, marketplace_links: [{ label: "Passeio", url: "https://loja.example/p", description: "" }],
  };
});
afterEach(cleanup);

describe("abrir e salvar sem tocar nas fotos", () => {
  it("a tela não envia nenhum campo de foto e as 67 fotos continuam no imóvel", async () => {
    const Page = (Route as unknown as { options: { component: ComponentType } }).options.component;
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <Page />
      </QueryClientProvider>,
    );
    fireEvent.click((await screen.findAllByText("Marketplace"))[0]!);
    fireEvent.click(document.querySelector('[aria-expanded="false"]')!); // abre a seção dos links
    const title = await screen.findByDisplayValue("Passeio");
    await new Promise((r) => setTimeout(r, 20)); // a tela só passa a salvar sozinha depois de terminar de carregar
    fireEvent.change(title, { target: { value: "Passeio de barco" } });
    await waitFor(() => expect(h.sent).toHaveLength(1), { timeout: 4000 });

    expect(JSON.stringify(h.sent[0])).not.toMatch(/muscache|gallery_images|hero_image_url|theme_images/);
    await runUpsertProperty(parseUpsertProperty(h.sent[0]), { userId: "dono", supabase: db } as never);
    expect(h.updates).toHaveLength(1);
    expect(Object.keys(h.updates[0]!)).toEqual(["marketplace_links"]);
    expect(h.row["marketplace_links"]).toMatchObject([{ label: "Passeio de barco" }]);
    expect(h.row["gallery_images"]).toEqual(GALLERY);
  });

  it("pela API: sem a galeria no pedido ela fica como está; com mais de 4 fotos o pedido é recusado, nunca cortado", () => {
    const property = { name: "Casa", slug: "casa", owner_contact_id: ID };
    expect(parseUpsertProperty({ id: ID, property }).property!.gallery_images).toBeUndefined();
    expect(() => parseUpsertProperty({ id: ID, property: { ...property, gallery_images: GALLERY } })).toThrow("Não foi possível salvar");
  });
});
