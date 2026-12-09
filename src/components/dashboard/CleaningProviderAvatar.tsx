import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Check, RotateCcw, Search } from "lucide-react";
import { toast } from "sonner";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { getCleaningProviderBoard, setCleaningAssignment } from "@/lib/cleaning-assign.functions";
import { EDIT_BTN } from "@/components/dashboard/edit-frame";
import { useImpersonation } from "@/hooks/useImpersonation";
import { useRestorableState } from "@/lib/window-restore";

function initials(name: string) {
  const parts = name.trim().split(/\s+/);
  const second = parts.length > 1 ? parts[parts.length - 1][0] : "";
  return ((parts[0]?.[0] ?? "") + (second ?? "")).toUpperCase();
}

export function useCleaningBoard() {
  const fn = useServerFn(getCleaningProviderBoard);
  // Sempre escopado à conta ativa: nunca mistura prestadores de outra conta.
  const ownerId = useImpersonation().impersonation?.userId ?? null;
  return useQuery({
    queryKey: ["cleaning-board", ownerId],
    queryFn: () => fn({ data: { ownerId } }),
    staleTime: 30_000,
  });
}

/** Quadrado do perfil. Sem foto: as iniciais do prestador. */
function Face({
  name,
  url,
  size = 28,
  look = "default",
}: {
  name: string | null;
  url: string | null;
  size?: number;
  /**
   * "default": como sempre foi. "plain": só a letra, sem fundo (janela
   * "Limpezas Realizadas"; ali a moldura editável é do botão, não da letra).
   */
  look?: "default" | "plain";
}) {
  // 09/10/2026: o azul-bebê sumia no tema claro (letras "EV" quase invisíveis
  // sobre o quadradinho). Agora TODO modo usa o azul-escuro do sistema no
  // claro; no escuro nada muda.
  const ink = "text-[var(--cleaning-soft-foreground)] dark:text-[var(--cleaning-soft)]";
  const box = look === "plain" ? "" : "border-0 bg-[var(--action-sq-bg)]";
  return url ? (
    <img src={url} alt={name ?? ""} className="rounded-[0.3rem] object-cover" style={{ width: size, height: size }} />
  ) : (
    <span
      title={name ?? undefined}
      className={`inline-flex shrink-0 items-center justify-center ${look === "default" ? "rounded-[7px]" : "rounded-[0.3rem]"} ${box}`}
      style={look === "plain" ? { height: size } : { minWidth: size, height: size, paddingInline: name ? 5 : 0 }}
    >
      {/* Pedido explícito (09/10/2026): SEMPRE as letras do prestador, nunca a
          vassoura. Sem prestador definido ainda, um "?" no mesmo traço. */}
      <span className={`block ${look === "default" ? "text-[12px] font-extrabold" : "text-[11.5px] font-semibold"} leading-none tracking-[-0.02em] ${ink} [text-box:trim-both_cap_alphabetic]`}>
        {name ? initials(name) : "?"}
      </span>
    </span>
  );
}
void initials;

type CleaningBoard = NonNullable<ReturnType<typeof useCleaningBoard>["data"]>;

/**
 * Quem é o prestador desta limpeza: o atribuído pontualmente (limpeza manual,
 * reserva ou registro) ou, sem isso, o padrão do imóvel.
 */
function resolveCleaningProvider(
  b: CleaningBoard | undefined,
  propertyId: string,
  logId: string,
  reservationId: string | null,
) {
  const realLog = /^[0-9a-f-]{36}$/i.test(logId) ? logId : null;
  const resId = reservationId ?? (logId.startsWith("ical:") ? logId.slice(5) : null);
  // Limpeza criada manualmente (02/10/2026): o card vem como "manual:<id>".
  const manualId = logId.startsWith("manual:") ? logId.slice(7) : null;
  const assignedId =
    (manualId && b?.assigned[`s:${manualId}`]) ||
    (resId && b?.assigned[`r:${resId}`]) ||
    (realLog && b?.assigned[`l:${realLog}`]) ||
    null;
  const defaultId = b?.defaults[propertyId] ?? null;
  const currentId = assignedId ?? defaultId;
  const current = b?.providers.find((p) => p.id === currentId) ?? null;
  return { realLog, resId, manualId, assignedId, defaultId, currentId, current };
}

