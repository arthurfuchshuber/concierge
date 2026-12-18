import * as React from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import {
  AlertTriangle,
  BookOpen,
  Brush,
  Building2,
  Check,
  Clock,
  DoorOpen,
  ExternalLink,
  Eye,
  EyeOff,
  Info,
  KeyRound,
  Loader2,
  Lock,
  Power,
  TrendingUp,
  User,
  Wifi,
} from "lucide-react";
import { toast } from "sonner";
import { InfoTitle } from "@/components/ds/InfoTitle";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { SyncedDot } from "@/components/ds/SyncedDot";
import { LockedHint } from "@/components/ds/LockedHint";
import { SearchMultiSelect, SelectField } from "@/components/onboarding/fields";
import { ProviderMap } from "@/components/onboarding/ProviderMap";
import { CopyValue } from "@/components/ds/CopyValue";
import { GlassPopover } from "@/components/ds/GlassPopover";
import { changeGuideSlug, GUIDE_SLUG_RE } from "@/lib/guide-slug.functions";
import { getSetupPricing } from "@/lib/setup-pricing.functions";
import { getProviderRoute, listProviderProperties, listSetupProviders, type SetupProvider } from "@/lib/setup-providers.functions";
import {
  AfterCard,
  AirbnbLockNote,
  ButtonPair,
  DividedList,
  CheckBox,
  PrimaryButton,
  PropertyMeta,
  PropertyThumb,
  SearchField,
  SecondaryButton,
  SupportNote,
  WithBack,
} from "@/components/onboarding/ui";
import { activateProperties } from "@/lib/billing/billing.functions";
import { bulkUpdateProperties } from "@/lib/properties.functions";
import { linkPropertyToProvider } from "@/lib/stakeholders.functions";
import { usePropertyCovers } from "@/hooks/usePropertyCovers";
import { getAccessSetup, listSetupItems, saveAccessSetup, type AccessSetup } from "@/lib/onboarding.functions";
import type { ChecklistKey, SetupItem } from "@/lib/onboarding.server";
import type { AccessMethodId } from "@/lib/property-credentials";
import { formatTaxId } from "@/lib/masks";
import { friendlyErrorMessage } from "@/lib/friendly-error";
import { cn } from "@/lib/utils";

/**
 * Etapa 5 do passo a passo (board 9.0a, 9.0, 9.0b, 9.1 e 9.2): lista dos imóveis importados com o progresso de
 * cada um (pulada quando há só um), acesso do hóspede, checklist de ativação e as informações do imóvel. A
 * ativação aqui é simples (a etapa 6 ainda será desenhada pelo titular): confirma e ativa; a cobrança começa nela.
 */

const METODOS: Array<{ id: AccessMethodId; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: "fechadura_digital", label: "Fechadura digital", icon: KeyRound },
  { id: "lockbox", label: "Cofre de chaves", icon: Lock },
  { id: "portaria", label: "Portaria 24 h", icon: Building2 },
  { id: "presencial", label: "Entrega em mãos", icon: User },
];
const usaCodigo = (m: AccessMethodId | null) => m === "fechadura_digital" || m === "lockbox";

const NOMES: Record<ChecklistKey, string> = { horarios: "horários", acesso: "acesso", limpeza: "limpeza", precos: "preços", guia: "guia" };

function faltaTexto(it: SetupItem) {
  if (it.ready) return "Pronto para ativar";
  const falta = (Object.keys(it.checklist) as ChecklistKey[]).filter((k) => it.checklist[k] === false);
  if (falta.length >= 3) return "Falta quase tudo";
  return `Falta ${falta.map((k) => NOMES[k]).join(" e ")}`;
}

/** Miniatura do imóvel pelo servidor (getPropertyCovers, 15 min): só a principal; sem foto/falha = miniatura padrão. */
function useThumbs(ids: readonly string[]): Map<string, string | null> {
  const key = Array.from(new Set(ids.filter(Boolean))).sort().join(",");
  const covers = usePropertyCovers(React.useMemo(() => (key ? key.split(",") : []), [key]));
  return React.useMemo(() => new Map(Array.from(covers, ([id, c]) => [id, c?.url?.trim() ? c.url : null] as const)), [covers]);
}

function PropertyHead({ item, coverUrl = null, big = false }: { item: { name: string; city: string | null; ownerName: string | null }; coverUrl?: string | null; big?: boolean }) {
  return (
    <div className="flex min-w-0 items-center gap-3">
      <PropertyThumb src={coverUrl} size={54} />
      <PropertyMeta name={item.name} city={item.city} owner={item.ownerName} nameClassName={big ? "font-display text-[15px]" : "text-[13.5px]"} />
    </div>
  );
}

function SecTitle({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <b className="text-[13px]">{title}</b>
      {children}
    </div>
  );
}

