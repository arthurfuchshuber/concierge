import { listingExtraField, listingField, listingFieldPatch, listingRowAlwaysVisible } from "@/lib/playbook-listing-fields";
import { pushListingSettingsFn } from "@/lib/listing-writeback.functions";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { WindowTabs } from "@/components/ds/WindowTabs";
import { PropertyCover } from "@/components/ds/PropertyCover";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { BookOpen, Check, ChevronDown, CopyPlus, Eye, EyeOff, Info, KeyRound, Plus, Printer, Trash2 } from "lucide-react";
import { usePropertyCoverSets } from "@/hooks/usePropertyCovers";
import { toast } from "sonner";
import { PublicAmenitiesBlock, PUBLIC_AMENITIES_SECTION_ID } from "@/components/playbook/PublicAmenitiesBlock";
import { SearchActionRow } from "@/components/dashboard/SearchActionRow";
import { ACTION_BUTTON_TONE, ACTION_ICON, ACTION_SEGMENT } from "@/components/dashboard/panel-chrome";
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
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  addPlaybookRow,
  deletePlaybookRow,
  getPlaybook,
  savePlaybookAudience,
  savePlaybookNote,
  savePlaybookParts,
  savePlaybookRow,
} from "@/lib/playbook.functions";
import { buildPlaybook, matchesQuery, toggleRow, toggleSection, type PlaybookRow } from "@/lib/playbook-build";
import { AUDIENCE_LABEL, PLAYBOOK_SECTIONS, groupOfRow, type Audience, type PlaybookSectionMeta } from "@/lib/playbook-catalog";
import { classifyBulkRow } from "@/lib/playbook-bulk";
import { ReplicateRowDialog } from "@/components/playbook/ReplicateRowDialog";
import { PartsEditor } from "@/components/playbook/PartsEditor";
import { partsFor } from "@/lib/playbook-parts";
import { useRestorableState } from "@/lib/window-restore";

/**
 * PLAYBOOK DO IMÓVEL (mockup P01 aprovado, 21/10/2026).
 *
 * O Playbook é o registro do imóvel — a fonte da verdade, editada direto aqui.
 * Regras de tela (todas pedidas pelo usuário):
 *   · abre SEMPRE tudo recolhido; só uma seção aberta por vez; dentro dela,
 *     quantas linhas quiser (atualizar a página recolhe tudo);
 *   · "Modo leitura" (liga/desliga) abre tudo para ler; "Imprimir" abre tudo e imprime;
 *   · a busca filtra as linhas e abre as seções com resultado;
 *   · o botão de tema NÃO fica aqui (já mora no cabeçalho do sistema);
 *   · códigos e senhas aparecem mascarados e nunca entram na busca;
 *   · só tem lápis o que é cadastro manual; só tem lixeira o que pode ser
 *     apagado sem mexer no que vem do anúncio.
 */

const AUD_CHIP: Record<Audience, string> = {
  G: "text-success bg-[color-mix(in_oklab,var(--success)_14%,transparent)] shadow-[inset_0_0_0_1px_color-mix(in_oklab,var(--success)_30%,transparent)]",
  P: "text-warning bg-[color-mix(in_oklab,var(--warning)_14%,transparent)] shadow-[inset_0_0_0_1px_color-mix(in_oklab,var(--warning)_30%,transparent)]",
  I: "text-muted-foreground bg-[color-mix(in_oklab,var(--foreground)_7%,transparent)] shadow-[inset_0_0_0_1px_color-mix(in_oklab,var(--foreground)_8%,transparent)]",
};

function AudienceChip({ au, className = "", children }: { au: Audience; className?: string; children?: React.ReactNode }) {
  return (
    <span
      className={`inline-flex h-5 items-center gap-1 whitespace-nowrap rounded-full px-2 text-[9.5px] font-bold uppercase leading-none tracking-[0.12em] ${AUD_CHIP[au]} ${className}`}
    >
      <i className="inline-block size-1.5 rounded-full bg-current" />
      {AUDIENCE_LABEL[au]}
      {children}
    </span>
  );
}

const WELL = "bg-[color-mix(in_oklab,var(--foreground)_4%,transparent)] shadow-[inset_0_0_0_1px_color-mix(in_oklab,var(--foreground)_8%,transparent)]";
// Tabela com rolagem lateral (22/10/2026): colunas A, B e D se ajustam ao maior dado (nada cortado;
// B quebra linha só a partir de 520px); C tem largura fixa de 440px; D recebe a sobra, com a etiqueta colada à C. As linhas usam subgrade
// para as colunas ficarem alinhadas entre si.
const TABLE_COLS =
  "grid w-max min-w-full grid-cols-[fit-content(320px)_fit-content(520px)_440px_minmax(max-content,1fr)]";
const ROW_GRID = "col-span-4 grid grid-cols-subgrid";
const CLAMP2 = "[display:-webkit-box] [-webkit-line-clamp:2] [-webkit-box-orient:vertical] overflow-hidden";
const ICON_BTN =
  "grid size-8 place-items-center rounded-lg border-0 bg-transparent p-0 text-muted-foreground hover:text-foreground";
const CLAMP3 = "[display:-webkit-box] [-webkit-line-clamp:3] [-webkit-box-orient:vertical] overflow-hidden";

/** Explicação de cada audiência — a mesma no "i" da legenda (computador) e na palavra colorida de cada campo (celular). */
const AUDIENCE_HELP: Record<Audience, string> = {
  G: "Liberado só durante estadia confirmada.",
  P: "Liberado já na pré-reserva.",
  I: "Confidencial, nunca exibido ao hóspede.",
};
/**
 * CELULAR — "Nova Info" (mockup aprovado, 25/10/2026): nomes da audiência no seletor "Quem Pode Ver".
 * Público = liberado já na pré-reserva; Reserva Ativa = só durante estadia confirmada. O que chega
 * sozinho do Channex/scrap já vem com a audiência certa e NÃO tem seletor: só informação criada
 * à mão escolhe aqui.
 */
const NEW_INFO_AUD: Array<{ au: Audience; label: string; dot: string }> = [
  { au: "P", label: "Público", dot: "bg-success" },
  { au: "G", label: "Reserva Ativa", dot: "bg-warning" },
  { au: "I", label: "Equipe Interna", dot: "bg-muted-foreground" },
];
const PILL =
  "flex h-9 flex-1 items-center justify-center rounded-[9px] bg-[color-mix(in_oklab,var(--foreground)_5%,transparent)] text-[13px] font-semibold text-muted-foreground shadow-[inset_0_0_0_1px_var(--border)] hover:text-foreground";
const FIELD_LABEL = "mb-1.5 text-[10.5px] font-bold uppercase leading-tight tracking-[0.08em] text-muted-foreground";
/** Campo de texto oficial do sistema (mesma casca do Input do tema). */
const FIELD_BOX =
  "w-full rounded-[9px] border border-input bg-background px-3 text-[13px] font-medium text-foreground outline-none transition-colors placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30";

/**
 * CELULAR (mockup "Proposta 1 e 2" aprovado, 24/10/2026): a audiência deixa de ser uma etiqueta com
 * borda e vira só a palavra colorida, na linha da observação de cada campo. Tocar na palavra abre a
 * mesma explicação que o "i" da legenda abre no computador — a legenda sai da tela no celular.
 */
/** Nome da audiência no celular (mockup "Subcategorias D", 25/10/2026) e a cor do próprio nome. */
const AUD_NAME: Record<Audience, string> = { P: "Público", G: "Reserva Ativa", I: "Equipe Interna" };
const AUD_TEXT: Record<Audience, string> = { P: "text-success", G: "text-warning", I: "text-foreground/70" };

function AudienceText({ au }: { au: Audience }) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          onClick={(e) => e.stopPropagation()}
          aria-label={`Explicação: ${AUD_NAME[au]}`}
          className={AUD_TEXT[au]}
        >
          {AUD_NAME[au]}
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        onClick={(e) => e.stopPropagation()}
        className="w-64 p-3 text-xs font-medium text-muted-foreground"
      >
        {AUDIENCE_HELP[au]}
      </PopoverContent>
    </Popover>
  );
}

/**
 * CELULAR (pedido explícito, 25/10/2026): valor em até 3 linhas; se não couber, o texto termina em
 * "…" e o "Ver tudo" fica colado no FIM da última linha (não numa linha separada). Mede com um
 * espelho invisível e acha, por busca binária, o maior trecho que ainda cabe junto de "… Ver tudo".
 */
