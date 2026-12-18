/**
 * UX-8 v2: chave do contrato v8 das credenciais (a IA declara, o código só autoriza). DESLIGADA por padrão: SÓ o valor
 * exato `on` liga. Criar o segredo é decisão do titular, depois de merge, homologação e parecer. Desligada = a seleção
 * antiga fica INALTERADA; ligada = SÓ a nova, nunca fallback entre as duas no mesmo turno.
 */
export function credentialDecisionEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return env["GUEST_AI_CREDENTIAL_DECISION"] === "on";
}
