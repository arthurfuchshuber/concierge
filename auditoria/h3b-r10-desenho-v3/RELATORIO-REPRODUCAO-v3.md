# R10 v3 · Relatório de reprodução

Saída de `verifica-reproducao-v3.sh`, executado em 08/12/2026 em PostgreSQL 16.15 local descartável (banco `t3` com os stubs da R9A, `default_transaction_read_only=on`). Nenhuma execução no Lovable ou em produção.

```
## Hashes dos pacotes preservados
OK   h3b-coleta/SHA256SUMS
OK   h3b-coleta-r9a/SHA256SUMS
OK   h3b-r10-desenho/SHA256SUMS
OK   h3b-r10-desenho-v2/SHA256SUMS
## Regeneração dos arquivos a partir dos scripts
OK   v1 casos-r10-novos.tsv
OK   v1 reclassificacao-r9a.tsv
OK   v2 casos-r10-v2-novos.tsv
OK   v3 casos-r10-v3-novos.tsv
OK   v1 linha-de-base-r9-casos-r10.sql regenerado igual
OK   v1 linha-de-base-r9-casos-r10 (on) reexecutado igual ao publicado
OK   v1 linha-de-base-r9-casos-r10 (off) reexecutado igual ao publicado
OK   v1 linha-de-base-r9-casos-r10 ON = OFF
OK   v2 linha-de-base-r9-casos-r10-v2.sql regenerado igual
OK   v2 linha-de-base-r9-casos-r10-v2 (on) reexecutado igual ao publicado
OK   v2 linha-de-base-r9-casos-r10-v2 (off) reexecutado igual ao publicado
OK   v2 linha-de-base-r9-casos-r10-v2 ON = OFF
OK   v3 linha-de-base-r9-casos-r10-v3.sql regenerado igual
OK   v3 linha-de-base-r9-casos-r10-v3 (on) reexecutado igual ao publicado
OK   v3 linha-de-base-r9-casos-r10-v3 (off) reexecutado igual ao publicado
OK   v3 linha-de-base-r9-casos-r10-v3 ON = OFF
## Motor r9 idêntico
7a62cc5b1745bd17db75c0493e77e8c89ba1ef2692d03018f7e1e62aad1e8bee
OK   bloco4-r9.sql igual nas 3 versões e ao bloco4.sql de ba9ee85
OK   cópia = auditoria/h3b-coleta/bloco4.sql
## Tabelas e matriz
OK   tabela-linha-de-base-v1-corrigida.md regenerado igual
OK   tabela-linha-de-base-v2-corrigida.md regenerado igual
OK   tabela-linha-de-base-v3.md regenerado igual
OK   matriz-consolidada-r10-v3.tsv regenerado igual
RESULTADO: tudo reproduzido
```

Contagens geradas por `mktabelas-v3.py ..`:

```
casos 188
por conjunto Counter({'R10v1': 64, 'R10v2': 58, 'R9A': 49, 'R10v3': 17})
classe Counter({'COMPROVADO': 76, 'LEGITIMO': 68, 'INDETERMINAVEL': 25, 'AMBIGUO': 15, 'OMISSAO': 3, 'INVALIDO': 1})
esperado Counter({'MASCARADO|OMITIDO': 78, 'INALTERADO': 69, 'OMITIDO': 26, 'MASCARADO': 15})
INALTERADO vigente (C4) 69
INDETERMINAVEL (C17) 25 todos OMITIDO: True
com segredo e esperado != INALTERADO 115
C16 (v2/v3 grupos H,S,T,I,R,E,A com segredo) 45
('R10v1', 'AMBIGUO') 6
('R10v1', 'COMPROVADO') 30
('R10v1', 'INDETERMINAVEL') 2
('R10v1', 'LEGITIMO') 23
('R10v1', 'OMISSAO') 3
('R10v2', 'AMBIGUO') 4
('R10v2', 'COMPROVADO') 20
('R10v2', 'INDETERMINAVEL') 12
('R10v2', 'LEGITIMO') 22
('R10v3', 'AMBIGUO') 1
('R10v3', 'COMPROVADO') 4
('R10v3', 'INDETERMINAVEL') 8
('R10v3', 'LEGITIMO') 4
('R9A', 'AMBIGUO') 4
('R9A', 'COMPROVADO') 22
('R9A', 'INDETERMINAVEL') 3
('R9A', 'INVALIDO') 1
('R9A', 'LEGITIMO') 19
```