const CLAMP_LINES = 3;
const LINE_PX = 20;
function ClampedValue({ text, full, className }: { text: string; full: boolean; className: string }) {
  const probe = useRef<HTMLSpanElement>(null);
  const box = useRef<HTMLSpanElement>(null);
  const [cut, setCut] = useState<number | null>(null);

  useLayoutEffect(() => {
    const el = probe.current;
    const wrap = box.current;
    if (!el || !wrap || full) return;
    const limit = CLAMP_LINES * LINE_PX + 2;
    const measure = () => {
      el.textContent = text;
      if (el.offsetHeight <= limit) {
        setCut(null);
        return;
      }
      let lo = 0;
      let hi = text.length;
      while (lo < hi) {
        const mid = Math.ceil((lo + hi) / 2);
        el.textContent = `${text.slice(0, mid).trimEnd()}… Ver tudo`;
        if (el.offsetHeight <= limit) lo = mid;
        else hi = mid - 1;
      }
      setCut(lo);
    };
    measure();
    let ro: ResizeObserver | undefined;
    if (typeof ResizeObserver !== "undefined") {
      ro = new ResizeObserver(measure);
      ro.observe(wrap);
    }
    void document.fonts?.ready?.then(measure);
    return () => ro?.disconnect();
  }, [text, full]);

  if (full) return <span className={`min-w-0 flex-1 whitespace-pre-line ${className}`}>{text}</span>;
  return (
    <span ref={box} className={`relative min-w-0 flex-1 whitespace-pre-line ${className}`}>
      <span
        ref={probe}
        aria-hidden
        className="pointer-events-none invisible absolute left-0 top-0 w-full whitespace-pre-line break-words text-sm leading-5"
      />
      {cut === null ? (
        text
      ) : (
        <>
          {text.slice(0, cut).trimEnd()}…{" "}
          <span className="text-muted-foreground underline underline-offset-2">Ver tudo</span>
        </>
      )}
    </span>
  );
}

/** Mesmo ponto de corte do restante da página (`max-[900px]:`). Sem `matchMedia` (testes) vale o desenho do computador. */
function useNarrow() {
  const [narrow, setNarrow] = useRestorableState("PlaybookPage:useNarrow:narrow", false, { perInstance: true });
  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const mql = window.matchMedia("(max-width: 900px)");
    const sync = () => setNarrow(mql.matches);
    sync();
    mql.addEventListener("change", sync);
    return () => mql.removeEventListener("change", sync);
  }, []);
  return narrow;
}

