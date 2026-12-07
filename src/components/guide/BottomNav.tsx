import { KeyRound, LogOut, Home as HomeIcon, Compass, Home as HouseIcon } from "lucide-react";
import { useRouterState } from "@tanstack/react-router";
import { cn } from "@/lib/utils";

export type BottomNavKey = "home" | "checkin" | "saida" | "residencia" | "explore";

export function BottomNav({
  theme,
  active,
  items,
  onSelect,
  lockedTo,
}: {
  theme: "dark" | "light";
  active: BottomNavKey;
  items: Array<{ key: BottomNavKey; label: string }>;
  onSelect: (key: BottomNavKey) => void;
  /** Quando definido, só o item com esta key responde a toque — os demais
   * ficam visualmente apagados e travados. Usado durante o onboarding
   * pós-formulário: o hóspede vê o menu real, com "Chegada" selecionado,
   * mas não consegue navegar pra outra aba até concluir as etapas. */
  lockedTo?: BottomNavKey;
}) {
  const isDark = theme === "dark";
  // Vitrine da landing (?demo=1): o guia roda numa moldura curta, então o
  // espaçador que reserva a altura da barra faz o rodapé "crescer" ao chegar
  // no fim da rolagem. Lá ele é dispensável.
  const isDemoView = useRouterState({
    select: (st) => String((st.location.search as { demo?: unknown }).demo ?? "") === "1",
  });
  if (items.length === 0) return null;

  const iconFor = (k: BottomNavKey) => {
    switch (k) {
      case "home":
        return <HomeIcon className="size-[18px]" strokeWidth={1.9} />;
      case "checkin":
        return <KeyRound className="size-[18px]" strokeWidth={1.9} />;
      case "saida":
        return <LogOut className="size-[18px]" strokeWidth={1.9} />;
      case "residencia":
        return <HouseIcon className="size-[18px]" strokeWidth={1.9} />;
      case "explore":
        return <Compass className="size-[18px]" strokeWidth={1.9} />;
    }
  };

  return (
    <>
      {/* Spacer to prevent last content from sitting under the fixed bar */}
      <div className={isDemoView ? "h-[62px]" : "h-[86px]"} aria-hidden />
      <nav
        aria-label="Navegação do guia"
        className={cn(
          "fixed inset-x-0 bottom-0 z-30 px-3",
          isDemoView ? "pb-1.5 pt-1.5" : "pb-[max(env(safe-area-inset-bottom),8px)] pt-2",
          "backdrop-blur-xl border-t",
          isDark
            ? "bg-[#080815]/85 border-white/8 shadow-[0_-20px_50px_-20px_rgba(0,0,0,0.7)]"
            : "bg-white/85 border-slate-900/[0.06] shadow-[0_-16px_40px_-24px_rgba(31,24,74,0.18)]",
        )}
      >
        {/* Altura travada: a barra nunca muda de tamanho entre abas/categorias. */}
        <ul
          className={cn(
            "mx-auto flex max-w-[490px] items-center justify-around gap-1",
            isDemoView ? "h-[46px]" : "h-[62px]",
          )}
        >
          {items.map((it) => {
            const isActive = it.key === active;
            const isLocked = !!lockedTo && it.key !== lockedTo;
            return (
              <li key={it.key} className="flex-1 min-w-0">
                <button
                  type="button"
                  onClick={() => !isLocked && onSelect(it.key)}
                  disabled={isLocked}
                  aria-disabled={isLocked || undefined}
                  className={cn(
                    "group relative flex w-full flex-col items-center justify-center rounded-[0.3rem] transition-all",
                    isDemoView ? "gap-0.5 py-0.5" : "gap-1 py-1.5",
                    isLocked ? "opacity-30 cursor-not-allowed" : "active:scale-[0.96]",
                  )}
                  aria-current={isActive ? "page" : undefined}
                >
                  <span
                    className={cn(
                      "grid place-items-center rounded-[0.3rem] transition-all",
                      isDemoView ? "size-7" : "size-10",
                      isActive
                        ? "bg-gradient-to-br from-brand-purple to-brand-magenta text-white shadow-[0_4px_16px_-4px_rgba(232,45,174,0.55)]"
                        : isDark
                          ? "text-white/60 group-hover:text-white/90"
                          : "text-slate-700/70 group-hover:text-slate-950",
                    )}
                  >
                    {iconFor(it.key)}
                  </span>
                  <span
                    className={cn(
                      "text-[10px] font-bold tracking-tight leading-none truncate max-w-full px-1",
                      isActive
                        ? isDark
                          ? "text-white"
                          : "text-slate-950"
                        : isDark
                          ? "text-white/55"
                          : "text-slate-700/72",
                    )}
                  >
                    {it.label}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </nav>
    </>
  );
}
