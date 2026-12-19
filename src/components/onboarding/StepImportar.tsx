import * as React from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, BookOpen, CalendarDays, Check, ChevronDown, Copy, Home, Info, Link2, Loader2, Plus, RefreshCw, User, UserRound } from "lucide-react";
import { toast } from "sonner";
import { InfoTitle } from "@/components/ds/InfoTitle";
import { CopyValue } from "@/components/ds/CopyValue";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { StakeholderFormDialog, emptyStakeholderForm } from "@/components/stakeholders/StakeholderFormDialog";
import {
  AccountLine,
  ButtonPair,
  WithBack,
  CheckBox,
  DividedList,
  InfoBox,
  PrimaryButton,
  ProgressBar,
  PropertyMeta,
  PropertyThumb,
  SearchField,
  SecondaryButton,
  StatusBadge,
  SupportNote,
} from "@/components/onboarding/ui";
import { importAirbnbListings, listAirbnbAccountListings, retryAirbnbChat } from "@/lib/airbnb-account.functions";
import { linkTwin } from "@/lib/channex-twins.functions";
import { confirmFullConnectionFn, getPendingFullConnections, importIcalBlocksFn } from "@/lib/channex-full-connect.functions";
import { isValidAirbnbIcalUrl } from "@/lib/airbnb-ical-url";
import { activationNotice } from "@/lib/full-connect-status";
import { listStakeholders } from "@/lib/stakeholders.functions";
import { usePropertyCovers } from "@/hooks/usePropertyCovers";
import { listSetupItems, type OnboardingState } from "@/lib/onboarding.functions";
import { friendlyErrorMessage } from "@/lib/friendly-error";
import { cn } from "@/lib/utils";

/**
 * Etapa 4 do passo a passo (board 8.1 a 8.8): escolher os anúncios de todas as contas conectadas, o proprietário
 * (um para todos, trocando só nas exceções), importar (nada é cobrado) e, no Modo Full, os bloqueios manuais (iCal)
 * e a conexão da ferramenta de precificação, que avança sozinha quando todos os anúncios recebem as diárias.
 */

type View = "anuncios" | "proprietarios" | "importando" | "importados" | "bloqueios" | "links" | "finalizar";

type Listing = { listingId: string; title: string; city: string | null; channelId: string; externalImageUrl: string | null };
type Owner = { id: string; name: string };
type Result = { imported: number; failed: Array<{ listingId: string; title: string }>; chat: Array<{ propertyId: string; title: string }> };

const PURPLE = "text-[color-mix(in_oklab,#7c1ad8_85%,var(--foreground))]";
const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

function accountsLabel(state: OnboardingState) {
  return state.airbnbAccounts.map((a) => a.title).join(" · ") || "Airbnb";
}

/** Lista suspensa disfarçada de etiqueta (o toque abre a lista nativa do aparelho). */
function OwnerSelect({ value, owners, onChange, label, children, className }: { value: string; owners: Owner[]; onChange: (v: string) => void; label: string; children: React.ReactNode; className?: string }) {
  return (
    <span className={cn("relative inline-flex min-w-0", className)}>
      {children}
      <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} className="absolute inset-0 size-full cursor-pointer opacity-0">
        {owners.map((o) => (
          <option key={o.id} value={o.id}>
            {o.name}
          </option>
        ))}
      </select>
    </span>
  );
}

/** Rascunho da 8.1/8.2 (anúncios marcados, proprietários e gêmeos) guardado na aba até a importação terminar. */
type ImportDraft = { picked: string[]; general: string; exceptions: Record<string, string>; twinOf: Record<string, string> };
const IMPORT_DRAFT_KEY = "onb-importar-rascunho";
const EMPTY_DRAFT: ImportDraft = { picked: [], general: "", exceptions: {}, twinOf: {} };

export function readImportDraft(): ImportDraft {
  try {
    const raw = sessionStorage.getItem(IMPORT_DRAFT_KEY);
    if (!raw) return EMPTY_DRAFT;
    const d = JSON.parse(raw) as Partial<ImportDraft>;
    return {
      picked: Array.isArray(d.picked) ? d.picked.filter((x): x is string => typeof x === "string") : [],
      general: typeof d.general === "string" ? d.general : "",
      exceptions: d.exceptions && typeof d.exceptions === "object" ? d.exceptions : {},
      twinOf: d.twinOf && typeof d.twinOf === "object" ? d.twinOf : {},
    };
  } catch {
    /* silent — browser storage may be restricted */
    return EMPTY_DRAFT;
  }
}

function saveImportDraft(d: ImportDraft) {
  try {
    sessionStorage.setItem(IMPORT_DRAFT_KEY, JSON.stringify(d));
  } catch {
    /* silent — browser storage may be restricted */
  }
}

export function clearImportDraft() {
  try {
    sessionStorage.removeItem(IMPORT_DRAFT_KEY);
  } catch {
    /* silent — browser storage may be restricted */
  }
}

