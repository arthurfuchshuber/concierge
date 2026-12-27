/** Rajada no chat do Assistente (26/12/2026): a tela de verdade, com o servidor falso. */
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AssistantAsk, AssistantMessage, PendingAction } from "@/lib/assistant-types";

type AskArgs = { message: string; existingUserMessageId: string | null; openActionIds?: string[]; threadId: string | null };
const h = vi.hoisted(() => ({
  asks: [] as Array<{ data: AskArgs; reply: (a: unknown) => void; fail: (e: Error) => void }>,
  queued: [] as Array<{ id: string; message: string; threadId: string }>,
  queueFails: false,
  token: false,
  created: [] as unknown[],
  history: { threadId: "th" as string | null, messages: [] as unknown[], hasMore: false },
}));

vi.mock("@tanstack/react-start", async (orig) => ({ ...(await orig<object>()), useServerFn: (f: unknown) => f }));
vi.mock("@tanstack/react-router", async (orig) => ({ ...(await orig<object>()), useRouterState: () => "/admin" }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { auth: { getSession: async () => ({ data: { session: h.token ? { access_token: "t" } : null } }) } },
}));
vi.mock("@/lib/assistant.functions", () => ({
  askAssistant: ({ data }: { data: AskArgs }) =>
    new Promise((reply, fail) => h.asks.push({ data, reply, fail })),
  queueAssistantMessage: async ({ data }: { data: { id: string; message: string; threadId: string } }) => {
    if (h.queueFails) throw new Error("rede");
    h.queued.push(data);
  },
  listAssistantThread: async () => h.history,
  recordAssistantAction: async () => ({ ok: true }),
  transcribeAssistantAudio: async () => ({ text: "" }),
}));
vi.mock("@/lib/tasks.functions", () => ({
  createTask: async (a: unknown) => void h.created.push(a),
  deleteTasks: async () => undefined,
  setTaskStatus: async () => undefined,
  setTasksStatusBulk: async () => undefined,
}));
vi.mock("@/components/ui/tela-cheia-top", () => ({ TelaCheiaTop: () => null }));

import { AssistantPanel } from "../AssistantPanel";

const answer = (id: string, content: string, extra: Partial<AssistantAsk> = {}, action?: PendingAction): AssistantAsk => ({
  threadId: "th",
  autoConfirm: false,
  userMessageId: null,
  message: { id, role: "assistant", content, createdAt: new Date().toISOString(), sources: [], pendingAction: action ?? null },
  ...extra,
});
const task = (title: string): PendingAction =>
  ({
    action: { kind: "create_task", payload: { title } },
    confirmLabel: `Criar ${title}`,
    preview: [{ label: "Título", value: title }],
    actionId: title,
  }) as unknown as PendingAction;

async function open() {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <AssistantPanel onClose={() => undefined} />
    </QueryClientProvider>,
  );
  await act(async () => new Promise((r) => setTimeout(r, 20)));
}
const field = () => screen.getByLabelText("Mensagem para o Assistente") as HTMLTextAreaElement;
async function say(text: string) {
  fireEvent.change(field(), { target: { value: text } });
  fireEvent.click(screen.getByLabelText("Enviar"));
  fireEvent.submit(field().closest("form")!);
  await act(async () => new Promise((r) => setTimeout(r, 10)));
}
const reply = (i: number, a: AssistantAsk) =>
  act(async () => {
    h.asks[i]!.reply(a);
    await new Promise((r) => setTimeout(r, 20));
  });

beforeEach(() => {
  h.asks.length = h.queued.length = h.created.length = 0;
  h.queueFails = false;
  h.token = false;
  h.history = { threadId: "th", messages: [], hasMore: false };
});
afterEach(cleanup);

