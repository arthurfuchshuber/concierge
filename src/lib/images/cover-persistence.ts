/** H5.2 Onda 1 / PR 1C: capas assinadas vivem só em memória. Esta é a regra de persistência do cache de consultas. */
export const PROPERTY_COVERS_KEY = "property-covers";

export function shouldPersistQuery(query: {
  state: { status: string };
  queryKey: readonly unknown[];
}): boolean {
  return query.state.status === "success" && query.queryKey[0] !== PROPERTY_COVERS_KEY;
}

/** Logout ou troca de identidade: remove TODAS as capas do cache em memória. */
export function clearPropertyCovers(qc: {
  removeQueries: (f: { queryKey: readonly unknown[] }) => void;
}) {
  qc.removeQueries({ queryKey: [PROPERTY_COVERS_KEY] });
}
