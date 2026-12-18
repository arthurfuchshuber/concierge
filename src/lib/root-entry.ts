/**
 * O que a raiz ("/") faz ao abrir (18/12/2026, ordem do titular).
 *
 * A raiz é SEMPRE a landing pública: nunca leva ao painel (`/admin`), nem com sessão ativa,
 * app instalado ou histórico. A única troca permitida é a do hóspede: aberto como app e com
 * a última rota num guia (`/g/*`), volta para o guia. Qualquer outro caso devolve `null`
 * (fica na landing).
 */
export function destinoAoAbrirRaiz(args: {
  pathname: string;
  ultimaRota: string | null | undefined;
  comoApp: boolean;
}): string | null {
  const { pathname, ultimaRota, comoApp } = args;
  if (pathname !== "/" || !comoApp) return null;
  if (typeof ultimaRota !== "string") return null;
  // Só caminho interno de guia: "/g/<slug>…", nunca "//host" nem outro prefixo.
  if (!/^\/g\/[^/\\\s]/.test(ultimaRota)) return null;
  return ultimaRota;
}
