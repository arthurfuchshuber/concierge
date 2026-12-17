# H5.2 Onda 1, PR 1D — L7 getOccupancyBoard (calendário de ocupação): desenho + oráculo (rev 2, ajustes do GPT)

Estado de base (main 4f936376): 1A (portas), 1B (continuidade), 1C (consulta de capas `getPropertyCovers` + `usePropertyCovers`) mergeados. Nenhuma tela usa o hook ainda. Este é o primeiro consumidor.

## 1. Estado atual (lido do código, sem suposição)
- `getOccupancyBoard` (dashboard.functions.ts) lê `properties` com `context.supabase` (RLS + `accessiblePropertyIds` + `filterVisiblePropertyIds` por conta ativa e residências atendidas) e seleciona `hero_image_url`; devolve `heroImageUrl` em `properties[]` e em `twinRows[]` (linhas dos anúncios gêmeos, id `<propriedade>__twin__<listing>`, que copiam o `...base`).
- A tela (`OperationWorkspace`, `PropertyPhotoPeek`) usa `photo={p.heroImageUrl ?? null}` num `<img src>`. Sem foto, nada abre. A consulta `["dash-occupancy", ...]` é PERSISTIDA (localStorage, 7 dias): hoje a referência crua da foto viaja nela.

## 2. Desenho mínimo
1. Leitor: PARA de selecionar `hero_image_url` e de devolver `heroImageUrl` (properties e twinRows). Os dados operacionais (estadias, proprietário, prestador, livres) não mudam. Nenhum tipo novo de capa no leitor.
2. Tela: `OccupancyPanel` chama `usePropertyCovers(ids)` com os ids REAIS exibidos (`calendarProperties.map(id)`, sem duplicar; linhas gêmeas usam a capa do `twinOf`). Mapa `id → url` só em memória; `PropertyPhotoPeek` recebe `photo = cover?.url ?? null`.
3. Comportamento visível igual ao de hoje: com capa válida a prévia abre no mesmo gesto; sem capa (ausente, falha, vencida, ainda carregando) o bloco continua só texto e NADA abre (regra existente do componente). Única diferença: nos primeiros instantes, antes da consulta de capas responder, a prévia não abre (hoje abre na hora, pois a URL viaja no leitor). Declarada, não escondida.
4. Dados operacionais NUNCA dependem das capas: falha global ou local de capas não altera calendário, estadias, filtros, livres, prestador.
5. Persistência: a capa não entra no cache persistido (1C: `shouldPersistQuery` exclui `property-covers`). O cache persistido de `dash-occupancy` deixa de conter referência de foto nas próximas gravações; entradas antigas já gravadas continuam com `heroImageUrl` até expirar (7 dias), mas a tela deixa de LER esse campo (ignora). Limpeza ativa não é necessária e não é proposta.
6. Sem migration, sem produção, sem mudança de regra de negócio.

## 3. Continuidade operacional (diretriz do titular, 17/12 11:27)
Ação afetada: abrir a prévia de foto ao passar/tocar no nome do imóvel no calendário. Perfis a cobrir (reader visível ⊆ capa autorizada):
| Perfil | Vê o imóvel no calendário por | Capa autorizada por (audiência team) |
|---|---|---|
| Dono da conta | RLS owner | owner_id = usuário |
| Membro com todos os imóveis | RLS member + filterVisible | RPC user_can_access_property |
| Membro com residências atendidas (recorte) | filterVisiblePropertyIds | RPC user_can_access_property (verificar se respeita o recorte: ver O-PERF-3) |
| Administrador do SaaS vendo a conta (impersonação) | resolveAuthorizedAccountOwnerId + RLS | RPC user_can_access_property / hasAdminRole só na audiência admin_panel (NÃO é team) |
| Prestador/limpeza sem imóvel | não vê | negado (correto) |
Risco: qualquer perfil que o leitor mostra e a capa nega perde a prévia (falha fechada, sem vazamento, mas regressão). Por isso o oráculo inclui a matriz de perfis (O-PERF) e o PR NÃO homologa sem o teste do titular na tela com cada perfil real.
Alternativa se a matriz achar divergência: NÃO afrouxar a autorização; trazer a divergência como decisão do titular (qual audiência vale) antes de seguir.

