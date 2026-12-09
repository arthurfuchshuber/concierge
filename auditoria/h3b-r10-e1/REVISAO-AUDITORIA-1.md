# E1 — Revisão de auditoria 1 (G7, G5, G6/sb_frag, G8)

Resposta à auditoria independente de 08/12/2026, que encontrou a lacuna `select ([)]` no G7. A E1 continua
**pendente de aprovação independente**, e este documento não declara nenhum critério aprovado.

O escopo foi o pedido: só a E1, na mesma branch `h3b-r10-e1-lexer-shadow`. Não mudaram os 83 casos de `c6f1512`,
os 5 CM, a R9, a R9A, os quatro blocos, a v5, a main, a produção nem o G5/G6/G8. A E2 não foi iniciada.

| Commit | Conteúdo |
|---|---|
| `4deb317` | E1 entregue (base desta revisão) |
| `d34ed61` | 18 casos complementares de auditoria (A01–A12, V01–V06) e a linha de base na sombra antiga, congelados ANTES da correção |
| (este commit) | correção do G7, testes, análises do G5/G6, registro do G8, relatório e hashes |

## 1. Diagnóstico técnico do G7

**Como era.** `sb_sig.prof` é a soma acumulada de +1 para `(`/`[` e −1 para `)`/`]`. O G7 só olhava três coisas:

- profundidade > 64;
- profundidade negativa em algum ponto;
- profundidade final ≠ 0.

Nenhuma delas confere o tipo nem a ordem de fechamento.

**Reprodução** (`linha-de-base-aud1.py` sobre a sombra de `4deb317`; saída em `linha-de-base-aud1-4deb317.txt`/`.csv`):

- `select ([)]` dá `SEGUIR_E2`, sem nenhum portão.
- O mesmo acontece em A02–A08 e A11: `[(])`, `(]`, `[)`, `a[1)`, `((])`, `(a, [b)], c`, `f(x[1)] + 1`,
  `((((a)))]`, `([ ( ] ) )` e o cruzamento que só aparece na leitura on.
- O PostgreSQL rejeita todos esses textos com `syntax error`, conferido no banco local.

**Extensão da lacuna** (`linha-de-base-delim-4deb317.json`). Testei TODAS as 21.844 sequências de 1 a 7
delimitadores contra uma pilha de referência em Python:

| Contagem | Sequências |
|---|---|
| Total | 21.844 |
| Bem formadas | 50 |
| Cruzadas ou com tipo trocado | 13.802 |
| Só desbalanceadas | 7.992 |
| Malformadas que passavam sem G7 (de comprimento 2, 4 e 6) | **306** |

O motivo `cruzado` não era reconhecido em 4.410 sequências. As que mesmo assim acionavam o G7 acionavam só por
desbalanceamento.

**Impacto em dados reais: nenhum.** O material histórico (1.949 entradas) e os blocos não tinham cruzamento, e as
saídas da regressão e dos blocos ficaram byte a byte iguais antes e depois da correção. O risco era de texto montado
para enganar o portão.

## 2. Casos adversariais congelados antes da correção

Ficam em `gen_casos_e1_aud1.py` → `casos-e1-aud1.jsonl` (18 casos, grupo "complementares de auditoria 1"),
congelados no commit `d34ed61` antes de qualquer mudança na sombra.

- **A01–A11:** cruzamento ou tipo trocado com profundidade final 0 e nunca negativa. Devem acionar o G7; o A11 também
  aciona G1 e G2.
- **A12:** desbalanceado, regressão do que já funcionava.
- **V01–V06:** aninhamentos corretos, que não devem acionar nada. Incluem:
  - fatias `a[1:2]`;
  - subscritos duplos;
  - delimitadores cruzados só dentro de literal, identificador, comentário e corpo dólar;
  - 64 níveis alternando `(`/`[` (no limite).

Linha de base antes da correção: 7/18 conferem (A01–A11 divergem). Depois da correção: 18/18.

## 3. Implementação revisada e justificativa

Nova CTE `sb_delim` e novo motivo `G7 · delimitador_cruzado`, em SQL puro (só `lag()` em janela). Não usa recursão,
extensão nem função criada.