/**
 * Nome do prestador atribuído a esta limpeza (null = ainda "?"). Usado na
 * janela de limpezas para não repetir o nome quando quem concluiu é o próprio
 * prestador (07/11/2026).
 */
export function useCleaningProviderName(propertyId: string, logId: string, reservationId: string | null) {
  const board = useCleaningBoard();
  return resolveCleaningProvider(board.data, propertyId, logId, reservationId).current?.name ?? null;
}

/**
 * Prestador de UMA limpeza para as janelas do Financeiro (mockup Fin-15, 18/11/2026): a lista completa de
 * prestadores da conta, quem está atribuído agora e a troca pontual (só esta limpeza). Escolher o padrão do
 * imóvel limpa a atribuição pontual, como no avatar.
 */
export function useCleaningProviderControl(propertyId: string, logId: string, reservationId: string | null) {
  const board = useCleaningBoard();
  const qc = useQueryClient();
  const setFn = useServerFn(setCleaningAssignment);
  const r = resolveCleaningProvider(board.data, propertyId, logId, reservationId);
  const editable = !!(r.realLog || r.resId || r.manualId);
  async function set(providerId: string | null) {
    await setFn({
      data: {
        propertyId,
        logId: r.realLog,
        reservationId: r.resId,
        statusId: r.manualId,
        providerId: providerId && providerId === r.defaultId ? null : providerId,
      },
    });
    void qc.invalidateQueries({ queryKey: ["cleaning-board"] });
  }
  return {
    providers: board.data?.providers ?? [],
    currentId: r.currentId ?? null,
    currentName: r.current?.name ?? null,
    editable,
    set,
  };
}

