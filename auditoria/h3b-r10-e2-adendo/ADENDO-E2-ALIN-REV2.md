# Adendo ALIN da E2 do R10: revisão documental corretiva 2

Só desenho, documentação, casos e evidências. Nada da E2, E3 ou E4 foi implementado. E1, E2 (9124ecb), R9, R30, C2 e o
oráculo v4 não foram alterados (conferido no passo 1 de `verifica-revisao2-e2.sh`). Nada foi publicado: a branch é
local, sem push, PR ou merge.

**A E2 continua REPROVADA. Nenhuma implementação foi autorizada.**

Origem: auditoria adversarial da revisão 1 (f89f9d8), feita pelo mesmo autor e portanto não independente. Ela deu
REPROVADO PARA AUDITORIA INDEPENDENTE com os bloqueadores F1 a F4 e o achado de segredo em comentário. Os itens F5 a
F8 são ressalvas.

## 1. Branch e commits locais

Branch local `auditoria/h3b-r10-e2-adendo-alin`, sobre f89f9d8 (revisão 1).

| commit | conteúdo |
|---|---|
| 976429c | congelamento, antes de qualquer execução: `casos-alin-revisao2.tsv` (36), `casos-comentarios-r9.tsv` (17), `mutantes-revisao2.tsv` (37 matadores), `CONGELAMENTO-REVISAO2.md` (política PC-1) |
| conteúdo | validador v2, verificadores, medição dos comentários, este documento |
| fase 1 | `MODO=gerar` no commit de conteúdo, resultados e log |
| fase 2 | modo estrito num `git clone --no-local` limpo do commit da fase 1, log e SHA256SUMS |

Os hashes dos commits de conteúdo e de fase estão nos logs `reproducao-revisao2-fase*.log`. Cada log grava o commit
que executou.

## 2. Arquivos criados e alterados

Arquivos novos (nenhum arquivo anterior foi alterado, exceto `SHA256SUMS`):

- `CONGELAMENTO-REVISAO2.md`, `casos-alin-revisao2.tsv`, `casos-comentarios-r9.tsv`, `mutantes-revisao2.tsv`
  (todos de 976429c).
- `alin_ref2.py`: validador da revisão 2, copiado de `alin_ref.py`. O `alin_ref.py` da revisão 1 ficou intacto
  para a revisão 1 continuar reprodutível.
- `verifica-casos-revisao2.py`, `valida-ref-alin2.py`, `mutantes-ref-alin2.py`, `mede-comentarios-r9.py`,
  `verifica-revisao2-e2.sh`.
- `resultado-casos-revisao2.tsv`, `resultado-valida-ref-alin2.tsv/.json`, `resultado-mutantes-ref-alin2.tsv`,
  `resultado-comentarios-r9-casos.tsv`, `resultado-comentarios-r9-efeito.tsv`, `resultado-comentarios-r9-camada9.tsv`,
  `resultado-comentarios-r9.json`.
- `ADENDO-E2-ALIN-REV2.md` (este documento) e os logs das fases.

`ADENDO-E2-ALIN-REV1.md` não foi editado. As correções dele estão na seção 3 e valem por cima dele.

## 3. Matriz de mudanças F1 a F8

| item | o que estava errado na revisão 1 | o que esta revisão faz | evidência |
|---|---|---|---|
| F1 | Dizia que a R9 rebaixa a texto todo campo SQL com comentário, e tratava isso como "defesa em profundidade". Isso é falso. | Documenta a rota real (seção 3.1). Retira a afirmação. | K1–K7 = CM01–CM07; `resultado-comentarios-r9-*` |
| F2 | A posição do comentário era (tokens do esqueleto, unidades da fenda). Não via um comentário movido através do `||` e dava falso divergente depois de um colapso. | R-ALIN-12'' com assinatura formal (seção 4). | 24 casos AL-R2-C; MR31–MR34 |
| F3 | A exceção S4 incluía `comentario_nao_verificavel` sem justificativa. | S4 cobre só `literal_divergente`. H-E3-2 foi declarada. S4 não foi provada. S1 segue como alternativa segura. | seção 8 |
| F4 | Os 61 casos foram tratados como se fossem cegos. | Declara quais não são (seção 3.4) e classifica cada caso novo na coluna `origem`. | seção 3.4 |
| item 5 | O segredo em comentário não estava registrado. | Registra como problema próprio da R9, anterior à E2. Política PC-1 simulada. Decisão D-R9-COM-1 pendente. | seção 3.5 |
| F5 | O conjunto de espaços era ambíguo (`\s` do Python, `lstrip()`). Não estava definido como comentário entra na busca do marcador solto. A caixa era incoerente com `texto_com_marcador`. | R-ALIN-17 e R-ALIN-18 (seção 4). | AL-R2-W01–W11; propriedades P1 e P2; MR35–MR37 |
| F6 | O escopo do `R9_COBRE` não estava escrito. | R9_COBRE certifica só os literais contados (seção 4). | AL-R2-S01 |
| F7 | MR13 tinha grupo e não matador individual. B15 não matava. | Cada um dos 37 mutantes tem lista de matadores individuais. Critério: TODOS os listados matam. | `resultado-mutantes-ref-alin2.tsv` |
| F8 | O teste do R21 não tinha critério objetivo. O escopo do C2 não estava delimitado. | Seção 3.8. | `resultado-simula-s4-familia.tsv` (revisão 1, inalterado) |

