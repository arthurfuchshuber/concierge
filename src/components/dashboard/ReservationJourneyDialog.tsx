/**
 * O HISTÓRICO DA RESERVA — layout "Opção C · foco no agora" (mockups aprovados no canvas, 31/10/2026),
 * implementado fielmente:
 *
 *   · CAPA fixa de 140 px com a foto do imóvel levemente desfocada (blur 1,5 px, 90% de brilho), etiqueta
 *     "HISTÓRICO DA RESERVA", título 14 px negrito e o nome do proprietário (chat) no MESMO bloco; X sólido;
 *   · LINHA DE ETAPAS (Reserva · Check-in · Estadia · Check-out · Limpeza) com a etapa atual destacada;
 *   · CARTÃO DO MOMENTO (faixa lateral na cor do status): título + "desde/chegada em" alinhados pelo topo,
 *     subtítulo (previsão em âmbar, tocável para editar) e as linhas Hóspede (chat à esquerda) · Período ·
 *     Recebido · Comissão — linhas de no mínimo 21 px, 6 px entre elas, sem divisórias. Em limpeza traz Tipo/Valor/Prestador e a
 *     fileira de ações padrão (Finalizar Limpeza + quadrados 28 px). Cancelada: valores apagados e riscados;
 *   · HISTÓRICO enxuto, do mais recente para o mais antigo (data alinhada ao topo do título), etiquetas
 *     REGISTRO / PENDÊNCIA / PREVISÃO / LIMPEZA; registros e pendências abrem ao tocar;
 *   · tudo rola junto abaixo da capa (anticorte global das janelas), altura automática até 90% da tela.
 */
import { cn } from "@/lib/utils";
import { RelDay, RelDayTime, dayIsoOf, formatDayShortBR, relativeDayWord } from "@/lib/relative-day";
import { TELA_CHEIA_CLASS } from "@/lib/tela-cheia";
import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Check, Loader2, X } from "lucide-react";
import { Dialog, DialogContent, DialogDescription } from "@/components/ui/dialog";
import { PropertyCover } from "@/components/ds/PropertyCover";
import { usePropertyCoverSets } from "@/hooks/usePropertyCovers";
import { OwnerLine } from "@/components/dashboard/OwnerLine";
import {
  getReservationJourney,
  type JourneyActivity,
  type JourneyActor,
  type JourneyStep,
} from "@/lib/reservation-journey.functions";

/** "15/10/2026 às 14:32" no fuso de São Paulo. */
function fmtFull(iso: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  const p = new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(d);
  const g = (t: string) => p.find((x) => x.type === t)?.value ?? "";
  return `${g("day")}/${g("month")}/${g("year")} às ${g("hour")}:${g("minute")}`;
}

/** "Hoje às 14:32" (palavra em negrito, janela de ±2 dias) ou "15/10/2026 às 14:32" — fuso de São Paulo. */
function FullWhen({ iso }: { iso: string | null }) {
  const full = fmtFull(iso);
  if (!full) return null;
  const word = relativeDayWord(dayIsoOf(iso));
  if (!word) return <>{full}</>;
  return (
    <>
      <strong className="font-bold">{word}</strong>
      {full.slice(full.indexOf(" às "))}
    </>
  );
}

type TimelineEntry =
  | { kind: "step"; step: JourneyStep }
  | { kind: "activity"; item: JourneyActivity };

/**
 * Junta passos e ações numa ordem só. Passos mantêm a sequência original; cada
 * ação entra antes do primeiro passo JÁ DATADO que aconteceu depois dela (ou,
 * se nenhum, logo após o último passo feito — antes dos pendentes). Ações da
 * mesma hora mantêm a ordem em que o servidor as mandou, invertida para
 * cronológica (o servidor manda a mais recente primeiro).
 */
