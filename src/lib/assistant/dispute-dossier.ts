// DOSSIÊ DE DISPUTA (02/12/2026, parte PURA): organiza as evidências de uma estadia e monta o rascunho para a Central de
// Resolução do Airbnb. Não inventa fato: o rascunho só afirma o que está nas evidências e deixa o valor da reivindicação
// e a descrição do dano para a pessoa preencher quando não constam.
// (Comentários de linha de propósito: bloco longo em `src/lib` entra na base do Assistente do Painel.)

export type DisputeRecord = {
  id: string;
  kind: string;
  card_mode: string;
  file_name: string | null;
  body: string | null;
  created_at: string;
  created_by_name: string | null;
  url?: string | null;
};
export type DisputeTask = { id: string; title: string; status: string; category: string | null; due_date: string | null };
export type DisputeExpense = { description: string; amount: number; due_date: string; direction: string };

export type DisputeInput = {
  propertyName: string;
  reservation: { checkin_date: string; checkout_date: string; guest_hint: string | null };
  records: DisputeRecord[];
  tasks: DisputeTask[];
  expenses: DisputeExpense[];
  motivo: string;
  valorReivindicado: number | null;
};

const brl = (v: number) => `R$ ${v.toFixed(2).replace(".", ",")}`;

export function buildDisputeDossier(i: DisputeInput) {
  const media = i.records.filter((r) => r.kind === "photo" || r.kind === "video");
  const entrada = media.filter((r) => r.card_mode === "checkin");
  const saida = media.filter((r) => r.card_mode === "checkout" || r.card_mode === "cleaning");
  const notas = i.records.filter((r) => r.kind === "note" && r.body);
  const abertas = i.tasks.filter((t) => t.status !== "done" && t.status !== "completed" && t.status !== "concluida");
  const despesas = i.expenses.filter((e) => e.direction === "payable");
  const totalDespesas = Math.round(despesas.reduce((a, e) => a + e.amount, 0) * 100) / 100;

  const lacunas: string[] = [];
  if (!entrada.length) lacunas.push("sem fotos/vídeos do check-in (estado inicial do imóvel não comprovado)");
  if (!saida.length) lacunas.push("sem fotos/vídeos do check-out ou da limpeza (estado final não comprovado)");
  if (!despesas.length) lacunas.push("sem despesa/nota lançada para o reparo");
  if (i.valorReivindicado == null) lacunas.push("valor da reivindicação não informado");

  const linhas = [
    `Prezados, solicito a análise do caso referente à estadia de ${i.reservation.checkin_date} a ${i.reservation.checkout_date} no imóvel "${i.propertyName}".`,
    "",
    `Motivo: ${i.motivo}`,
    "",
    "Evidências anexadas:",
    `- Registros do check-in: ${entrada.length}`,
    `- Registros do check-out/limpeza: ${saida.length}`,
    `- Anotações da equipe: ${notas.length}`,
    `- Despesas/comprovantes lançados: ${despesas.length}${despesas.length ? ` (total ${brl(totalDespesas)})` : ""}`,
  ];
  if (abertas.length) linhas.push(`- Pendências abertas ligadas ao caso: ${abertas.map((t) => t.title).join("; ")}`);
  linhas.push(
    "",
    i.valorReivindicado != null
      ? `Valor solicitado: ${brl(i.valorReivindicado)}.`
      : "Valor solicitado: [PREENCHER — nenhum valor foi informado].",
    "Coloco-me à disposição para fornecer qualquer informação adicional.",
  );

  return {
    imovel: i.propertyName,
    estadia: i.reservation,
    evidencias: {
      checkin: entrada.map(slim),
      checkoutELimpeza: saida.map(slim),
      anotacoes: notas.map((n) => ({ em: n.created_at, por: n.created_by_name, texto: n.body })),
      pendencias: i.tasks,
      despesas,
      totalDespesas,
    },
    lacunas,
    rascunhoCentralDeResolucao: linhas.join("\n"),
  };
}

function slim(r: DisputeRecord) {
  return { tipo: r.kind, arquivo: r.file_name, em: r.created_at, por: r.created_by_name, link: r.url ?? null };
}
