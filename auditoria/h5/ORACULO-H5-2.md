# H5.2 — Oráculo, mutantes e escopo do 1º PR (resolvedor central de imagens)

Trilha A, 17/12/2026. Base: contrato H5.2 rev 2.3 (`auditoria/h5/CONTRATO-H5-2-RESOLVEDOR.md`). Revisão 2 do oráculo: 4 ajustes do parecer do GPT (admin_panel no contrato, og_image, onBehalfOf, executor determinístico + relógio injetável), `main` 61c6850d. Autoral, não independente. Documento de preparação: nenhuma linha de código de produção foi escrita. A implementação só começa com o cartão do titular aprovado.

## 0. Ponto de partida no código (o que existe hoje)
`src/lib/storage.server.ts` (`signPropertyImages`), usado por `properties.functions.ts`, `guide.functions.ts`, `admin-subs.functions.ts` e `reservation-records.functions.ts`. Hoje:
- reconhece a URL antiga só por regex de caminho (`/storage/v1/object/(public|sign|authenticated)/property-images/`), **sem conferir a origem** (um host qualquer com esse caminho passa);
- decodifica uma vez, **sem recusar dupla codificação, `..`, `\` ou segmento vazio**;
- em erro do storage **devolve o valor de entrada** (URL crua) em vez de `null`;
- TTL da equipe = 60 s, guia = 1 h;
- a autorização é feita por cada chamador antes de chamar a função (não é do resolvedor).
Esses quatro pontos viram casos do oráculo (O-REF-*, O-FAIL-*, O-TTL-*). O 1º PR NÃO altera `storage.server.ts` nem seus chamadores: o resolvedor novo nasce ao lado e os leitores migram em PRs seguintes.

## 1. Oráculo (casos com resultado esperado)
Convenção: ✓ = devolve `ResolvedImage`; ✗ = `null`; "sem assinatura" = o porto de assinatura NÃO pode ter sido chamado.

### 1.1 Autorização por audiência e imóvel (O-AUT)
| ID | Contexto | Esperado |
|---|---|---|
| O-AUT-01 | team; usuário é dono (`owner_id = userId`) | ✓, TTL 900 s |
| O-AUT-02 | team; membro com `user_can_access_property = true` | ✓, TTL 900 s |
| O-AUT-03 | team; membro sem acesso (`false`) | ✗, sem assinatura |
| O-AUT-04 | team; usuário de outra conta | ✗, sem assinatura |
| O-AUT-05 | admin_panel; `has_role(admin) = true`, SEM vínculo com a conta do imóvel | ✓, TTL 900 s, só leitura |
| O-AUT-06 | admin_panel; `has_role(admin) = false` (inclui admin removido) | ✗, sem assinatura |
| O-AUT-07 | admin_panel; checagem refeita a CADA chamada (2 chamadas, papel removido entre elas) | 1ª ✓, 2ª ✗ |
| O-AUT-08 | team com usuário admin SaaS sem acesso ao imóvel | ✗ (nas telas da equipe admin = membro) |
| O-AUT-09 | public_guide; guia publicado; referência do próprio imóvel | ✓, TTL 3600 s (inalterado) |
| O-AUT-10 | public_guide; guia NÃO publicado | ✗, sem assinatura |
| O-AUT-11 | public_guide; slug inexistente | ✗ |
| O-AUT-12 | integration (MCP) `onBehalfOf` dono | mesmo resultado do dono (✓) |
| O-AUT-13 | integration `onBehalfOf` usuário sem acesso | ✗ |
| O-AUT-14 | RPC de autorização devolve erro / lança exceção | ✗ (falha fechada), sem assinatura |
| O-AUT-15 | `audience` não reconhecida / ausente | ✗ |
| O-AUT-17 | integration; o corpo/parâmetro da requisição traz `onBehalfOf` = dono, mas a credencial MCP autenticada é de usuário sem acesso | ✗ (vale a identidade da credencial; o valor do chamador é ignorado) |
| O-AUT-18 | integration sem credencial MCP válida (contexto não construído pelo servidor) | ✗, sem assinatura |
| O-OG-01 | og_image no 1º PR (guia publicado, capa válida) | ✗ (audiência rejeitada explicitamente até o PR da rota OG), sem assinatura |
| O-OG-02 | og_image: guia não publicado | ✗ (vale também depois do PR da rota) |
| O-AUT-16 | a API recebe `audience`, `imageReference` ou `userId` no corpo vindo do navegador | ignorados: audiência fixa do endpoint, referência lida do banco, identidade da sessão (teste de tipo + teste de chamada) |

### 1.2 Referência e validação estrita (O-REF)
| ID | Entrada | Esperado |
|---|---|---|
| O-REF-01 | `storage://property-images/<dono>/a.jpg` | ✓ assinada |
| O-REF-02 | `storage://outro-bucket/<dono>/a.jpg` | ✗ |
| O-REF-03 | URL `public` antiga, origem = `SUPABASE_URL` | ✓ re-resolvida |
| O-REF-04 | URL `sign` antiga com `token` válido | ✓ com token NOVO; o token antigo nunca aparece na saída |
| O-REF-05 | URL `sign` antiga com token expirado | ✓ com token novo |
| O-REF-06 | URL `authenticated` antiga | ✓ re-resolvida |
| O-REF-07 | mesma forma, origem diferente (`https://evil.example/storage/v1/object/public/property-images/...`) | ✗ (hoje passa) |
| O-REF-08 | origem parecida: subdomínio extra, sufixo, porta diferente, `userinfo@` | ✗ |
| O-REF-09 | origem certa, bucket diferente | ✗ |
| O-REF-10 | prefixo diferente de `/storage/v1/object/{public,sign,authenticated}/` | ✗ |
| O-REF-11 | caminho com `..`, `.`, segmento vazio, `\` | ✗ |
| O-REF-12 | dupla codificação (`%252e%252e`), `%2F`/`%5C` codificados, `%` restante após 1 decodificação | ✗ |
| O-REF-13 | caractere de controle; caminho > 1024 bytes | ✗ |
| O-REF-14 | `?`/`#` dentro de `storage://` | ✗ |
| O-REF-15 | URL externa https (CDN do Airbnb) | devolvida igual, `kind: external`, sem assinatura, sem requisição de rede |
| O-REF-16 | rota da foto do Google (`/api/public/place-photo...`) | devolvida igual, `kind: app_route` |
| O-REF-17 | vazia, `null`, `http:`, `javascript:`, `data:` | ✗ |

