import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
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

export type ConfirmDialogOptions = {
  title: string;
  description: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  /** Ação que apaga, desconecta ou encerra algo: botão de confirmar em vermelho. */
  destructive?: boolean;
};

/**
 * Confirmação assíncrona na janela padrão do sistema (AlertDialog), no lugar
 * do `window.confirm` nativo do navegador.
 *
 * `const [askConfirm, confirmDialog] = useConfirmDialog();`
 * `if (!(await askConfirm({ title, description }))) return;`
 * e renderizar `{confirmDialog}` no JSX do componente.
 *
 * Cancelar, X, Esc ou clique fora resolvem `false`; o botão de confirmar
 * resolve `true`. Cada pedido resolve uma única vez.
 */
export function useConfirmDialog(): [(opts: ConfirmDialogOptions) => Promise<boolean>, ReactNode] {
  const [opts, setOpts] = useState<ConfirmDialogOptions | null>(null);
  const resolver = useRef<((ok: boolean) => void) | null>(null);

  const settle = useCallback((ok: boolean) => {
    const r = resolver.current;
    resolver.current = null;
    setOpts(null);
    r?.(ok);
  }, []);

  const confirm = useCallback((next: ConfirmDialogOptions) => {
    // Um pedido novo encerra o anterior como "não confirmado".
    resolver.current?.(false);
    setOpts(next);
    return new Promise<boolean>((resolve) => {
      resolver.current = resolve;
    });
  }, []);

  // Desmontou com a janela aberta: a espera termina como "não confirmado".
  useEffect(() => () => resolver.current?.(false), []);

  const dialog = (
    <AlertDialog open={!!opts} onOpenChange={(o) => !o && settle(false)}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{opts?.title}</AlertDialogTitle>
          <AlertDialogDescription asChild>
            <div className="text-sm text-muted-foreground">{opts?.description}</div>
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{opts?.cancelLabel ?? "Cancelar"}</AlertDialogCancel>
          <AlertDialogAction
            className={opts?.destructive ? "bg-destructive text-destructive-foreground hover:bg-destructive/90" : ""}
            onClick={() => settle(true)}
          >
            {opts?.confirmLabel ?? "Confirmar"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );

  return [confirm, dialog];
}
