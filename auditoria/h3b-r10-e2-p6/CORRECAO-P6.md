# H3-b / R10 · E2 · Correção complementar P6 (após a avaliação independente da revisão 3)

Autor: Claude. Parecer do autor, NÃO independente. A E2 continua REPROVADA até nova avaliação independente.
Só desenho e prova: nada implementado; R9, R9A, E1, E2, oráculo, supersedes e a pasta da revisão 3 intactos
(conferido pelo `verifica-p6.sh`); sem PR, merge, migration, produção ou segredo. Branch `auditoria/h3b-r10-e2-p6`,
derivada de `20d4e7b`. Escopo: só P6; P1–P5 e P7 não foram reabertos.

## 1. Contraexemplo reproduzido

O comparador da revisão 3 (`../h3b-r10-e2-revisao3/compara-linha-de-base.py`, intacto) tinha dois buracos,
confirmados rodando-o sobre as saídas reais alteradas (coluna `obtido_antigo` de `resultado-testes-negativos-p6.tsv`):

- tr: a troca global de datas por `<DATA>` escondia datas e carimbos alterados em consultas sem relógio. O antigo
  aceita (OK): C1 (Q10.ultimo +1 dia), T01b (Q10b.ultimo −1 dia), T02b (Q13b.end_time +1 s) e T05c (data de
  referência da Q15 trocada só na saída).
- t9: `relogio()` aceitava qualquer diferença em Q15/Q13c. O antigo aceita (OK): C2 (limite_assumido 1000→1001),
  T03a (fuso da sessão), T05a/T05b (campo de relógio trocado só na saída), T06a (Q13c ganha elemento sem apoio),
  T04b (jobname alterado na Q13c).
- Também aceita T11 (relógio virou durante a execução), T12 (fixture não uniforme) e T13 (t9 fora da validade).

São 12 alterações que o antigo aceita e o novo recusa, todas previstas no congelamento.

## 2. Estratégia

1. Lista fechada das exceções, congelada antes do código (`catalogo-relogio-p6.tsv`, commit 466f83f).
   - R1–R7 são os campos de Q15 e Q13c que dependem do relógio, identificados lendo o SQL dos blocos 3 e 4.
     - Na Q15 são as duas datas e os 13 campos `leitura1_*` e `leitura2_*`. Eles dependem de `hoje` por `checkin <= hoje`, `checkout < hoje` e `checkout > hoje`.
     - Na Q13c é o conjunto de grupos da janela de 24 h.
     - As colunas derivadas (linhas, tamanho e mascaramento) são recalculadas.
   - D1–D4 são os campos que a fixture tr desloca: Q10.ultimo, Q10b.ultimo, Q13b start/end e Q15c resultado[1].banco.
   - V1–V3 são condições de validade.
2. Oráculo de relógio (`oraculo-relogio-p6.sql`): SQL próprio, só leitura, sem copiar as CTEs dos blocos.
   - Recalcula R1–R7 no relógio do momento. A posição no corte usa subconsulta correlacionada, sem funções de janela.
   - Empate na reserva atual é tratado como indeterminado e o comparador falha.
   - Não devolve texto livre do banco (o jobname pode ter segredo).
   - Roda antes e depois das execuções de cada banco. Se as duas leituras divergirem, falha (V2).
3. Fixture tr (`fixture-temporal-p6.sh`):
   - Cria o banco igual à revisão 3.
   - Mede nos dados o deslocamento efetivo: D em dias e dt em segundos inteiros no cron.
   - Confere coluna a coluna (md5 dos valores ordenados) que tr = t9 + D em todas as colunas date/timestamp de public, e tr = t9 + dt no cron. Se falhar, o comparador falha (V3).
4. Comparador (`compara-linha-de-base-p6.py`):
   - Monta a saída esperada a partir da referência, aplicando só o catálogo: R1–R7 com os valores do oráculo e, no tr, D1–D4 com o deslocamento exato campo a campo.
   - Exige igualdade célula a célula em todas as linhas e colunas dos blocos 3 e 4, no t9 e no tr, on e off.
   - Nenhuma expressão regular atua sobre o arquivo inteiro.
   - Suíte, corpus, R9A e blocos 1 e 2 continuam byte a byte.
   - Segredos semeados são procurados em todas as saídas de bloco e nos arquivos do oráculo e da fixture.
   - Auto-checagem: a referência reserializada tem de reproduzir o texto do jsonb byte a byte. Se não reproduzir, o comparador falha.
