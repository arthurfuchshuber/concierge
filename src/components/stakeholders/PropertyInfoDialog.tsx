import { useState, type ReactNode } from "react";
import { BookOpen, ExternalLink, Power } from "lucide-react";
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
import { SyncedDot } from "@/components/ds/SyncedDot";
import { CopyValue } from "@/components/ds/CopyValue";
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
function InfoRow({
  label,
  children,
  copy,
  locked,
}: {
  label: string;
  children: ReactNode;
  /** Texto copiado ao clicar na informação (não existe ícone de copiar). */
  copy?: string;
  /** Dado que chega sozinho do Airbnb e não se edita aqui: bolinha verde (ou triângulo amarelo se vazio). */
  locked?: boolean;
}) {
  const empty = locked && (children === null || children === undefined || children === "");
  return (
    <div className="relative grid min-h-[36px] grid-cols-[112px_minmax(0,1fr)] items-center gap-2 px-3 py-1">
      <span className="flex items-center gap-1.5 text-[9.5px] font-extrabold uppercase leading-tight tracking-[0.12em] text-muted-foreground">
        {label}
        {locked ? <SyncedDot empty={empty} /> : null}
      </span>
      {copy ? (
        <CopyValue
          value={copy}
          label={`${label} copiado`}
          className={`truncate text-[13px] ${locked ? "font-normal text-muted-foreground" : "font-bold"}`}
        >
          {children}
        </CopyValue>
      ) : (
        <span className={`min-w-0 truncate text-[13px] ${locked ? "font-normal text-muted-foreground" : "font-bold"}`}>
          {empty ? "Não informado" : children}
        </span>
      )}
    </div>
  );
}

export function PropertyInfoDialog({
  property,
  coverUrls = [],
  ownerName,
  onActivateGuide,
  onOpenChange,
}: {
  property: PropertyListItem | null;
  /** Fotos do imóvel já resolvidas pelo servidor (principal + alternativas), vindas do pai. */
  coverUrls?: string[];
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
              urls={coverUrls}
              title={p.name}
              sub={ownerName || undefined}
            />
            <DialogDescription className="sr-only">
              Informações do imóvel: acesso e dados sincronizados do Airbnb.
            </DialogDescription>
            <div data-cover-body className="sg-elegant-scroll grid min-h-0 flex-1 content-start gap-2.5 overflow-y-auto px-4 pb-3 pt-1.5">
              {access.length > 0 && (
                <>
                  <div className="divide-y divide-foreground/[0.08] overflow-hidden rounded-[12px] bg-card shadow-[inset_0_0_0_1px_color-mix(in_oklab,var(--foreground)_12%,transparent)]">
                    {access.map((it) => (
                      <InfoRow
                        key={it.key}
                        label={it.label}
                        copy={it.value}
                      >
                        <span className="tracking-[0.14em]">{it.value}</span>
                      </InfoRow>
                    ))}
                  </div>
                  <div className="divide-y divide-foreground/[0.08] overflow-hidden rounded-[12px] bg-foreground/[0.04]">
                    {p.wifi_ssid && (
                      <InfoRow
                        label="Wi-Fi" locked
                        copy={p.wifi_ssid}
                      >
                        {p.wifi_ssid}
                      </InfoRow>
                    )}
                    {p.wifi_password && (
                      <InfoRow
                        label="Senha do Wi-Fi" locked
                        copy={p.wifi_password}
                      >
                        {p.wifi_password}
                      </InfoRow>
                    )}
                  </div>
                </>
              )}
              {hasAirbnbData && (
                <>
                  <div className="divide-y divide-foreground/[0.08] overflow-hidden rounded-[12px] bg-foreground/[0.04]">
                    {address && (
                      <InfoRow
                        label="Endereço" locked
                        copy={address}
                      >
                        {address}
                      </InfoRow>
                    )}
                  </div>
                  <div className="divide-y divide-foreground/[0.08] overflow-hidden rounded-[12px] bg-foreground/[0.04]">
                    {checkin && (
                      <InfoRow label="Check-In" locked copy={checkin}>
                        {checkin}
                      </InfoRow>
                    )}
                    {checkout && (
                      <InfoRow label="Checkout" locked copy={checkout}>
                        {checkout}
                      </InfoRow>
                    )}
                  </div>
                  <div className="divide-y divide-foreground/[0.08] overflow-hidden rounded-[12px] bg-foreground/[0.04]">
                    {capacity && (
                      <InfoRow label="Capacidade" locked copy={capacity}>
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
