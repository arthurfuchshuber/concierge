import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

/** FASE 58 (19/12/2026): etiqueta de origem em cada balão (Airbnb, Guia, WhatsApp) e "Nota Interna" nas notas. */
const serverCalls: string[][] = [];
type Mode = "ok" | "fail" | "none" | "bad" | "badMain" | "reverse";
let mode = "ok" as Mode;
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
import { MessageOriginTag, messageOriginOf } from "@/components/handoff/MessageOriginTag";

const now = Date.now();
const at = (min: number) => new Date(now - min * 60_000).toISOString();
const m = (id: string, conversation_id: string, min: number, extra: Record<string, unknown> = {}) => ({
  id, conversation_id, role: "user", content: `texto ${id}`, sender_type: "guest", sender_user_id: null,
  is_internal_note: false, created_at: at(min), edited_at: null, attachment_path: null, attachment_type: null,
  attachment_mime: null, attachment_duration_ms: null, attachment_size_bytes: null, attachment_name: null,
  attachment_transcript: null, delivery_status: null, channel: null, ...extra,
});

function mount() {
  h.conv = {
    conversation: {
      id: "c-airbnb", property_id: "p1", guest_session_id: "airbnb:thread-1", guest_name: "Lucas", status: "needs_human",
      ai_paused: true, assigned_to: null, last_message_at: at(1), created_at: at(300),
      properties: { id: "p1", name: "Casa X", owner_id: "o1", owner_contact_id: null, slug: "x", city: "C" },
    },
    messages: [
      m("m-airbnb", "c-airbnb", 60, { channel: "airbnb" }),
      // sem channel: herda a sessão da PRÓPRIA conversa (guia), não a da conversa aberta (Airbnb)
      m("m-guide-ai", "c-guide", 50, { sender_type: "ai", role: "assistant" }),
      m("m-guide", "c-guide", 40, { channel: "web" }),
      m("m-wa", "c-wa", 30, { channel: "whatsapp", sender_type: "human", sender_user_id: "u1", role: "assistant" }),
      m("m-note", "c-airbnb", 20, { is_internal_note: true, sender_type: "human", sender_user_id: "u1", channel: "web" }),
    ],
    guestDetails: null,
    sessionByConversation: { "c-airbnb": "airbnb:thread-1", "c-guide": "guide-sess-1", "c-wa": "whatsapp:5511" },
  };
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <ConversationView conversationId="c-airbnb" myUserId="u1" layout="desktop" onBack={() => {}} />
    </QueryClientProvider>,
  );
}

const tagOf = (text: string) => {
  const bubble = (screen.getAllByText(text).map((e) => e.closest("div.rounded-2xl")).find(Boolean) ?? null) as HTMLElement | null;
  return bubble?.querySelector("[data-origin] [data-origin-text]")?.textContent ?? null;
};

afterEach(() => cleanup());

describe("Fase 58: etiqueta de origem nos balões", () => {
  it("cada balão mostra o canal por onde a mensagem passou, junto do horário", async () => {
    mount();
    await waitFor(() => expect(screen.getByText("texto m-airbnb")).toBeTruthy());
    expect(tagOf("texto m-airbnb")).toBe("Airbnb");
    expect(tagOf("texto m-guide-ai")).toBe("Guia");
    expect(tagOf("texto m-guide")).toBe("Guia");
    expect(tagOf("texto m-wa")).toBe("WhatsApp");
  });

  it("a nota interna vira balão na ordem da conversa com a etiqueta Nota Interna, e segue na janela de notas", async () => {
    mount();
    await waitFor(() => expect(screen.getAllByText("texto m-note").length).toBeGreaterThan(0));
    expect(tagOf("texto m-note")).toBe("Nota Interna");
    const order = Array.from(document.querySelectorAll("div.rounded-2xl [data-origin]")).map((e) => e.getAttribute("data-origin"));
    expect(order).toEqual(["airbnb", "guide", "guide", "whatsapp", "note"]);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Ver" }));
    });
    await waitFor(() =>
      expect(Array.from(document.querySelectorAll('[data-origin="note"] [data-origin-text]')).length).toBeGreaterThanOrEqual(2),
    );
  });

  it("regra pura e a etiqueta isolada", () => {
    expect(messageOriginOf({ is_internal_note: true, channel: "airbnb" }, "airbnb:x")).toBe("note");
    expect(messageOriginOf({ channel: "web" }, "airbnb:x")).toBe("guide");
    expect(messageOriginOf({ channel: null }, "airbnb:x")).toBe("airbnb");
    expect(messageOriginOf({ channel: null }, "whatsapp:55")).toBe("whatsapp");
    expect(messageOriginOf({ channel: null }, null)).toBe("guide");
    for (const [o, t] of [["airbnb", "Airbnb"], ["guide", "Guia"], ["whatsapp", "WhatsApp"], ["note", "Nota Interna"]] as const) {
      const { container, unmount } = render(<MessageOriginTag origin={o} />);
      expect(container.querySelector("[data-origin-text]")?.textContent).toBe(t);
      unmount();
    }
  });
});
