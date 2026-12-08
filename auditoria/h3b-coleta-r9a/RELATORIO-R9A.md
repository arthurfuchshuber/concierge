# H3-b · R9A: auditoria complementar da revisão 9

**Parecer técnico: NÃO APROVAR a revisão 9 como está.** Recomendo uma revisão 10 separada (seção 9).

Esta auditoria não alterou o motor, os blocos nem as expectativas. Ela não rodou nada no Lovable nem em produção, não
acessou dados reais e não criou migrations.

## 1. Base

- **Revisão 9:** commit `ba9ee85e883ded08ed4087e64126528a89fc7758` (pasta `auditoria/h3b-coleta/`, intacta).
- **Esta auditoria:** branch `auditoria/h3b-coleta-r9a`, criada a partir desse commit, pasta
  `auditoria/h3b-coleta-r9a/`.
- **Casos adversariais congelados antes da execução:** commit `a83434a`.
- **Motores usados, lidos direto dos commits** (a extração por `git show` está em `runall-r9a.sh`):

| Arquivo | Commit | SHA-256 |
|---|---|---|
| `bloco1.sql` (r9) | ba9ee85 | `b5a995f9…` |
| `bloco2.sql` (r9) | ba9ee85 | `5eafd9d2…` |
| `bloco3.sql` (r9) | ba9ee85 | `1eb23b14…` |
| `bloco4.sql` (r9) | ba9ee85 | `7a62cc5b…` (motor `43502ea5…`) |
| `bloco4.sql` (r8) | cfaa756 | `16d764c3…` (motor `d75bb109…`) |

## 2. Ambiente

- PostgreSQL 16.15 (Ubuntu 16.15-0ubuntu0.24.04.1), local e descartável, UTF-8.
- **Banco `tpol`:** migrations do repositório no commit do corpus (`4e55162`), aplicadas sobre um banco vazio. Não há
  nenhum dado real.
- **Banco `t3`:** stub vazio, usado para rodar o motor sobre listas VALUES.
- **Sessões de inspeção e dos blocos:** `default_transaction_read_only = on`, com `standard_conforming_strings` em ON
  e em OFF.

**Stub do Supabase** (`stub-supabase.sql`):
- papéis `anon`, `authenticated` e `service_role`;
- esquemas `auth`, `storage`, `cron`, `net`, `vault` e `realtime`, com as funções e tabelas mínimas;
- publicação `supabase_realtime`;
- as 4 tabelas vazias da infraestrutura de e-mail do Lovable (`email_send_log`, `email_send_state`,
  `email_unsubscribe_tokens` e `suppressed_emails`), que não estão em nenhuma migration.

**Pré-processamento** (`preproc.py`, idêntico para todas as migrations):
- `CREATE EXTENSION` de `pg_cron`, `pg_net` e `vector` viram comentário, porque essas extensões não existem
  localmente;
- `vector(n)` vira o domínio `public.vector`;
- índices `hnsw` são removidos.

Nenhuma dessas trocas toca expressão de política.

## 3. Migrations aplicadas

- **412 arquivos**, em ordem de horário (`ordem.txt`): 382 de `supabase/migrations` e 30 de `drizzle/migrations`.
  As de drizzle são o diário do Lovable, que cria tabelas ausentes de `supabase/migrations` (ex.:
  `channex_twin_links`), e foram intercaladas pelo `_journal.json`.
- O registro por arquivo está em `aplicacao.txt` e as mensagens de erro em `aplicacao-erros.txt`.
- **24 erros em 7 arquivos, nenhum em criação de política:**
  - funções da fila de e-mail (pgmq) que não existem no repositório;
  - `channex_calendar_import` e `channex_writeback_log`, ausentes das duas pastas;
  - uma constraint em `guest_ai_learning_entries`;
  - violações de chave estrangeira em INSERTs de reparo, porque o banco está vazio.

## 4. P0: forma armazenada das políticas

Depois de cada migration, tirei um retrato de `pg_policies` (`snap/`). `mapeia.py` liga cada política do corpus à
forma armazenada logo depois da migration que a criou: mesmo arquivo, esquema, tabela e nome. As políticas geradas em
laço (`%I`) foram expandidas em todas as tabelas criadas pela migration.

| Medida | Valor |
|---|---|
| Políticas do corpus (307) reproduzidas | **307 de 307** (381 instâncias com os laços `%I` expandidos, em 167 tabelas e 109 migrations) |
| Políticas na versão final do banco | 285 (6 expressões fora do corpus entraram como conjunto B, ex.: as de drizzle) |
| Expressões examinadas (`qual` e `with_check` não nulas) | **529** (523 do corpus e 6 do conjunto B) |
| Mascaradas pelo motor r9 | **0** |
| Omitidas inteiras | **0** |
| Desviadas ao modo texto | 0 |
| Falsos positivos | **0** |
| Diferenças r8 × r9 | **0** (saídas idênticas byte a byte) |
| ON × OFF | idênticos, em r8 e em r9 |