```sql
sb_delim as (
  select s.id, s.modo, s.n, s.pos, s.tok,
         lag(s.tok) over (partition by s.id, s.modo, case when s.tok in ('(', '[') then s.prof else s.prof + 1 end
                          order by s.n) as abridor
  from sb_sig s
  where s.tok in ('(', '[', ')', ']')
)
-- diagnóstico: fechamento cujo abridor é do outro tipo
select d.id, 'G7', d.modo, 'delimitador_cruzado', min(d.pos), ...
from sb_delim d
where d.tok in (')', ']') and d.abridor in ('(', '[')
  and d.abridor <> case d.tok when ')' then '(' else '[' end
group by d.id, d.modo
```

**Por que equivale a uma pilha.** Defino o nível de um abridor como a profundidade depois dele e o nível de um
fechamento como a profundidade antes dele. Enquanto a profundidade não fica negativa, abridores e fechamentos de um
mesmo nível se alternam, porque para abrir de novo o nível L é preciso antes fechá-lo. Por isso o token anterior no
mesmo nível é exatamente o topo da pilha no momento do fechamento.

Os casos de borda continuam cobertos pelos motivos que já existiam:

- **Fechamento sem abridor:** a profundidade fica negativa, e o `profundidade_indefinida` acusa.
- **Abridor sem fechamento:** a profundidade final fica ≠ 0, e o `profundidade_indefinida` também acusa.

Os dois motivos juntos dão a regra completa: **G7 aciona ⟺ a sequência não é bem formada**.

**Evidência** (`testa-delim-e1.py` → `resumo-delim-e1.json`):

- Nas 21.844 sequências, o G7 ficou igual à referência em todas: 0 divergência.
- O motivo `delimitador_cruzado` ficou igual ao cruzamento da referência em todas as sequências sem profundidade
  negativa: 0 divergência.
- A sessão on deu o mesmo resultado que a off.

**Mutantes novos** (seção 4):

| Mutante | O que faz |
|---|---|
| M29 | remove o motivo |
| M30 | calcula o nível sem o +1 do fechamento |
| M31 | aceita `[` fechado por `)` |

Os delimitadores considerados são `(`, `[`, `)` e `]`, os que a gramática SQL do PostgreSQL usa fora de literais.
Chaves só aparecem dentro de literais, que são um token único. Limitação conhecida e mantida: o diagnóstico de
`profundidade_indefinida` só com o final ≠ 0 vem com `posicao` nula.

## 4. Resultado completo da reprodução

Ver `RELATORIO-E1.md` §4–§8 e §13 (números atualizados) e `reproducao-e1.log`. Em resumo:

| Teste | Resultado |
|---|---|
| Casos | 83/83 originais, 5/5 CM e 18/18 de auditoria 1; on = off |
| Regressão de 1.949 entradas | saídas byte a byte iguais às de `4deb317`; 0 perda |
| Fuzz de 4.000 textos | 4.000/4.000 reconstruções exatas; G1 coerente. `OMITIR` passou de 3.352 para 3.358: seis textos aleatórios com delimitadores cruzados agora acionam o G7 |
| G5 × PostgreSQL | inalterado |
| G7 exaustivo | 21.844/21.844 |
| C13 | razão máxima 1,33 e total máximo 3,5 s (tpol local) |
| Saída R9 | igual à publicada na R9A nos 4 blocos × on/off e igual na mesma transação |
| Mutantes | 30/31 mortos; só o M05 (equivalente) sobrevive |
| Reprodução integral | ver o log |

**Ajuste no harness dos blocos, sem relação com a sombra.** O bloco 3 (Q15) grava a data do dia em dois campos,
`data_do_servidor_do_banco` e `data_de_referencia_america_sao_paulo`. Rodando em 09/12, a comparação byte a byte com a
R9A, publicada em 08/12, falhou só por eles: a execução isolada da R9, sem sombra, já diferia (conferido com `diff`).

`mede-blocos-e1.py` agora troca só esses dois valores por `<data>` nas duas saídas antes de comparar, e registra
quantos trocou (`datas_normalizadas`). A comparação "isolada × mesma transação com a sombra" continua byte a byte.
**A saída da R9 não mudou.**

