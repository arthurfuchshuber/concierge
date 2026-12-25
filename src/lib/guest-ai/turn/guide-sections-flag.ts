/**
 * UX-7: chave dos atalhos do guia nas respostas da IA. DESLIGADA por padrão: SÓ o valor exato `on` liga. Ligar é
 * decisão do titular e só faz sentido depois que o toque no atalho, dentro do chat do guia, abrir a seção.
 */
export function guideSectionsEnabled(
  env: Record<string, string | undefined> = process.env,
): boolean {
  return env["GUEST_AI_GUIDE_SECTIONS"] === "on";
}
