import { useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  BookOpen,
  Copy,
  ExternalLink,
  FileText,
  Filter,
  Home,
  Info,
  LogIn,
  LogOut,
  MapPin,
  Pencil,
  Power,
  Link2,
  RefreshCw,
  Users,
} from "lucide-react";
import { PropertyInfoDialog } from "./PropertyInfoDialog";
import { PropertyInstructionsDialog, type InstructionsKind } from "./PropertyInstructionsDialog";
import {
  airbnbUrlOf,
  copyText,
  fullAddressOf,
  hasActiveGuide,
  mapsLinkOf,
  openPublicGuide,
  type PropertyListItem,
} from "./property-actions";
import { CoverImage } from "@/components/ui/cover-image";
import { SearchActionRow } from "@/components/dashboard/SearchActionRow";
import {
  ACTION_BUTTON_TONE,
  ACTION_ICON,
  ACTION_SEGMENT,
  PANEL_SHELL,
} from "@/components/dashboard/panel-chrome";
import {
  FILTER_PANEL_CLASS,
  FILTER_PANEL_COLLISION,
  FILTER_PANEL_OFFSET,
  FilterCountBadge,
  FilterMenuRow,
  FilterMultiSelect,
  FilterRootHeader,
  FilterScreenHeader,
} from "@/components/dashboard/filter-panel";
import { AirbnbAccountFlow, type AirbnbFlowRequest } from "./AirbnbAccountFlow";
import { ConnectedAccountsBar } from "./ConnectedAccountsBar";
import { toast } from "sonner";
import {
  listAirbnbAccounts,
  listSyncDismissedProperties,
  refreshListingFromAirbnb,
  retryAirbnbChat,
  setPropertySyncDismissed,
} from "@/lib/airbnb-account.functions";
import { useImpersonation } from "@/hooks/useImpersonation";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ds/EmptyState";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ClampName } from "@/components/ui/clamp-name";
import { getPendingFullConnections } from "@/lib/channex-full-connect.functions";
import type { PropertyConnectionRow } from "@/lib/property-connection";
import { useRestorableState } from "@/lib/window-restore";
import { useCoverUrlsById } from "./useCoverUrlsById";
import { MiniSwitch } from "@/components/admin-pages/admin-mobile-ui";
import { bulkUpdateProperties } from "@/lib/properties.functions";

/** Linhas do menu de ações do imóvel (agrupadas, com divisória; 02/12/2026). */
const MENU_ITEM =
  "flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[13px] transition-colors hover:bg-secondary disabled:pointer-events-none disabled:opacity-40";
const MENU_ICON = "size-3.5 shrink-0 text-muted-foreground";
const MENU_SEP = "mx-2.5 my-1 h-px bg-border/70";

/**
 * ABA "IMÓVEIS" DA PÁGINA PROPRIETÁRIOS (mockups aprovados, 13/10/2026).
 *
 * Lista rápida de todos os imóveis da conta no modelo do card de Guias
 * Digitais (foto colada à esquerda, altura cheia), mas com 104px de altura:
 * título (1 linha, com reticências), cidade/UF e, por último,
 * só o nome do proprietário. A situação (ativo/inativo — definição de
 * `property-connection.ts`) é a chave de status no canto inferior direito
 * (02/12/2026: sem etiqueta "Ativo" sobre a foto e sem botão "⋯").
 *
 * A situação se filtra num botão de seleção múltipla ao lado da busca, que
 * mostra a palavra inteira da seleção atual (Todos / Ativos / Inativos).
 */
type Prop = PropertyListItem;
type Owner = Record<string, any>;
type FilterScreen = "root" | "account" | "listing" | "city" | "state" | "integration";