export function StepImportar({ state, onDone, onBack }: { state: OnboardingState; onDone: () => void; /** Voltar da 8.1 → 7.5. */ onBack: () => void }) {
  const qc = useQueryClient();
  const listingsFn = useServerFn(listAirbnbAccountListings);
  const ownersFn = useServerFn(listStakeholders);
  const importFn = useServerFn(importAirbnbListings);
  const retryChatFn = useServerFn(retryAirbnbChat);
  const linkTwinFn = useServerFn(linkTwin);
  const pendingFn = useServerFn(getPendingFullConnections);
  const confirmFn = useServerFn(confirmFullConnectionFn);
  const icalFn = useServerFn(importIcalBlocksFn);
  const setupFn = useServerFn(listSetupItems);

  const full = state.mode === "full";
  const resumeFull = state.imported > 0 && full && state.pendingFull > 0;
  const [view, setView] = React.useState<View>(() => {
    if (!resumeFull) return "anuncios";
    try {
      return localStorage.getItem("onb-bloqueios-ok") === "1" ? "finalizar" : "bloqueios";
    } catch {
      /* silent — browser storage may be restricted */
      return "bloqueios";
    }
  });
  const [q, setQ] = React.useState("");
  // Regra do titular (16/12): Voltar nunca perde o que foi feito. Voltar da 8.1 para a 7.5 desmonta esta etapa, então
  // os anúncios marcados, o proprietário e os gêmeos ficam guardados nesta aba até a importação terminar.
  const draft = React.useMemo(readImportDraft, []);
  const [picked, setPicked] = React.useState<string[]>(draft.picked);
  const [general, setGeneral] = React.useState(draft.general);
  const [exceptions, setExceptions] = React.useState<Record<string, string>>(draft.exceptions);
  const [twinMode, setTwinMode] = React.useState(false);
  const [twinOf, setTwinOf] = React.useState<Record<string, string>>(draft.twinOf);
  React.useEffect(() => {
    saveImportDraft({ picked, general, exceptions, twinOf });
  }, [picked, general, exceptions, twinOf]);
  const [formOpen, setFormOpen] = React.useState(false);
  const [result, setResult] = React.useState<Result | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [pct, setPct] = React.useState(0);
  const [blocks, setBlocks] = React.useState<"" | "nao" | "sim">("");
  const [blockMarked, setBlockMarked] = React.useState<string[]>([]);
  const [links, setLinks] = React.useState<Record<string, string>>({});
  const [linkErr, setLinkErr] = React.useState<Record<string, boolean>>({});
  const [instr, setInstr] = React.useState(false);

  const inv = useQuery({
    queryKey: ["airbnb-account-listings", "self", null, false],
    queryFn: () => listingsFn({ data: { accountOwnerId: null, channelId: null, live: false } }),
    enabled: view === "anuncios" || view === "proprietarios",
    staleTime: 15_000,
  });
  const listings: Listing[] = React.useMemo(
    () => (inv.data?.listings ?? []).filter((l) => !l.imported && !l.notFound).map((l) => ({ listingId: l.listingId, title: l.title, city: l.city, channelId: l.channelId, externalImageUrl: l.externalImageUrl })),
    [inv.data],
  );

  // Rascunho guardado: só valem os anúncios que ainda estão disponíveis para importar.
  React.useEffect(() => {
    if (!inv.data) return;
    const ok = new Set(listings.map((l) => l.listingId));
    setPicked((c) => (c.every((id) => ok.has(id)) ? c : c.filter((id) => ok.has(id))));
  }, [inv.data, listings]);
  const owners = useQuery({
    queryKey: ["stakeholders", "self", "owner"],
    queryFn: () => ownersFn({ data: { kind: "owner", accountOwnerId: null } }),
    enabled: view === "proprietarios",
    staleTime: 15_000,
  });
  const ownerRows: Owner[] = ((owners.data?.rows ?? []) as Array<{ id: string; name: string }>).map((o) => ({ id: o.id, name: o.name }));
  const ownerName = (id: string) => ownerRows.find((o) => o.id === id)?.name ?? "";

  const pending = useQuery({
    queryKey: ["full-connect-pending"],
    queryFn: () => pendingFn(),
    enabled: full && (view === "bloqueios" || view === "links" || view === "finalizar"),
    staleTime: 0,
  });
  const setup = useQuery({
    queryKey: ["onboarding-setup-items"],
    queryFn: () => setupFn(),
    enabled: full && (view === "bloqueios" || view === "links" || view === "finalizar"),
  });
  const metaOf = (propertyId: string) => setup.data?.items.find((i) => i.id === propertyId);
  const pendingItems = (pending.data?.items ?? []).map((p) => ({ ...p, city: metaOf(p.propertyId)?.city ?? null }));
  // Miniaturas dos imóveis pendentes pelo servidor (getPropertyCovers, 15 min): um pedido com ids únicos e ordenados.
  // Só imóveis JÁ importados (propertyId nosso); a foto externa do inventário do Airbnb (Listing.externalImageUrl) segue como está.
  const pendingThumbKey = Array.from(new Set(pendingItems.map((p) => p.propertyId).filter(Boolean))).sort().join(",");
  const pendingCovers = usePropertyCovers(React.useMemo(() => (pendingThumbKey ? pendingThumbKey.split(",") : []), [pendingThumbKey]));
  const pendingThumb = (id: string) => (pendingCovers.get(id)?.url?.trim() ? pendingCovers.get(id)!.url : null);

  const match = (t: string) => !q.trim() || norm(t).includes(norm(q.trim()));
  const ownerOf = (id: string): string => (twinOf[id] ? ownerOf(twinOf[id]) : exceptions[id] || general);

  async function runImport(only?: string[]) {
    const ids = only ?? picked;
    const twins = Object.entries(twinOf).filter(([t, p]) => ids.includes(t) && ids.includes(p));
    const twinIds = new Set(twins.map(([t]) => t));
    const items = ids.filter((id) => !twinIds.has(id)).map((id) => ({ listingId: id, ownerId: ownerOf(id) }));
    if (items.some((i) => !i.ownerId)) {
      toast.error("Escolha o proprietário de todos os anúncios.");
      return;
    }
    setView("importando");
    setPct(8);
    const t = window.setInterval(() => setPct((p) => Math.min(92, p + (92 - p) * 0.08)), 600);
    try {
      const r = await importFn({ data: { accountOwnerId: null, items } });
      const failedTitles = new Set(r.failed.map((f) => f.title));
      const failed = items
        .map((i) => listings.find((l) => l.listingId === i.listingId))
        .filter((l): l is Listing => !!l && failedTitles.has(l.title))
        .map((l) => ({ listingId: l.listingId, title: l.title }));
      for (const [twinListingId, primaryListingId] of twins) {
        const ch = listings.find((l) => l.listingId === primaryListingId)?.channelId;
        if (!ch) continue;
        try {
          await linkTwinFn({ data: { channelId: ch, primaryListingId, twinListingId } });
        } catch {
          failed.push({ listingId: twinListingId, title: listings.find((l) => l.listingId === twinListingId)?.title ?? "Anúncio gêmeo" });
        }
      }
      setResult((prev) => ({
        imported: (prev && only ? prev.imported : 0) + r.imported,
        failed,
        chat: r.pending.filter((p) => p.kind === "chat").map((p) => ({ propertyId: p.propertyId, title: p.title })),
      }));
      setPct(100);
      clearImportDraft();
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["onboarding-state"] }),
        qc.invalidateQueries({ queryKey: ["airbnb-account-listings"] }),
        qc.invalidateQueries({ queryKey: ["full-connect-pending"] }),
        qc.invalidateQueries({ queryKey: ["onboarding-setup-items"] }),
      ]);
      setView("importados");
    } catch (e) {
      toast.error(friendlyErrorMessage(e, "Não foi possível importar agora. Tente de novo."));
      setView("proprietarios");
    } finally {
      window.clearInterval(t);
    }
  }

  async function retry() {
    if (!result) return;
    setBusy(true);
    try {
      for (const c of result.chat) await retryChatFn({ data: { accountOwnerId: null, propertyId: c.propertyId } }).catch(() => null);
      if (result.failed.length) {
        await runImport(result.failed.map((f) => f.listingId));
        return;
      }
      setResult({ ...result, chat: [] });
    } finally {
      setBusy(false);
    }
  }

  function afterImport() {
    if (full) setView("bloqueios");
    else onDone();
  }

  // ---------------------------------------------------------------- 8.7: avança sozinha quando todos sincronizam
  const [status, setStatus] = React.useState<Record<string, "ok" | "wait" | "falha">>({});
  const [pricingNotice, setPricingNotice] = React.useState<Record<string, string>>({});
  const [since, setSince] = React.useState(() => Date.now());
  const [incompleto, setIncompleto] = React.useState(false);
  const checking = React.useRef(false);
  // Anúncio que já sincronizou não é consultado de novo (cada consulta usa o limite do fornecedor da integração).
  const synced = React.useRef<Set<string>>(new Set());
  const check = React.useCallback(async () => {
    if (checking.current) return;
    const items = (pending.data?.items ?? []).filter((i) => i.unitCode);
    if (!items.length) return;
    checking.current = true;
    try {
      const next: Record<string, "ok" | "wait" | "falha"> = {};
      for (const it of items) {
        if (synced.current.has(it.propertyId)) continue;
        try {
          const r = await confirmFn({ data: { propertyId: it.propertyId } });
          if (r.ok) synced.current.add(it.propertyId);
          setPricingNotice((s) => ({ ...s, [it.propertyId]: r.ok ? "" : activationNotice(r) }));
          next[it.propertyId] = r.ok ? "ok" : Date.now() - since > 15 * 60_000 ? "falha" : "wait";
        } catch {
          next[it.propertyId] = "wait";
        }
      }
      setStatus((s) => ({ ...s, ...next }));
      if (items.every((i) => synced.current.has(i.propertyId))) {
        await qc.invalidateQueries({ queryKey: ["onboarding-state"] });
        await qc.invalidateQueries({ queryKey: ["onboarding-setup-items"] });
        onDone();
      } else if (Object.values(next).some((v) => v === "falha")) setIncompleto(true);
    } finally {
      checking.current = false;
    }
  }, [pending.data, confirmFn, since, qc, onDone]);
  React.useEffect(() => {
    if (view !== "finalizar" || incompleto || !pending.data) return;
    if (pending.data.items.length === 0) {
      onDone();
      return;
    }
    void check();
    const id = window.setInterval(() => void check(), 20_000);
    return () => window.clearInterval(id);
  }, [view, incompleto, pending.data, check, onDone]);

  // ---------------------------------------------------------------- telas
  if (view === "anuncios") {
    const shown = listings.filter((l) => match(l.title));
    const n = picked.length;
    return (
      <>
        <div className="grid gap-1.5">
          <InfoTitle title="Anúncios do Airbnb" info="Marque os anúncios que entram no ConciergeIA. Importar não cobra nada." raw />
          <AccountLine icon={Home} text={accountsLabel(state)} />
        </div>
        <div className="grid gap-2.5">
          <SearchField value={q} onChange={setQ} placeholder="Buscar anúncio…" />
          <div className="flex justify-between gap-2 text-[12px]">
            <span className="font-bold text-foreground/85">
              {n} de {listings.length} {listings.length === 1 ? "selecionado" : "selecionados"}
            </span>
          </div>
          {inv.isLoading ? (
            <p className="flex items-center justify-center gap-2 py-6 text-[12.5px] text-muted-foreground">
              <Loader2 className="size-4 animate-spin" /> Buscando seus anúncios no Airbnb…
            </p>
          ) : listings.length === 0 ? (
            <p className="py-6 text-center text-[12.5px] text-muted-foreground">Nenhum anúncio novo encontrado nas contas conectadas.</p>
          ) : (
            <div className="grid gap-1.5">
              {shown.map((l) => {
                const on = picked.includes(l.listingId);
                return (
                  <button
                    key={l.listingId}
                    type="button"
                    aria-pressed={on}
                    onClick={() => setPicked((p) => (on ? p.filter((x) => x !== l.listingId) : [...p, l.listingId]))}
                    className={cn(
                      "flex w-full min-w-0 items-center gap-[11px] rounded-[14px] px-3 py-2.5 text-left",
                      on
                        ? "bg-foreground/[0.06] shadow-[inset_0_0_0_1px_color-mix(in_oklab,var(--foreground)_20%,transparent)]"
                        : "bg-foreground/[0.03] shadow-[inset_0_0_0_1px_color-mix(in_oklab,var(--foreground)_8%,transparent)]",
                    )}
                  >
                    <CheckBox on={on} />
                    <PropertyThumb src={l.externalImageUrl} size={36} />
                    <PropertyMeta name={l.title} city={l.city} />
                  </button>
                );
              })}
            </div>
          )}
        </div>
        <WithBack onBack={onBack}>
          <PrimaryButton disabled={n === 0} onClick={() => setView("proprietarios")}>
            Continuar com {plural(n, "anúncio", "anúncios")}
          </PrimaryButton>
        </WithBack>
      </>
    );
  }

  if (view === "proprietarios") {
    const rows = picked.map((id) => listings.find((l) => l.listingId === id)).filter((l): l is Listing => !!l);
    const shown = rows.filter((l) => match(l.title));
    const ready = rows.length > 0 && rows.every((l) => !!ownerOf(l.listingId));
    const options = ownerRows.length ? ownerRows : [];
    const setOwner = (id: string, v: string) =>
      setExceptions((c) => {
        const next = { ...c };
        if (v === general) delete next[id];
        else next[id] = v;
        return next;
      });
    return (
      <>
        <div className="grid gap-1.5">
          <InfoTitle
            title="Proprietário dos Anúncios"
            short="Proprietário"
            info="Escolha um proprietário para todos. Se algum anúncio for de outra pessoa, troque só nele."
            raw
          />
          <AccountLine icon={UserRound} text={accountsLabel(state)} />
        </div>
        <label className="relative flex h-[50px] min-w-0 items-center gap-2.5 rounded-[14px] border border-foreground/[0.12] bg-card px-3.5 text-[14px]">
          <User className="size-[17px] shrink-0 text-[var(--faint)]" aria-hidden />
          <span className="sr-only">Proprietário geral</span>
          <select
            value={general}
            onChange={(e) => {
              setGeneral(e.target.value);
              setExceptions({});
            }}
            className={cn("h-full min-w-0 flex-1 cursor-pointer appearance-none bg-transparent pr-6 outline-none", general ? "font-medium" : "font-medium text-muted-foreground")}
          >
            <option value="" disabled>
              Selecione um Proprietário Geral
            </option>
            {options.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name}
              </option>
            ))}
          </select>
          <ChevronDown className="pointer-events-none absolute right-3.5 size-4 text-[var(--faint)]" aria-hidden />
        </label>
        <SearchField value={q} onChange={setQ} placeholder="Buscar anúncio…" />
        {/* Celular: lista única com divisórias; proprietário numa linha própria (roxo quando é exceção). */}
        <div className="md:hidden">
          <DividedList>
            {shown.map((l) => {
              const o = ownerOf(l.listingId);
              const other = !!exceptions[l.listingId] && !twinOf[l.listingId];
              return (
                <div key={l.listingId} className="flex min-w-0 items-center gap-3 px-3.5 py-3">
                  <PropertyThumb src={l.externalImageUrl} size={54} />
                  <div className="grid min-w-0 flex-1 gap-1.5">
                    <PropertyMeta name={l.title} city={twinOf[l.listingId] ? `Gêmeo de ${listings.find((x) => x.listingId === twinOf[l.listingId])?.title ?? ""}` : l.city} nameClassName="text-[13.5px] leading-[1.3]" />
                    {twinOf[l.listingId] ? null : (
                      <OwnerSelect value={o} owners={options} onChange={(v) => setOwner(l.listingId, v)} label={`Proprietário de ${l.title}`}>
                        <span className={cn("flex w-full min-w-0 items-center gap-1 text-[12.5px] font-semibold", other ? PURPLE : "text-foreground/70")}>
                          <User className="size-[13px] shrink-0" />
                          <span className="min-w-0 truncate">{o ? ownerName(o) : "Escolha o proprietário"}</span>
                        </span>
                      </OwnerSelect>
                    )}
                    {twinMode ? <TwinPicker id={l.listingId} rows={rows} twinOf={twinOf} setTwinOf={setTwinOf} /> : null}
                  </div>
                </div>
              );
            })}
          </DividedList>
        </div>
        <div className="hidden gap-2 md:grid">
          {shown.map((l) => {
            const o = ownerOf(l.listingId);
            const other = !!exceptions[l.listingId] && !twinOf[l.listingId];
            return (
              <div key={l.listingId} className="grid gap-2 rounded-[14px] bg-foreground/[0.03] px-3 py-2.5 shadow-[inset_0_0_0_1px_color-mix(in_oklab,var(--foreground)_8%,transparent)]">
                <div className="flex min-w-0 items-center gap-3">
                  <PropertyThumb src={l.externalImageUrl} size={36} />
                  <PropertyMeta
                    name={l.title}
                    city={twinOf[l.listingId] ? `Gêmeo de ${listings.find((x) => x.listingId === twinOf[l.listingId])?.title ?? ""}` : l.city}
                    nameClassName="text-[13.5px]"
                  />
                  {twinOf[l.listingId] ? null : (
                    <OwnerSelect value={o} owners={options} onChange={(v) => setOwner(l.listingId, v)} label={`Proprietário de ${l.title}`} className="shrink-0">
                      <span className={cn("inline-flex shrink-0 items-center gap-1.5 rounded-[10px] bg-foreground/[0.05] px-2.5 py-1.5 text-[12.5px] font-semibold", other ? PURPLE : "text-foreground")}>
                        <User className="size-[13px]" />
                        {o ? ownerName(o) : "Escolha"}
                        <ChevronDown className="size-[13px]" />
                      </span>
                    </OwnerSelect>
                  )}
                </div>
                {twinMode ? <TwinPicker id={l.listingId} rows={rows} twinOf={twinOf} setTwinOf={setTwinOf} /> : null}
              </div>
            );
          })}
        </div>
        {rows.length > 1 ? (
          <button
            type="button"
            onClick={() => setTwinMode((v) => !v)}
            className="inline-flex w-fit items-center gap-1.5 justify-self-center text-[12.5px] font-bold text-accent md:justify-self-start"
          >
            <Copy className="size-3.5" />
            Marcar anúncios do mesmo imóvel (gêmeos)
          </button>
        ) : null}
        <WithBack onBack={() => setView("anuncios")}>
          <ButtonPair
            primary={
              <PrimaryButton icon={RefreshCw} disabled={!ready} onClick={() => runImport()}>
                Importar {plural(rows.length, "anúncio", "anúncios")}
              </PrimaryButton>
            }
            secondary={
              <SecondaryButton icon={Plus} onClick={() => setFormOpen(true)}>
                Novo proprietário
              </SecondaryButton>
            }
          />
        </WithBack>
        <StakeholderFormDialog
          kind="owner"
          open={formOpen}
          onOpenChange={setFormOpen}
          initial={emptyStakeholderForm}
          accountOwnerId={null}
          onSaved={async (id) => {
            await qc.invalidateQueries({ queryKey: ["stakeholders"] });
            if (!general) setGeneral(id);
            setFormOpen(false);
          }}
        />
      </>
    );
  }

  if (view === "importando") {
    const n = picked.length;
    return (
      <div className="grid justify-items-center gap-3 pb-1 pt-2 text-center md:pt-4">
        <StatusBadge kind="neutral" icon={Loader2} spin />
        <InfoTitle title={`Importando ${plural(n, "Anúncio", "Anúncios")}`} info="Sincronizando e ativando seu anúncio do Airbnb ao ConciergeIA." raw />
        <AccountLine icon={UserRound} text={accountsLabel(state)} />
        <ProgressBar pct={pct} className="max-w-[420px]" />
      </div>
    );
  }

  if (view === "importados" && result) {
    const issues = [...result.failed.map((f) => f.title), ...result.chat.map((c) => c.title)];
    const total = result.imported;
    const ok = issues.length === 0;
    const info = ok ? (
      <>
        <span className="hidden md:inline">
          Vinculados aos <b>seus proprietários</b>.{" "}
        </span>
        Nada foi cobrado. Agora vamos configurar os imóveis.
      </>
    ) : (
      <>
        <span className="hidden md:inline">
          Vinculados aos <b>seus proprietários</b>.{" "}
        </span>
        {issues.length === 1 ? "Um deles ainda não está totalmente pronto." : "Alguns ainda não estão totalmente prontos."}
      </>
    );
    return (
      <>
        <div className="grid justify-items-center gap-3 pb-1 pt-2 text-center md:pt-4">
          <StatusBadge kind={ok ? "ok" : "falta"} icon={ok ? Check : AlertTriangle} />
          {ok ? (
            <InfoTitle title={`${plural(total, "Anúncio Importado!", "Anúncios Importados!")}`} info={info} raw />
          ) : (
            <InfoTitle
              title={`${plural(total, "Anúncio Importado", "Anúncios Importados")}, ${issues.length} com Pendência`}
              short={`${total} ${total === 1 ? "Importado" : "Importados"}, ${issues.length} ${issues.length === 1 ? "Pendente" : "Pendentes"}`}
              info={info}
              raw
            />
          )}
          <AccountLine icon={UserRound} text={accountsLabel(state)} />
        </div>
        {ok ? (
          <PrimaryButton onClick={afterImport}>Continuar</PrimaryButton>
        ) : (
          <>
            <InfoBox kind="falta" items={issues.map((t) => ({ icon: AlertTriangle, text: `${t} falhou!` }))} />
            <ButtonPair
              primary={
                <PrimaryButton icon={RefreshCw} onClick={retry} loading={busy}>
                  Tentar novamente
                </PrimaryButton>
              }
              secondary={<SecondaryButton onClick={afterImport} disabled={total === 0}>Continuar</SecondaryButton>}
            />
          </>
        )}
      </>
    );
  }

  if (view === "bloqueios") {
    const shown = pendingItems.filter((p) => match(p.propertyName));
    const canGo = blocks === "nao" || (blocks === "sim" && blockMarked.length > 0);
    const opt = (v: "nao" | "sim", t: string) => {
      const on = blocks === v;
      return (
        <button
          type="button"
          aria-pressed={on}
          onClick={() => setBlocks(v)}
          className={cn(
            "flex h-11 items-center justify-center rounded-[12px] text-[13px]",
            on
              ? "bg-[color-mix(in_oklab,var(--accent)_10%,var(--card))] font-bold text-accent shadow-[inset_0_0_0_1.5px_color-mix(in_oklab,var(--accent)_55%,transparent)]"
              : "bg-card font-medium text-muted-foreground shadow-[inset_0_0_0_1px_color-mix(in_oklab,var(--foreground)_8%,transparent)]",
          )}
        >
          {t}
        </button>
      );
    };
    const continuar = (
      <PrimaryButton
        disabled={!canGo}
        onClick={() => {
          setQ("");
          if (blocks === "sim") setView("links");
          else {
            try {
              localStorage.setItem("onb-bloqueios-ok", "1");
            } catch {
              /* silent — browser storage may be restricted */
            }
            setView("finalizar");
          }
        }}
      >
        Continuar
      </PrimaryButton>
    );
    return (
      <>
        <div className="grid gap-1.5">
          <InfoTitle
            title="Bloqueios Manuais"
            info="São as datas que você bloqueou à mão no calendário do Airbnb. Nós importaremos todas as datas bloqueadas."
            raw
          />
          <AccountLine icon={UserRound} text={accountsLabel(state)} />
        </div>
        <p className="text-center text-[14px] font-normal leading-[1.5]">
          Há bloqueios manuais no calendário de algum anúncio a ser sincronizado com o Concierge?
        </p>
        <div className="grid grid-cols-2 gap-2">
          {opt("nao", "Não")}
          {opt("sim", "Sim")}
        </div>
        {blocks === "sim" ? (
          <div className="grid gap-2">
            <b className="text-[13px]">Marque os anúncios que possuem bloqueios</b>
            <SearchField value={q} onChange={setQ} placeholder="Buscar anúncio…" />
            <DividedList>
              {shown.map((p) => {
                const on = blockMarked.includes(p.propertyId);
                return (
                  <button
                    key={p.propertyId}
                    type="button"
                    aria-pressed={on}
                    onClick={() => setBlockMarked((c) => (on ? c.filter((x) => x !== p.propertyId) : [...c, p.propertyId]))}
                    className="flex w-full min-w-0 items-center gap-3 px-3.5 py-3 text-left"
                  >
                    <CheckBox on={on} />
                    <PropertyThumb src={pendingThumb(p.propertyId)} size={54} />
                    <PropertyMeta name={p.propertyName} city={p.city} owner={p.ownerName} />
                  </button>
                );
              })}
            </DividedList>
          </div>
        ) : null}
        {blocks === "sim" ? (
          <WithBack
            onBack={() => {
              setQ("");
              setBlocks("");
            }}
          >
            {continuar}
          </WithBack>
        ) : (
          continuar
        )}
      </>
    );
  }

  if (view === "links") {
    const marked = pendingItems.filter((p) => blockMarked.includes(p.propertyId));
    const shown = marked.filter((p) => match(p.propertyName));
    // Fase 49: validação determinística (sem ReDoS); o servidor revalida com isAllowedIcalUrl.
    const valid = (u: string) => isValidAirbnbIcalUrl(u);
    async function importar() {
      const errs: Record<string, boolean> = {};
      for (const p of marked) if (!valid(links[p.propertyId] ?? "")) errs[p.propertyId] = true;
      setLinkErr(errs);
      if (Object.keys(errs).length) return;
      setBusy(true);
      try {
        for (const p of marked) await icalFn({ data: { propertyId: p.propertyId, url: (links[p.propertyId] ?? "").trim() } });
        try {
          localStorage.setItem("onb-bloqueios-ok", "1");
        } catch {
          /* silent — browser storage may be restricted */
        }
        setQ("");
        setView("finalizar");
      } catch (e) {
        toast.error(friendlyErrorMessage(e, "Não foi possível importar os bloqueios agora. Tente de novo."));
      } finally {
        setBusy(false);
      }
    }
    return (
      <>
        <div className="grid gap-1.5">
          <InfoTitle title="Links do iCal dos Anúncios" short="Links do iCal" info="No Airbnb, abra o calendário do anúncio e copie o link de exportação." raw />
          <AccountLine icon={UserRound} text={accountsLabel(state)} />
        </div>
        <div className="grid gap-2.5">
          <SearchField value={q} onChange={setQ} placeholder="Buscar anúncio…" />
          <DividedList>
            {shown.map((p) => (
              <div key={p.propertyId} className="grid gap-3 p-3.5">
                <div className="flex min-w-0 items-center gap-3">
                  <PropertyThumb src={pendingThumb(p.propertyId)} size={54} />
                  <PropertyMeta name={p.propertyName} city={p.city} owner={p.ownerName} />
                </div>
                <label className="flex h-11 min-w-0 items-center gap-2.5 rounded-[12px] bg-foreground/[0.05] px-3.5 text-[13.5px]">
                  <Link2 className="size-4 shrink-0 text-[var(--faint)]" aria-hidden />
                  <span className="sr-only">Link do iCal de {p.propertyName}</span>
                  <input
                    value={links[p.propertyId] ?? ""}
                    onChange={(e) => {
                      setLinks((c) => ({ ...c, [p.propertyId]: e.target.value }));
                      setLinkErr((c) => ({ ...c, [p.propertyId]: false }));
                    }}
                    inputMode="url"
                    placeholder="Cole o link do iCal do Airbnb (termina em .ics)"
                    className="h-full min-w-0 flex-1 bg-transparent font-medium outline-none placeholder:font-normal placeholder:text-muted-foreground placeholder:opacity-80"
                  />
                </label>
                {linkErr[p.propertyId] ? (
                  <p role="alert" className="-mt-1.5 text-[12.5px] font-medium text-destructive">
                    Use o link de exportação do Airbnb (termina em .ics).
                  </p>
                ) : null}
              </div>
            ))}
          </DividedList>
        </div>
        <WithBack
          onBack={() => {
            setQ("");
            setView("bloqueios");
          }}
          backDisabled={busy}
        >
          <PrimaryButton icon={CalendarDays} onClick={importar} loading={busy}>
            Importar bloqueios e continuar
          </PrimaryButton>
        </WithBack>
      </>
    );
  }

  // 8.7 / 8.8
  const items = pendingItems.filter((p) => match(p.propertyName));
  const failedN = Object.values(status).filter((v) => v === "falha").length;
  const lista = (
    <div className="grid gap-1.5">
      <SearchField value={q} onChange={setQ} placeholder="Buscar anúncio…" />
      <DividedList>
        {items.map((p) => {
          const st = status[p.propertyId] ?? "wait";
          const tag = (
            <div
              className={cn(
                "flex items-center gap-1.5 text-[11.5px] font-bold",
                "rounded-[10px] px-2.5 py-[7px] md:shrink-0 md:self-start md:whitespace-nowrap md:rounded-full md:px-2.5 md:py-1",
                st === "ok" && "bg-[color-mix(in_oklab,#16a34a_10%,transparent)] text-[color-mix(in_oklab,#16a34a_80%,var(--foreground))]",
                st === "wait" && "bg-foreground/[0.05] text-muted-foreground",
                st === "falha" && "bg-destructive/10 text-destructive",
              )}
            >
              {st === "ok" ? (
                <Check className="size-3 shrink-0" strokeWidth={2.6} />
              ) : st === "wait" ? (
                <span className="size-[11px] shrink-0 animate-spin rounded-full border-2 border-foreground/[0.12] border-t-accent" />
              ) : (
                <AlertTriangle className="size-3 shrink-0" />
              )}
              <span className="min-w-0">{st === "ok" ? "Sincronizado" : st === "wait" ? "Sincronizando" : "Não recebeu as tarifas"}</span>
            </div>
          );
          return (
            <div key={p.propertyId} className="grid gap-2.5 px-3.5 py-3 md:flex md:flex-wrap md:items-center md:gap-3 md:p-3.5">
              <div className="flex min-w-0 flex-1 items-center gap-3">
                <PropertyThumb src={pendingThumb(p.propertyId)} size={54} />
                <PropertyMeta name={p.propertyName} city={p.city} owner={p.ownerName} />
              </div>
              {tag}
              {pricingNotice[p.propertyId] ? <p className="min-w-0 break-words text-xs text-muted-foreground md:basis-full" role="status">{pricingNotice[p.propertyId]}</p> : null}
            </div>
          );
        })}
      </DividedList>
    </div>
  );
  if (incompleto) {
    return (
      <>
        <div className="grid justify-items-center gap-3 pb-1 pt-2 text-center md:pt-4">
          <StatusBadge kind="falta" icon={AlertTriangle} />
          <InfoTitle
            title="Tarifas Incompletas"
            info={`${plural(failedN, "anúncio falhou", "anúncios falharam")}. Sincronize novamente as diárias na sua ferramenta de precificação para continuar.`}
            raw
          />
          <AccountLine icon={UserRound} text={accountsLabel(state)} />
          <InfoBox kind="falta" items={[{ icon: AlertTriangle, text: `${failedN} de ${pendingItems.length} anúncios não receberam as tarifas.` }]} />
        </div>
        {lista}
        <PrimaryButton
          icon={RefreshCw}
          onClick={() => {
            setSince(Date.now());
            setStatus((st) => Object.fromEntries(Object.entries(st).filter(([, v]) => v === "ok")));
            setIncompleto(false);
          }}
        >
          Validar de novo
        </PrimaryButton>
      </>
    );
  }
  const apiKey = pending.data?.apiKey ?? null;
  const chave = (
    <div className="flex h-auto min-w-0 items-center gap-2 rounded-[12px] bg-foreground/[0.05] px-3 py-2.5 md:h-[50px] md:px-3.5 md:py-0">
      {apiKey ? (
        <CopyValue value={apiKey} className="min-w-0 flex-[0_1_auto] truncate">
          <code className="block min-w-0 truncate text-[12.5px]">{apiKey}</code>
        </CopyValue>
      ) : (
        <span className="min-w-0 truncate text-[12.5px] text-muted-foreground">Gerando sua chave…</span>
      )}
      <span className="ml-auto shrink-0 text-[12px] font-bold tracking-[.06em] text-muted-foreground">API</span>
    </div>
  );
  return (
    <>
      <div className="grid gap-1.5">
        <InfoTitle
          title="Ferramenta de Precificação"
          short="Ferramenta de Preços"
          info="Conecte sua ferramenta de precificação. Esta tela avança sozinha quando todos os anúncios sincronizarem."
          raw
        />
        <AccountLine icon={UserRound} text={accountsLabel(state)} />
      </div>
      <div className="flex flex-col gap-2.5 md:grid md:grid-cols-2 md:items-center">
        <SecondaryButton icon={BookOpen} onClick={() => setInstr(true)} className="h-8 text-[12.5px] md:h-[50px] md:text-[13px]">
          Ver instruções
        </SecondaryButton>
        {chave}
      </div>
      {pending.isLoading ? (
        <p className="flex items-center justify-center gap-2 py-4 text-[12.5px] text-muted-foreground">
          <Loader2 className="size-4 animate-spin" /> Carregando seus anúncios…
        </p>
      ) : (
        lista
      )}
      <SupportNote icon={Info}>Nenhum preço vai ao Airbnb antes de ser definido pela sua ferramenta de precificação.</SupportNote>
      <InstrucoesFull open={instr} onOpenChange={setInstr} />
    </>
  );
}