## 5. G5: análise individual dos 12 literais aceitos pelo PostgreSQL e omitidos

Fonte: `analisa-g5-fp-e1.py` → `analise-g5-fp-e1.json`. O valor de cada literal foi decodificado pelo próprio
PostgreSQL 16, num banco `UTF8`.

**Por que o G5 omite.** O G5 existe porque as etapas seguintes vão classificar nomes e valores pelo conteúdo dos
literais. Se o texto cru difere do valor que o PostgreSQL de fato usa, um nome sensível pode estar disfarçado. Um
exemplo é `E'p\x61ssword'`: no texto cru não aparece `password`, mas o valor é `password`.

A E1 não decodifica nada, e isso foi proibido por escopo ("decodificação semântica" é da E2+). Por isso a regra do G5
é: **todo escape cujo valor não é trivialmente igual ao texto cru, ou que depende de codificação ou de contexto, é
omitido.** Os 49 literais que o PostgreSQL rejeita estão todos cobertos, pelo G5 ou pelo G2.

| Id | Literal | Valor no PostgreSQL | Por que o PG aceita | Por que o G5 omite | Dá para distinguir com segurança? | Risco de liberar |
|---|---|---|---|---|---|---|
| E17 / C17 | `E'a\xC3\xA9b'` / `'a\xC3\xA9b'` (scs off) | `aéb` (61 c3a9 62) | Os dois bytes formam uma sequência UTF-8 válida e o banco é UTF8 | `hex_byte_cru`: escape ≥ 0x80 gera byte cru. A validade depende da codificação do banco e dos bytes vizinhos; `\xC3` sozinho seria rejeitado | Sim, só com decodificação: validar a sequência de bytes crus como UTF-8 (regex de sequências UTF-8) **e** confirmar que o banco de produção é UTF8 (pendência: versão/codificação do PG de produção) | Médio. Um decodificador que não remonte os bytes deixaria passar nomes com letras não ASCII disfarçadas, por exemplo `senh\xC3\xA3`. Não tem efeito em ASCII puro |
| E19 / C19 | `E'a\xgb'` / `'a\xgb'` | `axgb` | `\x` sem dígito hexadecimal vale o caractere `x` (regra do escape desconhecido) | `hex_sem_digito`: o valor (`x`) difere do texto cru (`\x`) | Sim, com regra determinística: `\x` seguido de não-hex = `x`. É o caso mais fácil de liberar quando houver decodificador | Baixo, desde que o decodificador aplique a regra. Liberar sem decodificar faria `\xgpass` ser lido como texto cru com barra |
| E28 / C28 | `E'a􏰀b'` | `a` U+10FC00 `b` (61 f48fb080 62) | Substituto alto seguido de substituto baixo forma um par, que o PG combina em um ponto de código | `u_substituto`: o G5 olha cada `\u` isolado; um substituto sozinho é rejeitado pelo PG, e a E1 não combina pares | Sim: aceitar o par alto (D800–DBFF) imediatamente seguido de `\u` baixo (DC00–DFFF) e rejeitar o substituto isolado | Baixo para ocultar nomes, porque o par só gera caracteres fora do BMP. O risco é um decodificador que não combine o par e aceite um substituto isolado |
| U00 | `U&'a\0041b'` | `aAb` | Escape Unicode de 4 dígitos | `u&_com_escape`: todo `U&` com barra invertida é omitido | Sim, com decodificador `U&` (4 dígitos, `\+` 6 dígitos, `\\`, pares) | **Alto se liberar sem decodificar.** `U&'p\0061ssword'` é `password`, e a classificação por texto cru não veria |
| U01 | `U&'a\+000041b'` | `aAb` | Forma `\+` de 6 dígitos | `u&_com_escape` | Idem U00 | Alto (idem) |
| U02 | `U&'a\00e9b'` | `aéb` | Ponto de código não ASCII | `u&_com_escape` | Idem U00 | Médio/alto (idem) |
| U06 | `U&'a\\b'` | `a\b` | `\\` é a barra literal | `u&_com_escape` | Sim, é trivial no decodificador | Baixo isolado, mas a mesma regra precisa tratar `\\` seguido de dígitos (`U&'\\0041'` = `\0041` literal) |
| U09 | `U&'a\DBFF\DC00b'` | U+10FC00 | Par substituto em `U&` | `u&_com_escape` | Idem E28 + U00 | Baixo/médio |
| UE1 | `U&'a!0041b' UESCAPE '!'` | `aAb` | `UESCAPE` troca o caractere de escape | `uescape` | Só com análise de dois tokens (literal + `UESCAPE` + literal do escape), que depende de contexto e fica fora do léxico puro | **Alto.** O caractere de escape vira qualquer um, então `U&'p!0061ssword' UESCAPE '!'` esconde `password` sem nenhuma barra |