### 3.1 F1: rota real dos comentários (só o que foi medido)

**Roteador da R9** (motor r9, SHA-256 43502ea5…, `classificados` nos blocos). Ele só se aplica a campo SQL. O campo
vira modo texto se valer a primeira destas condições, na ordem:

1. número ímpar de aspas simples;
2. `\'`;
3. `$tag$` além do `$function$` externo;
4. `/*` em qualquer lugar (**qualquer comentário de bloco rebaixa**);
5. **comentário de linha** (`--` depois de prefixo com aspas pareadas) com aspas em número ímpar até o fim da linha,
   ou com nome sensível (auth, token, secret, key, pass, pwd, signature, cookie, session, credential) seguido de
   separador (`:=`, `=>`, `=`, `:`, `%3D`, `%3A`);
6. identificador entre aspas duplas com apóstrofo;
7. o texto já contém `[omitido`.

**Comentário de linha comum** (sem aspas ímpares, sem nome sensível seguido de separador) **fica em modo sql**.

**No modo sql**, os passos de conteúdo varrem o texto todo, comentários incluídos. Foi medido nos CM em modo sql, nas
sessões on e off:

- só dispararam M3a, no formato `sk_live_…` (CM05, que vira `-- [omitido:chave]`), e M2, no JWT (CM06, que vira
  `-- [omitido:jwt]`);
- nenhum passo disparou em CM01, CM02, CM04, CM13, CM15 e CM16.

Segredo de baixa entropia sem formato conhecido fica exposto, com ou sem nome sensível, quando não há separador
(CM02, `-- password abc123`) ou não há espaço (CM16).

**No modo texto** (campo rebaixado):

- os passos de texto mascaram nome sensível com separador: CM07 (`password=`), CM08 (`token:`), CM09 (bloco com
  `password:`);
- não mascaram o segredo sem nome: CM03 (`/* abc123 */`), CM11 (dois comentários), CM12 (bloco aninhado), CM14
  (aspa ímpar).

**Total medido:** a R9 atual deixa o segredo na saída em 20 das 34 execuções (17 casos × 2 sessões). As 34 previsões
congeladas conferiram, mas isso não prova nada: foram escritas pelo autor, que conhecia K1–K7.

**Passagem pela E3 e pela camada [9]:**

- Na E4, um campo em modo texto, ACL ou rebaixado segue o caminho da R9 sem mudança (desenho da E4). Para ele vale o
  que foi medido acima.
- Um campo em modo sql passa pela E3 e depois pela camada [9]: os 18 passos de conteúdo, os 9 sem equivalente e o
  detector residual. A E3 não tem regra sobre comentário. Que ela não altere comentário é HIPÓTESE, sem código.
- Emulando a camada [9] (os 38 passos estruturais e de propagação desligados, `resultado-comentarios-r9-camada9.tsv`),
  os 9 CM em modo sql dão o mesmo resultado da R9: o segredo fica exposto em 6 casos × 2 sessões (CM01, 02, 04, 13,
  15 e 16) e é mascarado em CM05 e CM06.

**ALIN** compara comentários, mas não os certifica: o comentário bloqueia `R9_COBRE`. Portanto o ALIN não é proteção
para segredo em comentário e nunca foi.

