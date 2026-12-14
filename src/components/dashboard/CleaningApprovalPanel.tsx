import { useQuery, useQueryClient, type QueryKey } from "@tanstack/react-query";
import { cn } from "@/lib/utils";
import { TELA_CHEIA_CLASS } from "@/lib/tela-cheia";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useState } from "react";
import { ClipboardCheck } from "lucide-react";
import { InfoTip } from "@/components/ds/InfoTitle";
import { toast } from "sonner";
import { FinanceEntryDetail } from "@/components/dashboard/FinanceEntryDetail";
import { FINANCE_WINDOW_CLASS } from "@/components/dashboard/wide-window";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { WINDOW_HEADER_CLASS, WINDOW_SUBTITLE_CLASS, WINDOW_TITLE_CLASS } from "./window-header";
import { OwnerLine } from "@/components/dashboard/OwnerLine";
import { PANEL_SHELL, PanelHeading, CountPill } from "@/components/dashboard/panel-chrome";
import { notifyAction } from "@/components/UndoActionBar";
import {
  decideCleaningApproval,
  listCleaningApprovals,
  undoCleaningDecision,
  type CleaningApprovalItem,
} from "@/lib/cleaning-approval.functions";
import type { CleaningDayItem, CleaningDailyPoint } from "@/lib/dashboard.functions";
import { useRestorableState } from "@/lib/window-restore";
import { RelDayTime } from "@/lib/relative-day";

/**
 * "LIMPEZAS COMPLETAS PARA APROVAR" — aba Limpeza (mockup aprovado,
 * 17/09/2026: bloco com borda de luz, mesma linguagem do bloco de atenção dos
 * Registros, em âmbar porque aqui é espera e não problema).
 *
 * Aparece só quando existe completa pendente. Quem pode aprovar vê os dois
 * botões; os demais (ex.: o prestador que concluiu) veem a mesma lista com a
 * etiqueta "Aguardando aprovação", para saber que o pedido chegou.
 */

export const CLEANING_APPROVALS_KEY = "dash-cleaning-approvals";

