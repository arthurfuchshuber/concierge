import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

/** H5.2 Onda 1J: foto no cabeçalho da conversa de passagem (L6) com o hook de verdade e getPropertyCovers simulado. */
const serverCalls: string[][] = [];
type Mode = "ok" | "fail" | "none" | "bad" | "badMain" | "reverse";
let mode: Mode = "ok";
const COVERS_FN = vi.hoisted(() => Symbol("covers"));
const h = vi.hoisted(() => ({ conv: {} as Record<string, unknown> }));
vi.mock("@/lib/property-covers.functions", () => ({ getPropertyCovers: COVERS_FN }));
vi.mock("@/lib/auth-user-sync", () => ({ currentAuthUserIdSync: () => "u1" }));
vi.mock("@/lib/active-account-sync", () => ({ activeAccountIdSync: () => null }));
vi.mock("@/hooks/useImpersonation", () => ({ useImpersonation: () => ({ impersonation: null }) }));
vi.mock("@/hooks/useMyPermissions", () => ({ useMyPermissions: () => ({ can: () => true, isOwner: true }) }));
const named = vi.hoisted(() => (prefix: string) => new Proxy({}, { has: () => true, get: (_t, k) => (k === "then" || k === "__esModule" ? undefined : `${prefix}:${String(k)}`) }));
vi.mock("@/integrations/supabase/client", () => {
  const ch: Record<string, unknown> = {};
  ch.on = () => ch;
  ch.subscribe = () => ch;
  return {
    supabase: {
      channel: () => ch,
      removeChannel: () => {},
      auth: { getUser: async () => ({ data: { user: { id: "u1" } } }) },
      storage: { from: () => ({}) },
      from: () => ({}),
    },
  };
});
vi.mock("@/lib/handoff.functions", () => named("handoff"));
vi.mock("@/lib/atendimento.functions", () => named("atd"));
vi.mock("@/lib/chat-attachments.functions", () => named("att"));
vi.mock("@/lib/guide-tag-items.functions", () => named("tag"));
vi.mock("@/lib/translate.functions", () => named("tr"));
vi.mock("@/lib/whatsapp.functions", () => named("wa"));
vi.mock("@tanstack/react-start", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-start")>()),
  useServerFn: (fn: unknown) => {
    if (fn === COVERS_FN) {
      return async ({ data }: { data: { propertyIds: string[] } }) => {
        serverCalls.push(data.propertyIds);
        if (mode === "fail") throw new Error("capas fora do ar");
        return data.propertyIds.map((id) => ({
          propertyId: id,
          cover:
            mode === "none"
              ? null
              : { url: mode === "bad" || mode === "badMain" ? "" : `https://img/${id}.jpg`, kind: "signed", expiresAt: new Date(Date.now() + 15 * 60_000).toISOString() },
          alternatives: mode === "badMain" ? [{ url: `https://img/${id}-alt.jpg`, kind: "signed", expiresAt: new Date(Date.now() + 15 * 60_000).toISOString() }] : [],
        }));
      };
    }
    if (fn === "handoff:getHandoffConversation") return async () => h.conv;
    return async () => [];
  },
}));

import { ConversationView } from "@/components/handoff/ConversationView";

let seq = 0;
let T = "";
const P = () => `${T}prop`;
const data = (propertyId: string | null) => ({
  conversation: {
    id: "c1", property_id: propertyId, guest_session_id: "s1", guest_name: "Hóspede", status: "needs_human",
    ai_paused: true, assigned_to: null, last_message_at: null, created_at: new Date().toISOString(),
    properties: propertyId ? { id: propertyId, name: "Casa X", owner_id: "o1", owner_contact_id: null, slug: "x", city: "C" } : null,
  },
  messages: [],
  guestDetails: null,
});
const imgs = () => Array.from(document.body.querySelectorAll("img")).map((i) => i.getAttribute("src")).filter((s) => s?.startsWith("https://img/"));
function mount(propertyId: string | null | "auto" = "auto") {
  T = `t${++seq}`;
  h.conv = data(propertyId === "auto" ? P() : propertyId);
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const ui = (id: string) => (
    <QueryClientProvider client={qc}>
      <ConversationView conversationId={id} myUserId="u1" layout="mobile" onBack={() => {}} />
    </QueryClientProvider>
  );
  return { qc, ui, ...render(ui("c1")) };
}