5. Legitimidade da variação no t9: os campos de relógio têm de ser iguais ao oráculo, e todo o resto tem de ser igual à referência.
   - No tr, os valores do oráculo coincidem com os valores originais da referência: os 13 campos da Q15 e os 5 grupos da Q13c.
   - Isso confere o próprio oráculo contra a referência. Um oráculo errado faz o tr falhar.

## 3. Arquivos (todos novos nesta pasta)

| Arquivo | Conteúdo |
|---|---|
| `CONGELAMENTO-P6.md`, `catalogo-relogio-p6.tsv`, `testes-negativos-p6.tsv` | Congelamento (466f83f) |
| `oraculo-relogio-p6.sql` | Oráculo de relógio |
| `fixture-temporal-p6.sh` | Fixture com deslocamento medido e conferência V3 |
| `compara-linha-de-base-p6.py` | Comparador novo |
| `linha-de-base-r9-p6.sh` | Executor |
| `testes-negativos-p6.py` | Testes; roda também o comparador antigo |
| `verifica-p6.sh` | Reprodução |
| `resultado-*.tsv`, `SHA256SUMS`, logs | Resultados e evidência |

Os arquivos da revisão 3 não mudam.

## 4. Testes e resultados (PostgreSQL 16.16 local)

Linha de base:
- `LINHA_DE_BASE OK`.
- Suíte 747/747, corpus 440, R9A 529+217 e blocos 1 e 2 byte a byte.
- Blocos 3 e 4 iguais ao esperado no t9 e no tr, on e off.
- V1, V2 e V3 OK; 0 de 55 segredos.

Testes congelados: 29 testes em 40 variantes, porque o T10 tem 12 (6 saídas × on e off). Todas conferem em resultado e em motivo, isto é, a falha aponta o artefato certo.

| Requisito do GPT | Testes |
|---|---|
| Data em consulta sem relógio | C1, T01a, T01b |
| Carimbo em consulta sem relógio | T02a, T02b |
| Campo sem relógio da Q15 | C2, T03a, T03b |
| Campo sem relógio da Q13c | T04a, T04b |
| Campo de relógio da Q15 alterado arbitrariamente | T05a, T05b, T05c |
| Campo de relógio da Q13c alterado arbitrariamente | T06a, T06b |
| Variação válida dentro da exceção (aceita) | T07a, T07b, T07c (elemento mascarado renumerado) |
| Sequência trocada | T08a, T08b |
| Linha removida | T09a, T09b |
| Segredo em qualquer saída | T10 |
| Relógio instável, fixture não uniforme, t9 fora da validade | T11, T12, T13 |
| Suíte e bloco 1 | T14, T15 |
| Controle | N0 |

A previsão para o comparador antigo também bateu nas 40 variantes.

Reprodução: o `verifica-p6.sh` em modo estrito roda num clone limpo. Os logs das fases 1 e 2 ficam nesta pasta e trazem também os JSON do oráculo e da fixture da execução, que dependem do dia e por isso não entram na comparação estrita.

## 5. Limitações remanescentes

- V1: os eventos de Q10/Q10b no t9 saem da janela de 30 dias por volta de 06/01/2027.
  - A partir daí o comparador falha fechado no t9 e diz isso. O tr continua cobrindo.
  - Isso é declarado e não é aceito em silêncio.
- A Q13c só pode ser reconstruída para grupos que existem na referência. Um job novo faz o comparador falhar.
- O oráculo é do mesmo autor. A mitigação é o item 2.5: no tr, ele reproduz os valores originais da referência.
- Virada de dia durante a execução faz V2 falhar. Basta repetir a execução.
- TA-12, TA-13 (PG 17.6) e TA-14 seguem NÃO executados.
- Supersedes não foram aplicados.
- A integração da PC-1r com a R9 segue emulada e não implementada.

## 6. Parecer do autor (não independente)

Os dois pontos do parecer foram corrigidos e cobertos por testes congelados antes do código:
- a normalização global no tr;
- a aceitação de qualquer diferença em Q15/Q13c no t9.

Não considero a E2 aprovada. Recomendo a nova avaliação independente de P6 e, depois, o parecer final P1–P7.
