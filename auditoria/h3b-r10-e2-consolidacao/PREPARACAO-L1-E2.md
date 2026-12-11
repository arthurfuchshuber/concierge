# H3-b / R10 · E2 · Preparação formal de L1 e plano do TA-13 no PostgreSQL 17.6

Autor: Claude. Parecer do autor, não independente. Só preparação: nenhum código de implementação foi escrito.
- Nenhuma branch de implementação foi criada.
- R9, R9A, E1, E2, oráculos e congelados estão intactos.
- Os supersedes não foram aplicados.
- Sem PR, merge, migration, produção ou segredo. O TA-14 não foi executado.

**L1 NÃO está autorizado.** Depende de autorização expressa do titular.

Fatos levantados só por leitura (git e banco local), em 11/12/2026:

| Item | Valor verificado |
|---|---|
| Motor R9 | `auditoria/h3b-coleta/engine.sql`, sha256 `43502ea5…`, branch `auditoria/h3b-coleta` = `ba9ee85`. Igual, byte a byte, ao `auditoria/` de `2e59ed3` (desenho v5, base de toda a R10). Os blocos embutem o motor: bloco1 `b5a995f9…`, bloco2 `5eafd9d2…`, bloco3 `1eb23b14…`, bloco4 `7a62cc5b…`. São montados por `build9.py` / `assemble9.py` |
| R9A | Branch `auditoria/h3b-coleta-r9a` = `970c1ed`, igual à pasta de `2e59ed3`. Armazenadas/funções geradas por `mkarmazenadas.py` / `mkfuncoes.py` a partir do motor |
| E1 aprovada | `65cc421` (`auditoria/h3b-r10-e1/`, `sombra-e1.sql`) |
| E2 implementada e REPROVADA (ALIN) | `9124ecb` (`auditoria/h3b-r10-e2/`, `sombra-e2.base.sql` → `sb2_anot`) |
| Desenho E2 final | adendo `4c7a380`, revisão 3 `20d4e7b`, P6 `930402d`, consolidação `420e7c2` (L0) |
| `main` | `37cd511`. Não contém `auditoria/` (a R10 nunca foi para a main). Merge-base com a linha da R10: `c3eb67e` |
| Produção | PostgreSQL 17.6 (170006), UTF8, standard_conforming_strings on. Leitura única via conector Lovable |

## 1. Base de implementação proposta

**Proposta:** nova branch `h3b-r10-e2-impl` a partir de **`420e7c2`** (HEAD desta consolidação). Ela NÃO é criada agora.

Justificativa:
1. `420e7c2` é a única linha que contém, como ancestrais, tudo o que a E2 precisa:
   - a E1 aprovada `65cc421`;
   - o código da E2 `9124ecb`, que tem de ser corrigido e não reescrito do zero;
   - os modelos de referência (`pc1r3_ref.py`, `alin_ref3.py`), o oráculo do lexer, o comparador P6 e os congelados vigentes.

   Os ancestrais foram conferidos com `git merge-base --is-ancestor`.
2. O motor R9 não está nessa linha como arquivo versionado da branch: ele vive em `ba9ee85` e no `auditoria/` de `2e59ed3`, usado hoje como `AUD`.
   - A implementação deve IMPORTAR uma cópia de `engine.sql` e dos geradores.
   - Na importação, confere-se o sha256 `43502ea5…` contra `ba9ee85`.
   - A cópia fica numa pasta nova. O original continua sendo a referência inalterada.
3. A `main` (`37cd511`) foi rejeitada como base:
   - não tem nada da R10;
   - a E2 não toca código da aplicação (é SQL executado manualmente no editor do Supabase, só leitura);
   - partir da `main` exigiria trazer ~30 commits de auditoria sem ganho.
4. Alterações posteriores que podem afetar a compatibilidade:
   - Esquema de produção × fixtures t3/t9/tpol: os blocos consultam tabelas de `public` e `cron`. Mudanças de esquema entre as fixtures (07–08/12) e a produção só aparecem no TA-14, que fica fora da E2. Registrado como risco R-L1-6.
   - A `main` avançou de `c3eb67e` até `37cd511` sem tocar em `auditoria/`, o que foi conferido. Não há conflito.

