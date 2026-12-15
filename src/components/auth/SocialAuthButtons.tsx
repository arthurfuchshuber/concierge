import { useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { lovable } from "@/integrations/lovable";
import { cn } from "@/lib/utils";

/**
 * Login social PADRÃO do sistema inteiro (regra do titular, 15/12/2026):
 * toda tela ou janela de entrada usa este componente, com o quarteto
 * Gmail, Outlook, Hotmail e Apple, sempre nessa ordem.
 *
 * - `variant="compact"`: 4 ícones lado a lado (cards estreitos, /auth).
 * - `variant="list"`: botões largos "Continuar com …" (telas isoladas, /checklist).
 *
 * Outlook e Hotmail usam o mesmo provedor (conta Microsoft): os dois botões
 * existem porque a pessoa reconhece o nome do próprio e-mail, mas abrem a
 * mesma tela de entrada da Microsoft. A Microsoft sempre volta por `/auth`
 * (callback validado) e só segue para `next` depois que o Auth confirma o usuário.
 */

export type SocialProviderId = "gmail" | "outlook" | "hotmail" | "apple";
type OAuthProviderId = "google" | "microsoft" | "apple";

export const SOCIAL_PROVIDERS: ReadonlyArray<{ id: SocialProviderId; label: string; oauth: OAuthProviderId }> = [
  { id: "gmail", label: "Gmail", oauth: "google" },
  { id: "outlook", label: "Outlook", oauth: "microsoft" },
  { id: "hotmail", label: "Hotmail", oauth: "microsoft" },
  { id: "apple", label: "Apple", oauth: "apple" },
];

/** Caminho interno seguro (mesma regra do `validateSearch` de /auth). */
export function isSafeInternalPath(p: unknown): p is string {
  return typeof p === "string" && /^\/(?![/\\])[^\\\s]*$/.test(p) && !/[\u0000-\u001f]/.test(p);
}

/** Endereços de volta de cada provedor para um destino interno `next`. */
export function socialRedirectUris(origin: string, next: string | undefined) {
  const target = isSafeInternalPath(next) ? next : undefined;
  const callback = new URL("/auth", origin);
  if (target) callback.searchParams.set("next", target);
  return {
    // Google e Apple voltam direto para o destino (padrão: porta de entrada do painel).
    direct: `${origin}${target ?? "/admin"}`,
    // Microsoft volta pela rota pública /auth, que confere o usuário antes de seguir.
    microsoft: callback.href,
  };
}

export function socialErrorMessage(label: string, emailFallback = true) {
  return emailFallback
    ? `Não foi possível conectar com ${label}. Tente por e-mail ou outro provedor.`
    : `Não foi possível conectar com ${label}. Tente com outro provedor.`;
}

type Props = {
  variant: "compact" | "list";
  /** Destino interno depois do login (ex.: "/checklist"). Sem ele, o painel. */
  next?: string;
  /** Chamado quando o login termina sem sair da página (janela do provedor). */
  onSignedIn?: () => void;
  /** Avisa quem usa o componente enquanto um provedor está abrindo. */
  onBusyChange?: (busy: boolean) => void;
  /** Bloqueio externo (ex.: formulário de e-mail enviando). */
  disabled?: boolean;
  /** A tela também oferece entrar por e-mail? Muda só o texto do aviso de erro. */
  emailFallback?: boolean;
  className?: string;
};

export function SocialAuthButtons({
  variant,
  next,
  onSignedIn,
  onBusyChange,
  disabled = false,
  emailFallback = true,
  className,
}: Props) {
  const [busy, setBusy] = useState<SocialProviderId | null>(null);

  const setBusyState = (v: SocialProviderId | null) => {
    setBusy(v);
    onBusyChange?.(v !== null);
  };

  async function signIn(p: (typeof SOCIAL_PROVIDERS)[number]) {
    if (busy || disabled) return;
    setBusyState(p.id);
    const fail = () => {
      toast.error(socialErrorMessage(p.label, emailFallback));
      setBusyState(null);
    };
    try {
      const uris = socialRedirectUris(window.location.origin, next);
      const result = await lovable.auth.signInWithOAuth(p.oauth, {
        redirect_uri: p.oauth === "microsoft" ? uris.microsoft : uris.direct,
        ...(p.oauth === "google" ? { extraParams: { prompt: "select_account" } } : {}),
      });
      if (result.error) return fail();
      // Saiu para a página do provedor: mantém os botões travados até a troca de página.
      if (result.redirected) return;
      const { data, error } = await supabase.auth.getUser();
      if (error || !data.user) return fail();
      setBusyState(null);
      onSignedIn?.();
    } catch {
      fail();
    }
  }

  const locked = disabled || busy !== null;

  if (variant === "compact") {
    return (
      <div className={cn("grid w-full min-w-0 grid-cols-4 gap-2.5", className)} data-testid="social-auth-compact">
        {SOCIAL_PROVIDERS.map((p) => (
          <button
            key={p.id}
            type="button"
            aria-label={`Entrar com ${p.label}`}
            title={`Entrar com ${p.label}`}
            aria-busy={busy === p.id || undefined}
            onClick={() => signIn(p)}
            disabled={locked}
            className="flex h-12 min-w-0 items-center justify-center rounded-2xl border border-border bg-card text-foreground transition-colors hover:bg-accent/10 disabled:opacity-50"
          >
            <ProviderIcon id={p.id} />
          </button>
        ))}
      </div>
    );
  }

  return (
    <div className={cn("flex w-full min-w-0 flex-col gap-2.5", className)} data-testid="social-auth-list">
      {SOCIAL_PROVIDERS.map((p) => (
        <button
          key={p.id}
          type="button"
          aria-busy={busy === p.id || undefined}
          onClick={() => signIn(p)}
          disabled={locked}
          className="relative flex h-12 w-full min-w-0 items-center rounded-xl border border-border bg-card px-4 text-foreground transition-colors hover:bg-accent/10 disabled:opacity-50"
        >
          <span className="flex size-7 shrink-0 items-center justify-center" aria-hidden="true">
            <ProviderIcon id={p.id} />
          </span>
          <span className="min-w-0 flex-1 truncate px-2 text-center text-[15px] font-semibold">
            {busy === p.id ? "Conectando…" : `Continuar com ${p.label}`}
          </span>
          {/* Espaço do mesmo tamanho do ícone para o texto ficar no centro do botão. */}
          <span className="size-7 shrink-0" aria-hidden="true" />
        </button>
      ))}
    </div>
  );
}

function ProviderIcon({ id }: { id: SocialProviderId }) {
  if (id === "gmail") return <GoogleIcon />;
  if (id === "outlook") return <OutlookIcon />;
  if (id === "hotmail") return <MicrosoftIcon />;
  return <AppleIcon />;
}

function GoogleIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 48 48" aria-hidden="true">
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  );
}

