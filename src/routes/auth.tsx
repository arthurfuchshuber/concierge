import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { lovable } from "@/integrations/lovable";
import { Input } from "@/components/ui/input";
import { InfoTitle } from "@/components/ds/InfoTitle";
import { toast } from "sonner";
import { MessageCircle, Sparkles, Zap, ShieldCheck, MailCheck } from "lucide-react";
import conciergeLogo from "@/assets/concierge-logo.png";
import { BrandHeader } from "@/components/onboarding/BrandHeader";
import { friendlyAuthError } from "@/lib/friendly-auth-error";

export const Route = createFileRoute("/auth")({
  validateSearch: (s: Record<string, unknown>) => ({
    next:
      typeof s.next === "string" &&
      /^\/(?![/\\])[^\\\s]*$/.test(s.next) &&
      !/[\u0000-\u001f]/.test(s.next)
        ? s.next
        : undefined,
  }),
  head: () => ({
    meta: [
      { title: "Acessar Plataforma | ConciergeIA" },
      { name: "description", content: "Acesse o painel operacional da sua hospedagem com ConciergeIA." },
      { property: "og:title", content: "Acessar Plataforma | ConciergeIA" },
      { property: "og:description", content: "Acesse o painel operacional da sua hospedagem com ConciergeIA." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { property: "og:url", content: "/auth" },
      { name: "robots", content: "noindex" },
    ],
    links: [{ rel: "canonical", href: "/auth" }],
  }),
  component: AuthPage,
});

function AuthPage() {
  const navigate = useNavigate();
  const { next } = Route.useSearch();
  // Todo acesso cai na PRIMEIRA página do menu (15/11/2026): `next` só vale para link
  // profundo de um item específico (tem `?`); página solta volta para a porta de entrada,
  // que escolhe a primeira página liberada.
  // EXCEÇÃO (Fase 48.2, 13/12/2026): rota interna do painel (`/admin…`, mesmo sem `?`) é
  // respeitada por inteiro — é a volta da tela de bloqueio para a tela exata onde a pessoa estava.
  const isInternalAdminNext =
    typeof next === "string" && /^\/admin(?:[/?#]|$)/.test(next) && /^\/(?![/\\])[^\\\s]*$/.test(next);
  const deepNext = isInternalAdminNext ? next : next && next.includes("?") ? next : undefined;
  const postAuthTo = deepNext ?? "/admin";
  const postAuthAbsolute = () =>
    typeof window !== "undefined" ? `${window.location.origin}${postAuthTo}` : postAuthTo;
  const goPostAuth = () => {
    if (deepNext) {
      // Só navega se o destino resolver na mesma origem.
      try {
        const u = new URL(postAuthTo, window.location.origin);
        if (u.origin === window.location.origin) {
          window.location.href = u.pathname + u.search + u.hash;
          return;
        }
      } catch {
        /* silent — invalid redirect URL falls back to default */
      }
      navigate({ to: "/admin" });
    }
    else navigate({ to: "/admin" });
  };
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  // Cadastro feito, mas o Supabase exige confirmação por e-mail (sem sessão):
  // mostramos a tela "Confirme seu e-mail" em vez de deixar o formulário mudo.
  const [pendingConfirmEmail, setPendingConfirmEmail] = useState<string | null>(null);
  const [resendCooldown, setResendCooldown] = useState(0);
  const [resending, setResending] = useState(false);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const t = window.setTimeout(() => setResendCooldown((s) => Math.max(0, s - 1)), 1000);
    return () => window.clearTimeout(t);
  }, [resendCooldown]);

  useEffect(() => {
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event) => {
      if (event !== "SIGNED_IN") return;
      // Defer Auth calls until the listener's internal lock is released.
      window.setTimeout(() => {
        supabase.auth.getUser().then(({ data }) => {
          if (data.user) goPostAuth();
        });
      }, 0);
    });
    supabase.auth.getUser().then(({ data }) => {
      if (data.user) goPostAuth();
    });
    return () => subscription.unsubscribe();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleForgot() {
    const target = email.trim().toLowerCase();
    if (!/^\S+@\S+\.\S+$/.test(target)) {
      toast.error("Digite seu e-mail no campo acima e toque de novo em \"Esqueci minha senha\".");
      return;
    }
    setLoading(true);
    const { error } = await supabase.auth.resetPasswordForEmail(target, {
      redirectTo: `${window.location.origin}/definir-senha`,
    });
    setLoading(false);
    if (error) {
      toast.error("Não foi possível enviar o e-mail agora. Tente de novo em alguns minutos.");
      return;
    }
    toast.success("Enviamos um link para criar uma nova senha. Confira seu e-mail (e a caixa de spam).", { duration: 10000 });
  }

  async function handleEmail(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    try {
      if (mode === "signup") {
        const { data, error } = await supabase.auth.signUp({
          email,
          password,
          options: { emailRedirectTo: postAuthAbsolute() },
        });
        if (error) throw error;
        if (data?.session) {
          goPostAuth();
        } else {
          setPendingConfirmEmail(email.trim());
          setResendCooldown(0);
        }
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
        try {
          const { recordClientEvent } = await import("@/lib/audit.functions");
          await recordClientEvent({
            data: {
              eventType: "login_success",
              eventCategory: "AUTHENTICATION",
              description: "Login por e-mail e senha.",
            },
          });
        } catch { /* silent — audit log failure must never block login */ }
        goPostAuth();

      }
    } catch (err) {
      toast.error(friendlyAuthError(err));
    } finally {
      setLoading(false);
    }
  }

  async function handleResendConfirmation() {
    if (!pendingConfirmEmail || resendCooldown > 0 || resending) return;
    setResending(true);
    try {
      const { error } = await supabase.auth.resend({
        type: "signup",
        email: pendingConfirmEmail,
        options: { emailRedirectTo: postAuthAbsolute() },
      });
      if (error) throw error;
      toast.success("E-mail de confirmação reenviado. Confira também a caixa de spam.");
      setResendCooldown(60);
    } catch (err) {
      toast.error(friendlyAuthError(err));
    } finally {
      setResending(false);
    }
  }

  async function handleGoogle() {
    setLoading(true);
    try {
      const result = await lovable.auth.signInWithOAuth("google", {
        redirect_uri: postAuthAbsolute(),
        extraParams: { prompt: "select_account" },
      });
      if (result.error) { toast.error("Erro com Google. Tente novamente."); return; }
      if (result.redirected) return;
      goPostAuth();
    } finally { setLoading(false); }
  }

  async function handleApple() {
    setLoading(true);
    try {
      const result = await lovable.auth.signInWithOAuth("apple", { redirect_uri: postAuthAbsolute() });
      if (result.error) { toast.error("Erro com Apple. Tente novamente."); return; }
      if (result.redirected) return;
      goPostAuth();
    } finally { setLoading(false); }
  }

  async function handleMicrosoft() {
    setLoading(true);
    try {
      // OAuth returns to a public page; the existing validated `next` is
      // followed only after Auth confirms the signed-in user.
      const callback = new URL("/auth", window.location.origin);
      if (deepNext) callback.searchParams.set("next", deepNext);
      const result = await lovable.auth.signInWithOAuth("microsoft", {
        redirect_uri: callback.href,
      });
      if (result.error) {
        toast.error("Erro com Microsoft. Tente novamente.");
        return;
      }
      if (result.redirected) return;
      const { data, error } = await supabase.auth.getUser();
      if (error || !data.user) {
        toast.error("Não foi possível confirmar seu login Microsoft. Tente novamente.");
        return;
      }
      goPostAuth();
    } catch {
      toast.error("Erro com Microsoft. Tente novamente.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex min-h-screen flex-col bg-[#FDF9F2] dark:bg-background">
      <BrandHeader />

      <main className="flex flex-1 items-center justify-center px-6 pb-[76px]">
        <div className="grid w-full max-w-[1152px] items-center gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,520px)]">
        {/* Ilustração / side visual — só desktop */}
        <aside className="hidden flex-col gap-6 pr-8 lg:flex">
          <div
            className="rounded-[32px] p-8 text-white shadow-[0_20px_25px_-5px_rgba(0,0,0,0.12)]"
            style={{ background: "linear-gradient(135deg, var(--color-brand-purple) 0%, var(--color-brand-magenta) 100%)" }}
          >
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.2em] text-white/90">
              <Sparkles className="size-4" /> IA que atende por você
            </div>
            <h2 className="mt-4 font-display text-[30px] font-bold leading-[1.2]">
              Seus hóspedes tirando dúvidas às 3h da manhã?
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-white/90">
              O ConciergeIA responde em segundos, no idioma do hóspede, com o tom da sua marca.
            </p>

            {/* Mini mockup de chat */}
            <div className="mt-6 grid gap-2.5 rounded-3xl border border-white/20 bg-white/10 p-4">
              <div className="flex justify-end">
                <div className="max-w-[80%] rounded-[24px_24px_12px_24px] bg-white px-3 py-2 text-[13px] text-zinc-900">
                  Qual o wifi da casa?
                </div>
              </div>
              <div className="flex items-start gap-2">
                <div className="grid size-7 shrink-0 place-items-center rounded-full bg-white/95">
                  <img src={conciergeLogo} alt="" className="size-5 object-contain" />
                </div>
                <div className="max-w-[85%] rounded-[24px_24px_24px_12px] bg-black/40 px-3 py-2 text-[13px] text-white">
                  Claro! O wifi é <b>CasaVerão-2G</b> e a senha <b>bemvindo2026</b>. Precisa de mais alguma coisa?
                </div>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            {[
              { icon: Zap, label: "Respostas em 3s" },
              { icon: MessageCircle, label: "PT · EN · ES" },
              { icon: ShieldCheck, label: "LGPD" },
            ].map((f) => (
              <div key={f.label} className="ds-3d rounded-3xl bg-card p-4 text-card-foreground">
                <f.icon className="size-5 text-brand-purple" />
                <div className="mt-2 text-xs font-semibold">{f.label}</div>
              </div>
            ))}
          </div>
        </aside>

        {/* Card de login */}
        <div className="flex justify-center lg:justify-end">
        <div className="ds-3d w-full max-w-[448px] rounded-[32px] bg-card p-8 text-card-foreground shadow-[0_20px_25px_-5px_rgba(0,0,0,0.08)] lg:max-w-[520px] lg:p-10">
          {pendingConfirmEmail ? (
            <div data-testid="confirm-email-pending" className="flex min-w-0 flex-col items-center text-center">
              <div className="mb-4 grid size-12 place-items-center rounded-full bg-success/10 text-success">
                <MailCheck className="size-6" aria-hidden="true" />
              </div>
              <InfoTitle
                title="Confirmação de E-mail"
                info={
                  <>
                    Enviamos um link de ativação para{" "}
                    <strong className="break-all text-foreground">{pendingConfirmEmail}</strong>. Clique no link para
                    ativá-la e acessá-la.
                  </>
                }
              />
              <button
                type="button"
                onClick={handleResendConfirmation}
                disabled={resending || resendCooldown > 0}
                className="mt-6 flex h-11 w-full min-w-0 items-center justify-center gap-2 overflow-hidden whitespace-nowrap rounded-full border border-border bg-card px-4 text-sm font-semibold text-foreground transition-colors hover:bg-accent/10 disabled:opacity-50"
              >
                <span className="min-w-0 truncate">
                  {resendCooldown > 0
                    ? `Reenviar em ${resendCooldown}s`
                    : resending
                      ? "Reenviando…"
                      : "Reenviar e-mail de confirmação"}
                </span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setPendingConfirmEmail(null);
                  setResendCooldown(0);
                }}
                className="mt-4 text-xs font-semibold text-muted-foreground underline hover:text-foreground"
              >
                Usar outro e-mail / Voltar
              </button>
            </div>
          ) : (
          <>
          <InfoTitle
            title={mode === "signin" ? "Hospedagem no Piloto Automático" : "Nova Conta"}
            short={mode === "signin" ? "Piloto Automático" : "Nova Conta"}
            info={mode === "signin" ? "Acesse seu ConciergeIA" : "Pague por imóvel sincronizado!"}
            className="mb-7"
          />
          {mode === "signup" && (
            <div
              data-testid="signup-guarantee"
              className="-mt-4 mb-6 flex min-w-0 items-center justify-center gap-2 rounded-2xl border border-success/30 bg-success/10 px-3 py-2.5 text-center text-xs leading-snug text-foreground"
            >
              <ShieldCheck className="size-4 shrink-0 text-success" aria-hidden="true" />
              <strong className="min-w-0 font-semibold">Garantia de reembolso em até 7 dias!</strong>
            </div>
          )}

          <div className="flex gap-3">
            <SocialButton label="Google" onClick={handleGoogle} disabled={loading}>
              <GoogleIcon />
            </SocialButton>
            <SocialButton label="Apple" onClick={handleApple} disabled={loading}>
              <AppleIcon />
            </SocialButton>
            <SocialButton label="Microsoft" onClick={handleMicrosoft} disabled={loading}>
              <MicrosoftIcon />
            </SocialButton>
          </div>

          <div className="my-6 flex items-center gap-3">
            <div className="h-px flex-1 bg-border" />
            <span className="text-[10px] uppercase tracking-widest text-muted-foreground/60">ou</span>
            <div className="h-px flex-1 bg-border" />
          </div>

          <form onSubmit={handleEmail} className="flex flex-col gap-3">
            <label className="block">
              <span className="mb-1.5 block text-sm font-medium">Email</span>
              <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required maxLength={200} className="rounded-[14px] border-border bg-card text-foreground" />
            </label>
            <div>
              <label className="block">
                <span className="mb-1.5 block text-sm font-medium">Senha</span>
                <Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={6} maxLength={72} className="rounded-[14px] border-border bg-card text-foreground" />
              </label>
              {mode === "signin" && (
                <div className="mt-1.5 text-right">
                  <button
                    type="button"
                    onClick={handleForgot}
                    className="text-xs font-semibold text-muted-foreground underline"
                  >
                    Esqueci minha senha
                  </button>
                </div>
              )}
            </div>
            <button
              type="submit"
              disabled={loading}
              className="flex h-11 w-full min-w-0 items-center justify-center overflow-hidden whitespace-nowrap rounded-full border-0 px-4 text-sm font-semibold text-white shadow-[0_10px_15px_-3px_rgba(124,26,216,0.25)] transition hover:opacity-95 disabled:opacity-60"
              style={{ background: "linear-gradient(135deg, var(--color-brand-purple) 0%, var(--color-brand-magenta) 100%)" }}
            >
              <span className="min-w-0 truncate">{mode === "signin" ? "Entrar" : "Criar conta grátis"}</span>
            </button>
          </form>

          <p className="mt-4 text-center text-[11px] text-muted-foreground">Ao continuar, você concorda com nossos <a href="/termos" target="_blank" rel="noopener noreferrer" className="underline hover:text-foreground">Termos de Uso</a> e <a href="/privacidade" target="_blank" rel="noopener noreferrer" className="underline hover:text-foreground">Política de Privacidade</a>.</p>

          <p className="mt-6 text-center text-xs text-muted-foreground">
            {mode === "signin" ? "Novo por aqui?" : "Já tem conta?"}{" "}
            <button type="button"
              onClick={() => setMode(mode === "signin" ? "signup" : "signin")}
              className="font-semibold text-foreground underline"
            >
              {mode === "signin" ? "Crie sua conta" : "Entre"}
            </button>
          </p>
          </>
          )}
        </div>
        </div>
        </div>
      </main>
    </div>
  );
}

