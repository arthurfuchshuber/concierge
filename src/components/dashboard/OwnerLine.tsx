/**
 * PADRÃO ÚNICO DO PROPRIETÁRIO (16/11/2026): SEM rótulo e SEM ícone de chat,
 * só o NOME INTEIRO em destaque (cor de texto cheia). Toda tela que cita o dono
 * de um imóvel usa esta peça.
 */
export function OwnerLine({
  name,
  phone,
  country,
  phonePosition = "end",
  size = 12,
  className = "",
}: {
  /** Mantido por compatibilidade; o nome é sempre em destaque. */
  variant?: "brand" | "neutral";
  name: string | null;
  phone?: string | null;
  country?: string | null;
  phonePosition?: "adjacent" | "end";
  size?: number;
  className?: string;
}) {
  const full = name?.trim();
  if (!full) return null;
  return (
    <div className={`flex w-full min-w-0 max-w-full items-center gap-1.5 overflow-hidden text-xs ${className}`}>
      <span
        className={`${phonePosition === "end" ? "flex-1" : "shrink"} min-w-0 truncate font-semibold text-foreground`}
        title={full}
      >
        {full}
      </span>
    </div>
  );
}
