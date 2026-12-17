import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Eye, EyeOff, Home, KeyRound, ShieldCheck, Wifi } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { OwnerLine } from "@/components/dashboard/OwnerLine";
import { TELA_CHEIA_CLASS } from "@/lib/tela-cheia";
import { usePropertyCovers } from "@/hooks/usePropertyCovers";
import { ACCESS_METHODS, type AccessMethodId } from "@/lib/property-credentials";
import {
  getQuickCredentialsData,
  savePropertyAccess,
  type QuickCredentialsProperty,
} from "@/lib/property-credentials.functions";

/**
 * CREDENCIAIS RÁPIDAS (Fase 45, 12/12/2026): janela do onboarding para cadastrar, de uma vez, o método de
 * entrada, o código da porta e o Wi-Fi de um ou vários imóveis. Grava nas MESMAS colunas do Dossiê
 * (`savePropertyAccess`); os códigos já salvos nunca voltam para a tela. O rascunho fica só na memória
 * (nunca no sessionStorage: são senhas), e o "mostrar código" sempre abre fechado.
 */

type Draft = {
  method: AccessMethodId | null;
  lockCode: string;
  lockInstructions: string;
  wifiSsid: string;
  wifiPassword: string;
};

function initialDraft(p: QuickCredentialsProperty): Draft {
  const suggest = p.wifiSuggestion;
  return {
    method: p.method,
    lockCode: "",
    lockInstructions: p.lockInstructions,
    wifiSsid: p.wifiSsid || suggest?.ssid || "",
    wifiPassword: !p.hasWifiPassword && suggest?.password ? suggest.password : "",
  };
}

const FIELD =
  "w-full min-w-0 rounded-[10px] border border-border bg-background px-3 py-2 text-[14px] text-foreground placeholder:text-muted-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-ring";

function SecretInput({
  value,
  onChange,
  label,
  placeholder,
  name,
}: {
  value: string;
  onChange: (v: string) => void;
  label: string;
  placeholder: string;
  name: string;
}) {
  // Nunca restaurado ao recarregar (regra das janelas): abre sempre oculto.
  const [show, setShow] = useState(false);
  return (
    <div className="relative min-w-0">
      <input
        type={show ? "text" : "password"}
        name={name}
        autoComplete="off"
        aria-label={label}
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={`${FIELD} pr-10`}
      />
      <button
        type="button"
        onClick={() => setShow((s) => !s)}
        aria-label={show ? `Ocultar ${label.toLowerCase()}` : `Mostrar ${label.toLowerCase()}`}
        aria-pressed={show}
        className="absolute right-1 top-1/2 grid size-8 -translate-y-1/2 place-items-center rounded-md text-muted-foreground hover:text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {show ? <EyeOff className="size-4" aria-hidden /> : <Eye className="size-4" aria-hidden />}
      </button>
    </div>
  );
}

