// @vitest-environment jsdom
// FASE 48.3 (13/12/2026): "Desbloquear com Biometria" destrava a tela na hora, sem recarregar.
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const bio = vi.hoisted(() => ({ enrolled: true, verify: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { auth: {} } }));
vi.mock("@/lib/biometrics", () => ({
  isBiometricsEnrolled: () => bio.enrolled,
  verifyBiometricCredential: (id: string) => bio.verify(id),
}));

import { SessionLockOverlay } from "@/components/auth/SessionLockOverlay";

afterEach(() => {
  cleanup();
  bio.verify.mockReset();
  bio.enrolled = true;
});

function renderOverlay(onUnlocked = vi.fn()) {
  render(
    <SessionLockOverlay userId="u-1" email="a@b.com" canUsePassword={false} onUnlocked={onUnlocked} onSignOut={vi.fn()} />,
  );
  return onUnlocked;
}

describe("SessionLockOverlay — biometria (Fase 48.3)", () => {
  it("sucesso no sensor destrava na hora", async () => {
    bio.verify.mockResolvedValue(true);
    const onUnlocked = renderOverlay();
    await act(async () => fireEvent.click(screen.getByRole("button", { name: /Desbloquear com Biometria/ })));
    expect(bio.verify).toHaveBeenCalledWith("u-1");
    expect(onUnlocked).toHaveBeenCalledTimes(1);
  });

  it("falha ou cancelamento mostra o aviso e mantém a tela bloqueada", async () => {
    bio.verify.mockResolvedValue(false);
    const onUnlocked = renderOverlay();
    await act(async () => fireEvent.click(screen.getByRole("button", { name: /Desbloquear com Biometria/ })));
    expect(onUnlocked).not.toHaveBeenCalled();
    expect(screen.getByRole("alert").textContent).toBe(
      "Identificação biométrica não reconhecida. Use sua senha ou entre novamente.",
    );
  });

  it("sem biometria registrada o botão não aparece", () => {
    bio.enrolled = false;
    renderOverlay();
    expect(screen.queryByRole("button", { name: /Desbloquear com Biometria/ })).toBeNull();
    expect(screen.getByRole("button", { name: /Entrar novamente/ })).toBeTruthy(); // Fase 48.4
  });
});