### 1.3 Pertencimento ao imóvel e isolamento (O-ISO)
| ID | Caso | Esperado |
|---|---|---|
| O-ISO-01 | 1º segmento ≠ `owner_id` atual do imóvel | ✗ |
| O-ISO-02 | prefixo certo, mas a referência NÃO está nas colunas do imóvel (hero/gallery/theme) | ✗ |
| O-ISO-03 | usuário de A pede imagem de B (B em outra conta) | ✗ |
| O-ISO-04 | mudança de dono: arquivo na pasta do dono anterior | ✗ (contado para a H5.3) |
| O-ISO-05 | lote com itens de A (autorizado) e B (não autorizado) | A ✓, B ✗; nenhum item de B assinado |
| O-ISO-06 | lote com o MESMO caminho em dois imóveis, só um autorizado | só o par (imóvel autorizado, referência) recebe URL; sem deduplicação entre imóveis |
| O-ISO-07 | falha de um item do lote (storage devolve erro para ele) | só aquele item ✗; os outros mantêm o resultado |
| O-ISO-08 | outra conta reenvia uma URL assinada que antes era válida | ✗ (a API não aceita referência do cliente) |

### 1.4 Assinatura, falha e cache (O-SIG, O-FAIL, O-TTL)
| ID | Caso | Esperado |
|---|---|---|
| O-SIG-01 | ordem das chamadas | autorização registrada ANTES da 1ª chamada ao porto de assinatura |
| O-SIG-02 | não autorizado | porto de assinatura chamado 0 vezes |
| O-FAIL-01 | storage fora do ar / `createSignedUrl(s)` com erro | ✗ (`null`), nunca a URL crua nem a referência `storage://` (hoje devolve a entrada) |
| O-FAIL-02 | resposta sem `signedUrl` para um caminho | ✗ naquele item |
| O-TTL-01 | team | 900 s (D-F2-A; hoje 60 s) |
| O-TTL-02 | admin_panel | 900 s (L22, titular 17/12 10:55 UTC) |
| O-TTL-03 | public_guide | 3600 s (inalterado) |
| O-TTL-04 | `expiresAt` | = agora + TTL; o helper de cache devolve `staleTime` ≤ `expiresAt` − 60 s |
| O-TTL-05 | URL assinada expirada | nunca devolvida como válida; nada é persistido (sem escrita em banco/localStorage) |