**Material histórico.** Nas 1.949 entradas, o G5 acionou só em `Q10#r8` e `R10B06`, dois casos adversariais `U&`
escritos para isso. Nenhuma função, política, expressão armazenada ou arquivo do corpus usa essas formas. **Os 12
falsos positivos são sintéticos; em dados reais o custo medido do G5 é zero.**

**Parecer.** Não alterei o G5. Os 12 só podem ser liberados com um decodificador de literais que confira cada valor
com o PostgreSQL, como faz `testa-g5-pg-e1.py`. Isso é decodificação semântica, então fica para quando a E2/E3 forem
autorizadas.

Ordem sugerida, por risco crescente:

1. E19/C19 (regra determinística).
2. E28/C28 e U09 (pares).
3. E17/C17 (UTF-8, dependente da codificação de produção).
4. U00, U01, U02 e U06 (decodificador `U&`).
5. UE1 (`UESCAPE`), que eu manteria omitido mesmo depois.

## 6. Parecer técnico sobre `sb_frag` e o G6

Fonte: `analisa-g6-e1.py` → `analise-g6-e1.json`, sobre as 1.949 entradas da regressão.

**Como funciona.** O G6 só olha **literais** dentro de um segmento (grupo de parênteses e trecho entre vírgulas) que
tenha concatenação dinâmica (`||` com operando não constante) ou `chr()` de variável. Cada literal é normalizado:
minúsculas, sem nada fora de `[a-z0-9]`. O G6 aciona se o literal contém algum fragmento (20 simples + 10 compostos)
ou se o literal normalizado, com 3 caracteres ou mais, é parte de algum fragmento.

**Cobertura no material histórico:**

| Medida | Valor |
|---|---|
| Entradas com segmento dinâmico | 36 de 1.949 (12 casos, 12 corpus, 12 funções reais) |
| G6 acionado | 5, todos em casos: C07, C17, F05, R30, T18 |
| G6 em dados reais (funções, corpus, armazenadas) | 0 |
| Falsos positivos | **0**. Os 24 segmentos dinâmicos de código real só têm literais neutros (`result`, `reservation`, `approvedat`, `insert`/`update`...) e nenhum aciona |

**Os 5 acionamentos são verdadeiros positivos.** Todos são casos com segredo, mas há um conflito a decidir. O
oráculo v4 aceita só `MASCARADO` nesses 5 casos ("única classe aceita"), e o G6 leva à omissão. Quando a cadeia
completa existir (E3), esses 5 casos falhariam no C2 por omitir em vez de mascarar. Opções para o auditor, sem
mudança agora:

- (a) supersede formal desses 5 casos para aceitar `OMITIDO`; ou
- (b) na E3, o G6 cede quando as regras R1–R8 mascaram o segredo do mesmo segmento.

Registro isso como pendência de desenho.

**Falsos negativos identificáveis: 4 casos sensíveis com segmento dinâmico e sem G6.** Os quatro são `MASCARADO`
no oráculo:

| Caso | Texto | Por que o G6 não vê |
|---|---|---|
| C03 | `api_key := ('abcp') \|\| ('def123p')` | O nome sensível é o **identificador** alvo, não um literal; os literais são pedaços neutros do valor |
| C24 | `api_key := ('abcq')::text \|\| (('defq'))::text` | Idem |
| C06 | `v_auth_hint := 'abc9' \|\| v_mid \|\| 'def9'` | Idem (identificador `v_auth_hint`) |
| C11 | `jsonb_build_object('apikey', v_p \|\| 'def4')` | O literal `'apikey'` está em **outro segmento** (antes da vírgula); o segmento dinâmico só tem `'def4'` |

