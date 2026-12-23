// Guia "aberto" ao público: publicado, sem PIN e sem portão de identificação. Mesma leitura do guia público
// (status ok sem cookie): quem vê o guia vê a capa; guia travado não mostra capa. Uma só definição, usada pela
// rota de prévia social e pelo cabeçalho das páginas.
export function isGuidePubliclyOpen(p: {
  published?: boolean | null;
  access_mode?: string | null;
  require_access_gate?: boolean | null;
}): boolean {
  // Fail-closed: campo ausente ou nulo conta como "não aberto".
  return p.published === true && typeof p.access_mode === "string" && p.access_mode !== "pin" && p.require_access_gate === false;
}
