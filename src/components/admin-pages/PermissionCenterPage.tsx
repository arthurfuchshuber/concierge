import { useMemo, useState } from "react";
import { PageDateRow, PAGE_BACK_CLASS } from "@/components/ds/PageDateRow";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { AlertTriangle, ArrowLeft, Eye, Lock, Pencil, ShieldOff, Home, Mail, RotateCw, Trash2, Link2, Users } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { CreateUserDialog } from "@/components/permissions/CreateUserDialog";
import { PropertyScopePanel } from "@/components/permissions/PropertyScopePanel";

import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import {
  getPermissionCenterOverview,
  getPermissionCenterUser,
  grantPermissionCenterPermission,
  setPermissionCenterPropertyScope,
  setPermissionCenterAllProperties,
} from "@/lib/permission-center.functions";
import { getTeamInviteLink, resendTeamInvite, revokeTeamInvite } from "@/lib/team.functions";
import { cn } from "@/lib/utils";
import { useImpersonation } from "@/hooks/useImpersonation";
import {
  ACCOUNT_AREAS,
  SAAS_AREAS,
  describeAreaGrant,
  type AreaGroup,
  type AreaItem,
} from "@/lib/permissions/permission.areas";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Info } from "lucide-react";
import { useRestorableState } from "@/lib/window-restore";

export type PermissionCenterContext = "account" | "saas";

type Level = "NONE" | "READ" | "WRITE";

/* --------------------------------------------------------------- estados */

function DeniedState({ reason }: { reason?: string }) {
  return (
    <Card className="flex flex-col items-center gap-2 p-10 text-center">
      <Lock className="h-8 w-8 text-muted-foreground" />
      <p className="font-medium">Você não tem permissão para gerenciar os acessos desta conta</p>
      <p className="max-w-md text-sm text-muted-foreground">
        {reason || "Esta área só pode ser gerenciada pelo titular da conta. Peça a ele para liberar seu acesso."}
      </p>
    </Card>
  );
}

function ErrorState({ message }: { message?: string }) {
  return (
    <Card className="flex flex-col items-center gap-2 p-10 text-center">
      <AlertTriangle className="h-8 w-8 text-destructive" />
      <p className="font-medium">Não foi possível carregar</p>
      <p className="max-w-md text-sm text-muted-foreground">
        {message ||
          "Algo deu errado ao buscar as informações. Verifique sua conexão e tente abrir a página novamente."}
      </p>
    </Card>
  );
}

function LoadingState() {
  return (
    <div className="space-y-2">
      <Skeleton className="h-14 w-full" />
      <Skeleton className="h-14 w-full" />
      <Skeleton className="h-14 w-full" />
    </div>
  );
}

/* ------------------------------------------------------- seletor 3 opções */

const OPTIONS: Array<{ value: Level; label: string; icon: typeof Eye; active: string }> = [
  { value: "NONE", label: "Sem acesso", icon: ShieldOff, active: "bg-muted text-foreground" },
  { value: "READ", label: "Visualizar", icon: Eye, active: "bg-sky-500/15 text-sky-600 dark:text-sky-300" },
  { value: "WRITE", label: "Editar", icon: Pencil, active: "bg-emerald-500/15 text-emerald-600 dark:text-emerald-300" },
];

function LevelSwitch({
  value,
  disabled,
  disabledReason,
  onChange,
}: {
  value: Level;
  disabled?: boolean;
  disabledReason?: string;
  onChange: (v: Level) => void;
}) {
  return (
    <div
      className="inline-flex shrink-0 rounded-lg border bg-background p-0.5"
      onClick={() => {
        if (disabled && disabledReason) toast.info(disabledReason);
      }}
    >
      {OPTIONS.map((o) => {
        const Icon = o.icon;
        const on = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            disabled={disabled}
            onClick={() => !on && onChange(o.value)}
            className={cn(
              "flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition",
              on ? o.active : "text-muted-foreground hover:text-foreground",
              disabled && "cursor-not-allowed opacity-50",
            )}
          >
            <Icon className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">{o.label}</span>
          </button>
        );
      })}
    </div>
  );
}

