import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ArrowLeftRight, ExternalLink } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useImpersonation } from "@/hooks/useImpersonation";
import { useAnyWindowOpen } from "@/lib/global-overlay-store";
import { divergenceBannerMessage, type ListingDivergenceItem, type ListingDivergenceProperty } from "@/lib/listing-divergence";
import { acceptListingValue, listListingDivergences, recheckListingDivergences } from "@/lib/listing-divergence.functions";
import { TELA_CHEIA_CLASS } from "@/lib/tela-cheia";
import { useRestorableState } from "@/lib/window-restore";

/**
 * AVISO "DOSSIÊ DIFERENTE DO AIRBNB" (titular, 28/12/2026: vale sempre a informação mais recente).
 *
 * Aparece no topo do Dashboard (todos os imóveis da conta) e no topo do Dossiê (`propertyId`: só aquele imóvel)
 * enquanto houver campo em que o Dossiê ficou com um valor mais recente que o do anúncio e a conexão não envia ao
 * Airbnb (Wi-Fi, instruções, endereço, fotos…). A janela mostra os dois valores e três saídas: abrir a tela certa
 * do Airbnb, avisar que já ajustou lá (relê o anúncio) ou ficar com o valor do Airbnb.
 * Sem piscada: nada aparece até a consulta responder; falha de consulta = não desenha. Senha nunca é mostrada.
 */