## 4. Oráculo (casos; cada um com mutante)
Leitor
- O-LEI-1 o select de `getOccupancyBoard` não contém `hero_image_url`; o retorno não tem `heroImageUrl` em properties nem em twinRows (teste de fonte por bloco + teste do formato).
- O-LEI-2 estadias, proprietário, prestador, livres, twinRows (id, twinOf, listing) idênticos aos de antes (regressão por fixture).
- O-LEI-3 conta sem imóveis: retorno vazio inalterado.
Tela / hook
- O-UI-1 `OccupancyPanel` passa a `usePropertyCovers` só os ids exibidos, deduplicados, sem ids de linhas gêmeas; linha gêmea usa a capa de `twinOf`.
- O-UI-2 `PropertyPhotoPeek` sem capa (null, vencida, carregando) não abre e renderiza só os filhos; com capa abre como hoje (mesma estrutura, `img` com a url da capa).
- O-UI-3 falha global das capas (CoverBatchFailure) não afeta o calendário nem lança erro na árvore; texto e barras iguais.
- O-UI-4 troca de conta/usuário/ids no calendário: nenhuma capa da chave anterior aparece (herda o isolamento do 1C; teste de integração no painel).
- O-UI-5 a capa não aparece no cache persistido (`dash-occupancy` sem referência; `property-covers` nunca dehydrated).
- O-UI-6 mais de 50 imóveis: cobre em lotes de 50, tela mostra as capas dos lotes que responderam.
Autorização / perfis (banco)
- O-PERF-1 dono: capa de cada imóvel visível no calendário resolve (sucesso).
- O-PERF-2 membro sem recorte: idem.
- O-PERF-3 membro com recorte: imóvel dentro do recorte resolve; imóvel fora do recorte NÃO resolve (negativa) e já não aparece no calendário.
- O-PERF-4 impersonação do admin SaaS: mostra o que o leitor mostra, ou a divergência é registrada e levada ao titular (sem afrouxar).
- O-PERF-5 usuário sem vínculo: negado.
- Teste de propriedade: para cada perfil, {imóveis do leitor} ⊆ {imóveis com capa autorizada} ∪ {sem foto cadastrada}; diferença = falha do teste.
Mutantes (alvo): leitor ainda devolvendo heroImageUrl; ids gêmeos enviados; capa persistida; PropertyPhotoPeek abrindo sem capa; isolamento de chave desligado; erro de capas propagando para o calendário; filtro de recorte removido da autorização (deve falhar O-PERF-3).

## 5. Fora do escopo
L8–L19, ondas 1b/2/3, /checklist, fotos de evidência de reservation_records, mudança de TTL/audiência, qualquer migration. Não verificado até a homologação: uso real em aparelho, hover em desktop com tela real, perfis reais.

## 6. Plano de PR
PR 1D exclusivo: dashboard.functions.ts (remoção do campo), OperationWorkspace.tsx (hook + mapa), testes do oráculo, roadmap no mesmo PR. Depende de: parecer do GPT ao desenho+oráculo; cartão do titular; GOV-1; homologação funcional pelo titular na tela com os perfis (separada da aprovação técnica).

## 7. Ajustes do parecer do GPT (rev 2)
- Achado de código: `user_can_access_property` (migration 20260830213102) = dono OU `member_can_see_property(usuário, dono, imóvel)`; ou seja, JÁ respeita o recorte de residências do membro. O oráculo prova isso em banco; se falhar, é divergência para o titular, sem afrouxar.
- O-PERF-3 reforçado: (a) imóvel fora do recorte não aparece no leitor; (b) tentativa DIRETA de resolver a capa desse id (enviado à mão ao endpoint de capas) é negada no servidor. Só o painel não enviar o id NÃO basta.
- O-PERF-4 estrito: capa autorizada ⇒ provar que a autorização é legítima no contexto da impersonação; capa negada com calendário mostrando ⇒ resultado BLOQUEADO para decisão do titular (sem exceção administrativa, sem alterar a audiência team, não homologa).
- O-PERF separado em duas propriedades: (autorização) todo imóvel visível COM imagem de teste cadastrada é autorizado; (disponibilidade) imóvel sem imagem devolve sem capa. `null` nunca é aceito indistintamente como ausência de foto ou negativa.
- O-LEI-2 compara os campos operacionais (ids/identificação, nome, cidade, proprietário, prestador, estadias, livres, twinRows com id/twinOf/listing), não igualdade integral dos objetos; a remoção de heroImageUrl é intencional.
- Autorização de código: NÃO concedida. Próximo: cartão ao titular.

## 8. Decisão do titular (17/12 17:16 UTC) e desenho do O-PERF-4 (rev 3)
Decisão: "Sim, manter como hoje": o admin do SaaS em modo auditoria continua vendo a foto do imóvel no calendário. Regra atual preservada; nada muda para ele.

Estado do código: o leitor aceita `ownerId` (conta alvo) e o valida no servidor por `resolveAuthorizedAccountOwnerId` (dono, membro ativo OU admin SaaS via `has_role`). O hook de capas já inclui a conta ativa (impersonação) na chave da consulta, mas NÃO a envia ao servidor, e `getPropertyCovers` só autoriza por `callerFromSession` (audiência team).