afterEach(() => {
  cleanup();
  serverCalls.length = 0;
  mode = "ok";
});

describe("Conversa de passagem: foto do cabeçalho", () => {
  it("O-UI-1/2 só pede depois da conversa carregada, UM pedido com o id do imóvel, e mostra a foto", async () => {
    mount();
    expect(serverCalls).toHaveLength(0);
    await waitFor(() => expect(imgs()).toContain(`https://img/${P()}.jpg`));
    expect(serverCalls).toEqual([[P()]]);
  });

  it("O-UI-7/8 conversa sem imóvel não consulta capas", async () => {
    mount(null);
    await act(async () => { await new Promise((r) => setTimeout(r, 300)); });
    expect(serverCalls).toHaveLength(0);
    expect(imgs()).toHaveLength(0);
  });

  it("O-UI-9 principal inválida e alternativa válida: mostra a alternativa", async () => {
    mode = "badMain";
    mount();
    await waitFor(() => expect(imgs()).toContain(`https://img/${P()}-alt.jpg`));
  });

  it.each(["fail", "none", "bad"] as const)("O-UI-3/11 capas '%s': sem foto, conversa renderizada", async (m) => {
    mode = m;
    mount();
    await waitFor(() => expect(serverCalls.length).toBeGreaterThan(0));
    await act(async () => { await new Promise((r) => setTimeout(r, 100)); });
    expect(imgs()).toHaveLength(0);
    expect(screen.getAllByText(/Hóspede/).length).toBeGreaterThan(0);
  });

  it("O-UI-5 rerender com a mesma conversa não pede de novo", async () => {
    const { rerender, ui } = mount();
    await waitFor(() => expect(serverCalls).toHaveLength(1));
    rerender(ui("c1"));
    await act(async () => { await new Promise((r) => setTimeout(r, 100)); });
    expect(serverCalls).toHaveLength(1);
  });

  it("O-UI-4 trocar de conversa para outro imóvel não mostra a foto da anterior", async () => {
    const { rerender, ui, qc } = mount();
    const first = P();
    await waitFor(() => expect(imgs()).toContain(`https://img/${first}.jpg`));
    h.conv = data(`${first}-outra`);
    rerender(ui("c2"));
    await waitFor(() => expect(imgs()).toContain(`https://img/${first}-outra.jpg`));
    expect(imgs()).not.toContain(`https://img/${first}.jpg`);
    qc.clear();
  });

  const headerOnCover = () => !!document.body.querySelector("div.bg-secondary\\/60.relative.shrink-0");

  it("O-UI-6 estados visuais: carregando = sem capa, disponível = com capa, todas as imagens falham = volta a sem capa", async () => {
    mount();
    expect(headerOnCover()).toBe(false);
    await waitFor(() => expect(imgs()).toContain(`https://img/${P()}.jpg`));
    expect(headerOnCover()).toBe(true);
    for (const i of Array.from(document.body.querySelectorAll("img")).filter((x) => x.getAttribute("src")?.startsWith("https://img/"))) {
      fireEvent.error(i);
    }
    await waitFor(() => expect(headerOnCover()).toBe(false));
    expect(imgs()).toHaveLength(0);
    expect(screen.getAllByText(/Hóspede/).length).toBeGreaterThan(0);
  });

  it("O-UI-6b falha da primeira imagem com alternativa válida segue com capa", async () => {
    mode = "badMain";
    mount();
    await waitFor(() => expect(imgs()).toContain(`https://img/${P()}-alt.jpg`));
    expect(headerOnCover()).toBe(true);
  });

  it("O-UI-6c o índice de falhas de um conjunto não contamina o conjunto novo (sem falso esgotado)", async () => {
    const { rerender, ui } = mount();
    const first = P();
    await waitFor(() => expect(imgs()).toContain(`https://img/${first}.jpg`));
    for (const i of Array.from(document.body.querySelectorAll("img")).filter((x) => x.getAttribute("src")?.startsWith("https://img/"))) {
      fireEvent.error(i);
    }
    await waitFor(() => expect(headerOnCover()).toBe(false));
    h.conv = data(`${first}-novo`);
    rerender(ui("c3"));
    await waitFor(() => expect(imgs()).toContain(`https://img/${first}-novo.jpg`));
    expect(headerOnCover()).toBe(true);
  });
});
