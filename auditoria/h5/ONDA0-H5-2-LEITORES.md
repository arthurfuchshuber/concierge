# H5.2 — Onda 0: mapa dos leitores, usuários e fluxos afetados (desenho, sem código) — rev 2

Rev 2.1 (17/12): contagem de produção registrada (seções 3 e 5). Rev 2 (17/12): ajustes do parecer do GPT — L10 confirmado, cobertura L1–L31 explícita, L32/L33, regra A1 formal, dependências de `storage.server.ts`, testes de TTL; Onda 1 = capa do imóvel nas telas operacionais.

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
| L10 | `listAccountRecords` (reservation-records.functions.ts:1398/1668) | sessão | não | RecordsWorkspace (registros/ocorrências da conta) |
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

## 2a. Cobertura L1–L33 (todo ID com classe e destino)
| ID | Classe | Destino |
|---|---|---|
| L1, L2 | ENTREGA (assina hoje) | Onda 1b (listas de admin.guias da equipe, audiência `team`; hoje já assinam com 60 s) |
| L3 | ENTREGA (assina `select *`) | onda própria do formulário + `brand_logo_url` (A5) |
| L4, L5 | ENTREGA (não assina) | Onda 1b (cadastro de clientes/proprietários) |
| L6, L7, L8, L9, L10, L11, L15, L19 | ENTREGA (não assinam; L19 no navegador) | **Onda 1** (telas operacionais com a capa do imóvel) |
| L12, L13, L18 | ENTREGA (jornada do novo assinante, conexão completa) | Onda 1b |
| L14 | ENTREGA (playbook) | Onda 1b |
| L16, L17 | ENTREGA (conta Airbnb, `clients_manage`) | Onda 1b |
| L20a–g, L28 | APRESENTAÇÃO (só exibem o que o leitor entregou) | seguem o leitor de origem; placeholder em null |
| L21 | ENTREGA pública | Onda 2 |
| L22, L23a, L25 | ENTREGA admin | Onda 3A |
| L23b, L24, L29 | PRESENÇA (não entregam URL) | só aceitar `storage://` como "tem foto" (com H5.1) |
| L26 | ENTREGA integração | Onda 3B |
| L27a, L27b | OG (prévia de rede social) | desenho próprio (núcleo rejeita `og_image`) |
| L30 | COMPARAÇÃO/ESCRITA | H5.1 |
| L31 | `place_photo_known` + rota de foto do Google | só teste de não regressão |
| L32 | `property_manual_items.images` (text[], caminhos do bucket): leitores = formulário admin.properties.$id (:719, carrega no estado; não achei exibição) e dossiê da Guest AI (normalize.ts:253, Trilha B); guia devolve cru sem exibir | inventário; fora das ondas até haver exibição real comprovada e decisão; dossiê coordenado com a Trilha B |
| L33 | `property_details.images` (jsonb) | idem L32; nenhum leitor visual achado (properties.functions.ts:444 não seleciona `images`) |