Desenho (nova audiência `admin_audit`, separada de `team` e de `admin_panel`):
1. `getPropertyCovers` ganha `accountOwnerId` opcional (uuid). Ausente = comportamento atual, inalterado.
2. Presente: o servidor (a) exige `has_role(admin)` para o usuário autenticado; (b) valida a conta com `resolveAuthorizedAccountOwnerId` (a mesma regra do leitor); (c) só então cria o contexto confiável por uma fábrica nova `callerFromAdminAudit(userId, accountOwnerId)` (WeakMap privado, snapshot congelado, como as demais). O frontend nunca fabrica o contexto.
3. Audiência `admin_audit` no resolvedor: caller.kind = "admin_audit" E `property.owner_id === caller.accountOwnerId` E `hasAdminRole` consultado a cada chamada (não confiar no valor do contexto). Referência da imagem continua exigindo prefixo = dono ∪ membros ativos (A1). Qualquer falha = sem capa.
4. Dono/membro com `accountOwnerId` = a própria conta continuam pela audiência team (não escalam). Admin vendo a PRÓPRIA conta: team.
5. TTL 900 s (igual a team). Nunca registrar URL nem token.
6. Auditoria: uma entrada por lote (admin, conta alvo, quantidade, resultado ok/parcial/falha, finalidade "calendario_ocupacao"), nunca por imóvel nem com URL; limitada em taxa. Sem leitura de nada novo além do que o leitor já mostra ao admin.
7. Cache: a chave do hook já inclui a conta ativa; o `accountOwnerId` enviado ao servidor é o mesmo valor usado na chave. Trocar ou encerrar a impersonação cancela e remove a consulta anterior (herda o 1C).
Oráculo adicional: O-ADM-1 admin + conta alvo válida + imóvel da conta: resolve; O-ADM-2 admin + imóvel de OUTRA conta: negado; O-ADM-3 não-admin enviando accountOwnerId alheio: negado e sem erro que vaze; O-ADM-4 admin sem accountOwnerId: team (negado para conta alheia); O-ADM-5 accountOwnerId inválido/forjado: ausência de capa; O-ADM-6 has_role consultado a cada chamada (mutante: confiar no contexto); O-ADM-7 audiência team inalterada (O-PERF-4b passa a "team nega admin; admin_audit autoriza"); O-ADM-8 auditoria por lote sem URL; O-ADM-9 chave do hook inclui a conta e troca de contexto não vaza. O-PERF-4 deixa de ser it.fails e vira teste verdadeiro.
Fora do escopo: admin_panel, demais leitores, qualquer migration.

## 9. Rev 4 (ajustes do parecer do GPT à rev 3)
Ajuste bloqueante: os itens 2 e 4 da seção 8 se contradiziam (exigir has_role(admin) sempre que `accountOwnerId` vem preenchido barraria o dono e o membro que enviam a própria conta). Regra corrigida, decidida só no servidor:
1. `accountOwnerId` ausente, ou igual ao usuário: audiência `team` (como hoje).
2. Presente e diferente do usuário: o servidor valida a conta pela regra do leitor (`resolveAuthorizedAccountOwnerId`). Se o usuário é MEMBRO ATIVO dessa conta: `team`, sem escalar (nunca vira admin_audit). Se NÃO é membro: exige `has_role(admin)` e só então `callerFromAdminAudit`. Sem papel admin: sem capa, sem erro que revele a existência da conta.
3. Admin vendo a PRÓPRIA conta, ou admin que é membro: `team`.
Complementos incorporados:
- Fábrica: só em módulo `.server`, não reexportada ao cliente, chamada só pelo ponto único de `getPropertyCovers` depois de autenticação, papel e conta; o cliente nunca informa `kind` nem atributos privilegiados. Teste de fonte: nenhum import da fábrica fora do `.server`.
- `has_role` reconsultado em CADA decisão de autorização do lote (por imóvel), não só na entrada.
- Revogação: URL já emitida vale até expirar (900 s, propriedade DECLARADA, não é revogação imediata); emissão futura é bloqueada após perder o papel; trocar ou encerrar a auditoria cancela e remove a consulta local; nenhuma URL privilegiada é reutilizada em outro contexto (chave com usuário, conta e ids).
- Auditoria: uma entrada por lote com administrador, conta-alvo, quantidade, resultado, finalidade e horário; sem URL, token, caminho do arquivo nem referência da imagem; falha ao gravar a auditoria NÃO derruba a capa (melhor esforço) mas é contada; taxa limitada.
Oráculo extra: O-ADM-10 dono/membro enviando a própria conta ou conta onde é membro: team; O-ADM-11 não-admin e não-membro com conta alheia: sem capa e resposta indistinguível de imóvel sem foto; O-ADM-12 a fábrica não é alcançável pelo cliente (teste de fonte); O-ADM-13 perda do papel entre dois lotes bloqueia a emissão do segundo; O-ADM-14 a auditoria nunca contém a URL.
Implementação exige novo cartão ao titular (superfície nova de autorização).
