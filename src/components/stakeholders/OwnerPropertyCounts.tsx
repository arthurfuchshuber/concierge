import { Link } from "@tanstack/react-router";
import { Home } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import type { PropertyIntegrationSummary } from "@/lib/property-connection";

/**
 * FAIXA DO CARD DO PROPRIETÁRIO — "X ativos" e "Y inativos" lado a lado, só o
 * número e a palavra (singular com 1, plural com 2 ou mais), sem seta e sem a
 * palavra "imóveis" (mockup aprovado, 13/10/2026, opção C). A situação vem da
 * integração com o Airbnb (ver `property-connection.ts`).
 *
 * Cada lado SÓ aparece quando o número é maior que zero; sem nenhum dos dois,
 * o rodapé inteiro some. Tocar num lado abre o tooltip com a lista dos
 * imóveis — cada linha leva à ficha do imóvel.
 */
function fmtSync(iso: string | null): string {
  if (!iso) return "conectado";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "conectado";
  const now = new Date();
  const same = d.toDateString() === now.toDateString();
  const hh = d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  return same
    ? `sincronizado hoje, ${hh}`
    : `sincronizado em ${d.toLocaleDateString("pt-BR", { day: "2-digit", month: "short" }).replace(".", "")}`;
}

function CountButton({
  tone,
  count,
  singular,
  plural,
  title,
  items,
  footer,
  align,
  withIcon,
}: {
  /** Ícone de casa no lugar do ponto colorido (card do proprietário, mockup 01/12/2026). */
  withIcon?: boolean;
  tone: "ok" | "falta";
  count: number;
  singular: string;
  plural: string;
  title: string;
  items: Array<{ id: string; name: string; sub: string }>;
  footer: string;
  align: "start" | "end";
}) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          onClick={(e) => e.stopPropagation()}
          className={
            withIcon
              ? "-mx-1 inline-flex h-6 items-center gap-1.5 rounded-[6px] px-1 text-[12.5px] font-medium text-foreground/80 transition-colors hover:bg-foreground/[0.05] data-[state=open]:bg-foreground/[0.06]"
              : "-mx-2 inline-flex h-8 items-center gap-1.5 rounded-[8px] px-2 text-[12px] font-semibold text-muted-foreground transition-colors hover:bg-foreground/[0.05] data-[state=open]:bg-foreground/[0.06] data-[state=open]:shadow-[inset_0_0_0_1px_color-mix(in_oklab,var(--foreground)_10%,transparent)]"
          }
        >
          {withIcon ? (
            <Home aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
          ) : (
            <span
              aria-hidden
              className={`size-1.5 shrink-0 rounded-full bg-current ${tone === "ok" ? "ds-ok" : "ds-falta"}`}
            />
          )}
          <span>
            <b className="font-extrabold text-foreground tabular-nums">{count}</b>{" "}
            {count === 1 ? singular : plural}
          </span>
        </button>
      </PopoverTrigger>
      <PopoverContent
        align={align}
        onClick={(e) => e.stopPropagation()}
        className="w-[290px] p-1.5"
      >
        <p className="ds-eyebrow flex items-center gap-2 px-2.5 pb-2 pt-2.5 text-[10px] tracking-[0.2em] text-muted-foreground">
          <span
            aria-hidden
            className={`size-1.5 rounded-full bg-current ${tone === "ok" ? "ds-ok" : "ds-falta"}`}
          />
          {title}
        </p>
        <ul>
          {items.map((it) => (
            <li key={it.id}>
              <Link
                to="/admin/properties/$id"
                params={{ id: it.id }}
                className="flex items-center gap-2.5 rounded-[9px] px-2.5 py-2 transition-colors hover:bg-foreground/[0.05]"
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[12.5px] font-semibold text-foreground">
                    {it.name}
                  </span>
                  <span className="mt-0.5 block truncate text-[11px] text-muted-foreground">
                    {it.sub}
                  </span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
        <p className="mt-1 border-t border-foreground/[0.06] px-2.5 pb-1.5 pt-2 text-[11px] text-muted-foreground">
          {footer}
        </p>
      </PopoverContent>
    </Popover>
  );
}

export function OwnerPropertyCounts({
  summary,
  withIcon,
}: {
  summary: PropertyIntegrationSummary;
  /** Linha do card do proprietário: casa + "N Imóvel Ativo" (mockup 01/12/2026). */
  withIcon?: boolean;
}) {
  const { activeCount, inactiveCount, activeItems, inactiveItems } = summary;
  if (activeCount === 0 && inactiveCount === 0) return <span />;
  const place = (c?: string | null, s?: string | null) =>
    [c, s].filter(Boolean).join(" / ") || "Sem localização";
  return (
    <div className="flex min-w-0 items-center gap-3.5">
      {activeCount > 0 ? (
        <CountButton
          tone="ok"
          count={activeCount}
          singular="Imóvel Ativo"
          plural="Imóveis Ativos"
          title={`${activeCount} ${activeCount === 1 ? "Imóvel Ativo" : "Imóveis Ativos"}`}
          items={activeItems.map((p) => ({
            id: p.id,
            name: p.name,
            sub: `${place(p.city, p.state)} · ${fmtSync(p.syncedAt)}`,
          }))}
          footer="Dados vindos da conexão com o Airbnb"
          align="start"
          withIcon={withIcon}
        />
      ) : null}
      {inactiveCount > 0 ? (
        <CountButton
          tone="falta"
          count={inactiveCount}
          singular="Imóvel Inativo"
          plural="Imóveis Inativos"
          title={`${inactiveCount} ${inactiveCount === 1 ? "Imóvel Inativo" : "Imóveis Inativos"}`}
          items={inactiveItems.map((p) => ({
            id: p.id,
            name: p.name,
            sub: `${place(p.city, p.state)} · ${
              p.lastSyncedAt
                ? `sem sincronizar desde ${new Date(p.lastSyncedAt).toLocaleDateString("pt-BR", { day: "2-digit", month: "short" }).replace(".", "")}`
                : "sem conexão com o Airbnb"
            }`,
          }))}
          footer="Reconecte o anúncio para voltar a ativo"
          align="start"
          withIcon={withIcon}
        />
      ) : null}
    </div>
  );
}
