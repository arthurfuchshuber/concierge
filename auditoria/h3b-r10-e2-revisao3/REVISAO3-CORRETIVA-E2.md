# H3-b / R10 — Revisão corretiva integrada da E2 após a auditoria independente P1–P7 (revisão 3)

Só desenho. Nada da R9, R9A, E1, E2, oráculo ou linha de base original foi alterado. Nenhuma implementação da PC-1r,
da PC1-I2 ou da E2. Sem migration, produção, segredo, PR ou merge. **A E2 permanece REPROVADA.**

- HEAD auditado: `4c7a380`. Branch desta revisão: `auditoria/h3b-r10-e2-revisao3` (de `4c7a380`).
- Commits: congelamento `cc9221c` (antes de qualquer modelo ou medição) → ferramentas `b3b91c6` → conteúdo e evidência
  da fase 1 → fase 2 estrita em clone limpo (ver `reproducao-revisao3-fase*.log`).
- Ambiente: PostgreSQL **16.16** local (o apt subiu de 16.15 para 16.16 ao instalar `postgresql-server-dev-16`; a linha
  de base da R9 foi refeita em 16.16 e continua idêntica à referência, §P6). PG 17.6 e produção seguem indisponíveis.
- Parecer do autor no fim: **não é independente** (mesmo autor das regras, dos casos e das ferramentas).

## Resumo

| achado | situação nesta revisão | executado | especificado/emulado |
|---|---|---|---|
| P1 varredura não fiel ao PG | corrigido no modelo; prova por teste diferencial contra o lexer REAL do servidor | 158.670 textos × 2 sessões, 0 divergência; casos com VR real | — |
| P2 reinserção da I2 | omissões classificadas e reduzidas de 109 para 1 (todas falha fechada) | fuzz 651.465 textos, lexer real em toda saída | a I2 em código |
| P3 emulação só com `modo` | emulação refeita com TODOS os metadados do original | IN 12/12 (on/off), mutante EM1 morto | a R9 corrigida |
| P4 R-ALIN-19 fora do fluxo | dentro de `avalia()`; positivos, negativos e incompatíveis | AL3 12/12, MR40 morto, 734 pares reais sem mudança | a E2/E3 em código |
| P5 oráculo e supersedes | oráculo intacto; 7 supersedes revisados um a um; NC-01..08 | 7/7 necessários e suficientes, 0 segredo; NC 8/8 | aplicar supersedes (não autorizado) |
| P6 linha de base | comparador novo; fixture temporal relativa; 10 testes negativos | PG 16.16: OK; negativos 10/10 | — |
| P7 protocolo TA | TA-2, TA-8, TA-11 reescritos; TA-11 com a regra de cada mutante | mutantes individuais no fuzz | TA-12, TA-13, TA-14 NÃO executados |

## Regras do modelo depois desta revisão (pc1r3_ref.py)

Ordem: R1 (fora de campo SQL) → R2 (sem `--`/`/*`) → R3 (erro ou divergência on/off do lexer E1) → R4 (bloco aninhado)
→ R4b (comentário com forma `$…$`) → R5 → **R4c/R4e** (varredura independente: erro ou spans de comentário diferentes
da E1) → **R4d** (comentário dentro de continuação de literal) → R7 (sem comentário) → R6v (VE-1/VE-2) → R6 (MASCARADO).

- **R4d** (nova, P1): o `scan.l` junta `'a'`, espaço/comentário de linha, quebra de linha e `'b'` num literal só
  (quotecontinue). A E1 e a cadeia da R9 veem dois literais. Comentário nesse separador → campo OMITIDO.
- **R4e** (nova, achada pelo diferencial): a varredura independente recusa (falha fechada) o que o servidor trata de
  modo que o modelo não reproduz com segurança: `\v` fora de literal (é símbolo no PG 16 e espaço no PG 17 — `scan.l`
  REL_16_16 × REL_17_6), lixo depois de número ou parâmetro (`1f`, `1_000$1`, `0x1Fg`, `$1f`; PG ≥ 15 rejeita),
  identificador `""` vazio, `U&''` com `standard_conforming_strings` off, escape Unicode em `E''`, `U&''` com escape
  inválido, e `UESCAPE`.
