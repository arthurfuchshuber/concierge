import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Fingerprint, Loader2, Lock, LogIn, LogOut } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { lovable } from "@/integrations/lovable";
import { Button } from "@/components/ui/button";
import { WINDOW_FOOT_BUTTONS } from "@/components/ui/dialog";
import { endSessionWithin, reauthProviderOf, type ReauthProvider } from "@/lib/session-lock-reauth";
import { useIdleLock } from "@/lib/use-idle-lock";
import { freezeWindowRestoreForReauth } from "@/lib/window-restore";
import { isBiometricsEnrolled, verifyBiometricCredential } from "@/lib/biometrics";

/**
 * TELA BLOQUEADA POR INATIVIDADE (Fase 48, 13/12/2026). Fica por cima de TUDO (inclusive janelas abertas),
 * opaca e desfocada, sem nenhum dado legível por trás. A página de trás continua montada (rascunhos e
 * formulários preservados) e fica `inert` (sem foco nem clique) enquanto a tela estiver bloqueada.
 * Destrava com a senha da própria pessoa (`signInWithPassword` com o e-mail da sessão) ou sai da conta.
 * Fase 48.3: com biometria ativada NESTE aparelho (Meu Perfil), "Desbloquear com Biometria" destrava na hora,
 * sem recarregar (a página de trás continua montada com os rascunhos).
 * Fase 48.4 (14/12/2026): layout mantido; só o rodapé segue a regra oficial `WINDOW_FOOT_BUTTONS` (dois botões
 * meio a meio, 40px, secundário com contorno à esquerda e principal com o degradê da marca à direita).
 * A tela recebe `pointer-events-auto`: com uma janela Radix aberta por trás, o Radix põe `pointer-events: none`
 * no `body` e, sem isso, nenhum toque chegava aos botões (era o "Sair da Conta" que não respondia).
 * Conta sem senha (Google/Microsoft/Apple) ganha o principal "Entrar novamente": congela as janelas, encerra a
 * sessão local e abre DIRETO o provedor da conta (sem passar pela tela de entrada); a volta cai na mesma tela.
 */

