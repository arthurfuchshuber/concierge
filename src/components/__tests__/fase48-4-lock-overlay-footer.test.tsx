// @vitest-environment jsdom
// FASE 48.4 (14/12/2026): layout da tela de bloqueio mantido; rodapé na regra WINDOW_FOOT_BUTTONS, toques
// garantidos mesmo com janela Radix aberta por trás e "Entrar novamente" direto no provedor (Google/Microsoft).
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ freeze: vi.fn(), enrolled: false, oauth: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { auth: {} } }));
vi.mock("@/integrations/lovable", () => ({
  lovable: { auth: { signInWithOAuth: (p: string, o: unknown) => h.oauth(p, o) } },
}));
vi.mock("@/lib/biometrics", () => ({
  isBiometricsEnrolled: () => h.enrolled,
  verifyBiometricCredential: vi.fn(),
}));
vi.mock("@/lib/window-restore", () => ({
  freezeWindowRestoreForReauth: (id: string) => h.freeze(id),
}));

import { SessionLockOverlay } from "@/components/auth/SessionLockOverlay";
import { endSessionWithin, reauthProviderOf } from "@/lib/session-lock-reauth";
import { WINDOW_FOOT_BUTTONS } from "@/components/ui/dialog";

const realLocation = window.location;
let hrefSet: string | null = null;

beforeEach(() => {
  hrefSet = null;
  Object.defineProperty(window, "location", {
    configurable: true,
    value: {
      origin: "https://app.test",
      pathname: "/admin/atendimento",
      search: "?conv=c-9",
      hash: "#fim",
      get href() {
        return hrefSet ?? "http://localhost/admin/atendimento?conv=c-9#fim";
      },
      set href(v: string) {
        hrefSet = v;
      },
    },
  });
});

afterEach(() => {
  cleanup();
  h.freeze.mockReset();
  h.oauth.mockReset();
  h.enrolled = false;
  Object.defineProperty(window, "location", { configurable: true, value: realLocation });
});

function renderOverlay(
  canUsePassword: boolean,
  onReauth = vi.fn(),
  reauthProvider: "google" | "microsoft" | "apple" | null = null,
  onSignOut = vi.fn(),
) {
  render(
    <SessionLockOverlay
      userId="u-1"
      email="a@b.com"
      canUsePassword={canUsePassword}
      onUnlocked={vi.fn()}
      onSignOut={onSignOut}
      onReauth={onReauth}
      reauthProvider={reauthProvider}
    />,
  );
  return onReauth;
}
const NEXT = "/admin/atendimento?conv=c-9#fim";

const foot = () => document.querySelector("[data-session-lock-foot]") as HTMLElement;