export function OwnerPropertiesList({
  properties,
  owners,
  connections,
}: {
  properties: Prop[];
  owners: Owner[];
  connections: PropertyConnectionRow[];
}) {
  const [q, setQ] = useState("");
  const [menuId, setMenuId] = useRestorableState<string | null>("OwnerPropertiesList:OwnerPropertiesList:menuId", null, { perInstance: true });
  const [infoId, setInfoId] = useRestorableState<string | null>("OwnerPropertiesList:OwnerPropertiesList:infoId", null, { perInstance: true });
  const [instr, setInstr] = useRestorableState<{ id: string; kind: InstructionsKind } | null>("OwnerPropertiesList:OwnerPropertiesList:instr", null, { perInstance: true });
  // Filtro (mesmo modelo de Guias): só o ícone; Conta, Anúncio, Cidade e Estado, cada um com seleção múltipla.
  const [accountFilters, setAccountFilters] = useState<string[]>([]);
  const [listingFilters, setListingFilters] = useState<string[]>([]);
  const [cityFilters, setCityFilters] = useState<string[]>([]);
  const [stateFilters, setStateFilters] = useState<string[]>([]);
  // Integração: "none" = só imóveis sem integração com o Airbnb (os que precisam ser sincronizados).
  const [integrationFilters, setIntegrationFilters] = useState<string[]>([]);
  const [filterScreen, setFilterScreen] = useState<FilterScreen>("root");
  // Fluxo do Airbnb aberto: guarda só o tipo e o id do imóvel; nome e contato do proprietário vêm da lista relida.
  const [flowKey, setFlowKey] = useRestorableState<{ type: "connect" } | { type: "syncProperty"; propertyId: string } | null>(
    "OwnerPropertiesList:OwnerPropertiesList:flow",
    null,
    { perInstance: true },
  );
  const { impersonation } = useImpersonation();
  const accountOwnerId = impersonation?.userId ?? null;
  const qc = useQueryClient();
  // Fotos pelo servidor (getPropertyCovers, 15 min): um pedido com os ids únicos e ordenados; os dois diálogos recebem do pai.
  const coverUrlsOf = useCoverUrlsById(useMemo(() => properties.map((p) => p.id), [properties]));
  const retryChatFn = useServerFn(retryAirbnbChat);
  async function retryChat(propertyId: string) {
    setMenuId(null);
    try {
      const r = await retryChatFn({ data: { accountOwnerId, propertyId } });
      if (r.ok) toast.success("Chat ativado.");
      else toast.error("O provedor ainda não ativou o chat. Tente de novo em instantes.");
      qc.invalidateQueries({ queryKey: ["stakeholders"] });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível ativar o chat.");
    }
  }
  const refreshListingFn = useServerFn(refreshListingFromAirbnb);
  const [refreshingId, setRefreshingId] = useState<string | null>(null);
  async function refreshListing(propertyId: string) {
    if (refreshingId) return;
    setRefreshingId(propertyId);
    try {
      await refreshListingFn({ data: { accountOwnerId, propertyId } });
      toast.success("Anúncio sincronizado com sucesso!");
      for (const key of [
        "stakeholders",
        "properties",
        "property",
        "airbnb-accounts",
        "dash-occupancy",
        "dashboard",
      ]) {
        void qc.invalidateQueries({ queryKey: [key] });
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível atualizar o anúncio.");
    } finally {
      setRefreshingId(null);
      setMenuId(null);
    }
  }
  // Ativar/Desativar Guia Digital (menu do imóvel, 02/12/2026): guia ativo = guia publicado.
  const bulkUpdate = useServerFn(bulkUpdateProperties);
  const [guideBusyId, setGuideBusyId] = useState<string | null>(null);
  async function setGuide(propertyId: string, next: boolean) {
    setMenuId(null);
    setGuideBusyId(propertyId);
    try {
      await bulkUpdate({ data: { ids: [propertyId], patch: { published: next }, mode: "overwrite" } });
      toast.success(next ? "Guia Digital ativado." : "Guia Digital desativado.");
      for (const key of ["stakeholders", "properties", "property", "my-properties"]) {
        void qc.invalidateQueries({ queryKey: [key] });
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível atualizar o Guia Digital.");
    } finally {
      setGuideBusyId(null);
    }
  }
  const accountsFn = useServerFn(listAirbnbAccounts);
  const accountsQ = useQuery({
    queryKey: ["airbnb-accounts", accountOwnerId ?? "self"],
    refetchOnWindowFocus: true,
    queryFn: () => accountsFn({ data: { accountOwnerId } }),
    staleTime: 60_000,
    retry: false,
  });
  const airbnbAccounts = useMemo(() => accountsQ.data ?? [], [accountsQ.data]);
  // Selo de status do Modo Full: anúncios aguardando "Já conectei todos".
  const pendingFullFn = useServerFn(getPendingFullConnections);
  const pendingFullQ = useQuery({
    queryKey: ["full-connect-pending"],
    queryFn: () => pendingFullFn(),
    staleTime: 60_000,
    retry: false,
  });
  const pendingFullIds = useMemo(
    () => new Set((pendingFullQ.data?.items ?? []).map((i: { propertyId: string }) => i.propertyId)),
    [pendingFullQ.data],
  );
  // Imóveis dispensados do aviso ("Não sincronizar"): marca no card + "Voltar a sincronizar".
  const dismissedFn = useServerFn(listSyncDismissedProperties);
  const dismissedQ = useQuery({
    queryKey: ["sync-dismissed", accountOwnerId ?? "self"],
    queryFn: () => dismissedFn({ data: { accountOwnerId } }),
    staleTime: 30_000,
    retry: false,
  });
  const dismissedIds = useMemo(() => new Set(dismissedQ.data?.ids ?? []), [dismissedQ.data]);
  const undismissFn = useServerFn(setPropertySyncDismissed);
  async function backToSync(propertyId: string) {
    setMenuId(null);
    try {
      await undismissFn({ data: { accountOwnerId, propertyId, dismissed: false } });
      toast.success("O imóvel voltou para a sincronização.");
      qc.invalidateQueries({ queryKey: ["sync-dismissed"] });
      qc.invalidateQueries({ queryKey: ["unsynced-properties"] });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível voltar a sincronizar.");
    }
  }

  const items = useMemo(() => {
    const active = new Set(
      connections.filter((c) => c.airbnb_listing_id).map((c) => c.property_id),
    );
    const ownerById = new Map(owners.map((o) => [o.id as string, o]));
    const listingById = new Map(
      connections
        .filter((c) => c.airbnb_listing_id)
        .map((c) => [c.property_id, c.airbnb_listing_id]),
    );
    const channelById = new Map(
      connections
        .filter((c) => c.channex_channel_id)
        .map((c) => [c.property_id, c.channex_channel_id as string]),
    );
    const pendingById = new Map(
      connections
        .filter((c) => c.airbnb_listing_id && c.pending)
        .map((c) => [c.property_id, c.pending]),
    );
    return properties
      .map((p) => ({
        ...p,
        pending: pendingById.get(p.id) ?? null,
        airbnbListingId: listingById.get(p.id) ?? null,
        channelId: channelById.get(p.id) ?? null,
        active: active.has(p.id),
        owner: p.owner_contact_id ? (ownerById.get(p.owner_contact_id) ?? null) : null,
      }))
      .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
  }, [properties, owners, connections]);
  const ownerNameOf = (i: { owner: { trade_name?: unknown; name?: unknown } | null }) =>
    i.owner ? String(i.owner.trade_name || i.owner.name || "") : "";

  const infoItem = items.find((i) => i.id === infoId);

  const flow: AirbnbFlowRequest = useMemo(() => {
    if (!flowKey) return null;
    if (flowKey.type === "connect") return { type: "connect" };
    const p = items.find((x) => x.id === flowKey.propertyId);
    if (!p) return null;
    const ownerName = p.owner ? String(p.owner.trade_name || p.owner.name || "") : "";
    return {
      type: "syncProperty",
      property: {
        id: p.id,
        name: p.name,
        ownerName: ownerName || null,
        ownerPhone: p.owner?.phone,
        ownerPhoneCountry: p.owner?.phone_country,
      },
    };
  }, [flowKey, items]);
  const filtered = useMemo(() => {
    const term = q.trim().toLowerCase();
    const list = items.filter((i) => {
      if (accountFilters.length > 0 && !accountFilters.includes(i.channelId ?? "")) return false;
      if (listingFilters.length > 0 && !listingFilters.includes(i.id)) return false;
      if (cityFilters.length > 0 && !cityFilters.includes(i.city ?? "")) return false;
      if (stateFilters.length > 0 && !stateFilters.includes(i.state ?? "")) return false;
      if (integrationFilters.includes("none") && i.active) return false;
      if (!term) return true;
      const ownerName = i.owner ? String(i.owner.trade_name || i.owner.name || "") : "";
      return [i.name, ownerName, i.city, i.state]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(term));
    });
    const cmp = (x: string, y: string) => x.localeCompare(y, "pt-BR");
    // Padrão: Inativo → Ativo sem Guia → Ativo com Guia; depois nome, cidade e proprietário.
    const rank = (i: (typeof items)[number]) => (!i.active ? 0 : hasActiveGuide(i) ? 2 : 1);
    return [...list].sort(
      (a, b) =>
        rank(a) - rank(b) ||
        cmp(a.name, b.name) ||
        cmp(a.city ?? "", b.city ?? "") ||
        cmp(ownerNameOf(a), ownerNameOf(b)),
    );
  }, [items, q, accountFilters, listingFilters, cityFilters, stateFilters, integrationFilters]);

  const panelFiltersActive =
    accountFilters.length +
      listingFilters.length +
      cityFilters.length +
      stateFilters.length +
      integrationFilters.length >
    0;
  function clearFilters() {
    setAccountFilters([]);
    setListingFilters([]);
    setCityFilters([]);
    setStateFilters([]);
    setIntegrationFilters([]);
  }
  const multiLabel = (arr: string[], all: string, many: string) =>
    arr.length === 0 ? all : arr.length === 1 ? arr[0] : `${arr.length} ${many}`;
  const accountTitle = (id: string) =>
    airbnbAccounts.find((a) => a.channelId === id)?.title ?? "Conta do Airbnb";
  const accountOptions = useMemo(
    () =>
      airbnbAccounts.map((a) => ({
        value: a.channelId,
        label: a.title,
        sublabel: `${items.filter((i) => i.channelId === a.channelId).length} imóveis`,
      })),
    [airbnbAccounts, items],
  );
  const listingOptions = useMemo(
    () =>
      items.map((i) => ({
        value: i.id,
        label: i.name,
        sublabel: [i.city, i.state].filter(Boolean).join("/") || null,
      })),
    [items],
  );
  const uniq = (vals: Array<string | null | undefined>) =>
    Array.from(new Set(vals.filter(Boolean) as string[]))
      .sort((a, b) => a.localeCompare(b, "pt-BR"))
      .map((v) => ({ value: v, label: v }));
  const cityOptions = useMemo(() => uniq(items.map((i) => i.city)), [items]);
  const stateOptions = useMemo(() => uniq(items.map((i) => i.state)), [items]);
  const integrationOptions = useMemo(
    () => [
      {
        value: "none",
        label: "Sem integração",
        sublabel: `${items.filter((i) => !i.active).length} imóveis`,
      },
    ],
    [items],
  );

  const filterButton = (
    <Popover onOpenChange={(o) => !o && setFilterScreen("root")}>
      <PopoverTrigger asChild>
        <button
          type="button"
          className={`${ACTION_SEGMENT} ${ACTION_BUTTON_TONE}`}
          aria-label="Filtros"
          title="Filtros"
        >
          <Filter className={ACTION_ICON} />
          {panelFiltersActive && (
            <span className="absolute top-1.5 right-1.5 size-1.5 rounded-full bg-accent" />
          )}
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        sideOffset={FILTER_PANEL_OFFSET}
        collisionPadding={FILTER_PANEL_COLLISION}
        className={FILTER_PANEL_CLASS}
        onOpenAutoFocus={(e) => e.preventDefault()}
      >
        {filterScreen === "root" ? (
          <>
            <FilterRootHeader canClear={panelFiltersActive} onClear={clearFilters} />
            <FilterMenuRow
              icon={Users}
              label="Conta"
              value={
                accountFilters.length === 1
                  ? accountTitle(accountFilters[0])
                  : multiLabel(accountFilters, "Todas", "selecionadas")
              }
              active={accountFilters.length > 0}
              onClick={() => setFilterScreen("account")}
            />
            <FilterMenuRow
              icon={Home}
              label="Anúncio"
              value={
                listingFilters.length === 1
                  ? (items.find((i) => i.id === listingFilters[0])?.name ?? "1 selecionado")
                  : multiLabel(listingFilters, "Todos", "selecionados")
              }
              active={listingFilters.length > 0}
              onClick={() => setFilterScreen("listing")}
            />
            <FilterMenuRow
              icon={MapPin}
              label="Cidade"
              value={multiLabel(cityFilters, "Todas", "selecionadas")}
              active={cityFilters.length > 0}
              onClick={() => setFilterScreen("city")}
            />
            <FilterMenuRow
              icon={MapPin}
              label="Estado"
              value={multiLabel(stateFilters, "Todos", "selecionados")}
              active={stateFilters.length > 0}
              onClick={() => setFilterScreen("state")}
            />
            <FilterMenuRow
              icon={Link2}
              label="Integração"
              value={integrationFilters.length > 0 ? "Sem integração" : "Todos"}
              active={integrationFilters.length > 0}
              onClick={() => setFilterScreen("integration")}
              last
            />
          </>
        ) : null}
        {filterScreen === "account" ? (
          <>
            <FilterScreenHeader
              icon={Users}
              title="Conta"
              onBack={() => setFilterScreen("root")}
            />
            <FilterMultiSelect
              options={accountOptions}
              selected={accountFilters}
              onChange={setAccountFilters}
              searchPlaceholder="Buscar conta..."
            />
          </>
        ) : null}
        {filterScreen === "listing" ? (
          <>
            <FilterScreenHeader
              icon={Home}
              title="Anúncio"
              onBack={() => setFilterScreen("root")}
            />
            <FilterMultiSelect
              options={listingOptions}
              selected={listingFilters}
              onChange={setListingFilters}
              searchPlaceholder="Buscar anúncio..."
            />
          </>
        ) : null}
        {filterScreen === "city" ? (
          <>
            <FilterScreenHeader
              icon={MapPin}
              title="Cidade"
              onBack={() => setFilterScreen("root")}
            />
            <FilterMultiSelect
              options={cityOptions}
              selected={cityFilters}
              onChange={setCityFilters}
              searchPlaceholder="Buscar cidade..."
            />
          </>
        ) : null}
        {filterScreen === "state" ? (
          <>
            <FilterScreenHeader
              icon={MapPin}
              title="Estado"
              onBack={() => setFilterScreen("root")}
            />
            <FilterMultiSelect
              options={stateOptions}
              selected={stateFilters}
              onChange={setStateFilters}
              searchPlaceholder="Buscar estado..."
            />
          </>
        ) : null}
        {filterScreen === "integration" ? (
          <>
            <FilterScreenHeader
              icon={Link2}
              title="Integração"
              onBack={() => setFilterScreen("root")}
            />
            <FilterMultiSelect
              options={integrationOptions}
              selected={integrationFilters}
              onChange={setIntegrationFilters}
              searchPlaceholder="Buscar..."
            />
          </>
        ) : null}
      </PopoverContent>
    </Popover>
  );

  return (
    <div className="ds-stack">
      <SearchActionRow
        value={q}
        onChange={setQ}
        placeholder="Buscar imóvel, proprietário, cidade…"
        actions={
          <>
            <ConnectedAccountsBar />
            {filterButton}
          </>
        }
      />

      {items.length === 0 ? (
        <EmptyState
          icon={Home}
          title="Nenhum imóvel ainda"
          description="Conecte uma conta do Airbnb para importar seus anúncios."
          action={
            <Button onClick={() => setFlowKey({ type: "connect" })}>
              <Link2 /> Conectar conta
            </Button>
          }
        />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={Home}
          title="Nenhum imóvel encontrado"
          description={q ? `Nenhum resultado para "${q}".` : "Nenhum imóvel com esses filtros."}
        />
      ) : (
        <div className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-3">
          {filtered.map((p) => {
            const place = [p.city, p.state].filter(Boolean).join("/");
            const ownerName = p.owner ? String(p.owner.trade_name || p.owner.name || "") : "";
            return (
              <div
                key={p.id}
                onClick={(e) => {
                  // Igual aos Guias Digitais: toque em qualquer ponto do card abre o menu de ações.
                  const el = e.target as HTMLElement | null;
                  const interactive = el?.closest(
                    "button, a, input, select, textarea, label, [role='button'], [data-radix-popper-content-wrapper]",
                  );
                  if (interactive && interactive !== e.currentTarget) return;
                  setMenuId(p.id);
                }}
                onKeyDown={(e) => {
                  // Teclado (Fase 31): Enter/Espaço no próprio card abre o menu; teclas em controles internos ficam com eles.
                  if (e.target !== e.currentTarget) return;
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    setMenuId(p.id);
                  }
                }}
                role="button"
                tabIndex={0}
                aria-label={`Ações do imóvel ${p.name}`}
                className={`${PANEL_SHELL} flex h-[96px] min-w-0 cursor-pointer overflow-hidden transition-all`}
              >
                <span className="relative w-24 shrink-0 overflow-hidden bg-foreground/[0.05] text-muted-foreground">
                  <CoverImage urls={coverUrlsOf(p.id)} />
                  {!p.active && dismissedIds.has(p.id) ? (
                    <span className="absolute inset-x-2 bottom-2 inline-flex h-5 items-center justify-center whitespace-nowrap rounded-full bg-background/80 px-1 text-[10px] font-bold text-muted-foreground backdrop-blur-sm">
                      Não sincronizar
                    </span>
                  ) : null}
                </span>
                <span className="flex min-w-0 flex-1 flex-col justify-between gap-1.5 py-2.5 pl-3.5 pr-2.5">
                  <span className="grid min-w-0 gap-1.5">
                    {/* Título + ícone do dossiê (pedido explícito, 21/10/2026): o título termina
                        ANTES do ícone, que fica alinhado à direita, na mesma coluna da chave de status
                        da linha de baixo. */}
                    <span className="flex min-w-0 items-start gap-1">
                      <ClampName
                        text={p.name}
                        className="min-w-0 flex-1 font-display text-[13.5px] font-bold leading-tight"
                      />
                      <Link
                        to="/admin/playbook/$id"
                        params={{ id: p.id }}
                        title="Dossiê do imóvel"
                        aria-label={`Dossiê do imóvel ${p.name}`}
                        className="-mt-1 inline-flex size-7 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
                      >
                        <FileText className="size-4" />
                      </Link>
                    </span>
                    {place || p.airbnbListingId ? (
                      <span className="flex min-w-0 items-center gap-1.5 text-[11.5px] text-muted-foreground">
                        {place ? (
                          <>
                            <MapPin className="size-3 shrink-0 text-muted-foreground" />
                            <span className="min-w-0 truncate text-foreground font-medium">{place}</span>
                          </>
                        ) : null}
                        {p.airbnbListingId && pendingFullIds.has(p.id) ? (
                          <span className="ml-auto shrink-0 whitespace-nowrap text-[10.5px] font-extrabold ds-atencao">
                            Pendente de ativação
                          </span>
                        ) : null}
                      </span>
                    ) : null}
                  </span>
                  <span className="flex min-w-0 items-center justify-between gap-2">
                    {ownerName ? (
                      <span className="flex min-w-0 items-center gap-1.5 text-xs">
                        <span className="min-w-0 truncate font-semibold text-muted-foreground">
                          {ownerName}
                        </span>
                      </span>
                    ) : (
                      <span className="flex min-w-0 items-center gap-1.5 text-xs">
                        <span className="min-w-0 truncate font-semibold ds-atencao">
                          sem proprietário
                        </span>
                      </span>
                    )}
                    {/* CHAVE DE STATUS (mockup Imóveis, 02/12/2026): no lugar do antigo "⋯" e da etiqueta
                        "Ativo" sobre a foto. Ligada (verde) = imóvel ativo, conectado ao Airbnb; desligada
                        (cinza ofuscado) = sem conexão. Ligar um imóvel inativo abre a sincronização. O
                        menu de ações abre tocando no card. */}
                    <Popover
                      open={menuId === p.id}
                      onOpenChange={(o) => setMenuId(o ? p.id : null)}
                    >
                      <PopoverTrigger asChild>
                        <span className="inline-flex size-7 shrink-0 items-center justify-center">
                          <MiniSwitch
                            on={p.active && !p.pending}
                            label={p.active ? "Imóvel ativo" : "Imóvel inativo — ligar para sincronizar com o Airbnb"}
                            onChange={(next) => {
                              if (next && !p.active) {
                                if (airbnbAccounts.length === 0) {
                                  setFlowKey({ type: "connect" });
                                  return;
                                }
                                setFlowKey({ type: "syncProperty", propertyId: p.id });
                                return;
                              }
                              if (p.pending === "chat") {
                                void retryChat(p.id);
                                return;
                              }
                              toast.info("O imóvel fica ativo enquanto o anúncio estiver conectado ao Airbnb.");
                            }}
                          />
                        </span>
                      </PopoverTrigger>
                      <PopoverContent align="end" className="w-60 p-1.5">
                        {/* Grupo 1 — o imóvel em si. */}
                        <button type="button" onClick={() => { setMenuId(null); setInfoId(p.id); }} className={MENU_ITEM}>
                          <Info className={MENU_ICON} /> Ver Informações
                        </button>
                        <Link to="/admin/properties/$id" params={{ id: p.id }} className={MENU_ITEM}>
                          <Pencil className={MENU_ICON} /> Editar Imóvel
                        </Link>
                        {p.active ? (
                          <button
                            type="button"
                            disabled={refreshingId !== null}
                            onClick={() => void refreshListing(p.id)}
                            className={MENU_ITEM}
                          >
                            <RefreshCw className={`${MENU_ICON} ${refreshingId === p.id ? "animate-spin" : ""}`} />
                            {refreshingId === p.id ? "Atualizando…" : "Atualizar Anúncio"}
                          </button>
                        ) : null}
                        {p.pending === "chat" ? (
                          <button type="button" onClick={() => void retryChat(p.id)} className={MENU_ITEM}>
                            <RefreshCw className={MENU_ICON} /> Tentar Ativar o Chat de Novo
                          </button>
                        ) : null}
                        {!p.active && dismissedIds.has(p.id) ? (
                          <button type="button" onClick={() => void backToSync(p.id)} className={MENU_ITEM}>
                            <RefreshCw className={MENU_ICON} /> Voltar a Sincronizar
                          </button>
                        ) : null}
                        {!p.active ? (
                          <button
                            type="button"
                            disabled={airbnbAccounts.length === 0}
                            onClick={() => {
                              setMenuId(null);
                              setFlowKey({ type: "syncProperty", propertyId: p.id });
                            }}
                            className={MENU_ITEM}
                          >
                            <RefreshCw className={MENU_ICON} /> Sincronizar com o Airbnb
                          </button>
                        ) : null}
                        <div className={MENU_SEP} />
                        {/* Grupo 2 — instruções. */}
                        <button type="button" onClick={() => { setMenuId(null); setInstr({ id: p.id, kind: "checkin" }); }} className={MENU_ITEM}>
                          <LogIn className={MENU_ICON} /> Instruções de Check-In
                        </button>
                        <button type="button" onClick={() => { setMenuId(null); setInstr({ id: p.id, kind: "checkout" }); }} className={MENU_ITEM}>
                          <LogOut className={MENU_ICON} /> Instruções de Checkout
                        </button>
                        <div className={MENU_SEP} />
                        {/* Grupo 3 — localização e anúncio. */}
                        <button
                          type="button"
                          disabled={!fullAddressOf(p)}
                          onClick={() => { setMenuId(null); copyText(fullAddressOf(p), "Endereço copiado"); }}
                          className={MENU_ITEM}
                        >
                          <Copy className={MENU_ICON} /> Copiar Endereço
                        </button>
                        <button
                          type="button"
                          disabled={!mapsLinkOf(p)}
                          onClick={() => { setMenuId(null); copyText(mapsLinkOf(p) ?? "", "Link do Maps copiado"); }}
                          className={MENU_ITEM}
                        >
                          <Link2 className={MENU_ICON} /> Copiar Link do Maps
                        </button>
                        {airbnbUrlOf(p) ? (
                          <a href={airbnbUrlOf(p) ?? undefined} target="_blank" rel="noopener noreferrer" onClick={() => setMenuId(null)} className={MENU_ITEM}>
                            <ExternalLink className={MENU_ICON} /> Abrir no Airbnb
                          </a>
                        ) : (
                          <button type="button" disabled className={MENU_ITEM}>
                            <ExternalLink className={MENU_ICON} /> Abrir no Airbnb
                          </button>
                        )}
                        <div className={MENU_SEP} />
                        {/* Grupo 4 — o Guia Digital, SEMPRE por último (regra de 02/12/2026). Todo imóvel
                            sincronizado já nasce com o guia: não existe "Criar". */}
                        {hasActiveGuide(p) ? (
                          <>
                            <button type="button" onClick={() => { setMenuId(null); openPublicGuide(p.slug); }} className={MENU_ITEM}>
                              <BookOpen className={MENU_ICON} /> Ver Guia Digital
                            </button>
                            <button type="button" disabled={guideBusyId === p.id} onClick={() => void setGuide(p.id, false)} className={MENU_ITEM}>
                              <Power className={MENU_ICON} /> Desativar Guia Digital
                            </button>
                          </>
                        ) : (
                          <button type="button" disabled={guideBusyId === p.id || !p.slug} onClick={() => void setGuide(p.id, true)} className={MENU_ITEM}>
                            <Power className={MENU_ICON} /> Ativar Guia Digital
                          </button>
                        )}
                      </PopoverContent>
                    </Popover>
                  </span>
                </span>
              </div>
            );
          })}
        </div>
      )}
      <AirbnbAccountFlow request={flow} onClose={() => setFlowKey(null)} />
      <PropertyInstructionsDialog
        property={items.find((i) => i.id === instr?.id) ?? null}
        coverUrls={coverUrlsOf(instr?.id)}
        kind={instr?.kind ?? "checkin"}
        ownerName={(() => {
          const it = items.find((i) => i.id === instr?.id);
          return it ? ownerNameOf(it) : null;
        })()}
        onOpenChange={(o) => !o && setInstr(null)}
      />
      <PropertyInfoDialog
        property={infoItem ?? null}
        coverUrls={coverUrlsOf(infoItem?.id)}
        ownerName={
          infoItem?.owner ? String(infoItem.owner.trade_name || infoItem.owner.name || "") : ""
        }
        onActivateGuide={(id) => {
          setInfoId(null);
          void setGuide(id, true);
        }}
        onOpenChange={(o) => !o && setInfoId(null)}
      />
    </div>
  );
}
