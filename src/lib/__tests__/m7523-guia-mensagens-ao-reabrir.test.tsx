/**
 * M7.5.23 etapa 2a: o chat do guia mostra, ao reabrir, o que chegou com ele fechado.
 * Componente real; só a rede é simulada (com o mesmo filtro `created_at > since` da rota).
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/translate.functions", () => ({
  translateMessage: async () => ({ translated: "" }),
}));
vi.mock("@/lib/guest-pass-client", () => ({ ensureGuidePass: async () => null }));
vi.mock("@/components/GuestNotificationsPrompt", () => ({ GuestNotificationsPrompt: () => null }));
vi.mock("@/components/GuideAccessGate", () => ({ readAccessRecord: () => null }));

import { GuideAiChat } from "@/components/GuideAiChat";
import { GUIDE_CHAT_OPEN_EVENT } from "@/lib/guide-chat-event";
import { GUIDE_LIVE_EVENT } from "@/lib/guide-live";
import {
  closeTurn,
  laterCursor,
  mergeServerMessages,
  restoreCursor,
  sinceParam,
  type SyncedMsg,
} from "@/lib/guide-chat-sync";

const THREAD = "guide-chat-thread:casa";
const T = Date.parse("2026-12-20T12:00:00.000Z");
const at = (s: number) => new Date(T + s * 1000).toISOString();
type Row = { id: string; role: string; senderType: string; content: string; createdAt: string };
const row = (
  id: string,
  senderType: "human" | "ai" | "guest",
  content: string,
  s: number,
): Row => ({
  id,
  role: senderType === "guest" ? "user" : "assistant",
  senderType,
  content,
  createdAt: at(s),
});

let rows: Row[] = [];
let failPoll = false;
let duringTurn: (() => void) | null = null;
let sinces: (string | null)[] = [];

const cache = (messages: unknown[], extra: object = {}) =>
  localStorage.setItem(THREAD, JSON.stringify({ conversationId: "c1", messages, ...extra }));
const saved = () =>
  JSON.parse(localStorage.getItem(THREAD) ?? "{}") as { cursor?: string; messages: SyncedMsg[] };
const count = (text: string) => screen.queryAllByText(text).length;
const settle = (ms = 60) => act(() => new Promise<void>((r) => setTimeout(r, ms)));
const pollNow = async () => {
  act(() => void window.dispatchEvent(new Event(GUIDE_LIVE_EVENT)));
  await settle();
};
const openGuide = async () => {
  render(<GuideAiChat slug="casa" propertyName="Casa" suppressNudge />);
  act(() => void window.dispatchEvent(new CustomEvent(GUIDE_CHAT_OPEN_EVENT, { detail: {} })));
  await settle();
};
const ask = async (text: string) => {
  const field = screen.getByLabelText("Mensagem para o concierge");
  fireEvent.change(field, { target: { value: text } });
  fireEvent.keyDown(field, { key: "Enter" });
  await waitFor(() => expect(count(`R:${text}`)).toBeGreaterThan(0), { timeout: 4000 });
};

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem("guide-chat-session:casa", "0".repeat(36));
  rows = [];
  failPoll = false;
  duringTurn = null;
  sinces = [];
  Element.prototype.scrollTo ??= () => {};
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    if (init?.method !== "POST") {
      const since = new URL(url, "http://x").searchParams.get("since");
      sinces.push(since);
      if (failPoll) return new Response("{}", { status: 500 });
      const messages = rows
        .filter((m) => !since || Date.parse(m.createdAt) > Date.parse(since))
        .slice(0, 50);
      return Response.json({ humanMode: false, messages });
    }
    const { message } = JSON.parse(String(init.body)) as { message: string };
    const s = rows.length * 10 + 100;
    rows.push(row(`g${s}`, "guest", message, s));
    duringTurn?.();
    rows.push(row(`a${s}`, "ai", `R:${message}`, s + 5));
    const done = {
      type: "done",
      conversationId: "c1",
      reply: `R:${message}`,
      guestMessageAt: at(s),
    };
    return new Response(`data: ${JSON.stringify(done)}\n\n`, {
      headers: { "Content-Type": "text/event-stream" },
    });
  });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const OLD = {
  role: "assistant",
  content: "Antiga",
  id: "h0",
  createdAt: at(0),
  senderType: "human",
};

describe("tela do guia", () => {
  it("T1: equipe e IA escreveram com o guia fechado ⇒ aparece ao reabrir, uma vez", async () => {
    cache([OLD], { cursor: at(0) });
    rows = [
      row("h0", "human", "Antiga", 0),
      row("h1", "human", "Da equipe", 60),
      row("a1", "ai", "Da IA", 90),
    ];
    await openGuide();
    await pollNow();
    expect([count("Antiga"), count("Da equipe"), count("Da IA")]).toEqual([1, 1, 1]);
    expect(saved().cursor).toBe(at(90));
    cleanup();
    await openGuide();
    expect([count("Antiga"), count("Da equipe"), count("Da IA")]).toEqual([1, 1, 1]);
  });

  it("T2: cache antigo sem cursor usa o horário das mensagens; sem horário nenhum, não traz o histórico", async () => {
    cache([OLD, { role: "assistant", content: "Já vista" }]);
    rows = [row("a1", "ai", "Já vista", 30), row("h1", "human", "Perdida", 60)];
    await openGuide();
    expect([count("Já vista"), count("Perdida")]).toEqual([1, 1]);
    cleanup();
    cache([{ role: "assistant", content: "Sem horário" }]);
    await openGuide();
    expect([count("Sem horário"), count("Perdida")]).toEqual([1, 0]);
  });

  it("T3/T4/T7: resposta sem duplicar, relógio adiantado e equipe escrevendo durante o envio", async () => {
    // O relógio de quem roda o teste está à frente dos horários do servidor simulado (20/12/2026).
    duringTurn = () => rows.push(row("h7", "human", "No meio", 102));
    await openGuide();
    await ask("Oi");
    await settle();
    await pollNow();
    expect([count("R:Oi"), count("No meio")]).toEqual([1, 1]);
    rows.push(row("h8", "human", "Depois", 200));
    await pollNow();
    expect([count("R:Oi"), count("No meio"), count("Depois")]).toEqual([1, 1, 1]);
    expect(saved().messages.find((m) => m.content === "R:Oi")?.id).toBe("a100");
    expect(sinces.at(-1)).toBe(at(103));
  }, 10_000);

  it("T6: busca com falha não avança o cursor; a próxima traz a mensagem", async () => {
    cache([OLD], { cursor: at(0) });
    rows = [row("h1", "human", "Da equipe", 60)];
    failPoll = true;
    await openGuide();
    expect(count("Da equipe")).toBe(0);
    expect(saved().cursor).toBe(at(0));
    failPoll = false;
    await pollNow();
    expect(count("Da equipe")).toBe(1);
  });

  it("B8: resposta descartada pelo servidor (vazia) não cria balão", async () => {
    vi.stubGlobal("fetch", async (_: string, init?: RequestInit) => {
      if (init?.method !== "POST") return Response.json({ humanMode: false, messages: [] });
      const done = { type: "done", conversationId: "c1", reply: "", guestMessageAt: at(1) };
      return new Response(`data: ${JSON.stringify(done)}\n\n`, {
        headers: { "Content-Type": "text/event-stream" },
      });
    });
    await openGuide();
    const field = screen.getByLabelText("Mensagem para o concierge");
    fireEvent.change(field, { target: { value: "Oi" } });
    fireEvent.keyDown(field, { key: "Enter" });
    await waitFor(() => expect(saved().messages?.[0]?.content).toBe("Oi"), { timeout: 4000 });
    await settle();
    expect(document.querySelectorAll(".prose")).toHaveLength(0);
    expect(count("Oi")).toBe(1);
  }, 10_000);

  it("T5: segunda mensagem gravada no mesmo instante da última recebida não se perde", async () => {
    cache([OLD], { cursor: at(0) });
    rows = [row("h0", "human", "Antiga", 0), row("h0b", "human", "Mesmo instante", 0)];
    await openGuide();
    expect([count("Antiga"), count("Mesmo instante")]).toEqual([1, 1]);
  });
});

describe("mais mensagens do que cabem em uma página", () => {
  it.each([
    ["120 dentro do recuo de 2 s", 0.01],
    ["120 espalhadas, com repetição entre as páginas", 0.5],
  ])("%s ⇒ todas aparecem em uma busca, uma vez e em ordem", async (_, step) => {
    cache([OLD], { cursor: at(0) });
    // Metade é do próprio hóspede: não vira balão, mas ocupa a página.
    rows = Array.from({ length: 120 }, (_, i) =>
      row(`m${i}`, i % 2 ? "human" : "guest", `Nº ${i}.`, 10 + i * step),
    );
    await openGuide();
    await settle(150); // bem antes da próxima busca periódica (3 s)
    expect(screen.getAllByText(/^Nº \d+\.$/).map((e) => e.textContent)).toEqual(
      rows.filter((r) => r.senderType === "human").map((r) => r.content),
    );
    expect(saved().cursor).toBe(rows.at(-1)!.createdAt);
  });
});

describe("rota do guia", () => {
  it("devolve o horário oficial da mensagem do hóspede em todas as respostas e no evento final", () => {
    const src = readFileSync(
      path.resolve(__dirname, "../../routes/api/public/guide-chat.ts"),
      "utf8",
    );
    expect(src).toContain("const guestMessageAt = guestMsg?.created_at ?? null;");
    expect(
      src.match(/JSON\.stringify\(\{ conversationId, reply: .*guestMessageAt \}\)/g),
    ).toHaveLength(3);
    expect(src).toContain("guestMessageAt: payload.guestMessageAt ?? null,");
  });
});

describe("regras de sincronização", () => {
  it("cursor nunca volta, ignora valor inválido e a busca recua 2 s", () => {
    expect(laterCursor(at(5), at(1))).toBe(at(5));
    expect(laterCursor(at(5), at(9))).toBe(at(9));
    expect(laterCursor(at(5), "x")).toBe(at(5));
    expect(laterCursor(undefined, null)).toBeUndefined();
    expect(restoreCursor("x", [])).toBeUndefined();
    expect(sinceParam(at(5))).toBe(at(3));
  });

  it("duas respostas de mesmo texto casam uma a uma; mensagem do hóspede não vira balão", () => {
    const shown: SyncedMsg[] = [{ role: "assistant", content: "Ok" }];
    const r = mergeServerMessages(shown, [
      row("a1", "ai", "Ok", 1),
      row("a2", "ai", "Ok", 2),
      row("g1", "guest", "Oi", 3),
      row("a3", "ai", "  ", 4),
    ]);
    expect(r.messages.map((m) => m.id)).toEqual(["a1", "a2"]);
    expect(r.added.map((m) => m.id)).toEqual(["a2"]);
  });

  it("fala da equipe com o mesmo texto de uma resposta exibida continua aparecendo", () => {
    const r = mergeServerMessages(
      [{ role: "assistant", content: "Ok" } as SyncedMsg],
      [row("h1", "human", "Ok", 1)],
    );
    expect(r.messages).toHaveLength(2);
  });

  it("resposta que a busca trouxe antes de o envio terminar não aparece duas vezes", () => {
    const base: SyncedMsg[] = [
      { role: "user", content: "Oi" },
      { role: "assistant", content: "Olá" },
    ];
    const arrived: SyncedMsg[] = [
      { role: "assistant", content: "Olá", id: "a1", senderType: "ai" },
    ];
    expect(closeTurn(base, arrived)).toEqual([base[0], arrived[0]]);
    const next: SyncedMsg[] = [{ role: "user", content: "E o wifi?" }];
    expect(closeTurn(base, next)).toEqual([...base, ...next]);
  });
});
