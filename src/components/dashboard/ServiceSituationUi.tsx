import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  BrushCleaning,
  CalendarCheck,
  Check,
  Home,
  Layers,
  Loader2,
  Plus,
  Search,
  StickyNote,
  Trash2,
  TriangleAlert,
  Wrench,
  type LucideIcon,
} from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Popover, PopoverTrigger } from "@/components/ui/popover";
import { FILTER_PANEL_CLASS, FILTER_PANEL_OFFSET, FilterScreenHeader, FitPopoverContent } from "@/components/dashboard/filter-panel";
import { ACTION_BUTTON_TONE, ACTION_ICON, ACTION_ICON_LABELED, ACTION_LABEL, ACTION_SEGMENT } from "@/components/dashboard/panel-chrome";
import { ManualCleaningHost, useCanCreateCleaning } from "@/components/dashboard/ManualCleaningButton";
import { RecordSituationSheet } from "@/components/dashboard/RecordSituationSheet";
import { Choice, PickList, PropertyPickRow, Step, TrailDialog, ddmm, norm } from "@/components/dashboard/TrailParts";
import {
  createServiceSituation,
  deleteServiceSituation,
  listServiceSituations,
  updateServiceSituation,
} from "@/lib/service-situations.functions";
import {
  SITUATION_DETAIL_MAX,
  SITUATION_NAME_MAX,
  titleCaseSituation,
  type ServiceSituation,
} from "@/lib/service-situations";
import { getNewRecordOptions, type RecordCategory } from "@/lib/reservation-records.functions";
import { usePropertyCovers } from "@/hooks/usePropertyCovers";
import { armarSituacao, desarmarSituacao } from "@/lib/offline/situation-outbox";
import { markDialogHandoff } from "@/lib/global-overlay-store";
import { useImpersonation } from "@/hooks/useImpersonation";
import { cn } from "@/lib/utils";
import { useRestorableState } from "@/lib/window-restore";

/**
 * ABA SERVIÇOS — as peças de "situação" (mockups aprovados, 23/10/2026).
 *
 *  · `NewServiceButton`  o "+" da aba: abre "Sobre o que é a situação?".
 *      Limpeza cai no passo 1 de "Nova limpeza"; as demais abrem a trilha de
 *      duas perguntas (imóvel/reserva) e depois a folha de registro de sempre,
 *      já com a situação escolhida.
 *  · `SituationPickerDialog`  a janela da lista: casca grafite quente de 280px
 *      (a dos quadrantes de Filtros), 16px de folga da borda no celular,
 *      nunca mais alta que a tela. Título e busca fixos; a lista rola com
 *      barra fina; "Adicionar situação" fica fixo no pé.
 *  · `SituationForm` (dentro da mesma janela da lista)  "Nova situação": só título (Title Case automático,
 *      menos de/da/do/das/dos/e) e Detalhamento, que vira a descrição da
 *      situação na lista.
 *  · `SituationFilterSegment` / `SituationOptionRow`  o filtro de situação
 *      (escolha única, com contagem, só das situações COM dado no período).
 */

// ATENÇÃO: NÃO colocar `relative` aqui. O DialogContent base já é `fixed` e centralizado;
// `relative` vence `fixed` no tailwind-merge e a janela sai do overlay (vai parar no pé da
// página, cortada). `fixed` já serve de referência para o "X" e o fio de luz (absolute).
const SHELL =
  "sg-elegant-scroll [scrollbar-gutter:auto]! flex w-[min(280px,calc(100vw-32px))] max-w-none flex-col gap-0 overflow-hidden rounded-[var(--win-radius)] border border-[var(--panel-border)] bg-[var(--panel)] p-0 text-foreground shadow-[0_24px_60px_rgba(0,0,0,0.6),0_2px_8px_rgba(0,0,0,0.35),inset_0_1px_0_rgba(255,255,255,0.05)] before:pointer-events-none before:absolute before:inset-x-7 before:top-0 before:h-px before:content-[''] before:bg-[image:var(--panel-hair)] sm:max-w-none";

/** Botão retangular de 5px com o degradê da marca — o padrão dos botões de confirmar. */
const BTN_PRIMARY =
  "rounded-[5px] bg-gradient-to-br from-brand-purple to-brand-magenta px-4 py-2 text-xs font-bold text-white disabled:opacity-50";
