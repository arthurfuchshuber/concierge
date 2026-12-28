// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState } from "react";

const api = vi.hoisted(() => ({
  list: vi.fn(),
  create: vi.fn(),
  revoke: vi.fn(),
}));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/lib/api-keys.functions", () => ({ listApiKeys: api.list, createApiKey: api.create, revokeApiKey: api.revoke }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { Dialog, DialogContent } from "@/components/ui/dialog";
import { ApiKeysPanel, type ApiKeysView } from "../ApiKeysPanel";

const KEY = `cia_live_${"a".repeat(64)}`;

function Harness({ readOnly = false }: { readOnly?: boolean }) {
  const [view, setView] = useState<ApiKeysView>("list");
  return (
    <QueryClientProvider client={new QueryClient()}>
      <Dialog open>
        <DialogContent aria-describedby={undefined}>
          <ApiKeysPanel view={view} setView={setView} readOnly={readOnly} />
        </DialogContent>
      </Dialog>
    </QueryClientProvider>
  );
}

describe("janela API do ConciergeIA", () => {
  beforeEach(() => {
    cleanup();
    sessionStorage.clear();
    api.list.mockReset().mockResolvedValue({ keys: [], properties: [{ id: "p1", name: "Studio 101" }] });
    api.create.mockReset().mockResolvedValue({ id: "k1", key: KEY });
    api.revoke.mockReset().mockResolvedValue({ ok: true });
  });

  it("só gera a chave com nome, permissão e imóveis; a chave aparece uma vez e não vai para o navegador", async () => {
    render(<Harness />);
    fireEvent.click(await screen.findByText("Nova Chave"));
    const gerar = screen.getByText("Gerar Chave").closest("button")!;
    expect(gerar.disabled).toBe(true);
    fireEvent.change(screen.getByPlaceholderText("Ex.: Contabilidade"), { target: { value: "Contabilidade" } });
    expect(gerar.disabled).toBe(true);
    fireEvent.click(screen.getByText("Valores"));
    expect(gerar.disabled).toBe(false); // valores sozinho já vale: lê o financeiro dos proprietários
    fireEvent.click(screen.getByText("Reservas"));
    expect(gerar.disabled).toBe(false);
    fireEvent.click(gerar);
    await screen.findByText("Chave Criada");
    expect(api.create).toHaveBeenCalledWith({
      data: { name: "Contabilidade", scopes: ["finance:read", "reservations:read"], propertyIds: null, expiresInDays: null },
    });
    expect(screen.getByText(KEY)).toBeTruthy();
    expect(JSON.stringify(Object.entries(sessionStorage))).not.toContain(KEY);
    expect(JSON.stringify(Object.entries(localStorage))).not.toContain(KEY);
    fireEvent.click(screen.getByText("Já Copiei"));
    await waitFor(() => expect(screen.queryByText(KEY)).toBeNull());
  });

  it("chave ativa pode ser revogada com confirmação; revogada não mostra o botão", async () => {
    api.list.mockResolvedValue({
      properties: [],
      keys: [
        { id: "k1", name: "BI", keyPrefix: "cia_live_abc123", scopes: ["calendar:read"], propertyIds: null, lastUsedAt: null, expiresAt: null, revokedAt: null, createdAt: "2026-12-17T00:00:00Z" },
        { id: "k2", name: "Antiga", keyPrefix: "cia_live_def456", scopes: ["calendar:read"], propertyIds: ["p1"], lastUsedAt: null, expiresAt: null, revokedAt: "2026-12-01T00:00:00Z", createdAt: "2026-11-01T00:00:00Z" },
      ],
    });
    render(<Harness />);
    await screen.findByText("BI");
    expect(screen.getByText("1 imóvel")).toBeTruthy();
    expect(screen.getAllByText("Revogar")).toHaveLength(1);
    fireEvent.click(screen.getByText("Revogar"));
    await screen.findByText("Revogar Chave?");
    fireEvent.click(screen.getAllByText("Revogar").at(-1)!);
    await waitFor(() => expect(api.revoke).toHaveBeenCalledWith({ data: { id: "k1" } }));
  });

  it("quem não pode ter chaves nesta conta (prestador, sem vínculo) não cria", async () => {
    api.list.mockResolvedValue({ keys: [], properties: [], availableScopes: [], canManage: false, isOwner: false });
    render(<Harness />);
    expect(await screen.findByText("Seu acesso não permite criar chaves de API nesta conta.")).toBeTruthy();
    expect(screen.queryByText("Nova Chave")).toBeNull();
  });

  it("pessoa da equipe só vê para marcar o que o próprio acesso permite", async () => {
    api.list.mockResolvedValue({
      keys: [],
      properties: [{ id: "p1", name: "Studio 101" }],
      availableScopes: ["reservations:read", "cleanings:read"],
      canManage: true,
      isOwner: false,
    });
    render(<Harness />);
    fireEvent.click(await screen.findByText("Nova Chave"));
    expect(screen.getByText(/A chave segue o seu acesso/)).toBeTruthy();
    expect(screen.getByText("Reservas")).toBeTruthy();
    expect(screen.queryByText("Valores")).toBeNull();
    expect(screen.queryByText("O que a chave pode alterar")).toBeNull();
    expect(screen.getByText("Todos os imóveis que eu atendo")).toBeTruthy();
  });

  it("o titular vê quem da equipe criou cada chave", async () => {
    api.list.mockResolvedValue({
      properties: [],
      availableScopes: ["calendar:read"],
      canManage: true,
      isOwner: true,
      keys: [{ id: "k9", name: "Planilha", keyPrefix: "cia_live_zzz999", scopes: ["calendar:read"], propertyIds: null, lastUsedAt: null, expiresAt: null, revokedAt: null, createdAt: "2026-12-28T00:00:00Z", createdByName: "Carolina" }],
    });
    render(<Harness />);
    expect(await screen.findByText("Criada por: Carolina")).toBeTruthy();
  });
});
