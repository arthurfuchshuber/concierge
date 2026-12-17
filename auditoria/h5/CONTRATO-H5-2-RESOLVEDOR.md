# H5.2 — contrato do resolvedor único de imagens de imóvel (documento; SEM código)

Trilha A, 17/12/2026, main 049b8946. Autoral, não independente. Autorização do GPT: estritamente documental.
Não altera código, schema, migrations, URLs persistidas, permissões, backfill, TTL público nem audiência.
Q1–Q4 e D1–D4 aguardam o titular: aqui aparecem como RECOMENDAÇÃO, não decisão.

## 1. Assinatura conceitual (exemplo para discussão)
```ts
type Audience = "team" | "public_guide" | "og_image" | "integration";
type CallerContext =
  | { kind: "user"; userId: string }            // equipe e admin SaaS (identidade da sessão, nunca do corpo)
  | { kind: "guest_guide"; slug: string }       // hóspede no guia público
  | { kind: "og"; slug: string }                // robô de prévia (rota estável)
  | { kind: "mcp"; onBehalfOf: CallerContext }; // integração herda a autoridade de quem chama
type ResolvedImage = { url: string; expiresAt: string | null; kind: "signed" | "external" | "app_route" };
resolvePropertyImage({ propertyId, imageReference, audience, callerContext }): Promise<ResolvedImage | null>;
resolvePropertyImages(...) // mesma regra, em lote (createSignedUrls), para listas
```
Regras: (R1) `propertyId` e `callerContext` vêm do servidor, nunca do cliente; (R2) a autorização (seção 3) roda ANTES de qualquer assinatura; `supabaseAdmin` só assina depois dela; (R3) o caminho do objeto tem de pertencer ao imóvel pedido (ver 2.3) — o resolvedor nunca assina caminho arbitrário; (R4) saída `null` para não autorizado, inválido ou indisponível; erro técnico controlado só para distinguir falha operacional (storage fora do ar) de negação, e mesmo assim a tela recebe `null`; (R5) nunca devolve a referência crua do bucket nem um token antigo.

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
### 2.3 Caminho pertence ao imóvel
Hoje as pastas são `<owner_id>/...` (guide.functions usa prefixo do dono). Regra mínima: primeiro segmento = `owner_id` do imóvel pedido; recomendação: além disso, a referência tem de estar NAS colunas do próprio imóvel (o resolvedor recebe a referência lida do banco pelo servidor, não do cliente). Caminho de outro dono ou de outro imóvel → `null`.

## 3. Autorização por audiência
| Perfil | Regra (servidor) | Resultado | TTL |
|---|---|---|---|
| Dono do imóvel | `properties.owner_id = userId` | assina | 15 min (D-F2-A) |
| Membro com acesso | `user_can_access_property(userId, propertyId)` | assina | 15 min |
| Membro sem acesso / outra conta | — | `null` | — |
| Admin SaaS ativo | papel admin + membro ativo da conta (mesma regra de `requireOperationEditForProperty`) | assina | 15 min |
| Admin SaaS inativo | — | `null` | — |
| Hóspede, guia publicado | `properties.published = true` para o slug, caminho do dono | assina | atual (1 h), inalterado |
| Hóspede, guia não publicado | — | `null` | — |
| OG image (Q2) | rota estável por slug; guia publicado; imagem do próprio imóvel | entrega a imagem (redirect curto ou proxy, a decidir) | cache próprio, sem expor caminho |
| MCP/integração | herda `onBehalfOf` | conforme quem chama | conforme quem chama |
| Falha de checagem (RPC/consulta com erro) | falha fechada | `null` | — |