**Isolamento:**
- Toda a implementação fica numa pasta nova `auditoria/h3b-r10-e2-impl/`, na branch própria.
- Os arquivos de `h3b-coleta`, `h3b-coleta-r9a`, `h3b-r10-e1`, `h3b-r10-e2` e das pastas de desenho não mudam. Um verificador confere com `git diff --quiet 420e7c2 -- <pastas>`.
- A branch não vai para a `main` na E2.
- A troca da R9 publicada pela R9-PC1 é decisão posterior, com nova linha de base E1/E4 (D-E4-5).

## 2. Escopo fechado de L1 (só E2)

| # | Componente | Arquivos (novos, na pasta da implementação) | Comportamento esperado | Critério de aceite | Testes |
|---|---|---|---|---|---|
| C1 | Lexer E1 dentro do motor | `engine-pc1.sql` (derivado de `engine.sql`) | As CTEs do lexer de `sombra-e1.sql` §[1] entram no motor, nas leituras on e off, para os campos SQL | Tokens iguais aos da E1 aprovada nos 1.949 textos de regressão e nos 298 casos | Byte a byte contra a E1 (CE8) |
| C2 | PC-1r | `engine-pc1.sql` (CTE `comentarios_pc1`) | Regras R1–R7, R4b, R4c, R4d, R4e e R6v, exatamente como `pc1r3_ref.py`. Marcadores `-- comentário omitido` e `/* comentário omitido */`. R4e PARAMETRIZADA pela versão do servidor (`server_version_num`): no 17, `\v` é espaço e não dispara recusa | Igualdade com `pc1r3_ref.py` em LX, CX3, AL3, F1, F2 e PA, e no fuzz | Diferencial motor × modelo × `core_yylex`, no 16.16 e no 17.6 |
| C3 | PC1-I2 | `engine-pc1.sql` | A cadeia roda sobre o texto sem comentários. Os marcadores são reinseridos por alinhamento, e falha de alinhamento omite o campo | 0 violação estrutural; omissões só fechadas | Fuzz 651k com VR-1/VR-2 no lexer real |
| C4 | Integração na R9 | `engine-pc1.sql`, `bloco{1..4}-pc1.sql` (gerados por cópia de `build9.py`/`assemble9.py`) | Ordem da REVISAO2-CONSOLIDADA §5. O roteador fica inalterado sobre o original. Ramo `OMITIDO_PC1` em `seguros`. `situacao`/`integridade`, e `comentarios_mascarados` (P-PC1-2 aprovado) | TA-3, TA-5, TA-9 e TA-10 executados no motor real, e não mais emulados. IN 12/12 | Casos IN; remedição oráculo/blocos; linha de base P6 com saída esperada nova |
| C5 | ALIN na `sb2_anot` | `sombra-e2-impl.base.sql` (derivado de `auditoria/h3b-r10-e2/sombra-e2.base.sql`) | A ALIN literal a literal, com falha fechada (decisões de 10/12: variante A, precedência, 6 marcadores, colapso parcial IND, `sem_alvo`), R-ALIN-11' a 14, R-ALIN-12'', 17, 18 e 19 dentro de `avalia`, igual a `alin_ref3.py` | Os 41 AL, AL-R1, rev2, AL3 e os 734 pares reais iguais ao modelo; 0 R9_COBRE falso | `valida-ref-alin3.py` contra o SQL; mutantes MR |
| C6 | Supersedes | `supersede-pc1.tsv` (sobreposição) | S-PC1-1..7 aplicados só na comparação com o oráculo, com o mesmo mecanismo do corretivo F1-17. `casos-teste.tsv` fica intacto | Só os 7 mudam e aprovam (TA-4); 0 segredo de deve_sumir | `revisa-supersedes` contra o motor real |
| C7 | R9A e preservação | `armazenadas-pc1.sql`, `funcoes-pc1.sql` (gerados) | R9A original preservada. A variante PC1 é gerada do motor novo; as diferenças contra a R9A ficam só em campos com comentário | Diferenças classificadas uma a uma; 0 diferença sem comentário | Comparação linha a linha 529+217 |