export function StepConfigurar({ onActivated }: { onActivated: () => void }) {
  const qc = useQueryClient();
  const listFn = useServerFn(listSetupItems);
  const activateFn = useServerFn(activateProperties);
  const items = useQuery({ queryKey: ["onboarding-setup-items"], queryFn: () => listFn() });
  const list = (items.data?.items ?? []).filter((i) => !i.activated);
  const thumbs = useThumbs(list.map((i) => i.id));
  const [sel, setSel] = React.useState<string | null>(null);
  const [view, setView] = React.useState<"lista" | "acesso" | "checklist" | "info" | "limpeza" | "ficha" | "vincular" | "precos" | "calendario" | "guia">("lista");
  const [fichaProv, setFichaProv] = React.useState<SetupProvider | null>(null);
  const [q, setQ] = React.useState("");
  const [activating, setActivating] = React.useState(false);

  // Com um imóvel só, a lista é pulada.
  React.useEffect(() => {
    if (!items.data || sel) return;
    if (list.length === 1) open(list[0]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items.data]);

  function open(it: SetupItem) {
    setSel(it.id);
    setView(it.checklist.acesso ? "checklist" : "acesso");
  }

  const [confirmIds, setConfirmIds] = React.useState<string[] | null>(null);
  function activate(ids: string[]) {
    if (ids.length) setConfirmIds(ids);
  }
  async function doActivate(ids: string[]) {
    const n = ids.length;
    setActivating(true);
    try {
      await activateFn({ data: { propertyIds: ids } });
      toast.success(n === 1 ? "Imóvel ativado!" : `${n} imóveis ativados!`);
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["onboarding-state"] }),
        qc.invalidateQueries({ queryKey: ["onboarding-setup-items"] }),
        qc.invalidateQueries({ queryKey: ["my-subscription"] }),
      ]);
      setConfirmIds(null);
      onActivated();
    } catch (e) {
      toast.error(friendlyErrorMessage(e, "Não foi possível ativar agora. Tente de novo."));
    } finally {
      setActivating(false);
    }
  }
  const confirmDialog = (
    <Dialog open={!!confirmIds} onOpenChange={(o) => (!o && !activating ? setConfirmIds(null) : undefined)}>
      <DialogContent className="max-w-[400px] gap-[18px] p-5 md:p-[26px]">
        <div className="grid justify-items-center gap-2.5 text-center">
          <span className="grid size-12 place-items-center rounded-full bg-[color-mix(in_oklab,var(--accent)_12%,transparent)] text-accent">
            <Power className="size-[22px]" />
          </span>
          <DialogTitle className="font-display text-[19px] font-bold leading-[1.25] md:text-[21px]">
            {confirmIds && confirmIds.length > 1 ? `Ativar ${confirmIds.length} Imóveis` : "Ativar Imóvel"}
          </DialogTitle>
          <DialogDescription className="text-[13px] leading-[1.5] text-muted-foreground">
            A partir da ativação, o ConciergeIA assume o atendimento, a limpeza e as senhas. A cobrança proporcional até o dia 25 começa agora.
          </DialogDescription>
        </div>
        <WithBack onBack={() => setConfirmIds(null)} backDisabled={activating}>
          <PrimaryButton icon={Power} loading={activating} onClick={() => confirmIds && doActivate(confirmIds)}>
            Ativar
          </PrimaryButton>
        </WithBack>
      </DialogContent>
    </Dialog>
  );

  if (items.isLoading) {
    return (
      <p className="flex items-center justify-center gap-2 py-10 text-[12.5px] text-muted-foreground">
        <Loader2 className="size-4 animate-spin" /> Carregando seus imóveis…
      </p>
    );
  }

  // Todos ativados: o painel completo abre assim que a assinatura recém-criada chega (admin.tsx).
  if (items.isSuccess && list.length === 0) {
    return (
      <p className="flex items-center justify-center gap-2 py-10 text-[12.5px] text-muted-foreground">
        <Loader2 className="size-4 animate-spin" /> Abrindo seu painel…
      </p>
    );
  }

  const item = list.find((i) => i.id === sel) ?? null;
  const many = list.length > 1;
  const back = many ? () => { setSel(null); setView("lista"); } : null;

  if (item && view === "acesso") return <Acesso item={item} onSaved={() => setView("checklist")} onBack={back} />;
  if (item && view === "info") return <InfoImovel item={item} onBack={() => setView("checklist")} />;
  if (item && view === "limpeza") return <PrestadorServico item={item} onBack={() => setView("checklist")} onConfirmed={(p) => { setFichaProv(p); setView("ficha"); }} />;
  if (item && view === "guia") return <GuiaHospede item={item} onBack={() => setView("checklist")} />;
  if (item && view === "precos") return <FerramentaPrecos item={item} onBack={() => setView("checklist")} onCalendario={() => setView("calendario")} />;
  if (item && view === "calendario") return <CalendarioDiarias item={item} onBack={() => setView("precos")} />;
  if (item && view === "ficha" && fichaProv) return <FichaPrestador item={item} provider={fichaProv} onBack={() => setView("checklist")} onVincular={() => setView("vincular")} />;
  if (item && view === "vincular" && fichaProv) return <VincularImoveis provider={fichaProv} onBack={() => setView("ficha")} />;
  if (item && view === "checklist")
    return (
      <>
      {confirmDialog}
      <Checklist
        item={item}
        onAcesso={() => setView("acesso")}
        onInfo={() => setView("info")}
        onLimpeza={() => setView("limpeza")}
        onPrecos={() => setView("precos")}
        onGuia={() => setView("guia")}
        onTrocar={back}
        onActivate={() => activate([item.id])}
        activating={activating}
      />
      </>
    );

  // 9.0a
  const shown = list.filter((i) => !q.trim() || i.name.toLowerCase().includes(q.trim().toLowerCase()));
  const ready = list.filter((i) => i.ready);
  return (
    <>
      <InfoTitle
        title="Configuração dos Imóveis"
        info="Conclua a configuração de cada imóvel. Você já pode ativar aqueles que estão 100%."
        raw
      />
      <div className="grid gap-2.5">
        <SearchField value={q} onChange={setQ} placeholder="Buscar imóvel…" />
        <DividedList>
          {shown.map((it) => {
            const pct = Math.round((it.done / Math.max(1, it.total)) * 100);
            return (
              <button key={it.id} type="button" onClick={() => open(it)} className="grid w-full min-w-0 gap-2.5 p-3.5 text-left" aria-label={`Configurar ${it.name}`}>
                <PropertyHead item={it} coverUrl={thumbs.get(it.id) ?? null} />
                <div className="grid gap-1.5">
                  <div className="h-[5px] overflow-hidden rounded-full bg-foreground/[0.08]">
                    <div className={cn("h-full rounded-full", it.ready ? "bg-[#16a34a]" : "bg-accent")} style={{ width: `${pct}%` }} />
                  </div>
                  <div className="flex items-center justify-between gap-2 text-[11.5px]">
                    <span className={cn("inline-flex items-center gap-1", it.ready ? "font-bold text-[color-mix(in_oklab,#16a34a_80%,var(--foreground))]" : "font-medium text-muted-foreground")}>
                      {it.ready ? <Check className="size-[11px]" strokeWidth={2.6} /> : null}
                      {faltaTexto(it)}
                    </span>
                    <span className="shrink-0 text-[var(--faint)]">
                      {it.done} de {it.total}
                    </span>
                  </div>
                </div>
              </button>
            );
          })}
        </DividedList>
      </div>
      <PrimaryButton icon={Power} disabled={ready.length === 0} loading={activating} onClick={() => activate(ready.map((i) => i.id))}>
        {ready.length === 0 ? "Ativar imóveis prontos" : `Ativar ${ready.length} ${ready.length === 1 ? "imóvel pronto" : "imóveis prontos"}`}
      </PrimaryButton>
      <SupportNote icon={Info}>Os imóveis que faltam continuam aqui para você terminar depois.</SupportNote>
      {confirmDialog}
    </>
  );
}