function PropertyCredentialsCard({
  p,
  coverUrl,
  draft,
  onChange,
}: {
  p: QuickCredentialsProperty;
  /** Foto já resolvida pelo diálogo (null = sem foto ou falha: mostra o ícone da casa). */
  coverUrl: string | null;
  draft: Draft;
  onChange: (patch: Partial<Draft>) => void;
}) {
  const suggested = !!p.wifiSuggestion && (!p.wifiSsid || !p.hasWifiPassword);
  return (
    <section
      aria-label={`Credenciais de ${p.name}`}
      className="grid min-w-0 gap-3 rounded-[var(--win-radius)] border border-border bg-card p-3.5"
    >
      <header className="flex min-w-0 flex-wrap items-center gap-3">
        {coverUrl ? (
          <img src={coverUrl} alt="" className="h-14 w-20 shrink-0 rounded-[10px] object-cover" loading="lazy" />
        ) : (
          <span className="grid h-14 w-20 shrink-0 place-items-center rounded-[10px] bg-muted text-muted-foreground">
            <Home className="size-5" aria-hidden />
          </span>
        )}
        <div className="grid min-w-0 flex-1 gap-0.5">
          <b className="ds-card-title truncate" title={p.name}>
            {p.name}
          </b>
          {p.city ? <span className="truncate text-[12px] text-foreground">{p.city}</span> : null}
          <OwnerLine name={p.owner?.name ?? null} phone={p.owner?.phone} country={p.owner?.country} />
        </div>
      </header>

      <label className="grid min-w-0 gap-1">
        <span className="text-[12px] font-semibold text-muted-foreground">Como o hóspede entra</span>
        <Select value={draft.method ?? ""} onValueChange={(v) => onChange({ method: v as AccessMethodId })}>
          <SelectTrigger aria-label={`Método de entrada de ${p.name}`} className="min-w-0">
            <SelectValue placeholder="Escolha o método de entrada" />
          </SelectTrigger>
          <SelectContent>
            {ACCESS_METHODS.map((m) => (
              <SelectItem key={m.id} value={m.id}>
                {m.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </label>

      <div className="grid min-w-0 gap-1">
        <span className="flex items-center gap-1.5 text-[12px] font-semibold text-muted-foreground">
          <KeyRound className="size-3.5" aria-hidden /> Código da Porta
        </span>
        <SecretInput
          name={`lock_code_${p.id}`}
          label="Código da Porta"
          placeholder={p.hasLockCode ? "Já existe um código salvo. Digite só para trocar." : "Ex: 4821 ou 1234#"}
          value={draft.lockCode}
          onChange={(v) => onChange({ lockCode: v })}
        />
        <span className="flex items-start gap-1.5 text-[11px] leading-[1.4] text-muted-foreground">
          <ShieldCheck className="mt-px size-3.5 shrink-0 text-success" aria-hidden />
          Protegido pela política D9 — liberado apenas na janela autorizada de check-in
        </span>
      </div>

      <label className="grid min-w-0 gap-1">
        <span className="text-[12px] font-semibold text-muted-foreground">Instruções da porta (opcional)</span>
        <textarea
          aria-label={`Instruções da porta de ${p.name}`}
          rows={2}
          placeholder="Ex: Digite a senha e pressione a tecla trancar"
          value={draft.lockInstructions}
          onChange={(e) => onChange({ lockInstructions: e.target.value })}
          className={`${FIELD} resize-y`}
        />
      </label>

      <div className="grid min-w-0 gap-2 sm:grid-cols-2">
        <label className="grid min-w-0 gap-1">
          <span className="flex items-center gap-1.5 text-[12px] font-semibold text-muted-foreground">
            <Wifi className="size-3.5" aria-hidden /> Nome da rede Wi-Fi
          </span>
          <input
            type="text"
            name={`wifi_ssid_${p.id}`}
            autoComplete="off"
            aria-label={`Nome da rede Wi-Fi de ${p.name}`}
            placeholder="Ex: Casa_Praia_5G"
            value={draft.wifiSsid}
            onChange={(e) => onChange({ wifiSsid: e.target.value })}
            className={FIELD}
          />
        </label>
        <div className="grid min-w-0 gap-1">
          <span className="text-[12px] font-semibold text-muted-foreground">Senha do Wi-Fi</span>
          <SecretInput
            name={`wifi_password_${p.id}`}
            label="Senha do Wi-Fi"
            placeholder={p.hasWifiPassword ? "Já existe uma senha salva. Digite só para trocar." : "Senha da rede"}
            value={draft.wifiPassword}
            onChange={(v) => onChange({ wifiPassword: v })}
          />
        </div>
      </div>
      {suggested ? (
        <p className="text-[11px] leading-[1.4] text-muted-foreground">
          Preenchemos o Wi-Fi com o que aparece no seu anúncio. Confira antes de salvar.
        </p>
      ) : null}
    </section>
  );
}

export function QuickCredentialsDialog({
  open,
  onOpenChange,
  propertyId,
  propertyIds,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  propertyId?: string | null;
  propertyIds?: string[] | null;
  onSaved?: () => void;
}) {
  const ids = propertyIds && propertyIds.length > 0 ? propertyIds : propertyId ? [propertyId] : [];
  const loadFn = useServerFn(getQuickCredentialsData);
  const saveFn = useServerFn(savePropertyAccess);
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["quick-credentials", ids.join(",")],
    queryFn: () => loadFn({ data: { propertyIds: ids } }),
    enabled: open && ids.length > 0,
    staleTime: 0,
    retry: 1,
  });
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [saving, setSaving] = useState(false);
  // Fotos (H5.2 Onda 1I): UMA consulta com os imóveis exibidos, só com o diálogo aberto. A foto nunca
  // bloqueia abrir, editar nem salvar: sem foto ou com falha, o cabeçalho mostra o ícone da casa.
  const coverIdsKey = open ? Array.from(new Set((q.data ?? []).map((p) => p.id))).sort().join(",") : "";
  const covers = usePropertyCovers(useMemo(() => (coverIdsKey ? coverIdsKey.split(",") : []), [coverIdsKey]));

  useEffect(() => {
    if (!q.data) return;
    setDrafts((prev) => {
      const next: Record<string, Draft> = {};
      for (const p of q.data) next[p.id] = prev[p.id] ?? initialDraft(p);
      return next;
    });
  }, [q.data]);

  useEffect(() => {
    if (!open) setDrafts({});
  }, [open]);

  async function save() {
    const props = q.data ?? [];
    setSaving(true);
    let ok = 0;
    let failed = 0;
    for (const p of props) {
      const d = drafts[p.id];
      if (!d) continue;
      const changed =
        d.method !== p.method ||
        d.lockCode.trim() !== "" ||
        d.lockInstructions.trim() !== p.lockInstructions.trim() ||
        d.wifiSsid.trim() !== p.wifiSsid.trim() ||
        d.wifiPassword.trim() !== "";
      if (!changed) continue;
      try {
        await saveFn({
          data: {
            propertyId: p.id,
            method: d.method,
            lockCode: d.lockCode,
            lockInstructions: d.lockInstructions,
            wifiSsid: d.wifiSsid,
            wifiPassword: d.wifiPassword,
          },
        });
        ok += 1;
      } catch (e) {
        failed += 1;
        console.warn("[credenciais-rapidas] falha ao salvar", { propertyId: p.id, error: (e as Error)?.message });
      }
    }
    setSaving(false);
    void qc.invalidateQueries({ queryKey: ["credentials-missing"] });
    void qc.invalidateQueries({ queryKey: ["quick-credentials"] });
    if (failed > 0) {
      toast.error(
        failed === 1
          ? "Não conseguimos salvar um dos imóveis. Confira e tente de novo."
          : `Não conseguimos salvar ${failed} imóveis. Confira e tente de novo.`,
      );
      return;
    }
    if (ok > 0) toast.success(ok === 1 ? "Credenciais salvas." : `Credenciais salvas em ${ok} imóveis.`);
    onSaved?.();
    onOpenChange(false);
  }

  const props = q.data ?? [];
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className={`w-[min(94vw,640px)] max-w-none sm:max-w-[640px] ${TELA_CHEIA_CLASS}`}>
        <DialogHeader>
          <DialogTitle className="pr-11 font-display text-[18px] font-extrabold leading-[1.2]">
            Códigos de acesso e Wi-Fi
          </DialogTitle>
          <DialogDescription className="text-[13px] leading-[1.5] text-muted-foreground [text-wrap:pretty]">
            Com essas informações, o Guia Digital e a IA conseguem orientar o hóspede na chegada.
          </DialogDescription>
        </DialogHeader>
        <div className="grid min-w-0 gap-3">
          {q.isLoading ? (
            <p className="text-[13px] text-muted-foreground">Carregando imóveis…</p>
          ) : q.isError ? (
            <p role="alert" className="text-[13px] text-destructive">
              Não conseguimos abrir os imóveis agora. Tente de novo em instantes.
            </p>
          ) : (
            props.map((p) =>
              drafts[p.id] ? (
                <PropertyCredentialsCard
                  key={p.id}
                  p={p}
                  coverUrl={covers.get(p.id)?.url ?? null}
                  draft={drafts[p.id]}
                  onChange={(patch) => setDrafts((all) => ({ ...all, [p.id]: { ...all[p.id], ...patch } }))}
                />
              ) : null,
            )
          )}
        </div>
        <DialogFooter className="flex flex-wrap gap-2 sm:justify-end">
          <Button type="button" variant="ghost" className="h-auto min-h-9 whitespace-normal text-center" onClick={() => onOpenChange(false)} disabled={saving}>
            Pular / Configurar depois no Dossiê
          </Button>
          <Button type="button" className="h-auto min-h-9 whitespace-normal text-center" onClick={() => void save()} disabled={saving || props.length === 0}>
            {saving ? "Salvando…" : "Salvar Credenciais"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
