import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { lovable } from "@/integrations/lovable";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { MessageCircle, Sparkles, Zap, ShieldCheck, Grid2X2, MailCheck } from "lucide-react";
import conciergeLogo from "@/assets/concierge-logo.png";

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
  const [name, setName] = useState("");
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
          options: { data: { full_name: name }, emailRedirectTo: postAuthAbsolute() },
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
      toast.error(err instanceof Error ? err.message : "Erro ao autenticar");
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
      setResendCooldown(30);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Não foi possível reenviar agora.");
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
    <div className="min-h-screen flex flex-col bg-[#FDF9F2] dark:bg-background">
      <header className="px-6 py-5 max-w-6xl mx-auto w-full">
        <Link to="/" className="inline-flex items-center gap-2.5">
          <img src={conciergeLogo} alt="ConciergeIA" className="size-9 object-contain" />
          <span className="font-display text-xl text-foreground">ConciergeIA</span>
        </Link>
      </header>

      <main className="flex-1 grid lg:grid-cols-2 gap-10 items-center max-w-6xl mx-auto w-full px-6 pb-16">
        {/* Ilustração / side visual — só desktop */}
        <aside className="hidden lg:flex flex-col gap-6 pr-8">
          <div
            className="rounded-3xl p-8 text-white shadow-xl"
            style={{ background: "linear-gradient(135deg, var(--color-brand-purple) 0%, var(--color-brand-magenta) 100%)" }}
          >
            <div className="flex items-center gap-2 text-white/90 text-xs uppercase tracking-[0.2em] font-semibold">
              <Sparkles className="size-4" /> IA que atende por você
            </div>
            <h2 className="mt-4 font-display text-3xl leading-tight">
              Seus hóspedes tirando dúvidas às 3h da manhã?
            </h2>
            <p className="mt-3 text-white/90 text-sm leading-relaxed">
              O ConciergeIA responde em segundos, no idioma do hóspede, com o tom da sua marca.
            </p>

            {/* Mini mockup de chat */}
            <div className="mt-6 rounded-2xl bg-white/10 backdrop-blur p-4 border border-white/20 space-y-2.5">
              <div className="flex justify-end">
                <div className="bg-white text-zinc-900 border-0 text-[13px] rounded-2xl rounded-br-sm px-3 py-2 max-w-[80%] shadow">
                  Qual o wifi da casa?
                </div>
              </div>
              <div className="flex items-start gap-2">
                <div className="size-7 rounded-full bg-white/95 grid place-items-center shrink-0">
                  <img src={conciergeLogo} alt="" className="size-5 object-contain" />
                </div>
                <div className="bg-black/40 text-white text-[13px] rounded-2xl rounded-bl-sm px-3 py-2 max-w-[85%]">
                  Claro! O wifi é <b>CasaVerão-2G</b> e a senha <b>bemvindo2026</b>. Precisa de mais alguma coisa? 🌊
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
              <div key={f.label} className="rounded-2xl bg-card text-card-foreground p-4 border border-border shadow-sm">
                <f.icon className="size-5 text-brand-purple" />
                <div className="mt-2 text-xs font-semibold">{f.label}</div>
              </div>
            ))}
          </div>
        </aside>

        {/* Card de login */}
        <div className="w-full max-w-md mx-auto lg:mx-0 lg:ml-auto bg-card text-card-foreground rounded-3xl shadow-xl border border-border p-8 sm:p-10">
          <div className="flex flex-col items-center text-center mb-6 lg:hidden">
            <img src={conciergeLogo} alt="ConciergeIA" className="size-14 object-contain" />
          </div>

          {/* Sem whitespace-nowrap: num celular estreito (~360px) com o card
              padded em p-8, "Bem-vindo de volta" em fonte de destaque podia
              ficar maior que o espaço disponível e cortar na margem direita.
              text-balance já deixa a quebra de linha (quando necessária)
              visualmente equilibrada. */}
          {pendingConfirmEmail ? (
            <div data-testid="confirm-email-pending" className="flex min-w-0 flex-col items-center text-center">
              <div className="size-12 rounded-2xl bg-success/10 text-success grid place-items-center mb-4">
                <MailCheck className="size-6" aria-hidden="true" />
              </div>
              <h1 className="font-display text-[26px] sm:text-3xl text-foreground text-balance">Confirme seu e-mail</h1>
              <p className="text-sm text-muted-foreground mt-3 min-w-0 break-words">
                Enviamos um link de ativação para <strong className="text-foreground break-all">{pendingConfirmEmail}</strong>. Clique no link para ativar sua conta e prosseguir para o cadastro do seu plano.
              </p>
              <Button
                type="button"
                variant="outline"
                onClick={handleResendConfirmation}
                disabled={resending || resendCooldown > 0}
                className="w-full min-w-0 rounded-full h-11 mt-6 text-sm"
              >
                {resendCooldown > 0
                  ? `Reenviar em ${resendCooldown}s`
                  : resending
                    ? "Reenviando…"
                    : "Reenviar e-mail de confirmação"}
              </Button>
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
          <h1 className="font-display text-[26px] sm:text-3xl text-foreground text-balance">
            {mode === "signin" ? "Bem-vindo de volta" : "Crie sua conta"}
          </h1>

          <p className="text-sm text-muted-foreground mt-2 mb-7">
            {mode === "signin" ? "Acesse seu ConciergeIA" : "Cobrança por imóvel físico gerenciado"}
          </p>
          {mode === "signup" && (
            <div
              data-testid="signup-guarantee"
              className="-mt-4 mb-6 flex min-w-0 items-start gap-2 rounded-2xl border border-success/30 bg-success/10 px-3 py-2.5 text-left text-xs leading-snug text-foreground"
            >
              <ShieldCheck className="mt-px size-4 shrink-0 text-success" aria-hidden="true" />
              <span className="min-w-0 break-words">
                <strong className="font-semibold">Garantia de 7 dias:</strong> imóvel desativado em até 7 dias da 1ª ativação é estornado automaticamente no cartão.
              </span>
            </div>
          )}

          <Button
            onClick={handleGoogle}
            disabled={loading}
            variant="outline"
            className="w-full rounded-full h-11 border-border bg-card text-foreground hover:bg-accent hover:text-accent-foreground"
          >
            Continuar com Google
          </Button>

          <Button
            onClick={handleApple}
            disabled={loading}
            variant="outline"
            className="w-full rounded-full h-11 mt-3 border-border bg-card text-foreground hover:bg-accent hover:text-accent-foreground"
          >
            Continuar com Apple
          </Button>

          <Button
            type="button"
            onClick={handleMicrosoft}
            disabled={loading}
            variant="outline"
            className="w-full min-w-0 rounded-full h-11 mt-3 gap-2 text-sm"
          >
            <Grid2X2 className="size-4 shrink-0" aria-hidden="true" />
            Continuar com Microsoft
          </Button>

          <div className="flex items-center gap-3 my-6">
            <div className="flex-1 h-px bg-border" />
            <span className="text-[10px] uppercase tracking-widest text-muted-foreground/60">ou</span>
            <div className="flex-1 h-px bg-border" />
          </div>

          <form onSubmit={handleEmail} className="space-y-3">
            {mode === "signup" && (
              <div>
                <Label htmlFor="name">Nome</Label>
                <Input id="name" value={name} onChange={(e) => setName(e.target.value)} required maxLength={120} className="bg-card border-border text-foreground" />
              </div>
            )}
            <div>
              <Label htmlFor="email">Email</Label>
              <Input id="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required maxLength={200} className="bg-card border-border text-foreground" />
            </div>
            <div>
              <Label htmlFor="password">Senha</Label>
              <Input id="password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={6} maxLength={72} className="bg-card border-border text-foreground" />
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
            <Button
              type="submit"
              disabled={loading}
              className="w-full rounded-full h-11 text-white border-0 shadow-lg hover:opacity-95 transition"
              style={{ background: "linear-gradient(135deg, var(--color-brand-purple) 0%, var(--color-brand-magenta) 100%)" }}
            >
              {mode === "signin" ? "Entrar" : "Criar conta grátis"}
            </Button>
          </form>

          <p className="text-[11px] text-center text-muted-foreground mt-4">Ao continuar, você concorda com nossos <a href="/termos" target="_blank" rel="noopener noreferrer" className="underline hover:text-foreground">Termos de Uso</a> e <a href="/privacidade" target="_blank" rel="noopener noreferrer" className="underline hover:text-foreground">Política de Privacidade</a>.</p>

          <p className="text-xs text-center text-muted-foreground mt-6">
            {mode === "signin" ? "Novo por aqui?" : "Já tem conta?"}{" "}
            <button type="button"
              onClick={() => setMode(mode === "signin" ? "signup" : "signin")}
              className="underline font-semibold text-foreground"
            >
              {mode === "signin" ? "Crie sua conta" : "Entre"}
            </button>
          </p>
          </>
          )}
        </div>
      </main>
    </div>
  );
}