/** Campo de código (Código do Portão / Código da Porta) no padrão dos campos, com o olho para mostrar. */
function CodeField({ icon: Icon, label, value, onChange }: { icon: React.ComponentType<{ className?: string }>; label: string; value: string; onChange: (v: string) => void }) {
  const [show, setShow] = React.useState(false);
  return (
    <div className="relative flex h-[50px] min-w-0 items-center gap-2.5 rounded-[14px] border border-foreground/[0.12] bg-card px-3.5 text-[14px]">
      <Icon className="hidden size-[17px] shrink-0 text-[var(--faint)] md:block" />
      <label className="min-w-0 flex-1">
        <span className="sr-only">{label}</span>
        <input
          value={value}
          onChange={(e) => onChange(e.target.value)}
          type={show ? "text" : "password"}
          autoComplete="off"
          placeholder={label}
          className="w-full min-w-0 bg-transparent font-medium outline-none placeholder:font-normal placeholder:text-muted-foreground placeholder:opacity-80"
        />
      </label>
      <button type="button" onClick={() => setShow((v) => !v)} aria-label={show ? `Esconder ${label}` : `Mostrar ${label}`} className="hidden shrink-0 text-[var(--faint)] md:inline-flex">
        {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
      </button>
    </div>
  );
}

/** 9.0 / 9.0b: como o hóspede entra no imóvel. */
function Acesso({ item, onSaved, onBack }: { item: SetupItem; onSaved: () => void; /** Só com vários imóveis: volta à lista (9.0a). */ onBack: (() => void) | null }) {
  const getFn = useServerFn(getAccessSetup);
  const saveFn = useServerFn(saveAccessSetup);
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["onboarding-access", item.id], queryFn: () => getFn({ data: { propertyId: item.id } }) });
  const accessThumbs = useThumbs([item.id]);
  const [method, setMethod] = React.useState<AccessMethodId | null>(null);
  const [gate, setGate] = React.useState("");
  const [door, setDoor] = React.useState("");
  const [showPwd, setShowPwd] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  React.useEffect(() => {
    if (!q.data) return;
    setMethod((m) => m ?? q.data.method ?? "fechadura_digital");
    setGate((g) => g || q.data.gateCode);
    setDoor((d) => d || q.data.lockCode);
  }, [q.data]);

  if (!q.data || !method) {
    return (
      <p className="flex items-center justify-center gap-2 py-10 text-[12.5px] text-muted-foreground">
        <Loader2 className="size-4 animate-spin" /> Carregando o acesso do imóvel…
      </p>
    );
  }
  const d: AccessSetup = q.data;
  const codigos = usaCodigo(method);
  const sel = METODOS.find((m) => m.id === method)!;

  async function salvar() {
    setBusy(true);
    try {
      await saveFn({ data: { propertyId: item.id, method: method!, lockCode: codigos ? door : undefined, gateCode: codigos ? gate : undefined } });
      await Promise.all([qc.invalidateQueries({ queryKey: ["onboarding-setup-items"] }), qc.invalidateQueries({ queryKey: ["onboarding-access", item.id] })]);
      onSaved();
    } catch (e) {
      toast.error(friendlyErrorMessage(e, "Não conseguimos salvar agora. Tente de novo."));
    } finally {
      setBusy(false);
    }
  }

  const salvarBtn = (
    <PrimaryButton onClick={salvar} loading={busy}>
      Salvar e continuar
    </PrimaryButton>
  );
  const lockedBox = "rounded-[14px] bg-foreground/[0.05] text-[13px] font-normal leading-[1.6] text-muted-foreground";
  return (
    <>
      <InfoTitle
        title="Acesso ao Imóvel"
        info={
          method === "portaria"
            ? "Imóvel com portaria 24 h: o hóspede não precisa de código. Confira as instruções de check-in."
            : "Confira como o hóspede entra no imóvel. O que veio do Airbnb fica bloqueado aqui, e os códigos só são enviados ao hóspede no dia da chegada."
        }
        raw
      />
      <PropertyHead item={d} coverUrl={d.hasOwnHero ? (accessThumbs.get(d.id) ?? null) : null} />
      <div className="grid gap-2.5">
        <SecTitle title="Como o hóspede entra">{d.methodFromAirbnb ? <SyncedDot /> : null}</SecTitle>
        <div className="md:hidden">
          <SelectField
            icon={sel.icon}
            name="Como o hóspede entra"
            value={method}
            onChange={(v) => setMethod(v as AccessMethodId)}
            options={METODOS.map((m) => ({ value: m.id, label: m.label }))}
          />
        </div>
        <div role="radiogroup" aria-label="Como o hóspede entra" className="hidden grid-cols-4 gap-2 md:grid">
          {METODOS.map((m) => {
            const on = m.id === method;
            const Icon = m.icon;
            return (
              <button
                key={m.id}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => setMethod(m.id)}
                className={cn(
                  "flex h-11 min-w-0 items-center justify-center gap-[7px] rounded-[12px] px-2 text-[13px]",
                  on
                    ? "bg-[color-mix(in_oklab,var(--accent)_10%,var(--card))] font-bold text-accent shadow-[inset_0_0_0_1.5px_color-mix(in_oklab,var(--accent)_55%,transparent)]"
                    : "bg-card font-medium text-muted-foreground shadow-[inset_0_0_0_1px_color-mix(in_oklab,var(--foreground)_8%,transparent)]",
                )}
              >
                <Icon className="size-[15px] shrink-0" />
                <span className="truncate">{m.label}</span>
              </button>
            );
          })}
        </div>
      </div>
      <div className="grid gap-2.5">
        <SecTitle title="Instruções de check-in">
          <SyncedDot empty={!d.checkinInstructions} />
        </SecTitle>
        <LockedHint>
          <div className={cn(lockedBox, "whitespace-pre-line px-3.5 py-3")}>{d.checkinInstructions || "Não informado"}</div>
        </LockedHint>
      </div>
      {codigos ? (
        <div className="grid gap-2.5">
          <div className="grid grid-cols-2 gap-2.5">
            <CodeField icon={Building2} label="Código do Portão (opcional)" value={gate} onChange={setGate} />
            <CodeField icon={KeyRound} label="Código da Porta (opcional)" value={door} onChange={setDoor} />
          </div>
        </div>
      ) : null}
      <div className="grid gap-2.5">
        <SecTitle title="Wi-Fi">
          <SyncedDot empty={!d.wifiSsid} />
        </SecTitle>
        <div className="grid grid-cols-2 gap-2.5">
          <LockedHint>
            <div className={cn(lockedBox, "flex h-auto min-w-0 items-center gap-2.5 px-3 py-3 md:h-[50px] md:px-3.5 md:py-0")}>
              <Wifi className="hidden size-[17px] shrink-0 text-[var(--faint)] md:block" />
              <span className="min-w-0 flex-1 truncate">{d.wifiSsid || "Não informado"}</span>
            </div>
          </LockedHint>
          <LockedHint>
            <div className={cn(lockedBox, "flex h-auto min-w-0 items-center gap-2.5 px-3 py-3 md:h-[50px] md:px-3.5 md:py-0")}>
              <KeyRound className="hidden size-[17px] shrink-0 text-[var(--faint)] md:block" />
              <span className="min-w-0 flex-1 truncate">{d.wifiPassword ? (showPwd ? d.wifiPassword : "••••••••••") : "Não informado"}</span>
              {d.wifiPassword ? (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setShowPwd((v) => !v);
                  }}
                  aria-label={showPwd ? "Esconder a senha do Wi-Fi" : "Mostrar a senha do Wi-Fi"}
                  className="inline-flex shrink-0 text-[var(--faint)]"
                >
                  {showPwd ? <EyeOff className="size-[13px] md:size-4" /> : <Eye className="size-[13px] md:size-4" />}
                </button>
              ) : null}
            </div>
          </LockedHint>
        </div>
      </div>
      <AirbnbLockNote />
      {onBack ? (
        <WithBack onBack={onBack} backDisabled={busy}>
          {salvarBtn}
        </WithBack>
      ) : (
        salvarBtn
      )}
      {codigos ? <SupportNote icon={Info}>Os códigos só são enviados ao hóspede no dia da chegada.</SupportNote> : null}
    </>
  );
}

type Row = { key: ChecklistKey; icon: React.ComponentType<{ className?: string }>; title: string; sub: string; st: "ok" | "falta" | "aten"; action?: { label: string; run: () => void; busy?: boolean } };