const BTN_GHOST =
  "rounded-[5px] border border-border px-4 py-2 text-xs font-semibold text-foreground transition-colors hover:bg-foreground/[0.05] disabled:opacity-50";

/** Ícone de cada situação do sistema na lista do "+" (mockup 0b). As criadas pelo usuário usam o bloco de notas. */
const SITUATION_ICON: Record<string, LucideIcon> = {
  cleaning: BrushCleaning,
  maintenance: Wrench,
  damage: TriangleAlert,
  other: StickyNote,
};

/* ------------------------------------------------------------------------ */
/* Janela "Sobre o que é a situação?"                                        */
/* ------------------------------------------------------------------------ */

function SituationPickerDialog({
  open,
  onOpenChange,
  situations,
  loading,
  canCreateCleaning,
  onPick,
  onAdd,
  onEdit,
  onDelete,
  form,
  formBusy,
  onSubmitForm,
  onCloseForm,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  /** Adicionar/editar mora NESTA mesma janela (uma casca só, sem piscar): `form` troca a vista. */
  form: { initial: ServiceSituation | null } | null;
  formBusy: boolean;
  onSubmitForm: (v: { name: string; detail: string }) => void;
  onCloseForm: () => void;
  situations: ServiceSituation[];
  loading: boolean;
  canCreateCleaning: boolean;
  onPick: (s: ServiceSituation) => void;
  onAdd: () => void;
  onEdit: (s: ServiceSituation) => void;
  onDelete: (s: ServiceSituation) => Promise<void>;
}) {
  const [query, setQuery] = useState("");
  const [confirm, setConfirm] = useState<ServiceSituation | null>(null);
  const [busy, setBusy] = useState(false);

  const q = norm(query.trim());
  const shown = useMemo(
    () => (q ? situations.filter((s) => norm(`${s.name} ${s.detail ?? ""}`).includes(q)) : situations),
    [situations, q],
  );

  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        if (!v && form) {
          // Do formulário, "fechar" volta à lista — a janela não fecha nem pisca.
          if (!formBusy) onCloseForm();
          return;
        }
        if (!v) {
          // "Clique ao fundo volta uma janela": da confirmação, volta à lista.
          if (confirm && !busy) {
            setConfirm(null);
            return;
          }
          setQuery("");
          setConfirm(null);
        }
        onOpenChange(v);
      }}
    >
      {form ? (
        <SituationForm initial={form.initial} busy={formBusy} onCancel={onCloseForm} onSubmit={onSubmitForm} />
      ) : (
      <DialogContent
        onOpenAutoFocus={(e) => e.preventDefault()}
        className={cn(SHELL, "max-h-[min(560px,calc(100dvh-32px))]")}
      >
        {/* CABEÇALHO PADRÃO DAS JANELAS: faixa de 48px, título Manrope 14px bold, margem esquerda de 16px,
            filete embaixo e o X no canto (a janela abre da página, então só dá para fechar). */}
        <div className="flex min-h-12 shrink-0 items-center border-b border-[var(--panel-div)] py-1.5 pl-4 pr-14">
          <div className="min-w-0 flex-1">
            <DialogTitle className="block truncate font-display text-[14px] font-bold leading-tight text-foreground">
              Nova informação financeira
            </DialogTitle>
            <span className="mt-0.5 block truncate text-[12px] leading-tight text-muted-foreground">
              Sobre o que é a situação?
            </span>
          </div>
          <DialogDescription className="sr-only">Escolha a situação do serviço.</DialogDescription>
        </div>

        {confirm ? (
          <div className="px-4 py-3.5">
            <p className="text-[12.5px] leading-snug text-foreground">
              Excluir a situação <b className="break-words">{confirm.name}</b>?
            </p>
            <p className="mt-1 text-[11px] leading-snug text-muted-foreground">
              Os serviços já registrados continuam no histórico com esse nome.
            </p>
            <div className="mt-3 flex justify-end gap-2">
              <button type="button" disabled={busy} onClick={() => setConfirm(null)} className={BTN_GHOST}>
                Cancelar
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  try {
                    await onDelete(confirm);
                    setConfirm(null);
                  } finally {
                    setBusy(false);
                  }
                }}
                className="inline-flex items-center gap-1.5 rounded-[5px] bg-destructive px-4 py-2 text-xs font-bold text-destructive-foreground disabled:opacity-60"
              >
                {busy && <Loader2 className="size-3 animate-spin" />}
                Excluir
              </button>
            </div>
          </div>
        ) : (
          <>
            <label className="mx-4 mb-1.5 mt-2 flex h-8 shrink-0 items-center gap-2 border-b border-[var(--panel-div)] text-foreground/40">
              <Search className="size-3.5 shrink-0" strokeWidth={2} />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Buscar situação…"
                className="min-w-0 flex-1 truncate bg-transparent text-xs text-foreground outline-none placeholder:text-foreground/40"
              />
            </label>

            <div className="sg-elegant-scroll min-h-0 flex-1 overflow-y-auto overscroll-contain [scrollbar-gutter:auto]!">
              {loading ? (
                <p className="px-4 py-5 text-center text-xs text-muted-foreground">Carregando…</p>
              ) : shown.length === 0 ? (
                <p className="px-4 py-5 text-center text-xs text-muted-foreground">Nenhuma situação encontrada.</p>
              ) : (
                shown.map((s, i) => {
                  const blocked = s.id === "cleaning" && !canCreateCleaning;
                  const Icon = SITUATION_ICON[s.id] ?? StickyNote;
                  const firstCustom = !s.system && shown.slice(0, i).every((x) => x.system);
                  return (
                    <div key={s.id}>
                      {/* Mockup 0b: grupo "Criadas por você" antes das situações do usuário. */}
                      {firstCustom && (
                        <div className="border-b border-[var(--panel-div)] bg-foreground/[0.02] px-4 pb-[5px] pt-[7px] text-[9.5px] font-bold uppercase tracking-[0.1em] text-muted-foreground">
                          Criadas por você
                        </div>
                      )}
                      <div
                        className={cn(
                          "flex items-center gap-2.5 transition-colors hover:bg-foreground/[0.03]",
                          i < shown.length - 1 && "border-b border-[var(--panel-div)]",
                        )}
                      >
                        <button
                          type="button"
                          disabled={blocked}
                          onClick={() => onPick(s)}
                          title={blocked ? "Você não tem permissão para criar limpezas." : undefined}
                          className="flex min-w-0 flex-1 items-center gap-2.5 py-2.5 pl-4 pr-0 text-left disabled:cursor-not-allowed disabled:opacity-45"
                        >
                          <span className="grid size-7 shrink-0 place-items-center rounded-[9px] bg-foreground/[0.06] text-foreground">
                            <Icon className="size-[15px]" strokeWidth={2} />
                          </span>
                          <span className="flex min-w-0 flex-1 flex-col gap-px">
                            <span className="truncate text-[13px] font-semibold leading-[1.3] text-foreground">
                              {s.name}
                            </span>
                            {/* Situação criada pelo usuário: tocar no detalhe (sublinhado pontilhado) edita;
                                tocar no resto da linha escolhe (22/11/2026, sem lápis). */}
                            <span className="truncate text-[11px] leading-[1.3] text-muted-foreground">
                              {s.system ? (
                                s.detail || "Situação personalizada"
                              ) : (
                                <span
                                  className="ds-editable [text-underline-offset:3px]"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onEdit(s);
                                  }}
                                >
                                  {s.detail || "Situação personalizada"}
                                </span>
                              )}
                            </span>
                          </span>
                        </button>
                        {/* Lixeira SÓ nas situações criadas pelo usuário (editar = tocar no detalhe sublinhado). */}
                        {!s.system && (
                          <span className="flex shrink-0 gap-0.5 pr-4">
                            <button
                              type="button"
                              onClick={() => setConfirm(s)}
                              aria-label={`Excluir ${s.name}`}
                              title="Excluir"
                              className="grid size-7 place-items-center rounded-lg text-destructive transition-colors hover:bg-destructive/10"
                            >
                              <Trash2 className="size-3.5" />
                            </button>
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            <button
              type="button"
              onClick={onAdd}
              className="flex w-full shrink-0 items-center gap-2.5 border-t border-[var(--panel-div)] px-4 py-[11px] text-left text-accent transition-colors hover:bg-foreground/[0.03]"
            >
              <Plus className="size-[15px]" strokeWidth={2.4} />
              <span className="text-[12.5px] font-bold">Adicionar situação</span>
            </button>
          </>
        )}
      </DialogContent>
      )}
    </Dialog>
  );
}

/* ------------------------------------------------------------------------ */
/* Janela "Nova situação"                                                    */
/* ------------------------------------------------------------------------ */

function SituationForm({
  initial,
  busy,
  onCancel,
  onSubmit,
}: {
  initial: ServiceSituation | null;
  busy: boolean;
  onCancel: () => void;
  onSubmit: (v: { name: string; detail: string }) => void;
}) {
  const [name, setName] = useState(initial?.name ?? "");
  const [detail, setDetail] = useRestorableState("ServiceSituationUi:SituationForm:detail", initial?.detail ?? "", { perInstance: true });
  const normalized = titleCaseSituation(name);
  const valid = normalized.length > 0;
  return (
    <DialogContent
      onOpenAutoFocus={(e) => e.preventDefault()}
      onBack={onCancel}
      className={cn(SHELL, "max-h-[min(520px,calc(100dvh-32px))]")}
    >
      {/* Cabeçalho padrão; a janela vem da lista, então o botão do canto é o "Voltar". */}
      <div className="flex min-h-12 shrink-0 items-center border-b border-[var(--panel-div)] py-1.5 pl-4 pr-24">
        <DialogTitle className="block truncate font-display text-[14px] font-bold leading-tight text-foreground">
          {initial ? "Editar situação" : "Nova situação"}
        </DialogTitle>
        <DialogDescription className="sr-only">Dê um título e, se quiser, detalhe a situação.</DialogDescription>
      </div>
      <form
        className="sg-elegant-scroll min-h-0 flex-1 overflow-y-auto"
        onSubmit={(e) => {
          e.preventDefault();
          if (valid && !busy) onSubmit({ name: normalized, detail: detail.trim() });
        }}
      >
        <div className="px-4 pt-3.5">
          <label className="block">
            <span className="mb-1.5 block text-[10px] font-bold uppercase tracking-[0.1em] text-muted-foreground">
              Nome da situação
            </span>
            <input
              autoFocus
              value={name}
              maxLength={SITUATION_NAME_MAX}
              onChange={(e) => setName(e.target.value)}
              onBlur={() => name.trim() && setName(titleCaseSituation(name))}
              disabled={busy}
              className="block w-full rounded-[9px] border border-[var(--panel-div)] bg-[var(--panel-well)] px-2.5 py-[9px] text-[12.5px] font-medium text-foreground outline-none focus:border-accent/55"
            />
          </label>
          <label className="mt-3.5 block">
            <span className="mb-1.5 block text-[10px] font-bold uppercase tracking-[0.1em] text-muted-foreground">
              Detalhamento
            </span>
            <textarea
              value={detail}
              maxLength={SITUATION_DETAIL_MAX}
              onChange={(e) => setDetail(e.target.value)}
              disabled={busy}
              placeholder="Explique do que se trata esta situação…"
              className="block min-h-[78px] w-full resize-none rounded-[9px] border border-[var(--panel-div)] bg-[var(--panel-well)] px-2.5 py-[9px] text-[12.5px] leading-[1.45] text-foreground outline-none placeholder:text-foreground/40 focus:border-accent/55"
            />
          </label>
        </div>
        <div className="flex gap-2 px-4 pb-4 pt-3.5">
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            className="grid h-9 flex-1 place-items-center rounded-[10px] bg-foreground/[0.06] text-[12.5px] font-semibold text-foreground transition-colors hover:bg-foreground/[0.1] disabled:opacity-50"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={!valid || busy}
            className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-[10px] bg-gradient-to-br from-brand-purple to-brand-magenta text-[12.5px] font-bold text-white disabled:opacity-50"
          >
            {busy && <Loader2 className="size-3 animate-spin" />}
            Salvar
          </button>
        </div>
      </form>
    </DialogContent>
  );
}

/* ------------------------------------------------------------------------ */
/* Filtro de situação (escolha única, com contagem)                          */
/* ------------------------------------------------------------------------ */

export type SituationOption = {
  /** `null` = "Todos os serviços". */
  id: string | null;
  label: string;
  count: number;
};

/** Linha de escolha única com o total à direita — a lista do filtro, no desktop e no celular. */
export function SituationOptionRow({
  option,
  selected,
  onClick,
  last,
}: {
  option: SituationOption;
  selected: boolean;
  onClick: () => void;
  last?: boolean;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      onClick={onClick}
      className={cn(
        "flex w-full items-center gap-[9px] px-3.5 py-2.5 text-left transition-colors hover:bg-foreground/[0.03]",
        !last && "border-b border-[var(--panel-div)]",
      )}
    >
      <Check className={cn("size-3.5 shrink-0 text-accent", selected ? "opacity-100" : "opacity-0")} strokeWidth={3} />
      <span
        className={cn(
          "min-w-0 flex-1 truncate text-[12.5px]",
          selected ? "font-bold text-foreground" : "font-medium text-foreground/80",
        )}
      >
        {option.label}
      </span>
      <span className="shrink-0 text-[11px] font-semibold tabular-nums text-muted-foreground">{option.count}</span>
    </button>
  );
}

/**
 * DESKTOP: o segmento que fica ANTES do "+", na linha da busca. Sem escolha
 * mostra "Todos os serviços"; com escolha vira o chip rosa com o nome.
 * No celular ele some — a mesma escolha é a primeira linha do menu Filtros.
 */
export function SituationFilterSegment({
  options,
  value,
  onChange,
}: {
  options: SituationOption[];
  value: string | null;
  onChange: (next: string | null) => void;
}) {
  const [open, setOpen] = useRestorableState("ServiceSituationUi:SituationFilterSegment:open", false, { perInstance: true });
  const current = options.find((o) => o.id === value) ?? null;
  const label = current?.label ?? "Todos os serviços";
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          title="Filtrar por situação"
          aria-label={`Situação: ${label}`}
          data-action-wide
          className={`${ACTION_SEGMENT} ${ACTION_BUTTON_TONE} max-md:hidden md:w-auto md:gap-1.5 md:px-3`}
        >
          <Layers className={ACTION_ICON_LABELED} />
          {value ? (
            <span className="max-w-[160px] truncate rounded-full bg-accent/[0.14] px-[9px] py-[3px] text-[11px] font-bold text-accent">
              {label}
            </span>
          ) : (
            <span className={ACTION_LABEL}>Todos os serviços</span>
          )}
        </button>
      </PopoverTrigger>
      <FitPopoverContent
        align="end"
        sideOffset={FILTER_PANEL_OFFSET}
        className={FILTER_PANEL_CLASS}
        onOpenAutoFocus={(e) => e.preventDefault()}
      >
        <FilterScreenHeader icon={Layers} title="Situação" />
        {options.map((o, i) => (
          <SituationOptionRow
            key={o.id ?? "all"}
            option={o}
            selected={o.id === value}
            last={i === options.length - 1}
            onClick={() => {
              onChange(o.id);
              setOpen(false);
            }}
          />
        ))}
      </FitPopoverContent>
    </Popover>
  );
}