/* ---------------------------------------------------- linhas e subgrupos */

type LevelMap = Map<string, { level: Level; inherited: boolean; assignmentId?: string }>;

/** Agrupa as atividades (depth 2) sob a aba correspondente (depth 1). */
function buildSubgroups(group: AreaGroup): Array<{ parent: AreaItem; children: AreaItem[] }> {
  const out: Array<{ parent: AreaItem; children: AreaItem[] }> = [];
  for (const item of group.items) {
    if (item.depth === 1) out.push({ parent: item, children: [] });
    else if (item.depth >= 2 && out.length > 0) out[out.length - 1].children.push(item);
  }
  return out;
}

function PermissionInfo({ namespace }: { namespace: string }) {
  const lines = useMemo(() => describeAreaGrant(namespace), [namespace]);
  if (!lines.length) return null;
  const [root, ...rest] = lines;
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={`O que "${root.label}" libera`}
          className="shrink-0 rounded-full p-1 text-muted-foreground transition-colors hover:text-foreground"
          onClick={(e) => e.stopPropagation()}
        >
          <Info className="h-4 w-4" />
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="center"
        collisionPadding={12}
        className="w-[min(22rem,calc(100vw-24px))] p-0"
      >
        <div className="border-b p-3">
          <p className="text-sm font-semibold">{root.label}</p>
          <p className="text-xs text-muted-foreground">
            {root.kind}
            {root.route ? ` · ${root.route}` : ""}
          </p>
          {root.description ? <p className="mt-1 text-xs">{root.description}</p> : null}
          <p className="mt-2 text-xs text-muted-foreground">
            <b>Ver</b> libera consultar tudo abaixo. <b>Editar</b> libera também criar, alterar e excluir.
          </p>
        </div>
        <div className="max-h-72 overflow-y-auto p-2">
          {rest.length === 0 ? (
            <p className="p-1 text-xs text-muted-foreground">Esta permissão libera apenas este item.</p>
          ) : (
            rest.map((l) => (
              <div key={l.slug} className="py-1" style={{ paddingLeft: (l.depth - 1) * 12 + 4 }}>
                <p className="text-xs">
                  <span className="text-muted-foreground">{l.kind}:</span> {l.label}
                </p>
                {l.description ? <p className="text-[11px] text-muted-foreground">{l.description}</p> : null}
              </div>
            ))
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}

function AreaRow({
  item,
  levels,
  isOwner,
  pending,
  onChange,
}: {
  item: AreaItem;
  levels: LevelMap;
  isOwner: boolean;
  pending: boolean;
  onChange: (v: Level) => void;
}) {
  const state = levels.get(item.namespace);
  const level: Level = isOwner ? "WRITE" : (state?.level ?? "NONE");
  return (
    <div
      className="flex items-center justify-between gap-3 py-3 pr-3"
      style={{ paddingLeft: 16 + item.depth * 20 }}
    >
      <div className="min-w-0 flex-1">
        <p className={cn("text-sm", item.depth === 0 && "font-semibold")}>{item.label}</p>
        {state?.inherited && !isOwner ? (
          <p className="text-xs text-muted-foreground">Herdado da área acima</p>
        ) : null}
      </div>
      <PermissionInfo namespace={item.namespace} />
      <div className="shrink-0">
        <LevelSwitch
          value={level}
          disabled={isOwner || pending}
          disabledReason={
            isOwner
              ? "O titular da conta sempre tem acesso total, por isso não é possível limitar as áreas dele."
              : "Aguarde: estamos salvando a alteração anterior."
          }
          onChange={onChange}
        />
      </div>
    </div>

  );
}

/* -------------------------------------------------------- acesso do usuário */


export function UserAccess({
  userId,
  onBack,
  areas = ACCOUNT_AREAS,
}: {
  userId: string;
  onBack?: () => void;
  areas?: AreaGroup[];
}) {
  const { impersonation } = useImpersonation();
  const accountOwnerId = impersonation?.userId ?? null;
  const qc = useQueryClient();
  const fn = useServerFn(getPermissionCenterUser);
  const grant = useServerFn(grantPermissionCenterPermission);
  const setProperty = useServerFn(setPermissionCenterPropertyScope);
  const setAllProps = useServerFn(setPermissionCenterAllProperties);
  

  const q = useQuery({
    queryKey: ["permission-center-user", accountOwnerId, userId],
    queryFn: () => fn({ data: { targetUserId: userId, ownerId: accountOwnerId } }),
    retry: false,
  });

  const detail = q.data && q.data.allowed !== false ? q.data : null;

  const levels = useMemo(() => {
    const map = new Map<string, { level: Level; inherited: boolean; assignmentId?: string }>();
    if (!detail) return map;
    for (const i of detail.inherited) {
      map.set(i.namespace, { level: i.level as Level, inherited: true });
    }
    for (const d of detail.direct) {
      map.set(d.namespace, { level: d.level as Level, inherited: false, assignmentId: d.id });
    }
    return map;
  }, [detail]);

  const mutation = useMutation({
    mutationFn: async (input: { namespace: string; level: Level }) => {
      // `NONE` é uma negação explícita e precisa permanecer gravada para
      // prevalecer sobre permissões herdadas do papel do membro.
      return grant({
        data: {
          targetUserId: userId,
          namespace: input.namespace,
          level: input.level,
          scopeType: "TENANT" as const,
          scopeId: null,
        },
      });
    },
    onSuccess: (res) => {
      toast.success((res as { message?: string })?.message ?? "Pronto! O acesso desta pessoa foi atualizado.");
      qc.invalidateQueries({ queryKey: ["permission-center-user", userId] });
      qc.invalidateQueries({ queryKey: ["permission-center-overview"] });
      qc.invalidateQueries({ queryKey: ["area-access"] });
    },
    onError: (e: Error) => toast.error(e.message || "Não conseguimos salvar essa alteração agora. Tente de novo em instantes."),
  });

  /** Liberação em massa: aplica o mesmo nível a todas as áreas da categoria. */
  const bulkMutation = useMutation({
    mutationFn: async (input: { namespaces: string[]; level: Level }) => {
      for (const namespace of input.namespaces) {
        await grant({
          data: {
            targetUserId: userId,
            namespace,
            level: input.level,
            scopeType: "TENANT" as const,
            scopeId: null,
          },
        });
      }
      return input;
    },
    onSuccess: (input) => {
      const label = OPTIONS.find((o) => o.value === input.level)?.label ?? input.level;
      toast.success(`${input.namespaces.length} áreas foram definidas como "${label}".`);
      qc.invalidateQueries({ queryKey: ["permission-center-user", userId] });
      qc.invalidateQueries({ queryKey: ["permission-center-overview"] });
      qc.invalidateQueries({ queryKey: ["area-access"] });
    },
    onError: (e: Error) => toast.error(e.message || "Não conseguimos salvar as áreas agora. Tente de novo em instantes."),
  });

  /** Liga/desliga "atende todas as residências (inclusive as futuras)". */
  const allPropertiesMutation = useMutation({
    mutationFn: (all: boolean) => setAllProps({ data: { targetUserId: userId, all } }),
    onSuccess: (res) => {
      toast.success((res as { message?: string })?.message ?? "Pronto!");
      qc.invalidateQueries({ queryKey: ["permission-center-user", userId] });
    },
    onError: (e: Error) =>
      toast.error(e.message || "Não conseguimos alterar isso agora. Tente de novo em instantes."),
  });

  const propertyMutation = useMutation({
    mutationFn: (input: { propertyId: string; assigned: boolean }) =>
      setProperty({ data: { targetUserId: userId, ...input } }),
    onSuccess: (res) => {
      toast.success((res as { message?: string })?.message ?? "Pronto! A residência foi atualizada.");
      qc.invalidateQueries({ queryKey: ["permission-center-user", userId] });
    },
    onError: (e: Error) => toast.error(e.message || "Não conseguimos atualizar essa residência agora. Tente de novo em instantes."),
  });

  /** Ativa ou desativa várias residências de uma vez. */
  const bulkPropertyMutation = useMutation({
    mutationFn: async (input: { propertyIds: string[]; assigned: boolean }) => {
      for (const propertyId of input.propertyIds) {
        await setProperty({ data: { targetUserId: userId, propertyId, assigned: input.assigned } });
      }
      return input;
    },
    onSuccess: (input) => {
      toast.success(
        `${input.propertyIds.length} residências ${input.assigned ? "ativadas" : "desativadas"}.`,
      );
      qc.invalidateQueries({ queryKey: ["permission-center-user", userId] });
    },
    onError: (e: Error) => toast.error(e.message || "Não conseguimos atualizar as residências agora. Tente de novo em instantes."),
  });


  if (q.isLoading) return <LoadingState />;
  if (q.isError) return <ErrorState message={(q.error as Error)?.message} />;
  if (!detail) {
    return <DeniedState reason={q.data && "reason" in q.data ? q.data.reason : undefined} />;
  }

  const isOwner = detail.user.isOwner;

  /** Nível comum da categoria (quando todas as áreas estão iguais). */
  function groupLevel(group: AreaGroup): Level {
    if (isOwner) return "WRITE";
    const values = group.items.map((i) => levels.get(i.namespace)?.level ?? "NONE");
    return values.every((v) => v === values[0]) ? values[0] : "NONE";
  }

  return (
    <div className="space-y-4">
      {onBack ? (
        <div className="flex justify-end">
          <button type="button" onClick={onBack} className={PAGE_BACK_CLASS}>
            <ArrowLeft className="size-3.5" /> Voltar
          </button>
        </div>
      ) : null}

      <Card className="flex flex-wrap items-center justify-between gap-3 p-4">
        <div className="min-w-0">
          <p className="truncate font-medium">{detail.user.name}</p>
          <p className="truncate text-xs text-muted-foreground">{detail.user.email ?? "—"}</p>
        </div>
        {isOwner ? <Badge variant="outline">Titular da conta</Badge> : null}
      </Card>

      {isOwner ? (
        <p className="rounded-lg border bg-muted/30 p-3 text-sm text-muted-foreground">
          O titular da conta tem acesso total e não pode ser limitado.
        </p>
      ) : null}

      <Accordion type="single" collapsible className="space-y-3">
        {areas.map((group) => (
          <AccordionItem
            key={group.namespace}
            value={group.namespace}
            className="overflow-hidden rounded-xl border bg-card"
          >
            <div className="flex w-full items-center gap-2 pr-3">
              <div className="min-w-0 flex-1 [&>h3]:w-full">
                <AccordionTrigger className="w-full py-3 pl-4 pr-3 text-sm font-semibold hover:no-underline">
                  <span className="flex min-w-0 items-center gap-2">
                    <span className="truncate">{group.title}</span>
                    <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-normal text-muted-foreground">
                      {group.items.length}
                    </span>
                  </span>
                </AccordionTrigger>
              </div>
              <PermissionInfo namespace={group.namespace} />
              {/* Liberação em massa da categoria inteira. */}
              <div className="ml-auto shrink-0">
                <LevelSwitch
                  value={groupLevel(group)}
                  disabled={isOwner || bulkMutation.isPending || mutation.isPending}
                  disabledReason={
                    isOwner
                      ? "O titular da conta sempre tem acesso total, por isso não é possível limitar as áreas dele."
                      : "Aguarde: estamos salvando a alteração anterior."
                  }
                  onChange={(v) =>
                    bulkMutation.mutate({
                      namespaces: group.items.map((i) => i.namespace),
                      level: v,
                    })
                  }
                />
              </div>
            </div>

            <AccordionContent className="pb-0">
              <div className="border-t">
                {/* Subcategorias (abas) também expansivas, uma por vez. */}
                <Accordion type="single" collapsible>
                  {buildSubgroups(group).map((sub) => (
                    <AccordionItem key={sub.parent.namespace} value={sub.parent.namespace}>
                      <div className="flex w-full items-center gap-2 pr-3">
                        <div className="min-w-0 flex-1 [&>h3]:w-full">
                          <AccordionTrigger className="w-full py-2.5 pl-8 pr-3 text-sm hover:no-underline">
                            <span className="flex min-w-0 items-center gap-2 font-medium">
                              <span className="truncate">{sub.parent.label}</span>
                              {sub.children.length > 0 ? (
                                <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-normal text-muted-foreground">
                                  {sub.children.length}
                                </span>
                              ) : null}
                            </span>
                          </AccordionTrigger>
                        </div>
                        <PermissionInfo namespace={sub.parent.namespace} />
                        <div className="ml-auto shrink-0">

                          <LevelSwitch
                            value={
                              isOwner
                                ? "WRITE"
                                : (levels.get(sub.parent.namespace)?.level ?? "NONE")
                            }
                            disabled={isOwner || mutation.isPending || bulkMutation.isPending}
                            disabledReason={
                              isOwner
                                ? "O titular da conta sempre tem acesso total, por isso não é possível limitar as áreas dele."
                                : "Aguarde: estamos salvando a alteração anterior."
                            }
                            onChange={(v) =>
                              bulkMutation.mutate({
                                namespaces: [
                                  sub.parent.namespace,
                                  ...sub.children.map((c) => c.namespace),
                                ],
                                level: v,
                              })
                            }
                          />
                        </div>

                      </div>
                      <AccordionContent className="pb-0">
                        <div className="divide-y border-t bg-muted/20">
                          {sub.children.map((child) => (
                            <AreaRow
                              key={child.namespace}
                              item={child}
                              levels={levels}
                              isOwner={isOwner}
                              pending={mutation.isPending}
                              onChange={(v) =>
                                mutation.mutate({ namespace: child.namespace, level: v })
                              }
                            />
                          ))}
                        </div>
                      </AccordionContent>
                    </AccordionItem>
                  ))}
                </Accordion>
              </div>
            </AccordionContent>

          </AccordionItem>
        ))}
      </Accordion>

      <PropertyScopePanel
        properties={detail.properties}
        disabled={isOwner}
        pending={
          propertyMutation.isPending ||
          bulkPropertyMutation.isPending ||
          allPropertiesMutation.isPending
        }
        allProperties={detail.allProperties}
        onAllProperties={(all) => allPropertiesMutation.mutate(all)}
        onToggle={(propertyId, assigned) => propertyMutation.mutate({ propertyId, assigned })}
        onBulk={(propertyIds, assigned) => bulkPropertyMutation.mutate({ propertyIds, assigned })}
      />

    </div>
  );
}

/* ---------------------------------------------------------------- página */

export function PermissionCenterPage({
  context = "account",
}: {
  context?: PermissionCenterContext;
} = {}) {
  const { impersonation } = useImpersonation();
  const accountOwnerId = impersonation?.userId ?? null;
  const areas = context === "saas" ? SAAS_AREAS : ACCOUNT_AREAS;
  const [selected, setSelected] = useRestorableState<string | null>("PermissionCenterPage:PermissionCenterPage:selected", null, { perInstance: true });
  const fn = useServerFn(getPermissionCenterOverview);
  const resendFn = useServerFn(resendTeamInvite);
  const revokeFn = useServerFn(revokeTeamInvite);
  const qc = useQueryClient();
  const refreshOverview = () =>
    qc.invalidateQueries({ queryKey: ["permission-center-overview"] });
  const resendMutation = useMutation({
    mutationFn: (inviteId: string) => resendFn({ data: { inviteId } }),
    onSuccess: () => {
      toast.success("Convite reenviado por e-mail.");
      void refreshOverview();
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const linkFn = useServerFn(getTeamInviteLink);
  const linkMutation = useMutation({
    mutationFn: (inviteId: string) => linkFn({ data: { inviteId } }),
    onSuccess: async (res: { url: string }) => {
      try {
        await navigator.clipboard.writeText(res.url);
        toast.success("Link de acesso copiado — envie para a pessoa.");
      } catch {
        toast.info(res.url);
      }
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const revokeMutation = useMutation({
    mutationFn: (inviteId: string) => revokeFn({ data: { inviteId } }),
    onSuccess: () => {
      toast.success("Convite cancelado.");
      void refreshOverview();
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const q = useQuery({
    queryKey: ["permission-center-overview", accountOwnerId],
    queryFn: () => fn({ data: { ownerId: accountOwnerId } }),
    retry: false,
  });

  if (selected)
    return <UserAccess userId={selected} onBack={() => setSelected(null)} areas={areas} />;
  if (q.isLoading) return <LoadingState />;
  if (q.isError) return <ErrorState message={(q.error as Error)?.message} />;
  if (!q.data || q.data.allowed === false) {
    return <DeniedState reason={q.data && "reason" in q.data ? q.data.reason : undefined} />;
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
        <div className="min-w-0">
          <p className="ds-section-title mb-0">
            {context === "saas" ? "Quem tem acesso ao SaaS" : "Quem tem acesso à conta"}
          </p>
          <p className="ds-body mt-1">
            Escolha uma pessoa para definir, em cada área, se ela pode apenas visualizar ou também
            editar.
          </p>
        </div>
        <CreateUserDialog />
      </div>

      {q.data.users.length === 0 ? (
        <div className="ds-surface border border-dashed border-border bg-card/30 p-12 text-center">
          <div className="size-12 ds-surface bg-secondary grid place-items-center mx-auto mb-4">
            <Users className="size-5 text-muted-foreground" />
          </div>
          <h3 className="ds-section-title mb-2">Ainda não há ninguém além de você</h3>
          <p className="ds-body text-muted-foreground max-w-md mx-auto">
            Use "Convidar membro" para adicionar alguém à sua conta.
          </p>
        </div>
      ) : (
        <div className="grid gap-2">
          {q.data.users.map((u) => (
            <button
              key={u.userId}
              type="button"
              onClick={() => setSelected(u.userId)}
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card p-4 text-left transition hover:border-primary/40 hover:bg-muted/30"
            >
              <div className="min-w-0">
                <p className="truncate font-medium">{u.name}</p>
                <p className="truncate text-xs text-muted-foreground">{u.email ?? "—"}</p>
              </div>
              <div className="flex items-center gap-2">
                {u.isOwner ? <Badge variant="outline">Titular</Badge> : null}
                <Badge variant={u.status === "active" ? "secondary" : "outline"}>
                  {u.status === "active" ? "Ativo" : u.status === "pending" ? "Pendente" : "Inativo"}
                </Badge>
              </div>
            </button>
          ))}
        </div>
      )}

      {q.data.invites && q.data.invites.length > 0 ? (
        <div className="space-y-2 pt-2">
          <p className="ds-section-title mb-0">Convites enviados</p>
          <div className="grid gap-2">
            {q.data.invites.map((inv) => (
              <div
                key={inv.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dashed bg-card/60 p-4"
              >
                <div className="flex min-w-0 items-center gap-2">
                  <Mail className="h-4 w-4 shrink-0 text-muted-foreground" />
                  <div className="min-w-0">
                    <p className="truncate font-medium">{inv.email}</p>
                    <p className="truncate text-xs text-muted-foreground">
                      Expira em {new Date(inv.expiresAt).toLocaleDateString("pt-BR")}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant="outline">Convite enviado</Badge>
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={linkMutation.isPending}
                    onClick={() => linkMutation.mutate(inv.id)}
                  >
                    <Link2 className="mr-1.5 h-3.5 w-3.5" />
                    Copiar link
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={resendMutation.isPending}
                    onClick={() => resendMutation.mutate(inv.id)}
                  >
                    <RotateCw className="mr-1.5 h-3.5 w-3.5" />
                    Reenviar
                  </Button>

                  <Button
                    size="sm"
                    variant="ghost"
                    className="text-destructive hover:text-destructive"
                    disabled={revokeMutation.isPending}
                    onClick={() => revokeMutation.mutate(inv.id)}
                  >
                    <Trash2 className="mr-1.5 h-3.5 w-3.5" />
                    Cancelar
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}