/** Outlook: envelope azul com o "O" na frente. */
function OutlookIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 48 48" aria-hidden="true">
      <path fill="#1066B5" d="M18 10h24a2 2 0 0 1 2 2v24a2 2 0 0 1-2 2H18z" />
      <path fill="#28A8EA" d="M18 10h24a2 2 0 0 1 2 2v6H18z" />
      <path fill="#0A2767" d="M18 22l13 8 13-8v14a2 2 0 0 1-2 2H18z" opacity=".55" />
      <rect x="4" y="13" width="22" height="22" rx="3" fill="#0F78D4" />
      <path
        fill="#fff"
        d="M15 18.2c-3.4 0-5.6 2.5-5.6 5.8s2.2 5.8 5.6 5.8 5.6-2.5 5.6-5.8-2.2-5.8-5.6-5.8zm0 9.2c-1.9 0-3-1.5-3-3.4s1.1-3.4 3-3.4 3 1.5 3 3.4-1.1 3.4-3 3.4z"
      />
    </svg>
  );
}

/** Hotmail (conta Microsoft): os quatro quadrados da Microsoft. */
function MicrosoftIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 23 23" aria-hidden="true">
      <path fill="#F25022" d="M1 1h10v10H1z" />
      <path fill="#7FBA00" d="M12 1h10v10H12z" />
      <path fill="#00A4EF" d="M1 12h10v10H1z" />
      <path fill="#FFB900" d="M12 12h10v10H12z" />
    </svg>
  );
}

/** Apple: monocromático, segue a cor do texto (preto no claro, branco no escuro). */
function AppleIcon() {
  return (
    <svg width="20" height="22" viewBox="0 0 384 512" aria-hidden="true">
      <path
        fill="currentColor"
        d="M318.7 268.7c-.2-36.7 16.4-64.4 50-84.8-18.8-26.9-47.2-41.7-84.7-44.6-35.5-2.8-74.3 20.7-88.5 20.7-15 0-49.4-19.7-76.4-19.7C63.3 141.2 4 184.8 4 273.5q0 39.3 14.4 81.2c12.8 36.7 59 126.7 107.2 125.2 25.2-.6 43-17.9 75.8-17.9 31.8 0 48.3 17.9 76.4 17.9 48.6-.7 90.4-82.5 102.6-119.3-65.2-30.7-61.7-90-61.7-91.9zm-56.6-164.2c27.3-32.4 24.8-61.9 24-72.5-24.1 1.4-52 16.4-67.9 34.9-17.5 19.8-27.8 44.3-25.6 71.9 26.1 2 49.9-11.4 69.5-34.3z"
      />
    </svg>
  );
}
