/**
 * M7.6.4-F1: chave dos valores autorizados da Guest AI. DESLIGADA por padrão: SÓ o valor exato `on` liga
 * (`ON`, ` on `, `1`, `true`, vazio ou qualquer outro = desligada). Só o servidor lê. Criar o segredo é decisão
 * do titular, depois de merge, homologação e parecer: esta chave não concede leitura nem autorização por si.
 */
export function guestMonetaryEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return env["GUEST_AI_MONETARY"] === "on";
}