describe("SessionLockOverlay — Fase 48.4", () => {
  it("conta sem senha: 'Entrar novamente' congela as janelas, encerra a sessão e leva à entrada com next", async () => {
    const onReauth = renderOverlay(false);
    const btn = screen.getByRole("button", { name: /Entrar novamente/ });
    expect(screen.queryByLabelText("Senha")).toBeNull();
    await act(async () => fireEvent.click(btn));
    expect(h.freeze).toHaveBeenCalledWith("u-1");
    expect(onReauth).toHaveBeenCalledTimes(1);
    expect(h.freeze.mock.invocationCallOrder[0]).toBeLessThan(onReauth.mock.invocationCallOrder[0]);
    expect(hrefSet).toBe(`/auth?next=${encodeURIComponent("/admin/atendimento?conv=c-9#fim")}`);
  });

  it("falha ao encerrar a sessão não prende a pessoa: o redirecionamento acontece mesmo assim", async () => {
    renderOverlay(false, vi.fn().mockRejectedValue(new Error("offline")));
    await act(async () =>
      fireEvent.click(screen.getByRole("button", { name: /Entrar novamente/ })),
    );
    expect(hrefSet).toMatch(/^\/auth\?next=/);
  });

  it("os dois botões estão no rodapé oficial, secundário à esquerda e principal (degradê) à direita", () => {
    renderOverlay(false);
    const f = foot();
    for (const cls of WINDOW_FOOT_BUTTONS.split(/\s+/).filter(Boolean))
      expect(f.classList.contains(cls)).toBe(true);
    const buttons = Array.from(f.children) as HTMLElement[];
    expect(buttons.map((b) => b.textContent?.trim())).toEqual([
      "Sair da Conta",
      "Entrar novamente",
    ]);
    // Mesmas cores que a regra aplica ao contorno (secundário) e ao principal (degradê da marca).
    expect(buttons[0].className).toContain(
      "border-[color-mix(in_oklab,var(--foreground)_14%,transparent)]",
    );
    expect(buttons[0].className).toContain("bg-card");
    expect(buttons[1].className).toContain("bg-gradient-to-r");
    expect(buttons[1].className).toContain("from-brand-purple");
    expect(buttons[1].className).toContain("to-brand-magenta");
  });

  it("conta com senha: campo de senha + 'Sair da Conta' e 'Desbloquear' (submit) no mesmo rodapé", () => {
    renderOverlay(true);
    expect(screen.getByLabelText("Senha").className).toContain("h-10");
    expect(screen.queryByRole("button", { name: /Entrar novamente/ })).toBeNull();
    const buttons = Array.from(foot().children) as HTMLButtonElement[];
    expect(buttons.map((b) => b.textContent?.trim())).toEqual(["Sair da Conta", "Desbloquear"]);
    expect(buttons[1].type).toBe("submit");
  });

  it("rodapé sem bg-muted nem raio arbitrário próprio (o raio vem da regra oficial)", () => {
    for (const withPassword of [true, false]) {
      renderOverlay(withPassword);
      const f = foot();
      for (const el of [f, ...Array.from(f.querySelectorAll("*"))]) {
        const cls = el.getAttribute("class") ?? "";
        expect(cls).not.toMatch(/\bbg-muted\b/);
        expect(cls.replace(/\[&>[a-z.]+\]:rounded-\[12px\]/g, "")).not.toMatch(/rounded-\[/);
      }
      cleanup();
    }
  });

  it("biometria ativada: botão acima do rodapé, com a mesma altura dos botões de ação", () => {
    h.enrolled = true;
    renderOverlay(false);
    const bio = screen.getByRole("button", { name: /Desbloquear com Biometria/ });
    expect(bio.className).toContain("h-10");
    expect(foot().contains(bio)).toBe(false);
    expect(bio.compareDocumentPosition(foot()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("Google: abre direto o provedor (com o e-mail da conta) e volta para a mesma tela, sem a tela de entrada", async () => {
    h.oauth.mockResolvedValue({ redirected: true });
    const onReauth = renderOverlay(false, vi.fn(), "google");
    await act(async () =>
      fireEvent.click(screen.getByRole("button", { name: /Entrar novamente/ })),
    );
    expect(h.freeze).toHaveBeenCalledWith("u-1");
    expect(onReauth).toHaveBeenCalledTimes(1);
    expect(h.oauth).toHaveBeenCalledWith("google", {
      redirect_uri: `https://app.test${NEXT}`,
      extraParams: { login_hint: "a@b.com" },
    });
    expect(hrefSet).toBeNull();
  });

  it("Microsoft: abre direto o provedor e volta pela entrada com o next validado", async () => {
    h.oauth.mockResolvedValue({ redirected: true });
    renderOverlay(false, vi.fn(), "microsoft");
    await act(async () =>
      fireEvent.click(screen.getByRole("button", { name: /Entrar novamente/ })),
    );
    expect(h.oauth).toHaveBeenCalledWith("microsoft", {
      redirect_uri: `https://app.test/auth?next=${encodeURIComponent(NEXT)}`,
    });
  });

  it("erro no provedor cai na tela de entrada com next (nunca fica parado)", async () => {
    h.oauth.mockResolvedValue({ error: new Error("x") });
    renderOverlay(false, vi.fn(), "google");
    await act(async () =>
      fireEvent.click(screen.getByRole("button", { name: /Entrar novamente/ })),
    );
    expect(hrefSet).toBe(`/auth?next=${encodeURIComponent(NEXT)}`);
  });

  it("toques funcionam mesmo com janela Radix aberta por trás (body com pointer-events: none)", async () => {
    document.body.style.pointerEvents = "none";
    const onSignOut = vi.fn();
    renderOverlay(false, vi.fn(), null, onSignOut);
    const host = document.querySelector("[data-session-lock]") as HTMLElement;
    expect(host.className).toContain("pointer-events-auto");
    await act(async () => fireEvent.click(screen.getByRole("button", { name: /Sair da Conta/ })));
    expect(onSignOut).toHaveBeenCalledTimes(1);
    document.body.style.pointerEvents = "";
  });

  it("provedor da conta é lido dos metadados de entrada", () => {
    expect(reauthProviderOf(["google"])).toBe("google");
    expect(reauthProviderOf(["email", "azure"])).toBe("microsoft");
    expect(reauthProviderOf(["apple"])).toBe("apple");
    expect(reauthProviderOf(["email"])).toBeNull();
    expect(reauthProviderOf([undefined])).toBeNull();
  });
});

describe("endSessionWithin — a saída nunca fica presa", () => {
  afterEach(() => vi.useRealTimers());

  it("signOut que trava: depois do prazo apaga a sessão guardada neste aparelho", async () => {
    vi.useFakeTimers();
    window.localStorage.setItem("sb-abc-auth-token", "{}");
    window.localStorage.setItem("outra-chave", "1");
    const p = endSessionWithin(new Promise(() => {}), 3000);
    await vi.advanceTimersByTimeAsync(3000);
    await p;
    expect(window.localStorage.getItem("sb-abc-auth-token")).toBeNull();
    expect(window.localStorage.getItem("outra-chave")).toBe("1");
    window.localStorage.clear();
  });

  it("signOut com sucesso não mexe no armazenamento", async () => {
    window.localStorage.setItem("sb-abc-auth-token", "{}");
    await endSessionWithin(Promise.resolve({ error: null }));
    expect(window.localStorage.getItem("sb-abc-auth-token")).toBe("{}");
    window.localStorage.clear();
  });
});
