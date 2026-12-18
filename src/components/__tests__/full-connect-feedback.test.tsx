/* eslint-disable @typescript-eslint/no-explicit-any */
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
const state = vi.hoisted(() => ({ result: {} as any }));
const confirm = vi.hoisted(() => vi.fn(async () => state.result));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (f: any) => f }));
vi.mock("@tanstack/react-query", () => ({ useQuery: () => ({ data: { items: [{ propertyId: "P", propertyName: "Imóvel de teste", unitCode: "UNIT", imageUrl: null }], apiKey: null } }), useQueryClient: () => ({ refetchQueries: async () => {} }) }));
vi.mock("@/lib/channex-full-connect.functions", () => ({ getPendingFullConnections: vi.fn(), confirmFullConnectionFn: confirm, importIcalBlocksFn: vi.fn() }));
vi.mock("@/components/stakeholders/useUnsyncedProperties", () => ({ useUnsyncedProperties: () => ({ perm: { allowed: true }, q: {} }) }));
vi.mock("@/lib/window-restore", async () => { const { useState } = await import("react"); return { useRestorableState: (_k: any, initial: any) => useState(initial) }; });
vi.mock("@/components/ui/dialog", () => ({ Dialog: ({ open, children }: any) => open ? children : null, DialogContent: ({ children }: any) => <div>{children}</div>, DialogTitle: ({ children }: any) => <h2>{children}</h2>, DialogDescription: ({ children }: any) => <p>{children}</p> }));
vi.mock("@/components/ui/clamp-name", () => ({ ClampName: ({ text }: any) => <span>{text}</span> }));
vi.mock("@/hooks/usePropertyCovers", () => ({ usePropertyCovers: () => new Map() }));
vi.mock("@/components/ui/property-thumb", () => ({ PropertyThumb: () => null }));
vi.mock("@/components/ds/CopyValue", () => ({ CopyValue: ({ children }: any) => children }));
import { FullConnectGate } from "@/components/stakeholders/FullConnectGate";
beforeEach(() => { confirm.mockClear(); });
afterEach(cleanup);
it("mostra contagem real e data faltante após conferir as diárias", async () => {
  state.result = { ok: false, reason: "no_rates", progress: { priced: 14, required: 30, firstMissing: "2026-12-17" } };
  render(<FullConnectGate />);
  fireEvent.click(screen.getByRole("button", { name: /^Já conectei$/ }));
  expect(await screen.findByRole("status")).toHaveProperty("textContent", expect.stringContaining("14 de 30 dias"));
  expect(screen.getByRole("status").textContent).toContain("17/12/2026");
});
it("falha de alinhamento não é apresentada como ausência de diárias", async () => {
  state.result = { ok: false, reason: "alignment_pending" };
  render(<FullConnectGate />);
  fireEvent.click(screen.getByRole("button", { name: /^Já conectei$/ }));
  expect((await screen.findByRole("status")).textContent).toContain("Preço Básico ainda não foi confirmada");
  expect(screen.getByRole("status").textContent).not.toContain("diárias recebidas");
});