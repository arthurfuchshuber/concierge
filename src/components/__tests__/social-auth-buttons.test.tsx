// @vitest-environment jsdom
import { describe, expect, it, vi, beforeEach } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";

const signInWithOAuth = vi.fn();
const toastError = vi.fn();
vi.mock("@/integrations/lovable", () => ({ lovable: { auth: { signInWithOAuth: (...a: unknown[]) => signInWithOAuth(...a) } } }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { auth: { getUser: async () => ({ data: { user: { id: "u1" } }, error: null }) } },
}));
vi.mock("sonner", () => ({ toast: { error: (...a: unknown[]) => toastError(...a) } }));

import {
  SocialAuthButtons,
  SOCIAL_PROVIDERS,
  socialRedirectUris,
  socialErrorMessage,
} from "@/components/auth/SocialAuthButtons";

const ROOT = resolve(__dirname, "../../..");
const read = (p: string) => readFileSync(resolve(ROOT, p), "utf8");

describe("SocialAuthButtons — quarteto global Gmail, Outlook, Hotmail e Apple", () => {
  beforeEach(() => {
    cleanup();
    signInWithOAuth.mockReset();
    toastError.mockReset();
  });

  it("ordem e provedores fixos", () => {
    expect(SOCIAL_PROVIDERS.map((p) => [p.label, p.oauth])).toEqual([
      ["Gmail", "google"],
      ["Outlook", "microsoft"],
      ["Hotmail", "microsoft"],
      ["Apple", "apple"],
    ]);
  });

  it("compact: 4 ícones com aria-label em grade de 4 colunas", () => {
    render(<SocialAuthButtons variant="compact" />);
    for (const n of ["Gmail", "Outlook", "Hotmail", "Apple"]) {
      expect(screen.getByRole("button", { name: `Entrar com ${n}` })).toBeTruthy();
    }
    const grid = screen.getByTestId("social-auth-compact");
    expect(grid.className).toContain("grid-cols-4");
    expect(grid.className).toContain("min-w-0");
  });

  it("list: botões 'Continuar com …'", () => {
    render(<SocialAuthButtons variant="list" next="/checklist" />);
    for (const n of ["Gmail", "Outlook", "Hotmail", "Apple"]) {
      expect(screen.getByRole("button", { name: `Continuar com ${n}` })).toBeTruthy();
    }
  });

  it("destinos: Google/Apple voltam direto; Microsoft volta por /auth?next=", () => {
    expect(socialRedirectUris("https://x.app", "/checklist")).toEqual({
      direct: "https://x.app/checklist",
      microsoft: "https://x.app/auth?next=%2Fchecklist",
    });
    expect(socialRedirectUris("https://x.app", undefined)).toEqual({
      direct: "https://x.app/admin",
      microsoft: "https://x.app/auth",
    });
    // destino externo é ignorado
    expect(socialRedirectUris("https://x.app", "//evil.com").direct).toBe("https://x.app/admin");
  });

  it("Gmail pede a escolha da conta; Hotmail usa Microsoft pelo callback de /auth", async () => {
    signInWithOAuth.mockResolvedValue({ redirected: true });
    render(<SocialAuthButtons variant="compact" next="/checklist" />);
    fireEvent.click(screen.getByRole("button", { name: "Entrar com Gmail" }));
    await waitFor(() => expect(signInWithOAuth).toHaveBeenCalledTimes(1));
    expect(signInWithOAuth.mock.calls[0][0]).toBe("google");
    expect(signInWithOAuth.mock.calls[0][1].extraParams).toEqual({ prompt: "select_account" });
    cleanup();
    render(<SocialAuthButtons variant="compact" next="/checklist" />);
    fireEvent.click(screen.getByRole("button", { name: "Entrar com Hotmail" }));
    await waitFor(() => expect(signInWithOAuth).toHaveBeenCalledTimes(2));
    expect(signInWithOAuth.mock.calls[1][0]).toBe("microsoft");
    expect(signInWithOAuth.mock.calls[1][1].redirect_uri).toContain("/auth?next=%2Fchecklist");
  });

  it("erro do provedor: aviso simples em português e botões liberados de novo", async () => {
    signInWithOAuth.mockResolvedValue({ error: new Error("provider is not enabled") });
    render(<SocialAuthButtons variant="list" />);
    const apple = screen.getByRole("button", { name: "Continuar com Apple" }) as HTMLButtonElement;
    fireEvent.click(apple);
    await waitFor(() => expect(toastError).toHaveBeenCalledWith(socialErrorMessage("Apple")));
    expect(toastError.mock.calls[0][0]).toBe("Não foi possível conectar com Apple. Tente por e-mail ou outro provedor.");
    await waitFor(() => expect(apple.disabled).toBe(false));
  });

  it("exceção inesperada também vira aviso amigável", async () => {
    signInWithOAuth.mockRejectedValue(new Error("boom"));
    render(<SocialAuthButtons variant="compact" />);
    fireEvent.click(screen.getByRole("button", { name: "Entrar com Outlook" }));
    await waitFor(() =>
      expect(toastError).toHaveBeenCalledWith("Não foi possível conectar com Outlook. Tente por e-mail ou outro provedor."),
    );
  });

  it("login sem sair da página chama onSignedIn", async () => {
    signInWithOAuth.mockResolvedValue({ tokens: {} });
    const done = vi.fn();
    render(<SocialAuthButtons variant="compact" onSignedIn={done} />);
    fireEvent.click(screen.getByRole("button", { name: "Entrar com Gmail" }));
    await waitFor(() => expect(done).toHaveBeenCalledTimes(1));
  });

  it("/auth e /checklist usam o componente global (sem botões sociais próprios)", () => {
    const auth = read("src/routes/auth.tsx");
    expect(auth).toContain('<SocialAuthButtons\n            variant="compact"');
    expect(auth).not.toContain("signInWithOAuth");
    expect(auth).not.toContain("function SocialButton");
    expect(auth).toContain('next === "/checklist" ? next');
    const ck = read("src/routes/checklist.tsx");
    expect(ck).toMatch(/<SocialAuthButtons\s+variant="compact"\s+next="\/checklist"/);
    expect(ck).not.toContain("signInWithOAuth");
  });

  it("/checklist: login completo no padrão do /auth, com a identidade Anfitrião Sigma", () => {
    const ck = read("src/routes/checklist.tsx");
    expect(ck).toContain('className="flex min-h-screen flex-col bg-[#FDF9F2] dark:bg-background"');
    expect(ck).toContain('className="flex flex-1 items-center justify-center px-6 pb-[76px]"');
    expect(ck).toMatch(/className="ds-3d w-full max-w-\[448px\] rounded-\[32px\][^"]*border border-border/);
    expect(ck).toContain("CheckList de Imóvel");
    expect(ck).toContain("Acesse com sua conta Anfitrião Sigma para gerenciar os itens do seu imóvel.");
    expect(ck).toContain(">ou</span>");
    expect(ck).toContain("supabase.auth.signInWithPassword({ email: alvo, password })");
    expect(ck).toContain("toast.error(friendlyAuthError(err))");
    expect(ck).toContain('href="/termos"');
    expect(ck).toContain('href="/privacidade"');
    // Classes antigas da caixa flutuante saíram do código e do CSS.
    const css = read("src/routes/checklist.css");
    for (const cls of [".lgp", ".lgc", ".mk", ".lgt2", "ckm-login", "ckm-social"]) {
      expect(css).not.toContain(cls);
    }
    expect(ck).not.toMatch(/"lgp"|"lgc"|"mk"|"lgt2"|ckm-login|ckm-social/);
    expect(read("src/routeTree.gen.ts")).toContain("'/checklist': typeof ChecklistRoute");
  });
});