## 3. Achados que mudam o desenho (para parecer)
- **A1 — REGRESSÃO DE CONTINUIDADE se ligado como está (bloqueante).** O núcleo do resolvedor exige caminho com prefixo = `owner_id` do imóvel (resolver:316). Mas a importação do Airbnb grava fotos na pasta de QUEM importou (`${context.userId}/airbnb/<imóvel>`, airbnb.functions.ts:~594) — pode ser um MEMBRO da equipe, não o dono. O guia público hoje aceita dono + membros ativos (guide.functions.ts:197-212). Ligar L21 (ou L1–L19) no resolvedor atual deixaria SEM FOTO todo imóvel importado por membro. Proposta: regra de prefixo = dono OU membro ATIVO da conta do dono no momento da leitura (igual ao guia de hoje), por porta `allowedImageOwners(propertyId)` consultada no servidor, com teste de membro ativo (aceita) e membro removido/outra conta (recusa). É PRESERVAR o comportamento atual, não mudar regra; ainda assim muda o contrato rev 2.3 → precisa do seu parecer. Contagem de produção FEITA: autorizada pelo titular (cartão 17/12 12:15 UTC), um único SELECT só leitura (`coleta/COLETA-H5-ONDA0-PREFIXOS.sql`): 476 referências, todas externas (https do anúncio), ZERO referências ao bucket em hero, gallery, theme, `property_manual_items.images` e `property_details.images`. O resultado detalhado fica fora do GitHub (pasta do projeto). Impacto atual zero, mas A1 continua pré-requisito: a próxima importação feita por membro grava na pasta dele.
- **A1 — regra formal proposta (contrato rev 2.4):** para cada imóvel do lote, `allowedImageOwners(propertyId)` (porta só de servidor) = {`owner_id`} ∪ {`member_user_id` de `account_members` com `owner_id` = dono e `status = 'active'`}, consultada NO MOMENTO da leitura, por imóvel (sem reaproveitar a lista de outro imóvel), nunca recebida do cliente nem inferida de quem pede. Erro na consulta = negação (null), sem fallback. Testes: prefixo do dono (aceita), de membro ativo (aceita), de membro removido/não ativo (recusa), de membro de OUTRA conta (recusa), lote com dois imóveis de donos diferentes (lista não vaza), erro da porta (null, sem assinar). Mutantes: aceitar membro não ativo; reaproveitar a lista entre imóveis; erro vira permissão; aceitar prefixo vindo do chamador.
- **A2 — inventário incompleto: outra família no mesmo bucket.** `property_manual_items.images` (text[], migration 20260814210000) e `property_details.images` guardam caminhos do bucket `property-images`. Leitores: formulário admin.properties.$id (:719) e o dossiê da Guest AI (src/lib/guest-ai/dossier/normalize.ts:253, área da Trilha B). O guia público devolve os itens do manual com `select("*")` (guide.functions.ts:11-19, `loadFullGuide`), sem assinar; não achei tela do guia que exiba essas imagens (a referência crua vai no payload, mas o bucket é privado, então o caminho sozinho não abre o arquivo). Precisa entrar no inventário (L32+) com decisão se entra na H5.2 ou fica para etapa própria.
- **A3 — "fotos de limpeza e checklist" NÃO são leitores H5.** As fotos que a equipe/prestador ENVIA (evidência de limpeza, checklist, registros) ficam em outros buckets (reservation-records/reservation-media, chat-attachments) e não passam por H5. A H5 só toca a FOTO DO IMÓVEL exibida nas telas de limpeza (L8 e L19). Proposta: a Onda 1 cobre as telas operacionais que mostram a capa do imóvel (L7, L8, L19, L9, L11, L10, L15, L6) e o app `/checklist` fica fora (não usa capa).
- **A4 — componente transversal.** `signPropertyImages` (storage.server.ts) é usado por L1–L3 (properties.functions.ts:253, 287, 718), L21 (guide.functions.ts:194) e L22 (admin-subs.functions.ts:776); `TEAM_TTL_SECONDS` só por L1–L3. Condição objetiva de retirada: `grep` sem nenhum importador fora de testes + teste estático que falha se alguém voltar a importar. Até lá as duas rotas convivem.
- **A5 — L3 assina `select("*")` inteiro** (todas as folhas de texto: hero, gallery, theme e qualquer outro campo com URL do bucket, ex. `brand_logo_url`). O resolvedor só resolve hero/gallery/theme: migrar L3 sem tratar `brand_logo_url` muda o comportamento do formulário. Proposta: L3 na onda própria do formulário, com `brand_logo_url` pela política própria (Q3).
- **A6 — TTL da equipe hoje é 60 s** (`TEAM_TTL_SECONDS`); o resolvedor usa 900 s (D-F2-A). Leitores que hoje NÃO assinam passam a entregar URL que vence em 15 min: telas abertas por muito tempo precisam do helper de cache (`imageCacheTiming`) com `refetchInterval`/`staleTime`, senão a foto some após 15 min. Critério de continuidade da Onda 1.

## 4. Critérios de continuidade por onda (proposta)
1. Para cada tela da onda: dono, membro que vê o imóvel (incluindo membro só de limpeza) e membro que importou a foto veem a foto; membro sem acesso, outra conta e removido recebem placeholder.
2. Nenhuma ação operacional depende da foto (conferir: criar limpeza avulsa, concluir limpeza, preencher checklist, enviar foto de evidência, abrir registro) — teste de fluxo completo na interface com perfil de membro de limpeza.
3. Falha do resolvedor = placeholder, nunca erro que trave a tela.
4. Tela aberta > 15 min continua mostrando a foto: `staleTime`/`refetchInterval` derivados de `imageCacheTiming` (renova antes de `expiresAt − 60 s`), sem refetch excessivo; teste com relógio injetado em 14, 15 e 16 min; falha na renovação = placeholder; voltar à tela recupera sem ação manual; URL assinada nunca persiste em banco, log ou estado durável. TTL do guia público inalterado (D-F2-A).
5. O que não for verificável pelo Claude (uso real em produção pela tela) fica listado como "não verificado" e vai para homologação do titular.

## 5. Ordem proposta (ajuste da sua)
Onda 0 (este documento + parecer + contagem agregada só leitura em produção, `coleta/COLETA-H5-ONDA0-PREFIXOS.sql`, EXECUTADA com autorização do titular: 476 externas, 0 do bucket) → pré-requisito transversal A1 (contrato rev 2.4 + núcleo, PR pequeno, sem ligar leitor) → Onda 1 (L6, L7, L8, L9, L10, L11, L15, L19) → Onda 1b (L1, L2, L4, L5, L12–L14, L16–L18) → Onda 2 (guia público L21 + A2 se aprovado) → Onda 3A (admin L22, L23a, L25) → Onda 3B (MCP L26) → formulário L3 + `brand_logo_url` → OG (L27) e `storage.server.ts` → H5.1 → H5.3.