function mergeTimeline(steps: JourneyStep[], activity: JourneyActivity[]): TimelineEntry[] {
  const ts = (iso: string | null) => (iso ? new Date(iso).getTime() : NaN);
  const acts = [...activity].reverse().sort((a, b) => ts(a.at) - ts(b.at) || 0);
  const out: TimelineEntry[] = [];
  let ai = 0;
  const lastDoneIdx = steps.reduce((acc, st, i) => (st.state === "done" ? i : acc), -1);
  steps.forEach((st, i) => {
    const t = ts(st.at);
    if (st.state === "done" && !Number.isNaN(t)) {
      while (ai < acts.length && ts(acts[ai]!.at) <= t) out.push({ kind: "activity", item: acts[ai++]! });
    }
    out.push({ kind: "step", step: st });
    if (i === lastDoneIdx) {
      while (ai < acts.length) out.push({ kind: "activity", item: acts[ai++]! });
    }
  });
  while (ai < acts.length) out.push({ kind: "activity", item: acts[ai++]! });
  return out;
}


const SAGE = "var(--color-ds-ok)";
const ROSE = "var(--destructive)";
const AMBER = "var(--color-ds-atencao)";
const NODE_LABELS = ["Reserva", "Check-in", "Estadia", "Check-out", "Limpeza"];
type NodeState = "done" | "now" | "next" | "bad" | "skip";

/** Estado de cada uma das 5 etapas, a partir do status devolvido pelo servidor. */
function nodesFor(status: string): { labels: string[]; states: NodeState[] } {
  switch (status) {
    case "Concluída":
      return { labels: NODE_LABELS, states: ["done", "done", "done", "done", "done"] };
    case "Em limpeza":
      return { labels: NODE_LABELS, states: ["done", "done", "done", "done", "now"] };
    case "Em estadia":
      return { labels: NODE_LABELS, states: ["done", "done", "now", "next", "next"] };
    case "Cancelada":
      return { labels: ["Reserva", "Cancelada", "Check-in", "Check-out", "Limpeza"], states: ["done", "bad", "skip", "skip", "skip"] };
    case "Não compareceu":
      return { labels: ["Reserva", "Não compareceu", "Check-in", "Check-out", "Limpeza"], states: ["done", "bad", "skip", "skip", "skip"] };
    default:
      return { labels: NODE_LABELS, states: ["done", "now", "next", "next", "next"] };
  }
}

