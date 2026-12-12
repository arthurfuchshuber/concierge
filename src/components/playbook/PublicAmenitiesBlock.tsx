import type { PublicAmenityCategory } from "@/lib/airbnb-public-parse";

/**
 * COMODIDADES DO ANÚNCIO POR CATEGORIA (Fase 45, 12/12/2026): seção 3 do Dossiê ("Wi-Fi, Comodidades &
 * Manuais"). Lista as comodidades que o anúncio público mostra, agrupadas pelas categorias oficiais do
 * Airbnb, cada item com o selo "Público · Airbnb". Somente leitura: sem editar e sem excluir (o anúncio é
 * soberano). Só exibição: não entra em `buildPlaybook`, então não muda o que a IA lê.
 */
export const PUBLIC_AMENITIES_SECTION_ID = "s3";

export function PublicAmenitiesBlock({
  categories,
  query = "",
  narrow = false,
}: {
  categories: PublicAmenityCategory[] | null | undefined;
  query?: string;
  narrow?: boolean;
}) {
  const q = query.trim().toLowerCase();
  const list = (categories ?? [])
    .map((c) => ({
      category: c.category,
      items: c.items.filter((i) => i.available !== false && (!q || i.name.toLowerCase().includes(q) || c.category.toLowerCase().includes(q))),
    }))
    .filter((c) => c.items.length > 0);
  if (list.length === 0) return null;
  return (
    <div
      data-public-amenities
      aria-label="Comodidades do anúncio no Airbnb"
      role="group"
      className={narrow ? "mt-6 grid min-w-0 gap-4" : "grid min-w-0 gap-4 border-t border-[var(--panel-div)] px-5 py-4 max-[900px]:px-4"}
    >
      <div className="grid gap-0.5">
        <b className="font-display text-[14px] font-bold leading-tight text-foreground">Comodidades do anúncio</b>
        <span className="text-[12px] leading-[1.45] text-muted-foreground">
          Como aparecem no Airbnb. Para mudar, edite o anúncio.
        </span>
      </div>
      {list.map((c) => (
        <section key={c.category} className="grid min-w-0 gap-1.5" aria-label={c.category}>
          <h4 className="ds-eyebrow text-muted-foreground">{c.category}</h4>
          <ul className="grid min-w-0 gap-1.5">
            {c.items.map((i) => (
              <li key={i.name} className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                <span className="min-w-0 text-[13px] leading-5 text-foreground [overflow-wrap:anywhere]">{i.name}</span>
                <span className="inline-flex shrink-0 items-center rounded-full bg-success/10 px-2 py-0.5 text-[10.5px] font-bold leading-none text-success">
                  Público · Airbnb
                </span>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
