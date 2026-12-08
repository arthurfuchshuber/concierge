# Prova de viabilidade da R10 (descartável; NÃO é o motor)

Objetivo: verificar se um analisador léxico e uma árvore de grupos cabem em SQL puro (SELECT, sem objetos em
produção) antes de especificar a R10. Rodou só em PostgreSQL 16.15 local, banco `tspike`, com textos já públicos
(corpus das migrations, objetos reproduzidos na R9A, casos de teste R7–R9A). A função `cls_nome` e as tabelas
existem só neste banco local, por comodidade; no motor real seriam CTEs com tabelas VALUES.

| Arquivo | O que faz |
|---|---|
| `carrega.py` | Junta as 1.825 entradas (529 expressões armazenadas, 217 funções armazenadas, 440 textos do corpus, 639 casos) |
| `lexer.sql` | Analisador léxico de passagem única (`regexp_matches` com padrão por campo), leituras ON e OFF, verificação sem perda |
| `estrutura.sql` | Classificador de nomes (núcleo) e árvore de grupos (profundidade, grupo, pai, tipo) |
| `escopo.sql` | Escopo simplificado dos nomes sensíveis e literais que seriam mascarados |
| `exporta.sh` | Gera os `v-*.csv` |

Resultados: `v-sem-perda.csv` (1.825/1.825), `v-on-off-divergentes.csv` (só Q16), `v-classes-por-origem.csv`,
`v-nomes-sensiveis-objetos-reais.csv`, `v-mascaras-objetos-reais.csv` (falsos positivos que motivaram as regras de
subconsulta, search_path e papel de coluna) e `v-casos-r9a.csv` (27 de 30 L protegidos, 0 de 19 F mascarados).
Limitações da prova: sem portões, sem papéis de coluna, sem fronteiras de cláusula/subconsulta, sem cadeia AND no
topo, subconsultas correlacionadas (lento). Leitura do resultado: seção 6.3 de `DESENHO-R10.md`.
