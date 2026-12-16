import { z } from "zod";

const FIELDS: ReadonlySet<string> = new Set(["id", "ownerId", "propertyId", "from", "to", "note"]);

/** Diagnostics contain only a fixed action and count, never caller input or validation messages. */
export function parseManualBlockInput<T>(schema: z.ZodType<T>, input: unknown, action: "create" | "update"): T {
  const result = schema.safeParse(input);
  if (result.success) return result.data;
  const path = result.error.issues[0]?.path[0];
  const field = typeof path === "string" && FIELDS.has(path) ? path : "dados";
  console.error("[manual-block] invalid input", { action, issueCount: result.error.issues.length });
  throw new Error(`Dados do bloqueio incompletos (campo: ${field}). Atualize a página e tente de novo.`);
}