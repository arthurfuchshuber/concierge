/**
 * Regra do titular (13/12/2026, sistema inteiro): todo título com a primeira letra de cada palavra maiúscula,
 * exceto as palavras conectoras. Título em forma de PERGUNTA segue o português comum (só a 1ª letra).
 * Palavras com maiúscula interna (ex.: "iCal", "ConciergeIA") ficam como estão.
 */
const CONECTORAS = new Set([
  "de", "do", "da", "dos", "das", "e", "o", "a", "os", "as", "em", "no", "na", "nos", "nas", "para", "por",
  "pelo", "pela", "com", "sem", "ao", "aos", "à", "às", "um", "uma", "ou", "que", "se", "seu", "sua", "seus",
  "suas", "não", "até", "como", "é",
]);

export function titleCase(text: string): string {
  if (text.trim().endsWith("?")) return text;
  let first = true;
  return text
    .split(/(\s+)/)
    .map((w) => {
      if (!w || /^\s+$/.test(w)) return w;
      const bare = w.toLowerCase().replace(/^[“”"'(]+|[“”"'(),.!?:]+$/g, "");
      let out = w;
      if (!first && CONECTORAS.has(bare)) out = w.toLowerCase();
      else if (/^\p{Ll}/u.test(w) && !/\p{Lu}/u.test(w.slice(1))) out = w[0].toUpperCase() + w.slice(1);
      if (/[\p{L}\p{N}]/u.test(w)) first = false;
      return out;
    })
    .join("");
}