export function SessionLockOverlay({
  userId,
  email,
  canUsePassword,
  onUnlocked,
  onSignOut,
  onReauth,
  reauthProvider = null,
}: {
  /** Dono da sessão: procura a biometria registrada para ele neste aparelho. */
  userId?: string | null;
  email: string | null;
  /** Conta que entra só pelo Google/Microsoft não tem senha: resta sair e entrar de novo. */
  canUsePassword: boolean;
  onUnlocked: () => void;
  onSignOut: () => void | Promise<void>;
  /** "Entrar novamente": encerra a sessão atual e limpa o bloqueio guardado, SEM navegar. */
  onReauth?: () => void | Promise<void>;
  /** Provedor da conta; sem ele, "Entrar novamente" leva à tela de entrada com `next`. */
  reauthProvider?: ReauthProvider | null;
}) {
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState<"unlock" | "bio" | "signout" | "reauth" | null>(null);
  const [bioEnrolled, setBioEnrolled] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const hostRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const reauthRef = useRef<HTMLButtonElement>(null);

  // Tudo o que está fora da tela de bloqueio fica inerte (teclado, leitor de tela e cliques).
  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const touched: Element[] = [];
    for (const el of Array.from(document.body.children)) {
      if (el.contains(host) || el.hasAttribute("inert")) continue;
      el.setAttribute("inert", "");
      el.setAttribute("aria-hidden", "true");
      touched.push(el);
    }
    (inputRef.current ?? reauthRef.current)?.focus();
    return () => {
      for (const el of touched) {
        el.removeAttribute("inert");
        el.removeAttribute("aria-hidden");
      }
    };
  }, []);

  useEffect(() => {
    setBioEnrolled(!!userId && isBiometricsEnrolled(userId));
  }, [userId]);

  async function unlockWithBiometrics() {
    if (!userId || busy) return;
    setBusy("bio");
    setError(null);
    try {
      if (await verifyBiometricCredential(userId)) {
        setPassword("");
        onUnlocked();
        return;
      }
      setError("Identificação biométrica não reconhecida. Use sua senha ou entre novamente.");
    } finally {
      setBusy(null);
    }
  }

  async function unlock(e: React.FormEvent) {
    e.preventDefault();
    if (!email || !password || busy) return;
    setBusy("unlock");
    setError(null);
    try {
      const { error: authError } = await supabase.auth.signInWithPassword({ email, password });
      if (authError) {
        setError(
          /invalid|credentials|password/i.test(authError.message)
            ? "Senha incorreta. Confira e tente de novo."
            : "Não foi possível confirmar agora. Tente de novo em instantes.",
        );
        return;
      }
      setPassword("");
      onUnlocked();
    } catch {
      setError("Não foi possível confirmar agora. Tente de novo em instantes.");
    } finally {
      setBusy(null);
    }
  }

  async function signOut() {
    setBusy("signout");
    try {
      await onSignOut();
    } finally {
      setBusy(null);
    }
  }

  /**
   * Reautenticação imediata preservando o estado: congela as janelas, encerra a sessão e abre direto o provedor
   * da conta. A volta cai na mesma tela (Microsoft passa pela entrada, que segue o `next` já validado).
   */
  async function reAuth() {
    if (busy) return;
    setBusy("reauth");
    setError(null);
    freezeWindowRestoreForReauth(userId);
    const current = window.location.pathname + window.location.search + window.location.hash;
    const authNext = `/auth?next=${encodeURIComponent(current)}`;
    try {
      await onReauth?.();
    } catch {
      /* silent — the provider sign-in below replaces the session anyway */
    }
    if (reauthProvider) {
      try {
        const origin = window.location.origin;
        const result = await lovable.auth.signInWithOAuth(reauthProvider, {
          redirect_uri:
            reauthProvider === "microsoft" ? `${origin}${authNext}` : `${origin}${current}`,
          ...(reauthProvider === "google" && email ? { extraParams: { login_hint: email } } : {}),
        });
        if (!result.error) {
          if (!result.redirected) window.location.href = current;
          return;
        }
      } catch {
        /* silent — falls back to the sign-in page below */
      }
    }
    window.location.href = authNext;
  }

  const secondaryCls = "border-[color-mix(in_oklab,var(--foreground)_14%,transparent)] bg-card";
  const primaryCls =
    "border-0 bg-gradient-to-r from-brand-purple to-brand-magenta text-white shadow-none hover:opacity-95";

  const node = (
    <div
      ref={hostRef}
      data-session-lock
      role="dialog"
      aria-modal="true"
      aria-labelledby="session-lock-title"
      aria-describedby="session-lock-desc"
      className="pointer-events-auto fixed inset-0 z-[2147483600] grid place-items-center bg-background/95 p-4 backdrop-blur-md"
    >
      <form
        onSubmit={unlock}
        className="w-full max-w-[400px] rounded-[18px] bg-card p-6 text-center shadow-xl ring-1 ring-border"
      >
        <span className="mx-auto mb-3 grid size-11 place-items-center rounded-full bg-foreground/[0.06] text-foreground">
          <Lock className="size-5" aria-hidden />
        </span>
        <h2
          id="session-lock-title"
          className="font-display text-[19px] leading-tight text-foreground lg:text-[21px]"
        >
          Sessão Bloqueada por Inatividade
        </h2>
        <p id="session-lock-desc" className="mt-2 text-[13px] leading-[1.45] text-muted-foreground">
          Para proteger dados confidenciais, confirme sua senha para continuar de onde parou.
        </p>
        {email && (
          <p className="mt-3 truncate text-[12.5px] font-semibold text-foreground">{email}</p>
        )}

        {bioEnrolled && (
          <Button
            type="button"
            variant="outline"
            onClick={() => void unlockWithBiometrics()}
            disabled={busy !== null}
            className={`mt-4 h-10 w-full rounded-[12px] text-[14px] font-semibold ${secondaryCls}`}
          >
            {busy === "bio" ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <Fingerprint className="size-4 text-brand-purple" aria-hidden />
            )}
            Desbloquear com Biometria
          </Button>
        )}

        {canUsePassword ? (
          <label className="mt-4 block text-left">
            <span className="sr-only">Senha</span>
            <input
              ref={inputRef}
              type="password"
              autoComplete="current-password"
              aria-label="Senha"
              placeholder="Sua senha"
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                setError(null);
              }}
              className="h-10 w-full rounded-[10px] border border-border bg-background px-3 text-[14px] text-foreground outline-none focus:ring-2 focus:ring-ring"
            />
          </label>
        ) : bioEnrolled ? null : (
          <p className="mt-4 text-[12.5px] leading-[1.45] text-muted-foreground">
            Sua conta entra sem senha (Google ou Microsoft). Toque em “Entrar novamente” para
            continuar.
          </p>
        )}
        {error && (
          <p role="alert" className="mt-2 text-left text-[12.5px] font-medium text-destructive">
            {error}
          </p>
        )}

        {/* Rodapé oficial de janela (WINDOW_FOOT_BUTTONS): meio a meio, 40px, principal (degradê) à direita. */}
        <div data-session-lock-foot className={`mt-5 flex flex-row gap-2.5 ${WINDOW_FOOT_BUTTONS}`}>
          <Button
            type="button"
            variant="outline"
            onClick={signOut}
            disabled={busy !== null}
            className={secondaryCls}
          >
            {busy === "signout" ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <LogOut className="size-4" aria-hidden />
            )}
            Sair da Conta
          </Button>
          {canUsePassword ? (
            <Button
              type="submit"
              variant="default"
              disabled={busy !== null || !password}
              className={primaryCls}
            >
              {busy === "unlock" && <Loader2 className="size-4 animate-spin" />}
              Desbloquear
            </Button>
          ) : (
            <Button
              ref={reauthRef}
              type="button"
              variant="default"
              onClick={() => void reAuth()}
              disabled={busy !== null}
              className={primaryCls}
            >
              {busy === "reauth" ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <LogIn className="size-4" aria-hidden />
              )}
              Entrar novamente
            </Button>
          )}
        </div>
      </form>
    </div>
  );
  return typeof document === "undefined" ? null : createPortal(node, document.body);
}

