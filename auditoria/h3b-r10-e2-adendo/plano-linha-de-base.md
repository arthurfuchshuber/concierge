| grupo | artefato | sha256 (16) | papel | dependências | reprodução | critério | executado nesta etapa |
|---|---|---|---|---|---|---|---|
| Suíte R9 | `h3b-coleta/teste-mascara.sql` | 03bd5c2128741cb6 | 747 casos (casos-teste*.tsv + casos-novos*.tsv), gerado por mktest9.py | t3 (UTF8), motor 43502ea5 | linha-de-base-r9.sh (psql -f, on e off) | CSV byte a byte = resultado-execucao-{on,off}.csv; aprovado=True 747/747 | SIM, evidência resultado-linha-de-base-r9.tsv |
| Suíte R9 | `h3b-coleta/mktest9.py` | 2b963955af1a584c | gerador da suíte | casos-teste*.tsv, bloco4.sql | python3 mktest9.py (só regenerar e comparar o SQL) | SQL gerado = teste-mascara.sql | não |
| Suíte R9 | `h3b-coleta/resultado-execucao-on.csv` | 36644a1843384321 | referência on | - | - | referência | não |
| Suíte R9 | `h3b-coleta/resultado-execucao-off.csv` | 36644a1843384321 | referência off | - | - | referência | não |
| Corpus 440 | `h3b-coleta/inspecao-repositorio.sql` | af2146ed91e2fc5b | 133 funções + 307 políticas do repositório (440 itens) | t3, corpus-repositorio.tsv, mkinspecao9.py | linha-de-base-r9.sh | CSV byte a byte = inspecao-repositorio-saida-{on,off}.csv (438/440 intactos) | SIM, evidência resultado-linha-de-base-r9.tsv |
| Corpus 440 | `h3b-coleta/corpus-repositorio.tsv` | 63914ccb9c4453a8 | entrada do corpus | - | - | hash | não |
| Corpus 440 | `h3b-coleta/mkinspecao9.py` | cebab185bf056d47 | gerador da inspeção | corpus-repositorio.tsv | python3 mkinspecao9.py | SQL gerado = inspecao-repositorio.sql | não |
| Fixture 55 | `h3b-coleta/fixture-local*.sql (4)` | 3d9bd6abbb2f0995 | fixture local t9 (fixture-local, -r7, -r8, -r9) | PostgreSQL 16 local, banco t9 descartável | já aplicada no t9 local; reaplicar só em banco novo | hash dos 4 arquivos | não |
| Fixture 55 | `h3b-coleta/segredos-semeados*.txt (4)` | 6c4b17510745a2cb | 55 segredos semeados (27+5+17+6) | - | - | nenhum segredo em nenhuma saída dos 4 blocos | SIM, evidência resultado-linha-de-base-r9.tsv |
| Fixture 55 | `h3b-coleta/bloco1..4.sql` | 7a62cc5b1745bd17 | os 4 blocos (motor idêntico 43502ea5) | t9 | linha-de-base-r9.sh | blocos 1 e 2 byte a byte; 3 e 4 só diferenças dependentes do relógio | SIM, evidência resultado-linha-de-base-r9.tsv |
| Fixture 55 | `h3b-coleta/verifica9.py` | 3cfcea8f63e9462e | verificação dos blocos (somente leitura, sqlparse) | saida-bloco*.csv, sqlparse 0.6.1 | python3 verifica9.py | verificacao-blocos.md igual | não |
| Ferramentas | `h3b-coleta/build9.py` | 22bdc05a95b70940 | monta os passos da r9 | engine.sql | python3 build9.py | motor gerado com SHA 43502ea5 | não |
| Ferramentas | `h3b-coleta/assemble9.py` | a5d951aadd8be0b7 | monta os 4 blocos | common_hdr.txt, engine.sql | python3 assemble9.py | bloco1..4.sql iguais aos versionados | não |
| Ferramentas | `h3b-coleta/engine.sql` | 43502ea50762efe7 | motor fonte | - | - | hash | não |
| R9A | `h3b-coleta-r9a/runall-r9a.sh` | fcd879dcea488add | reprodução completa da R9A (migrations do repositório) | ../src = 4e55162, tpol | runall-r9a.sh (NÃO executado: reaplica migrations) | tabelas resultado-*.md iguais | não |
| R9A | `h3b-coleta-r9a/mkarmazenadas.py` | 2764a373a9cf157a | 529 expressões (307 políticas, 381 instâncias + conjunto B) | politicas-armazenadas.tsv, final-pg_policies.csv, motores/bloco4-r9.sql (ba9ee85) | linha-de-base-r9.sh | armazenadas-r9-{on,off}.csv byte a byte | SIM, evidência resultado-linha-de-base-r9.tsv |
| R9A | `h3b-coleta-r9a/mkfuncoes.py` | 519c9de7267f8862 | 217 funções armazenadas (pg_get_functiondef) | final-funcoes.csv, motores/bloco4-r9.sql | linha-de-base-r9.sh | funcoes-r9-{on,off}.csv byte a byte | SIM, evidência resultado-linha-de-base-r9.tsv |
| R9A | `h3b-coleta-r9a/mktest-r9a.py` | f1bf81e65dbdcb54 | casos adversariais da R9A | casos-adversariais-r9a.tsv | python3 mktest-r9a.py r9 + psql | adversariais-r9-{on,off}.csv | não |
| E1 | `h3b-r10-e1/entradas-congeladas.sha256` | d865c788729daced | 23 entradas congeladas da E1 (blocos, oráculo v4...) | AUD de 2e59ed3 | sha256sum -c (dentro de AUD) | todas OK | não |
| ALIN | `h3b-r10-e2-adendo/mede-pares-alin.py` | 1d9ee95615730629 | pares texto × candidata com ALIN (298+7+106+1.949+blocos) | E2 9124ecb, modelo_alin.py, t3, tpol | python3 -I -B mede-pares-alin.py | resultado-pares-alin.tsv igual | não |
| ALIN | `h3b-r10-e2-adendo/ce13-parcela-alin.py` | d906a4eb19ad36e4 | tempo da parcela ALIN no bloco 2 (CE13) | tpol, jit off, 7 execuções | python3 -I -B ce13-parcela-alin.py | informativo (tempo); meta CE13 ≤ 2 | não |
| Histórico | `h3b-r10-desenho/ (v1)` | 40b74ac5a7e3b9e3 | R10 v1: só histórico | - | - | não é linha de base | não |
| Histórico | `h3b-r10-desenho-v2/` | 91bea9e9ae24c698 | R10 v2: só histórico | - | - | não é linha de base | não |
| Histórico | `h3b-r10-desenho-v3/` | 335ae4a2ad332bd2 | R10 v3: só histórico | - | - | não é linha de base | não |
| Oráculo | `h3b-r10-desenho-v4/oraculo-r10-v4.tsv` | a74585581f4a4915 | oráculo v4 (935 registros); NÃO muda | - | - | sha256 a7458558… | não |
| Oráculo | `h3b-r10-desenho-v5/oraculo_c2_v5.py` | 9beba5f257fab886 | contrato C2 v5 (avaliador); v5 = desenho aprovado na E0 | - | - | hash | não |
