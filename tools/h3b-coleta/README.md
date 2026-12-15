# tools/h3b-coleta — coleta R9 e sombra R10 (E1 + E2)

Ferramenta operacional **somente leitura**, fora da aplicação. Não faz parte do `src/`, do build, das migrations, das
Edge Functions nem de nenhum agendamento. Nada aqui roda sozinho: só o operador, por comando explícito.

## O que tem aqui

| Pasta / arquivo | O que é |
| --- | --- |
| `h3b-coleta/bloco1.sql` … `bloco4.sql` | Os 4 blocos da coleta R9 (só leitura), **imutáveis**: cópia exata da referência vigente, com os mesmos SHA-256 do ORACULO-A da etapa L2.12+L2.13. Não editar; qualquer mudança é uma etapa própria. |
| `h3b-r10-e1/` | E1 aprovada: `sombra-e1.base.sql`, o gerador `gera-sombra-e1.py` e o `sombra-e1.sql` gerado. |
| `h3b-r10-e2/` | E2 homologada: `lexico-e2.tsv`, o gerador `gera-sombra-e2.py` (com leitura estática CE14), `sombra-e2-impl.base.sql` e o `sombra-e2-impl.sql` gerado (contém a E1 byte a byte). |
| `sombra.py` | Monta a consulta de sombra de um bloco, dentro de uma transação READ ONLY. |
| `testes/testa-integracao.py` | Testes T1–T5 (reprodução, não interferência, segurança, desempenho, reprodutibilidade). |
| `SHA256SUMS` | Hashes de todos os arquivos acima. |

## Coleta R9 (como sempre)

Cada bloco é um único `SELECT` e roda sozinho, sem a sombra:

```sh
psql -X -q --csv -v ON_ERROR_STOP=1 -d <banco> -f tools/h3b-coleta/h3b-coleta/bloco1.sql
```

## Sombra R10 (opcional, só por invocação explícita)

A sombra **não altera a saída da R9**: é um comando separado, que relê os campos SQL que o bloco coleta e só anota o
que o motor R10 decidiria (E1: decisão por campo; E2: anotações). Nada é aplicado ao resultado da R9.

```sh
python3 -I -B tools/h3b-coleta/sombra.py monta 1 > /tmp/sombra-bloco1.sql
psql -X -q -A -t -v ON_ERROR_STOP=1 -d <banco> -f /tmp/sombra-bloco1.sql
```

O arquivo montado abre `begin transaction ... read only`, define só `statement_timeout` (900 s), `lock_timeout` (5 s) e
`jit = off` com `SET LOCAL`, e termina em `rollback`. Qualquer erro, inclusive tempo esgotado, para o psql sem saída
parcial.

## Regenerar e conferir

```sh
cd tools/h3b-coleta/h3b-r10-e1 && python3 -I -B gera-sombra-e1.py ..
cd ../h3b-r10-e2 && python3 -I -B gera-sombra-e2.py sombra-e2-impl.base.sql sombra-e2-impl.sql
cd .. && sha256sum -c SHA256SUMS
```

Os dois geradores têm de reproduzir os arquivos commitados byte a byte.

## Testes

Precisam de PostgreSQL 16.16 (socket `/var/run/postgresql`, porta 5432) e 17.6 (socket `/tmp`, porta 5437) com os
bancos de referência `tpol` e `t9`, e de um clone git com as branches de auditoria (os oráculos aprovados são lidos
por git em commits fixos, não ficam nesta pasta):

```sh
PSQL="runuser -u postgres -- psql" python3 -I -B tools/h3b-coleta/testes/testa-integracao.py \
  --repo <clone> --saida /tmp/integracao
```

## Ressalvas herdadas

A E2 foi encerrada com a ressalva R7 (sem execução independente; a validação foi autoral) e com as ressalvas das
etapas L2.10 (desempenho do PostgreSQL 17), ALIN, L2.11 e L2.12+L2.13. A sombra continua sendo só observação.