/* ------------------------------------------------------------------------ */
/* O "+" da aba Serviços                                                     */
/* ------------------------------------------------------------------------ */

const CATEGORY_OF: Record<string, RecordCategory> = {
  maintenance: "maintenance",
  damage: "damage",
};

export function NewServiceButton() {
  const ownerId = useImpersonation().impersonation?.userId ?? null;
  const qc = useQueryClient();
  const canCreateCleaning = useCanCreateCleaning();
  const listFn = useServerFn(listServiceSituations);
  const createFn = useServerFn(createServiceSituation);
  const updateFn = useServerFn(updateServiceSituation);
  const deleteFn = useServerFn(deleteServiceSituation);

  const [pickerOpen, setPickerOpen] = useRestorableState("ServiceSituationUi:NewServiceButton:pickerOpen", false, { perInstance: true });
  const [form, setForm] = useState<{ initial: ServiceSituation | null } | null>(null);
  const [saving, setSaving] = useState(false);
  const [cleaningOpen, setCleaningOpen] = useRestorableState("ServiceSituationUi:NewServiceButton:cleaningOpen", false, { perInstance: true });
  const [trail, setTrail] = useState<ServiceSituation | null>(null);
  const [serviceTrail, setServiceTrail] = useState<ServiceSituation | null>(null);

  const q = useQuery({
    queryKey: ["service-situations", ownerId],
    queryFn: () => listFn({ data: { ownerId } }),
    enabled: pickerOpen,
    staleTime: 30_000,
  });
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ["service-situations"] });
    void qc.invalidateQueries({ queryKey: ["dash-service-extras"] });
  };

  async function submitForm(v: { name: string; detail: string }) {
    if (!form) return;
    setSaving(true);
    try {
      if (form.initial) {
        await updateFn({ data: { ownerId, id: form.initial.id, name: v.name, detail: v.detail || null } });
        toast.success("Situação atualizada.");
      } else {
        await createFn({ data: { ownerId, name: v.name, detail: v.detail || null } });
        toast.success("Situação criada.");
      }
      refresh();
      markDialogHandoff();
      setForm(null);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível salvar a situação.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <button
        type="button"
        title="Novo serviço"
        aria-label="Novo serviço"
        onClick={() => setPickerOpen(true)}
        className={`${ACTION_SEGMENT} text-accent`}
      >
        <Plus className={ACTION_ICON} />
        <span className="lg:hidden">Serviço</span>
      </button>

      <SituationPickerDialog
        open={pickerOpen}
        onOpenChange={setPickerOpen}
        form={form}
        formBusy={saving}
        onSubmitForm={(v) => void submitForm(v)}
        onCloseForm={() => {
          markDialogHandoff();
          setForm(null);
        }}
        situations={q.data?.situations ?? []}
        loading={q.isLoading}
        canCreateCleaning={canCreateCleaning}
        onPick={(s) => {
          markDialogHandoff();
          setPickerOpen(false);
          if (s.id === "cleaning") setCleaningOpen(true);
          // Com permissão de dinheiro: a trilha completa (imóvel/reserva →
          // prestador → data → valor). Sem ela, o registro simples de sempre.
          else if (canCreateCleaning) setServiceTrail(s);
          else setTrail(s);
        }}
        onAdd={() => {
          markDialogHandoff();
          setForm({ initial: null });
        }}
        onEdit={(s) => {
          markDialogHandoff();
          setForm({ initial: s });
        }}
        onDelete={async (s) => {
          try {
            await deleteFn({ data: { ownerId, id: s.id } });
            toast.success(`Situação “${s.name}” excluída.`);
            refresh();
          } catch (e) {
            toast.error(e instanceof Error ? e.message : "Não foi possível excluir a situação.");
            throw e;
          }
        }}
      />

      {/* "Limpeza" cai no passo 1 de "Nova limpeza". */}
      <ManualCleaningHost open={cleaningOpen} onOpenChange={setCleaningOpen} />

      {/* Manutenção, Danos, Outro e as criadas pelo usuário: a MESMA trilha da
          Nova limpeza (sem a pergunta de tipo), que termina criando o serviço. */}
      {serviceTrail && (
        <ManualCleaningHost
          key={serviceTrail.id}
          open
          onOpenChange={(v) => !v && setServiceTrail(null)}
          situation={{ id: serviceTrail.id, name: serviceTrail.name }}
        />
      )}

      {trail && (
        <ServiceRecordTrail
          situation={trail}
          ownerId={ownerId}
          onClose={() => setTrail(null)}
          onSaved={() => {
            for (const k of ["account-records", "reservation-records", "dash-tasks", "dash-service-extras"]) {
              void qc.invalidateQueries({ queryKey: [k] });
            }
          }}
        />
      )}
    </>
  );
}