Fora do escopo, de forma expressa:
- E3 (cessão do G6, contrato G8, R-C1/G6c, camada [9]) e E4 (contrato final C-F*, os 38 passos), com qualquer CTE `sb3_*` ou `sb4_*`;
- melhorias e refatorações da R9 não exigidas pela PC-1r;
- troca dos blocos publicados;
- produção e TA-14.

## 3. Plano do TA-13 no PostgreSQL 17.6

O que se verificou neste ambiente, por leitura:
- não há daemon Docker (`/var/run/docker.sock` ausente);
- o Docker Hub e o `public.ecr.aws` respondem 429 (limite de acesso anônimo);
- `apt.postgresql.org` está bloqueado;
- a tag `REL_17_6` do espelho oficial `github.com/postgres/postgres` está acessível: commit `7885b94dd81b98bbab9ed878680d156df7bf857f`;
- o índice da imagem oficial `postgres:17.6` tem digest `sha256:00bc86618629af00d2937fdc5a5d63db3ff8450acf52f0636ec813c7f4902929` (lido por HEAD).

Alternativas, em ordem de preferência para reprodução independente:

| Ordem | Ambiente | Situação |
|---|---|---|
| A | Container oficial `postgres:17.6@sha256:00bc8661…` (digest fixado) | Ideal para terceiros. Inviável aqui (sem daemon, 429). Fica como receita para o reprodutor independente |
| B | Runner de CI isolado (GitHub Actions do próprio repositório, que já tem workflows) com service container fixado pelo digest de A e workflow só em branch de auditoria, sem segredos | Viável. Exige criar um workflow, que é arquivo novo no repositório. Fica pendente de decisão porque toca CI |
| C | Compilação do fonte da tag `REL_17_6` (`7885b94`) num diretório isolado deste ambiente (`/opt/pg17`, porta própria, `initdb` UTF8 C.UTF-8), sem tocar no 16.16 | Viável aqui. Procedência verificável pelo hash do commit da tag oficial. Recomendado para a primeira execução |

Protocolo (igual em A, B e C):
1. Registrar `select version()` e `server_version_num` (= 170006), além de encoding, collation e `standard_conforming_strings`.
2. Compilar `oraculo-lexer/pgscan` contra os headers do 17.6. Os códigos de token vêm do `gram.h` do 17.6 e não do 16.
3. Rodar o diferencial modelo × `core_yylex` do 17.6 nos mesmos corpora da revisão 3 (casos, oráculo, catálogos, fuzz, adversariais), on e off. A meta é 0 divergência.
4. `\v`: casos dedicados (fora de literal, dentro de literal, junto de comentário e de número), confirmando que no 17 é espaço e que a R4e versionada não recusa.
5. Revisar e validar a R4e no 17: rever cada item da R4e contra o `scan.l` do `REL_17_6` (lixo numérico, `""`, `U&` com scs off, escapes Unicode, UESCAPE). Cada item fica mantido, ajustado ou retirado, com caso congelado ANTES da execução.
6. Restaurar as fixtures t3, t9 e tpol (dumps do pacote) no 17.6 e rodar a linha de base com o comparador P6: suíte 747, corpus 440, R9A, blocos 1–4 com oráculo de relógio e fixture tr, e os testes negativos.
   - Diferenças 16 × 17 na R9 ATUAL entram num relatório próprio, antes de qualquer conclusão sobre a R9-PC1.
7. Gerar logs, resultados, SHA256SUMS e o script de reprodução, além do `README` de reprodução independente (receita A).

O TA-13 não se considera concluído só porque o servidor responde 17.6: os passos 2 a 6 têm de passar.

Sequência proposta:
- Os passos 1 a 6 sobre a R9 ATUAL e os modelos podem rodar ANTES de L1, como pré-validação de ambiente.
- A parte do TA-13 sobre a R9-PC1 só roda depois do código, em L2.