/** 9.1: checklist de ativação do imóvel. */
function Checklist({
  item,
  onAcesso,
  onInfo,
  onLimpeza,
  onPrecos,
  onGuia,
  onTrocar,
  onActivate,
  activating,
}: {
  item: SetupItem;
  onAcesso: () => void;
  onInfo: () => void;
  onLimpeza: () => void;
  onPrecos: () => void;
  onGuia: () => void;
  onTrocar: (() => void) | null;
  onActivate: () => void;
  activating: boolean;
}) {
  const thumbs = useThumbs([item.id]);
  const qc = useQueryClient();
  const publishFn = useServerFn(bulkUpdateProperties);
  const [publishing, setPublishing] = React.useState(false);
  const c = item.checklist;

  async function publicar() {
    setPublishing(true);
    try {
      await publishFn({ data: { ids: [item.id], patch: { published: true }, mode: "overwrite" } });
      await qc.invalidateQueries({ queryKey: ["onboarding-setup-items"] });
      toast.success("Guia publicado!");
    } catch (e) {
      toast.error(friendlyErrorMessage(e, "Não foi possível publicar o guia agora. Tente de novo."));
    } finally {
      setPublishing(false);
    }
  }

  const rows: Row[] = [
    {
      key: "horarios",
      icon: Clock,
      title: "Horários de entrada e saída",
      sub: c.horarios ? `Check-In ${item.checkinTime} · Checkout ${item.checkoutTime} · do Airbnb` : "Defina os horários no anúncio do Airbnb",
      st: c.horarios ? "ok" : "falta",
    },
    {
      key: "acesso",
      icon: KeyRound,
      title: "Acesso do hóspede",
      sub: c.acesso ? "Fechadura, Wi-Fi e portaria no Dossiê · liberados 24 h antes" : "Informe como o hóspede entra no imóvel",
      st: c.acesso ? "ok" : "falta",
      action: c.acesso ? undefined : { label: "Configurar", run: onAcesso },
    },
    {
      key: "limpeza",
      icon: Brush,
      title: "Prestador de serviço",
      sub: c.limpeza ? `Limpeza com ${item.providerName || "prestador vinculado"}` : "Nenhum prestador vinculado ao imóvel",
      st: c.limpeza ? "ok" : "falta",
      action: c.limpeza ? undefined : { label: "Vincular", run: onLimpeza },
    },
    {
      key: "precos",
      icon: TrendingUp,
      title: "Ferramenta de preços",
      sub: c.precos ? "Diárias recebidas da sua ferramenta de precificação" : "Aguardando as diárias da sua ferramenta de precificação",
      st: c.precos ? "ok" : "falta",
    },
    {
      key: "guia",
      icon: BookOpen,
      title: "Guia do hóspede",
      sub: c.guia ? `Publicado · /g/${item.slug ?? ""}` : "Guia em rascunho · publique para liberar o link",
      st: c.guia ? "ok" : "aten",
      action: c.guia ? undefined : { label: "Publicar", run: publicar, busy: publishing },
    },
  ].filter((r) => c[r.key as ChecklistKey] !== null) as Row[];

  const pct = Math.round((item.done / Math.max(1, item.total)) * 100);
  const ativar = (
    <PrimaryButton icon={Power} disabled={!item.ready} loading={activating} onClick={onActivate}>
      Ativar imóvel
    </PrimaryButton>
  );
  return (
    <>
      <InfoTitle title="Checklist da Acomodação" info="Itens que precisam estar prontos antes de ativar o imóvel. Toque em cada um para configurar." raw />
      <div className="grid grid-cols-[minmax(0,1fr)] gap-3">
        <PropertyHead item={item} coverUrl={thumbs.get(item.id) ?? null} big />
        {item.ready ? (
          <div className="flex min-w-0 items-center gap-2.5 rounded-[12px] bg-success/[0.09] px-[13px] py-3 shadow-[inset_0_0_0_1px_color-mix(in_oklab,var(--success)_32%,transparent)]">
            <span className="grid size-9 shrink-0 place-items-center rounded-[11px] bg-success/15 text-success">
              <Check className="size-[18px]" strokeWidth={2.6} />
            </span>
            <div className="min-w-0 flex-1">
              <div className="font-display text-[14px] font-extrabold">Pronto para Operar</div>
              <div className="text-[11.5px] leading-[1.4] text-muted-foreground">
                {item.total === 5 ? "Os 5 requisitos estão completos." : `Os ${item.total} requisitos estão completos.`} A cobrança começa só quando você ativar.
              </div>
            </div>
          </div>
        ) : (
          <div className="grid gap-1.5">
            <div className="flex justify-between text-[11.5px] font-bold">
              <span className="text-muted-foreground">
                {item.done} de {item.total} etapas
              </span>
              <span className={pct === 100 ? "text-success" : "text-foreground"}>{pct}%</span>
            </div>
            <div className="h-[5px] overflow-hidden rounded-full bg-foreground/[0.08]">
              <div className="h-full bg-[linear-gradient(90deg,#7c1ad8,#e82dae)]" style={{ width: `${pct}%` }} />
            </div>
          </div>
        )}
        <div className="grid gap-1.5">
          {rows.map((r) => {
            const Icon = r.icon;
            const clickable = r.key === "horarios" || r.key === "acesso" || r.key === "limpeza" || r.key === "precos" || r.key === "guia";
            const body = (
              <>
                <Icon className="size-4 shrink-0 text-muted-foreground" />
                <span className="grid min-w-0 flex-1 gap-[3px]">
                  <b className="truncate text-[13px] font-bold leading-[1.25]">{r.title}</b>
                  <small className="truncate text-[11px] text-muted-foreground">{r.sub}</small>
                </span>
              </>
            );
            return (
              <div
                key={r.key}
                className="flex w-full min-w-0 items-center gap-[11px] rounded-[14px] bg-foreground/[0.03] px-3 py-2.5 text-left shadow-[inset_0_0_0_1px_color-mix(in_oklab,var(--foreground)_8%,transparent)]"
              >
                {clickable ? (
                  <button
                    type="button"
                    onClick={r.key === "horarios" ? onInfo : r.key === "limpeza" ? onLimpeza : r.key === "precos" ? onPrecos : r.key === "guia" ? onGuia : onAcesso}
                    className="flex min-w-0 flex-1 items-center gap-[11px] text-left"
                    aria-label={r.key === "horarios" ? "Ver as informações do imóvel" : r.key === "limpeza" ? "Escolher o prestador de serviço" : r.key === "precos" ? "Ver a ferramenta de preços" : r.key === "guia" ? "Abrir o guia do hóspede" : "Abrir o acesso do hóspede"}
                  >
                    {body}
                  </button>
                ) : (
                  body
                )}
                {r.action ? (
                  <button type="button" onClick={r.action.run} disabled={r.action.busy} className="shrink-0 text-[12px] font-bold text-accent disabled:opacity-60">
                    {r.action.busy ? <Loader2 className="size-3.5 animate-spin" /> : r.action.label}
                  </button>
                ) : null}
                <span
                  className={cn(
                    "grid size-[22px] shrink-0 place-items-center rounded-full",
                    r.st === "ok" && "bg-success/15 text-success",
                    r.st === "falta" && "bg-destructive/[0.12] text-destructive",
                    r.st === "aten" && "bg-warning/15 text-warning",
                  )}
                >
                  {r.st === "ok" ? <Check className="size-3" strokeWidth={2.6} /> : <AlertTriangle className="size-3" strokeWidth={2.4} />}
                </span>
              </div>
            );
          })}
        </div>
      </div>
      {onTrocar ? (
        <WithBack onBack={onTrocar}>
          <ButtonPair primary={ativar} secondary={<SecondaryButton outline onClick={onTrocar}>Próximo imóvel</SecondaryButton>} />
        </WithBack>
      ) : (
        ativar
      )}
      {/* Board 9.1: no celular a nota fica dentro do cartão; no computador, logo abaixo dele. */}
      <SupportNote icon={Info} className="md:hidden">Importar não cobra nada. A cobrança proporcional até o dia 25 acontece só na ativação.</SupportNote>
      <AfterCard>
        <SupportNote icon={Info} className="mt-2 hidden md:block">Importar não cobra nada. A cobrança proporcional até o dia 25 acontece só na ativação.</SupportNote>
      </AfterCard>
    </>
  );
}