/**
 * As duas perguntas que faltam depois da situação (a categoria já é a da
 * situação): vincular a imóvel ou reserva, e qual. Em seguida abre a folha
 * "Nova situação" de sempre — mídias, título, descrição, ditado e fila de envio
 * em segundo plano são os mesmos.
 */
export function ServiceRecordTrail({
  situation,
  ownerId,
  onClose,
  onSaved,
}: {
  situation: ServiceSituation;
  ownerId: string | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const optionsFn = useServerFn(getNewRecordOptions);
  const [step, setStep] = useRestorableState("ServiceSituationUi:ServiceRecordTrail:step", 1, { perInstance: true });
  const [link, setLink] = useRestorableState<"imovel" | "reserva" | null>("ServiceSituationUi:ServiceRecordTrail:link", null, { perInstance: true });
  const [propertyId, setPropertyId] = useRestorableState<string | null>("ServiceSituationUi:ServiceRecordTrail:propertyId", null, { perInstance: true });
  const [reservationId, setReservationId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [sheet, setSheet] = useRestorableState<{ propertyId: string; reservationId: string | null } | null>("ServiceSituationUi:ServiceRecordTrail:sheet", null, { perInstance: true });

  const q = useQuery({
    queryKey: ["new-record-options", ownerId],
    queryFn: () => optionsFn({ data: { ownerId } }),
    staleTime: 60_000,
  });
  const properties = q.data?.properties ?? [];
  const reservations = q.data?.reservations ?? [];
  const property = properties.find((p) => p.id === propertyId) ?? null;
  const reservation = reservations.find((r) => r.id === reservationId) ?? null;
  const propName = (id: string) => properties.find((p) => p.id === id)?.name ?? "Imóvel";
  const resLabel = (r: { label: string; checkin: string; checkout: string | null }) =>
    `${r.label || "Reserva"} · ${ddmm(r.checkin)} → ${ddmm(r.checkout)}`;

  const sq = norm(search.trim());
  const shownProps = sq
    ? properties.filter((p) => norm(`${p.name} ${p.ownerName ?? ""}`).includes(sq))
    : properties;
  const shownRes = sq
    ? reservations.filter((r) => norm(`${r.label} ${propName(r.propertyId)}`).includes(sq))
    : reservations;

  // Fotos (H5.2 Onda 1H): UMA consulta com os imóveis da lista do passo 2 já filtrada pela busca.
  const coverIdsKey = (() => {
    const ids = new Set<string>();
    // Com a folha aberta o painel fecha (open={!sheet}): a lista não precisa mais de foto.
    if (step === 2 && !sheet) {
      if (link === "imovel") for (const p of shownProps) ids.add(p.id);
      if (link === "reserva") for (const r of shownRes) ids.add(r.propertyId);
    }
    return Array.from(ids).sort().join(",");
  })();
  const covers = usePropertyCovers(useMemo(() => (coverIdsKey ? coverIdsKey.split(",") : []), [coverIdsKey]));
  const photoOf = (id: string | null | undefined) => (id ? (covers.get(id)?.url ?? null) : null);

  const answered = [!!link, link === "reserva" ? !!reservation : !!property];
  const answers = [
    link === "imovel" ? "Imóvel" : link === "reserva" ? "Reserva" : undefined,
    link === "reserva" ? (reservation ? resLabel(reservation) : undefined) : property?.name,
  ];
  const question2 = link === "reserva" ? "Qual reserva?" : link === "imovel" ? "Qual imóvel?" : "Qual imóvel ou reserva?";
  const ready = answered.every(Boolean);

  const category: RecordCategory = CATEGORY_OF[situation.id] ?? "other";
  const sheetProperty = sheet ? properties.find((p) => p.id === sheet.propertyId) : null;
  const sheetReservation = sheet?.reservationId ? reservations.find((r) => r.id === sheet.reservationId) : null;

  const pick = (pid: string, rid: string | null) => {
    setPropertyId(pid);
    setReservationId(rid);
    setSearch("");
    setStep(2);
  };

  return (
    <>
      <TrailDialog
        open={!sheet}
        onOpenChange={(v) => !v && onClose()}
        title={`Novo serviço · ${situation.name}`}
        progress=""
        onBack={step > 1 ? () => setStep(step - 1) : undefined}
        footer={
          <button
            type="button"
            disabled={!ready}
            onClick={() => {
              if (!property) return;
              // Deixa a situação pronta: o registro que sair da folha a leva junto.
              armarSituacao(property.id, situation.id);
              markDialogHandoff();
              setSheet({ propertyId: property.id, reservationId });
            }}
            className="ds-surface inline-flex h-10 w-full items-center justify-center gap-1.5 bg-gradient-to-br from-brand-purple to-brand-magenta px-2 text-[13px] font-bold text-white disabled:opacity-40"
          >
            <span className="truncate">Continuar</span>
          </button>
        }
      >
        <ol className="flex flex-col">
          <Step n={1} active={step === 1} done={answered[0]} question="Vincular a um imóvel ou a uma reserva?" answer={answers[0]} onReopen={() => setStep(1)}>
            <div role="radiogroup" className="flex gap-1.5">
              <Choice
                icon={Home}
                title="Imóvel"
                sub="Sem hóspede, só o imóvel"
                selected={link === "imovel"}
                onClick={() => {
                  if (link !== "imovel") {
                    setReservationId(null);
                    if (link) setPropertyId(null);
                  }
                  setLink("imovel");
                  setSearch("");
                  setStep(2);
                }}
              />
              <Choice
                icon={CalendarCheck}
                title="Reserva"
                sub="Ligado a uma estadia"
                selected={link === "reserva"}
                onClick={() => {
                  if (link !== "reserva") {
                    setReservationId(null);
                    setPropertyId(null);
                  }
                  setLink("reserva");
                  setSearch("");
                  setStep(2);
                }}
              />
            </div>
          </Step>
          <Step n={2} bleed active={step === 2} done={answered[1]} last question={question2} answer={answers[1]} onReopen={() => answered[0] && setStep(2)}>
            {link === "reserva" ? (
              <PickList
                  cards
                search={search}
                onSearch={setSearch}
                placeholder="Buscar hóspede ou imóvel…"
                empty={q.isLoading ? "Carregando…" : q.isError ? "Não foi possível carregar as reservas." : shownRes.length === 0 ? "Nenhuma reserva encontrada." : null}
              >
                {shownRes.map((r, i) => {
                  const p = properties.find((x) => x.id === r.propertyId);
                  return (
                    <PropertyPickRow
                      key={r.id}
                      name={propName(r.propertyId)}
                      photoUrl={photoOf(p?.id)}
                      ownerName={p?.ownerName}
                      ownerPhone={p?.ownerPhone}
                      ownerPhoneCountry={p?.ownerPhoneCountry}
                      city={p?.city}
                      address={p?.address}
                      mapsUrl={p?.mapsUrl}
                      garageMapsUrl={p?.garageMapsUrl}
                      lines={[
                        { icon: "user", text: r.label || "Reserva" },
                        { icon: "calendar", text: `${ddmm(r.checkin)} → ${ddmm(r.checkout)}` },
                      ]}
                      selected={r.id === reservationId}
                      onClick={() => pick(r.propertyId, r.id)}
                      last={i === shownRes.length - 1}
                    />
                  );
                })}
              </PickList>
            ) : (
              <PickList
                  cards
                search={search}
                onSearch={setSearch}
                placeholder="Buscar imóvel ou proprietário…"
                empty={q.isLoading ? "Carregando…" : q.isError ? "Não foi possível carregar os imóveis." : shownProps.length === 0 ? "Nenhum imóvel encontrado." : null}
              >
                {shownProps.map((p, i) => (
                  <PropertyPickRow
                    key={p.id}
                    name={p.name}
                    photoUrl={photoOf(p.id)}
                    ownerName={p.ownerName}
                    ownerPhone={p.ownerPhone}
                    ownerPhoneCountry={p.ownerPhoneCountry}
                    city={p.city}
                    address={p.address}
                    mapsUrl={p.mapsUrl}
                    garageMapsUrl={p.garageMapsUrl}
                    selected={p.id === propertyId}
                    onClick={() => pick(p.id, null)}
                    last={i === shownProps.length - 1}
                  />
                ))}
              </PickList>
            )}
          </Step>
        </ol>
      </TrailDialog>

      {sheet && (
        <RecordSituationSheet
          open
          onOpenChange={(v) => {
            if (!v) {
              // Fechou sem registrar: a situação armada não vale mais.
              desarmarSituacao(sheet.propertyId);
              setSheet(null);
              onClose();
            }
          }}
          propertyId={sheet.propertyId}
          propertyLabel={sheetProperty?.name ?? "Imóvel"}
          owner={
            sheetProperty
              ? { name: sheetProperty.ownerName, phone: sheetProperty.ownerPhone, country: sheetProperty.ownerPhoneCountry }
              : null
          }
          contextLine={[situation.name, sheetReservation ? resLabel(sheetReservation) : null].filter(Boolean).join(" · ")}
          target={sheet.reservationId ? { reservationId: sheet.reservationId } : {}}
          cardMode={null}
          category={category}
          initial={null}
          initialTitle=""
          onSaved={onSaved}
        />
      )}
    </>
  );
}
