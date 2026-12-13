import { useState, type ReactNode } from "react";
import { AIRBNB_LOCKED_MESSAGE } from "@/components/ds/LockedHint";
import { BookOpen, Copy, ExternalLink, Power } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription } from "@/components/ui/dialog";
import { TELA_CHEIA_CLASS } from "@/lib/tela-cheia";
import { cn } from "@/lib/utils";
import {
  FOOT_BTN_PRIMARY,
  FOOT_BTN_SECONDARY,
  PropertyCover,
  WINDOW_FOOT_ROW,
} from "@/components/ds/PropertyCover";
import type { PropertyListItem } from "./property-actions";
import {
  accessItemsOf,
  airbnbUrlOf,
  fullAddressOf,
  hasActiveGuide,
  openPublicGuide,
} from "./property-actions";

/**
 * JANELA "VER INFORMAÇÕES" DO IMÓVEL (mockup G1, 13/10/2026). Só leitura:
 *   · "Acesso" (porta, Wi-Fi) — dados do próprio sistema, só com copiar;
 *   · "Do Airbnb" — tudo o que chega automaticamente pela conexão com o
 *     Airbnb. Esses campos são SEMPRE bloqueados aqui (cadeado): para mudar,
 *     o usuário edita direto no anúncio, pelo botão "Abrir no Airbnb".
 * Rodapé: Abrir no Airbnb + Ver/Ativar Guia Digital (sem "Editar", pois o dado
 * de origem só se edita no anúncio). Capa do imóvel no topo (regra de 02/12/2026).
 */
function copy(value: string, label: string) {
  navigator.clipboard
    .writeText(value)
    .then(() => toast.success(`${label} copiado`))
    .catch(() => toast.error("Não foi possível copiar"));
}

function InfoRow({
  label,
  children,
  aside,
  locked,
}: {
  label: string;
  children: ReactNode;
  aside?: ReactNode;
  /** Dado do Airbnb: sem cadeado; ao tocar aparece o motivo do bloqueio. */
  locked?: boolean;
}) {
  // Valor longo cortado por falta de espaço: um toque abre por completo.
  const [open, setOpen] = useState(false);
  const [tip, setTip] = useState(false);
  return (
    <div className="relative grid min-h-[36px] grid-cols-[112px_minmax(0,1fr)_auto] items-center gap-2 px-3 py-1">
      {locked && tip ? (
        <span
          role="status"
          className="absolute left-3 top-[calc(100%-2px)] z-50 w-[min(250px,calc(100%-24px))] rounded-[10px] bg-card px-3 py-2 text-[12px] font-semibold leading-[1.4] text-foreground shadow-[0_12px_28px_-8px_rgba(0,0,0,0.3),0_0_0_1px_color-mix(in_oklab,var(--foreground)_12%,transparent)]"
        >
          {AIRBNB_LOCKED_MESSAGE}
        </span>
      ) : null}
      <span className="text-[9.5px] font-extrabold uppercase leading-tight tracking-[0.12em] text-muted-foreground">
        {label}
      </span>
      <span
        role="button"
        tabIndex={0}
        aria-expanded={open}
        title={open ? "Toque para recolher" : "Toque para ver completo"}
        onClick={() => {
          setOpen((v) => !v);
          if (locked) setTip((v) => !v);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            setOpen((v) => !v);
            if (locked) setTip((v) => !v);
          }
        }}
        className={`min-w-0 cursor-pointer text-[13px] ${locked ? "font-normal text-muted-foreground" : "font-bold"} ${
          open ? "whitespace-normal break-words" : "truncate"
        }`}
      >
        {children}
      </span>
      {aside ?? <span />}
    </div>
  );
}

function CopyBtn({ value, label }: { value: string; label: string }) {
  return (
    <button
      type="button"
      onClick={() => copy(value, label)}
      title={`Copiar ${label.toLowerCase()}`}
      aria-label={`Copiar ${label.toLowerCase()}`}
      className="grid size-6 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-foreground/[0.08] hover:text-foreground"
    >
      <Copy className="size-[13px]" />
    </button>
  );
}

function SectionTitle({ children, extra }: { children: ReactNode; extra?: string }) {
  return (
    <div className="flex items-center gap-2.5 px-1.5 text-[10.5px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
      {children}
      {extra && <em className="not-italic tracking-[0.04em] text-muted-foreground/60">{extra}</em>}
      <i className="h-px flex-1 bg-foreground/[0.08]" />
    </div>
  );
}

