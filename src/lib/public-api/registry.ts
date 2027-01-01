/**
 * REGISTRO ÚNICO DA API DO CONCIERGEIA v1 (17/12/2026, diretriz do titular: a API é dinâmica e elástica).
 *
 * Tudo o que a API oferece está listado AQUI, uma vez: a janela de chaves, o endereço `/capabilities` (que diz a
 * cada chave o que ela pode fazer agora) e os testes leem desta lista. Um teste quebra se existir rota sem
 * registro, registro sem rota, ou método/permissão diferente do que a rota declara; então recurso ou ação nova
 * entra em todos os lugares de uma vez, e o que sai, sai de todos.
 *
 * Os CAMPOS do imóvel não ficam aqui: vêm do catálogo do Dossiê, das configurações do anúncio no Airbnb e das
 * linhas criadas à mão (`property-fields.ts`, `listing-fields.ts`), lidos a cada chamada. Puro e seguro para o
 * navegador.
 */
import type { ApiScope } from "./scopes";

export type ApiResourceMethod = "GET" | "POST" | "PATCH" | "DELETE";
export type ApiResource = {
  method: ApiResourceMethod;
  /** Caminho depois de `/api/public/v1`, com `{id}` nos parâmetros. */
  path: string;
  /** Permissão exigida na entrada; `null` = qualquer chave válida. */
  scope: ApiScope | null;
  /** Permissão a mais exigida só quando a chamada mexe em valores. */
  needs?: ApiScope;
  what: string;
  params: string;
  /** A rota também entrega o que é da própria pessoa (Contas Bancárias PF) e abre com o escopo só individual. */
  personal?: true;
};