- A varredura também passou a: tratar `N''` com barra invertida quando scs off; não olhar o caractere anterior para
  prefixos `E/N/B/X/U&` (o flex não olha: em `$e'a'` o `e'a'` é literal E).

## P1 — a varredura independente não era fiel ao PostgreSQL

**Problema.** `scan_pg` não implementava a continuação de literais: `(x = 'a' -- c LF 'b')` é UM literal `'ab'` no
servidor e dois para o modelo; mascarar o comentário mudaria o valor do literal.

**Correção.** (1) `scan_pg3` implementa a continuação; comentários no separador saem como `com_cont`; R4d omite o campo.
(2) A fidelidade NÃO é afirmada pelo modelo: é medida contra o lexer real. `oraculo-lexer/` é uma função C de teste que
chama o `core_yylex` do próprio servidor e devolve cada token com posição; `diferencial-lexer.py` compara, caractere a
caractere, a classe token/espaço/comentário do modelo com a do servidor. (3) Toda saída MASCARADA passa por VR-1 (mesma
sequência real de tokens, código e valor, antes da cadeia) e VR-2 (fora de token só espaço e marcadores exatos; nenhum
literal juntado por continuação com algo entre as partes) no lexer real, on e off.

**Por que funciona.** O que decide se um comentário pode ser trocado é o lexer do servidor; o diferencial mostra que,
em todo texto que os dois aceitam, o modelo vê exatamente os mesmos comentários; onde o modelo não tem certeza ele
recusa (R4c/R4e), e o campo inteiro sai omitido.

**Contraexemplos próprios.** LX-01..26 (congelados antes do modelo), CX3-01..12 (escritos depois do diferencial, não
cegos): `\v` entre tokens, `1f`, `1.5e3$a`, `""`, `E'A'`, `$1f`, `$e'a'`, `\v` dentro de comentário.

**Resultado executado** (`resultado-diferencial-lexer.tsv`, `resultado-casos-revisao3.tsv`):

| corpus | textos por sessão | divergência (aceito pelos dois) | modelo aceita, servidor rejeita | modelo recusa, servidor aceita (falha fechada) |
|---|---|---|---|---|
| casos de todas as revisões (inclui CX3) | 635 | 0 | 0 | 3 (`\v` entre tokens, `UESCAPE`, `$e'a'` com comentário) |
| oráculo v4 | 929 | 0 | 0 | 0 |
| catálogos reais t3/t9/tpol | 894 | 0 | 0 | 0 |
| enumeração exaustiva (≤ 4 símbolos) | 48.312 | 0 | 0 | 0 |
| adversarial (60.000 sementes, 2 campos) | 107.900 | 0 | 0 | 9.764 on / 8.806 off (quase todos `\v` e `UESCAPE`) |

Na primeira rodada ficaram 2 textos (off) com escape Unicode em literal comum que o servidor valida quando scs off; a
R4e passou a cobrir também esse caso e a classe zerou. Casos: LX+CX3 38/38 e AL3 12/12 com VR real OK em
todo MASCARADO. **Depois do congelamento** a R4e mudou 2 esperados congelados (LX-07 regra R4d→R4e; LX-22
MASCARADO→OMITIDO): ficam em `correcao-congelamento-revisao3.tsv` por sobreposição, sem editar o congelado.

**Falha fechada.** Qualquer erro da varredura independente, diferença de spans com a E1, `com_cont` ou falha de VE
omite o campo inteiro (`[omitido: comentário sem delimitação segura]`).

**Dependências.** O oráculo só serve para TESTE (a R9 roda no banco do usuário e não pode instalar extensão). Os códigos
de token vêm do `gram.h` de REL_16_15 = REL_16_16. Em PG 17 o `\v` muda (TA-13).

**Achado lateral.** `pglast`/libpg_query 6.17 e 7.25 não reproduzem a continuação; não servem de oráculo.

