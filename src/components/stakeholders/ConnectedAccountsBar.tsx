import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";
import { TELA_CHEIA_CLASS, TELA_CHEIA_QUERY } from "@/lib/tela-cheia";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Link2, Plus, Download } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import {
  listAirbnbAccounts,
  listAirbnbAccountListings,
} from "@/lib/airbnb-account.functions";
import { useImpersonation } from "@/hooks/useImpersonation";
import { PANEL_SHELL } from "@/components/dashboard/panel-chrome";
import { AirbnbAccountFlow, type AirbnbFlowRequest } from "./AirbnbAccountFlow";
import { useRestorableState } from "@/lib/window-restore";
import { WindowTabs } from "@/components/ds/WindowTabs";

/** Botão "Conectar Anúncios" na barra de busca de Proprietários/Imóveis → janela com Contas e Anúncios. */
export function ConnectedAccountsBar() {
  const { impersonation } = useImpersonation();
  const accountOwnerId = impersonation?.userId ?? null;
  const [open, setOpen] = useRestorableState("ConnectedAccountsBar:ConnectedAccountsBar:open", false, { perInstance: true });
  const [tab, setTab] = useRestorableState<"accounts" | "listings">("ConnectedAccountsBar:ConnectedAccountsBar:tab", "accounts", { perInstance: true });
  const [flow, setFlow] = useState<AirbnbFlowRequest>(null);
  // Celular/tablet (mesma quebra das telas cheias): o botão vira só o ícone.
  const [isMobile, setIsMobile] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia(TELA_CHEIA_QUERY);
    const on = () => setIsMobile(mq.matches);
    on();
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  const accountsFn = useServerFn(listAirbnbAccounts);
  const listingsFn = useServerFn(listAirbnbAccountListings);
  const accountsQ = useQuery({
    queryKey: ["airbnb-accounts", accountOwnerId ?? "self"],
    queryFn: () => accountsFn({ data: { accountOwnerId } }),
    staleTime: 0,
    refetchOnWindowFocus: true,
    retry: false,
  });
  const listingsQ = useQuery({
    queryKey: ["airbnb-account-listings", accountOwnerId ?? "self", "all-live"],
    queryFn: () => listingsFn({ data: { accountOwnerId, live: false } }),
    enabled: open && tab === "listings",
    staleTime: 0,
    retry: false,
  });
  const accounts = (accountsQ.data ?? []).filter((a) => a.status !== "disconnected");
  const titleOf = (id: string) => accounts.find((a) => a.channelId === id)?.title ?? "";

  const plural = (k: number, one: string, many: string) => `${k} ${k === 1 ? one : many}`;
  /** Botão de linha (Importar) no relevo dos cards, como no mockup "Contas Conectadas" (01/12/2026). */
  const ROW_BTN =
    "ds-3d inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full bg-card px-3 text-[13px] font-semibold transition-colors hover:bg-foreground/[0.03]";

  return (
    <>
      {/* Mockup aprovado (17/11/2026): a faixa "Airbnb · N contas · N anúncios" virou ESTE botão, dentro da
          barra de busca, à esquerda do "+" (peça larga: ícone + texto, fio à esquerda como as demais). */}
      {/* Celular (mockup Imóveis, 02/12/2026): só o ícone, no tamanho das demais peças da barra. */}
      <button
        type="button"
        data-action-wide={isMobile ? undefined : ""}
        aria-label="Conectar Anúncios"
        title="Conectar Anúncios"
        onClick={() => setOpen(true)}
        className="relative flex items-center justify-center gap-2 text-[12px] font-bold leading-none text-foreground transition-colors hover:bg-foreground/[0.04]"
      >
        <Link2 className="size-[15px] shrink-0 text-muted-foreground" />
        {isMobile ? null : <span className="whitespace-nowrap">Conectar Anúncios</span>}
      </button>

      <Dialog open={open} onOpenChange={setOpen}>
        {/* Tela cheia no celular igual às páginas (23/11/2026): cabeçalho data → título e o
            conteúdo 24px abaixo, nas margens de 14px. No computador continua como era. */}
        <DialogContent className={cn("w-[min(94vw,560px)] max-h-[90dvh] gap-0 p-4 max-md:p-0 sm:max-w-[560px]", TELA_CHEIA_CLASS)}>
          <DialogHeader className="space-y-0 pb-3 text-left">
            <DialogTitle className="pr-11 font-display text-[18px] font-extrabold">
              Contas do Airbnb
            </DialogTitle>
            <DialogDescription className="sr-only">Contas do Airbnb</DialogDescription>
          </DialogHeader>
          <div className="flex min-w-0 flex-col gap-3">
          {/* Abas de janela no modelo pílula em largura total (regra de 02/12/2026). */}
          <WindowTabs
            ariaLabel="Contas e anúncios"
            value={tab}
            onChange={(v) => setTab(v as "accounts" | "listings")}
            items={[
              { value: "accounts", label: "Contas Conectadas" },
              { value: "listings", label: "Anúncios Conectados" },
            ]}
          />

          {tab === "accounts" ? (
            <div className="grid grid-cols-[minmax(0,1fr)] gap-2">
              {accountsQ.isLoading ? (
                <p className="py-6 text-center text-[12.5px] text-muted-foreground">Buscando contas…</p>
              ) : accounts.length === 0 ? (
                <p className="py-6 text-center text-[12.5px] text-muted-foreground">Nenhuma conta no momento.</p>
              ) : (
                accounts.map((a) => (
                  <div key={a.channelId} className={`${PANEL_SHELL} flex min-w-0 items-center gap-2.5 px-3 py-2.5`}>
                    <span aria-hidden className={`size-1.5 shrink-0 rounded-full bg-current ${a.status === "active" ? "ds-ok" : "ds-atencao"}`} />
                    <span className="grid min-w-0 flex-1 gap-0.5">
                      <b className="break-words text-[13px] font-bold">{a.title}</b>
                      <span className="text-[11.5px] text-muted-foreground">
                        {a.status === "active"
                          ? `${plural(a.listings ?? 0, "anúncio", "anúncios")} · ${plural(a.imported, "importado", "importados")}`
                          : "Precisa autorizar de novo"}
                      </span>
                    </span>
                    {a.status === "active" ? (
                      <button
                        type="button"
                        onClick={() => {
                          setOpen(false);
                          setFlow({ type: "resync" });
                        }}
                        className={ROW_BTN}
                      >
                        <Download className="size-3.5" /> Importar
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setOpen(false);
                          setFlow({ type: "reconnect", channelId: a.channelId } as AirbnbFlowRequest);
                        }}
                        className={`${ROW_BTN} ds-atencao`}
                      >
                        Reconectar
                      </button>
                    )}
                  </div>
                ))
              )}
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  setFlow({ type: "connect" });
                }}
                className={`${PANEL_SHELL} inline-flex h-[42px] items-center justify-center gap-2 text-[14px] font-semibold transition-colors hover:bg-foreground/[0.02]`}
              >
                <Plus className="size-4" /> Conectar Nova Conta
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-[minmax(0,1fr)] gap-2">
              {listingsQ.isLoading ? (
                <p className="py-6 text-center text-[12.5px] text-muted-foreground">Buscando anúncios…</p>
              ) : (listingsQ.data?.listings ?? []).length === 0 ? (
                <p className="py-6 text-center text-[12.5px] text-muted-foreground">Nenhum anúncio encontrado.</p>
              ) : (
                (listingsQ.data?.listings ?? []).map((l) => (
                  <div key={l.listingId} className={`${PANEL_SHELL} flex min-w-0 items-center gap-2.5 px-3 py-2.5`}>
                    <span aria-hidden className={`size-1.5 shrink-0 rounded-full bg-current ${l.imported ? "ds-ok" : "ds-atencao"}`} />
                    <span className="grid min-w-0 flex-1 gap-0.5">
                      <b className="break-words text-[13px] font-bold leading-[19px]">{l.title}</b>
                      <span className="text-[11.5px] text-muted-foreground">
                        {titleOf(l.channelId)} · {l.imported ? "Importado" : "Não importado"}
                      </span>
                      {l.imported && l.ownerName ? (
                        <span className="mt-0.5 truncate text-[12.5px] text-foreground">{l.ownerName}</span>
                      ) : null}
                    </span>
                  </div>
                ))
              )}
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  setFlow({ type: "resync" });
                }}
                className={`${PANEL_SHELL} inline-flex h-[42px] items-center justify-center gap-2 text-[14px] font-semibold transition-colors hover:bg-foreground/[0.02]`}
              >
                <Download className="size-4" /> Importar Anúncios
              </button>
            </div>
          )}
          </div>
        </DialogContent>
      </Dialog>

      <AirbnbAccountFlow request={flow} onClose={() => setFlow(null)} />
    </>
  );
}