/** 9.2: só o item do checklist que a abriu (Horários de entrada e saída), regra do titular 13/12. */
function InfoImovel({ item, onBack }: { item: SetupItem; onBack: () => void }) {
  const getFn = useServerFn(getAccessSetup);
  const q = useQuery({ queryKey: ["onboarding-access", item.id], queryFn: () => getFn({ data: { propertyId: item.id } }) });
  const d = q.data;
  const thumbs = useThumbs([item.id]);
  return (
    <>
      <InfoTitle title="Check-In e Checkout" info="Horários oficiais de entrada e saída do imóvel. O hóspede recebe esses horários nas mensagens." raw />
      <div className="grid grid-cols-[minmax(0,1fr)] gap-3">
        <PropertyHead item={item} coverUrl={thumbs.get(item.id) ?? null} big />
        {!d ? (
          <p className="flex items-center justify-center gap-2 py-6 text-[12.5px] text-muted-foreground">
            <Loader2 className="size-4 animate-spin" /> Carregando…
          </p>
        ) : (
          <div className="grid grid-cols-2 gap-2">
              {[
                { icon: DoorOpen, label: "Check-In", pre: "a partir de", v: d.checkinTime },
                { icon: Clock, label: "Checkout", pre: "até", v: d.checkoutTime },
              ].map((t) => (
                <div key={t.label} className="rounded-[12px] bg-foreground/[0.05] px-3 py-2.5">
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold text-muted-foreground">
                    <t.icon className="size-[13px]" />
                    {t.label}
                    <SyncedDot empty={!t.v} />
                  </div>
                  <div className="mt-1 text-[13px] font-normal leading-[1.6] tabular-nums text-muted-foreground">{t.v ? `${t.pre} ${t.v}` : "Não informado"}</div>
                </div>
              ))}
          </div>
        )}
      </div>
      <ButtonPair
        primary={
          <PrimaryButton icon={Check} onClick={onBack}>
            Voltar ao checklist
          </PrimaryButton>
        }
        secondary={
          <SecondaryButton outline icon={ExternalLink} disabled={!d?.airbnbUrl} onClick={() => d?.airbnbUrl && window.open(d.airbnbUrl, "_blank", "noopener,noreferrer")}>
            Abrir no Airbnb
          </SecondaryButton>
        }
      />
    </>
  );
}


function fmtPhone(v: string | null): string {
  const d = (v ?? "").replace(/\D/g, "").replace(/^55(?=\d{10,11}$)/, "");
  if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
  if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return d;
}

/** Campo bloqueado: só o valor, em cinza; o título fica no "i" (regra global de campos, 15/12). */
function LockedValue({ title, value, copy = false }: { title: string; value: string; copy?: boolean }) {
  return (
    <div className="flex h-[46px] min-w-0 items-center justify-between gap-2 rounded-[12px] bg-foreground/[0.05] px-2.5">
      {copy && value ? (
        <CopyValue value={value} className="min-w-0 truncate text-[13px] text-muted-foreground">
          {value}
        </CopyValue>
      ) : (
        <span className="min-w-0 truncate text-[13px] text-muted-foreground">{value || "Não informado"}</span>
      )}
      <span title={title} aria-label={title} role="img" className="shrink-0 text-muted-foreground">
        <Info className="size-[15px]" />
      </span>
    </div>
  );
}

/**
 * Passo "Prestador de serviço" (mockups 9.3 a 9.4c, 18/12/2026). Começa só com Serviço e Prestador (divulgação
 * progressiva): o Prestador fica desabilitado até escolher o serviço, e CNPJ, contato, endereço e trajeto só
 * aparecem depois de escolher o prestador. Mapa do Google com todos os prestadores a até 10 km (linha reta) do imóvel,
 * filtrado ao vivo pelos serviços e prestadores marcados; com um prestador escolhido, mostra o trajeto de carro.
 * O título dos campos fica só dentro do campo; nenhuma lista repete o título.
 */
function PrestadorServico({ item, onBack, onConfirmed }: { item: SetupItem; onBack: () => void; onConfirmed: (p: SetupProvider) => void }) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const thumbs = useThumbs([item.id]);
  const listFn = useServerFn(listSetupProviders);
  const routeFn = useServerFn(getProviderRoute);
  const linkFn = useServerFn(linkPropertyToProvider);
  const [services, setServices] = React.useState<string[]>([]);
  const [provIds, setProvIds] = React.useState<string[]>([]);
  const [saving, setSaving] = React.useState(false);
  const q = useQuery({
    queryKey: ["onboarding-setup-providers", item.id],
    queryFn: () => listFn({ data: { propertyId: item.id } }),
  });
  const all = q.data?.providers ?? [];
  const origin = q.data?.origin ?? null;
  const filtered = services.length ? all.filter((p) => p.services.some((s) => services.includes(s.slug))) : all;
  const chosen = provIds.map((id) => filtered.find((p) => p.id === id)).filter((p): p is SetupProvider => !!p);
  const one = chosen.length === 1 ? chosen[0]! : null;
  const routeQ = useQuery({
    queryKey: ["onboarding-provider-route", item.id, one?.id],
    enabled: !!one,
    queryFn: () => routeFn({ data: { propertyId: item.id, providerId: one!.id } }),
    staleTime: 10 * 60_000,
  });
  const nenhum = !q.isLoading && all.length === 0;

  function mudarServicos(v: string[]) {
    setServices(v);
    // Só ficam marcados os prestadores que ainda atendem os serviços escolhidos.
    setProvIds((cur) => cur.filter((id) => all.find((p) => p.id === id)?.services.some((s) => !v.length || v.includes(s.slug))));
  }

  async function confirmar() {
    if (chosen.length === 0) return;
    setSaving(true);
    try {
      for (const p of chosen) await linkFn({ data: { providerId: p.id, propertyId: item.id, link: true } });
      await qc.invalidateQueries({ queryKey: ["onboarding-setup-items"] });
      toast.success("Prestador vinculado!");
      onConfirmed(chosen[0]!);
    } catch (e) {
      toast.error(friendlyErrorMessage(e, "Não foi possível vincular o prestador agora. Tente de novo."));
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      {nenhum ? (
        <InfoTitle title="Prestador de Serviço" info="Ainda não há prestador cadastrado. Cadastre o primeiro para vinculá-lo a este imóvel." raw />
      ) : (
        <InfoTitle title="Prestadores de Serviço" info="Escolha o serviço e o prestador que atende este imóvel. Aparecem os prestadores num raio de 10 km." raw />
      )}
      <div className="grid grid-cols-[minmax(0,1fr)] gap-2">
        <PropertyHead item={item} coverUrl={thumbs.get(item.id) ?? null} big />
        {q.isLoading ? (
          <p className="flex items-center justify-center gap-2 py-6 text-[12.5px] text-muted-foreground">
            <Loader2 className="size-4 animate-spin" /> Carregando…
          </p>
        ) : (
          <>
            <div className="grid grid-cols-1 gap-2 min-[480px]:grid-cols-2">
              <SearchMultiSelect
                name="Serviço"
                selected={services}
                onChange={mudarServicos}
                options={(q.data?.services ?? []).map((s) => ({ value: s.slug, label: s.label }))}
                disabled={nenhum}
              />
              <SearchMultiSelect
                name="Prestador"
                selected={provIds}
                onChange={setProvIds}
                options={filtered.map((p) => ({ value: p.id, label: p.name }))}
                disabled={nenhum || services.length === 0}
              />
            </div>
            {origin && !nenhum ? (
              <ProviderMap origin={origin} providers={chosen.length ? chosen : filtered} chosenId={one?.id ?? null} routePolyline={routeQ.data?.polyline ?? null} onPick={(id) => setProvIds((c) => (c.includes(id) ? c : [...c, id]))} />
            ) : null}
            {chosen.map((p) => (
              <div key={p.id} className="grid gap-2">
                {chosen.length > 1 ? <div className="text-[12.5px] font-bold">{p.name}</div> : null}
                <ServiceTag provider={p} />
                <div className="grid grid-cols-1 gap-2 min-[480px]:grid-cols-[1.45fr_1fr]">
                  <LockedValue title="CNPJ ou CPF" value={p.taxId ? `${p.taxId.label} ${p.taxId.value.includes("*") ? p.taxId.value : formatTaxId(p.taxId.value)}` : ""} copy />
                  <LockedValue title="Contato" value={fmtPhone(p.phone)} copy />
                </div>
                <LockedValue title="Endereço" value={p.address ?? ""} copy />
                {one && p.routeMeters != null ? (
                  <p className="text-center text-[12px] text-muted-foreground">
                    {(p.routeMeters / 1000).toFixed(1).replace(".", ",")} km{p.routeMinutes != null ? ` · ${p.routeMinutes} min de carro` : ""} · por vias públicas
                  </p>
                ) : null}
              </div>
            ))}
          </>
        )}
      </div>
      <ButtonPair
        primary={
          nenhum ? (
            <PrimaryButton icon={User} onClick={() => void navigate({ to: "/admin/prestadores" })}>
              Cadastrar prestador
            </PrimaryButton>
          ) : (
            <PrimaryButton icon={Check} onClick={confirmar} disabled={chosen.length === 0 || saving}>
              Confirmar prestador
            </PrimaryButton>
          )
        }
        secondary={
          <SecondaryButton outline icon={Check} onClick={onBack}>
            Voltar ao checklist
          </SecondaryButton>
        }
      />
      {nenhum ? <SupportNote icon={Info}>Nenhum prestador de serviço cadastrado a até 10 km deste imóvel. Cadastre um prestador com endereço para ele aparecer aqui.</SupportNote> : null}
    </>
  );
}