/**
 * Monta o bloqueio no painel: liga o `useIdleLock` e, bloqueado, mostra a `SessionLockOverlay`.
 * `onSignedOut(next)` leva para a entrada depois que a sessão é encerrada (manual ou pelas 2 h).
 *
 * Fase 48.2 (13/12/2026): sair pela tela de bloqueio é REAUTENTICAR, não abandonar o trabalho.
 * Antes de encerrar a sessão, congela as janelas abertas (`freezeWindowRestoreForReauth`) e guarda
 * o endereço completo (caminho + filtros + âncora) em `next`, para a entrada devolver a pessoa à
 * mesma tela, com as mesmas janelas e etapas abertas.
 */
export function SessionLockGuard({
  onSignedOut,
}: {
  onSignedOut: (next: string) => void | Promise<void>;
}) {
  const [user, setUser] = useState<{
    id: string | null;
    email: string | null;
    canUsePassword: boolean;
    provider: ReauthProvider | null;
  } | null>(null);
  const userIdRef = useRef<string | null>(null);
  const signOut = async () => {
    freezeWindowRestoreForReauth(userIdRef.current);
    const current = window.location.pathname + window.location.search + window.location.hash;
    try {
      await endSessionWithin(supabase.auth.signOut());
    } finally {
      await onSignedOut(current);
    }
  };
  const { isLocked, unlock, reset } = useIdleLock({ onSignOut: signOut });

  useEffect(() => {
    let alive = true;
    void supabase.auth.getUser().then(({ data }) => {
      if (!alive) return;
      const u = data.user;
      const providers = (u?.app_metadata?.providers as string[] | undefined) ?? [
        u?.app_metadata?.provider as string,
      ];
      userIdRef.current = u?.id ?? null;
      setUser({
        id: u?.id ?? null,
        email: u?.email ?? null,
        canUsePassword: !!u?.email && providers.includes("email"),
        provider: reauthProviderOf(providers),
      });
    });
    return () => {
      alive = false;
    };
  }, []);

  if (!isLocked) return null;
  return (
    <SessionLockOverlay
      userId={user?.id ?? null}
      email={user?.email ?? null}
      canUsePassword={user?.canUsePassword ?? true}
      onUnlocked={unlock}
      onSignOut={async () => {
        reset();
        await signOut();
      }}
      reauthProvider={user?.provider ?? null}
      onReauth={async () => {
        // Fase 48.4: limpa o bloqueio guardado e encerra só a sessão deste aparelho (rápido); o provedor abre em seguida.
        reset();
        await endSessionWithin(supabase.auth.signOut({ scope: "local" }));
      }}
    />
  );
}
