import { createServerFn, createServerOnlyFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

const quantity = z.number().int().min(0).max(30);
const ChecklistInput = z.object({
  tipo: z.enum(["Studio", "Apartamento", "Casa", "Quarto/Suíte"]),
  hospedes: quantity.min(1), dormitorios: quantity.min(1), banheiros: quantity.min(1),
  queen: quantity, solteiro: quantity, sofaCama: quantity,
  geladeira: quantity, frigobar: quantity, fogao: quantity,
  fogaoBocas: z.number().int().min(0).max(8), mesa: quantity, mesaLugares: quantity,
});

export const parseGenerateChecklist = (input: unknown) => ChecklistInput.parse(input);
export const generateChecklist = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseGenerateChecklist)
  .handler(async ({ data, context }) => {
    setResponseHeader("Cache-Control", "private, no-store");
    return runGenerateChecklist(data, context);
  });

/** Corpo da função acima, fora do server function para a API do ConciergeIA (01/01/2027) chamar a MESMA rotina da tela. */
export const runGenerateChecklist = createServerOnlyFn(async (data: ReturnType<typeof parseGenerateChecklist>, context: { userId: string }) => {
  if (!context.userId) throw new Error("Entre na sua conta para gerar o checklist.");
  const { montarChecklist } = await import("@/lib/checklist/catalog.server");
  return montarChecklist(data);
});