function brl(cents: number | null): string {
  if (cents == null) return "—";
  return (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

/** "Hoje · 14:20 · por Fulana" — dia relativo em negrito (módulo canônico `@/lib/relative-day`), fuso de São Paulo. */
function ApprovalMeta({ item }: { item: CleaningApprovalItem }) {
  const by = item.doneByName ? `por ${item.doneByName}` : null;
  if (!item.concludedAt && !by) return null;
  return (
    <>
      {item.concludedAt ? <RelDayTime iso={item.concludedAt} /> : null}
      {item.concludedAt && by ? " · " : null}
      {by}
    </>
  );
}

export function CleaningApprovalPanel({
  ownerId,
  propertyIds,
  enabled,
}: {
  ownerId: string | null;
  propertyIds?: string[];
  enabled: boolean;
}) {
  const listFn = useServerFn(listCleaningApprovals);
  const decideFn = useServerFn(decideCleaningApproval);
  const undoFn = useServerFn(undoCleaningDecision);
  const qc = useQueryClient();
  /* Janela "Aprovação de limpezas" (mockups det-lanc-d/e): lista e detalhe na MESMA janela.
     Tocar num cartão abre direto o detalhe; "Voltar" mostra a lista com o cartão tocado em destaque. */
  const [win, setWin] = useRestorableState<{ focusId: string; detail: CleaningApprovalItem | null } | null>(
    "aprov:win",
    null,
  );
  const openItem = win?.detail ?? null;
  /* "‹ Voltar" de uma subtela do lançamento (Detalhes da Reserva) volta para o lançamento. */
  const [subBack, setSubBack] = useState<(() => void) | null>(null);
  useEffect(() => setSubBack(null), [openItem?.id]);

  const q = useQuery({
    queryKey: [CLEANING_APPROVALS_KEY, ownerId ?? "self", propertyIds?.join(",") ?? ""],
    queryFn: () => listFn({ data: { ownerId, propertyIds } }),
    staleTime: 30_000,
    refetchInterval: 30_000,
    refetchOnWindowFocus: true,
    enabled,
  });

  /**
   * RESPOSTA INSTANTÂNEA (pedido explícito, 17/09/2026, com print: "cliquei
   * em 'normal' e ele ficou carregando... as respostas de QUALQUER ação
   * precisam ser INSTANTÂNEAS").
   *
   * O clique já mexe na tela: o item sai do bloco e os cards de cima mudam
   * na hora (otimista). O servidor confirma em segundo plano; se ele falhar
   * — ou não responder em 15s — tudo volta como estava e aparece o erro.
   * Nada de botão girando: não existe mais estado de "carregando" aqui.
   * Os outros usuários recebem pelo canal ao vivo do dashboard.
   */
  function decide(it: CleaningApprovalItem, decision: "approve" | "normal") {
    const snapshots: Array<[QueryKey, unknown]> = [
      ...qc.getQueriesData({ queryKey: [CLEANING_APPROVALS_KEY] }),
      ...qc.getQueriesData({ queryKey: ["dash-cleaning-stats"] }),
    ];
    void qc.cancelQueries({ queryKey: [CLEANING_APPROVALS_KEY] });
    void qc.cancelQueries({ queryKey: ["dash-cleaning-stats"] });
    applyOptimistic(qc, it, decision);

    const request = withTimeout(decideFn({ data: { id: it.id, decision, ownerId } }), 15_000);
    request
      .catch((err) => {
        for (const [key, data] of snapshots) qc.setQueryData(key, data);
        toast.error(err instanceof Error ? err.message : "Não foi possível registrar a decisão.");
      })
      .finally(() => {
        void qc.invalidateQueries({ queryKey: [CLEANING_APPROVALS_KEY] });
        void qc.invalidateQueries({ queryKey: ["dash-cleaning-stats"] });
      });

    notifyAction(
      decision === "approve"
        ? "Limpeza completa aprovada — já entrou no custo."
        : "Registrada como limpeza normal.",
      () => {
        for (const [key, data] of snapshots) qc.setQueryData(key, data);
        void request
          .then(() => withTimeout(undoFn({ data: { id: it.id, ownerId } }), 15_000))
          .catch((err) => {
            toast.error(err instanceof Error ? err.message : "Não foi possível desfazer.");
          })
          .finally(() => {
            void qc.invalidateQueries({ queryKey: [CLEANING_APPROVALS_KEY] });
            void qc.invalidateQueries({ queryKey: ["dash-cleaning-stats"] });
          });
      },
    );
  }

  const items = q.data?.items ?? [];
  if (items.length === 0) return null;
  const canApprove = q.data?.canApprove === true;

  return (
    /* PADRÃO "PRESENÇA" (18/09/2026): era uma moldura âmbar inteira — borda,
       fundo tingido, ícone e contagem, tudo da mesma cor. Virou um card
       normal com um FIO âmbar na aresta de cima e o cabeçalho de bloco
       comum às três abas (`PanelHeading`). Continua sendo a primeira coisa
       que se vê depois dos números, sem ser a mais barulhenta. */
    <section
      aria-label="Limpezas a aprovar"
      /* Sem `mt-1.5`: o respiro vem do `ds-stack` da aba (regra de
         18/09/2026, ver `styles.css`). */
      className={`${PANEL_SHELL} px-1.5 pb-1.5 pt-3`}
    >
      <span
        aria-hidden
        className="absolute inset-x-3 top-0 h-[2px] rounded-b-[3px] bg-gradient-to-r from-warning to-transparent"
      />
      {/* Título curto + explicação no "i" à direita (regra do titular, 13–14/12/2026, sistema inteiro); ícone no
          quadradinho de fundo suave igual ao das colunas do Kanban (diferente do "i"). */}
      <PanelHeading
        title="Limpezas a Aprovar"
        dot={
          <span className="ds-atencao grid size-[30px] shrink-0 place-items-center rounded-[9px] bg-warning/15 text-warning">
            <ClipboardCheck className="size-[14px]" strokeWidth={2} />
          </span>
        }
        afterTitle={
          <InfoTip className="ml-0 size-[13px]" iconClassName="size-[13px]" align="start" label="Mais informações sobre as limpezas a aprovar">
            {canApprove
              ? "Só entram no custo depois de aprovadas. “Foi normal” registra com o valor da limpeza normal."
              : "Só entram no custo depois que o gestor aprovar."}
          </InfoTip>
        }
        right={<CountPill>{items.length}</CountPill>}
        className="mb-1 px-1.5"
      />
      <div className="grid gap-1.5 lg:grid-cols-2">
        {items.map((it) => (
          <ApprovalRow
            key={it.id}
            item={it}
            canApprove={canApprove}
            onDecide={(decision) => decide(it, decision)}
            onOpen={() => setWin({ focusId: it.id, detail: it })}
          />
        ))}
      </div>
      {/* Janela "Aprovação de limpezas" (mockups det-lanc-d/e de 12/11/2026). */}
      <Dialog open={!!win && items.length > 0} onOpenChange={(v) => !v && setWin(null)}>
        <DialogContent
          aria-describedby={undefined}
          className={cn(FINANCE_WINDOW_CLASS, TELA_CHEIA_CLASS)}
          onBack={subBack ?? (openItem ? () => setWin((w) => (w ? { ...w, detail: null } : w)) : undefined)}
        >
          {openItem ? (
            <FinanceEntryDetail
              key={openItem.id}
              onSubBack={(fn) => setSubBack(() => fn)}
              entry={{
                kind: "cleaning",
                item: {
                  id: openItem.id,
                  date: "",
                  propertyId: openItem.propertyId,
                  propertyName: openItem.propertyName,
                  ownerName: openItem.ownerName,
                  ownerPhone: openItem.ownerPhone,
                  ownerPhoneCountry: openItem.ownerPhoneCountry,
                  cleaningType: "completa",
                  priceCents: openItem.priceCents,
                  pending: true,
                  concludedAt: openItem.concludedAt,
                  doneByName: openItem.doneByName,
                  logId: openItem.logId,
                  reservationId: openItem.reservationId,
                },
              }}
              onNavigate={() => setWin(null)}
              approval={{
                normalPriceCents: openItem.normalPriceCents,
                footer: canApprove ? (
                  <DecisionButtons
                    onDecide={(decision) => {
                      decide(openItem, decision);
                      setWin((w) => (w ? { ...w, detail: null } : w));
                    }}
                  />
                ) : (
                  <p className="ds-atencao text-center text-[10.5px] font-extrabold uppercase tracking-[0.1em]">
                    Aguardando aprovação
                  </p>
                ),
              }}
            />
          ) : (
            <div className="flex min-h-0 flex-col">
              <div className={WINDOW_HEADER_CLASS}>
                <DialogTitle className={WINDOW_TITLE_CLASS}>Aprovação de limpezas</DialogTitle>
                <p className={WINDOW_SUBTITLE_CLASS}>
                  {items.length === 1
                    ? "1 limpeza aguardando aprovação"
                    : `${items.length} limpezas aguardando aprovação`}
                </p>
              </div>
              <div className="min-h-0 flex-1 overflow-y-auto pb-2.5">
                {items.map((it) => (
                  <ApprovalWindowRow
                    key={it.id}
                    item={it}
                    focused={win?.focusId === it.id}
                    canApprove={canApprove}
                    onOpen={() => setWin({ focusId: it.id, detail: it })}
                    onDecide={(decision) => decide(it, decision)}
                  />
                ))}
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </section>
  );
}

function ApprovalRow({
  item,
  canApprove,
  onDecide,
  onOpen,
}: {
  item: CleaningApprovalItem;
  canApprove: boolean;
  onDecide: (decision: "approve" | "normal") => void;
  onOpen: () => void;
}) {
  const meta = item.concludedAt || item.doneByName ? <ApprovalMeta item={item} /> : null;
  return (
    <div className="flex flex-col gap-2.5 rounded-[10px] bg-foreground/[0.04] p-3">
      <div
        role="button"
        tabIndex={0}
        aria-label={`Detalhes da limpeza de ${item.propertyName}`}
        className="flex cursor-pointer justify-between gap-2.5 active:bg-foreground/[0.04]"
        onClick={(e) => {
          // A própria linha agora é role=button: o guarda só ignora controles DENTRO dela.
          const hit = (e.target as HTMLElement).closest("button, a, input, [role=button]");
          if (hit && hit !== e.currentTarget) return;
          onOpen();
        }}
        onKeyDown={(e) => {
          // Só a própria linha: Enter/Espaço num botão de dentro não pode abrir a linha também.
          if (e.target !== e.currentTarget) return;
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            onOpen();
          }
        }}
      >
        <div className="min-w-0">
          {/* Regra global (29/10/2026): título do imóvel primeiro, proprietário + chat logo abaixo; título em 1 linha. */}
          {/* Nome do imóvel SEMPRE em 1 linha com reticências (titular, 14/12/2026). */}
          <p className="ds-card-title truncate">{item.propertyName}</p>
          <OwnerLine
            name={item.ownerName}
            phone={item.ownerPhone}
            country={item.ownerPhoneCountry}
            phonePosition="adjacent"
          />
          {meta && <p className="mt-0.5 truncate text-[11px] text-muted-foreground">{meta}</p>}
        </div>
        <div className="shrink-0 text-right">
          <p className="font-display text-[15px] font-bold tabular-nums">{brl(item.priceCents)}</p>
          {item.normalPriceCents != null && (
            <p className="mt-0.5 text-[10px] text-muted-foreground">
              normal: {brl(item.normalPriceCents)}
            </p>
          )}
        </div>
      </div>
      {canApprove ? (
        <DecisionButtons onDecide={onDecide} />
      ) : (
        <p className="ds-atencao text-[10.5px] font-extrabold uppercase tracking-[0.1em]">
          Aguardando aprovação
        </p>
      )}
    </div>
  );
}

/** "Foi normal" / "Aprovar completa" (mockups det-lanc-d/e: 40px, cantos de 8px, gap de 6px). */
function DecisionButtons({ onDecide }: { onDecide: (decision: "approve" | "normal") => void }) {
  return (
    <div className="grid grid-cols-2 gap-1.5">
      <button
        type="button"
        onClick={() => onDecide("normal")}
        className="h-10 rounded-lg text-[12.5px] font-bold shadow-[inset_0_0_0_1px_color-mix(in_oklab,var(--foreground)_16%,transparent)] transition-colors hover:bg-secondary/50 active:scale-[0.98]"
      >
        Foi normal
      </button>
      <button
        type="button"
        onClick={() => onDecide("approve")}
        className="flex h-10 items-center justify-center rounded-lg bg-gradient-to-br from-brand-purple to-brand-magenta text-[12.5px] font-bold text-white transition-opacity hover:opacity-90 active:scale-[0.98]"
      >
        Aprovar completa
      </button>
    </div>
  );
}

/** Cartão da janela "Aprovação de limpezas" (mockup det-lanc-d): o tocado fica em destaque. */
function ApprovalWindowRow({
  item,
  focused,
  canApprove,
  onOpen,
  onDecide,
}: {
  item: CleaningApprovalItem;
  focused: boolean;
  canApprove: boolean;
  onOpen: () => void;
  onDecide: (decision: "approve" | "normal") => void;
}) {
  const meta = item.concludedAt || item.doneByName ? <ApprovalMeta item={item} /> : null;
  return (
    <div
      className={`relative border-t border-foreground/[0.08] px-[18px] py-3 ${
        focused ? "bg-foreground/[0.07] shadow-[inset_2px_0_0_var(--color-brand-purple)]" : ""
      }`}
    >
      <div
        role="button"
        tabIndex={0}
        aria-label={`Detalhes da limpeza de ${item.propertyName}`}
        className="flex cursor-pointer justify-between gap-2.5"
        onClick={(e) => {
          // A própria linha agora é role=button: o guarda só ignora controles DENTRO dela.
          const hit = (e.target as HTMLElement).closest("button, a, input, [role=button]");
          if (hit && hit !== e.currentTarget) return;
          onOpen();
        }}
        onKeyDown={(e) => {
          // Só a própria linha: Enter/Espaço num botão de dentro não pode abrir a linha também.
          if (e.target !== e.currentTarget) return;
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            onOpen();
          }
        }}
      >
        <div className="min-w-0">
          <p className="ds-card-title break-words leading-[1.25]">{item.propertyName}</p>
          <OwnerLine
            name={item.ownerName}
            phone={item.ownerPhone}
            country={item.ownerPhoneCountry}
            phonePosition="adjacent"
            size={15}
            className="mt-[3px] !text-[13px]"
          />
          {meta ? <p className="mt-[3px] text-[11.5px] text-muted-foreground">{meta}</p> : null}
        </div>
        <div className="shrink-0 text-right">
          <p className="font-display text-[15px] font-extrabold tabular-nums">
            {brl(item.priceCents)}
          </p>
          {item.normalPriceCents != null ? (
            <p className="text-[10.5px] text-muted-foreground">
              normal: {brl(item.normalPriceCents)}
            </p>
          ) : null}
        </div>
      </div>
      <div className="mt-2.5">
        {canApprove ? (
          <DecisionButtons onDecide={onDecide} />
        ) : (
          <p className="ds-atencao text-[10.5px] font-extrabold uppercase tracking-[0.1em]">
            Aguardando aprovação
          </p>
        )}
      </div>
    </div>
  );
}

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const t = setTimeout(
      () => reject(new Error("O servidor demorou para responder. Tente de novo.")),
      ms,
    );
    p.then(
      (v) => {
        clearTimeout(t);
        resolve(v);
      },
      (e) => {
        clearTimeout(t);
        reject(e);
      },
    );
  });
}

