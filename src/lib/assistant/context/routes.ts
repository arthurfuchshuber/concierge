// CATÁLOGO DE ROTAS DO PAINEL para links profundos do Copiloto (02/12/2026). Fonte única: só caminhos que existem em
// `src/routes/_authenticated` (um teste confere cada um contra os arquivos). Parte PURA, sem acesso a dados.
// (Comentários de linha de propósito: bloco longo em `src/lib` entra na base do Assistente do Painel.)

export type PanelRoute = { path: string; label: string; about: string };

export const PANEL_ROUTES: PanelRoute[] = [
  {
    path: "/admin/dashboard",
    label: "Dashboard",
    about: "chegadas, saídas, fila de limpeza e esteira do dia",
  },
  { path: "/admin/dashboard/kanban", label: "Kanban", about: "esteira da operação por etapa" },
  {
    path: "/admin/dashboard/calendario",
    label: "Calendário de ocupação",
    about: "ocupação e bloqueios por imóvel",
  },
  {
    path: "/admin/dashboard/financeiro",
    label: "Financeiro",
    about: "lançamentos, limpezas e serviços",
  },
  { path: "/admin/dashboard/bancos", label: "Contas Bancárias PJ", about: "Contas da empresa pelo Open Finance e extratos" },
  {
    path: "/admin/dashboard/registros",
    label: "Registros",
    about: "fotos, vídeos e notas por estadia",
  },
  {
    path: "/admin/properties/:id",
    label: "Imóvel",
    about: "ficha e Dossiê do imóvel (trocar :id pelo id real)",
  },
  { path: "/admin/proprietarios", label: "Proprietários", about: "cadastro de proprietários" },
  { path: "/admin/prestadores", label: "Prestadores", about: "cadastro de prestadores" },
  { path: "/admin/hospedes", label: "Hóspedes", about: "hóspedes e histórico" },
  { path: "/admin/atendimento", label: "Chat Atendimento", about: "conversas com hóspedes" },
  { path: "/admin/acomodacoes", label: "Acomodações", about: "central de acomodações (em construção)" },
  { path: "/admin/guias", label: "Guias Digitais", about: "guias dos imóveis" },
  { path: "/admin/administrativo", label: "Perfil & Assinatura", about: "dados do perfil e gestão da assinatura" },
  { path: "/admin/integracoes", label: "Integrações", about: "canais e integrações da conta" },
  { path: "/admin/equipe", label: "Equipe & Permissões", about: "membros da equipe, convites e controle de acessos" },
  { path: "/admin/assinatura", label: "Assinatura", about: "plano e cobrança" },
  { path: "/admin/aprendizados", label: "Aprendizados", about: "revisão do que a IA aprendeu" },
];

// Rótulo da tela atual a partir do caminho que a interface informa (já validado por `safePath`).
export function routeLabelFor(path: string | null | undefined): string | null {
  if (!path) return null;
  const clean = path.split(/[?#]/)[0] ?? "";
  const exact = PANEL_ROUTES.find((r) => r.path === clean);
  if (exact) return exact.label;
  const dyn = PANEL_ROUTES.find(
    (r) => r.path.includes(":") && clean.startsWith(r.path.split(":")[0]!),
  );
  return dyn ? dyn.label : null;
}

export function renderRouteCatalog(): string {
  return PANEL_ROUTES.map((r) => `· [${r.label}](${r.path}) — ${r.about}`).join("\n");
}
