// @vitest-environment jsdom
/** Chave Pix na ficha (24/12/2026): cadastra, confere antes de salvar, nunca troca a chave por uma máscara e não a espalha na presença. */
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ save: vi.fn(async (_: { data: Record<string, unknown> }) => ({ ok: true, id: "p1" })), shared: [] as unknown[] }));
vi.mock("@tanstack/react-start", () => {
  const chain = { middleware: () => chain, inputValidator: () => chain, handler: (fn: unknown) => fn };
  return { createServerFn: () => chain, createServerOnlyFn: <T,>(fn: T) => fn, createMiddleware: () => ({ server: () => ({}) }), useServerFn: (fn: unknown) => fn };
});
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/lib/stakeholders.functions", () => ({ saveStakeholder: h.save }));
vi.mock("@/lib/company-profile.functions", () => ({ lookupStakeholderCompany: vi.fn() }));
vi.mock("@/hooks/usePresence", () => ({
  usePresence: () => ({ users: [], typing: {}, broadcastTyping: () => undefined, broadcastFieldBlur: () => undefined }),
  useLiveState: (_p: unknown, _k: string, v: unknown) => void h.shared.push(v),
}));
vi.mock("@/components/presence/PresenceAvatars", () => ({ PresenceAvatars: () => null }));
vi.mock("../AddressAutocomplete", () => ({ AddressAutocomplete: () => null }));

const { StakeholderFormDialog, rowToStakeholderForm } = await import("../StakeholderFormDialog");
const row = (over: Record<string, unknown> = {}) => ({ id: "p1", name: "Ana", doc: "52998224725", city: "Curitiba", state: "PR", ...over });
const open = (over?: Record<string, unknown>) => {
  render(<StakeholderFormDialog kind="owner" open onOpenChange={() => undefined} initial={rowToStakeholderForm(row(over))} />);
  fireEvent.click(screen.getByRole("button", { name: /^Chave Pix/ }));
};
const pick = (label: string) => {
  fireEvent.click(screen.getByRole("button", { name: /^Tipo da chave Pix/ }));
  fireEvent.click(screen.getByRole("button", { name: label }));
};
const type = (v: string) => fireEvent.change(screen.getByRole("textbox", { name: "Chave Pix" }), { target: { value: v } });
const save = () => fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
const sent = async () => {
  await waitFor(() => expect(h.save).toHaveBeenCalled());
  return h.save.mock.calls[0]![0].data;
};

beforeAll(() => {
  Element.prototype.scrollIntoView = () => undefined;
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
});
beforeEach(() => {
  h.save.mockClear();
  h.shared.length = 0;
});
afterEach(cleanup);

describe("Chave Pix na ficha", () => {
  it("cadastra tipo e chave", async () => {
    open();
    pick("E-mail");
    type("ana@exemplo.com");
    save();
    expect(await sent()).toMatchObject({ pix_key: "ana@exemplo.com", pix_key_type: "EMAIL" });
  });
  it("abre com a chave salva, permite apagar e não a envia para a presença", async () => {
    open({ pix_key: "ana@exemplo.com", pix_key_type: "EMAIL" });
    expect((screen.getByRole("textbox", { name: "Chave Pix" }) as HTMLInputElement).value).toBe("ana@exemplo.com");
    expect(JSON.stringify(h.shared)).not.toContain("ana@exemplo.com");
    type("");
    save();
    expect(await sent()).toMatchObject({ pix_key: "", pix_key_type: null });
  });
  it.each([["E-mail", "nao-e-email", "não combina"], ["CPF", "111.444.777-35", "precisa ser o CPF desta ficha"]])("não salva %s errado", (label, key, message) => {
    open();
    pick(label);
    type(key);
    save();
    expect(screen.getByText(new RegExp(message))).toBeTruthy();
    expect(h.save).not.toHaveBeenCalled();
  });
  it("sem permissão financeira mostra a máscara travada e não mexe na chave", async () => {
    open({ pix_key: "ana******om", pix_key_type: "EMAIL" });
    expect(screen.queryByRole("textbox", { name: "Chave Pix" })).toBeNull();
    expect(screen.getByText("E-mail · ana******om")).toBeTruthy();
    save();
    expect(await sent()).not.toHaveProperty("pix_key");
  });
});