export const API_RESOURCES: readonly ApiResource[] = [
  { method: "GET", path: "/capabilities", scope: null, what: "O que esta chave pode fazer agora: endereços, permissões e campos", params: "nenhum" },
  { method: "GET", path: "/openapi.json", scope: null, what: "Especificação OpenAPI 3.0 desta API, gerada das rotas, ações e permissões", params: "nenhum" },
  { method: "GET", path: "/properties", scope: "properties:read", what: "Imóveis", params: "property_id" },
  { method: "GET", path: "/owners", scope: "properties:read", what: "Proprietários cadastrados e os imóveis vinculados a cada um", params: "nenhum" },
  { method: "GET", path: "/properties/{id}/fields", scope: "properties:read", what: "Campos do imóvel: Dossiê, taxas e regras do anúncio e linhas criadas à mão, sem dados de acesso", params: "nenhum" },
  { method: "PATCH", path: "/properties/{id}/fields", scope: "properties:write", needs: "finance:write", what: "Altera um campo; taxas e regras do anúncio seguem para o Airbnb", params: "field, value ou parts, dry_run" },
  { method: "POST", path: "/properties/{id}/fields", scope: "properties:write", what: "Cria uma linha nova no Dossiê do imóvel", params: "label, value, section, audience" },
  { method: "DELETE", path: "/properties/{id}/fields", scope: "properties:write", what: "Exclui uma linha criada à mão ou limpa um campo manual", params: "field" },
  { method: "GET", path: "/calendar", scope: "calendar:read", what: "Períodos ocupados e bloqueados", params: "start, end, property_id" },
  { method: "GET", path: "/blocks", scope: "calendar:read", what: "Bloqueios do calendário, com o id de cada um", params: "start, end, property_id" },
  { method: "POST", path: "/blocks", scope: "calendar:write", what: "Bloqueia datas de um imóvel", params: "property_id, start, end, note" },
  { method: "PATCH", path: "/blocks/{id}", scope: "calendar:write", what: "Altera o período ou o motivo do bloqueio", params: "start, end, note" },
  { method: "DELETE", path: "/blocks/{id}", scope: "calendar:write", what: "Libera as datas do bloqueio", params: "nenhum" },
  { method: "GET", path: "/reservations", scope: "reservations:read", what: "Reservas, pelo check-in; valores futuros ainda não foram pagos. Para faturamento ou ganhos, use /statement/summary", params: "status, from, to, limit, offset, property_id" },
  { method: "GET", path: "/reservations/{id}", scope: "reservations:read", what: "Uma reserva pelo id, com os mesmos campos da lista; valores só com Valores", params: "nenhum" },
  { method: "POST", path: "/reservations/{id}/checkin", scope: "reservations:write", what: "Confirma o check-in do hóspede", params: "method, confidence, evidence_note, evidence_url (opcionais)" },
  { method: "POST", path: "/reservations/{id}/checkout", scope: "reservations:write", what: "Confirma o check-out do hóspede", params: "method, confidence, evidence_note, evidence_url (opcionais)" },
  { method: "GET", path: "/cleanings", scope: "cleanings:read", what: "Limpezas", params: "from, to, status, property_id" },
  { method: "POST", path: "/cleanings", scope: "cleanings:write", needs: "finance:write", what: "Cria uma limpeza manual para um prestador", params: "property_id, provider_id, date, cleaning_type, price, note, reservation_id, on_conflict" },
  { method: "POST", path: "/cleanings/complete", scope: "cleanings:write", what: "Conclui a limpeza ou marca que não será realizada", params: "reservation_id ou cleaning_id, cleaning_type, performed" },
  { method: "POST", path: "/cleanings/assign", scope: "cleanings:write", what: "Define ou retira o prestador da limpeza", params: "reservation_id ou cleaning_id, provider_id" },
  { method: "POST", path: "/cleanings/price", scope: "finance:write", what: "Ajusta o valor de uma limpeza específica", params: "reservation_id ou cleaning_id, price, reason" },
  { method: "GET", path: "/operations/board", scope: "reservations:read", needs: "finance:read", what: "Quadro do dia: entradas e saídas com hóspede, horários e repasse; exige também Valores e vale para a conta inteira", params: "kind, range" },
  { method: "GET", path: "/providers", scope: "cleanings:read", what: "Prestadores da conta", params: "nenhum" },
  { method: "GET", path: "/tasks", scope: "tasks:read", what: "Pendências", params: "status, limit, offset, property_id" },
  { method: "POST", path: "/tasks", scope: "tasks:write", what: "Cria uma pendência", params: "property_id, title, description, category, priority, due_date" },
  { method: "PATCH", path: "/tasks/{id}", scope: "tasks:write", needs: "finance:write", what: "Conclui, reabre ou cancela a pendência", params: "status, resolution_note, amount_spent" },
  { method: "GET", path: "/banks", scope: "banks:read", what: "Bancos conectados, contas e saldos: os da empresa (scope pj) e os pessoais de quem criou a chave (scope pf)", params: "nenhum", personal: true },
  { method: "GET", path: "/banks/transactions", scope: "banks:read", what: "Extrato das contas conectadas (empresa e pessoais de quem criou a chave)", params: "from, to, account_id, limit, offset", personal: true },
  { method: "GET", path: "/payouts/summary", scope: "finance:read", what: "O que o canal pagou no período, por anfitrião/coanfitrião e por anúncio isolado, com o que ainda não foi pago à parte; mesma fonte de /statement/summary", params: "from, to, listing_id, property_id" },
  { method: "GET", path: "/statement", scope: "finance:read", what: "Extrato dos canais: cada pagamento, cota, dano, devolução, taxa e transferência, pelo dia do pagamento", params: "from, to, channel, type, listing_id, property_id, limit, offset" },
  { method: "GET", path: "/statement/summary", scope: "finance:read", what: "FONTE DO FATURAMENTO: o que o canal pagou, por mês e perfil (igual ao dos Ganhos do canal), por anúncio isolado e por proprietário mês a mês, com a parte de cada um, o que falta confirmar e o que ainda não foi pago", params: "from, to, channel, listing_id, property_id" },
  { method: "POST", path: "/statement/import", scope: "finance:write", what: "Importa o arquivo de ganhos pagos do Airbnb e aponta qualquer diferença; dry_run só confere", params: "profile_key, profile_label, csv, dry_run" },
  { method: "GET", path: "/finance/owners", scope: "finance:read", what: "Proprietários da conta, para os lançamentos", params: "nenhum" },
  { method: "GET", path: "/finance/entries", scope: "finance:read", what: "Lançamentos do financeiro dos proprietários", params: "owner_id, status, from, to, limit, offset, property_id" },
  { method: "POST", path: "/finance/entries", scope: "finance:write", what: "Cria um lançamento a receber ou a pagar", params: "owner_id, direction, description, amount, due_date, property_id, paid" },
  { method: "PATCH", path: "/finance/entries/{id}", scope: "finance:write", what: "Altera o lançamento ou marca como pago", params: "direction, description, amount, due_date, property_id, paid" },
  { method: "DELETE", path: "/finance/entries/{id}", scope: "finance:write", what: "Exclui o lançamento", params: "nenhum" },
  { method: "GET", path: "/documents", scope: "documents:read", what: "PDFs guardados na ficha dos proprietários", params: "owner_id, limit, offset" },
  { method: "POST", path: "/documents", scope: "documents:write", what: "Envia um PDF (até 15 MB) para a ficha de um proprietário", params: "owner_id, name, content_base64" },
  { method: "GET", path: "/documents/{id}", scope: "documents:read", what: "Um documento; com include=file traz o PDF em base64", params: "include" },
  { method: "DELETE", path: "/documents/{id}", scope: "documents:write", what: "Exclui o documento", params: "nenhum" },
  { method: "GET", path: "/contracts", scope: "contracts:read", what: "Contratos do ClickSign, com situação e signatários", params: "status, limit, offset, property_id" },
  { method: "GET", path: "/contracts/{id}", scope: "contracts:read", what: "Um contrato; com include=file traz o PDF em base64", params: "include" },
  { method: "POST", path: "/contracts/sync", scope: "contracts:write", what: "Busca os contratos da conta no ClickSign agora", params: "nenhum" },
  { method: "GET", path: "/integrations", scope: "integrations:read", what: "O que está conectado na conta e a situação de cada conexão", params: "nenhum" },
  { method: "GET", path: "/integrations/btg/accounts", scope: "banks:read", what: "Contas do BTG Pactual Empresas, com saldo disponível e bloqueado", params: "nenhum" },
  { method: "GET", path: "/integrations/btg/transactions", scope: "banks:read", what: "Extrato oficial do BTG Pactual Empresas", params: "from, to, account_id, limit, offset" },
  { method: "GET", path: "/integrations/btg/charges", scope: "finance:read", what: "Cobranças do BTG Pactual Empresas, com pagamento e devolução", params: "status, property_id, limit, offset" },
  { method: "GET", path: "/integrations/btg/transfers", scope: "finance:read", what: "Pagamentos, transferências e devoluções do BTG Pactual Empresas", params: "status, property_id, limit, offset" },
  { method: "GET", path: "/stakeholders", scope: "stakeholders:read", what: "Cadastro de proprietários ou prestadores", params: "kind" },
  { method: "POST", path: "/stakeholders", scope: "stakeholders:write", what: "Cria um proprietário ou prestador", params: "kind, name, doc_type, doc, email, phone, cep, address, district, city, state, notes, categories" },
  { method: "GET", path: "/stakeholders/{id}", scope: "stakeholders:read", what: "Um cadastro", params: "kind" },
  { method: "PATCH", path: "/stakeholders/{id}", scope: "stakeholders:write", what: "Altera o cadastro; o que não for enviado fica como está", params: "kind, e os campos do cadastro" },
  { method: "GET", path: "/conversations", scope: "chat:read", what: "Conversas do Atendimento", params: "status, limit, offset, property_id" },
  { method: "GET", path: "/conversations/{id}/messages", scope: "chat:read", what: "Mensagens de uma conversa", params: "limit, offset" },
  { method: "POST", path: "/conversations/{id}/messages", scope: "chat:write", what: "Envia mensagem ao hóspede ou nota interna, como a equipe", params: "text, internal_note" },
  { method: "GET", path: "/properties/{id}/access", scope: "access:read", what: "Senhas, códigos, Wi-Fi e instruções de entrada do imóvel", params: "nenhum" },
  { method: "PATCH", path: "/properties/{id}/access", scope: "access:write", what: "Altera um dado de acesso do imóvel", params: "field, value" },
  { method: "POST", path: "/properties/{id}/access", scope: "access:write", what: "Cria uma linha de acesso nova (senha, código, Wi-Fi…) no Dossiê", params: "label, value, section" },
  { method: "DELETE", path: "/properties/{id}/access", scope: "access:write", what: "Exclui uma linha de acesso criada à mão", params: "field" },
  { method: "GET", path: "/activity", scope: "activity:read", what: "Registro de atividade da equipe: quem fez o quê, quando e onde", params: "user_id, from, to, area, property_id, limit, offset" },
  { method: "GET", path: "/activity/summary", scope: "activity:read", what: "Resumo de uso por pessoa: dias ativos, ações, áreas, último acesso e participação na equipe", params: "from, to, property_id" },
  { method: "POST", path: "/files", scope: null, what: "Guarda uma foto, vídeo, áudio ou PDF (até 15 MB) para anexar depois por uma ação de registro, limpeza, pendência ou atendimento", params: "purpose (record ou chat), property_id ou conversation_id, mime, content_base64" },
  { method: "GET", path: "/actions", scope: null, what: "Ações das telas que esta chave pode acionar (equipe, hóspedes, registros, guia, notas fiscais, atendimento…)", params: "nenhum" },
  { method: "POST", path: "/actions/{name}", scope: null, what: "Aciona uma rotina das telas pelo nome; a permissão é a da própria ação", params: "os mesmos campos que a tela usa" },
];

