/**
 * OPS-AUTHORITY-360 (G2/G3): fronteira de conta do Assistente nas leituras por id.
 *
 * `ctx.propertyIds` já vem fixado em UMA conta (a da pessoa, filtrada por `owner_id`) e com o recorte por residência
 * do membro. O RLS sozinho não basta: ele deixa o admin do SaaS ler qualquer conta e deixa quem participa de várias
 * contas ler todas elas. Toda ferramenta que recebe um id (imóvel, pendência) confere aqui ANTES de devolver dado.
 * Fora do escopo e inexistente dão a mesma resposta, para não revelar o que existe em outra conta.
 */
import type { AssistantToolContext } from "./tools.server";

export function propertyInScope(
  ctx: Pick<AssistantToolContext, "propertyIds">,
  propertyId: unknown,
): boolean {
  return typeof propertyId === "string" && propertyId !== "" && ctx.propertyIds.includes(propertyId);
}
