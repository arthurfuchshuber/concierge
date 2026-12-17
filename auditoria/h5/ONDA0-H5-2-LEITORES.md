# H5.2 — Onda 0: mapa dos leitores, usuários e fluxos afetados (desenho, sem código)

Trilha A, 17/12/2026. Base: `main` @ `2c358a66` (resolvedor central já mergeado, nenhum leitor ligado).
Autoral, não independente. Só leitura de código; nenhum dado de produção neste documento.
Regido pela diretriz de CONTINUIDADE OPERACIONAL do titular (17/12 11:27 UTC).

## 1. Perfis de usuário envolvidos
| Perfil | Como entra | Como vê imóvel hoje |
|---|---|---|
| Dono da conta | sessão (`requireSupabaseAuth`) | RLS `user_can_access_property` + `owner_id` |
| Membro da conta (equipe: operação, limpeza, financeiro etc.) | sessão; permissões `operation_view/edit`, `guests_view/edit`, `clients_manage`, `library_view/edit`, `financial_view`, `chat_view`, `ai_view` | RLS `user_can_access_property` (via `account_members`) |
| Admin SaaS | sessão + `has_role(admin)` | painel administrativo (`supabaseAdmin`) |
| Hóspede | anônimo, guia público por slug | `supabaseAdmin` com prefixo de pasta (dono + membros ativos) |
| Integração (MCP) / IA | credencial do servidor | por usuário da credencial |
| Prestador no app de checklist (`/checklist`) | link próprio | NÃO exibe foto de capa do imóvel (conferido: `checklist.tsx` não lê `hero_image_url`/`gallery_images`) |

## 2. Leitores de ENTREGA (L1–L19, L21–L23a, L25, L26): função, autenticação, telas
| ID | Função (arquivo:linha na main) | Autenticação / cliente | Assina hoje? | Telas / fluxos |
|---|---|---|---|---|
| L1 | `listMyProperties` (properties.functions.ts:232/248) | sessão / `context.supabase` | sim, `signPropertyImages`, TTL equipe 60 s | admin.guias (lista de guias) |
| L2 | `listPropertiesForAccount` (properties.functions.ts:263/277) | sessão | sim, 60 s | admin.guias (conta) |
| L3 | `getMyProperty` (properties.functions.ts:~690/718) | sessão; assina `select("*")` inteiro (todas as folhas texto) | sim, 60 s | formulário admin.properties.$id (edição do imóvel) |
| L4 | `listStakeholders` (stakeholders.functions.ts:36/65) | sessão | não | StakeholderDirectory, AirbnbAccountFlow → OwnerPropertiesList/Panel |
| L5 | `getStakeholderDetail` (stakeholders.functions.ts:525/587) | sessão | não | StakeholderDetailSheet |
| L6 | `getHandoffConversation` (handoff.functions.ts:703/713) | sessão | não | ConversationView (chat de atendimento) |
| L7 | `getOccupancyBoard` (dashboard.functions.ts:2443/2533) | sessão | não | OperationWorkspace (prévia de chegada) |
| L8 | `getManualCleaningOptions` (manual-cleaning.functions.ts:124/166) | sessão | não | ManualCleaningButton (criar limpeza avulsa: foto do imóvel na lista) |
| L9 | `getReservationJourney` (reservation-journey.functions.ts:214/303) | sessão | não | ReservationJourneyDialog |
| L10 | reservation-records.functions.ts:1668 (função a confirmar no código) | sessão | não | registros/ocorrências da reserva |
| L11 | `getNewRecordOptions` (reservation-records.functions.ts:1872/1896) | sessão | não | NewRecordButton, ServiceSituationUi |
| L12/L13 | `listSetupItems` → `loadSetupItems` (onboarding.functions.ts:122, onboarding.server.ts:66) | sessão; L13 usa cliente admin (`admin()`) filtrado por dono; também chamado por billing.functions.ts:754 | não | StepConfigurar, StepImportar (jornada do novo assinante) |
| L14 | `getPlaybook` (playbook.functions.ts:67/169) | sessão | não | PlaybookPage |
| L15 | `getQuickCredentialsData` (property-credentials.functions.ts:73/83) | sessão | não | QuickCredentialsDialog |
| L16/L17 | airbnb-account.functions.ts:248 e `listUnsyncedProperties` (:665/673) | sessão + `requireMemberPermission(clients_manage)` | não | useUnsyncedProperties, fluxo de conta Airbnb |
| L18 | `listPendingFullConnections` (channex-full-connect.server.ts:298/314) | servidor (chamado por onboarding e channex-full-connect.functions) | não | onboarding / conexão completa |
| L19 | CleaningPendencies.tsx:149-158 (NAVEGADOR, `supabase` do cliente, RLS) | navegador | não | painel: pendências de limpeza (foto do imóvel). Decisão do titular 17/12 10:55: ir para o servidor |
| L21 | guide.functions.ts:43/194-210 | anônimo / `supabaseAdmin` | sim, 1 h, prefixos = dono + MEMBROS ATIVOS | guia público |
| L22/L23a | admin-subs.functions.ts:771 / :41 | sessão + admin / `supabaseAdmin` | L22 sim (1 h), L23a não | painel administrativo |
| L25 | sigma-recommendations.functions.ts:452 | admin | não | admin.recomendacoes-sigma |
| L26 | mcp/tools/get-property.ts:25 | credencial MCP | não | integração |
(L20a–g, L28 = apresentação; L23b, L24, L29 = presença; L27a/b = OG, desenho próprio; L30 = comparação/escrita, H5.1; L31 = `place_photo_known`, só não regressão.)