function TwinPicker({ id, rows, twinOf, setTwinOf }: { id: string; rows: Listing[]; twinOf: Record<string, string>; setTwinOf: React.Dispatch<React.SetStateAction<Record<string, string>>> }) {
  return (
    <label className="flex min-w-0 items-center gap-2 text-[11.5px] text-muted-foreground">
      <span className="shrink-0">Gêmeo de:</span>
      <select
        value={twinOf[id] ?? ""}
        onChange={(e) => {
          const v = e.target.value;
          setTwinOf((c) => {
            const next = { ...c };
            if (v) next[id] = v;
            else delete next[id];
            for (const k of Object.keys(next)) if (next[k] === id) delete next[k];
            return next;
          });
        }}
        className="min-w-0 flex-1 truncate rounded-[9px] bg-foreground/[0.04] px-2 py-1.5 text-[12px] text-foreground"
      >
        <option value="">Nenhum (imóvel próprio)</option>
        {rows
          .filter((o) => o.listingId !== id && !twinOf[o.listingId])
          .map((o) => (
            <option key={o.listingId} value={o.listingId}>
              {o.title}
            </option>
          ))}
      </select>
    </label>
  );
}

/** 8.7a: instruções do texto do titular (4 passos). */
const PASSOS_FULL = [
  "Acesse sua ferramenta de precificação e reconecte seus anúncios, selecionando o fornecedor “Channex”.",
  "A seguir, copie e cole o código da API (informado na tela anterior) no campo apresentado.",
  "Após reconectá-los, configure as regras e a precificação em cada um deles.",
  "Por fim, ative o botão “Sync” em todos para que sincronizem com o ConciergeIA.",
];