/** Etiqueta do serviço MAIS executado do prestador e "+N" que abre todos, do mais para o menos executado. */
function ServiceTag({ provider }: { provider: SetupProvider }) {
  const [open, setOpen] = React.useState(false);
  const ref = React.useRef<HTMLButtonElement>(null);
  const [first, ...rest] = provider.services;
  if (!first) return null;
  return (
    <div className="flex items-center gap-1.5">
      <span className="rounded-full bg-foreground/[0.06] px-2.5 py-0.5 text-[11.5px] font-semibold">{first.label}</span>
      {rest.length > 0 ? (
        <>
          <button ref={ref} type="button" onClick={() => setOpen((v) => !v)} aria-label={`Ver os ${provider.services.length} serviços de ${provider.name}`} className="rounded-full bg-foreground/[0.06] px-2 py-0.5 text-[11.5px] font-bold">
            +{rest.length}
          </button>
          <GlassPopover open={open} onClose={() => setOpen(false)} anchorRef={ref} scroll={provider.services.length > 5} label={`Serviços de ${provider.name}`}>
            {provider.services.map((s) => (
              <div key={s.slug} className="flex min-w-0 items-baseline justify-between gap-3 text-[12px]">
                <span className="min-w-0 truncate">{s.label}</span>
                <span className="shrink-0 font-bold tabular-nums">{s.count} {s.count === 1 ? "vez" : "vezes"}</span>
              </div>
            ))}
          </GlassPopover>
        </>
      ) : null}
    </div>
  );
}


/**
 * Ficha do prestador (mockup 9.5): quem é, o que faz e os imóveis que ele atende, com "Vincular imóveis" (9.5a).
 * As notas de avaliação do mockup NÃO aparecem: o sistema não tem fonte para elas (regra do titular: nada inventado).
 */
function FichaPrestador({ item, provider, onBack, onVincular }: { item: SetupItem; provider: SetupProvider; onBack: () => void; onVincular: () => void }) {
  const itemsFn = useServerFn(listSetupItems);
  const propsFn = useServerFn(listProviderProperties);
  const items = useQuery({ queryKey: ["onboarding-setup-items"], queryFn: () => itemsFn() });
  const pq = useQuery({ queryKey: ["onboarding-provider-properties", provider.id], queryFn: () => propsFn({ data: { providerId: provider.id } }) });
  const atendidos = (items.data?.items ?? []).filter((i) => pq.data?.linkedIds.includes(i.id));
  const thumbs = useThumbs(atendidos.map((i) => i.id));
  return (
    <>
      <InfoTitle title="Ficha do Prestador" info="Dados do prestador de serviço. Ficam visíveis só para o gestor." raw />
      <div className="grid grid-cols-[minmax(0,1fr)] gap-2">
        <div className="flex min-w-0 items-center gap-3">
          <span className="grid size-[54px] shrink-0 place-items-center rounded-full bg-foreground/[0.06] text-[18px] font-bold">{provider.name.charAt(0).toUpperCase()}</span>
          <div className="grid min-w-0 gap-1">
            <b className="truncate font-display text-[15px]">{provider.name}</b>
            <ServiceTag provider={provider} />
          </div>
        </div>
        <div className="grid grid-cols-1 gap-2 min-[480px]:grid-cols-[1.45fr_1fr]">
          <LockedValue title="CNPJ ou CPF" value={provider.taxId ? `${provider.taxId.label} ${provider.taxId.value.includes("*") ? provider.taxId.value : formatTaxId(provider.taxId.value)}` : ""} copy />
          <LockedValue title="Contato" value={fmtPhone(provider.phone)} copy />
        </div>
        <LockedValue title="Endereço" value={provider.address ?? ""} copy />
        <SecTitle title="Imóveis Atendidos" />
        {pq.isLoading || items.isLoading ? (
          <p className="flex items-center justify-center gap-2 py-4 text-[12.5px] text-muted-foreground">
            <Loader2 className="size-4 animate-spin" /> Carregando…
          </p>
        ) : atendidos.length === 0 ? (
          <div className="grid justify-items-center gap-1 py-4 text-center">
            <b className="text-[13px]">Nenhum imóvel atendido ainda</b>
            <span className="text-[12.5px] text-muted-foreground">Vincule os imóveis em que este prestador faz a limpeza.</span>
          </div>
        ) : (
          <DividedList>
            {atendidos.map((i) => (
              <div key={i.id} className="flex min-w-0 items-center gap-3 py-2">
                <PropertyThumb src={thumbs.get(i.id) ?? null} size={54} />
                <PropertyMeta name={i.name} city={i.city} owner={i.ownerName} nameClassName="text-[13.5px]" />
                {pq.data?.routes[i.id] ? <span className="ml-auto shrink-0 text-[12px] text-muted-foreground">{km(pq.data.routes[i.id]!.meters)}</span> : null}
              </div>
            ))}
          </DividedList>
        )}
      </div>
      <ButtonPair
        primary={<PrimaryButton icon={Building2} onClick={onVincular}>Vincular imóveis</PrimaryButton>}
        secondary={<SecondaryButton outline icon={Check} onClick={onBack}>Voltar ao checklist</SecondaryButton>}
      />
      <span className="sr-only">{item.name}</span>
    </>
  );
}