`politicas-armazenadas.tsv` traz migration, tabela, política, comando, papéis e as duas expressões armazenadas. A
saída do motor está em `armazenadas-r{8,9}-{on,off}.csv`.

**Nenhuma expressão armazenada contém literal com nome sensível.** A varredura dos literais com auth, token, secret,
key, pass, pwd, signature, cookie, session, credential ou jwt encontrou zero ocorrências em políticas. Por isso a
regra de grupos AND/OR da r9 não dispara no conjunto reproduzido, e nenhuma política real do repositório tem a forma
`(k = 'nome') AND (v = 'valor')`.

### 4.1 Complementos fora do pedido

**Funções armazenadas.** As 217 funções do esquema `public` foram lidas por `pg_get_functiondef` e passadas no motor:

- **Resultado:** 214 INALTERADAS e 3 MASCARADAS, iguais na r8 e na r9.
- **Falsos positivos conhecidos da r8:**
  - `fiscal_authorization_issue`;
  - `replace_permission_assignment`.
- **Falso positivo que não aparecia no corpus:**
  - `current_verified_email`: `SET search_path TO 'public', 'auth', '[omitido]'`;
  - o cabeçalho `SET` só existe na forma armazenada;
  - a função não está na lista da Q6.

**Os quatro blocos da r9, completos, rodaram sobre o banco reproduzido:**
- todos terminaram com rc = 0 e stderr vazio;
- ON e OFF deram resultados idênticos;
- Q1 (18 políticas), Q5, Q8 e Q9 saem com 0 textos alterados;
- Q6 traz 19 funções, todas com `definicao_integral = true`.

Os arquivos estão em `bloco{1..4}-tpol-{on,off}.csv`.

## 5. P0: limitações declaradas das regras AND/OR

Foram 30 casos adversariais (L), congelados em `a83434a` antes de qualquer execução. O critério era o segredo ausente
(MASCARADO ou OMITIDO), sem afrouxar nada. A tabela completa está em `resultado-adversariais.md`.

| Limitação | Casos | r9: vaza | r9: protege | r8: vaza |
|---|---|---|---|---|
| L1. Mais de 3 níveis de parênteses | 6 | **4** (L1a, L1c, L1d, L1e) | 2 (L1b, L1f) | 6 |
| L2. Literal em ANY/ARRAY ou IN antes do nome | 5 (1 controle) | **4** (L2a–L2d) | 1 (L2e, controle simétrico) | 5 |
| L3. Par invertido fora de IN | 6 | **6** (linha, VALUES, ROW, array, função, jsonb) | 0 | 6 |
| L4. Nome terminado em key/pass/auth/session/cookie sem separador | 13 (1 controle) | **12** (IN e forma gravada; também em maiúsculas) | 1 (L4m, controle fora de IN) | 12 |

**Nenhum dos 26 vazamentos foi convertido em omissão.** Em todos, o campo ficou no modo SQL, sem motivo de fallback,
e com `definicao_integral = true` quando aplicável. O motor não reconhece essas estruturas como inseguras, então falha
aberto: o segredo fica visível e o campo é marcado como íntegro.

**Presença no corpus reproduzido:**
- Em políticas, nenhuma das quatro construções aparece, porque não há literal com nome sensível.
- Nas 217 funções, os literais com palavra sensível são:
  - nomes de cabeçalho cujo valor vem do vault (`'x-cron-secret', v_secret` e `where name = 'cron_secret'`);
  - códigos de status e de erro (`authorization_*`, `credentials_release_*`);
  - chaves JSON lidas com `->>`.
- Nenhum deles forma par com um literal secreto.
- A única construção parecida com L3 é `'Content-Type', 'application/json', 'x-cron-secret', v_secret`: o literal
  anterior ao nome sensível é `'application/json'` e o valor é uma variável.

**Conclusão:** hoje não há exposição no código versionado. Mas os blocos não leem só código versionado. A Q6 e a Q1
leem o que estiver em produção, inclusive objetos fora do repositório (drift já confirmado: DRIFT-01 a 03). Uma
função ou política criada direto no painel com uma das 4 construções vazaria.

## 6. P1: falsos positivos

| Caso | Situação na r9 | Na r8 |
|---|---|---|
| F01–F05: `authenticated`, `awaiting_authorization`, `authorization_issue` (ANY, AND, IN) | ok | ok |
| F12: lista de status; F17: `keyboard`; F18: `passport`; F20: `lease_token = coluna` | ok | ok |
| F06/F07: `cookieConsent`; F08/F09: `sessionTimeout`; F10/F11: `OAuthProvider` | **falso positivo** (declarado na r9) | ok |
| F13: `ANY (ARRAY['credentials_released_pending', 'credentials_released_done'])` | **falso positivo** | **falso positivo** |
| F14: `(status = 'credentials_released_pending') AND (kind = 'checkin')` | **falso positivo novo da r9** | ok |
| F15: `(kind = 'token_hint') AND (status = 'open')` | **falso positivo novo da r9** | ok |
| F19: `(p.k = 'price_keys') AND (p.v = 'base')` | **falso positivo novo da r9** | ok |