## P2 — a reinserção da PC1-I2 depende do lexer

**Problema.** 75 omissões em 5.946 na revisão 2 sem classificação.

**Correção.** `reinsere()` grava o primeiro passo que falhou (`MOTIVO_I2`, só diagnóstico). Dois ajustes de posição
(só utilidade, a verificação final continua decidindo): marcador de linha depois do espaço horizontal que antecede a
quebra (senão o espaço entra no comentário); comentário de linha entre CR e LF deixa um espaço (senão vira CRLF, uma
quebra só). Toda saída da I2 é verificada de novo pela varredura independente e pelo lexer real.

**Resultado executado** (`resultado-fuzz-estrutura-pc1r3.txt`, 651.465 textos, 13.850 MASCARADOS): sem os ajustes 109
omissões (70 CR+comentário+LF, 29 espaço antes da quebra, 10 os dois); com os ajustes **1 omissão**
(`V2_tokens_ou_comentarios_diferentes`, CR isolado), sempre com o campo inteiro omitido (asserção no fuzz). 0 violação
no modelo e no lexer real; 0 diferença entre I2 e M2 quando a I2 aprova. Oráculo e blocos reais: 0 omissão da I2.

## P3 — a emulação só forçava o `modo`

**Problema.** `todos_literais`, `motivo_modo_texto` e a presença de aspas usada por `seguros` eram recalculados sobre o
texto já mascarado. Contraexemplo do auditor: `-- FUNCTION get_api_key(` dá `todos_literais=true` no original e não
depois da máscara.

**Correção (`emula_pc1r3.py`).** Passo 1: motor exato sobre o ORIGINAL → metadados por `(id, caminho)`. Passo 2: motor
com duas trocas em memória: `classificados_m` lê `modo`, `todos_literais` e `motivo_modo_texto` de `sb_meta`; `seguros`
lê a presença de aspas do original. Integração especificada: todos esses metadados vêm do original.

**Resultado executado** (`resultado-integracao-revisao3.tsv`): IN 6 × on/off = 12/12; metadados usados = metadados do
original; sem regressão (nenhum literal visível que a R9 atual esconderia). Mutante EM1 (emulação antiga) vaza o
segredo em IN-01 e IN-04 → morto. Oráculo: 13/13 campos MASCARADOS com metadados iguais aos do original, on e off.
**Erros meus no congelamento**, vistos só depois de rodar e corrigidos por sobreposição com justificativa: IN-02
(motivo real é "aspas em número ímpar"; o literal não é segredo pela política da R9), IN-03 (idem), IN-04 (campo
omitido inteiro não pode mostrar o marcador), IN-06 (`todos_literais` vale para todo campo SQL, não só `definicao`).

## P4 — R-ALIN-19 fora do fluxo real

`alin_ref3.avalia()` chama `r_alin_19` no ponto em que a revisão 2 dava `comentario_divergente`: mesmo número e mesma
assinatura de comentários, e cada comentário que difere trocado pelo marcador EXATO do mesmo tipo → a avaliação segue
para os literais e termina em `comentario_nao_verificavel` (nunca `R9_COBRE`). Executado: AL3 12/12 (positivos AL3-01,
04, 09; negativos AL3-02, 03, 05, 08, 10, 11; incompatíveis AL3-06, 07, 12); MR40 (regra desligada) morto; 734 pares
reais da E2: **0 mudança** e 0 `R9_COBRE` novo (`resultado-valida-ref-alin3.*`).

## P5 — oráculo e supersedes

O oráculo e `supersede-pc1-proposto.tsv` não foram editados. `resultado-supersedes-revisao3.tsv`: para cada um dos 7
(S-PC1-1..7), esperado antigo e novo, `deve_permanecer` antigo e novo, justificativa, estado da PC-1r, C2 sem e com o
supersede nas 4 combinações (M2/I2 × on/off) e `deve_sumir`. Os 7 são **necessários** (sem eles o C2 reprova) e
**suficientes** (com eles aprova), e nenhum segredo de `deve_sumir` aparece. NC-01..08: estado e regra esperados e a
saída integrada idêntica à da R9 atual, on e off (8/8). Aplicar os supersedes continua dependendo de autorização.