/** Bolinha do responsável pela limpeza + troca pontual (só esta limpeza). */
export function CleaningProviderAvatar({
  propertyId,
  logId,
  reservationId,
  rowStyle,
  look,
}: {
  propertyId: string;
  logId: string;
  reservationId: string | null;
  /**
   * Linha "Prestador" do cartão do Kanban (CleaningInlineEditor): o NOME do
   * prestador dentro da moldura editável padrão (07/11/2026), justa ao texto e
   * com reticências quando não couber.
   */
  rowStyle?: boolean;
  /**
   * Só a janela "Limpezas Realizadas" passa isto (08/10/2026):
   * "raised" = quem pode trocar o prestador (botão com relevo);
   * "plain" = quem não pode (só a letra, sem fundo e sem toque).
   * Sem a prop, o avatar é igual ao de sempre em todo o sistema.
   */
  look?: "raised" | "plain";
}) {
  const board = useCleaningBoard();
  const qc = useQueryClient();
  const setFn = useServerFn(setCleaningAssignment);
  const [open, setOpen] = useRestorableState("CleaningProviderAvatar:CleaningProviderAvatar:open", false, { perInstance: true });
  const [q, setQ] = useState("");
  const b = board.data;
  const { realLog, resId, manualId, assignedId, defaultId, currentId, current } = resolveCleaningProvider(
    b,
    propertyId,
    logId,
    reservationId,
  );

  const filtered = useMemo(() => {
    const norm = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
    return (b?.providers ?? []).filter((p) => norm(p.name).includes(norm(q)));
  }, [b, q]);

  const m = useMutation({
    mutationFn: (providerId: string | null) =>
      setFn({ data: { propertyId, logId: realLog, reservationId: resId, statusId: manualId, providerId } }),
    onSuccess: () => {
      setOpen(false);
      void qc.invalidateQueries({ queryKey: ["cleaning-board"] });
      toast.success("Responsável desta limpeza atualizado.");
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Não foi possível direcionar."),
  });

  if (!realLog && !resId && !manualId) return null;

  // Sem permissão de editar: só mostra quem é o responsável, sem popover.
  if (look === "plain") {
    return <Face name={current?.name ?? null} url={current?.avatarUrl ?? null} size={18} look="plain" />;
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          onClick={(e) => e.stopPropagation()}
          aria-label={current ? `Responsável: ${current.name}. Trocar` : "Atribuir prestador"}
          title={current ? `Responsável: ${current.name}` : "Atribuir prestador"}
          className={
            look === "raised"
              ? EDIT_BTN
              : rowStyle
                ? `${EDIT_BTN} min-w-0 max-w-full`
                : "relative shrink-0 rounded-[0.3rem] transition hover:opacity-85"
          }
        >
          {rowStyle ? (
            <>
              <span className="min-w-0 truncate">{current ? current.name : "Atribuir prestador"}</span>
            </>
          ) : look === "raised" ? (
            <>
              {/* Janela "Limpezas Realizadas" (07/11/2026): o prestador é um dado
                  editável como tipo e valor — só a moldura de botão, sem lápis. */}
              <Face name={current?.name ?? null} url={current?.avatarUrl ?? null} size={14} look="plain" />
            </>
          ) : (
            <span className="relative shrink-0">
              <Face name={current?.name ?? null} url={current?.avatarUrl ?? null} size={28} look="default" />
              {assignedId && (
                <span className="absolute -bottom-0.5 -right-0.5 size-2.5 rounded-full border-2 border-card bg-primary" />
              )}
            </span>
          )}
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        className="w-72 max-w-[calc(100vw-2rem)] p-0"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="border-b border-border px-3 pb-2 pt-3">
          <p className="font-display text-[13px] font-bold">Responsável por esta limpeza</p>
          <p className="mt-0.5 text-[11px] text-muted-foreground">Vale só para esta limpeza.</p>
          <div className="mt-2 flex h-8 items-center gap-1.5 rounded-[0.3rem] bg-secondary/60 px-2">
            <Search className="size-3.5 text-muted-foreground" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Buscar prestador"
              aria-label="Buscar prestador"
              className="min-w-0 flex-1 bg-transparent text-[12px] outline-none"
            />
          </div>
        </div>
        <ul className="sg-elegant-scroll max-h-64 overflow-y-auto p-1">
          {filtered.length === 0 && (
            <li className="px-2 py-4 text-center text-[12px] text-muted-foreground">Nenhum prestador encontrado.</li>
          )}
          {filtered.map((p) => (
            <li key={p.id}>
              <button
                type="button"
                disabled={m.isPending}
                onClick={() => m.mutate(p.id === defaultId ? null : p.id)}
                className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left hover:bg-secondary/60"
              >
                <Face name={p.name} url={p.avatarUrl} size={24} />
                <span className="min-w-0 flex-1 break-words text-[12.5px] font-semibold">{p.name}</span>
                {p.id === defaultId && (
                  <span className="shrink-0 rounded bg-secondary px-1.5 py-0.5 text-[9.5px] font-bold uppercase text-muted-foreground">
                    Padrão
                  </span>
                )}
                {p.id === currentId && <Check className="size-3.5 shrink-0 text-primary" />}
              </button>
            </li>
          ))}
        </ul>
        {assignedId && (
          <button
            type="button"
            disabled={m.isPending}
            onClick={() => m.mutate(null)}
            className="flex w-full items-center justify-center gap-1.5 border-t border-border py-2 text-[12px] font-semibold text-muted-foreground hover:text-foreground"
          >
            <RotateCcw className="size-3.5" /> Restaurar prestador padrão
          </button>
        )}
      </PopoverContent>
    </Popover>
  );
}