/** Nome do arquivo de rota de um caminho do registro (`/blocks/{id}` → `v1.blocks.$id.ts`). */
export function routeFileOf(path: string): string {
  return `v1${path.replace(/\./g, "[.]").replace(/\{(\w+)\}/g, "$$$1").replace(/\//g, ".")}.ts`;
}

/** O que uma chave com estas permissões pode chamar. Valores a mais (`needs`) aparecem como aviso, não como bloqueio. */
export function resourcesFor(scopes: readonly string[], personalScopes: readonly string[] = []) {
  return API_RESOURCES.map((r) => ({
    method: r.method,
    path: r.path,
    permission: r.scope,
    // `personal`: a rota também entrega o que é da própria pessoa, e abre com o escopo só individual.
    allowed: r.scope === null || scopes.includes(r.scope) || (r.personal === true && personalScopes.includes(r.scope)),
    ...(r.personal === true && !scopes.includes(r.scope as string) && personalScopes.includes(r.scope as string) ? { personal_only: true } : {}),
    ...(r.needs ? { values_permission: r.needs, values_allowed: scopes.includes(r.needs) } : {}),
    summary: r.what,
    fields: r.params,
  }));
}

/** Caminho do registro (`/blocks/{id}`) de um endereço real (`/api/public/v1/blocks/<uuid>`) e método. */
export function registryPathOf(pathname: string, method: string): string | null {
  const rest = pathname.replace(/^.*\/api\/public\/v1/, "").replace(/\/+$/, "") || "/";
  const parts = rest.split("/");
  for (const r of API_RESOURCES) {
    if (r.method !== method) continue;
    const tpl = r.path.split("/");
    if (tpl.length !== parts.length) continue;
    if (tpl.every((seg, i) => /^\{\w+\}$/.test(seg) || seg === parts[i])) return r.path;
  }
  return null;
}