Nos quatro, o sinal está no nome da coluna, da variável ou da chave, não no literal concatenado. Isso é
classificação de nomes e papel de coluna, que é exatamente a E2. Por definição, o G6 da E1 não cobre esse caso. A
R9 mascara os quatro, e esse comportamento segue intacto.

**Exposição a falso positivo por fragmento.** Contei, em TODOS os literais do material (dinâmicos ou não), quantos
contêm cada fragmento por continência. Nenhum desses literais está hoje num segmento dinâmico, mas eles mostram o que
aconteceria se estivessem:

| Fragmento | Exemplos não sensíveis que casam | Causa |
|---|---|---|
| `otp` | `notpriced`, `absencenotproven`, `payloadnotpersisted`, `propertyisnotpublished` | A normalização remove espaços e une palavras ("no**t p**riced") |
| `pin` | `hollowpine`, `pinecradle`, `ping` | Continência dentro de palavra |
| `pass` | `bypass`, `compassheading` | Idem |
| `auth` | `authenticated`, `authenticatedusers` | Papel do Postgres, não credencial |
| `token` | `inputtokens`, `maxtokens`, `cachedinputtokens` | Contagem de tokens de IA no código real do app |
| `cookie` | `cookieconsent`, `cookiecutter` | Idem |
| `key` | 184 literais (a maioria são nomes de chave/coluna como `apikey...`) | Fragmento curto |
| `session` | `sessionized`, `sessiontimeout` | Idem |

**Fragmentos sem nenhuma ocorrência no material:** `anonkey`, `passphrase` e `signingkey`. Não há evidência para
remover nem para manter.

**Limitações conhecidas:**

- `concat()`, `format()`, `concat_ws()` e `||` dentro de corpo dólar não são vistos, porque o corpo é um token só.
- Sinal em identificador ou em segmento vizinho também escapa (os 4 FN acima).
- A normalização junta palavras.
- A continência por fragmento curto gera exposição a falso positivo.

**Parecer.** Não ampliei nem reduzi a lista: não há evidência no material que justifique nenhuma das duas coisas. Os
FN encontrados não se resolvem com fragmento novo, e os FP potenciais não ocorrem em segmentos dinâmicos reais.

Para a E2, recomendo:

- trocar a continência pura por correspondência em fronteira de palavra no texto **antes** de remover separadores
  (resolve `otp`/`notp`);
- usar o núcleo de nome da E2 em vez da lista fixa;
- ligar o G6 ao papel do identificador alvo e da chave irmã (resolve C03, C06, C11 e C24).

## 7. G8: candidata ausente (registro explícito)

**Comportamento atual, mantido.** Quando `candidata IS NULL`, o G8 não é avaliado (caso G8d). Na E1 a candidata é a
saída da R9, e a decisão da sombra não é usada por ninguém. **Ausência de candidata não significa aprovação:**
`SEGUIR_E2` quer dizer só que o léxico não viu motivo para omitir.

**Requisito para a E3 (falha fechada; não implementado agora):**

1. A sombra/motor deve receber a candidata de toda entrada lexada. `candidata IS NULL` com `texto IS NOT NULL` →
   `OMITIR` com `G8 · candidata_ausente`, antes de qualquer outra regra.
2. Candidata vazia ou só com brancos (a mesma lista de 34 caracteres do contrato C2 da v5) também é inválida e falha
   fechada: `G8 · candidata_vazia`.
3. Modo residual inválido ou nulo com candidata presente já falha fechada hoje (CM3/CM4).
4. Erro na avaliação do detector residual deve virar `OMITIR`, nunca aprovação.
5. Casos de teste a congelar na E3 antes do código: candidata nula, vazia, só espaços, só U+200B/FEFF e modo nulo.
6. Na mesma E3, revisar o caso G8d, cuja expectativa congelada é "não avaliado": ele deve ganhar supersede explícito
   para `G8`, e não ser alterado em silêncio.
