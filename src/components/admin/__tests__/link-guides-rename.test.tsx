// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const fns = vi.hoisted(() => {
  const group = { id: "g1", name: "Grupo Santos", member_count: 1, members: [{ property_id: "p1", property_name: "Casa" }] };
  return {
    group,
    getPropertyGroup: vi.fn(async () => group),
    listLinkableProperties: vi.fn(async () => []),
    linkPropertiesToGroup: vi.fn(),
    unlinkPropertyFromGroup: vi.fn(),
    renameCityGroup: vi.fn(async () => ({ ok: true })),
  };
});

vi.mock("@tanstack/react-start", () => ({ useServerFn: (f: unknown) => f }));
vi.mock("@/lib/city-reference-groups.functions", () => ({
  getPropertyGroup: fns.getPropertyGroup,
  listLinkableProperties: fns.listLinkableProperties,
  linkPropertiesToGroup: fns.linkPropertiesToGroup,
  unlinkPropertyFromGroup: fns.unlinkPropertyFromGroup,
  renameCityGroup: fns.renameCityGroup,
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { LinkGuidesButton } from "@/components/admin/LinkGuidesDialog";

function renderButton() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <LinkGuidesButton propertyId="p1" />
    </QueryClientProvider>,
  );
}

describe("LinkGuidesDialog: renomear grupo (fase 13)", () => {
  beforeEach(() => {
    // jsdom não tem matchMedia; o ResponsiveDialog pergunta se é tela larga.
    window.matchMedia = ((q: string) => ({
      matches: true,
      media: q,
      onchange: null,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => false,
    })) as unknown as typeof window.matchMedia;
    fns.renameCityGroup.mockClear();
    fns.group.name = "Grupo Santos";
  });
  afterEach(cleanup);

  it("renomeia com o texto digitado (aparado) e não altera o objeto da consulta", async () => {
    renderButton();
    fireEvent.click(screen.getByTitle("Vincular guias"));
    const input = (await screen.findByLabelText("Nome do grupo")) as HTMLInputElement;
    await waitFor(() => expect(input.value).toBe("Grupo Santos"));

    fireEvent.change(input, { target: { value: "  Litoral  " } });
    expect(input.value).toBe("  Litoral  ");
    expect(fns.group.name).toBe("Grupo Santos");

    fireEvent.blur(input);
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(fns.renameCityGroup).toHaveBeenCalledTimes(1));
    expect(fns.renameCityGroup).toHaveBeenCalledWith({ data: { groupId: "g1", name: "Litoral" } });
  });

  it("nome igual ou vazio não chama o servidor", async () => {
    renderButton();
    fireEvent.click(screen.getByTitle("Vincular guias"));
    const input = (await screen.findByLabelText("Nome do grupo")) as HTMLInputElement;
    await waitFor(() => expect(input.value).toBe("Grupo Santos"));
    fireEvent.blur(input);
    fireEvent.change(input, { target: { value: "   " } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    expect(fns.renameCityGroup).not.toHaveBeenCalled();
  });
});
