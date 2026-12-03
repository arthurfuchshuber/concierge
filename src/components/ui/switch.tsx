import * as React from "react";
import * as SwitchPrimitives from "@radix-ui/react-switch";

import { cn } from "@/lib/utils";

/**
 * Chave padrão do sistema (REGRA GLOBAL, 02/12/2026 — modelo aprovado nos cards da página Imóveis): 24×14px,
 * LIGADA verde (trilha rgba(127,183,154,0.35) + bolinha #7fb79a) e DESLIGADA cinza ofuscado (trilha foreground 8%
 * + bolinha muted-foreground). Vale para TODAS as chaves do sistema; `size="lg"` (36×20px) só existe para o caso
 * raro de precisar de alvo de toque maior.
 */
const Switch = React.forwardRef<
  React.ElementRef<typeof SwitchPrimitives.Root>,
  React.ComponentPropsWithoutRef<typeof SwitchPrimitives.Root> & { size?: "default" | "lg" }
>(({ className, size = "default", ...props }, ref) => (
  <SwitchPrimitives.Root
    className={cn(
      "peer inline-flex shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:cursor-not-allowed disabled:opacity-50 data-[state=checked]:bg-[rgba(127,183,154,0.35)] data-[state=unchecked]:bg-foreground/[0.08]",
      size === "lg" ? "h-5 w-9" : "h-3.5 w-6",
      className,
    )}
    {...props}
    ref={ref}
  >
    <SwitchPrimitives.Thumb
      className={cn(
        "pointer-events-none block rounded-full ring-0 transition-transform data-[state=checked]:bg-[#7fb79a] data-[state=unchecked]:translate-x-0 data-[state=unchecked]:bg-muted-foreground",
        size === "lg" ? "h-4 w-4 data-[state=checked]:translate-x-4" : "h-2.5 w-2.5 data-[state=checked]:translate-x-2.5",
      )}
    />
  </SwitchPrimitives.Root>
));
Switch.displayName = SwitchPrimitives.Root.displayName;

export { Switch };
