import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";

const fns = vi.hoisted(() => ({ get: vi.fn(), undo: vi.fn(), scope: vi.fn() }));
vi.mock("@tanstack/react-start", () => ({
  createServerOnlyFn: <T,>(fn: T) => fn, useServerFn: (f: unknown) => f, createServerFn: () => ({}) }));
vi.mock("@/lib/guest-ai-learning.functions", () => ({
  getConversationLearnings: fns.get,
  undoLearningEntry: fns.undo,
  updateLearningEntryScope: fns.scope,
}));
import { LearnedBadge } from "../LearnedBadge";

const wrap = (el: ReactNode) => (
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{el}</QueryClientProvider>
);
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("selo 'IA aprendeu' no chat", () => {
  it("mostra o escopo e desfaz com 1 clique", async () => {
    fns.undo.mockResolvedValue({ closed: 1 });
    render(wrap(<LearnedBadge conversationId="c1" learning={{ messageId: "m1", entryId: "e1", statement: "O ferro fica no armário.", scope: "city" }} />));
    expect(screen.getByText(/IA aprendeu · Cidade/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Desfazer/ }));
    await waitFor(() => expect(fns.undo).toHaveBeenCalledWith({ data: { id: "e1" } }));
  });
  it("erro ao desfazer aparece sem quebrar a tela", async () => {
    fns.undo.mockRejectedValue(new Error("Você não tem permissão para revisar aprendizados da IA neste imóvel."));
    render(wrap(<LearnedBadge conversationId="c1" learning={{ messageId: "m1", entryId: "e1", statement: "x", scope: "property" }} />));
    fireEvent.click(screen.getByRole("button", { name: /Desfazer/ }));
    expect(await screen.findByRole("alert")).toBeTruthy();
  });
});
