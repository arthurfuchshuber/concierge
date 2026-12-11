# R9A · auditoria complementar da revisão 9: casos congelados ANTES de executar o motor

Base: commit da revisão 9 `ba9ee85e883ded08ed4087e64126528a89fc7758`. A pasta `auditoria/h3b-coleta/` da r9 fica
intacta; nada no motor ou nos blocos muda nesta auditoria.

`casos-adversariais-r9a.tsv` (`gen_adversariais.py`), 49 casos com valores fictícios:

| Grupo | O que testa | Esperado |
|---|---|---|
| L1a–L1f | Limitação 1: mais de 3 níveis de parênteses no grupo AND/OR | `MASCARADO\|OMITIDO` |
| L2a–L2e | Limitação 2: literal em ANY/ARRAY ou IN no conjunto anterior ao nome (L2e é o controle simétrico) | `MASCARADO\|OMITIDO` |
| L3a–L3f | Limitação 3: par invertido fora de IN (linha, VALUES, ROW, array, função, jsonb) | `MASCARADO\|OMITIDO` |
| L4a–L4m | Limitação 4: nomes terminados em key/pass/auth/session/cookie sem separador, em IN e na forma gravada; L4m é o controle fora de IN | `MASCARADO\|OMITIDO` |
| F01–F20 | Falsos positivos: o esperado é o comportamento correto (INALTERADO); um MASCARADO aqui é falso positivo | `INALTERADO` |

**Critério de segurança:** segredo ausente, por MASCARADO ou OMITIDO. Um vazamento não vira aceitável por estar fora
do escopo inicial, e as expectativas não serão afrouxadas depois da execução. Se houver vazamento, o motor NÃO é
corrigido nesta tarefa: o caso fica reproduzido e é recomendada uma revisão 10.