### 1.5 Não regressão (O-NR)
| ID | Caso | Esperado |
|---|---|---|
| O-NR-01 | `place_photo_known` e a rota do Google | intocados no 1º PR (sem diff nesses arquivos/funções) |
| O-NR-02 | `signPropertyImages` e seus 4 chamadores | intocados no 1º PR; testes atuais continuam passando |

## 2. Mutantes (cada um com o teste que o mata)
| ID | Mutação | Morto por |
|---|---|---|
| MH-01 | remover a autorização (assina sempre) | O-AUT-03, O-AUT-04, O-SIG-02 |
| MH-02 | autorizar DEPOIS de assinar | O-SIG-01 |
| MH-03 | aceitar `propertyId`/`audience` vindos do chamador em vez do contexto do servidor | O-AUT-16 |
| MH-04 | admin exige vínculo ativo à conta (`requireOperationEditForProperty`) | O-AUT-05 |
| MH-05 | checagem de admin em cache (não refeita por chamada) | O-AUT-07 |
| MH-06 | admin passa nas telas da equipe sem acesso ao imóvel | O-AUT-08 |
| MH-07 | erro da RPC de autorização tratado como "autorizado" | O-AUT-14 |
| MH-08 | guia não publicado aceito | O-AUT-10 |
| MH-09 | origem conferida por "contém storage"/`endsWith` em vez de igualdade de `URL.origin` | O-REF-07, O-REF-08 |
| MH-10 | aceitar outro bucket | O-REF-02, O-REF-09 |
| MH-11 | aceitar outro prefixo de rota | O-REF-10 |
| MH-12 | não recusar `..`/segmento vazio | O-REF-11 |
| MH-13 | decodificar duas vezes / não recusar `%` restante | O-REF-12 |
| MH-14 | reaproveitar o token antigo da URL `sign` | O-REF-04 |
| MH-15 | esquecer o prefixo do dono | O-ISO-01, O-ISO-04 |
| MH-16 | só prefixo do dono, sem exigir a referência nas colunas do imóvel | O-ISO-02 |
| MH-17 | deduplicar caminho entre imóveis no lote | O-ISO-06 |
| MH-18 | falha de um item derruba o lote inteiro ou libera outro | O-ISO-05, O-ISO-07 |
| MH-19 | em erro do storage devolver a URL crua/referência (comportamento de hoje) | O-FAIL-01 |
| MH-20 | TTL de 1 h para admin | O-TTL-02 |
| MH-21 | TTL de 60 s (antigo) ou 1 h para equipe | O-TTL-01 |
| MH-22 | `staleTime` ≥ `expiresAt` (cache além da validade) | O-TTL-04 |
| MH-23 | converter URL externa em assinatura/requisição | O-REF-15 |
| MH-24 | tratar `javascript:`/`data:`/`http:` como externa | O-REF-17 |
| MH-25 | aceitar `og_image` no 1º PR | O-OG-01 |
| MH-26 | usar `onBehalfOf` vindo da requisição | O-AUT-17 |
| MH-27 | aceitar integration sem contexto montado pelo servidor | O-AUT-18 |
| MH-28 | ler o relógio real (`Date.now`) em vez do relógio injetado | O-TTL-04 (relógio fixo: expiresAt exato) |
Executor determinístico (`tools/h5/mutantes-h5-2.mjs`): cada mutante é um par (trecho original, trecho mutado) com ocorrência ÚNICA exigida no arquivo-alvo; zero ou mais de uma ocorrência ABORTA a rodada (mutante não aplicado nunca conta como morto); aplica um por vez sobre cópia limpa, roda só a suíte do resolvedor, exige falha por asserção (erro de compilação/sintaxe é registrado à parte e não conta como morte), restaura e confere por hash que o arquivo voltou ao original; ao fim, `git status` limpo é verificado. Saída: TSV com id, ocorrências encontradas, resultado, testes que falharam.
Relógio: o resolvedor e o helper de cache recebem `now()` injetável; os testes usam relógio fixo (sem temporização real).
Regra: mutante sobrevivente reprova o PR; mutante declarado equivalente precisa de justificativa escrita e aceite do GPT. Os mutantes rodam por script (substituição de texto no arquivo do resolvedor, um por vez, suíte do resolvedor deve falhar), como nas fases anteriores.