## 3. Achados que mudam o desenho (para parecer)
- **A1 — REGRESSÃO DE CONTINUIDADE se ligado como está (bloqueante).** O núcleo do resolvedor exige caminho com prefixo = `owner_id` do imóvel (resolver:316). Mas a importação do Airbnb grava fotos na pasta de QUEM importou (`${context.userId}/airbnb/<imóvel>`, airbnb.functions.ts:~594) — pode ser um MEMBRO da equipe, não o dono. O guia público hoje aceita dono + membros ativos (guide.functions.ts:197-212). Ligar L21 (ou L1–L19) no resolvedor atual deixaria SEM FOTO todo imóvel importado por membro. Proposta: regra de prefixo = dono OU membro ATIVO da conta do dono no momento da leitura (igual ao guia de hoje), por porta `allowedImageOwners(propertyId)` consultada no servidor, com teste de membro ativo (aceita) e membro removido/outra conta (recusa). É PRESERVAR o comportamento atual, não mudar regra; ainda assim muda o contrato rev 2.3 → precisa do seu parecer. Dado que falta: quantas referências de produção têm prefixo ≠ dono (contagem só leitura; pede cartão ao titular).
- **A2 — inventário incompleto: outra família no mesmo bucket.** `property_manual_items.images` (text[], migration 20260814210000) e `property_details.images` guardam caminhos do bucket `property-images`. Leitores: formulário admin.properties.$id (:719) e o dossiê da Guest AI (src/lib/guest-ai/dossier/normalize.ts:253, área da Trilha B). O guia público devolve os itens do manual com `select("*")` (guide.functions.ts:11-19, `loadFullGuide`), sem assinar; não achei tela do guia que exiba essas imagens (a referência crua vai no payload, mas o bucket é privado, então o caminho sozinho não abre o arquivo). Precisa entrar no inventário (L32+) com decisão se entra na H5.2 ou fica para etapa própria.
- **A3 — "fotos de limpeza e checklist" NÃO são leitores H5.** As fotos que a equipe/prestador ENVIA (evidência de limpeza, checklist, registros) ficam em outros buckets (reservation-records/reservation-media, chat-attachments) e não passam por H5. A H5 só toca a FOTO DO IMÓVEL exibida nas telas de limpeza (L8 e L19). Proposta: a Onda 1 cobre as telas operacionais que mostram a capa do imóvel (L7, L8, L19, L9, L11, L10, L15, L6) e o app `/checklist` fica fora (não usa capa).
- **A4 — componente transversal.** `signPropertyImages` (storage.server.ts) é usado por L1–L3, L21 e L22. Trocar leitor por leitor deixa as duas rotas convivendo; `storage.server.ts` só sai quando o último leitor migrar (etapa própria, como você pediu).
- **A5 — L3 assina `select("*")` inteiro** (todas as folhas de texto: hero, gallery, theme e qualquer outro campo com URL do bucket, ex. `brand_logo_url`). O resolvedor só resolve hero/gallery/theme: migrar L3 sem tratar `brand_logo_url` muda o comportamento do formulário. Proposta: L3 na onda própria do formulário, com `brand_logo_url` pela política própria (Q3).
- **A6 — TTL da equipe hoje é 60 s** (`TEAM_TTL_SECONDS`); o resolvedor usa 900 s (D-F2-A). Leitores que hoje NÃO assinam passam a entregar URL que vence em 15 min: telas abertas por muito tempo precisam do helper de cache (`imageCacheTiming`) com `refetchInterval`/`staleTime`, senão a foto some após 15 min. Critério de continuidade da Onda 1.

## 4. Critérios de continuidade por onda (proposta)
1. Para cada tela da onda: dono, membro que vê o imóvel (incluindo membro só de limpeza) e membro que importou a foto veem a foto; membro sem acesso, outra conta e removido recebem placeholder.
2. Nenhuma ação operacional depende da foto (conferir: criar limpeza avulsa, concluir limpeza, preencher checklist, enviar foto de evidência, abrir registro) — teste de fluxo completo na interface com perfil de membro de limpeza.
3. Falha do resolvedor = placeholder, nunca erro que trave a tela.
4. Tela aberta > 15 min continua mostrando a foto (renovação pelo cache).
5. O que não for verificável pelo Claude (uso real em produção pela tela) fica listado como "não verificado" e vai para homologação do titular.

## 5. Ordem proposta (ajuste da sua)
Onda 0 (este documento + parecer + contagem só leitura de prefixos em produção) → correção do contrato (A1) em PR pequeno do núcleo → Onda 1 (telas operacionais da equipe, sem L1–L3) → Onda 2 (guia público L21 + A2 se aprovado) → Onda 3A (admin L22, L23a, L25) → Onda 3B (MCP L26) → formulário L3 + `brand_logo_url` → OG (L27) e `storage.server.ts` → H5.1 → H5.3.
