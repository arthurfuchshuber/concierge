/** Financial reads use property filters, never the property's current provider assignment.
 * The executor is filtered separately against the historical financial record. */
export function financePropertyScope(
  properties: ReadonlyArray<{ id: string }>,
  filters: { ownerFilters: readonly string[]; cityFilters: readonly string[]; propertyFilters: readonly string[]; search: string },
): string[] | undefined {
  const restricted = filters.ownerFilters.length > 0 || filters.cityFilters.length > 0 ||
    filters.propertyFilters.length > 0 || filters.search.trim().length > 0;
  return restricted ? properties.map((property) => property.id) : undefined;
}