export type Info = {
  tipo: "Studio" | "Apartamento" | "Casa" | "Quarto/Suíte";
  hospedes: number;
  dormitorios: number;
  banheiros: number;
  queen: number;
  solteiro: number;
  sofaCama: number;
  geladeira: number;
  frigobar: number;
  fogao: number;
  fogaoBocas: number;
  mesa: number;
  mesaLugares: number;
};

export const INFO_PADRAO: Info = {
  tipo: "Apartamento",
  hospedes: 6,
  dormitorios: 3,
  banheiros: 2,
  queen: 1,
  solteiro: 2,
  sofaCama: 1,
  geladeira: 1,
  frigobar: 0,
  fogao: 1,
  fogaoBocas: 4,
  mesa: 1,
  mesaLugares: 6,
};

export type Item = { id: string; nome: string; regra: string; qtd: number; cor?: string };
export type Categoria = { id: string; titulo: string; base: string; itens: Item[] };

/** Camas Queen e sofás-cama têm 2 lugares; solteiro tem 1. */
export function lugaresDeDormir(i: Info): number {
  return 2 * i.queen + i.solteiro + 2 * i.sofaCama;
}
export function totalCamas(i: Info): number {
  return i.queen + i.solteiro + i.sofaCama;
}
/** Diferença entre lugares de dormir e hóspedes (0 = camas atendem a capacidade). */
export function saldoDeLugares(i: Info): number {
  return lugaresDeDormir(i) - i.hospedes;
}
export function infoValida(i: Info): boolean {
  return i.hospedes > 0 && i.dormitorios > 0 && i.banheiros > 0 && saldoDeLugares(i) === 0;
}

/** Progresso: quantos itens (não quantidades) já foram marcados como comprados. */
export function progresso(cat: Categoria, marcados: ReadonlySet<string>) {
  const total = cat.itens.length;
  const feitos = cat.itens.filter((x) => marcados.has(x.id)).length;
  return { feitos, total, pct: total ? Math.round((100 * feitos) / total) : 0 };
}
