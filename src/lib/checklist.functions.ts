import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

const quantity = z.number().int().min(0).max(30);
export const generateChecklist = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({
    tipo: z.enum(["Studio", "Apartamento", "Casa", "Quarto/Suíte"]),
    hospedes: quantity.min(1), dormitorios: quantity.min(1), banheiros: quantity.min(1),
    queen: quantity, solteiro: quantity, sofaCama: quantity,
    geladeira: quantity, frigobar: quantity, fogao: quantity,
    fogaoBocas: z.number().int().min(0).max(8), mesa: quantity, mesaLugares: quantity,
  }).parse(input))
  .handler(async ({ data, context }) => {
    if (!context.userId) throw new Error("Entre na sua conta para gerar o checklist.");
    setResponseHeader("Cache-Control", "private, no-store");
    const { montarChecklist } = await import("@/lib/checklist/catalog.server");
    return montarChecklist(data);
  });