## 4. Matriz de riscos e dependências

| Id | Risco ou dependência | Efeito | Mitigação | Estado |
|---|---|---|---|---|
| R-L1-1 | O lexer do 17 difere do 16 em mais pontos que o `\v` | R4e ou modelo errados no destino | Diferencial completo no 17.6 (§3) antes de L2 | Especificado |
| R-L1-2 | Desempenho: o lexer da E1 dentro do motor encarece todos os campos SQL | TA-12 falha (razão > 1,15 / +2 s) | Lições da E2: materializar chaves, classificar distintos, fator de estimativa. Medir cedo, no bloco 2 | Especificado |
| R-L1-3 | H-PC1-A: o marcador de comentário dispara o PK2.8 no literal seguinte | Excesso de máscara | Hoje não ocorre (marcador sem colchetes, medido EXTRA 0/43). Regressão coberta pelo TA-7 no motor real | Emulado |
| R-L1-4 | ALIN: o código de `9124ecb` está reprovado | Falso R9_COBRE | C5 reescreve contra `alin_ref3.py`, com mutantes | Especificado |
| R-L1-5 | Supersedes aplicados por engano no congelado | Perda de rastreabilidade | Sobreposição em arquivo próprio; verificador com `git diff` sobre `casos-teste.tsv` | Especificado |
| R-L1-6 | Esquema de produção diferente das fixtures | Blocos falham ou mudam em produção | Fora da E2 (TA-14/L3). Registrar como dependência de L3 | Dependência |
| R-L1-7 | Validade V1 da linha de base (06/01/2027) | O t9 falha fechado | O tr cobre. Renovar a fixture se L2 passar dessa data | Declarado |
| R-L1-8 | Ambiente 17.6 indisponível ou diferente (rate limit, CI) | TA-13 atrasa | Alternativa C viável aqui; A e B para o reprodutor independente | Avaliado |

**Impedem iniciar L1:**
- falta de autorização expressa do titular;
- a pré-validação do §3 (passos 1 a 6 sobre a R9 atual) achar divergência do lexer no 17.6 sem regra correspondente. Nesse caso volta ao desenho.

**Impedem aceitar L2:**
- qualquer TA de 1 a 13 falhar;
- C1 a C7 sem os critérios da tabela;
- segredo semeado em saída;
- reprodução independente ausente;
- arquivo fora da pasta da implementação alterado;
- presença de CTE `sb3_*`/`sb4_*` ou de passo da E3/E4.

**Rollback:**
- a implementação vive só na branch e na pasta novas, nada é publicado, e a R9 em uso continua sendo `ba9ee85`;
- desfazer = abandonar a branch;
- nenhuma migration, nenhuma mudança em produção.

**Contra a entrada acidental de E3/E4:**
- verificador de escopo na implementação: lista fechada de arquivos permitidos, proibição de nomes `sb3_`/`sb4_`/`camada [9]`, e `git diff` vazio nas pastas de desenho da E3/E4;
- as branches `auditoria/h3b-r10-e3-desenho` e `e4` não são mescladas.

## 5. Estado: comprovado × especificado × a executar

- **Comprovado agora, por leitura:** os SHAs da base, a igualdade do R9 entre `ba9ee85` e `2e59ed3`, a ancestralidade dos commits, a versão de produção, e a tag e o digest do 17.6.
- **Especificado:** C1 a C7, o protocolo do TA-13 e os critérios de L1/L2.
- **A executar:** tudo do §3 e o código (depois de L1).

## 6. Confirmação de restrições

Nesta tarefa:
- nenhum código de implementação;
- nenhuma branch de implementação;
- nenhum arquivo congelado, oráculo, R9, R9A, E1 ou E2 alterado (`verifica-consolidacao.sh` confere);
- supersedes não aplicados;
- sem PR, merge, migration, produção, secrets ou TA-14;
- L1 não declarado autorizado.

O único acesso à produção foi a leitura de `version()` já registrada no §4.3 da consolidação.
