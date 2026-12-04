/** Curating places may not replay an old snapshot of the property dossier. */
export function curationPropertyPatch<T extends { marketplace_links: unknown }>(property: T): { marketplace_links: T["marketplace_links"] } {
  return { marketplace_links: property.marketplace_links };
}

export function curationSectionAllowed(section: string): boolean {
  return section === "property" || section === "recommendations";
}