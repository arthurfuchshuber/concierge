import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Check, KeyRound, Loader2, Plus, Search } from "lucide-react";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Checkbox } from "@/components/ui/checkbox";
import { CopyValue } from "@/components/ds/CopyValue";
import {
  IntegrationShell,
  MergedField,
  PrimaryAction,
  SoftToggles,
  StatusTag,
} from "@/components/admin-pages/integration-window";
import { createApiKey, listApiKeys, revokeApiKey, type ApiKeyListItem } from "@/lib/api-keys.functions";
import { API_SCOPES, API_SCOPE_LABELS, financeScopeProblem, isWriteScope, type ApiScope } from "@/lib/public-api/scopes";
import { useRestorableState } from "@/lib/window-restore";
import { cn } from "@/lib/utils";

export const API_KEYS_QUERY_KEY = ["api-keys"] as const;
export type ApiKeysView = "list" | "new";

type Tab = "chaves" | "uso";
const VALIDITY = [
  { days: null, label: "Sem validade" },
  { days: 30, label: "30 dias" },
  { days: 90, label: "90 dias" },
  { days: 365, label: "1 ano" },
] as const;

const fmt = (iso: string | null) =>
  iso
    ? new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" })
    : null;

function keyState(k: ApiKeyListItem): { label: string; tone: "ok" | "bad" | "neutral" } {
  if (k.revokedAt) return { label: "Revogada", tone: "neutral" };
  if (k.expiresAt && Date.parse(k.expiresAt) <= Date.now()) return { label: "Vencida", tone: "bad" };
  return { label: "Ativa", tone: "ok" };
}

const ENDPOINTS: Array<{ method: "GET" | "POST" | "PATCH" | "DELETE"; path: string; scope: ApiScope; what: string; params: string }> = [
  { method: "GET", path: "/properties", scope: "properties:read", what: "Imóveis", params: "property_id" },
  { method: "GET", path: "/properties/{id}/fields", scope: "properties:read", what: "Campos do Dossiê do imóvel, sem dados de acesso", params: "nenhum" },
  { method: "PATCH", path: "/properties/{id}/fields", scope: "properties:write", what: "Altera um campo do Dossiê", params: "field, value ou parts" },
  { method: "GET", path: "/calendar", scope: "calendar:read", what: "Períodos ocupados e bloqueados", params: "start, end, property_id" },
  { method: "GET", path: "/blocks", scope: "calendar:read", what: "Bloqueios do calendário, com o id de cada um", params: "start, end, property_id" },
  { method: "POST", path: "/blocks", scope: "calendar:write", what: "Bloqueia datas de um imóvel", params: "property_id, start, end, note" },
  { method: "PATCH", path: "/blocks/{id}", scope: "calendar:write", what: "Altera o período ou o motivo do bloqueio", params: "start, end, note" },
  { method: "DELETE", path: "/blocks/{id}", scope: "calendar:write", what: "Libera as datas do bloqueio", params: "nenhum" },
  { method: "GET", path: "/reservations", scope: "reservations:read", what: "Reservas", params: "status, from, to, limit, offset, property_id" },
  { method: "POST", path: "/reservations/{id}/checkin", scope: "reservations:write", what: "Confirma o check-in do hóspede", params: "nenhum" },
  { method: "POST", path: "/reservations/{id}/checkout", scope: "reservations:write", what: "Confirma o check-out do hóspede", params: "nenhum" },
  { method: "GET", path: "/cleanings", scope: "cleanings:read", what: "Limpezas", params: "from, to, status, property_id" },
  { method: "GET", path: "/providers", scope: "cleanings:read", what: "Prestadores da conta", params: "nenhum" },
  { method: "POST", path: "/cleanings/complete", scope: "cleanings:write", what: "Conclui a limpeza ou marca que não será realizada", params: "reservation_id ou cleaning_id, cleaning_type, performed" },
  { method: "POST", path: "/cleanings/assign", scope: "cleanings:write", what: "Define ou retira o prestador da limpeza", params: "reservation_id ou cleaning_id, provider_id" },
  { method: "GET", path: "/tasks", scope: "tasks:read", what: "Pendências", params: "status, limit, offset, property_id" },
  { method: "POST", path: "/tasks", scope: "tasks:write", what: "Cria uma pendência", params: "property_id, title, description, category, priority, due_date" },
  { method: "PATCH", path: "/tasks/{id}", scope: "tasks:write", what: "Conclui, reabre ou cancela a pendência", params: "status, resolution_note, amount_spent" },
  { method: "GET", path: "/banks", scope: "banks:read", what: "Bancos conectados, contas e saldos", params: "nenhum" },
  { method: "GET", path: "/banks/transactions", scope: "banks:read", what: "Extrato das contas conectadas", params: "from, to, account_id, limit, offset" },
];

