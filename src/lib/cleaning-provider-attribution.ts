/**
 * Prestador a quem uma limpeza REALIZADA pertence no financeiro (regra do titular, 10/12/2026):
 * o valor vai para o prestador vinculado, nunca para quem clicou em "Finalizar Limpeza".
 * Ordem: atribuição pontual da limpeza → prestador padrão do imóvel → quem concluiu, se for
 * prestador cadastrado (histórico sem vínculo) → sem prestador. Mesma ordem das previstas.
 */
export function resolveCleaningProviderId(input: {
  assignedProviderId: string | null;
  propertyProviderId: string | null;
  doneByProviderId: string | null;
}): string | null {
  return input.assignedProviderId ?? input.propertyProviderId ?? input.doneByProviderId ?? null;
}