## P6 — linha de base

**Problema.** O comparador da revisão 2 aceitava QUALQUER diferença no bloco 3 desde que o número de linhas fosse igual,
e a janela de 24 h da Q13c esvaziou (5 → 0 linhas): a Q13c deixou de exercitar a máscara.

**Correção.** `compara-linha-de-base.py`: suíte, corpus, R9A e blocos 1–2 idênticos; blocos 3/4 no fixture t9 com a
mesma sequência de consultas e o mesmo número de linhas, e só Q15 (bloco 3) e Q13c (bloco 4) podem diferir;
`fixture-temporal.sh` cria o banco local `tr` (cópia do t9 com datas deslocadas para "hoje" e cron ancorado em
agora − 2 h): nele os blocos 3 e 4 têm de ser idênticos à referência depois de normalizar só datas e o nome do banco;
nenhuma saída tem segredo semeado. Testes negativos (`testes-negativos-linha-de-base.py`): Q1 alterada, Q10 alterada,
linha a menos, Q15 removida, segredo injetado na Q15, Q15 e Q13c alteradas no fixture temporal, suíte alterada → todos
FALHA; Q13c alterada só no t9 → aceita como relógio (limite declarado, coberto pelo `tr`); controle → OK.

**Resultado executado em PG 16.16:** LINHA_DE_BASE OK (suíte 747/747, corpus 440, R9A 529+217, blocos 1–2 iguais;
blocos 3/4 no `tr` iguais; 0/55 segredos); testes negativos 10/10.

## P7 — protocolo TA revisado

| TA | critério (revisão 3) | estado |
|---|---|---|
| TA-1 | casos vigentes: congelados (2917232 + 860fa4f + d5a23e9 + 46115ce) **e** os desta revisão (cc9221c + `correcao-congelamento-revisao3.tsv` + CX3) | modelo: executado |
| TA-2 | estrutura independente da E1 **e do modelo**: VE-1/VE-2 do modelo + **VR-1/VR-2 no lexer real** (saída da PC-1r) e VR-2 na saída final, on e off, em casos, oráculo, blocos e fuzz; diferencial modelo × servidor com 0 divergência | modelo: executado |
| TA-3 | segredo ausente na saída final (CM, PA, F2, IN) | emulado |
| TA-4 | oráculo C2 v5 com S-PC1-1..7 sobrepostos: só os 7 mudam e aprovam | emulado |
| TA-5 | blocos reais: só mudam campos com comentário | emulado |
| TA-6 | um caso aprovado por tipo de campo | modelo |
| TA-7 | zero máscara adicional (EXTRA = 0, PERDA = 0) | emulado (revisão 2) |
| TA-8 | **linha de base v2**: comparador estrito, fixture temporal `tr`, testes negativos N0–N9, 0/55 segredos, em on e off, na versão do servidor de destino | executado em PG 16.16 |
| TA-9 | roteador e metadados (`modo`, `todos_literais`, `motivo`, aspas) iguais aos da R9 sobre o original | emulado |
| TA-10 | situação, integridade, `comentarios_mascarados` | especificado |
| TA-11 | **mutantes, um por regra, com matador declarado** (tabela abaixo) | modelo: executado |
| TA-12 | desempenho: razão ≤ 1,15 e +2 s por bloco, CE13 ≤ 2 | **NÃO executado** (precisa de código) |
| TA-13 | PG 17.6: tudo de novo, **incluindo o diferencial com o lexer do 17** (o `\v` muda) | **NÃO executado** (ambiente) |
| TA-14 | produção: contagem de comentários e regras | **NÃO executado** (autorização) |

TA-11 — o que cada mutante desliga e o que o mata (fuzz 651.465 textos):