const km = (m: number) => `${(m / 1000).toFixed(1).replace(".", ",")} km`;

/** Vincular imóveis ao prestador (mockup 9.5a): busca, cartão padrão de imóvel, distância por trajeto no canto direito e caixa de marcar à esquerda. */
function VincularImoveis({ provider, onBack }: { provider: SetupProvider; onBack: () => void }) {
  const qc = useQueryClient();
  const itemsFn = useServerFn(listSetupItems);
  const propsFn = useServerFn(listProviderProperties);
  const linkFn = useServerFn(linkPropertyToProvider);
  const items = useQuery({ queryKey: ["onboarding-setup-items"], queryFn: () => itemsFn() });
  const pq = useQuery({ queryKey: ["onboarding-provider-properties", provider.id], queryFn: () => propsFn({ data: { providerId: provider.id } }) });
  const [q, setQ] = React.useState("");
  const [sel, setSel] = React.useState<string[]>([]);
  const [saving, setSaving] = React.useState(false);
  const livres = (items.data?.items ?? []).filter((i) => !pq.data?.linkedIds.includes(i.id));
  const norm = (v: string) => v.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const lista = livres.filter((i) => !q.trim() || norm(`${i.name} ${i.city ?? ""} ${i.ownerName ?? ""}`).includes(norm(q.trim())));
  const thumbs = useThumbs(lista.map((i) => i.id));
  async function vincular() {
    if (sel.length === 0) return;
    setSaving(true);
    try {
      for (const id of sel) await linkFn({ data: { providerId: provider.id, propertyId: id, link: true } });
      await Promise.all([qc.invalidateQueries({ queryKey: ["onboarding-setup-items"] }), qc.invalidateQueries({ queryKey: ["onboarding-provider-properties", provider.id] })]);
      toast.success(sel.length > 1 ? "Imóveis vinculados!" : "Imóvel vinculado!");
      onBack();
    } catch (e) {
      toast.error(friendlyErrorMessage(e, "Não foi possível vincular os imóveis agora. Tente de novo."));
    } finally {
      setSaving(false);
    }
  }
  return (
    <>
      <InfoTitle title="Imóveis Atendidos" info="Imóveis em que este prestador atua. Marque os que ele atende." raw />
      <div className="grid grid-cols-[minmax(0,1fr)] gap-2">
        <SearchField value={q} onChange={setQ} placeholder="Buscar imóveis" />
        {pq.isLoading || items.isLoading ? (
          <p className="flex items-center justify-center gap-2 py-4 text-[12.5px] text-muted-foreground">
            <Loader2 className="size-4 animate-spin" /> Carregando…
          </p>
        ) : (
          <DividedList>
            {lista.map((i) => {
              const on = sel.includes(i.id);
              const r = pq.data?.routes[i.id];
              return (
                <button key={i.id} type="button" aria-pressed={on} onClick={() => setSel((c) => (on ? c.filter((x) => x !== i.id) : [...c, i.id]))} className="flex w-full min-w-0 items-center gap-3 py-2 text-left">
                  <CheckBox on={on} />
                  <PropertyThumb src={thumbs.get(i.id) ?? null} size={54} />
                  <PropertyMeta name={i.name} city={i.city} owner={i.ownerName} nameClassName="text-[13.5px]" />
                  {r ? <span className="ml-auto shrink-0 self-start text-[12px] text-muted-foreground">{km(r.meters)}</span> : null}
                </button>
              );
            })}
          </DividedList>
        )}
      </div>
      <ButtonPair
        primary={<PrimaryButton icon={Check} onClick={vincular} disabled={sel.length === 0 || saving}>Vincular selecionados</PrimaryButton>}
        secondary={<SecondaryButton outline icon={Check} onClick={onBack}>Voltar à ficha</SecondaryButton>}
      />
    </>
  );
}


/** Ferramenta de preços (mockup 9.6): só mostra se a ferramenta já enviou as diárias e leva ao calendário. */
function FerramentaPrecos({ item, onBack, onCalendario }: { item: SetupItem; onBack: () => void; onCalendario: () => void }) {
  const thumbs = useThumbs([item.id]);
  const ok = item.checklist.precos === true;
  return (
    <>
      <InfoTitle title="Ferramenta de Preços" info="Conecte a ferramenta que define os preços das diárias deste imóvel." raw />
      <div className="grid grid-cols-[minmax(0,1fr)] gap-3">
        <PropertyHead item={item} coverUrl={thumbs.get(item.id) ?? null} big />
        <div className="flex items-center gap-2 rounded-[12px] bg-foreground/[0.05] px-3 py-3">
          <TrendingUp className="size-4 shrink-0 text-muted-foreground" />
          <b className="text-[13px]">{ok ? "Conectada" : "Aguardando as diárias"}</b>
          <span className="ml-auto text-[12px] text-muted-foreground">{ok ? "Diárias recebidas" : "A ferramenta ainda não enviou as diárias deste imóvel."}</span>
        </div>
      </div>
      <ButtonPair
        primary={<PrimaryButton icon={Eye} onClick={onCalendario}>Ver calendário</PrimaryButton>}
        secondary={<SecondaryButton outline icon={Check} onClick={onBack}>Voltar ao checklist</SecondaryButton>}
      />
    </>
  );
}

const MESES = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];
const reais = (v: number) => `R$ ${v.toLocaleString("pt-BR", { minimumFractionDigits: v % 1 ? 2 : 0, maximumFractionDigits: 2 })}`;

/**
 * Calendário de diárias (mockup 9.6a), só leitura, no mesmo layout do calendário do painel operacional: a reserva é
 * uma barra do meio do dia do check-in ao meio do dia do checkout, com o nome à esquerda e o valor à direita; o bloqueio
 * manual é cinza ("Manualmente"). Dias livres mostram a diária da ferramenta de preços.
 */
