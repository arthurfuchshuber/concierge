# Adendo · Pré-validação PG 17.6 · ressalvas do avaliador (R07 e classificação 16 × 17)

Autor: Claude. Parecer do autor, NÃO independente. Revisão documental: nenhum código da E2, nenhuma branch de
implementação. O congelamento `efe942b`, o relatório `RELATORIO-PREVALIDACAO-PG17.md`, os verificadores, os oráculos,
R9, R9A, E1 e E2 ficaram intactos. Os únicos arquivos novos são este adendo, `reconstroi-primeira-execucao.py` e
`resultado-reconstrucao-primeira-execucao.tsv`. `SHA256SUMS` e o script de reprodução foram atualizados para
incluí-los. L1 continua NÃO autorizado.

## 0. Fato que precisa vir primeiro: a saída bruta da 1ª execução NÃO foi preservada

Os arquivos de resultado da 1ª execução no 17.6 foram regravados antes do commit `be7e9fe`. Não existem nem no git
nem em disco. Para responder às ressalvas sem depender de memória, `reconstroi-primeira-execucao.py` roda os
verificadores COMMITADOS. Ele desliga, uma de cada vez, cada mudança feita depois da 1ª execução. Cada troca é
textual e conferida: precisa casar exatamente uma vez.

O resultado é determinístico, sem intervenção manual, e o modo estrito exige que seja igual ao commitado. Os dois
controles (C0, L0) reproduzem os resultados vigentes byte a byte.

Limite: o código exato do verificador na 1ª execução também não foi guardado. C2 e C3 abaixo reconstituem os dois
defeitos dele descritos nas minhas notas, não os bytes originais. A ordem em que os três problemas apareceram
também não é demonstrável.

## 1. R07: cronologia

| Momento | Fato | Evidência |
|---|---|---|
| Congelamento `efe942b` (antes de qualquer execução no 17) | R07 = `select U&'\00'`, scs on. Esperado: real 16 = ERRO, real 17 = ERRO, modelo = RECUSA_R4E | `casos-pg17.tsv` linha 17 |
| 1ª execução | O lexer real devolveu ACEITA no 16.16 e no 17.6. Modelo = RECUSA_R4E, como esperado | reconstituído em C1: `obtido=ACEITA/ACEITA/RECUSA_R4E` |
| Diagnóstico | O escape `U&` é decodificado em `base_yylex` do parser (`str_udeescape`), DEPOIS do `core_yylex` que o oráculo `pgscan` chama. O erro existe no servidor, mas não é léxico. Em `E''` (R06) o escape é do `scan.l`, e o erro é léxico nas duas versões | `parser.c`/`scan.l` do REL_17_6 |
| Correção `be7e9fe` | `correcao-congelamento-pg17.tsv` sobrepõe só os 2 campos reais do R07 (ERRO;;ERRO → ACEITA;;ACEITA) com justificativa. O esperado do modelo não mudou | arquivo commitado |
| Execuções com a correção | Fase 1 `ba9f302` e fase 2 em clone limpo `a2b8f65`: R07 confere, marcado `SIM (corretivo)` | `resultado-casos-pg17.tsv`, logs |

Leitura correta: das 17 expectativas congeladas, 16 se confirmaram como congeladas. R07 divergiu no lado do servidor.
O desvio foi no sentido seguro: o modelo recusa o que o lexer real aceita, então o campo seria omitido. A
expectativa corrigida é posterior à 1ª execução. Ela foi confirmada só por re-execuções do mesmo autor, não por
reprodução independente.

Proposta: o reprodutor independente usa o congelado mais a sobreposição como referência, e o relatório deixa de
dizer "17/17" sem qualificação. A forma passa a ser "16/17 como congelados; R07 corrigido depois da 1ª execução".

## 2. Verificador de casos: duas correções posteriores à 1ª execução (não relatadas no relatório)

O avaliador perguntou só pelo R07. Por transparência, declaro que o verificador de casos também mudou depois da 1ª
execução, em dois pontos. Nenhum deles alterou uma expectativa congelada.

- **C2, códigos de palavra-chave.** O verificador comparava os códigos brutos. `select` tem número diferente no
  16 e no 17, porque o `gram.h` foi renumerado. Assim, V05–V08 e R08 davam `DIFERENTES` mesmo com as mesmas
  fronteiras. A correção reduz códigos > 275 a `KW`: a mesma regra declarada para o passo 2.