| mutante | desliga | resultado | leitura |
|---|---|---|---|
| sem_cont | continuação de literal na varredura | **morto**: 21 VR-2b no lexer real | sem ela o comentário dentro do literal seria trocado |
| sem_cont+sem_R4c | continuação e conferência E1 × varredura | **morto** (21 VR-2b) | — |
| sem_R4b+R4c+R6v (antigo) | as três barreiras de delimitador | **morto** (14.238 VE-1, delimitador perdido) | — |
| sem_R4b | comentário com `$…$` | vivo: R6v passa a agir 4.531 vezes | camadas redundantes: R4c/R6v absorvem |
| sem_R4c | conferência E1 × varredura | vivo: R6v age 1.568 vezes | R6v absorve |
| sem_R4d | comentário em continuação | vivo: R6v age 21 vezes (VE-2d) | R6v absorve; matador direto: LX-01..10 |
| sem_R4e | recusas da R4e | vivo: aceita 469 textos que o servidor rejeita | não gera saída errada no modelo; matador: CX3-01..09 |
| sem_R6v | verificação final | vivo: R6v nunca age no modelo completo | rede de segurança, sem caso que a exija hoje |
| sem_I2ws / sem_I2cr | ajustes de reinserção | vivos: 936 / 71 omissões da I2 (contra 1) | só utilidade |

Leitura honesta: R4b, R4c, R4d, R4e e R6v são camadas que se cobrem; o mutante individual "vivo" significa que outra
camada pegou, e o número de vezes que ela precisou agir é o que mede a contribuição.

## Matriz de rastreabilidade P1–P7

| achado | regra/artefato | casos | teste executado | resultado |
|---|---|---|---|---|
| P1 | scan_pg3, R4d, R4e, VR-1/VR-2, `oraculo-lexer/`, `oraculo_real.py`, `diferencial-lexer.py` | LX-01..26, CX3-01..12 | diferencial; `verifica-casos-revisao3.py` | 0 divergência; 38/38 |
| P2 | `reinsere()` + MOTIVO_I2, ajustes ws/CR | fuzz | `fuzz-estrutura-pc1r3.py` | 1 omissão em 13.850, fechada |
| P3 | `emula_pc1r3.py` (sb_meta) | IN-01..06 | `verifica-integracao-revisao3.py`; `mede-pc1r3.py` | 12/12; 13/13 metadados iguais |
| P4 | `alin_ref3.py` (r_alin_19 em avalia) | AL3-01..12 | `verifica-casos-revisao3.py`; `valida-ref-alin3.py` | 12/12; MR40 morto; 734 sem mudança |
| P5 | `revisa-supersedes-revisao3.py` | S-PC1-1..7, NC-01..08 | idem | 7/7; 8/8 |
| P6 | `compara-linha-de-base.py`, `fixture-temporal.sh`, `linha-de-base-r9-v2.sh` | N0–N9 | `testes-negativos-linha-de-base.py` | OK; 10/10 |
| P7 | esta seção | — | mutantes do fuzz | tabela acima |

## Bloqueadores que continuam

1. Nenhum código: tudo acima é modelo de referência e emulação; uma R9 corrigida ainda não existe.
2. TA-12 (desempenho), TA-13 (PG 17.6, inclusive o diferencial com o lexer do 17) e TA-14 (produção) não executados.
3. Supersedes S-PC1-1..7 aprovados tecnicamente, mas aplicar exige autorização.
4. R4e é conservadora: `UESCAPE` e escape Unicode em `E''` omitem o campo (0 ocorrência hoje nos catálogos e no oráculo).
5. Auditoria independente desta revisão.

## Parecer do autor (NÃO independente)

As correções respondem aos sete achados com testes que rodam contra o servidor real onde isso é possível (P1, P2, P6) e
com emulação do motor exato onde não é (P3, P5). Encontrei e corrigi um problema que a auditoria não tinha apontado
(`\v` e lixo numérico), e encontrei 4 erros meus nos esperados congelados de integração, declarados acima. Não considero
a E2 aprovada; recomendo nova auditoria independente desta revisão antes de qualquer implementação.
