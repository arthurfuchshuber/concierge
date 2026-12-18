import { Clock, Copy, ExternalLink, Info } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription } from "@/components/ui/dialog";
import { TELA_CHEIA_CLASS } from "@/lib/tela-cheia";
import { cn } from "@/lib/utils";
import {
  FOOT_BTN_PRIMARY,
  FOOT_BTN_SECONDARY,
  FromAirbnbTag,
  PropertyCover,
  WINDOW_FOOT_ROW,
} from "@/components/ds/PropertyCover";
import { airbnbUrlOf, type PropertyListItem } from "./property-actions";

/**
 * "Instruções de Check-In" / "Instruções de Checkout" do imóvel (mockups aprovados, 03/12/2026), só leitura.
 *
 * Horário e instruções chegam pela conexão com o Airbnb: NUNCA se editam aqui nem no Dossiê (pedido explícito,
 * 03/12/2026: "aquilo que for integração com Airbnb não é possível editar"). Por isso os dois cards levam o selo
 * "Do Airbnb" e o botão principal abre o anúncio ("Editar no Airbnb" / "Cadastrar no Airbnb").
 *
 *  · Capa do imóvel (regra global de 02/12/2026) com o eyebrow da janela, o título e o proprietário;
 *  · Card do horário (ícone de relógio, "Até às 10:00" / "A partir das 15:00");
 *  · Card "Antes de Sair" / "Ao Chegar" com as tarefas numeradas (uma por linha do texto do anúncio).
 */
export type InstructionsKind = "checkin" | "checkout";

/** Uma tarefa por linha, sem o marcador que veio do anúncio ("•", "-", "1.", "2)"). */
export function instructionSteps(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((l) => l.replace(/^\s*(?:[•\-–—*·]+|\d+\s*[.)-])\s*/, "").trim())
    .filter(Boolean);
}

export function PropertyInstructionsDialog({
  property,
  coverUrls = [],
  kind,
  ownerName,
  onOpenChange,
}: {
  property: PropertyListItem | null;
  /** Fotos do imóvel já resolvidas pelo servidor (principal + alternativas), vindas do pai. */
  coverUrls?: string[];
  kind: InstructionsKind;
  ownerName?: string | null;
  onOpenChange: (open: boolean) => void;
}) {
  const p = property;
  const isIn = kind === "checkin";
  const title = isIn ? "Instruções de Check-In" : "Instruções de Checkout";
  const time = (isIn ? p?.checkin_time : p?.checkout_time)?.slice(0, 5) || "";
  const note = ((isIn ? p?.checkin_note : p?.checkout_note) ?? "").trim();
  const text = ((isIn ? p?.checkin_instructions : p?.checkout_instructions) ?? "").trim();
  const steps = instructionSteps(text);
  const empty = !note && steps.length === 0;
  const full = [note, steps.map((s, i) => `${i + 1}. ${s}`).join("\n")].filter(Boolean).join("\n\n");
  const airbnb = p ? airbnbUrlOf(p) : null;
  const action = empty ? "Cadastrar no Airbnb" : "Editar no Airbnb";
  return (
    <Dialog open={!!p} onOpenChange={onOpenChange}>
      <DialogContent
        cover
        className={cn(
          "sg-hero-top flex max-h-[90dvh] w-[min(420px,calc(100vw-2rem))] flex-col gap-0 overflow-hidden p-0",
          TELA_CHEIA_CLASS,
        )}
        aria-describedby={undefined}
      >
        {p && (
          <>
            <PropertyCover
              urls={coverUrls}
              eyebrow={title}
              title={p.name}
              sub={ownerName || undefined}
            />
            <DialogDescription className="sr-only">{title} deste imóvel.</DialogDescription>
            <div data-cover-body className="sg-elegant-scroll min-h-0 flex-1 overflow-y-auto px-4 pb-4 pt-1.5">
              <div className="flex flex-col gap-2.5">
                {/* Horário (do anúncio). */}
                <div className="ds-3d rounded-[14px] bg-card p-3.5">
                  <div className="flex items-center gap-3">
                    <span className="grid size-9 shrink-0 place-items-center rounded-[10px] bg-foreground/[0.06]">
                      <Clock className="size-[17px]" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="text-[12px] font-medium text-muted-foreground">
                        {isIn ? "Check-In" : "Checkout"}
                      </div>
                      <div className="truncate text-[13px] font-normal text-muted-foreground">
                        {time ? (isIn ? `A partir das ${time}` : `Até às ${time}`) : "Não informado"}
                      </div>
                    </div>
                    <FromAirbnbTag />
                  </div>
                </div>
                {/* Tarefas (do anúncio). */}
                <div className="ds-3d rounded-[14px] bg-card p-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10.5px] font-bold uppercase tracking-[0.2em] text-muted-foreground">
                      {isIn ? "Ao Chegar" : "Antes de Sair"}
                    </span>
                    <FromAirbnbTag />
                  </div>
                  {empty ? (
                    <div className="mt-3 rounded-[10px] border border-dashed border-foreground/15 px-3 py-[18px] text-center text-[13px] font-medium leading-[1.45] text-muted-foreground">
                      O anúncio ainda não tem instruções de {isIn ? "check-in" : "checkout"}.
                    </div>
                  ) : (
                    <div className="mt-1.5">
                      {note ? (
                        <p className="whitespace-pre-wrap py-3 text-[14px] font-semibold leading-[1.4]">{note}</p>
                      ) : null}
                      {steps.map((s, i) => (
                        <div
                          key={i}
                          className={cn(
                            "flex items-center gap-3 py-3",
                            (i > 0 || !!note) && "border-t border-foreground/[0.07]",
                          )}
                        >
                          <span className="grid size-6 shrink-0 place-items-center rounded-full bg-foreground/[0.06] font-display text-[12px] font-bold">
                            {i + 1}
                          </span>
                          <span className="min-w-0 text-[14px] font-medium leading-[1.4]">{s}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
                <p className="flex items-start gap-2 px-1 text-[12px] font-medium leading-[1.45] text-muted-foreground">
                  <Info className="mt-0.5 size-[13px] shrink-0" />
                  Estes dados vêm do anúncio e só podem ser alterados no Airbnb.
                </p>
              </div>
            </div>
            <div className={WINDOW_FOOT_ROW}>
              {!empty && (
                <button
                  type="button"
                  className={FOOT_BTN_SECONDARY}
                  onClick={() =>
                    navigator.clipboard
                      .writeText(full)
                      .then(() => toast.success("Instruções copiadas"))
                      .catch(() => toast.error("Não foi possível copiar"))
                  }
                >
                  <Copy /> Copiar
                </button>
              )}
              {airbnb ? (
                <a href={airbnb} target="_blank" rel="noopener noreferrer" className={FOOT_BTN_PRIMARY}>
                  <ExternalLink /> {action}
                </a>
              ) : (
                <button type="button" disabled className={FOOT_BTN_PRIMARY}>
                  <ExternalLink /> {action}
                </button>
              )}
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
