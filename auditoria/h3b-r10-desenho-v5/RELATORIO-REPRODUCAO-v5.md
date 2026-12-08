# Relatório de reprodução da R10 v5

Gerado com `PSQL="runuser -u postgres -- psql" ./verifica-reproducao-v5.sh` em PostgreSQL 16.15 local e descartável (banco t3, `default_transaction_read_only=on`), sobre o commit 8fcd83c (conteúdo da v5 antes deste relatório e dos hashes). Resultado: **33 de 33 verificações OK**. Nenhuma execução no Lovable, no Supabase ou em produção.

```
## Hashes dos pacotes históricos
OK   h3b-coleta/SHA256SUMS
OK   h3b-coleta-r9a/SHA256SUMS
OK   h3b-r10-desenho/SHA256SUMS
OK   h3b-r10-desenho-v2/SHA256SUMS
OK   h3b-r10-desenho-v3/SHA256SUMS
OK   h3b-r10-desenho-v4/SHA256SUMS
## Só a pasta v5 difere de c34e9c4
OK   git diff c34e9c4..HEAD: nenhum arquivo fora de auditoria/h3b-r10-desenho-v5/
## Pacote v4 reproduzido (oráculo, sintéticos, 11 mutantes) sem alteração
OK   oráculo de 935 casos regenerado igual (expectativas inalteradas)
OK   v4 saidas-sinteticas-v4.tsv regenerado igual
OK   v4 verificacao-sintetica-v4.tsv regenerado igual
OK   v4 reavaliacao-r9-v4.tsv regenerado igual
OK   v4: 7.940 sintéticas, 0 divergências
OK   v4: 11 de 11 mutantes mortos
## v5: regeneração byte a byte
OK   regressao-sintetica-v5.tsv
OK   reavaliacao-r9-v5.tsv
OK   oraculo-fixture-v5.tsv
OK   saidas-negativas-v5.tsv
OK   verificacao-negativa-v5.tsv
OK   tipos-python-v5.tsv
OK   resumo-verificacao-v5.json
OK   avalia-oraculo-v5.sql
OK   avalia-v4-negativos.sql
OK   7.940 sintéticas: vereditos iguais ao v4 e à construção; r9 igual ao v4; 747 aprovadas ON e OFF; negativas 0 divergências; tipos sem exceção
## SQL (ON e OFF)
OK   avalia-oraculo-v5 (on) reexecutado igual ao publicado
OK   avalia-oraculo-v5 (off) reexecutado igual ao publicado
OK   avalia-oraculo-v5 ON = OFF
OK   avalia-v4-negativos (on) reexecutado igual ao publicado
OK   avalia-v4-negativos (off) reexecutado igual ao publicado
OK   avalia-v4-negativos ON = OFF
OK   SQL v5 = Python v5 nas 13.584 saídas; 0 negativas inválidas aprovadas
OK   bloco AVALIADOR de avalia-oraculo-v5.sql = avaliador-c2-v5.sql
## Mutação
OK   Python: 19 de 19 mutantes mortos (11 da v4 + 8 do contrato)
OK   SQL: 5 de 5 mutantes do contrato mortos
RESULTADO: tudo reproduzido
```

## Hashes dos pacotes históricos (conferidos pelos SHA256SUMS de cada pasta)

| Pasta | SHA-256 do SHA256SUMS |
|---|---|
| `h3b-coleta` | `c3b608295f8148b55fdb693a205124d15583faa1996575b3f9783c74832681b4` |
| `h3b-coleta-r9a` | `6e48fbe1e4c2e7f03af8d610c8093f049b36503677aa466036be64e02722fadf` |
| `h3b-r10-desenho` | `4990670544ab80684957b7e3f98b2dd5c3265f61f21eafa7df33b8e3b802d848` |
| `h3b-r10-desenho-v2` | `6e422c8faa15407bc97ae5a2649b0ec86d5809fb73cb2275561e812583442cc7` |
| `h3b-r10-desenho-v3` | `302e2eb3831497f22f0ccf05a08cac61ff887d4de8801ddfe5362736899aa7a5` |
| `h3b-r10-desenho-v4` | `47ee0ac47c4aa777448655720c2740173e55e80d97a666bd5061778a04835f2a` |

Os quatro blocos SQL estão em `h3b-coleta`. Motor r9 (`bloco4.sql`): `7a62cc5b1745bd17db75c0493e77e8c89ba1ef2692d03018f7e1e62aad1e8bee`.
