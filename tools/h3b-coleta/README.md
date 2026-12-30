# tools/h3b-coleta — coleta R9 e sombra R10 (E1 + E2 + E3)

Ferramenta operacional **somente leitura**, fora da aplicação. Não faz parte do `src/`, do build, das migrations, das
Edge Functions nem de nenhum agendamento. Nada aqui roda sozinho: só o operador, por comando explícito.

## O que tem aqui

| Pasta / arquivo | O que é |
| --- | --- |
| `h3b-coleta/bloco1.sql` … `bloco4.sql` | Os 4 blocos da coleta R9 (só leitura). Blocos 2 e 4: cópia exata da revisão 9 (mesmos SHA-256 do ORACULO-A da L2.12+L2.13). Blocos 1 e 3: **revisão 9.1**, derivada da revisão 9 só pelas substituições de `revisao91.py`. Não editar; qualquer mudança é uma etapa própria. |
| `h3b-coleta/revisao91.py` | Definição da revisão 9.1 (16/12/2026): tolerância a `public.reservation_events` ausente (bloco 1 Q3 por `to_regclass`; bloco 3 Q10/Q10b por `query_to_xml` com texto fixo). Onde a tabela existe, a saída é igual byte a byte à da revisão 9. |
| `h3b-r10-e1/` | E1 aprovada: `sombra-e1.base.sql`, o gerador `gera-sombra-e1.py` e o `sombra-e1.sql` gerado. |
| `h3b-r10-e2/` | E2 homologada: `lexico-e2.tsv`, o gerador `gera-sombra-e2.py` (com leitura estática CE14), `sombra-e2-impl.base.sql` e o `sombra-e2-impl.sql` gerado (contém a E1 byte a byte). |
| `h3b-r10-e3/` | E3 em sombra: insumos congelados (`CONGELAMENTO-E3.*`, `MUTANTES-E3.tsv`), errata de 7 literais da matriz (`ERRATA-LITERAIS-E3.tsv`), o gerador (`gera-sombra-e3.py` + `gerador/`), `sombra-e3.base.sql` (só a E3) e `sombra-e3.sql` gerado (contém a E1+E2 byte a byte). |
| `sombra.py` | Monta a consulta de sombra de um bloco, dentro de uma transação READ ONLY (`monta`: E1+E2; `monta-e3`: E1+E2+E3). |
| `testes/testa-integracao.py` | Testes T1–T5 (reprodução, não interferência, segurança, desempenho, reprodutibilidade). |
| `testes/testa-e3.py`, `testes/mutantes_e3.py` | Testes da E3 (R, M, A, O, E, F, D, X; ver o cabeçalho) e os 51 mutantes como substituições no gerador. |
| `SHA256SUMS` | Hashes de todos os arquivos acima. |

## Coleta R9 (como sempre)

Cada bloco é um único `SELECT` e roda sozinho, sem a sombra:

```sh
psql -X -q --csv -v ON_ERROR_STOP=1 -d <banco> -f tools/h3b-coleta/h3b-coleta/bloco1.sql
```

## Revisão 9.1 (16/12/2026)

A primeira coleta em produção (H3-b.COL) parou com `relation "public.reservation_events" does not exist`: a migration
dessa tabela existe no repositório mas não foi aplicada em produção. A revisão 9.1 muda só as consultas que exigiam a
tabela: no bloco 1 (Q3) a tabela é resolvida por `to_regclass` e, ausente, sai com privilégios nulos e
`"situacao": "tabela_ausente"`; no bloco 3 (Q10 e Q10b) a consulta da revisão 9, sem nenhuma mudança, roda por
`query_to_xml` com texto fixo só quando a tabela existe, e sai em base64 para não depender de escape XML; ausente, a
consulta devolve uma linha `{"situacao": "tabela_ausente"}`. `query_to_xml` é a única função VOLATILE dos blocos
(o teste T3 confere) e exige servidor compilado com libxml. Os testes T1 e T5 provam que reverter a 9.1 devolve
exatamente o texto aprovado e que, com a tabela presente, a saída é a mesma.

## Revisão 9.2 (30/12/2026)

Os quatro blocos não exibem conteúdo de comentário nos textos coletados (ACL inalterada): a remoção roda depois de toda a máscara e erra para o lado de remover. Definida em `h3b-coleta/revisao92.py`; revertê-la devolve a 9.1.
Teste: `testes/testa-comentarios.py` (PostgreSQL 16).

## Sombra R10 (opcional, só por invocação explícita)

A sombra **não altera a saída da R9**: é um comando separado, que relê os campos SQL que o bloco coleta e só anota o
que o motor R10 decidiria (E1: decisão por campo; E2: anotações). Nada é aplicado ao resultado da R9.

```sh
python3 -I -B tools/h3b-coleta/sombra.py monta 1 > /tmp/sombra-bloco1.sql
psql -X -q -A -t -v ON_ERROR_STOP=1 -d <banco> -f /tmp/sombra-bloco1.sql
```

Com `monta-e3` a mesma consulta inclui a E3: por campo, `decisao_e1`, `decisao_regras` (o que as regras R1–R9/U
decidiriam), `decisao_e3` (com o contrato da candidata) e os motivos. A projeção nunca sai em texto, só o SHA-256 dela.
Na ferramenta a candidata da R9 é sempre NULL, então `decisao_e3` é OMITIDO (`G8:candidata_ausente`) em todo campo:
a sombra não decide nada, só registra.

```sh
python3 -I -B tools/h3b-coleta/sombra.py monta-e3 1 > /tmp/sombra-e3-bloco1.sql
psql -X -q -A -t -v ON_ERROR_STOP=1 -d <banco> -f /tmp/sombra-e3-bloco1.sql
```

O arquivo montado abre `begin transaction ... read only`, define só `statement_timeout` (900 s), `lock_timeout` (5 s) e
`jit = off` com `SET LOCAL`, e termina em `rollback`. Qualquer erro, inclusive tempo esgotado, para o psql sem saída
parcial.

## Regenerar e conferir

```sh
cd tools/h3b-coleta/h3b-r10-e1 && python3 -I -B gera-sombra-e1.py ..
cd ../h3b-r10-e2 && python3 -I -B gera-sombra-e2.py sombra-e2-impl.base.sql sombra-e2-impl.sql
cd ../h3b-r10-e3 && python3 -I -B gera-sombra-e3.py sombra-e3.base.sql sombra-e3.sql
cd .. && sha256sum -c SHA256SUMS
```

Os três geradores têm de reproduzir os arquivos commitados byte a byte.

## Testes

Precisam de PostgreSQL 16.16 (socket `/var/run/postgresql`, porta 5432) e 17.6 (socket `/tmp`, porta 5437) com os
bancos de referência `tpol` e `t9`, e de um clone git com as branches de auditoria (os oráculos aprovados são lidos
por git em commits fixos, não ficam nesta pasta):

```sh
PSQL="runuser -u postgres -- psql" python3 -I -B tools/h3b-coleta/testes/testa-integracao.py \
  --repo <clone> --saida /tmp/integracao
PSQL="runuser -u postgres -- psql" python3 -I -B tools/h3b-coleta/testes/testa-e3.py \
  --repo <clone> --saida /tmp/e3   # opcional: --so R,M,X
```

## Ressalvas herdadas

A E2 foi encerrada com a ressalva R7 (sem execução independente; a validação foi autoral) e com as ressalvas das
etapas L2.10 (desempenho do PostgreSQL 17), ALIN, L2.11 e L2.12+L2.13. A sombra continua sendo só observação.
A E3 herda essas ressalvas; a execução dos testes dela também é autoral (não independente).