describe("rajada no chat do Assistente", () => {
  it("o campo não trava: três envios seguidos, dois turnos, e nada repetido na tela", async () => {
    await open();
    await say("um");
    expect(field().disabled).toBe(false);
    await say("dois");
    await say("três");
    expect(h.asks).toHaveLength(1);
    expect(h.queued.map((q) => q.message)).toEqual(["dois", "três"]);
    await reply(0, answer("a1", "resposta de um"));
    await waitFor(() => expect(h.asks).toHaveLength(2));
    expect(h.asks[1]!.data).toMatchObject({ existingUserMessageId: h.queued[1]!.id, message: "três" });
    await reply(1, answer("a2", "resposta das duas", { userMessageId: h.queued[1]!.id }));
    expect(h.asks).toHaveLength(2);
    for (const t of ["um", "dois", "três", "resposta de um", "resposta das duas"])
      expect(screen.getAllByText(t)).toHaveLength(1);
    // terminou: o próximo envio volta a ser direto
    await say("quatro");
    expect(h.asks[2]!.data.existingUserMessageId).toBeNull();
  });

  it("primeira conversa, ainda sem lugar para gravar: a fila grava assim que a resposta chega", async () => {
    h.history = { threadId: null, messages: [], hasMore: false };
    await open();
    await say("um");
    await say("dois");
    expect(h.queued).toHaveLength(0);
    await reply(0, answer("a1", "ok"));
    await waitFor(() => expect(h.asks).toHaveLength(2));
    expect(h.queued).toEqual([expect.objectContaining({ message: "dois", threadId: "th" })]);
  });

  it("sem conseguir gravar na fila, a mensagem segue sozinha pelo envio de sempre", async () => {
    h.queueFails = true;
    await open();
    await say("um");
    await say("dois");
    await reply(0, answer("a1", "ok"));
    await waitFor(() => expect(h.asks).toHaveLength(2));
    expect(h.asks[1]!.data).toMatchObject({ message: "dois", existingUserMessageId: null });
  });

  it("a primeira resposta falha: a fila segue", async () => {
    await open();
    await say("um");
    await say("dois");
    await act(async () => {
      h.asks[0]!.fail(new Error("Não deu"));
      await new Promise((r) => setTimeout(r, 20));
    });
    await waitFor(() => expect(h.asks).toHaveLength(2));
  });

  it("confirmação dispensada: com mensagem esperando, a ação aguarda o toque; sem fila, grava direto", async () => {
    await open();
    await say("cria A");
    await say("espera, não é isso");
    await reply(0, answer("a1", "preparei", { autoConfirm: true }, task("A")));
    expect(h.created).toHaveLength(0);
    expect(screen.getByText("Criar A")).toBeTruthy();
    await reply(1, answer("a2", "e esta", { autoConfirm: true }, task("B")));
    expect(h.created).toHaveLength(1);
    expect(screen.getByText("Criar A")).toBeTruthy();
  });

  it("dois pedidos na rajada: os dois cartões ficam, e confirmar um não apaga o outro", async () => {
    await open();
    await say("cria A");
    await say("cria B");
    await reply(0, answer("a1", "preparei A", {}, task("A")));
    await reply(1, answer("a2", "preparei B", {}, task("B")));
    await act(async () => {
      fireEvent.click(screen.getByText("Criar B"));
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(h.created).toHaveLength(1);
    expect(screen.queryByText("Criar B", { selector: "button" })).toBeNull();
    expect(screen.getByText("Criar A")).toBeTruthy();
  });

  const button = (t: string) => screen.queryByText(t, { selector: "button" }) as HTMLButtonElement | null;

  it("cartão com mensagem mais nova em avaliação não aceita toque; se o turno falhar, volta", async () => {
    await open();
    await say("cria A");
    await say("na verdade...");
    await reply(0, answer("a1", "preparei A", {}, task("A")));
    expect(h.asks[1]!.data.openActionIds).toEqual(["A"]);
    expect(button("Criar A")!.disabled).toBe(true);
    fireEvent.click(button("Criar A")!);
    await act(async () => {
      h.asks[1]!.fail(new Error("Não deu"));
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(h.created).toHaveLength(0);
    expect(button("Criar A")!.disabled).toBe(false);
  });

  it("correção: a ação substituída sai e não executa; a nova fica", async () => {
    await open();
    await say("cria A");
    await say("ops, é B");
    await reply(0, answer("a1", "preparei A", {}, task("A")));
    const old = button("Criar A")!;
    const fixed = answer("a2", "troquei", {}, task("B"));
    fixed.message.supersededActionIds = ["A"];
    await reply(1, fixed);
    fireEvent.click(old);
    expect(button("Criar A")).toBeNull();
    expect(h.created).toHaveLength(0);
    expect(button("Criar B")!.disabled).toBe(false);
  });

  it("a conexão cai no meio: a fila espera a resposta que o servidor termina sozinho", async () => {
    h.token = true;
    let drop!: () => void;
    const body = new ReadableStream({ start: (c) => void (drop = () => c.error(new Error("caiu"))) });
    const fetchMock = vi.fn(async () => ({ ok: true, body }));
    vi.stubGlobal("fetch", fetchMock);
    await open();
    await say("um");
    await say("dois");
    const q1 = { id: "q1", role: "user", content: "um", createdAt: new Date().toISOString(), sources: [], pendingAction: null };
    h.history = { ...h.history, messages: [{ ...q1, turnStatus: "running" }] };
    h.token = false;
    await act(async () => {
      drop();
      await new Promise((r) => setTimeout(r, 40));
    });
    expect(h.asks).toHaveLength(0);
    h.history = { ...h.history, messages: [q1, { ...q1, id: "a1", role: "assistant", content: "pronta" }] };
    await waitFor(() => expect(h.asks).toHaveLength(1), { timeout: 7_000 });
    expect(h.asks[0]!.data.message).toBe("dois");
    vi.unstubAllGlobals();
  }, 10_000);

  it("reabriu com mensagem sem resposta depois da resposta anterior: oferece continuar por ela", async () => {
    const old = (id: string, role: "user" | "assistant", s: number, x: Partial<AssistantMessage> = {}) => ({
      id,
      role,
      content: `msg ${id}`,
      createdAt: new Date(Date.now() - 600_000 + s * 1000).toISOString(),
      sources: [],
      pendingAction: null,
      ...x,
    });
    h.history.messages = [old("q1", "user", 0), old("q2", "user", 1, { queued: true }), old("a1", "assistant", 2)];
    await open();
    fireEvent.click(screen.getByText("Continuar resposta"));
    await act(async () => new Promise((r) => setTimeout(r, 20)));
    expect(h.asks[0]!.data.existingUserMessageId).toBe("q2");
  });
});
