# H5 — inventário de escritores e leitores de imagens de imóvel, matriz de autorização e contratos (rascunho para parecer)

Trilha A, 17/12/2026, main 28d79be7. Autoral, não independente. Só leitura de código; sem código, migration ou produção.
Colunas: `properties.hero_image_url` (text), `properties.gallery_images` (text[]), `properties.theme_images` (jsonb, mesmo risco).

## 1. Escritores (quem grava a referência)
| ID | Onde | Origem da URL | Cliente | Pode gravar URL assinada? |
|---|---|---|---|---|
| W1 | `upsertProperty` (properties.functions.ts, schema `HttpsUrl`/`HttpsUrlRequired` l.67-68), chamado pelo formulário admin.properties.$id (l.1017, 1111) | o que o formulário manda | sessão | SIM: aceita qualquer https, inclusive `/object/sign/` com token |
| W2 | `importFromAirbnb` (airbnb.functions.ts l.563-597) -> `mirrorExternalPhotos` (airbnb-photos.server.ts) | cópia no bucket `property-images` | supabaseAdmin | SIM (origem do F2-01): devolve `createSignedUrl(path, 60)`; o formulário grava por W1 |
| W3 | ressincronização do Airbnb (airbnb.functions.ts l.733-740) | URLs do anúncio (muscache) | servidor | não hoje (externa) |
| W4 | `airbnb-host-api.ts` l.1203-1204 | API do anfitrião (CDN Airbnb) | servidor | não hoje |
| W5 | `channex-listing.server.ts` l.558, 676-677 | anúncio via canal | servidor | não hoje |
| W6 | `airbnb-cover.server.ts` l.59-60 | capa do anúncio | servidor | não hoje |
| W7 | `maps.functions.ts` l.796-828/1027 (imóvel criado a partir do Google) | rota própria de foto do Google (`/api/public/place-photo`) | servidor | não; MAS depende de `place_photo_known` (ver C4) |
Brecha comum: `isOwnStorage` (airbnb-photos.server.ts l.7) trata URL `/sign/` como "nossa" e a repassa sem normalizar.

## 2. Leitores e audiências
| Audiência | Leitores | Assina hoje? | Cliente da assinatura | TTL |
|---|---|---|---|---|
| Equipe (dono/membro) | properties.functions l.253, 287, 718 | sim | SESSÃO (F2-03: membro não-dono recebe nulo para foto do bucket) | 60 s (D-F2-A pede 15 min) |
| Equipe, sem reassinar | stakeholders, handoff, dashboard (l.2533), manual-cleaning, reservation-journey, reservation-records (l.1668, 1896), onboarding .functions/.server, playbook, property-credentials, airbnb-account, channex-full-connect, CleaningPendencies (tela, client do navegador), OwnerProperties*, PropertyInfo/InstructionsDialog, ConversationView | NÃO | — | quebra com URL do bucket |
| Guia público (hóspede, anônimo) | guide.functions l.194-210 | sim | supabaseAdmin, prefixo do dono | 1 h (pendente de decisão) |
| Guia público, metadados | g.$slug.index (og:image, l.210-242), g.$slug.explorar (l.123-125) | NÃO | — | link de prévia de rede social quebra |
| Admin SaaS | admin-subs l.777 (assina), l.41/120 (não), admin.guias, admin.recomendacoes-sigma | parcial | supabaseAdmin | 1 h |
| Integrações/IA | mcp/tools/get-property (l.25), sigma-recommendations, publish-requirements (só presença) | NÃO | — | — |
| Banco | `place_photo_known` (SECURITY DEFINER, 20260928154755) procura o nome da foto dentro de hero/gallery/theme | n/a | — | — |

## 3. Matriz de autorização proposta (para o resolvedor H5.2)
| Quem pede | Pode receber link de foto do imóvel X se | Cliente que assina | TTL |
|---|---|---|---|
| Dono de X | sempre | supabaseAdmin depois da checagem | 15 min (D-F2-A) |
| Membro da conta que vê X (`user_can_access_property`) | vê X | supabaseAdmin depois da checagem | 15 min |
| Membro que não vê X / outra conta | nunca (devolve nulo) | — | — |
| Admin SaaS ativo na conta | como membro | supabaseAdmin | 15 min |
| Hóspede no guia público | guia publicado e arquivo na pasta do dono de X | supabaseAdmin com prefixo do dono | atual (1 h), sem mudança até decisão |
| Prévia de rede social (og:image) | guia publicado | precisa de link estável: decisão aberta (ver Q2) | — |
| IA / MCP | mesma regra do usuário que chama | — | — |

## 4. Contratos propostos
- C1 (armazenamento canônico): para o bucket `property-images`, grava-se só o CAMINHO `<dono>/<pasta>/<arquivo>` ou a URL canônica sem token; nunca `/object/sign/` nem `?token=`. URLs externas (CDN Airbnb, rota de foto do Google) seguem como hoje.
- C2 (escrita): W1 normaliza URL do próprio bucket para caminho e recusa `/object/sign/` de outro bucket ou com caminho fora da pasta do dono; W2 devolve caminho; `isOwnStorage` deixa de aceitar `/sign/` como canônico.
- C3 (leitura): todo leitor que entrega imagem a uma tela passa pelo resolvedor único (H5.2); o resolvedor só assina depois de autorizar o imóvel; nunca assina caminho recebido do cliente.
- C4 (compatibilidade): `place_photo_known` e a rota `/api/public/place-photo` não podem quebrar; C1 não toca URL de foto do Google.
- C5 (falha fechada): erro de autorização ou de assinatura devolve nulo (tela mostra placeholder), nunca a URL crua do bucket.

## 5. Questões abertas
- Q1: forma canônica gravada: caminho puro ou URL pública sem token? (caminho puro exige que TODOS os leitores passem pelo resolvedor antes do deploy).
- Q2: og:image do guia público precisa de link estável (rede social busca depois); opções: rota própria que reassina na hora, ou manter capa externa.
- Q3: `theme_images` e `brand_logo_url` entram no mesmo contrato?
- Q4: ordem de entrega: H5.2 (leitores) antes de H5.1 (escrita), para nunca haver caminho gravado sem leitor que o resolva.

## 6. Oráculo proposto
Teste estático "nenhuma escrita de imóvel com /object/sign/"; lista fechada de leitores (teste falha se surgir leitor novo sem resolvedor); teste do resolvedor por perfil (dono, membro que vê, membro que não vê, outra conta, admin, hóspede de guia publicado e não publicado); teste de C4 com `place_photo_known`.