**Não generalizo além disso.** Os 7 registros do oráculo com segredo em comentário (X01#r7, X02#r7,
X13#r7-complemento2, Q04#r8, Q05#r8, Q06#r8, Q23#r8) usam formatos que a R9 pega. Nenhum cobre os padrões de CM01–CM04
e CM11–CM16.

### 3.4 F4: independência dos casos

**Nenhum caso das revisões 1 e 2 é cego.** Todos foram escritos pelo mesmo autor das regras e dos validadores, e os
resultados foram reproduzidos pelo mesmo autor. Não se usa aqui "validação cega" nem "independência experimental".

**Revisão 1 (61 casos AL-R1).** Antes do congelamento 6ae7340, o validador v1 foi exercitado em equivalentes de B01,
B03, B07, B08, P03, X01 e no comentário C01. O texto das regras R-ALIN-12 a 16 foi escrito depois dos casos.

**Revisão 2 (36 AL-R2 e 17 CM).** A coluna `origem` classifica cada caso:

| origem | quantos | quais |
|---|---|---|
| `sonda_previa:Vnn` (sonda adversarial anterior, resultado do v1 já visto) | 10 AL-R2 | C01, C03, C04, C09, C10, C12, C15, W01, W06, S01 |
| `equivalente_rev1:AL-R1-…` (já exercitado) | 6 AL-R2 | C07, C17, C20, W07, W10, W11 |
| `equivalente_previo:Kn` (já exercitado) | 7 CM | CM01–CM07 |
| `novo_autor` (novo, mas derivado do conhecimento prévio do autor) | 20 AL-R2 e 10 CM | os demais |

**Cegueira desta revisão.** Os esperados foram congelados em 976429c antes de existir `alin_ref2.py`. Os 36 AL-R2
passaram na primeira execução, nas duas sessões e nas duas leituras. Isso mostra coerência entre a regra escrita e o
validador escrito pelo mesmo autor. Não mostra independência.

### 3.5 Item 5: segredo em comentário é problema da R9

**Registro.** O segredo em comentário é um problema de segurança da própria R9 (pacote H3-b), anterior à E2 e
independente do ALIN. A R9 está em uso como referência dos blocos de coleta. Os pontos medidos estão na seção 3.1.

**Recomendação técnica.** Em todo campo SQL, mascarar o conteúdo de todo comentário, preservando só a estrutura
(`--`, `/* */`) necessária à integridade do SQL. Proposta PC-1, congelada em 976429c antes da medição:

- **modo sql:** lexar com a E1 nas leituras on e off. Omitir o campo inteiro se houver token de erro, leituras
  divergentes ou bloco aninhado. Senão, trocar cada comentário pelo marcador.
- **campo SQL rebaixado a texto:** varredura de `--` e de `/*` com aninhamento como o PostgreSQL. Pode mascarar demais
  dentro de literal; esse excesso falha fechado.

**Resultado da simulação** (só desenho, sobre a saída da R9 atual):

- CM: **34/34 sem o segredo na saída e com `deve_permanecer` presente**. A conferência é sobre o texto da saída, não
  sobre o modo. O CM17 é um controle com `--` dentro de `$x$…$x$`: a PC-1 mascarou o trecho do literal, como previsto,
  e `perform f(` ficou.
- **Oráculo v4** (935 registros, C2 v5, on e off iguais):
  - a saída muda em 16 registros; 10 seguem aprovados e **6 passam a reprovar**;
  - 4 são controles INALTERADO com comentário sem segredo e reprovam por `classe_nao_aceita`: N06#157-sql, S36#r7,
    X12#r7-complemento2, X14#r7-complemento2;
  - 2 têm `deve_permanecer` dentro do comentário (`-- it's`) e reprovam por `deve_permanecer_ausente`:
    T34#r7-complemento e X03#r7.
- **Blocos reais (tpol):** 3 saídas mudam, todas `definicao` do bloco 2 (ids 4, 5 e 7), em modo sql.

**Viabilidade e efeitos.** A PC-1 é tecnicamente viável e simples: lexer já especificado, nenhuma regra de nome. Mas ela
muda a saída da R9 e reprova 6 registros do oráculo congelado. Aplicá-la exige uma de três coisas:

- alterar a R9 (pacote congelado);
- supersedes no oráculo para esses 6 registros (INALTERADO → MASCARADO, e retirar `deve_permanecer` de dentro de
  comentário);
- ou colocar a política só na E4 (camada [9]), deixando a R9 como está.

Todas são mudanças de escopo. **Decisão arquitetural pendente D-R9-COM-1**, sem implementação:

- (a) corrigir a R9 já;
- (b) PC-1 só na camada [9] da E4, com os 6 supersedes;
- (c) aceitar o risco documentado até a E4.

Recomendo (b) com um passo antes: medir nas definições reais de produção (PostgreSQL 17.6) quantos comentários existem,
o que não foi feito. Não há acesso a produção, e o titular decide.

### 3.8 F8: critério do R21 e escopo do C2

**Critério objetivo do R21#r8-complemento.** Na simulação S4 (`simula-s4-familia.py`), o teste passa se e só se, nas
sessões on e off:

- cada uma das duas projeções H-E3-1 dá C2 v5 aprovado: classe MASCARADO, `rzjsonlit` e `rzjsonobjarr` ausentes,
  `auth_hint` presente, modo sql;
- a projeção com os dois literais mascarados inteiros dá REPROVA com o motivo exato `deve_permanecer_ausente`.

Resultado: passa nas 6 linhas (on e off). **É simulação com projeções escritas à mão, não comportamento da E3.**

**O que o C2 verifica:** contrato de entrada, classe aceita, ausência das subcadeias `deve_sumir`, presença de
`deve_permanecer` (só se MASCARADO), integridade e modo.

**O que o C2 NÃO verifica:**

- ausência de segredos que não estão listados;
- validade do SQL da saída;
- local exato da máscara;
- igualdade do resto do texto.

Por isso, "aprova no C2" não quer dizer "sem segredo": o CM02, por exemplo, nem está no oráculo.

## 4. Regras ALIN revisadas

Valem as regras da revisão 1 (R-ALIN-1 a 16 e 8'), com estas mudanças. Nenhuma regra aprovada foi enfraquecida.

**R-ALIN-12'' (posição de comentário; substitui a posição da R-ALIN-12).**

Definições:

- **itens significativos:** tudo que não é espaço nem comentário;
- **elo:** `||` com unidade dos dois lados;
- **fenda:** corrida maximal de unidades (literal ou marcador) ligadas por elos;
- **esqueleto:** os demais itens significativos.

Cada comentário recebe uma assinatura:

- **interior** `(int, f, i, lado)`: o item significativo anterior e o seguinte pertencem à mesma fenda f (unidade ou
  elo).
  - i = unidades de f antes do comentário;
  - lado = `antes` se o próximo item é um elo, `depois` se é uma unidade.
- **exterior** `(ext, k, fase)`, em todos os outros casos:
  - k = tokens do esqueleto antes;
  - fase = 1 se a fenda da lacuna k já começou antes do comentário, 0 se não começou ou se a lacuna não tem fenda.

Os comentários se comparam como lista ORDENADA de pares (assinatura, texto exato), e as listas devem ser iguais. Se
forem diferentes, o resultado é `comentario_divergente`. Se forem iguais e houver algum comentário, `R9_COBRE` vira
`comentario_nao_verificavel`. Outros resultados não mudam.

| situação | resultado |
|---|---|
| comentário movido através do `||` (C01, C02) | divergente |
| movido dentro da fenda (C19) | divergente |
| interior que vira exterior porque a fenda colapsou (C08, C24) | divergente |
| antes → depois da fenda (C06) | divergente |
| trocado de lacuna (C18) | divergente |
| ordem trocada, na mesma lacuna (C14) ou entre lacunas (C12) | divergente |
| duplicado (C21) | divergente |
| texto alterado (C20) | divergente |
| vazio acrescentado (C10) | divergente |
| mantido ao lado da fenda colapsada, antes ou depois (C03, C05, C13) | `comentario_nao_verificavel` |
| interior mantido 1:1 (C07, C22, C23) | `comentario_nao_verificavel` |
| em lacuna sem fenda (C17) | `comentario_nao_verificavel` |
| vazio mantido (C11) | `comentario_nao_verificavel`: comentário vazio é comentário |
| comentário idêntico com literal visível (C15, C16) | `R9_NAO_COBRE 1/2` |

Sondas da auditoria da revisão 1:

| sonda | caso | revisão 1 | revisão 2 |
|---|---|---|---|
| V01 | C01 | `NAO_COBRE` | divergente |
| V02 | C03 | divergente | `nao_verificavel` |
| V03 | C04 | `nao_verificavel` | `nao_verificavel` |
| V08 | C09 | divergente | divergente, agora pela regra formal |
| V15 | C10 | divergente | divergente, agora pela regra formal |
| V17 | C12 | divergente | divergente, agora pela regra formal |

**R-ALIN-17 (espaços; F5).**

- ESP34 = o mesmo conjunto do contrato C2 v5: os 29 caracteres `isspace` do Unicode mais U+200B, U+200C, U+200D,
  U+2060 e U+FEFF. O verificador confere que são idênticos (P1).
- Forma de marcador em literal: corpo sem ESP34 à esquerda, em minúsculas, casa `\[[ESP34]*omitido`.
- Forma de marcador solto: `[`, depois só espaços da E1, depois um identificador que, sem ESP34 à esquerda, começa por
  `omitido` sem distinguir caixa. NBSP e ZWSP são caracteres de identificador na E1, por isso o identificador também
  perde o ESP34.
- Comentário interrompe a busca do próximo token e a delimitação do marcador solto (W05 → `esqueleto_diferente`).
- Na delimitação do marcador solto, espaço é só o da E1. Na forma, é o ESP34.

**R-ALIN-18 (`texto_com_marcador`; F5).** O original tem forma de marcador em qualquer lugar (literal, identificador,
comentário ou código), em minúsculas, pelo padrão `\[[ESP34]*omitido`. Esta forma é mais larga que a anterior.

Coerência provada pela propriedade P2: 544 combinações de espaço, grafia e posição. Se um token da candidata idêntico
ao original tem forma de marcador, então `texto_com_marcador` vale no original. Assim a mesma grafia nunca é marcador
de um lado e texto comum do outro.

O v1 dava `R9_COBRE 2/2` em W07 (`'[ omitido ]'` no original). A revisão 2 dá `texto_com_marcador`.

**F6 (escopo do `R9_COBRE`).** `R9_COBRE n/n` certifica só que os n literais CONTADOS (§2.4 da E2) estão cobertos por
marcador válido na mesma posição. Não certifica o texto SQL inteiro, nem literais não contados, nem comentários
(comentário bloqueia `R9_COBRE`), nem o que está fora das fendas.

No AL-R2-S01, um literal não contado com `sk_live_REAL` igual dos dois lados dá `R9_COBRE 2/2`. Esse literal cabe à
E3 e à [9], não ao ALIN.

**Precedência:** inalterada (8'). A ordem é nula, depois `nao_lexavel`, `texto_com_marcador`, esqueleto, comentário,
`marcador_invalido`, conflitos de fenda e, por último, `comentario_nao_verificavel`.

## 5. Casos novos congelados e hashes (976429c)

| arquivo | sha256 |
|---|---|
| `casos-alin-revisao2.tsv` (36) | 23c6427ec282063cfebc75e9e7834557460eb85bbf2e6338115a0cbdd5e1040e |
| `casos-comentarios-r9.tsv` (17) | 5a0f845f1516d193892b70af245e3dde7fe92aa7348676c2071df3118eabba1f |
| `mutantes-revisao2.tsv` (37) | 31739359ec272170d18ffa07db08b2d279825d4b6c779ce3b2d493b6f48f076d |

Os congelamentos anteriores (9d1e54d, af6f3f8, 6ae7340) foram conferidos e estão intactos. Nenhum caso anterior
ganhou supersede nesta revisão.

## 6. Resultados dos testes (esperado congelado × obtido)

**Casos ALIN** (`resultado-casos-revisao2.tsv`):

- 152 casos (116 anteriores + 36 novos) × 2 sessões × 2 leituras = **608/608 linhas iguais ao esperado**, sem
  divergência de lexer;
- o v1 continua dando os esperados da revisão 1 nos 116 casos: 464/464;
- v1 e v2 diferem em 13 casos novos; só um era `R9_COBRE` falso do v1 (W07).

**Pares anotados reais e sintéticos** (`resultado-valida-ref-alin2.*`):

- 734 anotações: 298 casos, complementares, 106 da E1, regressão 1.949 e 4 blocos;
- **a revisão 2 muda 0 classes**: 0 viram `R9_COBRE`, 0 deixam de ser;
- conferência cruzada modelo × lexer próprio: 734/734;
- distribuição: 128 `R9_COBRE`, 132 `R9_NAO_COBRE` e 474 INDETERMINADO;
- 52 pares têm texto com comentário;
- 4 têm forma de marcador no texto pela R-ALIN-18; a classe e o motivo deles não mudam em relação ao v1.

**Mutantes** (`resultado-mutantes-ref-alin2.tsv`): **37/37 mortos por TODOS os matadores individuais listados.**

- MR13 tem só o B05 como matador. O B15 saiu da lista: `[omitido][omitido]` já é inválido pela regra do que vem antes
  do segundo `[`, por isso MR13 sozinho não o muda.
- As listas de MR01–MR30 vêm da execução da revisão 1, não são cegas.
- As listas de MR31–MR37 foram declaradas antes da execução, e todas conferiram.

**Comentários na R9** (`resultado-comentarios-r9-*`):

- a R9 atual deixa o segredo na saída em 20/34 execuções;
- a emulação da camada [9] deixa em 12/18 execuções de modo sql;
- a PC-1 simulada passa no critério congelado em 34/34;
- efeitos no oráculo e nos blocos: seção 3.5.

**Reprodução.** O verificador `verifica-revisao2-e2.sh` roda em duas fases: fase 1 com `MODO=gerar` e fase 2 em modo
estrito num clone limpo. As contagens ficam nos logs. É reprodução pelo mesmo autor, não validação independente.

## 7. Pendências que exigem código real da E3

- **H-E3-1:** a E3 só troca por marcador o literal com associação EXATA a nome sensível, e não mascara inteiro o
  literal composto da família (C01-sql, D04-sql, T05, T06, T07, R21).
- **H-E3-2 (nova):** a E3 precisa reconhecer e modelar chamadas com argumentos nomeados (`:=`, também `=>`), por
  exemplo `net.http_post(url := …, headers := …)`, sem classificar `headers :=` como nó OUTRO e sem provocar G9. O
  desenho da E3 não tem caso de argumento nomeado. No inventário da E2, `url` e `headers` são NENHUM.
- **E3 não altera comentário:** hipótese usada na seção 3.1.
- **S5c e S5c2 da camada [9]** sobre a saída real da E3 na família latente.

H-E3-1 e H-E3-2 continuam **hipóteses não provadas** até existir código da E3 e casos de aceitação executáveis.

## 8. Decisão S1 × S4 recomendada

- **S4** (exceção no §7 da E3) passa a cobrir **só** `literal_divergente`. `comentario_nao_verificavel` saiu da
  exceção e continua invalidando a candidata.
- **A S4 não está provada.** A simulação da revisão 1 mostra só que, SE H-E3-1 valer, a família aprova no C2. Isso não
  é comportamento.
- **Recomendação: manter a S1 como alternativa provisoriamente segura** (supersede MASCARADO|OMITIDO no C01#157-sql,
  como na família R30). Não decidir S1 × S4 em definitivo antes de haver evidência do código da E3 (H-E3-1 e H-E3-2
  com casos executáveis).

## 9. Estado dos bloqueadores

| item | estado | observação |
|---|---|---|
| F1 rota dos comentários | tratado | afirmação falsa retirada; rota medida e documentada; generalização limitada ao medido |
| F2 posição de comentário | tratado | R-ALIN-12'', 24 casos, MR31–MR34; nenhuma aprovação nova |
| F3 S4 e H-E3-2 | tratado | S4 só `literal_divergente`; H-E3-2 declarada; S1 mantida |
| F4 independência | tratado na documentação | os casos seguem NÃO cegos: limitação permanente enquanto o autor for o mesmo |
| item 5 segredo em comentário | registrado, não resolvido | problema da R9; PC-1 simulada; D-R9-COM-1 pendente do titular |
| F5–F8 | tratados | R-ALIN-17/18, escopo F6, matadores F7, critério F8 |

Limitações de independência:

- regras, casos, validadores, previsões e reprodução são do mesmo autor;
- a auditoria da revisão 1 também foi do mesmo autor;
- nenhuma parte desta revisão é revisão independente.

## 10. Declaração

A E2 continua **REPROVADA**. Esta revisão não implementou nada e nenhuma implementação foi autorizada: E2, E3, E4,
correção da R9 e política de comentários. Nada foi enviado ao GPT, publicado, empurrado ou mesclado.