function Legend() {
  const items: Array<[Audience, string]> = (["G", "P", "I"] as Audience[]).map((au) => [au, AUDIENCE_HELP[au]]);
  return (
    <div className="print:hidden">
      {/* Etiqueta + botão "i" (22/10/2026): a explicação de cada audiência abre no "i", não fica
          escrita ao lado. Mesma peça no computador e no celular; quebra linha sem cortar item. */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <span className="ds-eyebrow text-[10px] tracking-[0.2em] text-muted-foreground">Audiência</span>
        <span className="h-px min-w-6 flex-1 bg-gradient-to-r from-[color-mix(in_oklab,var(--foreground)_9%,transparent)] to-transparent max-[900px]:hidden" />
        {items.map(([au, long]) => (
          <span key={au} className="inline-flex items-center">
            <AudienceChip au={au} className="pr-1">
            <Popover>
              <PopoverTrigger asChild>
                <button
                  type="button"
                  aria-label={`Explicação: ${AUDIENCE_LABEL[au]}`}
                  title="Ver explicação"
                  className="grid size-4 place-items-center rounded-full opacity-70 transition-opacity hover:opacity-100 data-[state=open]:opacity-100"
                >
                  <Info className="size-3" />
                </button>
              </PopoverTrigger>
              <PopoverContent align="start" className="w-64 p-3 text-xs font-medium text-muted-foreground">
                {long}
              </PopoverContent>
            </Popover>
            </AudienceChip>
          </span>
        ))}
      </div>
    </div>
  );
}

type EditState = { id: string; draft: string } | null;

/**
 * DOSSIÊ SEM CAMPOS VAZIOS (24/10/2026): campo manual opcional sem valor não aparece.
 * Só os campos-padrão abaixo ficam sempre visíveis; os demais entram pelo
 * "Adicionar campo" da seção e somem de novo quando o valor é excluído.
 */
/** Acessos (nome + código + instruções) seguem no editor próprio. */
const DOOR_ROW_IDS = new Set(["f:codigo_da_porta", "f:instrucoes_da_porta", "f:ponto_da_porta", "f:codigo_do_portao", "f:instrucoes_do_portao", "f:ponto_de_acesso"]);
const STANDARD_MANUAL_FIELDS = new Set(["f:modo_de_acesso"]);
// Vazio = oculto. Exceção (16/12/2026): campo editável do Airbnb fica sempre à vista, mesmo vazio ou zerado.
const isOptionalEmpty = (r: PlaybookRow) => r.empty && !STANDARD_MANUAL_FIELDS.has(r.id) && !listingRowAlwaysVisible(r);
/** Campos vazios que não existiam no antigo "Editar guia" nunca aparecem (nem no menu). */
const isAddable = (r: PlaybookRow) => r.guideField === true;

export function PlaybookPage({ propertyId }: { propertyId: string }) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const fetchFn = useServerFn(getPlaybook);
  const saveLocalFn = useServerFn(savePlaybookRow);
  const pushListingFn = useServerFn(pushListingSettingsFn);
  const saveFn = async (args: { data: { propertyId: string; rowId: string; value: string; audience?: Audience | undefined } }) => {
    if (!listingField(args.data.rowId)) return saveLocalFn(args);
    const result = await pushListingFn({ data: { propertyId: args.data.propertyId, patch: listingFieldPatch(args.data.rowId, args.data.value) } });
    if (!result.ok) {
      await qc.invalidateQueries({ queryKey: ["playbook", propertyId] });
      throw new Error(result.errors.join(" · ") || "Não foi possível atualizar o anúncio.");
    }
    return { ok: true };
  };
  const deleteFn = useServerFn(deletePlaybookRow);
  const noteFn = useServerFn(savePlaybookNote);
  const audFn = useServerFn(savePlaybookAudience);
  const partsFn = useServerFn(savePlaybookParts);
  const addFn = useServerFn(addPlaybookRow);

  // Falha de leitura não zera nada: o react-query mantém o último dado bom.
  const query = useQuery({
    queryKey: ["playbook", propertyId],
    queryFn: () => fetchFn({ data: { propertyId } }),
    staleTime: 15_000,
  });

  // Capa do cabeçalho (regra de 02/12/2026; só exibição): fotos resolvidas pelo servidor (getPropertyCovers, 15 min).
  const coverSets = usePropertyCoverSets(useMemo(() => [propertyId], [propertyId]));
  const coverUrls = useMemo(
    () => (coverSets.get(propertyId) ?? []).map((c) => c.url).filter((u) => u.trim().length > 0),
    [coverSets, propertyId],
  );

  // SEMPRE abre recolhido: estado só em memória, nada é lembrado entre visitas.
  const [q, setQ] = useState("");
  const [read, setRead] = useState(false);
  const [openSection, setOpenSection] = useState<string | null>(null);
  const [openRows, setOpenRows] = useState<string[]>([]);
  const [edit, setEdit] = useState<EditState>(null);
  const [busy, setBusy] = useState(false);
  const [editAu, setEditAu] = useState<Audience | null>(null);
  const [doorName, setDoorName] = useState<string | null>(null);
  const [toDelete, setToDelete] = useRestorableState<PlaybookRow | null>("PlaybookPage:PlaybookPage:toDelete", null, { perInstance: true });
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [adding, setAdding] = useState<{ section: number; label: string; value: string; note: string; au: Audience } | null>(null);
  /** CELULAR: janela "Campos Vazios" (índice da categoria) e alerta de campo que só se edita no anúncio. */
  const [pick, setPick] = useState<number | null>(null);
  const [locked, setLocked] = useState<PlaybookRow | null>(null);
  const [audOpen, setAudOpen] = useRestorableState("PlaybookPage:PlaybookPage:audOpen", false, { perInstance: true });
  /** Janela do campo (celular): o seletor de público (a etiqueta) está aberto? */
  const [audPick, setAudPick] = useState(false);
  const [replicating, setReplicating] = useState<PlaybookRow | null>(null);
  const [revealed, setRevealed] = useState<string[]>([]);
  const [shown, setShown] = useState<string[]>([]);

  const sections = useMemo(() => (query.data ? buildPlaybook(query.data.source) : []), [query.data]);
  const refresh = () => qc.invalidateQueries({ queryKey: ["playbook", propertyId] });

  async function run(action: () => Promise<unknown>, ok: string) {
    setBusy(true);
    try {
      await action();
      await refresh();
      toast.success(ok);
      return true;
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível salvar.");
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function copy(row: PlaybookRow) {
    try {
      await navigator.clipboard.writeText(row.raw);
      toast.success("Copiado.");
    } catch {
      toast.error("Não foi possível copiar.");
    }
  }

  function startEdit(row: PlaybookRow) {
    if (!row.edit) return;
    // Campos compostos (opção B) têm janela própria: a mesma janela única do campo.
    if (row.edit === "parts") {
      const idx = sections.findIndex((sec) => sec.rows.some((x) => x.id === row.id));
      if (idx >= 0) {
        setAudPick(false);
        setView({ idx, id: row.id, tab: "texto" });
      }
      return;
    }
    setOpenRows((cur) => (cur.includes(row.id) ? cur : toggleRow(cur, row.id)));
    let draft = row.raw;
    if (row.edit === "bool" && !listingField(row.id)) draft = /^Sim/.test(row.value) ? "true" : "false";
    if (row.edit === "access") draft = /^Com código/.test(row.value) ? "pin" : "public";
    if (row.edit === "int") draft = row.raw.replace(/\D/g, "");
    setEdit({ id: row.id, draft });
  }

  // Modo leitura e impressão são controles separados: entrar/sair do modo
  // leitura é explícito; imprimir sempre abre tudo e chama a impressão.
  const printNow = () => {
    setRead(true);
    window.setTimeout(() => window.print(), 250);
  };

  const owner = query.data?.owner ?? null;
  const qq = q.trim();
  const narrow = useNarrow();
  /** CELULAR (mockup "Ver tudo B" aprovado, 25/10/2026): janela do campo com abas Texto / Nota / IA. */
  const [view, setView] = useRestorableState<{ idx: number; id: string; tab: "texto" | "nota" | "ia" } | null>("PlaybookPage:PlaybookPage:view", null, { perInstance: true });
  const viewRow = view ? (sections[view.idx]?.rows ?? []).find((x) => x.id === view.id) ?? null : null;
  /** JANELA ÚNICA DO CAMPO (opção B, 01/11/2026): rascunho de valor/partes/público; Salvar grava tudo de uma vez. */
  const [vd, setVd] = useState<{ id: string; draft: string; init: string; au: Audience; parts: Record<string, string>; initParts: Record<string, string> } | null>(null);
  const viewKey = viewRow?.id ?? null;
  useEffect(() => {
    if (!viewRow) {
      setVd(null);
      return;
    }
    let draft = viewRow.raw;
    if (viewRow.edit === "bool" && !listingField(viewRow.id)) draft = /^Sim/.test(viewRow.value) ? "true" : "false";
    if (viewRow.edit === "access") draft = /^Com código/.test(viewRow.value) ? "pin" : "public";
    if (viewRow.edit === "int") draft = viewRow.raw.replace(/\D/g, "");
    setVd({ id: viewRow.id, draft, init: draft, au: viewRow.au, parts: { ...(viewRow.parts ?? {}) }, initParts: { ...(viewRow.parts ?? {}) } });
    // Só reinicia ao abrir OUTRO campo — recarregar os dados não pode apagar o que a pessoa está digitando.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viewKey]);

  /** Editor de valor (mesmo no computador e no celular). */
  const renderEditor = (r: PlaybookRow) => (
    <div className="min-w-0 flex-1" onClick={(e) => e.stopPropagation()}>
      <EditField row={r} draft={edit!.draft} onChange={(v) => setEdit({ id: r.id, draft: v })} />
      <div className="mt-2 flex gap-2">
        <button
          type="button"
          disabled={busy}
          onClick={async () => {
            const ok = await run(() => saveFn({ data: { propertyId, rowId: r.id, value: edit!.draft } }), "Salvo.");
            if (ok) setEdit(null);
          }}
          className="h-8 rounded-lg bg-foreground px-3 text-xs font-bold text-background disabled:opacity-50"
        >
          Salvar
        </button>
        <button
          type="button"
          onClick={() => {
            setEdit(null);
            setRevealed((cur) => cur.filter((x) => x !== r.id));
          }}
          className={`h-8 rounded-lg px-3 text-xs font-bold text-muted-foreground ${WELL}`}
        >
          Cancelar
        </button>
      </div>
    </div>
  );

  /** "Nota do anfitrião" (mesmo no computador e no celular). */
  const renderNote = (r: PlaybookRow, noteVal: string, className = "mt-3") => (
    <div className={className} onClick={(e) => e.stopPropagation()}>
      <span className="mb-1.5 flex items-center gap-1.5 text-[10px] font-bold uppercase leading-tight tracking-[0.08em] text-muted-foreground">
        Nota do anfitrião
      </span>
      <textarea
        aria-label="Nota do anfitrião"
        rows={2}
        value={noteVal}
        onChange={(e) => setNotes((p) => ({ ...p, [r.id]: e.target.value }))}
        onBlur={() => {
          if ((notes[r.id] ?? r.note) === r.note) return;
          void run(() => noteFn({ data: { propertyId, rowId: r.id, note: notes[r.id] ?? "" } }), "Nota salva.").then((ok) => {
            if (ok) setNotes((p) => { const { [r.id]: _x, ...rest } = p; return rest; });
          });
        }}
        placeholder="Contexto só deste imóvel, que a IA lê junto da instrução padrão."
        className={`block min-h-14 w-full resize-none rounded-lg border-0 px-3 py-2 text-[13px] font-medium leading-[1.45] text-foreground outline-none placeholder:text-[var(--faint)] focus:shadow-[inset_0_0_0_1.5px_color-mix(in_oklab,var(--accent)_60%,transparent)] ${WELL}`}
      />
    </div>
  );

  /** Botões "Adicionar campo" / "Adicionar linha / campo" de cada seção. */
  const renderAddButtons = (meta: PlaybookSectionMeta, idx: number, hidden: PlaybookRow[], plain = false) => {
    const btn = plain
      ? "inline-flex h-5 items-center text-sm leading-5 text-muted-foreground hover:text-foreground"
      : `inline-flex h-9 items-center gap-2 rounded-lg px-3 text-xs font-bold text-muted-foreground hover:text-foreground ${WELL}`;
    return (
    <>
      {hidden.length > 0 ? (
        <Popover>
          <PopoverTrigger asChild>
            <button
              type="button"
              className={btn}
            >
              {plain ? "+ " : <KeyRound className="size-[15px]" />}
              Adicionar campo
            </button>
          </PopoverTrigger>
          <PopoverContent align="start" className="w-72 max-h-[60vh] overflow-y-auto overscroll-contain p-1.5">
            {hidden.map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => {
                  setRevealed((cur) => [...cur, r.id]);
                  startEdit(r);
                }}
                className="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-[13px] font-medium text-foreground hover:bg-secondary/60"
              >
                {r.secret ? <KeyRound className="size-3.5 flex-none text-muted-foreground" /> : <Plus className="size-3.5 flex-none text-muted-foreground" />}
                <span className="min-w-0 break-words">{r.label}</span>
              </button>
            ))}
          </PopoverContent>
        </Popover>
      ) : null}
      <button
        type="button"
        onClick={() => setAdding({ section: meta.num ? Number(meta.num) : idx + 1, label: "", value: "", note: "", au: "I" })}
        className={btn}
      >
        {plain ? "+ " : <Plus className="size-[15px]" />}
        Adicionar linha / campo
      </button>
    </>
    );
  };

  return (
    <div className="ds-dense-fields w-full max-w-none px-2.5 py-5 sm:px-5 lg:px-8 lg:pl-4 lg:py-8">
      <div className="flex flex-col gap-6">
        {/* CABEÇALHO DE CAPA DO IMÓVEL (regra de 02/12/2026; mockup "Playbook do Imóvel"). */}
        <PropertyCover
          asPage
          urls={coverUrls}
          eyebrow="Playbook do Imóvel"
          title={query.data?.propertyName || "Carregando…"}
          sub={owner?.name ?? undefined}
          onBack={() => navigate({ to: "/admin/proprietarios" })}
          className="-mx-2.5 -mt-5 -mb-[14px] sm:-mx-5 lg:m-0 lg:rounded-[16px] print:hidden"
        />

        <SearchActionRow
          value={q}
          onChange={setQ}
          placeholder="Buscar campo, valor ou observação"
          className="print:hidden"
          actions={narrow ? undefined : (
            <>
              <button
                type="button"
                onClick={() => setRead((v) => !v)}
                aria-label={read ? "Sair do modo leitura" : "Entrar no modo leitura"}
                title={read ? "Sair do modo leitura" : "Entrar no modo leitura"}
                aria-pressed={read}
                className={`${ACTION_SEGMENT} ${read ? "text-accent" : ACTION_BUTTON_TONE}`}
              >
                <BookOpen className={ACTION_ICON} />
              </button>
              <button
                type="button"
                onClick={printNow}
                aria-label="Imprimir"
                title="Imprimir"
                className={`${ACTION_SEGMENT} ${ACTION_BUTTON_TONE}`}
              >
                <Printer className={ACTION_ICON} />
              </button>
            </>
          )}
        />

        {read ? (
          <div className={`flex items-center justify-between gap-3 rounded-lg px-3 py-2 text-[12.5px] font-bold text-foreground print:hidden ${WELL}`}>
            <span className="inline-flex items-center gap-2">
              <BookOpen className="size-3.5 text-accent" />
              Modo leitura: tudo aberto
            </span>
            <button type="button" onClick={() => setRead(false)} className="underline underline-offset-2 hover:text-accent">
              Sair do modo leitura
            </button>
          </div>
        ) : null}

        {narrow ? null : <Legend />}

        {qq && query.data && sections.every((sec) => sec.rows.every((r) => !matchesQuery(r, qq))) ? (
          <div className="py-6 text-center text-[13px] font-medium text-muted-foreground">Nenhum campo corresponde à busca.</div>
        ) : null}

        {query.isLoading ? (
          <div className="py-16 text-center text-sm text-muted-foreground">Carregando o Playbook…</div>
        ) : query.isError && !query.data ? (
          <div className="py-16 text-center text-sm text-muted-foreground">
            Não foi possível carregar o Playbook agora.{" "}
            <button type="button" className="font-bold text-foreground underline" onClick={() => void query.refetch()}>
              Tentar de novo
            </button>
          </div>
        ) : (
          <div className={narrow ? "ds-3d -mt-2.5 flex flex-col overflow-hidden rounded-[14px] border-0 bg-card" : "contents"}>
          {PLAYBOOK_SECTIONS.map((meta, idx) => {
            const sec = sections[idx];
            const all = (sec?.rows ?? []).filter(
              (r) => !(narrow && isOptionalEmpty(r) && edit?.id === r.id) && (!isOptionalEmpty(r) || revealed.includes(r.id) || edit?.id === r.id),
            );
            const hidden = (sec?.rows ?? []).filter(
              (r) => isOptionalEmpty(r) && isAddable(r) && !revealed.includes(r.id) && edit?.id !== r.id,
            );
            const rows = all.filter((r) => matchesQuery(r, qq));
            const isOpen = qq ? rows.length > 0 : read || openSection === meta.id;
            if (narrow) {
              const toggleSec = () => {
                setOpenSection((cur) => toggleSection(cur, meta.id));
                setOpenRows([]);
              };
              return (
                <section key={meta.id} id={meta.id} className="print:break-inside-avoid-page">
                  {/* CELULAR (mockup aprovado 24/10/2026): lista plana, sem cartão, sem seta, sem borda.
                      Número, título numa linha só (reticências) e (quantidade) centralizada na linha do título. */}
                  <div
                    role="button"
                    tabIndex={0}
                    aria-expanded={isOpen}
                    aria-label={`${meta.title}, ${all.length} campos`}
                    onClick={toggleSec}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        toggleSec();
                      }
                    }}
                    className={`flex cursor-pointer gap-3 px-3.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring h-14 items-center`}
                  >
                    <span
                      className={`grid size-6 flex-none place-items-center rounded-lg bg-[color-mix(in_oklab,var(--foreground)_5%,transparent)] font-display text-[14px] font-bold ${isOpen ? "text-foreground" : "text-muted-foreground"}`}
                    >
                      {meta.num}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="truncate whitespace-nowrap font-display text-[14px] font-normal leading-[19px] text-foreground">
                        {meta.title}
                      </div>
                    </div>
                    <span className="flex-none font-display text-[14px] font-medium leading-[19px] tabular-nums text-muted-foreground">
                      ({qq ? `${rows.length} de ${all.length}` : all.length})
                    </span>
                  </div>

                  {isOpen ? (
                    <div className="pb-[18px] pl-[50px] pr-3.5">
                      {rows.map((r, i) => {
                        const open = read;
                        const editing = false;
                        return (
                          <div
                            key={r.id}
                            role="button"
                            tabIndex={0}
                            onClick={() => { if (editing) return; setAudPick(false); setView({ idx, id: r.id, tab: "texto" }); }}
                            onKeyDown={(e) => {
                              // Só a própria linha: Enter/Espaço num botão de dentro não pode abrir a linha também.
                              if (e.target !== e.currentTarget) return;
                              if (e.key === "Enter" || e.key === " ") {
                                e.preventDefault();
                                if (!editing) { setAudPick(false); setView({ idx, id: r.id, tab: "texto" }); }
                              }
                            }}
                            className={`cursor-pointer ${i > 0 ? "mt-[18px]" : ""}`}
                          >
                            <div className="text-[13px] leading-5 text-muted-foreground">
                              {r.label}
                            </div>
                            <div className="flex items-start gap-2">
                              {editing ? (
                                renderEditor(r)
                              ) : (
                                <ClampedValue
                                  text={r.secret && shown.includes(r.id) ? r.raw : r.value}
                                  full={open}
                                  className={`break-words text-[13px] leading-5 ${r.empty ? "italic text-[var(--faint)]" : r.secret ? "font-mono tracking-[0.15em] text-muted-foreground" : "text-foreground"}`}
                                />
                              )}
                              {r.secret && !r.empty && !editing ? (
                                <button
                                  type="button"
                                  aria-label={shown.includes(r.id) ? "Ocultar" : "Mostrar"}
                                  title={shown.includes(r.id) ? "Ocultar" : "Mostrar"}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setShown((cur) => (cur.includes(r.id) ? cur.filter((x) => x !== r.id) : [...cur, r.id]));
                                  }}
                                  className={`${ICON_BTN} -my-1 size-7 flex-none print:hidden`}
                                >
                                  {shown.includes(r.id) ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                                </button>
                              ) : null}
                            </div>
                            <div className="text-[13px] leading-5 text-muted-foreground">
                              Quem Pode Ver: <AudienceText au={r.au} />
                            </div>
                          </div>
                        );
                      })}
                      {rows.length === 0 ? (
                        <div className="text-[13px] font-medium text-muted-foreground">Nenhum campo corresponde à busca.</div>
                      ) : null}
                      {meta.id === PUBLIC_AMENITIES_SECTION_ID ? (
                        <PublicAmenitiesBlock categories={query.data?.amenityCategories} query={qq} narrow />
                      ) : null}
                      {(() => {
                        // "+ Campo" lista TODO campo vazio da categoria (os que só existem no anúncio vão com cadeado).
                        const empties = (sec?.rows ?? []).filter(
                          (r) => isOptionalEmpty(r) && !revealed.includes(r.id) && edit?.id !== r.id,
                        );
                        return (
                          <div className="mt-5 flex gap-2 print:hidden">
                            {empties.length > 0 ? (
                              <button type="button" onClick={() => setPick(idx)} className={PILL}>
                                + Campo
                              </button>
                            ) : null}
                            <button
                              type="button"
                              onClick={() =>
                                setAdding({ section: meta.num ? Number(meta.num) : idx + 1, label: "", value: "", note: "", au: "P" })
                              }
                              className={PILL}
                            >
                              + Nova Info
                            </button>
                          </div>
                        );
                      })()}
                    </div>
                  ) : null}

                  {idx < PLAYBOOK_SECTIONS.length - 1 ? (
                    <div className="ml-[50px] h-px bg-[var(--panel-div)]" />
                  ) : null}
                </section>
              );
            }
            return (
              <section
                key={meta.id}
                id={meta.id}
                className="ds-3d relative overflow-hidden rounded-[14px] border-0 bg-card print:break-inside-avoid-page"
              >
                {/* Cabeçalho inteiro é o botão da categoria (22/10/2026): tocar em qualquer ponto
                    abre/fecha a lista de campos daquela categoria. */}
                <div
                  role="button"
                  tabIndex={0}
                  aria-expanded={isOpen}
                  onClick={() => {
                    setOpenSection((cur) => toggleSection(cur, meta.id));
                    setOpenRows([]);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      setOpenSection((cur) => toggleSection(cur, meta.id));
                      setOpenRows([]);
                    }
                  }}
                  className={`flex cursor-pointer items-start gap-3 py-4 pl-5 pr-4 transition-colors hover:bg-[color-mix(in_oklab,var(--foreground)_2.5%,transparent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring max-[900px]:px-4 ${isOpen ? "border-b border-[var(--panel-div)]" : ""}`}
                >
                  <span className="grid size-6 flex-none place-items-center self-center rounded-lg bg-[color-mix(in_oklab,var(--foreground)_5%,transparent)] font-display text-xs font-bold text-muted-foreground">
                    {meta.num}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div
                      className={`font-display text-[15px] font-bold leading-tight text-foreground ${isOpen ? "" : "max-[900px]:truncate max-[900px]:whitespace-nowrap"}`}
                    >
                      {meta.title}
                    </div>
                    <div className={`mt-0.5 text-xs font-medium leading-[1.45] text-muted-foreground ${isOpen ? "" : "max-[900px]:truncate max-[900px]:whitespace-nowrap"}`}>
                      {meta.desc}
                    </div>
                  </div>
                  <span className="mt-px inline-grid h-4 min-w-4 flex-none place-items-center rounded-full bg-[color-mix(in_oklab,var(--foreground)_7%,transparent)] px-[5px] text-[9.5px] font-extrabold leading-none tabular-nums text-muted-foreground shadow-[inset_0_0_0_1px_color-mix(in_oklab,var(--foreground)_8%,transparent)]">
                    {qq ? `${rows.length} de ${all.length}` : `${all.length} campos`}
                  </span>
                </div>

                {isOpen ? (
                  <div>
                   <div className="overflow-x-auto">
                    <div className={TABLE_COLS}>
                    <div
                      className={`${ROW_GRID} border-b border-[var(--panel-div)] bg-[var(--panel-well)] text-muted-foreground`}
                    >
                      {["Campo", "Valor / Instrução", "Observação da IA", "Audiência"].map((h, i) => (
                        <div key={h} className={`ds-eyebrow whitespace-nowrap px-4 py-2.5 `}>
                          {h}
                        </div>
                      ))}
                    </div>

                    {rows.map((r) => {
                      const open = read || openRows.includes(r.id);
                      const editing = edit?.id === r.id;
                      const noteVal = notes[r.id] ?? r.note;
                      return (
                        <div
                          key={r.id}
                          role="button"
                          tabIndex={0}
                          onClick={() => setOpenRows((cur) => toggleRow(cur, r.id))}
                          onKeyDown={(e) => {
                            // Só a própria linha: Enter/Espaço num botão de dentro não pode abrir a linha também.
                            if (e.target !== e.currentTarget) return;
                            if (e.key === "Enter" || e.key === " ") {
                              e.preventDefault();
                              setOpenRows((cur) => toggleRow(cur, r.id));
                            }
                          }}
                          className={`relative cursor-pointer border-b border-[var(--panel-div)] text-[13px] font-medium leading-normal transition-colors hover:bg-[color-mix(in_oklab,var(--foreground)_2.5%,transparent)] ${ROW_GRID} ${open ? "bg-[var(--panel-well)]" : ""}`}
                        >
                          <div className="min-w-0 break-words px-4 py-3 font-extrabold text-foreground">
                            {r.label}
                          </div>

                          <div className="flex min-w-0 items-start gap-2 break-words px-4 py-3">
                            {editing ? (
                              renderEditor(r)
                            ) : (
                              <span
                                className={`min-w-0 flex-1 whitespace-pre-line block ${r.value.length > 600 ? "max-h-[min(60vh,28rem)] overflow-y-auto overscroll-contain pr-1" : ""} ${r.empty ? "italic text-[var(--faint)]" : r.secret ? "font-mono tracking-[0.15em] text-muted-foreground" : "text-foreground"}`}
                              >
                                {/* Valor editável: o próprio texto sublinhado pontilhado abre a edição (22/11/2026). */}
                                {r.edit === "parts" || listingField(r.id) && r.edit ? (
                                  <span
                                    className="ds-editable"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      startEdit(r);
                                    }}
                                  >
                                    {r.secret && shown.includes(r.id) ? r.raw : r.value}
                                  </span>
                                ) : r.secret && shown.includes(r.id) ? (
                                  r.raw
                                ) : (
                                  r.value
                                )}
                              </span>
                            )}
                            {r.secret && !r.empty && !editing ? (
                              <button
                                type="button"
                                aria-label={shown.includes(r.id) ? "Ocultar" : "Mostrar"}
                                title={shown.includes(r.id) ? "Ocultar" : "Mostrar"}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setShown((cur) => (cur.includes(r.id) ? cur.filter((x) => x !== r.id) : [...cur, r.id]));
                                }}
                                className={`${ICON_BTN} size-7 flex-none print:hidden`}
                              >
                                {shown.includes(r.id) ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                              </button>
                            ) : null}
                            {/* Botões copiar/editar/excluir ocultos por ora (pedido 22/10/2026). */}
                          </div>

                          <div
                            className={`min-w-0 break-words px-4 py-3 text-xs leading-[1.45] text-muted-foreground`}
                          >
                            {open ? (
                              <span className="mb-1.5 flex items-center gap-1.5 text-[10px] font-bold uppercase leading-tight tracking-[0.08em] text-[var(--faint)]">
                                Observação da IA · padrão do sistema
                              </span>
                            ) : null}
                            <span className={open ? "block" : CLAMP2}>{r.obs}</span>
                            {open ? renderNote(r, noteVal) : null}
                          </div>

                          <div className="flex flex-col items-start gap-2 whitespace-nowrap px-4 py-3">
                            <AudienceChip au={r.au} />

                            {!r.empty && !!r.edit && classifyBulkRow(r.id).ok ? (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setReplicating(r);
                                }}
                                className="inline-flex items-center gap-1 text-[11px] font-bold text-muted-foreground hover:text-foreground print:hidden"
                              >
                                <CopyPlus className="size-[13px]" />
                                Replicar
                              </button>
                            ) : null}
                          </div>
                        </div>
                      );
                    })}
                    </div>
                   </div>

                    {meta.id === PUBLIC_AMENITIES_SECTION_ID ? (
                      <PublicAmenitiesBlock categories={query.data?.amenityCategories} query={qq} />
                    ) : null}

                    {rows.length === 0 ? (
                      <div className="px-5 py-6 text-[13px] font-medium text-muted-foreground">Nenhum campo corresponde à busca.</div>
                    ) : null}

                    <div className="flex flex-wrap gap-2 px-4 py-3 print:hidden">
                      {renderAddButtons(meta, idx, hidden)}
                    </div>
                  </div>
                ) : null}
              </section>
            );
          })}
        </div>
        )}
      </div>

      <ReplicateRowDialog
        propertyId={propertyId}
        row={replicating ? { id: replicating.id, label: replicating.label, value: replicating.value } : null}
        onClose={() => setReplicating(null)}
      />

      <AlertDialog open={!!toDelete} onOpenChange={(v) => !v && setToDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir “{toDelete?.label}”?</AlertDialogTitle>
            <AlertDialogDescription>
              {toDelete?.removesRow
                ? "A linha sai do Playbook e a IA deixa de usá-la."
                : "O valor é apagado e a linha volta a “não cadastrado”. O que vem do anúncio não é alterado."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={async () => {
                const row = toDelete;
                if (!row) return;
                await run(() => deleteFn({ data: { propertyId, rowId: row.id } }), "Excluído.");
                setToDelete(null);
              }}
            >
              Excluir
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* JANELA ÚNICA DO CAMPO (opção B + "janela 3", 01/11/2026): abas Texto / Nota / IA NO TOPO, miolo que rola e
          rodapé Cancelar / Salvar. Na aba Texto o campo é editado ali mesmo (campos compostos em cartões, um por
          grupo, como no guia) junto com "Quem pode ver". Códigos, senhas e acessos continuam no editor próprio. */}
      <Dialog open={!!viewRow && (narrow || viewRow.edit === "parts")} onOpenChange={(v) => { if (!v) { setView(null); setAudPick(false); } }}>
        <DialogContent aria-describedby={undefined} className="flex max-h-[90dvh] max-w-lg flex-col gap-0 overflow-hidden p-0">
          {viewRow && view ? (() => {
            const unified = !!viewRow.edit && !viewRow.secret && !DOOR_ROW_IDS.has(viewRow.id) && vd?.id === viewRow.id;
            const isParts = viewRow.edit === "parts";
            const groups = isParts ? partsFor(viewRow.id.slice(2)) : null;
            const canPickAud = !listingField(viewRow.id) && !viewRow.secret && !viewRow.id.startsWith("prov:");
            const canReplicate = !viewRow.empty && !!viewRow.edit && classifyBulkRow(viewRow.id).ok;
            const closeView = () => { setView(null); setAudPick(false); };
            const curAu = unified && vd ? vd.au : viewRow.au;
            const valueDirty = !!vd && vd.draft !== vd.init;
            const partsDirty = !!vd && JSON.stringify(vd.parts) !== JSON.stringify(vd.initParts);
            const auDirty = !!vd && vd.au !== viewRow.au;
            const noteDirty = notes[viewRow.id] !== undefined && notes[viewRow.id] !== viewRow.note;
            const save = async () => {
              if (!vd) return;
              const ok = await run(async () => {
                const audience = auDirty && canPickAud ? vd.au : undefined;
                if (isParts) {
                  if (partsDirty || audience) await partsFn({ data: { propertyId, rowId: viewRow.id, parts: vd.parts, audience } });
                } else if (valueDirty) {
                  await saveFn({ data: { propertyId, rowId: viewRow.id, value: vd.draft, audience } });
                } else if (audience) {
                  await audFn({ data: { propertyId, rowId: viewRow.id, audience } });
                }
                if (noteDirty) await noteFn({ data: { propertyId, rowId: viewRow.id, note: notes[viewRow.id] ?? "" } });
              }, "Salvo.");
              if (ok) {
                setNotes((p) => { const { [viewRow.id]: _x, ...rest } = p; return rest; });
                closeView();
              }
            };
            const audRadios = (
              <div>
                <div className={FIELD_LABEL}>Quem pode ver</div>
                <div role="radiogroup" aria-label="Quem pode ver" className="flex gap-1.5">
                  {NEW_INFO_AUD.map((o) => {
                    const on = curAu === o.au;
                    return (
                      <button
                        key={o.au}
                        type="button"
                        role="radio"
                        aria-checked={on}
                        onClick={() => vd && setVd({ ...vd, au: o.au })}
                        className={`inline-flex h-9 min-w-0 flex-1 items-center justify-center gap-1 whitespace-nowrap rounded-[10px] border px-1 text-[11.5px] font-semibold transition-colors ${
                          on ? "border-foreground/12 bg-foreground/10 text-foreground" : "border-foreground/5 bg-foreground/[0.04] text-muted-foreground"
                        }`}
                      >
                        <i className={`size-1.5 flex-none rounded-full ${o.dot}`} />
                        <span className="truncate">{o.label}</span>
                      </button>
                    );
                  })}
                </div>
                <p className="mt-1.5 text-[11.5px] leading-4 text-muted-foreground">{AUDIENCE_HELP[curAu]}</p>
              </div>
            );
            return (
              <>
                {/* CABEÇALHO NO PADRÃO DAS JANELAS (regras 5 e 6): sem ícone; título Manrope 14 px negrito com centro
                    a 24 px do topo, subtítulo 12 px cinza com centro a 44 px, margem de 16 px. */}
                <div className="min-w-0 shrink-0 pl-4 pr-11 pt-[15px]">
                  <DialogTitle className="block truncate text-sm font-bold leading-[18px] text-foreground" title={viewRow.label}>
                    {viewRow.label}
                  </DialogTitle>
                  <div className="mt-[3px] truncate text-xs leading-4 text-muted-foreground">
                    {PLAYBOOK_SECTIONS[view.idx]?.num} · {PLAYBOOK_SECTIONS[view.idx]?.title}
                  </div>
                </div>
                {/* Abas de janela (regra de 02/12/2026). */}
                <div className="mt-2.5 shrink-0 border-b border-[var(--panel-div)] px-4 pb-2.5">
                  <WindowTabs
                    ariaLabel="Conteúdo do item"
                    value={view.tab}
                    onChange={(key) => setView({ ...view, tab: key })}
                    items={[
                      { value: "texto", label: "Texto" },
                      { value: "nota", label: "Nota" },
                      { value: "ia", label: "IA" },
                    ]}
                  />
                </div>
                <div className="sg-elegant-scroll flex min-h-0 flex-1 flex-col gap-3.5 overflow-y-auto px-4 pb-4 pt-4">
                  {view.tab === "texto" && unified && vd ? (
                    <>
                      {isParts && groups ? (
                        <PartsEditor groups={groups} values={vd.parts} onChange={(id, v) => setVd({ ...vd, parts: { ...vd.parts, [id]: v } })} disabled={busy} />
                      ) : (
                        <div>
                          <div className={FIELD_LABEL}>Sua resposta</div>
                          <EditField row={viewRow} draft={vd.draft} onChange={(v) => setVd({ ...vd, draft: v })} />
                        </div>
                      )}
                      {canPickAud ? (
                        audRadios
                      ) : (
                        <div className="text-xs leading-4 text-muted-foreground">
                          Quem pode ver: <AudienceText au={viewRow.au} /> · {AUDIENCE_HELP[viewRow.au]}
                        </div>
                      )}
                      {canReplicate ? (
                        <button
                          type="button"
                          onClick={() => {
                            setReplicating(viewRow);
                            closeView();
                          }}
                          className="inline-flex flex-none items-center gap-1 self-start text-[13px] font-bold leading-[18px] text-muted-foreground hover:text-foreground"
                        >
                          <CopyPlus className="size-[13px]" />
                          Replicar
                        </button>
                      ) : null}
                    </>
                  ) : null}
                  {view.tab === "texto" && !unified ? (
                    <>
                      <div className={viewRow.empty ? "italic text-[var(--faint)]" : viewRow.secret ? "font-mono tracking-[0.15em] text-muted-foreground" : "text-foreground"}>
                        {(viewRow.secret && shown.includes(viewRow.id) ? viewRow.raw : viewRow.value).split("\n").map((line, i) => (
                          <p key={i} data-clip-row className={`break-words text-[15px] font-medium leading-[22px] ${i > 0 ? "mt-3.5" : ""}`}>
                            {viewRow.edit ? (
                              <span
                                className="ds-editable cursor-pointer"
                                role="button"
                                tabIndex={0}
                                aria-label={`Editar ${viewRow.label}`}
                                onClick={() => {
                                  const r = viewRow;
                                  closeView();
                                  startEdit(r);
                                }}
                                onKeyDown={(e) => {
                                  if (e.key === "Enter" || e.key === " ") {
                                    e.preventDefault();
                                    const r = viewRow;
                                    closeView();
                                    startEdit(r);
                                  }
                                }}
                              >
                                {line}
                              </span>
                            ) : (
                              line
                            )}
                          </p>
                        ))}
                      </div>
                      <div>
                        <span className={`inline-flex h-[22px] flex-none items-center gap-1.5 whitespace-nowrap rounded-full px-[9px] text-[10.5px] font-bold uppercase leading-none tracking-[0.1em] ${AUD_CHIP[viewRow.au]}`}>
                          <i className="inline-block size-1.5 rounded-full bg-current" />
                          {AUD_NAME[viewRow.au]}
                        </span>
                        <p className="mt-1.5 text-[12.5px] leading-[17px] text-muted-foreground">{AUDIENCE_HELP[viewRow.au]}</p>
                      </div>
                    </>
                  ) : null}
                  {view.tab === "nota" ? renderNote(viewRow, notes[viewRow.id] ?? viewRow.note, "") : null}
                  {view.tab === "ia" ? (
                    <div className="text-sm leading-5 text-muted-foreground">
                      <span className="mb-1 flex items-center gap-1.5 text-[10px] font-bold uppercase leading-tight tracking-[0.08em] text-[var(--faint)]">
                        Observação da IA · padrão do sistema
                      </span>
                      {viewRow.obs}
                    </div>
                  ) : null}
                </div>
                <div className="flex shrink-0 items-center justify-end gap-2 border-t border-border/60 bg-card px-4 py-3">
                  {unified ? (
                    <>
                      <Button variant="outline" onClick={closeView} className="h-9 rounded-[9px] px-4 text-[12.5px] font-semibold lg:rounded-[13px]">
                        Cancelar
                      </Button>
                      <Button
                        disabled={busy || (valueDirty && !vd?.draft.trim())}
                        onClick={() => void save()}
                        className="h-9 rounded-[9px] px-4 text-[12.5px] font-semibold lg:rounded-[13px]"
                      >
                        Salvar
                      </Button>
                    </>
                  ) : (
                    <Button variant="outline" onClick={closeView} className="h-9 rounded-[9px] px-4 text-[12.5px] font-semibold lg:rounded-[13px]">
                      Fechar
                    </Button>
                  )}
                </div>
              </>
            );
          })() : null}
        </DialogContent>
      </Dialog>

      {/* CELULAR — preencher/editar um campo numa janela própria (casca oficial ds-overlay). */}
      {(() => {
        const eIdx = edit ? sections.findIndex((sec) => sec.rows.some((x) => x.id === edit.id)) : -1;
        const er = eIdx >= 0 ? sections[eIdx].rows.find((x) => x.id === edit!.id) ?? null : null;
        // Acessos (como no editor antigo): nome do acesso + código + instruções no mesmo fluxo.
        const ACCESS: Record<string, { nameId: string; label: string; ph: string }> = {
          "f:codigo_da_porta": { nameId: "f:ponto_da_porta", label: "Nome da porta", ph: "Ex.: Porta principal, Fechadura, Smart lock" },
          "f:instrucoes_da_porta": { nameId: "f:ponto_da_porta", label: "Nome da porta", ph: "Ex.: Porta principal, Fechadura, Smart lock" },
          "f:codigo_do_portao": { nameId: "f:ponto_de_acesso", label: "Nome do portão", ph: "Ex.: Portão social, Portaria, Interfone" },
          "f:instrucoes_do_portao": { nameId: "f:ponto_de_acesso", label: "Nome do portão", ph: "Ex.: Portão social, Portaria, Interfone" },
        };
        const NAME_ROWS: Record<string, { label: string; ph: string }> = {
          "f:ponto_da_porta": { label: "Nome da porta", ph: "Ex.: Porta principal, Fechadura, Smart lock" },
          "f:ponto_de_acesso": { label: "Nome do portão", ph: "Ex.: Portão social, Portaria, Interfone" },
        };
        const acc = er ? ACCESS[er.id] : undefined;
        const isDoorRow = !!acc;
        const doorRow = acc ? sections.flatMap((sec) => sec.rows).find((x) => x.id === acc.nameId) ?? null : null;
        const selfName = er ? NAME_ROWS[er.id] : undefined;
        const close = () => {
          if (er) setRevealed((cur) => cur.filter((x) => x !== er.id));
          setEdit(null);
          setEditAu(null);
          setDoorName(null);
        };
        return (
          <Dialog open={narrow && !!er} onOpenChange={(v) => !v && close()}>
            <DialogContent
              aria-describedby={undefined}
              className="ds-overlay flex max-h-[90dvh] w-[calc(100vw-1.5rem)] max-w-lg flex-col gap-0 overflow-hidden rounded-[14px] border-border/80 bg-card p-0"
            >
              {er && edit ? (
                <>
                  <div className="min-w-0 shrink-0 pb-3 pl-4 pr-11 pt-[15px]">
                    <DialogTitle className="block truncate text-sm font-bold leading-[18px] text-foreground">{er.label}</DialogTitle>
                    <div className="mt-[3px] truncate text-xs leading-4 text-muted-foreground">{PLAYBOOK_SECTIONS[eIdx]?.num} · {PLAYBOOK_SECTIONS[eIdx]?.title}</div>
                  </div>
                  <div className="sg-elegant-scroll flex min-h-0 flex-1 flex-col gap-[10px] overflow-y-auto px-4 pb-4">
                    {isDoorRow && doorRow?.edit ? (
                      <div>
                        <div className={FIELD_LABEL}>{acc!.label}</div>
                        <AutoGrowField value={doorName ?? doorRow.raw ?? ""} onChange={setDoorName} placeholder={acc!.ph} />
                      </div>
                    ) : null}
                    <div>
                      <div className={FIELD_LABEL}>{selfName ? selfName.label : "Sua resposta"}</div>
                      <EditField row={er} draft={edit.draft} onChange={(v) => setEdit({ id: er.id, draft: v })} placeholder={selfName?.ph} />
                    </div>
                    {er.secret || listingField(er.id) ? (
                      <div className="text-xs leading-4 text-muted-foreground">
                        Quem pode ver: <AudienceText au={er.au} /> · {AUDIENCE_HELP[er.au]}
                      </div>
                    ) : (
                      <div>
                        <div className={FIELD_LABEL}>Quem pode ver</div>
                        <div role="radiogroup" aria-label="Quem pode ver" className="flex gap-1.5">
                          {NEW_INFO_AUD.map((o) => {
                            const on = (editAu ?? er.au) === o.au;
                            return (
                              <button
                                key={o.au}
                                type="button"
                                role="radio"
                                aria-checked={on}
                                onClick={() => setEditAu(o.au)}
                                className={`inline-flex h-9 min-w-0 flex-1 items-center justify-center gap-1 whitespace-nowrap rounded-[9px] border px-1 text-[11.5px] font-semibold transition-colors ${
                                  on ? "border-foreground/30 bg-secondary text-foreground" : "border-border bg-card text-muted-foreground"
                                }`}
                              >
                                <i className={`size-1.5 flex-none rounded-full ${o.dot}`} />
                                <span className="truncate">{o.label}</span>
                              </button>
                            );
                          })}
                        </div>
                        <div className="mt-1.5 text-[11.5px] leading-4 text-muted-foreground">{AUDIENCE_HELP[editAu ?? er.au]}</div>
                      </div>
                    )}
                  </div>
                  <div className="flex shrink-0 items-center justify-end gap-2 border-t border-border/60 bg-card px-4 py-3">
                    <Button variant="outline" onClick={close} className="h-9 rounded-[9px] px-4 text-[12.5px] font-semibold lg:rounded-[13px]">
                      Cancelar
                    </Button>
                    <Button
                      disabled={busy || !edit.draft.trim()}
                      onClick={async () => {
                        const ok = await run(async () => {
                          if (isDoorRow && doorName !== null && doorRow?.edit) {
                            await saveFn({ data: { propertyId, rowId: doorRow.id, value: doorName } });
                          }
                          return saveFn({
                            data: { propertyId, rowId: er.id, value: edit.draft, audience: editAu && editAu !== er.au ? editAu : undefined },
                          });
                        }, "Salvo.");
                        if (ok) {
                          setEdit(null);
                          setEditAu(null);
                          setDoorName(null);
                        }
                      }}
                      className="h-9 rounded-[9px] px-4 text-[12.5px] font-semibold lg:rounded-[13px]"
                    >
                      Salvar
                    </Button>
                  </div>
                </>
              ) : null}
            </DialogContent>
          </Dialog>
        );
      })()}

      {/* CELULAR — "+ Campo": todos os campos vazios da categoria (mockup "Campo-Lista"). */}
      <Dialog open={narrow && pick !== null} onOpenChange={(v) => !v && setPick(null)}>
        <DialogContent aria-describedby={undefined} className="max-w-lg gap-0 p-0">
          {pick !== null ? (
            <>
              <div className="min-w-0 shrink-0 pb-3 pl-4 pr-11 pt-[15px]">
                    <DialogTitle className="block truncate text-sm font-bold leading-[18px] text-foreground">Campos Vazios</DialogTitle>
                    <div className="mt-[3px] truncate text-xs leading-4 text-muted-foreground">{PLAYBOOK_SECTIONS[pick]?.num} · {PLAYBOOK_SECTIONS[pick]?.title}</div>
                  </div>
              <div className="sg-elegant-scroll max-h-[70dvh] overflow-y-auto px-4 pb-4">
                {groupRows((sections[pick]?.rows ?? []).filter((r) => isOptionalEmpty(r) && !revealed.includes(r.id) && edit?.id !== r.id)).map(([group, rows]) => (
                  <div key={group} className="mt-3 first:mt-0">
                    <div className="pb-1.5 text-[10.5px] font-semibold tracking-[0.04em] text-[var(--faint)]">{group}</div>
                  {rows.map((r) => {
                    const isLocked = !r.edit;
                    return (
                      <button
                        key={r.id}
                        type="button"
                        data-clip-row
                        onClick={() => {
                          setPick(null);
                          if (isLocked) {
                            setLocked(r);
                            return;
                          }
                          setOpenSection(PLAYBOOK_SECTIONS[pick]?.id ?? null);
                          setRevealed((cur) => [...cur, r.id]);
                          startEdit(r);
                        }}
                        className="flex min-h-11 w-full items-center gap-2.5 border-t border-[var(--panel-div)] px-1 text-left"
                      >
                        <span className="grid w-4 flex-none place-items-center text-muted-foreground">
                          {isLocked ? null : <Plus className="size-3.5" strokeWidth={1.8} />}
                        </span>
                        <span className={`min-w-0 flex-1 text-sm leading-5 ${isLocked ? "text-muted-foreground" : "text-foreground"}`}>{r.label}</span>
                        {isLocked ? (
                          <span className="flex-none text-[11px] font-semibold tracking-[0.04em] text-[var(--faint)]">Só no Airbnb</span>
                        ) : null}
                      </button>
                    );
                  })}
                  </div>
                ))}
              </div>
            </>
          ) : null}
        </DialogContent>
      </Dialog>

      {/* CELULAR — alerta de campo que só se edita no anúncio (mockup "Campo-Alerta"). */}
      <Dialog open={narrow && !!locked} onOpenChange={(v) => !v && setLocked(null)}>
        <DialogContent aria-describedby={undefined} className="max-w-lg gap-0 p-0">
          <div className="min-w-0 shrink-0 pb-3 pl-4 pr-11 pt-[15px]">
                    <DialogTitle className="block truncate text-sm font-bold leading-[18px] text-foreground">Edite no Airbnb</DialogTitle>
                    <div className="mt-[3px] truncate text-xs leading-4 text-muted-foreground">{(() => { const i = sections.findIndex((sec) => sec.rows.some((r) => r.id === locked?.id)); return i >= 0 ? `${PLAYBOOK_SECTIONS[i]?.num} · ${PLAYBOOK_SECTIONS[i]?.title}` : "Anúncio da plataforma"; })()}</div>
                  </div>
          <p className="px-4 pb-4 text-sm leading-5 text-foreground">
            O campo <b className="font-semibold">{locked?.label}</b> vem do anúncio na plataforma e só pode ser alterado lá. Depois de
            salvar no Airbnb, a sincronização atualiza o Playbook sozinha.
          </p>
          <div className="flex justify-end px-4 pb-4">
            <button
              type="button"
              onClick={() => setLocked(null)}
              className="inline-flex h-9 items-center rounded-[9px] bg-foreground px-[18px] text-[13px] font-bold text-background"
            >
              Entendi
            </button>
          </div>
        </DialogContent>
      </Dialog>

      {/* CELULAR — "+ Nova Info" (mockups "Nova-Info" e "Nova-Info-Aberto"). */}
      <Dialog open={narrow && !!adding} onOpenChange={(v) => !v && setAdding(null)}>
        <DialogContent aria-describedby={undefined} className="max-w-lg gap-3.5 p-4">
          {adding ? (
            <>
              <div className="-mx-4 -mt-4 min-w-0 pb-0 pl-4 pr-11 pt-[15px]">
                <DialogTitle className="block truncate text-sm font-bold leading-[18px] text-foreground">Nova Info</DialogTitle>
                <div className="mt-[3px] truncate text-xs leading-4 text-muted-foreground">
                  {PLAYBOOK_SECTIONS[adding.section - 1]?.num} · {PLAYBOOK_SECTIONS[adding.section - 1]?.title}
                </div>
              </div>
              <div>
                <div className={FIELD_LABEL}>
                  Título<span className="font-semibold normal-case tracking-[0.04em] text-warning"> · Obrigatório</span>
                </div>
                <input
                  value={adding.label}
                  onChange={(e) => setAdding({ ...adding, label: e.target.value })}
                  maxLength={120}
                  placeholder="Ex.: Horário da coleta de lixo"
                  className={`h-10 w-full rounded-[9px] border-0 px-3 text-sm text-foreground outline-none placeholder:text-[var(--faint)] ${WELL}`}
                />
              </div>
              <div>
                <div className={FIELD_LABEL}>
                  Texto<span className="font-semibold normal-case tracking-[0.04em] text-warning"> · Obrigatório</span>
                </div>
                <textarea
                  aria-label="Texto da instrução"
                  rows={2}
                  value={adding.value}
                  onChange={(e) => setAdding({ ...adding, value: e.target.value })}
                  placeholder="O que o hóspede precisa saber"
                  className={`block h-[60px] w-full resize-none rounded-[9px] border-0 px-3 py-2.5 text-sm leading-5 text-foreground outline-none placeholder:text-[var(--faint)] ${WELL}`}
                />
              </div>
              <div>
                <div className={FIELD_LABEL}>
                  Nota do Anfitrião<span className="font-semibold normal-case tracking-[0.04em] text-muted-foreground"> · Opcional</span>
                </div>
                <textarea
                  aria-label="Nota do anfitrião"
                  rows={1}
                  value={adding.note}
                  onChange={(e) => setAdding({ ...adding, note: e.target.value })}
                  placeholder="Contexto só deste imóvel, que a IA lê junto"
                  className={`block h-10 w-full resize-none rounded-[9px] border-0 px-3 py-2.5 text-sm leading-5 text-foreground outline-none placeholder:text-[var(--faint)] ${WELL}`}
                />
              </div>
              <div>
                <div className={FIELD_LABEL}>Quem Pode Ver</div>
                <Popover open={audOpen} onOpenChange={setAudOpen}>
                  <PopoverTrigger asChild>
                    <button
                      type="button"
                      className={`flex h-10 w-full items-center justify-between rounded-[9px] px-3 text-sm text-foreground ${WELL}`}
                    >
                      <span className="flex items-center gap-2">
                        <i className={`size-2 rounded-full ${NEW_INFO_AUD.find((o) => o.au === adding.au)?.dot}`} />
                        {NEW_INFO_AUD.find((o) => o.au === adding.au)?.label}
                      </span>
                      <ChevronDown className="size-3.5 text-muted-foreground" />
                    </button>
                  </PopoverTrigger>
                  <PopoverContent align="start" className="w-[var(--radix-popover-trigger-width)] rounded-xl p-1.5">
                    {NEW_INFO_AUD.map((o) => (
                      <button
                        key={o.au}
                        type="button"
                        onClick={() => {
                          setAdding({ ...adding, au: o.au });
                          setAudOpen(false);
                        }}
                        className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left ${adding.au === o.au ? "bg-[color-mix(in_oklab,var(--foreground)_7%,transparent)]" : ""}`}
                      >
                        <i className={`size-2 flex-none rounded-full ${o.dot}`} />
                        <span className="min-w-0 flex-1">
                          <span className="block text-sm leading-5 text-foreground">{o.label}</span>
                          <span className="block text-xs leading-4 text-muted-foreground">{AUDIENCE_HELP[o.au].replace(/\.$/, "")}</span>
                        </span>
                        {adding.au === o.au ? <Check className="size-3.5 flex-none text-foreground" /> : null}
                      </button>
                    ))}
                  </PopoverContent>
                </Popover>
                <div className="mt-1.5 text-xs leading-4 text-muted-foreground">{AUDIENCE_HELP[adding.au]}</div>
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setAdding(null)}
                  className="inline-flex h-9 items-center rounded-[9px] bg-[color-mix(in_oklab,var(--foreground)_4.5%,transparent)] px-4 text-[13px] font-bold text-muted-foreground"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={busy || !adding.label.trim() || !adding.value.trim()}
                  onClick={async () => {
                    let rowId = "";
                    const ok = await run(async () => {
                      const r = (await addFn({
                        data: { propertyId, section: adding.section, label: adding.label, value: adding.value, audience: adding.au },
                      })) as { rowId?: string };
                      rowId = r?.rowId ?? "";
                      if (rowId && adding.note.trim()) await noteFn({ data: { propertyId, rowId, note: adding.note } });
                    }, "Info adicionada.");
                    if (ok) setAdding(null);
                  }}
                  className="inline-flex h-9 items-center rounded-[9px] bg-foreground px-[18px] text-[13px] font-bold text-background disabled:opacity-50"
                >
                  Adicionar
                </button>
              </div>
            </>
          ) : null}
        </DialogContent>
      </Dialog>

      <Dialog open={!narrow && !!adding} onOpenChange={(v) => !v && setAdding(null)}>
        <DialogContent aria-describedby={undefined} className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Adicionar Linha / Campo</DialogTitle>
          </DialogHeader>
          {adding ? (
            <div className="space-y-3">
              <label className="block space-y-1.5">
                <span className="ds-eyebrow text-muted-foreground">Campo</span>
                <input
                  value={adding.label}
                  onChange={(e) => setAdding({ ...adding, label: e.target.value })}
                  maxLength={120}
                  placeholder="Ex.: Horário da coleta de lixo"
                  className={`h-10 w-full rounded-lg border-0 px-3 text-[13px] text-foreground outline-none ${WELL}`}
                />
              </label>
              <label className="block space-y-1.5">
                <span className="ds-eyebrow text-muted-foreground">Valor / Instrução</span>
                <textarea
                  rows={3}
                  value={adding.value}
                  onChange={(e) => setAdding({ ...adding, value: e.target.value })}
                  className={`block w-full resize-none rounded-lg border-0 px-3 py-2 text-[13px] text-foreground outline-none ${WELL}`}
                />
              </label>
              <div className="space-y-1.5">
                <span className="ds-eyebrow text-muted-foreground">Audiência</span>
                <div className="flex flex-wrap gap-2">
                  {(["G", "P", "I"] as Audience[]).map((au) => (
                    <button
                      key={au}
                      type="button"
                      onClick={() => setAdding({ ...adding, au })}
                      aria-pressed={adding.au === au}
                      className={`rounded-full ${adding.au === au ? "ring-2 ring-foreground/40" : "opacity-60"}`}
                    >
                      <AudienceChip au={au} />
                    </button>
                  ))}
                </div>
              </div>
            </div>
          ) : null}
          <DialogFooter>
            <button
              type="button"
              onClick={() => setAdding(null)}
              className={`h-9 rounded-lg px-4 text-xs font-bold text-muted-foreground ${WELL}`}
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={busy || !adding?.label.trim()}
              onClick={async () => {
                if (!adding) return;
                const ok = await run(
                  () =>
                    addFn({
                      data: { propertyId, section: adding.section, label: adding.label, value: adding.value, audience: adding.au },
                    }),
                  "Linha adicionada.",
                );
                if (ok) setAdding(null);
              }}
              className="h-9 rounded-lg bg-foreground px-4 text-xs font-bold text-background disabled:opacity-50"
            >
              Adicionar
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function EditField({ row, draft, onChange, placeholder }: { row: PlaybookRow; draft: string; onChange: (v: string) => void; placeholder?: string }) {
  const base = FIELD_BOX;
  const extra = listingExtraField(row.id);
  if (extra?.kind === "choice") {
    return (
      <select aria-label={row.label} value={draft} onChange={(e) => onChange(e.target.value)} className={`h-10 ${base}`}>
        {draft === "" ? <option value="">Escolha…</option> : null}
        {extra.options.map((o) => (
          <option key={o.value} value={o.value}>{o.label}</option>
        ))}
      </select>
    );
  }
  if (listingField(row.id)?.kind === "dynamic" && row.edit === "bool") {
    return <div role="radiogroup" aria-label={row.label} className="flex min-w-0 gap-2">
      {[{ value: "true", label: "Sim" }, { value: "false", label: "Não" }].map((option) => (
        <Button key={option.value} type="button" role="radio" aria-checked={draft === option.value}
          variant={draft === option.value ? "default" : "outline"} className="min-w-0 flex-1 whitespace-normal"
          onClick={() => onChange(option.value)}>{option.label}</Button>
      ))}
    </div>;
  }
  if (listingField(row.id)?.kind === "boolean") {
    return <div role="radiogroup" aria-label={row.label} className="flex min-w-0 gap-2">
      {[{ value: "true", label: "Permitido" }, { value: "false", label: "Não permitido" }].map((option) => (
        <Button key={option.value} type="button" role="radio" aria-checked={draft === option.value}
          variant={draft === option.value ? "default" : "outline"} className="min-w-0 flex-1 whitespace-normal"
          onClick={() => onChange(option.value)}>{option.label}</Button>
      ))}
    </div>;
  }
  if (row.edit === "bool") {
    return (
      <select aria-label={row.label || "Tipo de condomínio"} value={draft} onChange={(e) => onChange(e.target.value)} className={`h-10 ${base}`}>
        <option value="false">Não · casa independente, sem portaria</option>
        <option value="true">Sim · em condomínio</option>
      </select>
    );
  }
  if (row.edit === "access") {
    return (
      <select aria-label={row.label || "Tipo de acesso"} value={draft} onChange={(e) => onChange(e.target.value)} className={`h-10 ${base}`}>
        <option value="public">Público · sem fechadura eletrônica</option>
        <option value="pin">Com código (PIN)</option>
      </select>
    );
  }
  if (row.edit === "int") {
    return <input inputMode="numeric" aria-label={row.label || "Valor numérico"} placeholder="0" value={draft} onChange={(e) => onChange(e.target.value.replace(/\D/g, ""))} className={`h-10 ${base}`} />;
  }
  return <AutoGrowField value={draft} onChange={onChange} placeholder={placeholder} ariaLabel={row.label} />;
}

/** Caixa de resposta de 1 linha que cresce para baixo conforme o texto (nunca para o lado). */
function AutoGrowField({ value, onChange, placeholder, ariaLabel }: { value: string; onChange: (v: string) => void; placeholder?: string; ariaLabel?: string }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
    el.scrollIntoView({ block: "nearest" });
  }, [value]);
  return (
    <textarea
      ref={ref}
      rows={1}
      aria-label={ariaLabel || placeholder || "Valor da instrução"}
      value={value}
      placeholder={placeholder}
      onChange={(e) => onChange(e.target.value)}
      className={`block min-h-10 resize-none overflow-hidden whitespace-pre-wrap break-words py-[9px] leading-5 ${FIELD_BOX}`}
    />
  );
}

/** Agrupa linhas pela situação (grupo do catálogo), preservando a ordem. */
function groupRows<T extends { id: string }>(rows: T[]): Array<[string, T[]]> {
  const out = new Map<string, T[]>();
  for (const r of rows) {
    const g = groupOfRow(r.id);
    out.set(g, [...(out.get(g) ?? []), r]);
  }
  return [...out.entries()];
}