const READ_SCOPES = API_SCOPES.filter((s) => !isWriteScope(s));
const WRITE_SCOPES = API_SCOPES.filter(isWriteScope);

/**
 * Janela "API do ConciergeIA" (17/12/2026): o titular gera chaves para outros sistemas lerem e, quando marcado,
 * alterarem os dados da PRÓPRIA conta (permissões e imóveis por chave). A chave inteira aparece uma única vez, nesta
 * janela, e nunca é guardada no navegador.
 */
export function ApiKeysPanel({
  view,
  setView,
  readOnly = false,
}: {
  view: ApiKeysView;
  setView: (v: ApiKeysView) => void;
  readOnly?: boolean;
}) {
  const listFn = useServerFn(listApiKeys);
  const createFn = useServerFn(createApiKey);
  const revokeFn = useServerFn(revokeApiKey);
  const qc = useQueryClient();

  const [tab, setTab] = useRestorableState<Tab>("ApiKeysPanel:tab", "chaves", { perInstance: true });
  const [name, setName] = useRestorableState("ApiKeysPanel:name", "", { perInstance: true });
  const [scopes, setScopes] = useRestorableState<ApiScope[]>("ApiKeysPanel:scopes", [], { perInstance: true });
  const [allProperties, setAllProperties] = useRestorableState("ApiKeysPanel:allProperties", true, { perInstance: true });
  const [propertyIds, setPropertyIds] = useRestorableState<string[]>("ApiKeysPanel:propertyIds", [], { perInstance: true });
  const [validity, setValidity] = useRestorableState<number | null>("ApiKeysPanel:validity", null, { perInstance: true });
  const [search, setSearch] = useState("");
  // A chave recém-criada vive só na memória desta janela (nunca em sessionStorage).
  const [createdKey, setCreatedKey] = useState<string | null>(null);
  const [toRevoke, setToRevoke] = useRestorableState<string | null>("ApiKeysPanel:toRevoke", null, { perInstance: true });

  const list = useQuery({
    queryKey: API_KEYS_QUERY_KEY,
    queryFn: () => listFn(),
    enabled: !readOnly,
    retry: false,
  });
  const keys = list.data?.keys ?? [];
  const properties = list.data?.properties ?? [];
  const shownProperties = useMemo(() => {
    const term = search.trim().toLowerCase();
    return term ? properties.filter((p) => p.name.toLowerCase().includes(term)) : properties;
  }, [properties, search]);
  const revokeTarget = keys.find((k) => k.id === toRevoke) ?? null;

  const resetForm = () => {
    setName("");
    setScopes([]);
    setAllProperties(true);
    setPropertyIds([]);
    setValidity(null);
    setSearch("");
  };

  const create = useMutation({
    mutationFn: () =>
      createFn({
        data: { name: name.trim(), scopes, propertyIds: allProperties ? null : propertyIds, expiresInDays: validity },
      }),
    onSuccess: (r) => {
      setCreatedKey(r.key);
      resetForm();
      setView("list");
      void qc.invalidateQueries({ queryKey: API_KEYS_QUERY_KEY });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const revoke = useMutation({
    mutationFn: (id: string) => revokeFn({ data: { id } }),
    onSuccess: () => {
      toast.success("Chave revogada. Ela já não lê mais nada.");
      setToRevoke(null);
      void qc.invalidateQueries({ queryKey: API_KEYS_QUERY_KEY });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const financeProblem = financeScopeProblem(scopes);
  const financeAlone = financeProblem !== null;
  const canCreate =
    name.trim().length >= 2 && scopes.length > 0 && !financeAlone && (allProperties || propertyIds.length > 0) && !create.isPending;

  const toggleScope = (s: ApiScope) => setScopes((prev) => (prev.includes(s) ? prev.filter((x) => x !== s) : [...prev, s]));
  const toggleProperty = (id: string) => setPropertyIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));

  const baseUrl = `${typeof window !== "undefined" ? window.location.origin : ""}/api/public/v1`;

  if (readOnly) {
    return (
      <IntegrationShell inWindow title="API do ConciergeIA" subtitle="Acesso para outros sistemas" bodyDeps={[readOnly]}>
        <p className="rounded-[10px] border border-border bg-[var(--card-surface)] px-3 py-2.5 text-[12px] leading-[1.45] text-foreground/85">
          Somente o titular da conta cria e revoga chaves de API.
        </p>
      </IntegrationShell>
    );
  }

  // ── Chave recém-criada: aparece uma única vez. ──
  if (createdKey) {
    return (
      <IntegrationShell
        inWindow
        title="Chave Criada"
        subtitle="Copie agora: ela não será mostrada de novo"
        bodyDeps={[createdKey]}
        footer={
          <PrimaryAction icon={<Check />} onClick={() => setCreatedKey(null)}>
            Já Copiei
          </PrimaryAction>
        }
      >
        <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-2.5">
          <div className="grid min-w-0 gap-1.5">
            <span className="text-[12px] text-muted-foreground">Chave de API (toque para copiar)</span>
            <div className="min-w-0 rounded-[10px] border border-border bg-[color-mix(in_oklab,var(--card),var(--background)_55%)] px-3 py-2.5">
              <CopyValue value={createdKey} label="Chave copiada." className="block break-all font-mono text-[11.5px] leading-[1.5]">
                {createdKey}
              </CopyValue>
            </div>
          </div>
          <p className="rounded-[10px] border border-warning/40 bg-warning/10 px-3 py-2.5 text-[12px] leading-[1.45] text-foreground/90">
            Guarde a chave em local seguro e envie só a quem vai usá-la. Se ela se perder ou vazar, revogue e crie outra.
          </p>
        </div>
      </IntegrationShell>
    );
  }

  // ── Nova chave. ──
  if (view === "new") {
    return (
      <IntegrationShell
        inWindow
        title="Nova Chave de API"
        subtitle="Escolha o que esta chave pode ler e alterar"
        bodyDeps={[shownProperties.length, allProperties, scopes.length]}
        footer={
          <PrimaryAction icon={create.isPending ? <Loader2 className="animate-spin" /> : <KeyRound />} onClick={() => create.mutate()} disabled={!canCreate}>
            Gerar Chave
          </PrimaryAction>
        }
      >
        <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3">
          <MergedField label="Nome da chave">
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={60}
              autoComplete="off"
              placeholder="Ex.: Contabilidade"
              className="w-full min-w-0 bg-transparent text-[12.5px] outline-none placeholder:text-muted-foreground"
            />
          </MergedField>

          <fieldset className="grid min-w-0 gap-1.5">
            <legend className="mb-1.5 text-[12px] text-muted-foreground">O que a chave pode ler</legend>
            <div className="overflow-hidden rounded-[12px] border border-border bg-[var(--card-surface)]">
              {READ_SCOPES.map((s, i) => (
                <label key={s} className={cn("flex min-w-0 cursor-pointer items-center gap-2.5 px-3 py-2.5", i > 0 && "border-t border-border/60")}>
                  <Checkbox checked={scopes.includes(s)} onCheckedChange={() => toggleScope(s)} />
                  <span className="min-w-0">
                    <span className="block text-[12.5px] font-semibold leading-[17px] text-foreground">{API_SCOPE_LABELS[s].title}</span>
                    <span className="block text-[11px] leading-[15px] text-muted-foreground">{API_SCOPE_LABELS[s].hint}</span>
                  </span>
                </label>
              ))}
            </div>
            {financeProblem && !financeProblem.startsWith("Alterar") && <p className="text-[11.5px] leading-[1.4] text-destructive">{financeProblem}</p>}
          </fieldset>
          <fieldset className="grid min-w-0 gap-1.5">
            <legend className="mb-1.5 text-[12px] text-muted-foreground">O que a chave pode alterar</legend>
            <div className="overflow-hidden rounded-[12px] border border-border bg-[var(--card-surface)]">
              {WRITE_SCOPES.map((s, i) => (
                <label key={s} className={cn("flex min-w-0 cursor-pointer items-center gap-2.5 px-3 py-2.5", i > 0 && "border-t border-border/60")}>
                  <Checkbox checked={scopes.includes(s)} onCheckedChange={() => toggleScope(s)} />
                  <span className="min-w-0">
                    <span className="block text-[12.5px] font-semibold leading-[17px] text-foreground">{API_SCOPE_LABELS[s].title}</span>
                    <span className="block text-[11px] leading-[15px] text-muted-foreground">{API_SCOPE_LABELS[s].hint}</span>
                  </span>
                </label>
              ))}
            </div>
            {financeProblem?.startsWith("Alterar") && <p className="text-[11.5px] leading-[1.4] text-destructive">{financeProblem}</p>}
            <p className="text-[11.5px] leading-[1.4] text-muted-foreground">Marque só para sistemas de confiança: a chave age na sua conta, nos imóveis marcados.</p>
          </fieldset>

          <fieldset className="grid min-w-0 gap-1.5">
            <legend className="mb-1.5 text-[12px] text-muted-foreground">Imóveis</legend>
            <label className="flex min-w-0 cursor-pointer items-center gap-2.5 rounded-[12px] border border-border bg-[var(--card-surface)] px-3 py-2.5">
              <Checkbox checked={allProperties} onCheckedChange={(v) => setAllProperties(v === true)} />
              <span className="min-w-0 text-[12.5px] font-semibold text-foreground">Todos os imóveis da conta</span>
            </label>
            {!allProperties && (
              <div className="overflow-hidden rounded-[12px] border border-border bg-[var(--card-surface)]">
                <label className="flex min-w-0 items-center gap-2 border-b border-border/60 px-3 py-2">
                  <Search className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
                  <input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    aria-label="Buscar imóvel"
                    placeholder="Buscar imóvel…"
                    className="w-full min-w-0 bg-transparent text-[12px] outline-none placeholder:text-muted-foreground"
                  />
                </label>
                <div className="max-h-[205px] overflow-y-auto overscroll-contain">
                  {shownProperties.length === 0 ? (
                    <p className="px-3 py-2.5 text-[12px] text-muted-foreground">Nenhum imóvel encontrado.</p>
                  ) : (
                    shownProperties.map((p, i) => (
                      <label key={p.id} className={cn("flex h-[41px] min-w-0 cursor-pointer items-center gap-2.5 px-3", i > 0 && "border-t border-border/60")}>
                        <Checkbox checked={propertyIds.includes(p.id)} onCheckedChange={() => toggleProperty(p.id)} />
                        <span className="min-w-0 truncate text-[12.5px] text-foreground">{p.name}</span>
                      </label>
                    ))
                  )}
                </div>
              </div>
            )}
          </fieldset>

          <fieldset className="grid min-w-0 gap-1.5">
            <legend className="mb-1.5 text-[12px] text-muted-foreground">Validade</legend>
            <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
              {VALIDITY.map((v) => (
                <button
                  key={v.label}
                  type="button"
                  aria-pressed={validity === v.days}
                  onClick={() => setValidity(v.days)}
                  className={cn(
                    "h-8 min-w-0 truncate rounded-[8px] border px-2 text-[12px] font-semibold transition-colors",
                    validity === v.days ? "border-primary bg-primary/[0.08] text-foreground" : "border-border bg-[var(--card-surface)] text-muted-foreground hover:text-foreground",
                  )}
                >
                  {v.label}
                </button>
              ))}
            </div>
          </fieldset>
        </div>
      </IntegrationShell>
    );
  }

  // ── Lista de chaves e instruções de uso. ──
  const active = keys.filter((k) => keyState(k).tone === "ok").length;
  return (
    <>
      <IntegrationShell
        inWindow
        title="API do ConciergeIA"
        subtitle={active > 0 ? `${active} ${active === 1 ? "chave ativa" : "chaves ativas"}` : "Acesso para outros sistemas"}
        bodyDeps={[tab, keys.length, list.isLoading]}
        toggles={
          <SoftToggles
            items={[
              { key: "chaves", label: `Chaves (${keys.length})` },
              { key: "uso", label: "Como Usar" },
            ]}
            value={tab}
            onChange={setTab}
          />
        }
        footer={
          <PrimaryAction icon={<Plus />} onClick={() => setView("new")}>
            Nova Chave
          </PrimaryAction>
        }
      >
        {tab === "uso" ? (
          <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-2.5">
            <MergedField label="Endereço da API (toque para copiar)">
              <CopyValue value={baseUrl} label="Endereço copiado." className="block truncate font-mono text-[11.5px]">
                {baseUrl.replace(/^https?:\/\//, "")}
              </CopyValue>
            </MergedField>
            <div className="grid min-w-0 gap-1.5">
              <span className="text-[12px] text-muted-foreground">Cabeçalho obrigatório em toda chamada</span>
              <div className="min-w-0 rounded-[10px] border border-border bg-[color-mix(in_oklab,var(--card),var(--background)_55%)] px-3 py-2.5 font-mono text-[11.5px] leading-[1.5] break-all">
                Authorization: Bearer SUA_CHAVE
              </div>
              <span className="text-[11px] leading-[1.4] text-muted-foreground">Também aceita o cabeçalho X-API-Key: SUA_CHAVE. A chave tem 73 caracteres.</span>
            </div>
            <div className="overflow-hidden rounded-[12px] border border-border bg-[var(--card-surface)]">
              {ENDPOINTS.map((e, i) => (
                <div key={`${e.method} ${e.path}`} data-clip-row className={cn("min-w-0 px-3 py-2.5", i > 0 && "border-t border-border/60")}>
                  <div className="flex min-w-0 items-center justify-between gap-2">
                    <span className="min-w-0 truncate font-mono text-[12px] font-semibold text-foreground">
                      {e.method} {e.path}
                    </span>
                    <StatusTag tone="neutral">{API_SCOPE_LABELS[e.scope].title}</StatusTag>
                  </div>
                  <div className="mt-0.5 text-[11.5px] leading-[1.4] text-muted-foreground">{e.what}</div>
                  <div className="mt-0.5 break-words text-[11px] leading-[1.4] text-muted-foreground">Campos: {e.params}</div>
                </div>
              ))}
            </div>
            <p className="rounded-[10px] border border-border bg-[var(--card-surface)] px-3 py-2.5 text-[11.5px] leading-[1.45] text-foreground/85">
              Cada chave só lê e altera o que foi marcado nela, dentro da sua conta, pelas mesmas regras das telas. Valores só mudam com a permissão Alterar Valores. Senhas e códigos de porta, portão e Wi-Fi nunca saem nem são alterados pela API. Limite de 120 chamadas por minuto por chave.
            </p>
          </div>
        ) : list.isLoading ? (
          <div className="flex items-center gap-2 py-4 text-xs text-muted-foreground">
            <Loader2 className="size-4 animate-spin" /> Carregando…
          </div>
        ) : list.isError ? (
          <p className="rounded-[10px] border border-destructive/30 bg-destructive/[0.06] px-3 py-2 text-[11.5px] text-destructive">
            Não foi possível carregar as chaves. Feche e abra a janela para tentar de novo.
          </p>
        ) : keys.length === 0 ? (
          <p className="rounded-[10px] border border-border bg-[var(--card-surface)] px-3 py-2.5 text-[12px] leading-[1.45] text-foreground/85">
            Nenhuma chave criada. Toque em <b className="font-semibold text-foreground">Nova Chave</b> para liberar o acesso a outro sistema.
          </p>
        ) : (
          <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-2">
            {keys.map((k) => {
              const st = keyState(k);
              const used = fmt(k.lastUsedAt);
              return (
                <div key={k.id} data-clip-row className="min-w-0 rounded-[12px] border border-border bg-[var(--card-surface)] px-3 py-2.5">
                  <div className="flex min-w-0 items-center justify-between gap-2">
                    <span className="ds-card-title min-w-0 text-foreground">{k.name}</span>
                    <StatusTag tone={st.tone}>{st.label}</StatusTag>
                  </div>
                  <div className="mt-0.5 truncate font-mono text-[11px] text-muted-foreground">{k.keyPrefix}…</div>
                  <div className="mt-1.5 flex min-w-0 flex-wrap gap-1">
                    {k.scopes.map((s) => (
                      <StatusTag key={s} tone="neutral">
                        {API_SCOPE_LABELS[s].title}
                      </StatusTag>
                    ))}
                    <StatusTag tone="neutral">
                      {k.propertyIds === null ? "Todos os imóveis" : `${k.propertyIds.length} ${k.propertyIds.length === 1 ? "imóvel" : "imóveis"}`}
                    </StatusTag>
                  </div>
                  <div className="mt-1.5 text-[11px] leading-[1.45] text-muted-foreground">
                    <div>{used ? `Último uso: ${used}` : "Ainda não usada"}</div>
                    {k.expiresAt && !k.revokedAt && <div>Vence em: {fmt(k.expiresAt)}</div>}
                    {k.revokedAt && <div>Revogada em: {fmt(k.revokedAt)}</div>}
                  </div>
                  {st.tone === "ok" && (
                    <button
                      type="button"
                      onClick={() => setToRevoke(k.id)}
                      className="mt-2 inline-flex h-7 items-center rounded-[7px] bg-destructive/10 px-2.5 text-[12px] font-semibold text-destructive transition-colors hover:bg-destructive/15"
                    >
                      Revogar
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </IntegrationShell>

      <AlertDialog open={!!revokeTarget} onOpenChange={(v) => { if (!v) setToRevoke(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Revogar Chave?</AlertDialogTitle>
            <AlertDialogDescription>
              O sistema que usa a chave "{revokeTarget?.name}" deixa de ler os dados na hora. Não dá para desfazer.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              disabled={revoke.isPending}
              onClick={(e) => {
                e.preventDefault();
                if (revokeTarget) revoke.mutate(revokeTarget.id);
              }}
            >
              Revogar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
