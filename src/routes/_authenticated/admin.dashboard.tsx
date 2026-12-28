import { useEffect, useState } from "react";
import { createFileRoute, Outlet } from "@tanstack/react-router";
import { SyncAlertBanner } from "@/components/stakeholders/SyncAlertBanner";
import { CredentialsMissingBanner } from "@/components/dashboard/CredentialsMissingBanner";
import { ListingDivergenceBanner } from "@/components/dashboard/ListingDivergenceBanner";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { useRestorableState } from "@/lib/window-restore";

export const Route = createFileRoute("/_authenticated/admin/dashboard")({
  component: OperationLayout,
});

function OperationLayout() {
  const [returned, setReturned] = useRestorableState<null | string>("admin.dashboard:OperationLayout:returned", null, { perInstance: true });
  // Retorno da autorização do Airbnb: avisa a janela de conexão (outra aba), explica e limpa o endereço.
  useEffect(() => {
    const url = new URL(window.location.href);
    const status = url.searchParams.get("airbnb");
    if (!status) return;
    try {
      localStorage.setItem("airbnb-oauth-return", JSON.stringify({ status, at: Date.now() }));
    } catch {
      /* silent — browser storage may be restricted */
    }
    url.searchParams.delete("airbnb");
    window.history.replaceState(null, "", url.pathname + url.search + url.hash);
    setReturned(status);
  }, []);

  return (
    <>
      <SyncAlertBanner />
      <CredentialsMissingBanner />
      <ListingDivergenceBanner />
      <Outlet />
      <Dialog open={!!returned} onOpenChange={(o) => !o && setReturned(null)}>
        <DialogContent className="max-w-[380px]">
          <DialogTitle className="pr-11 font-display text-[16px] font-extrabold leading-[1.2]">
            Você voltou do Airbnb
          </DialogTitle>
          <DialogDescription asChild>
            <div className="grid gap-2 text-[13px] leading-[1.55]">
              {returned === "falhou" ? (
                <p>A autorização não foi concluída no Airbnb. Nenhum anúncio foi importado.</p>
              ) : null}
              <p>
                Retorne à aba anterior: a janela de conexão confere sozinha se uma conta nova
                entrou.
              </p>
              <p>
                <b className="text-foreground">Quer conectar outra conta?</b> Na janela de conexão,
                toque em “Copiar link direto”, abra numa janela anônima e entre com a conta
                certa.
              </p>
            </div>
          </DialogDescription>
          <div className="grid gap-2">
            <Button onClick={() => window.close()}>Fechar esta aba</Button>
            <Button variant="outline" onClick={() => setReturned(null)}>
              Continuar aqui
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