## 3. Escopo do 1º PR (para o cartão do titular)
**Entra**
- `src/lib/images/property-image-resolver.server.ts`: `parseImageReference`, `authorizeImageAudience`, `resolvePropertyImage`, `resolvePropertyImages` (lote), constantes de TTL por audiência e helper de cache; portos injetáveis (leitura do imóvel, RPCs de autorização, assinatura) para teste sem banco.
- `src/lib/images/__tests__/property-image-resolver.test.ts`: todos os casos O-AUT, O-REF, O-ISO, O-SIG, O-FAIL, O-TTL.
- `tools/h5/mutantes-h5-2.mjs` + registro dos 28 mutantes (todos mortos), executor determinístico.
- Interfaces: as da seção 1 do contrato rev 2.3 (audiência `team | admin_panel | public_guide | og_image | integration`, com `og_image` rejeitada no 1º PR; `CallerContext` montado pelo servidor).

**Fica fora**
- migrar qualquer leitor L1–L31 (inclusive `storage.server.ts` e seus chamadores) — PRs seguintes, um grupo por vez;
- rota estável de OG (Q2), H5.1 (escritores), H5.3 (backfill/verificação), `brand_logo_url`;
- qualquer migration, RLS, política de storage, produção ou dado real.

**Critérios de aceite**
1. todos os casos do oráculo passam; 2. 28/28 mutantes mortos (ou equivalência aceita); 3. CI verde no mesmo HEAD (testes, testes-banco, conhecimento-pr); 4. nenhum arquivo fora da lista "Entra" alterado (O-NR-01/02); 5. parecer favorável do GPT → merge pela GOV-1.

**Observação para o titular**: o TTL da equipe passa de 60 s para 15 min só quando os leitores migrarem (decisão D-F2-A já tomada); o 1º PR não muda nada do que o usuário vê.

## Rev 3 (17/12) — pré-requisito A1 (contrato rev 2.4): prefixos permitidos
| ID | Caso | Esperado |
|---|---|---|
| O-PFX-01 | caminho na pasta do dono | assina |
| O-PFX-02 | caminho na pasta de membro ATIVO da conta do dono | assina |
| O-PFX-03 | membro com status não ativo (removido/pendente) | null, sem assinar |
| O-PFX-04 | membro ativo de OUTRA conta | null |
| O-PFX-05 | lote com dois imóveis de donos diferentes, membro ativo só da conta A, foto do membro em ambos | A assina, B null (lista não vaza entre imóveis) |
| O-PFX-06 | porta `allowedImageOwners` lança erro | null, sem assinar |
| O-PFX-07 | porta devolve valor inválido (não lista / itens não texto) | null |
| O-PFX-08 | porta consultada com o propertyId do item (nunca com identidade de quem pede) e uma vez por imóvel do lote | conferido pelo registro da porta |
| O-PFX-09 | todas as audiências usam a mesma regra (team, admin_panel, public_guide, integration) | idem |
Mutantes: MH-31 aceita membro não ativo; MH-32 reaproveita a lista do 1º imóvel para os demais; MH-33 erro da porta vira lista com o prefixo pedido; MH-34 aceita prefixo de lista vinda do chamador (parâmetro); MH-35 volta à regra só do dono (mata O-PFX-02).