**Resumo:** 10 falsos positivos em 19 casos. 6 foram declarados na r9. F14, F15 e F19 ficaram de fora do relatório da
r9: a regra de grupos trata como sensível qualquer componente inteiro, inclusive em nomes de status. F13 já existia
na r8.

Nenhum deles ocorre no corpus reproduzido. Não alterei a regra, como pedido. Reduzir esses falsos positivos sem
reabrir os vazamentos corrigidos na r9 é trabalho da revisão 10.

## 7. Comparação r8 × r9

| Medida | r8 | r9 |
|---|---|---|
| Políticas armazenadas (529 expressões) | 0 alteradas | 0 alteradas, saídas idênticas |
| Funções armazenadas (217) | 3 falsos positivos | os mesmos 3 |
| Adversariais L: segredos vazados | 29 de 30 | 26 de 30 |
| Adversariais F: falsos positivos | 1 de 19 | 10 de 19 |

A r9 fecha L1b, L1f e L2e, que a r8 vazava, e não abre nenhum vazamento novo nesses casos.

## 8. Limitações que permanecem

1. **As quatro limitações declaradas vazam em 26 casos fictícios e falham abertas.** Não há omissão nem sinal de
   integridade falsa evitado.
2. Os falsos positivos F06–F11, F13, F14, F15 e F19.
3. **Fidelidade do banco reproduzido:**
   - 4 tabelas de e-mail ficaram vazias, criadas só pelo stub;
   - 2 tabelas e as funções pgmq ficaram ausentes;
   - extensões indisponíveis.

   As 307 políticas do corpus foram criadas mesmo assim. O que existe só em produção (drift) não pôde ser
   reproduzido.
4. **Escopo dos casos L:** os 30 casos L são um conjunto adversarial do auditor (eu), sem revisão independente nesta
   rodada.

## 9. Parecer e recomendação

**Parecer: NÃO APROVAR.** No conjunto real reproduzido, a r9 está limpa: 307 de 307 políticas, 529 expressões, 0
falsos positivos, 0 diferenças contra a r8 e blocos íntegros. Mas o critério desta tarefa é explícito: um vazamento
não é aceitável só por estar fora do escopo inicial. Há 26 vazamentos reproduzidos nas limitações declaradas, e
nenhum vira omissão.

**Recomendação para uma revisão 10 separada**, sem implementação nesta tarefa:

1. **Falhar fechado.** Quando um campo SQL tiver um literal que é nome sensível inteiro, o motor deve:
   - mascarar todos os literais do mesmo comando; ou
   - omitir o campo com motivo, em vez de tentar achar o par certo.

   No corpus reproduzido isso custaria 0 falsos positivos em políticas, porque não há literal sensível. Nas funções
   teria algum custo, a medir. Fecharia L1–L3.
2. **Para L4**, decidir entre:
   - aceitar os sufixos curtos com mais falsos positivos (`monkey`, `bypass`, `oauth`); ou
   - manter a limitação documentada e cobrir pelo item 1.
3. **Medir os falsos positivos** F14, F15 e F19 com a regra nova, antes e depois.
4. **Congelar casos antes**, como nas revisões anteriores, incluindo os 30 L deste pacote.

## 10. Evidências e reprodução

**Reprodução:** `runall-r9a.sh`, depois de `git worktree add ../src 4e55162` e da extração dos motores, regenera
todos os CSVs e tabelas desta pasta. Os SHA-256 de todos os arquivos estão em `SHA256SUMS`.

**Arquivos da pasta:**

| Grupo | Arquivos |
|---|---|
| Ambiente | `stub-supabase.sql`, `preproc.py`, `ordem.py`, `ordem.txt`, `aplica-migrations.sh`, `aplicacao.txt`, `aplicacao-erros.txt` |
| Políticas | `mapeia.py`, `politicas-armazenadas.tsv`, `final-pg_policies.csv`, `mkarmazenadas.py`, `armazenadas-r{8,9}-{on,off}.{csv,err}` |
| Funções | `final-funcoes.csv`, `mkfuncoes.py`, `funcoes-r{8,9}-{on,off}.{csv,err}` |
| Adversariais | `gen_adversariais.py`, `casos-adversariais-r9a.tsv`, `CONGELAMENTO-R9A.md`, `mktest-r9a.py`, `adversariais-r{8,9}-{on,off}.{csv,err}`, `resultado-adversariais.md` |
| Blocos | `bloco{1..4}-tpol-{on,off}.{csv,err}` |
| Tabelas | `mktabelas.py`, `resultado-armazenadas.md` |
