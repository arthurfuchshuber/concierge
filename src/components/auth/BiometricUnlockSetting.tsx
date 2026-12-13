import { useEffect, useState } from "react";
import { Fingerprint, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import {
  isBiometricsAvailable,
  isBiometricsEnrolled,
  registerBiometricCredential,
  removeBiometricCredential,
} from "@/lib/biometrics";

/**
 * Meu Perfil › Segurança de Acesso: liga/desliga o desbloqueio da tela bloqueada pela biometria
 * DESTE aparelho (Fase 48.3, 13/12/2026). Sem suporte no navegador/aparelho, a linha não aparece.
 */
export function BiometricUnlockSetting() {
  const [available, setAvailable] = useState(false);
  const [user, setUser] = useState<{ id: string; email: string } | null>(null);
  const [enrolled, setEnrolled] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    void (async () => {
      const ok = await isBiometricsAvailable();
      const { data } = await supabase.auth.getUser();
      if (!alive) return;
      const u = data.user;
      setAvailable(ok);
      if (u?.id && u.email) {
        setUser({ id: u.id, email: u.email });
        setEnrolled(isBiometricsEnrolled(u.id));
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  if (!available || !user) return null;

  async function toggle() {
    if (!user || busy) return;
    if (enrolled) {
      removeBiometricCredential(user.id);
      setEnrolled(false);
      toast.success("Biometria desativada neste aparelho.");
      return;
    }
    setBusy(true);
    try {
      const ok = await registerBiometricCredential(user);
      setEnrolled(ok);
      if (ok) toast.success("Biometria ativada. Você já pode destrancar a tela bloqueada com ela neste aparelho.");
      else toast.error("Não foi possível ativar a biometria. Tente de novo e confirme no sensor do aparelho.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-3 flex items-start gap-3" data-biometric-setting>
      <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-full bg-foreground/[0.06] text-foreground">
        <Fingerprint className="size-4" aria-hidden />
      </span>
      <div className="min-w-0 flex-1">
        <div className="text-[13px] font-semibold leading-tight">Desbloqueio por Biometria</div>
        <p className="mt-1 text-[12px] leading-[1.45] text-muted-foreground">
          Permite destrancar a sessão bloqueada usando Face ID, Touch ID ou Windows Hello neste aparelho.
        </p>
      </div>
      <button
        type="button"
        onClick={() => void toggle()}
        disabled={busy}
        aria-pressed={enrolled}
        className={`inline-flex h-8 shrink-0 items-center justify-center gap-1.5 rounded-[10px] px-3 text-[12px] font-semibold transition-colors disabled:opacity-50 ${
          enrolled
            ? "border border-border bg-muted text-foreground hover:bg-muted/80"
            : "bg-foreground text-background"
        }`}
      >
        {busy && <Loader2 className="size-3 animate-spin" />}
        {enrolled ? "Desativar" : "Ativar Biometria"}
      </button>
    </div>
  );
}
