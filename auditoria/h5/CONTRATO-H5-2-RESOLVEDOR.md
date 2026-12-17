# H5.2 — contrato do resolvedor único de imagens de imóvel (documento; SEM código) — revisão 2

Trilha A, 17/12/2026, main 049b8946. Autoral, não independente. Autorização do GPT: estritamente documental.
Não altera código, schema, migrations, URLs persistidas, permissões, backfill, TTL público nem audiência.
Decisões do titular (17/12 10:35 UTC, cartões): Q1–Q4 APROVADAS (storage://property-images/<caminho>; rota estável de OG por slug só com guia publicado; theme_images no contrato e brand_logo_url com política própria; H5.2 antes de H5.1) e D1–D4 + P6 em etapas APROVADOS. 17/12 10:55 UTC o titular CONFIRMOU (cartão): L22 com TTL de 15 min e L19 resolvida no servidor. Nenhuma decisão pendente neste contrato.
Revisão 2.4 (17/12): prefixo permitido = dono ∪ membros ativos da conta do dono, por imóvel, erro = negação (A1 da Onda 0). Revisão 2.3 (17/12): formaliza a audiência `admin_panel`, a política de `og_image` e a origem confiável de `onBehalfOf` (ajustes do parecer do GPT ao oráculo). Revisão 2.2 (17/12): registra as decisões do titular sobre L22 (15 min) e L19 (servidor); desenho FECHADO pelo parecer do GPT. Revisão 2.1 (17/12): corrige a linha L22 para leitura administrativa (parecer do GPT). Revisão 2 incorpora os 10 ajustes do parecer do GPT (17/12): seções 1, 2.2, 2.3, 2.4, 3, 4, 5 e 7.

## 1. Assinatura conceitual (exemplo para discussão)
```ts
type Audience = "team" | "admin_panel" | "public_guide" | "og_image" | "integration";
type CallerContext =
  | { kind: "user"; userId: string }            // equipe e admin SaaS (identidade da sessão, nunca do corpo)
  | { kind: "guest_guide"; slug: string }       // hóspede no guia público
  | { kind: "og"; slug: string }                // robô de prévia (rota estável)
  | { kind: "mcp"; onBehalfOf: CallerContext }; // integração herda a autoridade de quem chama
type ResolvedImage = { url: string; expiresAt: string | null; kind: "signed" | "external" | "app_route" };
resolvePropertyImage({ propertyId, imageReference, audience, callerContext }): Promise<ResolvedImage | null>;
resolvePropertyImages(...) // mesma regra, em lote (createSignedUrls), para listas
```
Audiências (rev 2.3, parecer do GPT 17/12): `team` = dono ou membro com `user_can_access_property`, TTL 900 s; `admin_panel` = fixada SÓ pelos endpoints do painel administrativo, `has_role(admin)` checado no servidor a cada chamada, sem vínculo ativo à conta, só leitura, TTL 900 s (L22, decisão do titular); `public_guide` = guia publicado e referência do próprio imóvel, TTL 3600 s (inalterado); `og_image` = política da seção 3 (linha OG); no 1º PR de implementação o resolvedor REJEITA `og_image` (devolve null) até a rota OG ter PR próprio; `integration` = contexto MCP construído pelo servidor a partir da credencial autenticada da integração; `onBehalfOf` nunca vem do corpo/parâmetros da requisição (valor vindo do chamador é ignorado).

Regras: (R1) `propertyId`, `callerContext` E `imageReference` vêm do servidor: a referência é lida pelo servidor do registro do imóvel já autorizado (colunas hero/gallery/theme), nunca recebida do cliente; a API exposta ao navegador recebe no máximo `propertyId` (ou slug) e devolve URLs resolvidas; (R1b) `audience` é FIXADA pelo endpoint/rota e pelo contexto autenticado, nunca escolhida pelo chamador; (R2) a autorização (seção 3) roda ANTES de qualquer assinatura; `supabaseAdmin` só assina depois dela; (R3) o caminho do objeto tem de pertencer ao imóvel pedido (ver 2.3) — o resolvedor nunca assina caminho arbitrário; (R4) saída `null` para não autorizado, inválido ou indisponível; erro técnico controlado só para distinguir falha operacional (storage fora do ar) de negação, e mesmo assim a tela recebe `null`; (R5) nunca devolve a referência crua do bucket nem um token antigo.

## 2. Formatos aceitos na transição
### 2.1 Três coisas diferentes (não intercambiáveis)
- Referência PERSISTIDA: o que está em `hero_image_url`/`gallery_images`/`theme_images`.
- Referência LEGADA recebida: URL antiga do bucket ainda gravada (public/sign/authenticated).
- URL TEMPORÁRIA de entrega: a que o resolvedor gera; nunca é persistida nem aceita de volta como prova.
### 2.2 Tabela
| Formato | Reconhecimento | Tratamento |
|---|---|---|
| `storage://property-images/<caminho>` (canônico, Q1) | prefixo exato, bucket na lista permitida, caminho sem `..`, sem `?`/`#`, segmentos válidos | autoriza (seção 3), confere dono do caminho (2.3), assina com TTL da audiência |
| `https://<host-do-projeto>/storage/v1/object/public/property-images/<caminho>` | host IGUAL ao do projeto configurado (não basta conter "storage"), bucket exato | extrai caminho; segue como canônico |
| `.../object/sign/property-images/<caminho>?token=...` | idem | extrai caminho; DESCARTA o token (não é prova de autorização, válido ou expirado); segue como canônico |
| `.../object/authenticated/property-images/<caminho>` | idem | extrai caminho; segue como canônico |
| URL do bucket de OUTRO bucket ou de host diferente do projeto | — | `null` (nunca tratada como interna nem repassada) — a confirmar: hoje passa direto |
| URL externa https (CDN Airbnb etc.) | host fora do projeto | devolve como está (`kind: "external"`), sem converter |
| Rota própria de foto do Google (`/api/public/place-photo...`) | caminho da rota da aplicação | devolve como está (`kind: "app_route"`); a rota mantém o próprio contrato e `place_photo_known` continua achando o nome |
| Malformada, vazia, `http:`, `javascript:`, `data:` | — | `null` |
### 2.4 Validação sintática do caminho (antes de qualquer assinatura)
- Origem das URLs antigas: comparar `URL.origin` exatamente com a origem de `SUPABASE_URL` configurada (sem sufixo, sem subdomínio parecido, sem porta diferente, sem userinfo); bucket exatamente `property-images`; prefixo exato `/storage/v1/object/{public|sign|authenticated}/`.
- Decodificar o caminho UMA vez; rejeitar se ainda contiver `%` depois disso (dupla codificação), se contiver `\\`, `%2F`/`%5C` codificados, segmento vazio, `.` ou `..`, caractere de controle, ou mais de 1024 bytes.
- Rotas externas: o resolvedor NÃO faz requisição a URL externa (não é proxy). Qualquer proxy futuro de imagem externa terá contrato próprio contra SSRF.

### 2.3 Caminho pertence ao imóvel
Rev 2.4 (A1 da Onda 0, desenho aprovado pelo GPT 17/12): as pastas são `<usuário>/...` e a importação do Airbnb grava na pasta de QUEM importou (`${userId}/airbnb/<imóvel>`), que pode ser membro da equipe; o guia de hoje aceita dono + membros ativos. Regra: primeiro segmento ∈ `allowedImageOwners(propertyId)` = {`owner_id`} ∪ {`member_user_id` de `account_members` com `owner_id` = dono do imóvel e `status = 'active'`}; porta só de servidor, consultada NO MOMENTO da leitura e POR IMÓVEL do lote (nunca reaproveitada entre imóveis), nunca recebida do cliente nem inferida de quem pede; erro ou resposta inválida da porta = negação (null, sem assinar). Antes (rev ≤ 2.3): primeiro segmento = `owner_id` do imóvel pedido; recomendação: além disso, a referência tem de estar NAS colunas do próprio imóvel (o resolvedor recebe a referência lida do banco pelo servidor, não do cliente). Caminho de outro dono ou de outro imóvel → `null`. As DUAS condições são obrigatórias (prefixo do dono atual E referência presente nas colunas do próprio imóvel); só o prefixo não basta.
Mudança de dono: arquivo que ficou na pasta do dono ANTERIOR (ou de membro que não é mais ativo) não é assinado (null, falha fechada) e é contado na verificação da H5.3; não há cópia nem backfill sem evidência e autorização.
Lote: cada item é validado e autorizado com o SEU propertyId; o resultado mantém o par (propertyId, referência); falha ou autorização de um item nunca libera outro; não há deduplicação de caminho entre imóveis diferentes.

## 3. Autorização por audiência
| Perfil | Regra (servidor) | Resultado | TTL |
|---|---|---|---|
| Dono do imóvel | `properties.owner_id = userId` | assina | 15 min (D-F2-A) |
| Membro com acesso | `user_can_access_property(userId, propertyId)` | assina | 15 min |
| Membro sem acesso / outra conta | — | `null` | — |
| Admin SaaS no painel administrativo (L22, L23a, L25) | `has_role(admin)` checado no servidor a cada chamada (é a audiência ATUAL desses leitores e da política "SaaS admin reads all"; NÃO reutilizar `requireOperationEditForProperty`, que exige ser membro ativo da conta (D-H3-4) e cortaria a leitura que o painel admin já tem hoje — isso seria mudança de regra, só com decisão do titular) | assina, só leitura | 15 min (decisão do titular 17/12 10:55 UTC) |
| Admin SaaS nas telas da equipe | igual a membro: dono/`user_can_access_property` | assina | 15 min |
| Admin SaaS inativo | — | `null` | — |
| Hóspede, guia publicado | `properties.published = true` para o slug, caminho do dono | assina | atual (1 h), inalterado |
| Hóspede, guia não publicado | — | `null` | — |
| OG image (Q2) | rota estável por slug; guia publicado; só a capa do próprio imóvel (`hero_image_url`, senão a 1ª de `gallery_images`); referência canônica ou legada válida; externa ou rota do Google seguem a regra da seção 2.2 | entrega a imagem (redirect curto ou proxy, a decidir no PR da rota) | URL assinada 3600 s; `Cache-Control: max-age` ≤ 600 s (sempre menor que a validade); no 1º PR: audiência rejeitada (null) |
| MCP/integração | herda `onBehalfOf` | conforme quem chama | conforme quem chama |
| Falha de checagem (RPC/consulta com erro) | falha fechada | `null` | — |

Cache e expiração: nenhuma URL assinada é persistida (banco, localStorage, service worker); cache em memória (react-query) com `staleTime`/`gcTime` menor que `expiresAt` − 60 s e nova resolução depois disso; a rota de OG responde com redirect cujo `Cache-Control: max-age` é menor que a validade da URL assinada (ou faz proxy com cache próprio sem expor o caminho); CDN nunca guarda redirect além da validade.

## 4. Leitores e destino (um por linha)
Legenda identidade: S = cliente de sessão; A = supabaseAdmin/cliente admin; ? = confirmar na implementação.
Categorias (coluna Destino): ENTREGA (entrega imagem → resolvedor), APRESENTAÇÃO (só exibe URL já resolvida; nunca resolve), PRESENÇA (só verifica se existe; não entrega URL: L23b, L24, L29), COMPARAÇÃO/ESCRITA (contrato H5.1: L30, parte da L20g), DEPENDÊNCIA (banco/rota própria; teste de compatibilidade, sem resolvedor: L31). L1–L19, L21, L22, L23a, L25, L26, L27a/b são ENTREGA.
| # | Leitor (arquivo:linha) | Origem do dado | Identidade da leitura | Reassina hoje | Destino H5.2 | Negado | TTL | Cache |
|---|---|---|---|---|---|---|---|---|
| L1 | properties.functions.ts:248 (lista) | properties | S | sim, sessão, 60 s | resolvedor team em lote | null | 15 min | react-query |
| L2 | properties.functions.ts:277 (visíveis) | properties | S | sim, sessão, 60 s | resolvedor team em lote | null | 15 min | react-query |
| L3 | properties.functions.ts:718 (detalhe) | properties | S | sim, sessão, 60 s | resolvedor team | null | 15 min | react-query |
| L4 | stakeholders.functions.ts:65 | properties | ? | não | resolvedor team em lote | null | 15 min | react-query |
| L5 | stakeholders.functions.ts:587 | properties | ? | não | resolvedor team em lote | null | 15 min | react-query |
| L6 | handoff.functions.ts:709 (conversa → ConversationView) | properties via conversa | ? | não | resolvedor team | null | 15 min | react-query |
| L7 | dashboard.functions.ts:2533 (prévia de chegada) | properties | S | não | resolvedor team em lote | null | 15 min | react-query |
| L8 | manual-cleaning.functions.ts:166 | properties | S | não | resolvedor team | null | 15 min | react-query |
| L9 | reservation-journey.functions.ts:303 | properties | ? (db) | não | resolvedor team | null | 15 min | react-query |
| L10 | reservation-records.functions.ts:1668 | properties | ? | não | resolvedor team em lote | null | 15 min | react-query |
| L11 | reservation-records.functions.ts:1896 | properties | S | não | resolvedor team | null | 15 min | react-query |
| L12 | onboarding.functions.ts:132 | properties | A/db | não | resolvedor team (checar dono antes) | null | 15 min | react-query |
| L13 | onboarding.server.ts:67 | properties | ? (db) | não | resolvedor team | null | 15 min | react-query |
| L14 | playbook.functions.ts:169 | properties | ? (sb) | não | resolvedor team | null | 15 min | react-query |
| L15 | property-credentials.functions.ts:83 | properties | S | não | resolvedor team | null | 15 min | react-query |
| L16 | airbnb-account.functions.ts:248 | properties | A | não | resolvedor team (após checar conta) | null | 15 min | react-query |
| L17 | airbnb-account.functions.ts:673 | properties | A/S | não | resolvedor team | null | 15 min | react-query |
| L18 | channex-full-connect.server.ts:314 | properties | ? (d) | não | resolvedor team | null | 15 min | — |
| L19 | CleaningPendencies.tsx:154 (TELA, client do navegador) | properties | navegador (RLS) | não | mover para servidor + resolvedor team (decisão do titular 17/12 10:55 UTC) | null | 15 min | react-query |
| L20a | OwnerPropertiesList.tsx:567 | L4/L5 | — | — | APRESENTAÇÃO | placeholder | — | — |
| L20b | OwnerPropertiesPanel.tsx:357, 514, 764 | L4/L5, L16 | — | — | APRESENTAÇÃO | placeholder | — | — |
| L20c | PropertyInfoDialog.tsx:112 | L4/L5 | — | — | APRESENTAÇÃO | placeholder | — | — |
| L20d | PropertyInstructionsDialog.tsx:71 | L4/L5 | — | — | APRESENTAÇÃO | placeholder | — | — |
| L20e | GuideCard.tsx:128, 210 | L1/L2, L22 | — | — | APRESENTAÇÃO | placeholder | — | — |
| L20f | ConversationView.tsx:580-581 | L6 | — | — | APRESENTAÇÃO | placeholder | — | — |
| L20g | admin.properties.$id.tsx:604-605, 1454 | L3 (formulário de edição) | — | — | APRESENTAÇÃO; e ESCRITA (847-850, 1017, 1111 → contrato H5.1) | placeholder | — | — |
| L21 | guide.functions.ts:43/194-210 (guia público) | properties por slug | A | sim, prefixo do dono, 1 h | resolvedor public_guide | null | 1 h (inalterado) | — |
| L22 | admin-subs.functions.ts:771 | properties | A | sim, 1 h | ENTREGA → resolvedor de LEITURA ADMINISTRATIVA: `has_role(admin)` no servidor a cada chamada, SEM exigir vínculo ativo à conta (seção 3; audiência atual preservada) | null | 15 min (decisão do titular 17/12 10:55 UTC; hoje 1 h) | — |
| L23a | admin-subs.functions.ts:41 (lista admin) | properties | A | não | ENTREGA → resolvedor admin | null | 15 min | — |
| L23b | admin-subs.functions.ts:120/150 (pontuação) | properties | A | — | PRESENÇA (não entrega URL) | — | — | — |
| L24 | admin.guias.tsx:126-136 | lista admin | — | — | só presença (`!!hero`) | — | — | — |
| L25 | sigma-recommendations.functions.ts:452 → admin.recomendacoes-sigma.$cityKey.tsx:162 | properties | A | não | resolvedor admin | null | 15 min | — |
| L26 | mcp/tools/get-property.ts:25 | properties | ? | não | resolvedor integration (herda) | null | conforme chamador | — |
| L27a | g.$slug.index.tsx:210 (JSON-LD image) e 238-242 (og:image, twitter:image) | guia | — | não | ENTREGA pública → rota estável OG (Q2) | sem meta de imagem | cache da rota < validade | CDN |
| L27b | g.$slug.explorar.tsx:123-125 (og:image, twitter:image) | guia | — | não | ENTREGA pública → rota estável OG (Q2) | sem meta de imagem | cache da rota < validade | CDN |
| L28 | g.$slug.index.tsx:1378 (galeria do guia) | guia (de L21) | — | (já resolvido em L21) | exibe | placeholder | — | — |
| L29 | publish-requirements.ts:22/59 | properties | — | — | só presença; aceitar canônico como "tem foto" | — | — | — |
| L30 | airbnb-cover.server.ts:40-60, channex-listing.server.ts:537-677, airbnb.functions.ts:657 | properties | A | — | leitura para COMPARAR/escrever (H5.1); precisa reconhecer canônico como "foto nossa" | — | — | — |
| L31 | place_photo_known (banco) + /api/public/place-photo | properties/hero/gallery/theme | DEFINER | — | inalterado; teste de não regressão | — | — | cache bucket próprio |

## 5. Oráculo de testes (para a implementação futura)
Autorização (por perfil): dono ✓; membro com acesso ✓; membro sem acesso ✗; outra conta ✗; admin ativo ✓; admin inativo ✗; hóspede guia publicado ✓; hóspede guia não publicado ✗; MCP autorizado herda ✓; MCP sem autorização ✗; RPC de autorização com erro ✗ (falha fechada).
Referência: canônica válida ✓; outro bucket ✗; public antiga ✓ (re-resolvida); sign antiga válida → re-resolvida com token NOVO (o antigo nunca volta); sign expirada → idem; authenticated antiga ✓; externa = inalterada; rota do Google = inalterada; host falso imitando o storage ✗; caminho de outro imóvel/dono ✗; malformada ✗; ausente → null; storage fora do ar → null.
Negativos críticos: usuário do imóvel A pede foto do B ✗; outra conta envia URL assinada antes válida ✗; cliente manda caminho arbitrário esperando assinatura ✗ (a API pública nem aceita caminho); guia não publicado via OG ✗; `place_photo_known` continua achando a foto do Google depois da H5.1 ✓; URL assinada expirada nunca devolvida como válida ✓.
Cobertura estrutural: teste que varre `src/**/*.{ts,tsx}` (inclusive `select("...")` com as colunas em texto, `*` em `properties` e leituras indiretas via tipos `hero_image_url`/`gallery_images`/`theme_images`) E as funções SQL das migrations (`supabase/migrations`, `drizzle/migrations`) e falha se surgir ponto fora da lista da seção 4 (cada ponto com ID próprio, arquivo e linha aproximada); `select("*")` em `properties` conta como leitura e exige classificação; a lista guarda a categoria de cada ponto; teste estático "nenhum leitor de tela chama storage direto para property-images".
Mutantes previstos: tirar a autorização antes da assinatura; aceitar host por "contains storage"; reaproveitar token antigo; trocar null por URL crua; esquecer o prefixo do dono.

## 6. Dependências e pendências
- Q1–Q4: aprovadas pelo titular em 17/12.
- L22 TTL admin: hoje 1 h; DECIDIDO pelo titular (17/12 10:55 UTC): 15 min. A audiência do admin no painel NÃO muda (seção 3).
- L19: DECIDIDO pelo titular (17/12 10:55 UTC): a leitura direta pelo navegador vai para o servidor (resolvedor team).
- Identidades marcadas "?" serão confirmadas no início da implementação, linha a linha.