function CalendarioDiarias({ item, onBack }: { item: SetupItem; onBack: () => void }) {
  const fn = useServerFn(getSetupPricing);
  const now = new Date();
  const [ym, setYm] = React.useState({ y: now.getFullYear(), m: now.getMonth() });
  const month = `${ym.y}-${String(ym.m + 1).padStart(2, "0")}`;
  const q = useQuery({ queryKey: ["onboarding-setup-pricing", item.id, month], queryFn: () => fn({ data: { propertyId: item.id, month } }) });
  const first = new Date(Date.UTC(ym.y, ym.m, 1)).getUTCDay();
  const days = new Date(Date.UTC(ym.y, ym.m + 1, 0)).getUTCDate();
  const iso = (d: number) => `${month}-${String(d).padStart(2, "0")}`;
  const cells: Array<number | null> = [...Array(first).fill(null), ...Array.from({ length: days }, (_, i) => i + 1)];
  while (cells.length % 7) cells.push(null);
  const res = q.data?.reservations ?? [];
  const covering = (d: number) => res.find((r) => iso(d) >= r.checkin && iso(d) < r.checkout);
  const go = (delta: number) => setYm((c) => { const d = new Date(c.y, c.m + delta, 1); return { y: d.getFullYear(), m: d.getMonth() }; });
  return (
    <>
      <InfoTitle title="Calendário de Diárias" info="Preço de cada noite, vindo da ferramenta de precificação. Reservas e bloqueios aparecem no calendário." raw />
      <div className="grid grid-cols-[minmax(0,1fr)] gap-2">
        <div className="flex items-center justify-between">
          <button type="button" onClick={() => go(-1)} aria-label="Mês anterior" className="px-2 text-[16px]">‹</button>
          <b className="text-[13px]">{MESES[ym.m]} de {ym.y}</b>
          <button type="button" onClick={() => go(1)} aria-label="Próximo mês" className="px-2 text-[16px]">›</button>
        </div>
        <div className="grid grid-cols-7 gap-px text-center text-[11px] text-muted-foreground">
          {["D", "S", "T", "Q", "Q", "S", "S"].map((d, i) => <span key={i}>{d}</span>)}
        </div>
        {q.isLoading ? (
          <p className="flex items-center justify-center gap-2 py-6 text-[12.5px] text-muted-foreground">
            <Loader2 className="size-4 animate-spin" /> Carregando…
          </p>
        ) : (
          <div className="grid grid-cols-7 gap-px overflow-hidden rounded-[12px] bg-foreground/[0.08]">
            {cells.map((d, i) => {
              if (d === null) return <div key={i} className="min-h-[54px] bg-background" />;
              const r = covering(d);
              const rate = q.data?.rates[iso(d)];
              const start = r && iso(d) === r.checkin;
              return (
                <div key={i} className="relative min-h-[54px] bg-background p-1 text-[11px]">
                  <span className="text-muted-foreground">{d}</span>
                  {r ? (
                    <div className={cn("absolute inset-x-0 bottom-1 truncate px-1 text-[10.5px] leading-[1.3]", r.manual ? "bg-foreground/10 text-muted-foreground" : "bg-accent/15 text-foreground")}>
                      {start ? (r.manual ? "Manualmente" : `${r.guestName ?? "Reserva"}${r.guests && r.guests > 1 ? ` + ${r.guests - 1}` : ""}${r.total != null ? ` · ${reais(r.total)}` : ""}`) : "\u00a0"}
                    </div>
                  ) : rate ? (
                    <div className="mt-1 text-[11px] font-semibold">{reais(rate)}</div>
                  ) : null}
                </div>
              );
            })}
          </div>
        )}
      </div>
      <SecondaryButton outline icon={Check} onClick={onBack}>Voltar ao checklist</SecondaryButton>
    </>
  );
}


/**
 * Guia do hóspede (mockup 9.7): situação do guia (Publicado ou Rascunho), endereço do link (clicar copia) e
 * "Visualizar guia", que abre o guia real em outra aba. Publicar usa a mesma rotina do checklist.
 * O final do endereço é editável (decisão do titular, 18/12): o endereço antigo continua funcionando e redireciona
 * para o novo, e um endereço antigo não pode ser usado por outro guia.
 */
function GuiaHospede({ item, onBack }: { item: SetupItem; onBack: () => void }) {
  const qc = useQueryClient();
  const publishFn = useServerFn(bulkUpdateProperties);
  const thumbs = useThumbs([item.id]);
  const [publishing, setPublishing] = React.useState(false);
  const published = item.checklist.guia === true;
  const path = item.slug ? `/g/${item.slug}` : "";
  async function publicar() {
    setPublishing(true);
    try {
      await publishFn({ data: { ids: [item.id], patch: { published: true }, mode: "overwrite" } });
      await qc.invalidateQueries({ queryKey: ["onboarding-setup-items"] });
      toast.success("Guia publicado!");
    } catch (e) {
      toast.error(friendlyErrorMessage(e, "Não foi possível publicar o guia agora. Tente de novo."));
    } finally {
      setPublishing(false);
    }
  }
  return (
    <>
      <InfoTitle title="Guia do Hóspede" info="Prévia do guia que o hóspede recebe com as informações do imóvel." raw />
      <div className="grid grid-cols-[minmax(0,1fr)] gap-3">
        <PropertyHead item={item} coverUrl={thumbs.get(item.id) ?? null} big />
        <div className="flex items-center gap-2 rounded-[12px] bg-foreground/[0.05] px-3 py-3">
          <BookOpen className="size-4 shrink-0 text-muted-foreground" />
          <b className="text-[13px]">{published ? "Publicado" : "Rascunho"}</b>
          {path ? <span className="ml-auto truncate text-[12px] text-muted-foreground">{path}</span> : null}
        </div>
        {item.slug ? <GuideAddressField propertyId={item.id} slug={item.slug} origin={typeof window !== "undefined" ? window.location.origin : ""} /> : null}
        {!published ? (
          <PrimaryButton icon={Check} onClick={publicar} loading={publishing}>
            Publicar guia
          </PrimaryButton>
        ) : null}
      </div>
      <ButtonPair
        primary={
          <PrimaryButton icon={Eye} onClick={() => window.open(path, "_blank", "noopener")} disabled={!path}>
            Visualizar guia
          </PrimaryButton>
        }
        secondary={<SecondaryButton outline icon={Check} onClick={onBack}>Voltar ao checklist</SecondaryButton>}
      />
    </>
  );
}


/** Endereço do guia: o início é sempre o mesmo; só o final se edita (fundo branco = editável). Salvar troca e o antigo redireciona. */
function GuideAddressField({ propertyId, slug, origin }: { propertyId: string; slug: string; origin: string }) {
  const qc = useQueryClient();
  const changeFn = useServerFn(changeGuideSlug);
  const [value, setValue] = React.useState(slug);
  const [saving, setSaving] = React.useState(false);
  React.useEffect(() => setValue(slug), [slug]);
  const next = value.trim().toLowerCase();
  const valid = GUIDE_SLUG_RE.test(next);
  const dirty = next !== slug;
  async function salvar() {
    if (!valid || !dirty) return;
    setSaving(true);
    try {
      await changeFn({ data: { propertyId, slug: next } });
      await qc.invalidateQueries({ queryKey: ["onboarding-setup-items"] });
      toast.success("Endereço do guia atualizado. O endereço antigo continua funcionando.");
    } catch (e) {
      toast.error(friendlyErrorMessage(e, "Não foi possível trocar o endereço do guia agora. Tente de novo."));
    } finally {
      setSaving(false);
    }
  }
  return (
    <div className="grid gap-2">
      <div className="flex h-[46px] min-w-0 items-center gap-1 rounded-[12px] bg-card px-3 shadow-[inset_0_0_0_1px_color-mix(in_oklab,var(--foreground)_10%,transparent)]">
        <span className="shrink-0 text-[13px] text-muted-foreground">{origin.replace(/^https?:\/\//, "")}/g/</span>
        <input
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && void salvar()}
          aria-label="Endereço do guia"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          className="min-w-0 flex-1 bg-transparent text-[13px] font-semibold underline decoration-foreground/40 underline-offset-4 outline-none"
        />
        <span title="É o link que o hóspede usa para abrir o guia do imóvel. Você pode editar o final do endereço; o início é sempre o mesmo. O endereço antigo continua funcionando." aria-label="Sobre o endereço do guia" role="img" className="shrink-0 text-muted-foreground">
          <Info className="size-[15px]" />
        </span>
      </div>
      {dirty ? (
        <>
          {!valid ? <p className="text-[12px] text-destructive">Use letras minúsculas, números e hífens (de 3 a 62 caracteres).</p> : null}
          <SecondaryButton outline icon={Check} onClick={salvar} disabled={!valid || saving}>
            Salvar endereço
          </SecondaryButton>
        </>
      ) : null}
    </div>
  );
}
