# Relatório de reprodução da R10 v4

Gerado com `PSQL="runuser -u postgres -- psql" ./verifica-reproducao-v4.sh` em PostgreSQL 16.15 local e descartável (banco t3, `default_transaction_read_only=on`), sobre o commit 2b4c310 (conteúdo da v4 antes deste relatório e dos hashes). Resultado: **22 de 22 verificações OK**. Nenhuma execução em Lovable, Supabase ou produção.

```
## Hashes dos pacotes preservados
OK   h3b-coleta/SHA256SUMS
OK   h3b-coleta-r9a/SHA256SUMS
OK   h3b-r10-desenho/SHA256SUMS
OK   h3b-r10-desenho-v2/SHA256SUMS
OK   h3b-r10-desenho-v3/SHA256SUMS
## Só esta pasta difere da base b64d42d
OK   git diff b64d42d..HEAD: nenhum arquivo fora de auditoria/h3b-r10-desenho-v4/
## Regeneração byte a byte
OK   oraculo-r10-v4.tsv
OK   verificacao-dados-v4.tsv
OK   saidas-sinteticas-v4.tsv
OK   verificacao-sintetica-v4.tsv
OK   reavaliacao-r9-v4.tsv
OK   resumo-verificacao-v4.json
OK   avalia-oraculo-v4.sql
OK   7.940 saídas sintéticas: 0 divergências entre construção e avaliador v4
OK   contagens-v4.md
## Cobertura e consistência
cobertura 935 = 747 + 188: True 935
188 iguais à matriz da v3 (expectativa, classe, segredos, esperado congelado): True []
747 com a mesma expectativa e entrada avaliadas pela r9: True []
OK   935 = 747 + 188; 188 iguais à matriz v3; 747 iguais à r9
## Mutação do avaliador
mortos 11 de 11
OK   11 de 11 mutantes mortos
## Avaliador SQL (ON e OFF) = Python
OK   avalia-oraculo-v4 (on) reexecutado igual ao publicado
OK   avalia-oraculo-v4 (off) reexecutado igual ao publicado
OK   ON = OFF
OK   SQL = Python nas 7.940 saídas
## Avaliador idêntico dentro do SQL gerado
OK   bloco AVALIADOR de avalia-oraculo-v4.sql = avaliador-c2-v4.sql
RESULTADO: tudo reproduzido
```

## Hashes dos pacotes preservados (conferidos pelos SHA256SUMS de cada pasta)

| Pasta | SHA-256 do SHA256SUMS |
|---|---|
| `h3b-coleta` | `c3b608295f8148b55fdb693a205124d15583faa1996575b3f9783c74832681b4` |
| `h3b-coleta-r9a` | `6e48fbe1e4c2e7f03af8d610c8093f049b36503677aa466036be64e02722fadf` |
| `h3b-r10-desenho` | `4990670544ab80684957b7e3f98b2dd5c3265f61f21eafa7df33b8e3b802d848` |
| `h3b-r10-desenho-v2` | `6e422c8faa15407bc97ae5a2649b0ec86d5809fb73cb2275561e812583442cc7` |
| `h3b-r10-desenho-v3` | `302e2eb3831497f22f0ccf05a08cac61ff887d4de8801ddfe5362736899aa7a5` |

Motor r9 (`h3b-coleta/bloco4.sql`): `7a62cc5b1745bd17db75c0493e77e8c89ba1ef2692d03018f7e1e62aad1e8bee`. Os quatro blocos estão na pasta `h3b-coleta`, coberta pelo SHA256SUMS dela.
