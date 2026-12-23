import { useState } from "react";
import { ImageOff, RefreshCw, Lock } from "lucide-react";
import { Button } from "@/components/ui/button";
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
import { photoAriaLabel, photoCountText, photoSlots, photoCounts } from "@/lib/images/editor-photo-status";

type Props = {
  property: Parameters<typeof photoSlots>[0];
  // lido no clique: com alterações não salvas, recarregar pede confirmação
  isDirty: () => boolean;
  // houve conflito de gravação das fotos e a pessoa ainda não recarregou
  conflict: boolean;
  reloading: boolean;
  reloadFailed: boolean;
  onReload: () => void;
};

// Faixa de fotos do editor: um espaço por foto (galeria e temas; a capa já representa a foto principal).
export function PhotoStatusStrip({ property, isDirty, conflict, reloading, reloadFailed, onReload }: Props) {
  const [confirmOpen, setConfirmOpen] = useState(false);
  const slots = photoSlots(property);
  const { total, unavailable } = photoCounts(property);
  // A capa já mostra a foto principal disponível; a faixa mostra galeria e temas, e a capa só quando indisponível.
  // A numeração ("Foto N de M") segue o conjunto completo.
  const visible = slots.map((s, i) => ({ s, n: i + 1 })).filter(({ s }) => s.group !== "hero" || s.unavailable);
  if (total === 0 && !conflict) return null;
  const click = () => (isDirty() ? setConfirmOpen(true) : onReload());
  const showReload = unavailable > 0 || conflict;
  return (
    <div className="flex flex-col gap-2" data-photo-strip>
      {unavailable > 0 ? (
        <p role="status" className="text-xs text-muted-foreground">
          {photoCountText(unavailable, total)}. Elas continuam salvas e não serão apagadas ao salvar.
        </p>
      ) : null}
      {conflict ? (
        <p role="alert" className="flex items-start gap-1.5 text-xs text-muted-foreground">
          <Lock className="mt-0.5 size-3.5 shrink-0" />
          As fotos deste imóvel mudaram enquanto você editava. Nada foi apagado e suas fotos foram protegidas. Recarregue
          as fotos e, se quiser, salve de novo.
        </p>
      ) : null}
      {reloadFailed ? (
        <p role="alert" className="text-xs text-muted-foreground">
          Não conseguimos recarregar as fotos agora. O que você está editando continua como estava. Tente de novo.
        </p>
      ) : null}
      {visible.length > 0 ? (
        <ul className="flex flex-wrap gap-1.5" aria-label="Fotos do imóvel">
          {visible.map(({ s, n }) => (
            <li
              key={s.key}
              aria-label={photoAriaLabel(n, total, s.unavailable)}
              data-photo-slot={s.unavailable ? "unavailable" : "ok"}
              className="relative size-14 overflow-hidden rounded-lg bg-secondary/60"
            >
              {s.unavailable ? (
                <span className="flex size-full flex-col items-center justify-center gap-0.5 text-[9px] leading-tight text-muted-foreground">
                  <ImageOff className="size-3.5" aria-hidden />
                  {s.group === "hero" ? "Capa indisponível" : "Indisponível"}
                </span>
              ) : (
                <img src={s.url.split("#")[0]} alt="" className="size-full object-cover" loading="lazy" />
              )}
            </li>
          ))}
        </ul>
      ) : null}
      {showReload ? (
        <div>
          <Button size="sm" variant="outline" className="rounded-full text-xs" disabled={reloading} onClick={click}>
            <RefreshCw className="size-3.5" /> {reloading ? "Recarregando…" : "Recarregar fotos"}
          </Button>
        </div>
      ) : null}
      <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Recarregar as fotos?</AlertDialogTitle>
            <AlertDialogDescription>
              Você tem alterações não salvas. Só as fotos serão atualizadas; o que você digitou continua como está.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                setConfirmOpen(false);
                onReload();
              }}
            >
              Recarregar fotos
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