function InstrucoesFull({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const n = PASSOS_FULL.length;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-[360px] gap-[18px] p-5 md:max-w-[480px] md:p-[26px]">
        <div className="grid justify-items-center gap-2.5 pt-1 text-center">
          <span className="grid size-12 place-items-center rounded-full bg-[color-mix(in_oklab,var(--accent)_12%,transparent)] text-accent">
            <BookOpen className="size-[22px]" />
          </span>
          <DialogTitle className="font-display text-[19px] font-bold leading-[1.25] md:text-[21px]">
            <span className="md:hidden">Ferramenta de Preços</span>
            <span className="hidden md:inline">Ferramenta de Precificação</span>
          </DialogTitle>
          <DialogDescription className="sr-only">Como conectar sua ferramenta de precificação ao ConciergeIA, em 4 passos.</DialogDescription>
        </div>
        <ol className="grid gap-4">
          {PASSOS_FULL.map((t, i) => (
            <li key={i} className="relative flex items-center gap-3">
              {i > 0 ? <span aria-hidden className="absolute left-[13px] top-0 h-1/2 w-[2px] bg-[color-mix(in_oklab,var(--accent)_22%,transparent)]" /> : null}
              {i < n - 1 ? <span aria-hidden className="absolute -bottom-4 left-[13px] top-1/2 w-[2px] bg-[color-mix(in_oklab,var(--accent)_22%,transparent)]" /> : null}
              <b className="relative z-[1] grid size-7 shrink-0 place-items-center rounded-full bg-[linear-gradient(135deg,#7c1ad8_0%,#e82dae_100%)] text-[12.5px] text-white shadow-[0_4px_12px_-4px_color-mix(in_oklab,var(--accent)_60%,transparent)]">
                {i + 1}
              </b>
              <span className="text-[13.5px] leading-[1.5]">{t}</span>
            </li>
          ))}
        </ol>
        <PrimaryButton onClick={() => onOpenChange(false)}>Entendi</PrimaryButton>
      </DialogContent>
    </Dialog>
  );
}