## 4. Leitores e destino (um por linha)
Legenda identidade: S = cliente de sessão; A = supabaseAdmin/cliente admin; ? = confirmar na implementação.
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
| L19 | CleaningPendencies.tsx:154 (TELA, client do navegador) | properties | navegador (RLS) | não | mover para servidor + resolvedor team | null | 15 min | react-query |
| L20 | componentes OwnerPropertiesList/Panel, PropertyInfo/InstructionsDialog, GuideCard, ConversationView, admin.properties.$id | recebem de L1–L6/L22 | — | — | só exibem o que o servidor resolveu; NUNCA resolvem | placeholder | — | — |
| L21 | guide.functions.ts:43/194-210 (guia público) | properties por slug | A | sim, prefixo do dono, 1 h | resolvedor public_guide | null | 1 h (inalterado) | — |
| L22 | admin-subs.functions.ts:771 | properties | A | sim, 1 h | resolvedor team com regra de admin ativo | null | 15 min (a confirmar: hoje 1 h) | — |
| L23 | admin-subs.functions.ts:41 e :120 | properties | A | não (score usa só presença em :150) | :41 resolvedor admin; :120 só presença, sem entregar URL | null | 15 min | — |
| L24 | admin.guias.tsx:126-136 | lista admin | — | — | só presença (`!!hero`) | — | — | — |
| L25 | sigma-recommendations.functions.ts:452 → admin.recomendacoes-sigma.$cityKey.tsx:162 | properties | A | não | resolvedor admin | null | 15 min | — |
| L26 | mcp/tools/get-property.ts:25 | properties | ? | não | resolvedor integration (herda) | null | conforme chamador | — |
| L27 | g.$slug.index.tsx:210-242 e g.$slug.explorar.tsx:123-125 (og:image/twitter:image/JSON-LD) | guia | — | não | rota estável OG (Q2) | sem meta de imagem | cache da rota | CDN |
| L28 | g.$slug.index.tsx:1378 (galeria do guia) | guia (de L21) | — | (já resolvido em L21) | exibe | placeholder | — | — |
| L29 | publish-requirements.ts:22/59 | properties | — | — | só presença; aceitar canônico como "tem foto" | — | — | — |
| L30 | airbnb-cover.server.ts:40-60, channex-listing.server.ts:537-677, airbnb.functions.ts:657 | properties | A | — | leitura para COMPARAR/escrever (H5.1); precisa reconhecer canônico como "foto nossa" | — | — | — |
| L31 | place_photo_known (banco) + /api/public/place-photo | properties/hero/gallery/theme | DEFINER | — | inalterado; teste de não regressão | — | — | cache bucket próprio |

## 5. Oráculo de testes (para a implementação futura)
Autorização (por perfil): dono ✓; membro com acesso ✓; membro sem acesso ✗; outra conta ✗; admin ativo ✓; admin inativo ✗; hóspede guia publicado ✓; hóspede guia não publicado ✗; MCP autorizado herda ✓; MCP sem autorização ✗; RPC de autorização com erro ✗ (falha fechada).
Referência: canônica válida ✓; outro bucket ✗; public antiga ✓ (re-resolvida); sign antiga válida → re-resolvida com token NOVO (o antigo nunca volta); sign expirada → idem; authenticated antiga ✓; externa = inalterada; rota do Google = inalterada; host falso imitando o storage ✗; caminho de outro imóvel/dono ✗; malformada ✗; ausente → null; storage fora do ar → null.
Negativos críticos: usuário do imóvel A pede foto do B ✗; outra conta envia URL assinada antes válida ✗; cliente manda caminho arbitrário esperando assinatura ✗ (a API pública nem aceita caminho); guia não publicado via OG ✗; `place_photo_known` continua achando a foto do Google depois da H5.1 ✓; URL assinada expirada nunca devolvida como válida ✓.
Cobertura estrutural: teste que lista os leitores de `hero_image_url|gallery_images|theme_images` e falha se aparecer leitor novo fora da lista da seção 4 (lista fechada); teste estático "nenhum leitor de tela chama storage direto para property-images".
Mutantes previstos: tirar a autorização antes da assinatura; aceitar host por "contains storage"; reaproveitar token antigo; trocar null por URL crua; esquecer o prefixo do dono.

## 6. Dependências e pendências
- Q1 (formato canônico), Q2 (rota OG), Q3 (theme_images dentro; brand_logo_url à parte), Q4 (H5.2 antes de H5.1): aguardam o titular.
- L22 TTL admin: hoje 1 h; proposta 15 min como equipe (é mudança de comportamento técnico, não de audiência; confirmar com o GPT).
- L19: leitura direta pelo navegador precisa ir para o servidor (ou ser só presença).
- Identidades marcadas "?" serão confirmadas no início da implementação, linha a linha.
