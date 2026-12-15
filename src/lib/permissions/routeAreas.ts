/**
 * Mapa rota → CATEGORIA de permissão (página do menu lateral).
 * Usado pela navegação e pelo bloqueio de páginas em `/admin`.
 */
export const ROUTE_PERMISSIONS: Array<{ prefix: string; permission: string }> = [
  // Conta do cliente
  { prefix: "/admin/dashboard", permission: "tenant.dashboard" },
  { prefix: "/admin/guias", permission: "tenant.guias" },
  // Acomodações (15/12/2026, "Em construção"): mesma área dos Guias, para nenhuma conta ficar bloqueada.
  { prefix: "/admin/acomodacoes", permission: "tenant.guias" },
  { prefix: "/admin/properties", permission: "tenant.guias.editor" },
  { prefix: "/admin/stakeholders", permission: "tenant.stakeholders" },
  { prefix: "/admin/proprietarios", permission: "tenant.stakeholders" },
  { prefix: "/admin/prestadores", permission: "tenant.stakeholders" },
  { prefix: "/admin/hospedes", permission: "tenant.stakeholders.hospedes" },
  { prefix: "/admin/atendimento", permission: "tenant.atendimento" },
  // Aprendizados da IA (25/11/2026): mesma área do Atendimento; aprovar exige ainda titular/admin/`ai_train` (RPC).
  { prefix: "/admin/aprendizados", permission: "tenant.atendimento" },
  { prefix: "/admin/administrativo", permission: "tenant.administrativo" },
  { prefix: "/admin/assinatura", permission: "tenant.administrativo.assinatura" },
  { prefix: "/admin/integracoes", permission: "tenant.administrativo.integracoes" },
  // Membros da equipe: mesma permissão das operações `equipe.read`/`equipe.write`.
  { prefix: "/admin/equipe", permission: "tenant.administrativo.permissoes" },
  // Admin do SaaS
  { prefix: "/admin/clientes", permission: "admin.clientes" },
  { prefix: "/admin/recomendacoes-sigma", permission: "admin.recomendacoes-sigma" },
  { prefix: "/admin/admins", permission: "admin.admins" },
];

export const ROUTE_PERMISSION_LIST = [
  ...new Set(ROUTE_PERMISSIONS.map((r) => r.permission)),
];

export function permissionForPath(pathname: string): string | null {
  const match = ROUTE_PERMISSIONS.filter((r) => pathname.startsWith(r.prefix)).sort(
    (a, b) => b.prefix.length - a.prefix.length,
  )[0];
  return match?.permission ?? null;
}