- **C3, precedência.** Nos casos de continuação V03/V04, o símbolo `\v` do 16 era avaliado antes da continuação.
  Isso dava `ACEITA_COM_SIMBOLO_VT` onde a expectativa congelada é `SEM_CONTINUACAO`. A correção decide a
  continuação primeiro. Os tokens reais (`tokens_17` = `(7,15,261)`, um literal só) confirmam o esperado.

Impacto: são correções de classificação dos tokens reais, não de expectativas. Mesmo assim, foram feitas depois de
ver resultados, e o reprodutor independente deve revisá-las.

## 3. Classificação 16.16 × 17.6: relação entre 30, 15 e 10.042

A unidade é o REGISTRO do corpus (texto × campo, como no diferencial da revisão 3): 158.670 por sessão.

| Número | O que é |
|---|---|
| 10.042 | Registros que mudam de fronteira e contêm `\v`, SOMADAS as duas sessões. on: 5.284 adversarial + 1 caso = 5.285. off: 4.756 + 1 = 4.757 |
| 30 | Registros que mudam SEM `\v` na 1ª execução (L1), somadas as sessões. on: 6 catálogo + 9 oráculo_v4 = 15. off: os mesmos 15 |
| 15 | Os mesmos registros por sessão. São 11 textos distintos: 6 do catálogo (funções e índices reais) e 5 do oráculo_v4, que repete textos em campos diferentes |

Erro meu no relatório: ele misturou unidades. Escreveu "10.042 textos" para a soma das sessões e "15 textos" por
sessão, quando ambos são registros. Os números estão certos; os rótulos, não.

Os 30 registros são exatamente os que o refinamento moveu para `so_palavra_chave_nova`:
- L0 (vigente) tem `so_palavra_chave_nova` = 6 + 6 + 9 + 9 = 30 e `MUDA_SEM_VT` = 0.
- L1 (sem o refinamento) tem `MUDA_SEM_VT` = 30 e nada em `so_palavra_chave_nova`.

Total, igual e com `\v` são idênticos entre L0 e L1.

Regra do refinamento (`compara-lexer-16-17.py`, função `pal`): o registro só é reclassificado se não contém `\v` e
se as fronteiras e as demais classes são idênticas, com IDENT (258) e palavra-chave (> 275) tratados como uma mesma
classe "PALAVRA". As palavras envolvidas são `error`, `keep`, `path`, `plan` e `source`, todas palavras-chave novas
no `kwlist.h` do 17. A linha `PALAVRAS_CHAVE_NOVAS_17` soma 42 OCORRÊNCIAS de token nesses 30 registros. É uma
terceira unidade, que também não estava rotulada.

Os textos não são gravados, porque o corpus tem segredos FALSOS de teste. O resultado traz a contagem e um sha256
curto de cada texto.

## 4. Fechamento

| Ressalva | Situação |
|---|---|
| R07: cronologia e distinção congelado × corrigido | ENCERRADA documentalmente. Fica aberto: confirmação independente da expectativa corrigida |
| Classificação 30 × 15 × 10.042, regra e reprodutibilidade | ENCERRADA. A regra está no código commitado e é reproduzível sem intervenção manual (L0 e L1) |
| Brutos da 1ª execução preservados | NÃO. Foram perdidos; a reconstituição substitui, com o limite do §0 |
| Correções do verificador de casos depois da 1ª execução (C2, C3) | Declaradas agora. Abertas para revisão independente |
| Independência | Aberta. Clone limpo do autor ≠ auditoria independente |

Impacto nos resultados: nenhuma conclusão muda. O diferencial modelo × 17.6 (0 divergência), a linha de base P6 no
17.6 e o achado do `\v` não dependem do R07 nem do refinamento. Com o refinamento desligado, as 30 mudanças sem `\v`
são todas troca IDENT ↔ palavra-chave nova, com fronteiras iguais.

Correções de redação do relatório, sem ampliar nenhuma conclusão:
- "17/17" passa a "16/17 como congelados + R07 corrigido";
- "textos" passa a "registros";
- 10.042 é a soma das duas sessões.