function Stepper({ status }: { status: string }) {
  const { labels, states } = nodesFor(status);
  const last = labels.length - 1;
  /* 09/11/2026 (mockup aprovado): a linha de etapas usa a LARGURA EXATA do cartão do momento — a primeira etapa
     encosta na borda esquerda e a última na direita — e os 5 nós ficam em intervalos IGUAIS entre os centros
     (centro i = 11px + i × (100% − 22px) / (n − 1)). */
  const step = `((100% - 22px) / ${last})`;
  const lineColorOf = (i: number) => {
    const prev = states[i - 1];
    const st = states[i]!;
    return prev === "done" && (st === "done" || st === "now")
      ? SAGE
      : prev === "bad"
        ? ROSE
        : "color-mix(in oklab, var(--foreground) 12%, transparent)";
  };
  return (
    <ol className="relative h-[43px]" aria-label="Etapas da reserva">
      {labels.slice(1).map((_, k) => (
        <li
          key={`line-${k}`}
          aria-hidden
          className="absolute top-[10px] h-0.5"
          style={{
            left: `calc(11px + ${k} * ${step} + 13px)`,
            width: `calc(${step} - 26px)`,
            background: lineColorOf(k + 1),
          }}
        />
      ))}
      {labels.map((label, i) => {
        const st = states[i]!;
        return (
          <li
            key={label + i}
            className={`absolute top-0 flex flex-col gap-[7px] ${i === 0 ? "items-start" : i === last ? "items-end" : "items-center"}`}
            style={
              i === 0
                ? { left: 0 }
                : i === last
                  ? { right: 0 }
                  : { left: `calc(11px + ${i} * ${step})`, transform: "translateX(-50%)" }
            }
          >
            {st === "done" ? (
              <span className="relative z-10 grid size-[22px] place-items-center rounded-full bg-[color-mix(in_oklab,var(--color-success)_15%,var(--panel))]">
                <Check className="size-3" style={{ color: SAGE }} strokeWidth={2.6} />
              </span>
            ) : st === "now" ? (
              <span className="relative z-10 grid size-[22px] place-items-center rounded-full border-2 bg-[var(--panel)]" style={{ borderColor: SAGE }}>
                <i className="size-2 rounded-full" style={{ background: SAGE }} />
              </span>
            ) : st === "bad" ? (
              <span className="relative z-10 grid size-[22px] place-items-center rounded-full bg-[color-mix(in_oklab,var(--color-destructive)_15%,var(--panel))]">
                <X className="size-3" style={{ color: ROSE }} strokeWidth={2.6} />
              </span>
            ) : (
              <span
                className={`relative z-10 size-[22px] rounded-full border-[1.5px] bg-[var(--panel)] ${
                  st === "skip" ? "border-dashed" : "border-solid"
                } border-muted-foreground/30`}
              />
            )}
            <span
              className={`whitespace-nowrap text-center text-[10.5px] leading-[14px] ${
                st === "now" || st === "bad" ? "font-bold text-foreground" : "font-medium text-muted-foreground"
              }`}
            >
              {label}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

/** Linha do cartão: rótulo cinza à esquerda, valor em destaque à direita (21 px de passo, sem divisórias). */
function Row({ label, children, struck }: { label: string; children: React.ReactNode; struck?: boolean }) {
  return (
    <div className="flex min-h-[21px] items-center justify-between gap-4 text-xs leading-[15px]">
      <span className="shrink-0 text-muted-foreground">{label}</span>
      <span
        className={`flex min-w-0 items-center gap-1.5 truncate text-right ${
          struck ? "font-medium text-muted-foreground line-through decoration-[1.5px]" : "font-semibold text-foreground"
        }`}
      >
        {children}
      </span>
    </div>
  );
}

const TAG_COLOR: Partial<Record<JourneyActivity["tag"], string>> = {
  Registro: SAGE,
  "Pendência": ROSE,
  "Previsão": AMBER,
  Limpeza: "var(--muted-foreground)",
};

type HistoryRow = {
  id: string;
  title: string;
  at: string | null;
  /** Detalhe do evento (uma linha própria). */
  detail: string | null;
  /** Autor, com o verbo da ação ("Registrado por …") — outra linha própria. */
  who: string | null;
  tag: JourneyActivity["tag"] | null;
  opens: boolean;
};

/** Autor com o papel, sem aglutinar: "Clayton das Chagas Ferreira (EQUIPE)". */
function whoName(actor: JourneyActor | null | undefined): string | null {
  if (!actor) return null;
  if (!actor.name) return null;
  // Autor genérico ("Equipe"): sem repetir o papel ("Equipe (EQUIPE)").
  return actor.role && actor.role !== actor.name ? `${actor.name} (${actor.role.toUpperCase()})` : actor.name;
}

function verbFor(item: JourneyActivity): string {
  if (item.tag === "Pendência") {
    const st = item.sub === "Concluída" || item.sub === "Arquivada" || item.sub === "Aberta" ? item.sub : "Aberta";
    return `${st} por`;
  }
  if (item.tag === "Registro") return "Registrado por";
  if (item.tag === "Previsão") return "Alterado por";
  return "Feito por";
}

function historyRows(timeline: TimelineEntry[]): HistoryRow[] {
  const out: HistoryRow[] = [];
  for (const e of timeline) {
    if (e.kind === "step") {
      if (e.step.state !== "done") continue;
      const who = e.step.actor ? (whoName(e.step.actor) ?? "Autor não registrado") : null;
      // Sem papel (ex.: "Registro anterior a 14/10"): o texto vai sozinho, sem "Feito por".
      const plain = !!e.step.actor?.name && !e.step.actor.role;
      out.push({
        id: e.step.key,
        title: e.step.label,
        at: e.step.at,
        detail: e.step.detail,
        who: who ? (plain ? who : `Feito por ${who}`) : null,
        tag: null,
        opens: false,
      });
    } else {
      const it = e.item;
      const who = whoName(it.actor);
      const stateOnly = it.tag === "Pendência" && (it.sub === "Aberta" || it.sub === "Concluída" || it.sub === "Arquivada");
      out.push({
        id: it.id,
        title: it.title,
        at: it.at,
        detail: stateOnly ? null : it.sub,
        who: who ? `${verbFor(it)} ${who}` : "Autor não registrado",
        tag: it.tag,
        opens: !!it.opens,
      });
    }
  }
  return out.reverse();
}

export function ReservationJourneyDialog({
  open,
  onOpenChange,
  logId,
  reservationId,
  predictionEditor,
  cleaningEditor,
  guestChat,
  guestAside,
  onOpenRecords,
  title = "Histórico da reserva",
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  /** Só uuid de verdade — a chave sintética "ical:<id>" não vale aqui. */
  logId: string | null;
  reservationId: string | null;
  /**
   * Previsão (chegada/saída) como texto âmbar TOCÁVEL, montado no card (é lá que vive o editor e a gravação
   * otimista; importá-lo aqui criaria um ciclo). Aparece na linha de subtítulo do cartão do momento.
   */
  predictionEditor?: React.ReactNode;
  /** Ícone do chat/telefone do hóspede — fica À ESQUERDA do nome (regra global de chat). */
  guestChat?: React.ReactNode;
  /** "+N acompanhantes" ao lado do nome. */
  guestAside?: React.ReactNode;
  /** Linhas Tipo/Valor/Prestador + fileira de ações da limpeza — entram dentro do cartão do momento. */
  cleaningEditor?: React.ReactNode;
  /** Toque num registro/pendência do Histórico: o card fecha esta janela e abre os registros. */
  onOpenRecords?: () => void;
  title?: string;
}) {
  const fn = useServerFn(getReservationJourney);
  const { data, isLoading, error } = useQuery({
    queryKey: ["reservation-journey", logId, reservationId],
    queryFn: () => fn({ data: { logId, reservationId } }),
    enabled: open && (!!logId || !!reservationId),
    staleTime: 15_000,
    retry: 1,
    retryDelay: 800,
  });

  // H5.2 (L9): as fotos (principal + reservas da galeria) vêm da consulta própria, só com a janela aberta.
  const covers = usePropertyCoverSets(useMemo(() => (open && data?.propertyId ? [data.propertyId] : []), [open, data?.propertyId]));
  const coverUrls = useMemo(
    () => (data?.propertyId ? (covers.get(data.propertyId) ?? []).map((c) => c.url) : []),
    [covers, data?.propertyId],
  );

  const timeline = useMemo(() => mergeTimeline(data?.steps ?? [], data?.activity ?? []), [data]);
  const history = useMemo(() => historyRows(timeline), [timeline]);

  const brl = (v: number) =>
    new Intl.NumberFormat("pt-BR", { style: "currency", currency: data?.payoutCurrency || "BRL" }).format(v);
  const periodo = (() => {
    const a = data?.checkinDate?.slice(0, 10);
    const b = data?.checkoutDate?.slice(0, 10);
    if (!a && !b) return null;
    // Palavra relativa em negrito dentro de ±2 dias (regra global); fora dela, chegada "dd/mm" e saída "dd/mm/aaaa".
    return (
      <>
        {a ? <RelDay iso={a} formatDateFn={formatDayShortBR} /> : null} → {b ? <RelDay iso={b} /> : null}
      </>
    );
  })();

  const status = data?.statusLabel ?? "";
  const canceled = !!data?.canceled || status === "Cancelada";
  const stepAt = (key: JourneyStep["key"]) => data?.steps.find((s) => s.key === key)?.at ?? null;
  /** Cartão do momento: título, "desde/chegada em", subtítulo e a cor da faixa lateral. */
  const now = (() => {
    switch (status) {
      case "Concluída":
        return { bar: SAGE, title: "Concluída", since: stepAt("concluido") ? <RelDayTime iso={stepAt("concluido")} /> : null, sub: "Esteira concluída", subCol: SAGE };
      case "Em limpeza":
        return { bar: AMBER, title: "Em limpeza", since: stepAt("checkout") ? <>desde <RelDayTime iso={stepAt("checkout")} /></> : null, sub: "Limpeza em andamento", subCol: AMBER };
      case "Em estadia":
        return { bar: SAGE, title: "Em estadia", since: stepAt("checkin") ? <>desde <RelDayTime iso={stepAt("checkin")} /></> : null, sub: null, subCol: AMBER };
      case "Cancelada":
        return { bar: ROSE, title: "Cancelada", since: stepAt("cancelada") ? <RelDayTime iso={stepAt("cancelada")} /> : null, sub: "Cancelada na plataforma", subCol: ROSE };
      case "Não compareceu":
        // `sub: null` — o título "Não compareceu" já diz tudo (sem repetir "Hóspede não compareceu").
        return { bar: ROSE, title: "Não compareceu", since: stepAt("no_show") ? <RelDayTime iso={stepAt("no_show")} /> : null, sub: null, subCol: ROSE };
      default:
        return {
          bar: AMBER,
          title: "Aguardando check-in",
          since: data?.checkinDate ? (
            relativeDayWord(dayIsoOf(data.checkinDate)) ? (
              <>
                chegada <RelDay iso={data.checkinDate} />
              </>
            ) : (
              <>chegada em {formatDayShortBR(dayIsoOf(data.checkinDate))}</>
            )
          ) : null,
          sub: null,
          subCol: AMBER,
        };
    }
  })();
  const showEditorSub = status === "Em estadia" || status === "Aguardando chegada" || status === "";
  const showPaid = true;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {/* Sem `left/top` próprios: o DialogContent já é CENTRALIZADO na tela. */}
      <DialogContent
        cover
        className={cn("sg-hero-top flex max-h-[90dvh] w-[min(420px,calc(100vw-2rem))] flex-col gap-0 overflow-hidden p-0", TELA_CHEIA_CLASS)}
        aria-describedby={undefined}
      >
        {/* Capa do imóvel no padrão global (`PropertyCover`, 02/12/2026): no celular a data e o "‹ Voltar" ficam sobre
            a foto; antes a data ficava acima da capa e ela cobria o "‹ Voltar" (05/12/2026). */}
        <PropertyCover
          urls={coverUrls}
          eyebrow={title}
          title={data?.propertyName ?? (isLoading ? "Carregando…" : "Reserva")}
          sub={
            data?.ownerName ? (
              <OwnerLine
                name={data.ownerName}
                phone={data.ownerPhone}
                country={data.ownerPhoneCountry}
                phonePosition="adjacent"
                className="[&>span:first-child]:text-white"
              />
            ) : undefined
          }
        />
        <DialogDescription className="sr-only">
          A jornada completa desta reserva: chegada, estadia, saída, limpeza e conclusão, com quem fez cada ação.
        </DialogDescription>

        {isLoading ? (
          <div className="grid place-items-center py-12 text-muted-foreground">
            <Loader2 className="size-5 animate-spin" />
          </div>
        ) : error || !data ? (
          <div className="py-10 text-center text-sm text-muted-foreground">
            Não consegui carregar o histórico desta reserva.
          </div>
        ) : (
          /* Só a CAPA é fixa; etapas, cartão do momento e histórico rolam juntos (anticorte global: cada bloco/linha
             é uma unidade `data-clip-row`). 16 px de recuo nos dois lados e 16 px de base.
             FLUXO EM BLOCO, não grid (bug de 02/11/2026): numa grid com altura limitada, a linha de um item com
             `overflow-hidden` (o cartão do momento) tem mínimo 0 e encolhia até a linha do Hóspede quando o conteúdo
             passava da tela — o Histórico subia colado ao corte. Em bloco, cada parte tem sempre a altura natural. */
          <div data-cover-body className="sg-elegant-scroll block min-h-0 min-w-0 flex-1 snap-y snap-proximity overflow-y-auto overscroll-contain px-4 pb-4 pt-[18px]">
            <div data-clip-row className="snap-start">
              <Stepper status={status} />
            </div>

            {/* CARTÃO DO MOMENTO */}
            <div
              data-clip-row
              className="relative mt-[18px] h-auto snap-start rounded-[12px] border border-foreground/[0.07] bg-[var(--card-surface)] py-3 pl-4 pr-3.5"
            >
              <span aria-hidden className="edge-bar-b" style={{ background: now.bar }} />
              <div className="flex items-start justify-between gap-3">
                <span className="min-w-0 truncate text-sm font-bold leading-[18px]">{now.title}</span>
                {now.since && (
                  <span className="mt-[1px] shrink-0 whitespace-nowrap text-[11.5px] leading-[15px] text-muted-foreground">
                    {now.since}
                  </span>
                )}
              </div>
              {showEditorSub && predictionEditor ? (
                <div className="mt-[7px] flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-semibold" style={{ color: AMBER }}>
                  {predictionEditor}
                </div>
              ) : now.sub ? (
                <p className="mt-[7px] text-xs font-semibold leading-[15px]" style={{ color: now.subCol }}>
                  {now.sub}
                </p>
              ) : null}

              <div className="mt-3.5 flex flex-col gap-1.5">
                {data.guestName && (
                  <Row label="Hóspede">
                    {guestChat}
                    <span className="min-w-0 truncate">{data.guestName}</span>
                    {guestAside}
                  </Row>
                )}
                {cleaningEditor ? (
                  cleaningEditor
                ) : (
                  <>
                    {data.reservationCode && data.reservationCode !== data.guestName && (
                      <Row label="Código">{data.reservationCode}</Row>
                    )}
                    {periodo && (
                      <Row label="Período" struck={canceled}>
                        {periodo}
                      </Row>
                    )}
                    {showPaid && (
                      <Row label="Recebido" struck={canceled && data.payoutAmount != null}>
                        {data.payoutAmount != null ? brl(data.payoutAmount) : "—"}
                      </Row>
                    )}
                    {data.payoutCommission != null && (
                      <Row label="Comissão" struck={canceled}>
                        {brl(data.payoutCommission)}
                      </Row>
                    )}
                  </>
                )}
              </div>
            </div>

            {/* HISTÓRICO — mais recente primeiro */}
            {history.length > 0 && (
              <>
                <div data-clip-row className="mt-6 snap-start text-[10.5px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                  Histórico
                </div>
                <ol className="relative mt-3">
                  {history.map((h, i) => {
                    const when = fmtFull(h.at) ? <FullWhen iso={h.at} /> : null;
                    const tagCol = h.tag ? TAG_COLOR[h.tag] : undefined;
                    const Tag = h.opens && onOpenRecords ? "button" : "div";
                    return (
                      <li key={h.id} data-clip-row className="relative snap-start">
                        {history.length > 1 && (
                          <span
                            aria-hidden
                            className="absolute left-[10.5px] w-px bg-foreground/10"
                            style={{ top: i === 0 ? 12 : 0, bottom: i === history.length - 1 ? "calc(100% - 12px)" : 0 }}
                          />
                        )}
                        <span aria-hidden className="absolute left-2 top-[8.5px] z-10 size-[7px] rounded-full bg-muted-foreground/40" />
                        <Tag
                          {...(Tag === "button" ? { type: "button" as const, onClick: onOpenRecords } : {})}
                          className="block w-full pb-3 pl-[30px] text-left"
                        >
                          {/* Cada informação na SUA linha (sem aglutinar data com autor): título · data/hora · detalhe · autor.
                              A etiqueta lateral acompanha o bloco, na linha do título. */}
                          <span className="flex items-start justify-between gap-3">
                            <span className="min-w-0 truncate text-[13px] font-bold leading-[17px]">{h.title}</span>
                            {tagCol && h.tag && (
                              <span
                                className="shrink-0 rounded-[5px] px-[7px] py-[2px] text-[9px] font-extrabold uppercase leading-[12px] tracking-[0.06em]"
                                style={{ color: tagCol, background: `color-mix(in oklab, ${tagCol} 14%, transparent)` }}
                              >
                                {h.tag}
                              </span>
                            )}
                          </span>
                          {when && <span className="mt-[3px] block text-[11.5px] leading-[15px] text-muted-foreground">{when}</span>}
                          {h.detail && <span className="mt-[1px] block break-words text-[11.5px] leading-[15px] text-muted-foreground">{h.detail}</span>}
                          {h.who && <span className="mt-[1px] block break-words text-[11.5px] leading-[15px] text-muted-foreground">{h.who}</span>}
                        </Tag>
                      </li>
                    );
                  })}
                </ol>
              </>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