export function PropertyInfoDialog({
  property,
  ownerName,
  onActivateGuide,
  onOpenChange,
}: {
  property: PropertyListItem | null;
  ownerName: string;
  /** Guia inativo: o rodapé oferece "Ativar Guia Digital" (todo imóvel já nasce com o guia). */
  onActivateGuide?: (propertyId: string) => void;
  onOpenChange: (open: boolean) => void;
}) {
  const p = property;
  const airbnb = p ? airbnbUrlOf(p) : null;
  const address = p ? fullAddressOf(p) : "";
  const guide = p ? hasActiveGuide(p) : false;
  const capacity = p
    ? [
        p.airbnb_guest_count ? `${p.airbnb_guest_count} hóspedes` : null,
        p.airbnb_bedroom_count ? `${p.airbnb_bedroom_count} quartos` : null,
        p.airbnb_bed_count ? `${p.airbnb_bed_count} camas` : null,
      ]
        .filter(Boolean)
        .join(" · ")
    : "";
  const access = p ? accessItemsOf(p) : [];
  const checkin = p?.checkin_time?.slice(0, 5) || "";
  const checkout = p?.checkout_time?.slice(0, 5) || "";
  const hasAirbnbData = !!(address || checkin || checkout || capacity);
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
            {/* Capa do imóvel (regra global de 02/12/2026): título + proprietário sobre a foto. */}
            <PropertyCover
              urls={[p.hero_image_url, ...(p.gallery_images ?? [])]}
              title={p.name}
              sub={ownerName || undefined}
            />
            <DialogDescription className="sr-only">
              Informações do imóvel: acesso e dados sincronizados do Airbnb.
            </DialogDescription>
            <div data-cover-body className="sg-elegant-scroll grid min-h-0 flex-1 content-start gap-2.5 overflow-y-auto px-4 pb-3 pt-1.5">
              {access.length > 0 && (
                <>
                  <SectionTitle>Acesso</SectionTitle>
                  <div className="divide-y divide-foreground/[0.08] overflow-hidden rounded-[12px] bg-foreground/[0.04]">
                    {access.map((it) => (
                      <InfoRow
                        key={it.key}
                        label={it.label}
                        aside={<CopyBtn value={it.value} label={it.label} />}
                      >
                        <span className="tracking-[0.14em]">{it.value}</span>
                      </InfoRow>
                    ))}
                    {p.wifi_ssid && (
                      <InfoRow
                        label="Wi-Fi"
                        aside={<CopyBtn value={p.wifi_ssid} label="Nome do Wi-Fi" />}
                      >
                        {p.wifi_ssid}
                      </InfoRow>
                    )}
                    {p.wifi_password && (
                      <InfoRow
                        label="Senha do Wi-Fi"
                        aside={<CopyBtn value={p.wifi_password} label="Senha do Wi-Fi" />}
                      >
                        {p.wifi_password}
                      </InfoRow>
                    )}
                  </div>
                </>
              )}
              {hasAirbnbData && (
                <>
                  <SectionTitle extra="bloqueado">
                    Do Airbnb
                  </SectionTitle>
                  <div className="divide-y divide-foreground/[0.08] overflow-hidden rounded-[12px] bg-foreground/[0.04]">
                    {address && (
                      <InfoRow
                        label="Endereço"
                        aside={<CopyBtn value={address} label="Endereço" />}
                      >
                        {address}
                      </InfoRow>
                    )}
                    {checkin && (
                      <InfoRow label="Entrada" locked>
                        {checkin}
                      </InfoRow>
                    )}
                    {checkout && (
                      <InfoRow label="Saída" locked>
                        {checkout}
                      </InfoRow>
                    )}
                    {capacity && (
                      <InfoRow label="Capacidade" locked>
                        {capacity}
                      </InfoRow>
                    )}
                  </div>
                </>
              )}
              {access.length === 0 && !p.wifi_ssid && !p.wifi_password && !hasAirbnbData && (
                <p className="py-6 text-center text-[12.5px] text-muted-foreground">
                  Nenhuma informação cadastrada para este imóvel.
                </p>
              )}
            </div>
            {/* Rodapé padrão (02/12/2026): mesma largura, 40px; Abrir no Airbnb (contorno) + Guia Digital (degradê). */}
            <div className={WINDOW_FOOT_ROW}>
              {airbnb ? (
                <a href={airbnb} target="_blank" rel="noopener noreferrer" className={FOOT_BTN_SECONDARY}>
                  <ExternalLink /> Abrir no Airbnb
                </a>
              ) : (
                <button type="button" disabled className={FOOT_BTN_SECONDARY}>
                  <ExternalLink /> Abrir no Airbnb
                </button>
              )}
              {guide ? (
                <button type="button" className={FOOT_BTN_PRIMARY} onClick={() => openPublicGuide(p.slug)}>
                  <BookOpen /> Ver Guia Digital
                </button>
              ) : (
                <button
                  type="button"
                  className={FOOT_BTN_PRIMARY}
                  disabled={!onActivateGuide || !p.slug}
                  onClick={() => onActivateGuide?.(p.id)}
                >
                  <Power /> Ativar Guia Digital
                </button>
              )}
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
