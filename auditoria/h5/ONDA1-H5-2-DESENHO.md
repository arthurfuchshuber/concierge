# H5.2 — Onda 1: desenho e oráculo (sem código) — rev 1

Trilha A, 17/12/2026. Base: `main` @ `bac838db`. Autoral, não independente. Regida pela diretriz de CONTINUIDADE OPERACIONAL do titular (17/12 11:27 UTC). Nada aqui autoriza código, migration, ligação de leitor ou mudança em produção.
Escopo (parecer do GPT 17/12, chat 19): leitores L6, L7, L8, L9, L10, L11, L15, L19 (telas operacionais que mostram a FOTO DE CAPA do imóvel). Fotos de evidência de limpeza/checklist/registros (outros buckets) e o app `/checklist` ficam fora da H5.

## 1. Sequência de PRs (aprovada em princípio pelo GPT)
| PR | Conteúdo | Liga leitor? |
|---|---|---|
| 1A fundação | porta concreta `allowedImageOwners` (consulta `account_members`) + portas reais do resolvedor (`loadProperty`, `userCanAccessProperty`, `hasAdminRole`, assinatura) numa fábrica de servidor; testes unitários + testes de BANCO PG16/17 | não |
| 1B continuidade | helper de servidor "capa com degradação" (falha → placeholder/null, nunca erro) + testes por função com resolvedor com falha injetada | não |
| 1C cache | `imageCacheTiming` nas queries das telas; testes de componente com relógio simulado | não |
| 1D–1K | um PR por leitor (L7, L8, L9, L10, L11, L15, L6, L19), na ordem de menor risco | sim, um por vez |
Cada PR: desenho/oráculo aprovado, autorização do titular por cartão, parecer GOV-1, CI verde no HEAD final. Homologação de interface pelo titular registrada à parte.

## 2. Porta concreta `allowedImageOwners(propertyId)` (PR 1A)
Contrato: só servidor (`supabaseAdmin`, arquivo `.server.ts`); recebe SOMENTE o `propertyId`; lê o `owner_id` do imóvel por consulta própria (nunca de argumento); devolve `member_user_id` de `account_members` com `owner_id` = dono do imóvel e `status = 'active'` (enum `pending | active | revoked`). O dono é somado pelo resolvedor. Erro de consulta lança (item vira null). Sem cache entre chamadas (autorização no momento da leitura).
Matriz de autorização (testes de banco, PG16 e PG17, esquema mínimo + dados sintéticos):
| Caso | Esperado |
|---|---|
| membro `active` da conta do dono | incluído |
| membro `pending` | excluído |
| membro `revoked` | excluído |
| membro `active` de OUTRA conta | excluído |
| o próprio dono (linha de si mesmo em `account_members`) | sem duplicar (conjunto) |
| imóvel inexistente | lista vazia (resolvedor já trata imóvel nulo) |
| erro simulado (tabela indisponível) | lança |
| dois imóveis de donos diferentes em sequência | sem vazamento entre eles |
Mutantes: ignorar `status`; ignorar `owner_id`; consultar pelo usuário que pede; cachear entre imóveis; engolir erro devolvendo lista vazia SEM lançar (mata se o teste exigir null no resolvedor e não permissão).

## 3. Matriz de falha do resolvedor por operação (PR 1B)
Regra: falha de imagem NUNCA bloqueia a operação principal e NUNCA vira "foto enviada". Ausência de evidência obrigatória é regra operacional própria (fora da H5).
| Leitor / função | Operação que não pode quebrar | Autorização da operação (inalterada) | Degradação da capa |
|---|---|---|---|
| L6 `getHandoffConversation` | abrir a conversa, responder, assumir | `chat_view` + plano | capa null → placeholder |
| L7 `getOccupancyBoard` | calendário de ocupação, prévia ao passar o mouse | acesso ao imóvel | prévia sem imagem |
| L8 `getManualCleaningOptions` | listar imóveis e prestadores, criar limpeza avulsa | `operation_edit`/acesso | cartão do imóvel sem foto |
| L9 `getReservationJourney` | jornada da reserva | acesso ao imóvel | sem capa/galeria |
| L10 `listAccountRecords` | listar registros e ocorrências | acesso | sem capa |
| L11 `getNewRecordOptions` | abrir o formulário de novo registro | acesso | sem capa |
| L15 `getQuickCredentialsData` | ler/gravar credenciais rápidas | `assertPropertyAccess` | sem capa |
| L19 CleaningPendencies (hoje navegador) | ver e resolver pendência, concluir limpeza, enviar fotos de evidência | acesso + permissões da tarefa | só a capa do cabeçalho some; fotos de evidência (outro bucket, `reservation_records`) NÃO mudam |
Testes por função (resolvedor injetado): (1) autorizado + sucesso → imagem; (2) autorizado + resolvedor lança → mesma resposta da operação, capa null, sem erro; (3) não autorizado (membro sem acesso/removido/outra conta) → capa null E a operação segue negando o que já negava; (4) o corpo da resposta nunca contém URL assinada vencida nem token antigo; (5) imóvel sem foto do bucket não consulta a porta.
Fluxos completos na interface (perfil membro de limpeza): não exercitáveis pelo Claude em produção → lista de "NÃO VERIFICADO" para homologação do titular.

## 4. L19 no servidor
Nova função de servidor (sessão) que devolve `{ covers }` já resolvidas para o imóvel da pendência, com a mesma autorização do painel; substitui a leitura direta `supabase.from("properties")` do navegador em `CleaningPendencies.tsx:149-158`. A leitura das fotos de evidência (`reservation_records`) fica como está.

## 5. Oráculo de cache (PR 1C)
Fonte única: `imageCacheTiming` (já no núcleo: TTL 900 s equipe, margem 60 s). Relógio simulado em: 0 min (fresca), 13 min, 13 min 59 s (antes da margem: reusa), 14 min exato (`expiresAt − 60 s`: renova), 14 min 01 s, 15 min (vencida: nunca reutiliza), 16 min (nova resolução obrigatória; falha → placeholder). Também: `staleTime`/`refetchInterval` derivados da validade real; sem refetch excessivo (contagem de chamadas); URL renovada substitui a anterior; reabrir a tela não reaproveita URL vencida; nenhuma URL assinada persistida em banco, log ou `localStorage`.
Mutantes: staleTime fixo de 5 min (hoje), ignorar a margem, reutilizar vencida, persistir URL.

## 6. Riscos e pontos em aberto
- R1: telas hoje com `staleTime` 5 min (ex.: CleaningPendencies) continuam OK dentro de 15 min; só importa com URL de 15 min em tela aberta por muito tempo.
- R2: as 476 referências de produção são externas (CDN do anúncio): o resolvedor as devolve como estão (`kind: "external"`); o risco de produção da Onda 1 é baixo e o teste principal vira "externa continua aparecendo igual".
- R3: `getHandoffConversation` e outros usam o cliente de sessão (RLS); as portas do resolvedor usarão `supabaseAdmin` DEPOIS da autorização da função (ordem: autorizar a operação → resolver a capa → nunca o contrário).
- R4: L3 (`select("*")`) e `brand_logo_url` ficam fora (onda própria).
- NÃO VERIFICADO por mim: uso real da interface com cada perfil (dono, membro de limpeza, membro de operação).