/** Dia local (São Paulo, UTC-3 fixo) de um instante — mesma regra do servidor. */
function spDate(iso: string): string {
  return new Date(new Date(iso).getTime() - 3 * 3600_000).toISOString().slice(0, 10);
}

type StatsData = {
  cleaningsDone: number;
  totalCents: number;
  daily: CleaningDailyPoint[];
  pendingApproval: { count: number; totalCents: number };
  items: CleaningDayItem[];
};

/** O efeito da decisão, aplicado direto no cache — o que o servidor vai
 * devolver na próxima leitura. */
function applyOptimistic(
  qc: ReturnType<typeof useQueryClient>,
  it: CleaningApprovalItem,
  decision: "approve" | "normal",
) {
  qc.setQueriesData<{ canApprove: boolean; items: CleaningApprovalItem[] }>(
    { queryKey: [CLEANING_APPROVALS_KEY] },
    (old) => (old ? { ...old, items: old.items.filter((x) => x.id !== it.id) } : old),
  );
  const cents = (decision === "approve" ? it.priceCents : it.normalPriceCents) ?? 0;
  const day = it.concludedAt ? spDate(it.concludedAt) : null;
  for (const [key, data] of qc.getQueriesData<StatsData>({ queryKey: ["dash-cleaning-stats"] })) {
    if (!data) continue;
    const start = String(key[2] ?? "");
    const end = String(key[3] ?? "");
    const inRange = !!day && day >= start && day <= end;
    if (!inRange) continue;
    qc.setQueryData<StatsData>(key, {
      ...data,
      cleaningsDone: data.cleaningsDone + 1,
      totalCents: data.totalCents + cents,
      pendingApproval: {
        count: Math.max(0, data.pendingApproval.count - 1),
        totalCents: Math.max(0, data.pendingApproval.totalCents - (it.priceCents ?? 0)),
      },
      daily: data.daily.map((p) =>
        p.date === day ? { ...p, count: p.count + 1, totalCents: p.totalCents + cents } : p,
      ),
      items: (data.items ?? []).map((x) =>
        x.id === it.id
          ? {
              ...x,
              pending: false,
              cleaningType: decision === "approve" ? "completa" : "normal",
              priceCents: cents,
            }
          : x,
      ),
    });
  }
}
