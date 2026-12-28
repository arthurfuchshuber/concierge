/**
 * TETO DA CHAVE CRIADA POR UM MEMBRO DA EQUIPE (28/12/2026, regra do titular: "a API precisa seguir rigorosamente
 * o que cada usuário que a conectou possui de autonomia, permissões e acessos dentro do sistema").
 *
 * A chave do titular vale pelo que foi marcado nela. A chave de um membro vale por, no máximo, o que ESSA pessoa
 * pode ver e fazer AGORA na conta: o teto é recalculado a cada chamada, então tirar uma permissão, um imóvel ou
 * a pessoa da equipe reduz ou encerra a chave na hora, sem regerar nada.
 *
 * Cada escopo da API aponta para a área das telas que o libera: o nó da árvore de permissões (com o nível exigido)
 * E as permissões da equipe (`has_member_permission`). O escopo só entra no teto com TODAS as exigências atendidas.
 * Escopo novo em `API_SCOPES` não compila sem uma linha aqui. Módulo puro (sem banco).
 */
import type { MemberPermission } from "@/lib/member-permissions.functions";
import { API_SCOPES, type ApiScope } from "./scopes";

export type ScopeNeed = {
  /** Nó da árvore de permissões; `null` = área sem nó (vale só a permissão da equipe). */
  node: string | null;
  level: "READ" | "WRITE";
  /** Permissões da equipe exigidas juntas. */
  team: readonly MemberPermission[];
  /** Área que a tela só abre para o titular ou um sócio da conta (Notas Fiscais): o resto da equipe não recebe. */
  ownerOnly?: true;
};

const need = (node: string | null, level: "READ" | "WRITE", team: readonly MemberPermission[] = []): ScopeNeed => ({ node, level, team });

const OPERATION = "tenant.dashboard";
const INTEGRATIONS = "tenant.administrativo.integracoes";
const OWNER_FINANCE = "tenant.stakeholders.proprietarios.financeiro";
const OWNER_DOCS = "tenant.stakeholders.proprietarios.documentos";
const TEAM = "tenant.administrativo.permissoes";
const OWNER_ONLY: ScopeNeed = { node: null, level: "WRITE", team: [], ownerOnly: true };

export const SCOPE_NEEDS: Record<ApiScope, ScopeNeed> = {
  "properties:read": need("tenant.guias", "READ", ["library_view"]),
  "calendar:read": need(OPERATION, "READ", ["operation_view"]),
  "reservations:read": need(OPERATION, "READ", ["operation_view"]),
  "cleanings:read": need(OPERATION, "READ", ["operation_view"]),
  "tasks:read": need(OPERATION, "READ", ["operation_view"]),
  "records:read": need(OPERATION, "READ", ["operation_view"]),
  "banks:read": need(INTEGRATIONS, "READ", ["financial_view"]),
  "finance:read": need(OWNER_FINANCE, "READ", ["financial_view"]),
  "documents:read": need(OWNER_DOCS, "READ"),
  "contracts:read": need(INTEGRATIONS, "READ"),
  // O cadastro pela API sai completo (documento, Pix, banco): a tela só mostra isso a quem vê o financeiro.
  "stakeholders:read": need("tenant.stakeholders", "READ", ["financial_view"]),
  "chat:read": need("tenant.atendimento", "READ", ["chat_view"]),
  "integrations:read": need(INTEGRATIONS, "READ"),
  "access:read": need("tenant.guias.editor.acesso", "READ", ["library_view"]),
  "guests:read": need("tenant.stakeholders.hospedes", "READ", ["guests_view"]),
  "team:read": need(TEAM, "READ"),
  "account:read": need("tenant.administrativo.assinatura", "READ"),
  "fiscal:read": OWNER_ONLY,
  "ai:read": need(null, "READ", ["ai_view"]),
  "activity:read": need(TEAM, "READ"),
  "calendar:write": need(OPERATION, "WRITE", ["operation_edit"]),
  "reservations:write": need(OPERATION, "WRITE", ["operation_edit"]),
  "cleanings:write": need(OPERATION, "WRITE", ["operation_edit"]),
  "tasks:write": need(OPERATION, "WRITE", ["operation_edit"]),
  "records:write": need(OPERATION, "WRITE", ["operation_edit"]),
  "properties:write": need("tenant.guias.editor", "WRITE", ["library_edit"]),
  "finance:write": need(OWNER_FINANCE, "WRITE", ["financial_view"]),
  "documents:write": need(OWNER_DOCS, "WRITE"),
  "contracts:write": need(INTEGRATIONS, "WRITE"),
  "stakeholders:write": need("tenant.stakeholders", "WRITE", ["financial_view"]),
  "chat:write": need("tenant.atendimento", "WRITE", ["chat_respond"]),
  "access:write": need("tenant.guias.editor.acesso", "WRITE", ["library_edit"]),
  "guests:write": need("tenant.stakeholders.hospedes", "WRITE", ["guests_edit"]),
  "team:write": need(TEAM, "WRITE"),
  "account:write": need("tenant.administrativo.assinatura", "WRITE"),
  "fiscal:write": OWNER_ONLY,
  "banks:write": need(INTEGRATIONS, "WRITE", ["financial_view"]),
  "integrations:write": need(INTEGRATIONS, "WRITE"),
  "ai:write": need(null, "WRITE", ["ai_train"]),
};

/** O que a pessoa alcança agora: escopos e imóveis (`null` = todos os imóveis da conta). */
export type MemberCeiling = { scopes: ApiScope[]; propertyIds: string[] | null };

/** Toda permissão da equipe citada no mapa (para ler de uma vez). */
export function teamPermissionsInUse(): MemberPermission[] {
  return [...new Set(API_SCOPES.flatMap((s) => SCOPE_NEEDS[s].team))];
}

/** Todo par nó + nível citado no mapa (para conferir de uma vez). */
export function treeChecksInUse(): Array<{ node: string; level: "READ" | "WRITE" }> {
  const seen = new Map<string, { node: string; level: "READ" | "WRITE" }>();
  for (const s of API_SCOPES) {
    const n = SCOPE_NEEDS[s];
    if (n.node) seen.set(`${n.node}|${n.level}`, { node: n.node, level: n.level });
  }
  return [...seen.values()];
}

/** Escopos que a pessoa pode ter, dadas as respostas da árvore e das permissões da equipe. Sem resposta = negado. */
export function scopesWithinReach(
  treeAllows: (node: string, level: "READ" | "WRITE") => boolean,
  team: Partial<Record<string, boolean>>,
  partner = false,
): ApiScope[] {
  return API_SCOPES.filter((s) => {
    const n = SCOPE_NEEDS[s];
    if (n.ownerOnly) return partner === true;
    if (n.node && !treeAllows(n.node, n.level)) return false;
    return n.team.every((p) => team[p] === true);
  });
}

/** Imóveis da chave cortados pelos imóveis da pessoa (`null` = todos). */
export function propertiesWithinReach(keyIds: string[] | null, memberIds: string[] | null): string[] | null {
  if (memberIds === null) return keyIds;
  if (keyIds === null) return memberIds;
  const allowed = new Set(memberIds);
  return keyIds.filter((id) => allowed.has(id));
}
