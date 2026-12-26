/** Item do manual que é regra da casa (o guia mostra à parte). Mesmo critério de `isRule` na página do guia (teste ux7). */
export function isGuideRule(item: { title: string; description?: string | null }): boolean {
  const s = `${item.title} ${item.description ?? ""}`.toLowerCase();
  return /(regra|norma|polít|proibi|não\s+|no\s+smoking|rule|policy)/i.test(s);
}