function SocialButton({ label, onClick, disabled, children }: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={`Continuar com ${label}`}
      title={`Continuar com ${label}`}
      onClick={onClick}
      disabled={disabled}
      className="flex h-12 min-w-0 flex-1 items-center justify-center rounded-full border border-border bg-card text-foreground transition-colors hover:bg-accent/10 disabled:opacity-50"
    >
      {children}
    </button>
  );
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

function AppleIcon() {
  return (
    <svg width="20" height="22" viewBox="0 0 384 512" aria-hidden="true">
      <path fill="currentColor" d="M318.7 268.7c-.2-36.7 16.4-64.4 50-84.8-18.8-26.9-47.2-41.7-84.7-44.6-35.5-2.8-74.3 20.7-88.5 20.7-15 0-49.4-19.7-76.4-19.7C63.3 141.2 4 184.8 4 273.5q0 39.3 14.4 81.2c12.8 36.7 59 126.7 107.2 125.2 25.2-.6 43-17.9 75.8-17.9 31.8 0 48.3 17.9 76.4 17.9 48.6-.7 90.4-82.5 102.6-119.3-65.2-30.7-61.7-90-61.7-91.9zm-56.6-164.2c27.3-32.4 24.8-61.9 24-72.5-24.1 1.4-52 16.4-67.9 34.9-17.5 19.8-27.8 44.3-25.6 71.9 26.1 2 49.9-11.4 69.5-34.3z" />
    </svg>
  );
}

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

