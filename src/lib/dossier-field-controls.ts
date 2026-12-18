/** Regras puras dos controles de edição do Dossiê (Fase 55); a tela fica em `DossierFieldControls.tsx`. */
export type FieldOption = { value: string; label: string };

/** Rótulo curto o bastante para caber num botão de etiqueta. */
export const SHORT_OPTION_CHARS = 22;
/** Botões de etiqueta só para 2 a 4 opções curtas; o resto vai para a lista com busca. */
export function choiceAsSegments(options: readonly FieldOption[]): boolean {
  return (
    options.length >= 2 &&
    options.length <= 4 &&
    options.every((o) => o.label.length <= SHORT_OPTION_CHARS)
  );
}

/** Valor do contador: só dígitos; vazio fica vazio (a pessoa ainda não escolheu). */
export function clampStep(raw: string, delta: number, min: number, max: number): string {
  const n = raw === "" ? (delta > 0 ? min - 1 : min + 1) : Number(raw);
  const base = Number.isFinite(n) ? n : min;
  return String(Math.min(max, Math.max(min, base + delta)));
}