export function ListingDivergenceBanner({ propertyId }: { propertyId?: string }) {
  const { impersonation } = useImpersonation();
  const ownerId = impersonation?.userId ?? null;
  const listFn = useServerFn(listListingDivergences);
  const q = useQuery({
    queryKey: ["listing-divergences", ownerId ?? "self"],
    queryFn: () => listFn({ data: { ownerId } }),
    staleTime: 60_000,
    retry: 1,
  });
  const [open, setOpen] = useRestorableState(propertyId ? "diferencas-airbnb-imovel" : "diferencas-airbnb", false);
  const windowOpen = useAnyWindowOpen();
  const all = q.data?.properties ?? [];
  const properties = propertyId ? all.filter((p) => p.propertyId === propertyId) : all;
  const items = properties.reduce((n, p) => n + p.items.length, 0);
  const show = q.isSuccess && items > 0 && !windowOpen;
  const frame = propertyId ? "print:hidden" : "w-full max-w-none px-3.5 pt-5 sm:px-5 lg:px-8 lg:pl-4 lg:pt-8";

  return (
    <>
      {show ? (
        <div className={frame}>
          <div
            role="status"
            data-listing-divergence-banner
            className="flex min-w-0 flex-wrap items-center gap-3 rounded-[var(--win-radius)] border border-warning/30 bg-warning/10 px-3.5 py-3 text-foreground"
          >
            <span className="grid size-[34px] shrink-0 place-items-center rounded-[var(--win-radius)] bg-warning/15 text-warning">
              <ArrowLeftRight className="size-[18px]" aria-hidden />
            </span>
            <p className="min-w-0 flex-1 basis-[220px] text-[12.5px] leading-[1.5] [overflow-wrap:anywhere] [text-wrap:pretty]">
              {divergenceBannerMessage(properties.length, items)}
            </p>
            <Button type="button" size="sm" variant="outline" className="w-full shrink-0 border-warning/40 sm:w-auto" onClick={() => setOpen(true)}>
              Ver Diferenças
            </Button>
          </div>
        </div>
      ) : null}
      <Dialog open={open && items > 0} onOpenChange={setOpen}>
        <DialogContent className={`w-[min(94vw,640px)] max-w-none sm:max-w-[640px] ${TELA_CHEIA_CLASS}`}>
          <DialogHeader>
            <DialogTitle className="pr-11 font-display text-[18px] font-extrabold leading-[1.2]">Diferenças com o Airbnb</DialogTitle>
            <DialogDescription className="text-[13px] leading-[1.5] text-muted-foreground [text-wrap:pretty]">
              O Dossiê ficou com a informação mais recente. O Airbnb ainda não deixa enviar estes dados pela conexão: ajuste lá ou fique com o valor do anúncio.
            </DialogDescription>
          </DialogHeader>
          <div className="grid min-w-0 gap-5">
            {properties.map((p) => (
              <PropertyDivergences key={p.propertyId} property={p} showName={!propertyId} />
            ))}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

function sinceText(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric" });
}

function PropertyDivergences({ property, showName }: { property: ListingDivergenceProperty; showName: boolean }) {
  const qc = useQueryClient();
  const acceptFn = useServerFn(acceptListingValue);
  const recheckFn = useServerFn(recheckListingDivergences);
  const [busy, setBusy] = useState<string | null>(null);
  const refresh = () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: ["listing-divergences"] }),
      qc.invalidateQueries({ queryKey: ["playbook", property.propertyId] }),
    ]);
  const accept = useMutation({
    mutationFn: (column: string) => acceptFn({ data: { propertyId: property.propertyId, column } }),
    onMutate: (column) => setBusy(column),
    onSuccess: async (r) => {
      if (r.ok) toast.success("Dossiê atualizado com o valor do Airbnb.");
      else toast.error(r.message ?? "Não foi possível usar o valor do Airbnb.");
      await refresh();
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Não foi possível usar o valor do Airbnb."),
    onSettled: () => setBusy(null),
  });
  const recheck = useMutation({
    mutationFn: () => recheckFn({ data: { propertyId: property.propertyId } }),
    onMutate: () => setBusy("@reler"),
    onSuccess: async (r) => {
      if (!r.ok) toast.error("Não consegui ler o anúncio no Airbnb agora. Tente de novo em instantes.");
      else if (r.remaining === 0) toast.success("Tudo igual: Dossiê e Airbnb estão com a mesma informação.");
      else toast.message(r.remaining === 1 ? "Ainda há 1 informação diferente no Airbnb." : `Ainda há ${r.remaining} informações diferentes no Airbnb.`);
      await refresh();
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Não consegui ler o anúncio no Airbnb agora."),
    onSettled: () => setBusy(null),
  });

  return (
    <section className="grid min-w-0 gap-2.5" aria-label={property.name}>
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
        {showName ? <h3 className="ds-card-title min-w-0 flex-1 basis-[180px]">{property.name}</h3> : <span className="min-w-0 flex-1" />}
        <Button type="button" size="sm" variant="outline" className="h-auto min-h-8 w-full whitespace-normal text-center sm:w-auto" disabled={busy !== null} onClick={() => recheck.mutate()}>
          {busy === "@reler" ? "Lendo o Airbnb…" : "Já Ajustei no Airbnb"}
        </Button>
      </div>
      <ul className="grid min-w-0 gap-2.5">
        {property.items.map((it) => (
          <DivergenceRow key={it.column} item={it} busy={busy} onAccept={() => accept.mutate(it.column)} />
        ))}
      </ul>
    </section>
  );
}

function DivergenceRow({ item, busy, onAccept }: { item: ListingDivergenceItem; busy: string | null; onAccept: () => void }) {
  const since = sinceText(item.since);
  return (
    <li className="grid min-w-0 gap-2 rounded-[var(--win-radius)] bg-[var(--panel)] p-3 ring-1 ring-border">
      <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
        <span className="min-w-0 text-[13px] font-semibold leading-[1.3] [overflow-wrap:anywhere]">{item.label}</span>
        {item.ambiguous ? <span className="rounded-full bg-warning/20 px-2 py-0.5 text-[11px] font-semibold text-warning">Conferir</span> : null}
        {item.refused ? <span className="rounded-full bg-destructive/15 px-2 py-0.5 text-[11px] font-semibold text-destructive">Airbnb recusou o envio</span> : null}
        {since ? <span className="text-[11.5px] text-muted-foreground">desde {since}</span> : null}
      </div>
      {item.secret ? (
        <p className="text-[12.5px] leading-[1.5] text-muted-foreground [text-wrap:pretty]">A senha do Dossiê é diferente da que está no anúncio.</p>
      ) : (
        <dl className="grid min-w-0 gap-1 text-[12.5px] leading-[1.5]">
          <div className="grid min-w-0 grid-cols-[auto_minmax(0,1fr)] gap-x-2">
            <dt className="text-muted-foreground">Dossiê</dt>
            <dd className="min-w-0 [overflow-wrap:anywhere]">{item.dossier ?? "Texto longo (abra o Dossiê para ver)"}</dd>
          </div>
          <div className="grid min-w-0 grid-cols-[auto_minmax(0,1fr)] gap-x-2">
            <dt className="text-muted-foreground">Airbnb</dt>
            <dd className="min-w-0 [overflow-wrap:anywhere]">{item.airbnb ?? "Conteúdo diferente no anúncio"}</dd>
          </div>
        </dl>
      )}
      {item.ambiguous ? (
        <p className="text-[12px] leading-[1.5] text-muted-foreground [text-wrap:pretty]">
          Os dois lados mudaram entre duas leituras, então não dá para saber qual é o mais recente. O Dossiê foi mantido.
        </p>
      ) : null}
      <div className="flex min-w-0 flex-wrap gap-2">
        {item.url ? (
          <Button asChild size="sm" className="h-auto min-h-8 w-full whitespace-normal text-center sm:w-auto">
            <a href={item.url} target="_blank" rel="noopener noreferrer">
              <ExternalLink className="size-[14px]" aria-hidden />
              Abrir no Airbnb
            </a>
          </Button>
        ) : null}
        <Button type="button" size="sm" variant="ghost" className="h-auto min-h-8 w-full whitespace-normal text-center sm:w-auto" disabled={busy !== null} onClick={onAccept}>
          {busy === item.column ? "Atualizando…" : "Usar o do Airbnb"}
        </Button>
      </div>
    </li>
  );
}
